import {
  createBabylonEngine,
  buildRealisticUrbanCity,
  createHumanCharacterRig,
  createVehicleModel,
  createBabylonAnimalMesh,
  createBabylonCropMesh,
  makeSpriteLabel,
} from '/public/babylonWorld.js';
import { cityAudio } from '/public/audio.js';
import { ProximityVoiceManager } from '/public/voice.js';

const urlParams = new URLSearchParams(window.location.search);
const prefillUid = urlParams.get('uid') || localStorage.getItem('city_last_uid') || '';
let SESSION_TOKEN = sessionStorage.getItem('city_session_token') || '';

// === DEFAULT & PERSISTENT GAME SETTINGS ===
const DEFAULT_SETTINGS = {
  masterVolume: 0.55,
  sfxVolume: 0.8,
  musicEnabled: false,
  vehicleSfxEnabled: true,
  micMode: 'push_to_talk', // 'push_to_talk' | 'always_on' | 'muted'
  useWebGPU: false,
  shadowsEnabled: true,
  weatherMode: 'auto', // 'auto' | 'clear' | 'rain' | 'night'
  cameraSensitivity: 0.0055,
  fovDeg: 62,
  keys: {
    forward: 'w',
    backward: 's',
    left: 'a',
    right: 'd',
    sprint: 'shift',
    jump: ' ',
    vehicle: 'e',
    attack: 'f',
    camera: 'c',
    ptt: 'v',
    phone: 'p',
    interact: 'g',
    quick1: '1',
    quick2: '2',
    bag: 'b',
    map: 'm',
    top: 'l',
    gm: 'k',
  },
};

function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem('city_settings_v2') || '{}');
    return {
      ...DEFAULT_SETTINGS,
      ...raw,
      keys: { ...DEFAULT_SETTINGS.keys, ...(raw.keys || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

let settings = loadSettings();
function saveSettings() {
  localStorage.setItem('city_settings_v2', JSON.stringify(settings));
  cityAudio.applySettings({
    masterVolume: settings.masterVolume,
    sfxVolume: settings.sfxVolume,
    vehicleSfxEnabled: settings.vehicleSfxEnabled,
    muted: false,
  });
  cityAudio.setMusicEnabled(settings.musicEnabled);
  if (sceneRef?.camera) sceneRef.camera.fov = (settings.fovDeg * Math.PI) / 180;
}

// === GLOBAL STATE ===
const state = {
  profile: null,
  catalog: [],
  vehicles: [],
  jobs: [],
  missions: [],
  zones: {},
  onlineUsers: new Map(),
  remoteRigs: new Map(), // userId -> { rig, vehMesh, targetPos, targetRy, anim, drivingVehicleId }
  selfRig: null,
  selfVehicleMesh: null,
  driving: false,
  vehSpeed: 0,
  vehSteer: 0,
  selfPos: { x: 0, y: 0, z: 12, ry: 0, vy: 0, onGround: true },
  camMode: 'third', // 'third' | 'first'
  camYaw: Math.PI,
  camPitch: 0.32,
  camDist: 8.5,
  waypoint: null, // { x, z, label }
  ws: null,
  activeDuel: null,
  activeTrade: null,
  animatedAnimals: [],
};

let sceneRef = null;
const canvas = document.getElementById('game-canvas');
const minimap = document.getElementById('minimap');
const mmCtx = minimap.getContext('2d');
const modalBackdrop = document.getElementById('modal-backdrop');
const panelTitle = document.getElementById('panel-title');
const panelBody = document.getElementById('panel-body');

// Chặn triệt để context menu chuột trái/phải trên canvas (fix lỗi "Lưu hình ảnh thành...")
['contextmenu', 'selectstart', 'dragstart'].forEach((evName) => {
  canvas.addEventListener(evName, (e) => {
    e.preventDefault();
    e.stopPropagation();
    return false;
  });
});

function notify(message, kind = 'info') {
  const feed = document.getElementById('notify-feed');
  const el = document.createElement('div');
  el.className = `notify-item ${kind}`;
  el.textContent = message;
  feed.prepend(el);
  while (feed.children.length > 5) feed.lastChild.remove();
  setTimeout(() => el.remove(), 4800);
}

async function api(url, method = 'GET', body = null) {
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${SESSION_TOKEN}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  if (res.status === 401) {
    sessionStorage.removeItem('city_session_token');
    SESSION_TOKEN = '';
    document.getElementById('login-overlay').style.display = 'flex';
    throw new Error(data.error || 'Vui lòng đăng nhập lại');
  }
  if (!data.ok) throw new Error(data.error || 'Lỗi máy chủ');
  if (data.profile) {
    state.profile = data.profile;
    updateHud();
    rebuildSelfRig();
    rebuildWorldEntities();
  }
  return data;
}

function sendWs(type, payload = {}) {
  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify({ type, payload }));
  }
}

const voiceMgr = new ProximityVoiceManager({
  sendWs,
  onStatus: (txt) => {
    document.getElementById('voice-status').textContent = txt;
  },
});

async function applyMicModeUI() {
  const btn = document.getElementById('btn-mic');
  if (settings.micMode === 'always_on') {
    if (!voiceMgr.micEnabled) await voiceMgr.toggleMic();
    btn.textContent = voiceMgr.micEnabled ? '🎙️ Mic: Luôn Bật' : '🎙️ Mic: Lỗi';
    btn.classList.toggle('active', voiceMgr.micEnabled);
  } else if (settings.micMode === 'push_to_talk') {
    if (voiceMgr.micEnabled) voiceMgr.disableMic();
    btn.textContent = `🎙️ Ấn [${settings.keys.ptt.toUpperCase()}] Nói`;
    btn.classList.remove('active');
  } else {
    if (voiceMgr.micEnabled) voiceMgr.disableMic();
    btn.textContent = '🔇 Mic: Tắt';
    btn.classList.remove('active');
  }
}

// === LOGIN SCREEN HANDLER ===
const loginUidInput = document.getElementById('login-uid');
if (prefillUid) loginUidInput.value = prefillUid;

async function checkUidHint() {
  const uid = loginUidInput.value.trim();
  if (!uid) return;
  try {
    const res = await fetch(`/api/auth/check?uid=${encodeURIComponent(uid)}`);
    const d = await res.json();
    const hint = document.getElementById('login-hint');
    if (d.hasPassword) {
      hint.innerHTML = `Xin chào <b>${escapeHtml(d.name || uid)}</b>! Nhập mật khẩu bạn đã tạo với Bot Zalo để vào thành phố.`;
    } else {
      hint.innerHTML = `⚠️ UID <b>${escapeHtml(uid)}</b> chưa tạo mật khẩu! Hãy nhắn riêng cho Bot Zalo lệnh: <code>!city setpass &lt;mật_khẩu&gt;</code> trước.`;
    }
  } catch {}
}
loginUidInput.addEventListener('blur', checkUidHint);
if (prefillUid) checkUidHint();

document.getElementById('login-form').onsubmit = async (e) => {
  e.preventDefault();
  const uid = loginUidInput.value.trim();
  const password = document.getElementById('login-pass').value;
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: uid, password }),
    });
    const data = await res.json();
    if (!data.ok) {
      errEl.textContent = data.error || 'Đăng nhập thất bại!';
      return;
    }
    SESSION_TOKEN = data.token;
    sessionStorage.setItem('city_session_token', SESSION_TOKEN);
    localStorage.setItem('city_last_uid', uid);
    document.getElementById('login-overlay').style.display = 'none';
    await bootGame();
  } catch (err) {
    console.error('[CITY LOGIN/BOOT ERROR]', err);
    document.getElementById('login-overlay').style.display = 'flex';
    errEl.textContent = err.message;
  }
};

// === BABYLON.JS INITIALIZATION ===
async function initBabylonScene() {
  const { engine, backend } = await createBabylonEngine(canvas, settings.useWebGPU);
  document.getElementById('hud-gpu').textContent = backend;

  const scene = new BABYLON.Scene(engine);
  scene.clearColor = new BABYLON.Color4(0.45, 0.72, 0.94, 1);
  scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0055;
  scene.fogColor = new BABYLON.Color3(0.55, 0.76, 0.92);

  const camera = new BABYLON.FreeCamera('gtaCam', new BABYLON.Vector3(0, 5, 22), scene);
  camera.fov = (settings.fovDeg * Math.PI) / 180;
  camera.minZ = 0.15;
  camera.maxZ = 280;

  const hemiLight = new BABYLON.HemisphericLight('hemi', new BABYLON.Vector3(0, 1, 0), scene);
  hemiLight.diffuse = new BABYLON.Color3(0.88, 0.94, 1.0);
  hemiLight.groundColor = new BABYLON.Color3(0.28, 0.34, 0.4);
  hemiLight.intensity = 1.1;

  const sunLight = new BABYLON.DirectionalLight('sun', new BABYLON.Vector3(-0.5, -1, -0.4), scene);
  sunLight.position = new BABYLON.Vector3(45, 70, 35);
  sunLight.intensity = 2.0;

  const shadowGen = new BABYLON.ShadowGenerator(1024, sunLight);
  shadowGen.usePercentageCloserFiltering = true;

  // PBR Pipeline (Bloom + ACES Tone Mapping + FXAA)
  try {
    const pipeline = new BABYLON.DefaultRenderingPipeline('gtaPipeline', true, scene, [camera]);
    pipeline.fxaaEnabled = true;
    pipeline.bloomEnabled = true;
    pipeline.bloomThreshold = 0.75;
    pipeline.bloomWeight = 0.25;
    pipeline.imageProcessingEnabled = true;
    pipeline.imageProcessing.toneMappingEnabled = true;
    pipeline.imageProcessing.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
  } catch {}

  const world = buildRealisticUrbanCity(scene, shadowGen);

  const farmNode = new BABYLON.TransformNode('farmNode', scene);
  const animalNode = new BABYLON.TransformNode('animalNode', scene);

  sceneRef = { engine, scene, camera, hemiLight, sunLight, shadowGen, world, farmNode, animalNode };
  engine.resize();

  window.addEventListener('resize', () => engine.resize());
  return sceneRef;
}

function rebuildSelfRig() {
  if (!sceneRef || !state.profile) return;
  const { scene } = sceneRef;
  if (state.selfRig) state.selfRig.root.dispose();
  state.selfRig = createHumanCharacterRig(scene, {
    ...state.profile,
    equippedMap: state.profile.stats?.equippedMap || {},
    speaking: voiceMgr.micEnabled,
  });
  state.selfRig.root.position.set(state.selfPos.x, state.selfPos.y, state.selfPos.z);
  state.selfRig.root.rotation.y = state.selfPos.ry;

  if (state.selfVehicleMesh) {
    state.selfVehicleMesh.root.dispose();
    state.selfVehicleMesh = null;
  }
  if (state.driving && state.profile.activeVehicleId) {
    const vDef = state.vehicles.find((v) => v.id === state.profile.activeVehicleId) || { type: 'car', color: '#dc2626' };
    state.selfVehicleMesh = createVehicleModel(scene, vDef);
    state.selfVehicleMesh.root.position.set(state.selfPos.x, 0.16, state.selfPos.z);
    state.selfVehicleMesh.root.rotation.y = state.selfPos.ry;
  }
}

