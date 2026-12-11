import { CookieJar } from "tough-cookie";
import QRCode from "qrcode";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import cryptojs from "crypto-js";
import axios from "axios";
import { wrapper } from "axios-cookiejar-support";
import jsqr from "jsqr";
import sharp from "sharp";
import { logger } from "../utils.js";

export function loginQRFactory(zaloInstance, appContext) {
    return async function loginQR(options = {}) {
        const log = logger(appContext, true);
        const userAgent = options.userAgent || appContext.userAgent || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";
        const imei = options.imei || appContext.imei || (crypto.randomUUID() + "-" + cryptojs.MD5(userAgent).toString());

        log.info("Đang khởi tạo phiên đăng nhập QR...");

        const jar = new CookieJar();
        const client = wrapper(axios.create({
            jar,
            withCredentials: true,
            headers: {
                "User-Agent": userAgent,
                "Accept": "application/json, text/plain, */*",
                "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8",
            }
        }));

        const loadLoginPage = async () => {
            const res = await client.get("https://id.zalo.me/account?continue=https%3A%2F%2Fchat.zalo.me%2F", {
                headers: {
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
                }
            });
            const html = res.data;
            const regex = /https:\/\/stc-zlogin\.zdn\.vn\/main-([\d.]+)\.js/;
            const match = html.match(regex);
            return match ? match[1] : null;
        };

        let qrPath = null;
        let controller = new AbortController();
        let timeout = null;

        try {
            const version = await loadLoginPage();
            if (!version) throw new Error("Không thể lấy Zalo Login Version");

            await client.post("https://id.zalo.me/account/logininfo", new URLSearchParams({
                continue: "https://zalo.me/pc",
                v: version
            }), {
                headers: { "Referer": "https://id.zalo.me/account?continue=https%3A%2F%2Fzalo.me%2Fpc" }
            });

            await client.post("https://id.zalo.me/account/verify-client", new URLSearchParams({
                type: "device",
                continue: "https://zalo.me/pc",
                v: version
            }), {
                headers: { "Referer": "https://id.zalo.me/account?continue=https%3A%2F%2Fzalo.me%2Fpc" }
            });

            const qrGenRes = await client.post("https://id.zalo.me/account/authen/qr/generate", new URLSearchParams({
                continue: "https://zalo.me/pc",
                v: version
            }), {
                headers: { "Referer": "https://id.zalo.me/account?continue=https%3A%2F%2Fzalo.me%2Fpc" }
            });

            if (!qrGenRes.data || !qrGenRes.data.data) {
                throw new Error("Không thể khởi tạo QR Code: " + JSON.stringify(qrGenRes.data));
            }

            const { code, image } = qrGenRes.data.data;
            qrPath = path.resolve("qr.png");

            let qrLink = "";
            if (image) {
                const imageData = image.replace(/^data:image\/png;base64,/, "");
                fs.writeFileSync(qrPath, imageData, "base64");
                try {
                    const buffer = Buffer.from(imageData, "base64");
                    const { data: rawData, info } = await sharp(buffer)
                        .ensureAlpha()
                        .raw()
                        .toBuffer({ resolveWithObject: true });
                    const qr = jsqr(new Uint8ClampedArray(rawData), info.width, info.height);
                    if (qr) qrLink = qr.data;
                } catch (err) {
                    // Fallback to empty
                }
            } else {
                throw new Error("Zalo không trả về ảnh QR hợp lệ.");
            }

            log.info(`✦ Mã QR đã được tạo tại: ${qrPath}`);
            if (qrLink) {
                log.info(`✦ Link quét QR (Click/Copy): ${qrLink}`);
                try {
                    const qrTerminal = await QRCode.toString(qrLink, { type: "terminal", small: true });
                    console.log(qrTerminal);
                } catch (err) {
                    // Fail silently
                }
            } else {
                log.info(`✦ Token quét QR: ${code}`);
            }
            log.info("✦ Vui lòng quét mã bằng ứng dụng Zalo trên điện thoại.");

            timeout = setTimeout(() => controller.abort(), 120000);

            const waitingScan = async () => {
                const res = await client.post("https://id.zalo.me/account/authen/qr/waiting-scan", new URLSearchParams({
                    code,
                    continue: "https://chat.zalo.me/",
                    v: version
                }), {
                    signal: controller.signal,
                    headers: { "Referer": "https://id.zalo.me/account?continue=https%3A%2F%2Fchat.zalo.me%2F" }
                });
                if (res.data.error_code === 8) return waitingScan();
                return res.data;
            };

            const waitingConfirm = async () => {
                const res = await client.post("https://id.zalo.me/account/authen/qr/waiting-confirm", new URLSearchParams({
                    code,
                    gToken: "",
                    gAction: "CONFIRM_QR",
                    continue: "https://chat.zalo.me/",
                    v: version
                }), {
                    signal: controller.signal,
                    headers: { "Referer": "https://id.zalo.me/account?continue=https%3A%2F%2Fchat.zalo.me%2F" }
                });
                if (res.data.error_code === 8) return waitingConfirm();
                return res.data;
            };

            log.info("⏳ Đang chờ quét mã...");
            const scanResult = await waitingScan();
            if (!scanResult || !scanResult.data) throw new Error("Quét mã thất bại.");

            log.info(`⏳ Đã quét bởi ${scanResult.data.display_name}! Vui lòng nhấn 'Xác nhận' trên điện thoại.`);
            const confirmResult = await waitingConfirm();
            if (!confirmResult || confirmResult.error_code !== 0) throw new Error("Xác nhận thất bại.");

            log.success("✅ Xác nhận thành công! Đang thiết lập phiên...");

            // Following redirects is crucial for setting cookies on chat.zalo.me
            await client.get("https://id.zalo.me/account/checksession?continue=https%3A%2F%2Fchat.zalo.me%2Findex.html", {
                maxRedirects: 5,
                headers: { "Referer": "https://id.zalo.me/account?continue=https%3A%2F%2Fchat.zalo.me%2F" }
            });

            await client.get("https://chat.zalo.me/");

            clearTimeout(timeout);

            // Get cookies for chat.zalo.me
            const chatCookies = await jar.getCookies("https://chat.zalo.me");
            const wpaCookies = await jar.getCookies("https://wpa.chat.zalo.me");
            const idCookies = await jar.getCookies("https://id.zalo.me");

            const allRelevantCookies = [...chatCookies, ...wpaCookies, ...idCookies];
            // Deduplicate by key
            const uniqueCookies = [];
            const seen = new Set();
            for (const c of allRelevantCookies) {
                if (!seen.has(c.key)) {
                    uniqueCookies.push(c);
                    seen.add(c.key);
                }
            }

            const cookieString = uniqueCookies.map(c => `${c.key}=${c.value}`).join("; ");

            appContext.cookie = cookieString;
            zaloInstance.appContext.cookie = cookieString;
            zaloInstance.appContext.userAgent = userAgent;
            zaloInstance.appContext.imei = imei;
            appContext.imei = imei;

            log.success("Đăng nhập hoàn tất!");
            await new Promise(r => setTimeout(r, 2000));

            return await zaloInstance.login();
        } catch (error) {
            if (timeout) clearTimeout(timeout);
            if (axios.isCancel(error) || error.name === 'AbortError') throw new Error("Hết hạn quét mã QR.");
            throw error;
        } finally {
            if (qrPath && fs.existsSync(qrPath)) fs.unlinkSync(qrPath);
        }
    };
}
