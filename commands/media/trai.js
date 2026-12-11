import axios from 'axios';
import { buildApiUrl } from '../../config.js';

export default {
  name: 'trai',
  version: '2.0.0',
  aliases: ['boy', 'traidep', 'boycute'],
  category: 'Media',
  description: 'Ngắm ảnh trai đẹp ngẫu nhiên (chất lượng cao)',
  usage: '!trai',
  cooldownMs: 3000,
  hasPermssion: 0,
  credits: 'Dũngkon',

  async execute({ reply, sendPhoto, event }) {
    try {
      const res = await axios.get(buildApiUrl('/images/trai'), { timeout: 15000 });
      const imgUrl = res?.data?.url;
      const count = res?.data?.count || res?.data?.length;

      if (!imgUrl) {
        return reply('⚠️ Không thể lấy được ảnh trai lúc này, vui lòng thử lại sau!');
      }

      const imgBuffer = await axios.get(imgUrl, { responseType: 'arraybuffer', timeout: 20000 });
      const buffer = Buffer.from(imgBuffer.data);

      const caption =
        `✨ [NGẮM TRAI ĐẸP] ✨\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🌟 Kho ảnh: ${count ? count.toLocaleString('vi-VN') + ' ảnh' : 'Đang cập nhật'}\n` +
        `💙 Chúc bạn một ngày vui vẻ!`;

      await sendPhoto(buffer, { caption });
    } catch (err) {
      console.error('[trai error]:', err?.message || err);
      return reply(`❌ Lỗi khi tải ảnh trai: ${err?.message || 'Không thể kết nối máy chủ'}`);
    }
  },
};

