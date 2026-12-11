import FormData from "form-data";
import fs from "fs";
import path from "path";
import { ZaloApiError, MessageType } from "../index.js";
import { asyncPool, encodeAES, getFileSize, getImageMetaData, getMd5LargeFileObject, apiFactory } from "../utils.js";
import { measureTime, uploadTempFile } from "../missing-utils.js";
import { readSettingConfig } from "../missing-utils.js";

const urlType = {
  image: "photo_original/upload",
  aac: "voice/upload",
  video: "asyncfile/upload",
  others: "asyncfile/upload",
};

export const uploadAttachmentFactory = apiFactory()((api, appContext, utils) => {
  const serviceURL = `${(api.zpwServiceMap?.file?.[0] || "https://file.zalo.me")}/api`;

  return async function uploadAttachment(filePaths, threadId, type = MessageType.DirectMessage, configOption = {}) {
    let isUseProphylactic = configOption.isUseProphylactic || false;
    let isUploadCloud = configOption.uploadCloud || false;
    if (!filePaths?.length) throw new ZaloApiError("Missing filePaths");
    if (!threadId) throw new ZaloApiError("Missing threadId");

    const results = [];
    const paths = typeof filePaths === "string" ? [filePaths] : filePaths;

    for (const filePath of paths) {
      if (!fs.existsSync(filePath)) throw new ZaloApiError("File not found");

      const extFile = path.extname(filePath).slice(1);

      if (isUseProphylactic) {
        try {
          if (["jpg", "jpeg", "png", "webp"].includes(extFile)) {
            const imageData = await getImageMetaData(filePath);
            const url = await uploadTempFile(filePath);
            results.push({
              fileType: "image",
              width: imageData.width,
              height: imageData.height,
              totalSize: imageData.totalSize,
              photoId: Math.floor(Date.now() / 1000),
              normalUrl: url,
              hdUrl: url,
              thumbUrl: url,
            });
            continue;
          }
        } catch (error) {
          console.error("Upload Attachment API Thứ 3 Đã Xảy Ra Lỗi, Vui Lòng Kiểm Tra Lại!");
          console.error(
            "Chuyển sang dùng api chính từ zalo (không khả thi khi upload nhiều file trong thời gian ngắn)!"
          );
        }
      }

      const chunkSize = appContext.settings.features.sharefile.chunk_size_file;
      if (isUploadCloud) {
        type = MessageType.DirectMessage;
        threadId = appContext.idCloud;
      }

      const isGroupMessage = type == MessageType.GroupMessage;
      let url = `${serviceURL}/${isGroupMessage ? "group" : "message"}/`;
      const query = {
        zpw_ver: appContext.options.apiVersion,
        zpw_type: appContext.options.typeLogin,
        type: isGroupMessage ? "11" : "2",
      };

      const fileName = path.basename(filePath);
      const processUpload = async () => {
        let clientId = Date.now();
        const data = {
          filePath,
          chunkContent: [],
          params: {
            imei: appContext.imei,
            isE2EE: 0,
            jxl: 0,
            chunkId: -1,
            clientId: clientId++,
            fileName,
          },
        };

        if (isGroupMessage) data.params.grid = threadId;
        else data.params.toid = threadId;

        let totalSize;
        if (["jpg", "jpeg", "png"].includes(extFile)) {
          const imageData = await getImageMetaData(filePath);
          data.fileType = "image";
          data.fileData = imageData;
          totalSize = imageData.totalSize;
        } else if (["aac", "amr"].includes(extFile)) {
          totalSize = await getFileSize(filePath);
          data.fileType = "aac";
          data.fileData = { fileName, totalSize };
          data.params.fileType = "aac";
        } else if (["mp4"].includes(extFile)) {
          totalSize = await getFileSize(filePath);
          data.fileType = "video";
          data.fileData = { fileName, totalSize };
        } else {
          totalSize = await getFileSize(filePath);
          data.fileType = "others";
          data.fileData = { fileName, totalSize };
        }

        data.params.totalChunk = Math.ceil(totalSize / chunkSize);
        data.params.totalSize = totalSize;

        const fileBuffer = await fs.promises.readFile(filePath);
        for (let i = 0; i < data.params.totalChunk; i++) {
          const formData = new FormData();
          formData.append("chunkContent", fileBuffer.subarray(i * chunkSize, (i + 1) * chunkSize), {
            filename: fileName,
            contentType: "application/octet-stream",
          });
          data.chunkContent[i] = formData;
        }

        const settingConfig = readSettingConfig();

        try {
          const uploadChunks = data.chunkContent.map((chunkContent, i) => async () => {
            data.params.chunkId = i + 1;
            const encryptedParams = utils.encodeAES(JSON.stringify(data.params));
            if (!encryptedParams) throw new ZaloApiError("Failed to encrypt message");

            const response = await utils.request(
              utils.makeURL(url + urlType[data.fileType], { ...query, params: encryptedParams }),
              {
                method: "POST",
                headers: chunkContent.getHeaders(),
                body: chunkContent.getBuffer(),
                timeout: settingConfig["TIME_OUT_UPLOAD_CHUNK"],
              }
            );

            const resData = await utils.resolve(response);
            return { resData, chunkId: i + 1 };
          });

          const chunkResults = await asyncPool(settingConfig["CHUNK_UPLOAD"] || 12, uploadChunks, (fn) => fn());

          for (const { resData } of chunkResults) {
            if (resData) {
              if (resData.fileId && resData.fileId != -1) {
                await new Promise((resolve) => {
                  const fidStr = String(resData.fileId);
                  const fidNum = Number(resData.fileId);
                  let finished = false;

                  const onDone = async (wsData) => {
                    if (finished) return;
                    finished = true;
                    clearTimeout(timer);
                    appContext.uploadCallbacks.delete(fidStr);
                    appContext.uploadCallbacks.delete(fidNum);

                    results.push({
                      ...data.fileData,
                      ...resData,
                      ...wsData,
                      fileType: data.fileType,
                      checksum: (await getMd5LargeFileObject(data.filePath, data.fileData.totalSize)).data,
                    });
                    resolve();
                  };

                  const timer = setTimeout(() => {
                    if (finished) return;
                    finished = true;
                    appContext.uploadCallbacks.delete(fidStr);
                    appContext.uploadCallbacks.delete(fidNum);
                    // Fallback nếu không nhận được websocket control
                    results.push({
                      ...data.fileData,
                      ...resData,
                      fileType: data.fileType,
                      fileUrl: resData.fileUrl || resData.url,
                    });
                    resolve();
                  }, 30000);

                  appContext.uploadCallbacks.set(fidStr, onDone);
                  appContext.uploadCallbacks.set(fidNum, onDone);
                });
              }
              if (resData.photoId) {
                if (resData.finished) {
                  results.push({
                    fileType: data.fileType,
                    width: data.fileData.width,
                    height: data.fileData.height,
                    totalSize: data.fileData.totalSize,
                    ...resData,
                  });
                }
              }
            }
          }
        } catch (error) {
          throw error;
        }
      };

      let attempts = 0;
      while (attempts < 3) {
        try {
          await processUpload();
          break;
        } catch (error) {
          attempts++;
          if (attempts < 3) {
            console.error(`Lỗi upload lần ${attempts}, thử lại sau 1s:`, error);
            await new Promise((resolve) => setTimeout(resolve, 1000));
          } else {
            console.error("Lỗi upload sau 3 lần thử:", error);
            throw error;
          }
        }
      }
    }

    return results;
  };
});
