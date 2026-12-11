import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import { URL, fileURLToPath } from 'node:url';
import { buildApiUrl } from '../../config.js';

const configPath = fileURLToPath(new URL('../../data/nongtrai_data.json', import.meta.url));

const CHANNELS = {
  hatgiong: {
    id: 1,
    key: 'hatgiong',
    name: 'Hạt giống',
    icon: '🥕',
    channelParam: 'seeds',
    type: 'shop',
    category: 'seeds',
    itemsKey: 'seedsInStock',
    totalKey: 'seedsCount',
  },
  congcu: {
    id: 2,
    key: 'congcu',
    name: 'Công cụ',
    icon: '🛠️',
    channelParam: 'tools',
    type: 'shop',
    category: 'tools',
    itemsKey: 'toolsInStock',
    totalKey: 'toolsCount',
  },
  thoitiet: {
    id: 3,
    key: 'thoitiet',
    name: 'Thời tiết',
    icon: '⛅',
    channelParam: 'weather',
    type: 'weather',
    category: 'weather',
  },
};

function getChannelUrl(channel) {
  return buildApiUrl('/cowa/stream', { channel: channel.channelParam });
}

const WEATHER_ICONS = {
  nang_nong: '☀️',
  nang: '☀️',
  mua: '🌧️',
  bao: '⛈️',
  suong_mu: '🌫️',
  cuc_quang: '🌌',
  anh_trang: '🌕',
  suong_som: '🌁',
  gio_cat: '🌪️',
  gio: '💨',
  tuyet: '❄️',
  bao_tuyet: '🌨️',
};

// Danh mục chuẩn các loại hạt giống (quả), nông cụ và thời tiết từ Cowa
const SEEDS_CATALOG = [
  { name: 'Hạt cà rốt', key: 'seed_52000001', grade: 1, aliases: ['cà rốt', 'ca rot', 'carrot'] },
  { name: 'Hạt dâu tây', key: 'seed_52000002', grade: 1, aliases: ['dâu tây', 'dau tay', 'dâu', 'dau', 'strawberry'] },
  { name: 'Hạt việt quất', key: 'seed_52000003', grade: 1, aliases: ['việt quất', 'viet quat', 'blueberry'] },
  { name: 'Hạt nấm', key: 'seed_52000014', grade: 2, aliases: ['nấm', 'nam', 'mushroom'] },
  { name: 'Hạt bắp', key: 'seed_52000005', grade: 2, aliases: ['bắp', 'bap', 'ngô', 'ngo', 'corn'] },
  { name: 'Hạt cà chua', key: 'seed_52000004', grade: 2, aliases: ['cà chua', 'ca chua', 'tomato'] },
  { name: 'Hạt giống xương rồng Saguaro', key: 'seed_52000011', grade: 3, aliases: ['xương rồng saguaro', 'xuong rong saguaro', 'saguaro'] },
  { name: 'Hạt táo', key: 'seed_52000008', grade: 3, aliases: ['táo', 'tao', 'apple'] },
  { name: 'Hạt nho', key: 'seed_52000013', grade: 3, aliases: ['nho', 'grape'] },
  { name: 'Hạt bí ngô', key: 'seed_52000007', grade: 4, aliases: ['bí ngô', 'bi ngo', 'bí đỏ', 'bi do', 'pumpkin'] },
  { name: 'Hạt dưa hấu', key: 'seed_52000006', grade: 4, aliases: ['dưa hấu', 'dua hau', 'watermelon'] },
  { name: 'Hạt xoài', key: 'seed_52000012', grade: 4, aliases: ['xoài', 'xoai', 'mango'] },
  { name: 'Hạt dừa', key: 'seed_52000010', grade: 4, aliases: ['dừa', 'dua', 'coconut'] },
  { name: 'Hạt khế', key: 'seed_52000017', grade: 5, aliases: ['khế', 'khe', 'starfruit'] },
  { name: 'Hạt táo đường', key: 'seed_52000016', grade: 5, aliases: ['táo đường', 'tao duong', 'sugar apple'] },
  { name: 'Hạt cây đậu', key: 'seed_52000015', grade: 5, aliases: ['cây đậu', 'cay dau', 'đậu', 'dau', 'bean'] },
  { name: 'Hạt giống đu đủ', key: 'seed_52000053', grade: 4, aliases: ['đu đủ', 'du du', 'papaya'] },
  { name: 'Hạt giống sung', key: 'seed_52000054', grade: 2, aliases: ['sung', 'fig'] },
  { name: 'Hạt giống mãng cầu', key: 'seed_52000055', grade: 3, aliases: ['mãng cầu', 'mang cau', 'na', 'soursop'] },
  { name: 'Hạt anh đào', key: 'seed_52000048', grade: 2, aliases: ['anh đào', 'anh dao', 'cherry'] },
  { name: 'Hạt giống xương rồng gai vàng', key: 'seed_52000060', grade: 3, aliases: ['xương rồng gai vàng', 'xuong rong gai vang', 'golden barrel'] },
  { name: 'Hạt giống xương rồng lê gai', key: 'seed_52000061', grade: 3, aliases: ['xương rồng lê gai', 'xuong rong le gai', 'paddle cactus'] },
  { name: 'Hạt giống xương rồng Cholla', key: 'seed_52000062', grade: 3, aliases: ['xương rồng cholla', 'xuong rong cholla'] },
  { name: 'Hạt bí ngô Halloween', key: 'seed_52000065', grade: 4, aliases: ['bí ngô halloween', 'bi ngo halloween'] },
  { name: 'Hạt cây bóng tối', key: 'seed_52000066', grade: 4, aliases: ['cây bóng tối', 'cay bong toi', 'bóng tối', 'bong toi', 'shadow tree'] },
  { name: 'Hạt khoai lang', key: 'seed_52000067', grade: 3, aliases: ['khoai lang', 'sweet potato'] },
  { name: 'Hạt khoai tây', key: 'seed_52000068', grade: 2, aliases: ['khoai tây', 'khoai tay', 'potato'] },
  { name: 'Hạt củ cải', key: 'seed_52000069', grade: 1, aliases: ['củ cải', 'cu cai', 'radish'] },
  { name: 'Hạt giống hạt dẻ', key: 'seed_52000071', grade: 3, aliases: ['hạt dẻ', 'hat de', 'chestnut'] },
  { name: 'Hạt cây phong', key: 'seed_52000072', grade: 5, aliases: ['cây phong', 'cay phong', 'phong', 'maple'] },
  { name: 'Hạt lúa', key: 'seed_52000073', grade: 4, aliases: ['lúa', 'lua', 'gạo', 'gao', 'rice'] },
  { name: 'Hạt phượng tím', key: 'seed_52000075', grade: 3, aliases: ['phượng tím', 'phuong tim', 'jacaranda'] },
  { name: 'Hạt cây bao báp', key: 'seed_52000076', grade: 5, aliases: ['cây bao báp', 'cay bao bap', 'bao báp', 'bao bap', 'baobab'] },
  { name: 'Hạt cúc vạn thọ (cam)', key: 'seed_52102110', grade: 2, aliases: ['cúc vạn thọ', 'cuc van tho', 'marigold'] },
];

const TOOLS_CATALOG = [
  { name: 'Bảo vệ trái', key: 'tool_54030001', grade: 1, aliases: ['bảo vệ trái', 'bao ve trai', 'khoá trái', 'khoa trai', 'fruit protection'] },
  { name: 'Ống bơm sạch', key: 'tool_54020001', grade: 1, aliases: ['ống bơm sạch', 'ong bom sach', 'ống bơm', 'ong bom', 'bơm', 'syringe'] },
  { name: 'Vòi tưới thường', key: 'tool_54000001', grade: 1, aliases: ['vòi tưới thường', 'voi tuoi thuong', 'vòi tưới', 'voi tuoi', 'tưới', 'sprinkler'] },
  { name: 'Xẻng', key: 'tool_54050001', grade: 1, aliases: ['xẻng', 'xeng', 'shovel'] },
  { name: 'Xẻng bứng cây', key: 'tool_54040001', grade: 1, aliases: ['xẻng bứng cây', 'xeng bung cay', 'bứng cây', 'bung cay', 'trowel'] },
];

const WEATHER_CATALOG = [
  { name: 'Bão Tuyết', key: 'weather_bang', icon: '🌨️', aliases: ['bão tuyết', 'bao tuyet', 'blizzard'] },
  { name: 'Cực Quang', key: 'weather_cuc', icon: '🌌', aliases: ['cực quang', 'cuc quang', 'aurora'] },
  { name: 'Mưa Rào', key: 'weather_mua', icon: '🌧️', aliases: ['mưa rào', 'mua rao', 'mưa', 'mua', 'rain'] },
  { name: 'Mưa Bão', key: 'weather_bao', icon: '⛈️', aliases: ['mưa bão', 'mua bao', 'bão', 'bao', 'sấm sét', 'sam set', 'thunderstorm'] },
  { name: 'Nắng Nóng', key: 'weather_nang', icon: '☀️', aliases: ['nắng nóng', 'nang nong', 'nắng', 'nang', 'heatwave'] },
  { name: 'Gió Cát', key: 'weather_cat', icon: '🌪️', aliases: ['gió cát', 'gio cat', 'sandstorm'] },
  { name: 'Ánh Trăng', key: 'weather_trang', icon: '🌕', aliases: ['ánh trăng', 'anh trang', 'trăng', 'trang', 'moonlight'] },
  { name: 'Tuyết', key: 'weather_tuyet', icon: '❄️', aliases: ['tuyết', 'tuyet', 'snow'] },
  { name: 'Sương Mù', key: 'weather_suongmu', icon: '🌫️', aliases: ['sương mù', 'suong mu', 'fog'] },
  { name: 'Sương Sớm', key: 'weather_suongsom', icon: '🌁', aliases: ['sương sớm', 'suong som', 'morning mist'] },
  { name: 'Gió', key: 'weather_gio', icon: '💨', aliases: ['gió', 'gio', 'wind'] },
];