function upsertRemoteRig(presence) {
  if (!sceneRef || !state.profile || String(presence.userId) === String(state.profile.userId)) return;
  const { scene } = sceneRef;
  const uid = String(presence.userId);
  state.onlineUsers.set(uid, presence);

  const existing = state.remoteRigs.get(uid);
  const sig = JSON.stringify({ eq: presence.equippedMap, sk: presence.skinConfig, v: presence.drivingVehicleId, t: presence.title });
  if (!existing || existing.sig !== sig) {
    if (existing) {
      existing.rig.root.dispose();
      if (existing.vehMesh) existing.vehMesh.root.dispose();
    }
    const rig = createHumanCharacterRig(scene, presence);
    rig.root.position.set(presence.x || 0, presence.y || 0, presence.z || 10);
    rig.root.rotation.y = presence.ry || 0;
    rig.root.metadata = { playerId: uid };

    let vehMesh = null;
    if (presence.drivingVehicleId) {
      const vDef = state.vehicles.find((v) => v.id === presence.drivingVehicleId) || { type: 'car', color: '#3b82f6' };
      vehMesh = createVehicleModel(scene, vDef);
      vehMesh.root.position.set(presence.x || 0, 0.16, presence.z || 10);
      vehMesh.root.rotation.y = presence.ry || 0;
    }

    state.remoteRigs.set(uid, {
      sig,
      rig,
      vehMesh,
      targetPos: new BABYLON.Vector3(presence.x || 0, presence.y || 0, presence.z || 10),
      targetRy: presence.ry || 0,
      anim: presence.anim || 'idle',
      drivingVehicleId: presence.drivingVehicleId || '',
    });
  } else {
    existing.targetPos.set(presence.x ?? 0, presence.y ?? 0, presence.z ?? 10);
    existing.targetRy = presence.ry ?? existing.targetRy;
    existing.anim = presence.anim || 'idle';
    existing.rig.voicePlane.setEnabled(Boolean(presence.speaking));
  }
}

function removeRemoteRig(userId) {
  const uid = String(userId);
  state.onlineUsers.delete(uid);
  voiceMgr.removePeer(uid);
  const entry = state.remoteRigs.get(uid);
  if (entry) {
    entry.rig.root.dispose();
    if (entry.vehMesh) entry.vehMesh.root.dispose();
    state.remoteRigs.delete(uid);
  }
}

function rebuildWorldEntities() {
  if (!sceneRef || !state.profile) return;
  const { scene, farmNode, animalNode } = sceneRef;

  farmNode.getChildren().forEach((c) => c.dispose());
  const now = Date.now();
  const farms = state.profile.farms || [];
  for (let i = 0; i < (state.profile.farmSlots || 4); i++) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const px = -26 + col * 3;
    const pz = 24 + row * 3.2;
    const bed = BABYLON.MeshBuilder.CreateBox(`fb_${i}`, { width: 2.2, height: 0.25, depth: 2.2 }, scene);
    bed.position.set(px, 0.15, pz);
    bed.parent = farmNode;
    const planted = farms.find((f) => f.plotIdx === i);
    if (planted) {
      const def = state.catalog.find((c) => c.id === planted.seedId);
      const prog = (now - planted.plantedAt) / Math.max(1, planted.readyAt - planted.plantedAt);
      const crop = createBabylonCropMesh(scene, def, prog, Boolean(planted.mutated));
      crop.position.set(px, 0.3, pz);
      crop.parent = farmNode;
    }
  }

  animalNode.getChildren().forEach((c) => c.dispose());
  state.animatedAnimals = [];
  (state.profile.animals || []).forEach((a, idx) => {
    const def = state.catalog.find((c) => c.id === a.animalId);
    if (!def) return;
    const meshObj = createBabylonAnimalMesh(scene, def, Boolean(a.mutated));
    meshObj.root.parent = animalNode;
    const center = a.habitat === 'sky' ? { x: 16, y: 6.5, z: 32 } : a.habitat === 'water' ? { x: 26, y: 0.3, z: 38 } : { x: 0, y: 0.1, z: 30 };
    state.animatedAnimals.push({
      meshObj,
      habitat: a.habitat,
      center,
      radius: 4.0,
      phase: idx * 1.4,
      speed: a.habitat === 'sky' ? 0.9 : 0.55,
    });
  });
}

// === INPUT, POINTER LOCK (ẨN CHUỘT XOAY CAMERA), ALT CURSOR & PHÍM TẮT ===
const keys = new Set();
const touchState = { up: false, down: false, left: false, right: false };
let manualAltUnlock = false;
let currentNearbyZone = null;

function isPointerLocked() {
  return document.pointerLockElement === canvas;
}

function lockCursor() {
  if (modalBackdrop.classList.contains('open')) return;
  if (document.getElementById('login-overlay').style.display !== 'none') return;
  manualAltUnlock = false;
  try {
    canvas.requestPointerLock?.();
  } catch {}
}

function unlockCursor(byAlt = false) {
  manualAltUnlock = byAlt;
  if (document.pointerLockElement) {
    try { document.exitPointerLock?.(); } catch {}
  }
}

document.addEventListener('pointerlockchange', () => {
  const locked = isPointerLocked();
  document.getElementById('crosshair')?.classList.toggle('active', locked);

  // Nếu người chơi ấn Esc để thoát Pointer Lock (không phải bấm Alt và không đang mở bảng) -> mở Pause/Cài đặt & hiện chuột
  if (!locked && !manualAltUnlock && !modalBackdrop.classList.contains('open') && document.getElementById('login-overlay').style.display === 'none' && state.profile) {
    openPanel('pause');
  }
});

const INTERACT_STATIONS = [
  { id: 'farm', x: -22, z: 28, radius: 13, label: '🌾 Nông Trại', q1: 'Tưới hết', q2: 'Thu hoạch hết' },
  { id: 'animals', x: 16, z: 32, radius: 14, label: '🐾 Nuôi 3 Hệ', q1: 'Cho ăn hết', q2: 'Thu sản phẩm' },
  { id: 'clothing', x: -22, z: -2, radius: 10, label: '👔 Shop & Lò Rèn', q1: 'Mở Shop', q2: 'Cường hóa' },
  { id: 'vehicles', x: -22, z: 11, radius: 10, label: '🏎️ Showroom Xe', q1: 'Mở Garage', q2: 'Đổi xe' },
  { id: 'market', x: 22, z: -2, radius: 11, label: '🏪 Chợ Trời', q1: 'Xem Chợ', q2: 'Đăng bán' },
  { id: 'jobs', x: 22, z: 11, radius: 10, label: '💼 Việc Làm', q1: 'Làm ca ngay', q2: 'Nhiệm vụ' },
  { id: 'bank', x: -20, z: -24, radius: 12, label: '🏦 Maze Bank', q1: 'Gửi $1,000', q2: 'Rút $1,000' },
  { id: 'players', x: 0, z: -38, radius: 14, label: '⚔️ Đấu Trường PK', q1: 'Cư dân Online', q2: 'Đua Top' },
];

function updateNearbyPrompt() {
  const x = state.selfPos.x;
  const z = state.selfPos.z;
  let nearest = null;
  let bestD = 999;
  for (const st of INTERACT_STATIONS) {
    const d = Math.hypot(x - st.x, z - st.z);
    if (d <= st.radius && d < bestD) {
      bestD = d;
      nearest = st;
    }
  }
  currentNearbyZone = nearest;
  const el = document.getElementById('interact-prompt');
  if (!el) return;
  const k = settings.keys;
  if (nearest) {
    el.textContent = `${nearest.label}: [${k.interact.toUpperCase()}] Mở menu • [${k.quick1}] ${nearest.q1} • [${k.quick2}] ${nearest.q2} | [Alt] Chuột`;
  } else {
    el.textContent = isPointerLocked()
      ? `[Alt] Hiện chuột • [Esc] Cài đặt • [${k.phone.toUpperCase()}] Điện thoại • [${k.bag.toUpperCase()}] Túi • [${k.quick1}] Điểm danh • [${k.quick2}] AFK`
      : `🖱️ Click vào màn hình hoặc ấn [Alt] để khóa chuột xoay camera 360°`;
  }
}

async function runQuickKeyAction(slotNum) {
  if (!state.profile) return;
  try {
    const z = currentNearbyZone?.id;
    if (z === 'farm') {
      if (slotNum === 1) {
        const r = await api('/api/farm/water', 'POST', {});
        cityAudio.playWater();
        notify(`💧 Đã tưới ${r.result.wateredCount} ô cây!`);
      } else {
        const r = await api('/api/farm/harvest', 'POST', {});
        cityAudio.playHarvest();
        notify(`🌾 Thu hoạch ${r.result.count} cây: +$${r.result.coinsEarned.toLocaleString()}!`, 'legend');
      }
      return;
    }
    if (z === 'animals') {
      if (slotNum === 1) {
        const r = await api('/api/animals/feed', 'POST', {});
        cityAudio.playAnimal('sky');
        notify(`🍖 Đã cho ${r.result.fedCount} vật nuôi ăn!`);
      } else {
        const r = await api('/api/animals/collect', 'POST', {});
        cityAudio.playCoin();
        notify(`🥚 Thu sản phẩm: +$${r.result.coinsEarned.toLocaleString()}!`, 'legend');
      }
      return;
    }
    if (z === 'bank') {
      const action = slotNum === 1 ? 'deposit' : 'withdraw';
      await api('/api/bank', 'POST', { action, amount: 1000 });
      cityAudio.playCoin();
      notify(slotNum === 1 ? '🏦 Đã gửi $1,000 vào Maze Bank!' : '💵 Đã rút $1,000 tiền mặt!');
      return;
    }
    if (z === 'jobs') {
      if (slotNum === 1) {
        const jobId = state.profile.jobId || 'delivery';
        const r = await api('/api/job', 'POST', { jobId, mode: 'work' });
        cityAudio.playCoin();
        notify(`💼 Hoàn thành ca ${r.result.job.name}: +$${r.result.coinsEarned.toLocaleString()}!`);
      } else {
        openPanel('missions');
      }
      return;
    }
    if (z) {
      openPanel(z);
      return;
    }
    if (slotNum === 1) {
      const r = await api('/api/daily', 'POST', {});
      cityAudio.playLevelUp();
      notify(`📅 Điểm danh: +$${r.result.coinsEarned.toLocaleString()}!`, 'legend');
    } else {
      const r = await api('/api/afk', 'POST', {});
      cityAudio.playCoin();
      notify(`⏳ Quà AFK (${r.result.minutes}p): +$${r.result.coinsEarned.toLocaleString()}!`);
    }
  } catch (err) {
    notify(err.message, 'pk');
  }
}

window.addEventListener('keydown', (e) => {
  if (document.getElementById('login-overlay').style.display !== 'none') return;

  // Phím Alt: Bật/Tắt con trỏ chuột (không mở Pause Menu)
  if (e.key === 'Alt') {
    e.preventDefault();
    if (e.repeat) return;
    if (modalBackdrop.classList.contains('open')) return;
    if (isPointerLocked()) {
      unlockCursor(true);
      notify('🖱️ Đã HIỆN chuột (ấn Alt hoặc click màn hình để khóa lại).');
    } else {
      lockCursor();
    }
    return;
  }

  if (document.activeElement && ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
    if (e.key === 'Escape') {
      document.activeElement.blur();
      lockCursor();
    }
    return;
  }

  const k = e.key.toLowerCase();
  if (e.key === 'Escape') {
    if (modalBackdrop.classList.contains('open')) {
      closePanel();
      lockCursor();
    } else {
      openPanel('pause');
    }
    return;
  }
  if (k === '/') {
    e.preventDefault();
    unlockCursor(true);
    document.getElementById('chat-input').focus();
    return;
  }
  if (k === settings.keys.phone) return modalBackdrop.classList.contains('open') ? (closePanel(), lockCursor()) : openPanel('phone');
  if (k === settings.keys.bag) return modalBackdrop.classList.contains('open') ? (closePanel(), lockCursor()) : openPanel('bag');
  if (k === settings.keys.map) return modalBackdrop.classList.contains('open') ? (closePanel(), lockCursor()) : openPanel('map');
  if (k === settings.keys.top) return modalBackdrop.classList.contains('open') ? (closePanel(), lockCursor()) : openPanel('top');
  if (k === settings.keys.gm && state.profile?.isAdmin) return modalBackdrop.classList.contains('open') ? (closePanel(), lockCursor()) : openPanel('gm');
  if (k === settings.keys.interact) {
    if (currentNearbyZone) return openPanel(currentNearbyZone.id);
    return openPanel('phone');
  }
  if (k === settings.keys.quick1) return runQuickKeyAction(1);
  if (k === settings.keys.quick2) return runQuickKeyAction(2);

  if (k === settings.keys.camera) {
    state.camMode = state.camMode === 'third' ? 'first' : 'third';
    notify(`🎥 Góc nhìn: ${state.camMode === 'first' ? 'Thứ Nhất (First Person)' : 'Thứ Ba (GTA Third Person)'}`);
    return;
  }
  if (k === settings.keys.vehicle) return toggleDriveVehicle();
  if (k === settings.keys.attack) {
    if (state.selfRig) {
      state.selfRig.attackTimer = 0.35;
      cityAudio.playSlash(false);
    }
    return;
  }
  if (k === settings.keys.ptt && settings.micMode === 'push_to_talk' && !keys.has(k)) {
    voiceMgr.startHoldTalk();
    document.getElementById('btn-mic').classList.add('active');
  }
  if (e.key === settings.keys.jump || e.code === 'Space') {
    e.preventDefault();
    if (!state.driving && state.selfPos.onGround) {
      state.selfPos.vy = 8.4;
      state.selfPos.onGround = false;
      cityAudio.playJump();
    }
  }
  keys.add(k);
});

