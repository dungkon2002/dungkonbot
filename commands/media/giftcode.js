import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import { URL, fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildApiUrl } from '../../config.js';

const require = createRequire(import.meta.url);

const getSseUrl = () => buildApiUrl('/ptg/coupons/stream');
const getQueryUrl = () => buildApiUrl('/ptg/coupons');

const DATA_DIR = fileURLToPath(new URL('../../data', import.meta.url));
const CACHE_DIR = fileURLToPath(new URL('../../cache', import.meta.url));
const configPath = path.join(DATA_DIR, 'giftcode_active.json');
const knownCodesPath = path.join(DATA_DIR, 'giftcode_known.json');
const iconsDir = path.join(CACHE_DIR, 'ptg_icons');

// Đảm bảo thư mục dữ liệu và cache tồn tại
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(iconsDir)) fs.mkdirSync(iconsDir, { recursive: true });

// Helper nạp canvas an toàn
function getCanvasModule() {
  try {
    return require('canvas');
  } catch (_) {
    try {
      const p = fileURLToPath(new URL('../../node_modules/canvas', import.meta.url));
      return require(p);
    } catch (e) {
      return null;
    }
  }
}

// Đọc cấu hình các nhóm/người dùng đăng ký
function loadConfig() {
  if (!fs.existsSync(configPath)) {
    try {
      fs.writeFileSync(configPath, JSON.stringify({ threads: [], types: {} }, null, 2), 'utf8');
    } catch (_) {}
    return { threads: [], types: {} };
  }
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.threads)) {
      return {
        threads: parsed.threads.map(String),
        types: parsed.types || {},
      };
    }
    if (Array.isArray(parsed)) {
      return {
        threads: parsed.map(String),
        types: {},
      };
    }
    return { threads: [], types: {} };
  } catch (e) {
    console.error('[Giftcode] Lỗi đọc config:', e.message);
    return { threads: [], types: {} };
  }
}

// Đọc danh sách các mã đã ghi nhận để tránh spam
function loadKnownCodes() {
  const knownSet = new Set();
  if (fs.existsSync(knownCodesPath)) {
    try {
      const arr = JSON.parse(fs.readFileSync(knownCodesPath, 'utf8'));
      if (Array.isArray(arr)) {
        arr.forEach((c) => knownSet.add(String(c).trim().toUpperCase()));
      }
    } catch (_) {}
  }
  return knownSet;
}

const initialConfig = loadConfig();

// Khởi tạo state toàn cục
if (!global.dungkonGiftcodeSSE) {
  global.dungkonGiftcodeSSE = {
    req: null,
    activeThreads: initialConfig.threads,
    threadTypes: initialConfig.types,
    knownCodes: loadKnownCodes(),
    hasInitialized: fs.existsSync(knownCodesPath),
    reconnectTimer: null,
    api: null,
  };
} else {
  if (!global.dungkonGiftcodeSSE.activeThreads) {
    global.dungkonGiftcodeSSE.activeThreads = initialConfig.threads;
  }
  if (!global.dungkonGiftcodeSSE.threadTypes) {
    global.dungkonGiftcodeSSE.threadTypes = initialConfig.types;
  }
  if (!global.dungkonGiftcodeSSE.knownCodes) {
    global.dungkonGiftcodeSSE.knownCodes = loadKnownCodes();
  }
}

function saveConfig() {
  try {
    const payload = {
      threads: global.dungkonGiftcodeSSE.activeThreads || [],
      types: global.dungkonGiftcodeSSE.threadTypes || {},
    };
    fs.writeFileSync(configPath, JSON.stringify(payload, null, 2), 'utf8');
  } catch (e) {
    console.error('[Giftcode] Lỗi lưu config:', e.message);
  }
}

function saveKnownCodes() {
  try {
    const arr = Array.from(global.dungkonGiftcodeSSE.knownCodes);
    fs.writeFileSync(knownCodesPath, JSON.stringify(arr, null, 2), 'utf8');
  } catch (e) {
    console.error('[Giftcode] Lỗi lưu knownCodes:', e.message);
  }
}

// Tải file từ URL về bộ nhớ đệm
function downloadFile(url, destPath) {
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 0) {
    return Promise.resolve(destPath);
  }
  return new Promise((resolve, reject) => {
    try {
      const u = new URL(url);
      const lib = u.protocol === 'https:' ? https : http;
      const req = lib.get(url, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        const fileStream = fs.createWriteStream(destPath);
        res.pipe(fileStream);
        fileStream.on('finish', () => {
          fileStream.close();
          resolve(destPath);
        });
        fileStream.on('error', (err) => {
          try { fs.unlinkSync(destPath); } catch (_) {}
          reject(err);
        });
      });
      req.on('error', reject);
      req.setTimeout(15000, () => {
        req.destroy(new Error('Timeout khi tải ảnh'));
      });
    } catch (e) {
      reject(e);
    }
  });
}

