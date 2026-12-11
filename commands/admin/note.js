import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import axios from 'axios';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const commandsRootDir = path.resolve(__dirname, '..');

if (!global.client) global.client = {};
if (!Array.isArray(global.client.handleReply)) global.client.handleReply = [];

// Hàm tìm file đệ quy trong thư mục commands
function findCommandFile(dir, targetName) {
  const normTarget = targetName.endsWith('.js') ? targetName : `${targetName}.js`;
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const found = findCommandFile(fullPath, targetName);
        if (found) return found;
      } else if (
        entry.isFile() &&
        (entry.name.toLowerCase() === normTarget.toLowerCase() || entry.name.toLowerCase() === targetName.toLowerCase())
      ) {
        return fullPath;
      }
    }
  } catch {}
  return null;
}

// Hàm xác định đường dẫn lưu file mới
function determineNewFilePath(baseCommandsDir, requestedName) {
  let cleanName = requestedName.trim();
  if (!cleanName.endsWith('.js')) cleanName += '.js';
  if (cleanName.includes('/') || cleanName.includes('\\')) {
    const fullPath = path.join(baseCommandsDir, cleanName);
    const parentDir = path.dirname(fullPath);
    if (!fs.existsSync(parentDir)) fs.mkdirSync(parentDir, { recursive: true });
    return fullPath;
  }
  return path.join(baseCommandsDir, 'fun', cleanName);
}