function removeAccents(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function stripItemPrefix(str) {
  return String(str || '')
    .replace(/^(hạt\s+giống|hạt\s+cây|hạt|cây)\s+/i, '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim();
}

// Tìm kiếm đối tượng trong danh mục từ từ khóa nhập vào của người dùng
function matchCatalogItem(rawQuery) {
  const q = String(rawQuery || '').trim();
  if (!q) return null;

  const lowerQ = q.toLowerCase();
  const unaccentQ = removeAccents(lowerQ);
  const strippedUnaccentQ = removeAccents(stripItemPrefix(lowerQ));

  // 1. Kiểm tra trong hạt giống
  for (const item of SEEDS_CATALOG) {
    const itemLower = item.name.toLowerCase();
    const itemUnaccent = removeAccents(itemLower);
    const itemStripped = removeAccents(stripItemPrefix(itemLower));

    if (itemLower === lowerQ || itemUnaccent === unaccentQ || itemStripped === strippedUnaccentQ) {
      return { ...item, category: 'seeds', categoryName: 'Hạt giống (Quả)' };
    }
    if (item.aliases && item.aliases.some((a) => a.toLowerCase() === lowerQ || removeAccents(a) === unaccentQ)) {
      return { ...item, category: 'seeds', categoryName: 'Hạt giống (Quả)' };
    }
  }

  // 2. Kiểm tra trong nông cụ
  for (const item of TOOLS_CATALOG) {
    const itemLower = item.name.toLowerCase();
    const itemUnaccent = removeAccents(itemLower);

    if (itemLower === lowerQ || itemUnaccent === unaccentQ) {
      return { ...item, category: 'tools', categoryName: 'Nông cụ' };
    }
    if (item.aliases && item.aliases.some((a) => a.toLowerCase() === lowerQ || removeAccents(a) === unaccentQ)) {
      return { ...item, category: 'tools', categoryName: 'Nông cụ' };
    }
  }

  // 3. Kiểm tra trong thời tiết
  for (const item of WEATHER_CATALOG) {
    const itemLower = item.name.toLowerCase();
    const itemUnaccent = removeAccents(itemLower);

    if (itemLower === lowerQ || itemUnaccent === unaccentQ) {
      return { ...item, category: 'weather', categoryName: 'Thời tiết' };
    }
    if (item.aliases && item.aliases.some((a) => a.toLowerCase() === lowerQ || removeAccents(a) === unaccentQ)) {
      return { ...item, category: 'weather', categoryName: 'Thời tiết' };
    }
  }

  // 4. Tìm kiếm tương đối (chứa chuỗi)
  for (const item of SEEDS_CATALOG) {
    const itemUnaccent = removeAccents(item.name);
    const itemStripped = removeAccents(stripItemPrefix(item.name));
    if (itemUnaccent.includes(unaccentQ) || itemStripped.includes(strippedUnaccentQ)) {
      return { ...item, category: 'seeds', categoryName: 'Hạt giống (Quả)' };
    }
  }
  for (const item of TOOLS_CATALOG) {
    const itemUnaccent = removeAccents(item.name);
    if (itemUnaccent.includes(unaccentQ)) {
      return { ...item, category: 'tools', categoryName: 'Nông cụ' };
    }
  }
  for (const item of WEATHER_CATALOG) {
    const itemUnaccent = removeAccents(item.name);
    if (itemUnaccent.includes(unaccentQ)) {
      return { ...item, category: 'weather', categoryName: 'Thời tiết' };
    }
  }

  return null;
}

// Kiểm tra 1 vật phẩm cửa hàng có khớp với tên theo dõi hay không
function isItemMatchedWithFilter(item, targetName) {
  if (!item || !targetName) return false;
  const itemName = item.vi || item.name || '';
  if (itemName.toLowerCase() === targetName.toLowerCase()) return true;

  const u1 = removeAccents(itemName);
  const u2 = removeAccents(targetName);
  if (u1 === u2) return true;

  const s1 = removeAccents(stripItemPrefix(itemName));
  const s2 = removeAccents(stripItemPrefix(targetName));
  return s1 === s2;
}

// Chuẩn hóa cấu hình nhóm từ JSON
function getThreadEntry(tid) {
  const tidStr = String(tid);
  const raw = global.nongtraiSSE?.activeThreads?.[tidStr];
  if (!raw) {
    return {
      channels: [],
      filter: { seeds: [], tools: [], weather: [] },
    };
  }
  if (Array.isArray(raw)) {
    return {
      channels: [...new Set(raw.filter((k) => CHANNELS[k]))],
      filter: { seeds: [], tools: [], weather: [] },
    };
  }
  return {
    channels: Array.isArray(raw.channels) ? [...new Set(raw.channels.filter((k) => CHANNELS[k]))] : [],
    filter: {
      seeds: Array.isArray(raw.filter?.seeds) ? [...new Set(raw.filter.seeds)] : [],
      tools: Array.isArray(raw.filter?.tools) ? [...new Set(raw.filter.tools)] : [],
      weather: Array.isArray(raw.filter?.weather) ? [...new Set(raw.filter.weather)] : [],
    },
  };
}

// Đọc cấu hình (hỗ trợ chuyển đổi từ định dạng cũ [threadID, ...] hoặc { threads, types })
function loadConfig() {
  if (!fs.existsSync(configPath)) {
    try {
      fs.writeFileSync(configPath, JSON.stringify({ threads: {}, types: {} }, null, 2), 'utf8');
    } catch (_) {}
    return { threads: {}, types: {} };
  }
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw);
    const resultThreads = {};
    let resultTypes = {};

    if (parsed && typeof parsed === 'object') {
      if (parsed.types && typeof parsed.types === 'object') {
        resultTypes = { ...parsed.types };
      }
      const threadsSource = parsed.threads || parsed;
      if (Array.isArray(threadsSource)) {
        threadsSource.forEach((id) => {
          resultThreads[String(id)] = {
            channels: Object.keys(CHANNELS),
            filter: { seeds: [], tools: [], weather: [] },
          };
        });
      } else if (typeof threadsSource === 'object') {
        Object.entries(threadsSource).forEach(([tid, val]) => {
          if (tid === 'threads' || tid === 'types') return;
          if (Array.isArray(val)) {
            resultThreads[String(tid)] = {
              channels: val.filter((k) => CHANNELS[k]),
              filter: { seeds: [], tools: [], weather: [] },
            };
          } else if (val && typeof val === 'object') {
            resultThreads[String(tid)] = {
              channels: Array.isArray(val.channels) ? val.channels.filter((k) => CHANNELS[k]) : [],
              filter: {
                seeds: Array.isArray(val.filter?.seeds) ? val.filter.seeds : [],
                tools: Array.isArray(val.filter?.tools) ? val.filter.tools : [],
                weather: Array.isArray(val.filter?.weather) ? val.filter.weather : [],
              },
            };
          }
        });
      }
    }

    return { threads: resultThreads, types: resultTypes };
  } catch (e) {
    console.error('[Nông Trại] Lỗi đọc config:', e.message);
    return { threads: {}, types: {} };
  }
}

// Lưu cấu hình
function saveConfig() {
  try {
    const dataDir = path.dirname(configPath);
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    const payload = {
      threads: global.nongtraiSSE.activeThreads || {},
      types: global.nongtraiSSE.threadTypes || {},
    };
    fs.writeFileSync(configPath, JSON.stringify(payload, null, 2), 'utf8');
  } catch (e) {
    console.error('[Nông Trại] Lỗi lưu config:', e.message);
  }
}

// Khởi tạo state toàn cục
const initialConfig = loadConfig();
if (!global.nongtraiSSE) {
  global.nongtraiSSE = {
    activeThreads: initialConfig.threads,
    threadTypes: initialConfig.types,
    streams: {
      hatgiong: { req: null, initialized: false, lastUpdatedAt: null, lastData: null, reconnectTimer: null },
      congcu: { req: null, initialized: false, lastUpdatedAt: null, lastData: null, reconnectTimer: null },
      thoitiet: { req: null, initialized: false, lastUpdatedAt: null, lastData: null, reconnectTimer: null },
    },
    api: null,
  };
} else {
  if (!global.nongtraiSSE.activeThreads) {
    global.nongtraiSSE.activeThreads = initialConfig.threads;
  }
  if (!global.nongtraiSSE.threadTypes) {
    global.nongtraiSSE.threadTypes = initialConfig.types;
  }
  if (!global.nongtraiSSE.streams) {
    global.nongtraiSSE.streams = {
      hatgiong: { req: null, initialized: false, lastUpdatedAt: null, lastData: null, reconnectTimer: null },
      congcu: { req: null, initialized: false, lastUpdatedAt: null, lastData: null, reconnectTimer: null },
      thoitiet: { req: null, initialized: false, lastUpdatedAt: null, lastData: null, reconnectTimer: null },
    };
  }
}

// Quản lý các phiên tương tác reply menu
const nongtraiSessions = new Map();

// Hàm định dạng thời gian Việt Nam (chuẩn ISO sang HH:mm:ss DD/MM/YYYY)
function formatVNTime(timestamp, mode = 'full') {
  const d = new Date(timestamp);
  const options = {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  };
  if (mode === 'full') {
    options.day = '2-digit';
    options.month = '2-digit';
    options.year = 'numeric';
  }
  const parts = new Intl.DateTimeFormat('vi-VN', options).formatToParts(d);
  const map = {};
  parts.forEach((p) => { map[p.type] = p.value; });
  if (mode === 'time') {
    return `${map.hour}:${map.minute}`;
  }
  return `${map.hour}:${map.minute}:${map.second} ${map.day}/${map.month}/${map.year}`;
}

