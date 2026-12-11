import dns from 'node:dns';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { botConfig } from './config.js';
import { CommandLoader } from './loader.js';
import { MessageDispatcher } from './dispatcher.js';
import { logger, colors } from './logger.js';
import { recordBotMessage } from './commands/general/go.js';
import { connectWithFca, normalizeFcaType } from './core/fcaAdapter.js';

// Ưu tiên IPv4 để tránh lỗi kết nối mạng
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}

const ROOT_DIR = fileURLToPath(new URL('./', import.meta.url));

async function startBot() {
  const fcaType = normalizeFcaType(botConfig.fca?.type);
  logger.banner({
    botName: botConfig.botName,
    prefix: botConfig.prefix,
    adminIds: botConfig.adminIds,
  });
  logger.system(`Chế độ FCA đang chọn: ${colors.yellow}${fcaType.toUpperCase()}${colors.reset} (${fcaType === 'ios' ? 'zca_ios-main' : 'api-zalo'})`);

  // Nạp toàn bộ lệnh
  const loader = new CommandLoader();
  await loader.loadAll();

  // Khởi tạo kết nối Zalo theo FCA đã cấu hình ('web' hoặc 'ios')
  const connection = await connectWithFca({
    botConfig,
    logger,
    colors,
    recordBotMessage,
    rootDir: ROOT_DIR,
  });
  const { ownId, adaptedApi } = connection;

  if (ownId && !botConfig.adminIds.map(String).includes(String(ownId))) {
    botConfig.adminIds.push(String(ownId));
  }
  logger.auth(`Đăng nhập hoàn tất! UID Bot: ${colors.green}${ownId}${colors.reset}`);
  logger.auth(`Danh sách Admin: [${colors.yellow}${botConfig.adminIds.join(', ')}${colors.reset}]`);

  // Khởi tạo Dispatcher
  const dispatcher = new MessageDispatcher({ api: adaptedApi, loader, config: botConfig });

  // Khởi chạy các tác vụ nền onLoad của các lệnh nếu có (giftcode, nongtrai,...)
  for (const cmd of loader.list()) {
    if (typeof cmd.onLoad === 'function') {
      try {
        await cmd.onLoad({ api: adaptedApi, loader, config: botConfig });
      } catch (onLoadErr) {
        logger.error(`Lỗi onLoad (${cmd.name}):`, onLoadErr.message);
      }
    }
  }

  // Khởi động Listener và gắn sự kiện
  connection.startAndAttach({
    dispatcher,
    onConnected: () => {
      logger.success(`${colors.bold}${botConfig.botName.toUpperCase()}${colors.reset} [${fcaType.toUpperCase()}] đã sẵn sàng nhận lệnh, gửi Voice audio & Video! ✨`);

      // Gửi thông báo hoàn tất nếu vừa khởi động lại từ lệnh !reset
      try {
        const noticePath = fileURLToPath(new URL('./data/restart_notice.json', import.meta.url));
        if (fs.existsSync(noticePath)) {
          const noticeData = JSON.parse(fs.readFileSync(noticePath, 'utf8'));
          fs.unlinkSync(noticePath);
          if (noticeData && noticeData.targetId && Date.now() - (noticeData.timestamp || 0) < 120000) {
            setTimeout(async () => {
              try {
                await adaptedApi.sendText(
                  '✅ Bot đã khởi động lại hoàn tất và đã online trở lại! ✨',
                  String(noticeData.targetId),
                  { direct: !noticeData.isGroup }
                );
              } catch {
                // Bỏ qua lỗi gửi tin thông báo
              }
            }, 1500);
          }
        }
      } catch {
        // Bỏ qua lỗi đọc file notice
      }
    },
  });

  // Thoát an toàn
  const handleExit = async () => {
    console.log('\n🛑 Đang dừng Bot...');
    try {
      await connection.stop?.();
    } catch {
      // ignore
    }
    process.exit(0);
  };

  process.on('SIGINT', handleExit);
  process.on('SIGTERM', handleExit);
}

function runSupervisor() {
  let workerChild = null;
  let isStopping = false;

  const handleSignal = () => {
    isStopping = true;
    if (workerChild) {
      try {
        workerChild.kill('SIGINT');
      } catch {}
    }
    process.exit(0);
  };

  process.on('SIGINT', handleSignal);
  process.on('SIGTERM', handleSignal);

  function startChild() {
    workerChild = spawn(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], {
      cwd: fileURLToPath(new URL('.', import.meta.url)),
      stdio: 'inherit',
      env: {
        ...process.env,
        BOT_WORKER: 'true',
      },
    });

    workerChild.on('exit', (code, signal) => {
      if (isStopping) {
        process.exit(code ?? 0);
        return;
      }

      // Code 42: Tín hiệu khởi động lại từ lệnh !reset
      if (code === 42) {
        console.log(`\n${colors.cyan}════════════════════════════════════════════════════════${colors.reset}`);
        console.log(`${colors.yellow}🔄 NHẬN LỆNH RESET: Đang tự động nạp & chạy lại Bot...${colors.reset}`);
        console.log(`${colors.cyan}════════════════════════════════════════════════════════${colors.reset}\n`);
        setTimeout(startChild, 1000);
      } else {
        process.exit(code ?? 0);
      }
    });
  }

  startChild();
}

// Nếu chưa phải là tiến trình Worker con và không có cờ --no-supervisor -> Chạy Supervisor để hỗ trợ !reset
if (process.env.BOT_WORKER !== 'true' && !process.argv.includes('--no-supervisor')) {
  runSupervisor();
} else {
  startBot().catch((err) => {
    console.error('\n❌ Lỗi khởi động Bot:', err.message);
    process.exit(1);
  });
}
