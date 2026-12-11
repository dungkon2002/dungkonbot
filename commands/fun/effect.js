export const EFFECT_KEYWORDS = Object.freeze({
  11: '/-showlove',
  64: '/-beer',
  65: '/-coffee',
  66: '/-rose',
  67: '/-fade',
  68: '/-bd',
  69: '/-bome',
  70: '/-cake',
  71: '/-heart',
  72: '/-break',
  73: '/-shit',
  74: '/-li',
  75: '/-strong',
  76: '/-weak',
  77: '/-ok',
  78: '/-v',
  79: '/-thanks',
  80: '/-punch',
  81: '/-share',
  82: '_()_',
  83: '/-no',
  84: '/-bad',
  85: '/-loveu',
});

export default {
  name: 'effect',
  aliases: ['eff', 'hieuung'],
  category: 'Giải trí',
  description: 'Gửi hiệu ứng màn hình đặc biệt của Zalo (bắn tim, pháo hoa, bia, bánh kem...).',
  usage: '!effect <tên hiệu ứng | list>',
  cooldownMs: 2500,
  hasPermssion: 0,

  async execute({ reply, sendEffect, args, config }) {
    const listEffects = Object.values(EFFECT_KEYWORDS).map((k) => k.replace('/-', ''));

    if (args.length === 0 || args[0].toLowerCase() === 'list') {
      const effectListStr = listEffects.join(', ');
      await reply(
        `✨ DANH SÁCH 24 HIỆU ỨNG MÀN HÌNH ZALO:\n${effectListStr}\n\n👉 Cú pháp gửi: ${config.prefix}effect <tên>\nVí dụ: ${config.prefix}effect heart hoặc ${config.prefix}effect beer`,
      );
      return;
    }

    const inputName = args[0].toLowerCase().trim();
    try {
      await sendEffect(inputName);
      // Gửi kèm tin nhắn xác nhận
      await reply(`✨ Đã thả hiệu ứng: [${inputName}]`);
    } catch (err) {
      await reply(`❌ Hiệu ứng "${inputName}" không hợp lệ!\nGõ "${config.prefix}effect list" để xem toàn bộ 24 hiệu ứng.`);
    }
  },
};
