import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

let sqlite3 = null;
try {
  sqlite3 = require('sqlite3');
} catch (err) {
  console.error('[database] Không thể tải module sqlite3:', err.message);
}

const dataDir = fileURLToPath(new URL('../data', import.meta.url));
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'bot.sqlite');
const rawDb = new sqlite3.Database(dbPath);

// Chuyển đổi các hàm SQLite thành Promise chuẩn
export const db = {
  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      rawDb.run(sql, params, function (err) {
        if (err) reject(err);
        else resolve({ changes: this.changes, lastID: this.lastID });
      });
    });
  },
  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      rawDb.get(sql, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
  },
  all(sql, params = []) {
    return new Promise((resolve, reject) => {
      rawDb.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows || []);
      });
    });
  },
};

// Khởi tạo các bảng cơ sở dữ liệu
export async function initDatabase() {
  await db.run('PRAGMA journal_mode = WAL;');
  await db.run('PRAGMA synchronous = NORMAL;');

  // 1. Bảng người dùng (Lưu Coins, Tên, Cấp độ)
  await db.run(`
    CREATE TABLE IF NOT EXISTS users (
      userId TEXT PRIMARY KEY,
      name TEXT,
      coins INTEGER DEFAULT 0,
      exp INTEGER DEFAULT 0,
      updatedAt INTEGER,
      createdAt INTEGER
    );
  `);

  // 2. Bảng nhóm chat
  await db.run(`
    CREATE TABLE IF NOT EXISTS groups (
      groupId TEXT PRIMARY KEY,
      name TEXT,
      updatedAt INTEGER,
      createdAt INTEGER
    );
  `);

  // 3. Bảng tương tác (Interaction Tracker theo Ngày/Tuần/Tháng/Năm)
  await db.run(`
    CREATE TABLE IF NOT EXISTS interactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      groupId TEXT NOT NULL,
      userId TEXT NOT NULL,
      userName TEXT,
      date TEXT NOT NULL,
      yearWeek TEXT NOT NULL,
      yearMonth TEXT NOT NULL,
      year TEXT NOT NULL,
      count INTEGER DEFAULT 1,
      UNIQUE(groupId, userId, date)
    );
  `);

  // Tạo các Index để truy vấn siêu nhanh
  await db.run('CREATE INDEX IF NOT EXISTS idx_inter_group_date ON interactions(groupId, date);');
  await db.run('CREATE INDEX IF NOT EXISTS idx_inter_group_week ON interactions(groupId, yearWeek);');
  await db.run('CREATE INDEX IF NOT EXISTS idx_inter_group_month ON interactions(groupId, yearMonth);');
  await db.run('CREATE INDEX IF NOT EXISTS idx_inter_group_year ON interactions(groupId, year);');
  await db.run('CREATE INDEX IF NOT EXISTS idx_inter_group_user ON interactions(groupId, userId);');
}

let initPromise = null;
export function ensureDatabase() {
  if (!initPromise) {
    initPromise = initDatabase();
  }
  return initPromise;
}

// Helper lấy ngày tháng theo múi giờ Việt Nam (GMT+7)
export function getVNDate(d = new Date()) {
  const vnTime = new Date(d.getTime() + 7 * 3600 * 1000);
  const year = vnTime.getUTCFullYear();
  const month = String(vnTime.getUTCMonth() + 1).padStart(2, '0');
  const day = String(vnTime.getUTCDate()).padStart(2, '0');

  // Tính ISO Week
  const target = new Date(Date.UTC(year, vnTime.getUTCMonth(), vnTime.getUTCDate()));
  const dayNr = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNr);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((target - yearStart) / 86400000 + 1) / 7);
  const weekStr = String(weekNo).padStart(2, '0');

  return {
    date: `${year}-${month}-${day}`,
    yearMonth: `${year}-${month}`,
    yearWeek: `${year}-W${weekStr}`,
    year: String(year),
  };
}

// ──────────────────────────────────────────────
// HỆ THỐNG GHI NHẬN TƯƠNG TÁC (INTERACTION SYSTEM)
// ──────────────────────────────────────────────