window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  keys.delete(k);
  if (k === settings.keys.ptt && settings.micMode === 'push_to_talk') {
    voiceMgr.stopHoldTalk();
    document.getElementById('btn-mic').classList.remove('active');
  }
});

document.querySelectorAll('.dpad button').forEach((btn) => {
  const d = btn.dataset.dir;
  btn.addEventListener('pointerdown', () => { touchState[d] = true; });
  btn.addEventListener('pointerup', () => { touchState[d] = false; });
  btn.addEventListener('pointerleave', () => { touchState[d] = false; });
});

// Chuột xoay camera 360° trực tiếp khi đang Pointer Lock (hoặc kéo chuột khi đã bấm Alt hiện chuột)
let ptrDown = false;
let ptrMoved = false;
let lastPtr = { x: 0, y: 0 };

canvas.addEventListener('pointerdown', (e) => {
  if (!isPointerLocked() && !modalBackdrop.classList.contains('open')) {
    if (!manualAltUnlock) {
      lockCursor();
    }
  }
  ptrDown = true;
  ptrMoved = false;
  lastPtr = { x: e.clientX, y: e.clientY };
});
window.addEventListener('pointermove', (e) => {
  if (isPointerLocked()) {
    const dx = e.movementX || 0;
    const dy = e.movementY || 0;
    state.camYaw -= dx * settings.cameraSensitivity * 0.65;
    state.camPitch = Math.max(-0.2, Math.min(1.15, state.camPitch + dy * settings.cameraSensitivity * 0.65));
    return;
  }
  if (!ptrDown) return;
  const dx = e.clientX - lastPtr.x;
  const dy = e.clientY - lastPtr.y;
  if (Math.hypot(dx, dy) > 4) ptrMoved = true;
  state.camYaw -= dx * settings.cameraSensitivity;
  state.camPitch = Math.max(-0.2, Math.min(1.15, state.camPitch + dy * settings.cameraSensitivity));
  lastPtr = { x: e.clientX, y: e.clientY };
});
window.addEventListener('pointerup', (e) => {
  if (!isPointerLocked() && ptrDown && !ptrMoved && e.target === canvas && sceneRef) {
    const pick = sceneRef.scene.pick(e.clientX, e.clientY);
    if (pick?.hit && pick.pickedMesh) {
      let cur = pick.pickedMesh;
      while (cur && !cur.metadata) cur = cur.parent;
      if (cur?.metadata?.actionTab) openPanel(cur.metadata.actionTab);
      else if (cur?.metadata?.playerId) openPlayerInteractionModal(cur.metadata.playerId);
    }
  }
  ptrDown = false;
});
canvas.addEventListener('wheel', (e) => {
  state.camDist = Math.max(4, Math.min(22, state.camDist + e.deltaY * 0.008));
});

function toggleDriveVehicle() {
  if (!state.profile) return;
  if (!state.driving) {
    if (!state.profile.activeVehicleId) {
      notify('🚗 Bạn chưa có xe trong Garage! Mở Showroom Xe để mua.', 'pk');
      return openPanel('vehicles');
    }
    if ((state.profile.vehicleFuel || 0) <= 0) {
      notify('⛽ Xe hết xăng! Hãy mua Can Xăng trong Shop.', 'pk');
      return;
    }
    state.driving = true;
    state.vehSpeed = 0;
    rebuildSelfRig();
    document.getElementById('speedometer').classList.add('active');
    notify('🚗 Đã lên xe! Dùng W/A/S/D để lái, Space để phanh.');
  } else {
    state.driving = false;
    state.vehSpeed = 0;
    cityAudio.stopEngine();
    state.selfPos.x += Math.cos(state.selfPos.ry) * 2.1;
    rebuildSelfRig();
    document.getElementById('speedometer').classList.remove('active');
    notify('🚶 Đã xuống xe.');
  }
}

document.getElementById('btn-veh').onclick = toggleDriveVehicle;
document.getElementById('btn-cam').onclick = () => {
  state.camMode = state.camMode === 'third' ? 'first' : 'third';
  notify(`🎥 Góc nhìn: ${state.camMode === 'first' ? 'First Person' : 'Third Person'}`);
};
document.getElementById('btn-phone').onclick = () => openPanel('phone');
document.getElementById('btn-settings').onclick = () => openPanel('settings');
document.getElementById('btn-gm-hud').onclick = () => openPanel('gm');
document.getElementById('btn-mic').onclick = async () => {
  if (settings.micMode === 'push_to_talk') {
    await voiceMgr.startHoldTalk();
    setTimeout(() => voiceMgr.stopHoldTalk(), 2500);
  } else {
    settings.micMode = settings.micMode === 'always_on' ? 'muted' : 'always_on';
    saveSettings();
    await applyMicModeUI();
  }
};

// === GTA V HUD UPDATE & MINIMAP ===
function updateHud() {
  const p = state.profile;
  if (!p) return;
  document.getElementById('hud-cash').textContent = `$${p.coins.toLocaleString()}`;
  document.getElementById('hud-bank').textContent = `🏦 $${(p.bankCoins || 0).toLocaleString()}`;
  document.getElementById('hud-id').textContent = `ID: ${p.userId}`;
  document.getElementById('hud-level').textContent = `${p.isAdmin ? '👑 GM ' : ''}Lv.${p.level}`;
  document.getElementById('btn-gm-hud').style.display = p.isAdmin ? 'inline-block' : 'none';

  document.getElementById('bar-hp').style.width = `${Math.min(100, (p.stats.hp / Math.max(1, p.stats.hp)) * 100)}%`;
  document.getElementById('bar-armor').style.width = `${Math.min(100, (p.armor / Math.max(1, p.maxArmor)) * 100)}%`;
  document.getElementById('bar-hunger').style.width = `${Math.min(100, p.hunger)}%`;
  document.getElementById('bar-thirst').style.width = `${Math.min(100, p.thirst)}%`;
  document.getElementById('hud-fuel').textContent = Math.round(p.vehicleFuel ?? 100);
  document.getElementById('bar-fuel-fill').style.width = `${Math.round(p.vehicleFuel ?? 100)}%`;

  const nextMission = state.missions.find((m) => !p.missions?.[m.id]?.claimed);
  document.getElementById('hud-mission').textContent = nextMission
    ? `🎯 Nhiệm vụ: ${nextMission.title} (${nextMission.target})`
    : '🏆 Đã hoàn thành toàn bộ nhiệm vụ hiện tại!';
}

function drawMinimap() {
  const w = minimap.width;
  const h = minimap.height;
  mmCtx.clearRect(0, 0, w, h);
  mmCtx.fillStyle = '#0f172a';
  mmCtx.fillRect(0, 0, w, h);

  const cx = w / 2;
  const cy = h / 2;
  const scale = 1.65;

  // Đường phố trên Minimap
  mmCtx.fillStyle = '#334155';
  mmCtx.fillRect(0, cy + (-12 - state.selfPos.z) * scale - 6, w, 12);
  mmCtx.fillRect(cx + (0 - state.selfPos.x) * scale - 6, 0, 12, h);

  for (const z of Object.values(state.zones || {})) {
    const rx = cx + (z.x - state.selfPos.x) * scale;
    const ry = cy + (z.z - state.selfPos.z) * scale;
    mmCtx.fillStyle = z.color || '#38bdf8';
    mmCtx.globalAlpha = 0.4;
    mmCtx.beginPath();
    mmCtx.arc(rx, ry, 7, 0, Math.PI * 2);
    mmCtx.fill();
  }
  mmCtx.globalAlpha = 1;

  if (state.waypoint) {
    const wx = cx + (state.waypoint.x - state.selfPos.x) * scale;
    const wy = cy + (state.waypoint.z - state.selfPos.z) * scale;
    mmCtx.fillStyle = '#facc15';
    mmCtx.beginPath();
    mmCtx.arc(wx, wy, 5, 0, Math.PI * 2);
    mmCtx.fill();
  }

  for (const u of state.onlineUsers.values()) {
    const ox = cx + ((u.x || 0) - state.selfPos.x) * scale;
    const oy = cy + ((u.z || 0) - state.selfPos.z) * scale;
    mmCtx.fillStyle = u.speaking ? '#4ade80' : u.isAdmin ? '#facc15' : '#f43f5e';
    mmCtx.beginPath();
    mmCtx.arc(ox, oy, 3.8, 0, Math.PI * 2);
    mmCtx.fill();
  }

  // Mũi tên người chơi
  mmCtx.save();
  mmCtx.translate(cx, cy);
  mmCtx.rotate(state.selfPos.ry);
  mmCtx.fillStyle = '#4ade80';
  mmCtx.beginPath();
  mmCtx.moveTo(0, -7);
  mmCtx.lineTo(5, 6);
  mmCtx.lineTo(-5, 6);
  mmCtx.closePath();
  mmCtx.fill();
  mmCtx.restore();
}

// === CHAT ===
document.getElementById('chat-form').onsubmit = (e) => {
  e.preventDefault();
  const inp = document.getElementById('chat-input');
  const scope = document.getElementById('chat-scope').value;
  const text = inp.value.trim();
  if (!text) return;
  sendWs('chat', { text, scope });
  if (state.selfRig) state.selfRig.showBubble(text);
  inp.value = '';
  inp.blur();
};

function appendChatLine({ name, text, scope, isAdmin }) {
  const box = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.innerHTML = `<span style="color:#38bdf8">[${scope === 'near' ? 'Gần' : 'TG'}]</span> <b style="color:${isAdmin ? '#facc15' : '#fff'}">${escapeHtml(name)}</b>: ${escapeHtml(text)}`;
  box.appendChild(div);
  while (box.children.length > 35) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
}

