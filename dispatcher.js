import { ZaloApiError, GroupEventType } from './api-zalo/index.js';
import { logger, colors } from './logger.js';
import { recordInteraction, Currencies, db } from './core/database.js';
import { isThreadCommandAllowed, getThreadAdminOnly } from './commands/admin/adminonly.js';
import { isUserBanned, isThreadBanned, formatBanTime } from './core/bans.js';
import {
  notifyAdmins,
  resolveSafeGroupName,
  resolveSafeUserLabel,
  resolveSafeUserName,
  resolveMemberNamesList,
} from './core/adminLogger.js';

export class MessageDispatcher {
  constructor({ api, loader, config }) {
    this.api = api;
    this.loader = loader;
    this.config = config;
    this.cooldowns = new Map();
    this.processedMessages = new Set();
    this.processedGroupEvents = new Map();
    this.groupNameCache = new Map();
    this.groupInfoCache = new Map();
    this.botStartTime = Date.now();

    // Khởi chạy hàm onLoad cho tất cả lệnh có hỗ trợ (ví dụ: khởi tạo kết nối SSE nông trại)
    for (const cmd of this.loader.list()) {
      if (typeof cmd?.onLoad === 'function') {
        try {
          cmd.onLoad({ api: this.api, config: this.config });
        } catch (e) {
          logger.error(`Lỗi onLoad (${cmd.name}):`, e.message);
        }
      }
    }
  }

  async getGroupName(groupId) {
    if (!groupId) return null;
    const gid = String(groupId);
    if (this.groupNameCache.has(gid)) return this.groupNameCache.get(gid);
    try {
      if (typeof this.api.getGroupInfo === 'function') {
        const res = await this.api.getGroupInfo(gid);
        const name = res?.gridInfoMap?.[gid]?.name
          || res?.data?.gridInfoMap?.[gid]?.name
          || res?.data?.name
          || res?.name;
        if (name) {
          this.groupNameCache.set(gid, name);
          return name;
        }
      }
    } catch {
      // Bỏ qua nếu không lấy được tên nhóm
    }
    return null;
  }

  async getGroupDetails(groupId) {
    if (!groupId) return null;
    const gid = String(groupId);
    const cached = this.groupInfoCache.get(gid);
    if (cached && Date.now() - cached.time < 60000) {
      return cached.data;
    }
    try {
      if (typeof this.api.getGroupInfo === 'function') {
        const res = await this.api.getGroupInfo(gid);
        const info = res?.gridInfoMap?.[gid]
          || res?.data?.gridInfoMap?.[gid]
          || res?.data
          || res;
        if (info) {
          this.groupInfoCache.set(gid, { time: Date.now(), data: info });
          return info;
        }
      }
    } catch {
      // Bỏ qua lỗi
    }
    return null;
  }

  /**
   * Phân quyền 5 cấp bậc từ cao tới thấp:
   * Level 4: Admin Bot (adminIds)
   * Level 3: Người điều hành (operatorIds / modIds)
   * Level 2: Chủ nhóm (Trưởng nhóm: creatorId của nhóm Zalo)
   * Level 1: Quản trị viên (Phó nhóm: adminIds của nhóm Zalo)
   * Level 0: Người dùng (Thành viên bình thường)
   */
  async getUserPermissionLevel({ senderId, targetId, isGroup }) {
    const senderIdStr = String(senderId);

    // Level 4: Admin Bot
    const adminIds = (this.config.adminIds || []).map(String);
    if (adminIds.includes(senderIdStr)) {
      return 4;
    }

    // Level 3: Người điều hành (Bot Operator / Moderator)
    const operatorIds = (this.config.operatorIds || this.config.modIds || []).map(String);
    if (operatorIds.includes(senderIdStr)) {
      return 3;
    }

    // Kiểm tra trong nhóm (Level 2 & Level 1)
    if (isGroup && targetId) {
      const gInfo = await this.getGroupDetails(targetId);
      if (gInfo) {
        const creatorId = String(gInfo.creatorId || '');
        // Level 2: Chủ nhóm (Trưởng nhóm)
        if (creatorId && creatorId === senderIdStr) {
          return 2;
        }

        // Level 1: Quản trị viên (Phó nhóm)
        const groupAdminIds = Array.isArray(gInfo.adminIds) ? gInfo.adminIds.map(String) : [];
        if (groupAdminIds.includes(senderIdStr)) {
          return 1;
        }
      }
    }

    // Level 0: Người dùng
    return 0;
  }

