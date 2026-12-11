import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const GROUP_EVENT_TYPES = {
  JOIN: 1,
  LEAVE: 2,
  REMOVE_MEMBER: 3,
  BLOCK_MEMBER: 4,
  ADD_ADMIN: 8,
  REMOVE_ADMIN: 9,
};

const IOS_GROUP_CHAT_TYPE_MAP = {
  'group.join.v2': GROUP_EVENT_TYPES.JOIN,
  'group.leave': GROUP_EVENT_TYPES.LEAVE,
  'group.force.leave.v2': GROUP_EVENT_TYPES.REMOVE_MEMBER,
  'group.update.block': GROUP_EVENT_TYPES.BLOCK_MEMBER,
  'group.add.admin': GROUP_EVENT_TYPES.ADD_ADMIN,
  'group.remove.admin': GROUP_EVENT_TYPES.REMOVE_ADMIN,
};

export function normalizeFcaType(rawType) {
  const clean = String(rawType || '').toLowerCase().trim();
  if (clean === 'ios' || clean === 'zca_ios' || clean === 'zca-ios' || clean === 'zca_ios-main') {
    return 'ios';
  }
  return 'web';
}

export function tryParseJson(val) {
  if (typeof val !== 'string') return val;
  const trimmed = val.trim();
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return val;
    }
  }
  return val;
}

function getClientConfig(rootDir) {
  let imei = 'ba84116f-e091-4cf8-83e9-e1034f923a20-6967ec7261b3cbe6a91d798c6b951c60';
  let userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36';

  const cfgPath = path.join(rootDir, 'config.json');
  if (fs.existsSync(cfgPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (cfg.imei) imei = cfg.imei;
      if (cfg.userAgent) userAgent = cfg.userAgent;
    } catch {
      // Dùng mặc định
    }
  }
  return { imei, userAgent };
}

function normalizeMentionsList(rawMentions, text) {
  let mentions = tryParseJson(rawMentions);
  if (!Array.isArray(mentions)) {
    mentions = [];
  }
  for (const m of mentions) {
    if (m && typeof m === 'object' && !m.dName && typeof text === 'string' && typeof m.pos === 'number' && typeof m.len === 'number') {
      const sub = text.slice(m.pos, m.pos + m.len).trim();
      if (sub) {
        m.dName = sub.replace(/^@/, '').trim();
      }
    }
  }
  return mentions;
}

function extractQuoteObject(rawQuote, contentObj) {
  const quoteObj = tryParseJson(rawQuote);
  if (quoteObj && typeof quoteObj === 'object') {
    return {
      msg: quoteObj.text || quoteObj.content || quoteObj.msg || quoteObj.desc || quoteObj.title || '',
      fromU: quoteObj.uidFrom || quoteObj.fromU || quoteObj.ownerId || '',
      ownerId: quoteObj.ownerId || quoteObj.uidFrom || quoteObj.fromU || '',
      globalMsgId: quoteObj.globalMsgId || quoteObj.msgId || quoteObj.cliMsgId || '',
      cliMsgId: quoteObj.cliMsgId || quoteObj.globalMsgId || '',
      raw: quoteObj,
    };
  }
  if (contentObj && typeof contentObj === 'object' && (contentObj.desc || contentObj.fromU || contentObj.ts)) {
    return {
      msg: contentObj.desc || contentObj.content || '',
      fromU: contentObj.fromU || '',
      ownerId: contentObj.fromU || '',
      globalMsgId: '',
      cliMsgId: '',
      raw: contentObj,
    };
  }
  return null;
}