// Kết nối SSE cho 1 kênh
function connectChannelSse(url, onData, onError) {
  const u = new URL(url);
  const lib = u.protocol === 'https:' ? https : http;
  const state = { suppressManualError: false };

  const req = lib.request(
    {
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: `${u.pathname}${u.search}`,
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'Cache-Control': 'no-cache',
        'User-Agent': 'BotE2EE/3.0.0',
      },
    },
    (res) => {
      if (res.statusCode && (res.statusCode < 200 || res.statusCode >= 300)) {
        if (onError) onError(new Error(`HTTP ${res.statusCode}`));
        res.resume();
        return;
      }
      res.setEncoding('utf8');
      let buf = '';
      res.on('data', (chunk) => {
        buf += chunk;
        let sep;
        while ((sep = buf.indexOf('\n\n')) !== -1) {
          const block = buf.slice(0, sep).trim();
          buf = buf.slice(sep + 2);
          if (block.startsWith(':')) continue; // Bỏ qua heartbeat

          const lines = block.split('\n');
          const eventLine = lines.find((l) => l.startsWith('event:'));
          const eventName = eventLine ? eventLine.slice(6).trim() : 'message';
          const dataLine = lines.find((l) => l.startsWith('data:'));
          if (!dataLine) continue;
          const dataText = dataLine.slice(5).trim();
          if (!dataText) continue;

          try {
            onData(JSON.parse(dataText), eventName);
          } catch (e) {
            if (onError) onError(e);
          }
        }
      });
      res.on('error', (e) => {
        if (!state.suppressManualError && onError) onError(e);
      });
      res.on('end', () => {
        if (!state.suppressManualError && onError) onError(new Error('Kết nối SSE bị máy chủ đóng'));
      });
    }
  );

  req._suppressManualError = state;
  req.on('error', (e) => {
    if (!state.suppressManualError && onError) onError(e);
  });
  req.end();
  return req;
}

// Kiểm tra payload có đúng phần dữ liệu của kênh hay không
function isChannelPayloadValid(channelKey, payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (channelKey === 'thoitiet') {
    return !!(payload.weather && payload.weather.regions && Object.keys(payload.weather.regions).length);
  }
  const info = CHANNELS[channelKey];
  const summary = payload.inStockSummary;
  return !!(summary && Array.isArray(summary[info.itemsKey]));
}

// Định dạng thông báo cửa hàng thông thường (tất cả mặt hàng)
function formatShopMessage(channelKey, payload) {
  const info = CHANNELS[channelKey];
  const timeStr = payload.lastSync ? formatVNTime(payload.lastSync) : formatVNTime(Date.now());
  const summary = payload.inStockSummary || {};
  const items = Array.isArray(summary[info.itemsKey]) ? summary[info.itemsKey] : [];
  const inStock = summary[`${info.itemsKey}Count`] !== undefined ? summary[`${info.itemsKey}Count`] : items.length;
  const catalogTotal = payload[info.totalKey];

  let msg = `🛒 [ NÔNG TRẠI - CỬA HÀNG ${info.name.toUpperCase()} ] ${info.icon}\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `⏰ Đồng bộ: ${timeStr}\n`;
  msg += `📦 Đang bán: ${inStock}${catalogTotal !== undefined ? ` / Tổng: ${catalogTotal}` : ''}\n\n`;

  if (items.length === 0) {
    msg += catalogTotal ? `Hiện tất cả mặt hàng đã hết hàng.\n` : `Hiện không có mặt hàng nào trong kho.\n`;
  } else {
    items.forEach((it, idx) => {
      const name = it.vi || it.name || `Vật phẩm #${it.id}`;
      const qty = it.stock !== undefined ? it.stock : (it.quantity !== undefined ? it.quantity : 'N/A');
      const grade = it.grade ? ` (Bậc ${it.grade})` : '';
      msg += `${idx + 1}. ${it.category === 'tools' ? '🛠️' : '🌱'} ${name} — SL: ${qty}${grade}\n`;
    });
  }
  msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `💡 Cửa hàng vừa nhập hàng mới, nhanh tay vào gom ngay!`;
  return msg;
}

// Định dạng thông báo cửa hàng khi CÓ BỘ LỌC (được set các loại hạt hoặc công cụ cụ thể)
function formatFilteredShopMessage(channelKey, payload, matchedItems) {
  const info = CHANNELS[channelKey];
  const timeStr = payload.lastSync ? formatVNTime(payload.lastSync) : formatVNTime(Date.now());
  const summary = payload.inStockSummary || {};
  const items = Array.isArray(summary[info.itemsKey]) ? summary[info.itemsKey] : [];

  let msg = `🛒 [ NÔNG TRẠI - THÔNG BÁO THEO YÊU CẦU ] ${info.icon}\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `⏰ Đồng bộ: ${timeStr}\n\n`;
  msg += `🎯 MẶT HÀNG BẠN THEO DÕI ĐANG CÓ HÀNG:\n`;

  matchedItems.forEach((it) => {
    const name = it.vi || it.name || `Vật phẩm #${it.id}`;
    const qty = it.stock !== undefined ? it.stock : (it.quantity !== undefined ? it.quantity : 'N/A');
    const grade = it.grade ? ` (Bậc ${it.grade})` : '';
    msg += `✨ ${it.category === 'tools' ? '🛠️' : '🌱'} ${name} — SL: ${qty}${grade}\n`;
  });

  const otherInStock = items.filter((it) => (it.stock > 0 || it.quantity > 0) && !matchedItems.some((m) => m.id === it.id || m.key === it.key));
  if (otherInStock.length > 0) {
    msg += `\n📦 Các mặt hàng khác cũng đang bán:\n`;
    otherInStock.slice(0, 6).forEach((it) => {
      const name = it.vi || it.name || `Vật phẩm #${it.id}`;
      const qty = it.stock !== undefined ? it.stock : (it.quantity !== undefined ? it.quantity : 'N/A');
      msg += `• ${name} (SL: ${qty})\n`;
    });
    if (otherInStock.length > 6) {
      msg += `• ...và ${otherInStock.length - 6} mặt hàng khác.\n`;
    }
  }

  msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `💡 Nhanh tay vào game gom ngay kẻo hết nhé!`;
  return msg;
}

