import { resolveUserName } from '../../core/database.js';
import {
  banThread,
  unbanThread,
  isThreadBanned,
  getBannedThreads,
  formatBanTime,
} from '../../core/bans.js';

// Helper trích xuất ID nhóm và lý do từ args
function extractThreadTarget(event, args, isGroup, currentThreadId) {
  let targetThreadId = null;
  let reasonArgs = [];

  // args[0] là subCmd ('ban', 'unban', v.v.)
  const possibleId = (args[1] || '').trim();

  // 1. Nếu có nhập ID dãy số ở vị trí args[1]
  if (/^\d{8,25}$/.test(possibleId)) {
    targetThreadId = possibleId;
    reasonArgs = args.slice(2);
  } else {
    // 2. Không nhập ID: Nếu đang ở trong nhóm -> lấy luôn ID nhóm hiện tại
    if (isGroup && currentThreadId) {
      targetThreadId = String(currentThreadId);
      reasonArgs = args.slice(1);
    }
  }

  const reason = reasonArgs.join(' ').trim() || 'Nhóm vi phạm điều khoản sử dụng bot';
  return { targetThreadId, reason };
}

// Helper lấy tên nhóm
async function resolveGroupName(api, threadId, fallback = '') {
  if (!threadId) return fallback || 'Nhóm không xác định';
  const tid = String(threadId);
  try {
    if (typeof api?.getGroupInfo === 'function') {
      const res = await api.getGroupInfo(tid);
      const name = res?.gridInfoMap?.[tid]?.name
        || res?.data?.gridInfoMap?.[tid]?.name
        || res?.data?.name
        || res?.name;
      if (name) return name;
    }
  } catch {}
  return fallback || `Nhóm ${tid}`;
}

