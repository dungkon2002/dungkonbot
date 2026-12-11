import { resolveUserName } from '../../core/database.js';
import {
  banUser,
  unbanUser,
  isUserBanned,
  getBannedUsers,
  formatBanTime,
} from '../../core/bans.js';

// Helper trích xuất thông tin người dùng mục tiêu từ quote, tag hoặc args
function extractTargetUser(event, args, subCmd = '') {
  let targetUid = null;
  let targetName = '';
  let reasonArgs = [];

  // 1. Quét Tag (mentions)
  let mentions = event.mentions || event.data?.mentions || [];
  if (typeof mentions === 'string') {
    try { mentions = JSON.parse(mentions); } catch {}
  }
  if (!Array.isArray(mentions) && event.data?.params) {
    try {
      const parsed = JSON.parse(event.data.params);
      if (Array.isArray(parsed.mentions)) mentions = parsed.mentions;
    } catch {}
  }
  if (Array.isArray(mentions) && mentions.length > 0) {
    targetUid = String(mentions[0].uid || mentions[0].id || mentions[0]);
    targetName = mentions[0].dName || mentions[0].name || '';
    // Lý do là các từ còn lại sau khi bỏ subcommand và các từ thuộc tag
    reasonArgs = args.slice(1).filter((w) => !w.startsWith('@'));
  }

  // 2. Quét Reply (Quote) tin nhắn
  const quote = event.quote || event.data?.quote;
  if (!targetUid && quote) {
    targetUid = String(quote.ownerId || quote.fromU || quote.uidFrom || quote.raw?.uidFrom || '');
    targetName = quote.dName || quote.fromD || quote.displayName || quote.ownerName || quote.raw?.dName || '';
    // Khi reply, toàn bộ args từ index 1 trở đi là lý do
    reasonArgs = args.slice(1);
  }

  // 3. Quét args tìm UID dạng số
  if (!targetUid && Array.isArray(args)) {
    for (let i = 1; i < args.length; i++) {
      const clean = String(args[i]).trim();
      if (/^\d{8,22}$/.test(clean)) {
        targetUid = clean;
        reasonArgs = args.slice(i + 1);
        break;
      }
    }
  }

  const reason = reasonArgs.join(' ').trim() || 'Vi phạm quy định sử dụng bot';
  return { targetUid, targetName, reason };
}