function escapeHtml(s) {
  return String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

// === GAME UI PANELS (GTA V / ONLINE MENU SUITE) ===
document.getElementById('panel-close').onclick = () => {
  closePanel();
  lockCursor();
};
modalBackdrop.addEventListener('click', (e) => {
  if (e.target === modalBackdrop) {
    closePanel();
    lockCursor();
  }
});

function closePanel() {
  modalBackdrop.classList.remove('open');
}

async function openPanel(tab) {
  unlockCursor(false);
  modalBackdrop.classList.add('open');
  if (tab === 'phone') return renderSmartphone();
  if (tab === 'pause') return renderPauseMenu();
  if (tab === 'settings') return renderSettings();
  if (tab === 'character') return renderCharacterCreator();
  if (tab === 'bank') return renderBanking();
  if (tab === 'vehicles') return renderVehiclesAndGarage();
  if (tab === 'clothing') return renderClothingAndForge();
  if (tab === 'jobs') return renderJobCenter();
  if (tab === 'missions') return renderMissions();
  if (tab === 'map') return renderCityMap();
  if (tab === 'bag') return renderInventoryAndFood();
  if (tab === 'farm') return renderFarm();
  if (tab === 'animals') return renderAnimals();
  if (tab === 'players') return renderPlayersAndPk();
  if (tab === 'market') return renderMarket();
  if (tab === 'top') return renderLeaderboard();
  if (tab === 'gm') return renderGmAdminPanel();
}

function renderSmartphone() {
  const p = state.profile;
  panelTitle.textContent = '📱 iFruit Smartphone — Thành Phố City';
  const apps = [
    ['bank', '🏦 Maze Bank'], ['vehicles', '🏎️ Garage & Xe'], ['clothing', '👔 Thời Trang & Rèn'],
    ['bag', '🎒 Túi & Đồ Ăn'], ['jobs', '💼 Việc Làm'], ['missions', '🎯 Nhiệm Vụ'],
    ['map', '🗺️ Bản Đồ GPS'], ['farm', '🌾 Vườn Cây'], ['animals', '🐾 Nuôi 3 Hệ'],
    ['players', '⚔️ Người Chơi & PK'], ['market', '🏪 Chợ Trời'], ['top', '🏆 Đua Top'],
    ['character', '🧬 Tạo Nhân Vật'], ['settings', '⚙️ Cài Đặt'], ['pause', '⏸️ Pause Menu'],
  ];
  if (p.isAdmin) apps.push(['gm', '👑 GM Admin']);
  panelBody.innerHTML = `<div class="phone-grid">${apps.map(([t, label]) => `<button class="phone-app" data-app="${t}">${label}</button>`).join('')}</div>`;
  panelBody.querySelectorAll('[data-app]').forEach((b) => {
    b.onclick = () => openPanel(b.dataset.app);
  });
}

function renderPauseMenu() {
  panelTitle.textContent = '⏸️ PAUSE MENU — CITY ONLINE';
  panelBody.innerHTML = `
    <div class="grid-2">
      <button class="btn" id="pm-resume">▶ Tiếp Tục Chơi</button>
      <button class="btn ghost" id="pm-map">🗺️ Mở Bản Đồ GPS</button>
      <button class="btn ghost" id="pm-settings">⚙️ Cài Đặt Âm Thanh / Phím / Đồ Họa</button>
      <button class="btn ghost" id="pm-char">🧬 Tùy Chỉnh Nhân Vật</button>
      <button class="btn gold" id="pm-afk">⏳ Điểm Danh / Quà AFK / Hòm Thư (${state.profile.unreadMailCount})</button>
      <button class="btn red" id="pm-logout">🚪 Đăng Xuất</button>
    </div>
  `;
  document.getElementById('pm-resume').onclick = () => {
    closePanel();
    lockCursor();
  };
  document.getElementById('pm-map').onclick = () => openPanel('map');
  document.getElementById('pm-settings').onclick = () => openPanel('settings');
  document.getElementById('pm-char').onclick = () => openPanel('character');
  document.getElementById('pm-afk').onclick = () => renderMailAndAfk();
  document.getElementById('pm-logout').onclick = () => {
    sessionStorage.removeItem('city_session_token');
    window.location.reload();
  };
}

function renderSettings() {
  panelTitle.textContent = '⚙️ Cài Đặt Game (Âm Thanh, Mic, Phím Tắt, Đồ Họa)';
  const k = settings.keys;
  const keyFields = [
    ['forward', 'Đi tới'], ['backward', 'Đi lùi'], ['left', 'Sang trái'], ['right', 'Sang phải'],
    ['sprint', 'Chạy nhanh'], ['jump', 'Nhảy / Phanh xe'], ['vehicle', 'Lên / Xuống xe'],
    ['attack', 'Tấn công'], ['camera', 'Đổi Góc Nhìn (1st/3rd)'], ['ptt', 'Giữ để nói Mic (PTT)'],
    ['phone', 'Mở Điện Thoại'], ['interact', 'Tương tác khu vực'], ['quick1', 'Thao tác nhanh 1'],
    ['quick2', 'Thao tác nhanh 2'], ['bag', 'Mở Túi & Đồ Ăn'], ['map', 'Mở Bản Đồ GPS'],
    ['top', 'Mở Đua Top'], ['gm', 'Mở GM Admin'],
  ];

  panelBody.innerHTML = `
    <div class="item-card">
      <div class="item-title"><span>🔊 Âm Thanh & Mic Giao Tiếp</span></div>
      <div class="form-row">
        <label style="font-size:12px">Âm lượng tổng: <input type="range" id="st-master" min="0" max="1" step="0.05" value="${settings.masterVolume}" /></label>
        <label style="font-size:12px">SFX: <input type="range" id="st-sfx" min="0" max="1" step="0.05" value="${settings.sfxVolume}" /></label>
        <label style="font-size:12px"><input type="checkbox" id="st-music" ${settings.musicEnabled ? 'checked' : ''} /> Nhạc nền</label>
        <label style="font-size:12px"><input type="checkbox" id="st-vehsfx" ${settings.vehicleSfxEnabled ? 'checked' : ''} /> Tiếng động cơ xe</label>
      </div>
      <div class="form-row" style="margin-top:6px">
        <label style="font-size:12px">Chế độ Mic:
          <select id="st-micmode">
            <option value="push_to_talk" ${settings.micMode === 'push_to_talk' ? 'selected' : ''}>Ấn giữ phím để nói (Push-to-Talk)</option>
            <option value="always_on" ${settings.micMode === 'always_on' ? 'selected' : ''}>Luôn bật Mic (Always On)</option>
            <option value="muted" ${settings.micMode === 'muted' ? 'selected' : ''}>Tắt Mic</option>
          </select>
        </label>
      </div>
    </div>

    <div class="item-card">
      <div class="item-title"><span>🎨 Đồ Họa & Môi Trường Babylon.js</span></div>
      <div class="form-row">
        <label style="font-size:12px">Thời tiết / Ngày đêm:
          <select id="st-weather">
            <option value="auto" ${settings.weatherMode === 'auto' ? 'selected' : ''}>Tự động chu kỳ Ngày/Đêm</option>
            <option value="clear" ${settings.weatherMode === 'clear' ? 'selected' : ''}>Ban ngày nắng đẹp</option>
            <option value="night" ${settings.weatherMode === 'night' ? 'selected' : ''}>Ban đêm đô thị</option>
            <option value="rain" ${settings.weatherMode === 'rain' ? 'selected' : ''}>Mưa rào + Đêm nhẹ</option>
          </select>
        </label>
        <label style="font-size:12px">FOV Camera: <input type="range" id="st-fov" min="48" max="85" value="${settings.fovDeg}" /></label>
        <label style="font-size:12px"><input type="checkbox" id="st-webgpu" ${settings.useWebGPU ? 'checked' : ''} /> Ưu tiên WebGPU (cần reload)</label>
      </div>
    </div>

    <div class="item-card">
      <div class="item-title"><span>⌨️ Cài Đặt Phím Tắt (Bấm vào ô rồi nhấn phím muốn đổi)</span></div>
      <div class="grid-2">
        ${keyFields.map(([field, label]) => `
          <div class="form-row" style="justify-content:space-between">
            <span style="font-size:12px">${label}</span>
            <button class="btn ghost" data-bind="${field}">${k[field] === ' ' ? 'SPACE' : k[field].toUpperCase()}</button>
          </div>
        `).join('')}
      </div>
    </div>

    <div class="form-row">
      <button class="btn green" id="st-save">💾 Lưu Cài Đặt</button>
      <button class="btn red" id="st-reset">Khôi phục mặc định</button>
    </div>
  `;

  panelBody.querySelectorAll('[data-bind]').forEach((btn) => {
    btn.onclick = () => {
      btn.textContent = 'Nhấn phím...';
      const onKey = (ev) => {
        ev.preventDefault();
        window.removeEventListener('keydown', onKey);
        const keyVal = ev.key.toLowerCase();
        settings.keys[btn.dataset.bind] = keyVal;
        btn.textContent = keyVal === ' ' ? 'SPACE' : keyVal.toUpperCase();
      };
      window.addEventListener('keydown', onKey, { once: true });
    };
  });

  document.getElementById('st-save').onclick = async () => {
    settings.masterVolume = Number(document.getElementById('st-master').value);
    settings.sfxVolume = Number(document.getElementById('st-sfx').value);
    settings.musicEnabled = document.getElementById('st-music').checked;
    settings.vehicleSfxEnabled = document.getElementById('st-vehsfx').checked;
    settings.micMode = document.getElementById('st-micmode').value;
    settings.weatherMode = document.getElementById('st-weather').value;
    settings.fovDeg = Number(document.getElementById('st-fov').value);
    settings.useWebGPU = document.getElementById('st-webgpu').checked;
    saveSettings();
    await applyMicModeUI();
    notify('⚙️ Đã lưu cài đặt game!');
    closePanel();
    lockCursor();
  };

  document.getElementById('st-reset').onclick = async () => {
    settings = structuredClone(DEFAULT_SETTINGS);
    saveSettings();
    await applyMicModeUI();
    renderSettings();
  };
}

function renderCharacterCreator() {
  const p = state.profile;
  const sk = p.skinConfig || {};
  panelTitle.textContent = '🧬 Tạo & Tùy Chỉnh Nhân Vật (Character Creation)';
  panelBody.innerHTML = `
    <div class="item-card">
      <div class="form-row">
        <label>Tên hiển thị: <input type="text" id="cc-name" value="${escapeHtml(p.name)}" maxlength="24" /></label>
        <label>Giới tính Model (GLB):
          <select id="cc-gender">
            <option value="male" ${sk.gender !== 'female' ? 'selected' : ''}>Nam (male.glb)</option>
            <option value="female" ${sk.gender === 'female' ? 'selected' : ''}>Nữ (female.glb)</option>
          </select>
        </label>
      </div>
      <div class="form-row">
        <label>Màu da <input type="color" id="cc-skin" value="${sk.skinColor || '#f1c27d'}" /></label>
        <label>Màu tóc <input type="color" id="cc-hair" value="${sk.hairColor || '#1e293b'}" /></label>
        <label>Màu áo <input type="color" id="cc-shirt" value="${sk.shirtColor || '#2563eb'}" /></label>
        <label>Màu quần <input type="color" id="cc-pants" value="${sk.pantsColor || '#1e293b'}" /></label>
      </div>
      <button class="btn green" id="cc-save">✨ Lưu Nhân Vật</button>
    </div>
  `;
  document.getElementById('cc-save').onclick = async () => {
    await api('/api/character/create', 'POST', {
      name: document.getElementById('cc-name').value.trim(),
      gender: document.getElementById('cc-gender').value,
      skinColor: document.getElementById('cc-skin').value,
      hairColor: document.getElementById('cc-hair').value,
      shirtColor: document.getElementById('cc-shirt').value,
      pantsColor: document.getElementById('cc-pants').value,
    });
    cityAudio.playLevelUp();
    notify('🧬 Đã cập nhật tạo hình nhân vật!');
    closePanel();
    lockCursor();
  };
}

function renderBanking() {
  const p = state.profile;
  panelTitle.textContent = '🏦 MAZE BANK — Ngân Hàng Thành Phố';
  panelBody.innerHTML = `
    <div class="item-card">
      <div>Tiền mặt: <b style="color:#4ade80">$${p.coins.toLocaleString()}</b> • Tài khoản Ngân hàng: <b style="color:#38bdf8">$${(p.bankCoins || 0).toLocaleString()}</b></div>
      <div class="form-row">
        <input type="number" id="bk-amt" value="1000" min="1" style="width:130px" />
        <button class="btn green" id="bk-dep">Gửi vào Bank</button>
        <button class="btn gold" id="bk-wd">Rút tiền mặt</button>
      </div>
      <div class="form-row" style="margin-top:8px">
        <input type="text" id="bk-to" placeholder="UID người nhận..." style="width:160px" />
        <input type="number" id="bk-tamt" value="500" min="1" style="width:110px" />
        <button class="btn" id="bk-send">💸 Chuyển khoản</button>
      </div>
    </div>
  `;
  document.getElementById('bk-dep').onclick = async () => {
    try { await api('/api/bank', 'POST', { action: 'deposit', amount: document.getElementById('bk-amt').value }); cityAudio.playCoin(); renderBanking(); } catch (e) { notify(e.message, 'pk'); }
  };
  document.getElementById('bk-wd').onclick = async () => {
    try { await api('/api/bank', 'POST', { action: 'withdraw', amount: document.getElementById('bk-amt').value }); cityAudio.playCoin(); renderBanking(); } catch (e) { notify(e.message, 'pk'); }
  };
  document.getElementById('bk-send').onclick = async () => {
    try {
      const r = await api('/api/bank', 'POST', { action: 'transfer', targetUserId: document.getElementById('bk-to').value.trim(), amount: document.getElementById('bk-tamt').value });
      cityAudio.playCoin();
      notify(`🏦 Đã chuyển $${r.result.amount.toLocaleString()} tới ${r.result.targetName}!`);
      renderBanking();
    } catch (e) { notify(e.message, 'pk'); }
  };
}

function renderVehiclesAndGarage() {
  const p = state.profile;
  panelTitle.textContent = '🏎️ Showroom Phương Tiện & Garage Cá Nhân';
  const cards = state.vehicles.map((v) => {
    const owned = (p.garage || []).includes(v.id);
    const active = p.activeVehicleId === v.id;
    return `
      <div class="item-card">
        <div class="item-title"><span>${escapeHtml(v.name)} (${v.type.toUpperCase()})</span><span style="color:#facc15">$${v.price.toLocaleString()}</span></div>
        <div style="font-size:12px;color:#94a3b8">${escapeHtml(v.desc)} • Max: ${Math.round(v.maxSpeed * 3.6)} km/h</div>
        <div class="form-row">
          ${owned
            ? `<button class="btn ${active ? 'green' : ''}" data-sel-veh="${v.id}">${active ? '✅ Đang chọn (Ấn E để lái)' : 'Chọn xe từ Garage'}</button>`
            : `<button class="btn gold" data-buy-veh="${v.id}">Mua Xe</button>`}
        </div>
      </div>
    `;
  }).join('');
  panelBody.innerHTML = `<div class="grid-2">${cards}</div>`;

  panelBody.querySelectorAll('[data-buy-veh]').forEach((b) => {
    b.onclick = async () => {
      try {
        await api('/api/vehicle/buy', 'POST', { vehicleId: b.dataset.buyVeh });
        cityAudio.playLevelUp();
        notify('🏎️ Mua xe thành công! Ấn E để lên xe.');
        renderVehiclesAndGarage();
      } catch (e) { notify(e.message, 'pk'); }
    };
  });
  panelBody.querySelectorAll('[data-sel-veh]').forEach((b) => {
    b.onclick = async () => {
      await api('/api/vehicle/select', 'POST', { vehicleId: b.dataset.selVeh });
      notify('✅ Đã đổi xe ra cửa! Ấn E để lên xe.');
      renderVehiclesAndGarage();
    };
  });
}

function renderClothingAndForge() {
  const p = state.profile;
  panelTitle.textContent = '👔 Shop Thời Trang, Vũ Khí & Lò Rèn';
  const shopList = state.catalog.filter((c) => ['weapon', 'armor', 'accessory', 'fashion', 'material'].includes(c.category));
  const myGear = (p.inventory || []).filter((i) => ['weapon', 'armor', 'accessory', 'fashion'].includes(i.category));

  panelBody.innerHTML = `
    <div style="font-weight:700;color:#38bdf8">🛒 Mua Trang Bị & Thời Trang</div>
    <div class="grid-2">
      ${shopList.map((it) => `
        <div class="item-card">
          <div class="item-title"><span>${escapeHtml(it.name)}</span><span style="color:#facc15">$${it.price.toLocaleString()}</span></div>
          <div style="font-size:11px;color:#94a3b8">${escapeHtml(it.desc)}</div>
          <button class="btn" data-buy="${it.id}">Mua</button>
        </div>
      `).join('')}
    </div>
    <div style="font-weight:700;color:#facc15;margin-top:8px">🔨 Mặc & Cường Hóa Trang Bị</div>
    <div class="grid-2">
      ${myGear.map((it) => `
        <div class="item-card">
          <div class="item-title"><span>${escapeHtml(it.name)} +${it.enhanceLevel}</span><span>${it.equippedSlot ? '✅ Đang mặc' : ''}</span></div>
          <div class="form-row">
            <button class="btn ${it.equippedSlot ? 'red' : 'green'}" data-eq="${it.id}">${it.equippedSlot ? 'Tháo' : 'Mặc'}</button>
            <button class="btn gold" data-enh="${it.id}">Đập +${it.enhanceLevel + 1}</button>
          </div>
        </div>
      `).join('') || '<p>Chưa có trang bị.</p>'}
    </div>
  `;

  panelBody.querySelectorAll('[data-buy]').forEach((b) => {
    b.onclick = async () => {
      try { await api('/api/shop/buy', 'POST', { itemId: b.dataset.buy, qty: 1 }); cityAudio.playCoin(); renderClothingAndForge(); } catch (e) { notify(e.message, 'pk'); }
    };
  });
  panelBody.querySelectorAll('[data-eq]').forEach((b) => {
    b.onclick = async () => { await api('/api/inventory/equip', 'POST', { invId: b.dataset.eq }); renderClothingAndForge(); };
  });
  panelBody.querySelectorAll('[data-enh]').forEach((b) => {
    b.onclick = async () => {
      try {
        const r = await api('/api/forge/enhance', 'POST', { invId: b.dataset.enh });
        cityAudio.playForge(r.result.success);
        notify(r.result.success ? `🔥 Đập thành công lên +${r.result.newLevel}!` : '💥 Thất bại!', r.result.success ? 'legend' : 'pk');
        renderClothingAndForge();
      } catch (e) { notify(e.message, 'pk'); }
    };
  });
}

function renderJobCenter() {
  const p = state.profile;
  panelTitle.textContent = '💼 Trung Tâm Việc Làm Thành Phố';
  panelBody.innerHTML = `<div class="grid-2">${state.jobs.map((j) => `
    <div class="item-card">
      <div class="item-title"><span>${escapeHtml(j.name)} ${p.jobId === j.id ? '✅' : ''}</span><span style="color:#4ade80">+$${j.basePay}</span></div>
      <div style="font-size:12px;color:#94a3b8">${escapeHtml(j.desc)} (Hồi: ${j.cooldownSec}s)</div>
      <button class="btn green" data-job="${j.id}">Làm Ca Ngay</button>
    </div>
  `).join('')}</div>`;
  panelBody.querySelectorAll('[data-job]').forEach((b) => {
    b.onclick = async () => {
      try {
        const r = await api('/api/job', 'POST', { jobId: b.dataset.job, mode: 'work' });
        cityAudio.playCoin();
        notify(`💼 Hoàn thành ca ${r.result.job.name}: +$${r.result.coinsEarned.toLocaleString()}!`, 'legend');
      } catch (e) { notify(e.message, 'pk'); }
    };
  });
}

function renderMissions() {
  const p = state.profile;
  panelTitle.textContent = '🎯 Nhiệm Vụ Thành Phố (Mission UI)';
  panelBody.innerHTML = `<div class="grid-2">${state.missions.map((m) => {
    const st = p.missions?.[m.id] || {};
    return `
      <div class="item-card">
        <div class="item-title"><span>${escapeHtml(m.title)}</span><span style="color:#facc15">+$${m.rewardCoins}</span></div>
        <div style="font-size:12px;color:#94a3b8">${escapeHtml(m.target)}</div>
        ${st.claimed ? '<span style="color:#4ade80;font-size:12px">✅ Đã nhận thưởng</span>' : `<button class="btn gold" data-mis="${m.id}">Nhận Thưởng</button>`}
      </div>
    `;
  }).join('')}</div>`;
  panelBody.querySelectorAll('[data-mis]').forEach((b) => {
    b.onclick = async () => {
      try {
        const r = await api('/api/mission/claim', 'POST', { missionId: b.dataset.mis });
        cityAudio.playLevelUp();
        notify(`🎯 Hoàn thành nhiệm vụ: +$${r.result.coinsEarned.toLocaleString()}!`);
        renderMissions();
      } catch (e) { notify(e.message, 'pk'); }
    };
  });
}

function renderCityMap() {
  panelTitle.textContent = '🗺️ Bản Đồ Thành Phố & Đặt GPS Waypoint';
  panelBody.innerHTML = `<div class="grid-2">${Object.values(state.zones || {}).map((z) => `
    <div class="item-card">
      <div class="item-title"><span>📍 ${escapeHtml(z.name)}</span><span>(${z.x}, ${z.z})</span></div>
      <div class="form-row">
        <button class="btn" data-wp-x="${z.x}" data-wp-z="${z.z}" data-wp-n="${escapeHtml(z.name)}">📌 Đặt GPS</button>
        <button class="btn ghost" data-tp-x="${z.x}" data-tp-z="${z.z}">⚡ Dịch Chuyển Nhanh</button>
      </div>
    </div>
  `).join('')}</div>`;
  panelBody.querySelectorAll('[data-wp-x]').forEach((b) => {
    b.onclick = () => {
      state.waypoint = { x: Number(b.dataset.wpX), z: Number(b.dataset.wpZ), label: b.dataset.wpN };
      notify(`📌 Đã đặt điểm GPS tới ${state.waypoint.label} (chấm vàng trên Minimap)!`);
      closePanel();
    };
  });
  panelBody.querySelectorAll('[data-tp-x]').forEach((b) => {
    b.onclick = () => {
      state.selfPos.x = Number(b.dataset.tpX);
      state.selfPos.z = Number(b.dataset.tpZ) + 4;
      state.selfPos.y = 0;
      notify('⚡ Đã dịch chuyển!');
      closePanel();
    };
  });
}

function renderInventoryAndFood() {
  const p = state.profile;
  panelTitle.textContent = '🎒 Túi Đồ, Thức Ăn, Giáp & Xăng';
  const shopConsumables = state.catalog.filter((c) => ['consumable', 'seed', 'fertilizer', 'feed', 'supply'].includes(c.category));

  panelBody.innerHTML = `
    <div style="font-weight:700;color:#4ade80">🍔 Cửa Hàng Tiện Lợi & Vật Tư</div>
    <div class="grid-2">
      ${shopConsumables.map((it) => `
        <div class="item-card">
          <div class="item-title"><span>${escapeHtml(it.name)}</span><span style="color:#facc15">$${it.price}</span></div>
          <div style="font-size:11px;color:#94a3b8">${escapeHtml(it.desc)}</div>
          <button class="btn" data-buy="${it.id}">Mua</button>
        </div>
      `).join('')}
    </div>
    <div style="font-weight:700;color:#38bdf8;margin-top:8px">🎒 Vật Phẩm Đang Có</div>
    <div class="grid-2">
      ${(p.inventory || []).map((it) => `
        <div class="item-card">
          <div class="item-title"><span>${escapeHtml(it.name)}</span><span>x${it.qty}</span></div>
          ${it.category === 'consumable' ? `<button class="btn green" data-use="${it.itemId}">Sử dụng</button>` : ''}
        </div>
      `).join('')}
    </div>
  `;
  panelBody.querySelectorAll('[data-buy]').forEach((b) => {
    b.onclick = async () => { try { await api('/api/shop/buy', 'POST', { itemId: b.dataset.buy, qty: 1 }); cityAudio.playCoin(); renderInventoryAndFood(); } catch (e) { notify(e.message, 'pk'); } };
  });
  panelBody.querySelectorAll('[data-use]').forEach((b) => {
    b.onclick = async () => { try { await api('/api/consume', 'POST', { itemId: b.dataset.use }); cityAudio.playWater(); notify('✅ Đã sử dụng vật phẩm!'); renderInventoryAndFood(); } catch (e) { notify(e.message, 'pk'); } };
  });
}

function renderFarm() {
  const p = state.profile;
  panelTitle.textContent = '🌾 Nông Trại Đô Thị';
  const seeds = p.inventory.filter((i) => i.category === 'seed');
  const ferts = p.inventory.filter((i) => i.category === 'fertilizer');
  const now = Date.now();
  let html = `
    <div class="item-card"><div class="form-row">
      <select id="sel-seed">${seeds.map((s) => `<option value="${s.itemId}">${s.name} (x${s.qty})</option>`).join('') || '<option value="">Mua hạt ở Túi & Đồ Ăn</option>'}</select>
      <select id="sel-fert">${ferts.map((f) => `<option value="${f.itemId}">${f.name} (x${f.qty})</option>`).join('') || '<option value="">Không có phân</option>'}</select>
      <button class="btn" id="f-water">💧 Tưới tất cả</button>
      <button class="btn green" id="f-harv">🧺 Thu hoạch hết</button>
      <button class="btn gold" id="f-exp">➕ Mở ô đất</button>
    </div></div><div class="grid-2">`;
  for (let i = 0; i < p.farmSlots; i++) {
    const f = p.farms.find((x) => x.plotIdx === i);
    if (!f) html += `<div class="item-card"><div class="item-title"><span>Ô #${i + 1} Trống</span></div><button class="btn green" data-pl="${i}">Gieo hạt</button></div>`;
    else {
      const def = state.catalog.find((c) => c.id === f.seedId);
      const sec = Math.max(0, Math.ceil((f.readyAt - now) / 1000));
      html += `<div class="item-card"><div class="item-title"><span>${escapeHtml(def?.name || f.seedId)} ${f.mutated ? '🌟' : ''}</span><span>${sec === 0 || p.godMode ? '✅ CHÍN' : `${sec}s`}</span></div>${sec > 0 && !p.godMode ? `<button class="btn" data-ft="${i}">Bón phân</button>` : `<button class="btn gold" data-hv="${i}">Thu hoạch</button>`}</div>`;
    }
  }
  panelBody.innerHTML = `${html}</div>`;
  document.getElementById('f-water').onclick = async () => { await api('/api/farm/water', 'POST', {}); cityAudio.playWater(); renderFarm(); };
  document.getElementById('f-harv').onclick = async () => { try { const r = await api('/api/farm/harvest', 'POST', {}); cityAudio.playHarvest(); notify(`🌾 +$${r.result.coinsEarned.toLocaleString()}`); renderFarm(); } catch (e) { notify(e.message, 'pk'); } };
  document.getElementById('f-exp').onclick = async () => { try { await api('/api/farm/expand', 'POST', {}); renderFarm(); } catch (e) { notify(e.message, 'pk'); } };
  panelBody.querySelectorAll('[data-pl]').forEach((b) => { b.onclick = async () => { try { await api('/api/farm/plant', 'POST', { plotIdx: Number(b.dataset.pl), seedId: document.getElementById('sel-seed').value }); renderFarm(); } catch (e) { notify(e.message, 'pk'); } }; });
  panelBody.querySelectorAll('[data-ft]').forEach((b) => { b.onclick = async () => { try { await api('/api/farm/fertilize', 'POST', { plotIdx: Number(b.dataset.ft), fertilizerId: document.getElementById('sel-fert').value }); renderFarm(); } catch (e) { notify(e.message, 'pk'); } }; });
  panelBody.querySelectorAll('[data-hv]').forEach((b) => { b.onclick = async () => { try { const r = await api('/api/farm/harvest', 'POST', { plotIdx: Number(b.dataset.hv) }); cityAudio.playHarvest(); notify(`+$${r.result.coinsEarned}`); renderFarm(); } catch (e) { notify(e.message, 'pk'); } }; });
}

function renderAnimals() {
  const p = state.profile;
  panelTitle.textContent = '🐾 Chăn Nuôi 3 Hệ (Trên Trời / Mặt Đất / Dưới Nước)';
  const defs = state.catalog.filter((c) => c.category === 'animal');
  const now = Date.now();
  panelBody.innerHTML = `
    <div class="form-row">
      <button class="btn green" id="an-feed">🍖 Cho ăn tất cả</button>
      <button class="btn gold" id="an-col">🥚 Thu sản phẩm hết</button>
    </div>
    <div class="grid-2">${defs.map((a) => `
      <div class="item-card">
        <div class="item-title"><span>${a.habitat === 'sky' ? '🕊️' : a.habitat === 'land' ? '🐄' : '🐟'} ${a.name}</span><span style="color:#facc15">$${a.price}</span></div>
        <button class="btn" data-buy-an="${a.id}" data-hab="${a.habitat}">Thả nuôi</button>
      </div>
    `).join('')}</div>
    <div class="grid-2">${(p.animals || []).map((a) => {
      const def = state.catalog.find((c) => c.id === a.animalId);
      const sec = Math.max(0, Math.ceil((a.readyAt - now) / 1000));
      return `
        <div class="item-card">
          <div class="item-title"><span>${def?.name || a.animalId} ${a.mutated ? '🌟' : ''}</span><span>${sec === 0 || p.godMode ? '✅ Lớn' : `${sec}s`}</span></div>
          <div class="form-row">
            ${sec === 0 || p.godMode ? `<button class="btn gold" data-sell-an="${a.id}" data-mode="sell">Bán</button><button class="btn green" data-sell-an="${a.id}" data-mode="pet">Giữ Pet</button>` : ''}
          </div>
        </div>
      `;
    }).join('')}</div>
  `;
  document.getElementById('an-feed').onclick = async () => { try { await api('/api/animals/feed', 'POST', {}); cityAudio.playAnimal('sky'); renderAnimals(); } catch (e) { notify(e.message, 'pk'); } };
  document.getElementById('an-col').onclick = async () => { try { const r = await api('/api/animals/collect', 'POST', {}); cityAudio.playCoin(); notify(`+$${r.result.coinsEarned}`); renderAnimals(); } catch (e) { notify(e.message, 'pk'); } };
  panelBody.querySelectorAll('[data-buy-an]').forEach((b) => { b.onclick = async () => { try { await api('/api/animals/buy', 'POST', { animalId: b.dataset.buyAn }); cityAudio.playAnimal(b.dataset.hab); renderAnimals(); } catch (e) { notify(e.message, 'pk'); } }; });
  panelBody.querySelectorAll('[data-sell-an]').forEach((b) => { b.onclick = async () => { try { await api('/api/animals/sell', 'POST', { animalRowId: Number(b.dataset.sellAn), mode: b.dataset.mode }); renderAnimals(); } catch (e) { notify(e.message, 'pk'); } }; });
}

function openPlayerInteractionModal(targetUid) {
  const u = state.onlineUsers.get(String(targetUid));
  if (!u) return;
  modalBackdrop.classList.add('open');
  panelTitle.textContent = `👤 Cư Dân: ${u.name}`;
  panelBody.innerHTML = `
    <div class="item-card">
      <div class="item-title"><span>${u.isAdmin ? '👑 ' : ''}${escapeHtml(u.name)} [Lv.${u.level}]</span><span>⚔️ LC: ${u.combatPower}</span></div>
      <div class="form-row">
        <input type="number" id="pk-bet" value="0" min="0" style="width:120px" />
        <button class="btn red" id="p-pk-live">⚔️ PK Real-time</button>
        <button class="btn gold" id="p-pk-auto">⚡ PK Nhanh</button>
        <button class="btn green" id="p-trade">🤝 Trade 1-1</button>
        <button class="btn ghost" id="p-visit">🌾 Thăm/Trộm Vườn</button>
      </div>
    </div>
  `;
  document.getElementById('p-pk-live').onclick = () => { sendWs('duel_invite', { targetId: u.userId, betCoins: Number(document.getElementById('pk-bet').value) || 0 }); closePanel(); };
  document.getElementById('p-pk-auto').onclick = async () => { try { const r = await api('/api/pk/auto', 'POST', { targetId: u.userId, betCoins: Number(document.getElementById('pk-bet').value) || 0 }); notify(`⚔️ ${r.result.winner.name} thắng!`, 'pk'); } catch (e) { notify(e.message, 'pk'); } };
  document.getElementById('p-trade').onclick = () => { sendWs('trade_invite', { targetId: u.userId }); closePanel(); };
  document.getElementById('p-visit').onclick = async () => {
    try {
      const r = await api('/api/neighbor/interact', 'POST', { targetId: u.userId, mode: 'help' });
      notify(`💧 Tưới phụ vườn ${r.result.targetName}: +$${r.result.coinsEarned}!`);
    } catch (e) { notify(e.message, 'pk'); }
  };
}

function renderPlayersAndPk() {
  panelTitle.textContent = '👥 Cư Dân Online & Đấu Trường PK';
  panelBody.innerHTML = `<div class="grid-2">${Array.from(state.onlineUsers.values()).map((u) => `
    <div class="item-card">
      <div class="item-title"><span>${u.isAdmin ? '👑 ' : ''}${escapeHtml(u.name)}</span><span>⚔️ ${u.combatPower}</span></div>
      <button class="btn" data-pick="${u.userId}">Tương tác / PK / Trade</button>
    </div>
  `).join('') || '<p>Chưa có cư dân khác online.</p>'}</div>`;
  panelBody.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => openPlayerInteractionModal(b.dataset.pick); });
}

