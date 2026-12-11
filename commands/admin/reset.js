import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export default {
  name: 'reset',
  aliases: ['restart', 'reboot'],
  category: 'Quản trị',
  hasPermssion: 4,
  adminOnly: true,
  description: 'Khởi động lại toàn bộ tiến trình của bot (tương đương thao tác Ctrl+C rồi npm run bot).',
  usage: '!reset',
  cooldownMs: 5000,

  async execute({ reply, targetId, isGroup, senderId }) {
    await reply('🔄 Đang tiến hành khởi động lại bot ... Vui lòng đợi trong giây lát!');

    // Lưu thông tin để gửi thông báo sau khi bot mới online trở lại
    try {
      const dataDir = fileURLToPath(new URL('../../data', import.meta.url));
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      const noticePath = path.join(dataDir, 'restart_notice.json');
      fs.writeFileSync(
        noticePath,
        JSON.stringify(
          {
            targetId: String(targetId),
            isGroup: Boolean(isGroup),
            senderId: String(senderId),
            timestamp: Date.now(),
          },
          null,
          2
        ),
        'utf8'
      );
    } catch (e) {
      console.warn('[reset] Không thể lưu file thông báo khởi động:', e.message);
    }

    // Chờ 1.2 giây để tin nhắn Zalo kịp gửi đi trước khi tắt tiến trình cũ
    setTimeout(() => {
      // 1. Nếu đang chạy với Supervisor (mặc định khi dùng npm run bot):
      // Thoát với mã 42 để Supervisor lập tức khởi động lại bot trong cùng một cửa sổ terminal
      if (process.env.BOT_WORKER === 'true') {
        process.exit(42);
        return;
      }

      // 2. Fallback dự phòng nếu chạy trực tiếp không qua Supervisor:
      try {
        const botDir = fileURLToPath(new URL('../../', import.meta.url));
        const child = spawn('cmd.exe', ['/c', 'start', 'cmd.exe', '/k', 'npm start'], {
          cwd: botDir,
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
      } catch (err) {
        console.error('[reset] Lỗi khi tạo tiến trình mới:', err.message);
      }

      process.exit(0);
    }, 1200);
  },
};

