import { ZaloApiError, MessageType } from "../index.js";
import { apiFactory } from "../utils.js";

export const undoMessageFactory = apiFactory()((api, appContext, utils) => {
  const URLType = {
    [MessageType.DirectMessage]: utils.makeURL(`${(api.zpwServiceMap?.chat?.[0] || "https://chat.zalo.me")}/api/message/undo?`),
    [MessageType.GroupMessage]: utils.makeURL(`${(api.zpwServiceMap?.group?.[0] || "https://group.zalo.me")}/api/group/undomsg?`),
  };
  /**
   * Undo a message | Hoàn tác tin nhắn
   *
   * @param message Message or GroupMessage instance that has quote to undo | Tin nhắn hoặc instance GroupMessage có quote để hoàn tác
   *
   * @throws {ZaloApiError}
   */
  return async function undo(message, threadId, type) {
    if (Array.isArray(message)) {
      return Promise.all(message.map((msg) => undo(msg, threadId, type)));
    }
    const data = message.data || message;
    const quote = data.quote || data;
    const params = {
      msgId: String(quote.globalMsgId || quote.msgId || ""),
      clientId: Date.now(),
      cliMsgIdUndo: String(quote.cliMsgId || ""),
    };
    const finalType = Number(type ?? message.type ?? MessageType.DirectMessage);
    const finalThreadId = threadId ?? message.threadId;

    if (finalType === MessageType.GroupMessage) {
      params["grid"] = finalThreadId;
      params["visibility"] = 0;
      params["imei"] = appContext.imei;
    } else params["toid"] = finalThreadId;
    const encryptedParams = utils.encodeAES(JSON.stringify(params));
    if (!encryptedParams) throw new ZaloApiError("Failed to encrypt message");
    const response = await utils.request(URLType[finalType], {
      method: "POST",
      body: new URLSearchParams({
        params: encryptedParams,
      }),
    });
    const result = await utils.resolve(response);
    if (result.error) {
      api.log.error(`[UNDO] Failed to undo message ${params.msgId}: ${result.error.message} (code: ${result.error.code})`);
    } else {
      api.log.info(`[UNDO] Successfully undone message ${params.msgId}`);
    }
    return result;
  };
});
