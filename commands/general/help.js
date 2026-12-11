const AUTO_UNSEND = 90000; // 90 giây
const HELP_ALL_PAGE_SIZE = 22; // 20-25 lệnh mỗi trang cho help all

if (!global.client) global.client = {};
if (!Array.isArray(global.client.handleReply)) global.client.handleReply = [];

function removeReply(messageID) {
  if (!global.client || !Array.isArray(global.client.handleReply)) return;
  const idx = global.client.handleReply.findIndex((r) => String(r.messageID) === String(messageID));
  if (idx !== -1) global.client.handleReply.splice(idx, 1);
}

function buildCategories(commands) {
  const groups = {};

  for (const cmd of commands) {
    const cat = cmd.category || cmd.commandCategory || 'Khác';
    if (!groups[cat]) groups[cat] = [];
    const cooldownSec = cmd.cooldowns ?? (cmd.cooldownMs ? Math.round(cmd.cooldownMs / 1000) : 2);
    const perm = cmd.hasPermssion ?? cmd.hasPermission ?? (cmd.adminOnly ? 4 : 0);
    groups[cat].push({
      name: cmd.name,
      description: cmd.description || 'Không có',
      usages: cmd.usage || cmd.usages || '',
      category: cat,
      cooldowns: cooldownSec,
      hasPermssion: perm,
      credits: cmd.credits || 'Dũngkon',
    });
  }

  return Object.entries(groups)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, cmds]) => ({
      name,
      commands: cmds.sort((a, b) => a.name.localeCompare(b.name)),
    }));
}

function buildDetail(cmd, prefix) {
  const permText =
    cmd.hasPermssion === 0
      ? '👤 Thành viên'
      : cmd.hasPermssion === 1
      ? '🛡️ Quản trị viên nhóm'
      : cmd.hasPermssion === 2
      ? '⭐ Chủ nhóm (Trưởng nhóm)'
      : cmd.hasPermssion === 3
      ? '⚙️ Người điều hành (NDH)'
      : '👑 Admin Bot';

  const usageText = cmd.usages
    ? cmd.usages.startsWith(prefix)
      ? cmd.usages
      : `${prefix}${cmd.name} ${cmd.usages}`
    : `${prefix}${cmd.name}`;

  return `╔══════════════╗
   📖 CHI TIẾT LỆNH
╚══════════════╝
┌─────────────────
│ 📌 Tên: ${cmd.name}
│ 📝 Mô tả: ${cmd.description || 'Không có'}
│ 💡 Cách dùng: ${usageText}
│ 📂 Nhóm: ${cmd.category}
│ ⏳ Cooldown: ${cmd.cooldowns}s
│ 🔑 Quyền: ${permText}
│ 👨‍💻 Tác giả: ${cmd.credits || 'N/A'}
└─────────────────`;
}

function makeApiWrapper(api, threadID, isDirect) {
  return {
    async sendMessage(msg, targetThreadId, callback) {
      const target = String(targetThreadId || threadID);
      let cb = null;
      if (typeof callback === 'function') cb = callback;

      const isDirectTarget = isDirect !== undefined ? isDirect : target === String(threadID);
      const text = typeof msg === 'string' ? msg : msg?.body || String(msg);

      let res = null;
      try {
        res = await api.sendText(text, target, { direct: isDirectTarget });
      } catch (e) {
        console.error('[help.sendMessage error]:', e?.message || e);
      }

      const info = {
        messageID: res?.messageId || res?.msgId || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        threadID: target,
      };

      if (cb) {
        try {
          cb(null, info);
        } catch (e) {
          console.error(e);
        }
      }
      return info;
    },

    async unsendMessage(messageID) {
      if (!messageID) return;
      try {
        const threadType = isDirect ? 0 : 1;
        if (typeof api.undoMessage === 'function') {
          await api.undoMessage(
            { msgId: String(messageID), globalMsgId: String(messageID), cliMsgId: String(messageID) },
            String(threadID),
            threadType
          );
        }
      } catch {
        // Safe to ignore
      }
    },
  };
}

