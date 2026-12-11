export default {
  name: 'reload',
  aliases: ['load', 'rl'],
  category: 'Quản trị',
  hasPermssion: 4,
  adminOnly: true,
  description: 'Tải lại (hot reload) hoặc gỡ bỏ lệnh tạm thời trong phiên chạy hiện tại (Chỉ Admin)',
  usage: '!reload [all | <tên lệnh> | unload <tên lệnh> | unload all]',
  cooldownMs: 1500,

  async execute({ api, reply, args, loader, config, userPermission, senderId }) {
    const adminIds = (config?.adminIds || []).map(String);
    const isBotAdmin = Number(userPermission) >= 4 || adminIds.includes(String(senderId));

    if (!isBotAdmin) {
      return reply('⛔ [Admin] Bạn không đủ quyền hạn để sử dụng lệnh reload!');
    }

    if (!loader) {
      return reply('❌ Không tìm thấy đối tượng CommandLoader của hệ thống!');
    }

    const firstArg = (args[0] || '').toLowerCase().trim();

    // =========================================================================
    // 1. GỠ BỎ LỆNH (UNLOAD): !reload unload all HOẶC !reload unload <tên lệnh>
    // =========================================================================
    if (firstArg === 'unload' || firstArg === 'remove' || firstArg === 'del' || firstArg === 'go') {
      const secondArg = (args[1] || '').toLowerCase().trim();

      // Trường hợp: !reload unload all -> gỡ toàn bộ lệnh (chỉ giữ lại reload)
      if (secondArg === 'all' || secondArg === 'tatca') {
        const res = loader.unloadAll();
        return reply(
          `🛑 [UNLOAD ALL] Đã gỡ bỏ toàn bộ ${res.count} lệnh khỏi phiên chạy hiện tại!\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `💡 Chỉ giữ lại lệnh "!reload" để bạn có thể nạp lại bất kỳ lúc nào bằng lệnh: !reload all`
        );
      }

      const targets = args.slice(1);
      if (targets.length === 0) {
        return reply(
          `⚠️ Vui lòng chỉ định tên lệnh muốn gỡ bỏ!\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `👉 Gỡ 1 hoặc nhiều lệnh: ${config?.prefix || '!'}reload unload <tên lệnh 1> [tên lệnh 2]...\n` +
          `👉 Gỡ toàn bộ lệnh: ${config?.prefix || '!'}reload unload all`
        );
      }

      const successList = [];
      const errorList = [];

      for (const rawName of targets) {
        const cleanName = rawName.replace(/^[!/]/, '').trim();
        if (!cleanName) continue;
        const res = loader.unload(cleanName);
        if (res.success) {
          successList.push(`!${res.name}`);
        } else {
          errorList.push(`• !${cleanName}: ${res.error}`);
        }
      }

      let msg = `🗑️ [GỠ BỎ LỆNH TẠM THỜI]\n━━━━━━━━━━━━━━━━━━━━\n`;
      if (successList.length > 0) {
        msg += `✅ Đã gỡ bỏ thành công ${successList.length} lệnh: ${successList.join(', ')}\n`;
        msg += `💡 Các lệnh này sẽ tạm ngưng hoạt động ở phiên hiện tại cho đến khi được reload lại.\n`;
      }
      if (errorList.length > 0) {
        msg += `⚠️ Thất bại:\n${errorList.join('\n')}\n`;
      }
      return reply(msg.trim());
    }

    // =========================================================================
    // 2. NẠP TOÀN BỘ LỆNH: !reload all HOẶC !reload (không truyền tham số)
    // =========================================================================
    if (!firstArg || firstArg === 'all' || firstArg === 'tatca') {
      await reply('🔄 Đang nạp lại toàn bộ danh sách lệnh...');
      try {
        const count = await loader.loadAll({ api, config });
        const installed = loader.lastInstalledPackages || [];
        let replyMsg = `✅ Đã nạp lại thành công toàn bộ ${count} lệnh vào bộ nhớ hệ thống!`;
        if (installed.length > 0) {
          replyMsg += `\n📦 Đã tự động tải & áp dụng ${installed.length} package mới: ${installed.join(', ')}`;
        }
        return reply(replyMsg);
      } catch (err) {
        return reply(`❌ Lỗi khi nạp lại danh sách lệnh: ${err.message}`);
      }
    }

    // =========================================================================
    // 3. NẠP LỆNH CHỈ ĐỊNH: !reload <cmd1> [cmd2]...
    // =========================================================================
    const targets = args;
    const successList = [];
    const errorList = [];
    const allInstalledPackages = [];

    for (const rawName of targets) {
      const cleanName = rawName.replace(/^[!/]/, '').trim();
      if (!cleanName) continue;
      const res = await loader.load(cleanName, { api, config });
      if (res.success) {
        successList.push(`!${res.name}`);
        if (Array.isArray(res.installedPackages) && res.installedPackages.length > 0) {
          allInstalledPackages.push(...res.installedPackages);
        }
      } else {
        errorList.push(`• !${cleanName}: ${res.error}`);
      }
    }

    let msg = `🔄 [HOT RELOAD LỆNH]\n━━━━━━━━━━━━━━━━━━━━\n`;
    if (successList.length > 0) {
      msg += `✅ Đã nạp lại thành công ${successList.length} lệnh: ${successList.join(', ')}\n`;
    }
    const uniqueInstalled = Array.from(new Set(allInstalledPackages));
    if (uniqueInstalled.length > 0) {
      msg += `📦 Đã tự động tải & áp dụng ${uniqueInstalled.length} package mới: ${uniqueInstalled.join(', ')}\n`;
    }
    if (errorList.length > 0) {
      msg += `❌ Thất bại:\n${errorList.join('\n')}\n`;
    }
    return reply(msg.trim());
  },
};