export async function recordInteraction(groupId, userId, userName = '', groupName = '') {
  if (!groupId || !userId) return;
  await ensureDatabase();
  const gid = String(groupId);
  const uid = String(userId);
  const now = Date.now();
  const { date, yearWeek, yearMonth, year } = getVNDate(new Date(now));

  try {
    // 1. Cập nhật bảng nhóm
    if (groupName) {
      await db.run(
        `INSERT INTO groups (groupId, name, updatedAt, createdAt) VALUES (?, ?, ?, ?)
         ON CONFLICT(groupId) DO UPDATE SET name = excluded.name, updatedAt = excluded.updatedAt;`,
        [gid, groupName, now, now]
      );
    }

    // 2. Cập nhật bảng người dùng
    if (userName) {
      await db.run(
        `INSERT INTO users (userId, name, updatedAt, createdAt) VALUES (?, ?, ?, ?)
         ON CONFLICT(userId) DO UPDATE SET name = excluded.name, updatedAt = excluded.updatedAt;`,
        [uid, userName, now, now]
      );
    }

    // 3. Ghi nhận lượt tin nhắn vào interactions
    await db.run(
      `INSERT INTO interactions (groupId, userId, userName, date, yearWeek, yearMonth, year, count)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)
       ON CONFLICT(groupId, userId, date) DO UPDATE SET
         count = count + 1,
         userName = CASE WHEN excluded.userName != '' THEN excluded.userName ELSE interactions.userName END;`,
      [gid, uid, userName || `UID ${uid}`, date, yearWeek, yearMonth, year]
    );
  } catch (err) {
    console.error('[Database recordInteraction] Lỗi:', err.message);
  }
}

/**
 * Lấy thống kê tương tác của 1 người dùng trong nhóm
 * @param {string} groupId ID nhóm
 * @param {string} userId ID người dùng
 * @param {string} period 'day' | 'week' | 'month' | 'year' | 'all'
 */
export async function getUserInteraction(groupId, userId, period = 'all') {
  await ensureDatabase();
  const gid = String(groupId);
  const uid = String(userId);
  const { date, yearWeek, yearMonth, year } = getVNDate();

  let filterClause = '';
  const dateParams = [];

  if (period === 'day') {
    filterClause = 'AND date = ?';
    dateParams.push(date);
  } else if (period === 'week') {
    filterClause = 'AND yearWeek = ?';
    dateParams.push(yearWeek);
  } else if (period === 'month') {
    filterClause = 'AND yearMonth = ?';
    dateParams.push(yearMonth);
  } else if (period === 'year') {
    filterClause = 'AND year = ?';
    dateParams.push(year);
  }

  // Lấy tổng số tin nhắn của user này trong kỳ
  const userRow = await db.get(
    `SELECT SUM(count) as total FROM interactions WHERE groupId = ? AND userId = ? ${filterClause};`,
    [gid, uid, ...dateParams]
  );
  const count = Number(userRow?.total || 0);

  // Lấy danh sách xếp hạng tất cả mọi người trong kỳ để tính Rank
  const rankingRows = await db.all(
    `SELECT userId, SUM(count) as total FROM interactions
     WHERE groupId = ? ${filterClause}
     GROUP BY userId
     ORDER BY total DESC;`,
    [gid, ...dateParams]
  );

  const totalMembers = rankingRows.length;
  let rank = 0;
  for (let i = 0; i < rankingRows.length; i++) {
    if (String(rankingRows[i].userId) === uid) {
      rank = i + 1;
      break;
    }
  }

  // Thống kê tổng hợp cả ngày, tuần, tháng, toàn thời gian
  const dayRow = await db.get(`SELECT SUM(count) as total FROM interactions WHERE groupId = ? AND userId = ? AND date = ?;`, [gid, uid, date]);
  const weekRow = await db.get(`SELECT SUM(count) as total FROM interactions WHERE groupId = ? AND userId = ? AND yearWeek = ?;`, [gid, uid, yearWeek]);
  const monthRow = await db.get(`SELECT SUM(count) as total FROM interactions WHERE groupId = ? AND userId = ? AND yearMonth = ?;`, [gid, uid, yearMonth]);
  const allRow = await db.get(`SELECT SUM(count) as total FROM interactions WHERE groupId = ? AND userId = ?;`, [gid, uid]);

  return {
    userId: uid,
    count,
    rank: rank || (count > 0 ? totalMembers : totalMembers + 1),
    totalMembers,
    dayCount: Number(dayRow?.total || 0),
    weekCount: Number(weekRow?.total || 0),
    monthCount: Number(monthRow?.total || 0),
    allCount: Number(allRow?.total || 0),
  };
}

/**
 * Lấy bảng xếp hạng tương tác của toàn nhóm
 * @param {string} groupId ID nhóm
 * @param {string} period 'day' | 'week' | 'month' | 'year' | 'all'
 * @param {number} limit Số lượng top hiển thị (mặc định 20)
 */
