import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { Currencies } from '../../core/database.js';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let canvasModule = null;
try {
  canvasModule = require('canvas');
} catch (e) {
  console.warn('[baucua] Không thể nạp canvas:', e.message);
}

const ASSETS_DIR = path.resolve(__dirname, '../../assets/baucua');
const DATA_DIR = path.resolve(__dirname, '../../data');
const SET_PATH = path.join(DATA_DIR, 'baucua_set.json');

const SLOT_ITEMS = ['bau', 'cua', 'ca', 'nai', 'ga', 'tom'];
const EMOJI_MAP = {
  bau: '🍐 Bầu',
  cua: '🦀 Cua',
  ca: '🐟 Cá',
  nai: '🦌 Nai',
  ga: '🐓 Gà',
  tom: '🦞 Tôm'
};

function loadSetData() {
  try {
    if (!fs.existsSync(SET_PATH)) {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(SET_PATH, '{}', 'utf8');
      return {};
    }
    return JSON.parse(fs.readFileSync(SET_PATH, 'utf8'));
  } catch (_) {
    return {};
  }
}

function saveSetData(data) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SET_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) {
    console.error('[baucua] Lỗi lưu baucua_set.json:', e);
  }
}

async function drawBaucuaResult(results) {
  if (!canvasModule) return null;
  const { createCanvas, loadImage } = canvasModule;
  const canvas = createCanvas(450, 150);
  const ctx = canvas.getContext('2d');

  for (let i = 0; i < 3; i++) {
    const imgPath = path.join(ASSETS_DIR, `${results[i]}.jpg`);
    if (fs.existsSync(imgPath)) {
      try {
        const img = await loadImage(imgPath);
        ctx.drawImage(img, i * 150, 0, 150, 150);
      } catch (_) {}
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(i * 150, 0, 150, 150);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 36px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(results[i], i * 150 + 75, 80);
    }
  }

  return canvas.toBuffer('image/png');
}