async function renderMarket() {
  panelTitle.textContent = '🏪 Chợ Trời P2P';
  const res = await api('/api/market');
  const sellable = (state.profile.inventory || []).filter((i) => !i.equippedSlot);
  panelBody.innerHTML = `
    <div class="item-card"><div class="form-row">
      <select id="mk-i">${sellable.map((i) => `<option value="${i.id}">${i.name}</option>`).join('') || '<option value="">Trống</option>'}</select>
      <input type="number" id="mk-p" value="1000" min="100" style="width:110px" />
      <button class="btn gold" id="mk-go">Treo bán</button>
    </div></div>
    <div class="grid-2">${res.listings.map((l) => `
      <div class="item-card">
        <div class="item-title"><span>${escapeHtml(l.itemName)}</span><span style="color:#facc15">$${l.price.toLocaleString()}</span></div>
        <div style="font-size:11px;color:#94a3b8">Bán bởi: ${escapeHtml(l.sellerName)}</div>
        ${String(l.sellerId) === String(state.profile.userId) ? `<button class="btn red" data-mkc="${l.id}">Hủy</button>` : `<button class="btn green" data-mkb="${l.id}">Mua</button>`}
      </div>
    `).join('') || '<p>Chợ trống.</p>'}</div>
  `;
  document.getElementById('mk-go').onclick = async () => { try { await api('/api/market/list', 'POST', { invId: document.getElementById('mk-i').value, price: document.getElementById('mk-p').value }); renderMarket(); } catch (e) { notify(e.message, 'pk'); } };
  panelBody.querySelectorAll('[data-mkb]').forEach((b) => { b.onclick = async () => { try { await api('/api/market/buy', 'POST', { listingId: Number(b.dataset.mkb) }); cityAudio.playCoin(); renderMarket(); } catch (e) { notify(e.message, 'pk'); } }; });
  panelBody.querySelectorAll('[data-mkc]').forEach((b) => { b.onclick = async () => { await api('/api/market/cancel', 'POST', { listingId: Number(b.dataset.mkc) }); renderMarket(); }; });
}

