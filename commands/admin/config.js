import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveUserName } from '../../core/database.js';
import { notifyAdminChange } from '../../core/adminLogger.js';

const DATA_DIR = fileURLToPath(new URL('../../data', import.meta.url));
const CONFIG_FILE = path.join(DATA_DIR, 'bot_config.json');

// Đảm bảo thư mục data tồn tại
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Lưu các phiên thao tác reply của admin: sessionKey -> { mode, senderId, targetId, updatedAt }
const configSessions = new Map();

// Hàm lưu cấu hình vĩnh viễn vào file JSON
function saveConfigToFile(config) {
  try {
    const payload = {
      fca: {
        type: config.fca?.type === 'ios' ? 'ios' : 'web',
      },
      botName: config.botName || 'Dũngkon',
      prefix: config.prefix || '!',
      adminIds: Array.from(new Set(config.adminIds || [])).map(String),
      ignoreSelf: Boolean(config.ignoreSelf),
      allowSelfCommands: Boolean(config.allowSelfCommands),
      defaultCooldownMs: Number(config.defaultCooldownMs) || 1500,
      autoReconnect: Boolean(config.autoReconnect !== false),
      logging: Boolean(config.logging !== false),
      operatorIds: Array.from(new Set(config.operatorIds || config.modIds || [])).map(String),
      consoleBoxEnabled: typeof global.consoleBoxEnabled === 'boolean' ? global.consoleBoxEnabled : (config.consoleBoxEnabled !== false),
      webGame: config.webGame || { enabled: true, port: 3080, publicUrl: '' },
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(payload, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('[Config] Lỗi lưu cấu hình:', err.message);
    return false;
  }
}

// Hàm render bảng điều khiển chính
function renderMainMenu(config) {
  const adminCount = Array.isArray(config.adminIds) ? config.adminIds.length : 0;
  const fcaLabel = config.fca?.type === 'ios' ? 'iOS (zca_ios-main)' : 'Web (api-zalo)';
  return (
    `⚙️ BẢNG ĐIỀU KHIỂN & CẤU HÌNH BOT\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `📡 Chế độ FCA: ${fcaLabel}\n` +
    `📌 Tiền tố lệnh (Prefix): "${config.prefix}"\n` +
    `🏷️ Tên hiển thị Bot: "${config.botName}"\n` +
    `⏱️ Thời gian hồi lệnh: ${config.defaultCooldownMs} ms (${(config.defaultCooldownMs / 1000).toFixed(1)}s)\n` +
    `🔕 Tự bỏ qua tin nhắn Bot: ${config.ignoreSelf ? 'BẬT 🟢' : 'TẮT 🔴'}\n` +
    `🧪 Cho phép chủ Bot gõ lệnh: ${config.allowSelfCommands ? 'BẬT 🟢' : 'TẮT 🔴'}\n` +
    `📜 Ghi nhật ký Console (Logging): ${config.logging ? 'BẬT 🟢' : 'TẮT 🔴'}\n` +
    `👑 Tổng số Admin hiện tại: ${adminCount} người\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `👉 Reply (Trả lời) tin nhắn này số tương ứng để tùy chỉnh:\n` +
    ` [1] 👑 Quản lý Admin (Xem, thêm, xóa UID)\n` +
    ` [2] ⚡ Đổi tiền tố lệnh (Prefix)\n` +
    ` [3] 🏷️ Đổi tên hiển thị Bot\n` +
    ` [4] ⏱️ Cài đặt thời gian hồi lệnh (Cooldown)\n` +
    ` [5] 🔕 Bật/Tắt tự bỏ qua tin nhắn Bot\n` +
    ` [6] 🧪 Bật/Tắt cho phép chủ bot tự gõ lệnh\n` +
    ` [7] 📜 Bật/Tắt ghi nhật ký console\n` +
    ` [8] 🔄 Khôi phục cấu hình mặc định (Reset)\n` +
    ` [9] 📡 Đổi chế độ FCA (Web / iOS)\n` +
    ` [0] ❌ Đóng bảng cấu hình\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `💡 Ví dụ: Reply "1" để quản lý Admin hoặc "2" để đổi tiền tố.`
  );
}

// Helper định dạng hiển thị từng Admin: Tên (UID)
async function formatAdminItem(uid, botId = null, api = null, config = null) {
  const isBot = botId && String(uid) === String(botId);
  let name = '';
  try {
    name = await resolveUserName(uid, '', api);
  } catch {}

  if (isBot && (!name || name.startsWith('UID '))) {
    name = config?.botName || 'Bot';
  }

  const hasName = name && !name.startsWith('UID ') && name !== 'Bạn';
  const label = hasName ? `${name} (${uid})` : `${uid}`;
  const botTag = isBot ? ' [UID Bot 🤖]' : '';
  return `${label}${botTag}`;
}

// Hàm render menu quản lý Admin
async function renderAdminMenu(config, botId = null, api = null) {
  const admins = Array.isArray(config.adminIds) ? config.adminIds : [];
  let listStr = '';
  for (let idx = 0; idx < admins.length; idx++) {
    const uid = admins[idx];
    const itemStr = await formatAdminItem(uid, botId, api, config);
    listStr += `  ${idx + 1}. ${itemStr}\n`;
  }
  if (!listStr) listStr = '  (Chưa có admin nào)\n';

  return (
    `👑 [QUẢN LÝ DANH SÁCH ADMIN BOT]\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `📋 Danh sách Admin hiện tại (${admins.length} người):\n` +
    `${listStr}` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `👉 Reply tin nhắn này số tương ứng để thao tác:\n` +
    ` [1] ➕ Thêm Admin mới (Nhập UID hoặc @Tag)\n` +
    ` [2] ➖ Xóa quyền Admin (Theo STT hoặc UID)\n` +
    ` [0] 🔙 Quay lại Menu chính`
  );
}

export default {
  name: 'config',
  aliases: ['cauhinh', 'setting', 'settings', 'botconfig', 'adminconfig'],
  category: 'Quản trị',
  description: 'Quản lý, thêm/xóa/sửa Admin, tiền tố (prefix), tên bot và các thiết lập hệ thống qua tương tác Reply',
  usage: '!config [view | prefix <mới> | addadmin <uid> | deladmin <uid> | name <tên>]',
  cooldownMs: 1000,
  hasPermssion: 4,
  adminOnly: true,

  async execute({ api, reply, event, args, config, senderId, targetId }) {
    const senderIdStr = String(senderId || event.senderId);
    const isAdmin = config.adminIds?.map(String).includes(senderIdStr);

    if (!isAdmin) {
      await reply('⛔ Chỉ Admin của Bot mới có quyền xem và thay đổi cấu hình hệ thống.');
      return;
    }

    const subCmd = (args[0] || '').toLowerCase().trim();
    const botId = api?.getOwnId ? api.getOwnId() : null;

    // 1. Xem cấu hình trực tiếp: !config view / info / status
    if (subCmd === 'view' || subCmd === 'info' || subCmd === 'status') {
      await reply(renderMainMenu(config));
      return;
    }

    // 2. Thao tác nhanh: Đổi prefix: !config prefix <mới>
    if (subCmd === 'prefix') {
      const newPrefix = (args[1] || '').trim();
      if (!newPrefix || newPrefix.length > 3 || /\s/.test(newPrefix)) {
        await reply('⚠️ Tiền tố không hợp lệ. Tiền tố phải từ 1 đến 3 ký tự và không chứa khoảng trắng (Ví dụ: !config prefix .).');
        return;
      }
      config.prefix = newPrefix;
      saveConfigToFile(config);
      await reply(`✅ Đã đổi tiền tố lệnh bot thành: "${newPrefix}" thành công!`);
      return;
    }

    // 3. Thao tác nhanh: Thêm admin: !config addadmin <uid>
    if (subCmd === 'addadmin' || subCmd === 'add') {
      let newUid = (args[1] || '').trim();
      let newName = '';
      if (event.mentions && Object.keys(event.mentions).length > 0) {
        newUid = String(Object.keys(event.mentions)[0]);
        newName = typeof event.mentions[newUid] === 'string' ? event.mentions[newUid] : '';
      }
      if (!newUid || !/^\d+$/.test(newUid)) {
        await reply('⚠️ UID không hợp lệ. Vui lòng nhập dãy số UID hoặc @tag người dùng (Ví dụ: !config addadmin 7579754125551410699).');
        return;
      }
      const resolvedName = await resolveUserName(newUid, newName, api);
      const nameTxt = resolvedName && !resolvedName.startsWith('UID ') ? `${resolvedName} (${newUid})` : newUid;
      if (config.adminIds.map(String).includes(newUid)) {
        await reply(`ℹ️ ${nameTxt} đã có trong danh sách Admin rồi.`);
        return;
      }
      config.adminIds.push(newUid);
      saveConfigToFile(config);
      await reply(`✅ Đã thêm ${nameTxt} vào danh sách Admin thành công!\n👑 Tổng số Admin hiện tại: ${config.adminIds.length}`);
      return;
    }

    // 4. Thao tác nhanh: Xóa admin: !config deladmin <uid>
    if (subCmd === 'deladmin' || subCmd === 'del' || subCmd === 'remove') {
      let delUid = (args[1] || '').trim();
      if (event.mentions && Object.keys(event.mentions).length > 0) {
        delUid = String(Object.keys(event.mentions)[0]);
      }
      if (!delUid) {
        await reply('⚠️ Vui lòng nhập UID hoặc @tag người muốn xóa khỏi Admin.');
        return;
      }
      if (botId && String(delUid) === String(botId)) {
        await reply('❌ Không thể xóa tài khoản của chính bot khỏi danh sách Admin!');
        return;
      }
      if (!config.adminIds.map(String).includes(delUid)) {
        await reply(`⚠️ UID "${delUid}" không có trong danh sách Admin.`);
        return;
      }
      const delName = await resolveUserName(delUid, '', api);
      const nameTxt = delName && !delName.startsWith('UID ') ? `${delName} (${delUid})` : delUid;
      config.adminIds = config.adminIds.filter((id) => String(id) !== String(delUid));
      saveConfigToFile(config);
      await reply(`✅ Đã xóa quyền Admin của ${nameTxt} thành công!\n👑 Tổng số Admin còn lại: ${config.adminIds.length}`);
      return;
    }

    // 5. Thao tác nhanh: Đổi tên bot: !config name <tên mới>
    if (subCmd === 'name') {
      const newName = args.slice(1).join(' ').trim();
      if (!newName || newName.length < 2 || newName.length > 40) {
        await reply('⚠️ Tên bot phải từ 2 đến 40 ký tự (Ví dụ: !config name Dũngkon Bot).');
        return;
      }
      config.botName = newName;
      saveConfigToFile(config);
      await reply(`✅ Đã đổi tên bot thành: "${newName}" thành công!`);
      return;
    }

    // 6. Mở Bảng điều khiển Menu Reply tương tác
    const sessionKey = `${targetId}_${senderIdStr}`;
    configSessions.set(sessionKey, {
      mode: 'main-menu',
      senderId: senderIdStr,
      targetId: String(targetId),
      updatedAt: Date.now(),
    });

    await reply(renderMainMenu(config));
  },

  // Xử lý tương tác Reply đa cấp
  async handleReply({ event, rawText, targetId, senderId, reply, config, api, isGroup, isDirect }) {
    const senderIdStr = String(senderId || event.senderId);
    const targetIdStr = String(targetId);
    const sessionKey = `${targetIdStr}_${senderIdStr}`;
    const session = configSessions.get(sessionKey);

    // Kiểm tra tính hợp lệ của session
    if (!session) {
      return false;
    }

    // Hết hạn sau 5 phút không hoạt động
    if (Date.now() - session.updatedAt > 5 * 60 * 1000) {
      configSessions.delete(sessionKey);
      return false;
    }

    // Chỉ Admin mới được thực hiện thao tác
    const isAdmin = config.adminIds?.map(String).includes(senderIdStr);
    if (!isAdmin) {
      return false;
    }

    const input = (rawText || event.text || '').trim();
    if (!input) return false;

    // Kiểm tra xem tin nhắn có phải là Trích dẫn (Reply / Quote) tin nhắn của Bot hay không
    const quote = event.quote || event.data?.quote;
    const ownId = api?.getOwnId ? String(api.getOwnId()) : null;
    const quoteOwner = String(quote?.ownerId || quote?.fromU || quote?.uidFrom || quote?.raw?.uidFrom || '');
    const quoteContent = String(quote?.msg || quote?.text || quote?.content || '');
    const isQuotingBot = Boolean(
      quote && (
        (ownId && quoteOwner === ownId) ||
        quoteContent.includes('BẢNG ĐIỀU KHIỂN') ||
        quoteContent.includes('ADMIN BOT') ||
        quoteContent.includes('CẤU HÌNH BOT') ||
        quoteContent.includes('XÓA QUYỀN ADMIN') ||
        quoteContent.includes('THÊM ADMIN MỚI') ||
        quoteContent.includes('ĐỔI TIỀN TỐ') ||
        quoteContent.includes('ĐỔI TÊN HIỂN THỊ') ||
        quoteContent.includes('COOLDOWN') ||
        quoteContent.includes('KHÔI PHỤC CẤU HÌNH')
      )
    );

    // Nếu người dùng trích dẫn (quote) tin nhắn của người khác trong chat -> KHÔNG xử lý
    if (quote && !isQuotingBot) {
      return false;
    }

    // Nếu người dùng KHÔNG bấm Reply (trích dẫn) tin nhắn của bot:
    if (!isQuotingBot) {
      // Trong nhóm: TUYỆT ĐỐI không xử lý tin nhắn thường (không quote)
      if (isGroup) {
        return false;
      }

      // Trong tin nhắn riêng (1-1): Chỉ chấp nhận nếu người dùng gõ số lựa chọn hoặc từ khóa thoát
      // Tuyệt đối không chặn các chữ cái hoặc tin nhắn trò chuyện ngẫu nhiên (ví dụ gõ "c", "alo", "!reload"...)
      const isDigitsOnly = /^\d+$/.test(input);
      const isCancelWord = ['0', 'huy', 'cancel', 'exit', 'confirm', 'yes', 'ok'].includes(input.toLowerCase());
      if (!isDigitsOnly && !isCancelWord) {
        return false;
      }
    }

    const botId = api?.getOwnId ? api.getOwnId() : null;

    // Hủy thao tác chung nếu nhập 0
    if (input === '0' || input.toLowerCase() === 'huy' || input.toLowerCase() === 'cancel' || input.toLowerCase() === 'exit') {
      if (session.mode === 'admin-menu') {
        // Quay lại menu chính từ menu admin
        session.mode = 'main-menu';
        session.updatedAt = Date.now();
        await reply(renderMainMenu(config));
        return true;
      }
      if (session.mode === 'admin-add' || session.mode === 'admin-del' || session.mode === 'set-prefix' || session.mode === 'set-botname' || session.mode === 'set-cooldown' || session.mode === 'confirm-reset') {
        session.mode = 'main-menu';
        session.updatedAt = Date.now();
        await reply('↩️ Đã hủy thao tác vừa chọn. Trở về Bảng điều khiển chính:\n\n' + renderMainMenu(config));
        return true;
      }
      configSessions.delete(sessionKey);
      await reply('❌ Đã đóng bảng điều khiển cấu hình bot.');
      return true;
    }

    // =========================================================================
    // 1. XỬ LÝ MENU CHÍNH (main-menu)
    // =========================================================================
    if (session.mode === 'main-menu') {
      session.updatedAt = Date.now();

      // [1] Quản lý Admin
      if (input === '1') {
        session.mode = 'admin-menu';
        await reply(await renderAdminMenu(config, botId, api));
        return true;
      }

      // [2] Đổi tiền tố Prefix
      if (input === '2') {
        session.mode = 'set-prefix';
        const msg =
          `⚡ [ĐỔI TIỀN TỐ LỆNH BOT]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `📌 Tiền tố (Prefix) hiện tại: "${config.prefix}"\n` +
          `👉 Hãy Reply tin nhắn này ký tự tiền tố mới (từ 1 đến 3 ký tự, ví dụ: !, ., /, #, $, ?...)\n` +
          `• Hoặc Reply "0" để quay lại menu chính.`;
        await reply(msg);
        return true;
      }

      // [3] Đổi tên hiển thị Bot
      if (input === '3') {
        session.mode = 'set-botname';
        const msg =
          `🏷️ [ĐỔI TÊN HIỂN THỊ CỦA BOT]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `📌 Tên bot hiện tại: "${config.botName}"\n` +
          `👉 Hãy Reply tin nhắn này tên hiển thị mới (từ 2 đến 30 ký tự).\n` +
          `• Hoặc Reply "0" để quay lại menu chính.`;
        await reply(msg);
        return true;
      }

      // [4] Đổi Cooldown
      if (input === '4') {
        session.mode = 'set-cooldown';
        const msg =
          `⏱️ [CÀI ĐẶT THỜI GIAN COOLDOWN MẶC ĐỊNH]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `📌 Cooldown hiện tại: ${config.defaultCooldownMs} ms (${(config.defaultCooldownMs / 1000).toFixed(1)}s)\n` +
          `👉 Hãy Reply tin nhắn này số mili-giây mong muốn (Ví dụ: 1000 = 1s, 2000 = 2s, 3000 = 3s).\n` +
          `• Hoặc Reply "0" để quay lại menu chính.`;
        await reply(msg);
        return true;
      }

      // [5] Bật/Tắt ignoreSelf
      if (input === '5') {
        config.ignoreSelf = !config.ignoreSelf;
        saveConfigToFile(config);
        const stateStr = config.ignoreSelf ? 'BẬT 🟢' : 'TẮT 🔴';
        await reply(`✅ Đã chuyển trạng thái "Tự bỏ qua tin nhắn Bot" sang: ${stateStr}\n\n` + renderMainMenu(config));
        return true;
      }

      // [6] Bật/Tắt allowSelfCommands
      if (input === '6') {
        config.allowSelfCommands = !config.allowSelfCommands;
        saveConfigToFile(config);
        const stateStr = config.allowSelfCommands ? 'BẬT 🟢' : 'TẮT 🔴';
        await reply(`✅ Đã chuyển trạng thái "Cho phép chủ bot tự gõ lệnh test" sang: ${stateStr}\n\n` + renderMainMenu(config));
        return true;
      }

      // [7] Bật/Tắt logging
      if (input === '7') {
        config.logging = !config.logging;
        saveConfigToFile(config);
        const stateStr = config.logging ? 'BẬT 🟢' : 'TẮT 🔴';
        await reply(`✅ Đã chuyển trạng thái "Ghi nhật ký Console (Logging)" sang: ${stateStr}\n\n` + renderMainMenu(config));
        return true;
      }

      // [8] Khôi phục mặc định (Reset)
      if (input === '8') {
        session.mode = 'confirm-reset';
        const msg =
          `⚠️ [XÁC NHẬN KHÔI PHỤC CẤU HÌNH MẶC ĐỊNH]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `Thao tác này sẽ đưa tiền tố về "!", tên bot về "Dũngkon", cooldown về 1500ms...\n` +
          `👉 Reply "confirm" hoặc "yes" để xác nhận, hoặc "0" để hủy thao tác.`;
        await reply(msg);
        return true;
      }

      // [9] Đổi chế độ FCA (Web / iOS)
      if (input === '9') {
        const nextType = config.fca?.type === 'ios' ? 'web' : 'ios';
        config.fca = { ...(config.fca || {}), type: nextType };
        saveConfigToFile(config);
        const fcaLabel = nextType === 'ios' ? 'iOS (zca_ios-main)' : 'Web (api-zalo)';
        await reply(
          `📡 Đã chuyển chế độ FCA sang: ${fcaLabel}\n` +
          `👉 Hãy dùng lệnh ${config.prefix || '!'}reset để khởi động lại bot với FCA mới.`
        );
        return true;
      }

      // Nếu không khớp với các lựa chọn từ 1 đến 9:
      // Nếu người dùng KHÔNG bấm Reply (quote) tin nhắn bot -> BỎ QUA, không chặn tin nhắn thường!
      if (!isQuotingBot) {
        return false;
      }

      await reply('⚠️ Lựa chọn không hợp lệ. Hãy reply số từ 1 đến 9 hoặc 0 để hủy.');
      return true;
    }

    // =========================================================================
    // 2. XỬ LÝ MENU ADMIN (admin-menu)
    // =========================================================================
    if (session.mode === 'admin-menu') {
      session.updatedAt = Date.now();

      // [1] Thêm Admin mới
      if (input === '1') {
        session.mode = 'admin-add';
        const msg =
          `➕ [THÊM ADMIN MỚI]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `👉 Hãy Reply tin nhắn này kèm:\n` +
          `• Dãy số UID tài khoản Zalo (Ví dụ: 7579754125551410699)\n` +
          `• Hoặc @Tag người bạn muốn cấp quyền Admin\n` +
          `• Hoặc Reply "0" để quay lại menu.`;
        await reply(msg);
        return true;
      }

      // [2] Xóa quyền Admin
      if (input === '2') {
        session.mode = 'admin-del';
        const admins = config.adminIds || [];
        let listStr = '';
        for (let idx = 0; idx < admins.length; idx++) {
          const uid = admins[idx];
          const isBot = botId && String(uid) === String(botId);
          const itemStr = await formatAdminItem(uid, botId, api, config);
          listStr += `  [${idx + 1}] ${itemStr}${isBot ? ' (Không thể xóa)' : ''}\n`;
        }
        const msg =
          `➖ [XÓA QUYỀN ADMIN]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `📋 Danh sách hiện tại:\n` +
          `${listStr}` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `👉 Hãy Reply tin nhắn này số thứ tự [STT] (Ví dụ: 1 hoặc 2) hoặc [UID] muốn xóa.\n` +
          `• Hoặc Reply "0" để quay lại menu.`;
        await reply(msg);
        return true;
      }

      // Nếu không khớp với lựa chọn 1, 2, 0:
      // Nếu người dùng KHÔNG bấm Reply (quote) tin nhắn bot -> BỎ QUA, không chặn tin nhắn thường!
      if (!isQuotingBot) {
        return false;
      }

      await reply('⚠️ Lựa chọn không hợp lệ. Hãy reply 1 (Thêm Admin), 2 (Xóa Admin) hoặc 0 (Quay lại).');
      return true;
    }

    // =========================================================================
    // 3. THỰC HIỆN THÊM ADMIN (admin-add)
    // =========================================================================
    if (session.mode === 'admin-add') {
      session.updatedAt = Date.now();
      let newUid = input;
      let newName = '';

      if (event.mentions && Object.keys(event.mentions).length > 0) {
        newUid = String(Object.keys(event.mentions)[0]);
        newName = typeof event.mentions[newUid] === 'string' ? event.mentions[newUid] : '';
      } else {
        const match = input.match(/\b\d{8,22}\b/);
        if (match) newUid = match[0];
      }

      if (!newUid || !/^\d+$/.test(newUid)) {
        if (!isQuotingBot) return false;
        await reply('⚠️ UID không hợp lệ. Vui lòng nhập dãy số UID hoặc @tag người dùng (Hoặc reply "0" để hủy).');
        return true;
      }

      const resolvedName = await resolveUserName(newUid, newName, api);
      const nameTxt = resolvedName && !resolvedName.startsWith('UID ') ? `${resolvedName} (${newUid})` : newUid;

      if (config.adminIds.map(String).includes(newUid)) {
        await reply(`ℹ️ ${nameTxt} đã có sẵn trong danh sách Admin rồi.`);
        session.mode = 'admin-menu';
        await reply(await renderAdminMenu(config, botId, api));
        return true;
      }

      config.adminIds.push(newUid);
      saveConfigToFile(config);
      session.mode = 'admin-menu';
      await reply(`✅ Đã thêm ${nameTxt} vào danh sách Admin thành công!\n\n` + (await renderAdminMenu(config, botId, api)));
      await notifyAdminChange({
        api,
        config,
        action: 'add',
        targetUid: newUid,
        targetName: resolvedName,
        actorUid: senderIdStr,
        actorName: event.senderName || '',
        isGroup,
        threadId: targetId,
      });
      return true;
    }

    // =========================================================================
    // 4. THỰC HIỆN XÓA ADMIN (admin-del)
    // =========================================================================
    if (session.mode === 'admin-del') {
      session.updatedAt = Date.now();
      const admins = config.adminIds || [];
      let delUid = null;

      // Kiểm tra nếu nhập theo STT (1, 2, 3...)
      if (/^\d{1,3}$/.test(input)) {
        const idx = parseInt(input, 10);
        if (idx >= 1 && idx <= admins.length) {
          delUid = String(admins[idx - 1]);
        }
      }

      // Kiểm tra nếu nhập theo UID hoặc Tag
      if (!delUid) {
        if (event.mentions && Object.keys(event.mentions).length > 0) {
          delUid = String(Object.keys(event.mentions)[0]);
        } else {
          const match = input.match(/\b\d{8,22}\b/);
          if (match && admins.map(String).includes(match[0])) {
            delUid = match[0];
          }
        }
      }

      if (!delUid || !admins.map(String).includes(delUid)) {
        if (!isQuotingBot) return false;
        await reply('⚠️ Không tìm thấy Admin tương ứng với lựa chọn của bạn. Vui lòng nhập đúng STT hoặc UID (Hoặc reply "0" để hủy).');
        return true;
      }

      // Không cho phép xóa UID của chính bot
      if (botId && String(delUid) === String(botId)) {
        await reply('❌ Không thể xóa tài khoản của chính bot khỏi danh sách Admin!');
        return true;
      }

      const delName = await resolveUserName(delUid, '', api);
      const nameTxt = delName && !delName.startsWith('UID ') ? `${delName} (${delUid})` : delUid;
      config.adminIds = config.adminIds.filter((id) => String(id) !== String(delUid));
      saveConfigToFile(config);
      session.mode = 'admin-menu';
      await reply(`✅ Đã xóa quyền Admin của ${nameTxt} thành công!\n\n` + (await renderAdminMenu(config, botId, api)));
      await notifyAdminChange({
        api,
        config,
        action: 'del',
        targetUid: delUid,
        targetName: delName,
        actorUid: senderIdStr,
        actorName: event.senderName || '',
        isGroup,
        threadId: targetId,
      });
      return true;
    }

    // =========================================================================
    // 5. THỰC HIỆN ĐỔI TIỀN TỐ PREFIX (set-prefix)
    // =========================================================================
    if (session.mode === 'set-prefix') {
      session.updatedAt = Date.now();
      const newPrefix = input.trim();

      if (!newPrefix || newPrefix.length > 3 || /\s/.test(newPrefix)) {
        if (!isQuotingBot) return false;
        await reply('⚠️ Tiền tố không hợp lệ. Vui lòng nhập từ 1 đến 3 ký tự và không chứa khoảng trắng (Ví dụ: !, ., /, #... hoặc reply "0" để hủy).');
        return true;
      }

      config.prefix = newPrefix;
      saveConfigToFile(config);
      session.mode = 'main-menu';
      await reply(`✅ Đã đổi tiền tố lệnh bot thành: "${newPrefix}" thành công!\n💡 Hãy thử ngay lệnh: ${newPrefix}help hoặc ${newPrefix}ping!\n\n` + renderMainMenu(config));
      return true;
    }

    // =========================================================================
    // 6. THỰC HIỆN ĐỔI TÊN BOT (set-botname)
    // =========================================================================
    if (session.mode === 'set-botname') {
      session.updatedAt = Date.now();
      const newName = input.trim();

      if (!newName || newName.length < 2 || newName.length > 35) {
        if (!isQuotingBot) return false;
        await reply('⚠️ Tên bot phải từ 2 đến 35 ký tự (Hoặc reply "0" để hủy).');
        return true;
      }

      config.botName = newName;
      saveConfigToFile(config);
      session.mode = 'main-menu';
      await reply(`✅ Đã đổi tên hiển thị của bot thành: "${newName}" thành công!\n\n` + renderMainMenu(config));
      return true;
    }

    // =========================================================================
    // 7. THỰC HIỆN ĐỔI COOLDOWN (set-cooldown)
    // =========================================================================
    if (session.mode === 'set-cooldown') {
      session.updatedAt = Date.now();
      const ms = parseInt(input, 10);

      if (Number.isNaN(ms) || ms < 500 || ms > 60000) {
        if (!isQuotingBot) return false;
        await reply('⚠️ Thời gian cooldown phải là số mili-giây từ 500 đến 60000 (Ví dụ: 1000 = 1s, 2000 = 2s hoặc reply "0" để hủy).');
        return true;
      }

      config.defaultCooldownMs = ms;
      saveConfigToFile(config);
      session.mode = 'main-menu';
      await reply(`✅ Đã cập nhật thời gian cooldown mặc định: ${ms} ms (${(ms / 1000).toFixed(1)}s) thành công!\n\n` + renderMainMenu(config));
      return true;
    }

    // =========================================================================
    // 8. XÁC NHẬN KHÔI PHỤC CẤU HÌNH GỐC (confirm-reset)
    // =========================================================================
    if (session.mode === 'confirm-reset') {
      const lower = input.toLowerCase();
      if (lower === 'confirm' || lower === 'yes' || lower === 'ok' || lower === 'xacnhan' || lower === '1') {
        config.botName = 'Dũngkon';
        config.prefix = '!';
        config.defaultCooldownMs = 1500;
        config.ignoreSelf = true;
        config.allowSelfCommands = true;
        config.logging = true;
        saveConfigToFile(config);
        session.mode = 'main-menu';
        await reply('✅ Đã khôi phục toàn bộ cấu hình bot về mặc định ban đầu thành công!\n\n' + renderMainMenu(config));
        return true;
      }
      if (lower === '0' || lower === 'huy' || lower === 'cancel') {
        session.mode = 'main-menu';
        await reply('↩️ Đã hủy thao tác reset. Trở về Bảng điều khiển chính:\n\n' + renderMainMenu(config));
        return true;
      }
      if (!isQuotingBot) return false;
      await reply('⚠️ Hãy reply "confirm" để xác nhận hoặc "0" để hủy.');
      return true;
    }

    return false;
  },
};