export async function getGroupInteractionTop(groupId, period = 'all', limit = 20) {
  await ensureDatabase();
  const gid = String(groupId);
  const { date, yearWeek, yearMonth, year } = getVNDate();

  let filterClause = '';
  const filterParams = [gid];

  if (period === 'day') {
    filterClause = 'AND date = ?';
    filterParams.push(date);
  } else if (period === 'week') {
    filterClause = 'AND yearWeek = ?';
    filterParams.push(yearWeek);
  } else if (period === 'month') {
    filterClause = 'AND yearMonth = ?';
    filterParams.push(yearMonth);
  } else if (period === 'year') {
    filterClause = 'AND year = ?';
    filterParams.push(year);
  }

  const rows = await db.all(
    `SELECT i.userId, 
            COALESCE(u.name, i.userName, i.userId) as userName,
            SUM(i.count) as total
     FROM interactions i
     LEFT JOIN users u ON i.userId = u.userId
     WHERE i.groupId = ? ${filterClause}
     GROUP BY i.userId
     ORDER BY total DESC
     LIMIT ?;`,
    [...filterParams, limit]
  );

  return rows.map((r, idx) => ({
    rank: idx + 1,
    userId: r.userId,
    userName: r.userName || `UID ${r.userId}`,
    count: Number(r.total || 0),
  }));
}

// ──────────────────────────────────────────────
// HỆ THỐNG COINS & TIỀN TỆ (CURRENCIES & USERS)
// ──────────────────────────────────────────────

export async function getUserCoins(userId) {
  await ensureDatabase();
  const uid = String(userId);
  const row = await db.get('SELECT coins FROM users WHERE userId = ?;', [uid]);
  return Number(row?.coins || 0);
}

export async function getUserWealthRank(userId) {
  await ensureDatabase();
  const uid = String(userId);
  const userCoins = await getUserCoins(uid);
  const rankRow = await db.get('SELECT COUNT(*) + 1 AS rank FROM users WHERE coins > ?;', [userCoins]);
  const totalRow = await db.get('SELECT COUNT(*) AS total FROM users WHERE coins > 0;');
  return {
    rank: Number(rankRow?.rank || 1),
    totalUsers: Math.max(1, Number(totalRow?.total || 1)),
  };
}

export async function resolveUserName(userId, fallback = '', api = null) {
  const uid = String(userId);
  if (fallback && !fallback.startsWith('UID ') && fallback !== 'Bạn') {
    return fallback;
  }

  await ensureDatabase();

  // 1. Kiểm tra bảng users
  const rowUser = await db.get(
    `SELECT name FROM users WHERE userId = ? AND name != '' AND name NOT LIKE 'UID %' LIMIT 1;`,
    [uid]
  );
  if (rowUser?.name) return rowUser.name;

  // 2. Kiểm tra bảng interactions
  const rowInter = await db.get(
    `SELECT userName FROM interactions WHERE userId = ? AND userName != '' AND userName NOT LIKE 'UID %' ORDER BY id DESC LIMIT 1;`,
    [uid]
  );
  if (rowInter?.userName) return rowInter.userName;

  // 3. Gọi Zalo API (getProfile, getProfileHttp hoặc getUserInfo)
  if (api) {
    try {
      if (typeof api.getProfile === 'function') {
        const res = await api.getProfile(uid);
        const name = res?.data?.displayName || res?.data?.zaloName || res?.data?.dpn || res?.data?.name;
        if (name) {
          const now = Date.now();
          await db.run(
            `INSERT INTO users (userId, name, updatedAt, createdAt) VALUES (?, ?, ?, ?)
             ON CONFLICT(userId) DO UPDATE SET name = excluded.name, updatedAt = excluded.updatedAt;`,
            [uid, name, now, now]
          );
          return name;
        }
      }
      if (typeof api.getProfileHttp === 'function') {
        const res = await api.getProfileHttp(uid);
        const name = res?.data?.displayName || res?.data?.zaloName || res?.data?.dpn || res?.data?.name;
        if (name) {
          const now = Date.now();
          await db.run(
            `INSERT INTO users (userId, name, updatedAt, createdAt) VALUES (?, ?, ?, ?)
             ON CONFLICT(userId) DO UPDATE SET name = excluded.name, updatedAt = excluded.updatedAt;`,
            [uid, name, now, now]
          );
          return name;
        }
      }
      if (typeof api.getUserInfo === 'function') {
        const res = await api.getUserInfo(uid);
        const p = res?.data?.changed_profiles?.[uid]
          || res?.data?.unchanged_profiles?.[uid]
          || res?.changed_profiles?.[uid]
          || res?.unchanged_profiles?.[uid];
        const name = p?.displayName || p?.zaloName;
        if (name) {
          const now = Date.now();
          await db.run(
            `INSERT INTO users (userId, name, updatedAt, createdAt) VALUES (?, ?, ?, ?)
             ON CONFLICT(userId) DO UPDATE SET name = excluded.name, updatedAt = excluded.updatedAt;`,
            [uid, name, now, now]
          );
          return name;
        }
      }
    } catch {}
  }

  return fallback || `UID ${uid}`;
}

