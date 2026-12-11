import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import axios from 'axios';
import { buildApiUrl, getApiKey } from '../../config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const MODE_FILE = path.join(DATA_DIR, 'bypass_mode.json');

// Bộ nhớ đệm URL vừa giải trong vòng 60 giây để tránh spam
const recentlyBypassed = new Map();

// Danh sách các dịch vụ và họ link được hỗ trợ
const SUPPORTED_SERVICES = [
  {
    name: 'Link4sub',
    domains: ['link4sub.com'],
    description: 'Full-Auto: Lấy visitToken qua 2 request, gọi API server lấy link đích, tự bám link lồng.',
  },
  {
    name: 'Linkvertise',
    domains: ['linkvertise.com', 'linkvertise.net', 'linkvertise.download'],
    description: 'Full-Auto: Chạy GraphQL (getContent/completeTask), hoàn thành WaitTask + AdTask.',
  },
  {
    name: 'Họ ShrinkMe',
    domains: [
      'shrinkme.io', 'shrinkme.click', 'shrinkme.dev', 'shrinkme.ink',
      'shrinke.me', 'shrinkearn.com', 'themezon.net', 'mrproblogger.com',
      'shrinkmoney.io', 'linksly.co',
    ],
    description: 'Full-Auto: Bóc tách và giải mã link đích nằm trong query ?url= của trang trung gian.',
  },
  {
    name: 'Họ Link4m (18 TLDs)',
    domains: [
      'link4m.com', 'link4m.net', 'link4m.org', 'link4m.co', 'link4m.app',
      'link4m.io', 'link4m.in', 'link4m.vn', 'link4m.xyz', 'link4m.info',
      'link4m.me', 'link4m.us', 'link4m.cc', 'link4m.club', 'link4m.site',
      'link4m.online', 'link4m.top', 'link4m.link',
    ],
    description: 'Giao thức chuẩn: go/<CODE> → get-advertise → get-link-info. Crack token widget What-On.',
  },
  {
    name: 'Trang nhiệm vụ What-On',
    domains: [
      'xosodientu.com', 'soikeo.uk.com', 'dienlanh61.com', '88aas.com',
      'hutbephotvietphat.vn', 'fitting.us.com', 'bape-shirt.us.com', '99win.tips',
    ],
    description: 'Full-Auto: Sandbox node:vm giả lập DOM vượt dwell lấy mã nhiệm vụ.',
  },
  {
    name: 'Funlink',
    domains: ['funlink.io'],
    description: 'Full-Auto: Gọi chuỗi 3 bước JSON API (&wait=1 nếu mã chưa chín).',
  },
  {
    name: 'Vuotlink & Ontops',
    domains: ['vuotlink.xyz', 'ontops.link'],
    description: 'Full-Auto: Gọi POST /links/gosl/?alias=<code> (SvelteKit) rồi bám sang ontops.link (Nuxt).',
  },
  {
    name: 'Yêu Money',
    domains: ['yeumoney.com'],
    description: 'Bóc tách thông tin nhiệm vụ, link tìm kiếm và captcha.',
  },
  {
    name: 'Link Tốt',
    domains: ['linktot.net'],
    description: 'Quét HTML và bám expander lấy đích cuối.',
  },
  {
    name: 'Site2s',
    domains: ['site2s.com'],
    description: 'Tự động nhận diện thử thách JS Cloudflare.',
  },
];

// Đọc cấu hình Bật/Tắt (ON/OFF) tự động vượt link
function loadBypassMode() {
  try {
    if (!fs.existsSync(MODE_FILE)) {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const defaultData = { global: false, threads: {} };
      fs.writeFileSync(MODE_FILE, JSON.stringify(defaultData, null, 2), 'utf8');
      return defaultData;
    }
    return JSON.parse(fs.readFileSync(MODE_FILE, 'utf8'));
  } catch (_) {
    return { global: false, threads: {} };
  }
}

// Lưu cấu hình Bật/Tắt
function saveBypassMode(data) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(MODE_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) {
    console.error('[bypass] Lỗi lưu bypass_mode.json:', e);
  }
}

// Kiểm tra xem nhóm/cuộc trò chuyện hiện tại có đang BẬT tự động bypass không
function isBypassAutoOn(targetId) {
  const modeData = loadBypassMode();
  const idStr = String(targetId || '');
  if (idStr && typeof modeData.threads?.[idStr] === 'boolean') {
    return modeData.threads[idStr];
  }
  return Boolean(modeData.global);
}

// Cập nhật chế độ Bật/Tắt
function setBypassMode({ targetId, isAll, enabled }) {
  const modeData = loadBypassMode();
  if (!modeData.threads) modeData.threads = {};

  if (isAll) {
    modeData.global = enabled;
  } else if (targetId) {
    modeData.threads[String(targetId)] = enabled;
  }
  saveBypassMode(modeData);
  return modeData;
}

