import axios from 'axios';
import { buildApiUrl } from '../../config.js';

export default {
  name: 'gai',
  version: '2.0.0',
  aliases: ['gái', 'girl', 'gaixinh'],
  category: 'Media',
  description: 'Ngắm ảnh gái xinh ngẫu nhiên (chất lượng cao)',
  usage: '!gai',
  cooldownMs: 3000,
  hasPermssion: 0,
  credits: 'Dũngkon',

  async execute({ reply, sendPhoto, event }) {
    try {
      const res = await axios.get(buildApiUrl('/images/girl'), { timeout: 15000 });
      const imgUrl = res?.data?.url;
      const count = res?.data?.count || res?.data?.length;

      if (!imgUrl) {
        return reply('⚠️ Không thể lấy được ảnh gái lúc này, vui lòng thử lại sau!');
      }

      const imgBuffer = await axios.get(imgUrl, { responseType: 'arraybuffer', timeout: 20000 });
      const buffer = Buffer.from(imgBuffer.data);

      const caption =
        `🌸 [NGẮM GÁI XINH] 🌸\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `✨ Kho ảnh: ${count ? count.toLocaleString('vi-VN') + ' ảnh' : 'Đang cập nhật'}\n` +
        `💖 Chúc bạn một ngày tốt lành!`;

      await sendPhoto(buffer, { caption });
    } catch (err) {
      console.error('[gai error]:', err?.message || err);
      return reply(`❌ Lỗi khi tải ảnh gái: ${err?.message || 'Không thể kết nối máy chủ'}`);
    }
  },
};

