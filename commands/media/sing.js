import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

// Nạp fluent-ffmpeg và binary ffmpeg nội bộ nếu có
let ffmpeg = null;
try {
  ffmpeg = require('fluent-ffmpeg');
  const ffmpegInstaller = require('@ffmpeg-installer/ffmpeg');
  if (ffmpegInstaller?.path) {
    ffmpeg.setFfmpegPath(ffmpegInstaller.path);
  }
} catch (loadErr) {
  console.warn('[sing] Cảnh báo nạp ffmpeg:', loadErr.message);
}

const MAX_SIZE = 100 * 1024 * 1024; // 100 MB giới hạn gửi file qua Zalo
const TARGET_BITRATE = 128000; // 128 kbps

// Lưu trữ các phiên tìm kiếm bài hát gần đây
export const singSessions = new Map();

function tempRoot() {
  const p = fileURLToPath(new URL('../../temp/music', import.meta.url));
  if (!fs.existsSync(p)) {
    fs.mkdirSync(p, { recursive: true });
  }
  return p;
}

function sanitize(s) {
  const v = typeof s === 'string' ? s : '';
  const t = v.replace(/[\\/:*?"<>|\x00-\x1F]+/g, ' ').trim();
  return t.length ? t.slice(0, 100) : `music_${Date.now()}`;
}

function parseTimeToSeconds(t = '') {
  const p = String(t)
    .trim()
    .split(':')
    .map((n) => parseInt(n, 10))
    .filter((n) => !isNaN(n));
  if (!p.length) return 0;
  if (p.length === 1) return p[0] || 0;
  if (p.length === 2) return (p[0] || 0) * 60 + (p[1] || 0);
  return (p[0] || 0) * 3600 + (p[1] || 0) * 60 + (p[2] || 0);
}

function isYoutubeUrl(s = '') {
  return /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\//i.test(String(s));
}

function extractVideoId(url) {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /^([a-zA-Z0-9_-]{11})$/,
  ];

  for (const pattern of patterns) {
    const m = String(url).match(pattern);
    if (m) return m[1] || m[0];
  }
  return null;
}

function toTime(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return `${h ? h + ':' : ''}${m < 10 ? '0' + m : m}:${s < 10 ? '0' + s : s}`;
}

function findObjectsByKey(obj, key, results = []) {
  if (!obj || typeof obj !== 'object') return results;
  if (Object.prototype.hasOwnProperty.call(obj, key)) {
    results.push(obj);
  }
  for (const k in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) {
      findObjectsByKey(obj[k], key, results);
    }
  }
  return results;
}