export function adaptWebMessage(msg) {
  const isGroup = Number(msg?.type) === 1 || msg?.constructor?.name === 'GroupMessage';
  const senderId = String(msg?.data?.uidFrom ?? msg?.data?.senderId ?? '');
  const senderName = String(msg?.data?.dName ?? msg?.data?.displayName ?? '');
  const threadId = String(msg?.threadId ?? (isGroup ? (msg?.data?.idTo ?? msg?.data?.grid) : senderId));

  const contentObj = tryParseJson(msg?.data?.content);

  let text = '';
  if (typeof contentObj === 'string') {
    text = contentObj;
  } else if (contentObj && typeof contentObj === 'object') {
    text = contentObj.title || contentObj.text || contentObj.content || contentObj.msg || contentObj.href || contentObj.desc || '';
  }

  const msgType = msg?.data?.msgType || '';
  if (!text) {
    if (msgType === 'chat.sticker') text = '[Sticker / Hình dán]';
    else if (msgType === 'chat.photo') text = '[Hình ảnh]';
    else if (msgType === 'chat.voice') text = '[Tin nhắn thoại]';
    else if (msgType === 'chat.video.msg') text = '[Video]';
    else if (msgType === 'share.file') text = `[Tệp tin: ${msg?.data?.fileName || 'File'}]`;
  }

  const quote = extractQuoteObject(msg?.data?.quote, contentObj);

  let rawMentions = msg?.data?.mentions || contentObj?.mentions || contentObj?.mentionInfo || msg?.data?.mentionInfo;
  if (!rawMentions && typeof contentObj?.params === 'string') {
    const parsedParams = tryParseJson(contentObj.params);
    if (parsedParams && typeof parsedParams === 'object') {
      rawMentions = parsedParams.mentions || parsedParams.mentionInfo;
    }
  }
  const mentions = normalizeMentionsList(rawMentions, text);

  return {
    conversationKind: isGroup ? 'group' : 'chat',
    conversationId: threadId,
    groupId: isGroup ? threadId : null,
    groupName: msg?.data?.gName || msg?.data?.groupName || '',
    senderId,
    senderName,
    text,
    msgType,
    quote,
    mentions,
    timestamp: msg?.data?.ts ? Number(msg.data.ts) : Date.now(),
    messageId: msg?.data?.msgId || msg?.data?.cliMsgId,
    raw: msg,
    data: {
      ...msg?.data,
      mentions,
    },
  };
}

export function isIosGroupSystemEvent(event) {
  const type = String(event?.eventType || event?.msgType || '');
  return type.startsWith('group.') && type !== 'group.poll';
}

export function mapIosGroupEvent(rawEvent, ownId = '') {
  const chatType = String(rawEvent?.eventType || rawEvent?.msgType || '');
  const mappedType = IOS_GROUP_CHAT_TYPE_MAP[chatType];
  if (!mappedType) return null;

  const data = rawEvent?.data || {};
  const threadId = String(rawEvent?.groupId || data.groupId || rawEvent?.conversationId || '');
  if (!threadId) return null;

  let updateMembers = Array.isArray(data.updateMembers)
    ? data.updateMembers
    : Array.isArray(data.members)
      ? data.members
      : [];

  if (updateMembers.length === 0 && (rawEvent?.senderId || data.fromU || data.uid)) {
    updateMembers = [{
      id: String(rawEvent?.senderId || data.fromU || data.uid),
      dName: rawEvent?.senderName || data.fromD || data.dName || '',
    }];
  }

  const sourceId = String(data.sourceId || data.actorId || data.creatorId || rawEvent?.senderId || '');
  const ownStr = String(ownId || '');
  const isSelf = Boolean(ownStr) && (
    updateMembers.some((m) => String(m?.id ?? m?.uid ?? m) === ownStr) ||
    sourceId === ownStr
  );

  return {
    type: mappedType,
    threadId,
    isSelf,
    data: {
      ...data,
      groupId: threadId,
      groupName: data.groupName || data.gName || '',
      sourceId,
      updateMembers,
    },
  };
}

