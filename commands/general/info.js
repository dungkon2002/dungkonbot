export default {
  name: 'info',
  aliases: ['profile', 'me', 'thongtin'],
  category: 'Chung',
  description: 'Xem thông tin tài khoản Zalo của bạn hoặc một UID bất kỳ.',
  usage: '!info [@tag / reply / UID]',
  cooldownMs: 3000,
  hasPermssion: 0,

  async execute({ api, reply, sendPhoto, event, args, config, isGroup, targetId }) {
    let targetUserId = null;

    // 1. Nếu có quote tin nhắn của người khác
    const quote = event.quote;
    if (quote?.ownerId || quote?.fromU) {
      targetUserId = String(quote.ownerId || quote.fromU);
    }

    // 2. Nếu có truyền tham số UID
    if (!targetUserId && args.length > 0 && /^\d+$/.test(args[0])) {
      targetUserId = args[0];
    }

    // 3. Mặc định là chính người gửi tin nhắn
    if (!targetUserId) {
      targetUserId = String(event.senderId || api.getOwnId());
    }

    try {
      const res = await api.getProfile(targetUserId);
      const data = res?.data;

      if (!data) {
        await reply(`⚠️ Không tìm thấy thông tin cho tài khoản có ID: ${targetUserId}`);
        return;
      }

      const genderVal = data.gender ?? data.ged;
      const genderStr = genderVal === 0 || String(genderVal).toLowerCase() === 'male'
        ? 'Nam'
        : genderVal === 1 || String(genderVal).toLowerCase() === 'female'
        ? 'Nữ'
        : 'Không công khai';

      const displayName = data.dpn || data.displayName || data.zaloName || (targetUserId === String(event.senderId) ? event.senderName : '') || 'Chưa cập nhật';
      const birthday = data.sdob || data.dob || 'Không công khai';

      const lines = [
        `👤 THÔNG TIN TÀI KHOẢN ZALO`,
        `═════════════════════════`,
        `• Tên hiển thị: ${displayName}`,
        `• UID: ${data.uid || targetUserId}`,
        `• Giới tính: ${genderStr}`,
        `• Ngày sinh: ${birthday}`,
      ];

      if (data.phone || data.phoneNumber) {
        lines.push(`• Số điện thoại: ${data.phone || data.phoneNumber}`);
      }

      if (data.stt || data.status) {
        const bio = String(data.stt || data.status).trim().replace(/\n+/g, ' ');
        if (bio && bio !== 'Không có') {
          lines.push(`• Trạng thái / Tiểu sử: ${bio}`);
        }
      }

      // 1. Gửi thông tin văn bản
      await reply(lines.join('\n'));

      // 2. Gửi ảnh đại diện (avatar) nếu có
      const avatarUrl = data.avt || data.avatar;
      if (avatarUrl && typeof avatarUrl === 'string' && /^https?:\/\//i.test(avatarUrl)) {
        try {
          await sendPhoto(avatarUrl, {
            caption: `📸 Ảnh đại diện của ${displayName}`,
          });
        } catch (photoErr) {
          console.warn('[info] Không thể gửi ảnh trực tiếp, gửi kèm link:', photoErr.message);
          await reply(`📸 Link ảnh đại diện:\n${avatarUrl}`);
        }
      }
    } catch (err) {
      console.error('[info] Lỗi lấy thông tin:', err);
      await reply(`⚠️ Không thể lấy thông tin chi tiết: ${err.message}\n• ID của bạn: ${targetUserId}`);
    }
  },
};
