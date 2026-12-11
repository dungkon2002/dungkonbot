# 🤖 Hướng dẫn sử dụng Zalo Bot (`bot/`)

Thư mục `bot/` hiện tại là **một dự án độc lập (Standalone)** chứa toàn bộ mã nguồn, API Zalo, cơ sở dữ liệu SQLite, hệ thống cấm (ban) và 30 lệnh chức năng. Bạn có thể sao chép thư mục `bot/` này mang sang bất kỳ máy tính, VPS hoặc server nào khác để chạy.

---

## 1. Cách chạy bot độc lập (Khi copy folder `bot` đi nơi khác)

Chỉ cần mở terminal trong thư mục `bot/` và chạy:
```bash
# 1. Cài đặt các thư viện cần thiết (chỉ chạy lần đầu)
npm install

# 2. Khởi chạy bot
npm start
# (hoặc: node index.js)
```

Nếu chạy từ thư mục gốc của dự án cũ:
```bash
npm run bot
```

---

## 2. Cấu hình (`bot/config.js`)

Mở file `bot/config.js` để chỉnh sửa các thiết lập:
- `prefix`: Ký tự bắt đầu lệnh (mặc định: `!`). Ví dụ: `!ping`, `!help`.
- `botName`: Tên bot hiển thị trong các thông báo.
- `adminIds`: Danh sách ID người dùng có quyền Admin (mặc định bot tự nhận diện ID tài khoản bot).
- `defaultCooldownMs`: Thời gian chờ giữa các lần gọi lệnh của mỗi user (chống spam, mặc định: 1500ms).
- `ignoreSelf`: Tự động bỏ qua tin nhắn do bot tự gửi để tránh lặp vô tận (mặc định: `true`).

---

## 3. Danh sách các lệnh có sẵn

| Tên lệnh | Viết tắt | Phân loại | Mô tả |
| :--- | :--- | :--- | :--- |
| `!help` | `!h`, `!menu` | Chung | Xem danh mục các lệnh hoặc xem hướng dẫn chi tiết lệnh |
| `!ping` | `!p` | Chung | Đo độ trễ phản hồi của bot |
| `!info` | `!profile` | Chung | Tra cứu thông tin tài khoản Zalo (của mình hoặc theo UID) |
| `!uptime` | `!up`, `!status` | Chung | Kiểm tra thời gian online, RAM chiếm dụng của bot |
| `!echo` | `!say` | Giải trí | Lặp lại tin nhắn văn bản |
| `!effect` | `!eff` | Giải trí | Bắn hiệu ứng màn hình Zalo (heart, beer, cake, rose, v.v.) |
| `!emo` | `!icon` | Giải trí | Gửi biểu tượng cảm xúc Zalo (showlove, cake, beer, ;-D, v.v.) |
| `!dice` | `!roll` | Giải trí | Lắc xúc xắc may mắn hoặc quay số ngẫu nhiên |
| `!eval` | `!e` | **Quản trị** | Thực thi mã JavaScript trực tiếp (chỉ Admin) |
| `!reload` | `!rl` | **Quản trị** | Nạp lại toàn bộ lệnh mà không làm rớt kết nối Socket (chỉ Admin) |

---

## 4. Cách viết một lệnh mới (Tạo Plugin)

Để thêm một lệnh mới, bạn chỉ cần tạo một file `.js` mới trong thư mục con tương ứng bên trong `bot/commands/` (ví dụ `bot/commands/fun/chucngungon.js`):

```javascript
export default {
  name: 'chucngungon',              // Tên lệnh (gõ !chucngungon)
  aliases: ['g9', 'sleep'],         // Tên viết tắt
  category: 'Lời chúc',             // Danh mục hiển thị trong !help
  description: 'Gửi lời chúc ngủ ngon kèm hiệu ứng tim',
  usage: '!chucngungon',
  adminOnly: false,                 // true nếu chỉ cho admin dùng
  cooldownMs: 3000,                 // Thời gian hồi (ms)

  async execute({ reply, sendEffect, event }) {
    const sender = event.senderName || 'bạn';
    await reply(`🌙 Chúc ${sender} có một giấc ngủ thật ngon và mơ đẹp nhé!`);
    await sendEffect('heart');     // Bắn hiệu ứng tim Zalo
  }
};
```

Sau khi tạo xong file, bạn chỉ cần gõ `!reload` trên Zalo (hoặc chạy lại bot), lệnh mới sẽ tự động được kích hoạt ngay lập tức!

# dungkonbot
