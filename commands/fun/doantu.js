import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DoanTuGame = require('../../games/doantu/index.js');
const GameManager = require('../../games/GameManager.js');

function ensureGameManager(api) {
  global.api = api;
  if (!global.client) global.client = {};
  global.client.api = api;

  if (!global.gameManager) {
    global.gameManager = new GameManager();
  }
  global.gameManager.register('doantu', DoanTuGame);
  return global.gameManager;
}

export default {
  name: 'doantu',
  aliases: ['guessword', 'doan'],
  category: 'Game',
  description: 'Trò chơi Đoán Từ bí mật nhiều người qua tin nhắn riêng Zalo',
  usage: '!doantu [số tiền cược | start | end]',
  cooldownMs: 1500,
  hasPermssion: 0,

  onLoad({ api }) {
    ensureGameManager(api);
  },

  async execute({ api, event, args, reply, config, isGroup, targetId, senderId }) {
    const gm = ensureGameManager(api);
    const masterID = String(senderId);
    const threadID = String(isGroup ? targetId : senderId);
    const masterName = event.senderName || 'Chủ phòng';
    const prefix = config?.prefix || '!';

    if (!isGroup) {
      return reply('⚠️ Trò chơi Đoán Từ chỉ có thể được tạo trong Nhóm Chat!');
    }

    if (args[0] === 'end') {
      const activeGame = gm.findGameByThread(threadID);
      if (activeGame && activeGame.name === 'Đoán từ') {
        if (String(activeGame.masterID) === masterID) {
          await gm.clean(threadID);
          return reply('🛑 Đã kết thúc và dọn dẹp bàn chơi Đoán Từ!');
        } else {
          return reply('⚠️ Chỉ chủ phòng mới có quyền kết thúc bàn chơi!');
        }
      } else {
        return reply('⚠️ Nhóm này hiện không có bàn chơi Đoán Từ nào đang hoạt động.');
      }
    }

    let coinsAmount = 0;
    if (args[0] && !isNaN(Number(args[0]))) {
      coinsAmount = Math.max(0, Math.floor(Number(args[0])));
    }

    gm.run('doantu', {
      masterID,
      masterName,
      threadID,
      isGroup,
      coinsAmount,
      prefix,
      reply
    });
  },

  async handleEvent({ api, event, rawText, targetId, senderId, isGroup, isDirect, reply }) {
    if (!global.gameManager || !global.gameManager.items) return;

    for (const game of global.gameManager.items) {
      if (game.name !== 'Đoán từ') continue;
      if (!game.participants) continue;

      const isGroupTarget = String(game.threadID) === String(targetId);
      const isParticipantDM = isDirect && game.participants.includes(String(senderId));

      if (isGroupTarget || isParticipantDM) {
        try {
          await game.onMessage(
            {
              body: rawText,
              text: rawText,
              senderID: String(senderId),
              threadID: String(targetId),
              messageID: event.messageId,
              senderName: event.senderName,
              isGroup
            },
            reply
          );
        } catch (err) {
          console.error('[DoanTu handleEvent Error]:', err);
        }
      }
    }
  }
};

