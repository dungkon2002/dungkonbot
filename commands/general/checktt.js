import { getUserInteraction, getGroupInteractionTop, getVNDate } from '../../core/database.js';

export default {
  name: 'checktt',
  aliases: ['tuongtac', 'tt', 'check'],
  category: 'Chung',
  description: 'Kiểm tra tương tác tin nhắn của bạn hoặc bảng xếp hạng tương tác của nhóm (Ngày, Tuần, Tháng, Năm, Toàn bộ).',
  usage: '!checktt [day | week | month | year | all] [all]',
  cooldownMs: 2500,
  hasPermssion: 0,

  async execute({ reply, isGroup, targetId, senderId, event, args }) {
    if (!isGroup) {
      await reply('⚠️ Lệnh checktt chỉ khả dụng trong nhóm chat (Group)!');
      return;
    }

    const groupId = String(targetId);
    const userId = String(senderId);
    const userName = event.senderName || `UID ${userId}`;

    const argStr = args.map((a) => a.toLowerCase()).join(' ');
    const isAll = argStr.includes('all') || args.includes('all');

    // Xác định kỳ thống kê (period)
    let period = 'all';
    let periodLabel = 'Toàn bộ thời gian';

    if (argStr.includes('day') || argStr.includes('ngay') || argStr.includes('hôm nay') || argStr.includes('homnay')) {
      period = 'day';
      periodLabel = 'Hôm nay';
    } else if (argStr.includes('week') || argStr.includes('tuan') || argStr.includes('tuần')) {
      period = 'week';
      periodLabel = 'Tuần này';
    } else if (argStr.includes('month') || argStr.includes('thang') || argStr.includes('tháng')) {
      period = 'month';
      periodLabel = 'Tháng này';
    } else if (argStr.includes('year') || argStr.includes('nam') || argStr.includes('năm')) {
      period = 'year';
      periodLabel = 'Năm nay';
    }

    // ──────────────────────────────────────────────
    // 1. NẾU CÓ CHỮ "ALL" -> XUẤT BẢNG XẾP HẠNG TOÀN NHÓM
    // ──────────────────────────────────────────────
    if (isAll) {
      const topList = await getGroupInteractionTop(groupId, period, 20);

      if (!topList || topList.length === 0) {
        await reply(`📊 Chưa có dữ liệu tương tác nào trong [${periodLabel}] của nhóm.`);
        return;
      }

      const medalIcons = ['🥇', '🥈', '🥉'];
      const lines = [
        `🏆 BẢNG XẾP HẠNG TƯƠNG TÁC [${periodLabel.toUpperCase()}]`,
        `═════════════════════════`,
      ];

      for (let i = 0; i < topList.length; i++) {
        const item = topList[i];
        const icon = medalIcons[i] || `${i + 1}.`;
        lines.push(`${icon} ${item.userName}: ${item.count.toLocaleString('vi-VN')} tin nhắn`);
      }

      lines.push(
        `═════════════════════════`,
        `💬 Tổng cộng có ${topList.length} thành viên tích cực nhất trong kỳ này!`
      );

      await reply(lines.join('\n'));
      return;
    }

    // ──────────────────────────────────────────────
    // 2. NẾU KHÔNG CÓ "ALL" -> XUẤT THỐNG KÊ CỦA CHÍNH NGƯỜI DÙNG
    // ──────────────────────────────────────────────
    const stats = await getUserInteraction(groupId, userId, period);

    // Nếu hỏi cụ thể ngày / tuần / tháng / năm
    if (period !== 'all') {
      const lines = [
        `📊 TƯƠNG TÁC CỦA BẠN [${periodLabel.toUpperCase()}]`,
        `═════════════════════════`,
        `👤 Người dùng: ${userName}`,
        `💬 Số tin nhắn: ${stats.count.toLocaleString('vi-VN')} tin`,
        `🏅 Thứ hạng: #${stats.rank} / ${stats.totalMembers} thành viên hoạt động`,
        `═════════════════════════`,
        `💡 Gõ "!checktt ${period} all" để xem bảng xếp hạng cả nhóm!`,
      ];
      await reply(lines.join('\n'));
      return;
    }

    // Mặc định (!checktt không có tham số): Tổng hợp toàn diện
    const lines = [
      `📊 THỐNG KÊ TƯƠNG TÁC CỦA BẠN`,
      `═════════════════════════`,
      `👤 Tên: ${userName}`,
      `🆔 UID: ${userId}`,
      `🏅 Xếp hạng tổng: #${stats.rank} / ${stats.totalMembers} thành viên`,
      `─────────────────────────`,
      `📅 Hôm nay:    ${stats.dayCount.toLocaleString('vi-VN')} tin nhắn`,
      `🗓️ Tuần này:   ${stats.weekCount.toLocaleString('vi-VN')} tin nhắn`,
      `📆 Tháng này:  ${stats.monthCount.toLocaleString('vi-VN')} tin nhắn`,
      `📈 Tổng cộng:  ${stats.allCount.toLocaleString('vi-VN')} tin nhắn`,
      `═════════════════════════`,
      `💡 Mẹo: Dùng !checktt all để xem BXH cả nhóm (hoặc !checktt day/week/month all)`,
    ];

    await reply(lines.join('\n'));
  },
};

