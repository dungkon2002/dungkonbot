import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA_DIR = fileURLToPath(new URL('../data', import.meta.url));
const BANS_FILE = path.join(DATA_DIR, 'banned.json');

// Đảm bảo thư mục data tồn tại
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

let bansCache = null;

export function loadBans() {
  if (bansCache) return bansCache;
  try {
    if (fs.existsSync(BANS_FILE)) {
      const raw = fs.readFileSync(BANS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      bansCache = {
        users: parsed?.users || {},
        threads: parsed?.threads || {},
      };
    } else {
      bansCache = { users: {}, threads: {} };
    }
  } catch (err) {
    console.error('[Bans] Lỗi nạp danh sách cấm:', err.message);
    bansCache = { users: {}, threads: {} };
  }
  return bansCache;
}

export function saveBans(data = bansCache) {
  try {
    bansCache = data || { users: {}, threads: {} };
    fs.writeFileSync(BANS_FILE, JSON.stringify(bansCache, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('[Bans] Lỗi lưu danh sách cấm:', err.message);
    return false;
  }
}

/**
 * Định dạng thời gian theo giờ Việt Nam
 */
export function formatBanTime(timestamp) {
  if (!timestamp) return 'Không xác định';
  try {
    const d = new Date(Number(timestamp));
    const vnTime = new Date(d.getTime() + 7 * 3600 * 1000);
    const day = String(vnTime.getUTCDate()).padStart(2, '0');
    const month = String(vnTime.getUTCMonth() + 1).padStart(2, '0');
    const year = vnTime.getUTCFullYear();
    const hours = String(vnTime.getUTCHours()).padStart(2, '0');
    const minutes = String(vnTime.getUTCMinutes()).padStart(2, '0');
    const seconds = String(vnTime.getUTCSeconds()).padStart(2, '0');
    return `${hours}:${minutes}:${seconds} ${day}/${month}/${year}`;
  } catch {
    return 'Không xác định';
  }
}

// ──────────────────────────────────────────────
// QUẢN LÝ CẤM NGƯỜI DÙNG (USER BANS)
// ──────────────────────────────────────────────

export function isUserBanned(userId) {
  if (!userId) return null;
  const bans = loadBans();
  const uid = String(userId);
  return bans.users[uid] || null;
}

export function banUser(userId, { name = '', reason = 'Vi phạm quy định sử dụng bot', bannedBy = '', bannedByName = '' } = {}) {
  if (!userId) return null;
  const bans = loadBans();
  const uid = String(userId);
  const banInfo = {
    userId: uid,
    name: name || `UID ${uid}`,
    reason: reason || 'Vi phạm quy định sử dụng bot',
    bannedBy: String(bannedBy || ''),
    bannedByName: bannedByName || 'Admin',
    bannedAt: Date.now(),
  };
  bans.users[uid] = banInfo;
  saveBans(bans);
  return banInfo;
}

export function unbanUser(userId) {
  if (!userId) return false;
  const bans = loadBans();
  const uid = String(userId);
  if (!bans.users[uid]) {
    return false;
  }
  delete bans.users[uid];
  saveBans(bans);
  return true;
}

export function getBannedUsers() {
  const bans = loadBans();
  return Object.values(bans.users || {});
}

// ──────────────────────────────────────────────
// QUẢN LÝ CẤM NHÓM (THREAD BANS)
// ──────────────────────────────────────────────

export function isThreadBanned(threadId) {
  if (!threadId) return null;
  const bans = loadBans();
  const tid = String(threadId);
  return bans.threads[tid] || null;
}

export function banThread(threadId, { name = '', reason = 'Nhóm vi phạm điều khoản sử dụng bot', bannedBy = '', bannedByName = '' } = {}) {
  if (!threadId) return null;
  const bans = loadBans();
  const tid = String(threadId);
  const banInfo = {
    threadId: tid,
    name: name || `Nhóm ${tid}`,
    reason: reason || 'Nhóm vi phạm điều khoản sử dụng bot',
    bannedBy: String(bannedBy || ''),
    bannedByName: bannedByName || 'Admin',
    bannedAt: Date.now(),
  };
  bans.threads[tid] = banInfo;
  saveBans(bans);
  return banInfo;
}

export function unbanThread(threadId) {
  if (!threadId) return false;
  const bans = loadBans();
  const tid = String(threadId);
  if (!bans.threads[tid]) {
    return false;
  }
  delete bans.threads[tid];
  saveBans(bans);
  return true;
}

export function getBannedThreads() {
  const bans = loadBans();
  return Object.values(bans.threads || {});
}

