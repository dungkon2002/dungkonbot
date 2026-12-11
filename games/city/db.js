import crypto from 'node:crypto';
import { db, ensureDatabase, getVNDate, Currencies } from '../../core/database.js';

let cityDbReadyPromise = null;

export function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function ensureCityDatabase() {
  if (cityDbReadyPromise) return cityDbReadyPromise;
  cityDbReadyPromise = (async () => {
    await ensureDatabase();

    await db.run(`
      CREATE TABLE IF NOT EXISTS city_players (
        userId TEXT PRIMARY KEY,
        name TEXT,
        groupOriginId TEXT,
        groupOriginName TEXT,
        level INTEGER DEFAULT 1,
        exp INTEGER DEFAULT 0,
        hp INTEGER DEFAULT 240,
        maxHp INTEGER DEFAULT 240,
        atk INTEGER DEFAULT 28,
        def INTEGER DEFAULT 12,
        crit INTEGER DEFAULT 8,
        spd INTEGER DEFAULT 12,
        pkPoints INTEGER DEFAULT 1000,
        pkWins INTEGER DEFAULT 0,
        pkLosses INTEGER DEFAULT 0,
        wantedBounty INTEGER DEFAULT 0,
        farmSlots INTEGER DEFAULT 4,
        skySlots INTEGER DEFAULT 2,
        landSlots INTEGER DEFAULT 2,
        waterSlots INTEGER DEFAULT 2,
        guardUntil INTEGER DEFAULT 0,
        godMode INTEGER DEFAULT 0,
        banned INTEGER DEFAULT 0,
        banReason TEXT DEFAULT '',
        tradeLocked INTEGER DEFAULT 0,
        title TEXT DEFAULT 'Cư Dân Mới',
        skinConfig TEXT DEFAULT '{}',
        equipped TEXT DEFAULT '{}',
        posX REAL DEFAULT 0,
        posY REAL DEFAULT 0,
        posZ REAL DEFAULT 6,
        passwordHash TEXT DEFAULT '',
        armor INTEGER DEFAULT 100,
        maxArmor INTEGER DEFAULT 100,
        hunger INTEGER DEFAULT 100,
        thirst INTEGER DEFAULT 100,
        bankCoins INTEGER DEFAULT 0,
        garageJson TEXT DEFAULT '[]',
        activeVehicleId TEXT DEFAULT '',
        vehicleFuel REAL DEFAULT 100,
        jobId TEXT DEFAULT '',
        missionsJson TEXT DEFAULT '{}',
        characterCreated INTEGER DEFAULT 0,
        lastDailyAt INTEGER DEFAULT 0,
        lastAfkAt INTEGER DEFAULT 0,
        createdAt INTEGER,
        updatedAt INTEGER
      );
    `);

    // Di trú cột an toàn cho database đã tạo từ trước
    const migrations = [
      "ALTER TABLE city_players ADD COLUMN passwordHash TEXT DEFAULT '';",
      'ALTER TABLE city_players ADD COLUMN armor INTEGER DEFAULT 100;',
      'ALTER TABLE city_players ADD COLUMN maxArmor INTEGER DEFAULT 100;',
      'ALTER TABLE city_players ADD COLUMN hunger INTEGER DEFAULT 100;',
      'ALTER TABLE city_players ADD COLUMN thirst INTEGER DEFAULT 100;',
      'ALTER TABLE city_players ADD COLUMN bankCoins INTEGER DEFAULT 0;',
      "ALTER TABLE city_players ADD COLUMN garageJson TEXT DEFAULT '[]';",
      "ALTER TABLE city_players ADD COLUMN activeVehicleId TEXT DEFAULT '';",
      'ALTER TABLE city_players ADD COLUMN vehicleFuel REAL DEFAULT 100;',
      "ALTER TABLE city_players ADD COLUMN jobId TEXT DEFAULT '';",
      "ALTER TABLE city_players ADD COLUMN missionsJson TEXT DEFAULT '{}';",
      'ALTER TABLE city_players ADD COLUMN characterCreated INTEGER DEFAULT 0;',
    ];
    for (const sql of migrations) {
      try { await db.run(sql); } catch {}
    }

    await db.run(`
      CREATE TABLE IF NOT EXISTS city_inventory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId TEXT NOT NULL,
        itemId TEXT NOT NULL,
        qty INTEGER DEFAULT 1,
        enhanceLevel INTEGER DEFAULT 0,
        rarity TEXT DEFAULT 'common',
        bonusStats TEXT DEFAULT '{}',
        mutated INTEGER DEFAULT 0,
        equippedSlot TEXT DEFAULT '',
        createdAt INTEGER
      );
    `);
    await db.run('CREATE INDEX IF NOT EXISTS idx_city_inv_user ON city_inventory(userId);');

    await db.run(`
      CREATE TABLE IF NOT EXISTS city_farms (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId TEXT NOT NULL,
        plotIdx INTEGER NOT NULL,
        seedId TEXT NOT NULL,
        plantedAt INTEGER NOT NULL,
        readyAt INTEGER NOT NULL,
        watered INTEGER DEFAULT 0,
        fertilizerId TEXT DEFAULT '',
        mutated INTEGER DEFAULT 0,
        UNIQUE(userId, plotIdx)
      );
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS city_animals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId TEXT NOT NULL,
        habitat TEXT NOT NULL,
        slotIdx INTEGER NOT NULL,
        animalId TEXT NOT NULL,
        hunger INTEGER DEFAULT 100,
        health INTEGER DEFAULT 100,
        mutated INTEGER DEFAULT 0,
        boughtAt INTEGER NOT NULL,
        readyAt INTEGER NOT NULL,
        lastHarvestAt INTEGER NOT NULL,
        UNIQUE(userId, habitat, slotIdx)
      );
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS city_market (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        sellerId TEXT NOT NULL,
        sellerName TEXT,
        itemId TEXT NOT NULL,
        itemName TEXT NOT NULL,
        category TEXT NOT NULL,
        enhanceLevel INTEGER DEFAULT 0,
        rarity TEXT DEFAULT 'common',
        bonusStats TEXT DEFAULT '{}',
        mutated INTEGER DEFAULT 0,
        qty INTEGER DEFAULT 1,
        price INTEGER NOT NULL,
        createdAt INTEGER NOT NULL
      );
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS city_season_stats (
        userId TEXT NOT NULL,
        userName TEXT DEFAULT '',
        periodType TEXT NOT NULL,
        periodKey TEXT NOT NULL,
        pkScore INTEGER DEFAULT 0,
        farmScore INTEGER DEFAULT 0,
        incomeScore INTEGER DEFAULT 0,
        fashionScore INTEGER DEFAULT 0,
        updatedAt INTEGER,
        PRIMARY KEY (userId, periodType, periodKey)
      );
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS city_season_rewards (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        periodType TEXT NOT NULL,
        periodKey TEXT NOT NULL,
        category TEXT NOT NULL,
        rank INTEGER NOT NULL,
        userId TEXT NOT NULL,
        userName TEXT,
        score INTEGER DEFAULT 0,
        rewardSummary TEXT DEFAULT '',
        settledAt INTEGER NOT NULL,
        UNIQUE(periodType, periodKey, category, rank)
      );
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS city_mail (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        userId TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        coins INTEGER DEFAULT 0,
        itemsJson TEXT DEFAULT '[]',
        claimed INTEGER DEFAULT 0,
        createdAt INTEGER NOT NULL
      );
    `);
    await db.run('CREATE INDEX IF NOT EXISTS idx_city_mail_user ON city_mail(userId, claimed);');

    await db.run(`
      CREATE TABLE IF NOT EXISTS city_world_state (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updatedAt INTEGER
      );
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS city_admin_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        adminId TEXT NOT NULL,
        adminName TEXT,
        action TEXT NOT NULL,
        targetId TEXT DEFAULT '',
        detail TEXT DEFAULT '',
        createdAt INTEGER NOT NULL
      );
    `);

    await db.run(`
      CREATE TABLE IF NOT EXISTS city_tokens (
        token TEXT PRIMARY KEY,
        userId TEXT NOT NULL,
        groupId TEXT DEFAULT '',
        groupName TEXT DEFAULT '',
        createdAt INTEGER NOT NULL,
        expiresAt INTEGER NOT NULL
      );
    `);

    // Khởi tạo world defaults nếu chưa có
    const defaults = {
      maintenance: 'false',
      taxRate: '0.05',
      x2IncomeUntil: '0',
      x2EnhanceUntil: '0',
      x2MutateUntil: '0',
      announcement: '',
    };
    const now = Date.now();
    for (const [k, v] of Object.entries(defaults)) {
      await db.run(
        `INSERT OR IGNORE INTO city_world_state (key, value, updatedAt) VALUES (?, ?, ?);`,
        [k, v, now]
      );
    }
  })();
  return cityDbReadyPromise;
}

