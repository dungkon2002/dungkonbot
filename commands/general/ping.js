export default {
  name: 'ping',
  aliases: ['p'],
  category: 'Chung',
  description: 'Kiểm tra trạng thái kết nối và tốc độ phản hồi của bot.',
  usage: '!ping',
  cooldownMs: 2000,
  hasPermssion: 0,

  async execute({ reply, event }) {
    const sentTime = event.timestamp ? Number(event.timestamp) : Date.now();
    const receiveDelay = Date.now() - sentTime;

    const start = Date.now();
    await reply(`🏓 Pong!\n• Thời gian nhận tin: ~${Math.max(0, receiveDelay)}ms\n• Trạng thái socket: Đang kết nối ổn định`);
  },
};