// Định dạng thông báo thời tiết thông thường (tất cả các khu vực)
function formatWeatherMessage(payload) {
  const weather = payload.weather || {};
  const updatedAt = weather.updatedAt || (payload.lastSync ? Date.parse(payload.lastSync) : Date.now());
  const timeStr = formatVNTime(updatedAt);
  const nowSec = Math.floor(Date.now() / 1000);
  const fmt = (ts) => formatVNTime(ts * 1000, 'time');
  const places = weather.places || {};
  const regions = weather.regions || {};

  let msg = `⛅ [ NÔNG TRẠI - DỰ BÁO THỜI TIẾT ] 🌾\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `⏰ Cập nhật: ${timeStr}\n`;

  const entries = Object.entries(regions);
  if (entries.length === 0) {
    msg += `🌡️ Chưa có dữ liệu thời tiết.\n`;
  }

  entries.forEach(([regionKey, region]) => {
    const regionName = region.name || places[regionKey] || regionKey;
    const slots = Array.isArray(region.weather) ? region.weather : (Array.isArray(region.schedule) ? region.schedule : []);
    const current = slots.find((s) => (s.start_ts || s.startTs) <= nowSec && (s.end_ts || s.endTs) > nowSec);
    const next = slots
      .filter((s) => (s.start_ts || s.startTs) > nowSec)
      .sort((a, b) => (a.start_ts || a.startTs) - (b.start_ts || b.startTs))[0];

    msg += `\n🗺️ ${regionName}\n`;
    if (current) {
      const ic = WEATHER_ICONS[current.key] || WEATHER_ICONS[current.name] || '🌤️';
      msg += `   🌡️ Hiện tại: ${ic} ${current.name}${current.variant ? ` (${current.variant})` : ''} · đến ${fmt(current.end_ts || current.endTs)}\n`;
    } else {
      msg += `   🌡️ Hiện tại: ☀️ Bình thường\n`;
    }
    if (next) {
      const ic = WEATHER_ICONS[next.key] || WEATHER_ICONS[next.name] || '⚡';
      msg += `   🔮 Sắp tới: ${ic} ${next.name}${next.variant ? ` (${next.variant})` : ''} · ${fmt(next.start_ts || next.startTs)} ➔ ${fmt(next.end_ts || next.endTs)}\n`;
    } else {
      msg += `   🔮 Sắp tới: Chưa có dữ liệu\n`;
    }
  });

  msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `💡 Chú ý thời tiết để bảo vệ nông sản và gia súc kịp thời!`;
  return msg;
}

// Định dạng thông báo thời tiết khi CÓ BỘ LỌC (được set thời tiết cụ thể)
function formatFilteredWeatherMessage(payload, matchedEvents) {
  const weather = payload.weather || {};
  const updatedAt = weather.updatedAt || (payload.lastSync ? Date.parse(payload.lastSync) : Date.now());
  const timeStr = formatVNTime(updatedAt);
  const fmt = (ts) => formatVNTime(ts * 1000, 'time');

  let msg = `⛅ [ NÔNG TRẠI - BÁO ĐỘNG THỜI TIẾT THEO YÊU CẦU ] 🌾\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `⏰ Cập nhật: ${timeStr}\n\n`;
  msg += `🎯 THỜI TIẾT BẠN THEO DÕI SẮP/ĐANG XUẤT HIỆN:\n`;

  matchedEvents.forEach((ev) => {
    const ic = WEATHER_ICONS[ev.key] || WEATHER_ICONS[ev.name] || '⚡';
    const status = ev.isCurrent ? '🔥 Đang diễn ra' : '⏰ Sắp tới';
    msg += `\n✨ ${ic} ${ev.name}${ev.variant ? ` (${ev.variant})` : ''}\n`;
    msg += `   📍 Khu vực: ${ev.regionName}\n`;
    msg += `   ${status}: ${fmt(ev.startTs)} ➔ ${fmt(ev.endTs)}\n`;
  });

  msg += `\n━━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `💡 Hãy chuẩn bị nông cụ và hạt giống phù hợp để nhận hiệu ứng tốt nhất!`;
  return msg;
}

// Tạo nội dung thông báo riêng biệt cho từng thread theo cấu hình lọc của thread đó
function formatNotificationForThread(channelKey, payload, threadFilter) {
  if (!isChannelPayloadValid(channelKey, payload)) return null;

  // 1. Kênh Hạt giống
  if (channelKey === 'hatgiong') {
    const seedFilters = (threadFilter && Array.isArray(threadFilter.seeds)) ? threadFilter.seeds : [];
    if (seedFilters.length === 0) {
      return formatShopMessage(channelKey, payload);
    }

    const summary = payload.inStockSummary || {};
    const items = Array.isArray(summary.seedsInStock) ? summary.seedsInStock : [];
    const inStockItems = items.filter((it) => (it.stock > 0 || it.quantity > 0));

    const matched = inStockItems.filter((it) => {
      return seedFilters.some((targetName) => isItemMatchedWithFilter(it, targetName));
    });

    if (matched.length === 0) return null; // Không có hạt giống nào đang theo dõi còn hàng
    return formatFilteredShopMessage(channelKey, payload, matched);
  }

  // 2. Kênh Công cụ
  if (channelKey === 'congcu') {
    const toolFilters = (threadFilter && Array.isArray(threadFilter.tools)) ? threadFilter.tools : [];
    if (toolFilters.length === 0) {
      return formatShopMessage(channelKey, payload);
    }

    const summary = payload.inStockSummary || {};
    const items = Array.isArray(summary.toolsInStock) ? summary.toolsInStock : [];
    const inStockItems = items.filter((it) => (it.stock > 0 || it.quantity > 0));

    const matched = inStockItems.filter((it) => {
      return toolFilters.some((targetName) => isItemMatchedWithFilter(it, targetName));
    });

    if (matched.length === 0) return null; // Không có nông cụ nào đang theo dõi còn hàng
    return formatFilteredShopMessage(channelKey, payload, matched);
  }

  // 3. Kênh Thời tiết
  if (channelKey === 'thoitiet') {
    const weatherFilters = (threadFilter && Array.isArray(threadFilter.weather)) ? threadFilter.weather : [];
    if (weatherFilters.length === 0) {
      return formatWeatherMessage(payload);
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const weather = payload.weather || {};
    const regions = weather.regions || {};
    const places = weather.places || {};
    const matchedEvents = [];

    Object.entries(regions).forEach(([regKey, reg]) => {
      const regionName = reg.name || places[regKey] || regKey;
      const slots = Array.isArray(reg.weather) ? reg.weather : (Array.isArray(reg.schedule) ? reg.schedule : []);

      slots.forEach((s) => {
        const startTs = s.start_ts || s.startTs;
        const endTs = s.end_ts || s.endTs;
        if (!endTs || endTs <= nowSec) return; // Đã kết thúc

        // Kiểm tra xem sự kiện thời tiết này có trong bộ lọc không
        const isMatch = weatherFilters.some((targetName) => {
          const sName = s.name || '';
          if (sName.toLowerCase() === targetName.toLowerCase()) return true;
          if (removeAccents(sName) === removeAccents(targetName)) return true;
          const catItem = WEATHER_CATALOG.find((w) => w.name.toLowerCase() === targetName.toLowerCase());
          if (catItem && (catItem.key === s.key || (catItem.aliases && catItem.aliases.includes(removeAccents(s.name))))) return true;
          return false;
        });

        if (isMatch) {
          matchedEvents.push({
            name: s.name,
            key: s.key,
            variant: s.variant,
            regionName,
            startTs,
            endTs,
            isCurrent: startTs <= nowSec && endTs > nowSec,
          });
        }
      });
    });

    if (matchedEvents.length === 0) return null; // Không có thời tiết nào theo dõi sắp hoặc đang diễn ra
    return formatFilteredWeatherMessage(payload, matchedEvents);
  }

  return null;
}

// Tạo "dấu vân tay" dữ liệu của đúng kênh (hỗ trợ kiểm tra cả schedule, name, variant, id, vi)
function getDataSignature(channelKey, payload) {
  if (channelKey === 'thoitiet') {
    const weather = payload.weather || {};
    const regions = Object.entries(weather.regions || {}).map(([key, region]) => [
      key,
      (Array.isArray(region.weather) ? region.weather : Array.isArray(region.schedule) ? region.schedule : []).map(
        (s) => `${s.key || s.name}:${s.variant || ''}:${s.start_ts || s.startTs}-${s.end_ts || s.endTs}`
      ),
    ]);
    return JSON.stringify([weather.updatedAt || 0, regions]);
  }

  const summary = payload.inStockSummary || {};
  const itemsKey = CHANNELS[channelKey].itemsKey;
  const items = Array.isArray(summary[itemsKey]) ? summary[itemsKey] : [];
  return JSON.stringify([
    summary[`${itemsKey}Count`] !== undefined ? summary[`${itemsKey}Count`] : items.length,
    items.map((it) => `${it.key || it.id || it.vi || it.name}:${it.stock ?? ''}:${it.quantity ?? ''}`),
  ]);
}

// Lấy dữ liệu nhanh trực tiếp khi người dùng muốn xem ngay
async function fetchSnapshot(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.get(url, { headers: { Accept: 'text/event-stream' } }, (res) => {
      let buf = '';
      res.on('data', (chunk) => {
        buf += chunk;
        const sep = buf.indexOf('\n\n');
        if (sep !== -1) {
          const block = buf.slice(0, sep).trim();
          const dataLine = block.split('\n').find((l) => l.startsWith('data:'));
          if (dataLine) {
            try {
              const json = JSON.parse(dataLine.slice(5).trim());
              req.destroy();
              return resolve(json);
            } catch (_) {}
          }
        }
      });
      res.on('error', reject);
    });
    req.on('error', reject);
    setTimeout(() => {
      try { req.destroy(); } catch (_) {}
      reject(new Error('Timeout khi lấy dữ liệu'));
    }, 6000);
  });
}

// Lấy lại snapshot đầy đủ sau khi server báo có thay đổi
function refreshSnapshot(channelKey) {
  const st = global.nongtraiSSE.streams[channelKey];
  if (!st || st.refreshing) return;

  const now = Date.now();
  if (st.lastRefreshAt && now - st.lastRefreshAt < 3000) return;
  st.lastRefreshAt = now;
  st.refreshing = true;

  const info = CHANNELS[channelKey];
  setTimeout(async () => {
    try {
      const data = await fetchSnapshot(getChannelUrl(info));
      if (isChannelPayloadValid(channelKey, data)) {
        handleStreamData(channelKey, data, 'snapshot');
      } else {
        console.error(`[Nông Trại] Snapshot làm mới không hợp lệ cho kênh "${channelKey}".`);
      }
    } catch (e) {
      console.error(`[Nông Trại] Không lấy được snapshot mới cho kênh "${channelKey}":`, e.message);
    } finally {
      st.refreshing = false;
    }
  }, 1500);
}

// Gửi tin nhắn an toàn (tự động điều phối Direct 1-1 vs Nhóm)
async function sendToThread(api, tid, text) {
  if (!api || !tid || !text) return;
  const targetIdStr = String(tid);
  const isDirect = global.nongtraiSSE.threadTypes?.[targetIdStr] === 'direct';

  // 1. Nếu đã biết chắc là tin riêng (Direct 1-1)
  if (isDirect) {
    try {
      if (typeof api.sendText === 'function') {
        await api.sendText(text, targetIdStr, { direct: true });
      } else if (typeof api.sendMessage === 'function') {
        await api.sendMessage(text, targetIdStr, 0);
      }
      return;
    } catch (directErr) {
      console.warn(`[Nông Trại] Gửi tin riêng box ${targetIdStr} thất bại, thử chế độ nhóm:`, directErr.message);
    }
  }

  // 2. Thử gửi dạng nhóm (Group)
  try {
    if (typeof api.sendText === 'function') {
      await api.sendText(text, targetIdStr, { direct: false });
    } else if (typeof api.sendMessage === 'function') {
      await api.sendMessage(text, targetIdStr, 1);
    }
  } catch (err) {
    if (String(err?.message || '').includes('không tồn tại')) {
      try {
        if (typeof api.sendText === 'function') {
          await api.sendText(text, targetIdStr, { direct: true });
        } else if (typeof api.sendMessage === 'function') {
          await api.sendMessage(text, targetIdStr, 0);
        }
        if (global.nongtraiSSE.threadTypes) {
          global.nongtraiSSE.threadTypes[targetIdStr] = 'direct';
          saveConfig();
        }
      } catch (err2) {
        console.error(`[Nông Trại] Gửi tin riêng fallback thất bại box ${targetIdStr}:`, err2.message);
      }
    } else {
      console.error(`[Nông Trại] Lỗi gửi tin box ${targetIdStr}:`, err.message);
    }
  }
}

// Gửi trạng thái hiện tại ngay sau khi người dùng cài đặt lọc một danh mục
async function sendCurrentSelectionStatus(api, threadID, category, reply = null) {
  const channelKey = {
    seeds: 'hatgiong',
    weather: 'thoitiet',
    tools: 'congcu',
  }[category];
  const channel = CHANNELS[channelKey];
  const stream = global.nongtraiSSE.streams[channelKey];

  try {
    const payload = stream.lastData || (await fetchSnapshot(getChannelUrl(channel)));
    if (!isChannelPayloadValid(channelKey, payload)) {
      throw new Error(`Dữ liệu hiện tại của kênh ${channel.name} không hợp lệ.`);
    }
    stream.lastData = payload;
    const message = formatNotificationForThread(channelKey, payload, getThreadEntry(threadID).filter);
    const msgToSend = message || `ℹ️ Đã bật theo dõi ${channel.name}, nhưng hiện chưa có mục bạn chọn đang có hàng/diễn ra. Bot sẽ thông báo khi có cập nhật phù hợp.`;
    if (reply) {
      await reply(msgToSend);
    } else {
      await sendToThread(api, threadID, msgToSend);
    }
  } catch (error) {
    console.error(`[Nông Trại] Không thể gửi trạng thái hiện tại kênh "${channelKey}" tới box ${threadID}:`, error.message);
    const errMsg = `⚠️ Đã lưu theo dõi ${channel.name}, nhưng chưa lấy được dữ liệu hiện tại (${error.message}). Bot sẽ tiếp tục nhận cập nhật tự động.`;
    if (reply) {
      await reply(errMsg);
    } else {
      await sendToThread(api, threadID, errMsg);
    }
  }
}

// Xử lý dữ liệu nhận được từ luồng SSE và gửi tin tới các box
function handleStreamData(channelKey, payload, eventName = 'snapshot') {
  if (!payload || typeof payload !== 'object') return;
  const st = global.nongtraiSSE.streams[channelKey];
  if (!st) return;

  if (eventName !== 'snapshot' && eventName !== 'message') {
    if (eventName === 'sync_notice') {
      const categories = Array.isArray(payload.updatedCategories) ? payload.updatedCategories : null;
      const hasChange = payload.hasChange !== false;
      if (hasChange && (!categories || categories.includes(CHANNELS[channelKey].category))) {
        refreshSnapshot(channelKey);
      }
    } else {
      refreshSnapshot(channelKey);
    }
    return;
  }

  if (!isChannelPayloadValid(channelKey, payload)) {
    const errKey = payload.error || payload.message || Object.keys(payload).join('|') || 'unknown';
    if (st.lastInvalidError !== errKey) {
      st.lastInvalidError = errKey;
      console.error(`[Nông Trại] Payload không hợp lệ cho kênh "${channelKey}": ${errKey}`);
    }
    return;
  }
  st.lastInvalidError = null;

  const newUpdatedAt = getDataSignature(channelKey, payload);
  const isFirstTime = !st.initialized;
  const isUpdated = st.lastUpdatedAt !== newUpdatedAt;

  st.initialized = true;
  st.lastUpdatedAt = newUpdatedAt;
  st.lastData = payload;

  if (isFirstTime) {
    let snapshotInfo = '';
    if (channelKey === 'thoitiet') {
      snapshotInfo = `updatedAt=${payload.weather && payload.weather.updatedAt ? payload.weather.updatedAt : '?'}`;
    } else {
      const summary = payload.inStockSummary || {};
      const itemsKey = CHANNELS[channelKey].itemsKey;
      const count = summary[`${itemsKey}Count`];
      snapshotInfo = `${itemsKey}=${count !== undefined ? count : '?'}`;
    }
    console.log(`[Nông Trại] Đã lưu snapshot ban đầu cho kênh "${channelKey}" (${snapshotInfo})`);
    return;
  }

  if (!isUpdated) return;

  const api = global.nongtraiSSE.api;
  if (!api) return;

  // Gửi thông báo đến từng box đã đăng ký kênh này, áp dụng bộ lọc riêng của box đó
  const allBoxIDs = Object.keys(global.nongtraiSSE.activeThreads || {});
  let sentCount = 0;

  for (const tid of allBoxIDs) {
    const entry = getThreadEntry(tid);
    if (!entry.channels.includes(channelKey)) continue;

    const customMessage = formatNotificationForThread(channelKey, payload, entry.filter);
    if (!customMessage) continue; // Không khớp với bộ lọc của box -> bỏ qua không spam

    sentCount++;
    sendToThread(api, tid, customMessage);
  }

  if (sentCount > 0) {
    console.log(`[Nông Trại] Đã phát sóng thông báo kênh "${channelKey}" tới ${sentCount} box.`);
  }
}

// Khởi chạy stream cho 1 kênh
function startChannelStream(channelKey, api) {
  if (api) global.nongtraiSSE.api = api;
  const currentApi = global.nongtraiSSE.api;
  const st = global.nongtraiSSE.streams[channelKey];
  if (!st || st.req) return;

  const info = CHANNELS[channelKey];
  console.log(`[Nông Trại] Bắt đầu kết nối SSE kênh "${info.name}" (${channelKey})...`);

  st.req = connectChannelSse(
    getChannelUrl(info),
    (payload, eventName) => handleStreamData(channelKey, payload, eventName),
    (err) => {
      console.error(`[Nông Trại SSE - ${channelKey}] Lỗi:`, err.message);
      st.req = null;

      const hasSubscribers = Object.keys(global.nongtraiSSE.activeThreads || {})
        .some((tid) => getThreadEntry(tid).channels.includes(channelKey));

      if (hasSubscribers) {
        if (st.reconnectTimer) clearTimeout(st.reconnectTimer);
        st.reconnectTimer = setTimeout(() => {
          startChannelStream(channelKey, currentApi);
        }, 10000);
      }
    }
  );
}

// Quản lý việc bật/tắt kết nối các luồng tùy theo số lượng box đăng ký
function ensureStreams(api) {
  if (api) global.nongtraiSSE.api = api;
  const currentApi = global.nongtraiSSE.api;

  Object.keys(CHANNELS).forEach((channelKey) => {
    const hasSubscribers = Object.keys(global.nongtraiSSE.activeThreads || {})
      .some((tid) => getThreadEntry(tid).channels.includes(channelKey));
    const st = global.nongtraiSSE.streams[channelKey];

    if (hasSubscribers) {
      if (!st.req && currentApi) {
        startChannelStream(channelKey, currentApi);
      }
    } else {
      if (st.req) {
        console.log(`[Nông Trại] Không còn box nào theo dõi "${channelKey}", ngắt kết nối.`);
        try {
          if (st.req._suppressManualError) {
            st.req._suppressManualError.suppressManualError = true;
          }
          st.req.destroy();
        } catch (_) {}
        st.req = null;
        if (st.reconnectTimer) {
          clearTimeout(st.reconnectTimer);
          st.reconnectTimer = null;
        }
      }
    }
  });
}

// Ép đóng & mở lại kết nối SSE ngay lập tức
function reconnectStreams(api, channelKeys) {
  if (api) global.nongtraiSSE.api = api;
  const targets = (channelKeys && channelKeys.length) ? channelKeys : Object.keys(CHANNELS);
  const report = [];

  targets.forEach((channelKey) => {
    const st = global.nongtraiSSE.streams[channelKey];
    if (!st) return;

    const wasConnected = !!st.req;
    if (st.req) {
      try {
        if (st.req._suppressManualError) {
          st.req._suppressManualError.suppressManualError = true;
        }
        st.req.destroy();
      } catch (_) {}
      st.req = null;
    }
    if (st.reconnectTimer) {
      clearTimeout(st.reconnectTimer);
      st.reconnectTimer = null;
    }

    st.initialized = false;
    st.lastInvalidError = null;
    st.refreshing = false;

    const hasSubscribers = Object.keys(global.nongtraiSSE.activeThreads || {})
      .some((tid) => getThreadEntry(tid).channels.includes(channelKey));

    report.push({ channelKey, name: CHANNELS[channelKey].name, wasConnected, hasSubscribers });
  });

  ensureStreams(api);
  return report;
}

// Tạo nội dung báo cáo sau khi ép kết nối lại
function formatReconnectReport(report) {
  let msg = `🔄 ĐÃ ÉP KẾT NỐI LẠI SSE\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
  report.forEach((r) => {
    const status = r.hasSubscribers ? '🟢 Đang mở lại' : '⚪ Không có box đăng ký';
    msg += `${CHANNELS[r.channelKey].icon} ${r.name}: ${status}${r.wasConnected ? ' (đã ngắt kết nối cũ)' : ''}\n`;
  });
  msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `💡 Snapshot mới sẽ được nạp lại, không bắn tin hàng loạt.`;
  return msg;
}