// Trích xuất các URL từ văn bản
function extractUrls(text) {
  if (!text) return [];
  const urlRegex = /(https?:\/\/[^\s]+)/gi;
  const matches = text.match(urlRegex) || [];
  return Array.from(new Set(matches.map((u) => u.trim())));
}

// Lấy domain từ URL
function getDomainFromUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

// Tìm xem URL có thuộc danh sách dịch vụ được hỗ trợ không
function findSupportedService(rawUrl) {
  const domain = getDomainFromUrl(rawUrl);
  if (!domain) return null;
  for (const s of SUPPORTED_SERVICES) {
    if (s.domains.some((d) => domain === d || domain.endsWith('.' + d))) {
      return { service: s.name, domain };
    }
  }
  return null;
}

// Gọi API Bypass của heohong.site
async function requestBypass(targetUrl) {
  const res = await axios.get(buildApiUrl('/bypass', {}, { includeApiKey: false }), {
    params: {
      url: targetUrl,
      apikey: getApiKey(),
    },
    timeout: 60000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
  });
  return res.data;
}

export default {
  name: 'bypass',
  version: '1.0.0',
  aliases: ['vuotlink', 'vuot', 'getlink', 'unlocklink', 'bp'],
  category: 'Tiện ích',
  description: 'Tự động vượt link rút gọn / giải mã link đích (Link4sub, Linkvertise, ShrinkMe, Link4m, What-on, Funlink...)',
  usage: '!bypass [on | off | on all | off all | status | list | <link>]',
  cooldownMs: 2000,
  hasPermssion: 0,
  credits: 'Dũngkon',

  async execute({ event, args, rawText, reply, senderId, targetId, config, userPermission }) {
    const prefix = config?.prefix || '!';
    const subCommand = (args[0] || '').toLowerCase().trim();
    const scopeArg = (args[1] || '').toLowerCase().trim();
    const isAll = scopeArg === 'all' || scopeArg === 'tatca';

    // =========================================================================
    // 1. BẬT CHẾ ĐỘ TỰ ĐỘNG VƯỢT LINK (ON)
    // =========================================================================
    if (subCommand === 'on' || subCommand === 'bat') {
      const isAdmin = Number(userPermission) >= 1 || (config?.adminIds || []).map(String).includes(String(senderId));
      if (!isAdmin) {
        return reply('⛔ Bạn cần có quyền Quản trị viên (QTV) trở lên để bật tính năng này!');
      }

      if (isAll && Number(userPermission) < 4 && !(config?.adminIds || []).map(String).includes(String(senderId))) {
        return reply('⛔ Chỉ Admin Bot mới có quyền bật tự động vượt link toàn hệ thống (!bypass on all).');
      }

      setBypassMode({ targetId, isAll, enabled: true });
      if (isAll) {
        return reply(
          `🟢 [BYPASS - ĐÃ BẬT TOÀN HỆ THỐNG]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `✅ Đã BẬT tự động vượt link rút gọn cho TẤT CẢ các nhóm & tin nhắn riêng!\n` +
          `👉 Khi bất kỳ ai gửi link rút gọn được hỗ trợ, bot sẽ tự động giải mã và gửi link đích ngay lập tức.\n` +
          `💡 Xem các link hỗ trợ: ${prefix}bypass list`
        );
      }
      return reply(
        `🟢 [BYPASS - ĐÃ BẬT TỰ ĐỘNG VƯỢT LINK]\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `✅ Đã BẬT tính năng tự động giải mã link rút gọn tại nhóm này!\n` +
        `👉 Từ bây giờ, bất kỳ thành viên nào gửi link (Link4sub, Linkvertise, ShrinkMe, Link4m, Funlink, Vuotlink...) thì bot sẽ tự động vượt link và trả về link đích.\n` +
        `💡 Để tắt: Gõ "${prefix}bypass off"`
      );
    }

    // =========================================================================
    // 2. TẮT CHẾ ĐỘ TỰ ĐỘNG VƯỢT LINK (OFF)
    // =========================================================================
    if (subCommand === 'off' || subCommand === 'tat') {
      const isAdmin = Number(userPermission) >= 1 || (config?.adminIds || []).map(String).includes(String(senderId));
      if (!isAdmin) {
        return reply('⛔ Bạn cần có quyền Quản trị viên (QTV) trở lên để tắt tính năng này!');
      }

      if (isAll && Number(userPermission) < 4 && !(config?.adminIds || []).map(String).includes(String(senderId))) {
        return reply('⛔ Chỉ Admin Bot mới có quyền tắt tự động vượt link toàn hệ thống (!bypass off all).');
      }

      setBypassMode({ targetId, isAll, enabled: false });
      if (isAll) {
        return reply(
          `🔴 [BYPASS - ĐÃ TẮT TOÀN HỆ THỐNG]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `🛑 Đã TẮT tính năng tự động vượt link trên toàn bộ bot.\n` +
          `👉 Muốn vượt link bạn cần dùng lệnh thủ công: ${prefix}bypass <link>`
        );
      }
      return reply(
        `🔴 [BYPASS - ĐÃ TẮT TỰ ĐỘNG VƯỢT LINK]\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🛑 Đã chuyển sang chế độ thủ công tại nhóm này.\n` +
        `👉 Muốn vượt link, bạn hãy dùng: ${prefix}bypass <link> (hoặc reply tin nhắn có link rồi gõ "${prefix}bypass").`
      );
    }

    // =========================================================================
    // 3. XEM TRẠNG THÁI HIỆN TẠI (STATUS)
    // =========================================================================
    if (subCommand === 'status' || subCommand === 'check') {
      const isAuto = isBypassAutoOn(targetId);
      const modeData = loadBypassMode();
      return reply(
        `ℹ️ [TRẠNG THÁI TỰ ĐỘNG VƯỢT LINK - BYPASS]\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📍 Hội thoại hiện tại: [ ${isAuto ? '🟢 ĐANG BẬT (Tự động)' : '🔴 ĐANG TẮT (Dùng lệnh thủ công)'} ]\n` +
        `🌐 Toàn hệ thống (Global): [ ${modeData.global ? '🟢 BẬT' : '🔴 TẮT'} ]\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `👉 Bật tự động: ${prefix}bypass on\n` +
        `👉 Tắt tự động: ${prefix}bypass off\n` +
        `👉 Xem domain hỗ trợ: ${prefix}bypass list`
      );
    }

    // =========================================================================
    // 4. XEM DANH SÁCH DOMAIN & DỊCH VỤ HỖ TRỢ (LIST / DOMAINS)
    // =========================================================================
    if (subCommand === 'list' || subCommand === 'domains' || subCommand === 'help' || subCommand === 'ds') {
      const serviceLines = SUPPORTED_SERVICES.map((s, idx) => {
        return `${idx + 1}. 🌐 ${s.name} (${s.domains.slice(0, 3).join(', ')}${s.domains.length > 3 ? '...' : ''})\n   └ ${s.description}`;
      });

      return reply(
        `📋 [DANH SÁCH CÁC LINK RÚT GỌN ĐƯỢC HỖ TRỢ] 📋\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `${serviceLines.join('\n\n')}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `💡 Khi BẬT chế độ tự động (${prefix}bypass on), bất kỳ ai gửi các link trên sẽ được bot giải mã ngay lập tức!`
      );
    }

    // =========================================================================
    // 5. VƯỢT LINK THỦ CÔNG: !bypass <url> HOẶC REPLY TIN NHẮN CÓ LINK
    // =========================================================================
    let targetUrl = null;

    // A. Lấy từ tham số lệnh
    const urlsInArgs = extractUrls(rawText);
    if (urlsInArgs.length > 0) {
      targetUrl = urlsInArgs[0];
    }

    // B. Lấy từ tin nhắn quote reply
    if (!targetUrl) {
      const quote = event?.quote || event?.data?.quote || event?.raw?.quote;
      let quoteText = '';
      if (quote) {
        if (typeof quote === 'string') {
          try {
            const qObj = JSON.parse(quote);
            quoteText = qObj.msg || qObj.text || qObj.content || quote;
          } catch { quoteText = quote; }
        } else {
          quoteText = quote.msg || quote.text || quote.content || quote.href || quote.url || '';
        }
      }
      const urlsInQuote = extractUrls(quoteText);
      if (urlsInQuote.length > 0) {
        targetUrl = urlsInQuote[0];
      }
    }

    // Nếu không có link
    if (!targetUrl) {
      const isAuto = isBypassAutoOn(targetId);
      return reply(
        `🔓 [ LỆNH VƯỢT LINK RÚT GỌN - BYPASS ] 🔓\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Trạng thái tự động hiện tại: [ ${isAuto ? '🟢 ĐANG BẬT' : '🔴 ĐANG TẮT'} ]\n\n` +
        `👉 Cách sử dụng:\n` +
        `• Vượt link trực tiếp: ${prefix}bypass <đường_link_rút_gọn>\n` +
        `  Ví dụ: ${prefix}bypass https://link4sub.com/VkRnN2Y3Fp\n` +
        `• Hoặc Reply vào tin nhắn có link rồi gõ: ${prefix}bypass\n` +
        `• Bật tự động vượt link khi ai đó gửi: ${prefix}bypass on\n` +
        `• Tắt tự động: ${prefix}bypass off\n` +
        `• Xem các domain hỗ trợ: ${prefix}bypass list`
      );
    }

    // Thực hiện giải link
    const matchedService = findSupportedService(targetUrl);
    const serviceName = matchedService ? matchedService.service : 'Rút gọn URL';

    await reply(`⏳ Đang tiến hành giải mã & vượt link [${serviceName}], vui lòng chờ trong giây lát...`);

    try {
      const data = await requestBypass(targetUrl);

      if (data && (data.result || data.target)) {
        const finalUrl = data.result || data.target;
        const tookSeconds = data.took_ms ? (data.took_ms / 1000).toFixed(1) : null;

        let msg = `🔓 [VƯỢT LINK THÀNH CÔNG]\n━━━━━━━━━━━━━━━━━━━━\n`;
        msg += `🌐 Dịch vụ: ${data.service || serviceName}\n`;
        msg += `🔗 Link gốc: ${targetUrl}\n`;
        msg += `🎯 Link đích: ${finalUrl}\n`;
        if (tookSeconds) msg += `⏱️ Thời gian giải: ${tookSeconds}s\n`;
        if (data.note) msg += `📌 Ghi chú: ${data.note}\n`;
        msg += `━━━━━━━━━━━━━━━━━━━━\n`;
        msg += `👉 Bạn có thể bấm trực tiếp vào Link đích để tải hoặc xem nội dung!`;

        return reply(msg);
      }

      return reply(`❌ Không thể giải mã link này hoặc link đã hết hạn: ${data?.message || 'Không có link đích'}`);
    } catch (err) {
      console.error('[bypass error]:', err?.message || err);
      return reply(`❌ Lỗi vượt link: ${err.response?.data?.message || err.message || 'Máy chủ không phản hồi'}`);
    }
  },

  // =========================================================================
  // 6. XỬ LÝ SỰ KIỆN TỰ ĐỘNG (HANDLE EVENT KHI CHẾ ĐỘ ON ĐANG BẬT)
  // =========================================================================
  async handleEvent({ event, rawText, targetId, senderId, reply, isGroup, config }) {
    const cleanText = (rawText || '').trim();
    if (!cleanText) return;

    // Bỏ qua nếu là lệnh có tiền tố (ví dụ !bypass, !help...)
    const prefix = config?.prefix || '!';
    if (cleanText.startsWith(prefix) || cleanText.startsWith('/')) {
      return;
    }

    // Kiểm tra xem chế độ tự động có đang BẬT không. Nếu TẮT -> không làm gì!
    if (!isBypassAutoOn(targetId)) {
      return;
    }

    // Trích xuất các URL có trong tin nhắn
    const urls = extractUrls(cleanText);
    if (urls.length === 0) return;

    // Lọc ra các URL thuộc danh sách domain được hỗ trợ
    for (const url of urls) {
      const matched = findSupportedService(url);
      if (!matched) continue;

      // Chống spam: Nếu URL này vừa được giải trong vòng 60 giây ở cùng nhóm thì bỏ qua
      const cacheKey = `${targetId}:${url}`;
      const lastTime = recentlyBypassed.get(cacheKey) || 0;
      if (Date.now() - lastTime < 60000) {
        continue;
      }
      recentlyBypassed.set(cacheKey, Date.now());

      try {
        await reply(`⏳ Phát hiện link rút gọn [${matched.service}], bot đang tự động vượt link...`);

        const data = await requestBypass(url);
        if (data && (data.result || data.target)) {
          const finalUrl = data.result || data.target;
          const tookSeconds = data.took_ms ? (data.took_ms / 1000).toFixed(1) : null;

          let msg = `🔓 [TỰ ĐỘNG VƯỢT LINK THÀNH CÔNG]\n━━━━━━━━━━━━━━━━━━━━\n`;
          msg += `🌐 Dịch vụ: ${data.service || matched.service}\n`;
          msg += `🔗 Link gốc: ${url}\n`;
          msg += `🎯 Link đích: ${finalUrl}\n`;
          if (tookSeconds) msg += `⏱️ Thời gian giải: ${tookSeconds}s\n`;
          if (data.note) msg += `📌 Ghi chú: ${data.note}\n`;
          msg += `━━━━━━━━━━━━━━━━━━━━\n`;
          msg += `👉 Bấm trực tiếp vào Link đích để truy cập ngay!`;

          await reply(msg);
        }
      } catch (err) {
        console.error('[bypass auto error]:', err?.message || err);
      }
    }
  },
};