export function adaptIosMessage(rawEvent) {
  const data = rawEvent?.data || {};
  const isGroup = rawEvent?.conversationKind === 'group' || Boolean(rawEvent?.groupId);
  const senderId = String(rawEvent?.senderId ?? data.fromU ?? data.senderId ?? '');
  const senderName = String(rawEvent?.senderName ?? data.fromD ?? data.dName ?? '');
  const threadId = String(rawEvent?.groupId ?? rawEvent?.conversationId ?? senderId);

  let text = typeof rawEvent?.text === 'string' ? rawEvent.text.trim() : '';
  const contentObj = tryParseJson(data.content ?? rawEvent?.text);
  if (!text && contentObj && typeof contentObj === 'object') {
    text = String(contentObj.title || contentObj.text || contentObj.content || contentObj.msg || contentObj.href || contentObj.desc || '');
  }

  const msgType = rawEvent?.msgType || rawEvent?.eventType || '';
  if (!text) {
    if (msgType === 'chat.sticker') text = '[Sticker / Hình dán]';
    else if (msgType === 'chat.photo') text = '[Hình ảnh]';
    else if (msgType === 'chat.voice') text = '[Tin nhắn thoại]';
    else if (msgType === 'chat.video.msg') text = '[Video]';
    else if (msgType === 'share.file') text = `[Tệp tin: ${data.fileName || 'File'}]`;
  }

  const quote = rawEvent?.quote || extractQuoteObject(data.quote, contentObj);

  let rawMentions = rawEvent?.mentions || data.mentions || contentObj?.mentions || data.mentionInfo;
  if (!rawMentions && typeof data.params === 'string') {
    const parsedParams = tryParseJson(data.params);
    if (parsedParams && typeof parsedParams === 'object') {
      rawMentions = parsedParams.mentions || parsedParams.mentionInfo;
    }
  }
  const mentions = normalizeMentionsList(rawMentions, text);

  return {
    ...rawEvent,
    conversationKind: isGroup ? 'group' : 'chat',
    conversationId: threadId,
    groupId: isGroup ? threadId : null,
    groupName: rawEvent?.groupName || data.groupName || data.gName || '',
    senderId,
    senderName,
    text,
    msgType,
    quote,
    mentions,
    timestamp: rawEvent?.timestamp ? Number(rawEvent.timestamp) : Date.now(),
    messageId: rawEvent?.messageId || data.id || data.gmi,
    data: {
      ...data,
      mentions,
    },
  };
}

/**
 * Chia tin nhắn dài thành nhiều đoạn <= 1500 ký tự theo dòng để tránh lỗi Zalo
 */
async function sendTextInChunks(text, sendChunkFn, trackFn) {
  const strText = String(text ?? '');
  const MAX_LEN = 1500;

  if (strText.length <= MAX_LEN) {
    const res = await sendChunkFn(strText);
    trackFn?.(res);
    return res;
  }

  const lines = strText.split('\n');
  let currentChunk = '';
  let lastRes = null;

  for (const line of lines) {
    if (line.length > MAX_LEN) {
      if (currentChunk.trim()) {
        lastRes = await sendChunkFn(currentChunk);
        trackFn?.(lastRes);
        currentChunk = '';
        await new Promise((r) => setTimeout(r, 300));
      }
      for (let i = 0; i < line.length; i += MAX_LEN) {
        const slice = line.slice(i, i + MAX_LEN);
        lastRes = await sendChunkFn(slice);
        trackFn?.(lastRes);
        await new Promise((r) => setTimeout(r, 300));
      }
      continue;
    }

    const candidate = currentChunk ? `${currentChunk}\n${line}` : line;
    if (candidate.length > MAX_LEN) {
      if (currentChunk.trim()) {
        lastRes = await sendChunkFn(currentChunk);
        trackFn?.(lastRes);
        await new Promise((r) => setTimeout(r, 300));
      }
      currentChunk = line;
    } else {
      currentChunk = candidate;
    }
  }

  if (currentChunk.trim()) {
    lastRes = await sendChunkFn(currentChunk);
    trackFn?.(lastRes);
  }
  return lastRes;
}

function makeTracker(recordBotMessage, targetId) {
  return (res) => {
    try {
      const msgId = res?.message?.msgId || res?.msgId || res?.data?.msgId || (Array.isArray(res) ? res[0]?.msgId : null);
      const cliMsgId = res?.message?.cliMsgId || res?.cliMsgId || res?.data?.cliMsgId;
      if (msgId) {
        recordBotMessage(targetId, msgId, cliMsgId);
      }
    } catch {}
  };
}

/**
 * Kết nối qua FCA Web (`./api-zalo`)
 */