function resolveChannelKey(token) {
  const t = String(token || '').toLowerCase().trim();
  if (['1', 'hatgiong', 'hat', 'seeds'].includes(t)) return 'hatgiong';
  if (['2', 'congcu', 'cc', 'tools'].includes(t)) return 'congcu';
  if (['3', 'thoitiet', 'tt', 'weather'].includes(t)) return 'thoitiet';
  return null;
}

function resolveReconnectTargets(rawTarget) {
  const raw = String(rawTarget || 'all').toLowerCase().trim();
  if (!raw || raw === 'all' || raw === '0') return { targets: null };
  const key = resolveChannelKey(raw);
  return key ? { targets: [key] } : { error: true };
}

// Hiển thị menu cài đặt
function renderMenu(threadID, prefix = '!') {
  const entry = getThreadEntry(threadID);
  const active = entry.channels;
  const filter = entry.filter;

  let msg = `╔═══════════════════════════════╗\n`;
  msg += `   🌾 THÔNG BÁO NÔNG TRẠI (COWA) 🌾\n`;
  msg += `╚═══════════════════════════════╝\n`;
  msg += `Trạng thái nhận tin của nhóm hiện tại:\n\n`;

  Object.entries(CHANNELS).forEach(([, info]) => {
    const isEnabled = active.includes(info.key);
    const statusText = isEnabled ? '🟢 BẬT' : '🔴 TẮT';
    msg += `[ ${info.id} ] ${info.icon} ${info.name.padEnd(10, ' ')}: ${statusText}\n`;
  });

  const hasFilter = (filter.seeds.length + filter.tools.length + filter.weather.length) > 0;
  msg += `\n🎯 Danh sách theo dõi riêng (Set lọc):\n`;
  if (!hasFilter) {
    msg += `   ⚪ Chưa cài đặt (đang nhận tất cả khi có hàng)\n`;
  } else {
    if (filter.seeds.length) msg += `   🌱 Hạt: ${filter.seeds.join(', ')}\n`;
    if (filter.tools.length) msg += `   🛠️ Nông cụ: ${filter.tools.join(', ')}\n`;
    if (filter.weather.length) msg += `   ⛅ Thời tiết: ${filter.weather.join(', ')}\n`;
  }

  msg += `\n━━━━━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `👉 HƯỚNG DẪN THAO TÁC (Reply tin nhắn này):\n`;
  msg += `• Nhập số để BẬT/TẮT kênh: 1 hoặc 1 2 hoặc 1 3\n`;
  msg += `• Nhập "all" để BẬT tất cả | "off" để TẮT tất cả\n`;
  msg += `• Nhập "set" để chọn loại và mục cần theo dõi\n`;
  msg += `• Nhập "set clear" để xóa bộ lọc (nhận tất cả)\n`;
  msg += `• Nhập "xem [1-3]" để xem dữ liệu hiện tại\n`;
  msg += `• Nhập "rs" để ép kết nối lại SSE\n\n`;
  msg += `💡 Hoặc gõ lệnh trực tiếp:\n`;
  msg += `• ${prefix}nongtrai list (xem danh mục hạt, nông cụ, thời tiết)\n`;
  msg += `• ${prefix}nongtrai set (chọn loại rồi reply số mục cần theo dõi)\n`;
  msg += `• ${prefix}nongtrai set list  (xem danh sách theo dõi)\n`;
  msg += `• ${prefix}nongtrai set clear (xóa bộ lọc)\n`;
  msg += `• ${prefix}nongtrai on [1/2/3/all] | off [1/2/3/all]`;
  return msg;
}

function renderSetCategoryPrompt() {
  return [
    '🌾 BẠN MUỐN CÀI ĐẶT THEO DÕI LOẠI NÀO?',
    '━━━━━━━━━━━━━━━━━━━━━',
    '1. 🌱 Hạt giống',
    '2. ⛅ Thời tiết',
    '3. 🛠️ Nông cụ',
    '',
    '👉 Reply số 1, 2 hoặc 3 để xem danh sách.',
  ].join('\n');
}

function renderSetItemPrompt(category) {
  const catalogs = {
    seeds: { name: 'Hạt giống', items: SEEDS_CATALOG },
    weather: { name: 'Thời tiết', items: WEATHER_CATALOG },
    tools: { name: 'Nông cụ', items: TOOLS_CATALOG },
  };
  const catalog = catalogs[category];
  if (!catalog) return null;

  let msg = `📋 DANH SÁCH ${catalog.name.toUpperCase()}\n━━━━━━━━━━━━━━━━━━━━━\n`;
  catalog.items.forEach((item, index) => {
    const name = category === 'seeds' ? item.name.replace(/^Hạt\s+/i, '') : item.name;
    msg += `${index + 1}. ${item.icon ? `${item.icon} ` : ''}${name}${item.grade ? ` (Bậc ${item.grade})` : ''}\n`;
  });
  msg += '\n👉 Reply số thứ tự cần theo dõi (có thể chọn nhiều số, ví dụ: 1 3 5 hoặc 1,3,5 hoặc "all").';
  return msg;
}

// Xử lý chuỗi tùy chọn kênh (từ args hoặc reply)
function applyOptions(input, currentActive = []) {
  const raw = input.toLowerCase().trim();
  if (!raw) return { updated: currentActive, changed: false };

  if (raw === 'all' || raw === 'on all' || raw === 'onall') {
    return { updated: Object.keys(CHANNELS), changed: true };
  }
  if (raw === 'off' || raw === 'off all' || raw === 'offall' || raw === '0' || raw === 'tat') {
    return { updated: [], changed: true };
  }

  const isExplicitOn = raw.startsWith('on ') || raw.startsWith('bat ');
  const isExplicitOff = raw.startsWith('off ') || raw.startsWith('tat ');
  const cleanStr = raw.replace(/^(on|bat|off|tat)\s+/, '');
  const tokens = cleanStr.split(/[\s,]+/);

  let result = [...currentActive];
  let changed = false;

  tokens.forEach((tok) => {
    const key = resolveChannelKey(tok);
    if (key) {
      changed = true;
      if (isExplicitOn) {
        if (!result.includes(key)) result.push(key);
      } else if (isExplicitOff) {
        result = result.filter((k) => k !== key);
      } else {
        if (result.includes(key)) {
          result = result.filter((k) => k !== key);
        } else {
          result.push(key);
        }
      }
    }
  });

  return { updated: result, changed };
}

// Phân tích danh sách vật phẩm người dùng nhập vào
function parseItemsFromInput(rawInput) {
  if (!rawInput || !rawInput.trim()) return { resolved: [], notFound: [] };
  let tokens = [];
  if (/[,;\n]/.test(rawInput)) {
    tokens = rawInput.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
  } else {
    tokens = [rawInput.trim()];
  }

  const resolved = [];
  const notFound = [];

  tokens.forEach((token) => {
    const item = matchCatalogItem(token);
    if (item) {
      if (!resolved.some((r) => r.name === item.name)) {
        resolved.push(item);
      }
    } else {
      notFound.push(token);
    }
  });

  return { resolved, notFound };
}

// Thực hiện cài đặt/thêm/xóa bộ lọc
function handleSetCommand(threadID, subAction, rawInput) {
  const entry = getThreadEntry(threadID);
  const action = String(subAction || '').toLowerCase().trim();

  // 1. Xem danh sách đang theo dõi
  if (!rawInput && (action === 'list' || action === 'view' || action === 'xem' || action === '')) {
    const filter = entry.filter;
    const total = filter.seeds.length + filter.tools.length + filter.weather.length;

    let msg = `╔═════════════════════════════════════╗\n`;
    msg += `   🌾 DANH SÁCH THEO DÕI NÔNG TRẠI 🌾\n`;
    msg += `╚═════════════════════════════════════╝\n`;
    if (total === 0) {
      msg += `Nhóm này hiện CHƯA cài đặt bộ lọc cụ thể.\n`;
      msg += `👉 Bot đang ở chế độ thông báo TẤT CẢ khi cửa hàng hoặc thời tiết có cập nhật.\n\n`;
    } else {
      msg += `Nhóm đang cài đặt lọc ${total} mục sau:\n\n`;
      if (filter.seeds.length) {
        msg += `🌱 HẠT GIỐNG (QUẢ) [${filter.seeds.length}]:\n`;
        filter.seeds.forEach((s, idx) => (msg += `  ${idx + 1}. ${s}\n`));
        msg += `\n`;
      }
      if (filter.tools.length) {
        msg += `🛠️ NÔNG CỤ [${filter.tools.length}]:\n`;
        filter.tools.forEach((t, idx) => (msg += `  ${idx + 1}. ${t}\n`));
        msg += `\n`;
      }
      if (filter.weather.length) {
        msg += `⛅ THỜI TIẾT [${filter.weather.length}]:\n`;
        filter.weather.forEach((w, idx) => (msg += `  ${idx + 1}. ${w}\n`));
        msg += `\n`;
      }
      msg += `💡 Bot sẽ CHỈ thông báo khi các mục trên có hàng hoặc diễn ra!\n\n`;
    }
    msg += `━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `👉 Hướng dẫn thao tác:\n`;
    msg += `• !nongtrai set <mục 1>, <mục 2>...: Cài đặt theo dõi mới\n`;
    msg += `  VD: !nongtrai set xoài, táo, cực quang, bảo vệ trái\n`;
    msg += `• !nongtrai set add <mục 1>, <mục 2>...: Thêm vào danh sách\n`;
    msg += `• !nongtrai set del <mục 1>, <mục 2>...: Xóa khỏi danh sách\n`;
    msg += `• !nongtrai set clear: Xóa toàn bộ bộ lọc (nhận tất cả)`;
    return { msg, updated: false };
  }

  // 2. Xóa toàn bộ bộ lọc
  if (action === 'clear' || action === 'reset' || action === 'all' || action === 'off') {
    entry.filter = { seeds: [], tools: [], weather: [] };
    global.nongtraiSSE.activeThreads[String(threadID)] = entry;
    saveConfig();
    return {
      msg: `✅ Đã xóa toàn bộ bộ lọc theo dõi của nhóm!\n👉 Bây giờ bot sẽ gửi thông báo đầy đủ tất cả các mặt hàng khi có đợt hàng mới.`,
      updated: true,
    };
  }

  // 3. Hiển thị danh mục tất cả hạt giống, thời tiết, nông cụ
  if (action === 'catalog' || action === 'menu' || action === 'help') {
    let msg = `📋 [ DANH MỤC CÁC MỤC CÓ THỂ THEO DÕI ]\n━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `🌱 HẠT GIỐNG:\n${SEEDS_CATALOG.map((s) => s.name.replace(/^Hạt\s+/i, '')).join(', ')}\n\n`;
    msg += `🛠️ NÔNG CỤ:\n${TOOLS_CATALOG.map((t) => t.name).join(', ')}\n\n`;
    msg += `⛅ THỜI TIẾT:\n${WEATHER_CATALOG.map((w) => w.name).join(', ')}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `👉 Cú pháp: !nongtrai set <tên các mục cách nhau bằng dấu phẩy>`;
    return { msg, updated: false };
  }

  // 4. Thêm, xóa hoặc cài đặt danh sách
  const isAdd = action === 'add' || action === 'them';
  const isDel = action === 'del' || action === 'delete' || action === 'remove' || action === 'xoa';
  const content = (isAdd || isDel) ? rawInput : `${action} ${rawInput}`.trim();

  const { resolved, notFound } = parseItemsFromInput(content);

  if (resolved.length === 0) {
    let err = `⚠️ Không tìm thấy vật phẩm hoặc thời tiết nào phù hợp với yêu cầu của bạn!`;
    if (notFound.length) {
      err += `\n❌ Các mục không hợp lệ: ${notFound.join(', ')}`;
    }
    err += `\n👉 Gõ "!nongtrai set catalog" để xem toàn bộ danh mục có thể theo dõi.`;
    return { msg: err, updated: false };
  }

  if (isDel) {
    // Xóa các mục chỉ định
    resolved.forEach((item) => {
      if (item.category === 'seeds') {
        entry.filter.seeds = entry.filter.seeds.filter((s) => s !== item.name);
      } else if (item.category === 'tools') {
        entry.filter.tools = entry.filter.tools.filter((t) => t !== item.name);
      } else if (item.category === 'weather') {
        entry.filter.weather = entry.filter.weather.filter((w) => w !== item.name);
      }
    });
  } else if (isAdd) {
    // Thêm vào danh sách hiện tại
    resolved.forEach((item) => {
      if (item.category === 'seeds') {
        if (!entry.filter.seeds.includes(item.name)) entry.filter.seeds.push(item.name);
        if (!entry.channels.includes('hatgiong')) entry.channels.push('hatgiong');
      } else if (item.category === 'tools') {
        if (!entry.filter.tools.includes(item.name)) entry.filter.tools.push(item.name);
        if (!entry.channels.includes('congcu')) entry.channels.push('congcu');
      } else if (item.category === 'weather') {
        if (!entry.filter.weather.includes(item.name)) entry.filter.weather.push(item.name);
        if (!entry.channels.includes('thoitiet')) entry.channels.push('thoitiet');
      }
    });
  } else {
    // Ghi đè mới hoàn toàn
    entry.filter = { seeds: [], tools: [], weather: [] };
    resolved.forEach((item) => {
      if (item.category === 'seeds') {
        if (!entry.filter.seeds.includes(item.name)) entry.filter.seeds.push(item.name);
        if (!entry.channels.includes('hatgiong')) entry.channels.push('hatgiong');
      } else if (item.category === 'tools') {
        if (!entry.filter.tools.includes(item.name)) entry.filter.tools.push(item.name);
        if (!entry.channels.includes('congcu')) entry.channels.push('congcu');
      } else if (item.category === 'weather') {
        if (!entry.filter.weather.includes(item.name)) entry.filter.weather.push(item.name);
        if (!entry.channels.includes('thoitiet')) entry.channels.push('thoitiet');
      }
    });
  }

  global.nongtraiSSE.activeThreads[String(threadID)] = entry;
  saveConfig();

  let rep = `✅ ĐÃ CẬP NHẬT DANH SÁCH THEO DÕI THÀNH CÔNG!\n`;
  rep += `━━━━━━━━━━━━━━━━━━━━━\n`;
  if (entry.filter.seeds.length) rep += `🌱 Hạt giống: ${entry.filter.seeds.join(', ')}\n`;
  if (entry.filter.tools.length) rep += `🛠️ Nông cụ: ${entry.filter.tools.join(', ')}\n`;
  if (entry.filter.weather.length) rep += `⛅ Thời tiết: ${entry.filter.weather.join(', ')}\n`;
  if (notFound.length) {
    rep += `\n⚠️ Lưu ý không nhận diện được: ${notFound.join(', ')}\n`;
  }
  rep += `━━━━━━━━━━━━━━━━━━━━━\n`;
  rep += `💡 Bot sẽ CHỈ thông báo khi các mục bạn chọn có hàng hoặc xuất hiện!\n`;
  rep += `(Kênh thông báo liên quan đã được tự động kích hoạt cho nhóm).`;

  return { msg: rep, updated: true };
}

