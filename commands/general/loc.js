import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import http from 'node:http';
import { URL, fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const CACHE_DIR = fileURLToPath(new URL('../../cache', import.meta.url));
if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

// Helper nạp thư viện Canvas an toàn
function getCanvasModule() {
  try {
    return require('canvas');
  } catch (_) {
    try {
      const p = fileURLToPath(new URL('../../node_modules/canvas', import.meta.url));
      return require(p);
    } catch {
      return null;
    }
  }
}

// Helper nạp thư viện QRCode an toàn
function getQrCodeModule() {
  try {
    return require('qrcode');
  } catch (_) {
    try {
      const p = fileURLToPath(new URL('../../node_modules/qrcode', import.meta.url));
      return require(p);
    } catch {
      return null;
    }
  }
}

// Danh bạ các thành phố & địa danh phổ biến (Instant cache không cần mạng)
const PRESET_LOCATIONS = {
  // Thành phố lớn Việt Nam
  'hanoi': { name: 'Thành phố Hà Nội', address: 'Thủ đô Hà Nội, Việt Nam', lat: 21.028511, lon: 105.854167 },
  'ha noi': { name: 'Thành phố Hà Nội', address: 'Thủ đô Hà Nội, Việt Nam', lat: 21.028511, lon: 105.854167 },
  'hn': { name: 'Thành phố Hà Nội', address: 'Thủ đô Hà Nội, Việt Nam', lat: 21.028511, lon: 105.854167 },
  'saigon': { name: 'Thành phố Hồ Chí Minh', address: 'TP. Hồ Chí Minh (Sài Gòn), Việt Nam', lat: 10.776889, lon: 106.700806 },
  'sai gon': { name: 'Thành phố Hồ Chí Minh', address: 'TP. Hồ Chí Minh (Sài Gòn), Việt Nam', lat: 10.776889, lon: 106.700806 },
  'tphcm': { name: 'Thành phố Hồ Chí Minh', address: 'TP. Hồ Chí Minh, Việt Nam', lat: 10.776889, lon: 106.700806 },
  'hcm': { name: 'Thành phố Hồ Chí Minh', address: 'TP. Hồ Chí Minh, Việt Nam', lat: 10.776889, lon: 106.700806 },
  'ho chi minh': { name: 'Thành phố Hồ Chí Minh', address: 'TP. Hồ Chí Minh, Việt Nam', lat: 10.776889, lon: 106.700806 },
  'danang': { name: 'Thành phố Đà Nẵng', address: 'TP. Đà Nẵng, Việt Nam', lat: 16.054407, lon: 108.202167 },
  'da nang': { name: 'Thành phố Đà Nẵng', address: 'TP. Đà Nẵng, Việt Nam', lat: 16.054407, lon: 108.202167 },
  'haiphong': { name: 'Thành phố Hải Phòng', address: 'TP. Hải Phòng, Việt Nam', lat: 20.844912, lon: 106.688084 },
  'hai phong': { name: 'Thành phố Hải Phòng', address: 'TP. Hải Phòng, Việt Nam', lat: 20.844912, lon: 106.688084 },
  'cantho': { name: 'Thành phố Cần Thơ', address: 'TP. Cần Thơ, Việt Nam', lat: 10.045162, lon: 105.746857 },
  'can tho': { name: 'Thành phố Cần Thơ', address: 'TP. Cần Thơ, Việt Nam', lat: 10.045162, lon: 105.746857 },
  'dalat': { name: 'Thành phố Đà Lạt', address: 'TP. Đà Lạt, Tỉnh Lâm Đồng, Việt Nam', lat: 11.940419, lon: 108.458313 },
  'da lat': { name: 'Thành phố Đà Lạt', address: 'TP. Đà Lạt, Tỉnh Lâm Đồng, Việt Nam', lat: 11.940419, lon: 108.458313 },
  'nhatrang': { name: 'Thành phố Nha Trang', address: 'TP. Nha Trang, Tỉnh Khánh Hòa, Việt Nam', lat: 12.238791, lon: 109.196749 },
  'nha trang': { name: 'Thành phố Nha Trang', address: 'TP. Nha Trang, Tỉnh Khánh Hòa, Việt Nam', lat: 12.238791, lon: 109.196749 },
  'vungtau': { name: 'Thành phố Vũng Tàu', address: 'TP. Vũng Tàu, Tỉnh Bà Rịa - Vũng Tàu, Việt Nam', lat: 10.345990, lon: 107.084260 },
  'vung tau': { name: 'Thành phố Vũng Tàu', address: 'TP. Vũng Tàu, Tỉnh Bà Rịa - Vũng Tàu, Việt Nam', lat: 10.345990, lon: 107.084260 },
  'hue': { name: 'Thành phố Huế', address: 'TP. Huế, Tỉnh Thừa Thiên Huế, Việt Nam', lat: 16.463713, lon: 107.590866 },
  'quynhon': { name: 'Thành phố Quy Nhơn', address: 'TP. Quy Nhơn, Tỉnh Bình Định, Việt Nam', lat: 13.782967, lon: 109.219663 },
  'quy nhon': { name: 'Thành phố Quy Nhơn', address: 'TP. Quy Nhơn, Tỉnh Bình Định, Việt Nam', lat: 13.782967, lon: 109.219663 },
  'halong': { name: 'Thành phố Hạ Long', address: 'TP. Hạ Long, Tỉnh Quảng Ninh, Việt Nam', lat: 20.950454, lon: 107.073364 },
  'ha long': { name: 'Thành phố Hạ Long', address: 'TP. Hạ Long, Tỉnh Quảng Ninh, Việt Nam', lat: 20.950454, lon: 107.073364 },
  'sapa': { name: 'Thị xã Sa Pa', address: 'Thị xã Sa Pa, Tỉnh Lào Cai, Việt Nam', lat: 22.336361, lon: 103.843781 },
  'sa pa': { name: 'Thị xã Sa Pa', address: 'Thị xã Sa Pa, Tỉnh Lào Cai, Việt Nam', lat: 22.336361, lon: 103.843781 },
  'phuquoc': { name: 'Thành phố Phú Quốc', address: 'Đảo Phú Quốc, Tỉnh Kiên Giang, Việt Nam', lat: 10.289879, lon: 103.984020 },
  'phu quoc': { name: 'Thành phố Phú Quốc', address: 'Đảo Phú Quốc, Tỉnh Kiên Giang, Việt Nam', lat: 10.289879, lon: 103.984020 },

  // Địa danh & Công trình nổi tiếng
  'hoankiem': { name: 'Hồ Hoàn Kiếm (Hồ Gươm)', address: 'Phường Hàng Trống, Quận Hoàn Kiếm, Hà Nội, Việt Nam', lat: 21.028667, lon: 105.852148 },
  'ho guom': { name: 'Hồ Hoàn Kiếm (Hồ Gươm)', address: 'Phường Hàng Trống, Quận Hoàn Kiếm, Hà Nội, Việt Nam', lat: 21.028667, lon: 105.852148 },
  'landmark81': { name: 'Tòa nhà Landmark 81', address: '720A Điện Biên Phủ, Phường 22, Quận Bình Thạnh, TP.HCM', lat: 10.795034, lon: 106.721863 },
  'landmark 81': { name: 'Tòa nhà Landmark 81', address: '720A Điện Biên Phủ, Phường 22, Quận Bình Thạnh, TP.HCM', lat: 10.795034, lon: 106.721863 },
  'benthanh': { name: 'Chợ Bến Thành', address: 'Đường Lê Lợi, Phường Bến Thành, Quận 1, TP.HCM', lat: 10.772545, lon: 106.698018 },
  'cho ben thanh': { name: 'Chợ Bến Thành', address: 'Đường Lê Lợi, Phường Bến Thành, Quận 1, TP.HCM', lat: 10.772545, lon: 106.698018 },
  'noibai': { name: 'Sân bay Quốc tế Nội Bài (HAN)', address: 'Xã Phú Minh, Huyện Sóc Sơn, Hà Nội, Việt Nam', lat: 21.218715, lon: 105.804169 },
  'san bay noi bai': { name: 'Sân bay Quốc tế Nội Bài (HAN)', address: 'Xã Phú Minh, Huyện Sóc Sơn, Hà Nội, Việt Nam', lat: 21.218715, lon: 105.804169 },
  'tansonnhat': { name: 'Sân bay Quốc tế Tân Sơn Nhất (SGN)', address: 'Đường Trường Sơn, Phường 2, Quận Tân Bình, TP.HCM', lat: 10.818463, lon: 106.658825 },
  'san bay tan son nhat': { name: 'Sân bay Quốc tế Tân Sơn Nhất (SGN)', address: 'Đường Trường Sơn, Phường 2, Quận Tân Bình, TP.HCM', lat: 10.818463, lon: 106.658825 },

  // Quốc tế
  'tokyo': { name: 'Tokyo', address: 'Tokyo, Nhật Bản (Japan)', lat: 35.6762, lon: 139.6503 },
  'paris': { name: 'Paris', address: 'Paris, Pháp (France)', lat: 48.8566, lon: 2.3522 },
  'newyork': { name: 'New York City', address: 'New York, Hoa Kỳ (United States)', lat: 40.7128, lon: -74.0060 },
  'new york': { name: 'New York City', address: 'New York, Hoa Kỳ (United States)', lat: 40.7128, lon: -74.0060 },
  'london': { name: 'London', address: 'London, Vương Quốc Anh (United Kingdom)', lat: 51.5074, lon: -0.1278 },
  'seoul': { name: 'Seoul', address: 'Seoul, Hàn Quốc (South Korea)', lat: 37.5665, lon: 126.9780 },
  'singapore': { name: 'Singapore', address: 'Singapore', lat: 1.3521, lon: 103.8198 },
  'bangkok': { name: 'Bangkok', address: 'Bangkok, Thái Lan (Thailand)', lat: 13.7563, lon: 100.5018 },
  'beijing': { name: 'Bắc Kinh (Beijing)', address: 'Bắc Kinh, Trung Quốc (China)', lat: 39.9042, lon: 116.4074 },
  'bac kinh': { name: 'Bắc Kinh (Beijing)', address: 'Bắc Kinh, Trung Quốc (China)', lat: 39.9042, lon: 116.4074 },
};

// Loại bỏ dấu tiếng Việt để tìm kiếm không dấu
function removeVietnameseTones(str) {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}

// Chuyển đổi tọa độ thập phân sang định dạng DMS (Độ Phút Giây)
function toDMS(deg, isLat) {
  const absolute = Math.abs(deg);
  const degrees = Math.floor(absolute);
  const minutesNotTruncated = (absolute - degrees) * 60;
  const minutes = Math.floor(minutesNotTruncated);
  const seconds = ((minutesNotTruncated - minutes) * 60).toFixed(1);
  const direction = isLat ? (deg >= 0 ? 'N' : 'S') : (deg >= 0 ? 'E' : 'W');
  return `${degrees}° ${minutes}' ${seconds}" ${direction}`;
}

// Hàm gửi HTTP GET an toàn với timeout
function fetchJson(urlStr, options = {}) {
  return new Promise((resolve, reject) => {
    try {
      const u = new URL(urlStr);
      const lib = u.protocol === 'https:' ? https : http;
      const req = lib.get(
        urlStr,
        {
          headers: {
            'User-Agent': 'ZaloBot-Location/1.0 (Contact: contact@zalobot.internal)',
            Accept: 'application/json',
            ...(options.headers || {}),
          },
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => { data += chunk; });
          res.on('end', () => {
            try {
              const parsed = JSON.parse(data);
              resolve(parsed);
            } catch (err) {
              reject(new Error('Dữ liệu JSON không hợp lệ'));
            }
          });
        }
      );
      req.on('error', reject);
      req.setTimeout(options.timeout || 7000, () => {
        req.destroy(new Error('Yêu cầu tìm kiếm bản đồ bị quá thời gian'));
      });
    } catch (e) {
      reject(e);
    }
  });
}

