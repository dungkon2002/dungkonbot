const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';

export const colors = {
  reset: RESET,
  bold: BOLD,
  dim: DIM,
  gray: '\x1b[90m',
  white: '\x1b[97m',
  red: '\x1b[38;5;196m',
  green: '\x1b[38;5;48m',
  yellow: '\x1b[38;5;220m',
  blue: '\x1b[38;5;39m',
  magenta: '\x1b[38;5;207m',
  cyan: '\x1b[38;5;51m',
  orange: '\x1b[38;5;208m',
  purple: '\x1b[38;5;141m',
  pink: '\x1b[38;5;213m',
};

const TAG_STYLES = {
  SYSTEM: { color: colors.cyan, icon: '🔵' },
  LOADER: { color: colors.magenta, icon: '📦' },
  AUTH: { color: colors.blue, icon: '🔑' },
  SOCKET: { color: colors.purple, icon: '🌐' },
  SUCCESS: { color: colors.green, icon: '🟢' },
  COMMAND: { color: colors.orange, icon: '⚡' },
  REPLY: { color: colors.pink, icon: '💬' },
  GROUP: { color: colors.cyan, icon: '👥' },
  PRIVATE: { color: colors.magenta, icon: '📩' },
  WARN: { color: colors.yellow, icon: '🟡' },
  ERROR: { color: colors.red, icon: '🔴' },
};

function getTimestamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function printLog(tag, args) {
  const meta = TAG_STYLES[tag] || { color: colors.cyan, icon: '🔵' };
  const stamp = `${colors.gray}[${getTimestamp()}]${RESET}`;
  const badge = `${BOLD}${meta.color}[${tag.padEnd(7)}]${RESET}`;
  const icon = meta.icon;
  console.log(`${stamp} ${badge} ${icon} `, ...args);
}

export const logger = {
  system: (...args) => printLog('SYSTEM', args),
  loader: (...args) => printLog('LOADER', args),
  auth: (...args) => printLog('AUTH', args),
  socket: (...args) => printLog('SOCKET', args),
  success: (...args) => printLog('SUCCESS', args),
  command: (...args) => printLog('COMMAND', args),
  reply: (...args) => printLog('REPLY', args),
  warn: (...args) => printLog('WARN', args),
  error: (...args) => printLog('ERROR', args),

  chatGroup({ groupName, groupId, senderName, senderId, text, quote } = {}) {
    const stamp = `${colors.gray}[${getTimestamp()}]${RESET}`;
    const badge = `${BOLD}${colors.cyan}[GROUP  ]${RESET}`;
    const gTitle = `${BOLD}${colors.cyan}[Nhóm: ${groupName || groupId}]${RESET}`;
    const who = `${BOLD}${colors.white}${senderName || senderId}${RESET} ${colors.gray}(${senderId})${RESET}`;
    const content = `${colors.yellow}"${text || ''}"${RESET}`;
    const qStr = quote?.msg ? ` ${colors.gray}↩️ [Quote: "${quote.msg.slice(0, 35)}..."]${RESET}` : '';
    console.log(`${stamp} ${badge} 👥 ${gTitle} ${who}: ${content}${qStr}`);
  },

  chatDirect({ senderName, senderId, text, quote } = {}) {
    const stamp = `${colors.gray}[${getTimestamp()}]${RESET}`;
    const badge = `${BOLD}${colors.magenta}[PRIVATE]${RESET}`;
    const label = `${BOLD}${colors.pink}[Tin Riêng]${RESET}`;
    const who = `${BOLD}${colors.white}${senderName || senderId}${RESET} ${colors.gray}(${senderId})${RESET}`;
    const content = `${colors.yellow}"${text || ''}"${RESET}`;
    const qStr = quote?.msg ? ` ${colors.gray}↩️ [Quote: "${quote.msg.slice(0, 35)}..."]${RESET}` : '';
    console.log(`${stamp} ${badge} 📩 ${label} ${who}: ${content}${qStr}`);
  },

  banner({ botName = 'BOT ZALO', prefix = '!', adminIds = [], botId = 'Đang kết nối...' } = {}) {
    const bar = '─'.repeat(54);
    console.log(`\n${colors.cyan}╭${bar}╮${RESET}`);
    console.log(`${colors.cyan}│${RESET}  ${BOLD}${colors.magenta}🤖 ${botName.toUpperCase()} • EDITION 2.0 (VOICE & VIDEO)${RESET}${' '.repeat(Math.max(1, 52 - (botName.length + 35)))}${colors.cyan}│${RESET}`);
    console.log(`${colors.cyan}│${RESET}  ${colors.gray}✦ Đồng bộ QR Login  ✦ Voice Zalo AAC  ✦ MP4 Video${RESET}     ${colors.cyan}│${RESET}`);
    console.log(`${colors.cyan}├${bar}┤${RESET}`);
    console.log(`${colors.cyan}│${RESET}  ${colors.white}✦ Prefix lệnh:${RESET}  ${BOLD}${colors.yellow}"${prefix}"${RESET}${' '.repeat(34)}${colors.cyan}│${RESET}`);
    console.log(`${colors.cyan}│${RESET}  ${colors.white}✦ Bot UID:${RESET}      ${colors.green}${botId || 'Chưa xác định'}${RESET}${' '.repeat(Math.max(1, 38 - String(botId).length))}${colors.cyan}│${RESET}`);
    const adminStr = adminIds.length ? `[${adminIds.join(', ')}]` : 'Chưa thiết lập';
    const shortAdmin = adminStr.length > 34 ? adminStr.slice(0, 31) + '...' : adminStr;
    console.log(`${colors.cyan}│${RESET}  ${colors.white}✦ Admin UIDs:${RESET}   ${colors.orange}${shortAdmin}${RESET}${' '.repeat(Math.max(1, 38 - shortAdmin.length))}${colors.cyan}│${RESET}`);
    console.log(`${colors.cyan}╰${bar}╯${RESET}\n`);
  },
};