export async function issuePlayerToken(userId, groupId = '', groupName = '') {
  await ensureCityDatabase();
  const uid = String(userId);
  const now = Date.now();
  const ttlMs = 7 * 24 * 60 * 60 * 1000;

  // Tái sử dụng token còn hạn hoặc cấp mới
  const existing = await db.get(
    `SELECT token, expiresAt FROM city_tokens WHERE userId = ? AND expiresAt > ? ORDER BY createdAt DESC LIMIT 1;`,
    [uid, now + 60_000]
  );
  if (existing?.token) {
    if (groupId || groupName) {
      await db.run(
        `UPDATE city_tokens SET groupId = ?, groupName = ? WHERE token = ?;`,
        [String(groupId || ''), String(groupName || ''), existing.token]
      );
    }
    return existing.token;
  }

  const token = crypto.randomBytes(20).toString('hex');
  await db.run(
    `INSERT INTO city_tokens (token, userId, groupId, groupName, createdAt, expiresAt) VALUES (?, ?, ?, ?, ?, ?);`,
    [token, uid, String(groupId || ''), String(groupName || ''), now, now + ttlMs]
  );
  return token;
}

export async function resolveToken(token) {
  if (!token) return null;
  await ensureCityDatabase();
  const row = await db.get(
    `SELECT * FROM city_tokens WHERE token = ? AND expiresAt > ? LIMIT 1;`,
    [String(token).trim(), Date.now()]
  );
  return row || null;
}