export default {
  name: 'user',
  aliases: ['usr', 'nguoidung', 'member'],
  category: 'Quản trị',
  description: 'Quản lý cấm (ban) và gỡ cấm (unban) người dùng sử dụng bot bằng cách Reply, @Tag hoặc nhập UID',
  usage: '!user [ban <reply/@tag/UID> [lý do] | unban <reply/@tag/UID> | list | info <reply/@tag/UID>]',
  cooldownMs: 1500,
  hasPermssion: 4,
  adminOnly: true,

  async execute({ api, reply, event, args, config, senderId, targetId }) {
    const subCmd = (args[0] || '').toLowerCase().trim();
    const prefix = config.prefix || '!';
    const botId = api?.getOwnId ? String(api.getOwnId()) : null;
    const adminUid = String(senderId || event.senderId);
    const adminName = await resolveUserName(adminUid, event.senderName || 'Admin', api);

    // ──────────────────────────────────────────────
    // 0. XEM DANH SÁCH BỊ CẤM (!user list / banlist)
    // ──────────────────────────────────────────────
    if (subCmd === 'list' || subCmd === 'banlist') {
      const bannedList = getBannedUsers();
      if (!bannedList || bannedList.length === 0) {
        await reply(
          `📋 [DANH SÁCH NGƯỜI DÙNG BỊ CẤM]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `🎉 Hiện tại không có người dùng nào đang bị cấm sử dụng bot.`
        );
        return;
      }

      let listStr = '';
      for (let i = 0; i < bannedList.length; i++) {
        const u = bannedList[i];
        const timeStr = formatBanTime(u.bannedAt);
        listStr += `  ${i + 1}. ${u.name} (${u.userId})\n` +
                   `     • Lý do: ${u.reason}\n` +
                   `     • Cấm bởi: ${u.bannedByName || u.bannedBy} (${timeStr})\n`;
      }

      await reply(
        `⛔ [DANH SÁCH NGƯỜI DÙNG BỊ CẤM (${bannedList.length} người)]\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `${listStr}\n` +
        `💡 Gõ "${prefix}user unban <UID>" để gỡ cấm cho người dùng tương ứng.`
      );
      return;
    }

    // ──────────────────────────────────────────────
    // 1. CẤM NGƯỜI DÙNG (!user ban <reply/@tag/UID> [lý do])
    // ──────────────────────────────────────────────
    if (subCmd === 'ban') {
      const { targetUid, targetName, reason } = extractTargetUser(event, args, subCmd);

      if (!targetUid || !/^\d+$/.test(targetUid)) {
        await reply(
          `⚠️ Vui lòng chỉ định người dùng bạn muốn cấm bằng một trong các cách:\n` +
          `• Reply tin nhắn của người cần cấm rồi gõ: ${prefix}user ban [lý do]\n` +
          `• Tag trực tiếp: ${prefix}user ban @Tên [lý do]\n` +
          `• Nhập UID: ${prefix}user ban 1234567890123456789 [lý do]`
        );
        return;
      }

      // Không cho phép cấm chính tài khoản bot
      if (botId && String(targetUid) === botId) {
        await reply('❌ Không thể cấm tài khoản của chính bot!');
        return;
      }

      // Không cho phép cấm Admin Bot
      const adminIds = (config.adminIds || []).map(String);
      if (adminIds.includes(String(targetUid))) {
        await reply('❌ Không thể cấm Admin của Bot!');
        return;
      }

      // Kiểm tra xem đã bị cấm chưa
      const existingBan = isUserBanned(targetUid);
      const resolvedName = await resolveUserName(targetUid, targetName, api);
      const nameTxt = resolvedName && !resolvedName.startsWith('UID ') ? `${resolvedName} (${targetUid})` : targetUid;

      if (existingBan) {
        const timeStr = formatBanTime(existingBan.bannedAt);
        await reply(
          `ℹ️ Người dùng ${nameTxt} đã bị cấm từ trước rồi!\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `📌 Lý do cũ: ${existingBan.reason}\n` +
          `⏰ Thời gian cấm: ${timeStr}\n` +
          `👑 Cấm bởi: ${existingBan.bannedByName || existingBan.bannedBy}`
        );
        return;
      }

      // Tiến hành cấm
      const banInfo = banUser(targetUid, {
        name: resolvedName,
        reason,
        bannedBy: adminUid,
        bannedByName: adminName,
      });

      const banTimeStr = formatBanTime(banInfo.bannedAt);

      await reply(
        `⛔ ĐÃ CẤM NGƯỜI DÙNG THÀNH CÔNG!\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `👤 Người dùng: ${nameTxt}\n` +
        `🆔 UID: ${targetUid}\n` +
        `📌 Lý do cấm: ${reason}\n` +
        `⏰ Thời gian: ${banTimeStr}\n` +
        `👑 Cấm bởi: ${adminName}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `💡 Người dùng này từ bây giờ sẽ không thể sử dụng bất kỳ lệnh nào của bot.`
      );
      return;
    }

    // ──────────────────────────────────────────────
    // 2. GỠ CẤM NGƯỜI DÙNG (!user unban <reply/@tag/UID>)
    // ──────────────────────────────────────────────
    if (subCmd === 'unban' || subCmd === 'open' || subCmd === 'gocam') {
      const { targetUid, targetName } = extractTargetUser(event, args, subCmd);

      if (!targetUid || !/^\d+$/.test(targetUid)) {
        await reply(
          `⚠️ Vui lòng chỉ định người dùng bạn muốn gỡ cấm bằng một trong các cách:\n` +
          `• Reply tin nhắn của người cần gỡ cấm: ${prefix}user unban\n` +
          `• Tag người đó: ${prefix}user unban @Tên\n` +
          `• Nhập UID: ${prefix}user unban 1234567890123456789`
        );
        return;
      }

      const existingBan = isUserBanned(targetUid);
      const resolvedName = await resolveUserName(targetUid, targetName, api);
      const nameTxt = resolvedName && !resolvedName.startsWith('UID ') ? `${resolvedName} (${targetUid})` : targetUid;

      if (!existingBan) {
        await reply(`ℹ️ Người dùng ${nameTxt} hiện không nằm trong danh sách bị cấm.`);
        return;
      }

      unbanUser(targetUid);

      await reply(
        `✅ ĐÃ GỠ CẤM CHO NGƯỜI DÙNG THÀNH CÔNG!\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `👤 Người dùng: ${nameTxt}\n` +
        `🆔 UID: ${targetUid}\n` +
        `👑 Thực hiện bởi: ${adminName}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🎉 Người dùng này hiện đã có thể sử dụng lại bot bình thường.`
      );
      return;
    }

    // ──────────────────────────────────────────────
    // 3. KIỂM TRA THÔNG TIN CẤM (!user info / check <reply/@tag/UID>)
    // ──────────────────────────────────────────────
    if (subCmd === 'info' || subCmd === 'check' || subCmd === 'view') {
      const { targetUid, targetName } = extractTargetUser(event, args, subCmd);
      const checkUid = targetUid || adminUid;
      const banInfo = isUserBanned(checkUid);
      const resolvedName = await resolveUserName(checkUid, targetName, api);
      const nameTxt = resolvedName && !resolvedName.startsWith('UID ') ? `${resolvedName} (${checkUid})` : checkUid;

      if (!banInfo) {
        await reply(
          `👤 [THÔNG TIN TRẠNG THÁI NGƯỜI DÙNG]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `• Tên: ${resolvedName}\n` +
          `• UID: ${checkUid}\n` +
          `• Trạng thái: HOẠT ĐỘNG BÌNH THƯỜNG 🟢\n` +
          `• Bot: Cho phép sử dụng mọi lệnh theo quyền hạn.`
        );
        return;
      }

      const timeStr = formatBanTime(banInfo.bannedAt);
      await reply(
        `⛔ [THÔNG TIN TRẠNG THÁI NGƯỜI DÙNG]\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• Tên: ${resolvedName}\n` +
        `• UID: ${checkUid}\n` +
        `• Trạng thái: ĐANG BỊ CẤM BOT 🔴\n` +
        `• Lý do: ${banInfo.reason}\n` +
        `• Thời gian cấm: ${timeStr}\n` +
        `• Cấm bởi: ${banInfo.bannedByName || banInfo.bannedBy}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `💡 Gõ "${prefix}user unban ${checkUid}" để mở lại quyền sử dụng.`
      );
      return;
    }

    // ──────────────────────────────────────────────
    // 4. MENU HƯỚNG DẪN MẶC ĐỊNH (!user)
    // ──────────────────────────────────────────────
    const bannedCount = getBannedUsers().length;

    await reply(
      `👤 [QUẢN LÝ CẤM NGƯỜI DÙNG - USER BAN]\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `📌 Tổng số người dùng đang bị cấm: ${bannedCount} người\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👉 CÁC CÚ PHÁP SỬ DỤNG:\n` +
      `• ${prefix}user ban <reply / @tag / UID> [lý do] : Cấm người dùng dùng bot\n` +
      `• ${prefix}user unban <reply / @tag / UID> : Gỡ cấm cho người dùng\n` +
      `• ${prefix}user list : Xem danh sách tất cả người dùng bị cấm\n` +
      `• ${prefix}user info [reply / @tag / UID] : Kiểm tra tình trạng cấm\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💡 Ví dụ:\n` +
      `  ${prefix}user ban @Tên Spam tin nhắn bot\n` +
      `  ${prefix}user ban 7579754125551410699 Phá hoại bot\n` +
      `  ${prefix}user unban 7579754125551410699`
    );
  },
};

