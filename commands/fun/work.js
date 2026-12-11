import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Currencies } from '../../core/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const WORK_FILE = path.join(DATA_DIR, 'work_data.json');

const WORK_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 giờ (1 ngày làm 1 lần)
const workSessions = new Map(); // sessionKey -> { senderId, targetId, createdAt }

function loadWorkData() {
  try {
    if (!fs.existsSync(WORK_FILE)) {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(WORK_FILE, '{}', 'utf8');
      return {};
    }
    return JSON.parse(fs.readFileSync(WORK_FILE, 'utf8'));
  } catch (_) {
    return {};
  }
}

function saveWorkData(data) {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(WORK_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) {
    console.error('[work] Lỗi lưu work_data.json:', e);
  }
}

export default {
  name: 'work',
  aliases: ['lamviec', 'kiemtien', 'lam'],
  category: 'Kinh tế',
  description: 'Chăm chỉ làm việc kiếm tiền lương coins (1 ngày / lần)',
  usage: '!work [1-7]',
  cooldownMs: 1000,
  hasPermssion: 0,

  async execute({ event, args, reply, senderId, targetId }) {
    const workData = loadWorkData();
    const lastTime = workData[senderId] || 0;
    const now = Date.now();

    if (now - lastTime < WORK_COOLDOWN_MS) {
      const remainingMs = WORK_COOLDOWN_MS - (now - lastTime);
      const hours = Math.floor(remainingMs / 3600000);
      const minutes = Math.floor((remainingMs % 3600000) / 60000);
      const seconds = Math.floor((remainingMs % 60000) / 1000);
      const timeStr = `${hours ? `${hours} giờ ` : ''}${minutes} phút ${seconds} giây`;
      return reply(`⚠️ Hôm nay bạn đã nhận ca làm việc rồi và đang nghỉ ngơi!\nVui lòng quay lại sau: [ ${timeStr} ].`);
    }

    const jobIndex = parseInt(args[0], 10);
    if (isNaN(jobIndex) || jobIndex < 1 || jobIndex > 7) {
      const sessionKey = `${targetId || event?.threadId || senderId}:${senderId}`;
      workSessions.set(sessionKey, { senderId: String(senderId), targetId: String(targetId || ''), createdAt: Date.now() });

      return reply(
        `🔨 [ DANH SÁCH KHU VỰC LÀM VIỆC ] 🔨\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `1. 🏭 Khu công nghiệp (Lắp ráp linh kiện, nhà máy điện)\n` +
        `2. 🛵 Khu dịch vụ (Shipper giao hàng, sửa chữa máy tính)\n` +
        `3. 🛢️ Khu mỏ dầu (Khai thác và vận hành giàn khoan)\n` +
        `4. ⛏️ Khu khai khoáng (Đào than, quặng đồng, quặng vàng)\n` +
        `5. 💎 Khu đào đá quý (Tìm kiếm ngọc lục bảo, kim cương)\n` +
        `6. 🌾 Khu nông nghiệp (Chăm sóc gia súc, thu hoạch mùa màng)\n` +
        `7. 🌲 Khu lâm nghiệp (Chăm sóc rừng nguyên sinh, lấy nhựa)\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `👉 Reply tin nhắn này số từ 1 đến 7 (hoặc gõ "!work [1-7]") để chọn khu vực làm việc!`
      );
    }

    const getCoins = () => Math.floor(Math.random() * 20001) + 10000; // 10.000 -> 30.000 coins
    const salary = getCoins();

    const jobs = {
      1: ['lắp ráp linh kiện tại nhà máy điện', 'quản lý dây chuyền sản xuất', 'vận hành robot nhà máy'],
      2: ['giao 15 đơn hàng hỏa tốc', 'sửa điều hòa cho cư dân', 'lập trình bảo trì phần mềm'],
      3: ['khảo sát mỏ dầu thô', 'bảo dưỡng hệ thống giàn khoan ngoài khơi', 'vận chuyển 10 thùng dầu'],
      4: ['khai thác vỉa quặng đồng chất lượng cao', 'đào được mạch than quý', 'tinh luyện quặng vàng'],
      5: ['đào được viên ngọc lục bảo phát sáng', 'tìm thấy đá sapphire thiên nhiên', 'khai quật tinh thể kim cương'],
      6: ['thu hoạch 5 mẫu ruộng lúa chín vàng', 'chăm sóc trang trại bò sữa', 'thu hoạch nông sản xuất khẩu'],
      7: ['trồng thêm 100 cây gỗ quý', 'thu hoạch nhựa mủ cao su thượng hạng', 'bảo vệ vườn cây cổ thụ']
    };

    const taskList = jobs[jobIndex] || jobs[1];
    const taskName = taskList[Math.floor(Math.random() * taskList.length)];

    await Currencies.increaseMoney(senderId, salary);
    workData[senderId] = now;
    saveWorkData(workData);

    const userName = event.senderName || 'Bạn';
    return reply(
      `💼 [ BÁO CÁO KẾT QUẢ CA LÀM VIỆC ] 💼\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `👤 Nhân viên: ${userName}\n` +
      `🛠 Nhiệm vụ: Đã hoàn thành xuất sắc công việc [ ${taskName} ]!\n` +
      `💰 Tiền lương nhận được: +${salary.toLocaleString('vi-VN')} coins!\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `☕ Hãy nghỉ ngơi, ngày mai (sau 24 giờ) bạn có thể tiếp tục nhận ca làm việc mới nhé.`
    );
  },

  async handleReply({ event, reply, senderId, targetId, rawText }) {
    const cleanText = (rawText || '').trim();
    const match = cleanText.match(/^(?:!?(?:work|lamviec|kiemtien|lam)\s+|!)?(?:chọn\s+|số\s+|so\s+)?([1-7])$/i);
    if (!match) return false;

    const num = parseInt(match[1], 10);
    const sessionKey = `${targetId || event?.threadId || senderId}:${senderId}`;
    const session = workSessions.get(sessionKey) || workSessions.get(String(senderId));

    const quote = event.quote || event.data?.quote || event.raw?.quote;
    let quoteText = '';
    if (quote) {
      if (typeof quote === 'string') {
        try {
          const qObj = JSON.parse(quote);
          quoteText = qObj.msg || qObj.text || qObj.content || quote;
        } catch {
          quoteText = quote;
        }
      } else {
        quoteText = quote.msg || quote.text || quote.content || '';
      }
    }
    const hasQuote = Boolean(quote);
    const isQuotedWork = hasQuote && (
      quoteText.includes('KHU VỰC LÀM VIỆC') ||
      quoteText.includes('DANH SÁCH KHU VỰC') ||
      quoteText.toLowerCase().includes('!work')
    );

    const isExplicitIntent = /^(?:!?(?:work|lamviec|kiemtien|lam)\s+|!)?(?:chọn\s+|số\s+|so\s+)/i.test(cleanText) ||
      cleanText.toLowerCase().includes('work') ||
      cleanText.toLowerCase().includes('làm');

    // 1. Nếu quote một tin nhắn KHÔNG PHẢI của work (ví dụ như quote kết quả sing, xnhau, nongtrai...) -> TUYỆT ĐỐI KHÔNG BẮT
    if (hasQuote && !isQuotedWork) {
      return false;
    }

    // 2. Nếu người dùng chỉ gõ số đơn thuần "1" -> BẮT BUỘC phải quote đúng tin nhắn danh sách khu vực của work
    // Tuyệt đối không được bắt số trôi nổi để không xung đột với bất kỳ lệnh nào khác (sing, v.v.)
    if (!isQuotedWork && !isExplicitIntent) {
      return false;
    }

    // 3. Nếu có intent rõ ràng (gõ 'work 1') nhưng không có session và không quote -> bỏ qua
    if (!isQuotedWork && !session) {
      return false;
    }

    // 4. Nếu có session nhưng đã quá 3 phút không thao tác
    if (!isQuotedWork && session && Date.now() - session.createdAt > 3 * 60 * 1000) {
      workSessions.delete(sessionKey);
      return false;
    }

    // Xóa session sau khi đã chọn
    workSessions.delete(sessionKey);
    return this.execute({ event, args: [String(num)], reply, senderId, targetId });
  }
};
