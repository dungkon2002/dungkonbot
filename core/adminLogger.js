import { resolveUserName } from './database.js';
import { logger } from '../logger.js';

/**
 * Định dạng thời gian theo giờ Việt Nam (UTC+7): HH:mm:ss DD/MM/YYYY
 */
export function formatLogTime(timestamp = Date.now()) {
  try {
    const d = new Date(Number(timestamp) || Date.now());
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

/**
 * Lấy danh sách UID Admin nhận thông báo DM (loại bỏ UID của chính bot)
 */
export function getAdminRecipients(config, api = null) {
  const ownId = api?.getOwnId
    ? String(api.getOwnId())
    : api?.getBotId
      ? String(api.getBotId())
      : null;

  const list = Array.isArray(config?.adminIds) ? config.adminIds : [];
  return Array.from(new Set(list.map(String))).filter(
    (uid) => uid && /^\d+$/.test(uid) && (!ownId || uid !== ownId)
  );
}

/**
 * Lấy tên nhóm an toàn (tránh crash khi bot vừa bị kick khỏi nhóm)
 */
export async function resolveSafeGroupName(api, groupId, fallback = '', groupNameCache = null) {
  if (!groupId) return fallback || 'Nhóm không xác định';
  const gid = String(groupId);
  if (fallback && String(fallback).trim()) {
    groupNameCache?.set?.(gid, String(fallback).trim());
    return String(fallback).trim();
  }
  if (groupNameCache?.has?.(gid)) {
    return groupNameCache.get(gid);
  }
  try {
    if (typeof api?.getGroupInfo === 'function') {
      const res = await api.getGroupInfo(gid);
      const name = res?.gridInfoMap?.[gid]?.name
        || res?.data?.gridInfoMap?.[gid]?.name
        || res?.data?.name
        || res?.name;
      if (name) {
        groupNameCache?.set?.(gid, name);
        return name;
      }
    }
  } catch {
    // Bỏ qua nếu bot đã rời/bị kick khỏi nhóm nên không đọc được info
  }
  return `Nhóm ${gid}`;
}

/**
 * Lấy tên hiển thị ngắn gọn của người dùng (ưu tiên tên, không kèm UID nếu đã có tên)
 */
export async function resolveSafeUserName(api, uid, fallbackName = '') {
  if (!uid) return 'Thành viên';
  const uidStr = String(uid);
  try {
    const name = await resolveUserName(uidStr, fallbackName, api);
    if (name && !name.startsWith('UID ') && name !== 'Bạn') {
      return name;
    }
  } catch {
    // fallback
  }
  if (fallbackName && !String(fallbackName).startsWith('UID ')) {
    return String(fallbackName);
  }
  return `Thành viên (${uidStr})`;
}

/**
 * Lấy danh sách tên thành viên từ mảng updateMembers
 */
export async function resolveMemberNamesList(api, updateMembers = [], maxShow = 10) {
  if (!Array.isArray(updateMembers) || updateMembers.length === 0) {
    return 'Thành viên';
  }
  const names = [];
  const slice = updateMembers.slice(0, maxShow);
  for (const m of slice) {
    const mid = String(m?.id ?? m?.uid ?? m);
    if (!mid) continue;
    const name = await resolveSafeUserName(api, mid, m?.dName || m?.displayName || '');
    names.push(name);
  }
  if (names.length === 0) return 'Thành viên';
  const extra = updateMembers.length > maxShow ? ` và ${updateMembers.length - maxShow} người khác` : '';
  return names.join(', ') + extra;
}

/**
 * Lấy nhãn hiển thị người dùng: Tên (UID) hoặc UID
 */
export async function resolveSafeUserLabel(api, uid, fallbackName = '') {
  if (!uid) return 'Không rõ';
  const uidStr = String(uid);
  const name = await resolveSafeUserName(api, uidStr, fallbackName);
  if (name && !name.startsWith('Thành viên (')) {
    return `${name} (${uidStr})`;
  }
  return `UID ${uidStr}`;
}

/**
 * Gửi tin nhắn riêng (DM) thông báo log cho toàn bộ Admin Bot
 */
export async function notifyAdmins({ api, config, title, lines = [] }) {
  if (!api) return { sentCount: 0, recipients: [] };

  const recipients = getAdminRecipients(config, api);
  if (recipients.length === 0) {
    return { sentCount: 0, recipients: [] };
  }

  const contentLines = (lines || []).filter(Boolean);
  const msg =
    `📢 [${title}]\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `${contentLines.join('\n')}\n` +
    `⏰ Thời gian: ${formatLogTime()}\n` +
    `━━━━━━━━━━━━━━━━━━━━`;

  let sentCount = 0;
  for (const adminUid of recipients) {
    try {
      if (typeof api.sendText === 'function') {
        await api.sendText(msg, adminUid, { direct: true });
      } else if (typeof api.sendMessage === 'function') {
        await api.sendMessage(msg, adminUid, 0);
      }
      sentCount++;
    } catch (err) {
      logger.warn(`[AdminLog] Không thể gửi log DM tới Admin ${adminUid}: ${err.message}`);
    }
  }

  return { sentCount, recipients };
}

/**
 * Gửi thông báo log khi có thao tác thêm/bớt Admin Bot (!admin / !config)
 */
export async function notifyAdminChange({
  api,
  config,
  action, // 'add' | 'del'
  targetUid,
  targetName = '',
  actorUid = '',
  actorName = '',
  isGroup = false,
  threadId = '',
}) {
  const isAdd = action === 'add';
  const targetLabel = await resolveSafeUserLabel(api, targetUid, targetName);
  const actorLabel = actorUid ? await resolveSafeUserLabel(api, actorUid, actorName) : 'Hệ thống';
  const whereLabel = isGroup && threadId
    ? `Nhóm: ${await resolveSafeGroupName(api, threadId)} (${threadId})`
    : 'Tin nhắn riêng';

  return notifyAdmins({
    api,
    config,
    title: isAdd ? 'BOT LOG - THÊM ADMIN BOT' : 'BOT LOG - BỚT ADMIN BOT',
    lines: [
      `${isAdd ? '➕' : '➖'} Sự kiện: ${isAdd ? 'Cấp quyền Admin Bot mới' : 'Gỡ quyền Admin Bot'}`,
      `👤 Đối tượng: ${targetLabel}`,
      `🛠️ Thực hiện bởi: ${actorLabel}`,
      `📍 Nơi thao tác: ${whereLabel}`,
      `👑 Tổng số Admin hiện tại: ${Array.isArray(config?.adminIds) ? config.adminIds.length : 0} người`,
    ],
  });
}
