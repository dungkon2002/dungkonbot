import { createRequire } from 'node:module';
import { Currencies, db } from '../../core/database.js';

const require = createRequire(import.meta.url);
const caucaEngine = require('../../games/cauca/cauca_engine.js');

if (!global.client) global.client = {};
if (!Array.isArray(global.client.handleReply)) global.client.handleReply = [];

const Users = {
  async getNameUser(userId) {
    if (!userId) return 'Người chơi';
    try {
      const row = await db.get('SELECT name FROM users WHERE userId = ?', [String(userId)]);
      return row?.name || `Người chơi (${userId})`;
    } catch {
      return `Người chơi (${userId})`;
    }
  },
  async getData(userId) {
    if (!userId) return { name: 'Người chơi', money: 0 };
    try {
      const row = await db.get('SELECT * FROM users WHERE userId = ?', [String(userId)]);
      return row || { userId: String(userId), name: `Người chơi (${userId})`, coins: 0 };
    } catch {
      return { userId: String(userId), name: `Người chơi (${userId})`, coins: 0 };
    }
  }
};

function createApiWrapper(api, defaultTargetId, isGroup, senderId) {
  return {
    async sendMessage(msg, threadID, callback, messageID) {
      let cb = null;
      let replyToMsgId = null;

      if (typeof callback === 'function') {
        cb = callback;
        replyToMsgId = messageID;
      } else if (typeof callback === 'string' || typeof callback === 'number') {
        replyToMsgId = callback;
      }

      const target = threadID ? String(threadID) : String(defaultTargetId);
      const isDirectTarget = target === String(senderId) || !isGroup;

      let textContent = '';
      if (typeof msg === 'string') {
        textContent = msg;
      } else if (msg && typeof msg === 'object') {
        textContent = msg.body || msg.text || msg.message || String(msg);
      } else {
        textContent = String(msg || '');
      }

      let sendRes = null;
      try {
        sendRes = await api.sendText(textContent, target, {
          direct: isDirectTarget,
          quote: replyToMsgId ? { msgId: String(replyToMsgId) } : undefined
        });
      } catch (err) {
        console.error('[cauca api.sendMessage error]:', err?.message || err);
      }

      const returnedMsgId = sendRes?.messageId || sendRes?.msgId || `msg_${Date.now()}`;
      const info = { messageID: returnedMsgId, threadID: target };

      if (typeof cb === 'function') {
        try {
          cb(null, info);
        } catch (e) {
          console.error('[cauca callback error]:', e);
        }
      }

      return info;
    },

    async unsendMessage(messageID) {
      if (!messageID) return;
      try {
        if (typeof api.undoMessage === 'function') {
          await api.undoMessage(messageID);
        }
      } catch {
        // Bỏ qua lỗi gỡ tin nhắn
      }
    }
  };
}

export default {
  name: 'cauca',
  aliases: ['fish', 'cau'],
  category: 'Game',
  description: 'Trò chơi Câu Cá RPG đỉnh cao (158 loài cá, cần ẩn, charm, bẫy, trộm cá)',
  usage: '!cauca [cau | tui | shop | ban | sua | khu | charm | top | trom]',
  cooldownMs: 2000,
  hasPermssion: 0,

  async execute({ api, event, args, reply, senderId, targetId, isGroup, config }) {
    const threadID = String(isGroup ? targetId : senderId);
    const senderID = String(senderId);
    const fcaApi = createApiWrapper(api, threadID, isGroup, senderID);

    const fcaEvent = {
      threadID,
      senderID,
      body: (config?.prefix || '!') + 'cauca ' + (args || []).join(' '),
      args: args || [],
      messageID: event?.data?.msgId || event?.msgId || `event_${Date.now()}`,
      isGroup: !!isGroup,
      rawEvent: event
    };

    return await caucaEngine.run({
      api: fcaApi,
      event: fcaEvent,
      args: args || [],
      Currencies,
      Users
    });
  },

  async handleReply({ api, event, rawText, senderId, targetId, isGroup, reply, config }) {
    if (!global.client || !Array.isArray(global.client.handleReply) || global.client.handleReply.length === 0) {
      return false;
    }

    const senderID = String(senderId);
    const threadID = String(isGroup ? targetId : senderId);

    let replyIndex = -1;

    // 1. Kiểm tra theo quote message ID nếu có
    const quotedId = event.quote?.msgId || event.quote?.cliMsgId || event.data?.quote?.msgId;
    if (quotedId) {
      replyIndex = global.client.handleReply.findIndex(
        item => item.name === 'cauca' && String(item.author) === senderID && String(item.messageID) === String(quotedId)
      );
    }

    // 2. Nếu không trích dẫn hoặc không khớp ID, lấy session cauca gần nhất của người dùng này
    if (replyIndex === -1) {
      for (let i = global.client.handleReply.length - 1; i >= 0; i--) {
        const item = global.client.handleReply[i];
        if (item.name === 'cauca' && String(item.author) === senderID) {
          replyIndex = i;
          break;
        }
      }
    }

    if (replyIndex === -1) return false;

    const handleReplyData = global.client.handleReply[replyIndex];
    global.client.handleReply.splice(replyIndex, 1);

    const fcaApi = createApiWrapper(api, threadID, isGroup, senderID);
    const fcaEvent = {
      threadID,
      senderID,
      body: rawText.trim(),
      messageID: event?.data?.msgId || event?.msgId || `rep_${Date.now()}`,
      isGroup: !!isGroup,
      rawEvent: event
    };

    try {
      await caucaEngine.handleReply({
        event: fcaEvent,
        api: fcaApi,
        handleReply: handleReplyData,
        Currencies,
        Users
      });
      return true;
    } catch (err) {
      console.error('[cauca handleReply error]:', err);
      return true;
    }
  }
};

