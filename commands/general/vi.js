import { getUserCoins, getUserWealthRank, resolveUserName } from '../../core/database.js';

export default {
  name: 'vi',
  aliases: ['ví', 'wallet', 'sodu', 'bal', 'balance'],
  category: 'Kinh tế',
  description: 'Kiểm tra số dư coins trong ví của bạn hoặc người dùng khác.',
  usage: '!vi [me | @tag | reply | UID]',
  cooldownMs: 1500,
  hasPermssion: 0,

  async execute({ reply, args, senderId, event, api }) {
    let targetUid = null;
    let targetName = '';

    // 1. Kiểm tra reply tin nhắn
    const quote = event.quote || event.data?.quote;
    if (quote?.ownerId || quote?.fromU || quote?.raw?.uidFrom) {
      targetUid = String(quote.ownerId || quote.fromU || quote.raw?.uidFrom);
      targetName = quote.raw?.dName || quote.raw?.displayName || '';
    }

    // 2. Kiểm tra tag người dùng
    const mentions = event.mentions || event.data?.mentions || [];
    if (!targetUid && Array.isArray(mentions) && mentions.length > 0) {
      targetUid = String(mentions[0].uid || mentions[0].id || mentions[0]);
      targetName = mentions[0].dName || mentions[0].name || '';
    }

    // 3. Kiểm tra truyền UID trực tiếp
    if (!targetUid && args[0] && /^\d{10,}$/.test(args[0])) {
      targetUid = args[0];
      targetName = `UID ${targetUid}`;
    }

    // 4. Mặc định là bản thân
    if (!targetUid || (args[0] && args[0].toLowerCase() === 'me')) {
      targetUid = String(senderId);
      targetName = event.senderName || 'Bạn';
    }

    targetName = await resolveUserName(targetUid, targetName, api);
    const coins = await getUserCoins(targetUid);
    const wealth = await getUserWealthRank(targetUid);

    // Xếp hạng danh hiệu dựa trên số tiền
    let title = 'Dân Thường';
    if (coins >= 10_000_000) title = 'Tỷ Phú Zalo 👑';
    else if (coins >= 1_000_000) title = 'Triệu Phú / Đại Gia 💎';
    else if (coins >= 500_000) title = 'Đại Gia Phố Núi 💰';
    else if (coins >= 100_000) title = 'Thương Nhân Giàu Có 🪙';
    else if (coins >= 20_000) title = 'Người Có Của Ăn Của Để ✨';
    else if (coins >= 5_000) title = 'Lao Động Chăm Chỉ 🔨';
    else if (coins === 0) title = 'Nghèo Rớt Mồng Tơi 🍂';

    const lines = [
      `💳 VÍ TIỀN ZALO (WALLET)`,
      `═════════════════════════`,
      `👤 Chủ tài khoản: ${targetName}`,
      `🆔 ID người dùng: ${targetUid}`,
      `🪙 Số dư hiện có: ${coins.toLocaleString('vi-VN')} coins`,
      `🏆 Danh hiệu: ${title}`,
      `📊 Xếp hạng đại gia: #${wealth.rank} / ${wealth.totalUsers} người chơi`,
      `═════════════════════════`,
      `💡 Mẹo kiếm thêm coins:`,
      `• Chơi Tài Xỉu: !tx [tài/xỉu] <tiền> (VD: !tx tài 5000)`,
      `• Tương tác gửi tin nhắn thường xuyên trong nhóm!`,
    ];

    await reply(lines.join('\n'));
  },
};

