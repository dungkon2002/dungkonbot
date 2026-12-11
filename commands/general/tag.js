import { resolveUserName } from '../../core/database.js';

export default {
  name: 'tag',
  aliases: ['tagall', 'all', 'everyone', 'everybody', 'reoten'],
  category: 'Chung',
  description: 'Tag (gọi) tất cả thành viên trong nhóm chat giống @All kèm lời nhắn',
  usage: '!tag [lời nhắn] | !tag members [lời nhắn]',
  cooldownMs: 5000,
  hasPermssion: 1,

  async execute({ api, reply, event, args, config, isGroup, targetId, senderId }) {
    if (!isGroup) {
      await reply('⚠️ Lệnh tag/@All chỉ khả dụng khi sử dụng trong Nhóm chat (Group)!');
      return;
    }

    const threadId = String(targetId || event.groupId || event.conversationId);
    const senderUid = String(senderId || event.senderId);
    const senderName = event.senderName || (await resolveUserName(senderUid, 'Thành viên', api));
    const subCmd = (args[0] || '').toLowerCase().trim();

    // 1. Lấy thông tin nhóm (Tên nhóm & số lượng thành viên)
    let groupName = event.groupName || '';
    let memberCount = 0;
    let memberUids = [];

    try {
      if (typeof api.getGroupInfo === 'function') {
        const res = await api.getGroupInfo(threadId);
        const gInfo = res?.gridInfoMap?.[threadId]
          || res?.data?.gridInfoMap?.[threadId]
          || res?.data
          || res;
        if (gInfo?.name) groupName = gInfo.name;
        const list = gInfo?.memVerList || [];
        memberUids = list.map((m) => String(m).split('_')[0]).filter((id) => id && id !== String(api?.getOwnId?.()));
        memberCount = list.length || gInfo?.totalMember || 0;
      }
    } catch {
      // Bỏ qua lỗi nếu không lấy được info nhóm
    }

    // 2. Chế độ tag từng thành viên: !tag members [lời nhắn]
    if ((subCmd === 'members' || subCmd === 'list') && memberUids.length > 0) {
      const customMsg = args.slice(1).join(' ').trim() || 'Có thông báo mới cần cả nhóm chú ý!';
      let header = `📢 [GỌI TẤT CẢ THÀNH VIÊN TRONG NHÓM]\n` +
                   `━━━━━━━━━━━━━━━━━━━━\n` +
                   (groupName ? `👥 Nhóm: ${groupName} (${memberCount || memberUids.length} thành viên)\n` : '') +
                   `👤 Người gọi: ${senderName}\n` +
                   `💬 Lời nhắn: ${customMsg}\n` +
                   `━━━━━━━━━━━━━━━━━━━━\n` +
                   `👉 Danh sách tag:\n`;

      let currentMsg = header;
      const mentions = [];

      // Giới hạn tối đa 60 thành viên trên một tin để không vượt quá giới hạn độ dài của Zalo
      const targetList = memberUids.slice(0, 60);

      for (let i = 0; i < targetList.length; i++) {
        const uid = targetList[i];
        let name = '';
        try {
          name = await resolveUserName(uid, '', api);
        } catch {}
        if (!name || name.startsWith('UID ')) {
          name = `Thành viên ${i + 1}`;
        }

        const tagStr = `@${name}`;
        const pos = currentMsg.length;
        currentMsg += `${tagStr} `;
        mentions.push({
          pos,
          uid: String(uid),
          len: tagStr.length,
        });

        if ((i + 1) % 5 === 0) {
          currentMsg += '\n';
        }
      }

      // Kèm thêm tag @All ở cuối
      const allTagStr = '\n\n🔔 @All';
      const allPos = currentMsg.indexOf('@All', currentMsg.length - 10) !== -1
        ? currentMsg.indexOf('@All', currentMsg.length - 10)
        : currentMsg.length + 2;
      currentMsg += allTagStr;
      mentions.push({
        pos: allPos,
        uid: '-1',
        len: 4,
      });

      const quote = event.quote || event.data?.quote || undefined;
      await reply({
        msg: currentMsg.trim(),
        mentions,
        quote,
      });
      return;
    }

    // 3. Chế độ mặc định: Tag @All toàn nhóm
    const content = args.join(' ').trim() || 'Có thông báo mới cần mọi người chú ý!';
    const tagLabel = '@All';

    const header =
      `📢 [THÔNG BÁO TỚI CẢ NHÓM]\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      (groupName ? `👥 Nhóm: ${groupName}${memberCount ? ` (${memberCount} người)` : ''}\n` : '') +
      `👤 Người gọi: ${senderName}\n` +
      `💬 Lời nhắn: ${content}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👉 `;

    const fullMsg = `${header}${tagLabel}`;
    const tagPos = header.length;

    const mentions = [
      {
        pos: tagPos,
        uid: '-1', // UID: -1 trong Zalo API là mã đại diện chính thức cho @All
        len: tagLabel.length,
      },
    ];

    const quote = event.quote || event.data?.quote || undefined;

    await reply({
      msg: fullMsg,
      mentions,
      quote,
    });
  },
};