// Tìm kiếm vị trí qua Geocoding API (OpenStreetMap Nominatim & Photon Komoot)
async function searchGeocoding(query) {
  const cleanQ = query.trim();
  const lowerKey = cleanQ.toLowerCase();
  const noToneKey = removeVietnameseTones(cleanQ);

  // 1. Kiểm tra trực tiếp trong danh mục vị trí có sẵn (cả có dấu & không dấu)
  if (PRESET_LOCATIONS[lowerKey]) {
    return PRESET_LOCATIONS[lowerKey];
  }
  if (PRESET_LOCATIONS[noToneKey]) {
    return PRESET_LOCATIONS[noToneKey];
  }

  // Thử khớp một phần từ khóa preset
  for (const [k, val] of Object.entries(PRESET_LOCATIONS)) {
    if (noToneKey.includes(k) || k.includes(noToneKey)) {
      return val;
    }
  }

  // 2. Thử OpenStreetMap Nominatim API
  try {
    const nominatimUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(cleanQ)}&format=json&limit=1&addressdetails=1&accept-language=vi,en`;
    const res = await fetchJson(nominatimUrl, { timeout: 6000 });
    if (Array.isArray(res) && res.length > 0) {
      const item = res[0];
      const lat = parseFloat(item.lat);
      const lon = parseFloat(item.lon);
      if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
        const title = item.name || item.display_name?.split(',')?.[0]?.trim() || cleanQ;
        const address = item.display_name || cleanQ;
        return { name: title, address, lat, lon };
      }
    }
  } catch (_) {
    // Thử dịch vụ dự phòng Photon nếu Nominatim gặp lỗi
  }

  // 3. Fallback: Photon Geocoding API (nhanh & không bị rate-limit)
  try {
    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(cleanQ)}&limit=1&lang=en`;
    const pRes = await fetchJson(photonUrl, { timeout: 6000 });
    const feat = pRes?.features?.[0];
    if (feat && feat.geometry && Array.isArray(feat.geometry.coordinates)) {
      const [lon, lat] = feat.geometry.coordinates;
      const props = feat.properties || {};
      const parts = [props.name, props.district, props.city, props.state, props.country].filter(Boolean);
      const title = props.name || cleanQ;
      const address = parts.length > 0 ? parts.join(', ') : cleanQ;
      return { name: title, address, lat, lon };
    }
  } catch (_) {}

  return null;
}

