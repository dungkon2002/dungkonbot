import { readdirSync, statSync, existsSync, readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';
import { createRequire, isBuiltin } from 'node:module';
import { logger, colors } from './logger.js';

const rootDir = fileURLToPath(new URL('./', import.meta.url));
const commandsDir = fileURLToPath(new URL('./commands', import.meta.url));

export class CommandLoader {
  constructor() {
    this.commands = new Map();
    this.aliases = new Map();
    this.commandFiles = new Map(); // name/alias -> filePath
    this.lastInstalledPackages = [];
  }

  // Quét toàn bộ file .js trong thư mục commands/
  getAllCommandFiles() {
    const walk = (dir) => {
      let results = [];
      try {
        const list = readdirSync(dir);
        for (const file of list) {
          const fullPath = join(dir, file);
          const stat = statSync(fullPath);
          if (stat.isDirectory()) {
            results = results.concat(walk(fullPath));
          } else if (file.endsWith('.js')) {
            results.push(fullPath);
          }
        }
      } catch (err) {
        logger.error(`Lỗi đọc thư mục ${dir}:`, err.message);
      }
      return results;
    };
    return walk(commandsDir);
  }

  // Hàm nạp module kèm cơ chế tự động cài đặt package mới nếu thiếu
  async importModuleWithAutoInstall(filePath) {
    const req = createRequire(join(rootDir, 'index.js'));
    const maxAttempts = 6;
    let attempts = 0;
    const installedPackages = [];

    // 1. Quét dependencies khai báo sẵn trong mã nguồn file (nếu có)
    try {
      const content = readFileSync(filePath, 'utf8');
      const depMatch = content.match(/dependencies\s*:\s*(\{[^}]+\}|\[[^\]]+\])/);
      if (depMatch) {
        const rawDep = depMatch[1];
        const pkgMatches = Array.from(rawDep.matchAll(/["']([@a-zA-Z0-9_\-\/]+)["']/g)).map((m) => m[1]);
        for (const pkg of pkgMatches) {
          if (!pkg || isBuiltin(pkg)) continue;
          const rootPkg = pkg.startsWith('@') ? pkg.split('/').slice(0, 2).join('/') : pkg.split('/')[0];
          try {
            req.resolve(rootPkg);
          } catch {
            logger.loader(`📦 Đang tự động tải package mới [${colors.yellow}${rootPkg}${colors.reset}] cho file ${basename(filePath)}...`);
            try {
              execSync(`npm install --save ${rootPkg}`, { cwd: rootDir, stdio: 'inherit' });
              installedPackages.push(rootPkg);
              logger.success(`🟢 Đã tải và tích hợp thành công package [${rootPkg}]!`);
            } catch (instErr) {
              logger.error(`❌ Lỗi cài đặt package [${rootPkg}]:`, instErr.message);
            }
          }
        }
      }
    } catch {}

    // 2. Vòng lặp import với cơ chế tự bắt lỗi thiếu package và tải tự động
    while (attempts < maxAttempts) {
      attempts++;
      const moduleUrl = `${pathToFileURL(filePath).href}?t=${Date.now()}`;
      try {
        const module = await import(moduleUrl);
        const cmd = module.default;

        // Nếu module có khai báo dependencies trong object export
        if (cmd && (cmd.dependencies || cmd.config?.dependencies)) {
          const deps = cmd.dependencies || cmd.config?.dependencies;
          const required = Array.isArray(deps) ? deps : Object.keys(deps);
          for (const pkg of required) {
            if (!pkg || typeof pkg !== 'string' || isBuiltin(pkg)) continue;
            const rootPkg = pkg.startsWith('@') ? pkg.split('/').slice(0, 2).join('/') : pkg.split('/')[0];
            try {
              req.resolve(rootPkg);
            } catch {
              logger.loader(`📦 Đang tự động tải package mới [${colors.yellow}${rootPkg}${colors.reset}] cho lệnh [${cmd.name}]...`);
              try {
                execSync(`npm install --save ${rootPkg}`, { cwd: rootDir, stdio: 'inherit' });
                installedPackages.push(rootPkg);
                logger.success(`🟢 Đã tải và tích hợp thành công package [${rootPkg}]!`);
              } catch (instErr) {
                logger.error(`❌ Lỗi cài đặt package [${rootPkg}]:`, instErr.message);
              }
            }
          }
        }

        return { cmd, installedPackages: Array.from(new Set(installedPackages)) };
      } catch (err) {
        let missingPkg = null;

        // Pattern 1: Cannot find package 'xxx'
        const m1 = err.message.match(/Cannot find package ['"]([^'"]+)['"]/);
        if (m1) missingPkg = m1[1];

        // Pattern 2: Cannot find module 'xxx'
        const m2 = err.message.match(/Cannot find module ['"]([^'"]+)['"]/);
        if (!missingPkg && m2) missingPkg = m2[1];

        // Pattern 3: Failed to resolve module 'xxx'
        const m3 = err.message.match(/Failed to resolve module [a-zA-Z\s]*['"]([^'"]+)['"]/);
        if (!missingPkg && m3) missingPkg = m3[1];

        if (
          missingPkg &&
          !missingPkg.startsWith('.') &&
          !missingPkg.startsWith('/') &&
          !missingPkg.startsWith('\\')
        ) {
          const parts = missingPkg.split('/');
          const rootPkg = missingPkg.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];

          if (isBuiltin(rootPkg)) {
            throw err;
          }

          if (installedPackages.includes(rootPkg)) {
            // Đã cài đặt trong lần thử trước mà vẫn lỗi -> ném lỗi để tránh lặp vô hạn
            throw err;
          }

          logger.loader(
            `📦 Phát hiện lệnh ${basename(filePath)} cần package mới [${colors.yellow}${rootPkg}${colors.reset}]. Đang tự động tải...`
          );
          try {
            execSync(`npm install --save ${rootPkg}`, { cwd: rootDir, stdio: 'inherit' });
            installedPackages.push(rootPkg);
            logger.success(`🟢 Đã tải thành công package [${rootPkg}], đang nạp lại lệnh...`);
            continue; // Thử lại import module sau khi cài xong
          } catch (installErr) {
            logger.error(`❌ Không thể tự động tải package [${rootPkg}]:`, installErr.message);
            throw err;
          }
        }

        throw err;
      }
    }

    throw new Error(`Đã vượt quá số lần thử nạp file ${basename(filePath)}`);
  }

  // Nạp toàn bộ lệnh
  async loadAll(options = {}) {
    const { api, config } = options;
    this.commands.clear();
    this.aliases.clear();
    this.commandFiles.clear();
    this.lastInstalledPackages = [];

    const files = this.getAllCommandFiles();
    const loadedList = [];
    const totalInstalled = [];

    for (const filePath of files) {
      try {
        const { cmd, installedPackages } = await this.importModuleWithAutoInstall(filePath);
        if (installedPackages && installedPackages.length > 0) {
          totalInstalled.push(...installedPackages);
        }

        if (!cmd || !cmd.name || typeof cmd.execute !== 'function') {
          logger.warn(`Bỏ qua file lệnh không hợp lệ: ${filePath}`);
          continue;
        }

        const name = cmd.name.toLowerCase();
        this.commands.set(name, cmd);
        this.commandFiles.set(name, filePath);

        if (Array.isArray(cmd.aliases)) {
          for (const alias of cmd.aliases) {
            const lowerAlias = alias.toLowerCase();
            this.aliases.set(lowerAlias, name);
            this.commandFiles.set(lowerAlias, filePath);
          }
        }

        if (typeof cmd.onLoad === 'function') {
          try {
            await cmd.onLoad({ api, loader: this, config });
          } catch (onLoadErr) {
            logger.error(`Lỗi onLoad (${cmd.name}):`, onLoadErr.message);
          }
        }

        loadedList.push(cmd);
      } catch (err) {
        logger.error(`Lỗi nạp lệnh từ ${filePath}:`, err.message);
      }
    }

    this.lastInstalledPackages = Array.from(new Set(totalInstalled));

    // Sắp xếp theo nhóm category và tên lệnh
    loadedList.sort((a, b) => {
      const catA = a.category || 'General';
      const catB = b.category || 'General';
      if (catA !== catB) return catA.localeCompare(catB);
      return a.name.localeCompare(b.name);
    });

    logger.loader(`Bắt đầu nạp danh sách lệnh (${loadedList.length} lệnh):`);
    loadedList.forEach((cmd, idx) => {
      const isLast = idx === loadedList.length - 1;
      const branch = isLast ? '└─' : '├─';
      const num = String(idx + 1).padStart(2, '0');
      const cmdName = `${colors.yellow}!${cmd.name.padEnd(8)}${colors.reset}`;
      const cat = `${colors.cyan}[${(cmd.category || 'General').padEnd(7)}]${colors.reset}`;
      const desc = `${colors.gray}${cmd.description || 'Không có mô tả'}${colors.reset}`;
      logger.loader(`${branch} [${num}] ${cmdName} ${cat} • ${desc}`);
    });

    logger.success(`Đã nạp thành công toàn bộ ${loadedList.length} lệnh vào hệ thống!`);
    return loadedList.length;
  }

  // Nạp hoặc tải lại một lệnh cụ thể theo tên hoặc alias
  async load(nameOrAlias, options = {}) {
    const { api, config } = options;
    const target = String(nameOrAlias).toLowerCase().trim();
    if (!target) return { success: false, error: 'Tên lệnh không được để trống' };

    // 1. Tìm đường dẫn file của lệnh
    let filePath = this.commandFiles.get(target);

    // Nếu chưa có trong cache hoặc file không tồn tại, quét thư mục commands/
    if (!filePath || !existsSync(filePath)) {
      const allFiles = this.getAllCommandFiles();
      // Khớp theo tên file .js (ví dụ target="ping" khớp "ping.js")
      const fileMatch = allFiles.find((f) => {
        const base = basename(f, '.js').toLowerCase();
        return base === target;
      });

      if (fileMatch) {
        filePath = fileMatch;
      } else {
        // Thử import để kiểm tra name hoặc aliases
        for (const f of allFiles) {
          try {
            const tempUrl = `${pathToFileURL(f).href}?check=${Date.now()}`;
            const mod = await import(tempUrl);
            const c = mod.default;
            if (c && c.name) {
              const cName = c.name.toLowerCase();
              const aliases = Array.isArray(c.aliases) ? c.aliases.map((a) => a.toLowerCase()) : [];
              if (cName === target || aliases.includes(target)) {
                filePath = f;
                break;
              }
            }
          } catch {}
        }
      }
    }

    if (!filePath || !existsSync(filePath)) {
      return {
        success: false,
        name: target,
        error: `Không tìm thấy file lệnh phù hợp với "${target}" trong thư mục commands/`,
      };
    }

    try {
      // Xóa aliases cũ nếu lệnh này đã từng được nạp trước đó
      const existingCmd = this.get(target);
      if (existingCmd) {
        const oldName = existingCmd.name.toLowerCase();
        for (const [alias, realName] of this.aliases.entries()) {
          if (realName === oldName) {
            this.aliases.delete(alias);
          }
        }
        this.commands.delete(oldName);
      }

      const { cmd, installedPackages } = await this.importModuleWithAutoInstall(filePath);

      if (!cmd || !cmd.name || typeof cmd.execute !== 'function') {
        return {
          success: false,
          name: target,
          error: `File ${basename(filePath)} không hợp lệ (thiếu name hoặc hàm execute)`,
        };
      }

      const realName = cmd.name.toLowerCase();
      this.commands.set(realName, cmd);
      this.commandFiles.set(realName, filePath);

      if (Array.isArray(cmd.aliases)) {
        for (const alias of cmd.aliases) {
          const lowerAlias = alias.toLowerCase();
          this.aliases.set(lowerAlias, realName);
          this.commandFiles.set(lowerAlias, filePath);
        }
      }

      if (typeof cmd.onLoad === 'function') {
        try {
          await cmd.onLoad({ api, loader: this, config });
        } catch (onLoadErr) {
          logger.error(`Lỗi onLoad (${cmd.name}):`, onLoadErr.message);
        }
      }

      logger.success(`Đã nạp lại lệnh [!${cmd.name}] thành công từ ${basename(filePath)}`);
      return {
        success: true,
        name: cmd.name,
        command: cmd,
        filePath,
        installedPackages: installedPackages || [],
      };
    } catch (err) {
      logger.error(`Lỗi nạp lệnh "${target}":`, err.message);
      return {
        success: false,
        name: target,
        error: err.message,
      };
    }
  }

  // Gỡ bỏ tạm thời một lệnh cụ thể khỏi bộ nhớ phiên chạy hiện tại
  unload(nameOrAlias) {
    const target = String(nameOrAlias).toLowerCase().trim();
    if (!target) return { success: false, error: 'Tên lệnh không được để trống' };

    const cmd = this.get(target);
    if (!cmd) {
      return {
        success: false,
        name: target,
        error: `Lệnh "${target}" hiện không có trong bộ nhớ bot!`,
      };
    }

    const realName = cmd.name.toLowerCase();
    if (realName === 'reload') {
      return {
        success: false,
        name: cmd.name,
        error: `Không thể gỡ bỏ lệnh "!${cmd.name}" (lệnh quản trị hệ thống bắt buộc)!`,
      };
    }

    // Xóa aliases
    for (const [alias, rName] of this.aliases.entries()) {
      if (rName === realName) {
        this.aliases.delete(alias);
      }
    }

    // Xóa command
    this.commands.delete(realName);
    logger.warn(`Đã gỡ bỏ lệnh [!${cmd.name}] khỏi bộ nhớ bot tạm thời.`);

    return {
      success: true,
      name: cmd.name,
    };
  }

  // Gỡ bỏ tạm thời toàn bộ các lệnh khỏi phiên chạy hiện tại (Giữ lại lệnh reload)
  unloadAll() {
    let unloadedCount = 0;
    const unloadedNames = [];

    for (const [name, cmd] of Array.from(this.commands.entries())) {
      if (name === 'reload' || cmd.name?.toLowerCase() === 'reload') {
        continue; // Giữ lại lệnh reload để admin có thể nạp lại khi cần
      }

      // Xóa aliases
      for (const [alias, rName] of this.aliases.entries()) {
        if (rName === name) {
          this.aliases.delete(alias);
        }
      }

      this.commands.delete(name);
      unloadedCount++;
      unloadedNames.push(cmd.name || name);
    }

    logger.warn(`Đã gỡ bỏ toàn bộ ${unloadedCount} lệnh khỏi phiên chạy hiện tại (Giữ lại lệnh !reload).`);
    return {
      success: true,
      count: unloadedCount,
      unloadedNames,
      remaining: Array.from(this.commands.keys()),
    };
  }

  get(nameOrAlias) {
    if (!nameOrAlias) return null;
    const lower = nameOrAlias.toLowerCase();
    if (this.commands.has(lower)) {
      return this.commands.get(lower);
    }
    const realName = this.aliases.get(lower);
    if (realName && this.commands.has(realName)) {
      return this.commands.get(realName);
    }
    return null;
  }

  list() {
    return Array.from(this.commands.values());
  }
}

