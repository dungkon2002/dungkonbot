import { webVideoBridge } from '../../core/WebVideoBridge.js';
import { buildApiUrl } from '../../config.js';

// Lưu trữ các phiên tìm kiếm gần đây
export const xnhauSessions = new Map();

async function sendFallbackDetails(video, index, { reply, sendPhoto, sendVideo, targetId, isGroup }) {
  const header = index ? `🎬 [VIDEO SỐ ${index}] ${video.title}` : `🎬 ${video.title}`;
  const caption = `${header}\n⏱️ Thời lượng: ${video.duration || 'N/A'} | 👁️ ${video.views || 'N/A'}`;

  // 1. Thử gửi Video Player trực tiếp
  if (sendVideo && video.preview_mp4) {
    try {
      await sendVideo({
        videoUrl: video.preview_mp4,
        thumb: video.thumb,
        title: video.title,
        duration: video.duration,
      });
      return;
    } catch (err) {
      console.warn('[xnhau] sendVideo fallback warn:', err.message);
    }
  } else if (video.preview_mp4 && targetId) {
    try {
      await webVideoBridge.sendVideo({
        videoUrl: video.preview_mp4,
        targetId,
        isGroup: Boolean(isGroup),
        title: video.title,
        thumb: video.thumb,
        duration: video.duration,
      });
      return;
    } catch (err) {
      console.warn('[xnhau] webVideoBridge fallback warn:', err.message);
    }
  }

  if (sendPhoto && video.thumb && typeof video.thumb === 'string') {
    try {
      await sendPhoto(video.thumb, { caption });
    } catch (err) {
      console.warn('[xnhau] sendPhoto fallback warn:', err.message);
    }
  }

  const lines = [
    index ? `🎬 KẾT QUẢ VIDEO SỐ ${index}: ${video.title}` : `🎬 KẾT QUẢ VIDEO: ${video.title}`,
    `• Thời lượng: ${video.duration || 'N/A'} | Lượt xem: ${video.views || 'N/A'}`,
    `• Người đăng: ${video.uploader || 'N/A'}`,
    '',
    `📥 LINK XEM & TẢI TRỰC TIẾP (Bấm xem ngay):`,
  ];

  if (video.preview_mp4) {
    lines.push(`• Đoạn mẫu (Preview MP4):\n${video.preview_mp4}`);
  }
  lines.push(`• Link xem trên web:\n${video.url}`);

  await reply(lines.join('\n'));
}

