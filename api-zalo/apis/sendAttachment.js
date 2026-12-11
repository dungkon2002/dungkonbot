import { ZaloApiError, MessageType } from "../index.js";
import { apiFactory, getFileExtension, getVideoMetadata } from "../utils.js";

const CATEGORY_BY_EXT = {
  image: ["jpg", "jpeg", "png", "webp", "bmp", "heic", "heif"],
  gif: ["gif"],
  video: ["mp4", "mkv", "mov", "avi", "webm", "flv", "m4v", "3gp"],
  voice: ["aac", "amr"],
};

function isRemote(source) {
  return /^https?:\/\//i.test(String(source));
}

function extFromSource(source) {
  const clean = String(source).split("?")[0].split("#")[0];
  return getFileExtension(clean).toLowerCase();
}

function detectCategory(source) {
  const ext = extFromSource(source);
  for (const [category, list] of Object.entries(CATEGORY_BY_EXT)) {
    if (list.includes(ext)) return category;
  }
  return "file";
}

function pickUrl(uploaded) {
  return uploaded?.fileUrl || uploaded?.normalUrl || uploaded?.hdUrl || uploaded?.url || null;
}

export const sendAttachmentFactory = apiFactory()((api, appContext, utils) => {
  /**
   * Gửi attachment tự động nhận diện loại (ảnh / gif / video / voice / file)
   * và gọi đúng API tương ứng. Hỗ trợ cả đường dẫn local lẫn URL remote.
   *
   * @param {string|string[]} source Đường dẫn file local hoặc URL (một hoặc nhiều)
   * @param {string} threadId ID của người dùng hoặc nhóm
   * @param {number} [type=MessageType.DirectMessage] Loại thread (0: user, 1: group)
   * @param {object} [options]
   * @param {string} [options.caption=""] Nội dung kèm theo (chỉ gắn vào attachment đầu tiên)
   * @param {number} [options.ttl=0] Thời gian tồn tại của tin nhắn
   * @param {string} [options.thumbnail=null] Thumbnail cho video
   * @param {Array} [options.mentions=null] Danh sách mention (áp dụng cho ảnh/video trong nhóm)
   * @returns {Promise<any|any[]>} Kết quả gửi (mảng nếu source là mảng)
   * @throws {ZaloApiError}
   */
  return async function sendAttachment(source, threadId, type = MessageType.DirectMessage, options = {}) {
    if (!source) throw new ZaloApiError("Missing source");
    if (!threadId) throw new ZaloApiError("Missing threadId");

    const { caption = "", ttl = 0, thumbnail = null, mentions = null } = options;
    const sources = Array.isArray(source) ? source : [source];

    const items = sources.map((src) => ({ src, remote: isRemote(src), category: detectCategory(src) }));
    const imageCount = items.filter((i) => i.category === "image").length;
    const imageGroupId = imageCount > 1 ? Date.now().toString() : null;

    let imageIndex = 0;
    let captionUsed = false;
    const takeCaption = () => {
      if (captionUsed) return "";
      captionUsed = true;
      return caption;
    };

    const results = [];

    for (const { src, remote, category } of items) {
      switch (category) {
        case "image": {
          const imageArg = remote ? src : (await api.uploadAttachment([src], threadId, type))[0];
          const groupLayout = imageGroupId
            ? {
                groupLayoutId: imageGroupId,
                totalItemInGroup: imageCount,
                isGroupLayout: 1,
                idInGroup: imageIndex,
              }
            : undefined;
          imageIndex++;
          results.push(await api.sendImage(imageArg, { threadId, type, mentions }, takeCaption(), ttl, groupLayout));
          break;
        }

        case "gif": {
          if (remote) {
            const meta = await getVideoMetadata(src).catch(() => null);
            const metaData = meta && meta.width ? { url: src, width: meta.width, height: meta.height } : null;
            results.push(await api.sendGif(src, { threadId, type }, takeCaption(), ttl, metaData));
          } else {
            results.push(await api.sendMessage({ msg: takeCaption(), attachments: [src] }, threadId, type));
          }
          break;
        }

        case "video": {
          let videoUrl = src;
          let metaData = null;
          if (!remote) {
            const meta = await getVideoMetadata(src).catch(() => null);
            const uploaded = (await api.uploadAttachment([src], threadId, type))[0];
            videoUrl = pickUrl(uploaded);
            if (!videoUrl) throw new ZaloApiError("Failed to upload video attachment");
            metaData = {
              duration: meta?.duration,
              width: meta?.width,
              height: meta?.height,
              totalSize: uploaded?.totalSize || meta?.totalSize,
            };
          }
          results.push(
            await api.sendVideo({
              videoUrl,
              threadId,
              threadType: type,
              message: { text: takeCaption(), mentions },
              thumbnail,
              ttl,
              duration: metaData?.duration || 1000,
              metaData,
            })
          );
          break;
        }

        case "voice": {
          const voiceUrl = remote ? src : pickUrl((await api.uploadAttachment([src], threadId, type))[0]);
          if (!voiceUrl) throw new ZaloApiError("Failed to upload voice attachment");
          results.push(await api.sendVoice({ threadId, type }, voiceUrl, ttl));
          break;
        }

        default: {
          const desc = takeCaption();
          const message = { threadId, type, data: desc ? { content: desc } : undefined };
          if (remote) {
            results.push(await api.sendFile(message, src, ttl));
          } else {
            const uploaded = (await api.uploadAttachment([src], threadId, type))[0];
            const fileUrl = pickUrl(uploaded);
            if (!fileUrl) throw new ZaloApiError("Failed to upload file attachment");
            results.push(
              await api.sendFile(
                message,
                fileUrl,
                ttl,
                uploaded?.fileName,
                uploaded?.totalSize,
                getFileExtension(uploaded?.fileName || src),
                uploaded?.checksum
              )
            );
          }
          break;
        }
      }
    }

    return Array.isArray(source) ? results : results[0];
  };
});
