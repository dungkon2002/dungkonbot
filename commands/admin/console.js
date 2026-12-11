import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { colors } from '../../logger.js';

const DATA_DIR = fileURLToPath(new URL('../../data', import.meta.url));
const CONFIG_FILE = path.join(DATA_DIR, 'bot_config.json');

if (typeof global.consoleBoxEnabled === 'undefined') {
  global.consoleBoxEnabled = true;
}

let isConsoleDisabled = false;
let messageCount = 0;
let lastResetTime = Date.now();
const MAX_MSG_PER_SEC = 25;
const COOLDOWN_SECONDS = 15;

function checkAntiSpam() {
  if (isConsoleDisabled) return false;
  const now = Date.now();

  if (now - lastResetTime > 1000) {
    messageCount = 0;
    lastResetTime = now;
  }

  messageCount++;

  if (messageCount > MAX_MSG_PER_SEC) {
    isConsoleDisabled = true;
    console.warn(
      `\x1b[33m⚠️ [CONSOLE] Phát hiện spam dồn dập (>25 tin/s)! Kích hoạt chế độ chống lag console trong ${COOLDOWN_SECONDS}s...\x1b[0m`
    );
    setTimeout(() => {
      isConsoleDisabled = false;
      messageCount = 0;
      lastResetTime = Date.now();
      console.log(`\x1b[32m🟢 [CONSOLE] Đã tắt chế độ chống lag, console hoạt động bình thường trở lại.\x1b[0m`);
    }, COOLDOWN_SECONDS * 1000);
    return false;
  }

  return true;
}

function getFormattedTime() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const d = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
  const t = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  return `${t} - ${d}`;
}

// Lưu cài đặt consoleBoxEnabled vào bot_config.json
function saveConsoleConfig(enabled, config = null) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    let payload = {};
    if (fs.existsSync(CONFIG_FILE)) {
      try {
        payload = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      } catch {}
    }
    payload.consoleBoxEnabled = Boolean(enabled);
    if (config) {
      if (config.botName) payload.botName = config.botName;
      if (config.prefix) payload.prefix = config.prefix;
      if (Array.isArray(config.adminIds)) payload.adminIds = Array.from(new Set(config.adminIds)).map(String);
      if (Array.isArray(config.operatorIds)) payload.operatorIds = Array.from(new Set(config.operatorIds)).map(String);
    }
    payload.updatedAt = new Date().toISOString();
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(payload, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('[Console Cmd] Lỗi lưu cấu hình:', err.message);
    return false;
  }
}

// Hàm render khung viền console cho toàn bộ tin nhắn nhận được
export async function renderConsoleBox({ event, rawText, isGroup, targetId, senderId, api, getGroupName }) {
  if (global.consoleBoxEnabled === false) return false;
  if (!checkAntiSpam()) return false;
  if (event?._consoleBoxRendered) return false;
  if (event) event._consoleBoxRendered = true;

  try {
    let senderName = event?.senderName || '';
    if (!senderName && typeof api?.getProfile === 'function') {
      try {
        const prof = await api.getProfile(senderId);
        senderName = prof?.data?.displayName || prof?.displayName || '';
      } catch {}
    }
    if (!senderName) senderName = `UID ${senderId}`;

    let groupName = event?.groupName || '';
    if (isGroup && !groupName) {
      if (typeof getGroupName === 'function') {
        try {
          groupName = await getGroupName(targetId);
        } catch {}
      }
      if (!groupName && typeof api?.getGroupInfo === 'function') {
        try {
          const res = await api.getGroupInfo(String(targetId));
          groupName = res?.gridInfoMap?.[String(targetId)]?.name || res?.name || `Nhóm ${targetId}`;
        } catch {
          groupName = `Nhóm ${targetId}`;
        }
      }
    }

    const displayContent = rawText || '[Ảnh, video, sticker hoặc tệp đính kèm]';
    const quote = event?.quote || event?.data?.quote;
    const quoteText = quote?.msg || quote?.text || quote?.content || '';
    const quoteStr = quoteText ? quoteText.slice(0, 40) + (quoteText.length > 40 ? '...' : '') : '';
    const timeStr = getFormattedTime();

    const scopeLine = isGroup
      ? `${colors.yellow}[Nhóm: ${groupName || targetId}]${colors.reset} ${colors.gray}(ID: ${targetId})${colors.reset}`
      : `${colors.pink}[Tin Riêng]${colors.reset} ${colors.gray}(ID: ${targetId || senderId})${colors.reset}`;

    const lines = [
      `${colors.bold}${colors.cyan}┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓${colors.reset}`,
      `${colors.cyan}┣➤${colors.reset} ${colors.white}Phạm vi:${colors.reset}    ${scopeLine}`,
      `${colors.cyan}┣➤${colors.reset} ${colors.white}Người gửi:${colors.reset}  ${colors.green}${senderName}${colors.reset} ${colors.gray}(ID: ${senderId})${colors.reset}`,
    ];

    // Xử lý hiển thị nội dung tin nhắn xuống dòng không bị vỡ khung
    const contentLines = displayContent.split(/\r?\n/);
    if (contentLines.length <= 1) {
      lines.push(`${colors.cyan}┣➤${colors.reset} ${colors.white}Nội dung:${colors.reset}   ${colors.yellow}"${displayContent}"${colors.reset}`);
    } else {
      lines.push(`${colors.cyan}┣➤${colors.reset} ${colors.white}Nội dung:${colors.reset}`);
      for (const cLine of contentLines) {
        lines.push(`${colors.cyan}┃  ${colors.dim}›${colors.reset} ${colors.yellow}${cLine}${colors.reset}`);
      }
    }

    if (quoteStr) {
      const quoteLines = quoteStr.split(/\r?\n/);
      if (quoteLines.length <= 1) {
        lines.push(`${colors.cyan}┣➤${colors.reset} ${colors.white}Trích dẫn:${colors.reset}  ${colors.dim}"${quoteStr}"${colors.reset}`);
      } else {
        lines.push(`${colors.cyan}┣➤${colors.reset} ${colors.white}Trích dẫn:${colors.reset}`);
        for (const qLine of quoteLines) {
          lines.push(`${colors.cyan}┃  ${colors.dim}›${colors.reset} ${colors.dim}"${qLine}"${colors.reset}`);
        }
      }
    }

    lines.push(
      `${colors.cyan}┣➤${colors.reset} ${colors.white}Thời gian:${colors.reset}  ${colors.dim}${timeStr}${colors.reset}`,
      `${colors.bold}${colors.cyan}┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛${colors.reset}`
    );

    console.log(lines.join('\n'));
    return true;
  } catch (e) {
    return false;
  }
}