async function renderLeaderboard(category = 'pk', period = 'week') {
  panelTitle.textContent = '🏆 Đua Top Tuần / Tháng / Năm';
  const res = await api(`/api/leaderboard?category=${category}&period=${period}`);
  const d = res.data;
  panelBody.innerHTML = `
    <div class="form-row">
      ${[['pk', '⚔️ PK'], ['farm', '🌾 Nuôi Trồng'], ['income', '💰 Phú Hộ'], ['fashion', '✨ Thời Trang']].map(([c, n]) => `<button class="btn ${category === c ? 'gold' : 'ghost'}" data-lc="${c}">${n}</button>`).join('')}
      ${[['week', 'Tuần'], ['month', 'Tháng'], ['year', 'Năm']].map(([p, n]) => `<button class="btn ${period === p ? '' : 'ghost'}" data-lp="${p}">${n}</button>`).join('')}
    </div>
    <div class="grid-2">${d.entries.map((e) => `<div class="item-card"><div class="item-title"><span>#${e.rank} ${escapeHtml(e.userName)}</span><span>${Number(e.score).toLocaleString()}đ</span></div></div>`).join('') || '<p>Chưa có dữ liệu kỳ này.</p>'}</div>
  `;
  panelBody.querySelectorAll('[data-lc]').forEach((b) => { b.onclick = () => renderLeaderboard(b.dataset.lc, period); });
  panelBody.querySelectorAll('[data-lp]').forEach((b) => { b.onclick = () => renderLeaderboard(category, b.dataset.lp); });
}

function renderMailAndAfk() {
  const p = state.profile;
  panelTitle.textContent = '📩 Điểm Danh, Quà AFK & Hòm Thư';
  panelBody.innerHTML = `
    <div class="form-row">
      <button class="btn gold" id="m-daily">📅 Điểm Danh</button>
      <button class="btn green" id="m-afk">⏳ Quà AFK</button>
      <button class="btn" id="m-claim">📬 Nhận Thư (${p.unreadMailCount})</button>
    </div>
    <div class="grid-2">${(p.mails || []).map((m) => `<div class="item-card"><b>${escapeHtml(m.title)}</b><div style="font-size:12px">${escapeHtml(m.body)}</div></div>`).join('') || '<p>Trống.</p>'}</div>
  `;
  document.getElementById('m-daily').onclick = async () => { try { const r = await api('/api/daily', 'POST', {}); notify(`+$${r.result.coinsEarned}`); renderMailAndAfk(); } catch (e) { notify(e.message, 'pk'); } };
  document.getElementById('m-afk').onclick = async () => { try { const r = await api('/api/afk', 'POST', {}); notify(`+$${r.result.coinsEarned}`); renderMailAndAfk(); } catch (e) { notify(e.message, 'pk'); } };
  document.getElementById('m-claim').onclick = async () => { try { const r = await api('/api/mail/claim', 'POST', {}); notify(`Nhận ${r.result.count} thư!`); renderMailAndAfk(); } catch (e) { notify(e.message, 'pk'); } };
}

async function renderGmAdminPanel() {
  panelTitle.textContent = '👑 GM ADMIN PANEL (KHÔNG GIỚI HẠN)';
  const res = await api('/api/admin/dashboard');
  const d = res.dashboard;
  panelBody.innerHTML = `
    <div class="item-card"><div class="form-row">
      <button class="btn gold" id="gm-god">God Mode: ${state.profile.godMode ? 'BẬT' : 'TẮT'}</button>
      <button class="btn red" id="gm-maint">Bảo trì: ${d.worldState.maintenance ? 'BẬT' : 'TẮT'}</button>
      <button class="btn green" id="gm-buff">x2 Toàn Server (30p)</button>
      <button class="btn" id="gm-top">Chốt Top Tuần</button>
    </div></div>
    <div class="item-card"><div class="form-row">
      <select id="gm-t">${d.players.map((p) => `<option value="${p.userId}">${escapeHtml(p.name)} ($${p.coins})</option>`).join('')}</select>
      <input type="number" id="gm-c" placeholder="+Tiền" style="width:100px" />
      <button class="btn" id="gm-go">Cấp Tiền</button>
      <input type="text" id="gm-np" placeholder="Đổi mật khẩu mới..." style="width:150px" />
      <button class="btn gold" id="gm-rp">Đặt MK</button>
    </div></div>
  `;
  document.getElementById('gm-god').onclick = async () => { await api('/api/admin/action', 'POST', { action: 'toggle_god_mode', payload: {} }); renderGmAdminPanel(); };
  document.getElementById('gm-maint').onclick = async () => { await api('/api/admin/action', 'POST', { action: 'world_control', payload: { maintenance: !d.worldState.maintenance } }); renderGmAdminPanel(); };
  document.getElementById('gm-buff').onclick = async () => { await api('/api/admin/action', 'POST', { action: 'world_control', payload: { buffType: 'all', buffMinutes: 30 } }); renderGmAdminPanel(); };
  document.getElementById('gm-top').onclick = async () => { await api('/api/admin/action', 'POST', { action: 'settle_season', payload: { periodType: 'week' } }); notify('🏆 Đã chốt Top Tuần!'); };
  document.getElementById('gm-go').onclick = async () => { await api('/api/admin/action', 'POST', { action: 'set_player_stats', payload: { targetId: document.getElementById('gm-t').value, addCoins: document.getElementById('gm-c').value } }); renderGmAdminPanel(); };
  document.getElementById('gm-rp').onclick = async () => { await api('/api/admin/action', 'POST', { action: 'reset_password', payload: { targetId: document.getElementById('gm-t').value, newPassword: document.getElementById('gm-np').value } }); notify('🔐 Đã đặt lại mật khẩu!'); };
}

function renderLiveDuelModal(duel) {
  modalBackdrop.classList.add('open');
  panelTitle.textContent = `⚔️ LÔI ĐÀI PK LIVE: ${duel.p1Stats.name} vs ${duel.p2Stats.name}`;
  panelBody.innerHTML = `
    <div class="grid-2">
      <div class="item-card"><b>${escapeHtml(duel.p1Stats.name)}</b><div id="d-p1">HP: ${duel.p1Stats.curHp}/${duel.p1Stats.maxHp}</div></div>
      <div class="item-card"><b>${escapeHtml(duel.p2Stats.name)}</b><div id="d-p2">HP: ${duel.p2Stats.curHp}/${duel.p2Stats.maxHp}</div></div>
    </div>
    <div id="d-log" class="item-card" style="min-height:80px;max-height:140px;overflow-y:auto"></div>
    <div class="form-row">
      <button class="btn red" id="d-a">⚔️ Đánh</button>
      <button class="btn gold" id="d-s">🔥 Chiêu Cuối</button>
      <button class="btn green" id="d-h">💚 Hồi Máu</button>
    </div>
  `;
  document.getElementById('d-a').onclick = () => sendWs('duel_action', { duelId: duel.id, move: 'attack' });
  document.getElementById('d-s').onclick = () => sendWs('duel_action', { duelId: duel.id, move: 'skill' });
  document.getElementById('d-h').onclick = () => sendWs('duel_action', { duelId: duel.id, move: 'heal' });
}

function renderLiveTradeModal(tr) {
  modalBackdrop.classList.add('open');
  const isA = tr.a.userId === state.profile.userId;
  const mine = isA ? tr.a : tr.b;
  const theirs = isA ? tr.b : tr.a;
  panelTitle.textContent = `🤝 Trade 1-1: ${mine.name} ↔ ${theirs.name}`;
  panelBody.innerHTML = `
    <div class="grid-2">
      <div class="item-card">
        <b>Của bạn (${mine.locked ? '🔒 Khóa' : '🔓 Chọn'})</b>
        <input type="number" id="tr-c" value="${mine.coins}" min="0" />
        <button class="btn" id="tr-u">Cập nhật</button>
        <button class="btn gold" id="tr-l">🔒 Khóa</button>
        ${tr.a.locked && tr.b.locked ? '<button class="btn green" id="tr-ok">✅ Xác nhận</button>' : ''}
      </div>
      <div class="item-card">
        <b>Đối phương (${theirs.locked ? '🔒 Khóa' : '🔓 Chọn'})</b>
        <div>Tiền: $${theirs.coins.toLocaleString()}</div>
      </div>
    </div>
    <button class="btn red" id="tr-x">Hủy</button>
  `;
  document.getElementById('tr-u').onclick = () => sendWs('trade_update', { tradeId: tr.id, coins: Number(document.getElementById('tr-c').value) || 0, invIds: [] });
  document.getElementById('tr-l').onclick = () => sendWs('trade_lock', { tradeId: tr.id });
  const okb = document.getElementById('tr-ok');
  if (okb) okb.onclick = () => sendWs('trade_confirm', { tradeId: tr.id });
  document.getElementById('tr-x').onclick = () => sendWs('trade_cancel', { tradeId: tr.id });
}

// === WEBSOCKET SYNC ===
function connectWs() {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${window.location.host}/ws?token=${encodeURIComponent(SESSION_TOKEN)}`);
  state.ws = ws;
  ws.onmessage = async (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    const { type, payload } = msg;
    if (type === 'presence_snapshot') {
      payload.players.forEach((p) => upsertRemoteRig(p));
      document.getElementById('hud-online').textContent = `🟢 ${1 + state.onlineUsers.size} Online`;
    } else if (type === 'player_join') {
      upsertRemoteRig(payload.player);
      document.getElementById('hud-online').textContent = `🟢 ${1 + state.onlineUsers.size} Online`;
      notify(`👋 ${payload.player.name} vừa vào thành phố!`);
    } else if (type === 'player_update') {
      upsertRemoteRig(payload);
    } else if (type === 'player_move') {
      const r = state.remoteRigs.get(String(payload.userId));
      if (r) {
        r.targetPos.set(payload.x, payload.y, payload.z);
        r.targetRy = payload.ry;
        r.anim = payload.anim;
      }
      const u = state.onlineUsers.get(String(payload.userId));
      if (u) Object.assign(u, payload);
    } else if (type === 'player_leave') {
      removeRemoteRig(payload.userId);
      document.getElementById('hud-online').textContent = `🟢 ${1 + state.onlineUsers.size} Online`;
    } else if (type === 'world_chat') {
      appendChatLine(payload);
      cityAudio.playChat();
      const r = state.remoteRigs.get(String(payload.userId));
      if (r) r.rig.showBubble(payload.text);
    } else if (type === 'world_toast') {
      notify(payload.message, payload.kind || 'info');
    } else if (type === 'voice_state') {
      const u = state.onlineUsers.get(String(payload.userId));
      if (u) u.speaking = payload.speaking;
      const r = state.remoteRigs.get(String(payload.userId));
      if (r) r.rig.voicePlane.setEnabled(Boolean(payload.speaking));
    } else if (['rtc_offer', 'rtc_answer', 'rtc_ice'].includes(type)) {
      voiceMgr.handleSignal(type, payload);
    } else if (type === 'voice_clip') {
      voiceMgr.playIncomingClip(payload);
    } else if (type === 'duel_invite') {
      if (confirm(`⚔️ ${payload.fromName} mời bạn PK Real-time (Cược: $${payload.betCoins}). Chấp nhận?`)) sendWs('duel_accept', { duelId: payload.duelId });
      else sendWs('duel_decline', { duelId: payload.duelId });
    } else if (type === 'duel_start') {
      cityAudio.playGong();
      renderLiveDuelModal(payload);
    } else if (type === 'duel_update') {
      const p1 = document.getElementById('d-p1');
      const p2 = document.getElementById('d-p2');
      const log = document.getElementById('d-log');
      if (p1) p1.textContent = `HP: ${payload.p1Hp}/${payload.p1MaxHp}`;
      if (p2) p2.textContent = `HP: ${payload.p2Hp}/${payload.p2MaxHp}`;
      if (log) { log.innerHTML += `<div>${escapeHtml(payload.actionText)}</div>`; log.scrollTop = log.scrollHeight; }
    } else if (type === 'duel_end') {
      notify(`🏆 ${payload.winnerName} đã chiến thắng PK!`, 'legend');
      closePanel();
      await api('/api/bootstrap');
    } else if (type === 'trade_invite') {
      if (confirm(`🤝 ${payload.fromName} mời Trade 1-1. Mở giao dịch?`)) sendWs('trade_accept', { tradeId: payload.tradeId });
      else sendWs('trade_cancel', { tradeId: payload.tradeId });
    } else if (type === 'trade_state') {
      renderLiveTradeModal(payload);
    } else if (type === 'trade_closed' || type === 'trade_done') {
      notify(payload.reason || payload.message);
      closePanel();
      await api('/api/bootstrap');
    }
  };
  ws.onclose = () => {
    if (SESSION_TOKEN) setTimeout(connectWs, 3000);
  };
}