async function searchYoutube(query, limit = 6) {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=vi&gl=VN`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
    signal: AbortSignal.timeout(20000),
  });

  const html = await res.text();
  const match = html.match(/var ytInitialData = (.*?);<\/script>/s);
  if (!match || !match[1]) return [];

  let jsonData;
  try {
    jsonData = JSON.parse(match[1]);
  } catch {
    return [];
  }

  const candidates = findObjectsByKey(jsonData, 'videoId');
  const output = [];
  const seen = new Set();

  for (const item of candidates) {
    const videoId = item.videoId;
    if (!videoId || seen.has(videoId)) continue;

    const title = item.title?.runs?.[0]?.text || item.title?.simpleText;
    const time = item.lengthText?.simpleText || item.lengthText?.runs?.[0]?.text;
    const seconds = parseTimeToSeconds(time);
    const author = item.ownerText?.runs?.[0]?.text || 'Unknown';

    if (!title || !time) continue;
    if (seconds <= 0) continue;

    output.push({ videoId, title, time, seconds, author });
    seen.add(videoId);

    if (output.length >= limit) break;
  }

  return output;
}

async function fetchYoutubePlayer(videoId) {
  const headers = {
    'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Content-Type': 'application/json',
    'Accept-Language': 'en-us,en;q=0.5',
    'Sec-Fetch-Mode': 'navigate',
    'X-Youtube-Client-Name': '3',
    'X-Youtube-Client-Version': '20.10.38',
    Origin: 'https://www.youtube.com',
    Referer: 'https://www.youtube.com/',
  };

  const data = {
    context: {
      client: {
        clientName: 'ANDROID',
        clientVersion: '20.10.38',
        userAgent: 'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip',
        osName: 'Android',
        osVersion: '11',
        hl: 'en',
        timeZone: 'UTC',
        utcOffsetMinutes: 0,
      },
    },
    videoId,
    playbackContext: {
      contentPlaybackContext: {
        html5Preference: 'HTML5_PREF_WANTS',
        signatureTimestamp: 20410,
      },
    },
    contentCheckOk: true,
    racyCheckOk: true,
  };

  const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers,
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(20000),
  });

  const json = await res.json();
  const streamingData = json.streamingData || {};
  const audioStreams = (streamingData.adaptiveFormats || [])
    .filter((f) => f.mimeType && String(f.mimeType).startsWith('audio/'))
    .map((f) => ({
      ...f,
      bitrateDiff: Math.abs(parseInt(String(f.averageBitrate || f.bitrate || 0), 10) - TARGET_BITRATE),
    }))
    .sort((a, b) => (a.bitrateDiff || 0) - (b.bitrateDiff || 0));

  const allProgressive = (streamingData.formats || []).filter((f) => f.url && f.qualityLabel && f.audioQuality);
  const bestProgressive = [...allProgressive].sort((a, b) => parseInt(String(b.height || 0), 10) - parseInt(String(a.height || 0), 10))[0];
  const smallestProgressive = [...allProgressive].sort((a, b) => parseInt(String(a.height || 0), 10) - parseInt(String(b.height || 0), 10))[0];

  return {
    info: {
      title: json?.videoDetails?.title || null,
      duration: Number(json?.videoDetails?.lengthSeconds || 0),
      viewCount: json?.videoDetails?.viewCount || null,
      channel: json?.videoDetails?.author || null,
    },
    bestAudio: audioStreams[0],
    bestProgressive,
    smallestProgressive,
  };
}

async function downloadToFile(url, outputPath) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip',
      Range: 'bytes=0-',
      Referer: 'https://www.youtube.com/',
    },
    signal: AbortSignal.timeout(300000), // 5 phút timeout cho video dài
  });

  if (!res.ok && res.status !== 206) {
    throw new Error(`Tải stream thất bại (HTTP ${res.status})`);
  }

  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(outputPath));
  const stat = fs.statSync(outputPath);
  return { path: outputPath, size: stat.size };
}

async function convertVideoToMp3(videoPath, mp3Path) {
  if (!ffmpeg) {
    throw new Error('Thư viện ffmpeg chưa được nạp');
  }

  return new Promise((resolve, reject) => {
    ffmpeg(videoPath)
      .noVideo()
      .audioCodec('libmp3lame')
      .audioBitrate('128k')
      .format('mp3')
      .on('end', resolve)
      .on('error', reject)
      .save(mp3Path);
  });
}

async function convertVideoToVoice(videoPath, aacPath) {
  return new Promise((resolve, reject) => {
    ffmpeg(videoPath)
      .noVideo()
      .audioCodec('aac')
      .audioBitrate('48k')
      .audioChannels(1)
      .audioFrequency(24000)
      .format('adts')
      .on('end', resolve)
      .on('error', reject)
      .save(aacPath);
  });
}

async function dlAudio(videoId, givenTitle = '', asVoice = true) {
  const manifest = await fetchYoutubePlayer(videoId);
  const title = sanitize(givenTitle || manifest.info.title || `music_${Date.now()}`);
  const duration = Number(manifest.info.duration || 0);

  const base = path.join(tempRoot(), `${title}_${Date.now()}`);
  const progressiveStream = manifest.smallestProgressive || manifest.bestProgressive;

  if (!progressiveStream || !progressiveStream.url) {
    throw new Error('Không tìm thấy stream phát nhạc phù hợp');
  }

  const videoPath = `${base}_temp.mp4`;
  const ext = asVoice ? 'aac' : 'mp3';
  const outputPath = `${base}.${ext}`;

  await downloadToFile(progressiveStream.url, videoPath);

  try {
    if (asVoice) {
      await convertVideoToVoice(videoPath, outputPath);
    } else {
      await convertVideoToMp3(videoPath, outputPath);
    }
  } finally {
    if (fs.existsSync(videoPath)) {
      try { fs.unlinkSync(videoPath); } catch {}
    }
  }

  const stat = fs.statSync(outputPath);
  if (stat.size > MAX_SIZE) {
    if (fs.existsSync(outputPath)) {
      try { fs.unlinkSync(outputPath); } catch {}
    }
    throw new Error(`File âm thanh quá lớn (${(stat.size / 1024 / 1024).toFixed(2)}MB > 100MB)`);
  }

  return {
    path: outputPath,
    isVoice: asVoice,
    title,
    manifest,
    size: stat.size,
    videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

export default {
  name: 'sing',
  aliases: ['song', 'music', 'nhac', 'yt', 'voice'],
  category: 'Media',
  description: 'Tìm kiếm và phát nhạc YouTube dưới dạng voice Zalo hoặc file MP3.',
  usage: '!sing <tên bài hát | link YouTube> [file]',
  cooldownMs: 4000,
  hasPermssion: 0,

  async handleReply({ event, rawText, targetId, senderId, isGroup, isDirect, reply, sendAttachment, sendVoice, api }) {
    const cleanText = rawText.trim();
    let selectedIndex = null;
    const match = cleanText.match(/^(?:!?(?:sing|song|nhac|music|voice)\s+|!)?(?:chọn\s+|số\s+|so\s+|lấy\s+|lay\s+|nghe\s+|bài\s+|bai\s+)?(\d+)\.?$/i);
    if (match) {
      selectedIndex = parseInt(match[1], 10);
    } else if (/^\d+$/.test(cleanText)) {
      selectedIndex = parseInt(cleanText, 10);
    }
    if (!selectedIndex) return false;

    const sessionKey = `${targetId}:${senderId}`;
    const session = singSessions.get(sessionKey)
      || singSessions.get(String(targetId))
      || singSessions.get(String(senderId));

    if (!session || Date.now() - session.createdAt > 10 * 60 * 1000) {
      return false;
    }

    const quoteText = event.quote?.msg || event.quote?.text || event.quote?.content || '';
    const hasQuote = Boolean(event.quote);
    const isQuotedSearch = hasQuote && (
      quoteText.toLowerCase().includes('kết quả') ||
      quoteText.toLowerCase().includes('youtube') ||
      quoteText.toLowerCase().includes('tải') ||
      quoteText.toLowerCase().includes('mp3') ||
      quoteText.toLowerCase().includes('voice') ||
      quoteText.toLowerCase().includes('nhạc')
    );

    const isExplicitIntent = !isGroup || hasQuote || isQuotedSearch || /^(?:!?(?:sing|song|nhac|music|voice)|!|chọn|số|so|nghe|bài|bai)/i.test(cleanText);
    if (isGroup && !isExplicitIntent && String(session.senderId) !== String(senderId)) {
      return false;
    }

    if (selectedIndex < 1 || selectedIndex > session.results.length) {
      if (isExplicitIntent) {
        await reply(`❌ Số thứ tự không hợp lệ. Vui lòng chọn số từ 1 đến ${session.results.length}.`);
        return true;
      }
      return false;
    }

    const chosen = session.results[selectedIndex - 1];
    const videoId = chosen.videoId;
    if (!videoId) {
      await reply('❌ Không lấy được video ID.');
      return true;
    }

    const asVoice = session.asVoice !== false && !/\b(file|mp3)\b/i.test(cleanText);
    await reply(`⏳ Đang tải ${asVoice ? 'voice' : 'file MP3'} [${selectedIndex}]: "${chosen.title}", vui lòng chờ trong giây lát...`);

    let audioResult = null;
    try {
      audioResult = await dlAudio(videoId, chosen.title, asVoice);
      const info = audioResult.manifest?.info || {};

      const caption = [
        `🎵 ${info.title || chosen.title}`,
        `👤 Kênh: ${info.channel || chosen.author || 'Unknown'}`,
        `⏱️ Thời lượng: ${toTime(Number(info.duration || chosen.seconds || 0))}`,
        `👀 Lượt xem: ${info.viewCount ? Number(info.viewCount).toLocaleString('vi-VN') : 'N/A'}`,
        `📦 Dung lượng: ${(audioResult.size / 1024 / 1024).toFixed(2)} MB`,
      ].join('\n');

      await reply(caption);

      try {
        if (audioResult.isVoice && sendVoice) {
          await sendVoice(audioResult.path);
        } else if (sendAttachment) {
          await sendAttachment(audioResult.path);
        }

        // Tự động gỡ tin nhắn danh sách bài hát sau khi gửi nhạc thành công
        const listMsgId = session.listMsgId || event.quote?.globalMsgId || event.quote?.msgId;
        const listCliMsgId = session.listCliMsgId || event.quote?.cliMsgId;
        if (listMsgId && api && typeof api.undoMessage === 'function') {
          try {
            const threadType = isDirect ? 0 : 1;
            await api.undoMessage(
              { msgId: listMsgId, cliMsgId: listCliMsgId, globalMsgId: listMsgId },
              String(targetId),
              threadType
            );
          } catch (undoErr) {
            console.warn('[sing] Không thể tự động gỡ tin nhắn danh sách bài:', undoErr.message);
          }
        }

        singSessions.delete(sessionKey);
        singSessions.delete(String(targetId));
        singSessions.delete(String(senderId));
      } catch (sendErr) {
        console.warn('[sing] Gửi voice gặp lỗi, chuyển sang file đính kèm:', sendErr.message);
        if (sendAttachment) {
          await sendAttachment(audioResult.path);

          // Gỡ tin nhắn danh sách bài hát khi gửi fallback thành công
          const listMsgId = session.listMsgId || event.quote?.globalMsgId || event.quote?.msgId;
          const listCliMsgId = session.listCliMsgId || event.quote?.cliMsgId;
          if (listMsgId && api && typeof api.undoMessage === 'function') {
            try {
              const threadType = isDirect ? 0 : 1;
              await api.undoMessage(
                { msgId: listMsgId, cliMsgId: listCliMsgId, globalMsgId: listMsgId },
                String(targetId),
                threadType
              );
            } catch {}
          }

          singSessions.delete(sessionKey);
          singSessions.delete(String(targetId));
          singSessions.delete(String(senderId));
        } else {
          throw sendErr;
        }
      }
    } catch (err) {
      await reply(`❌ ${err.message || 'Lỗi không xác định khi tải nhạc'}\n🔗 Link: https://www.youtube.com/watch?v=${videoId}`);
    } finally {
      if (audioResult?.path && fs.existsSync(audioResult.path)) {
        try { fs.unlinkSync(audioResult.path); } catch {}
      }
    }

    return true;
  },

  async execute({ args, reply, sendAttachment, sendVoice, event, targetId: passedTargetId, senderId: passedSenderId, isGroup: passedIsGroup, isDirect: passedIsDirect, config, api }) {
    const prefix = config?.prefix || '!';
    const key = args.join(' ').replace('?feature=share', '').trim();

    const isGroup = passedIsGroup !== undefined
      ? Boolean(passedIsGroup)
      : (event.conversationKind === 'group' || Boolean(event.groupId));
    const isDirect = passedIsDirect !== undefined ? Boolean(passedIsDirect) : !isGroup;

    const targetId = passedTargetId
      ? String(passedTargetId)
      : String(isGroup ? (event.groupId ?? event.conversationId) : (event.conversationId ?? event.senderId));
    const senderId = passedSenderId ? String(passedSenderId) : String(event.senderId);

    if (!key) {
      await reply(
        `🎵 HƯỚNG DẪN DÙNG LỆNH ${prefix}sing\n` +
        `═════════════════════════\n` +
        `• Nghe nhạc dạng Voice (trực tiếp): ${prefix}sing <tên bài hát>\n` +
        `  Ví dụ: ${prefix}sing Sau Tất Cả\n\n` +
        `• Tải file MP3 về máy: ${prefix}sing <tên bài hát> file\n` +
        `  Ví dụ: ${prefix}sing Sau Tất Cả file\n\n` +
        `• Tải trực tiếp bằng link: ${prefix}sing <link YouTube>\n` +
        `  Ví dụ: ${prefix}sing https://youtu.be/wHF3Jv6Gk2o\n\n` +
        `• Chọn bài sau khi tìm: Bấm Reply số thứ tự (1-6) hoặc gõ "${prefix}sing 1"`
      );
      return;
    }

    const asVoice = !/\b(file|mp3)\b/i.test(key);
    const searchCleanKey = key.replace(/\b(file|mp3)\b/gi, '').trim();

    // 1. Kiểm tra nếu là chọn số thứ tự khi đã có session
    if (/^\d+$/.test(searchCleanKey)) {
      const selectedIndex = parseInt(searchCleanKey, 10);
      const sessionKey = `${targetId}:${senderId}`;
      const session = singSessions.get(sessionKey)
        || singSessions.get(String(targetId))
        || singSessions.get(String(senderId));

      if (session && Date.now() - session.createdAt <= 10 * 60 * 1000) {
        if (selectedIndex >= 1 && selectedIndex <= session.results.length) {
          const chosen = session.results[selectedIndex - 1];
          await reply(`⏳ Đang tải ${asVoice ? 'voice' : 'file MP3'} [${selectedIndex}]: "${chosen.title}", vui lòng chờ trong giây lát...`);

          let audioResult = null;
          try {
            audioResult = await dlAudio(chosen.videoId, chosen.title, asVoice);
            const info = audioResult.manifest?.info || {};

            const caption = [
              `🎵 ${info.title || chosen.title}`,
              `👤 Kênh: ${info.channel || chosen.author || 'Unknown'}`,
              `⏱️ Thời lượng: ${toTime(Number(info.duration || chosen.seconds || 0))}`,
              `👀 Lượt xem: ${info.viewCount ? Number(info.viewCount).toLocaleString('vi-VN') : 'N/A'}`,
              `📦 Dung lượng: ${(audioResult.size / 1024 / 1024).toFixed(2)} MB`,
            ].join('\n');

            await reply(caption);

            try {
              if (audioResult.isVoice && sendVoice) {
                await sendVoice(audioResult.path);
              } else if (sendAttachment) {
                await sendAttachment(audioResult.path);
              }

              // Tự động gỡ tin nhắn danh sách bài hát sau khi gửi nhạc thành công
              const listMsgId = session.listMsgId || event.quote?.globalMsgId || event.quote?.msgId;
              const listCliMsgId = session.listCliMsgId || event.quote?.cliMsgId;
              if (listMsgId && api && typeof api.undoMessage === 'function') {
                try {
                  const threadType = isDirect ? 0 : 1;
                  await api.undoMessage(
                    { msgId: listMsgId, cliMsgId: listCliMsgId, globalMsgId: listMsgId },
                    String(targetId),
                    threadType
                  );
                } catch (undoErr) {
                  console.warn('[sing] Không thể tự động gỡ tin nhắn danh sách bài:', undoErr.message);
                }
              }

              singSessions.delete(sessionKey);
              singSessions.delete(String(targetId));
              singSessions.delete(String(senderId));
            } catch (sendErr) {
              console.warn('[sing] Gửi voice gặp lỗi, chuyển sang file đính kèm:', sendErr.message);
              if (sendAttachment) {
                await sendAttachment(audioResult.path);

                // Gỡ tin nhắn danh sách bài hát khi gửi fallback thành công
                const listMsgId = session.listMsgId || event.quote?.globalMsgId || event.quote?.msgId;
                const listCliMsgId = session.listCliMsgId || event.quote?.cliMsgId;
                if (listMsgId && api && typeof api.undoMessage === 'function') {
                  try {
                    const threadType = isDirect ? 0 : 1;
                    await api.undoMessage(
                      { msgId: listMsgId, cliMsgId: listCliMsgId, globalMsgId: listMsgId },
                      String(targetId),
                      threadType
                    );
                  } catch {}
                }

                singSessions.delete(sessionKey);
                singSessions.delete(String(targetId));
                singSessions.delete(String(senderId));
              } else {
                throw sendErr;
              }
            }
          } catch (err) {
            await reply(`❌ ${err.message || 'Lỗi không xác định khi tải nhạc'}\n🔗 Link: https://www.youtube.com/watch?v=${chosen.videoId}`);
          } finally {
            if (audioResult?.path && fs.existsSync(audioResult.path)) {
              try { fs.unlinkSync(audioResult.path); } catch {}
            }
          }
          return;
        }
      }
    }

    // 2. Kiểm tra nếu là link YouTube trực tiếp
    if (isYoutubeUrl(searchCleanKey)) {
      const videoId = extractVideoId(searchCleanKey);
      if (!videoId) {
        await reply('❌ Không thể lấy Video ID từ link YouTube.');
        return;
      }

      await reply(`⏳ Đang tải và trích xuất ${asVoice ? 'voice' : 'audio MP3'} từ link YouTube...`);

      let audioResult = null;
      try {
        audioResult = await dlAudio(videoId, '', asVoice);
        const info = audioResult.manifest?.info || {};

        const caption = [
          `🎵 ${info.title || audioResult.title}`,
          `👤 Kênh: ${info.channel || 'Unknown'}`,
          `⏱️ Thời lượng: ${toTime(Number(info.duration || 0))}`,
          `👀 Lượt xem: ${info.viewCount ? Number(info.viewCount).toLocaleString('vi-VN') : 'N/A'}`,
          `📦 Dung lượng: ${(audioResult.size / 1024 / 1024).toFixed(2)} MB`,
        ].join('\n');

        await reply(caption);

        try {
          if (audioResult.isVoice && sendVoice) {
            await sendVoice(audioResult.path);
          } else if (sendAttachment) {
            await sendAttachment(audioResult.path);
          }
        } catch (sendErr) {
          console.warn('[sing] Gửi voice gặp lỗi, chuyển sang file đính kèm:', sendErr.message);
          if (sendAttachment) {
            await sendAttachment(audioResult.path);
          } else {
            throw sendErr;
          }
        }
      } catch (err) {
        await reply(`❌ ${err.message || 'Lỗi không xác định khi tải nhạc'}\n🔗 Link: https://www.youtube.com/watch?v=${videoId}`);
      } finally {
        if (audioResult?.path && fs.existsSync(audioResult.path)) {
          try { fs.unlinkSync(audioResult.path); } catch {}
        }
      }
      return;
    }

    // 3. Tìm kiếm theo từ khóa
    try {
      const list = await searchYoutube(searchCleanKey, 6);
      if (!list || !list.length) {
        await reply(`❌ Không tìm thấy bài hát nào phù hợp cho từ khóa "${searchCleanKey}".`);
        return;
      }

      const lines = [
        `🔍 KẾT QUẢ TÌM KIẾM CHO: "${searchCleanKey}"`,
        `═════════════════════════`,
      ];

      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        lines.push(
          `${i + 1}. ${item.title}`,
          `   ⏱ ${item.time} | 👤 ${item.author}`,
          ''
        );
      }

      lines.push(
        `💬 Reply (trả lời) số thứ tự (1-${list.length}) để nghe Voice ngay!`,
        `Hoặc chỉ cần gõ số: "1" (hoặc thêm "file" nếu muốn tải MP3)`
      );

      const sendListRes = await reply(lines.join('\n'));
      const listMsgId = sendListRes?.message?.msgId || sendListRes?.msgId || sendListRes?.data?.msgId;
      const listCliMsgId = sendListRes?.message?.cliMsgId || sendListRes?.cliMsgId;

      // Lưu session tìm kiếm kèm listMsgId để tự động gỡ khi chọn bài
      const sessionData = {
        results: list,
        senderId,
        targetId,
        asVoice,
        listMsgId: listMsgId ? String(listMsgId) : null,
        listCliMsgId: listCliMsgId ? String(listCliMsgId) : null,
        createdAt: Date.now(),
      };
      singSessions.set(`${targetId}:${senderId}`, sessionData);
      singSessions.set(String(targetId), sessionData);
      singSessions.set(String(senderId), sessionData);
    } catch (err) {
      console.error('[sing] Lỗi tìm kiếm:', err);
      await reply(`❌ Có lỗi xảy ra khi tìm kiếm YouTube: ${err.message}`);
    }
  },
};

