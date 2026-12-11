export default {
  name: 'dice',
  aliases: ['roll', 'xucxac', 'lac'],
  category: 'Giải trí',
  description: 'Lắc xúc xắc may mắn (1-6) hoặc quay số ngẫu nhiên.',
  usage: '!dice [số tối đa]',
  cooldownMs: 2000,
  hasPermssion: 0,

  async execute({ reply, args, event }) {
    let max = 6;
    if (args.length > 0 && !Number.isNaN(Number(args[0]))) {
      max = Math.max(2, Math.floor(Number(args[0])));
    }

    const result = Math.floor(Math.random() * max) + 1;
    const icons = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    const diceIcon = max === 6 ? ` ${icons[result - 1]}` : '';

    const name = event.senderName || 'Bạn';
    await reply(`🎲 ${name} đã lắc xúc xắc (1 - ${max}) và ra kết quả:${diceIcon} [ ${result} ] !`);
  },
};