// === MAIN SIMULATION LOOP ===
let lastNetSend = 0;
let lastVoiceTick = 0;

function startRenderLoop() {
  const { engine, scene, camera, hemiLight, sunLight, world } = sceneRef;

  engine.runRenderLoop(() => {
    try {
      const dt = Math.min(0.05, Math.max(0.001, engine.getDeltaTime() / 1000));
      const nowMs = performance.now();
      const t = nowMs / 1000;

      // Day/Night Cycle & Weather
      const cyclePhase = settings.weatherMode === 'night' || settings.weatherMode === 'rain' ? 0.85 : settings.weatherMode === 'clear' ? 0.25 : ((t / 90) + 0.35) % 1;
      const isNight = cyclePhase > 0.55;
      sunLight.intensity = isNight ? 0.45 : 2.3;
      hemiLight.intensity = isNight ? 0.45 : 1.05;
      scene.clearColor = isNight ? new BABYLON.Color4(0.05, 0.08, 0.16, 1) : new BABYLON.Color4(0.45, 0.72, 0.94, 1);
      scene.fogColor = isNight ? new BABYLON.Color3(0.06, 0.09, 0.16) : new BABYLON.Color3(0.55, 0.76, 0.92);
      world.rainSystem.emitRate = settings.weatherMode === 'rain' ? 950 : 0;

      const hour = Math.floor(cyclePhase * 24);
      document.getElementById('hud-time').textContent = `${settings.weatherMode === 'rain' ? '🌧️' : isNight ? '🌙' : '☀️'} ${String(hour).padStart(2, '0')}:00`;

    world.animatedUpdates.forEach((fn) => fn(t, dt, { isNight }));

    // Animate 3-habitat animals
    state.animatedAnimals.forEach((item) => {
      const a = t * item.speed + item.phase;
      const x = item.center.x + Math.cos(a) * item.radius;
      const z = item.center.z + Math.sin(a) * item.radius;
      const y = item.center.y + (item.habitat === 'sky' ? Math.sin(t * 2.5 + item.phase) * 0.6 : 0);
      item.meshObj.root.position.set(x, y, z);
      item.meshObj.animate(t);
    });

    // Player / Vehicle Physics
    let anim = 'idle';
    const fwd = keys.has(settings.keys.forward) || keys.has('arrowup') || touchState.up;
    const bwd = keys.has(settings.keys.backward) || keys.has('arrowdown') || touchState.down;
    const lft = keys.has(settings.keys.left) || keys.has('arrowleft') || touchState.left;
    const rgt = keys.has(settings.keys.right) || keys.has('arrowright') || touchState.right;

    if (state.driving && state.selfVehicleMesh) {
      const vDef = state.vehicles.find((v) => v.id === state.profile.activeVehicleId) || { maxSpeed: 28, accel: 18, handling: 2.5 };
      const braking = keys.has(' ');
      if (fwd) state.vehSpeed = Math.min(vDef.maxSpeed, state.vehSpeed + vDef.accel * dt);
      else if (bwd) state.vehSpeed = Math.max(-10, state.vehSpeed - vDef.accel * 0.8 * dt);
      else state.vehSpeed *= Math.max(0, 1 - 1.5 * dt);

      if (braking) {
        state.vehSpeed *= Math.max(0, 1 - 6 * dt);
        if (Math.abs(state.vehSpeed) > 6) cityAudio.playTireScreech();
      }

      const steerInput = (rgt ? 1 : 0) - (lft ? 1 : 0);
      state.vehSteer = steerInput;
      if (Math.abs(state.vehSpeed) > 0.5) {
        state.selfPos.ry += steerInput * vDef.handling * dt * (state.vehSpeed >= 0 ? 1 : -1);
      }
      state.selfPos.x = Math.max(-90, Math.min(90, state.selfPos.x + Math.sin(state.selfPos.ry) * state.vehSpeed * dt));
      state.selfPos.z = Math.max(-90, Math.min(90, state.selfPos.z + Math.cos(state.selfPos.ry) * state.vehSpeed * dt));
      state.selfVehicleMesh.root.position.set(state.selfPos.x, 0.16, state.selfPos.z);
      state.selfVehicleMesh.root.rotation.y = state.selfPos.ry;
      state.selfVehicleMesh.animate(state.vehSpeed, state.vehSteer, braking || bwd, t);

      cityAudio.updateEngine(Math.abs(state.vehSpeed) / vDef.maxSpeed, true);
      document.getElementById('hud-speed').textContent = Math.abs(Math.round(state.vehSpeed * 3.6));
      anim = 'drive';
    } else {
      let mx = (rgt ? 1 : 0) - (lft ? 1 : 0);
      let mz = (fwd ? 1 : 0) - (bwd ? 1 : 0);
      if (mx !== 0 || mz !== 0) {
        const len = Math.hypot(mx, mz);
        mx /= len;
        mz /= len;
        const sin = Math.sin(state.camYaw);
        const cos = Math.cos(state.camYaw);
        const wx = mx * cos + mz * sin;
        const wz = mz * cos - mx * sin;
        const sprint = keys.has(settings.keys.sprint);
        const spd = sprint ? 11.5 : 6.2;
        const nx = Math.max(-90, Math.min(90, state.selfPos.x + wx * spd * dt));
        const nz = Math.max(-90, Math.min(90, state.selfPos.z + wz * spd * dt));

        // Kiểm tra va chạm tòa nhà
        const hitWall = world.colliders.some((c) => nx > c.minX - 0.6 && nx < c.maxX + 0.6 && nz > c.minZ - 0.6 && nz < c.maxZ + 0.6);
        if (!hitWall) {
          state.selfPos.x = nx;
          state.selfPos.z = nz;
        }
        state.selfPos.ry = Math.atan2(wx, wz);
        anim = sprint ? 'sprint' : 'walk';
        if (state.selfPos.onGround) cityAudio.playStep(sprint);
      }

      if (!state.selfPos.onGround) {
        state.selfPos.vy -= 22 * dt;
        state.selfPos.y += state.selfPos.vy * dt;
        if (state.selfPos.y <= 0) {
          state.selfPos.y = 0;
          state.selfPos.vy = 0;
          state.selfPos.onGround = true;
        } else {
          anim = state.selfPos.vy > 0 ? 'jump' : 'fall';
        }
      }
    }

    if (state.selfRig) {
      state.selfRig.root.position.set(state.selfPos.x, state.selfPos.y, state.selfPos.z);
      state.selfRig.root.rotation.y = state.selfPos.ry;
      state.selfRig.animate(anim, t, dt, state.driving);
    }

    for (const r of state.remoteRigs.values()) {
      r.rig.root.position = BABYLON.Vector3.Lerp(r.rig.root.position, r.targetPos, Math.min(1, dt * 10));
      r.rig.root.rotation.y = r.targetRy;
      r.rig.animate(r.anim, t, dt, Boolean(r.drivingVehicleId));
      if (r.vehMesh) {
        r.vehMesh.root.position.copyFrom(r.rig.root.position);
        r.vehMesh.root.position.y = 0.16;
        r.vehMesh.root.rotation.y = r.targetRy;
      }
    }

    // GTA Camera System (3rd Person 360° + Camera Collision + 1st Person + Driving Offset)
    const headTarget = new BABYLON.Vector3(state.selfPos.x, state.selfPos.y + 1.65, state.selfPos.z);
    if (state.camMode === 'first' && !state.driving) {
      camera.position.copyFrom(headTarget);
      const lookDir = new BABYLON.Vector3(
        Math.sin(state.camYaw) * Math.cos(state.camPitch),
        -Math.sin(state.camPitch),
        Math.cos(state.camYaw) * Math.cos(state.camPitch)
      );
      camera.setTarget(headTarget.add(lookDir));
    } else {
      const dist = state.driving ? Math.max(state.camDist, 10.5) : state.camDist;
      const desiredOffset = new BABYLON.Vector3(
        -Math.sin(state.camYaw) * Math.cos(state.camPitch) * dist,
        Math.sin(state.camPitch) * dist,
        -Math.cos(state.camYaw) * Math.cos(state.camPitch) * dist
      );
      let desiredPos = headTarget.add(desiredOffset);
      if (desiredPos.y < 0.7) desiredPos.y = 0.7;

      // Camera Collision Obstruction Raycast
      const rayDir = desiredPos.subtract(headTarget);
      const rayLen = rayDir.length();
      const ray = new BABYLON.Ray(headTarget, rayDir.normalize(), rayLen);
      const hit = scene.pickWithRay(ray, (m) => m.name.startsWith('sky_') || m.name.startsWith('apt_') || m.name.startsWith('shop_') || m.name.startsWith('hall_'));
      if (hit?.hit && hit.distance < rayLen) {
        desiredPos = headTarget.add(rayDir.normalize().scale(Math.max(1.2, hit.distance - 0.5)));
      }

      camera.position = BABYLON.Vector3.Lerp(camera.position, desiredPos, Math.min(1, dt * 12));
      camera.setTarget(headTarget);
    }

    if (nowMs - lastNetSend > 68) {
      lastNetSend = nowMs;
      sendWs('move', {
        x: Number(state.selfPos.x.toFixed(2)),
        y: Number(state.selfPos.y.toFixed(2)),
        z: Number(state.selfPos.z.toFixed(2)),
        ry: Number(state.selfPos.ry.toFixed(2)),
        anim,
        drivingVehicleId: state.driving ? state.profile?.activeVehicleId : '',
      });
      drawMinimap();
      updateNearbyPrompt();
    }

      if (nowMs - lastVoiceTick > 350 && state.profile) {
        lastVoiceTick = nowMs;
        voiceMgr.updateProximityVolumes(state.selfPos, state.onlineUsers, state.profile.userId);
      }

      scene.render();
    } catch (loopErr) {
      console.error('[CITY RenderLoop Error]', loopErr);
    }
  });
}