export function hashPasswordSecret(plainPassword) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(plainPassword), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPasswordSecret(plainPassword, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(String(plainPassword), salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export async function hasPlayerPassword(userId) {
  await ensureCityDatabase();
  const row = await db.get(`SELECT passwordHash FROM city_players WHERE userId = ?;`, [String(userId)]);
  return Boolean(row?.passwordHash);
}

export async function setPlayerPassword(userId, plainPassword) {
  const clean = String(plainPassword || '').trim();
  if (clean.length < 4 || clean.length > 64) {
    throw new Error('Mật khẩu phải từ 4 đến 64 ký tự!');
  }
  await ensureCityPlayer(userId);
  const hashed = hashPasswordSecret(clean);
  await db.run(`UPDATE city_players SET passwordHash = ?, updatedAt = ? WHERE userId = ?;`, [hashed, Date.now(), String(userId)]);
  return true;
}

export async function authenticatePlayerPassword(userId, plainPassword) {
  await ensureCityDatabase();
  const uid = String(userId);
  const row = await db.get(`SELECT * FROM city_players WHERE userId = ?;`, [uid]);
  if (!row) throw new Error('Không tìm thấy tài khoản cư dân với UID này!');
  if (!row.passwordHash) throw new Error('Tài khoản chưa tạo mật khẩu! Hãy nhắn riêng cho bot Zalo: !city setpass <mật_khẩu>');
  if (!verifyPasswordSecret(plainPassword, row.passwordHash)) {
    throw new Error('Mật khẩu không chính xác!');
  }
  return row;
}

export async function getWorldStateMap() {
  await ensureCityDatabase();
  const rows = await db.all('SELECT key, value FROM city_world_state;');
  const map = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  const now = Date.now();
  return {
    maintenance: map.maintenance === 'true',
    taxRate: Math.max(0, Math.min(0.5, Number(map.taxRate || 0.05))),
    x2IncomeUntil: Number(map.x2IncomeUntil || 0),
    x2EnhanceUntil: Number(map.x2EnhanceUntil || 0),
    x2MutateUntil: Number(map.x2MutateUntil || 0),
    x2IncomeActive: Number(map.x2IncomeUntil || 0) > now,
    x2EnhanceActive: Number(map.x2EnhanceUntil || 0) > now,
    x2MutateActive: Number(map.x2MutateUntil || 0) > now,
    announcement: map.announcement || '',
  };
}

export async function setWorldStateValue(key, value) {
  await ensureCityDatabase();
  await db.run(
    `INSERT INTO city_world_state (key, value, updatedAt) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt;`,
    [String(key), String(value), Date.now()]
  );
}

export async function addAdminLog(adminId, adminName, action, targetId = '', detail = '') {
  await ensureCityDatabase();
  await db.run(
    `INSERT INTO city_admin_logs (adminId, adminName, action, targetId, detail, createdAt) VALUES (?, ?, ?, ?, ?, ?);`,
    [String(adminId), String(adminName || ''), String(action), String(targetId || ''), String(detail || ''), Date.now()]
  );
}

export async function ensureCityPlayer(userId, name = '', groupOriginId = '', groupOriginName = '') {
  await ensureCityDatabase();
  const uid = String(userId);
  const now = Date.now();

  // Đảm bảo user cũng tồn tại trong bảng users dùng chung với bot
  const userRow = await db.get('SELECT userId, name, coins FROM users WHERE userId = ?;', [uid]);
  const cleanName = (name && !name.startsWith('UID ')) ? String(name).trim() : (userRow?.name || `Cư dân ${uid.slice(-4)}`);

  if (!userRow) {
    await db.run(
      `INSERT INTO users (userId, name, coins, exp, updatedAt, createdAt) VALUES (?, ?, 1500, 0, ?, ?);`,
      [uid, cleanName, now, now]
    );
  } else if (name && !name.startsWith('UID ') && userRow.name !== name) {
    await db.run(`UPDATE users SET name = ?, updatedAt = ? WHERE userId = ?;`, [cleanName, now, uid]);
  }

  let player = await db.get('SELECT * FROM city_players WHERE userId = ?;', [uid]);
  if (!player) {
    const defaultSkin = {
      hairColor: '#1e293b',
      skinColor: '#fbd3b6',
      shirtColor: '#3b82f6',
      pantsColor: '#1e293b',
      hairStyle: 'spiky',
    };
    await db.run(
      `INSERT INTO city_players (
        userId, name, groupOriginId, groupOriginName,
        skinConfig, equipped, posX, posY, posZ, lastAfkAt, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, '{}', ?, 0, ?, ?, ?, ?);`,
      [
        uid,
        cleanName,
        String(groupOriginId || ''),
        String(groupOriginName || ''),
        JSON.stringify(defaultSkin),
        Number(((Math.random() - 0.5) * 8).toFixed(2)),
        Number((4 + Math.random() * 5).toFixed(2)),
        now,
        now,
        now,
      ]
    );
    // Quà tân thủ: 1 kiếm thép + 2 hạt cà rốt + 1 đá cường hóa
    await db.run(
      `INSERT INTO city_inventory (userId, itemId, qty, enhanceLevel, rarity, bonusStats, createdAt)
       VALUES (?, 'wp_iron_sword', 1, 0, 'common', '{}', ?),
              (?, 'seed_carrot', 3, 0, 'common', '{}', ?),
              (?, 'mat_enhance_stone', 3, 0, 'common', '{}', ?);`,
      [uid, now, uid, now, uid, now]
    );
    player = await db.get('SELECT * FROM city_players WHERE userId = ?;', [uid]);
  } else {
    const updates = [];
    const params = [];
    if (cleanName && !cleanName.startsWith('Cư dân ') && player.name !== cleanName) {
      updates.push('name = ?');
      params.push(cleanName);
    }
    if (groupOriginName && !player.groupOriginName) {
      updates.push('groupOriginId = ?', 'groupOriginName = ?');
      params.push(String(groupOriginId || ''), String(groupOriginName));
    }
    if (updates.length > 0) {
      updates.push('updatedAt = ?');
      params.push(now, uid);
      await db.run(`UPDATE city_players SET ${updates.join(', ')} WHERE userId = ?;`, params);
      player = await db.get('SELECT * FROM city_players WHERE userId = ?;', [uid]);
    }
  }

  return player;
}

export async function addSeasonPoints(userId, userName, { pk = 0, farm = 0, income = 0, fashion = null } = {}) {
  await ensureCityDatabase();
  const uid = String(userId);
  const vn = getVNDate();
  const now = Date.now();
  const periods = [
    ['week', vn.yearWeek],
    ['month', vn.yearMonth],
    ['year', vn.year],
  ];

  for (const [periodType, periodKey] of periods) {
    if (fashion !== null) {
      await db.run(
        `INSERT INTO city_season_stats (userId, userName, periodType, periodKey, pkScore, farmScore, incomeScore, fashionScore, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(userId, periodType, periodKey) DO UPDATE SET
           userName = CASE WHEN excluded.userName != '' THEN excluded.userName ELSE city_season_stats.userName END,
           pkScore = city_season_stats.pkScore + excluded.pkScore,
           farmScore = city_season_stats.farmScore + excluded.farmScore,
           incomeScore = city_season_stats.incomeScore + excluded.incomeScore,
           fashionScore = excluded.fashionScore,
           updatedAt = excluded.updatedAt;`,
        [uid, userName || '', periodType, periodKey, pk, farm, income, Math.max(0, Number(fashion) || 0), now]
      );
    } else {
      await db.run(
        `INSERT INTO city_season_stats (userId, userName, periodType, periodKey, pkScore, farmScore, incomeScore, fashionScore, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
         ON CONFLICT(userId, periodType, periodKey) DO UPDATE SET
           userName = CASE WHEN excluded.userName != '' THEN excluded.userName ELSE city_season_stats.userName END,
           pkScore = city_season_stats.pkScore + excluded.pkScore,
           farmScore = city_season_stats.farmScore + excluded.farmScore,
           incomeScore = city_season_stats.incomeScore + excluded.incomeScore,
           updatedAt = excluded.updatedAt;`,
        [uid, userName || '', periodType, periodKey, pk, farm, income, now]
      );
    }
  }
}

export { db, Currencies, getVNDate };