  async handleMessage(event) {
    try {
      let rawText = event.text?.trim() || '';
      if (!rawText && typeof event.data?.content === 'string') {
        rawText = event.data.content.trim();
      }
      if (rawText.startsWith('{') && rawText.endsWith('}')) {
        try {
          const parsed = JSON.parse(rawText);
          rawText = (parsed.title || parsed.text || parsed.content || parsed.msg || parsed.desc || rawText).trim();
        } catch {
          // Bỏ qua
        }
      }
      if (!rawText) return;

      // 1. Bỏ qua tin nhắn lịch sử (gửi trước khi bot khởi động quá 5 giây)
      const rawTimestamp = Number(event.timestamp);
      if (rawTimestamp > 0) {
        const msgTimeMs = rawTimestamp < 1e11 ? rawTimestamp * 1000 : rawTimestamp;
        if (msgTimeMs < this.botStartTime - 5000) {
          return;
        }
      }

      // 2. Chống xử lý trùng lặp tin nhắn (Message Deduplication)
      const dedupeKey = event.messageId
        ? String(event.messageId)
        : `${event.senderId}_${event.timestamp}_${rawText}`;

      if (this.processedMessages.has(dedupeKey)) {
        return;
      }
      this.processedMessages.add(dedupeKey);
      if (this.processedMessages.size > 2000) {
        const oldest = this.processedMessages.values().next().value;
        this.processedMessages.delete(oldest);
      }

      const ownId = this.api.getOwnId() ? String(this.api.getOwnId()) : null;
      const senderId = String(event.senderId ?? '');

      // Xử lý tin nhắn do chính bot gửi
      if (ownId && senderId && senderId === ownId) {
        if (this.config.ignoreSelf && !this.config.allowSelfCommands) {
          return;
        }
      }

      // Xác định loại hội thoại: Cá nhân (Direct) hay Nhóm (Group)
      // Ưu tiên cao nhất: conversationKind được xác định trực tiếp từ loại tin nhắn Zalo
      const isExplicitDirect = event.conversationKind === 'chat' || event.conversationKind === 'direct';
      const isExplicitGroup = event.conversationKind === 'group';

      let isGroup = false;
      if (isExplicitDirect) {
        isGroup = false;
      } else if (isExplicitGroup) {
        isGroup = true;
      } else {
        // Fallback dự phòng cho tin nhắn dạng cũ
        const rawGroupId = event.groupId
          ?? event.data?.groupId
          ?? event.data?.grid
          ?? event.data?.gId
          ?? event.data?.gid;
        const hasGmi = Boolean(event.data?.gmi || event.raw?.gmi);
        const isGroupEventType = typeof event.eventType === 'string' && event.eventType.toLowerCase().includes('group');
        const isGroupCommand = event.commandId === 201 || event.commandId === 10207;
        isGroup = Boolean(rawGroupId) || hasGmi || isGroupEventType || isGroupCommand;
      }

      const isDirect = !isGroup;

      let targetId = null;
      if (isGroup) {
        targetId = event.groupId ?? event.conversationId ?? event.data?.grid ?? event.data?.groupId;
      } else {
        // Nhắn riêng 1-1: gửi về người nhắn (hoặc conversationId của cuộc hội thoại)
        if (ownId && senderId === ownId) {
          // Trường hợp chính tài khoản bot nhắn tin tới ai đó
          targetId = event.conversationId ?? event.data?.toU ?? event.data?.dId ?? event.data?.to;
        } else {
          // Người khác nhắn tin riêng cho bot
          targetId = event.conversationId ?? senderId;
        }
      }

      if (!targetId || String(targetId).trim() === '' || String(targetId) === '0' || String(targetId) === 'NaN') {
        console.warn(`[Bot Warn] Không thể xác định targetId hợp lệ (senderId=${senderId}, convId=${event.conversationId})`);
        return;
      }
      targetId = String(targetId);

      // Tự động ghi nhận tương tác vào SQLite Database cho thành viên nhóm
      if (isGroup && targetId && senderId && senderId !== ownId) {
        this.getGroupName(targetId).then((gName) => {
          recordInteraction(targetId, senderId, event.senderName || '', gName || event.groupName || '').catch(() => {});
        }).catch(() => {
          recordInteraction(targetId, senderId, event.senderName || '', event.groupName || '').catch(() => {});
        });
      }

      // Helpers gửi tin tiện dụng truyền vào command
      const reply = async (text, options = {}) => {
        return this.api.sendText(text, targetId, { direct: isDirect, ...options });
      };

      const sendEffect = async (effect, options = {}) => {
        return this.api.sendEffect(effect, targetId, { direct: isDirect, ...options });
      };

      const sendEmoticon = async (emoticon, options = {}) => {
        return this.api.sendEmoticon(emoticon, targetId, { direct: isDirect, ...options });
      };

      const sendPhoto = async (source, options = {}) => {
        return this.api.sendPhoto(source, targetId, { direct: isDirect, ...options });
      };

      const sendVideo = async (videoSpec, options = {}) => {
        return this.api.sendVideo(videoSpec, targetId, { direct: isDirect, ...options });
      };

      const sendAttachment = async (source, options = {}) => {
        return this.api.sendAttachment(source, targetId, { direct: isDirect, ...options });
      };

      const sendVoice = async (source, options = {}) => {
        return this.api.sendVoice(source, targetId, { direct: isDirect, ...options });
      };

      // Hiển thị khung viền Console nếu đang BẬT chế độ toàn cục (Áp dụng cho TẤT CẢ các nhóm, tin nhắn riêng, lệnh, reply và chat thường)
      if (global.consoleBoxEnabled !== false && this.config.logging !== false) {
        const consoleCmd = this.loader.get('console');
        if (consoleCmd && typeof consoleCmd.renderConsoleBox === 'function') {
          consoleCmd.renderConsoleBox({
            event,
            rawText,
            isGroup,
            targetId,
            senderId,
            api: this.api,
            getGroupName: (id) => this.getGroupName(id),
          }).catch(() => {});
        }
      }

      // 3. Kiểm tra tiền tố lệnh (Prefix)
      const prefix = this.config.prefix;
      const isCommand = rawText.startsWith(prefix);

      // Nếu KHÔNG phải lệnh (không bắt đầu bằng tiền tố), mới kiểm tra xử lý tin nhắn tương tác Reply
      // Đảm bảo tin nhắn lệnh (như !reload, !help, !ping...) luôn được ưu tiên thực thi, không bị chặn bởi handleReply
      if (!isCommand) {
        // Nếu người dùng hoặc nhóm đang bị cấm -> không phản hồi reply hoặc event
        if (isUserBanned(senderId) || (isGroup && targetId && isThreadBanned(targetId))) {
          return;
        }

        for (const cmd of this.loader.list()) {
          if (cmd?.handleReply && typeof cmd.handleReply === 'function') {
            try {
              const handled = await cmd.handleReply({
                event,
                rawText,
                targetId,
                senderId,
                isGroup,
                isDirect,
                reply,
                sendPhoto,
                sendVideo,
                sendAttachment,
                sendVoice,
                config: this.config,
                api: this.api,
              });
              if (handled) {
                if (this.config.logging && !global.consoleBoxEnabled) {
                  const who = event.senderName ? `${colors.white}${event.senderName}${colors.reset}` : `${colors.white}${senderId}${colors.reset}`;
                  const scope = isGroup ? `${colors.yellow}[Group: ${targetId}]${colors.reset}` : `${colors.cyan}[Direct]${colors.reset}`;
                  logger.reply(`${who} ${colors.gray}→${colors.reset} "${colors.yellow}${rawText}${colors.reset}" cho lệnh [${colors.magenta}${cmd.name}${colors.reset}] ${scope}`);
                }
                return;
              }
            } catch (replyErr) {
              logger.error(`Lỗi tương tác reply (${cmd.name}):`, replyErr.message);
            }
          }
        }
      }

      // In nhật ký mọi tin nhắn thường (không phải lệnh) lên console (tạm tắt nếu đang bật chế độ khung console)
      if (!isCommand && this.config.logging && !global.consoleBoxEnabled) {
        if (isGroup) {
          const groupName = event.groupName || (await this.getGroupName(targetId)) || `Nhóm ${targetId}`;
          logger.chatGroup({
            groupName,
            groupId: targetId,
            senderName: event.senderName,
            senderId,
            text: rawText,
            quote: event.quote,
          });
        } else {
          logger.chatDirect({
            senderName: event.senderName,
            senderId,
            text: rawText,
            quote: event.quote,
          });
        }
      }

      // 5. Xử lý các sự kiện tin nhắn tự động (Non-command handlers, e.g. autodow)
      if (!isCommand) {
        for (const cmd of this.loader.list()) {
          if (cmd?.handleEvent && typeof cmd.handleEvent === 'function') {
            try {
              await cmd.handleEvent({
                event,
                rawText,
                targetId,
                senderId,
                isGroup,
                isDirect,
                reply,
                sendPhoto,
                sendVideo,
                sendAttachment,
                sendVoice,
                config: this.config,
                api: this.api,
              });
            } catch (eventErr) {
              logger.error(`Lỗi handleEvent (${cmd.name}):`, eventErr.message);
            }
          }
        }
        return;
      }

      const body = rawText.slice(prefix.length).trim();
      if (!body) {
        const now = Date.now();
        const lastWarn = this.cooldowns.get(`${senderId}:__unknown__`) ?? 0;
        if (now - lastWarn > 1500) {
          this.cooldowns.set(`${senderId}:__unknown__`, now);
          await reply(`⚠️ Lệnh bạn không đúng, vui lòng dùng lệnh ${prefix}help để xem lệnh.`);
        }
        return;
      }

      const [commandTrigger, ...args] = body.split(/\s+/);
      const command = this.loader.get(commandTrigger);

      if (!command) {
        const now = Date.now();
        const lastWarn = this.cooldowns.get(`${senderId}:__unknown__`) ?? 0;
        if (now - lastWarn > 1500) {
          this.cooldowns.set(`${senderId}:__unknown__`, now);
          await reply(`⚠️ Lệnh bạn không đúng, vui lòng dùng lệnh ${prefix}help để xem lệnh.`);
        }
        return;
      }

      // Kiểm tra phân quyền (hasPermssion / hasPermission / adminOnly)
      // Thang phân quyền 4 3 2 1 0 từ cao tới thấp:
      // 4: Admin Bot
      // 3: Người điều hành (Operator / Moderator)
      // 2: Chủ nhóm (Trưởng nhóm)
      // 1: Quản trị viên (Phó nhóm)
      // 0: Người dùng
      const requiredPermission = Number(
        command.hasPermssion ?? command.hasPermission ?? (command.adminOnly ? 4 : 0)
      );

      const userPermission = await this.getUserPermissionLevel({ senderId, targetId, isGroup });

      // 1. Kiểm tra nhóm chat có bị cấm không (Thread Ban)
      if (isGroup && targetId) {
        const threadBan = isThreadBanned(targetId);
        if (threadBan) {
          // Cho phép Admin Bot (Level 4) vẫn có thể dùng lệnh để gỡ cấm (!thread unban)
          if (userPermission < 4) {
            const now = Date.now();
            const lastWarn = this.cooldowns.get(`${targetId}:__thread_banned__`) ?? 0;
            if (now - lastWarn > 4000) {
              this.cooldowns.set(`${targetId}:__thread_banned__`, now);
              await reply(
                `⛔ NHÓM NÀY ĐÃ BỊ CẤM SỬ DỤNG BOT!\n` +
                `━━━━━━━━━━━━━━━━━━━━\n` +
                `📌 Lý do cấm: ${threadBan.reason}\n` +
                `⏰ Thời gian: ${formatBanTime(threadBan.bannedAt)}\n` +
                `👑 Cấm bởi: ${threadBan.bannedByName || 'Admin'}\n` +
                `💡 Liên hệ Admin bot để được mở lại quyền cho nhóm.`
              );
            }
            return;
          }
        }
      }

      // 2. Kiểm tra người dùng có bị cấm không (User Ban)
      const userBan = isUserBanned(senderId);
      if (userBan) {
        // Admin Bot không bao giờ bị cấm
        if (userPermission < 4) {
          const now = Date.now();
          const lastWarn = this.cooldowns.get(`${senderId}:__user_banned__`) ?? 0;
          if (now - lastWarn > 4000) {
            this.cooldowns.set(`${senderId}:__user_banned__`, now);
            await reply(
              `⛔ BẠN ĐÃ BỊ CẤM SỬ DỤNG BOT!\n` +
              `━━━━━━━━━━━━━━━━━━━━\n` +
              `📌 Lý do cấm: ${userBan.reason}\n` +
              `⏰ Thời gian: ${formatBanTime(userBan.bannedAt)}\n` +
              `👑 Cấm bởi: ${userBan.bannedByName || 'Admin'}\n` +
              `💡 Liên hệ Admin bot nếu bạn cho rằng đây là sự nhầm lẫn.`
            );
          }
          return;
        }
      }

      if (userPermission < requiredPermission) {
        const PERMISSION_NAMES = {
          0: 'Người dùng',
          1: 'Quản trị viên (Phó nhóm)',
          2: 'Chủ nhóm (Trưởng nhóm)',
          3: 'Người điều hành',
          4: 'Admin Bot',
        };

        const requiredName = PERMISSION_NAMES[requiredPermission] || `Level ${requiredPermission}`;
        const userRoleName = PERMISSION_NAMES[userPermission] || `Level ${userPermission}`;

        if (!isGroup && (requiredPermission === 1 || requiredPermission === 2)) {
          await reply(
            `⚠️ Lệnh "${prefix}${commandTrigger}" yêu cầu quyền ${requiredName} (Level ${requiredPermission}) và chỉ khả dụng khi sử dụng trong Nhóm chat (Group)!`
          );
        } else {
          await reply(
            `⛔ Bạn không đủ quyền hạn để sử dụng lệnh "${prefix}${commandTrigger}"!\n` +
            `━━━━━━━━━━━━━━━━━━━━\n` +
            `📌 Quyền yêu cầu: ${requiredName} (Level ${requiredPermission})\n` +
            `👤 Quyền của bạn: ${userRoleName} (Level ${userPermission})\n` +
            `💡 Hãy liên hệ Admin Bot hoặc Trưởng nhóm nếu bạn cần hỗ trợ.`
          );
        }
        return;
      }

      // Kiểm tra chế độ AdminOnly của nhóm (nếu có)
      if (isGroup && targetId && command.name !== 'adminonly') {
        const allowedInThread = isThreadCommandAllowed(targetId, command.name, command.category, userPermission);
        if (!allowedInThread) {
          const tSetting = getThreadAdminOnly(targetId);
          if (tSetting.mode === 'admin' || tSetting.hasPermssion >= 2) {
            await reply(
              `⛔ Nhóm này đang bật chế độ [CHỈ ADMIN BOT] sử dụng bot!\n` +
              `━━━━━━━━━━━━━━━━━━━━\n` +
              `💡 Chỉ Admin của bot mới được gõ lệnh trong nhóm này.`
            );
          } else {
            await reply(
              `⛔ Nhóm này đang bật chế độ [CHỈ QUẢN TRỊ VIÊN] sử dụng bot!\n` +
              `━━━━━━━━━━━━━━━━━━━━\n` +
              `💡 Chỉ QTV nhóm và Admin bot mới được gõ lệnh.\n` +
              `📌 Gõ "${prefix}adminonly status" để xem các lệnh/mục được ngoại lệ cho thành viên thường.`
            );
          }
          return;
        }
      }

      // Kiểm tra Cooldown (chống spam)
      const cooldownMs = command.cooldownMs ?? this.config.defaultCooldownMs ?? 1500;
      const cooldownKey = `${senderId}:${command.name}`;
      const now = Date.now();
      const lastUsed = this.cooldowns.get(cooldownKey) ?? 0;

      if (now - lastUsed < cooldownMs) {
        const remainingSec = ((cooldownMs - (now - lastUsed)) / 1000).toFixed(1);
        await reply(`⏳ Thao tác quá nhanh! Vui lòng chờ ${remainingSec}s trước khi dùng lại.`);
        return;
      }
      this.cooldowns.set(cooldownKey, now);

      if (this.config.logging && !global.consoleBoxEnabled) {
        const who = event.senderName ? `${colors.white}${event.senderName}${colors.reset} (${colors.gray}${senderId}${colors.reset})` : `${colors.white}${senderId}${colors.reset}`;
        let scope = '';
        if (isGroup) {
          const groupName = event.groupName || (await this.getGroupName(targetId)) || `Nhóm ${targetId}`;
          scope = `${colors.bold}${colors.cyan}[Nhóm: ${groupName}]${colors.reset}`;
        } else {
          scope = `${colors.bold}${colors.pink}[Tin Riêng]${colors.reset}`;
        }
        const cmdStr = `${colors.orange}${prefix}${commandTrigger}${colors.reset}${args.length ? ' ' + colors.dim + args.join(' ') + colors.reset : ''}`;
        logger.command(`${scope} ${who} ${colors.gray}→${colors.reset} ${cmdStr}`);
      }

      // Thực thi lệnh
      await command.execute({
        api: this.api,
        event,
        rawText,
        args,
        reply,
        sendEffect,
        sendEmoticon,
        sendPhoto,
        sendVideo,
        sendAttachment,
        sendVoice,
        loader: this.loader,
        config: this.config,
        userPermission,
        permissionLevel: userPermission,
        targetId,
        senderId,
        isGroup,
        isDirect,
        Currencies,
        db,
      });

    } catch (error) {
      logger.error(`Lỗi thực thi tin nhắn (${event.senderId}):`, error.message);
      try {
        if (targetId) {
          const errMsg = error?.name === 'ZaloApiError' || error?.code
            ? `⚠️ Lỗi Zalo API [${error.code || ''}]: ${error.message}`
            : `⚠️ Có lỗi xảy ra khi thực hiện lệnh: ${error.message}`;
          await this.api.sendText(errMsg, targetId, { direct: isDirect });
        }
      } catch {
        // Bỏ qua nếu không thể gửi tin báo lỗi
      }
    }
  }

