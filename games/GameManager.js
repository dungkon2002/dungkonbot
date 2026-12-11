const Manager = require('./masoi/Manager');

module.exports = class GameManager extends Manager {
  constructor(games = {}) {
    super();
    this.games = games;
  }

  register(name, gameClass) {
    this.games[name] = gameClass;
  }

  run(name, gameOptions) {
    if (!gameOptions) return null;
    const threadID = String(gameOptions.threadID);
    const masterID = String(gameOptions.masterID);

    for (const item of this.items) {
      if (!item.participants) continue;
      if (String(item.threadID) === threadID) {
        if (typeof gameOptions.reply === 'function') {
          gameOptions.reply(`⚠️ Nhóm này hiện đang có trò chơi [ ${item.name} ] đang chạy! Hãy đợi kết thúc ván này nhé.`);
        }
        return null;
      }
      if (item.participants.includes(masterID)) {
        if (typeof gameOptions.reply === 'function') {
          gameOptions.reply(`⚠️ Bạn đang tham gia trò chơi [ ${item.name} ] ở một nhóm khác rồi!`);
        }
        return null;
      }
    }

    const GameClass = this.games[name];
    if (!GameClass) {
      console.warn(`[GameManager] Không tìm thấy game có tên [${name}]`);
      return null;
    }

    const newGame = this.add(new GameClass(gameOptions));
    return newGame;
  }

  async clean(threadID) {
    const sThreadID = String(threadID);
    const item = this.find({ threadID: sThreadID });
    if (item) {
      try {
        if (typeof item.clean === 'function') await item.clean();
      } catch (err) {
        console.error(`[GameManager] Lỗi clean game (${item.name}):`, err.message);
      } finally {
        this.delete({ threadID: sThreadID });
      }
    }
  }

  findGameByThread(threadID) {
    const sThreadID = String(threadID);
    return this.find({ threadID: sThreadID });
  }

  findGameByPlayer(playerID) {
    const sPlayerID = String(playerID);
    return this.items.find(item => item.participants && item.participants.includes(sPlayerID));
  }
};

