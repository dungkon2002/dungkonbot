import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getUserCoins,
  increaseMoney,
  decreaseMoney,
  resolveUserName,
  findUserIdByName,
} from '../../core/database.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const vayPath = path.resolve(__dirname, '../../data/vayData.json');

function parseAmountToken(tok) {
  if (!tok) return NaN;
  const clean = String(tok).toLowerCase().replace(/[.,_]/g, '').trim();
  if (/^\d+(?:\.\d+)?k$/.test(clean)) return Math.floor(parseFloat(clean.slice(0, -1)) * 1000);
  if (/^\d+(?:\.\d+)?m$/.test(clean)) return Math.floor(parseFloat(clean.slice(0, -1)) * 1000000);
  if (/^\d+$/.test(clean)) return parseInt(clean, 10);
  return NaN;
}

export default {
  name: 'chuyentien',
  version: '2.1.0',
  aliases: ['pay', 'chuyen', 'transfer', 'sendmoney', 'give'],
  category: 'Kinh tế',
  description: 'Chuyển coins cho 1 hoặc nhiều người bằng @tag, reply tin nhắn hoặc nhập UID',
  usage: '!chuyentien [@tag | reply | UID] [số_tiền / all / %]',
  cooldownMs: 1500,
  hasPermssion: 0,
  credits: 'Dũngkon',

  async execute({ api, event, args, reply, senderId, config }) {
    const prefix = config?.prefix || '!';

    // 1. Kiểm tra nợ vay chưa hoàn trả nếu có dữ liệu vay
    if (fs.existsSync(vayPath)) {
      try {
        const vayData = JSON.parse(fs.readFileSync(vayPath, 'utf8'));
        if (vayData && vayData[String(senderId)]) {
          return reply(
            `⚠️ [CẢNH BÁO NỢ VAY]\n` +
            `━━━━━━━━━━━━━━━━━━━━\n` +
            `Tài khoản của bạn đang có khoản vay chưa hoàn trả!\n` +
            `Vui lòng thanh toán khoản vay trước khi thực hiện chuyển coins.`
          );
        }
      } catch (e) {
        // Safe to ignore reading errors
      }
    }

    let targets = [];

    // 2. Thu thập người nhận:
    // A. Reply tin nhắn
    const quote = event.quote || event.data?.quote;
    const quoteSenderId = quote?.ownerId || quote?.fromU || quote?.raw?.uidFrom || quote?.raw?.ownerId;
    if (quoteSenderId) {
      targets.push({
        id: String(quoteSenderId),
        name: quote?.raw?.dName || quote?.raw?.displayName || quote?.dName || '',
      });
    }

    // B. Tag người dùng (@mentions)
    const mentions = event.mentions || event.data?.mentions || [];
    if (Array.isArray(mentions) && mentions.length > 0) {
      for (const m of mentions) {
        const uid = String(m.uid || m.id || m);
        const dName = m.dName || m.name || '';
        if (uid && !targets.some((t) => t.id === uid)) {
          targets.push({ id: uid, name: dName });
        }
      }
    }

    // C. Nhập UID trực tiếp trong tham số
    for (const arg of args) {
      const clean = String(arg).trim();
      if (/^\d{10,}$/.test(clean)) {
        if (!targets.some((t) => t.id === clean)) {
          targets.push({ id: clean, name: `UID ${clean}` });
        }
      }
    }

    // D. Tìm theo tên nếu không có tag/reply/UID
    if (targets.length === 0 && args.length >= 2) {
      const nameQuery = args.slice(0, args.length - 1).join(' ').trim();
      if (nameQuery && !nameQuery.startsWith(prefix)) {
        const foundId = await findUserIdByName(nameQuery);
        if (foundId) {
          targets.push({ id: String(foundId), name: nameQuery });
        }
      }
    }

    // Lọc trùng ID và loại bỏ chính mình
    const filteredTargets = [];
    const seenIds = new Set();
    let isSelfTransfer = false;

    for (const t of targets) {
      if (String(t.id) === String(senderId)) {
        isSelfTransfer = true;
        continue;
      }
      if (!seenIds.has(t.id)) {
        seenIds.add(t.id);
        filteredTargets.push(t);
      }
    }

    if (filteredTargets.length === 0) {
      if (isSelfTransfer) {
        return reply('⚠️ Bạn không thể tự chuyển coins cho chính mình!');
      }
      return reply(
        `📌 [HƯỚNG DẪN CHUYỂN COINS]\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `👉 Cách 1 (Tag): ${prefix}chuyentien @tag <số_tiền>\n` +
        `👉 Cách 2 (Reply): Reply tin nhắn người nhận rồi gõ: ${prefix}chuyentien <số_tiền>\n` +
        `👉 Cách 3 (UID): ${prefix}chuyentien <UID> <số_tiền>\n\n` +
        `💡 Hỗ trợ: 10000, 50k, 1m, 50% hoặc "all" để chuyển toàn bộ!\n` +
        `Ví dụ: ${prefix}chuyentien @tag 50k`
      );
    }

    // 3. Phân tích số tiền chuyển
    const senderBalance = await getUserCoins(senderId);

    let amountPerTarget = 0;
    const isAll = args.some((a) => String(a).toLowerCase() === 'all' || String(a).toLowerCase() === 'tatca');

    // Kiểm tra tỷ lệ phần trăm (VD: 50% hoặc 50 %)
    let percentVal = null;
    const percentArg = args.find((a) => /^\d+(?:\.\d+)?%$/.test(String(a).trim()));
    if (percentArg) {
      percentVal = parseFloat(percentArg.replace('%', ''));
    } else {
      const pIdx = args.findIndex((a) => String(a).trim() === '%');
      if (pIdx > 0 && !isNaN(args[pIdx - 1]) && Number(args[pIdx - 1]) > 0) {
        percentVal = parseFloat(args[pIdx - 1]);
      }
    }

    if (isAll) {
      if (senderBalance <= 0) {
        return reply('⚠️ Tài khoản của bạn không có coins nào để chuyển!');
      }
      amountPerTarget = Math.floor(senderBalance / filteredTargets.length);
    } else if (percentVal !== null) {
      if (isNaN(percentVal) || percentVal <= 0 || percentVal > 100) {
        return reply('⚠️ Phần trăm chuyển coins không hợp lệ (phải từ 1% đến 100%)!');
      }
      if (senderBalance <= 0) {
        return reply('⚠️ Tài khoản của bạn không có coins nào để chuyển!');
      }
      const totalPercentAmount = Math.floor(senderBalance * (percentVal / 100));
      amountPerTarget = Math.floor(totalPercentAmount / filteredTargets.length);
    } else {
      // Tìm số tiền trong args (quét từ cuối lên)
      for (let i = args.length - 1; i >= 0; i--) {
        const val = parseAmountToken(args[i]);
        if (!isNaN(val) && val > 0) {
          amountPerTarget = val;
          break;
        }
      }
    }

    if (isNaN(amountPerTarget) || amountPerTarget <= 0) {
      return reply('⚠️ Vui lòng nhập số coins hợp lệ muốn chuyển (vd: 10000, 50k, 1m, 50% hoặc all)!');
    }

    const totalNeeded = amountPerTarget * filteredTargets.length;
    if (totalNeeded > senderBalance) {
      return reply(
        `⚠️ Bạn không đủ coins!\n` +
        `• Số dư hiện tại: ${senderBalance.toLocaleString('vi-VN')} coins\n` +
        `• Cần: ${totalNeeded.toLocaleString('vi-VN')} coins để chuyển cho ${filteredTargets.length} người.`
      );
    }

    // 4. Thực hiện giao dịch: Trừ tiền người gửi
    await decreaseMoney(senderId, totalNeeded);

    let successList = [];
    let failCount = 0;

    for (const t of filteredTargets) {
      try {
        await increaseMoney(t.id, amountPerTarget);
        const resolvedName = await resolveUserName(t.id, t.name, api);
        successList.push({ id: t.id, name: resolvedName });
      } catch (err) {
        console.error(`[chuyentien] Lỗi gửi tiền cho ${t.id}:`, err.message);
        failCount++;
      }
    }

    // Nếu có lỗi, hoàn lại tiền cho các trường hợp thất bại
    if (failCount > 0) {
      await increaseMoney(senderId, failCount * amountPerTarget);
    }

    const remainingBalance = await getUserCoins(senderId);
    const senderName = await resolveUserName(senderId, event.senderName, api);

    let msg = `💸 [CHUYỂN COINS THÀNH CÔNG]\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `👤 Người gửi: ${senderName}\n`;
    msg += `💳 Số dư còn lại: ${remainingBalance.toLocaleString('vi-VN')} coins\n`;
    if (filteredTargets.length > 1) {
      msg += `💰 Tổng coins đã chuyển: ${(totalNeeded - failCount * amountPerTarget).toLocaleString('vi-VN')} coins\n`;
    }
    msg += `🎁 Danh sách nhận (+${amountPerTarget.toLocaleString('vi-VN')} coins/người):\n`;
    for (const s of successList) {
      msg += `  • ${s.name} (ID: ${s.id})\n`;
    }
    if (failCount > 0) {
      msg += `⚠️ Có ${failCount} người chuyển thất bại (đã hoàn lại tiền).\n`;
    }
    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `✨ Giao dịch hoàn tất!`;

    return reply(msg);
  },
};

