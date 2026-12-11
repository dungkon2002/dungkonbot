import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

// Khởi tạo Canvas từ node_modules nội bộ dự án
let canvasModule = null;
try {
  canvasModule = require('canvas');
} catch (err) {
  console.warn('[tx] Không thể nạp module canvas:', err.message);
}

const ASSETS_DIR = path.resolve(__dirname, '../../assets/taixiu');
const DATA_DIR = path.resolve(__dirname, '../../data');
const SET_PATH = path.join(DATA_DIR, 'taixiu_set.json');

function loadSetData() {
  try {
    if (!fs.existsSync(SET_PATH)) {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(SET_PATH, '{}', 'utf8');
    }
    return JSON.parse(fs.readFileSync(SET_PATH, 'utf8'));
  } catch (e) {
    return {};
  }
}

function saveSetData(data) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SET_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) {
    console.error('[tx] Lỗi lưu taixiu_set.json:', e);
  }
}

export default {
  name: 'tx',
  aliases: ['taixiu'],
  category: 'Giải trí',
  description: 'Chơi tài xỉu / chẵn lẻ một người đặt, vẽ hình đĩa xí ngầu trực tiếp.',
  usage: '[tài/xỉu hoặc chẵn/lẻ] [số tiền | all | %]\nDùng "tx luật chơi" để xem thể lệ!',
  cooldownMs: 1000,
  hasPermssion: 0,

  async execute({ api, event, args, reply, sendPhoto, config, senderId, Currencies }) {
    const rawText = (event.body || event.text || args.join(' ')).toLowerCase();

    // ──────────────────────────────────────────────
    // 1. CÀI ĐẶT TỈ LỆ THẮNG / THUA / RESET DÀNH CHO ADMIN BOT
    // Cú pháp: tx admin set @tag/reply thắng/thua/reset
    // ──────────────────────────────────────────────
    if (args && args[0] && args[0].toLowerCase() === 'admin' && args[1] && args[1].toLowerCase() === 'set') {
      const adminList = (config.adminIds || []).map(String);
      const isBotAdmin = adminList.includes(String(senderId));

      if (!isBotAdmin) {
        await reply('⚠️ Chỉ Admin Bot mới có quyền sử dụng lệnh cài đặt này!');
        return;
      }

      let targetIDs = [];
      const quote = event.quote || event.data?.quote;
      const mentions = event.data?.mentions || event.mentions || [];

      if (Array.isArray(mentions) && mentions.length > 0) {
        targetIDs = mentions.map((m) => String(m.uid || m.id || m));
      } else if (quote?.ownerId || quote?.fromU || quote?.raw?.uidFrom) {
        targetIDs = [String(quote.ownerId || quote.fromU || quote.raw?.uidFrom)];
      } else if (event.messageReply && event.messageReply.senderID) {
        targetIDs = [String(event.messageReply.senderID)];
      }

      if (targetIDs.length === 0) {
        await reply('⚠️ Vui lòng tag người dùng hoặc reply tin nhắn của người cần cài đặt!\nCú pháp: !tx admin set @tag/reply thắng/thua/reset');
        return;
      }

      const actionArg = args.find((a) =>
        ['thắng', 'thang', 'win', 'thua', 'loss', 'lose', 'reset'].includes(a.toLowerCase())
      )?.toLowerCase();

      if (!actionArg) {
        await reply('⚠️ Vui lòng chọn trạng thái: thắng, thua, hoặc reset!\nVí dụ: !tx admin set @User thắng');
        return;
      }

      let mode = '';
      if (['thắng', 'thang', 'win'].includes(actionArg)) mode = 'thắng';
      else if (['thua', 'loss', 'lose'].includes(actionArg)) mode = 'thua';
      else if (['reset'].includes(actionArg)) mode = 'reset';

      const setData = loadSetData();
      for (const uid of targetIDs) {
        if (mode === 'reset') {
          delete setData[String(uid)];
        } else {
          setData[String(uid)] = mode;
        }
      }
      saveSetData(setData);

      if (mode === 'reset') {
        await reply(`✅ Đã reset trạng thái Tài Xỉu về mặc định cho ${targetIDs.length} người dùng.`);
      } else {
        await reply(`✅ Đã cài đặt trạng thái [${mode.toUpperCase()}] Tài Xỉu cho ${targetIDs.length} người dùng.`);
      }
      return;
    }

    // ──────────────────────────────────────────────
    // 2. XEM LUẬT CHƠI
    // ──────────────────────────────────────────────
    if (rawText.includes('luật chơi') || rawText.includes('luatchoi') || rawText.includes('rules')) {
      const rulesMsg =
        '📜 [LUẬT CHƠI TÀI XỈU - ZALO BOT]\n' +
        '═════════════════════════\n' +
        '• Có hai cách cược: TÀI - XỈU hoặc CHẴN - LẺ.\n\n' +
        '1. CƯỢC TÀI XỈU:\n' +
        ' + Xỉu: Tổng điểm 3 viên xúc xắc từ 4 - 10 điểm.\n' +
        ' + Tài: Tổng điểm 3 viên xúc xắc từ 11 - 17 điểm.\n' +
        ' ⚠️ ĐẶC BIỆT: Nếu 3 viên ra cùng 1 số (Bão, ví dụ 1-1-1, 6-6-6), cả Tài và Xỉu đều thua!\n\n' +
        '2. CƯỢC CHẴN LẺ:\n' +
        ' + Chẵn: Tổng điểm là số chẵn (4, 6, 8, 10, 12, 14, 16, 18).\n' +
        ' + Lẻ: Tổng điểm là số lẻ (3, 5, 7, 9, 11, 13, 15, 17).\n\n' +
        '💡 Cú pháp cược: !tx [tài/xỉu/chẵn/lẻ] [số tiền | 50% | all]';

      const iconPath = path.join(ASSETS_DIR, 'icon.png');
      if (fs.existsSync(iconPath)) {
        try {
          await sendPhoto(iconPath, { caption: rulesMsg });
          return;
        } catch {
          // fallback text
        }
      }
      await reply(rulesMsg);
      return;
    }

    // ──────────────────────────────────────────────
    // 3. XỬ LÝ CƯỢC & KIỂM TRA SỐ DƯ
    // ──────────────────────────────────────────────
    const userChoice = args.find((a) =>
      ['tài', 'tai', 'xỉu', 'xiu', 'chẵn', 'chan', 'lẻ', 'le'].includes(a.toLowerCase())
    )?.toLowerCase();

    let normalizedChoice = userChoice;
    if (userChoice === 'tai') normalizedChoice = 'tài';
    if (userChoice === 'xiu') normalizedChoice = 'xỉu';
    if (userChoice === 'chan') normalizedChoice = 'chẵn';
    if (userChoice === 'le') normalizedChoice = 'lẻ';

    const dataMoney = (await Currencies.getData(senderId)) || { money: 0 };
    const currentMoney = Number(dataMoney.money || 0);

    // Xác định số tiền cược (ưu tiên 'all', rồi %, rồi số cụ thể)
    let tiencuoc = NaN;
    const percentArg = args.find((a) => /^\d+(?:\.\d+)?%$/.test(a.trim()));
    let percentVal = null;

    if (percentArg) {
      percentVal = parseFloat(percentArg.replace('%', ''));
    } else {
      const pIdx = args.findIndex((a) => a.trim() === '%');
      if (pIdx > 0 && !isNaN(args[pIdx - 1]) && Number(args[pIdx - 1]) > 0) {
        percentVal = parseFloat(args[pIdx - 1]);
      }
    }

    if (args.some((a) => a.toLowerCase() === 'all')) {
      tiencuoc = currentMoney;
    } else if (percentVal !== null) {
      if (isNaN(percentVal) || percentVal <= 0 || percentVal > 100) {
        await reply('⚠️ Tỉ lệ phần trăm cược không hợp lệ (phải từ 1% đến 100%)!');
        return;
      }
      tiencuoc = Math.floor(currentMoney * (percentVal / 100));
    } else {
      const numArg = args.find((a) => !isNaN(a) && parseInt(a, 10) > 0);
      tiencuoc = numArg ? parseInt(numArg, 10) : NaN;
    }

    if (!normalizedChoice) {
      await reply(
        '⚠️ Vui lòng chọn cửa cược: tài, xỉu, chẵn hoặc lẻ!\n' +
        'Ví dụ: !tx tài 1000  hoặc  !tx xỉu 50%  hoặc  !tx chẵn all\n' +
        '💡 Gõ "!tx luật chơi" để xem thể lệ chi tiết.'
      );
      return;
    }

    if (isNaN(tiencuoc) || tiencuoc <= 0) {
      await reply('⚠️ Vui lòng nhập số coins muốn cược, phần trăm (VD: 50%) hoặc gõ "all"!');
      return;
    }

    if (tiencuoc < 100) {
      await reply('⚠️ Tiền cược tối thiểu là 100 coins!');
      return;
    }

    if (tiencuoc > currentMoney) {
      await reply(
        `⚠️ Bạn không có đủ ${tiencuoc.toLocaleString('vi-VN')} coins để đặt cược!\n` +
        `🪙 Số dư hiện có: ${currentMoney.toLocaleString('vi-VN')} coins.`
      );
      return;
    }

    // ──────────────────────────────────────────────
    // 4. LẮC XÍ NGẦU & XỬ LÝ TỈ LỆ
    // ──────────────────────────────────────────────
    let xnmot, xnhai, xnba, tong, ketqua;
    const setData = loadSetData();
    const setMode = setData[String(senderId)];

    let rollAttempts = 0;
    do {
      xnmot = Math.floor(Math.random() * 6) + 1;
      xnhai = Math.floor(Math.random() * 6) + 1;
      xnba = Math.floor(Math.random() * 6) + 1;
      tong = xnmot + xnhai + xnba;

      if (normalizedChoice === 'tài' || normalizedChoice === 'xỉu') {
        if (xnmot === xnhai && xnmot === xnba) {
          ketqua = 'thua'; // Bão ba con giống nhau
        } else {
          if (tong >= 4 && tong <= 10) ketqua = 'xỉu';
          if (tong >= 11 && tong <= 17) ketqua = 'tài';
        }
      }

      if (normalizedChoice === 'chẵn' || normalizedChoice === 'lẻ') {
        if (tong % 2 === 0) ketqua = 'chẵn';
        else ketqua = 'lẻ';
      }

      rollAttempts++;
      if (rollAttempts > 1000) break;
    } while (
      (setMode === 'thắng' && ketqua !== normalizedChoice) ||
      (setMode === 'thua' && (ketqua === normalizedChoice || ketqua === 'thua'))
    );

    // ──────────────────────────────────────────────
    // 5. VẼ ĐĨA XÍ NGẦU BẰNG CANVAS
    // ──────────────────────────────────────────────
    let imageBuffer = null;
    if (canvasModule) {
      try {
        const { createCanvas, loadImage } = canvasModule;
        const bgPath = path.join(ASSETS_DIR, 'bg.png');
        const d1Path = path.join(ASSETS_DIR, `dice${xnmot}.png`);
        const d2Path = path.join(ASSETS_DIR, `dice${xnhai}.png`);
        const d3Path = path.join(ASSETS_DIR, `dice${xnba}.png`);

        const [baseImage, baseXn1, baseXn2, baseXn3] = await Promise.all([
          loadImage(bgPath),
          loadImage(d1Path),
          loadImage(d2Path),
          loadImage(d3Path),
        ]);

        const canvas = createCanvas(baseImage.width, baseImage.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(baseImage, 0, 0, canvas.width, canvas.height);
        ctx.drawImage(baseXn1, 200, 150, 100, 100);
        ctx.drawImage(baseXn2, 280, 150, 100, 100);
        ctx.drawImage(baseXn3, 240, 220, 100, 100);

        imageBuffer = canvas.toBuffer('image/png');
      } catch (drawErr) {
        console.warn('[tx] Lỗi tạo ảnh canvas:', drawErr.message);
      }
    }

    // ──────────────────────────────────────────────
    // 6. CẬP NHẬT TIỀN & PHẢN HỒI KẾT QUẢ KÈM ẢNH ĐĨA XÍ NGẦU
    // ──────────────────────────────────────────────
    const sendResultWithPhoto = async (captionText) => {
      if (imageBuffer) {
        const cacheDir = path.resolve(__dirname, '../../cache');
        if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });
        const filePath = path.join(cacheDir, `tx_${Date.now()}_${senderId}.png`);
        try {
          fs.writeFileSync(filePath, imageBuffer);
          await sendPhoto(filePath, { caption: captionText });
          return;
        } catch (sendErr) {
          console.error('[tx] Lỗi gửi ảnh tài xỉu:', sendErr.message);
        } finally {
          if (fs.existsSync(filePath)) {
            try { fs.unlinkSync(filePath); } catch {}
          }
        }
      }
      await reply(captionText);
    };

    if (ketqua === 'thua') {
      // Ba viên xúc xắc đồng nút -> Bão
      await Currencies.decreaseMoney(senderId, tiencuoc);
      const remaining = currentMoney - tiencuoc;
      const msg =
        `🎲 Xí ngầu ra: ${xnmot} - ${xnhai} - ${xnba} (Tổng: ${tong})\n` +
        `💥 BÃO ĐỒNG NÚT! Cả Tài và Xỉu đều thua sml!\n` +
        `💸 Bạn mất: -${tiencuoc.toLocaleString('vi-VN')} coins\n` +
        `🪙 Số dư còn lại: ${remaining.toLocaleString('vi-VN')} coins.`;

      await sendResultWithPhoto(msg);
      return;
    }

    if (ketqua === normalizedChoice) {
      // Người chơi thắng
      await Currencies.increaseMoney(senderId, tiencuoc);
      const remaining = currentMoney + tiencuoc;
      const msg =
        `🎲 Xí ngầu ra: ${xnmot} - ${xnhai} - ${xnba}\n` +
        `🎯 Tổng điểm: ${tong} nút\n` +
        `✨ Kết quả: ${ketqua.toUpperCase()}\n` +
        `🎉 Bạn THẮNG: +${tiencuoc.toLocaleString('vi-VN')} coins!\n` +
        `🪙 Số dư hiện tại: ${remaining.toLocaleString('vi-VN')} coins.`;

      await sendResultWithPhoto(msg);
      return;
    }

    // Người chơi thua
    await Currencies.decreaseMoney(senderId, tiencuoc);
    const remaining = currentMoney - tiencuoc;
    const msg =
      `🎲 Xí ngầu ra: ${xnmot} - ${xnhai} - ${xnba}\n` +
      `🎯 Tổng điểm: ${tong} nút\n` +
      `✨ Kết quả: ${ketqua.toUpperCase()}\n` +
      `😭 Bạn THUA sml: -${tiencuoc.toLocaleString('vi-VN')} coins!\n` +
      `🪙 Số dư còn lại: ${remaining.toLocaleString('vi-VN')} coins.`;

    await sendResultWithPhoto(msg);
  },
};