// Tải tất cả icon phần thưởng của coupon
async function downloadRewardIcons(rewards) {
  const downloaded = [];
  if (!Array.isArray(rewards) || rewards.length === 0) return downloaded;

  for (let i = 0; i < rewards.length; i++) {
    const rew = rewards[i];
    if (!rew.icon) continue;
    try {
      let filename = `icon_${i}.png`;
      try {
        const parsed = new URL(rew.icon);
        const b = path.basename(parsed.pathname);
        if (b && b.length < 100) filename = b;
      } catch (_) {}

      const dest = path.join(iconsDir, filename);
      await downloadFile(rew.icon, dest);
      if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
        downloaded.push(dest);
      }
    } catch (e) {
      console.error(`[Giftcode] Lỗi tải icon (${rew.icon}):`, e.message);
    }
  }
  return downloaded;
}

// Tạo thẻ ảnh tổng hợp phần thưởng bằng Canvas
async function createRewardCard(coupon) {
  const Canvas = getCanvasModule();
  if (!Canvas || !Canvas.createCanvas) return null;

  try {
    const { createCanvas, loadImage } = Canvas;
    const rewards = Array.isArray(coupon.rewards) ? coupon.rewards : [];
    const width = 850;
    const padding = 28;
    const itemHeight = 100;
    const headerHeight = 160;
    const footerHeight = 45;
    const count = Math.max(rewards.length, 1);
    const height = headerHeight + count * (itemHeight + 14) + footerHeight;

    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');

    // Background Gradient cao cấp
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#0b0f19');
    bgGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Viền phát sáng thẻ
    ctx.strokeStyle = coupon.canUseOnVng ? '#10b981' : '#f59e0b';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, width - 6, height - 6);

    // Tiêu đề
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 18px Arial';
    ctx.fillText('✨ PLAY TOGETHER GIFTCODE', padding, 45);

    // Tên mã Giftcode
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 36px Arial';
    ctx.fillText(coupon.code || 'GIFTCODE', padding, 90);

    // Trạng thái VNG
    ctx.fillStyle = coupon.canUseOnVng ? '#34d399' : '#fb7185';
    ctx.font = 'bold 18px Arial';
    const vngText = coupon.vngStatusText || (coupon.canUseOnVng ? 'Hợp lệ - Dùng được cho VNG' : 'Chỉ dùng cho bản Global');
    ctx.fillText(vngText, padding, 125);

    // Hạn dùng
    ctx.fillStyle = '#94a3b8';
    ctx.font = '16px Arial';
    const expText = coupon.expiresAtVi || coupon.timeLeft || 'Không giới hạn';
    ctx.fillText('Hạn: ' + expText, padding + 380, 125);

    // Đường gạch phân cách
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding, headerHeight - 15);
    ctx.lineTo(width - padding, headerHeight - 15);
    ctx.stroke();

    const gradeColors = {
      epic: '#c084fc',
      legendary: '#fbbf24',
      rare: '#60a5fa',
      uncommon: '#4ade80',
      common: '#cbd5e1',
      normal: '#cbd5e1',
    };

    let y = headerHeight;
    if (rewards.length === 0) {
      ctx.fillStyle = 'rgba(30, 41, 59, 0.7)';
      ctx.fillRect(padding, y, width - padding * 2, itemHeight);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'italic 20px Arial';
      ctx.fillText('Chi tiết phần thưởng xem trực tiếp trong game sau khi nhập mã', padding + 20, y + 55);
    } else {
      for (let i = 0; i < rewards.length; i++) {
        const rew = rewards[i];
        const gradeKey = String(rew.grade || 'common').toLowerCase();
        const gradeColor = gradeColors[gradeKey] || '#cbd5e1';

        // Nền hộp quà
        ctx.fillStyle = 'rgba(30, 41, 59, 0.7)';
        ctx.fillRect(padding, y, width - padding * 2, itemHeight);

        // Cột màu độ hiếm
        ctx.fillStyle = gradeColor;
        ctx.fillRect(padding, y, 6, itemHeight);

        // Vẽ ảnh icon quà hoặc icon placeholder
        let drewIcon = false;
        if (rew.icon) {
          try {
            let localPath = null;
            try {
              const parsed = new URL(rew.icon);
              const b = path.basename(parsed.pathname);
              if (b) {
                const p = path.join(iconsDir, b);
                if (fs.existsSync(p)) localPath = p;
              }
            } catch (_) {}

            const img = await loadImage(localPath || rew.icon);
            ctx.drawImage(img, padding + 18, y + 10, 80, 80);
            drewIcon = true;
          } catch (_) {}
        }

        if (!drewIcon) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
          ctx.fillRect(padding + 18, y + 10, 80, 80);
          ctx.fillStyle = gradeColor;
          ctx.font = '36px Arial';
          ctx.fillText('🎁', padding + 38, y + 62);
        }

        // Tên phần thưởng
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 22px Arial';
        ctx.fillText(rew.name || 'Phần thưởng', padding + 115, y + 42);

        // Số lượng
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 20px Arial';
        ctx.fillText('x' + (rew.amount ?? 1), padding + 115, y + 78);

        // Cấp bậc độ hiếm
        ctx.fillStyle = gradeColor;
        ctx.font = 'bold 16px Arial';
        ctx.fillText('[' + (rew.grade || 'COMMON').toUpperCase() + ']', padding + 220, y + 78);

        y += itemHeight + 14;
      }
    }

    // Footer
    ctx.fillStyle = '#64748b';
    ctx.font = 'italic 15px Arial';
    ctx.fillText('Realtime Giftcode Play Together • Nhập code tại trang chủ Play Together', padding, height - 18);

    const cardPath = path.join(iconsDir, `card_${coupon.code || 'code'}_${Date.now()}.png`);
    fs.writeFileSync(cardPath, canvas.toBuffer('image/png'));
    return cardPath;
  } catch (err) {
    console.error('[Giftcode] Lỗi tạo card canvas:', err.message);
    return null;
  }
}

