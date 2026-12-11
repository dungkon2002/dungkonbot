import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const localCredPath = fileURLToPath(new URL('./credentials.json', import.meta.url));
const rootCredPath = fileURLToPath(new URL('../credentials.json', import.meta.url));
const credentialsPath = existsSync(localCredPath) ? localCredPath : rootCredPath;

let ownId = null;
if (existsSync(credentialsPath)) {
  try {
    const cred = JSON.parse(readFileSync(credentialsPath, 'utf8'));
    ownId = cred.userId ?? null;
  } catch {
    // ignore
  }
}

export const botConfig = {
  // =========================================================================
  // 0. CHỌN THƯ VIỆN FCA (KẾT NỐI ZALO)
  // - 'web' : Dùng api-zalo (Giao thức Zalo Web - đăng nhập cookie.txt / quét mã QR)
  // - 'ios' : Dùng zca_ios-main (Giao thức Zalo iOS - đăng nhập SĐT + Mật khẩu / credentials.json)
  // =========================================================================
  fca: {
    type: 'web', // Đổi thành 'ios' hoặc 'web'
  },

  // =========================================================================
  // 1. THÔNG TIN ĐĂNG NHẬP ZALO (Dùng cho chế độ fca.type = 'ios')
  // Điền số điện thoại và mật khẩu Zalo của bạn vào đây.
  // Nếu forceLogin = false và đã có credentials.json, bot sẽ ưu tiên khôi phục phiên.
  // =========================================================================
  account: {
    phone: '',      // Số điện thoại (ví dụ: '0367281079' hoặc '+84367281079')
    password: '', // Mật khẩu Zalo
    forceLogin: true,        // Đặt là true nếu bạn muốn bắt buộc đăng nhập lại từ đầu
  },

  // =========================================================================
  // 2. CẤU HÌNH MẠNG
  // =========================================================================
  network: {
    // Ép dùng IPv4 (4) để tránh lỗi ENETUNREACH do mạng/nhà mạng không có IPv6
    family: 4,
  },

  // =========================================================================
  // 3. CẤU HÌNH BOT & LỆNH
  // =========================================================================
  // Tên hiển thị của bot
  botName: 'Dũngkon',

  // Tiền tố lệnh (Prefix), ví dụ: !ping, !help, !dice
  prefix: '!',

  // Danh sách ID Admin (Level 4: Toàn quyền quản trị Bot)
  adminIds: [
    '7579754125551410699', // UID của bạn 
    ...(ownId ? [String(ownId)] : []),
  ],

  // Danh sách ID Người điều hành (Level 3: Điều hành / Moderator Bot)
  operatorIds: [],

  // Tự động bỏ qua tin nhắn do chính bot gửi (tránh lặp vô hạn)
  ignoreSelf: true,

  // Cho phép chính chủ tài khoản tự gõ lệnh test (ví dụ mở Zalo trên điện thoại gõ !ping vào Cloud của tôi)
  allowSelfCommands: true,

  // Cooldown mặc định giữa các lệnh của mỗi người dùng (tính bằng mili-giây)
  defaultCooldownMs: 1500,

  // Tự động kết nối lại socket khi mất kết nối
  autoReconnect: true,

  // Hiển thị log debug chi tiết trong console
  logging: true,

  // Hiển thị khung console viền đẹp toàn cục cho tất cả nhóm & tin nhắn
  consoleBoxEnabled: true,

  // =========================================================================
  // 4. WEB GAME 3D (!city) - LOCAL / CLOUDFLARE TUNNEL / SERVER
  // - Test local: để trống publicUrl -> tự dùng http://localhost:<port>
  // - Chạy Cloudflare Tunnel / VPS: điền https://domain-cua-ban.com
  // =========================================================================
  webGame: {
    enabled: true,
    port: 3080,
    publicUrl: '',
  },

  // =========================================================================
  // 5. CẤU HÌNH API & API KEY DÙNG CHUNG
  // - Thay đổi apiKey (hoặc baseUrl) tại đây để áp dụng cho toàn bộ lệnh
  // =========================================================================
  api: {
    baseUrl: 'https://heohong.site',
    fallbackBaseUrl: 'https://dungkon.lol',
    apiKey: '',
  },
};