export default {
  name: 'nongtrai',
  aliases: ['farm', 'cowa', 'caytrong'],
  category: 'Nông Trại',
  description: 'Nhận thông báo thời gian thực Nông Trại Cowa (Hạt giống, Công cụ, Thời tiết) & lọc theo dõi cụ thể',
  usage: '!nongtrai [on/off/set/status/view/reconnect/list] hoặc reply menu',
  cooldownMs: 1500,
  hasPermssion: 0,

  async onLoad({ api }) {
    if (api) global.nongtraiSSE.api = api;
    ensureStreams(api);
  },

  async handleReply({ event, rawText, targetId, senderId, isDirect, reply, api }) {
    const targetIdStr = String(targetId);
    if (!global.nongtraiSSE.threadTypes) global.nongtraiSSE.threadTypes = {};
    if (isDirect !== undefined) {
      global.nongtraiSSE.threadTypes[targetIdStr] = isDirect ? 'direct' : 'group';
    }

    const sessionKey = `${targetIdStr}_${senderId}`;
    const session = nongtraiSessions.get(sessionKey);

    const isQuoteOfBot = event.quote && (
      (session && session.targetId === targetIdStr) ||
      (event.quote.text && (
        event.quote.text.includes('THÔNG BÁO NÔNG TRẠI (COWA)') ||
        event.quote.text.includes('BẠN MUỐN CÀI ĐẶT THEO DÕI LOẠI NÀO') ||
        event.quote.text.includes('DANH SÁCH HẠT GIỐNG') ||
        event.quote.text.includes('DANH SÁCH NÔNG CỤ') ||
        event.quote.text.includes('DANH SÁCH THỜI TIẾT')
      ))
    );

    if (!isQuoteOfBot && !session) {
      return false;
    }

    const input = (rawText || event.text || '').trim();
    if (!input) return false;

    // 1. Nếu đang ở mode chọn loại danh mục: 1 (seeds), 2 (weather), 3 (tools)
    if (session && session.mode === 'set-category') {
      const categories = { '1': 'seeds', '2': 'weather', '3': 'tools' };
      const category = categories[input];
      const listText = category && renderSetItemPrompt(category);
      if (!listText) {
        await reply('⚠️ Lựa chọn không hợp lệ. Hãy reply 1 (Hạt giống), 2 (Thời tiết) hoặc 3 (Nông cụ).');
        return true;
      }
      nongtraiSessions.set(sessionKey, { mode: 'set-items', category, targetId: targetIdStr, senderId, time: Date.now() });
      await reply(listText);
      return true;
    }

    // 2. Nếu đang ở mode chọn số thứ tự các vật phẩm trong danh mục
    if (session && session.mode === 'set-items') {
      const catalogs = {
        seeds: { items: SEEDS_CATALOG, filterKey: 'seeds', channelKey: 'hatgiong', name: 'Hạt giống' },
        weather: { items: WEATHER_CATALOG, filterKey: 'weather', channelKey: 'thoitiet', name: 'Thời tiết' },
        tools: { items: TOOLS_CATALOG, filterKey: 'tools', channelKey: 'congcu', name: 'Nông cụ' },
      };
      const catalog = catalogs[session.category];
      if (!catalog) {
        await reply('⚠️ Danh mục không hợp lệ. Hãy gõ "!nongtrai set" để thao tác lại.');
        nongtraiSessions.delete(sessionKey);
        return true;
      }

      const rawIndexes = input.toLowerCase() === 'all' ? ['all'] : input.split(/[\s,]+/).filter(Boolean);
      const indexes = rawIndexes.includes('all')
        ? catalog.items.map((_, index) => index)
        : rawIndexes.map((value) => (/^\d+$/.test(value) ? Number(value) - 1 : -1));

      if (!indexes.length || indexes.some((index) => index < 0 || index >= catalog.items.length)) {
        await reply(`⚠️ Số thứ tự không hợp lệ. Reply các số từ 1 đến ${catalog.items.length}, có thể chọn nhiều số (ví dụ: 1 3 5) hoặc nhập "all".`);
        return true;
      }

      const entry = getThreadEntry(targetIdStr);
      const selectedItems = [...new Set(indexes)].map((index) => catalog.items[index].name);
      entry.filter[catalog.filterKey] = selectedItems;
      if (selectedItems.length && !entry.channels.includes(catalog.channelKey)) {
        entry.channels.push(catalog.channelKey);
      }
      global.nongtraiSSE.activeThreads[targetIdStr] = entry;
      saveConfig();
      ensureStreams(api);

      const message =
        `✅ Đã cài theo dõi ${catalog.name}:\n` +
        `${selectedItems.map((name, index) => `${index + 1}. ${name}`).join('\n')}\n\n` +
        `Các mục theo dõi ở danh mục khác được giữ nguyên.`;
      await reply(message);
      const categorySaved = session.category;
      nongtraiSessions.delete(sessionKey);
      await sendCurrentSelectionStatus(api, targetIdStr, categorySaved, reply);
      return true;
    }

    // 3. Xử lý lệnh set từ reply: "set xoài, táo", "set clear", "set add...", hoặc đang ở mode set
    if (input.toLowerCase().startsWith('set ') || (session && session.mode === 'set')) {
      const cleanSetInput = input.replace(/^set\s+/i, '').trim();
      const parts = cleanSetInput.split(/\s+/);
      const sub = parts[0].toLowerCase();
      const rest = parts.slice(1).join(' ');

      let res;
      if (['add', 'them', 'del', 'xoa', 'clear', 'reset', 'list', 'catalog'].includes(sub)) {
        res = handleSetCommand(targetIdStr, sub, rest);
      } else {
        res = handleSetCommand(targetIdStr, 'set', cleanSetInput);
      }

      if (res.updated) ensureStreams(api);
      await reply(res.msg);
      return true;
    }

    // 4. Ép kết nối lại SSE: "reconnect", "rs", "reconnect 2"...
    const reconnectMatch = input.toLowerCase().match(/^(reconnect|reload|rs)(?:\s+(.+))?$/);
    if (reconnectMatch) {
      const { targets, error } = resolveReconnectTargets(reconnectMatch[2]);
      if (error) {
        await reply('⚠️ Kênh không hợp lệ. Dùng 1 (Hạt giống), 2 (Công cụ), 3 (Thời tiết) hoặc all.');
        return true;
      }

      const report = reconnectStreams(api, targets);
      await reply(formatReconnectReport(report));
      return true;
    }

    // 5. Xem nhanh từ reply: "xem 1", "view 2"
    if (input.toLowerCase().startsWith('xem ') || input.toLowerCase().startsWith('view ')) {
      const target = input.toLowerCase().replace(/^(xem|view)\s+/, '').trim();
      let chKey = 'hatgiong';
      if (target === '2' || target.includes('congcu') || target.includes('tools')) chKey = 'congcu';
      else if (target === '3' || target.includes('thoitiet') || target.includes('weather')) chKey = 'thoitiet';

      const ch = CHANNELS[chKey];
      const streamState = global.nongtraiSSE.streams[chKey];
      const entry = getThreadEntry(targetIdStr);

      if (streamState.lastData) {
        const cachedMsg = formatNotificationForThread(chKey, streamState.lastData, entry.filter) || formatShopMessage(chKey, streamState.lastData);
        if (cachedMsg) {
          await reply(cachedMsg);
          return true;
        }
      }

      await reply(`⏳ Đang tải dữ liệu [${ch.name}]...`);
      try {
        const data = await fetchSnapshot(getChannelUrl(ch));
        const text = formatNotificationForThread(chKey, data, entry.filter) || (chKey === 'thoitiet' ? formatWeatherMessage(data) : formatShopMessage(chKey, data));
        if (!text) {
          await reply(`❌ API trả về dữ liệu không hợp lệ cho [${ch.name}].`);
          return true;
        }
        streamState.lastData = data;
        await reply(text);
      } catch (e) {
        await reply(`❌ Không thể tải dữ liệu: ${e.message}`);
      }
      return true;
    }

    // 6. Nhập số để BẬT/TẮT kênh: "1", "1 2", "all", "off"
    const entry = getThreadEntry(targetIdStr);
    const currentActive = entry.channels;
    const { updated, changed } = applyOptions(input, currentActive);

    if (!changed) {
      return false;
    }

    entry.channels = updated;
    global.nongtraiSSE.activeThreads[targetIdStr] = entry;
    saveConfig();
    ensureStreams(api);

    const activeNames = updated.map((k) => `${CHANNELS[k].icon} ${CHANNELS[k].name}`).join(', ');
    let replyMsg = `✅ CẬP NHẬT CÀI ĐẶT THÀNH CÔNG!\n`;
    replyMsg += `━━━━━━━━━━━━━━━━━━━━━\n`;
    replyMsg += `📋 Các kênh đang BẬT: ${updated.length ? activeNames : 'Đã tắt tất cả'}\n\n`;
    replyMsg += renderMenu(targetIdStr, '!');

    await reply(replyMsg);
    nongtraiSessions.set(sessionKey, { mode: 'menu', targetId: targetIdStr, senderId, time: Date.now() });
    return true;
  },

  async execute({ api, event, args, reply, targetId, isDirect, config }) {
    if (api) global.nongtraiSSE.api = api;
    const targetIdStr = String(targetId);
    if (!global.nongtraiSSE.threadTypes) global.nongtraiSSE.threadTypes = {};
    if (isDirect !== undefined) {
      global.nongtraiSSE.threadTypes[targetIdStr] = isDirect ? 'direct' : 'group';
      saveConfig();
    }
    ensureStreams(api);

    const prefix = config?.prefix || '!';
    const subAction = (args[0] || '').toLowerCase().trim();
    const entry = getThreadEntry(targetIdStr);
    const currentActive = entry.channels;
    const sessionKey = `${targetIdStr}_${event?.senderId || ''}`;

    // Hiển thị danh mục tất cả hạt giống, nông cụ và thời tiết
    if (subAction === 'list' || subAction === 'catalog') {
      const { msg } = handleSetCommand(targetIdStr, 'catalog', '');
      await reply(msg);
      return;
    }

    // 1. Chức năng SET (Cài đặt lọc theo dõi)
    if (subAction === 'set') {
      const nextAction = (args[1] || '').toLowerCase();
      const rawContent = args.slice(2).join(' ');

      if (!nextAction) {
        nongtraiSessions.set(sessionKey, { mode: 'set-category', targetId: targetIdStr, senderId: event?.senderId, time: Date.now() });
        await reply(renderSetCategoryPrompt());
        return;
      }

      if (['add', 'them', 'del', 'xoa', 'clear', 'reset', 'list', 'catalog', 'help'].includes(nextAction)) {
        const { msg, updated } = handleSetCommand(targetIdStr, nextAction, rawContent);
        if (updated) ensureStreams(api);
        await reply(msg);
        return;
      }

      const directSetContent = args.slice(1).join(' ');
      const { msg, updated } = handleSetCommand(targetIdStr, directSetContent ? 'set' : 'list', directSetContent);
      if (updated) ensureStreams(api);
      nongtraiSessions.set(sessionKey, { mode: 'set', targetId: targetIdStr, senderId: event?.senderId, time: Date.now() });
      await reply(msg);
      return;
    }

    // 2. Xem trạng thái
    if (subAction === 'status') {
      let msg = `📊 [ TRẠNG THÁI NÔNG TRẠI - BOX NÀY ]\n━━━━━━━━━━━━━━━━━━━━━\n`;
      Object.entries(CHANNELS).forEach(([key, info]) => {
        const isSub = currentActive.includes(key);
        const isLive = Boolean(global.nongtraiSSE.streams[key] && global.nongtraiSSE.streams[key].req);
        msg += `${info.icon} ${info.name}: ${isSub ? '🟢 BẬT' : '🔴 TẮT'} (Luồng: ${isLive ? 'Online' : 'Chờ'})\n`;
      });

      const filter = entry.filter;
      const totalFilter = filter.seeds.length + filter.tools.length + filter.weather.length;
      msg += `━━━━━━━━━━━━━━━━━━━━━\n`;
      msg += `🎯 Mục theo dõi riêng: ${totalFilter > 0 ? `${totalFilter} mục (Lọc thông minh)` : 'Nhận tất cả'}\n`;
      if (filter.seeds.length) msg += `• Hạt: ${filter.seeds.join(', ')}\n`;
      if (filter.tools.length) msg += `• Nông cụ: ${filter.tools.join(', ')}\n`;
      if (filter.weather.length) msg += `• Thời tiết: ${filter.weather.join(', ')}\n`;

      const totalSubs = Object.keys(global.nongtraiSSE.activeThreads || {})
        .filter((tid) => getThreadEntry(tid).channels.length > 0).length;
      msg += `━━━━━━━━━━━━━━━━━━━━━\n👥 Tổng số box đang bật thông báo: ${totalSubs}`;
      await reply(msg);
      return;
    }

    // 3. Ép kết nối lại toàn bộ (hoặc 1 kênh cụ thể)
    if (['reconnect', 'reload', 'rs'].includes(subAction)) {
      const { targets, error } = resolveReconnectTargets(args[1]);
      if (error) {
        await reply('⚠️ Kênh không hợp lệ. Dùng 1 (Hạt giống), 2 (Công cụ), 3 (Thời tiết) hoặc all.');
        return;
      }

      const report = reconnectStreams(api, targets);
      await reply(formatReconnectReport(report));
      return;
    }

    // 4. Xem dữ liệu nhanh
    if (subAction === 'view' || subAction === 'xem') {
      const target = (args[1] || '1').toLowerCase();
      let chKey = 'hatgiong';
      if (target === '2' || target === 'congcu' || target === 'tools') chKey = 'congcu';
      else if (target === '3' || target === 'thoitiet' || target === 'weather') chKey = 'thoitiet';

      const ch = CHANNELS[chKey];
      const streamState = global.nongtraiSSE.streams[chKey];

      if (streamState.lastData) {
        const cachedMsg = formatNotificationForThread(chKey, streamState.lastData, entry.filter) || formatShopMessage(chKey, streamState.lastData);
        if (cachedMsg) {
          await reply(cachedMsg);
          return;
        }
      }

      await reply(`⏳ Đang tải dữ liệu mới nhất của [${ch.name}], vui lòng đợi...`);
      try {
        const data = await fetchSnapshot(getChannelUrl(ch));
        const text = formatNotificationForThread(chKey, data, entry.filter) || (chKey === 'thoitiet' ? formatWeatherMessage(data) : formatShopMessage(chKey, data));
        if (!text) {
          await reply(`❌ API trả về dữ liệu không hợp lệ cho [${ch.name}].`);
          return;
        }
        streamState.lastData = data;
        await reply(text);
      } catch (e) {
        await reply(`❌ Không thể tải dữ liệu của [${ch.name}]: ${e.message}`);
      }
      return;
    }

    // 5. Bật trực tiếp kênh
    if (subAction === 'on') {
      const rawOptions = args.slice(1).join(' ');
      const { updated } = applyOptions(rawOptions.length ? 'on ' + rawOptions : 'all', currentActive);
      entry.channels = updated;
      global.nongtraiSSE.activeThreads[targetIdStr] = entry;
      saveConfig();
      ensureStreams(api);

      const listNames = updated.map((k) => `${CHANNELS[k].icon} ${CHANNELS[k].name}`).join(', ');
      await reply(`✅ Đã cập nhật thành công!\n📋 Các kênh đang bật: ${listNames.length ? listNames : 'Không có kênh nào'}`);
      return;
    }

    // 6. Tắt trực tiếp kênh
    if (subAction === 'off') {
      const rawOptions = args.slice(1).join(' ');
      const { updated } = applyOptions(rawOptions.length ? 'off ' + rawOptions : 'off', currentActive);
      entry.channels = updated;
      global.nongtraiSSE.activeThreads[targetIdStr] = entry;
      saveConfig();
      ensureStreams(api);

      await reply('❌ Đã tắt thông báo thành công cho box này.');
      return;
    }

    // 7. Hiển thị Menu tương tác Reply
    const menuText = renderMenu(targetIdStr, prefix);
    nongtraiSessions.set(sessionKey, { mode: 'menu', targetId: targetIdStr, senderId: event?.senderId, time: Date.now() });
    await reply(menuText);
  },
};