// Lấy thông tin chi tiết của 1 mã code
function getCouponDetail(code) {
  const url = buildApiUrl('/ptg/coupons', { code });
  return new Promise((resolve, reject) => {
    try {
      https.get(url, (res) => {
        let data = '';
        res.on('data', (chunk) => data += chunk);
        res.on('end', () => {
          try {
            const json = JSON.parse(data);
            resolve(json);
          } catch (e) {
            reject(new Error('Lỗi parse JSON từ API'));
          }
        });
      }).on('error', reject);
    } catch (e) {
      reject(e);
    }
  });
}

// Lấy danh sách tất cả giftcode
function getCouponsList() {
  return new Promise((resolve, reject) => {
    try {
      https.get(getQueryUrl(), (res) => {
        let data = '';
        res.on('data', (chunk) => data += chunk);
        res.on('end', () => {
          try {
            const json = JSON.parse(data);
            resolve(json);
          } catch (e) {
            reject(new Error('Lỗi parse JSON từ danh sách API'));
          }
        });
      }).on('error', reject);
    } catch (e) {
      reject(e);
    }
  });
}

const GRADE_ICONS = {
  epic: '🟣',
  legendary: '🟡',
  rare: '🔵',
  uncommon: '🟢',
  common: '⚪',
  normal: '⚪',
};

// Định dạng tin nhắn mô tả coupon
function formatCouponMessage(coupon, isNew = false) {
  const code = coupon.code || 'N/A';
  const vngStatus = coupon.canUseOnVng
    ? '✅ Hợp lệ - Dùng được cho Play Together VNG'
    : '❌ Chỉ dành cho bản Global (Quốc tế), KHÔNG dùng được cho VNG';
  const expire = coupon.expiresAtVi || coupon.timeLeft || 'Không giới hạn';
  const timeLeft = coupon.timeLeft ? ` (${coupon.timeLeft})` : '';
  const versions = Array.isArray(coupon.versions) ? coupon.versions.join(', ') : 'GLOBAL, VNG';
  const rewards = Array.isArray(coupon.rewards) ? coupon.rewards : [];

  let msg = isNew ? '🌟 [GIFTCODE MỚI PLAY TOGETHER]\n' : '🎁 [THÔNG TIN GIFTCODE PLAY TOGETHER]\n';
  msg += '━━━━━━━━━━━━━━━━━━━━\n';
  msg += `🎟️ Mã Code: ${code}\n`;
  msg += `📌 Trạng thái: ${vngStatus}\n`;
  msg += `⏰ Hạn dùng: ${expire}${timeLeft}\n`;
  msg += `🌐 Phiên bản: ${versions}\n`;
  msg += `📦 Tổng phần thưởng: ${rewards.length} món\n`;
  msg += '━━━━━━━━━━━━━━━━━━━━\n';

  if (rewards.length > 0) {
    msg += '🎁 CHI TIẾT PHẦN THƯỞNG:\n';
    rewards.forEach((r, idx) => {
      const icon = GRADE_ICONS[String(r.grade || 'common').toLowerCase()] || '🎁';
      const gradeText = r.grade ? ` [${r.grade.toUpperCase()}]` : '';
      msg += `${idx + 1}. ${icon} ${r.name || 'Vật phẩm'} x${r.amount ?? 1}${gradeText}\n`;
    });
    msg += '━━━━━━━━━━━━━━━━━━━━\n';
  }

  msg += isNew
    ? '⚡ Hãy nhanh tay mở game hoặc vào web để nhập ngay kẻo hết hạn!'
    : `💡 Sao chép mã code: ${code}`;

  return msg;
}

