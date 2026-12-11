import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

class WebVideoBridge {
  constructor() {
    this.api = null;
    this.initPromise = null;
    this.apiZaloPath = path.resolve('./bot/api-zalo');
  }

  getCookiePath() {
    const localCookie = path.resolve('./bot/cookie.txt');
    if (fs.existsSync(localCookie)) return localCookie;
    const rootCookie = path.resolve('./cookie.txt');
    if (fs.existsSync(rootCookie)) return rootCookie;
    return null;
  }

  async getWebApi() {
    if (this.api) return this.api;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const cookiePath = this.getCookiePath();
      if (!cookiePath) {
        throw new Error('Không tìm thấy file cookie.txt. Vui lòng tạo file bot/cookie.txt.');
      }

      const cookie = fs.readFileSync(cookiePath, 'utf8').trim();
      if (!cookie) {
        throw new Error('File cookie.txt đang trống.');
      }

      let imei = 'ba84116f-e091-4cf8-83e9-e1034f923a20-6967ec7261b3cbe6a91d798c6b951c60';
      let userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36';

      const configPath = path.resolve('./bot/config.json');
      if (fs.existsSync(configPath)) {
        try {
          const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
          if (cfg.imei) imei = cfg.imei;
          if (cfg.userAgent) userAgent = cfg.userAgent;
        } catch {
          // Fallback to defaults
        }
      }

      const indexPath = path.join(this.apiZaloPath, 'index.js');
      if (!fs.existsSync(indexPath)) {
        throw new Error(`Không tìm thấy thư viện api-zalo tại: ${indexPath}`);
      }

      const { Zalo } = await import(pathToFileURL(indexPath).href);
      const zalo = new Zalo({
        cookie,
        imei,
        userAgent,
      }, {
        selfListen: false,
        checkUpdate: false,
        logging: false,
      });

      const api = await zalo.login();
      this.api = api;
      return api;
    })();

    try {
      return await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  /**
   * Gửi video trực tiếp qua Zalo Web API
   * Hiển thị bong bóng Video Player có nút Play trong khung chat Zalo.
   */
  async sendVideo({ videoUrl, targetId, isGroup = false, title = '', thumb = null, duration = 60 }) {
    const api = await this.getWebApi();
    const durationSec = typeof duration === 'number' ? duration : (parseInt(String(duration), 10) || 60);
    const durationMs = durationSec * 1000;

    return api.sendVideo({
      videoUrl,
      threadId: String(targetId),
      threadType: isGroup ? 1 : 0, // 0: DirectMessage, 1: GroupMessage
      message: { text: title ? `🎬 ${title}` : '' },
      thumbnail: thumb,
      duration: durationMs,
      metaData: {
        width: 1280,
        height: 720,
        totalSize: 0,
      },
    });
  }
}

export const webVideoBridge = new WebVideoBridge();