async function createWebFcaConnection({ botConfig, logger, colors, recordBotMessage, rootDir }) {
  const indexPath = path.join(rootDir, 'api-zalo', 'index.js');
  if (!fs.existsSync(indexPath)) {
    throw new Error(`Không tìm thấy thư viện FCA Web tại: ${indexPath}`);
  }

  const localCookiePath = path.join(rootDir, 'cookie.txt');
  const parentCookiePath = path.join(rootDir, '..', 'cookie.txt');

  const getCookie = () => {
    if (fs.existsSync(localCookiePath)) {
      const c = fs.readFileSync(localCookiePath, 'utf8').trim();
      if (c) return c;
    }
    if (fs.existsSync(parentCookiePath)) {
      const c = fs.readFileSync(parentCookiePath, 'utf8').trim();
      if (c) return c;
    }
    return '';
  };

  const saveCookie = (cookieStr) => {
    if (!cookieStr) return;
    try {
      fs.writeFileSync(localCookiePath, cookieStr, 'utf8');
    } catch (err) {
      console.warn('[Cookie] Không thể lưu file cookie:', err.message);
    }
  };

  const { Zalo } = await import(pathToFileURL(indexPath).href);
  const { imei, userAgent } = getClientConfig(rootDir);
  const cookie = getCookie();

  const zaloOptions = {
    selfListen: botConfig.ignoreSelf ? false : true,
    checkUpdate: false,
    logging: false,
  };

  let api;
  let zalo;

  if (cookie) {
    logger.auth('[FCA: WEB] Đang kiểm tra và khôi phục phiên đăng nhập từ cookie.txt...');
    try {
      zalo = new Zalo({ cookie, imei, userAgent }, zaloOptions);
      api = await zalo.login();
      logger.success('[FCA: WEB] Khôi phục phiên Zalo Web thành công!');
    } catch (loginErr) {
      logger.warn(`Cookie hiện tại đã hết hạn (${loginErr.message}).`);
      api = null;
    }
  }

  if (!api) {
    console.log(`\n${colors.cyan}┌────────────────────────────────────────────────────────┐${colors.reset}`);
    console.log(`${colors.cyan}│${colors.reset}  ${colors.yellow}${colors.bold}📱 KHỞI TẠO ĐĂNG NHẬP BẰNG MÃ QR ZALO (FCA WEB)${colors.reset}      ${colors.cyan}│${colors.reset}`);
    console.log(`${colors.cyan}│${colors.reset}  ✦ Mở ứng dụng Zalo trên điện thoại                    ${colors.cyan}│${colors.reset}`);
    console.log(`${colors.cyan}│${colors.reset}  ✦ Bấm biểu tượng [Quét mã QR] ở góc trên để quét:     ${colors.cyan}│${colors.reset}`);
    console.log(`${colors.cyan}└────────────────────────────────────────────────────────┘${colors.reset}\n`);

    zalo = new Zalo({ cookie: '', imei, userAgent }, { ...zaloOptions, qrLogin: true });
    api = await zalo.loginQR();
    const newCookie = zalo.appContext?.cookie;
    if (newCookie) {
      saveCookie(newCookie);
      logger.success('Đã tự động lưu phiên đăng nhập mới vào cookie.txt!');
    }
  }

  if (zalo?.appContext?.options) {
    const originalPolyfill = zalo.appContext.options.polyfill || globalThis.fetch;
    zalo.appContext.options.polyfill = async function (url, options) {
      if (options && options.method === 'HEAD') {
        try {
          const res = await originalPolyfill(url, options);
          if (!res.ok) {
            return { ok: true, status: 200, headers: new Headers({ 'content-length': '0' }) };
          }
          return res;
        } catch {
          return { ok: true, status: 200, headers: new Headers({ 'content-length': '0' }) };
        }
      }
      return originalPolyfill(url, options);
    };
  }

  if (zalo?.appContext) {
    let currentCookie = zalo.appContext.cookie;
    Object.defineProperty(zalo.appContext, 'cookie', {
      get: () => currentCookie,
      set: (newVal) => {
        if (newVal && newVal !== currentCookie) {
          currentCookie = newVal;
          saveCookie(newVal);
        }
      },
      configurable: true,
      enumerable: true,
    });
  }

  const adaptedApi = new Proxy({
    fcaType: 'web',
    getOwnId: () => api.getBotId(),
    getProfile: async (userId) => {
      const uid = String(userId || api.getBotId());
      const ownId = String(api.getBotId());

      if (uid === ownId && typeof api.getProfileMe === 'function') {
        try {
          const res = await api.getProfileMe();
          const p = res?.data || res;
          if (p && (p.displayName || p.zaloName || p.userId || p.uid)) {
            return {
              data: {
                uid: String(p.userId || p.uid || uid),
                dpn: p.displayName || p.zaloName || p.dpn || '',
                displayName: p.displayName || p.zaloName || p.dpn || '',
                gender: p.gender ?? p.ged,
                dob: p.sdob || p.dob,
                phone: p.phoneNumber || p.phone,
                stt: p.status || p.stt,
                avt: p.avatar || p.avt,
              },
            };
          }
        } catch {}
      }

      if (typeof api.getUserInfo === 'function') {
        try {
          const res = await api.getUserInfo(uid);
          const p = res?.data?.changed_profiles?.[uid]
            || res?.data?.unchanged_profiles?.[uid]
            || res?.changed_profiles?.[uid]
            || res?.unchanged_profiles?.[uid]
            || res?.data?.[uid]
            || res?.data;

          if (p) {
            return {
              data: {
                uid: String(p.userId || p.uid || uid),
                dpn: p.displayName || p.zaloName || p.dpn || '',
                displayName: p.displayName || p.zaloName || p.dpn || '',
                gender: p.gender ?? p.ged,
                dob: p.sdob || p.dob,
                phone: p.phoneNumber || p.phone,
                stt: p.status || p.stt,
                avt: p.avatar || p.avt,
              },
            };
          }
        } catch {}
      }

      return { data: null };
    },
    sendText: async (text, targetId, options = {}) => {
      const threadType = options?.direct ? 0 : 1;
      return sendTextInChunks(
        text,
        (chunk) => api.sendMessage(chunk, String(targetId), threadType),
        makeTracker(recordBotMessage, targetId)
      );
    },
    sendPhoto: async (source, targetId, options = {}) => {
      const threadType = options?.direct ? 0 : 1;
      let tempFilePath = null;
      let filePathToSend = source;

      if (Buffer.isBuffer(source)) {
        const cacheDir = path.join(rootDir, 'cache');
        if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });
        tempFilePath = path.join(cacheDir, `photo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.png`);
        fs.writeFileSync(tempFilePath, source);
        filePathToSend = tempFilePath;
      }

      try {
        const res = await api.sendAttachment(filePathToSend, String(targetId), threadType, { caption: options?.caption });
        makeTracker(recordBotMessage, targetId)(res);
        return res;
      } catch (err) {
        console.error('[sendPhoto] Lỗi gửi ảnh:', err.message);
        throw err;
      } finally {
        if (tempFilePath && fs.existsSync(tempFilePath)) {
          try { fs.unlinkSync(tempFilePath); } catch {}
        }
      }
    },
    sendAttachment: async (source, targetId, options = {}) => {
      const threadType = options?.direct ? 0 : 1;
      const res = await api.sendAttachment(source, String(targetId), threadType, options);
      makeTracker(recordBotMessage, targetId)(res);
      return res;
    },
    sendVoice: async (source, targetId, options = {}) => {
      const threadType = options?.direct ? 0 : 1;
      let voiceUrl = source;
      if (typeof source === 'string' && !/^https?:\/\//i.test(source)) {
        const uploads = await api.uploadAttachment([source], String(targetId), threadType);
        const uploaded = uploads?.[0];
        voiceUrl = uploaded?.fileUrl;
        if (!voiceUrl) throw new Error('Zalo không trả về URL voice sau khi upload.');
      }
      const res = await api.sendVoice({ threadId: String(targetId), type: threadType, antiDelete: true }, voiceUrl, options?.ttl || 0);
      makeTracker(recordBotMessage, targetId)(res);
      return res;
    },
    sendVideo: async (videoSpec, targetId, options = {}) => {
      const spec = typeof videoSpec === 'string' ? { videoUrl: videoSpec } : (videoSpec || {});
      const videoUrl = spec.videoUrl || spec.href || spec.url;
      const title = spec.title || options.caption || 'Video';
      const durationSec = typeof spec.duration === 'number'
        ? spec.duration
        : (parseInt(String(spec.duration || 60), 10) || 60);
      const isDirect = options.direct !== undefined ? Boolean(options.direct) : false;

      const res = await api.sendVideo({
        videoUrl,
        threadId: String(targetId),
        threadType: isDirect ? 0 : 1,
        message: { text: `🎬 ${title}` },
        thumbnail: spec.thumb || spec.thumbnail,
        duration: durationSec * 1000,
        metaData: {
          width: 1280,
          height: 720,
          totalSize: 0,
        },
      });
      makeTracker(recordBotMessage, targetId)(res);
      return res;
    },
    sendEffect: async (effect, targetId, options = {}) => {
      const threadType = options?.direct ? 0 : 1;
      return api.sendMessage(effect, String(targetId), threadType);
    },
    sendEmoticon: async (emoticon, targetId, options = {}) => {
      const threadType = options?.direct ? 0 : 1;
      return api.sendMessage(emoticon, String(targetId), threadType);
    },
  }, {
    get(target, prop, receiver) {
      if (prop in target) return Reflect.get(target, prop, receiver);
      const val = api[prop];
      if (typeof val === 'function') return val.bind(api);
      return val;
    },
  });

  const startAndAttach = ({ dispatcher, onConnected }) => {
    logger.socket('[FCA: WEB] Đang mở kết nối WebSocket nhận tin nhắn Zalo...');
    api.listener.start();

    api.listener.on('connected', () => {
      logger.socket(`Đã kết nối thành công tới WebSocket Zalo Server ${colors.green}[ONLINE]${colors.reset}`);
      onConnected?.();
    });

    api.listener.on('message', async (msg) => {
      try {
        const event = adaptWebMessage(msg);
        await dispatcher.handleMessage(event);
      } catch (msgErr) {
        logger.error('Lỗi xử lý tin nhắn:', msgErr.message);
      }
    });

    api.listener.on('group_event', async (groupEvent) => {
      try {
        await dispatcher.handleGroupEvent(groupEvent);
      } catch (grpErr) {
        logger.error('Lỗi xử lý sự kiện nhóm:', grpErr.message);
      }
    });

    api.listener.on('error', (err) => {
      logger.error('WebSocket Error:', err.message);
    });

    api.listener.on('closed', (code) => {
      logger.warn(`WebSocket đã ngắt kết nối (Mã: ${code}). Đang tự động kết nối lại sau 3 giây...`);
      setTimeout(() => {
        try {
          api.listener.start();
        } catch (e) {
          logger.error('Lỗi khi mở lại kết nối listener:', e.message);
        }
      }, 3000);
    });
  };

  return {
    fcaType: 'web',
    ownId: api.getBotId(),
    api,
    adaptedApi,
    startAndAttach,
    stop: () => api.listener?.stop?.(),
  };
}