// Gửi tin nhắn và ảnh thẻ an toàn tới từng box (tự thích ứng Direct vs Group)
async function sendGiftcodeToThread(api, tid, msg, cardFile = null, isDirect = false) {
  if (!api || !tid || !msg) return;
  const targetIdStr = String(tid);
  const directMode = isDirect || global.dungkonGiftcodeSSE.threadTypes?.[targetIdStr] === 'direct';

  // 1. Thử gửi dạng ảnh kèm caption nếu có cardFile
  if (cardFile && fs.existsSync(cardFile) && typeof api.sendPhoto === 'function') {
    try {
      await api.sendPhoto(cardFile, targetIdStr, { direct: directMode, caption: msg });
      return;
    } catch (photoErr) {
      if (String(photoErr?.message || '').includes('không tồn tại')) {
        try {
          await api.sendPhoto(cardFile, targetIdStr, { direct: !directMode, caption: msg });
          if (global.dungkonGiftcodeSSE.threadTypes) {
            global.dungkonGiftcodeSSE.threadTypes[targetIdStr] = !directMode ? 'direct' : 'group';
            saveConfig();
          }
          return;
        } catch (_) {}
      }
      console.warn(`[Giftcode] Gửi ảnh thẻ box ${targetIdStr} thất bại, chuyển sang gửi tin nhắn văn bản:`, photoErr.message);
    }
  }

  // 2. Thử gửi dạng tin riêng nếu đã đánh dấu
  if (directMode) {
    try {
      if (typeof api.sendText === 'function') {
        await api.sendText(msg, targetIdStr, { direct: true });
      } else if (typeof api.sendMessage === 'function') {
        await api.sendMessage(msg, targetIdStr, 0);
      }
      return;
    } catch (err) {
      console.warn(`[Giftcode] Gửi tin riêng box ${targetIdStr} thất bại, thử chế độ nhóm:`, err.message);
    }
  }

  // 3. Gửi dạng nhóm với fallback
  try {
    if (typeof api.sendText === 'function') {
      await api.sendText(msg, targetIdStr, { direct: false });
    } else if (typeof api.sendMessage === 'function') {
      await api.sendMessage(msg, targetIdStr, 1);
    }
  } catch (err) {
    if (String(err?.message || '').includes('không tồn tại')) {
      try {
        if (typeof api.sendText === 'function') {
          await api.sendText(msg, targetIdStr, { direct: true });
        } else if (typeof api.sendMessage === 'function') {
          await api.sendMessage(msg, targetIdStr, 0);
        }
        if (global.dungkonGiftcodeSSE.threadTypes) {
          global.dungkonGiftcodeSSE.threadTypes[targetIdStr] = 'direct';
          saveConfig();
        }
      } catch (err2) {
        console.error(`[Giftcode] Gửi tin riêng fallback thất bại box ${targetIdStr}:`, err2.message);
      }
    } else {
      console.error(`[Giftcode] Lỗi gửi tin box ${targetIdStr}:`, err.message);
    }
  }
}