export default {
  name: 'baucua',
  aliases: ['bc', 'bầu_cua'],
  category: 'Game',
  description: 'Trò chơi Bầu Cua Tôm Cá dân gian với ảnh xúc xắc Canvas',
  usage: '!baucua [bầu/cua/cá/nai/gà/tôm] [số tiền | all | %]',
  cooldownMs: 1500,
  hasPermssion: 0,

  async execute({ event, args, reply, sendPhoto, senderId, config }) {
    // 0. Xử lý lệnh Admin set tỉ lệ thắng/thua: !baucua admin set @tag/reply thắng/thua/reset
    if (args && args[0]?.toLowerCase() === 'admin' && args[1]?.toLowerCase() === 'set') {
      const adminList = (config.adminIds || []).map(String);
      if (!adminList.includes(String(senderId))) {
        return reply('⚠️ Chỉ Admin Bot mới có quyền dùng lệnh cài đặt này!');
      }

      let targetIDs = [];
      if (event.mentions && Object.keys(event.mentions).length > 0) {
        targetIDs = Object.keys(event.mentions);
      } else if (event.quote?.senderId) {
        targetIDs = [String(event.quote.senderId)];
      }

      if (targetIDs.length === 0) {
        return reply('⚠️ Vui lòng tag hoặc reply tin nhắn của người cần cài đặt!\nCú pháp: !baucua admin set @tag thắng/thua/reset');
      }

      const actionArg = args.find(a => ['thắng', 'thang', 'win', 'thua', 'loss', 'lose', 'reset'].includes(a.toLowerCase()))?.toLowerCase();
      if (!actionArg) {
        return reply('⚠️ Vui lòng chọn trạng thái: thắng, thua, hoặc reset!');
      }

      let mode = 'thắng';
      if (['thua', 'loss', 'lose'].includes(actionArg)) mode = 'thua';
      else if (actionArg === 'reset') mode = 'reset';

      const setData = loadSetData();
      for (const uid of targetIDs) {
        if (mode === 'reset') delete setData[uid];
        else setData[uid] = mode;
      }
      saveSetData(setData);

      if (mode === 'reset') {
        return reply(`✅ Đã reset trạng thái Bầu Cua về bình thường cho ${targetIDs.length} người dùng.`);
      } else {
        return reply(`✅ Đã cài đặt trạng thái [${mode.toUpperCase()}] Bầu Cua cho ${targetIDs.length} người dùng.`);
      }
    }

    if (!args[0] || args[0].toLowerCase() === 'help') {
      return reply(
        `🎲 HƯỚNG DẪN CHƠI BẦU CUA TÔM CÁ 🎲\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `👉 Cú pháp: !baucua [linh vật] [số coins | all | %]\n` +
        `👉 Linh vật: bầu, cua, cá, nai, gà, tôm\n` +
        `👉 Ví dụ: !baucua tôm 5000 hoặc !baucua cá all`
      );
    }

    const choice = args[0].toLowerCase();
    let itemChosen = '';
    if (choice.includes('bầu') || choice === 'bau') itemChosen = 'bau';
    else if (choice.includes('cua')) itemChosen = 'cua';
    else if (choice.includes('cá') || choice === 'ca') itemChosen = 'ca';
    else if (choice.includes('nai')) itemChosen = 'nai';
    else if (choice.includes('gà') || choice === 'ga') itemChosen = 'ga';
    else if (choice.includes('tôm') || choice === 'tom') itemChosen = 'tom';
    else {
      return reply('❌ Linh vật không hợp lệ! Vui lòng chọn: bầu, cua, cá, nai, gà, hoặc tôm.');
    }

    const userData = await Currencies.getData(senderId);
    const balance = Number(userData?.money || 0);

    let bet = 0;
    const betArg = (args[1] || '').toLowerCase();
    if (betArg === 'all') {
      bet = balance;
    } else if (betArg.endsWith('%')) {
      const pct = parseFloat(betArg.replace('%', ''));
      if (isNaN(pct) || pct <= 0 || pct > 100) return reply('⚠️ Phần trăm cược không hợp lệ (1 - 100%)!');
      bet = Math.floor(balance * (pct / 100));
    } else {
      bet = parseInt(betArg, 10);
    }

    if (isNaN(bet) || bet <= 0) {
      return reply('⚠️ Số tiền cược không hợp lệ!');
    }

    if (balance < bet) {
      return reply(`❌ Bạn không đủ tiền đặt cược! Số dư của bạn là: ${balance.toLocaleString('vi-VN')} coins.`);
    }

    // Kết quả xúc xắc (áp dụng rig nếu có)
    const setData = loadSetData();
    const setMode = setData[senderId];

    let results = [];
    let count = 0;
    do {
      results = [
        SLOT_ITEMS[Math.floor(Math.random() * SLOT_ITEMS.length)],
        SLOT_ITEMS[Math.floor(Math.random() * SLOT_ITEMS.length)],
        SLOT_ITEMS[Math.floor(Math.random() * SLOT_ITEMS.length)]
      ];
      count = results.filter(item => item === itemChosen).length;
    } while (
      (setMode === 'thắng' && count === 0) ||
      (setMode === 'thua' && count > 0)
    );

    const resultEmoji = results.map(r => EMOJI_MAP[r] || r).join('  |  ');
    const chosenName = EMOJI_MAP[itemChosen];

    let resultMsg = `🎲 [ KẾT QUẢ BẦU CUA TÔM CÁ ] 🎲\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `👤 Người chơi: ${event.senderName || 'Bạn'}\n` +
      `🎯 Đặt cửa: [ ${chosenName} ] | Cược: ${bet.toLocaleString('vi-VN')} coins\n` +
      `🎲 Lắc ra: ${resultEmoji}\n` +
      `━━━━━━━━━━━━━━━━━━\n`;

    if (count > 0) {
      const winAmount = bet * count;
      await Currencies.increaseMoney(senderId, winAmount);
      resultMsg += `🎉 CHÚC MỪNG BẠN ĐÃ THẮNG! (Trúng ${count} mặt ${chosenName})\n` +
        `💰 Tiền thưởng: +${winAmount.toLocaleString('vi-VN')} coins!\n` +
        `💵 Số dư mới: ${(balance + winAmount).toLocaleString('vi-VN')} coins.`;
    } else {
      await Currencies.decreaseMoney(senderId, bet);
      resultMsg += `😢 Rất tiếc! Không có mặt ${chosenName} nào xuất hiện.\n` +
        `💸 Bạn bị trừ: -${bet.toLocaleString('vi-VN')} coins.\n` +
        `💵 Số dư còn lại: ${(balance - bet).toLocaleString('vi-VN')} coins.`;
    }

    try {
      const buf = await drawBaucuaResult(results);
      if (buf && sendPhoto) {
        return await sendPhoto(buf, { caption: resultMsg });
      }
    } catch (_) {}

    return await reply(resultMsg);
  }
};

