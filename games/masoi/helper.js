const fs = require('fs');
const path = require('path');
const { Data } = require('./constant');
const { Party } = require('./enum');

function deepExtend(target, ...sources) {
  for (const src of sources) {
    if (!src || typeof src !== 'object') continue;
    for (const key of Object.keys(src)) {
      if (src[key] && typeof src[key] === 'object' && !Array.isArray(src[key])) {
        if (!target[key] || typeof target[key] !== 'object') target[key] = {};
        deepExtend(target[key], src[key]);
      } else {
        target[key] = src[key];
      }
    }
  }
  return target;
}

const random = (start, end) => {
  return Math.floor(Math.random() * (end - start + 1) + start);
};

const exampleConfig = require('./gameConfig.example');
const localConfigPath = path.join(__dirname, 'werewolfConfig.js');
let gameConfig;

if (fs.existsSync(localConfigPath)) {
  try {
    gameConfig = deepExtend({}, exampleConfig, require(localConfigPath));
  } catch (_) {
    gameConfig = { ...exampleConfig };
  }
} else {
  gameConfig = { ...exampleConfig };
}

const symbols = {
  0: '0', 1: '1', 2: '2', 3: '3', 4: '4',
  5: '5', 6: '6', 7: '7', 8: '8', 9: '9'
};

for (let i = 10; i <= 1000; i++) {
  let number = i;
  symbols[i] = '';
  while (number > 0) {
    symbols[i] = symbols[number % 10] + symbols[i];
    number = Math.floor(number / 10);
  }
}

const randomItem = arr => {
  return arr[random(0, arr.length - 1)];
};

const dataSetup = setup => {
  const roles = [];
  for (let role in setup.roles) {
    roles.push(...new Array(setup.roles[role]).fill(role));
  }
  return {
    name: setup.name,
    roles,
    org: setup
  };
};

const vietsub = (role) => {
  if (!role) return '';
  role = String(role).toLowerCase();
  role = role.replace('villager', 'Dân làng')
    .replace('werewolf', 'Ma sói')
    .replace('mayor', 'Thị trưởng')
    .replace('diseased', 'Người bệnh')
    .replace('apprentice', 'Tiên tri tập sự')
    .replace('minion', 'Kẻ phản bội')
    .replace('bodyguard', 'Bảo vệ')
    .replace('cupid', 'Thần tình yêu')
    .replace('evilseer', 'Evilseer')
    .replace('fruitbrute', 'Sói ăn chay')
    .replace('goodseer', 'Tiên tri')
    .replace('hunter', 'Thợ săn')
    .replace('investigator', 'Thám tử')
    .replace('lycan', 'Người sói')
    .replace('oldman', 'Ông già')
    .replace('tanner', 'Chán đời')
    .replace('witch', 'Phù thủy')
    .replace('neutral', 'Trung lập')
    .replace('pacifist', 'Người hòa bình')
    .replace('cursedwolf', 'Sói Nguyền');
  return role.toUpperCase();
};

const guide = role => {
  const roleName = role.constructor.name;
  const roleData = Data[roleName];

  if (!roleData) return { body: `⚠️ Không tìm thấy dữ liệu cho vai trò [${roleName}]` };

  const { party, description, advice, image } = roleData;
  let partyName = 'VILLAGER';
  for (const pName in Party) {
    if (party === Party[pName]) {
      partyName = pName;
      break;
    }
  }

  const body = `🎭 VAI TRÒ CỦA BẠN: ${vietsub(roleName)}\n` +
    `🚩 Phe: ${vietsub(partyName)} (có thể thay đổi khi trúng nguyền)\n` +
    `📜 Mô tả: ${description}\n` +
    `💡 Lời khuyên: ${advice}`;

  if (image && fs.existsSync(image)) {
    return {
      body,
      attachment: image
    };
  }
  return { body };
};

const sendMessage = async (message, threadID, isDirect = false) => {
  const api = global.api || global.client?.api;
  if (!api) {
    console.warn('[MaSói] API chưa sẵn sàng để gửi tin nhắn:', message);
    return null;
  }

  const sThreadID = String(threadID);

  try {
    if (typeof message === 'string') {
      return await api.sendText(message, sThreadID, { direct: isDirect });
    }

    if (message && typeof message === 'object') {
      const text = message.body || message.text || message.msg || '';
      const photo = message.attachment || message.image;

      if (photo && (typeof photo === 'string' || Buffer.isBuffer(photo))) {
        try {
          return await api.sendPhoto(photo, sThreadID, { direct: isDirect, caption: text });
        } catch (photoErr) {
          console.warn('[MaSói] Gửi ảnh thất bại, chuyển sang gửi text:', photoErr.message);
          return await api.sendText(text, sThreadID, { direct: isDirect });
        }
      }

      if (text) {
        return await api.sendText(text, sThreadID, { direct: isDirect });
      }
    }
  } catch (err) {
    console.error(`[MaSói Error] Không thể gửi tin nhắn tới ${sThreadID} (direct=${isDirect}):`, err.message);
  }
  return null;
};

const asyncWait = async time => new Promise(resolve => setTimeout(resolve, time));

module.exports = {
  gameConfig,
  symbols,
  randomItem,
  dataSetup,
  guide,
  vietsub,
  sendMessage,
  asyncWait
};
