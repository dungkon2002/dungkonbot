import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildApiUrl } from '../../config.js';

const require = createRequire(import.meta.url);

// Nạp fluent-ffmpeg và ffmpeg binary nội bộ nếu có
let ffmpeg = null;
try {
  ffmpeg = require('fluent-ffmpeg');
  const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg');
  if (ffmpegInstaller?.path) {
    ffmpeg.setFfmpegPath(ffmpegInstaller.path);
  }
} catch {
  // Bỏ qua nếu không có ffmpeg
}

const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25 MB giới hạn Zalo
const UA_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const SUPPORTED_DOMAINS = [
  'tiktok.com',
  'douyin.com',
  'youtube.com',
  'youtu.be',
  'facebook.com',
  'fb.watch',
  'fb.com',
  'instagram.com',
  'threads.net',
  'capcut.com',
  'x.com',
  'twitter.com',
  'pinterest.com',
  'pin.it',
  'bilibili.com',
  'kuaishou.com',
  'soundcloud.com',
];

// Bộ nhớ đệm chống xử lý trùng lặp tin nhắn
const processedCache = new Set();

function tempRoot() {
  const p = fileURLToPath(new URL('../../temp/autodow', import.meta.url));
  if (!fs.existsSync(p)) {
    fs.mkdirSync(p, { recursive: true });
  }
  return p;
}

function getDataFilePath() {
  const dir = fileURLToPath(new URL('../../data', import.meta.url));
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return path.join(dir, 'autodow.json');
}

function getAutoDowState(threadId) {
  try {
    const file = getDataFilePath();
    if (!fs.existsSync(file)) return false;
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Boolean(data?.[String(threadId)]);
  } catch {
    return false;
  }
}

function setAutoDowState(threadId, enabled) {
  const file = getDataFilePath();
  let data = {};
  if (fs.existsSync(file)) {
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8')) || {};
    } catch {
      data = {};
    }
  }
  data[String(threadId)] = Boolean(enabled);
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

function isSupportedUrl(url) {
  if (typeof url !== 'string') return false;
  const lower = url.toLowerCase();
  return SUPPORTED_DOMAINS.some((d) => lower.includes(d));
}

function extractUrls(text) {
  if (typeof text !== 'string') return [];
  const matches = text.match(/https?:\/\/[^\s<>"'()]+/gi);
  if (!matches) return [];
  return matches.filter(isSupportedUrl);
}

async function isAuthorized(api, senderId, targetId, isGroup, config) {
  const sid = String(senderId);
  const botAdmins = (config.adminIds || []).map(String);
  if (botAdmins.includes(sid)) return true;
  if (!isGroup) return true; // Trong tin nhắn riêng thì cho phép người dùng tự chỉnh

  try {
    if (typeof api.getGroupInfo === 'function') {
      const res = await api.getGroupInfo(targetId);
      const groupInfo = res?.gridInfoMap?.[targetId] || res?.data?.gridInfoMap?.[targetId] || res?.data || res;
      if (groupInfo) {
        const creatorId = String(groupInfo.creatorId || '');
        const adminIds = Array.isArray(groupInfo.adminIds) ? groupInfo.adminIds.map(String) : [];
        if (sid === creatorId || adminIds.includes(sid)) return true;
      }
    }
  } catch {
    // Bỏ qua nếu lỗi
  }
  return false;
}

async function downloadToFile(url, outputPath) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': UA_DESKTOP,
      Accept: '*/*',
    },
    signal: AbortSignal.timeout(60000),
  });

  if (!res.ok) {
    throw new Error(`Tải tệp thất bại (HTTP ${res.status})`);
  }

  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(outputPath));
  const stat = fs.statSync(outputPath);
  return { path: outputPath, size: stat.size };
}

async function convertAudioToVoice(inputPath, voicePath) {
  if (!ffmpeg) {
    throw new Error('FFmpeg chưa khả dụng');
  }

  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .noVideo()
      .audioCodec('aac')
      .audioBitrate('48k')
      .audioChannels(1)
      .audioFrequency(24000)
      .outputOptions(['-f adts'])
      .on('end', () => resolve(voicePath))
      .on('error', (err) => reject(err))
      .save(voicePath);
  });
}