async function sendVideoDetails(videoUrl, index, { reply, sendPhoto, sendVideo, fallbackVideo, targetId, isGroup }) {
  const dlApiUrl = buildApiUrl('/xnhau/dl', { url: videoUrl });
  try {
    const res = await fetch(dlApiUrl, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) {
      if (fallbackVideo) {
        return sendFallbackDetails(fallbackVideo, index, { reply, sendPhoto, sendVideo, targetId, isGroup });
      }
      await reply(`❌ Không thể kết nối tới server xnhau (HTTP ${res.status}).`);
      return;
    }

    const json = await res.json();
    const data = json?.data;
    if (!json.success || !data) {
      if (fallbackVideo) {
        return sendFallbackDetails(fallbackVideo, index, { reply, sendPhoto, sendVideo, targetId, isGroup });
      }
      await reply(`❌ Không tìm thấy thông tin video từ link đã chọn.`);
      return;
    }

    // Chọn URL MP4 chất lượng cao nhất (720p HD hoặc 480p hoặc data.video)
    const hdQuality = data.qualities && data.qualities.find((q) => q.hd)?.url;
    const normalQuality = data.qualities && data.qualities.find((q) => !q.hd)?.url;
    const bestQuality = hdQuality || normalQuality || data.video;

    // 1. Gửi video trực tiếp qua sendVideo
    if (sendVideo && bestQuality) {
      try {
        await sendVideo({
          videoUrl: bestQuality,
          thumb: data.thumb,
          title: data.title,
          duration: data.duration,
        });
        return; // Gửi thành công video player có nút play!
      } catch (err) {
        console.warn('[xnhau] sendVideo warn:', err.message);
      }
    } else if (bestQuality && targetId) {
      try {
        await webVideoBridge.sendVideo({
          videoUrl: bestQuality,
          targetId,
          isGroup: Boolean(isGroup),
          title: data.title,
          thumb: data.thumb,
          duration: data.duration,
        });
        return;
      } catch (webErr) {
        console.warn('[xnhau] webVideoBridge warn:', webErr.message);
      }
    }

    const header = index ? `🎬 [VIDEO SỐ ${index}] ${data.title}` : `🎬 ${data.title}`;
    const caption = `${header}\n⏱️ Thời lượng: ${data.duration || 'N/A'} | 👁️ ${data.views || 'N/A'}`;

    // 2. Fallback: Gửi ảnh bìa thumbnail qua sendPhoto
    if (sendPhoto && data.thumb && typeof data.thumb === 'string') {
      try {
        await sendPhoto(data.thumb, { caption });
      } catch (err) {
        console.warn('[xnhau] sendPhoto warn:', err.message);
      }
    }

    // 3. Fallback: Gửi thông tin chi tiết và link xem/tải MP4 trực tiếp
    const lines = [
      index ? `🎬 KẾT QUẢ VIDEO SỐ ${index}: ${data.title}` : `🎬 KẾT QUẢ VIDEO: ${data.title}`,
      `• Thời lượng: ${data.duration || 'N/A'} | Lượt xem: ${data.views || 'N/A'}`,
      `• Người đăng: ${data.uploader || 'N/A'}`,
      data.categories?.length ? `• Thể loại: ${data.categories.join(', ')}` : null,
      '',
      `📥 LINK XEM & TẢI TRỰC TIẾP:`,
    ].filter(Boolean);

    if (normalQuality && normalQuality !== hdQuality) {
      lines.push(`• Chất lượng 480p:\n${normalQuality}`);
    }
    if (hdQuality) {
      lines.push(`• Chất lượng 720p (HD):\n${hdQuality}`);
    } else if (bestQuality && bestQuality !== normalQuality) {
      lines.push(`• Chất lượng cao:\n${bestQuality}`);
    }

    if (!hdQuality && !normalQuality && !bestQuality) {
      lines.push(`• Link xem web:\n${data.url}`);
    }

    if (webErrMessage) {
      lines.push('', `💡 Lưu ý: Cookie Web Zalo chưa được cập nhật (hoặc hết hạn) nên chưa thể gửi bong bóng Video Player trực tiếp. Vui lòng cập nhật cookie vào file cookie.txt!`);
    }

    await reply(lines.join('\n'));
  } catch (err) {
    if (fallbackVideo) {
      return sendFallbackDetails(fallbackVideo, index, { reply, sendPhoto, targetId, isGroup });
    }
    throw err;
  }
}

