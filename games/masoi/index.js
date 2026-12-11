const { Data } = require('./constant');
const { State, Party } = require('./enum');
const Role = require('./role');
const World = require('./world');
const { gameConfig, dataSetup, symbols, guide, vietsub, sendMessage, asyncWait } = require('./helper');
const StateManager = require('./State');
const Game = require('./Game');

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

module.exports = class MasoiGame extends Game {
  constructor(options = {}) {
    super({ ...options, name: 'Ma Sói' });
    this.threadID = String(this.threadID);
    this.masterID = String(this.masterID);
    this.prefix = options.prefix || '!';

    if (options.isResume) {
      this.timeout = { ...gameConfig.timeout };
      this.processedMessageIDs = new Set();
      return;
    }

    if (!this.isGroup && options.param?.[0] !== 'test') {
      this.sendMessage('⚠️ Trò chơi Ma Sói chỉ có thể được tạo trong Nhóm Chat!', this.threadID);
      return;
    }

    // Xử lý lệnh test 1 người
    if (options.param?.[0] === 'test') {
      this.setup = dataSetup(gameConfig.setups[0]);
      this.state = new StateManager([State.PLAY]);
      this.world = new World.Normal({ game: this });
      this.timeout = { ...gameConfig.timeout };
      this.isTest = true;
      this.participants = [String(options.masterID), 'bot_dummy_1', 'bot_dummy_2', 'bot_dummy_3'];
      this.participantNames = {
        [String(options.masterID)]: options.masterName || 'Chủ phòng',
        'bot_dummy_1': 'Người Dân 1 (Bot)',
        'bot_dummy_2': 'Người Dân 2 (Bot)',
        'bot_dummy_3': 'Người Dân 3 (Bot)'
      };

      try {
        this.startTest(options.masterID);
      } catch (e) {
        console.error('[MaSói Test Error]:', e);
      }
      return;
    }

    if (options.param?.[0] === 'info') {
      const indexVillage = Number(options.param[1]) - 1;
      if (!options.param[1]) {
        return this.sendMessage(`📌 Cú pháp: ${this.prefix}masoi info [Mã làng]`, this.threadID);
      }
      if (!gameConfig.setups[indexVillage]) {
        return this.sendMessage(`❌ Không tìm thấy làng với mã số ${options.param[1]}!`, this.threadID);
      }
      let msg = `📜 THÔNG TIN CÁC NHÂN VẬT TRONG LÀNG [${gameConfig.setups[indexVillage].name}]:\n`;
      for (const i in gameConfig.setups[indexVillage].roles) {
        if (gameConfig.setups[indexVillage].roles[i] === 0) continue;
        msg += `• ${vietsub(i)}: ${gameConfig.setups[indexVillage].roles[i]} người\n`;
      }
      return this.sendMessage(msg, this.threadID);
    }

    const indexVillage = Number(options.param?.[0]) - 1;
    if (!options.param?.[0] || isNaN(indexVillage)) {
      let body = `🐺 [==== GAME MA SÓI ZALO ====] 🐺\n` +
        `📖 Cú pháp tạo làng: ${this.prefix}masoi [Mã làng]\n\n` +
        `📋 DANH SÁCH CÁC LÀNG HIỆN CÓ:\n` +
        gameConfig.setups.map((setup, index) => {
          const { name, roles } = dataSetup(setup);
          return `${symbols[index + 1]}. ${name} (${roles.length} người)\n`;
        }).join('') +
        `\n🔍 Xem chi tiết nhân vật: ${this.prefix}masoi info [Mã làng]`;
      return this.sendMessage(body, this.threadID);
    }

    if (!gameConfig.setups[indexVillage]) {
      return this.sendMessage(`❌ Không tìm thấy làng với mã số ${options.param[0]}!`, this.threadID);
    }

    this.setup = dataSetup(gameConfig.setups[indexVillage]);
    this.state = new StateManager([State.SETUP, State.PLAY]);
    this.world = new World.Normal({ game: this });
    this.timeout = { ...gameConfig.timeout };
    this.participants = [this.masterID]; // Chủ phòng tự động tham gia
    this.participantNames = {
      [this.masterID]: options.masterName || 'Chủ phòng'
    };
    this.processedMessageIDs = new Set();

    this.sendMessage(
      `🐺 [==== GAME MA SÓI ZALO ====] 🐺\n` +
      `🛡 Làng: ${this.setup.name}\n` +
      `💎 Số lượng người chơi cần: ${this.setup.roles.length} người\n` +
      `👤 Chủ phòng: ${this.participantNames[this.masterID]}\n` +
      `────────────────────\n` +
      `👉 Mọi người hãy chat "ready" hoặc "join" để vào chơi!\n` +
      `👉 Chat "out!" để rời phòng\n` +
      `👉 Chat "end!" để hủy bàn (chỉ chủ phòng)\n` +
      `────────────────────\n` +
      `🔴 Số người đã sẵn sàng: ${this.participants.length}/${this.setup.roles.length}`
    );

    // Gửi tin nhắn chào mừng cho chủ phòng trong DM
    this.sendMessage(
      `🐺 Chào bạn! Bạn vừa tạo phòng Ma Sói [${this.setup.name}]. Khi bắt đầu, vai trò và chức năng ban đêm của bạn sẽ được gửi riêng tại đây!`,
      this.masterID
    );
  }

  // Khởi động chế độ test nhanh 1 người thật + 3 bot giả lập
  async startTest(masterID) {
    const sMasterID = String(masterID);
    const masterName = this.participantNames[sMasterID] || 'Chủ phòng';
    await this.sendMessage(`🐺 [CHẾ ĐỘ TEST] Khởi động test Ma Sói với người chơi: ${masterName}!`);

    const roles = shuffle(this.setup.roles);
    this.world.items = [];

    // Gán role cho masterID là Sói để trải nghiệm trọn vẹn
    let masterRoleIndex = roles.indexOf('Werewolf');
    if (masterRoleIndex === -1) masterRoleIndex = 0;
    const temp = roles[0];
    roles[0] = roles[masterRoleIndex];
    roles[masterRoleIndex] = temp;

    this.participants.forEach((id, index) => {
      const PlayerRole = Role[roles[index]] || Role.Villager;
      const name = this.participantNames[id] || `Bot ${index}`;
      this.world.add(
        new PlayerRole({
          index,
          world: this.world,
          name,
          threadID: id,
          privateThreadID: id
        })
      );
    });

    const masterPlayer = this.world.items[0];
    await this.sendMessage(guide(masterPlayer), masterPlayer.threadID);

    await this.sendMessage(
      `🐺 [CHẾ ĐỘ TEST] Game bắt đầu sau 5 giây! Kiểm tra tin nhắn riêng với Bot để nhận vai trò.`,
      this.threadID
    );

    await asyncWait(5000);
    this.world.startLoop();
  }

  async onMessage(message, reply) {
    const body = (message.body || message.text || '').trim();
    if (!body) return;

    // Lệnh hủy game từ chủ phòng
    if (body.toLowerCase() === 'end!') {
      if (String(message.senderID) === this.masterID) {
        await this.sendMessage('🛑 Chủ phòng đã hủy bàn chơi Ma Sói!', this.threadID);
        await this.clean();
        return;
      }
    }

    if (this.state.is(State.SETUP)) {
      await this.stateSetup(message);
    } else if (this.state.is(State.PLAY)) {
      await this.statePlay(message, reply);
    }
  }

  async stateSetup(message) {
    const body = (message.body || message.text || '').trim().toLowerCase();
    const senderID = String(message.senderID);
    const isReadyCmd = ['ready', 'join', 'vao', 'tham gia', 'sẵn sàng', 'san sang'].includes(body);

    if (body === 'out!') {
      const idx = this.participants.indexOf(senderID);
      if (idx !== -1) {
        if (senderID === this.masterID) {
          await this.sendMessage('🛑 Chủ phòng đã rời bàn, hủy ván đấu!', this.threadID);
          return this.clean();
        }
        this.participants.splice(idx, 1);
        delete this.participantNames[senderID];
        return this.sendMessage(
          `👋 Người chơi đã rời phòng!\n🔴 Còn lại: ${this.participants.length}/${this.setup.roles.length}`,
          this.threadID
        );
      }
      return;
    }

    if (!isReadyCmd) return;

    if (this.participants.includes(senderID)) {
      return this.sendMessage('⚠️ Bạn đã ở trong danh sách sẵn sàng rồi!', this.threadID);
    }

    if (this.participants.length >= this.setup.roles.length) {
      return this.sendMessage('🚫 Phòng đã đủ người, vui lòng chờ ván sau!', this.threadID);
    }

    this.participants.push(senderID);
    const userName = message.senderName || message.name || `Người chơi ${this.participants.length}`;
    this.participantNames[senderID] = userName;

    // Gửi tin nhắn chào mừng trong tin nhắn riêng
    this.sendMessage(
      `🐺 Bạn đã tham gia ván Ma Sói tại nhóm! Hãy chú ý tin nhắn riêng từ Bot để nhận vai trò bí mật khi game bắt đầu.`,
      senderID
    );

    await this.sendMessage(
      `✅ [ ${userName} ] đã sẵn sàng tham gia!\n` +
      `⌛️ Số người hiện tại: ${this.participants.length}/${this.setup.roles.length}`,
      this.threadID
    );

    // Khi đã đủ người tham gia thì tự động bắt đầu
    if (this.participants.length === this.setup.roles.length) {
      await this.startGame();
    }
  }

  async startGame() {
    this.state.next(); // Chuyển sang State.PLAY
    await this.sendMessage(
      `🎉 ĐÃ ĐỦ ${this.setup.roles.length} NGƯỜI CHƠI!\n` +
      `🐺 Hệ thống đang tiến hành bốc thăm phân chia vai trò ngẫu nhiên...`,
      this.threadID
    );

    const roles = shuffle(this.setup.roles);
    this.world.items = [];

    for (let index = 0; index < this.participants.length; index++) {
      const id = this.participants[index];
      const roleName = roles[index] || 'Villager';
      const PlayerRole = Role[roleName] || Role.Villager;
      const userName = this.participantNames[id] || `Người chơi ${index + 1}`;

      const player = this.world.add(
        new PlayerRole({
          index,
          world: this.world,
          name: userName,
          threadID: id,
          privateThreadID: id
        })
      );

      // Gửi thẻ vai trò riêng cho người chơi vào tin nhắn cá nhân (DM)
      await this.sendMessage(guide(player), id);
    }

    // Thông báo danh sách đồng đội cho toàn bộ phe Sói
    const werewolves = this.world.items.filter(p => p.party === Party.WEREWOLF);
    if (werewolves.length > 0) {
      const wolfNames = werewolves.map(w => w.name).join(', ');
      for (const wolf of werewolves) {
        await this.sendMessage(
          `🐺 [HANG SÓI BÍ MẬT]\n` +
          `────────────────────\n` +
          `» Đồng đội Ma Sói của bạn: [ ${wolfNames} ]\n` +
          `» Vào ban đêm, hãy nhắn tin số thứ tự người bạn muốn cắn tại đây.\n` +
          `» Khi một đồng đội chọn mục tiêu, bot sẽ cập nhật ngay cho bạn!`,
          wolf.threadID
        );
      }
    }

    let balanceScore = 0;
    for (const role of this.setup.roles) {
      balanceScore += (Data[role]?.score || 0);
    }

    await this.sendMessage(
      this.timing({
        message: `⚖ Điểm cân bằng của làng: ${balanceScore}\n` +
          `📖 HƯỚNG DẪN TƯƠNG TÁC:\n` +
          `• Trong nhóm: chat "status" để xem ai còn sống\n` +
          `• Trong tin nhắn riêng: chat "pass" để bỏ qua lượt chọn\n` +
          `────────────────────\n` +
          `Mọi người hãy kiểm tra tin nhắn riêng của Bot. Trò chơi sẽ bắt đầu sau`,
        time: this.timeout.DELAY_STARTGAME,
        left: false
      })
    );

    await asyncWait(this.timeout.DELAY_STARTGAME);
    this.world.startLoop();
  }

  async statePlay(message, reply) {
    const body = (message.body || message.text || '').trim();
    const lower = body.toLowerCase();
    const senderID = String(message.senderID);
    const isGroupMsg = String(message.threadID) === String(this.threadID);

    // Lệnh xem trạng thái sống/chết
    if (lower === 'status') {
      return this.sendStatus(message.threadID);
    }

    // Tìm player tương ứng với sender
    const player = this.world.items.find(p => String(p.threadID) === senderID);

    // Lệnh xem lại vai trò
    if (lower === 'help' || lower === 'role') {
      if (player) {
        await this.sendMessage(guide(player), player.threadID);
        if (isGroupMsg) {
          await this.sendMessage(`📩 Đã gửi lại thông tin vai trò vào tin nhắn riêng cho bạn!`, this.threadID);
        }
      }
      return;
    }

    // Nếu người chơi nhắn tin trong kênh riêng (Direct Message với Bot)
    if (!isGroupMsg && player) {
      // Nếu là Sói và đang chat trò chuyện tại Hang Sói ảo
      if (player.party === Party.WEREWOLF && !player.died && !player.resolve?.ability) {
        const otherWolves = this.world.items.filter(w => w.party === Party.WEREWOLF && !w.died && String(w.threadID) !== senderID);
        for (const w of otherWolves) {
          await this.sendMessage(`🐺 [Hang Sói - ${player.name}]: ${body}`, w.threadID);
        }
      }

      // Chuyển tiếp tin nhắn để giải quyết chức năng đêm (Ability / Vote)
      await player.onMessage({ body }, reply);
    }
  }

  async migratePlayerToWerewolf(player) {
    player.party = Party.WEREWOLF;
    await this.sendMessage(
      `⚠️ CẢNH BÁO NGUY HIỂM:\n` +
      `Bạn đã bị Sói Nguyền lây nhiễm và chính thức trở thành MA SÓI!\n` +
      `Từ đêm nay, bạn sẽ thức dậy và đi săn cùng Bầy Sói!`,
      player.threadID
    );

    // Thông báo cho các con sói khác
    const otherWolves = this.world.items.filter(w => w.party === Party.WEREWOLF && String(w.threadID) !== String(player.threadID));
    for (const w of otherWolves) {
      await this.sendMessage(
        `🐺 [BẦY SÓI] Người chơi [ ${player.name} ] vừa bị nguyền và đã gia nhập Bầy Sói của chúng ta!`,
        w.threadID
      );
    }
  }

  listPlayer(filter = {}) {
    let text = '';
    for (let index = 0; index < this.world.items.length; index++) {
      const player = this.world.items[index];
      let pass = true;
      for (const key in filter) {
        if (player[key] !== filter[key]) {
          pass = false;
          break;
        }
      }
      if (pass) {
        text += `${symbols[index + 1]}. ${player.name}${player.died ? ' 💀 (Đã chết)' : ' ❤️'}\n`;
      }
    }
    return text;
  }

  async sendStatus(threadID = this.threadID) {
    await this.sendMessage(
      `📋 DANH SÁCH THÀNH VIÊN TRONG LÀNG:\n────────────────────\n${this.listPlayer()}`,
      threadID
    );
  }

  async sendMessage(message, targetID = this.threadID) {
    const sTargetID = String(targetID);
    const isDirect = sTargetID !== String(this.threadID);
    return await sendMessage(message, sTargetID, isDirect);
  }

  timing({ message = '', time = 0, left = true } = {}) {
    if (time < 0) time = 0;
    const seconds = Math.floor(time / 1000);
    return `${message} (${seconds}s)`;
  }

  async clean() {
    if (global.gameManager) {
      await global.gameManager.clean(this.threadID);
    }
  }
};
