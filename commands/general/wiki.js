import wiki from 'wikijs';
import axios from 'axios';

export default {
  name: 'wiki',
  version: '2.0.0',
  aliases: ['wikipedia', 'tudien', 'tracuu'],
  category: 'Tiện ích',
  description: 'Tra cứu thông tin, kiến thức bách khoa toàn thư qua Wikipedia',
  usage: '!wiki [en/vi] <nội dung cần tra cứu>',
  cooldownMs: 2000,
  hasPermssion: 0,
  credits: 'Dũngkon',
  dependencies: {
    wikijs: '^6.4.1',
  },

  async execute({ args, reply, sendPhoto, config }) {
    const prefix = config?.prefix || '!';

    if (!args || args.length === 0) {
      return reply(
        `📖 [ TRA CỨU BÁCH KHOA WIKIPEDIA ] 📖\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `👉 Cú pháp: ${prefix}wiki <từ khóa cần tìm>\n` +
        `👉 Tra cứu tiếng Anh: ${prefix}wiki en <từ khóa>\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📌 Ví dụ:\n` +
        `• ${prefix}wiki Việt Nam\n` +
        `• ${prefix}wiki Bác Hồ\n` +
        `• ${prefix}wiki Trái Đất\n` +
        `• ${prefix}wiki en Artificial Intelligence`
      );
    }

    let lang = 'vi';
    let query = '';

    const first = (args[0] || '').toLowerCase().trim();
    if (first === 'en' || first === 'eng' || first === 'english') {
      lang = 'en';
      query = args.slice(1).join(' ').trim();
    } else if (first === 'vi' || first === 'vn' || first === 'vietnam') {
      lang = 'vi';
      query = args.slice(1).join(' ').trim();
    } else {
      query = args.join(' ').trim();
    }

    if (!query) {
      return reply(`⚠️ Vui lòng nhập nội dung hoặc từ khóa bạn muốn tra cứu trên Wikipedia!`);
    }

    const apiUrl = `https://${lang}.wikipedia.org/w/api.php`;
    const w = wiki({
      apiUrl,
      headers: {
        'User-Agent': 'ZaloBot/2.0 (https://github.com/dungk; dungkon@example.com) wikijs/6.4.1',
      },
    });

    try {
      let page = null;

      // 1. Thử lấy trực tiếp trang theo tiêu đề
      try {
        page = await w.page(query);
      } catch {
        // 2. Nếu không khớp chính xác, tìm kiếm danh sách bài viết liên quan
        const searchRes = await w.search(query, 5);
        if (searchRes?.results && searchRes.results.length > 0) {
          page = await w.page(searchRes.results[0]);
        }
      }

      if (!page) {
        return reply(`❌ Không tìm thấy thông tin phù hợp cho từ khóa "${query}" trên Wikipedia (${lang.toUpperCase()})!`);
      }

      const title = page.raw?.title || query;
      const summary = await page.summary();

      if (!summary || !summary.trim()) {
        return reply(`⚠️ Bài viết "${title}" trên Wikipedia không có phần tóm tắt nội dung.`);
      }

      let cleanSummary = summary.trim();
      if (cleanSummary.length > 1200) {
        cleanSummary = cleanSummary.slice(0, 1195) + '...';
      }

      const pageUrl = page.raw?.fullurl || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;

      const caption =
        `🌐 [ BÁCH KHOA TOÀN THƯ WIKIPEDIA ] 🌐\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📖 Chủ đề: ${title} (${lang === 'en' ? 'English 🇬🇧' : 'Tiếng Việt 🇻🇳'})\n\n` +
        `📌 Tóm tắt nội dung:\n${cleanSummary}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🔗 Xem đầy đủ: ${pageUrl}`;

      // Thử lấy ảnh minh họa chính của bài viết
      let mainImg = null;
      try {
        mainImg = await page.mainImage();
      } catch {}

      if (mainImg && typeof sendPhoto === 'function') {
        try {
          const imgRes = await axios.get(mainImg, {
            responseType: 'arraybuffer',
            timeout: 15000,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            },
          });
          if (imgRes?.data) {
            const buffer = Buffer.from(imgRes.data);
            await sendPhoto(buffer, { caption });
            return;
          }
        } catch {
          // Gửi ảnh lỗi thì fallback về gửi văn bản
        }
      }

      // Gửi nội dung văn bản nếu không có ảnh hoặc gửi ảnh không thành công
      return reply(caption);
    } catch (err) {
      console.error('[wiki error]:', err?.message || err);
      return reply(`❌ Lỗi khi tra cứu Wikipedia: ${err?.message || 'Không thể kết nối máy chủ'}`);
    }
  },
};

