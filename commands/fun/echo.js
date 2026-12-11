export default {
  name: 'echo',
  aliases: ['say', 'nhai'],
  category: 'Giải trí',
  description: 'Lặp lại văn bản bạn nhập vào.',
  usage: '!echo <văn bản>',
  cooldownMs: 1500,
  hasPermssion: 0,

  async execute({ reply, args }) {
    if (args.length === 0) {
      await reply('❌ Vui lòng nhập nội dung cần lặp lại! Ví dụ: !echo Xin chào bạn');
      return;
    }
    const text = args.join(' ');
    await reply(`📢 ${text}`);
  },
};

