export default {
  name: 'box',
  aliases: ['group', 'nhom', 'boxinfo'],
  category: 'Chung',
  description: 'Xem thông tin chi tiết nhóm hoặc lấy ảnh đại diện của nhóm.',
  usage: '!box [info | img]',
  cooldownMs: 3000,
  hasPermssion: 0,

  async execute({ api, reply, sendPhoto, event, args, isGroup, targetId }) {
    if (!isGroup) {
      await reply('⚠️ Lệnh này chỉ khả dụng khi dùng trong nhóm chat (Group)!');
      return;
    }

    const groupId = String(targetId || event.groupId || event.conversationId);
    const subCmd = (args[0] || 'info').toLowerCase();

    try {
      // 1. Lấy dữ liệu chi tiết của nhóm từ Zalo
      let groupInfo = null;
      if (typeof api.getGroupInfo === 'function') {
        const res = await api.getGroupInfo(groupId);
        groupInfo = res?.gridInfoMap?.[groupId] || res?.data?.gridInfoMap?.[groupId] || res?.data || res;
      }

      if (!groupInfo || !groupInfo.groupId) {
        await reply('❌ Không thể truy xuất thông tin của nhóm này. Vui lòng thử lại sau.');
        return;
      }

      const groupName = groupInfo.name || 'Không có tên';
      const avatarUrl = groupInfo.fullAvt || groupInfo.avt || '';
      const totalMembers = groupInfo.totalMember || groupInfo.memVerList?.length || 0;
      const maxMembers = groupInfo.maxMember || 1000;
      const creatorId = String(groupInfo.creatorId || '');
      const adminIds = Array.isArray(groupInfo.adminIds) ? groupInfo.adminIds.map(String) : [];

      // Helper lấy tên hiển thị của người dùng qua UID
      const getName = async (uid) => {
        if (!uid) return 'Chưa cập nhật';
        try {
          const p = await api.getProfile(uid);
          if (p?.data?.displayName || p?.data?.dpn) {
            return p.data.displayName || p.data.dpn;
          }
        } catch {}
        return `UID ${uid}`;
      };

      // ───────────────────────────────────────────────
      // TRƯỜNG HỢP 1: Lấy ảnh nhóm (!box img / !box avt)
      // ───────────────────────────────────────────────
      if (['img', 'image', 'avt', 'avatar', 'pic', 'photo'].includes(subCmd)) {
        if (!avatarUrl) {
          await reply(`⚠️ Nhóm "${groupName}" hiện chưa cài đặt ảnh đại diện riêng (đang dùng ảnh mặc định của Zalo).`);
          return;
        }

        try {
          await sendPhoto(avatarUrl, {
            caption: `🖼️ Ảnh đại diện của nhóm: "${groupName}"\n🆔 ID: ${groupId}`,
          });
        } catch (sendErr) {
          await reply(`🖼️ Ảnh đại diện nhóm "${groupName}":\n🔗 Link ảnh: ${avatarUrl}`);
        }
        return;
      }

      // ───────────────────────────────────────────────
      // TRƯỜNG HỢP 2: Lấy thông tin nhóm (!box info hoặc !box)
      // ───────────────────────────────────────────────
      const creatorName = creatorId ? await getName(creatorId) : 'Không rõ';
      const adminList = await Promise.all(
        adminIds.map(async (uid, idx) => {
          const name = await getName(uid);
          return `  ${idx + 1}. ${name} (${uid})`;
        })
      );

      const createdDateStr = groupInfo.createdTime
        ? new Date(Number(groupInfo.createdTime)).toLocaleDateString('vi-VN', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          })
        : 'Không rõ';

      const lines = [
        `👥 THÔNG TIN NHÓM: ${groupName.toUpperCase()}`,
        `═════════════════════════`,
        `🆔 ID nhóm: ${groupId}`,
        `👥 Thành viên: ${totalMembers} / ${maxMembers} người`,
        `📅 Ngày tạo: ${createdDateStr}`,
        '',
        `👑 QUẢN TRỊ VIÊN CHÍNH (Trưởng nhóm):`,
        `• Số lượng: ${creatorId ? '1' : '0'}`,
        creatorId ? `• ${creatorName} (${creatorId})` : '• Không xác định',
        '',
        `🛡️ PHÓ QUẢN TRỊ VIÊN (Phó nhóm):`,
        `• Số lượng: ${adminIds.length}`,
      ];

      if (adminList.length > 0) {
        lines.push(...adminList);
      } else {
        lines.push('• Nhóm hiện chưa có phó quản trị viên.');
      }

      // Thêm các cài đặt nhóm nếu có
      if (groupInfo.setting) {
        const s = groupInfo.setting;
        lines.push(
          '',
          `⚙️ CÀI ĐẶT NHÓM:`,
          `• Phê duyệt thành viên: ${s.joinAppr ? '🔒 Bật' : '🔓 Tắt'}`,
          `• Khóa đổi tên/ảnh: ${s.blockName ? '🔒 Bật' : '🔓 Tắt'}`,
          `• Chỉ QTV được gửi tin: ${s.lockSendMsg ? '🔒 Bật' : '🔓 Tắt'}`
        );
      }

      const infoMessage = lines.join('\n');

      // Gửi kèm ảnh đại diện nhóm nếu có
      if (avatarUrl) {
        try {
          await sendPhoto(avatarUrl, { caption: infoMessage });
          return;
        } catch {
          // Bỏ qua nếu không gửi được ảnh, gửi tin nhắn chữ
        }
      }

      await reply(infoMessage);
    } catch (err) {
      console.error('[box] Lỗi lấy thông tin nhóm:', err);
      await reply(`❌ Có lỗi xảy ra khi lấy thông tin nhóm: ${err.message}`);
    }
  },
};