export async function findUserIdByName(nameQuery, groupId = null, api = null) {
  if (!nameQuery) return null;
  const q = String(nameQuery).toLowerCase().trim().replace(/^@/, '');
  if (!q) return null;
  await ensureDatabase();

  // 1. Tìm trong database
  const row = await db.get(
    `SELECT userId, name FROM users WHERE LOWER(name) = ? OR LOWER(name) LIKE ? LIMIT 1;`,
    [q, `%${q}%`]
  );
  if (row?.userId) return { userId: row.userId, name: row.name };

  const rowInter = await db.get(
    `SELECT userId, userName FROM interactions WHERE LOWER(userName) = ? OR LOWER(userName) LIKE ? LIMIT 1;`,
    [q, `%${q}%`]
  );
  if (rowInter?.userId) return { userId: rowInter.userId, name: rowInter.userName };

  // 2. Quét danh sách thành viên trong nhóm qua Zalo API nếu có
  if (groupId && api && typeof api.getGroupInfo === 'function' && typeof api.getUserInfo === 'function') {
    try {
      const gInfo = await api.getGroupInfo(groupId);
      const memberList = gInfo?.gridInfoMap?.[groupId]?.memVerList || [];
      const uids = memberList.map((m) => String(m).split('_')[0]).filter(Boolean);
      for (const uid of uids) {
        const uInfo = await api.getUserInfo(uid);
        const p = uInfo?.changed_profiles?.[uid] || uInfo?.unchanged_profiles?.[uid];
        const dName = (p?.displayName || p?.zaloName || '').toLowerCase();
        if (dName && (dName === q || dName.includes(q) || q.includes(dName))) {
          const realName = p.displayName || p.zaloName;
          await db.run(
            `INSERT INTO users (userId, name, coins, updatedAt, createdAt) VALUES (?, ?, 0, ?, ?)
             ON CONFLICT(userId) DO UPDATE SET name = excluded.name;`,
            [uid, realName, Date.now(), Date.now()]
          );
          return { userId: uid, name: realName };
        }
      }
    } catch {}
  }

  return null;
}

export async function increaseMoney(userId, amount, name = '') {
  await ensureDatabase();
  const uid = String(userId);
  const add = Math.max(0, parseInt(amount, 10) || 0);
  const now = Date.now();

  await db.run(
    `INSERT INTO users (userId, name, coins, updatedAt, createdAt) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(userId) DO UPDATE SET
       coins = coins + excluded.coins,
       name = CASE WHEN excluded.name != '' THEN excluded.name ELSE users.name END,
       updatedAt = excluded.updatedAt;`,
    [uid, name, add, now, now]
  );

  return await getUserCoins(uid);
}

export async function decreaseMoney(userId, amount) {
  await ensureDatabase();
  const uid = String(userId);
  const sub = Math.max(0, parseInt(amount, 10) || 0);
  const now = Date.now();

  const current = await getUserCoins(uid);
  const newBalance = Math.max(0, current - sub);

  await db.run(
    `INSERT INTO users (userId, coins, updatedAt, createdAt) VALUES (?, ?, ?, ?)
     ON CONFLICT(userId) DO UPDATE SET
       coins = ?,
       updatedAt = excluded.updatedAt;`,
    [uid, newBalance, now, now, newBalance]
  );

  return newBalance;
}

export async function setMoney(userId, amount, name = '') {
  await ensureDatabase();
  const uid = String(userId);
  const targetCoins = Math.max(0, parseInt(amount, 10) || 0);
  const now = Date.now();

  await db.run(
    `INSERT INTO users (userId, name, coins, updatedAt, createdAt) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(userId) DO UPDATE SET
       coins = excluded.coins,
       name = CASE WHEN excluded.name != '' THEN excluded.name ELSE users.name END,
       updatedAt = excluded.updatedAt;`,
    [uid, name, targetCoins, now, now]
  );

  return targetCoins;
}

// Đối tượng Currencies tương thích với các game bot
export const Currencies = {
  async getData(userId) {
    const money = await getUserCoins(userId);
    return { money };
  },
  async increaseMoney(userId, amount) {
    return await increaseMoney(userId, amount);
  },
  async decreaseMoney(userId, amount) {
    return await decreaseMoney(userId, amount);
  },
  async setMoney(userId, amount) {
    return await setMoney(userId, amount);
  },
};

// Tự động khởi tạo bảng khi nạp module
initDatabase().catch((e) => console.error('[Database init] Lỗi:', e.message));