export default {
  name: 'thread',
  aliases: ['nhom', 'boxchat', 'group'],
  category: 'Quản trị',
  description: 'Quản lý cấm (ban) và gỡ cấm (unban) nhóm chat sử dụng bot',
  usage: '!thread [ban [ID nhóm] [lý do] | unban [ID nhóm] | list | info [ID nhóm]]',
  cooldownMs: 1500,
  hasPermssion: 4,
  adminOnly: true,

  async execute({ api, reply, event, args, config, senderId, targetId, isGroup }) {
    const subCmd = (args[0] || '').toLowerCase().trim();
    const prefix = config.prefix || '!';
    const adminUid = String(senderId || event.senderId);
    const adminName = await resolveUserName(adminUid, event.senderName || 'Admin', api);
    const currentThreadId = String(targetId || event.groupId || event.conversationId || '');

    // ──────────────────────────────────────────────
    // 0. XEM DANH SÁCH NHÓM BỊ CẤM (!thread list / banlist)
    // ──────────────────────────────────────────────
    if (subCmd === 'list' || subCmd === 'banlist') {
      const bannedList = getBannedThreads();
      if (!bannedList || bannedList.length === 0) {
        await reply(
          `📋 [DANH SÁCH NHÓM BỊ CẤM]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `🎉 Hiện tại không có nhóm nào đang bị cấm sử dụng bot.`
        );
        return;
      }

      let listStr = '';
      for (let i = 0; i < bannedList.length; i++) {
        const t = bannedList[i];
        const timeStr = formatBanTime(t.bannedAt);
        listStr += `  ${i + 1}. ${t.name} (ID: ${t.threadId})\n` +
                   `     • Lý do: ${t.reason}\n` +
                   `     • Cấm bởi: ${t.bannedByName || t.bannedBy} (${timeStr})\n`;
      }

      await reply(
        `⛔ [DANH SÁCH NHÓM BỊ CẤM (${bannedList.length} nhóm)]\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `${listStr}\n` +
        `💡 Gõ "${prefix}thread unban <ID nhóm>" để gỡ cấm cho nhóm tương ứng.`
      );
      return;
    }

    // ──────────────────────────────────────────────
    // 1. CẤM NHÓM DÙNG BOT (!thread ban [ID nhóm] [lý do])
    // ──────────────────────────────────────────────
    if (subCmd === 'ban') {
      const { targetThreadId, reason } = extractThreadTarget(event, args, isGroup, currentThreadId);

      if (!targetThreadId) {
        await reply(
          `⚠️ Không xác định được nhóm cần cấm!\n` +
          `• Nếu gõ trong nhóm: Chỉ cần gõ "${prefix}thread ban [lý do]"\n` +
          `• Nếu nhắn riêng hoặc muốn cấm nhóm khác: Gõ "${prefix}thread ban <ID nhóm> [lý do]"`
        );
        return;
      }

      const existingBan = isThreadBanned(targetThreadId);
      const groupName = await resolveGroupName(api, targetThreadId, event.groupName);

      if (existingBan) {
        const timeStr = formatBanTime(existingBan.bannedAt);
        await reply(
          `ℹ️ Nhóm "${existingBan.name || groupName}" (ID: ${targetThreadId}) đã bị cấm từ trước rồi!\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `📌 Lý do cũ: ${existingBan.reason}\n` +
          `⏰ Thời gian cấm: ${timeStr}\n` +
          `👑 Cấm bởi: ${existingBan.bannedByName || existingBan.bannedBy}`
        );
        return;
      }

      // Thực hiện cấm
      const banInfo = banThread(targetThreadId, {
        name: groupName,
        reason,
        bannedBy: adminUid,
        bannedByName: adminName,
      });

      const banTimeStr = formatBanTime(banInfo.bannedAt);

      await reply(
        `⛔ ĐÃ CẤM NHÓM SỬ DỤNG BOT THÀNH CÔNG!\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🏷️ Tên nhóm: ${groupName}\n` +
        `🆔 ID nhóm: ${targetThreadId}\n` +
        `📌 Lý do cấm: ${reason}\n` +
        `⏰ Thời gian: ${banTimeStr}\n` +
        `👑 Cấm bởi: ${adminName}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `💡 Toàn bộ thành viên trong nhóm này từ bây giờ sẽ không thể sử dụng bot.`
      );
      return;
    }

    // ──────────────────────────────────────────────
    // 2. GỠ CẤM NHÓM DÙNG BOT (!thread unban [ID nhóm])
    // ──────────────────────────────────────────────
    if (subCmd === 'unban' || subCmd === 'open' || subCmd === 'gocam') {
      const { targetThreadId } = extractThreadTarget(event, args, isGroup, currentThreadId);

      if (!targetThreadId) {
        await reply(
          `⚠️ Không xác định được nhóm cần gỡ cấm!\n` +
          `• Nếu gõ trong nhóm: Chỉ cần gõ "${prefix}thread unban"\n` +
          `• Nếu nhắn riêng hoặc muốn gỡ nhóm khác: Gõ "${prefix}thread unban <ID nhóm>"`
        );
        return;
      }

      const existingBan = isThreadBanned(targetThreadId);
      const groupName = existingBan?.name || (await resolveGroupName(api, targetThreadId, event.groupName));

      if (!existingBan) {
        await reply(`ℹ️ Nhóm "${groupName}" (ID: ${targetThreadId}) hiện không nằm trong danh sách bị cấm.`);
        return;
      }

      unbanThread(targetThreadId);

      await reply(
        `✅ ĐÃ GỠ CẤM CHO NHÓM THÀNH CÔNG!\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🏷️ Tên nhóm: ${groupName}\n` +
        `🆔 ID nhóm: ${targetThreadId}\n` +
        `👑 Thực hiện bởi: ${adminName}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🎉 Toàn bộ thành viên trong nhóm hiện đã có thể sử dụng lại bot bình thường!`
      );
      return;
    }

    // ──────────────────────────────────────────────
    // 3. KIỂM TRA THÔNG TIN CẤM CỦA NHÓM (!thread info / check [ID nhóm])
    // ──────────────────────────────────────────────
    if (subCmd === 'info' || subCmd === 'check' || subCmd === 'view') {
      const { targetThreadId } = extractThreadTarget(event, args, isGroup, currentThreadId);

      if (!targetThreadId) {
        await reply(
          `⚠️ Vui lòng gõ trong nhóm hoặc cung cấp ID nhóm: ${prefix}thread info <ID nhóm>`
        );
        return;
      }

      const banInfo = isThreadBanned(targetThreadId);
      const groupName = await resolveGroupName(api, targetThreadId, event.groupName);

      if (!banInfo) {
        await reply(
          `🏢 [THÔNG TIN TRẠNG THÁI NHÓM]\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `• Tên nhóm: ${groupName}\n` +
          `• ID nhóm: ${targetThreadId}\n` +
          `• Trạng thái: HOẠT ĐỘNG BÌNH THƯỜNG 🟢\n` +
          `• Bot: Cho phép mọi thành viên sử dụng bot.`
        );
        return;
      }

      const timeStr = formatBanTime(banInfo.bannedAt);
      await reply(
        `⛔ [THÔNG TIN TRẠNG THÁI NHÓM]\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• Tên nhóm: ${groupName}\n` +
        `• ID nhóm: ${targetThreadId}\n` +
        `• Trạng thái: ĐANG BỊ CẤM BOT 🔴\n` +
        `• Lý do: ${banInfo.reason}\n` +
        `• Thời gian cấm: ${timeStr}\n` +
        `• Cấm bởi: ${banInfo.bannedByName || banInfo.bannedBy}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `💡 Gõ "${prefix}thread unban ${targetThreadId}" để mở lại quyền cho nhóm.`
      );
      return;
    }

    // ──────────────────────────────────────────────
    // 4. MENU HƯỚNG DẪN MẶC ĐỊNH (!thread)
    // ──────────────────────────────────────────────
    const bannedCount = getBannedThreads().length;

    await reply(
      `🏢 [QUẢN LÝ CẤM NHÓM CHAT - THREAD BAN]\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `📌 Tổng số nhóm đang bị cấm: ${bannedCount} nhóm\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👉 CÁC CÚ PHÁP SỬ DỤNG:\n` +
      `• ${prefix}thread ban [lý do] : Cấm nhóm hiện tại sử dụng bot\n` +
      `• ${prefix}thread ban <ID nhóm> [lý do] : Cấm nhóm có ID tương ứng\n` +
      `• ${prefix}thread unban [ID nhóm] : Gỡ cấm cho nhóm hiện tại hoặc theo ID\n` +
      `• ${prefix}thread list : Xem danh sách tất cả các nhóm bị cấm\n` +
      `• ${prefix}thread info [ID nhóm] : Kiểm tra tình trạng cấm của nhóm\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💡 Ví dụ:\n` +
      `  ${prefix}thread ban Nhóm spam bot liên tục\n` +
      `  ${prefix}thread ban 987654321098765432 Vi phạm điều khoản\n` +
      `  ${prefix}thread unban 987654321098765432`
    );
  },
};