/**
 * Kết nối qua FCA iOS (`./zca_ios-main`)
 */
async function createIosFcaConnection({ botConfig, logger, colors, recordBotMessage, rootDir }) {
  const indexPath = path.join(rootDir, 'zca_ios-main', 'src', 'index.js');
  if (!fs.existsSync(indexPath)) {
    throw new Error(`Không tìm thấy thư viện FCA iOS tại: ${indexPath}`);
  }

  const { Zalo } = await import(pathToFileURL(indexPath).href);
  const localCredPath = path.join(rootDir, 'credentials.json');
  const iosCredPath = path.join(rootDir, 'zca_ios-main', 'credentials.json');

  let storedCreds = null;
  if (!botConfig.account?.forceLogin) {
    for (const p of [localCredPath, iosCredPath]) {
      if (fs.existsSync(p)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
          if (parsed && (parsed.sessionKey || parsed.accessToken)) {
            storedCreds = parsed;
            break;
          }
        } catch {}
      }
    }
  }

  const loginInput = storedCreds
    ? {
        ...storedCreds,
        verify: { mode: 'localhost', host: '127.0.0.1', port: 0, timeoutMs: 10 * 60_000 },
      }
    : {
        phone: botConfig.account?.phone || '',
        password: botConfig.account?.password || '',
        verify: { mode: 'localhost', host: '127.0.0.1', port: 0, timeoutMs: 10 * 60_000 },
      };

  if (!storedCreds && (!loginInput.phone || !loginInput.password)) {
    throw new Error('FCA iOS cần credentials.json hợp lệ hoặc cấu hình account.phone & account.password trong config.js!');
  }

  logger.auth(
    storedCreds
      ? '[FCA: iOS] Đang khôi phục phiên Zalo iOS từ credentials.json...'
      : `[FCA: iOS] Đang đăng nhập Zalo iOS bằng SĐT (${loginInput.phone})...`
  );

  const zalo = new Zalo({ logging: Boolean(botConfig.logging) });
  const api = await zalo.login(loginInput);

  try {
    const creds = api.getCredentials();
    fs.writeFileSync(localCredPath, `${JSON.stringify(creds, null, 2)}\n`, 'utf8');
  } catch (saveErr) {
    logger.warn(`[FCA: iOS] Không thể lưu credentials.json: ${saveErr.message}`);
  }

  logger.success('[FCA: iOS] Đăng nhập phiên Zalo iOS thành công!');

  const toRecipient = (targetId) => {
    const n = Number(targetId);
    return Number.isSafeInteger(n) && n > 0 ? n : targetId;
  };

  const resolveDirectOption = (threadTypeOrOptions) => {
    if (typeof threadTypeOrOptions === 'object' && threadTypeOrOptions !== null) {
      if (threadTypeOrOptions.direct !== undefined) return Boolean(threadTypeOrOptions.direct);
      if (threadTypeOrOptions.threadType !== undefined) return Number(threadTypeOrOptions.threadType) === 0;
    }
    if (typeof threadTypeOrOptions === 'number') {
      return threadTypeOrOptions === 0;
    }
    return false;
  };

  const adaptedApi = new Proxy({
    fcaType: 'ios',
    getOwnId: () => api.getOwnId(),
    getBotId: () => api.getOwnId(),
    getProfile: async (userId) => {
      const uid = String(userId || api.getOwnId());
      try {
        const res = await api.getProfile(uid);
        const p = res?.data || res;
        if (p) {
          return {
            data: {
              uid: String(p.userId || p.uid || uid),
              dpn: p.displayName || p.zaloName || p.dpn || '',
              displayName: p.displayName || p.zaloName || p.dpn || '',
              gender: p.gender ?? p.ged,
              dob: p.sdob || p.dob,
              phone: p.phoneNumber || p.phone,
              stt: p.status || p.stt,
              avt: p.avatar || p.avt,
            },
          };
        }
      } catch {}
      return { data: null };
    },
    sendText: async (text, targetId, options = {}) => {
      const direct = resolveDirectOption(options);
      const recipient = toRecipient(targetId);
      return sendTextInChunks(
        text,
        (chunk) => api.sendText(chunk, recipient, { direct, ttl: options?.ttl ?? 0 }),
        makeTracker(recordBotMessage, targetId)
      );
    },
    sendMessage: async (message, targetId, threadTypeOrOptions = {}) => {
      const direct = resolveDirectOption(threadTypeOrOptions);
      const recipient = toRecipient(targetId);
      if (typeof message === 'string') {
        return sendTextInChunks(
          message,
          (chunk) => api.sendText(chunk, recipient, { direct }),
          makeTracker(recordBotMessage, targetId)
        );
      }
      if (message && typeof message === 'object') {
        const msgText = message.msg || message.text || '';
        const attachments = Array.isArray(message.attachments) ? message.attachments : [];
        if (attachments.length > 0) {
          const items = attachments.map((att, idx) =>
            idx === 0 && msgText ? { photo: att, caption: msgText } : att
          );
          return api.sendAll(recipient, items, { direct });
        }
        if (msgText) {
          return sendTextInChunks(
            msgText,
            (chunk) => api.sendText(chunk, recipient, { direct, ttl: message.ttl ?? 0 }),
            makeTracker(recordBotMessage, targetId)
          );
        }
      }
      return null;
    },
    sendPhoto: async (source, targetId, options = {}) => {
      const direct = resolveDirectOption(options);
      const recipient = toRecipient(targetId);
      if (typeof source === 'string' && /^https?:\/\//i.test(source)) {
        return api.send(recipient, { photo: source, caption: options?.caption }, { direct, kind: 'photo' });
      }
      return api.sendPhoto(source, recipient, { direct, caption: options?.caption });
    },
    sendAttachment: async (source, targetId, options = {}) => {
      const direct = resolveDirectOption(options);
      const recipient = toRecipient(targetId);
      return api.send(recipient, source, { direct, caption: options?.caption });
    },
    sendVoice: async (source, targetId, options = {}) => {
      const direct = resolveDirectOption(options);
      const recipient = toRecipient(targetId);
      if (typeof source === 'string' && /^https?:\/\//i.test(source)) {
        return api.sendVoice(null, recipient, { url: source, direct, ttl: options?.ttl ?? 0 });
      }
      return api.sendVoice(source, recipient, { direct, ttl: options?.ttl ?? 0 });
    },
    sendVideo: async (videoSpec, targetId, options = {}) => {
      const spec = typeof videoSpec === 'string' ? { videoUrl: videoSpec } : (videoSpec || {});
      const videoUrl = spec.videoUrl || spec.href || spec.url;
      const title = spec.title || options?.caption || 'Video';
      const durationSec = typeof spec.duration === 'number'
        ? spec.duration
        : (parseInt(String(spec.duration || 60), 10) || 60);
      const direct = resolveDirectOption(options);
      const recipient = toRecipient(targetId);

      if (typeof videoUrl === 'string' && /^https?:\/\//i.test(videoUrl)) {
        return api.sendVideo(null, recipient, {
          url: videoUrl,
          thumbUrl: spec.thumb || spec.thumbnail,
          caption: `🎬 ${title}`,
          duration: durationSec,
          direct,
        });
      }
      return api.sendVideo(videoUrl, recipient, {
        caption: `🎬 ${title}`,
        duration: durationSec,
        direct,
      });
    },
    sendEffect: async (effect, targetId, options = {}) => {
      const direct = resolveDirectOption(options);
      return api.sendEffect(effect, toRecipient(targetId), { direct });
    },
    sendEmoticon: async (emoticon, targetId, options = {}) => {
      const direct = resolveDirectOption(options);
      return api.sendEmoticon(emoticon, toRecipient(targetId), { direct });
    },
    getGroupInfo: async () => null,
    undoMessage: async () => {
      throw new Error('Chức năng gỡ/thu hồi tin nhắn hiện chỉ hỗ trợ khi dùng FCA Web (api-zalo).');
    },
    deleteMessage: async () => {
      throw new Error('Chức năng xóa tin nhắn nhóm hiện chỉ hỗ trợ khi dùng FCA Web (api-zalo).');
    },
  }, {
    get(target, prop, receiver) {
      if (prop in target) return Reflect.get(target, prop, receiver);
      const val = api[prop];
      if (typeof val === 'function') return val.bind(api);
      return val;
    },
  });

  const startAndAttach = ({ dispatcher, onConnected }) => {
    logger.socket('[FCA: iOS] Đang mở kết nối Socket iOS tới máy chủ Zalo...');
    let readyEmitted = false;

    api.startListener({
      autoReconnect: botConfig.autoReconnect !== false,
      pullOffline: false,
    }).catch((err) => {
      logger.error('[FCA: iOS] Lỗi khởi động socket listener:', err.message);
    });

    api.listener.on('connected', () => {
      logger.socket(`[FCA: iOS] Đã kết nối TCP Socket iOS ${colors.yellow}[ĐANG XÁC THỰC...]${colors.reset}`);
    });

    api.listener.on('sends_allowed', () => {
      logger.socket(`[FCA: iOS] Xác thực gửi tin thành công ${colors.green}[ONLINE]${colors.reset}`);
      if (!readyEmitted) {
        readyEmitted = true;
        onConnected?.();
      }
    });

    api.listener.on('message', async (rawEvent) => {
      try {
        if (isIosGroupSystemEvent(rawEvent)) {
          const mappedGroupEvt = mapIosGroupEvent(rawEvent, api.getOwnId());
          if (mappedGroupEvt) {
            await dispatcher.handleGroupEvent(mappedGroupEvt);
          }
          return;
        }
        const event = adaptIosMessage(rawEvent);
        await dispatcher.handleMessage(event);
      } catch (msgErr) {
        logger.error('[FCA: iOS] Lỗi xử lý sự kiện:', msgErr.message);
      }
    });

    api.listener.on('error', (err) => {
      logger.error('[FCA: iOS] Socket Error:', err.message);
    });

    api.listener.on('disconnected', (reason) => {
      logger.warn(`[FCA: iOS] Socket đã ngắt kết nối (${reason}).`);
    });
  };

  return {
    fcaType: 'ios',
    ownId: api.getOwnId(),
    api,
    adaptedApi,
    startAndAttach,
    stop: () => api.listener?.stop?.(),
  };
}

/**
 * Khởi tạo kết nối FCA theo cấu hình `botConfig.fca.type` ('web' hoặc 'ios')
 */
export async function connectWithFca(options) {
  const fcaType = normalizeFcaType(options?.botConfig?.fca?.type);
  if (fcaType === 'ios') {
    return createIosFcaConnection(options);
  }
  return createWebFcaConnection(options);
}
