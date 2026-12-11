import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';

import {
  ITEMS_CATALOG,
  VEHICLES_CATALOG,
  JOBS_CATALOG,
  MISSIONS_CATALOG,
  RARITY_CONFIG,
  ENHANCE_TABLE,
  WORLD_ZONES,
  getShopCatalogList,
} from './catalog.js';
import {
  ensureCityDatabase,
  resolveToken,
  issuePlayerToken,
  hasPlayerPassword,
  authenticatePlayerPassword,
  getWorldStateMap,
  db,
} from './db.js';
import {
  registerCityHooks,
  isPlayerAdmin,
  getFullPlayerProfile,
  claimDailyReward,
  claimAfkReward,
  buyShopItem,
  equipInventoryItem,
  updatePlayerAppearance,
  enhanceInventoryItem,
  expandFarmPlots,
  plantCrop,
  waterFarmPlot,
  fertilizeFarmPlot,
  harvestFarmPlots,
  expandAnimalHabitat,
  buyAndRaiseAnimal,
  feedAnimals,
  applyGrowthElixir,
  collectAnimalProduce,
  sellOrKeepAnimal,
  visitAndInteractNeighbor,
  runAutoPvpDuel,
  placeWantedBounty,
  settleRealtimeDuel,
  getMarketListings,
  listItemOnMarket,
  buyMarketListing,
  cancelMarketListing,
  executeDirectP2PTrade,
  claimAllMail,
  getSeasonLeaderboard,
  checkAndAutoSettlePreviousSeasons,
  adminGetDashboard,
  adminPerformAction,
  bankAction,
  buyVehicle,
  selectGarageVehicle,
  consumeItemUse,
  selectAndRunJob,
  claimMissionReward,
  saveCharacterCreation,
} from './engine.js';

const PUBLIC_DIR = fileURLToPath(new URL('./public', import.meta.url));
const ASSETS_DIR = fileURLToPath(new URL('./assets', import.meta.url));
const BABYLON_PATH = fileURLToPath(new URL('../../node_modules/babylonjs/babylon.js', import.meta.url));
const BABYLON_LOADERS_PATH = fileURLToPath(new URL('../../node_modules/babylonjs-loaders/babylonjs.loaders.min.js', import.meta.url));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.svg': 'image/svg+xml',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Body quá lớn'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON không hợp lệ'));
      }
    });
    req.on('error', reject);
  });
}

class CityServerManager {
  constructor() {
    this.server = null;
    this.wss = null;
    this.port = 3080;
    this.botConfig = null;
    this.clients = new Map(); // userId -> state
    this.duels = new Map(); // duelId -> duelState
    this.trades = new Map(); // tradeId -> tradeState
    this.seasonTimer = null;
  }

  getBaseUrl() {
    const publicUrl = String(this.botConfig?.webGame?.publicUrl || '').trim().replace(/\/+$/, '');
    if (publicUrl) return publicUrl;
    return `http://localhost:${this.port}`;
  }

  buildPresenceObject(c) {
    return {
      userId: c.userId,
      name: c.name,
      level: c.level,
      title: c.title,
      isAdmin: c.isAdmin,
      godMode: c.godMode,
      groupOriginName: c.groupOriginName || '',
      wantedBounty: c.wantedBounty || 0,
      combatPower: c.combatPower || 0,
      x: c.x,
      y: c.y,
      z: c.z,
      ry: c.ry,
      anim: c.anim || 'idle',
      drivingVehicleId: c.drivingVehicleId || '',
      speaking: Boolean(c.speaking),
      equippedMap: c.equippedMap || {},
      skinConfig: c.skinConfig || {},
    };
  }

