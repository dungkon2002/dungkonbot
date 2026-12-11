const { timeout, topics } = require('./gameConfig');

const randomItem = (arr) => arr[Math.floor(Math.random() * arr.length)];

function normalizeWord(str) {
  if (!str || typeof str !== 'string') return '';
  return str.trim().toLowerCase().replace(/\s+/g, ' ');
}

function stripPrefix(str) {
  const norm = normalizeWord(str);
  return norm.replace(/^(con|cây|quả|trái|xe|đàn|cái|chiếc|bức|người|loài)\s+/i, '').trim();
}

function isWordMatch(guess, secret) {
  if (!guess || !secret) return false;
  const g = normalizeWord(guess);
  const s = normalizeWord(secret);
  if (g === s) return true;
  const gStripped = stripPrefix(g);
  const sStripped = stripPrefix(s);
  if (gStripped && sStripped && gStripped === sStripped) return true;
  return false;
}

module.exports = class DoanTuGame {
  constructor(options = {}) {
    this.name = 'Đoán từ';
    this.type = 'doantu';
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
    this.state = 'JOINING'; // JOINING, INPUT_WORD, DISCUSSING, GUESSING, ENDED
    this.players = []; // { id, name, word, isAlive }

    this.currentTopic = null;
    this.round = 1;
    this.submittedGuesses = {}; // userID => { guesses, opponents, submitTime }

    this.turnTimerID = null;

    if (options.isResume) return;

    this.sendMessage(
      `🎮 [==== PHÒNG CHƠI ĐOÁN TỪ ====] 🎮\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `👤 Chủ phòng: ${this.masterName}\n` +
      `💰 Tiền cược: ${this.coinsAmount > 0 ? this.coinsAmount.toLocaleString('vi-VN') + ' coins' : 'Miễn phí'}\n` +
      `👥 Số lượng người chơi: 2 - 8 người\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `👉 Mọi người hãy chat "join" hoặc "tham gia" để vào bàn!\n` +
      `👉 Chat "out!" nếu muốn rời phòng.\n` +
      `👉 Chủ phòng chat "start" khi đủ ít nhất 2 người để bắt đầu!`
    );

    // Gửi tin nhắn chào mừng cho chủ phòng trong DM
    this.sendMessage(
      `🧩 Chào bạn! Bạn vừa tạo phòng "Đoán Từ". Khi bắt đầu, bạn sẽ chọn từ khóa bí mật trực tiếp tại đây!`,
      this.masterID
    );
  }

  async onMessage(message, reply) {
    const raw = (message.body || message.text || '').trim();
    const lowerBody = raw.toLowerCase();
    const senderID = String(message.senderID);
    const isGroupMsg = String(message.threadID) === String(this.threadID);

    // Lệnh hủy bàn bởi chủ phòng
    if ((lowerBody === 'end!' || lowerBody === 'doantu end') && senderID === this.masterID) {
      await this.sendMessage('🛑 Chủ phòng đã hủy bàn chơi Đoán Từ.');
      return this.clean();
    }

    // Lệnh rời bàn
    if (lowerBody === 'out!' || lowerBody === 'doantu out') {
      if (this.state === 'JOINING') {
        const idx = this.participants.indexOf(senderID);
        if (idx !== -1) {
          if (senderID === this.masterID) {
            await this.sendMessage('🛑 Chủ phòng đã rời bàn, hủy ván đấu!', this.threadID);
            return this.clean();
          }
          this.participants.splice(idx, 1);
          delete this.participantNames[senderID];
          return this.sendMessage(`🚪 Người chơi đã rời phòng. (${this.participants.length}/8 người)`);
        }
      } else {
        if (!isGroupMsg) await this.sendMessage('⚠️ Ván chơi đã bắt đầu, không thể rời bàn!', senderID);
        return;
      }
    }

    switch (this.state) {
      case 'JOINING': {
        if (!isGroupMsg) return;

        if (['join', 'tham gia', 'vao', 'ready'].includes(lowerBody)) {
          if (this.participants.includes(senderID)) {
            return this.sendMessage('⚠️ Bạn đã tham gia phòng này rồi!', this.threadID);
          }
          if (this.participants.length >= 8) {
            return this.sendMessage('⚠️ Phòng chơi đã đạt tối đa 8 người!', this.threadID);
          }

          this.participants.push(senderID);
          const userName = message.senderName || message.name || `Người chơi ${this.participants.length}`;
          this.participantNames[senderID] = userName;

          this.sendMessage(`🧩 Bạn đã vào phòng "Đoán Từ"! Hãy chú ý tin nhắn tại đây khi game bắt đầu.`, senderID);
          await this.sendMessage(`✅ [ ${userName} ] đã vào phòng! (${this.participants.length}/8 người)`);
        } else if ((lowerBody === 'start' || lowerBody === `${this.prefix}doantu start` || lowerBody === 'doantu start') && senderID === this.masterID) {
          if (this.participants.length < 2) {
            return this.sendMessage('⚠️ Cần tối thiểu 2 người chơi để bắt đầu!', this.threadID);
          }
          await this.startGame();
        }
        break;
      }

      case 'INPUT_WORD': {
        // Chỉ nhận từ bí mật ở tin nhắn riêng (DM)
        const player = this.players.find(p => p.id === senderID && p.isAlive);
        if (!player) return;

        if (isGroupMsg) return; // Không nhận ở nhóm chung để tránh lộ

        const cleanWord = normalizeWord(raw);
        if (!cleanWord || cleanWord.length < 2) {
          return this.sendMessage('⚠️ Từ bạn nhập quá ngắn, vui lòng nhập lại!', senderID);
        }
        if (cleanWord.length > 40 || cleanWord.split(' ').length > 7) {
          return this.sendMessage('⚠️ Vui lòng chỉ nhập tên từ khóa ngắn gọn (tối đa 40 ký tự)!', senderID);
        }

        player.word = cleanWord;
        await this.sendMessage(
          `✅ ĐÃ LƯU TỪ BÍ MẬT CỦA BẠN: "${cleanWord.toUpperCase()}"!\n` +
          `👉 Khi chuyển sang giai đoạn thảo luận, hãy chat gợi ý vào nhóm nhé!`,
          senderID
        );

        // Kiểm tra xem tất cả người chơi đã nhập từ xong chưa
        const allReady = this.players.every(p => p.word && p.word.length > 0);
        if (allReady) {
          if (this.turnTimerID) clearTimeout(this.turnTimerID);
          await this.startDiscussPhase();
        }
        break;
      }

      case 'DISCUSSING':
        // Đang thảo luận tự do
        break;

      case 'GUESSING': {
        // Nhận dự đoán bí mật từ kênh riêng (DM)
        const player = this.players.find(p => p.id === senderID && p.isAlive);
        if (!player) return;

        if (isGroupMsg) {
          return this.sendMessage(`👉 ${player.name}, bạn hãy gửi đáp án dự đoán vào tin nhắn riêng với Bot nhé!`, this.threadID);
        }

        if (this.submittedGuesses[senderID]) {
          return this.sendMessage('⚠️ Bạn đã gửi đáp án dự đoán rồi!', senderID);
        }

        const opponents = this.players.filter(p => p.isAlive && p.id !== player.id);
        const parts = raw.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);

        if (parts.length === 0) {
          return this.sendMessage('⚠️ Vui lòng nhập danh sách từ dự đoán (ngăn cách bằng dấu phẩy)!', senderID);
        }

        this.submittedGuesses[senderID] = {
          guesses: parts,
          opponents,
          submitTime: Date.now()
        };

        await this.sendMessage(`✅ Đã ghi nhận đáp án dự đoán của bạn! Hãy đợi hết giờ để xem tổng kết nhé.`, senderID);
        await this.sendMessage(`🎯 [ ${player.name} ] đã gửi xong dự đoán của mình!`, this.threadID);

        // Nếu tất cả đã nộp bài
        const alivePlayers = this.players.filter(p => p.isAlive);
        if (Object.keys(this.submittedGuesses).length === alivePlayers.length) {
          if (this.turnTimerID) clearTimeout(this.turnTimerID);
          await this.processGuesses();
        }
        break;
      }
    }
  }

  async startGame() {
    this.state = 'STARTING';
    this.currentTopic = randomItem(topics);

    this.players = this.participants.map((id, idx) => ({
      id,
      name: this.participantNames[id] || `Người chơi ${idx + 1}`,
      word: null,
      isAlive: true
    }));

    await this.sendMessage(
      `🎯 TRÒ CHƠI ĐOÁN TỪ BẮT ĐẦU!\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `📌 Chủ đề vòng này: [ ${this.currentTopic.name} ${this.currentTopic.icon} ]\n` +
      `💡 Gợi ý chủ đề: ${this.currentTopic.example}\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `👉 Bot đã gửi tin nhắn riêng cho từng người. Hãy nhắn tin riêng cho Bot từ khóa bí mật bạn chọn thuộc chủ đề trên!\n` +
      `⏱ Thời gian chọn từ: ${Math.floor(timeout.INPUT_WORD / 1000)} giây.`
    );

    this.state = 'INPUT_WORD';

    for (const player of this.players) {
      await this.sendMessage(
        `🧩 [ĐOÁN TỪ - CHỌN TỪ BÍ MẬT]\n` +
        `━━━━━━━━━━━━━━━━━━\n` +
        `📌 Chủ đề: ${this.currentTopic.name} ${this.currentTopic.icon}\n` +
        `👉 Hãy chat tên một từ thuộc chủ đề trên vào đây để làm từ khóa bí mật của bạn!\n` +
        `⏱ Thời gian: ${Math.floor(timeout.INPUT_WORD / 1000)} giây.`,
        player.id
      );
    }

    if (this.turnTimerID) clearTimeout(this.turnTimerID);
    this.turnTimerID = setTimeout(async () => {
      if (this.state === 'INPUT_WORD') {
        // Tự động gán từ ngẫu nhiên cho những ai chưa nhập
        for (const player of this.players) {
          if (!player.word) {
            const examples = this.currentTopic.example.split(',').map(s => s.trim());
            player.word = randomItem(examples);
            await this.sendMessage(`⌛ Bạn không kịp chọn, Bot đã chọn giúp bạn từ: "${player.word.toUpperCase()}"!`, player.id);
          }
        }
        await this.startDiscussPhase();
      }
    }, timeout.INPUT_WORD);
  }

  async startDiscussPhase() {
    this.state = 'DISCUSSING';
    await this.sendMessage(
      `💬 TẤT CẢ NGƯỜI CHƠI ĐÃ CÓ TỪ BÍ MẬT!\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `🗣 BẮT ĐẦU GIAI ĐOẠN THẢO LUẬN (${Math.floor(timeout.DISCUSS / 1000)}s):\n` +
      `👉 Hãy lần lượt đưa ra các gợi ý mô tả về từ của mình (KHÔNG ĐƯỢC NÓI THẲNG TÊN TỪ)!\n` +
      `👉 Lắng nghe người khác mô tả để lát nữa đoán từ của họ nhé!`
    );

    if (this.turnTimerID) clearTimeout(this.turnTimerID);
    this.turnTimerID = setTimeout(async () => {
      if (this.state === 'DISCUSSING') {
        await this.startGuessPhase();
      }
    }, timeout.DISCUSS);
  }

  async startGuessPhase() {
    this.state = 'GUESSING';
    this.submittedGuesses = {};

    let msg = `🎯 ĐÃ HẾT GIỜ THẢO LUẬN - BẮT ĐẦU ĐOÁN TỪ!\n━━━━━━━━━━━━━━━━━━\n`;
    msg += `👉 Mọi người hãy vào tin nhắn riêng với Bot để nộp dự đoán từ của các đối thủ!\n`;
    msg += `⏱ Thời gian nộp đáp án: ${Math.floor(timeout.GUESS / 1000)} giây.`;
    await this.sendMessage(msg);

    for (const player of this.players) {
      const opponents = this.players.filter(p => p.id !== player.id);
      let prompt = `🎯 [ĐOÁN TỪ - NỘP ĐÁP ÁN DỰ ĐOÁN]\n━━━━━━━━━━━━━━━━━━\n`;
      prompt += `Danh sách đối thủ bạn cần đoán:\n`;
      opponents.forEach((op, idx) => {
        prompt += `${idx + 1}. ${op.name}\n`;
      });
      prompt += `━━━━━━━━━━━━━━━━━━\n`;
      prompt += `👉 Hãy nhắn tin vào đây các từ bạn đoán (ngăn cách bằng dấu phẩy):\n`;
      prompt += `Ví dụ: Từ_1, Từ_2`;

      await this.sendMessage(prompt, player.id);
    }

    if (this.turnTimerID) clearTimeout(this.turnTimerID);
    this.turnTimerID = setTimeout(async () => {
      if (this.state === 'GUESSING') {
        await this.processGuesses();
      }
    }, timeout.GUESS);
  }

  async processGuesses() {
    this.state = 'ENDED';
    let report = `🏆 KẾT QUẢ TỔNG KẾT VÒNG CHƠI ĐOÁN TỪ 🏆\n━━━━━━━━━━━━━━━━━━\n`;

    report += `📜 TỪ BÍ MẬT CỦA TỪNG NGƯỜI:\n`;
    for (const player of this.players) {
      report += `• ${player.name}: "${player.word?.toUpperCase() || 'Không có'}"\n`;
    }
    report += `━━━━━━━━━━━━━━━━━━\n📊 ĐIỂM SỐ DỰ ĐOÁN CHÍNH XÁC:\n`;

    const scores = {};
    for (const player of this.players) scores[player.id] = 0;

    for (const [voterID, data] of Object.entries(this.submittedGuesses)) {
      const voter = this.players.find(p => p.id === voterID);
      if (!voter) continue;

      let correctCount = 0;
      data.opponents.forEach((op, idx) => {
        const guess = data.guesses[idx];
        if (guess && isWordMatch(guess, op.word)) {
          correctCount++;
        }
      });
      scores[voterID] = correctCount;
      report += `• ${voter.name}: Đoán đúng ${correctCount}/${data.opponents.length} từ!\n`;
    }

    // Tìm người chiến thắng có điểm cao nhất
    let maxScore = -1;
    let winners = [];
    for (const [id, sc] of Object.entries(scores)) {
      if (sc > maxScore) {
        maxScore = sc;
        winners = [id];
      } else if (sc === maxScore && sc > 0) {
        winners.push(id);
      }
    }

    report += `━━━━━━━━━━━━━━━━━━\n`;
    if (winners.length > 0 && maxScore > 0) {
      const winnerNames = winners.map(id => this.players.find(p => p.id === id)?.name).join(', ');
      report += `🎉 CHÚC MỪNG [ ${winnerNames} ] ĐÃ CHIẾN THẮNG VỚI ${maxScore} ĐIỂM! 👑`;
    } else {
      report += `😅 Không có ai đoán đúng từ nào trong vòng này!`;
    }

    await this.sendMessage(report);
    await this.clean();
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
      console.error(`[DoanTu Error] Lỗi gửi tin tới ${sTargetID}:`, err.message);
    }
    return null;
  }

  async clean() {
    if (this.turnTimerID) clearTimeout(this.turnTimerID);
    if (global.gameManager) {
      await global.gameManager.clean(this.threadID);
    }
  }
};
