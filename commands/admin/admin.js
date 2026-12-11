import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveUserName, db } from '../../core/database.js';
import { notifyAdminChange } from '../../core/adminLogger.js';

const DATA_DIR = fileURLToPath(new URL('../../data', import.meta.url));
const CONFIG_FILE = path.join(DATA_DIR, 'bot_config.json');

// Đảm bảo thư mục data tồn tại
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Lưu các phiên thao tác reply: sessionKey -> { mode, senderId, targetId, updatedAt }
const adminSessions = new Map();

// Hàm lưu cấu hình vĩnh viễn vào file JSON
function saveConfigToFile(config) {
  try {
    const dataDir = path.dirname(CONFIG_FILE);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const payload = {
      fca: {
        type: config.fca?.type === 'ios' ? 'ios' : 'web',
      },
      botName: config.botName || 'Dũngkon',
      prefix: config.prefix || '!',
      adminIds: Array.from(new Set(config.adminIds || [])).map(String),
      operatorIds: Array.from(new Set(config.operatorIds || config.modIds || [])).map(String),
      ignoreSelf: Boolean(config.ignoreSelf),
      allowSelfCommands: Boolean(config.allowSelfCommands),
      defaultCooldownMs: Number(config.defaultCooldownMs) || 1500,
      autoReconnect: Boolean(config.autoReconnect !== false),
      logging: Boolean(config.logging !== false),
      consoleBoxEnabled: typeof global.consoleBoxEnabled === 'boolean' ? global.consoleBoxEnabled : (config.consoleBoxEnabled !== false),
      webGame: config.webGame || { enabled: true, port: 3080, publicUrl: '' },
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(payload, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('[Admin Cmd] Lỗi lưu cấu hình:', err.message);
    return false;
  }
}

// Helper định dạng hiển thị từng Admin: Tên (UID)
async function formatAdminItem(uid, botId = null, api = null, config = null) {
  const isBot = botId && String(uid) === String(botId);
  let displayName = '';
  try {
    displayName = await resolveUserName(uid, '', api);
  } catch { }

  if (isBot && (!displayName || displayName.startsWith('UID '))) {
    displayName = config?.botName || 'Bot';
  }

  const hasName = displayName && !displayName.startsWith('UID ') && displayName !== 'Bạn';
  const label = hasName ? `${displayName} (${uid})` : `${uid}`;
  const botSuffix = isBot ? ' [UID Bot 🤖]' : '';
  return `${label}${botSuffix}`;
}

// Hàm trích xuất UID và Tên từ: Tag (mentions), Quote (reply), hoặc đối số (args)
function extractTargetUser(event, args, rawText = '') {
  let targetUid = null;
  let targetName = '';

  // 1. Tag qua Zalo mentions
  let mentions = event.mentions || event.data?.mentions || [];
  if (typeof mentions === 'string') {
    try { mentions = JSON.parse(mentions); } catch { }
  }
  if (!Array.isArray(mentions) && event.data?.params) {
    try {
      const parsedParams = JSON.parse(event.data.params);
      if (Array.isArray(parsedParams.mentions)) mentions = parsedParams.mentions;
    } catch { }
  }
  if (Array.isArray(mentions) && mentions.length > 0) {
    targetUid = String(mentions[0].uid || mentions[0].id || mentions[0]);
    targetName = mentions[0].dName || mentions[0].name || '';
  }

  // 2. Reply (quote) tin nhắn của người cần cấp quyền
  const quote = event.quote || event.data?.quote;
  if (!targetUid && quote) {
    targetUid = String(quote.ownerId || quote.fromU || quote.uidFrom || quote.raw?.uidFrom || '');
    targetName = quote.dName || quote.fromD || quote.displayName || quote.ownerName || quote.raw?.dName || '';
  }

  // 3. Quét args tìm UID dãy số
  if (!targetUid && Array.isArray(args)) {
    for (const arg of args) {
      const clean = String(arg).trim();
      if (/^\d{8,22}$/.test(clean)) {
        targetUid = clean;
        break;
      }
    }
  }

  // 4. Quét rawText tìm UID dạng số
  if (!targetUid && typeof rawText === 'string') {
    const match = rawText.match(/\b\d{8,22}\b/);
    if (match) targetUid = match[0];
  }

  return { targetUid, targetName };
}

// Hàm hiển thị danh sách Admin và menu thao tác
async function renderAdminDashboard(config, botId = null, api = null) {
  const admins = Array.isArray(config.adminIds) ? config.adminIds : [];
  let listStr = '';

  for (let idx = 0; idx < admins.length; idx++) {
    const uid = admins[idx];
    const itemStr = await formatAdminItem(uid, botId, api, config);
    listStr += `  ${idx + 1}. ${itemStr}\n`;
  }

  if (!listStr) listStr = '  (Chưa có admin nào trong danh sách)\n';

  return (
    `👑 [QUẢN LÝ QUYỀN ADMIN BOT]\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `📋 Danh sách Admin hiện tại (${admins.length} người):\n` +
    `${listStr}` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `👉 CÁCH THÊM/XÓA ADMIN NHANH:\n` +
    `• Reply tin nhắn ai đó rồi gõ: !admin\n` +
    `• Tag trực tiếp: !admin @Nguyễn Văn A\n` +
    `• Nhập UID: !admin add 1234567890123456789\n` +
    `• Xóa Admin: !admin del @tag hoặc !admin del <UID>\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `👉 Hoặc Reply tin nhắn này để chọn thao tác:\n` +
    ` [1] ➕ Thêm Admin mới\n` +
    ` [2] ➖ Xóa quyền Admin\n` +
    ` [0] ❌ Đóng bảng quản lý`
  );
}

export default {
  name: 'admin',
  aliases: ['botadmin', 'setadmin', 'themadmin', 'xoaadmin'],
  category: 'Quản trị',
  description: 'Thêm, xóa và quản lý quyền Admin Bot bằng cách Reply tin nhắn, @Tag hoặc nhập UID',
  usage: '!admin [add | del | list] [@tag / reply / UID]',
  cooldownMs: 1000,
  hasPermssion: 4,
  adminOnly: true,

  async execute({ api, reply, event, args, config, senderId, targetId, rawText, isGroup }) {
    const senderIdStr = String(senderId || event.senderId);
    const botAdmins = (config.adminIds || []).map(String);
    const isAdmin = botAdmins.includes(senderIdStr);

    if (!isAdmin) {
      await reply('⛔ Chỉ Admin của Bot mới có quyền quản lý danh sách Admin.');
      return;
    }

    const subCmd = (args[0] || '').toLowerCase().trim();
    const botId = api?.getOwnId ? api.getOwnId() : null;

    const isAdd = ['add', 'them', '+', 'insert'].includes(subCmd);
    const isDel = ['del', 'xoa', '-', 'remove', 'huy'].includes(subCmd);
    const isList = ['list', 'ds', 'view', 'danhsach'].includes(subCmd);

    // 1. Xem danh sách Admin: !admin list
    if (isList) {
      const dashboard = await renderAdminDashboard(config, botId, api);
      await reply(dashboard);
      return;
    }

    // Trích xuất đối tượng mục tiêu từ tag, quote hoặc args
    const { targetUid, targetName } = extractTargetUser(event, args.slice(isAdd || isDel ? 1 : 0), rawText);

    // 2. Thao tác XÓA ADMIN: !admin del [@tag / reply / UID]
    if (isDel) {
      if (!targetUid) {
        // Nếu không chỉ định ai, mở prompt reply để chọn
        const sessionKey = `${targetId}_${senderIdStr}`;
        adminSessions.set(sessionKey, {
          mode: 'admin-del',
          senderId: senderIdStr,
          targetId: String(targetId),
          updatedAt: Date.now(),
        });

        let listStr = '';
        for (let idx = 0; idx < botAdmins.length; idx++) {
          const uid = botAdmins[idx];
          const isBot = botId && String(uid) === String(botId);
          const itemStr = await formatAdminItem(uid, botId, api, config);
          listStr += `  [${idx + 1}] ${itemStr}${isBot ? ' (Không thể xóa)' : ''}\n`;
        }

        await reply(
          `➖ [XÓA QUYỀN ADMIN BOT]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `📋 Danh sách hiện tại:\n` +
          `${listStr}` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `👉 Hãy Reply tin nhắn này STT (1, 2...) hoặc @Tag hoặc UID muốn xóa.\n` +
          `• Hoặc Reply "0" để hủy thao tác.`
        );
        return;
      }

      if (botId && String(targetUid) === String(botId)) {
        await reply('❌ Không thể xóa tài khoản của chính bot khỏi danh sách Admin!');
        return;
      }

      if (!config.adminIds.map(String).includes(targetUid)) {
        await reply(`⚠️ UID "${targetUid}" không nằm trong danh sách Admin hiện tại.`);
        return;
      }

      config.adminIds = config.adminIds.filter((id) => String(id) !== String(targetUid));
      saveConfigToFile(config);
      const name = await resolveUserName(targetUid, targetName, api);
      const nameTxt = name && !name.startsWith('UID ') ? `${name} (${targetUid})` : targetUid;
      await reply(`✅ Đã xóa quyền Admin của ${nameTxt} thành công!\n👑 Danh sách hiện còn: ${config.adminIds.length} Admin.`);
      await notifyAdminChange({
        api,
        config,
        action: 'del',
        targetUid,
        targetName: name,
        actorUid: senderIdStr,
        actorName: event.senderName || '',
        isGroup,
        threadId: targetId,
      });
      return;
    }

    // 3. Thao tác THÊM ADMIN: !admin add [@tag / reply / UID]
    if (isAdd) {
      if (!targetUid) {
        // Nếu không chỉ định ai, mở prompt reply để admin nhập
        const sessionKey = `${targetId}_${senderIdStr}`;
        adminSessions.set(sessionKey, {
          mode: 'admin-add',
          senderId: senderIdStr,
          targetId: String(targetId),
          updatedAt: Date.now(),
        });

        await reply(
          `➕ [THÊM ADMIN MỚI]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `👉 Hãy Reply tin nhắn này kèm:\n` +
          `• @Tag người bạn muốn cấp quyền Admin\n` +
          `• Hoặc nhập dãy số UID Zalo (Ví dụ: 7579754125551410699)\n` +
          `• Hoặc Reply "0" để hủy thao tác.`
        );
        return;
      }

      if (targetUid && targetName) {
        try {
          await db.run(
            `INSERT INTO users (userId, name, updatedAt, createdAt) VALUES (?, ?, ?, ?)
             ON CONFLICT(userId) DO UPDATE SET name = excluded.name, updatedAt = excluded.updatedAt;`,
            [targetUid, targetName, Date.now(), Date.now()]
          );
        } catch { }
      }

      const name = await resolveUserName(targetUid, targetName, api);
      const nameTxt = name && !name.startsWith('UID ') ? `${name} (${targetUid})` : targetUid;

      if (config.adminIds.map(String).includes(targetUid)) {
        await reply(`ℹ️ ${nameTxt} đã có quyền Admin từ trước rồi.`);
        return;
      }

      config.adminIds.push(targetUid);
      saveConfigToFile(config);
      await reply(`✅ Đã cấp quyền Admin thành công cho ${nameTxt}!\n👑 Tổng số Admin hiện tại: ${config.adminIds.length} người.`);
      await notifyAdminChange({
        api,
        config,
        action: 'add',
        targetUid,
        targetName: name,
        actorUid: senderIdStr,
        actorName: event.senderName || '',
        isGroup,
        threadId: targetId,
      });
      return;
    }

    // 4. Nếu gõ "!admin" kèm @tag hoặc reply tin nhắn của ai đó -> Tự động THÊM làm Admin luôn!
    if (targetUid) {
      if (targetUid && targetName) {
        try {
          await db.run(
            `INSERT INTO users (userId, name, updatedAt, createdAt) VALUES (?, ?, ?, ?)
             ON CONFLICT(userId) DO UPDATE SET name = excluded.name, updatedAt = excluded.updatedAt;`,
            [targetUid, targetName, Date.now(), Date.now()]
          );
        } catch { }
      }

      const name = await resolveUserName(targetUid, targetName, api);
      const nameTxt = name && !name.startsWith('UID ') ? `${name} (${targetUid})` : targetUid;

      if (config.adminIds.map(String).includes(targetUid)) {
        await reply(`ℹ️ ${nameTxt} đã có quyền Admin từ trước rồi.`);
        return;
      }

      config.adminIds.push(targetUid);
      saveConfigToFile(config);
      await reply(`✅ Đã cấp quyền Admin thành công cho ${nameTxt}!\n👑 Tổng số Admin hiện tại: ${config.adminIds.length} người.`);
      await notifyAdminChange({
        api,
        config,
        action: 'add',
        targetUid,
        targetName: name,
        actorUid: senderIdStr,
        actorName: event.senderName || '',
        isGroup,
        threadId: targetId,
      });
      return;
    }

    // 5. Nếu gõ "!admin" không kèm gì -> Mở bảng điều khiển tương tác Reply
    const sessionKey = `${targetId}_${senderIdStr}`;
    adminSessions.set(sessionKey, {
      mode: 'admin-menu',
      senderId: senderIdStr,
      targetId: String(targetId),
      updatedAt: Date.now(),
    });

    const dashboard = await renderAdminDashboard(config, botId, api);
    await reply(dashboard);
  },

  // Xử lý tương tác Reply
  async handleReply({ event, rawText, targetId, senderId, reply, config, api, isGroup, isDirect }) {
    const senderIdStr = String(senderId || event.senderId);
    const targetIdStr = String(targetId);
    const sessionKey = `${targetIdStr}_${senderIdStr}`;
    const session = adminSessions.get(sessionKey);

    if (!session) {
      return false;
    }

    // Hết hạn sau 5 phút không hoạt động
    if (Date.now() - session.updatedAt > 5 * 60 * 1000) {
      adminSessions.delete(sessionKey);
      return false;
    }

    // Chỉ Admin mới được thực hiện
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
        quoteContent.includes('ADMIN BOT') ||
        quoteContent.includes('XÓA QUYỀN ADMIN') ||
        quoteContent.includes('THÊM ADMIN MỚI') ||
        quoteContent.includes('QUẢN LÝ QUYỀN ADMIN')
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
      const isCancelWord = ['0', 'huy', 'cancel', 'exit'].includes(input.toLowerCase());
      if (!isDigitsOnly && !isCancelWord) {
        return false;
      }
    }

    const botId = api?.getOwnId ? api.getOwnId() : null;

    // Hủy thao tác nếu nhập 0
    if (input === '0' || input.toLowerCase() === 'huy' || input.toLowerCase() === 'cancel' || input.toLowerCase() === 'exit') {
      adminSessions.delete(sessionKey);
      await reply('❌ Đã đóng menu quản lý Admin.');
      return true;
    }

    // =========================================================================
    // 1. MENU CHÍNH (admin-menu)
    // =========================================================================
    if (session.mode === 'admin-menu') {
      session.updatedAt = Date.now();

      // [1] Thêm Admin mới
      if (input === '1') {
        session.mode = 'admin-add';
        await reply(
          `➕ [THÊM ADMIN MỚI]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `👉 Hãy Reply tin nhắn này kèm:\n` +
          `• @Tag người bạn muốn cấp quyền Admin\n` +
          `• Hoặc nhập dãy số UID Zalo (Ví dụ: 7579754125551410699)\n` +
          `• Hoặc Reply "0" để hủy thao tác.`
        );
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
        await reply(
          `➖ [XÓA QUYỀN ADMIN BOT]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `📋 Danh sách hiện tại:\n` +
          `${listStr}` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `👉 Hãy Reply tin nhắn này số thứ tự [STT] (Ví dụ: 1 hoặc 2) hoặc @Tag hoặc UID muốn xóa.\n` +
          `• Hoặc Reply "0" để hủy thao tác.`
        );
        return true;
      }

      // Nếu người dùng KHÔNG bấm Reply (quote) tin nhắn bot -> BỎ QUA, không chặn tin nhắn thường!
      if (!isQuotingBot) {
        return false;
      }

      await reply('⚠️ Lựa chọn không hợp lệ. Hãy reply 1 (Thêm Admin), 2 (Xóa Admin) hoặc 0 (Thoát).');
      return true;
    }

    // =========================================================================
    // 2. THỰC HIỆN THÊM ADMIN (admin-add)
    // =========================================================================
    if (session.mode === 'admin-add') {
      session.updatedAt = Date.now();
      const { targetUid, targetName } = extractTargetUser(event, [input], input);

      if (!targetUid || !/^\d+$/.test(targetUid)) {
        if (!isQuotingBot) return false;
        await reply('⚠️ Không xác định được UID hợp lệ. Hãy @tag hoặc nhập đúng dãy số UID (Hoặc reply "0" để hủy).');
        return true;
      }

      if (targetUid && targetName) {
        try {
          await db.run(
            `INSERT INTO users (userId, name, updatedAt, createdAt) VALUES (?, ?, ?, ?)
             ON CONFLICT(userId) DO UPDATE SET name = excluded.name, updatedAt = excluded.updatedAt;`,
            [targetUid, targetName, Date.now(), Date.now()]
          );
        } catch { }
      }

      const name = await resolveUserName(targetUid, targetName, api);
      const nameTxt = name && !name.startsWith('UID ') ? `${name} (${targetUid})` : targetUid;

      if (config.adminIds.map(String).includes(targetUid)) {
        await reply(`ℹ️ ${nameTxt} đã có quyền Admin từ trước rồi.`);
        adminSessions.delete(sessionKey);
        return true;
      }

      config.adminIds.push(targetUid);
      saveConfigToFile(config);
      adminSessions.delete(sessionKey);
      await reply(`✅ Đã cấp quyền Admin thành công cho ${nameTxt}!\n👑 Tổng số Admin hiện tại: ${config.adminIds.length} người.`);
      await notifyAdminChange({
        api,
        config,
        action: 'add',
        targetUid,
        targetName: name,
        actorUid: senderIdStr,
        actorName: event.senderName || '',
        isGroup,
        threadId: targetId,
      });
      return true;
    }

    // =========================================================================
    // 3. THỰC HIỆN XÓA ADMIN (admin-del)
    // =========================================================================
    if (session.mode === 'admin-del') {
      session.updatedAt = Date.now();
      const admins = config.adminIds || [];
      let delUid = null;
      let delName = '';

      // Kiểm tra nếu nhập theo STT (1, 2, 3...)
      if (/^\d{1,3}$/.test(input)) {
        const idx = parseInt(input, 10);
        if (idx >= 1 && idx <= admins.length) {
          delUid = String(admins[idx - 1]);
        }
      }

      // Kiểm tra nếu tag hoặc nhập UID
      if (!delUid) {
        const extracted = extractTargetUser(event, [input], input);
        if (extracted.targetUid && admins.map(String).includes(extracted.targetUid)) {
          delUid = extracted.targetUid;
          delName = extracted.targetName;
        }
      }

      if (!delUid || !admins.map(String).includes(delUid)) {
        if (!isQuotingBot) return false;
        await reply('⚠️ Không tìm thấy Admin tương ứng với lựa chọn của bạn. Vui lòng nhập đúng STT hoặc UID (Hoặc reply "0" để hủy).');
        return true;
      }

      // Bảo vệ UID bot
      if (botId && String(delUid) === String(botId)) {
        await reply('❌ Không thể xóa tài khoản của chính bot khỏi danh sách Admin!');
        return true;
      }

      config.adminIds = config.adminIds.filter((id) => String(id) !== String(delUid));
      saveConfigToFile(config);
      adminSessions.delete(sessionKey);
      const name = await resolveUserName(delUid, delName, api);
      const nameTxt = name && !name.startsWith('UID ') ? `${name} (${delUid})` : delUid;
      await reply(`✅ Đã xóa quyền Admin của ${nameTxt} thành công!\n👑 Tổng số Admin còn lại: ${config.adminIds.length} người.`);
      await notifyAdminChange({
        api,
        config,
        action: 'del',
        targetUid: delUid,
        targetName: name,
        actorUid: senderIdStr,
        actorName: event.senderName || '',
        isGroup,
        threadId: targetId,
      });
      return true;
    }

    return false;
  },
};