// Gửi broadcast giftcode mới tới tất cả các box đăng ký
async function broadcastGiftcode(api, rawCoupon) {
  const list = global.dungkonGiftcodeSSE.activeThreads;
  if (!list || !list.length) return;

  let coupon = rawCoupon;
  if (!coupon.rewards || !coupon.vngStatusText) {
    try {
      const detailRes = await getCouponDetail(coupon.code);
      if (detailRes && detailRes.status && (detailRes.data || detailRes.rewards)) {
        coupon = { ...coupon, ...detailRes, ...(detailRes.data || {}) };
      }
    } catch (e) {
      console.error(`[Giftcode] Lỗi query detail cho ${coupon.code}:`, e.message);
    }
  }

  // Tuyệt đối không broadcast nếu mã đã hết hạn sử dụng
  if (coupon.isExpired === true) {
    console.log(`[Giftcode SSE] Mã "${coupon.code}" đã hết hạn sử dụng. Bỏ qua broadcast.`);
    return;
  }

  const msg = formatCouponMessage(coupon, true);
  await downloadRewardIcons(coupon.rewards);
  const cardFile = await createRewardCard(coupon);

  console.log(`[Giftcode SSE] Bắt đầu phát sóng giftcode "${coupon.code}" tới ${list.length} box.`);

  for (const tid of list) {
    await sendGiftcodeToThread(api, tid, msg, cardFile);
  }

  if (cardFile) {
    setTimeout(() => {
      try {
        if (fs.existsSync(cardFile)) fs.unlinkSync(cardFile);
      } catch (_) {}
    }, 30000);
  }
}

// Đồng bộ toàn bộ mã hiện có từ API vào knownCodes để tránh broadcast mã cũ khi khởi động hoặc reconnect
async function syncAllExistingCodes() {
  try {
    const res = await getCouponsList();
    const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res?.coupons) ? res.coupons : []);
    if (list.length > 0) {
      let count = 0;
      list.forEach((c) => {
        if (c.code) {
          const codeUpper = String(c.code).trim().toUpperCase();
          if (!global.dungkonGiftcodeSSE.knownCodes.has(codeUpper)) {
            global.dungkonGiftcodeSSE.knownCodes.add(codeUpper);
            count++;
          }
        }
      });
      if (count > 0) {
        saveKnownCodes();
        console.log(`[Giftcode SSE] Đã đồng bộ thêm ${count} mã có sẵn từ database (Tổng known: ${global.dungkonGiftcodeSSE.knownCodes.size}).`);
      }
    }
  } catch (err) {
    console.warn('[Giftcode SSE] Không thể đồng bộ mã từ API trước:', err.message);
  }
}

// Xử lý giftcode từ luồng SSE
async function handleStreamCoupon(api, couponObj) {
  if (!couponObj) return;
  const rawCode = couponObj.code || couponObj.couponCode;
  if (!rawCode) return;
  const code = String(rawCode).trim().toUpperCase();

  // Bỏ qua nếu mã đã biết hoặc đã từng xử lý
  if (global.dungkonGiftcodeSSE.knownCodes.has(code)) {
    return;
  }

  // Bỏ qua nếu là mã đã hết hạn
  if (couponObj.isExpired === true) {
    global.dungkonGiftcodeSSE.knownCodes.add(code);
    saveKnownCodes();
    return;
  }

  // Đánh dấu mã mới
  global.dungkonGiftcodeSSE.knownCodes.add(code);
  saveKnownCodes();

  console.log(`[Giftcode SSE] 🔥 Phát hiện giftcode MỚI: ${code}`);
  await broadcastGiftcode(api, { ...couponObj, code });
}