export default {
  name: 'note',
  version: '2.0.0',
  aliases: ['raw', 'edit'],
  category: 'Quản trị',
  hasPermssion: 4,
  adminOnly: true,
  description: 'Tạo link note web (api.heohong.site), xuất code sửa online, hoặc tải file code từ link',
  usage: '!note [tên_file] | !note [tên_file] [link] | !note create link',
  cooldownMs: 2000,
  credits: 'Dũngkon & Niio-team',

  async execute({ api, event, args, reply, config, loader, userPermission, senderId, targetId, isGroup, isDirect }) {
    // Kiểm tra quyền Admin (Level 4 hoặc nằm trong danh sách adminIds)
    const adminIds = (config?.adminIds || []).map(String);
    const isBotAdmin = Number(userPermission) >= 4 || adminIds.includes(String(senderId));

    if (!isBotAdmin) {
      return reply('⛔ [Admin] Bạn không đủ quyền hạn để sử dụng chức năng này!');
    }

    const prefix = config?.prefix || '!';

    // Hướng dẫn nếu không có tham số
    if (!args || args.length === 0) {
      return reply(
        `📝 [HƯỚNG DẪN DÙNG LỆNH NOTE]\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `1. Tải code từ link & Tự động nạp lệnh:\n` +
        `👉 Reply tin nhắn có link và gõ: ${prefix}note <tên_file>\n` +
        `   (Ví dụ: ${prefix}note test hoặc ${prefix}note test.js)\n` +
        `👉 Hoặc gõ kèm link: ${prefix}note <tên_file> <link_code>\n\n` +
        `2. Xuất file có sẵn ra web (api.heohong.site) để sửa online:\n` +
        `👉 Gõ: ${prefix}note <tên_file_đang_có>\n` +
        `   (Ví dụ: ${prefix}note ping, ${prefix}note baucua)\n` +
        `   Sau khi chỉnh sửa xong trên web, chỉ cần REPLY tin nhắn của bot để tự động lưu & load lại code mới!\n\n` +
        `3. Tạo link note trống mới (1 Edit, 1 Raw):\n` +
        `👉 Gõ: ${prefix}note create link (hoặc ${prefix}note createlink)\n` +
        `   (Bot sẽ tạo 1 link Edit và 1 link Raw trống trên api.heohong.site, không áp dụng code vào bot)`
      );
    }

    const arg0 = (args[0] || '').toLowerCase();
    const arg1 = (args[1] || '').toLowerCase();

    // ═══════════════════════════════════
    // TRƯỜNG HỢP: TẠO LINK TRỐNG (note create link / createlink)
    // ═══════════════════════════════════
    const isCreateLink =
      (arg0 === 'create' && (arg1 === 'link' || arg1 === 'raw' || !args[1])) ||
      arg0 === 'createlink' ||
      arg0 === 'create-link' ||
      (arg0 === 'link' && (arg1 === 'create' || !args[1]));

    if (isCreateLink) {
      try {
        const uuid_raw = randomUUID();
        const uuid_redirect = randomUUID();

        const url_raw = new URL(`https://api.heohong.site/note/${uuid_raw}`);
        const url_redirect = new URL(`https://api.heohong.site/note/${uuid_redirect}`);

        const initialContent = '// Nhập code tại đây\n';
        await axios.put(url_raw.href, initialContent, {
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          timeout: 15000,
        });

        url_redirect.searchParams.append('raw', uuid_raw);
        await axios.put(url_redirect.href, null, { timeout: 15000 });
        url_redirect.searchParams.delete('raw');

        const msg =
          `🔗 [TẠO LINK NOTE TRỐNG THÀNH CÔNG]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `✏️ Edit: ${url_raw.href}\n\n` +
          `📄 Raw: ${url_redirect.href}\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `👉 Mở link Edit để viết code hoặc chia sẻ link Raw tùy ý.`;

        return reply(msg);
      } catch (err) {
        return reply(`❌ Lỗi tạo link trên api.heohong.site: ${err.message}`);
      }
    }

    let fileName = args[0].trim();
    if (!fileName.endsWith('.js')) fileName += '.js';

    // Trích xuất link từ args[1] hoặc từ tin nhắn được reply
    let url = null;
    if (args[1] && /^https?:\/\//i.test(args[1].trim())) {
      url = args[1].trim();
    } else {
      const quote = event.quote || event.data?.quote;
      const quoteText = quote?.text || quote?.msg || quote?.content || quote?.data?.content || '';
      if (typeof quoteText === 'string') {
        const match = quoteText.match(/(https?:\/\/[^\s]+)/i);
        if (match) url = match[0].trim();
      }
    }

    // ═══════════════════════════════════
    // TRƯỜNG HỢP 1: CÓ ĐƯỜNG LINK (Gửi kèm hoặc reply link) -> Tải về và nạp lệnh
    // ═══════════════════════════════════
    if (url) {
      await reply(`⏳ Đang tải code từ link về và khởi tạo file ${fileName}...`);

      let codeData = '';
      try {
        const res = await axios.get(url, { responseType: 'text', timeout: 30000 });
        codeData = typeof res.data === 'string' ? res.data : String(res.data || '');
      } catch (fetchErr) {
        return reply(`❌ Không thể tải code từ đường link: ${fetchErr.message}`);
      }

      if (!codeData || codeData.trim().length < 5) {
        return reply(`❌ Nội dung code tải về từ link rỗng hoặc không hợp lệ!`);
      }

      // Xác định đường dẫn file
      let targetPath = findCommandFile(commandsRootDir, fileName);
      if (!targetPath) {
        targetPath = determineNewFilePath(commandsRootDir, fileName);
      }

      try {
        fs.writeFileSync(targetPath, codeData, 'utf8');

        // Tự động hot-reload toàn bộ lệnh
        const total = await loader.loadAll();
        const cmdName = path.basename(targetPath, '.js');
        const loadedCmd = loader.get(cmdName);

        const relPath = path.relative(path.resolve(__dirname, '../..'), targetPath).replace(/\\/g, '/');

        return reply(
          `✅ [TẢI CODE & NẠP LỆNH THÀNH CÔNG]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `📄 Tên tệp: ${path.basename(targetPath)}\n` +
          `🔤 Tên gọi lệnh: ${cmdName}\n` +
          `📁 Vị trí: ${relPath}\n` +
          `🛡️ Quyền hạn: Level ${loadedCmd?.hasPermssion ?? loadedCmd?.hasPermission ?? 0}\n` +
          `📂 Thể loại: ${loadedCmd?.category || 'Chưa phân loại'}\n` +
          `⏱️ Cooldown: ${loadedCmd?.cooldowns || (loadedCmd?.cooldownMs ? Math.round(loadedCmd.cooldownMs / 1000) : 2)}s\n` +
          `📝 Mô tả: ${loadedCmd?.description || 'Không có'}\n` +
          `🔗 Nguồn code: ${url}\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `⚡ Lệnh đã được tải vào hệ thống (${total} lệnh hoạt động) và có thể sử dụng ngay lập tức!`
        );
      } catch (err) {
        return reply(
          `⚠️ Đã lưu code vào tệp ${fileName} nhưng nạp lệnh THẤT BẠI do lỗi mã nguồn!\n` +
          `• Chi tiết lỗi: ${err.message}`
        );
      }
    }

    // ═══════════════════════════════════
    // TRƯỜNG HỢP 2: KHÔNG CÓ LINK -> Xuất file ra web (api.heohong.site) để chỉnh sửa online
    // ═══════════════════════════════════
    const existingFilePath = findCommandFile(commandsRootDir, fileName);
    if (!existingFilePath || !fs.existsSync(existingFilePath)) {
      return reply(
        `❌ Tệp "${fileName}" không tồn tại trên hệ thống để xuất code!\n` +
        `👉 Nếu muốn tạo file mới từ link, hãy reply tin nhắn có link rồi gõ: ${prefix}note ${fileName}`
      );
    }

    try {
      const fileContent = fs.readFileSync(existingFilePath, 'utf8');
      const uuid_raw = randomUUID();
      const uuid_redirect = randomUUID();

      const url_raw = new URL(`https://api.heohong.site/note/${uuid_raw}`);
      const url_redirect = new URL(`https://api.heohong.site/note/${uuid_redirect}`);

      await axios.put(url_raw.href, fileContent, {
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        timeout: 15000,
      });

      url_redirect.searchParams.append('raw', uuid_raw);
      await axios.put(url_redirect.href, null, { timeout: 15000 });
      url_redirect.searchParams.delete('raw');

      const relPath = path.relative(path.resolve(__dirname, '../..'), existingFilePath).replace(/\\/g, '/');

      const msg =
        `📄 Raw: ${url_redirect.href}\n\n` +
        `✏️ Edit: ${url_raw.href}\n\n` +
        `🔗 File: ${path.basename(existingFilePath)} (${relPath})\n\n` +
        `📌 Sau khi chỉnh sửa xong trên web, hãy REPLY vào tin nhắn này (gõ 'save' hoặc bất kỳ chữ gì) để bot tự động lưu và load lại code mới!\n` +
        `⏱️ Phiên chỉnh sửa có hiệu lực trong 10 phút.`;

      const sendRes = await reply(msg);
      const sentMsgId = sendRes?.messageId || sendRes?.msgId || `msg_${Date.now()}`;

      // Lưu trạng thái handleReply để lắng nghe khi người dùng phản hồi
      global.client.handleReply.push({
        name: 'note',
        messageID: sentMsgId,
        author: String(senderId),
        filePath: existingFilePath,
        fileName: path.basename(existingFilePath),
        cmdName: path.basename(existingFilePath, '.js'),
        rawUrl: url_redirect.href,
        editUrl: url_raw.href,
        createdAt: Date.now(),
      });
    } catch (e) {
      console.error('[note export error]:', e);
      return reply(`❌ Lỗi khi xuất code lên api.heohong.site: ${e.message}`);
    }
  },

  async handleReply({ api, event, rawText, senderId, targetId, isGroup, reply, config, loader }) {
    if (!global.client || !Array.isArray(global.client.handleReply) || global.client.handleReply.length === 0) {
      return false;
    }

    const senderID = String(senderId);
    const quotedId = event.quote?.msgId || event.quote?.cliMsgId || event.data?.quote?.msgId;

    let replyIndex = -1;

    // 1. Khớp theo quote message ID
    if (quotedId) {
      replyIndex = global.client.handleReply.findIndex(
        (item) => item.name === 'note' && String(item.author) === senderID && String(item.messageID) === String(quotedId)
      );
    }

    // 2. Nếu không khớp quote ID, tìm session note gần nhất của tác giả này (trong vòng 10 phút)
    if (replyIndex === -1) {
      for (let i = global.client.handleReply.length - 1; i >= 0; i--) {
        const item = global.client.handleReply[i];
        if (
          item.name === 'note' &&
          String(item.author) === senderID &&
          Date.now() - (item.createdAt || 0) < 10 * 60 * 1000
        ) {
          replyIndex = i;
          break;
        }
      }
    }

    if (replyIndex === -1) return false;

    const session = global.client.handleReply[replyIndex];
    global.client.handleReply.splice(replyIndex, 1);

    await reply(`⏳ Đang tải code mới từ api.heohong.site và cập nhật file ${session.fileName}...`);

    try {
      const res = await axios.get(session.rawUrl, { responseType: 'text', timeout: 30000 });
      const newCode = typeof res.data === 'string' ? res.data : String(res.data || '');

      if (!newCode || newCode.trim().length < 5) {
        return reply(`⚠️ Nội dung trên link Edit hiện đang rỗng hoặc chưa được lưu! Hãy vào link dán code rồi reply lại.`);
      }

      fs.writeFileSync(session.filePath, newCode, 'utf8');

      // Nạp lại lệnh vào bộ nhớ
      let total = 0;
      if (loader && typeof loader.loadAll === 'function') {
        total = await loader.loadAll();
      }

      const relPath = path.relative(path.resolve(__dirname, '../..'), session.filePath).replace(/\\/g, '/');

      return reply(
        `✅ [CẬP NHẬT & NẠP LẠI LỆNH THÀNH CÔNG]\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📄 Tên tệp: ${session.fileName}\n` +
        `🔤 Tên gọi lệnh: ${session.cmdName}\n` +
        `📁 Vị trí: ${relPath}\n` +
        `🔗 Link Raw: ${session.rawUrl}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `⚡ Lệnh đã được cập nhật và nạp lại thành công vào bot (${total} lệnh đang hoạt động)!`
      );
    } catch (err) {
      console.error('[note update error]:', err);
      return reply(
        `⚠️ Đã lưu code vào tệp ${session.fileName} nhưng gặp lỗi khi cập nhật:\n` +
        `• Chi tiết lỗi: ${err.message}`
      );
    }
  },
};

