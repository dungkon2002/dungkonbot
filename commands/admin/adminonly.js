import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA_DIR = fileURLToPath(new URL('../../data', import.meta.url));
const DATA_FILE = path.join(DATA_DIR, 'adminonly_threads.json');

// Đảm bảo thư mục data tồn tại
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Bộ nhớ cache cấu hình nhóm: threadId -> data
let threadSettingsCache = null;

export function loadThreadSettings() {
  if (threadSettingsCache) return threadSettingsCache;
  try {
    if (fs.existsSync(DATA_FILE)) {
      const content = fs.readFileSync(DATA_FILE, 'utf8');
      threadSettingsCache = JSON.parse(content) || {};
    } else {
      threadSettingsCache = {};
    }
  } catch (err) {
    console.error('[AdminOnly] Lỗi đọc file data:', err.message);
    threadSettingsCache = {};
  }
  return threadSettingsCache;
}

export function saveThreadSettings(settings) {
  try {
    threadSettingsCache = settings;
    fs.writeFileSync(DATA_FILE, JSON.stringify(settings, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('[AdminOnly] Lỗi lưu file data:', err.message);
    return false;
  }
}

export function getThreadAdminOnly(threadId) {
  const settings = loadThreadSettings();
  return (
    settings[String(threadId)] || {
      mode: 'off',
      hasPermssion: 0,
      allowCommands: [],
      allowCategories: [],
    }
  );
}

export function setThreadAdminOnly(threadId, data) {
  const settings = loadThreadSettings();
  const tid = String(threadId);
  settings[tid] = {
    mode: 'off',
    hasPermssion: 0,
    allowCommands: [],
    allowCategories: [],
    ...settings[tid],
    ...data,
    updatedAt: Date.now(),
  };
  saveThreadSettings(settings);
  return settings[tid];
}

/**
 * Kiểm tra xem người dùng có được phép sử dụng lệnh này trong nhóm chat đang bật AdminOnly không
 * @param {string} threadId ID nhóm
 * @param {string} commandName Tên lệnh
 * @param {string} category Danh mục của lệnh
 * @param {number} userPermission Cấp quyền của người dùng (0..4)
 */
export function isThreadCommandAllowed(threadId, commandName, category, userPermission) {
  if (!threadId) return true;
  const threadData = getThreadAdminOnly(threadId);

  // 1. Nếu nhóm đang tắt chế độ giới hạn (off / hasPermssion = 0)
  if (!threadData || !threadData.mode || threadData.mode === 'off' || threadData.hasPermssion === 0) {
    return true;
  }

  // 2. Chế độ chỉ Admin Bot (Level 4 / Mode admin)
  if (threadData.mode === 'admin' || threadData.hasPermssion >= 2) {
    return userPermission >= 4;
  }

  // 3. Chế độ chỉ QTV nhóm & Admin Bot (Level 1, 2, 3, 4 / Mode qtv)
  if (threadData.mode === 'qtv' || threadData.hasPermssion === 1) {
    // QTV (Level 1 trở lên) luôn luôn được phép dùng mọi lệnh
    if (userPermission >= 1) {
      return true;
    }

    // Đối với thành viên thường (Level 0): Kiểm tra danh sách ngoại lệ
    const cmdClean = String(commandName || '').toLowerCase().trim();
    const catClean = String(category || '').toLowerCase().trim();

    const allowCommands = (threadData.allowCommands || []).map((c) => String(c).toLowerCase().trim());
    const allowCategories = (threadData.allowCategories || []).map((c) => String(c).toLowerCase().trim());

    if (allowCommands.includes(cmdClean)) return true;
    if (catClean && allowCategories.includes(catClean)) return true;

    return false;
  }

  return true;
}

export default {
  name: 'adminonly',
  aliases: ['qtvonly', 'adonly', 'adminmode', 'qtvmode'],
  version: '1.0.1',
  category: 'Quản trị',
  description: 'Bật/Tắt chế độ chỉ QTV nhóm hoặc Admin bot mới được dùng bot (kèm ngoại lệ lệnh/mục)',
  usage: '!adminonly [qtv | qtv lệnh <tên> | qtv mục <tên> | admin | off | status]',
  cooldownMs: 2000,
  hasPermssion: 1,

  async execute({ api, reply, event, args, isGroup, targetId, senderId, config, loader, userPermission }) {
    if (!isGroup) {
      await reply('⚠️ Lệnh adminOnly chỉ khả dụng khi sử dụng trong Nhóm chat (Group)!');
      return;
    }

    const threadID = String(targetId || event.groupId || event.conversationId);
    const subCmd = (args[0] || '').toLowerCase().trim();
    const prefix = config.prefix || '!';

    // ──────────────────────────────────────────────
    // 0. XEM TRẠNG THÁI HIỆN TẠI (!adminonly status / info / view hoặc không truyền gì)
    // ──────────────────────────────────────────────
    if (!subCmd || subCmd === 'status' || subCmd === 'info' || subCmd === 'view') {
      const threadData = getThreadAdminOnly(threadID);
      const isQtvMode = threadData.mode === 'qtv' || threadData.hasPermssion === 1;
      const isAdminMode = threadData.mode === 'admin' || threadData.hasPermssion >= 2;

      let modeStr = 'TẮT 🔴 (Tất cả thành viên đều được dùng)';
      if (isAdminMode) {
        modeStr = 'CHỈ ADMIN BOT 👑 (Level 4)';
      } else if (isQtvMode) {
        modeStr = 'CHỈ QTV & ADMIN 🛡️ (Level 1+)';
      }

      const allowCmds = Array.isArray(threadData.allowCommands) && threadData.allowCommands.length > 0
        ? threadData.allowCommands.map((c) => `${prefix}${c}`).join(', ')
        : '  (Chưa có lệnh nào)';

      const allowCats = Array.isArray(threadData.allowCategories) && threadData.allowCategories.length > 0
        ? threadData.allowCategories.map((c) => `[${c}]`).join(', ')
        : '  (Chưa có mục nào)';

      const msg =
        `🛡️ [CẤU HÌNH ADMIN-ONLY NHÓM]\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📌 Trạng thái hiện tại: ${modeStr}\n\n` +
        `📋 Lệnh ngoại lệ cho thành viên thường:\n${allowCmds}\n\n` +
        `📂 Mục ngoại lệ cho thành viên thường:\n${allowCats}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `👉 CÁC CÚ PHÁP ĐIỀU CHỈNH:\n` +
        `• ${prefix}adminonly qtv : Chỉ QTV & Admin mới dùng được (Reset ngoại lệ)\n` +
        `• ${prefix}adminonly qtv lệnh <tên> : Cho phép thành viên dùng thêm lệnh này\n` +
        `• ${prefix}adminonly qtv mục <tên> : Cho phép thành viên dùng thêm cả mục này\n` +
        `• ${prefix}adminonly admin : Chỉ DUY NHẤT Admin Bot mới dùng được\n` +
        `• ${prefix}adminonly off : Tắt giới hạn, ai cũng dùng được`;

      await reply(msg);
      return;
    }

    // ──────────────────────────────────────────────
    // 1. CHẾ ĐỘ QTV-ONLY (!adminonly qtv)
    // ──────────────────────────────────────────────
    if (subCmd === 'qtv') {
      if (userPermission < 1) {
        await reply('⛔ Chỉ Quản trị viên nhóm (Trưởng/Phó nhóm) hoặc Admin Bot mới có quyền cài đặt chế độ này!');
        return;
      }

      const threadData = getThreadAdminOnly(threadID);
      if (!threadData.data) threadData.data = {};
      if (!Array.isArray(threadData.allowCommands)) threadData.allowCommands = [];
      if (!Array.isArray(threadData.allowCategories)) threadData.allowCategories = [];

      // A. Nếu có thêm tham số đằng sau: !adminonly qtv lệnh <tên> hoặc !adminonly qtv mục <tên>
      if (args[1]) {
        let target = args.slice(1).join(' ').trim();
        let isCmdExplicit = false;
        let isCatExplicit = false;

        if (target.toLowerCase().startsWith('lệnh ') || target.toLowerCase().startsWith('lenh ')) {
          target = target.slice(5).trim();
          isCmdExplicit = true;
        } else if (target.toLowerCase().startsWith('mục ') || target.toLowerCase().startsWith('muc ')) {
          target = target.slice(4).trim();
          isCatExplicit = true;
        }

        const targetLower = target.toLowerCase();
        const allCommands = loader.list();
        const foundCmd = loader.get(targetLower);
        const categoryMatch = allCommands.find(
          (item) => (item.category || '').toLowerCase() === targetLower
        );

        // Trường hợp 1: Chỉ định rõ là lệnh, hoặc tìm thấy lệnh tương ứng
        if ((isCmdExplicit && foundCmd) || (!isCatExplicit && foundCmd)) {
          const cmdName = foundCmd.name.toLowerCase();
          if (!threadData.allowCommands.includes(cmdName)) {
            threadData.allowCommands.push(cmdName);
          }
          threadData.hasPermssion = 1;
          threadData.mode = 'qtv';
          setThreadAdminOnly(threadID, threadData);
          await reply(
            `✅ Đã mở thêm Lệnh: [ ${prefix}${cmdName} ] cho thành viên thường khi ở chế độ QTV-Only!\n` +
            `💡 Hiện tại thành viên thường có thể dùng: ${threadData.allowCommands.map((c) => `${prefix}${c}`).join(', ')}`
          );
          return;
        }

        // Trường hợp 2: Chỉ định rõ là mục, hoặc tìm thấy mục tương ứng
        if ((isCatExplicit && categoryMatch) || (!isCmdExplicit && categoryMatch)) {
          const catName = categoryMatch.category;
          const catNameLower = catName.toLowerCase();
          if (!threadData.allowCategories.includes(catNameLower)) {
            threadData.allowCategories.push(catNameLower);
          }
          threadData.hasPermssion = 1;
          threadData.mode = 'qtv';
          setThreadAdminOnly(threadID, threadData);
          await reply(
            `✅ Đã mở thêm toàn bộ Mục: [ ${catName} ] cho thành viên thường khi ở chế độ QTV-Only!\n` +
            `💡 Thành viên thường có thể dùng tất cả các lệnh trong mục [${catName}].`
          );
          return;
        }

        await reply(
          `❌ Không tìm thấy lệnh hoặc danh mục nào có tên "${target}".\n` +
          `👉 Gõ "${prefix}help" để xem danh sách các lệnh và danh mục hợp lệ.`
        );
        return;
      }

      // B. Bật chế độ QTV gốc và reset toàn bộ ngoại lệ
      threadData.hasPermssion = 1;
      threadData.mode = 'qtv';
      threadData.allowCommands = [];
      threadData.allowCategories = [];
      setThreadAdminOnly(threadID, threadData);

      await reply(
        `🛡️ ĐÃ BẬT CHẾ ĐỘ QTV-ONLY THÀNH CÔNG!\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📌 Từ bây giờ, CHỈ QTV nhóm (Trưởng/Phó nhóm) & Admin Bot mới được sử dụng bot trong nhóm này.\n` +
        `💡 Đã làm mới các ngoại lệ. Muốn mở thêm lệnh cho thành viên thường, hãy gõ:\n` +
        `👉 ${prefix}adminonly qtv lệnh <tên lệnh>\n` +
        `👉 ${prefix}adminonly qtv mục <tên mục>`
      );
      return;
    }

    // ──────────────────────────────────────────────
    // 2. CHẾ ĐỘ ADMIN-ONLY (!adminonly admin)
    // ──────────────────────────────────────────────
    if (subCmd === 'admin') {
      if (userPermission < 4) {
        await reply('⛔ Quyền hạn không đủ! Chỉ Admin của Bot mới có quyền bật chế độ chỉ Admin sử dụng.');
        return;
      }

      const threadData = getThreadAdminOnly(threadID);
      threadData.hasPermssion = 2; // Level 2 theo code gốc hoặc level 4
      threadData.mode = 'admin';
      setThreadAdminOnly(threadID, threadData);

      await reply(
        `👑 ĐÃ BẬT CHẾ ĐỘ ADMIN-ONLY THÀNH CÔNG!\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📌 Từ bây giờ, CHỈ DUY NHẤT Admin Bot mới được quyền sử dụng bot trong nhóm này!`
      );
      return;
    }

    // ──────────────────────────────────────────────
    // 3. TẮT CHẾ ĐỘ GIỚI HẠN (!adminonly off)
    // ──────────────────────────────────────────────
    if (subCmd === 'off' || subCmd === 'tat' || subCmd === 'disable') {
      if (userPermission < 1) {
        await reply('⛔ Chỉ Quản trị viên nhóm hoặc Admin Bot mới có quyền tắt chế độ giới hạn!');
        return;
      }

      const threadData = getThreadAdminOnly(threadID);
      threadData.hasPermssion = 0;
      threadData.mode = 'off';
      threadData.allowCommands = [];
      threadData.allowCategories = [];
      setThreadAdminOnly(threadID, threadData);

      await reply(
        `🔓 ĐÃ TẮT CHẾ ĐỘ ADMIN-ONLY THÀNH CÔNG!\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🎉 Tất cả thành viên trong nhóm đều có thể sử dụng bot bình thường!`
      );
      return;
    }

    // Cú pháp không hợp lệ
    await reply(
      `⚠️ Cú pháp không hợp lệ. Vui lòng xem hướng dẫn:\n` +
      `• ${prefix}adminonly qtv : Chỉ QTV & Admin mới dùng được (Reset ngoại lệ)\n` +
      `• ${prefix}adminonly qtv lệnh <tên> : Mở thêm lệnh cho thành viên\n` +
      `• ${prefix}adminonly qtv mục <tên> : Mở thêm mục cho thành viên\n` +
      `• ${prefix}adminonly admin : Chỉ Admin Bot mới dùng được\n` +
      `• ${prefix}adminonly off : Tắt giới hạn cho nhóm\n` +
      `• ${prefix}adminonly status : Xem trạng thái hiện tại`
    );
  },
};

