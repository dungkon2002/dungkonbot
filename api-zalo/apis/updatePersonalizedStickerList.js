import { ZaloApiError } from "../index.js";
import { apiFactory } from "../utils.js";

export const updatePersonalizedStickerListFactory = apiFactory()((api, appContext, utils) => {
  const serviceURL = `${api.zpwServiceMap.sticker}/api/message/sticker/personalized/update`;
  /**
   * Update stickers personal | Cập nhật stickers cá nhân
   *
   * @param cateId ID Add Sticker Category
   * @param version Version to update
   *
   * @throws ZaloApiError
   */
  return async function updatePersonalizedStickerList(cateIds, version) {
    if (!cateIds) cateIds = [];
    
    // Nếu version không được truyền hoặc bằng 0, tự động lấy version và danh sách hiện tại
    if (version === undefined || version === null || version === 0) {
      try {
        const personal = await api.getStickersPersonal();
        if (personal) {
          version = personal.version || 0;
          if (personal.sticker_cates && Array.isArray(personal.sticker_cates)) {
            const existingCates = personal.sticker_cates.filter(id => id !== 0);
            // Gộp danh sách và loại bỏ trùng lặp
            const merged = Array.from(new Set([...existingCates, ...cateIds]));
            cateIds = merged.length > 0 ? merged : [0];
          }
        }
      } catch (err) {
        utils.logger.warn(`[updatePersonalizedStickerList] Failed to get latest version/cates: ${err.message}`);
        version = 0;
      }
    }

    const params = {
      version: version,
      sticker_cates: cateIds,
      imei: appContext.imei,
    };
    const encryptedParams = utils.encodeAES(JSON.stringify(params));
    if (!encryptedParams) throw new ZaloApiError("Failed to encrypt message");
    
    const finalURL = utils.makeURL(serviceURL);
    const response = await utils.request(finalURL, {
      method: "POST",
      body: new URLSearchParams({
        params: encryptedParams,
      }),
    });

    return await utils.resolve(response);
  };
});
