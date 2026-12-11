// Lưu trữ lịch sử tin nhắn bot đã gửi theo từng thread
export const botMessageHistory = new Map();

export function recordBotMessage(targetId, msgId, cliMsgId) {
  if (!targetId || !msgId) return;
  const tid = String(targetId);
  const list = botMessageHistory.get(tid) || [];
  list.push({
    msgId: String(msgId),
    cliMsgId: cliMsgId ? String(cliMsgId) : '',
    time: Date.now(),
  });
  if (list.length > 50) list.shift();
  botMessageHistory.set(tid, list);
}

export function popBotMessage(targetId) {
  const tid = String(targetId);
  const list = botMessageHistory.get(tid);
  if (!list || list.length === 0) return null;
  return list.pop();
}

export default {
  name: 'go',
  aliases: ['gỡ', 'unsend', 'del', 'delete', 'thuhoi'],
  category: 'Chung',
  description: 'Gỡ (thu hồi) tin nhắn của Bot (Reply tin nhắn hoặc gõ !go để gỡ tin gần nhất).',
  usage: '!go [reply tin nhắn cần gỡ]',
  cooldownMs: 1500,
  hasPermssion: 0,

  async execute({ api, reply, event, isGroup, isDirect, targetId, senderId, config }) {
    const threadType = isDirect ? 0 : 1;
    const ownId = api.getOwnId() ? String(api.getOwnId()) : null;

    // 1. Kiểm tra nếu người dùng Reply (trích dẫn) một tin nhắn cụ thể
    const quote = event.quote || event.data?.quote;
    const quotedMsgId = quote?.globalMsgId || quote?.msgId || quote?.raw?.globalMsgId || quote?.raw?.msgId;
    const quotedCliMsgId = quote?.cliMsgId || quote?.raw?.cliMsgId;
    const quotedOwnerId = String(quote?.ownerId || quote?.fromU || quote?.raw?.ownerId || quote?.raw?.uidFrom || '');

    if (quotedMsgId) {
      // A. Nếu tin nhắn được trích dẫn là của Bot
      if (!quotedOwnerId || (ownId && quotedOwnerId === ownId)) {
        try {
          const res = await api.undoMessage(
            { msgId: quotedMsgId, cliMsgId: quotedCliMsgId, globalMsgId: quotedMsgId },
            String(targetId),
            threadType
          );
          if (res?.error) {
            await reply(`⚠️ Không thể gỡ tin nhắn: ${res.error.message || 'Lỗi không xác định'}`);
          }
        } catch (err) {
          await reply(`❌ Gỡ tin nhắn thất bại: ${err.message}`);
        }
        return;
      }

      // B. Nếu tin nhắn được trích dẫn là của thành viên khác trong nhóm
      const botAdmins = (config.adminIds || []).map(String);
      const isBotAdmin = botAdmins.includes(String(senderId));

      let isGroupAdmin = false;
      if (isGroup) {
        try {
          const gInfo = await api.getGroupInfo(targetId);
          const info = gInfo?.gridInfoMap?.[targetId] || gInfo?.data?.gridInfoMap?.[targetId] || gInfo?.data || gInfo;
          if (info) {
            const creatorId = String(info.creatorId || '');
            const adminIds = Array.isArray(info.adminIds) ? info.adminIds.map(String) : [];
            isGroupAdmin = String(senderId) === creatorId || adminIds.includes(String(senderId));
          }
        } catch {}
      }

      if (!isBotAdmin && !isGroupAdmin) {
        await reply('⛔ Bạn không có quyền gỡ tin nhắn của người khác (Chỉ Trưởng/Phó nhóm hoặc Admin bot).');
        return;
      }

      // Thử dùng deleteMessage (xóa ở cả 2 phía)
      try {
        if (typeof api.deleteMessage === 'function') {
          await api.deleteMessage(
            {
              msgId: quotedMsgId,
              cliMsgId: quotedCliMsgId,
              globalMsgId: quotedMsgId,
              ownerId: quotedOwnerId,
              uidFrom: quotedOwnerId,
            },
            String(targetId),
            threadType,
            false // onlyMe = false (xóa cho cả 2 phía)
          );
          return;
        }
      } catch (delErr) {
        // Dự phòng qua undoMessage
        try {
          await api.undoMessage(
            { msgId: quotedMsgId, cliMsgId: quotedCliMsgId, globalMsgId: quotedMsgId },
            String(targetId),
            threadType
          );
          return;
        } catch {}
        await reply('⚠️ Không thể gỡ tin nhắn của thành viên này. Bot cần được cấp quyền Quản trị viên nhóm.');
      }
      return;
    }

    // 2. Nếu không trích dẫn tin nhắn nào -> Tự động gỡ tin nhắn gần nhất do Bot gửi
    const lastMsg = popBotMessage(targetId);
    if (lastMsg && lastMsg.msgId) {
      try {
        const res = await api.undoMessage(
          { msgId: lastMsg.msgId, cliMsgId: lastMsg.cliMsgId, globalMsgId: lastMsg.msgId },
          String(targetId),
          threadType
        );
        if (res?.error) {
          await reply(`⚠️ Không thể gỡ tin nhắn gần nhất: ${res.error.message || 'Lỗi không xác định'}`);
        }
      } catch (err) {
        await reply(`❌ Gỡ tin nhắn thất bại: ${err.message}`);
      }
      return;
    }

    await reply('💡 Hướng dẫn dùng lệnh gỡ tin nhắn:\n• Cách 1: Reply (trích dẫn) tin nhắn của Bot cần gỡ và gõ: !go (hoặc !gỡ)\n• Cách 2: Gõ trực tiếp !go ngay sau khi bot gửi để thu hồi tin nhắn gần nhất.');
  },
};

