import { createRequire } from 'node:module';
import { Currencies } from '../../core/database.js';

const require = createRequire(import.meta.url);

let canvasModule = null;
try {
  canvasModule = require('canvas');
} catch (e) {
  console.warn('[nohu] Không thể nạp canvas:', e.message);
}

const BOARD_SIZE = 10;
const SYMBOLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'K', 'L', 'M', 'N'];
const MIN_BET = 100;
const MAX_BET = 500000;

function randomSymbol() {
  return SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
}

function generateBoard() {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => randomSymbol())
  );
}

function getMultiplierByLength(length) {
  if (length <= 2) return 0;
  if (length === 3) return 2;
  if (length === 4) return 3;
  if (length === 5) return 5;
  return 5 + (length - 5) * 2;
}

function findWinningRuns(board, target) {
  const runs = [];

  // Quét hàng ngang
  for (let r = 0; r < BOARD_SIZE; r++) {
    let c = 0;
    while (c < BOARD_SIZE) {
      if (board[r][c] !== target) {
        c++;
        continue;
      }
      const start = c;
      while (c < BOARD_SIZE && board[r][c] === target) c++;
      const length = c - start;
      if (length >= 3) {
        runs.push({ direction: 'ngang', length, row: r + 1, start: start + 1, end: c });
      }
    }
  }

  // Quét hàng dọc
  for (let c = 0; c < BOARD_SIZE; c++) {
    let r = 0;
    while (r < BOARD_SIZE) {
      if (board[r][c] !== target) {
        r++;
        continue;
      }
      const start = r;
      while (r < BOARD_SIZE && board[r][c] === target) r++;
      const length = r - start;
      if (length >= 3) {
        runs.push({ direction: 'doc', length, col: c + 1, start: start + 1, end: r });
      }
    }
  }

  return runs;
}

function buildWinningCellSet(runs) {
  const set = new Set();
  for (const run of runs) {
    if (run.direction === 'ngang') {
      const rowIndex = run.row - 1;
      for (let col = run.start - 1; col <= run.end - 1; col++) {
        set.add(`${rowIndex}-${col}`);
      }
    } else {
      const colIndex = run.col - 1;
      for (let row = run.start - 1; row <= run.end - 1; row++) {
        set.add(`${row}-${colIndex}`);
      }
    }
  }
  return set;
}

function drawBoardImage(board, choice, runs) {
  if (!canvasModule) return null;
  const { createCanvas } = canvasModule;

  const cellSize = 56;
  const pad = 24;
  const header = 70;
  const boardPx = BOARD_SIZE * cellSize;
  const width = pad * 2 + boardPx;
  const height = pad * 2 + header + boardPx;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  const boardX = pad;
  const boardY = pad + header;
  const winCells = buildWinningCellSet(runs);

  // Nền tối hiện đại
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  // Header tiêu đề
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 28px Arial';
  ctx.textAlign = 'left';
  ctx.fillText('🎰 NỔ HŨ MA TRẬN 10x10', pad, pad + 28);

  ctx.font = '18px Arial';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(`Ký tự bạn chọn: [ ${choice} ]`, pad, pad + 56);

  // Nền bàn chơi
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(boardX, boardY, boardPx, boardPx);

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const x = boardX + c * cellSize;
      const y = boardY + r * cellSize;
      const value = board[r][c];
      const key = `${r}-${c}`;

      let fill = '#334155';
      if (value === choice) fill = '#0284c7';
      if (winCells.has(key)) fill = '#eab308'; // Vàng rực rỡ khi nổ hũ trúng chuỗi

      ctx.fillStyle = fill;
      ctx.fillRect(x + 2, y + 2, cellSize - 4, cellSize - 4);

      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 1.5, y + 1.5, cellSize - 3, cellSize - 3);

      ctx.fillStyle = winCells.has(key) ? '#000000' : '#f8fafc';
      ctx.font = 'bold 24px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(value, x + cellSize / 2, y + cellSize / 2 + 1);
    }
  }

  return canvas.toBuffer('image/png');
}