function sendCategoryList(api, threadID, senderID, categories, prefix, moduleName) {
  let totalCmds = 0;
  let msg = `╔══════════════╗\n   📋 DANH MỤC LỆNH\n╚══════════════╝\n\n`;

  categories.forEach((cat, i) => {
    msg += `│ ${i + 1}. ${cat.name} (${cat.commands.length} lệnh)\n`;
    totalCmds += cat.commands.length;
  });

  msg += `\n📊 Tổng: ${totalCmds} lệnh`;
  msg += `\n💬 Reply số để xem lệnh trong nhóm`;
  msg += `\n📝 Nhập nhiều số cách nhau để xem nhiều nhóm`;
  msg += `\n🔖 Hoặc: ${prefix}help [tên lệnh], hoặc ${prefix}help all để xem tất cả lệnh`;
  msg += `\n⏱️ Tự động gỡ sau 90s`;

  return api.sendMessage(msg, threadID, (err, info) => {
    if (!err && info) {
      if (!global.client) global.client = {};
      if (!Array.isArray(global.client.handleReply)) global.client.handleReply = [];

      global.client.handleReply.push({
        name: moduleName,
        messageID: info.messageID,
        author: senderID,
        type: 'selectCategory',
        categories: categories,
        prefix: prefix,
      });

      setTimeout(() => {
        api.unsendMessage(info.messageID);
        removeReply(info.messageID);
      }, AUTO_UNSEND);
    }
  });
}