async function startGiftcodeSse(apiUrl, api) {
  if (global.dungkonGiftcodeSSE.req || global.dungkonGiftcodeSSE.isConnecting) return;
  global.dungkonGiftcodeSSE.isConnecting = true;

  try {
    // Luôn nạp trước tất cả mã hiện có từ API để tuyệt đối không spam mã cũ khi khởi động/kết nối lại
    await syncAllExistingCodes();
  } catch (_) {}

  const u = new URL(apiUrl);
  const lib = u.protocol === 'https:' ? https : http;
  const state = { suppressManualError: false };

  console.log('[Giftcode SSE] Đang kết nối đến server...');

  const req = lib.request(
    {
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: `${u.pathname}${u.search}`,
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
    },
    (res) => {
      global.dungkonGiftcodeSSE.isConnecting = false;
      if (res.statusCode && (res.statusCode < 200 || res.statusCode >= 300)) {
        if (!state.suppressManualError) reconnect(apiUrl, api, new Error(`HTTP ${res.statusCode}`));
        res.resume();
        return;
      }

      res.setEncoding('utf8');
      let buf = '';

      res.on('data', async (chunk) => {
        buf += chunk;
        buf = buf.replace(/\r\n/g, '\n');

        let sep;
        while ((sep = buf.indexOf('\n\n')) !== -1) {
          const block = buf.slice(0, sep);
          buf = buf.slice(sep + 2);

          if (!block) continue;
          const lines = block
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean);

          if (!lines.length) continue;
          if (lines.every((line) => line.startsWith(':'))) continue; // ping

          const eventLine = lines.find((line) => line.startsWith('event:'));
          const eventType = eventLine ? eventLine.slice(6).trim() : null;

          const dataLines = lines
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim());
          if (!dataLines.length) continue;

          try {
            const payload = JSON.parse(dataLines.join('\n'));
            if (!payload) continue;

            // Bỏ qua heartbeat / ping / connected
            if (eventType === 'ping' || payload.type === 'ping' || payload.type === 'heartbeat' || payload.type === 'connected') {
              continue;
            }

            // 1. Snapshot ban đầu từ server: Luôn lưu vào knownCodes làm mốc, TUYỆT ĐỐI KHÔNG broadcast mã trong snapshot
            if (eventType === 'snapshot' || payload.type === 'snapshot' || Array.isArray(payload) || Array.isArray(payload.coupons)) {
              const list = Array.isArray(payload) ? payload : (Array.isArray(payload.coupons) ? payload.coupons : []);
              list.forEach((c) => {
                if (c && c.code) global.dungkonGiftcodeSSE.knownCodes.add(String(c.code).trim().toUpperCase());
              });
              saveKnownCodes();
              console.log(`[Giftcode SSE] Đã đồng bộ ${list.length} mã từ snapshot ban đầu (Tổng known: ${global.dungkonGiftcodeSSE.knownCodes.size}).`);
              continue;
            }

            // 2. Initial connected từ server: Luôn lưu vào knownCodes làm mốc, TUYỆT ĐỐI KHÔNG broadcast mã trong initial_connected
            if (eventType === 'initial_connected' || payload.type === 'initial_connected' || Array.isArray(payload.activeCodes)) {
              const list = Array.isArray(payload.activeCodes) ? payload.activeCodes : [];
              list.forEach((c) => {
                if (c) global.dungkonGiftcodeSSE.knownCodes.add(String(c).trim().toUpperCase());
              });
              saveKnownCodes();
              console.log(`[Giftcode SSE] Đã đồng bộ ${list.length} mã từ initial_connected.`);
              continue;
            }

            // 3. Sự kiện mã mới thời gian thực (new_coupon / coupon / code mới)
            if (payload.type === 'new_coupon' || payload.type === 'coupon' || payload.code || payload.couponCode || payload.coupon) {
              const couponObj = payload.coupon || payload;
              await handleStreamCoupon(api, couponObj);
            }
          } catch (e) {
            console.error('[Giftcode SSE] Lỗi parse JSON:', e.message);
          }
        }
      });

      res.on('error', (e) => {
        global.dungkonGiftcodeSSE.isConnecting = false;
        if (!state.suppressManualError) reconnect(apiUrl, api, e);
      });
      res.on('end', () => {
        global.dungkonGiftcodeSSE.isConnecting = false;
        if (!state.suppressManualError) reconnect(apiUrl, api, new Error('Server ngắt kết nối'));
      });
    }
  );

  req._suppressManualError = state;
  req.on('error', (e) => {
    global.dungkonGiftcodeSSE.isConnecting = false;
    if (!state.suppressManualError) reconnect(apiUrl, api, e);
  });
  req.end();
  global.dungkonGiftcodeSSE.req = req;
}

function reconnect(apiUrl, api, err) {
  console.error(`[Giftcode SSE Error]: ${err.message}.`);
  global.dungkonGiftcodeSSE.isConnecting = false;

  if (global.dungkonGiftcodeSSE.req) {
    try { global.dungkonGiftcodeSSE.req.destroy(); } catch (_) {}
  }
  global.dungkonGiftcodeSSE.req = null;

  if (global.dungkonGiftcodeSSE.activeThreads.length > 0) {
    if (global.dungkonGiftcodeSSE.reconnectTimer) clearTimeout(global.dungkonGiftcodeSSE.reconnectTimer);
    const retryDelay = (err.message && (err.message.includes('403') || err.message.includes('401'))) ? 30000 : 15000;
    global.dungkonGiftcodeSSE.reconnectTimer = setTimeout(() => {
      startGiftcodeSse(apiUrl, api || global.dungkonGiftcodeSSE.api);
    }, retryDelay);
  }
}

function manualReconnect(apiUrl, api) {
  global.dungkonGiftcodeSSE.isConnecting = false;
  if (global.dungkonGiftcodeSSE.reconnectTimer) {
    clearTimeout(global.dungkonGiftcodeSSE.reconnectTimer);
    global.dungkonGiftcodeSSE.reconnectTimer = null;
  }
  if (global.dungkonGiftcodeSSE.req) {
    try {
      if (global.dungkonGiftcodeSSE.req._suppressManualError) {
        global.dungkonGiftcodeSSE.req._suppressManualError.suppressManualError = true;
      }
      global.dungkonGiftcodeSSE.req.destroy();
    } catch (_) {}
    global.dungkonGiftcodeSSE.req = null;
  }
  console.log('[Giftcode SSE] Buộc kết nối lại luồng...');
  startGiftcodeSse(apiUrl, api || global.dungkonGiftcodeSSE.api);
}