async function bootGame() {
  saveSettings();
  const data = await api('/api/bootstrap');
  state.catalog = data.catalog || [];
  state.vehicles = data.vehicles || [];
  state.jobs = data.jobs || [];
  state.missions = data.missions || [];
  state.zones = data.zones || {};
  state.profile = data.profile;
  state.selfPos.x = data.profile.position.x || 0;
  state.selfPos.z = data.profile.position.z || 12;

  await initBabylonScene();
  updateHud();
  rebuildSelfRig();
  rebuildWorldEntities();
  (data.onlineUsers || []).forEach((u) => upsertRemoteRig(u));
  document.getElementById('hud-online').textContent = `🟢 ${1 + state.onlineUsers.size} Online`;
  connectWs();
  await applyMicModeUI();
  startRenderLoop();

  if (!data.profile.characterCreated) {
    renderCharacterCreator();
    modalBackdrop.classList.add('open');
  } else {
    // Khóa con trỏ chuột ngay khi vừa bấm đăng nhập (user gesture còn hiệu lực)
    lockCursor();
  }
}

// Nếu đã đăng nhập trong phiên tab hiện tại -> vào thẳng, ngược lại hiện màn hình nhập mật khẩu!
if (SESSION_TOKEN) {
  document.getElementById('login-overlay').style.display = 'none';
  bootGame().catch((err) => {
    console.error('[CITY BOOT ERROR]', err);
    document.getElementById('login-error').textContent = err?.message || String(err);
    document.getElementById('login-overlay').style.display = 'flex';
  });
}