function sendHelpAllPage(api, threadID, senderID, allCommands, categories, prefix, page = 1, moduleName = 'help') {
  const totalCmds = allCommands.length;
  const totalPages = Math.ceil(totalCmds / HELP_ALL_PAGE_SIZE);
  const curPage = Math.max(1, Math.min(page, totalPages));

  const startIndex = (curPage - 1) * HELP_ALL_PAGE_SIZE;
  const endIndex = Math.min(startIndex + HELP_ALL_PAGE_SIZE, totalCmds);
  const pageCommands = allCommands.slice(startIndex, endIndex);

  // Gom các lệnh trên trang theo nhóm danh mục
  const pageGroups = new Map();
  for (const cmd of pageCommands) {
    const cat = cmd.category || cmd.commandCategory || 'Khác';
    if (!pageGroups.has(cat)) pageGroups.set(cat, []);
    pageGroups.get(cat).push(cmd.name);
  }

  let msg = `╔══════════════╗\n   📋 TẤT CẢ LỆNH [Trang ${curPage}/${totalPages}]\n╚══════════════╝\n\n`;

  for (const [catName, cmdNames] of pageGroups.entries()) {
    msg += `📂 [ ${catName.toUpperCase()} ]\n`;
    msg += `➤ ${cmdNames.join(', ')}\n\n`;
  }

  msg += `━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `📊 Đang hiện: ${pageCommands.length}/${totalCmds} lệnh (Trang ${curPage}/${totalPages})\n`;
  const nextTarget = curPage < totalPages ? curPage + 1 : 1;
  msg += `💬 Reply "page ${nextTarget}" hoặc "${nextTarget}" để chuyển trang\n`;
  msg += `↩️ Reply "0" để quay lại danh mục lệnh\n`;
  msg += `⏱️ Tự động gỡ sau 90s`;

  return api.sendMessage(msg, threadID, (err, info) => {
    if (!err && info) {
      if (!global.client) global.client = {};
      if (!Array.isArray(global.client.handleReply)) global.client.handleReply = [];

      global.client.handleReply.push({
        name: moduleName,
        messageID: info.messageID,
        author: senderID,
        type: 'helpAll',
        curPage,
        totalPages,
        allCommands,
        categories,
        prefix,
      });

      setTimeout(() => {
        api.unsendMessage(info.messageID);
        removeReply(info.messageID);
      }, AUTO_UNSEND);
    }
  });
}

async function handleReplyCore({ api, event, handleReply }) {
  if (!handleReply) return;

  const { threadID, messageID, body, senderID } = event;
  if (String(senderID) !== String(handleReply.author)) return;

  const input = (body || '').trim();
  const { type, prefix } = handleReply;

  // Gỡ tin nhắn cũ ngay lập tức
  api.unsendMessage(handleReply.messageID);
  removeReply(handleReply.messageID);

  // ═══════════════════════════════════
  // PHÂN TRANG CHO HELP ALL
  // ═══════════════════════════════════
  if (type === 'helpAll') {
    const { totalPages, categories, allCommands } = handleReply;

    const pageMatch = input.match(/^(?:page\s+|trang\s+|p\s+)?(\d+)$/i);
    if (!pageMatch) {
      return api.sendMessage(
        `⚠️ Cú pháp không hợp lệ! Vui lòng reply "page <1-${totalPages}>" để chuyển trang hoặc "0" để quay lại danh mục.`,
        threadID,
        messageID
      );
    }

    const targetPage = parseInt(pageMatch[1], 10);
    if (targetPage === 0) {
      return sendCategoryList(api, threadID, senderID, categories, prefix, 'help');
    }

    if (targetPage < 1 || targetPage > totalPages) {
      return api.sendMessage(
        `⚠️ Trang không hợp lệ! Vui lòng reply số từ 1 đến ${totalPages}.`,
        threadID,
        messageID
      );
    }

    return sendHelpAllPage(api, threadID, senderID, allCommands, categories, prefix, targetPage, 'help');
  }

  // Parse nhiều số cùng lúc (vd: "1 3 5" hoặc "1,3,5" hoặc "1 3,5")
  const nums = input
    .split(/[\s,]+/)
    .map(Number)
    .filter((n) => !isNaN(n));

  // ═══════════════════════════════════
  // BƯỚC 1: Người dùng chọn nhóm lệnh
  // ═══════════════════════════════════
  if (type === 'selectCategory') {
    const { categories } = handleReply;

    // Kiểm tra có số 0 → quay lại (không hợp lệ ở bước này)
    const validNums = nums.filter((n) => n >= 1 && n <= categories.length);

    if (validNums.length === 0) {
      return api.sendMessage(
        `⚠️ Vui lòng reply số từ 1 đến ${categories.length}. Có thể nhập nhiều số cách nhau bởi dấu cách.`,
        threadID,
        messageID
      );
    }

    // Gửi từng nhóm lệnh được chọn
    for (const num of validNums) {
      const selected = categories[num - 1];
      const cmds = selected.commands;

      let msg = `╔══════════════╗\n   📂 ${selected.name.toUpperCase()}\n╚══════════════╝\n\n`;

      cmds.forEach((c, idx) => {
        msg += `│ ${idx + 1}. ${c.name}\n`;
      });

      msg += `\n💬 Reply số để xem chi tiết lệnh`;
      msg += `\n📝 Nhập nhiều số cách nhau để xem nhiều lệnh`;
      msg += `\n↩️ Reply "0" để quay lại danh mục`;

      api.sendMessage(msg, threadID, (err, info) => {
        if (!err && info) {
          global.client.handleReply.push({
            name: 'help',
            messageID: info.messageID,
            author: senderID,
            type: 'selectCommand',
            commandList: cmds,
            categories: categories,
            prefix: prefix,
          });

          setTimeout(() => {
            api.unsendMessage(info.messageID);
            removeReply(info.messageID);
          }, AUTO_UNSEND);
        }
      });
    }
    return;
  }

  // ═══════════════════════════════════
  // BƯỚC 2: Người dùng chọn lệnh cụ thể
  // ═══════════════════════════════════
  if (type === 'selectCommand') {
    const { commandList, categories } = handleReply;

    // Reply 0 → quay lại danh mục
    if (nums.length === 1 && nums[0] === 0) {
      return sendCategoryList(api, threadID, senderID, categories, prefix, 'help');
    }

    const validNums = nums.filter((n) => n >= 1 && n <= commandList.length);

    if (validNums.length === 0) {
      return api.sendMessage(
        `⚠️ Vui lòng reply số từ 0 đến ${commandList.length}. Nhập nhiều số cách nhau để xem nhiều lệnh.`,
        threadID,
        messageID
      );
    }

    // Gộp tất cả chi tiết lệnh vào 1 tin nhắn
    let msg = '';
    validNums.forEach((num, i) => {
      const cmd = commandList[num - 1];
      msg += buildDetail(cmd, prefix);
      if (i < validNums.length - 1) msg += `\n\n`;
    });

    return api.sendMessage(msg, threadID, (err, info) => {
      if (!err && info) {
        setTimeout(() => api.unsendMessage(info.messageID), AUTO_UNSEND);
      }
    });
  }
}

export default {
  name: 'help',
  version: '3.1.0',
  aliases: ['h', 'menu', 'commands'],
  category: 'Tiện ích',
  description: 'Xem danh sách lệnh & chi tiết từng lệnh',
  usage: '[tên lệnh]',
  cooldownMs: 5000,
  cooldowns: 5,
  hasPermssion: 0,
  credits: 'Dũngkon',

  async execute({ api, event, args, reply, config, loader, targetId, senderId, isGroup, isDirect }) {
    const prefix = config.prefix || '!';
    const commands = loader.list();
    const threadID = String(isGroup ? targetId : senderId);
    const senderID = String(senderId);
    const fcaApi = makeApiWrapper(api, threadID, isDirect);

    // Nếu có args
    if (args && args[0]) {
      // Xử lý help all hoặc help all <trang>
      if (args[0].toLowerCase() === 'all' || args[0].toLowerCase() === 'tatca') {
        const pageArg = args[1] ? parseInt(args[1], 10) : 1;
        const targetPage = !isNaN(pageArg) && pageArg > 0 ? pageArg : 1;
        const categories = buildCategories(commands);
        return sendHelpAllPage(fcaApi, threadID, senderID, commands, categories, prefix, targetPage, 'help');
      }

      // Hỗ trợ nhiều tên lệnh cùng lúc: help sing tiktok anime
      const details = [];
      for (const arg of args) {
        const cmd = loader.get(arg.toLowerCase());
        if (cmd) {
          const cooldownSec = cmd.cooldowns ?? (cmd.cooldownMs ? Math.round(cmd.cooldownMs / 1000) : 2);
          const perm = cmd.hasPermssion ?? cmd.hasPermission ?? (cmd.adminOnly ? 4 : 0);
          details.push(
            buildDetail(
              {
                name: cmd.name,
                description: cmd.description,
                usages: cmd.usage || cmd.usages || '',
                category: cmd.category || cmd.commandCategory || 'Khác',
                cooldowns: cooldownSec,
                hasPermssion: perm,
                credits: cmd.credits || 'Dũngkon',
              },
              prefix
            )
          );
        }
      }

      if (details.length === 0) {
        return fcaApi.sendMessage(`⚠️ Không tìm thấy lệnh "${args.join(', ')}".`, threadID);
      }

      return fcaApi.sendMessage(details.join('\n\n'), threadID, (err, info) => {
        if (!err && info) {
          setTimeout(() => fcaApi.unsendMessage(info.messageID), AUTO_UNSEND);
        }
      });
    }

    // Không có args → hiện danh sách nhóm lệnh
    const categories = buildCategories(commands);
    return sendCategoryList(fcaApi, threadID, senderID, categories, prefix, this?.name || 'help');
  },

  async handleReply({ api, event, rawText, senderId, targetId, isGroup, isDirect, config }) {
    if (!global.client || !Array.isArray(global.client.handleReply) || global.client.handleReply.length === 0) {
      return false;
    }

    const senderID = String(senderId);
    const threadID = String(isGroup ? targetId : senderId);

    // 1. Kiểm tra trích dẫn (quote)
    const quotedId = event.quote?.msgId || event.quote?.cliMsgId || event.data?.quote?.msgId;
    let replyIndex = -1;

    if (quotedId) {
      replyIndex = global.client.handleReply.findIndex(
        (item) => item.name === 'help' && String(item.author) === senderID && String(item.messageID) === String(quotedId)
      );
    }

    // 2. Nếu không trích dẫn, tìm handleReply gần nhất của help cho author này
    if (replyIndex === -1) {
      for (let i = global.client.handleReply.length - 1; i >= 0; i--) {
        const item = global.client.handleReply[i];
        if (item.name === 'help' && String(item.author) === senderID) {
          replyIndex = i;
          break;
        }
      }
    }

    if (replyIndex === -1) return false;

    const handleReplyData = global.client.handleReply[replyIndex];

    const fcaApi = makeApiWrapper(api, threadID, isDirect);
    const fcaEvent = {
      threadID,
      senderID,
      body: rawText.trim(),
      messageID: event.data?.msgId || event.msgId || `rep_${Date.now()}`,
    };

    await handleReplyCore({
      api: fcaApi,
      event: fcaEvent,
      handleReply: handleReplyData,
    });

    return true;
  },
};
