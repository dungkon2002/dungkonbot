import os from 'node:os';

function formatDuration(totalSeconds) {
  const sec = Math.floor(Math.max(0, totalSeconds));
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  const seconds = Math.floor(sec % 60);

  const parts = [];
  if (days > 0) parts.push(`${days} ngày`);
  if (hours > 0 || days > 0) parts.push(`${hours} giờ`);
  if (minutes > 0 || hours > 0 || days > 0) parts.push(`${minutes} phút`);
  parts.push(`${seconds} giây`);
  return parts.join(' ');
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${mb.toFixed(2)} MB`;
}

export default {
  name: 'uptime',
  aliases: ['up', 'upt', 'status', 'sysinfo'],
  category: 'Hệ thống',
  description: 'Xem thời gian hoạt động và thông số chi tiết hệ thống của bot.',
  usage: '!uptime',
  cooldownMs: 2000,
  hasPermssion: 0,

  async execute({ reply, api, loader, config, event }) {
    // 1. Tính toán thời gian hoạt động
    const botSec = process.uptime();
    const sysSec = os.uptime();
    const botUptime = formatDuration(botSec);
    const sysUptime = formatDuration(sysSec);
    const bootTime = new Date(Date.now() - botSec * 1000).toLocaleString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour12: false,
    });

    // 2. Tính toán RAM
    const mem = process.memoryUsage();
    const botRss = formatBytes(mem.rss);
    const botHeap = `${formatBytes(mem.heapUsed)} / ${formatBytes(mem.heapTotal)}`;
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const memPercent = ((usedMem / totalMem) * 100).toFixed(1);

    // 3. Thông số phần cứng & Hệ điều hành
    const cpuModel = os.cpus()[0]?.model?.trim() || 'N/A';
    const cpuCores = os.cpus().length;
    const platformMap = {
      win32: 'Windows',
      linux: 'Linux',
      darwin: 'macOS',
    };
    const platformName = platformMap[os.platform()] || os.platform();
    const osInfo = `${platformName} (${os.arch()}) ${os.release()}`;

    // 4. Thông số Bot & Kết nối
    const botName = config?.botName || 'Zalo Assistant Bot';
    const prefix = config?.prefix || '!';
    const ownId = api.getOwnId?.() || 'N/A';
    const totalCmds = loader?.commands?.size ?? (loader?.list ? loader.list().length : 0);
    const pingMs = Math.max(0, Date.now() - (Number(event?.timestamp) || Date.now()));

    const lines = [
      `⏱️ TRẠNG THÁI HỆ THỐNG & UPTIME`,
      `═════════════════════════════`,
      `🕒 THỜI GIAN HOẠT ĐỘNG:`,
      `• Uptime Bot: ${botUptime}`,
      `• Khởi chạy lúc: ${bootTime}`,
      `• Uptime Máy chủ: ${sysUptime}`,
      ``,
      `💾 BỘ NHỚ RAM:`,
      `• Bot RAM (RSS): ${botRss}`,
      `• Heap Node.js: ${botHeap}`,
      `• RAM Hệ thống: ${formatBytes(usedMem)} / ${formatBytes(totalMem)} (${memPercent}%)`,
      ``,
      `🖥️ THÔNG SỐ PHẦN CỨNG:`,
      `• CPU: ${cpuModel}`,
      `• Số nhân CPU: ${cpuCores} Cores`,
      `• Hệ điều hành: ${osInfo}`,
      `• Máy chủ: ${os.hostname()}`,
      `• Nền tảng: Node.js ${process.version} (PID: ${process.pid})`,
      ``,
      `🤖 THÔNG TIN BOT:`,
      `• Tên Bot: ${botName}`,
      `• Bot UID: ${ownId}`,
      `• Tổng số lệnh: ${totalCmds} lệnh sẵn sàng`,
      `• Tiền tố: ${prefix}`,
      `• Độ trễ (Ping): ~${pingMs}ms`,
      `• Trạng thái: 🟢 Đang hoạt động (Web WebSocket Live)`,
    ];

    await reply(lines.join('\n'));
  },
};
