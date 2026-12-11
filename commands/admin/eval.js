import { inspect } from 'node:util';

export default {
  name: 'eval',
  aliases: ['e'],
  category: 'Quản trị',
  hasPermssion: 4,
  adminOnly: true,
  description: 'Thực thi mã JavaScript trực tiếp trên bot (Chỉ Admin).',
  usage: '!eval <mã JavaScript>',
  cooldownMs: 0,

  async execute({ api, reply, args, event, config, loader }) {
    if (args.length === 0) {
      await reply('❌ Vui lòng nhập biểu thức JavaScript cần chạy!');
      return;
    }

    const code = args.join(' ');
    try {
      // Đóng gói môi trường an toàn hơn
      const asyncEval = new Function('api', 'reply', 'event', 'config', 'loader', 'require', `return (async () => { return ${code}; })()`);
      const output = await asyncEval(api, reply, event, config, loader);
      const str = inspect(output, { depth: 2, maxArrayLength: 20 });
      await reply(`✅ Kết quả:\n${str.slice(0, 1500)}`);
    } catch (err) {
      await reply(`❌ Lỗi thực thi:\n${err.message}`);
    }
  },
};

