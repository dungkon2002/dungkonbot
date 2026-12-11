export default {
  name: 'emo',
  aliases: ['emoticon', 'icon'],
  category: 'Giải trí',
  description: 'Gửi biểu tượng cảm xúc Zalo (emoticon builtin).',
  usage: '!emo <tên icon hoặc ký hiệu (vd: showlove, cake, beer, ;-D)>',
  cooldownMs: 2000,
  hasPermssion: 0,

  async execute({ reply, sendEmoticon, args, config }) {
    if (args.length === 0) {
      await reply(
        `😊 Các icon phổ biến:\nshowlove, beer, coffee, rose, cake, heart, punch, loveu, thanks, ok, weak, strong, ;-D, :v, :3...\n\n👉 Cú pháp: ${config.prefix}emo <tên icon>`,
      );
      return;
    }

    const inputName = args[0].trim();
    try {
      await sendEmoticon(inputName);
    } catch (err) {
      await reply(`❌ Biểu tượng "${inputName}" không được nhận diện! Thử: showlove, heart, cake, beer...`);
    }
  },
};