  /**
   * Xử lý các sự kiện nhóm Zalo: thêm bot vào nhóm, kick bot khỏi nhóm, thêm/bớt QTV nhóm
   */
  async handleGroupEvent(groupEvent) {
    try {
      if (!groupEvent || typeof groupEvent !== 'object') return;
      const type = groupEvent.type;
      const data = groupEvent.data || {};
      const threadId = String(groupEvent.threadId || data.groupId || '');
      if (!threadId) return;

      // Xóa cache chi tiết nhóm để cập nhật lại quyền QTV / thành viên mới nhất
      this.groupInfoCache.delete(threadId);
      if (data.groupName) {
        this.groupNameCache.set(threadId, String(data.groupName));
      }

      const ownId = this.api?.getOwnId
        ? String(this.api.getOwnId())
        : this.api?.getBotId
          ? String(this.api.getBotId())
          : '';

      const updateMembers = Array.isArray(data.updateMembers) ? data.updateMembers : [];
      const memberIds = updateMembers
        .map((m) => String(m?.id ?? m?.uid ?? m))
        .filter(Boolean);
      const actorId = String(data.sourceId || data.actorId || data.uidFrom || '');

      // Chống xử lý trùng lặp sự kiện nhóm
      const dedupeKey = `${type}:${threadId}:${actorId}:${[...memberIds].sort().join(',')}`;
      const now = Date.now();
      const prevTime = this.processedGroupEvents.get(dedupeKey) ?? 0;
      if (now - prevTime < 10000) return;
      this.processedGroupEvents.set(dedupeKey, now);
      if (this.processedGroupEvents.size > 500) {
        const oldestKey = this.processedGroupEvents.keys().next().value;
        this.processedGroupEvents.delete(oldestKey);
      }

      const involvesBot = Boolean(ownId) && (
        memberIds.includes(ownId) ||
        (type === GroupEventType.LEAVE && memberIds.length === 0 && actorId === ownId)
      );

      // 1. Sự kiện: THÊM BOT HOẶC THÀNH VIÊN VÀO NHÓM (Tự tham gia bằng link / Được thêm vào)
      if (type === GroupEventType.JOIN) {
        const prefix = this.config.prefix || '!';
        const botName = this.config.botName || 'Bot';
        const groupName = await resolveSafeGroupName(this.api, threadId, data.groupName, this.groupNameCache);

        if (involvesBot) {
          const actorLabel = actorId
            ? await resolveSafeUserLabel(this.api, actorId)
            : 'Không xác định';

          // Chờ ngắn để Zalo đồng bộ thành viên mới trước khi gửi thông báo vào nhóm
          await new Promise((r) => setTimeout(r, 600));

          let groupNotified = false;
          try {
            await this.api.sendText(
              `🤖 [KẾT NỐI BOT THÀNH CÔNG]\n` +
              `━━━━━━━━━━━━━━━━━━━━\n` +
              `✅ Đã kết nối bot ${botName} thành công!\n` +
              `📌 Dùng lệnh ${prefix}help để xem lệnh.\n` +
              `━━━━━━━━━━━━━━━━━━━━\n` +
              `💡 Chúc mọi người trò chuyện vui vẻ!`,
              threadId,
              { direct: false }
            );
            groupNotified = true;
          } catch (sendErr) {
            logger.error(`Lỗi gửi lời chào vào nhóm ${threadId}:`, sendErr.message);
          }

          logger.success(`📥 Bot đã được thêm vào nhóm "${groupName}" (${threadId}) bởi ${actorLabel}`);

          await notifyAdmins({
            api: this.api,
            config: this.config,
            title: 'BOT LOG - THÊM BOT VÀO NHÓM',
            lines: [
              `📥 Sự kiện: Bot được thêm vào nhóm mới`,
              `🏷️ Tên nhóm: ${groupName}`,
              `🆔 ID Nhóm: ${threadId}`,
              `👤 Người thêm: ${actorLabel}`,
              groupNotified
                ? `✅ Trạng thái: Đã gửi thông báo kết nối tới nhóm`
                : `⚠️ Trạng thái: Chưa gửi được tin chào tới nhóm`,
            ],
          });
          return;
        }

        // Thành viên mới vào nhóm (tự tham gia bằng link hoặc được người khác thêm vào)
        const memberNames = await resolveMemberNamesList(this.api, updateMembers);
        const isSelfJoinByLink = !actorId || actorId === '0' || memberIds.every((id) => id === actorId);
        const gInfo = await this.getGroupDetails(threadId);
        const totalMembers = Number(gInfo?.totalMember) || (Array.isArray(gInfo?.memVerList) ? gInfo.memVerList.length : 0);

        let joinHeadline = '';
        if (isSelfJoinByLink) {
          joinHeadline = `👋 Chào mừng ${memberNames} đã tự tham gia nhóm bằng link!`;
        } else {
          const actorName = await resolveSafeUserName(this.api, actorId);
          joinHeadline = `👋 Chào mừng ${memberNames} đã được ${actorName} thêm vào nhóm!`;
        }

        const welcomeLines = [
          `🎉 [CHÀO MỪNG THÀNH VIÊN MỚI]`,
          `━━━━━━━━━━━━━━━━━━━━`,
          joinHeadline,
          `🏷️ Nhóm: ${groupName}`,
        ];
        if (totalMembers > 0) {
          welcomeLines.push(`👥 Tổng thành viên: ${totalMembers}`);
        }
        welcomeLines.push(`📌 Dùng lệnh ${prefix}help để xem các lệnh của bot nhé!`);

        try {
          await this.api.sendText(welcomeLines.join('\n'), threadId, { direct: false });
          logger.system(`👋 [${groupName}] ${joinHeadline}`);
        } catch (sendErr) {
          logger.error(`Lỗi gửi thông báo thành viên mới vào nhóm ${threadId}:`, sendErr.message);
        }
        return;
      }

      // 2. Sự kiện: KICK / CHẶN / RỜI KHỎI NHÓM
      if (
        type === GroupEventType.REMOVE_MEMBER ||
        type === GroupEventType.BLOCK_MEMBER ||
        type === GroupEventType.LEAVE
      ) {
        const groupName = await resolveSafeGroupName(this.api, threadId, data.groupName, this.groupNameCache);

        if (involvesBot) {
          let actorLabel = 'Không xác định';
          if (actorId) {
            actorLabel = actorId === ownId
              ? `${this.config.botName || 'Bot'} (${ownId})`
              : await resolveSafeUserLabel(this.api, actorId);
          }

          const actionLabel = type === GroupEventType.BLOCK_MEMBER
            ? 'Bot bị kick và chặn khỏi nhóm'
            : type === GroupEventType.REMOVE_MEMBER
              ? 'Bot bị kick khỏi nhóm'
              : actorId && actorId !== ownId
                ? 'Bot bị mời/kick khỏi nhóm'
                : 'Bot đã rời khỏi nhóm';

          logger.warn(`📤 ${actionLabel}: "${groupName}" (${threadId}) bởi ${actorLabel}`);

          await notifyAdmins({
            api: this.api,
            config: this.config,
            title: 'BOT LOG - KICK BOT KHỎI NHÓM',
            lines: [
              `📤 Sự kiện: ${actionLabel}`,
              `🏷️ Tên nhóm: ${groupName}`,
              `🆔 ID Nhóm: ${threadId}`,
              `👤 Người thực hiện: ${actorLabel}`,
            ],
          });
          return;
        }

        // Thành viên khác rời nhóm (tự rời hoặc bị kick)
        const memberNames = await resolveMemberNamesList(this.api, updateMembers);
        const isKicked =
          type === GroupEventType.REMOVE_MEMBER ||
          type === GroupEventType.BLOCK_MEMBER ||
          (Boolean(actorId) && actorId !== '0' && !memberIds.includes(actorId));

        const gInfo = await this.getGroupDetails(threadId);
        const totalMembers = Number(gInfo?.totalMember) || (Array.isArray(gInfo?.memVerList) ? gInfo.memVerList.length : 0);

        let leaveHeadline = '';
        if (isKicked) {
          const actorName = actorId && actorId !== '0'
            ? await resolveSafeUserName(this.api, actorId)
            : 'Quản trị viên';
          const kickAction = type === GroupEventType.BLOCK_MEMBER
            ? 'đã bị kick và chặn khỏi nhóm'
            : 'đã bị kick khỏi nhóm';
          leaveHeadline = `🚫 ${memberNames} ${kickAction} bởi ${actorName}!`;
        } else {
          leaveHeadline = `🚪 ${memberNames} đã tự rời khỏi nhóm!`;
        }

        const leaveLines = [
          isKicked ? `📤 [THÔNG BÁO RỜI NHÓM]` : `👋 [THÔNG BÁO RỜI NHÓM]`,
          `━━━━━━━━━━━━━━━━━━━━`,
          leaveHeadline,
          `🏷️ Nhóm: ${groupName}`,
        ];
        if (totalMembers > 0) {
          leaveLines.push(`👥 Thành viên còn lại: ${totalMembers}`);
        }

        try {
          await this.api.sendText(leaveLines.join('\n'), threadId, { direct: false });
          logger.system(`🚪 [${groupName}] ${leaveHeadline}`);
        } catch (sendErr) {
          logger.error(`Lỗi gửi thông báo rời nhóm ${threadId}:`, sendErr.message);
        }
        return;
      }

      // 3. Sự kiện: THÊM / BỚT QUẢN TRỊ VIÊN NHÓM
      if (type === GroupEventType.ADD_ADMIN || type === GroupEventType.REMOVE_ADMIN) {
        const isAdd = type === GroupEventType.ADD_ADMIN;
        const groupName = await resolveSafeGroupName(this.api, threadId, data.groupName, this.groupNameCache);
        const actorLabel = actorId
          ? await resolveSafeUserLabel(this.api, actorId)
          : 'Không xác định';

        const targetLabels = [];
        for (const m of updateMembers) {
          const mid = String(m?.id ?? m?.uid ?? m);
          if (!mid) continue;
          const label = await resolveSafeUserLabel(this.api, mid, m?.dName || '');
          targetLabels.push(mid === ownId ? `${label} [Bot 🤖]` : label);
        }

        logger.system(
          `${isAdd ? '🛡️' : '🔻'} [${groupName}] ${isAdd ? 'Thêm QTV nhóm' : 'Gỡ QTV nhóm'}: ${targetLabels.join(', ') || 'Không rõ'}`
        );

        await notifyAdmins({
          api: this.api,
          config: this.config,
          title: isAdd ? 'BOT LOG - THÊM QTV NHÓM' : 'BOT LOG - BỚT QTV NHÓM',
          lines: [
            `${isAdd ? '🛡️' : '🔻'} Sự kiện: ${isAdd ? 'Thêm Quản trị viên nhóm' : 'Gỡ quyền Quản trị viên nhóm'}`,
            `🏷️ Tên nhóm: ${groupName}`,
            `🆔 ID Nhóm: ${threadId}`,
            `👥 Đối tượng: ${targetLabels.join(', ') || 'Không xác định'}`,
            `👤 Người thực hiện: ${actorLabel}`,
          ],
        });
      }
    } catch (err) {
      logger.error(`Lỗi xử lý sự kiện nhóm:`, err.message);
    }
  }
}
