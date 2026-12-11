const { timeout, wordPool } = require('./gameConfig');

const shuffle = arr => {
  let count = arr.length, temp, index;
  while (count > 0) {
    index = Math.floor(Math.random() * count);
    count--;
    temp = arr[count];
    arr[count] = arr[index];
    arr[index] = temp;
  }
  return arr;
};

const symbols = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟', '🔢', '⏺️', '⏏️'];

module.exports = class UndercoverGame {
  constructor(options = {}) {
    this.name = 'Ai là gián điệp';
    this.masterID = String(options.masterID);
    this.masterName = options.masterName || 'Chủ phòng';
    this.threadID = String(options.threadID);
    this.isGroup = options.isGroup !== false;
    this.coinsAmount = Number(options.coinsAmount || 0);
    this.prefix = options.prefix || '!';

    this.participants = [this.masterID];
    this.participantNames = {
      [this.masterID]: this.masterName
    };
    this.state = 'JOINING'; // JOINING, DESCRIBING, DISCUSSING, VOTING, REVEAL_GUESS, ENDED
    this.players = []; // { id, name, word, role, isAlive }

    this.currentTurnIndex = 0;
    this.descriptionRound = 1;
    this.descriptions = []; // { playerIndex, text }

    this.votes = {}; // voterID => targetIndex
    this.undercoverIndices = [];
    this.targetWord = '';
    this.turnTimeoutID = null;

    if (options.isResume) return;

    this.sendMessage(
      `🎮 [==== AI LÀ GIÁN ĐIỆP ====] 🎮\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `👤 Chủ phòng: ${this.masterName}\n` +
      `💰 Tiền cược: ${this.coinsAmount > 0 ? this.coinsAmount.toLocaleString('vi-VN') + ' coins' : 'Miễn phí'}\n` +
      `👥 Số người tối thiểu: 3 người (Khuyến nghị 5+)\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `👉 Mọi người hãy chat "join" hoặc "tham gia" để vào game.\n` +
      `👉 Chat "out!" để rời phòng.\n` +
      `👉 Chủ phòng chat "start" khi đã sẵn sàng!`
    );

    // Gửi tin nhắn hướng dẫn vào DM cho chủ phòng
    this.sendMessage(
      `🕵️ Chào bạn! Bạn vừa tạo phòng chơi "Ai Là Gián Điệp". Khi bắt đầu, từ khóa bí mật của bạn sẽ được gửi riêng tại đây!`,
      this.masterID
    );
  }

  async onMessage(message, reply) {
    const raw = (message.body || message.text || '').trim();
    const body = raw.toLowerCase();
    const senderID = String(message.senderID);
    const isGroupMsg = String(message.threadID) === String(this.threadID);

    // Lệnh hủy game
    if (body === 'end!' && senderID === this.masterID) {
      await this.sendMessage('🛑 Chủ phòng đã hủy bàn chơi Ai Là Gián Điệp.', this.threadID);
      return this.clean();
    }

    switch (this.state) {
      case 'JOINING': {
        if (!isGroupMsg) return;

        if (body === 'out!') {
          const idx = this.participants.indexOf(senderID);
          if (idx !== -1) {
            if (senderID === this.masterID) {
              await this.sendMessage('🛑 Chủ phòng đã rời bàn, hủy ván đấu!', this.threadID);
              return this.clean();
            }
            this.participants.splice(idx, 1);
            delete this.participantNames[senderID];
            return this.sendMessage(`👋 Người chơi đã rời phòng! Hiện có ${this.participants.length} người.`, this.threadID);
          }
          return;
        }

        if (['join', 'tham gia', 'vao', 'ready'].includes(body)) {
          if (this.participants.includes(senderID)) {
            return this.sendMessage('⚠️ Bạn đã tham gia phòng này rồi!', this.threadID);
          }

          // Kiểm tra tiền cược nếu có
          if (this.coinsAmount > 0 && global.Currencies?.getData) {
            try {
              const userData = await global.Currencies.getData(senderID);
              const money = Number(userData?.money || 0);
              if (money < this.coinsAmount) {
                return this.sendMessage(`❌ Bạn không đủ tiền tham gia! Cần: ${this.coinsAmount.toLocaleString('vi-VN')} coins.`, this.threadID);
              }
            } catch (_) {}
          }

          this.participants.push(senderID);
          const userName = message.senderName || message.name || `Người chơi ${this.participants.length}`;
          this.participantNames[senderID] = userName;

          this.sendMessage(`🕵️ Bạn đã tham gia ván "Ai Là Gián Điệp"! Hãy kiểm tra tin nhắn tại đây khi game bắt đầu.`, senderID);
          await this.sendMessage(`✅ [ ${userName} ] đã tham gia! (Hiện có: ${this.participants.length} người)`, this.threadID);
        } else if ((body === 'start' || body === `${this.prefix}algd start`) && senderID === this.masterID) {
          if (this.participants.length < 3) {
            return this.sendMessage('⚠️ Cần tối thiểu 3 người để bắt đầu trò chơi!', this.threadID);
          }
          await this.startGame();
        }
        break;
      }

      case 'DESCRIBING': {
        if (!isGroupMsg) return;
        const currentPlayer = this.players[this.currentTurnIndex];
        if (senderID !== currentPlayer.id) return;

        if (this.turnTimeoutID) clearTimeout(this.turnTimeoutID);
        this.descriptions.push({ playerIndex: this.currentTurnIndex, text: raw });
        await this.sendMessage(`💬 [${currentPlayer.name}]: "${raw}"`);
        await this.nextTurn();
        break;
      }

      case 'DISCUSSING':
        // Đang trong thời gian thảo luận
        break;

      case 'VOTING': {
        // Nhận vote từ kênh riêng (DM) hoặc trong nhóm
        const voter = this.players.find(p => p.id === senderID && p.isAlive);
        if (!voter) return;

        const voteIndex = parseInt(body) - 1;
        if (isNaN(voteIndex) || !this.players[voteIndex] || !this.players[voteIndex].isAlive || voteIndex === this.players.indexOf(voter)) {
          if (!isGroupMsg) {
            await this.sendMessage('⚠️ Số thứ tự bạn chọn không hợp lệ hoặc bạn không thể vote chính mình!', senderID);
          }
          return;
        }

        if (this.votes[senderID] !== undefined) {
          if (!isGroupMsg) await this.sendMessage('⚠️ Bạn đã bỏ phiếu rồi!', senderID);
          return;
        }

        this.votes[senderID] = voteIndex;
        if (!isGroupMsg) {
          await this.sendMessage(`✅ Bạn đã bỏ phiếu vote cho: [ ${this.players[voteIndex].name} ]`, senderID);
        } else {
          await this.sendMessage(`🗳️ ${voter.name} đã bỏ phiếu xong!`, this.threadID);
        }

        const aliveCount = this.players.filter(p => p.isAlive).length;
        if (Object.keys(this.votes).length === aliveCount) {
          await this.processVote();
        }
        break;
      }

      case 'REVEAL_GUESS': {
        if (!isGroupMsg) return;
        const mimic = this.players[this.mimicToGuessIndex];
        if (senderID !== mimic.id) return;

        if (this.turnTimeoutID) clearTimeout(this.turnTimeoutID);

        if (body.includes(this.targetWord.toLowerCase())) {
          await this.sendMessage(
            `🎉 CHÍNH XÁC!\n` +
            `Gián điệp [ ${mimic.name} ] đã đoán đúng từ khóa của dân thường: "${this.targetWord}"!\n` +
            `🏆 PHE GIÁN ĐIỆP LẬT KÈO CHIẾN THẮNG!`
          );
        } else {
          await this.sendMessage(
            `❌ ĐOÁN SAI RỒI!\n` +
            `Từ khóa đúng của dân thường là: "${this.targetWord}".\n` +
            `🏆 PHE DÂN LÀNG GIÀNH CHIẾN THẮNG!`
          );
        }
        await this.clean();
        break;
      }
    }
  }

  async startGame() {
    this.state = 'STARTING';

    const categoryData = wordPool[Math.floor(Math.random() * wordPool.length)];
    const randomPair = categoryData.pairs[Math.floor(Math.random() * categoryData.pairs.length)];

    const isFlip = Math.random() > 0.5;
    const wordA = isFlip ? randomPair[1] : randomPair[0];
    const wordB = isFlip ? randomPair[0] : randomPair[1];
    this.targetWord = wordA;

    let numMimics = 1;
    const len = this.participants.length;
    if (len >= 7 && len <= 13) numMimics = 2;
    else if (len >= 14) numMimics = 3;

    shuffle(this.participants);
    this.players = [];

    for (let i = 0; i < this.participants.length; i++) {
      const id = this.participants[i];
      const name = this.participantNames[id] || `Người chơi ${i + 1}`;
      const isMimic = i < numMimics;
      this.players.push({
        id,
        name,
        word: isMimic ? wordB : wordA,
        role: isMimic ? 'MIMIC' : 'CITIZEN',
        isAlive: true
      });
    }

    shuffle(this.players);
    this.undercoverIndices = this.players.map((p, i) => p.role === 'MIMIC' ? i : -1).filter(i => i !== -1);

    await this.sendMessage(
      `🎬 TRÒ CHƠI BẮT ĐẦU!\n` +
      `📌 Chủ đề: [ ${categoryData.category} ]\n` +
      `📩 Bot đã gửi từ khóa bí mật vào tin nhắn riêng cho từng người. Hãy kiểm tra ngay!`
    );

    // Gửi từ khóa trực tiếp vào tin nhắn riêng của mỗi người chơi
    for (const player of this.players) {
      await this.sendMessage(
        `🕵️ [AI LÀ GIÁN ĐIỆP - THẺ TỪ KHÓA]\n` +
        `────────────────────\n` +
        `📌 Chủ đề: ${categoryData.category}\n` +
        `🔑 Từ khóa của bạn là: "${player.word}"\n` +
        `────────────────────\n` +
        `⚠️ Hãy giữ bí mật! Quan sát mô tả của những người khác xem ai là kẻ lạc quẻ nhé.`,
        player.id
      );
    }

    await new Promise(r => setTimeout(r, 2000));
    this.currentTurnIndex = 0;
    this.state = 'DESCRIBING';
    this.descriptionRound = 1;
    this.descriptions = [];
    await this.sendTurnPrompt();
  }

  async sendTurnPrompt() {
    const player = this.players[this.currentTurnIndex];
    await this.sendMessage(
      `🎤 [VÒNG ${this.descriptionRound}] Lượt mô tả của: [ ${player.name} ]\n` +
      `⏱ Bạn có ${Math.floor(timeout.DESCRIBE / 1000)}s. Hãy chat 1 câu mô tả về từ khóa của bạn vào nhóm!`
    );

    if (this.turnTimeoutID) clearTimeout(this.turnTimeoutID);
    this.turnTimeoutID = setTimeout(async () => {
      if (this.state === 'DESCRIBING' && this.players[this.currentTurnIndex]?.id === player.id) {
        await this.sendMessage(`⌛ Hết giờ! [${player.name}] không mô tả và bị bỏ lượt.`);
        this.descriptions.push({ playerIndex: this.currentTurnIndex, text: '(Bỏ lượt)' });
        await this.nextTurn();
      }
    }, timeout.DESCRIBE);
  }

  async nextTurn() {
    let next = (this.currentTurnIndex + 1) % this.players.length;
    let count = 0;
    while (!this.players[next].isAlive && count < this.players.length) {
      next = (next + 1) % this.players.length;
      count++;
    }

    const aliveIndices = this.players.map((p, i) => p.isAlive ? i : -1).filter(i => i !== -1);
    if (this.descriptions.length >= aliveIndices.length * this.descriptionRound) {
      await this.startDiscussion();
    } else {
      this.currentTurnIndex = next;
      await this.sendTurnPrompt();
    }
  }

  async startDiscussion() {
    this.state = 'DISCUSSING';
    let summary = `📋 TỔNG HỢP MÔ TẢ VÒNG ${this.descriptionRound}:\n────────────────────\n`;
    for (const desc of this.descriptions.slice(-this.players.filter(p => p.isAlive).length)) {
      summary += `• ${this.players[desc.playerIndex].name}: "${desc.text}"\n`;
    }
    summary += `────────────────────\n⏱ Mọi người có ${Math.floor(timeout.DISCUSS / 1000)}s để thảo luận xem ai là Gián điệp!`;
    await this.sendMessage(summary);

    setTimeout(async () => {
      if (this.state === 'DISCUSSING') {
        await this.startVoting();
      }
    }, timeout.DISCUSS);
  }

  async startVoting() {
    this.state = 'VOTING';
    this.votes = {};

    let voteList = `🗳️ BẮT ĐẦU PHIÊN BỎ PHIẾU TREO CỔ!\n`;
    voteList += `Hãy nhắn tin riêng cho Bot (hoặc chat trong nhóm) số thứ tự người bạn muốn vote:\n────────────────────\n`;
    this.players.forEach((p, idx) => {
      if (p.isAlive) {
        voteList += `${symbols[idx + 1]}. ${p.name}\n`;
      }
    });
    voteList += `────────────────────\n⏱ Thời gian vote: ${Math.floor(timeout.VOTE / 1000)}s.`;
    await this.sendMessage(voteList);

    // Gửi thông báo vote vào DM của từng người còn sống
    for (const p of this.players.filter(p => p.isAlive)) {
      this.sendMessage(
        `🗳️ [AI LÀ GIÁN ĐIỆP - BỎ PHIẾU]\n` +
        `Hãy chat số thứ tự người bạn muốn loại trừ:\n` +
        this.players.map((pl, idx) => pl.isAlive ? `${symbols[idx + 1]}. ${pl.name}` : '').filter(Boolean).join('\n'),
        p.id
      );
    }

    if (this.turnTimeoutID) clearTimeout(this.turnTimeoutID);
    this.turnTimeoutID = setTimeout(async () => {
      if (this.state === 'VOTING') {
        await this.processVote();
      }
    }, timeout.VOTE);
  }

  async processVote() {
    if (this.turnTimeoutID) clearTimeout(this.turnTimeoutID);
    this.state = 'PROCESSING_VOTE';

    const tally = {};
    for (const [, targetIdx] of Object.entries(this.votes)) {
      tally[targetIdx] = (tally[targetIdx] || 0) + 1;
    }

    let report = `📊 KẾT QUẢ BỎ PHIẾU:\n────────────────────\n`;
    let maxVotes = 0;
    let candidate = null;
    let isTie = false;

    for (const [idxStr, count] of Object.entries(tally)) {
      const idx = Number(idxStr);
      report += `• ${this.players[idx].name}: ${count} phiếu\n`;
      if (count > maxVotes) {
        maxVotes = count;
        candidate = idx;
        isTie = false;
      } else if (count === maxVotes) {
        isTie = true;
      }
    }

    await this.sendMessage(report);

    if (isTie || candidate === null) {
      await this.sendMessage(`⚖️ Số phiếu hòa nhau hoặc không có ai bị loại! Ván chơi tiếp tục sang vòng sau.`);
      this.descriptionRound++;
      this.state = 'DESCRIBING';
      this.descriptions = [];
      this.currentTurnIndex = this.players.findIndex(p => p.isAlive);
      return this.sendTurnPrompt();
    }

    const executed = this.players[candidate];
    executed.isAlive = false;
    await this.sendMessage(`💀 Người chơi [ ${executed.name} ] đã bị biểu quyết loại khỏi cuộc chơi!`);

    if (executed.role === 'MIMIC') {
      await this.sendMessage(
        `🎯 CHÍNH XÁC! [ ${executed.name} ] chính là GIÁN ĐIỆP!\n` +
        `⚡ Gián điệp có ${Math.floor(timeout.GUESS / 1000)}s cơ hội cuối để đoán từ khóa của dân làng nhằm lật kèo!\n` +
        `👉 [ ${executed.name} ] hãy chat từ khóa của dân làng ngay bây giờ!`
      );
      this.state = 'REVEAL_GUESS';
      this.mimicToGuessIndex = candidate;

      this.turnTimeoutID = setTimeout(async () => {
        if (this.state === 'REVEAL_GUESS') {
          await this.sendMessage(
            `⌛ Hết giờ đoán từ!\n` +
            `🔑 Từ khóa của dân làng là: "${this.targetWord}".\n` +
            `🏆 PHE DÂN LÀNG GIÀNH CHIẾN THẮNG!`
          );
          await this.clean();
        }
      }, timeout.GUESS);
    } else {
      await this.sendMessage(`😭 Oan uổng quá! [ ${executed.name} ] chỉ là DÂN LÀNG vô tội!`);
      const aliveSpies = this.players.filter(p => p.isAlive && p.role === 'MIMIC').length;
      const aliveCivs = this.players.filter(p => p.isAlive && p.role === 'CITIZEN').length;

      if (aliveSpies >= aliveCivs) {
        await this.sendMessage(
          `🏆 PHE GIÁN ĐIỆP CHIẾN THẮNG!\n` +
          `Số lượng gián điệp đã áp đảo dân thường!\n` +
          `Từ khóa của Dân: "${this.targetWord}" | Từ khóa của Gián điệp: "${this.players.find(p => p.role === 'MIMIC').word}"`
        );
        return this.clean();
      }

      this.descriptionRound++;
      this.state = 'DESCRIBING';
      this.descriptions = [];
      this.currentTurnIndex = this.players.findIndex(p => p.isAlive);
      await this.sendTurnPrompt();
    }
  }

  async sendMessage(message, targetID = this.threadID) {
    const api = global.api || global.client?.api;
    if (!api) return null;
    const sTargetID = String(targetID);
    const isDirect = sTargetID !== String(this.threadID);
    try {
      if (typeof message === 'string') {
        return await api.sendText(message, sTargetID, { direct: isDirect });
      }
      if (typeof message === 'object') {
        const text = message.body || message.text || message.msg || '';
        return await api.sendText(text, sTargetID, { direct: isDirect });
      }
    } catch (err) {
      console.error(`[Undercover Error] Lỗi gửi tin tới ${sTargetID}:`, err.message);
    }
    return null;
  }

  async clean() {
    if (this.turnTimeoutID) clearTimeout(this.turnTimeoutID);
    if (global.gameManager) {
      await global.gameManager.clean(this.threadID);
    }
  }
};