// Tự động khôi phục các cài đặt tùy chỉnh đã lưu từ lệnh !config (nếu có)
const persistentConfigPath = fileURLToPath(new URL('./data/bot_config.json', import.meta.url));
if (existsSync(persistentConfigPath)) {
  try {
    const saved = JSON.parse(readFileSync(persistentConfigPath, 'utf8'));
    if (saved && typeof saved === 'object') {
      if (saved.botName) botConfig.botName = saved.botName;
      if (saved.prefix) botConfig.prefix = saved.prefix;
      if (saved.fca?.type === 'ios' || saved.fca?.type === 'web') {
        botConfig.fca = { ...botConfig.fca, type: saved.fca.type };
      } else if (saved.fcaType === 'ios' || saved.fcaType === 'web') {
        botConfig.fca = { ...botConfig.fca, type: saved.fcaType };
      }
      if (Array.isArray(saved.adminIds) && saved.adminIds.length > 0) {
        const merged = new Set([
          ...saved.adminIds.map(String),
          ...(ownId ? [String(ownId)] : []),
        ]);
        botConfig.adminIds = Array.from(merged);
      }
      if (Array.isArray(saved.operatorIds)) {
        botConfig.operatorIds = Array.from(new Set(saved.operatorIds.map(String)));
      }
      if (typeof saved.ignoreSelf === 'boolean') botConfig.ignoreSelf = saved.ignoreSelf;
      if (typeof saved.allowSelfCommands === 'boolean') botConfig.allowSelfCommands = saved.allowSelfCommands;
      if (typeof saved.defaultCooldownMs === 'number') botConfig.defaultCooldownMs = saved.defaultCooldownMs;
      if (typeof saved.logging === 'boolean') botConfig.logging = saved.logging;
      if (typeof saved.consoleBoxEnabled === 'boolean') botConfig.consoleBoxEnabled = saved.consoleBoxEnabled;
      if (typeof saved.autoReconnect === 'boolean') botConfig.autoReconnect = saved.autoReconnect;
      if (saved.webGame && typeof saved.webGame === 'object') {
        botConfig.webGame = {
          ...botConfig.webGame,
          ...saved.webGame,
        };
      }
    }
  } catch {
    // Bỏ qua lỗi đọc file
  }
}

if (typeof global.consoleBoxEnabled === 'undefined') {
  global.consoleBoxEnabled = botConfig.consoleBoxEnabled !== false;
}

/**
 * Lấy API key dùng chung từ botConfig.api
 */
export function getApiKey() {
  return String(botConfig.api?.apiKey || '').trim();
}

/**
 * Lấy base URL API dùng chung (primary hoặc fallback)
 */
export function getApiBaseUrl({ useFallback = false } = {}) {
  const raw = useFallback
    ? (botConfig.api?.fallbackBaseUrl || botConfig.api?.baseUrl || 'https://dungkon.lol')
    : (botConfig.api?.baseUrl || 'https://heohong.site');
  return String(raw).trim().replace(/\/+$/, '');
}

/**
 * Tạo URL đầy đủ tới endpoint API kèm query params và apikey từ config.js
 */
export function buildApiUrl(endpointPath, params = {}, { useFallback = false, includeApiKey = true } = {}) {
  const base = getApiBaseUrl({ useFallback });
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  const url = new URL(`${base}${cleanPath}`);

  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, String(value));
    }
  }

  if (includeApiKey) {
    const apiKey = getApiKey();
    if (apiKey) {
      url.searchParams.set('apikey', apiKey);
    }
  }

  return url.toString();
}