export default {
  name: 'nohu',
  aliases: ['o10', 'slot10'],
  category: 'Game',
  description: 'Game quay ma trận chữ cái 10x10, săn nổ hũ chuỗi dài',
  usage: '!nohu [ký tự A-N] [số coins | all]',
  cooldownMs: 2000,
  hasPermssion: 0,

  async execute({ event, args, reply, sendPhoto, senderId }) {
    if (!args[0] || args[0].toLowerCase() === 'help') {
      return reply(
        `🎰 HƯỚNG DẪN CHƠI NỔ HŨ MA TRẬN 10x10 🎰\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `👉 Cú pháp: !nohu [chữ cái] [số tiền cược]\n` +
        `👉 Ví dụ: !nohu A 1000 hoặc !nohu H all\n\n` +
        `🏆 CƠ CHẾ TRẢ THƯỞNG:\n` +
        `• 3 ô liên tiếp (ngang/dọc): x2 tiền cược\n` +
        `• 4 ô liên tiếp: x3 tiền cược\n` +
        `• 5 ô liên tiếp: x5 tiền cược\n` +
        `• 6+ ô liên tiếp: +2 cho mỗi ô tăng thêm\n` +
        `• Nổ hũ cả 2 chiều (ngang & dọc): Thưởng thêm +30% tổng tiền!\n\n` +
        `🔤 Ký tự hợp lệ: ${SYMBOLS.join(', ')}`
      );
    }

    const choice = String(args[0]).trim().toUpperCase();
    if (!SYMBOLS.includes(choice)) {
      return reply(`❌ Ký tự không hợp lệ! Vui lòng chọn 1 trong các chữ cái sau:\n${SYMBOLS.join(', ')}`);
    }

    const userData = await Currencies.getData(senderId);
    const balance = Number(userData?.money || 0);

    let bet = 0;
    if (args[1]?.toLowerCase() === 'all') {
      bet = Math.min(balance, MAX_BET);
    } else {
      bet = parseInt(args[1], 10);
    }

    if (isNaN(bet) || bet < MIN_BET) {
      return reply(`⚠️ Số tiền cược tối thiểu là ${MIN_BET.toLocaleString('vi-VN')} coins.`);
    }

    if (bet > MAX_BET) {
      return reply(`⚠️ Số tiền cược tối đa mỗi lượt là ${MAX_BET.toLocaleString('vi-VN')} coins.`);
    }

    if (balance < bet) {
      return reply(`❌ Bạn không đủ tiền cược! Số dư hiện tại của bạn là: ${balance.toLocaleString('vi-VN')} coins.`);
    }

    // Trừ tiền cược
    await Currencies.decreaseMoney(senderId, bet);

    const board = generateBoard();
    const runs = findWinningRuns(board, choice);

    let hasNgang = false;
    let hasDoc = false;
    let totalMultiplier = 0;

    for (const run of runs) {
      if (run.direction === 'ngang') hasNgang = true;
      if (run.direction === 'doc') hasDoc = true;
      totalMultiplier += getMultiplierByLength(run.length);
    }

    const isCombo = hasNgang && hasDoc && runs.length >= 2;
    if (isCombo) {
      totalMultiplier = Math.round(totalMultiplier * 1.3);
    }

    const winAmount = bet * totalMultiplier;
    let resultMsg = `🎰 [ KẾT QUẢ NỔ HŨ MA TRẬN 10x10 ] 🎰\n` +
      `👤 Người chơi: ${event.senderName || 'Bạn'}\n` +
      `🎯 Đặt chữ: [ ${choice} ] | Cược: ${bet.toLocaleString('vi-VN')} coins\n` +
      `━━━━━━━━━━━━━━━━━━\n`;

    if (runs.length > 0) {
      resultMsg += `🎉 NỔ HŨ THÀNH CÔNG! Đạt ${runs.length} chuỗi [ ${choice} ]:\n`;
      for (const run of runs) {
        const mult = getMultiplierByLength(run.length);
        if (run.direction === 'ngang') {
          resultMsg += `• Hàng ngang ${run.row}: Dài ${run.length} ô (x${mult})\n`;
        } else {
          resultMsg += `• Hàng dọc ${run.col}: Dài ${run.length} ô (x${mult})\n`;
        }
      }
      if (isCombo) {
        resultMsg += `🌟 COMBO ĐẶC BIỆT: Nổ cả ngang & dọc (+30% thưởng)!\n`;
      }
      resultMsg += `━━━━━━━━━━━━━━━━━━\n` +
        `💰 Tổng tiền thắng: +${winAmount.toLocaleString('vi-VN')} coins!\n` +
        `💵 Số dư mới: ${(balance - bet + winAmount).toLocaleString('vi-VN')} coins.`;

      await Currencies.increaseMoney(senderId, winAmount);
    } else {
      resultMsg += `😢 Rất tiếc, ma trận lần này không xuất hiện chuỗi từ 3 chữ [ ${choice} ] nào liền nhau.\n` +
        `💸 Bạn bị mất ${bet.toLocaleString('vi-VN')} coins.\n` +
        `💵 Số dư còn lại: ${(balance - bet).toLocaleString('vi-VN')} coins. Chúc bạn may mắn lần sau!`;
    }

    try {
      const buffer = drawBoardImage(board, choice, runs);
      if (buffer) {
        return await sendPhoto(buffer, { caption: resultMsg });
      }
    } catch (e) {
      console.warn('[nohu] Lỗi vẽ ảnh canvas:', e.message);
    }

    return await reply(resultMsg);
  }
};