// Tìm tên địa chỉ ngược lại từ tọa độ vĩ độ & kinh độ (Reverse Geocoding)
async function reverseGeocoding(lat, lon) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&accept-language=vi,en`;
    const res = await fetchJson(url, { timeout: 6000 });
    if (res && res.display_name) {
      const title = res.name || res.display_name.split(',')[0]?.trim() || `Tọa độ (${lat.toFixed(4)}, ${lon.toFixed(4)})`;
      return { name: title, address: res.display_name, lat, lon };
    }
  } catch (_) {}
  return {
    name: `Tọa độ GPS (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
    address: `Vĩ độ: ${lat.toFixed(6)}°, Kinh độ: ${lon.toFixed(6)}°`,
    lat,
    lon,
  };
}

// Vẽ thẻ định vị GPS công nghệ cao bằng Canvas (Có QR Code mở Maps)
async function createLocationCard({ name, address, lat, lon, googleMapsUrl }) {
  const Canvas = getCanvasModule();
  const QRCode = getQrCodeModule();
  if (!Canvas || !Canvas.createCanvas) return null;

  try {
    const { createCanvas, loadImage } = Canvas;
    const width = 850;
    const height = 480;
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext('2d');

    // 1. Nền Gradient không gian tối tân hiện đại
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#090d16');
    bgGrad.addColorStop(0.5, '#0f172a');
    bgGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Vẽ lưới tọa độ địa lý (Radar Grid & Compass Crosshair)
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;

    // Các đường lưới dọc & ngang
    for (let x = 40; x < width; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 40; y < height; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Vòng tròn radar phát sóng đồng tâm xung quanh điểm ghim
    const radarCenterX = 135;
    const radarCenterY = 240;
    const radii = [45, 80, 115, 145];
    radii.forEach((r, idx) => {
      ctx.beginPath();
      ctx.arc(radarCenterX, radarCenterY, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.18 - idx * 0.03})`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // Trục chữ thập radar
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(radarCenterX - 140, radarCenterY);
    ctx.lineTo(radarCenterX + 140, radarCenterY);
    ctx.moveTo(radarCenterX, radarCenterY - 140);
    ctx.lineTo(radarCenterX, radarCenterY + 140);
    ctx.stroke();

    // Điểm ghim trung tâm (Glow Pin & Target Marker)
    ctx.beginPath();
    ctx.arc(radarCenterX, radarCenterY, 26, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(radarCenterX, radarCenterY, 14, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Biểu tượng ghim vị trí lớn
    ctx.fillStyle = '#ffffff';
    ctx.font = '28px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('📍', radarCenterX, radarCenterY - 18);
    ctx.restore();

    // 3. Viền thẻ định vị phát sáng (Cyan - Emerald Glow Border)
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, width - 8, height - 8);

    // 4. Header Bar & Huy hiệu vệ tinh
    ctx.fillStyle = 'rgba(2, 132, 199, 0.2)';
    ctx.fillRect(25, 20, 310, 34);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    ctx.strokeRect(25, 20, 310, 34);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 14px Arial';
    ctx.textAlign = 'left';
    ctx.fillText('🛰️ ZALO GPS LOCATION • ĐỊNH VỊ VỆ TINH', 35, 42);

    // La bàn chỉ hướng (Compass Rose: N)
    ctx.fillStyle = '#f43f5e';
    ctx.font = 'bold 14px Arial';
    ctx.fillText('▲ N', width - 65, 42);

    // 5. Khối nội dung thông tin vị trí
    const infoX = 295;
    let currentY = 95;

    // Tên địa điểm
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 26px Arial';
    const displayTitle = name.length > 36 ? name.slice(0, 33) + '...' : name;
    ctx.fillText(displayTitle, infoX, currentY);

    // Địa chỉ chi tiết (hỗ trợ xuống dòng tự động nếu dài)
    currentY += 32;
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '16px Arial';
    const maxAddrWidth = 360;
    const words = address.split(' ');
    let line = '';
    let lineCount = 0;

    for (let n = 0; n < words.length; n++) {
      const testLine = line + words[n] + ' ';
      const metrics = ctx.measureText(testLine);
      if (metrics.width > maxAddrWidth && n > 0) {
        ctx.fillText(line.trim(), infoX, currentY);
        line = words[n] + ' ';
        currentY += 22;
        lineCount++;
        if (lineCount >= 2) {
          line += '...';
          break;
        }
      } else {
        line = testLine;
      }
    }
    if (line.trim()) {
      ctx.fillText(line.trim(), infoX, currentY);
      currentY += 22;
    }

    // Đường gạch ngăn cách công nghệ
    currentY += 10;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(infoX, currentY);
    ctx.lineTo(width - 30, currentY);
    ctx.stroke();

    // 6. Bảng thông số tọa độ kỹ thuật số (Tech Specs Box)
    currentY += 20;
    const specBoxHeight = 160;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.fillRect(infoX, currentY, 350, specBoxHeight);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.3)';
    ctx.strokeRect(infoX, currentY, 350, specBoxHeight);

    const latStr = (lat >= 0 ? '+' : '') + lat.toFixed(6) + '°';
    const lonStr = (lon >= 0 ? '+' : '') + lon.toFixed(6) + '°';
    const dmsLat = toDMS(lat, true);
    const dmsLon = toDMS(lon, false);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 13px Arial';
    ctx.fillText('HỆ TỌA ĐỘ WGS-84 (GPS STANDARD)', infoX + 16, currentY + 28);

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 15px Arial';
    ctx.fillText(`• Vĩ độ (Lat):`, infoX + 16, currentY + 60);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(latStr, infoX + 130, currentY + 60);

    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`• Kinh độ (Lon):`, infoX + 16, currentY + 90);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(lonStr, infoX + 130, currentY + 90);

    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`• Tọa độ DMS:`, infoX + 16, currentY + 120);
    ctx.fillStyle = '#34d399';
    ctx.font = '13px Arial';
    ctx.fillText(`${dmsLat}`, infoX + 130, currentY + 120);
    ctx.fillText(`${dmsLon}`, infoX + 130, currentY + 140);

    // 7. Nhúng mã QR Code quét trực tiếp bằng camera để mở Google Maps
    if (QRCode && QRCode.toBuffer) {
      try {
        const qrBuffer = await QRCode.toBuffer(googleMapsUrl, {
          width: 140,
          margin: 1,
          color: { dark: '#000000', light: '#ffffff' },
        });
        const qrImage = await loadImage(qrBuffer);

        const qrX = width - 165;
        const qrY = currentY + 2;

        // Khung trắng bao quanh QR
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(qrX - 4, qrY - 4, 148, 148);
        ctx.drawImage(qrImage, qrX, qrY, 140, 140);

        // Nhãn chú thích quét mã
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 11px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('QUÉT MÃ MỞ MAPS', qrX + 70, qrY + 160);
        ctx.textAlign = 'left';
      } catch (qrErr) {
        console.warn('[Loc] Lỗi tạo mã QR:', qrErr.message);
      }
    }

    // 8. Footer Watermark
    ctx.fillStyle = '#64748b';
    ctx.font = 'italic 13px Arial';
    ctx.fillText('Realtime Geo-Location Service • Bấm liên kết bản đồ hoặc quét QR để mở ứng dụng dẫn đường', 28, height - 16);

    // Lưu thẻ ảnh vào thư mục cache
    const cardFileName = `loc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.png`;
    const cardPath = path.join(CACHE_DIR, cardFileName);
    fs.writeFileSync(cardPath, canvas.toBuffer('image/png'));
    return cardPath;
  } catch (err) {
    console.error('[Loc] Lỗi tạo ảnh thẻ canvas:', err.message);
    return null;
  }
}

export default {
  name: 'loc',
  aliases: ['location', 'vitri', 'gps', 'map', 'bando', 'toado'],
  category: 'Chung',
  description: 'Tìm kiếm, xem bản đồ GPS & chia sẻ vị trí bất kỳ (kèm ảnh thẻ Canvas & QR chỉ đường Google Maps)',
  usage: '!loc [tên địa điểm / địa chỉ / vĩ độ, kinh độ]',
  cooldownMs: 2000,
  hasPermssion: 0,

  async execute({ api, reply, sendPhoto, event, args, targetId, isGroup }) {
    const rawQuery = args.join(' ').trim();

    // 1. Nếu không nhập gì -> Hiển thị hướng dẫn sử dụng và vị trí mẫu
    if (!rawQuery) {
      const guide =
        `📍 HƯỚNG DẪN DÙNG LỆNH !loc (VỊ TRÍ & BẢN ĐỒ)\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• !loc <địa điểm>: Tìm kiếm và gửi vị trí của địa điểm bất kỳ.\n` +
        `  Ví dụ: !loc Hà Nội\n` +
        `         !loc Hồ Hoàn Kiếm\n` +
        `         !loc Landmark 81\n` +
        `         !loc Chợ Bến Thành\n` +
        `         !loc Sân bay Nội Bài\n` +
        `• !loc <vĩ độ, kinh độ>: Chia sẻ vị trí theo tọa độ GPS chính xác.\n` +
        `  Ví dụ: !loc 21.0285, 105.8542\n` +
        `         !loc 10.7769 106.7009\n` +
        `• !loc <phím tắt nhanh>: Các vị trí phổ biến:\n` +
        `  hanoi, saigon, danang, cantho, dalat, nhatrang, vungtau, hue, sapa, phuquoc.\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `💡 Bot sẽ gửi kèm ảnh thẻ bản đồ GPS Canvas + mã QR quét nhanh + link Google Maps chỉ đường!`;
      await reply(guide);
      return;
    }

    await reply(`🔍 Đang xác định tọa độ và tạo thẻ vị trí cho "${rawQuery}"...`);

    let locData = null;

    // 2. Kiểm tra nếu người dùng nhập trực tiếp tọa độ (Latitude, Longitude)
    const coordRegex = /^(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)$/;
    const coordMatch = rawQuery.match(coordRegex);

    if (coordMatch) {
      const lat = parseFloat(coordMatch[1]);
      const lon = parseFloat(coordMatch[2]);

      if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        await reply(`❌ Tọa độ không hợp lệ! Vĩ độ phải nằm trong khoảng [-90, 90] và Kinh độ [-180, 180].`);
        return;
      }

      locData = await reverseGeocoding(lat, lon);
    } else {
      // 3. Tìm kiếm theo tên hoặc địa chỉ
      locData = await searchGeocoding(rawQuery);
    }

    if (!locData) {
      await reply(
        `❌ Không tìm thấy địa điểm nào khớp với: "${rawQuery}".\n` +
        `💡 Gợi ý: Hãy nhập rõ tên thành phố hoặc địa chỉ cụ thể hơn (Ví dụ: !loc Hồ Hoàn Kiếm, !loc Hà Nội, !loc Landmark 81).`
      );
      return;
    }

    const { name, address, lat, lon } = locData;
    const googleMapsUrl = `https://www.google.com/maps?q=${lat},${lon}`;
    const navigationUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;
    const appleMapsUrl = `https://maps.apple.com/?ll=${lat},${lon}&q=${encodeURIComponent(name)}`;
    const dmsLat = toDMS(lat, true);
    const dmsLon = toDMS(lon, false);

    // 4. Định dạng văn bản chi tiết & các liên kết chỉ đường
    let msg = `📍 [THÔNG TIN ĐỊA ĐIỂM & TỌA ĐỘ GPS]\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `🏷️ Địa điểm: ${name}\n`;
    msg += `📌 Địa chỉ: ${address}\n`;
    msg += `🌐 Vĩ độ (Lat): ${lat.toFixed(6)}°\n`;
    msg += `🌐 Kinh độ (Lon): ${lon.toFixed(6)}°\n`;
    msg += `🧭 Tọa độ DMS: ${dmsLat}, ${dmsLon}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `🗺️ Xem trên Google Maps:\n${googleMapsUrl}\n\n`;
    msg += `🚗 Dẫn đường nhanh (Turn-by-turn):\n${navigationUrl}\n\n`;
    msg += `🍎 Apple Maps (iPhone/iPad):\n${appleMapsUrl}\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `💡 Bấm vào liên kết Google Maps bên trên hoặc quét mã QR trên ảnh thẻ để mở bản đồ dẫn đường!`;

    // 5. Tạo ảnh thẻ GPS Canvas chất lượng cao
    let cardPath = null;
    try {
      cardPath = await createLocationCard({ name, address, lat, lon, googleMapsUrl });
    } catch (cardErr) {
      console.warn('[Loc] Không thể tạo ảnh thẻ canvas:', cardErr.message);
    }

    // 6. Gửi tới người dùng hoặc nhóm chat
    if (cardPath && fs.existsSync(cardPath) && typeof sendPhoto === 'function') {
      try {
        await sendPhoto(cardPath, { caption: msg });
        return;
      } catch (photoErr) {
        console.warn('[Loc] sendPhoto thất bại, chuyển sang gửi tin nhắn văn bản:', photoErr.message);
      } finally {
        const cleanupTimer = setTimeout(() => {
          try {
            if (cardPath && fs.existsSync(cardPath)) fs.unlinkSync(cardPath);
          } catch (_) {}
        }, 30000);
        if (cleanupTimer && typeof cleanupTimer.unref === 'function') {
          cleanupTimer.unref();
        }
      }
    }

    // Fallback: Gửi tin nhắn dạng text nếu không gửi được ảnh
    await reply(msg);
  },
};