export default {
  name: 'xnhau',
  aliases: ['xn', 'xvideo'],
  category: 'Media',
  description: 'Tìm kiếm và lấy link tải/xem video từ xnhau.',
  usage: '!xnhau <từ khóa | link video | số thứ tự>',
  cooldownMs: 3000,
  hasPermssion: 0,

  // Xử lý reply tin nhắn chọn số thứ tự
  async handleReply({ event, rawText, targetId, senderId, isGroup, isDirect, reply, sendPhoto, sendVideo, api }) {
    const cleanText = rawText.trim();
    const match = cleanText.match(/^(?:!?(?:xnhau|xn)\s+|!)?(?:chọn\s+|số\s+|so\s+|lấy\s+|lay\s+|xem\s+)?(\d+)$/i);
    if (!match) return false;

    const selectedIndex = parseInt(match[1], 10);
    const sessionKey = `${targetId}:${senderId}`;
    const session = xnhauSessions.get(sessionKey)
      || xnhauSessions.get(String(targetId))
      || xnhauSessions.get(String(senderId));

    if (!session || Date.now() - session.createdAt > 10 * 60 * 1000) {
      return false;
    }

    const quoteText = event.quote?.msg || event.quote?.text || event.quote?.content || '';
    const hasQuote = Boolean(event.quote);
    const isQuotedSearch = hasQuote && (
      quoteText.toLowerCase().includes('kết quả tìm kiếm') ||
      quoteText.toLowerCase().includes('xnhau') ||
      quoteText.toLowerCase().includes('cách tải') ||
      quoteText.toLowerCase().includes('video')
    );

    // Trong nhóm chat: chỉ nhận nếu:
    // 1. Có quote tin nhắn kết quả tìm kiếm HOẶC
    // 2. Do chính người tìm kiếm gửi HOẶC
    // 3. Người dùng ghi rõ tiền tố (ví dụ !1, !xnhau 1, chọn 1, số 1...)
    const isExplicitIntent = !isGroup || isQuotedSearch || /^(?:!?(?:xnhau|xn)|!|chọn|số|so|lấy|lay|xem)/i.test(cleanText);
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

    const selectedVideo = session.results[selectedIndex - 1];

    // 1. Gửi thông báo đang tải video trước
    await reply(`⏳ Đang tải video số ${selectedIndex}: "${selectedVideo.title}", vui lòng chờ trong giây lát...`);

    // 2. Lấy link và gửi video
    try {
      await sendVideoDetails(selectedVideo.url, selectedIndex, {
        reply,
        sendPhoto,
        sendVideo,
        fallbackVideo: selectedVideo,
        targetId,
        isGroup,
      });

      // Tự động gỡ tin nhắn danh sách video sau khi gửi video thành công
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
          console.warn('[xnhau] Không thể tự động gỡ tin nhắn danh sách video:', undoErr.message);
        }
      }

      xnhauSessions.delete(sessionKey);
      xnhauSessions.delete(String(targetId));
      xnhauSessions.delete(String(senderId));
    } catch (err) {
      await reply(`❌ Có lỗi xảy ra khi tải video số ${selectedIndex}: ${err.message}`);
    }

    return true;
  },

  async execute({ reply, sendPhoto, sendVideo, args, config, event, targetId: passedTargetId, senderId: passedSenderId, isGroup: passedIsGroup, isDirect: passedIsDirect, api }) {
    const prefix = config.prefix || '!';
    const query = args.join(' ').trim();

    const isGroup = passedIsGroup !== undefined
      ? Boolean(passedIsGroup)
      : (event.conversationKind === 'group' || Boolean(event.groupId));
    const isDirect = passedIsDirect !== undefined ? Boolean(passedIsDirect) : !isGroup;

    const targetId = passedTargetId
      ? String(passedTargetId)
      : String(isGroup ? (event.groupId ?? event.conversationId) : (event.conversationId ?? event.senderId));
    const senderId = passedSenderId ? String(passedSenderId) : String(event.senderId);

    if (!query) {
      await reply(
        `🔞 HƯỚNG DẪN DÙNG LỆNH ${prefix}xnhau\n` +
        `• Tìm kiếm video: ${prefix}xnhau <từ khóa>\n` +
        `  Ví dụ: ${prefix}xnhau gái xinh\n\n` +
        `• Chọn video theo số: ${prefix}xnhau <số thứ tự> (hoặc chỉ cần gõ số sau khi tìm)\n` +
        `• Lấy link tải / xem: ${prefix}xnhau <link video>\n` +
        `  Ví dụ: ${prefix}xnhau https://xnhau.pink/video/146/...`
      );
      return;
    }

    // Kiểm tra nếu là chọn số thứ tự khi đã có session
    if (/^\d+$/.test(query)) {
      const selectedIndex = parseInt(query, 10);
      const sessionKey = `${targetId}:${senderId}`;
      const session = xnhauSessions.get(sessionKey)
        || xnhauSessions.get(String(targetId))
        || xnhauSessions.get(String(senderId));

      if (session && Date.now() - session.createdAt <= 10 * 60 * 1000) {
        if (selectedIndex >= 1 && selectedIndex <= session.results.length) {
          const selectedVideo = session.results[selectedIndex - 1];
          await reply(`⏳ Đang tải video số ${selectedIndex}: "${selectedVideo.title}", vui lòng chờ trong giây lát...`);
          try {
            await sendVideoDetails(selectedVideo.url, selectedIndex, {
              reply,
              sendPhoto,
              sendVideo,
              fallbackVideo: selectedVideo,
              targetId,
              isGroup,
            });

            // Tự động gỡ tin nhắn danh sách video sau khi gửi video thành công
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
                console.warn('[xnhau] Không thể tự động gỡ tin nhắn danh sách video:', undoErr.message);
              }
            }

            xnhauSessions.delete(sessionKey);
            xnhauSessions.delete(String(targetId));
            xnhauSessions.delete(String(senderId));
          } catch (err) {
            await reply(`❌ Có lỗi xảy ra khi tải video số ${selectedIndex}: ${err.message}`);
          }
          return;
        }
      }
    }

    // Kiểm tra nếu là đường link video trực tiếp
    const isUrl = /^https?:\/\//i.test(query) || query.includes('xnhau.pink/video/');
    if (isUrl) {
      await reply(`⏳ Đang lấy thông tin và link tải video, vui lòng chờ trong giây lát...`);
      try {
        await sendVideoDetails(query, null, { reply, sendPhoto, sendVideo, targetId, isGroup });
      } catch (err) {
        await reply(`❌ Có lỗi xảy ra khi lấy link video: ${err.message}`);
      }
      return;
    }

    // Trường hợp tìm kiếm theo từ khóa
    try {
      const searchApiUrl = buildApiUrl('/xnhau/search', { q: query });
      const res = await fetch(searchApiUrl);
      if (!res.ok) {
        await reply(`❌ Không thể kết nối tới server tìm kiếm (HTTP ${res.status}).`);
        return;
      }

      const json = await res.json();
      const results = json?.data?.results;

      if (!json.success || !Array.isArray(results) || results.length === 0) {
        await reply(`❌ Không tìm thấy video nào phù hợp với từ khóa "${query}".`);
        return;
      }

      const topResults = results.slice(0, 6);

      const lines = [
        `🔍 KẾT QUẢ TÌM KIẾM CHO: "${query}" (Hiển thị 6/${results.length})`,
        '',
      ];

      for (let i = 0; i < topResults.length; i++) {
        const item = topResults[i];
        const hdTag = item.hd ? ' [HD]' : '';
        lines.push(
          `${i + 1}. ${item.title}`,
          `   ⏱️ ${item.duration || 'N/A'} | 👁️ ${item.views || 'N/A'}${hdTag}`,
          ''
        );
      }

      lines.push(
        `👉 CÁCH TẢI / XEM VIDEO:`,
        `Reply (trả lời) tin nhắn này số thứ tự (ví dụ: 1 hoặc 2) để bot gửi video!`,
        `Hoặc chỉ cần gõ số: "1" hoặc "${prefix}xnhau 1"`
      );

      const sendListRes = await reply(lines.join('\n'));
      const listMsgId = sendListRes?.message?.msgId || sendListRes?.msgId || sendListRes?.data?.msgId;
      const listCliMsgId = sendListRes?.message?.cliMsgId || sendListRes?.cliMsgId;

      // Lưu session tìm kiếm kèm listMsgId để tự động gỡ khi chọn video
      const sessionData = {
        results: topResults,
        senderId,
        targetId,
        listMsgId: listMsgId ? String(listMsgId) : null,
        listCliMsgId: listCliMsgId ? String(listCliMsgId) : null,
        createdAt: Date.now(),
      };
      xnhauSessions.set(`${targetId}:${senderId}`, sessionData);
      xnhauSessions.set(String(targetId), sessionData);
      xnhauSessions.set(String(senderId), sessionData);
    } catch (err) {
      await reply(`❌ Có lỗi xảy ra khi tìm kiếm: ${err.message}`);
    }
  },
};
