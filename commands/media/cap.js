import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import { URL, fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const CACHE_DIR = fileURLToPath(new URL('../../cache', import.meta.url));
if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

// Hàm tải file ảnh từ URL với xử lý chuyển hướng redirect (301, 302, 307)
function downloadImage(urlStr, destPath, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    try {
      const u = new URL(urlStr);
      const lib = u.protocol === 'https:' ? https : http;
      const req = lib.get(
        urlStr,
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
          },
        },
        (res) => {
          if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
            res.resume();
            return resolve(downloadImage(res.headers.location, destPath, timeoutMs));
          }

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
            try { if (fs.existsSync(destPath)) fs.unlinkSync(destPath); } catch (_) {}
            reject(err);
          });
        }
      );

      req.on('error', reject);
      req.setTimeout(timeoutMs, () => {
        req.destroy(new Error('Tải ảnh chụp màn hình bị quá thời gian'));
      });
    } catch (e) {
      reject(e);
    }
  });
}

// Chụp màn hình trang web: Ưu tiên Puppeteer nội bộ nếu có, tự động fallback sang các dịch vụ chụp chuyên nghiệp
async function captureWebsite(url, outPath, options = {}) {
  const isFullPage = Boolean(options.fullPage);

  // 1. Thử dùng Puppeteer cục bộ nếu máy chủ đã cài đặt
  try {
    let puppeteer = null;
    try {
      puppeteer = require('puppeteer');
    } catch (_) {
      try {
        const mod = await import('puppeteer');
        puppeteer = mod.default || mod;
      } catch (_) {}
    }

    if (puppeteer && typeof puppeteer.launch === 'function') {
      const browser = await puppeteer.launch({
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--disable-gpu',
        ],
        headless: 'new',
      });
      try {
        const page = await browser.newPage();
        await page.setViewport({
          width: options.mobile ? 390 : 1920,
          height: options.mobile ? 844 : 1080,
          isMobile: Boolean(options.mobile),
        });
        await page.setUserAgent(
          options.mobile
            ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
            : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        );
        await page.goto(url, { waitUntil: ['domcontentloaded', 'networkidle2'], timeout: 30000 });
        await page.screenshot({ path: outPath, fullPage: isFullPage });
        if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1000) {
          return { success: true, method: 'puppeteer', path: outPath };
        }
      } finally {
        await browser.close().catch(() => {});
      }
    }
  } catch (puppeteerErr) {
    console.warn('[Cap] Puppeteer gặp lỗi hoặc chưa sẵn sàng, chuyển sang dịch vụ chụp online:', puppeteerErr.message);
  }

  // 2. Dịch vụ chụp Online 1: WordPress Mshots API (Cực nhanh & Ổn định)
  try {
    const mshotsUrl = `https://s0.wp.com/mshots/v1/${encodeURIComponent(url)}?w=1920&h=1080`;
    await downloadImage(mshotsUrl, outPath, 15000);
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 2000) {
      return { success: true, method: 'mshots', path: outPath };
    }
  } catch (_) {}

  // 3. Dịch vụ chụp Online 2: Thum.io
  try {
    const thumUrl = `https://image.thum.io/get/width/1920/crop/1080/noanimate/${url}`;
    await downloadImage(thumUrl, outPath, 15000);
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 2000) {
      return { success: true, method: 'thum.io', path: outPath };
    }
  } catch (_) {}

  // 4. Dịch vụ chụp Online 3: Microlink API
  try {
    const microlinkUrl = `https://api.microlink.io/?url=${encodeURIComponent(url)}&screenshot=true&meta=false&embed=screenshot.url`;
    await downloadImage(microlinkUrl, outPath, 15000);
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 2000) {
      return { success: true, method: 'microlink', path: outPath };
    }
  } catch (_) {}

  throw new Error('Không thể chụp ảnh màn hình trang web qua các phương thức.');
}

export default {
  name: 'cap',
  aliases: ['capture', 'screenshot', 'chupweb', 'chupanhweb'],
  category: 'Tiện ích',
  description: 'Chụp ảnh màn hình trang web (website screenshot) độ phân giải cao',
  usage: '!cap <link website> [full]',
  cooldownMs: 3000,
  hasPermssion: 0,

  async execute({ api, reply, sendPhoto, event, args }) {
    if (!args[0]) {
      const guide =
        `📸 HƯỚNG DẪN DÙNG LỆNH !cap (CHỤP WEBSITE)\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• !cap <link>: Chụp ảnh màn hình trang web\n` +
        `  Ví dụ: !cap https://vnexpress.net\n` +
        `         !cap google.com\n` +
        `         !cap github.com\n` +
        `• !cap full <link>: Chụp toàn bộ chiều dài trang web (Fullpage)\n` +
        `  Ví dụ: !cap full https://dantri.com.vn\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `💡 Link không cần ghi https:// bot sẽ tự động thêm vào.`;
      await reply(guide);
      return;
    }

    let isFullPage = false;
    let targetUrl = args[0].trim();

    if (targetUrl.toLowerCase() === 'full' && args[1]) {
      isFullPage = true;
      targetUrl = args[1].trim();
    } else if (args[1] && args[1].toLowerCase() === 'full') {
      isFullPage = true;
    }

    if (!/^https?:\/\//i.test(targetUrl)) {
      targetUrl = 'https://' + targetUrl;
    }

    try {
      new URL(targetUrl);
    } catch {
      await reply('❌ Đường dẫn website không hợp lệ! Vui lòng nhập link đúng định dạng (Ví dụ: !cap google.com hoặc !cap https://vnexpress.net).');
      return;
    }

    const userName = event.senderName || 'bạn';
    await reply(`⏳ Đang tải và chụp màn hình website "${targetUrl}", ${userName} chờ tý nha...`);

    const outPath = path.join(CACHE_DIR, `cap_${event.conversationId || 'web'}_${Date.now()}.png`);

    try {
      await captureWebsite(targetUrl, outPath, { fullPage: isFullPage });

      const caption =
        `📸 [ẢNH CHỤP MÀN HÌNH WEBSITE]\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🌐 Website: ${targetUrl}\n` +
        `👤 Yêu cầu: ${userName}\n` +
        `📐 Chế độ: ${isFullPage ? 'Toàn trang (Fullpage)' : 'Chuẩn (1920x1080)'}\n` +
        `⏰ Thời gian: ${new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `✨ Ấy dô ${userName} xong rồi nè!`;

      if (typeof sendPhoto === 'function') {
        await sendPhoto(outPath, { caption });
      } else {
        await reply(caption);
      }
    } catch (err) {
      console.error('[Cap] Lỗi chụp website:', err);
      await reply(`❌ Chụp ảnh màn hình thất bại: ${err.message || 'Không thể truy cập trang web này'}. Vui lòng thử lại sau hoặc kiểm tra lại đường link!`);
    } finally {
      const cleanupTimer = setTimeout(() => {
        try {
          if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
        } catch (_) {}
      }, 30000);
      if (cleanupTimer && typeof cleanupTimer.unref === 'function') {
        cleanupTimer.unref();
      }
    }
  },
};