function getVideoQualityScore(qualityStr) {
  if (!qualityStr) return 0;
  const str = String(qualityStr).toLowerCase();

  const match = str.match(/(\d+)p/);
  if (match) return parseInt(match[1], 10);

  const dimMatch = str.match(/(\d+)x(\d+)/);
  if (dimMatch) return Math.min(parseInt(dimMatch[1], 10), parseInt(dimMatch[2], 10));

  if (str.includes('hd_no_watermark')) return 1080;
  if (str.includes('hd')) return 1080;
  if (str.includes('no_watermark')) return 480;
  if (str.includes('sd')) return 360;

  return 240;
}

function getAudioQualityScore(qualityStr) {
  if (!qualityStr) return 0;
  const str = String(qualityStr).toLowerCase();
  const match = str.match(/(\d+)kbps/);
  if (match) return parseInt(match[1], 10);
  return 128;
}

async function fetchDowallMetadata(url) {
  const endpoints = [
    buildApiUrl('/dowall', { url }),
    buildApiUrl('/dowall', { url }, { useFallback: true }),
  ];

  let lastError = null;
  for (const ep of endpoints) {
    try {
      const res = await fetch(ep, {
        headers: { 'User-Agent': UA_DESKTOP },
        signal: AbortSignal.timeout(30000),
      });
      if (res.ok) {
        const json = await res.json();
        if (json && typeof json === 'object') {
          return json;
        }
      }
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('Không thể kết nối đến máy chủ dowall.');
}

async function handleDownload({
  url,
  isAuto = false,
  reply,
  sendPhoto,
  sendVideo,
  sendAttachment,
  sendVoice,
}) {
  const tempFiles = [];

  const cleanup = () => {
    for (const f of tempFiles) {
      if (fs.existsSync(f)) {
        try {
          fs.unlinkSync(f);
        } catch {}
      }
    }
  };

  try {
    const resData = await fetchDowallMetadata(url);

    if (!resData || resData.status === false) {
      if (!isAuto) {
        await reply(`❌ ${resData?.message || 'Không thể lấy thông tin từ liên kết này.'}`);
      }
      return;
    }

    const rootData = resData.data || {};
    const platform = (rootData.platform || resData.platform || 'DOWALL').toUpperCase();
    const pData = rootData.data || rootData;

    if (!pData || pData.found === false) {
      if (!isAuto) {
        await reply(`❌ ${pData?.error || 'Không tìm thấy dữ liệu từ đường dẫn này.'}`);
      }
      return;
    }

    let title = pData.info?.title || pData.title || pData.description || '';
    if (typeof title === 'string') title = title.trim();

    let author = '';
    if (pData.author) {
      if (typeof pData.author === 'string') author = pData.author;
      else if (typeof pData.author === 'object') {
        author = pData.author.nickname || pData.author.username || pData.author.name || '';
      }
    }
    if (!author && pData.owner) {
      if (typeof pData.owner === 'string') author = pData.owner;
      else if (typeof pData.owner === 'object') {
        author = pData.owner.name || pData.owner.username || '';
      }
    }
    if (!author && pData.ownerChannelName) author = pData.ownerChannelName;
    if (!author) author = 'Không rõ';

    const rawImages = [];
    const rawVideos = [];
    const rawAudios = [];

    // 1. TikTok style down object
    if (pData.down) {
      if (Array.isArray(pData.down.images) && pData.down.images.length > 0) {
        pData.down.images.forEach((img) => {
          const u = typeof img === 'string' ? img : img?.url;
          if (u) rawImages.push(u);
        });
      }
      if (pData.down.media) {
        if (pData.type === 'photo' && rawImages.length === 0) {
          rawImages.push(pData.down.media);
        } else if (pData.type !== 'photo') {
          rawVideos.push({
            url: pData.down.media,
            quality: 'hd',
            hasAudio: true,
          });
        }
      }
      if (pData.down.music?.url) {
        rawAudios.push({
          url: pData.down.music.url,
          quality: 'default',
          title: pData.down.music.title,
        });
      }
    }

    // 2. Attachments array (YouTube / Facebook / Instagram / ...)
    if (Array.isArray(pData.attachments) && pData.attachments.length > 0) {
      pData.attachments.forEach((att) => {
        if (!att || !att.url) return;
        const type = (att.type || '').toLowerCase();
        if (type === 'image' || type === 'photo') {
          rawImages.push(att.url);
        } else if (type.includes('video')) {
          rawVideos.push({
            url: att.url,
            quality: att.quality || 'sd',
            hasAudio: !type.includes('no audio'),
            mimeType: att.mimeType || '',
          });
        } else if (type.includes('audio')) {
          rawAudios.push({
            url: att.url,
            quality: att.quality || 'default',
            mimeType: att.mimeType || '',
          });
        }
      });
    }

    // 3. Medias array (legacy / others)
    if (Array.isArray(pData.medias) && pData.medias.length > 0) {
      pData.medias.forEach((m) => {
        if (!m || !m.url) return;
        const type = (m.type || '').toLowerCase();
        if (type === 'image') rawImages.push(m.url);
        else if (type === 'video') {
          rawVideos.push({
            url: m.url,
            quality: m.quality || 'hd',
            hasAudio: m.is_audio !== false,
            extension: m.extension || m.ext,
          });
        } else if (type === 'audio') {
          rawAudios.push({
            url: m.url,
            quality: m.quality || 'default',
            extension: m.extension || m.ext,
          });
        }
      });
    }

    // 4. Fallbacks: best_video & best_audio
    if (pData.best_video?.url) {
      rawVideos.push({
        url: pData.best_video.url,
        quality: pData.best_video.quality || 'hd',
        hasAudio: true,
      });
    }
    if (pData.best_audio?.url) {
      rawAudios.push({
        url: pData.best_audio.url,
        quality: pData.best_audio.quality || 'default',
      });
    }

    // Lọc trùng lặp
    const images = [...new Set(rawImages)];
    const videoMap = new Map();
    rawVideos.forEach((v) => {
      if (!videoMap.has(v.url)) videoMap.set(v.url, v);
    });
    const videos = Array.from(videoMap.values());

    const audioMap = new Map();
    rawAudios.forEach((a) => {
      if (!audioMap.has(a.url)) audioMap.set(a.url, a);
    });
    const audios = Array.from(audioMap.values());

    const modeStr = isAuto ? 'TỰ ĐỘNG' : 'THỦ CÔNG';
    const msgHeader = [
      `[ ${platform} - ${modeStr} ]`,
      `────────────────`,
      `💬 Tiêu đề: ${title || 'Không có tiêu đề'}`,
      `👤 Tác giả: ${author}`,
      `────────────────`,
    ].join('\n');

    // ──────────────────────────────────────────────
    // A. NẾU LÀ DẠNG ẢNH (Tiktok album ảnh / FB bài viết ảnh / Instagram)
    // ──────────────────────────────────────────────
    if (pData.type === 'photo' || (videos.length === 0 && images.length > 0)) {
      if (images.length > 1 && !isAuto) {
        await reply(`⏳ Phát hiện ${images.length} ảnh, đang tiến hành tải về...`);
      }

      const maxImages = Math.min(images.length, 30);
      const downloadedImages = [];

      for (let i = 0; i < maxImages; i++) {
        const imgUrl = images[i];
        const outPath = path.join(tempRoot(), `img_${Date.now()}_${i}.jpg`);
        try {
          await downloadToFile(imgUrl, outPath);
          tempFiles.push(outPath);
          downloadedImages.push(outPath);
        } catch (imgErr) {
          console.warn(`[autodow] Lỗi tải ảnh ${i}:`, imgErr.message);
        }
      }

      if (downloadedImages.length > 0) {
        const albumCaption = `${msgHeader}\n🖼️ Tổng cộng: ${downloadedImages.length} ảnh`;
        await sendPhoto(downloadedImages, { caption: albumCaption });

        // Nếu album TikTok có nhạc nền kèm theo, gửi thêm Voice
        if (rawAudios.length > 0) {
          try {
            const bgm = rawAudios[0];
            const audioPath = path.join(tempRoot(), `bgm_${Date.now()}.mp3`);
            await downloadToFile(bgm.url, audioPath);
            tempFiles.push(audioPath);

            const voicePath = path.join(tempRoot(), `bgm_voice_${Date.now()}.aac`);
            try {
              await convertAudioToVoice(audioPath, voicePath);
              tempFiles.push(voicePath);
              await sendVoice(voicePath);
            } catch {
              await sendAttachment(audioPath, { caption: `🎵 Nhạc nền: ${bgm.title || title || 'TikTok BGM'}` });
            }
          } catch (bgmErr) {
            console.warn('[autodow] Không thể tải nhạc nền kèm theo:', bgmErr.message);
          }
        }
        return;
      }
    }

    // ──────────────────────────────────────────────
    // B. NẾU CÓ VIDEO
    // ──────────────────────────────────────────────
    if (videos.length > 0) {
      videos.sort((a, b) => {
        if (a.hasAudio !== b.hasAudio) return a.hasAudio ? -1 : 1;
        const extA = (a.mimeType || a.extension || a.url || '').includes('webm') ? 0 : 1;
        const extB = (b.mimeType || b.extension || b.url || '').includes('webm') ? 0 : 1;
        if (extA !== extB) return extB - extA;
        return getVideoQualityScore(b.quality) - getVideoQualityScore(a.quality);
      });

      let videoSuccess = false;
      let lastVideoSize = 0;
      let bestVideoUrl = videos[0]?.url || '';

      for (const video of videos) {
        const isWebm = (video.mimeType || video.extension || video.url || '').includes('webm');
        const ext = isWebm ? 'webm' : 'mp4';
        const filePath = path.join(tempRoot(), `video_${Date.now()}.${ext}`);

        try {
          await downloadToFile(video.url, filePath);
          tempFiles.push(filePath);
          const fileSize = fs.statSync(filePath).size;

          if (fileSize <= MAX_FILE_SIZE) {
            // Gửi trực tiếp file video lên Zalo (tự động phát)
            await sendAttachment(filePath, { caption: msgHeader });
            videoSuccess = true;
            break;
          } else {
            lastVideoSize = fileSize;
          }
        } catch (vErr) {
          console.warn('[autodow] Lỗi tải video variant:', vErr.message);
        }
      }

      if (!videoSuccess) {
        if (lastVideoSize > 0) {
          const mb = (lastVideoSize / 1024 / 1024).toFixed(1);
          await reply(`⚠️ Video có dung lượng quá lớn (${mb}MB > 25MB giới hạn Zalo).\n👉 Bạn có thể xem/tải trực tiếp tại: ${bestVideoUrl}`);
        } else if (!isAuto) {
          await reply('❌ Không thể tải video từ đường dẫn này.');
        }
      }
      return;
    }

    // ──────────────────────────────────────────────
    // C. NẾU CHỈ CÓ ÂM THANH (AUDIO / VOICE)
    // ──────────────────────────────────────────────
    if (audios.length > 0) {
      audios.sort((a, b) => getAudioQualityScore(b.quality) - getAudioQualityScore(a.quality));

      let audioSuccess = false;
      let lastAudioSize = 0;
      let bestAudioUrl = audios[0]?.url || '';

      for (const audio of audios) {
        const rawAudioPath = path.join(tempRoot(), `audio_${Date.now()}.${audio.extension || 'mp3'}`);
        try {
          await downloadToFile(audio.url, rawAudioPath);
          tempFiles.push(rawAudioPath);
          const fileSize = fs.statSync(rawAudioPath).size;

          if (fileSize <= MAX_FILE_SIZE) {
            // Chuyển đổi sang Tin nhắn thoại (Voice AAC) cho Zalo
            const voicePath = path.join(tempRoot(), `voice_${Date.now()}.aac`);
            let sentAsVoice = false;

            if (ffmpeg) {
              try {
                await convertAudioToVoice(rawAudioPath, voicePath);
                tempFiles.push(voicePath);
                await reply(`${msgHeader}\n🎙️ Đang gửi tin nhắn thoại...`);
                await sendVoice(voicePath);
                sentAsVoice = true;
              } catch (vErr) {
                console.warn('[autodow] Chuyển đổi voice thất bại, gửi file MP3:', vErr.message);
              }
            }

            if (!sentAsVoice) {
              await sendAttachment(rawAudioPath, { caption: msgHeader });
            }

            audioSuccess = true;
            break;
          } else {
            lastAudioSize = fileSize;
          }
        } catch (aErr) {
          console.warn('[autodow] Lỗi tải audio variant:', aErr.message);
        }
      }

      if (!audioSuccess) {
        if (lastAudioSize > 0) {
          const mb = (lastAudioSize / 1024 / 1024).toFixed(1);
          await reply(`⚠️ File âm thanh quá lớn (${mb}MB > 25MB).\n👉 Bạn có thể nghe tại: ${bestAudioUrl}`);
        } else if (!isAuto) {
          await reply('❌ Không thể tải âm thanh từ đường dẫn này.');
        }
      }
      return;
    }

    if (!isAuto) {
      await reply('❌ Không tìm thấy tệp đính kèm nào (video, ảnh, audio) từ đường dẫn này.');
    }
  } finally {
    cleanup();
  }
}

export default {
  name: 'autodow',
  aliases: ['autodown', 'autodl', 'dowall', 'dl'],
  category: 'Media',
  description: 'Tự động quét và tải video, album ảnh, tin nhắn thoại đa nền tảng (TikTok, YouTube, FB, IG...)',
  usage: '!autodow [on | off | status | <url>]',
  cooldownMs: 3000,
  hasPermssion: 0,

  // Xử lý lệnh gõ trực tiếp
  async execute({ api, reply, sendPhoto, sendVideo, sendAttachment, sendVoice, event, args, isGroup, targetId, senderId, config }) {
    const subCmd = (args[0] || '').toLowerCase().trim();

    // 1. Bật tính năng
    if (subCmd === 'on') {
      const ok = await isAuthorized(api, senderId, targetId, isGroup, config);
      if (!ok) {
        await reply('⛔ Bạn cần là Trưởng/Phó nhóm hoặc Admin bot để bật tính năng này.');
        return;
      }
      setAutoDowState(targetId, true);
      await reply('✅ Đã BẬT tính năng tự động tải media (AutoDow) cho cuộc trò chuyện này!\n💡 Giờ đây chỉ cần gửi link (TikTok, YouTube, Facebook, IG...) bot sẽ tự động quét và tải về.');
      return;
    }

    // 2. Tắt tính năng
    if (subCmd === 'off') {
      const ok = await isAuthorized(api, senderId, targetId, isGroup, config);
      if (!ok) {
        await reply('⛔ Bạn cần là Trưởng/Phó nhóm hoặc Admin bot để tắt tính năng này.');
        return;
      }
      setAutoDowState(targetId, false);
      await reply('🛑 Đã TẮT tính năng tự động tải media (AutoDow) cho cuộc trò chuyện này.');
      return;
    }

    // 3. Trạng thái hiện tại
    if (!subCmd || subCmd === 'status' || subCmd === 'info') {
      const enabled = getAutoDowState(targetId);
      const statusText = enabled ? '🟢 ĐANG BẬT' : '🔴 ĐANG TẮT';
      const lines = [
        `📥 TÍNH NĂNG TỰ ĐỘNG TẢI MEDIA (AUTODOW)`,
        `════════════════════════════════`,
        `• Trạng thái tại đây: ${statusText}`,
        `• Hỗ trợ: TikTok, Douyin, YouTube, Facebook, Instagram, Threads, CapCut, Twitter/X...`,
        `• Tính năng: Tải video full HD, Album nhiều ảnh, Voice âm thanh.`,
        ``,
        `📖 Hướng dẫn sử dụng:`,
        `• !autodow on     : Bật tự động quét link`,
        `• !autodow off    : Tắt tự động quét link`,
        `• !autodow <url>  : Tải thủ công từ link bất kỳ`,
      ];
      await reply(lines.join('\n'));
      return;
    }

    // 4. Nếu người dùng truyền vào URL để tải thủ công
    const potentialUrls = extractUrls(args.join(' '));
    if (potentialUrls.length > 0) {
      const targetUrl = potentialUrls[0];
      await reply('⏳ Đang phân tích liên kết và tải media, vui lòng chờ trong giây lát...');
      await handleDownload({
        url: targetUrl,
        isAuto: false,
        reply,
        sendPhoto,
        sendVideo,
        sendAttachment,
        sendVoice,
      });
      return;
    }

    await reply('⚠️ Cú pháp không hợp lệ. Vui lòng dùng:\n• !autodow on/off: Bật hoặc tắt tự động\n• !autodow <link>: Tải video/ảnh/voice từ link');
  },

  // Xử lý tin nhắn thường (tự động phát hiện link và tải về khi bật AutoDow)
  async handleEvent({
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
    config,
    api,
  }) {
    if (!rawText) return;

    // 1. Kiểm tra tính năng có đang bật cho thread/nhóm này không
    const enabled = getAutoDowState(targetId);
    if (!enabled) return;

    // 2. Trích xuất các URL được hỗ trợ
    const urls = extractUrls(rawText);
    if (urls.length === 0) return;

    // 3. Chống xử lý lặp lại tin nhắn
    const dedupeKey = event.messageId
      ? `autodow_${event.messageId}`
      : `autodow_${senderId}_${urls[0]}`;

    if (processedCache.has(dedupeKey)) return;
    processedCache.add(dedupeKey);
    setTimeout(() => processedCache.delete(dedupeKey), 60000);

    // 4. Quét và tải từng URL
    for (const url of urls) {
      try {
        await reply(`⏳ Phát hiện liên kết đa nền tảng, đang tiến hành tải media...`);
        await handleDownload({
          url,
          isAuto: true,
          reply,
          sendPhoto,
          sendVideo,
          sendAttachment,
          sendVoice,
        });
      } catch (err) {
        console.error('[autodow handleEvent] Lỗi:', err.message);
      }
    }
  },
};

