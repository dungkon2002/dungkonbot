import { ZaloApiError } from "../index.js";
import { apiFactory } from "../utils.js";

export const upgradeGroupToCommunityFactory = apiFactory()((api, appContext, utils) => {
  const serviceURL = `${(api.zpwServiceMap?.group?.[0] || "https://group.zalo.me")}/api/group/upgrade/community`;

  return async function upgradeGroupToCommunity(groupId) {
    if (!groupId) throw new ZaloApiError("Missing groupId");
    groupId = groupId.toString().replace("g", "");

    const params = {
      grId: groupId,
      language: "vi",
      imei: appContext.imei
    };

    const encryptedParams = utils.encodeAES(JSON.stringify(params));
    if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

    // Thực hiện trực tiếp yêu cầu POST để nâng cấp nhóm lên cộng đồng
    const finalURL = utils.makeURL(serviceURL);

    try {
      const response = await utils.request(finalURL, {
        method: "POST",
        body: new URLSearchParams({ params: encryptedParams })
      });
      return await utils.resolve(response);
    } catch (e) {
      utils.logger.warn(`[upgradeGroupToCommunity] Primary POST failed (${e.message}), trying fallback...`);
      
      try {
        // Một số tài khoản/phiên bản Zalo yêu cầu zpw_type: 24 cho POST nâng cấp
        const fallbackURL = utils.makeURL(serviceURL, { 
          zpw_ver: appContext.options.apiVersion, 
          zpw_type: 24 
        }, false);
        
        const response = await utils.request(fallbackURL, {
          method: "POST",
          body: new URLSearchParams({ params: encryptedParams })
        });
        return await utils.resolve(response);
      } catch (fallbackError) {
        if (fallbackError.code === 271 || fallbackError.message?.includes("271")) {
          throw new ZaloApiError("Nhóm không đủ điều kiện nâng cấp lên cộng đồng (Mã lỗi 271).", 271);
        }
        throw fallbackError;
      }
    }
  };
});