  broadcast(type, payload, excludeUserId = null) {
    const msg = JSON.stringify({ type, payload });
    for (const [uid, client] of this.clients.entries()) {
      if (excludeUserId && uid === excludeUserId) continue;
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(msg);
      }
    }
  }

  sendToUser(userId, type, payload) {
    const client = this.clients.get(String(userId));
    if (client && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(JSON.stringify({ type, payload }));
      return true;
    }
    return false;
  }

  async refreshPlayerPresence(userId) {
    const uid = String(userId);
    const client = this.clients.get(uid);
    if (!client) return;
    try {
      const prof = await getFullPlayerProfile(uid, this.botConfig);
      client.name = prof.name;
      client.level = prof.level;
      client.title = prof.title;
      client.isAdmin = prof.isAdmin;
      client.godMode = prof.godMode;
      client.wantedBounty = prof.wantedBounty;
      client.combatPower = prof.stats.combatPower;
      client.equippedMap = prof.stats.equippedMap;
      client.skinConfig = prof.skinConfig;
      this.broadcast('player_update', this.buildPresenceObject(client));
    } catch {}
  }

  async authenticateHttp(req, urlObj) {
    const authHeader = req.headers.authorization || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = bearer || urlObj.searchParams.get('token') || '';
    const tokenRow = await resolveToken(token);
    if (!tokenRow) return null;
    return tokenRow;
  }

  async handleApi(req, res, urlObj) {
    const pathname = urlObj.pathname;

    try {
      // === PUBLIC AUTH ENDPOINTS (YÊU CẦU MẬT KHẨU TRƯỚC KHI VÀO GAME) ===
      if (req.method === 'GET' && pathname === '/api/auth/check') {
        const uid = String(urlObj.searchParams.get('uid') || '').trim();
        if (!uid) return sendJson(res, 200, { ok: true, hasPassword: false });
        const hasPwd = await hasPlayerPassword(uid);
        const row = await db.get('SELECT name FROM city_players WHERE userId = ?;', [uid]);
        return sendJson(res, 200, { ok: true, hasPassword: hasPwd, name: row?.name || '' });
      }

      if (req.method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        const uid = String(body.userId || '').trim();
        const password = String(body.password || '');
        if (!uid || !password) {
          return sendJson(res, 400, { ok: false, error: 'Vui lòng nhập đầy đủ UID Zalo và Mật khẩu!' });
        }
        await authenticatePlayerPassword(uid, password);
        const token = await issuePlayerToken(uid, String(body.groupId || ''), '');
        return sendJson(res, 200, { ok: true, token, userId: uid });
      }

      const tokenRow = await this.authenticateHttp(req, urlObj);
      if (!tokenRow) {
        return sendJson(res, 401, { ok: false, error: 'Vui lòng đăng nhập bằng UID & Mật khẩu để vào Thành Phố!' });
      }

      const uid = String(tokenRow.userId);
      const isAdmin = isPlayerAdmin(uid, this.botConfig);
      const worldState = await getWorldStateMap();

      if (worldState.maintenance && !isAdmin && !pathname.startsWith('/api/admin')) {
        return sendJson(res, 503, { ok: false, error: 'Thành phố đang bảo trì nâng cấp. Vui lòng quay lại sau!' });
      }

      const body = req.method === 'POST' ? await readJsonBody(req) : {};

      if (req.method === 'GET' && pathname === '/api/bootstrap') {
        const profile = await getFullPlayerProfile(uid, this.botConfig, '', tokenRow.groupId, tokenRow.groupName);
        if (profile.banned && !isAdmin) {
          return sendJson(res, 403, { ok: false, error: `Tài khoản đang bị khóa: ${profile.banReason || 'Vi phạm quy định'}` });
        }
        return sendJson(res, 200, {
          ok: true,
          profile,
          catalog: getShopCatalogList(),
          vehicles: Object.values(VEHICLES_CATALOG),
          jobs: Object.values(JOBS_CATALOG),
          missions: MISSIONS_CATALOG,
          rarities: RARITY_CONFIG,
          enhanceTable: ENHANCE_TABLE,
          zones: WORLD_ZONES,
          onlineCount: this.clients.size,
          onlineUsers: Array.from(this.clients.values()).map((c) => this.buildPresenceObject(c)),
        });
      }

      if (req.method === 'GET' && pathname === '/api/market') {
        return sendJson(res, 200, { ok: true, listings: await getMarketListings() });
      }

      if (req.method === 'GET' && pathname === '/api/leaderboard') {
        const category = urlObj.searchParams.get('category') || 'pk';
        const period = urlObj.searchParams.get('period') || 'week';
        return sendJson(res, 200, { ok: true, data: await getSeasonLeaderboard(category, period) });
      }

      if (req.method === 'GET' && pathname.startsWith('/api/neighbor/')) {
        const targetId = pathname.split('/').pop();
        const target = await getFullPlayerProfile(targetId, this.botConfig);
        return sendJson(res, 200, {
          ok: true,
          neighbor: {
            userId: target.userId,
            name: target.name,
            level: target.level,
            title: target.title,
            guardActive: target.guardActive,
            farms: target.farms,
            animals: target.animals,
            stats: target.stats,
          },
        });
      }

      if (req.method === 'POST' && pathname === '/api/daily') {
        const result = await claimDailyReward(uid, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }

      if (req.method === 'POST' && pathname === '/api/afk') {
        const result = await claimAfkReward(uid, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }

      if (req.method === 'POST' && pathname === '/api/appearance') {
        const skinConfig = await updatePlayerAppearance(uid, body);
        await this.refreshPlayerPresence(uid);
        return sendJson(res, 200, { ok: true, skinConfig, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }

      if (req.method === 'POST' && pathname === '/api/shop/buy') {
        const result = await buyShopItem(uid, body.itemId, body.qty || 1, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }

      if (req.method === 'POST' && pathname === '/api/inventory/equip') {
        const result = await equipInventoryItem(uid, body.invId, this.botConfig);
        await this.refreshPlayerPresence(uid);
        return sendJson(res, 200, { ok: true, result, profile: result.profile });
      }

      if (req.method === 'POST' && pathname === '/api/forge/enhance') {
        const result = await enhanceInventoryItem(uid, body.invId, body, this.botConfig);
        await this.refreshPlayerPresence(uid);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }

      // Farm endpoints
      if (req.method === 'POST' && pathname === '/api/farm/expand') {
        const result = await expandFarmPlots(uid, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/farm/plant') {
        const result = await plantCrop(uid, body.plotIdx, body.seedId, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/farm/water') {
        const result = await waterFarmPlot(uid, body.plotIdx);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/farm/fertilize') {
        const result = await fertilizeFarmPlot(uid, body.plotIdx, body.fertilizerId, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/farm/harvest') {
        const result = await harvestFarmPlots(uid, body.plotIdx, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }

      // Animal 3-habitat endpoints
      if (req.method === 'POST' && pathname === '/api/animals/expand') {
        const result = await expandAnimalHabitat(uid, body.habitat, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/animals/buy') {
        const result = await buyAndRaiseAnimal(uid, body.animalId, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/animals/feed') {
        const result = await feedAnimals(uid, body.animalId || null, body.habitat || null, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/animals/elixir') {
        const result = await applyGrowthElixir(uid, body.animalRowId, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/animals/collect') {
        const result = await collectAnimalProduce(uid, body.animalRowId || null, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/animals/sell') {
        const result = await sellOrKeepAnimal(uid, body.animalRowId, body.mode || 'sell', this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }

      if (req.method === 'POST' && pathname === '/api/neighbor/interact') {
        const result = await visitAndInteractNeighbor(uid, body.targetId, body.mode, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }

      // Banking, Vehicles, Consumables, Jobs, Missions, Character Creation
      if (req.method === 'POST' && pathname === '/api/bank') {
        const result = await bankAction(uid, body.action, body.amount, body.targetUserId, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/vehicle/buy') {
        const result = await buyVehicle(uid, body.vehicleId, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/vehicle/select') {
        const result = await selectGarageVehicle(uid, body.vehicleId);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/consume') {
        const result = await consumeItemUse(uid, body.itemId, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/job') {
        const result = await selectAndRunJob(uid, body.jobId, body.mode || 'work', this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/mission/claim') {
        const result = await claimMissionReward(uid, body.missionId, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/character/create') {
        await saveCharacterCreation(uid, body);
        await this.refreshPlayerPresence(uid);
        return sendJson(res, 200, { ok: true, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }

      // PK & Bounty
      if (req.method === 'POST' && pathname === '/api/pk/auto') {
        const result = await runAutoPvpDuel(uid, body.targetId, body.betCoins || 0, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/pk/bounty') {
        const result = await placeWantedBounty(uid, body.targetId, body.amount, this.botConfig);
        await this.refreshPlayerPresence(body.targetId);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }

      // Market & Mail
      if (req.method === 'POST' && pathname === '/api/market/list') {
        const result = await listItemOnMarket(uid, body.invId, body.price, this.botConfig);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/market/buy') {
        const result = await buyMarketListing(uid, body.listingId, this.botConfig);
        await this.refreshPlayerPresence(uid);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/market/cancel') {
        const result = await cancelMarketListing(uid, body.listingId, false);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }
      if (req.method === 'POST' && pathname === '/api/mail/claim') {
        const result = await claimAllMail(uid);
        return sendJson(res, 200, { ok: true, result, profile: await getFullPlayerProfile(uid, this.botConfig) });
      }

      // Admin GM Endpoints
      if (pathname === '/api/admin/dashboard' && req.method === 'GET') {
        if (!isAdmin) return sendJson(res, 403, { ok: false, error: 'Không có quyền Admin GM!' });
        return sendJson(res, 200, { ok: true, dashboard: await adminGetDashboard() });
      }
      if (pathname === '/api/admin/action' && req.method === 'POST') {
        if (!isAdmin) return sendJson(res, 403, { ok: false, error: 'Không có quyền Admin GM!' });
        const result = await adminPerformAction(uid, body.action, body.payload || {}, this.botConfig);
        if (body.payload?.targetId) await this.refreshPlayerPresence(body.payload.targetId);
        await this.refreshPlayerPresence(uid);
        return sendJson(res, 200, { ok: true, result, dashboard: await adminGetDashboard() });
      }

      return sendJson(res, 404, { ok: false, error: 'API không tồn tại' });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || 'Lỗi xử lý yêu cầu' });
    }
  }

  serveFile(res, filePath) {
    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(filePath).pipe(res);
  }

  async handleWsMessage(client, raw) {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    const { type, payload = {} } = msg;
    const uid = client.userId;

    if (type === 'move') {
      client.x = Number(payload.x ?? client.x);
      client.y = Number(payload.y ?? client.y);
      client.z = Number(payload.z ?? client.z);
      client.ry = Number(payload.ry ?? client.ry);
      client.anim = String(payload.anim || 'idle').slice(0, 20);
      client.drivingVehicleId = String(payload.drivingVehicleId || '').slice(0, 32);
      this.broadcast('player_move', {
        userId: uid,
        x: client.x,
        y: client.y,
        z: client.z,
        ry: client.ry,
        anim: client.anim,
        drivingVehicleId: client.drivingVehicleId,
      }, uid);
      return;
    }

    if (type === 'chat') {
      const text = String(payload.text || '').trim().slice(0, 220);
      if (!text) return;
      const scope = payload.scope === 'near' ? 'near' : 'global';
      const packet = {
        userId: uid,
        name: client.name,
        title: client.title,
        isAdmin: client.isAdmin,
        groupOriginName: client.groupOriginName,
        text,
        scope,
        x: client.x,
        z: client.z,
        ts: Date.now(),
      };
      if (scope === 'near') {
        for (const [otherUid, other] of this.clients.entries()) {
          const dist = Math.hypot((other.x || 0) - (client.x || 0), (other.z || 0) - (client.z || 0));
          if (otherUid === uid || dist <= 24) {
            this.sendToUser(otherUid, 'world_chat', packet);
          }
        }
      } else {
        this.broadcast('world_chat', packet);
      }
      return;
    }

    if (type === 'emote') {
      const emote = String(payload.emote || 'wave').slice(0, 20);
      this.broadcast('player_emote', { userId: uid, emote, ts: Date.now() });
      return;
    }

    // WebRTC Proximity Voice Signaling & Voice State
    if (type === 'voice_state') {
      client.speaking = Boolean(payload.speaking);
      this.broadcast('voice_state', { userId: uid, speaking: client.speaking }, uid);
      return;
    }

    if (['rtc_offer', 'rtc_answer', 'rtc_ice'].includes(type) && payload.toUserId) {
      this.sendToUser(String(payload.toUserId), type, {
        fromUserId: uid,
        sdp: payload.sdp,
        candidate: payload.candidate,
      });
      return;
    }

    if (type === 'voice_clip' && payload.audioBase64) {
      // Fallback Push-to-Talk qua WebSocket cho mạng chặn WebRTC P2P
      const clip = String(payload.audioBase64).slice(0, 350_000);
      for (const [otherUid, other] of this.clients.entries()) {
        if (otherUid === uid) continue;
        const dist = Math.hypot((other.x || 0) - (client.x || 0), (other.z || 0) - (client.z || 0));
        if (dist <= 32) {
          this.sendToUser(otherUid, 'voice_clip', {
            fromUserId: uid,
            name: client.name,
            audioBase64: clip,
            mimeType: payload.mimeType || 'audio/webm',
            dist: Number(dist.toFixed(1)),
          });
        }
      }
      return;
    }

    // === LIVE 1v1 PK REAL-TIME ===
    if (type === 'duel_invite' && payload.targetId) {
      const tid = String(payload.targetId);
      if (tid === uid) return;
      const target = this.clients.get(tid);
      if (!target) {
        this.sendToUser(uid, 'world_toast', { message: 'Người chơi không còn online trên Web (dùng PK Thách Đấu tự động).', kind: 'warn' });
        return;
      }
      const betCoins = Math.max(0, Math.floor(Number(payload.betCoins) || 0));
      const duelId = `duel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      this.duels.set(duelId, {
        id: duelId,
        status: 'pending',
        betCoins,
        p1: { userId: uid, name: client.name },
        p2: { userId: tid, name: target.name },
      });
      this.sendToUser(tid, 'duel_invite', { duelId, fromUserId: uid, fromName: client.name, betCoins });
      this.sendToUser(uid, 'world_toast', { message: `⚔️ Đã gửi lời mời PK Real-time tới ${target.name}!`, kind: 'info' });
      return;
    }

    if (type === 'duel_accept' && payload.duelId) {
      const duel = this.duels.get(payload.duelId);
      if (!duel || duel.status !== 'pending' || duel.p2.userId !== uid) return;
      const prof1 = await getFullPlayerProfile(duel.p1.userId, this.botConfig);
      const prof2 = await getFullPlayerProfile(duel.p2.userId, this.botConfig);
      if (duel.betCoins > 0 && (prof1.coins < duel.betCoins || prof2.coins < duel.betCoins)) {
        this.duels.delete(duel.id);
        this.sendToUser(duel.p1.userId, 'world_toast', { message: 'Không đủ coins để mở kèo PK!', kind: 'warn' });
        this.sendToUser(duel.p2.userId, 'world_toast', { message: 'Không đủ coins để nhận kèo PK!', kind: 'warn' });
        return;
      }
      duel.status = 'active';
      duel.p1Stats = { ...prof1.stats, curHp: prof1.stats.hp, maxHp: prof1.stats.hp, cdSkill: 0, cdHeal: 0, guardUntil: 0, name: prof1.name };
      duel.p2Stats = { ...prof2.stats, curHp: prof2.stats.hp, maxHp: prof2.stats.hp, cdSkill: 0, cdHeal: 0, guardUntil: 0, name: prof2.name };
      this.sendToUser(duel.p1.userId, 'duel_start', duel);
      this.sendToUser(duel.p2.userId, 'duel_start', duel);
      return;
    }

    if (type === 'duel_decline' && payload.duelId) {
      const duel = this.duels.get(payload.duelId);
      if (!duel) return;
      this.duels.delete(duel.id);
      this.sendToUser(duel.p1.userId, 'world_toast', { message: `${duel.p2.name} đã từ chối lời mời PK.`, kind: 'warn' });
      return;
    }

    if (type === 'duel_action' && payload.duelId) {
      const duel = this.duels.get(payload.duelId);
      if (!duel || duel.status !== 'active') return;
      const isP1 = duel.p1.userId === uid;
      const isP2 = duel.p2.userId === uid;
      if (!isP1 && !isP2) return;

      const actor = isP1 ? duel.p1Stats : duel.p2Stats;
      const target = isP1 ? duel.p2Stats : duel.p1Stats;
      const targetUid = isP1 ? duel.p2.userId : duel.p1.userId;
      const now = Date.now();
      const move = payload.move || 'attack';

      let actionText = '';
      let damage = 0;
      let isCrit = false;

      if (move === 'heal') {
        if (now < actor.cdHeal) return;
        actor.cdHeal = now + 4500;
        const healAmt = Math.round(actor.maxHp * 0.22);
        actor.curHp = Math.min(actor.maxHp, actor.curHp + healAmt);
        actionText = `💚 ${actor.name} hồi +${healAmt} HP!`;
      } else {
        const isSkill = move === 'skill';
        if (isSkill) {
          if (now < actor.cdSkill) return;
          actor.cdSkill = now + 3200;
        }
        const mult = isSkill ? 1.75 : 1.0;
        damage = Math.max(10, Math.round(actor.atk * mult * (0.9 + Math.random() * 0.22) - target.def * 0.42));
        isCrit = Math.random() * 100 < actor.crit + (isSkill ? 12 : 0);
        if (isCrit) damage = Math.round(damage * 1.6);
        target.curHp = Math.max(0, target.curHp - damage);
        actionText = `⚔️ ${actor.name} ${isSkill ? 'tung TUYỆT CHIÊU' : 'tấn công'} gây ${damage}${isCrit ? ' CHÍ MẠNG!' : ''} sát thương!`;
      }

      // Broadcast 3D slash effect
      this.broadcast('player_action_fx', { userId: uid, targetId: targetUid, fx: move, damage, isCrit });

      if (target.curHp <= 0) {
        duel.status = 'ended';
        const winnerUid = uid;
        const loserUid = targetUid;
        const res = await settleRealtimeDuel(winnerUid, loserUid, duel.betCoins);
        const endData = {
          duelId: duel.id,
          winnerId: winnerUid,
          winnerName: actor.name,
          loserId: loserUid,
          loserName: target.name,
          ...res,
        };
        this.sendToUser(duel.p1.userId, 'duel_end', endData);
        this.sendToUser(duel.p2.userId, 'duel_end', endData);
        this.broadcast('world_toast', {
          message: `🏆 [PK LIVE] ${actor.name} đã hạ gục ${target.name} trên Lôi Đài 3D!`,
          kind: 'pk',
        });
        this.duels.delete(duel.id);
      } else {
        const updatePayload = {
          duelId: duel.id,
          p1Hp: duel.p1Stats.curHp,
          p1MaxHp: duel.p1Stats.maxHp,
          p2Hp: duel.p2Stats.curHp,
          p2MaxHp: duel.p2Stats.maxHp,
          actionText,
          actorId: uid,
          damage,
          isCrit,
        };
        this.sendToUser(duel.p1.userId, 'duel_update', updatePayload);
        this.sendToUser(duel.p2.userId, 'duel_update', updatePayload);
      }
      return;
    }

    // === LIVE 2-STEP P2P TRADE ===
    if (type === 'trade_invite' && payload.targetId) {
      const tid = String(payload.targetId);
      if (tid === uid) return;
      const target = this.clients.get(tid);
      if (!target) {
        this.sendToUser(uid, 'world_toast', { message: 'Người chơi không online để giao dịch trực tiếp.', kind: 'warn' });
        return;
      }
      const tradeId = `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      this.trades.set(tradeId, {
        id: tradeId,
        status: 'pending',
        a: { userId: uid, name: client.name, coins: 0, invIds: [], itemsInfo: [], locked: false, confirmed: false },
        b: { userId: tid, name: target.name, coins: 0, invIds: [], itemsInfo: [], locked: false, confirmed: false },
      });
      this.sendToUser(tid, 'trade_invite', { tradeId, fromUserId: uid, fromName: client.name });
      this.sendToUser(uid, 'world_toast', { message: `🤝 Đã gửi lời mời Giao dịch tới ${target.name}.`, kind: 'info' });
      return;
    }

    if (type === 'trade_accept' && payload.tradeId) {
      const tr = this.trades.get(payload.tradeId);
      if (!tr || tr.status !== 'pending' || tr.b.userId !== uid) return;
      tr.status = 'open';
      this.sendToUser(tr.a.userId, 'trade_state', tr);
      this.sendToUser(tr.b.userId, 'trade_state', tr);
      return;
    }

    if (type === 'trade_cancel' && payload.tradeId) {
      const tr = this.trades.get(payload.tradeId);
      if (!tr) return;
      this.trades.delete(tr.id);
      this.sendToUser(tr.a.userId, 'trade_closed', { reason: `${client.name} đã hủy giao dịch.` });
      this.sendToUser(tr.b.userId, 'trade_closed', { reason: `${client.name} đã hủy giao dịch.` });
      return;
    }

    if (type === 'trade_update' && payload.tradeId) {
      const tr = this.trades.get(payload.tradeId);
      if (!tr || tr.status !== 'open') return;
      const side = tr.a.userId === uid ? tr.a : tr.b.userId === uid ? tr.b : null;
      if (!side) return;

      side.coins = Math.max(0, Math.floor(Number(payload.coins) || 0));
      const rawInvIds = Array.isArray(payload.invIds) ? payload.invIds.map(Number) : [];
      const invRows = [];
      for (const id of rawInvIds.slice(0, 8)) {
        const r = await db.get(`SELECT id, itemId, enhanceLevel, rarity, mutated FROM city_inventory WHERE id = ? AND userId = ? AND equippedSlot = '';`, [id, uid]);
        if (r) {
          const def = ITEMS_CATALOG[r.itemId];
          invRows.push({ ...r, name: def?.name || r.itemId });
        }
      }
      side.invIds = invRows.map((x) => x.id);
      side.itemsInfo = invRows;

      // Sửa đồ => tự mở khóa cả 2 bên chống scam!
      tr.a.locked = false;
      tr.b.locked = false;
      tr.a.confirmed = false;
      tr.b.confirmed = false;
      this.sendToUser(tr.a.userId, 'trade_state', tr);
      this.sendToUser(tr.b.userId, 'trade_state', tr);
      return;
    }

    if (type === 'trade_lock' && payload.tradeId) {
      const tr = this.trades.get(payload.tradeId);
      if (!tr || tr.status !== 'open') return;
      const side = tr.a.userId === uid ? tr.a : tr.b.userId === uid ? tr.b : null;
      if (!side) return;
      side.locked = true;
      this.sendToUser(tr.a.userId, 'trade_state', tr);
      this.sendToUser(tr.b.userId, 'trade_state', tr);
      return;
    }

    if (type === 'trade_confirm' && payload.tradeId) {
      const tr = this.trades.get(payload.tradeId);
      if (!tr || tr.status !== 'open') return;
      if (!tr.a.locked || !tr.b.locked) return;
      const side = tr.a.userId === uid ? tr.a : tr.b.userId === uid ? tr.b : null;
      if (!side) return;
      side.confirmed = true;

      if (tr.a.confirmed && tr.b.confirmed) {
        try {
          await executeDirectP2PTrade(tr.a, tr.b);
          this.trades.delete(tr.id);
          this.sendToUser(tr.a.userId, 'trade_done', { message: '✅ Giao dịch hoàn tất thành công!' });
          this.sendToUser(tr.b.userId, 'trade_done', { message: '✅ Giao dịch hoàn tất thành công!' });
        } catch (err) {
          tr.a.confirmed = false;
          tr.b.confirmed = false;
          this.sendToUser(tr.a.userId, 'trade_closed', { reason: `❌ Giao dịch thất bại: ${err.message}` });
          this.sendToUser(tr.b.userId, 'trade_closed', { reason: `❌ Giao dịch thất bại: ${err.message}` });
          this.trades.delete(tr.id);
        }
      } else {
        this.sendToUser(tr.a.userId, 'trade_state', tr);
        this.sendToUser(tr.b.userId, 'trade_state', tr);
      }
    }
  }

  async start({ botConfig, onNotifyUser, onNotifyGroups }) {
    this.botConfig = botConfig;
    this.port = Number(botConfig?.webGame?.port || 3080);

    await ensureCityDatabase();

    registerCityHooks({
      onBroadcast: (eventType, payload) => this.broadcast(eventType, payload),
      onNotifyUser,
      onNotifyGroups,
    });

    if (this.server) return this.getBaseUrl();

    this.server = http.createServer(async (req, res) => {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = urlObj.pathname;

      if (pathname.startsWith('/api/')) {
        return this.handleApi(req, res, urlObj);
      }

      if (pathname === '/vendor/babylon.js') {
        return this.serveFile(res, BABYLON_PATH);
      }
      if (pathname === '/vendor/babylonjs.loaders.min.js') {
        return this.serveFile(res, BABYLON_LOADERS_PATH);
      }

      if (pathname === '/' || pathname === '/index.html') {
        return this.serveFile(res, path.join(PUBLIC_DIR, 'index.html'));
      }

      if (pathname.startsWith('/public/')) {
        const rel = pathname.slice('/public/'.length).replace(/\.\./g, '');
        return this.serveFile(res, path.join(PUBLIC_DIR, rel));
      }

      if (pathname.startsWith('/assets/')) {
        const rel = pathname.slice('/assets/'.length).replace(/\.\./g, '');
        return this.serveFile(res, path.join(ASSETS_DIR, rel));
      }

      res.writeHead(404);
      res.end('Not found');
    });

    this.wss = new WebSocketServer({ noServer: true });

    this.server.on('upgrade', async (req, socket, head) => {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (urlObj.pathname !== '/ws') {
        socket.destroy();
        return;
      }

      const token = urlObj.searchParams.get('token') || '';
      const tokenRow = await resolveToken(token);
      if (!tokenRow) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      this.wss.handleUpgrade(req, socket, head, async (ws) => {
        const uid = String(tokenRow.userId);
        const prof = await getFullPlayerProfile(uid, this.botConfig, '', tokenRow.groupId, tokenRow.groupName);

        // Ngắt kết nối cũ nếu mở nhiều tab
        const prev = this.clients.get(uid);
        if (prev && prev.ws && prev.ws.readyState === WebSocket.OPEN) {
          prev.ws.close(4000, 'Logged in elsewhere');
        }

        const client = {
          ws,
          userId: uid,
          name: prof.name,
          level: prof.level,
          title: prof.title,
          isAdmin: prof.isAdmin,
          godMode: prof.godMode,
          groupOriginName: prof.groupOriginName,
          wantedBounty: prof.wantedBounty,
          combatPower: prof.stats.combatPower,
          x: prof.position.x,
          y: prof.position.y,
          z: prof.position.z,
          ry: 0,
          anim: 'idle',
          speaking: false,
          equippedMap: prof.stats.equippedMap,
          skinConfig: prof.skinConfig,
        };
        this.clients.set(uid, client);

        ws.send(JSON.stringify({
          type: 'presence_snapshot',
          payload: {
            onlineCount: this.clients.size,
            players: Array.from(this.clients.values()).map((c) => this.buildPresenceObject(c)),
          },
        }));

        this.broadcast('player_join', {
          onlineCount: this.clients.size,
          player: this.buildPresenceObject(client),
        }, uid);

        ws.on('message', (data) => this.handleWsMessage(client, data));

        ws.on('close', async () => {
          const cur = this.clients.get(uid);
          if (cur && cur.ws === ws) {
            // Lưu vị trí cuối cùng
            try {
              await db.run(
                `UPDATE city_players SET posX = ?, posY = ?, posZ = ?, updatedAt = ? WHERE userId = ?;`,
                [cur.x, cur.y, cur.z, Date.now(), uid]
              );
            } catch {}
            this.clients.delete(uid);
            this.broadcast('player_leave', { userId: uid, onlineCount: this.clients.size });
          }
        });
      });
    });

    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(this.port, () => resolve());
    });

    if (this.seasonTimer) clearInterval(this.seasonTimer);
    this.seasonTimer = setInterval(() => {
      checkAndAutoSettlePreviousSeasons().catch(() => {});
    }, 60_000);
    checkAndAutoSettlePreviousSeasons().catch(() => {});

    return this.getBaseUrl();
  }

  async stop() {
    if (this.seasonTimer) {
      clearInterval(this.seasonTimer);
      this.seasonTimer = null;
    }
    if (this.wss) {
      for (const c of this.clients.values()) {
        try { c.ws.close(); } catch {}
      }
      this.clients.clear();
      this.wss.close();
      this.wss = null;
    }
    if (this.server) {
      this.server.closeAllConnections?.();
      await new Promise((resolve) => this.server.close(() => resolve()));
      this.server = null;
    }
  }
}

export const cityServer = new CityServerManager();