export default {
  name: 'giftcode',
  aliases: ['giffcode', 'coupon', 'codeptg', 'ptgcode'],
  category: 'Game',
  description: 'Nhận thông báo & kiểm tra Giftcode Play Together (kèm ảnh thẻ quà tặng Canvas)',
  usage: '!giftcode [on | off | status | reconnect | list | check <mã> | <mã>]',
  cooldownMs: 2000,
  hasPermssion: 0,

  async execute({ api, event, args, reply, targetId, isGroup }) {
    if (api) global.dungkonGiftcodeSSE.api = api;
    const threadID = String(targetId || event?.conversationId || event?.threadId);
    const isDirect = !isGroup;

    if (global.dungkonGiftcodeSSE.threadTypes) {
      global.dungkonGiftcodeSSE.threadTypes[threadID] = isDirect ? 'direct' : 'group';
    }

    const action = (args[0] || '').toLowerCase().trim();
    const list = global.dungkonGiftcodeSSE.activeThreads;

    // 1. BẬT THÔNG BÁO (!giftcode on)
    if (action === 'on') {
      if (list.includes(threadID)) {
        await reply('ℹ️ Box này đã ở chế độ nhận thông báo Giftcode Play Together rồi.');
        return;
      }
      list.push(threadID);
      saveConfig();

      if (!global.dungkonGiftcodeSSE.req) {
        startGiftcodeSse(getSseUrl(), api);
      }

      await reply('✅ Đã BẬT thông báo Giftcode Realtime cho box này. Khi có code mới bot sẽ lập tức thông báo kèm hình ảnh thẻ quà tặng!');
      return;
    }

    // 2. TẮT THÔNG BÁO (!giftcode off)
    if (action === 'off') {
      if (!list.includes(threadID)) {
        await reply('ℹ️ Box này chưa bật thông báo nhận Giftcode.');
        return;
      }
      global.dungkonGiftcodeSSE.activeThreads = list.filter((id) => id !== threadID);
      saveConfig();

      if (global.dungkonGiftcodeSSE.activeThreads.length === 0 && global.dungkonGiftcodeSSE.req) {
        if (global.dungkonGiftcodeSSE.reconnectTimer) {
          clearTimeout(global.dungkonGiftcodeSSE.reconnectTimer);
          global.dungkonGiftcodeSSE.reconnectTimer = null;
        }
        try { global.dungkonGiftcodeSSE.req.destroy(); } catch (_) {}
        global.dungkonGiftcodeSSE.req = null;
        console.log('[Giftcode] Đã ngắt kết nối SSE do không còn box nào sử dụng.');
      }

      await reply('❌ Đã TẮT thông báo Giftcode cho box này.');
      return;
    }

    // 3. TRẠNG THÁI (!giftcode status)
    if (action === 'status') {
      const isSubbed = list.includes(threadID);
      const isRunning = !!global.dungkonGiftcodeSSE.req;
      const knownCount = global.dungkonGiftcodeSSE.knownCodes.size;
      const statusMsg =
        `📊 TRẠNG THÁI GIFTCODE (SSE)\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `- Box này: ${isSubbed ? 'Đang bật nhận code 🟢' : 'Đã tắt 🔴'}\n` +
        `- Chế độ: ${isDirect ? 'Tin riêng (1-1)' : 'Nhóm chat'}\n` +
        `- Luồng SSE: ${isRunning ? 'Đang kết nối 🟢' : 'Đang ngắt 🔴'}\n` +
        `- Tổng box nhận tin: ${list.length}\n` +
        `- Tổng mã đã ghi nhận: ${knownCount}\n` +
        `- Máy chủ: Realtime Play Together Server`;
      await reply(statusMsg);
      return;
    }

    // 4. KẾT NỐI LẠI (!giftcode reconnect | connect)
    if (action === 'reconnect' || action === 'connect') {
      manualReconnect(getSseUrl(), api);
      await reply('🔄 Đang thử kết nối lại luồng nhận Giftcode Realtime...');
      return;
    }

    // 5. DANH SÁCH GIFTCODE CÒN HẠN (!giftcode list)
    if (action === 'list') {
      await reply('⏳ Đang lấy danh sách Giftcode còn hạn từ hệ thống...');
      try {
        const res = await getCouponsList();
        if (!res || res.status === false) {
          await reply(`❌ Không thể lấy danh sách: ${res?.message || 'Lỗi không xác định'}`);
          return;
        }

        const rawList = Array.isArray(res.data) ? res.data : (Array.isArray(res.coupons) ? res.coupons : []);
        const activeCoupons = rawList.filter((c) => !c.isExpired);

        if (!activeCoupons.length) {
          await reply('ℹ️ Hiện tại không có mã Giftcode nào còn hạn sử dụng.');
          return;
        }

        let msg = `🎁 DANH SÁCH GIFTCODE CÒN HẠN (${activeCoupons.length} MÃ)\n`;
        msg += `━━━━━━━━━━━━━━━━━━━━\n`;
        activeCoupons.forEach((c, idx) => {
          const vngBadge = c.canUseOnVng ? ' [VNG/Global]' : ' [Global]';
          const exp = c.expiresAtVi || c.timeLeft || 'Không thời hạn';
          msg += `${idx + 1}. 🎟️ ${c.code}${vngBadge}\n   ⏰ Hạn: ${exp}\n`;
        });
        msg += `━━━━━━━━━━━━━━━━━━━━\n`;
        msg += `💡 Dùng: "!giftcode <MÃ>" để xem chi tiết & ảnh phần thưởng.`;
        await reply(msg);
        return;
      } catch (e) {
        console.error('[Giftcode] Lỗi lấy danh sách:', e);
        await reply(`❌ Lỗi lấy danh sách giftcode: ${e.message}`);
        return;
      }
    }

    // 6. KIỂM TRA MÃ GIFTCODE (CÓ ẢNH THẺ CANVAS PHẦN THƯỞNG)
    const codeToCheck = (action === 'check' ? args[1] : action)?.trim();
    if (codeToCheck) {
      const cleanCode = codeToCheck.toUpperCase();
      await reply(`⏳ Đang kiểm tra mã "${cleanCode}" và tải hình ảnh phần thưởng...`);
      try {
        const res = await getCouponDetail(cleanCode);

        if (!res || res.status === false) {
          const failMsg = res?.message || `Mã giftcode "${cleanCode}" không tồn tại hoặc chưa được hệ thống ghi nhận.`;
          await reply(`❌ ${failMsg}`);
          return;
        }

        const coupon = {
          ...res,
          ...(res.data || {}),
          code: cleanCode,
        };

        const msgBody = formatCouponMessage(coupon, false);

        // Tải icon phần thưởng
        await downloadRewardIcons(coupon.rewards);

        // Tạo ảnh card tổng hợp bằng canvas
        const cardFile = await createRewardCard(coupon);

        await sendGiftcodeToThread(api, threadID, msgBody, cardFile, isDirect);

        if (cardFile) {
          setTimeout(() => {
            try {
              if (fs.existsSync(cardFile)) fs.unlinkSync(cardFile);
            } catch (_) {}
          }, 30000);
        }
        return;
      } catch (e) {
        console.error('[Giftcode] Lỗi khi kiểm tra mã:', e);
        await reply(`❌ Lỗi kiểm tra mã: ${e.message}`);
        return;
      }
    }

    // 7. HƯỚNG DẪN MẶC ĐỊNH
    const guide =
      `🎁 HƯỚNG DẪN SỬ DỤNG LỆNH GIFTCODE\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• !giftcode <Mã>: Kiểm tra chi tiết giftcode & lấy ảnh thẻ quà tặng\n` +
      `• !giftcode check <Mã>: Kiểm tra mã giftcode\n` +
      `• !giftcode list: Xem danh sách các giftcode đang còn hạn\n` +
      `• !giftcode on: Bật thông báo nhận giftcode mới cho box\n` +
      `• !giftcode off: Tắt thông báo cho box\n` +
      `• !giftcode status: Xem trạng thái luồng SSE và box\n` +
      `• !giftcode reconnect: Buộc kết nối lại luồng nhận code\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💡 Ví dụ: !giftcode SPOOKYTOGETHER2026`;
    await reply(guide);
  },

  async onLoad({ api }) {
    if (api) global.dungkonGiftcodeSSE.api = api;
    if (global.dungkonGiftcodeSSE.activeThreads.length > 0 && !global.dungkonGiftcodeSSE.req) {
      console.log(`[Giftcode] Tự động khởi động lại luồng SSE cho ${global.dungkonGiftcodeSSE.activeThreads.length} box đã đăng ký.`);
      startGiftcodeSse(getSseUrl(), api);
    }
  },
};