export default {
  name: 'console',
  version: '2.2.0',
  aliases: ['csl', 'terminal', 'logbox'],
  category: 'Quản trị',
  hasPermssion: 4,
  adminOnly: true,
  description: 'Bật/tắt hiển thị khung console viền đẹp toàn cục cho tất cả các nhóm & tin nhắn',
  usage: '!console [on | off | status]',
  cooldownMs: 1000,
  credits: 'Dũngkon & Niiozic',
  renderConsoleBox,

  async execute({ reply, args, config, userPermission, senderId }) {
    const adminIds = (config?.adminIds || []).map(String);
    const isBotAdmin = Number(userPermission) >= 4 || adminIds.includes(String(senderId));

    if (!isBotAdmin) {
      return reply('⛔ [Admin] Bạn không đủ quyền hạn để cấu hình console!');
    }

    const action = (args[0] || '').toLowerCase().trim();

    if (action === 'on' || action === 'bat' || action === 'enable') {
      global.consoleBoxEnabled = true;
      if (config) {
        config.consoleBoxEnabled = true;
        config.logging = true;
      }
      saveConsoleConfig(true, config);
      return reply(
        '✅ Đã BẬT khung console toàn cục (Global)!\n' +
        '━━━━━━━━━━━━━━━━━━━━\n' +
        '🌐 Phạm vi áp dụng:\n' +
        '• TẤT CẢ các nhóm & tin nhắn riêng (không phân biệt nhóm hay người dùng).\n' +
        '• TẤT CẢ loại tin nhắn: Lệnh (!), Phản hồi (reply), Tin nhắn thường & Sticker.\n' +
        '🛡️ Đã tích hợp tự động chống spam lag terminal (>25 tin/s tự ngắt tạm thời).'
      );
    }

    if (action === 'off' || action === 'tat' || action === 'disable') {
      global.consoleBoxEnabled = false;
      if (config) config.consoleBoxEnabled = false;
      saveConsoleConfig(false, config);
      return reply('🛑 Đã TẮT khung console toàn cục. Bot sẽ chuyển về định dạng log 1 dòng tiêu chuẩn.');
    }

    const statusText = global.consoleBoxEnabled !== false ? '🟢 ĐANG BẬT TOÀN CỤC (Áp dụng tất cả nhóm & người dùng)' : '🔴 ĐANG TẮT';
    return reply(
      `🖥️ [CẤU HÌNH CONSOLE TERMINAL]\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• Trạng thái: ${statusText}\n` +
      `• Phạm vi: Toàn bộ hệ thống bot (Mọi nhóm chat & tin nhắn riêng)\n` +
      `• Chống lag: Tự động ngắt ${COOLDOWN_SECONDS}s nếu vượt quá ${MAX_MSG_PER_SEC} tin/giây\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👉 Bật console toàn cục: ${config?.prefix || '!'}console on\n` +
      `👉 Tắt console: ${config?.prefix || '!'}console off`
    );
  },

  async handleEvent(params) {
    return renderConsoleBox(params);
  },
};
