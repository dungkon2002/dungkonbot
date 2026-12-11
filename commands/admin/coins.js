import {
  getUserCoins,
  increaseMoney,
  decreaseMoney,
  setMoney,
  resolveUserName,
  findUserIdByName,
} from '../../core/database.js';

export default {
  name: 'coins',
  aliases: ['coin', 'xu', 'money', 'tien'],
  category: 'Kinh tế',
  description: 'Kiểm tra số dư coins hoặc nạp/trừ/cài đặt coins cho người dùng (Admin).',
  usage: '!coins [inc | del | set] [me | @tag | reply] <số coins>',
  cooldownMs: 1500,
  hasPermssion: 0,

  async execute({ reply, args, rawText, senderId, targetId, event, config, api }) {
    const subCmd = (args[0] || '').toLowerCase().trim();
    const botAdmins = (config.adminIds || []).map(String);
    const isAdmin = botAdmins.includes(String(senderId));

    // ──────────────────────────────────────────────
    // 1. NGƯỜI DÙNG XEM SỐ DƯ CỦA CHÍNH MÌNH (!coins hoặc !coins me)
    // ──────────────────────────────────────────────
    if (!subCmd || subCmd === 'me' || subCmd === 'check') {
      const myCoins = await getUserCoins(senderId);
      const name = await resolveUserName(senderId, event.senderName, api);
      await reply(`💰 [VÍ TIỀN ZALO]\n👤 Chủ tài khoản: ${name}\n🪙 Số dư hiện tại: ${myCoins.toLocaleString('vi-VN')} coins.`);
      return;
    }

    // ──────────────────────────────────────────────
    // 2. CÁC THAO TÁC QUẢN TRỊ VIÊN: INC / DEL / SET
    // ──────────────────────────────────────────────
    if (['inc', 'del', 'set', 'add', 'sub', 'tru', 'cong'].includes(subCmd)) {
      if (!isAdmin) {
        await reply('⛔ Bạn không có quyền quản lý tiền tệ. Chỉ Admin Bot mới có thể dùng lệnh này!');
        return;
      }

      const isInc = ['inc', 'add', 'cong'].includes(subCmd);
      const isDel = ['del', 'sub', 'tru'].includes(subCmd);
      const isSet = subCmd === 'set';

      // 1. Phân tích số tiền trong các tham số args
      let amount = NaN;
      let explicitUid = null;

      function parseAmountToken(tok) {
        if (!tok) return NaN;
        const clean = tok.toLowerCase().replace(/[.,_]/g, '').trim();
        if (/^\d+k$/.test(clean)) return parseInt(clean.slice(0, -1), 10) * 1000;
        if (/^\d+m$/.test(clean)) return parseInt(clean.slice(0, -1), 10) * 1000000;
        if (/^\d+$/.test(clean)) return parseInt(clean, 10);
        return NaN;
      }

      // Quét args để tìm số tiền
      for (let i = args.length - 1; i >= 1; i--) {
        const val = parseAmountToken(args[i]);
        if (!isNaN(val) && val > 0) {
          const clean = args[i].trim();
          if (/^\d{15,}$/.test(clean)) {
            if (!explicitUid) explicitUid = clean;
          }
          if (isNaN(amount)) {
            amount = val;
          }
        }
      }

      // Phân định lại nếu UID và Amount bị gộp
      if (explicitUid && amount === parseInt(explicitUid, 10)) {
        for (let i = 1; i < args.length; i++) {
          const val = parseAmountToken(args[i]);
          if (!isNaN(val) && args[i].trim() !== explicitUid) {
            amount = val;
            break;
          }
        }
      }

      // 2. Xác định người nhận coins
      let targetUid = null;
      let targetName = '';

      // Ưu tiên A: "me" (Admin tự cộng/trừ cho bản thân)
      if (args.some((a) => a.toLowerCase() === 'me')) {
        targetUid = String(senderId);
        targetName = event.senderName || 'Bạn (Admin)';
      }

      // Ưu tiên B: Tag người dùng qua Zalo Web/App mentions
      let mentions = event.mentions || event.data?.mentions || [];
      if (typeof mentions === 'string') {
        try { mentions = JSON.parse(mentions); } catch {}
      }
      if (!Array.isArray(mentions) && event.data?.params) {
        try {
          const parsedParams = JSON.parse(event.data.params);
          if (Array.isArray(parsedParams.mentions)) mentions = parsedParams.mentions;
        } catch {}
      }
      if (!targetUid && Array.isArray(mentions) && mentions.length > 0) {
        targetUid = String(mentions[0].uid || mentions[0].id || mentions[0]);
        targetName = mentions[0].dName || mentions[0].name || '';
      }

      // Ưu tiên C: Nếu có ký tự @ trong tin nhắn
      const textToScan = rawText || event.text || event.data?.content || '';
      if (!targetUid && textToScan.includes('@')) {
        const atMatch = textToScan.match(/@([^0-9\n\r]+?)(?:\s+\d+|$)/);
        if (atMatch && atMatch[1]) {
          const rawTaggedName = atMatch[1].trim();
          const matchedUser = await findUserIdByName(rawTaggedName, event.groupId || targetId, api);
          if (matchedUser) {
            targetUid = String(matchedUser.userId);
            targetName = matchedUser.name;
          }
        }
      }

      // Ưu tiên D: Reply tin nhắn của người cần nạp/trừ
      const quote = event.quote || event.data?.quote;
      if (!targetUid && quote) {
        targetUid = String(quote.ownerId || quote.fromU || quote.uidFrom || quote.raw?.uidFrom || '');
        targetName = quote.dName || quote.fromD || quote.displayName || quote.ownerName || quote.raw?.dName || '';
      }

      // Ưu tiên E: Truyền UID trực tiếp trong câu lệnh
      if (!targetUid && explicitUid) {
        targetUid = explicitUid;
      }

      if (!targetUid) {
        await reply(
          '⚠️ Vui lòng chỉ định người nhận bằng cách:\n' +
          '• Tag người nhận: !coins inc @Nguyễn Thành Đạt 100000\n' +
          '• Reply tin nhắn của người đó: !coins inc 100000\n' +
          '• Tự cộng cho bản thân: !coins inc me 100000'
        );
        return;
      }

      if (isNaN(amount) || amount <= 0) {
        await reply(
          '⚠️ Số tiền không hợp lệ. Vui lòng nhập số coins lớn hơn 0!\n' +
          'Ví dụ: !coins inc @Nguyễn Thành Đạt 100000 hoặc !coins inc me 100000'
        );
        return;
      }

      // Lấy tên thật chính xác từ Database hoặc Zalo Profile API
      targetName = await resolveUserName(targetUid, targetName, api);

      const displayUser = targetName && !targetName.startsWith('UID ')
        ? `${targetName} (${targetUid})`
        : `UID ${targetUid}`;

      // Thực hiện cộng / trừ / đặt coins
      if (isInc) {
        const newBalance = await increaseMoney(targetUid, amount, targetName);
        await reply(`✅ Đã cộng +${amount.toLocaleString('vi-VN')} coins cho ${displayUser}!\n💰 Số dư mới: ${newBalance.toLocaleString('vi-VN')} coins.`);
        return;
      }

      if (isDel) {
        const newBalance = await decreaseMoney(targetUid, amount);
        await reply(`✅ Đã trừ -${amount.toLocaleString('vi-VN')} coins của ${displayUser}!\n💰 Số dư mới: ${newBalance.toLocaleString('vi-VN')} coins.`);
        return;
      }

      if (isSet) {
        const newBalance = await setMoney(targetUid, amount, targetName);
        await reply(`✅ Đã đặt số dư coins của ${displayUser} thành ${newBalance.toLocaleString('vi-VN')} coins.`);
        return;
      }
    }

    await reply('📖 HƯỚNG DẪN DÙNG LỆNH COINS:\n• !coins                 : Xem số dư của bạn\n• !coins inc me <số>    : Admin tự cộng coins cho bản thân\n• !coins del me <số>    : Admin tự trừ coins của bản thân\n• Tag: "!coins inc @User <số>"       : Cộng coins cho người được tag\n• Reply tin nhắn + "!coins inc <số>" : Cộng coins cho người đó\n• Reply tin nhắn + "!coins del <số>" : Trừ coins của người đó');
  },
};
