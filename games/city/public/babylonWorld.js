// Babylon.js WebGL2 / WebGPU PBR Engine, Realistic Urban City, GLB Loader, Sculpted Vehicles & Humanoid Rigs

const glbAvailabilityCache = new Map();

async function checkAssetExists(url) {
  if (!url) return false;
  if (glbAvailabilityCache.has(url)) return glbAvailabilityCache.get(url);
  try {
    const res = await fetch(url, { method: 'HEAD' });
    const ok = res.ok;
    glbAvailabilityCache.set(url, ok);
    return ok;
  } catch {
    glbAvailabilityCache.set(url, false);
    return false;
  }
}

export async function createBabylonEngine(canvas, preferWebGPU = false) {
  canvas.width = window.innerWidth || 1280;
  canvas.height = window.innerHeight || 720;

  if (preferWebGPU && navigator.gpu && BABYLON.WebGPUEngine) {
    try {
      const supported = await BABYLON.WebGPUEngine.IsSupportedAsync;
      if (supported) {
        const gpuEngine = new BABYLON.WebGPUEngine(canvas, {
          antialias: true,
          adaptToDeviceRatio: true,
          powerPreference: 'high-performance',
        });
        await Promise.race([
          gpuEngine.initAsync(),
          new Promise((_, rej) => setTimeout(() => rej(new Error('WebGPU init timeout')), 3500)),
        ]);
        gpuEngine.resize();
        return { engine: gpuEngine, backend: 'WebGPU' };
      }
    } catch {
      // Fallback sang WebGL 2
    }
  }
  const glEngine = new BABYLON.Engine(canvas, true, {
    preserveDrawingBuffer: false,
    stencil: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  glEngine.resize();
  return { engine: glEngine, backend: glEngine.webGLVersion >= 2 ? 'WebGL 2' : 'WebGL 1' };
}

// Tạo texture PBR (Albedo + Bump/Normal + Roughness/Metallic) không cần ảnh ngoài
function createAsphaltTextures(scene) {
  const size = 512;
  const albedo = new BABYLON.DynamicTexture('asphaltTex', size, scene, true);
  const ctx = albedo.getContext();
  ctx.fillStyle = '#252932';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 30 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }
  albedo.update();
  albedo.uScale = 12;
  albedo.vScale = 12;

  const bump = new BABYLON.DynamicTexture('asphaltBump', 256, scene, true);
  const bCtx = bump.getContext();
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    const g = 100 + Math.floor(Math.random() * 56);
    bCtx.fillStyle = `rgb(${g},${g},${g})`;
    bCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  bump.update();
  bump.uScale = 12;
  bump.vScale = 12;
  return { albedo, bump };
}

function createFacadeTexture(scene, baseColor = '#1e293b', glassColor = '#38bdf8', cols = 6, rows = 10) {
  const tex = new BABYLON.DynamicTexture(`facade_${baseColor}_${rows}`, 512, scene, true);
  const ctx = tex.getContext();
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 512);
  const padX = 512 / cols;
  const padY = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lit = Math.random() > 0.25;
      ctx.fillStyle = lit ? glassColor : '#0f172a';
      ctx.fillRect(c * padX + 8, r * padY + 6, padX - 16, padY - 12);
    }
  }
  tex.update();
  return tex;
}

export function makeSpriteLabel(scene, text, { bg = 'rgba(10,15,28,0.82)', border = '#38bdf8', color = '#ffffff', width = 360, height = 74, fontSize = 24 } = {}) {
  const tex = new BABYLON.DynamicTexture(`lbl_${Math.random()}`, { width, height }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(6, 6, width - 12, height - 12, 14);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = border;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = `700 ${fontSize}px Segoe UI, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, width / 2, height / 2);
  tex.update();

  const mat = new BABYLON.StandardMaterial(`lblMat_${Math.random()}`, scene);
  mat.diffuseTexture = tex;
  mat.emissiveTexture = tex;
  mat.opacityTexture = tex;
  mat.disableLighting = true;
  mat.backFaceCulling = false;

  const plane = BABYLON.MeshBuilder.CreatePlane(`lblMesh_${Math.random()}`, { width: width / 85, height: height / 85 }, scene);
  plane.material = mat;
  plane.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
  plane.isPickable = false;
  return { plane, tex, mat };
}

function makePBR(scene, name, colorHex, { metallic = 0.15, roughness = 0.65, emissiveHex = null, emissiveIntensity = 0, alpha = 1, tex = null, bumpTex = null } = {}) {
  const mat = new BABYLON.PBRMaterial(name, scene);
  mat.albedoColor = BABYLON.Color3.FromHexString(colorHex);
  mat.metallic = metallic;
  mat.roughness = roughness;
  if (tex) mat.albedoTexture = tex;
  if (bumpTex) {
    mat.bumpTexture = bumpTex;
    mat.bumpTexture.level = 0.45;
  }
  if (emissiveHex) {
    mat.emissiveColor = BABYLON.Color3.FromHexString(emissiveHex);
    mat.emissiveIntensity = emissiveIntensity;
  }
  if (alpha < 1) {
    mat.alpha = alpha;
    mat.transparencyMode = BABYLON.PBRMaterial.PBRMATERIAL_ALPHABLEND;
  }
  return mat;
}

// === XÂY DỰNG THÀNH PHỐ ĐÔ THỊ HIỆN ĐẠI PBR ===
export function buildRealisticUrbanCity(scene, shadowGenerator) {
  const animatedUpdates = [];
  const clickableStations = [];
  const streetLampBulbs = [];
  const trafficLightNodes = [];
  const colliders = [];

  // Ánh sáng môi trường IBL nội bộ an toàn cho PBR (không phụ thuộc file .env ngoài)
  scene.imageProcessingConfiguration.contrast = 1.15;
  scene.imageProcessingConfiguration.exposure = 1.15;

  // Mặt đất thành phố & đại lộ Asphalt
  const terrain = BABYLON.MeshBuilder.CreateGround('cityTerrain', { width: 220, height: 220, subdivisions: 8 }, scene);
  terrain.material = makePBR(scene, 'terrainMat', '#2c4c34', { roughness: 0.94, metallic: 0.02 });
  terrain.receiveShadows = true;

  const { albedo: roadAlbedo, bump: roadBump } = createAsphaltTextures(scene);
  const roadMat = makePBR(scene, 'asphaltMat', '#ffffff', { roughness: 0.72, metallic: 0.08, tex: roadAlbedo, bumpTex: roadBump });
  const sidewalkMat = makePBR(scene, 'sidewalkMat', '#94a3b8', { roughness: 0.82, metallic: 0.05 });
  const lineMat = makePBR(scene, 'lineMat', '#f8fafc', { roughness: 0.4, emissiveHex: '#e2e8f0', emissiveIntensity: 0.25 });
  const yellowLineMat = makePBR(scene, 'yLineMat', '#facc15', { roughness: 0.4, emissiveHex: '#eab308', emissiveIntensity: 0.3 });

  // Trục đường chính Đông-Tây & Bắc-Nam + Vỉa hè
  const roads = [
    { x: 0, z: -12, w: 150, d: 12 },
    { x: 0, z: 0, w: 12, d: 150 },
    { x: -34, z: 0, w: 10, d: 120 },
    { x: 34, z: 0, w: 10, d: 120 },
  ];
  roads.forEach((r, idx) => {
    const sw = BABYLON.MeshBuilder.CreateBox(`sw_${idx}`, { width: r.w + 4.5, height: 0.14, depth: r.d + 4.5 }, scene);
    sw.position.set(r.x, 0.07, r.z);
    sw.material = sidewalkMat;
    sw.receiveShadows = true;

    const rd = BABYLON.MeshBuilder.CreateBox(`rd_${idx}`, { width: r.w, height: 0.18, depth: r.d }, scene);
    rd.position.set(r.x, 0.09, r.z);
    rd.material = roadMat;
    rd.receiveShadows = true;

    const stripe = BABYLON.MeshBuilder.CreateBox(`st_${idx}`, {
      width: r.w > r.d ? r.w - 4 : 0.28,
      height: 0.2,
      depth: r.w > r.d ? 0.28 : r.d - 4,
    }, scene);
    stripe.position.set(r.x, 0.1, r.z);
    stripe.material = yellowLineMat;
  });

  // Quảng trường trung tâm + Đài phun nước PBR
  const plaza = BABYLON.MeshBuilder.CreateCylinder('plazaBase', { diameter: 30, height: 0.22, tessellation: 48 }, scene);
  plaza.position.set(0, 0.11, 0);
  plaza.material = makePBR(scene, 'plazaMat', '#475569', { roughness: 0.55, metallic: 0.2 });
  plaza.receiveShadows = true;

  const fountainPool = BABYLON.MeshBuilder.CreateCylinder('fountainPool', { diameter: 8.4, height: 0.7, tessellation: 32 }, scene);
  fountainPool.position.set(0, 0.45, 0);
  fountainPool.material = makePBR(scene, 'marbleMat', '#e2e8f0', { roughness: 0.25, metallic: 0.1 });
  shadowGenerator.addShadowCaster(fountainPool);

  const waterSurface = BABYLON.MeshBuilder.CreateCylinder('fountainWater', { diameter: 7.4, height: 0.2, tessellation: 32 }, scene);
  waterSurface.position.set(0, 0.74, 0);
  waterSurface.material = makePBR(scene, 'waterPbr', '#0ea5e9', { roughness: 0.08, metallic: 0.85, alpha: 0.82 });

  const monument = BABYLON.MeshBuilder.CreatePolyhedron('plazaOrb', { type: 1, size: 1.1 }, scene);
  monument.position.set(0, 3.2, 0);
  monument.material = makePBR(scene, 'orbMat', '#38bdf8', { roughness: 0.1, metallic: 0.9, emissiveHex: '#0284c7', emissiveIntensity: 0.9 });
  animatedUpdates.push((t) => {
    monument.rotation.y = t * 0.9;
    monument.position.y = 3.2 + Math.sin(t * 2.1) * 0.22;
  });

  // === TÒA NHÀ CAO TẦNG, CHUNG CƯ, CỬA HÀNG, TRẠM XĂNG, BÃI ĐỖ XE, CẦU VƯỢT ===
  function addBuilding(name, x, z, w, h, d, facadeColor, glassColor, actionTab = null, label = '') {
    const tex = createFacadeTexture(scene, facadeColor, glassColor, Math.max(4, Math.round(w / 2.2)), Math.max(4, Math.round(h / 2.4)));
    const mat = makePBR(scene, `${name}_mat`, '#ffffff', { roughness: 0.28, metallic: 0.55, tex });
    const b = BABYLON.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
    b.position.set(x, h / 2, z);
    b.material = mat;
    b.receiveShadows = true;
    b.occlusionType = BABYLON.AbstractMesh.OCCLUSION_TYPE_OPTIMISTIC;
    shadowGenerator.addShadowCaster(b);
    colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });

    // Mái kính/kim loại chi tiết
    const roof = BABYLON.MeshBuilder.CreateBox(`${name}_roof`, { width: w + 0.5, height: 0.6, depth: d + 0.5 }, scene);
    roof.position.set(x, h + 0.3, z);
    roof.material = makePBR(scene, `${name}_rmat`, '#0f172a', { roughness: 0.35, metallic: 0.75 });

    if (label) {
      const { plane } = makeSpriteLabel(scene, label, { border: actionTab ? '#38bdf8' : '#94a3b8' });
      plane.position.set(x, h + 2.8, z);
      plane.isPickable = Boolean(actionTab);
      plane.metadata = { actionTab };
      if (actionTab) clickableStations.push(plane);
    }
  }

  // Skyscrapers & Apartments (Đô thị hiện đại)
  addBuilding('sky_bank', -20, -24, 12, 26, 12, '#0f172a', '#38bdf8', 'bank', '🏦 MAZE BANK');
  addBuilding('sky_corp1', -48, -28, 14, 34, 14, '#1e293b', '#bae6fd');
  addBuilding('sky_corp2', 48, -28, 15, 38, 14, '#1e1b4b', '#67e8f9');
  addBuilding('apt_north1', -50, 12, 12, 16, 11, '#475569', '#fef08a');
  addBuilding('apt_north2', 50, 12, 12, 18, 11, '#334155', '#fde68a');

  // Shops & City Services (Clothing, Forge, Vehicle Shop, Market, Job Center)
  addBuilding('shop_clothing', -22, -2, 10, 7, 8, '#701a75', '#f472b6', 'clothing', '👔 SHOP THỜI TRANG & LÒ RÈN');
  addBuilding('shop_vehicle', -22, 11, 11, 6, 8, '#0c4a6e', '#22d3ee', 'vehicles', '🏎️ SHOWROOM & GARAGE XE');
  addBuilding('hall_market', 22, -2, 11, 8, 9, '#713f12', '#facc15', 'market', '🏪 CHỢ TRỜI & TRADE');
  addBuilding('job_center', 22, 11, 10, 7, 8, '#14532d', '#4ade80', 'jobs', '💼 TRUNG TÂM VIỆC LÀM');

  // Đấu Trường PK Arena (0, -38)
  const arenaRing = BABYLON.MeshBuilder.CreateCylinder('arenaFloor', { diameter: 24, height: 0.4, tessellation: 48 }, scene);
  arenaRing.position.set(0, 0.2, -38);
  arenaRing.material = makePBR(scene, 'arenaMat', '#450a0a', { roughness: 0.5, metallic: 0.35 });
  const arenaWall = BABYLON.MeshBuilder.CreateTorus('arenaRim', { diameter: 23.5, thickness: 0.65, tessellation: 48 }, scene);
  arenaWall.position.set(0, 0.6, -38);
  arenaWall.material = makePBR(scene, 'arenaGlow', '#ef4444', { emissiveHex: '#dc2626', emissiveIntensity: 1.4 });
  const { plane: arenaSign } = makeSpriteLabel(scene, '⚔️ ĐẤU TRƯỜNG LÔI ĐÀI PK', { border: '#ef4444' });
  arenaSign.position.set(0, 5.2, -38);
  arenaSign.isPickable = true;
  arenaSign.metadata = { actionTab: 'players' };
  clickableStations.push(arenaSign);

  // Trạm Xăng + Bãi Đỗ Xe (-48, -8)
  const gasCanopy = BABYLON.MeshBuilder.CreateBox('gasCanopy', { width: 12, height: 0.6, depth: 8 }, scene);
  gasCanopy.position.set(-48, 4.4, -2);
  gasCanopy.material = makePBR(scene, 'gasMat', '#dc2626', { roughness: 0.3, metallic: 0.4 });
  for (const px of [-51, -45]) {
    const pump = BABYLON.MeshBuilder.CreateBox(`pump_${px}`, { width: 0.9, height: 1.8, depth: 0.7 }, scene);
    pump.position.set(px, 0.9, -2);
    pump.material = makePBR(scene, `pumpMat_${px}`, '#f8fafc', { roughness: 0.3, metallic: 0.6 });
  }
  const { plane: gasSign } = makeSpriteLabel(scene, '⛽ TRẠM XĂNG ĐÔ THỊ', { border: '#f97316' });
  gasSign.position.set(-48, 6.5, -2);

  // Cầu Vượt Đô Thị (Overpass Bridge ở Z = -55)
  const bridgeDeck = BABYLON.MeshBuilder.CreateBox('bridgeDeck', { width: 88, height: 0.8, depth: 10 }, scene);
  bridgeDeck.position.set(0, 5.5, -56);
  bridgeDeck.material = makePBR(scene, 'bridgeMat', '#64748b', { roughness: 0.75, metallic: 0.25 });
  for (const bx of [-36, -18, 18, 36]) {
    const pillar = BABYLON.MeshBuilder.CreateCylinder(`bp_${bx}`, { diameter: 1.6, height: 5.5, tessellation: 12 }, scene);
    pillar.position.set(bx, 2.75, -56);
    pillar.material = sidewalkMat;
  }

  // Bãi Đỗ Xe (Parking Lot ở +48, -2)
  const parkingLot = BABYLON.MeshBuilder.CreateBox('parkingLot', { width: 16, height: 0.16, depth: 18 }, scene);
  parkingLot.position.set(48, 0.08, -2);
  parkingLot.material = roadMat;
  for (let i = -2; i <= 2; i++) {
    const pLine = BABYLON.MeshBuilder.CreateBox(`pl_${i}`, { width: 5, height: 0.18, depth: 0.15 }, scene);
    pLine.position.set(48, 0.09, -2 + i * 3.4);
    pLine.material = lineMat;
  }

  // Khu Nông Trại & Chăn Nuôi 3 Hệ (Phía Nam: Z = 26..42)
  const { plane: farmSign } = makeSpriteLabel(scene, '🌾 NÔNG TRẠI ĐÔ THỊ', { border: '#22c55e' });
  farmSign.position.set(-22, 4.5, 28);
  farmSign.isPickable = true;
  farmSign.metadata = { actionTab: 'farm' };
  clickableStations.push(farmSign);

  const { plane: aniSign } = makeSpriteLabel(scene, '🐾 KHU NUÔI 3 HỆ (TRỜI / ĐẤT / NƯỚC)', { border: '#06b6d4' });
  aniSign.position.set(16, 6.2, 32);
  aniSign.isPickable = true;
  aniSign.metadata = { actionTab: 'animals' };
  clickableStations.push(aniSign);

  // Hồ Nước Thủy Sinh PBR (26, 0.12, 38)
  const pond = BABYLON.MeshBuilder.CreateCylinder('waterPond', { diameter: 14, height: 0.18, tessellation: 36 }, scene);
  pond.position.set(26, 0.12, 38);
  pond.material = makePBR(scene, 'pondWaterMat', '#0891b2', { roughness: 0.08, metallic: 0.85, alpha: 0.85 });

  // Đèn Giao Thông (Traffic Lights) ở ngã tư (6.5, 0, -5.5) & (-6.5, 0, -18.5)
  [[-7.5, -5.5], [7.5, -18.5]].forEach(([tx, tz], idx) => {
    const pole = BABYLON.MeshBuilder.CreateCylinder(`tl_pole_${idx}`, { diameter: 0.24, height: 5.2, tessellation: 10 }, scene);
    pole.position.set(tx, 2.6, tz);
    pole.material = makePBR(scene, `tl_p_${idx}`, '#1e293b', { metallic: 0.8, roughness: 0.35 });
    const box = BABYLON.MeshBuilder.CreateBox(`tl_box_${idx}`, { width: 0.65, height: 1.8, depth: 0.55 }, scene);
    box.position.set(tx, 4.8, tz);
    box.material = makePBR(scene, `tl_b_${idx}`, '#0f172a', { metallic: 0.5, roughness: 0.4 });
    const bulb = BABYLON.MeshBuilder.CreateSphere(`tl_bulb_${idx}`, { diameter: 0.42 }, scene);
    bulb.position.set(tx, 4.8, tz + 0.3);
    const bulbMat = makePBR(scene, `tl_bm_${idx}`, '#22c55e', { emissiveHex: '#22c55e', emissiveIntensity: 1.8 });
    bulb.material = bulbMat;
    trafficLightNodes.push(bulbMat);
  });

  // Đèn Đường dọc đại lộ
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    [[-7.5, i * 16], [7.5, i * 16]].forEach(([lx, lz], side) => {
      const post = BABYLON.MeshBuilder.CreateCylinder(`lamp_${i}_${side}`, { diameter: 0.18, height: 5.6, tessellation: 8 }, scene);
      post.position.set(lx, 2.8, lz);
      post.material = makePBR(scene, `lampPost_${i}_${side}`, '#334155', { metallic: 0.75, roughness: 0.4 });
      const head = BABYLON.MeshBuilder.CreateSphere(`lampBulb_${i}_${side}`, { diameter: 0.45 }, scene);
      head.position.set(lx, 5.7, lz);
      const bMat = makePBR(scene, `lampMat_${i}_${side}`, '#fef08a', { emissiveHex: '#fde047', emissiveIntensity: 0.2 });
      head.material = bMat;
      streetLampBulbs.push(bMat);
    });
  }

  // Cây xanh hữu cơ (Organic Trees with LOD)
  const treeCoords = [[-13, -18], [13, -18], [-13, 18], [13, 18], [-39, 22], [39, 22], [-42, -38], [42, -38]];
  treeCoords.forEach(([x, z], idx) => {
    const trunk = BABYLON.MeshBuilder.CreateCylinder(`tr_${idx}`, { diameterTop: 0.35, diameterBottom: 0.65, height: 3.4, tessellation: 10 }, scene);
    trunk.position.set(x, 1.7, z);
    trunk.material = makePBR(scene, `trm_${idx}`, '#5c3a21', { roughness: 0.9 });
    shadowGenerator.addShadowCaster(trunk);

    const crown = BABYLON.MeshBuilder.CreateSphere(`cr_${idx}`, { diameter: 3.8, segments: 12 }, scene);
    crown.scaling.set(1.15, 0.9, 1.15);
    crown.position.set(x, 4.3, z);
    crown.material = makePBR(scene, `crm_${idx}`, idx % 2 === 0 ? '#15803d' : '#166534', { roughness: 0.85 });
    shadowGenerator.addShadowCaster(crown);
    crown.addLODLevel(70, null); // Tối ưu LOD xa
  });

  // Xe giao thông AI chạy tự động trên phố (Traffic System)
  const aiCars = [
    { mesh: createVehicleModel(scene, { type: 'car', color: '#e11d48', name: 'Traffic1' }), axis: 'z', fixed: 3.2, pos: -50, dir: 1, speed: 9.5 },
    { mesh: createVehicleModel(scene, { type: 'truck', color: '#d97706', name: 'Traffic2' }), axis: 'z', fixed: -3.2, pos: 50, dir: -1, speed: 7.5 },
    { mesh: createVehicleModel(scene, { type: 'bus', color: '#2563eb', name: 'Traffic3' }), axis: 'x', fixed: -9.5, pos: -55, dir: 1, speed: 6.8 },
  ];

  // Hệ thống Mưa (Weather Particles)
  const rainSystem = new BABYLON.ParticleSystem('rainParticles', 1400, scene);
  const dropTex = new BABYLON.DynamicTexture('rainDrop', 32, scene, true);
  const dCtx = dropTex.getContext();
  dCtx.fillStyle = 'rgba(186,230,253,0.75)';
  dCtx.fillRect(14, 0, 4, 32);
  dropTex.update();
  rainSystem.particleTexture = dropTex;
  rainSystem.emitter = new BABYLON.Vector3(0, 28, 0);
  rainSystem.minEmitBox = new BABYLON.Vector3(-45, 0, -45);
  rainSystem.maxEmitBox = new BABYLON.Vector3(45, 0, 45);
  rainSystem.minSize = 0.25;
  rainSystem.maxSize = 0.5;
  rainSystem.minLifeTime = 0.8;
  rainSystem.maxLifeTime = 1.3;
  rainSystem.emitRate = 0; // Bật khi mưa
  rainSystem.direction1 = new BABYLON.Vector3(-1, -28, 0);
  rainSystem.direction2 = new BABYLON.Vector3(1, -32, 0);
  rainSystem.start();

  animatedUpdates.push((t, dt, envState) => {
    // Chu kỳ Đèn giao thông (8s xanh -> 2s vàng -> 8s đỏ)
    const cycle = t % 18;
    const tlCol = cycle < 8 ? '#22c55e' : cycle < 10 ? '#facc15' : '#ef4444';
    const c3 = BABYLON.Color3.FromHexString(tlCol);
    trafficLightNodes.forEach((m) => {
      m.albedoColor = c3;
      m.emissiveColor = c3;
    });

    // Độ sáng đèn đường theo ban ngày / ban đêm
    const nightGlow = envState.isNight ? 2.2 : 0.15;
    streetLampBulbs.forEach((b) => { b.emissiveIntensity = nightGlow; });

    // AI Traffic di chuyển
    aiCars.forEach((car) => {
      car.pos += car.dir * car.speed * dt;
      if (car.pos > 62) car.pos = -62;
      if (car.pos < -62) car.pos = 62;
      if (car.axis === 'z') {
        car.mesh.root.position.set(car.fixed, 0.18, car.pos);
        car.mesh.root.rotation.y = car.dir > 0 ? 0 : Math.PI;
      } else {
        car.mesh.root.position.set(car.pos, 0.18, car.fixed);
        car.mesh.root.rotation.y = car.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
      car.mesh.animate(car.speed, 0, false, t);
    });
  });

  return {
    animatedUpdates,
    clickableStations,
    colliders,
    rainSystem,
  };
}

// === XE CỘ THỰC TẾ (KHÔNG PHẢI HỘP ĐƠN GIẢN) + GLB LOADER ===
export function createVehicleModel(scene, vehDef) {
  const root = new BABYLON.TransformNode(`veh_${vehDef.name || Math.random()}`, scene);
  const type = vehDef.type || 'car';
  const bodyColor = vehDef.color || '#dc2626';
  const paintMat = makePBR(scene, `paint_${Math.random()}`, bodyColor, { metallic: 0.72, roughness: 0.22 });
  const glassMat = makePBR(scene, `glass_${Math.random()}`, '#0f172a', { metallic: 0.9, roughness: 0.08, alpha: 0.6 });
  const tireMat = makePBR(scene, `tire_${Math.random()}`, '#111827', { roughness: 0.85, metallic: 0.05 });
  const rimMat = makePBR(scene, `rim_${Math.random()}`, '#e2e8f0', { roughness: 0.2, metallic: 0.95 });
  const headlightMat = makePBR(scene, `hl_${Math.random()}`, '#fef08a', { emissiveHex: '#fef08a', emissiveIntensity: 1.5 });
  const brakeMat = makePBR(scene, `bl_${Math.random()}`, '#ef4444', { emissiveHex: '#dc2626', emissiveIntensity: 0.4 });

  const chassis = new BABYLON.TransformNode('chassis', scene);
  chassis.parent = root;

  const wheels = [];
  const frontWheelPivots = [];
  let sirenRed = null;
  let sirenBlue = null;

  // Khung gầm khí động học dùng ExtrudeShape (chiều dài theo trục Z)
  const buildWheel = (x, y, z, isFront, radius = 0.42, width = 0.3) => {
    const steerPivot = new BABYLON.TransformNode('wheelSteer', scene);
    steerPivot.parent = root;
    steerPivot.position.set(x, y, z);

    const tire = BABYLON.MeshBuilder.CreateCylinder('tire', { diameter: radius * 2, height: width, tessellation: 18 }, scene);
    tire.rotation.z = Math.PI / 2;
    tire.material = tireMat;
    tire.parent = steerPivot;

    const rim = BABYLON.MeshBuilder.CreateCylinder('rim', { diameter: radius * 1.15, height: width + 0.03, tessellation: 10 }, scene);
    rim.rotation.z = Math.PI / 2;
    rim.material = rimMat;
    rim.parent = steerPivot;

    wheels.push(tire);
    if (isFront) frontWheelPivots.push(steerPivot);
  };

  if (type === 'motorcycle') {
    const frame = BABYLON.MeshBuilder.CreateCapsule('motoBody', { radius: 0.26, height: 1.9, tessellation: 12 }, scene);
    frame.rotation.x = Math.PI / 2;
    frame.position.set(0, 0.65, 0);
    frame.material = paintMat;
    frame.parent = chassis;

    const windshield = BABYLON.MeshBuilder.CreateBox('motoGlass', { width: 0.44, height: 0.45, depth: 0.08 }, scene);
    windshield.position.set(0, 1.05, 0.55);
    windshield.rotation.x = -0.55;
    windshield.material = glassMat;
    windshield.parent = chassis;

    buildWheel(0, 0.38, 0.85, true, 0.38, 0.22);
    buildWheel(0, 0.38, -0.85, false, 0.38, 0.26);
  } else {
    const length = type === 'bus' ? 6.6 : type === 'truck' ? 4.8 : 4.2;
    const width = type === 'bus' ? 2.2 : type === 'truck' ? 2.1 : 1.9;
    const bodyH = type === 'bus' ? 2.1 : type === 'truck' ? 1.15 : 0.72;

    const lowerBody = BABYLON.MeshBuilder.CreateBox('lowerBody', { width, height: bodyH, depth: length }, scene);
    lowerBody.position.set(0, 0.55 + bodyH / 2, 0);
    lowerBody.material = paintMat;
    lowerBody.parent = chassis;

    const cabinLen = type === 'bus' ? length - 0.5 : type === 'truck' ? 2.0 : 2.1;
    const cabinH = type === 'bus' ? 0.85 : 0.68;
    const cabin = BABYLON.MeshBuilder.CreateBox('cabin', { width: width * 0.88, height: cabinH, depth: cabinLen }, scene);
    cabin.position.set(0, 0.55 + bodyH + cabinH / 2 - 0.1, type === 'truck' ? 0.55 : -0.1);
    cabin.material = glassMat;
    cabin.parent = chassis;

    const roof = BABYLON.MeshBuilder.CreateBox('vehRoof', { width: width * 0.84, height: 0.12, depth: cabinLen * 0.92 }, scene);
    roof.position.set(0, 0.55 + bodyH + cabinH - 0.06, type === 'truck' ? 0.55 : -0.1);
    roof.material = type === 'emergency' ? makePBR(scene, 'polRoof', '#ffffff', { roughness: 0.2 }) : paintMat;
    roof.parent = chassis;

    // Đèn pha trước & đèn phanh sau
    for (const sx of [-width * 0.34, width * 0.34]) {
      const hl = BABYLON.MeshBuilder.CreateSphere('hl', { diameter: 0.24 }, scene);
      hl.position.set(sx, 0.75, length / 2 + 0.02);
      hl.material = headlightMat;
      hl.parent = chassis;

      const bl = BABYLON.MeshBuilder.CreateBox('bl', { width: 0.36, height: 0.18, depth: 0.08 }, scene);
      bl.position.set(sx, 0.78, -length / 2 - 0.02);
      bl.material = brakeMat;
      bl.parent = chassis;
    }

    if (type === 'emergency') {
      sirenRed = makePBR(scene, 'srR', '#ef4444', { emissiveHex: '#ef4444', emissiveIntensity: 2 });
      sirenBlue = makePBR(scene, 'srB', '#3b82f6', { emissiveHex: '#3b82f6', emissiveIntensity: 0.2 });
      const barR = BABYLON.MeshBuilder.CreateBox('sBarR', { width: 0.45, height: 0.2, depth: 0.26 }, scene);
      barR.position.set(-0.28, 0.55 + bodyH + cabinH + 0.08, 0);
      barR.material = sirenRed;
      barR.parent = chassis;
      const barB = BABYLON.MeshBuilder.CreateBox('sBarB', { width: 0.45, height: 0.2, depth: 0.26 }, scene);
      barB.position.set(0.28, 0.55 + bodyH + cabinH + 0.08, 0);
      barB.material = sirenBlue;
      barB.parent = chassis;
    }

    const wz = length * 0.33;
    const wx = width * 0.52;
    const wr = type === 'bus' || type === 'truck' ? 0.5 : 0.4;
    buildWheel(-wx, wr, wz, true, wr);
    buildWheel(wx, wr, wz, true, wr);
    buildWheel(-wx, wr, -wz, false, wr);
    buildWheel(wx, wr, -wz, false, wr);
  }

  // Thử nạp GLB thật nếu người dùng đã đặt file vào assets/models/vehicles/
  if (vehDef.glbPath) {
    checkAssetExists(vehDef.glbPath).then((exists) => {
      if (!exists) return;
      BABYLON.SceneLoader.ImportMeshAsync('', vehDef.glbPath, '', scene).then((res) => {
        chassis.setEnabled(false);
        const glbRoot = res.meshes[0];
        glbRoot.parent = root;
      }).catch(() => {});
    });
  }

  return {
    root,
    animate(speed, steerAngle, braking, t) {
      wheels.forEach((w) => { w.rotation.x += speed * 0.035; });
      frontWheelPivots.forEach((p) => { p.rotation.y = steerAngle * 0.5; });
      chassis.position.y = Math.sin(t * 14) * Math.min(0.03, Math.abs(speed) * 0.0015);
      brakeMat.emissiveIntensity = braking ? 2.4 : 0.35;
      if (sirenRed && sirenBlue) {
        const flash = Math.sin(t * 16) > 0;
        sirenRed.emissiveIntensity = flash ? 2.5 : 0.2;
        sirenBlue.emissiveIntensity = flash ? 0.2 : 2.5;
      }
    },
  };
}

// === NHÂN VẬT NGƯỜI TỶ LỆ THỰC (HỖ TRỢ GLB SKELETON + PROTOTYPE SCULPTED HUMANOID) ===
export function createHumanCharacterRig(scene, playerData) {
  const root = new BABYLON.TransformNode(`player_${playerData.userId}`, scene);
  const eq = playerData.equippedMap || {};
  const skin = playerData.skinConfig || {};
  const gender = skin.gender || 'male';

  const bodyRoot = new BABYLON.TransformNode('bodyRoot', scene);
  bodyRoot.parent = root;

  const shirtHex = eq.outfit?.visual?.shirt || skin.shirtColor || '#2563eb';
  const pantsHex = eq.outfit?.visual?.pants || skin.pantsColor || '#1e293b';
  const skinHex = skin.skinColor || '#f1c27d';
  const hairHex = skin.hairColor || '#1e293b';

  const skinMat = makePBR(scene, `sk_${Math.random()}`, skinHex, { roughness: 0.6, metallic: 0.04 });
  const shirtMat = makePBR(scene, `sh_${Math.random()}`, shirtHex, { roughness: 0.72, metallic: 0.08 });
  const pantsMat = makePBR(scene, `pa_${Math.random()}`, pantsHex, { roughness: 0.8, metallic: 0.05 });
  const shoeMat = makePBR(scene, `shoe_${Math.random()}`, '#0f172a', { roughness: 0.45, metallic: 0.2 });
  const hairMat = makePBR(scene, `hair_${Math.random()}`, hairHex, { roughness: 0.7, metallic: 0.1 });

  // Khung xương tỷ lệ người thực (~1.78m) bằng Capsule/Sphere hữu cơ
  const pelvis = BABYLON.MeshBuilder.CreateCylinder('pelvis', { diameterTop: 0.34, diameterBottom: 0.3, height: 0.24, tessellation: 14 }, scene);
  pelvis.position.y = 0.94;
  pelvis.material = pantsMat;
  pelvis.parent = bodyRoot;

  const torso = BABYLON.MeshBuilder.CreateCylinder('torso', {
    diameterTop: gender === 'female' ? 0.36 : 0.44,
    diameterBottom: 0.31,
    height: 0.52,
    tessellation: 16,
  }, scene);
  torso.position.y = 1.28;
  torso.material = shirtMat;
  torso.parent = bodyRoot;

  const neck = BABYLON.MeshBuilder.CreateCylinder('neck', { diameter: 0.13, height: 0.14, tessellation: 10 }, scene);
  neck.position.y = 1.56;
  neck.material = skinMat;
  neck.parent = bodyRoot;

  const headPivot = new BABYLON.TransformNode('headPivot', scene);
  headPivot.position.y = 1.66;
  headPivot.parent = bodyRoot;

  const head = BABYLON.MeshBuilder.CreateSphere('head', { diameterX: 0.23, diameterY: 0.27, diameterZ: 0.25, segments: 16 }, scene);
  head.position.y = 0.09;
  head.material = skinMat;
  head.parent = headPivot;

  // Mắt & Tóc
  const eyeMat = makePBR(scene, `eye_${Math.random()}`, '#0f172a', { roughness: 0.1, metallic: 0.2 });
  [-0.045, 0.045].forEach((ex) => {
    const eye = BABYLON.MeshBuilder.CreateSphere('eye', { diameter: 0.032 }, scene);
    eye.position.set(ex, 0.11, 0.115);
    eye.material = eyeMat;
    eye.parent = headPivot;
  });

  const hairDome = BABYLON.MeshBuilder.CreateSphere('hair', { diameterX: 0.25, diameterY: 0.24, diameterZ: 0.26, slice: 0.55 }, scene);
  hairDome.position.set(0, 0.13, -0.01);
  hairDome.material = hairMat;
  hairDome.parent = headPivot;

  // Mũ / Vương miện / Halo thời trang
  let hatSpin = null;
  if (eq.hat?.visual) {
    const hv = eq.hat.visual;
    if (hv.hatStyle === 'crown') {
      const crown = BABYLON.MeshBuilder.CreateCylinder('crown', { diameterTop: 0.26, diameterBottom: 0.2, height: 0.14, tessellation: 8 }, scene);
      crown.position.y = 0.28;
      crown.material = makePBR(scene, 'crownM', hv.color || '#facc15', { metallic: 0.9, roughness: 0.2, emissiveHex: '#eab308', emissiveIntensity: 0.4 });
      crown.parent = headPivot;
    } else if (hv.hatStyle === 'halo') {
      const halo = BABYLON.MeshBuilder.CreateTorus('halo', { diameter: 0.34, thickness: 0.035, tessellation: 24 }, scene);
      halo.position.y = 0.34;
      halo.material = makePBR(scene, 'haloM', '#fef08a', { emissiveHex: '#fde047', emissiveIntensity: 1.5 });
      halo.parent = headPivot;
      hatSpin = halo;
    }
  }

  // Tay & Chân khớp xoay mượt
  const makeLimb = (px, py, radius, len, mat, footMat = null) => {
    const pivot = new BABYLON.TransformNode('limbPivot', scene);
    pivot.position.set(px, py, 0);
    pivot.parent = bodyRoot;
    const mesh = BABYLON.MeshBuilder.CreateCapsule('limb', { radius, height: len, tessellation: 12 }, scene);
    mesh.position.y = -len / 2;
    mesh.material = mat;
    mesh.parent = pivot;
    if (footMat) {
      const shoe = BABYLON.MeshBuilder.CreateCapsule('shoe', { radius: radius * 1.1, height: 0.22 }, scene);
      shoe.rotation.x = Math.PI / 2;
      shoe.position.set(0, -len, 0.06);
      shoe.material = footMat;
      shoe.parent = pivot;
    }
    return pivot;
  };

  const armL = makeLimb(-0.26, 1.5, 0.065, 0.56, shirtMat);
  const armR = makeLimb(0.26, 1.5, 0.065, 0.56, shirtMat);
  const legL = makeLimb(-0.11, 0.88, 0.08, 0.78, pantsMat, shoeMat);
  const legR = makeLimb(0.11, 0.88, 0.08, 0.78, pantsMat, shoeMat);

  // Vũ khí + Hào quang cường hóa
  if (eq.weapon?.visual) {
    const wv = eq.weapon.visual;
    const enh = Number(eq.weapon.enhanceLevel || 0);
    const blade = BABYLON.MeshBuilder.CreateBox('wp', { width: 0.05, height: 1.05, depth: 0.02 }, scene);
    blade.position.set(0, -0.58, 0.35);
    blade.rotation.x = Math.PI / 2.5;
    blade.material = makePBR(scene, 'wpMat', wv.color || '#cbd5e1', {
      metallic: 0.9,
      roughness: 0.15,
      emissiveHex: enh >= 7 ? '#facc15' : (wv.accent || '#38bdf8'),
      emissiveIntensity: enh >= 10 ? 1.8 : enh >= 7 ? 0.9 : 0.2,
    });
    blade.parent = armR;
  }

  // Đôi Cánh Thời Trang
  let wingL = null;
  let wingR = null;
  if (eq.wing?.visual) {
    const wv = eq.wing.visual;
    const wMat = makePBR(scene, 'wingM', wv.color || '#fff', { emissiveHex: wv.glow || '#38bdf8', emissiveIntensity: 0.8, alpha: 0.88 });
    wingL = BABYLON.MeshBuilder.CreateBox('wingL', { width: 0.85, height: 0.48, depth: 0.04 }, scene);
    wingL.position.set(-0.48, 1.38, -0.2);
    wingL.material = wMat;
    wingL.parent = bodyRoot;
    wingR = BABYLON.MeshBuilder.CreateBox('wingR', { width: 0.85, height: 0.48, depth: 0.04 }, scene);
    wingR.position.set(0.48, 1.38, -0.2);
    wingR.material = wMat;
    wingR.parent = bodyRoot;
  }

  // Bảng tên + Mic Icon nổi trên đầu
  const { plane: namePlane } = makeSpriteLabel(scene, `${playerData.isAdmin ? '👑 ' : ''}${playerData.name} [Lv.${playerData.level || 1}]`, {
    border: playerData.isAdmin ? '#facc15' : '#38bdf8',
    color: playerData.isAdmin ? '#fde047' : '#ffffff',
    width: 360,
    height: 62,
    fontSize: 22,
  });
  namePlane.position.y = 2.32;
  namePlane.parent = root;

  const { plane: voicePlane } = makeSpriteLabel(scene, '🎙️ Đang nói', {
    bg: 'rgba(16,185,129,0.9)',
    border: '#6ee7b7',
    width: 210,
    height: 50,
    fontSize: 20,
  });
  voicePlane.position.y = 2.8;
  voicePlane.setEnabled(Boolean(playerData.speaking));
  voicePlane.parent = root;

  // Nạp model GLB + Skeleton Animations nếu có file trong assets/models/characters/
  let glbAnimGroups = null;
  const charGlbUrl = `/assets/models/characters/${gender}.glb`;
  checkAssetExists(charGlbUrl).then((exists) => {
    if (!exists) return;
    BABYLON.SceneLoader.ImportMeshAsync('', charGlbUrl, '', scene).then((res) => {
      bodyRoot.setEnabled(false);
      res.meshes[0].parent = root;
      glbAnimGroups = res.animationGroups || [];
    }).catch(() => {});
  });

  let bubbleNode = null;
  let bubbleUntil = 0;

  return {
    root,
    bodyRoot,
    voicePlane,
    attackTimer: 0,
    showBubble(text) {
      if (bubbleNode) bubbleNode.dispose();
      const { plane } = makeSpriteLabel(scene, String(text).slice(0, 32), {
        bg: 'rgba(255,255,255,0.95)',
        border: '#38bdf8',
        color: '#0f172a',
        width: 380,
        height: 62,
        fontSize: 20,
      });
      plane.position.y = 3.25;
      plane.parent = root;
      bubbleNode = plane;
      bubbleUntil = performance.now() + 4200;
    },
    animate(anim, t, dt, isDriving = false) {
      if (bubbleNode && performance.now() > bubbleUntil) {
        bubbleNode.dispose();
        bubbleNode = null;
      }
      if (hatSpin) hatSpin.rotation.y = t * 2.2;
      if (wingL && wingR) {
        const fl = Math.sin(t * (anim === 'run' || anim === 'sprint' ? 11 : 4.2)) * 0.35;
        wingL.rotation.y = fl;
        wingR.rotation.y = -fl;
      }

      if (glbAnimGroups && glbAnimGroups.length > 0) {
        const targetClip = isDriving ? 'Driving' : anim === 'sprint' ? 'Sprinting' : anim === 'run' ? 'Running' : anim === 'walk' ? 'Walking' : anim === 'jump' ? 'Jumping' : anim === 'fall' ? 'Falling' : 'Idle';
        glbAnimGroups.forEach((ag) => {
          if (ag.name.toLowerCase().includes(targetClip.toLowerCase())) {
            if (!ag.isPlaying) ag.start(true);
          } else if (ag.isPlaying) {
            ag.stop();
          }
        });
        return;
      }

      bodyRoot.setEnabled(!isDriving);
      if (isDriving) return;

      if (this.attackTimer > 0) {
        this.attackTimer = Math.max(0, this.attackTimer - dt);
        const p = 1 - this.attackTimer / 0.35;
        armR.rotation.x = -2.2 + Math.sin(p * Math.PI) * 2.6;
        return;
      }

      if (anim === 'walk' || anim === 'run' || anim === 'sprint') {
        const spd = anim === 'sprint' ? 14 : anim === 'run' ? 10 : 7;
        const amp = anim === 'sprint' ? 0.85 : 0.6;
        const s = Math.sin(t * spd) * amp;
        legL.rotation.x = s;
        legR.rotation.x = -s;
        armL.rotation.x = -s * 0.75;
        armR.rotation.x = s * 0.75;
        bodyRoot.position.y = Math.abs(Math.cos(t * spd)) * 0.06;
      } else if (anim === 'jump' || anim === 'fall') {
        legL.rotation.x = 0.4;
        legR.rotation.x = -0.35;
        armL.rotation.x = -1.9;
        armR.rotation.x = -1.9;
      } else {
        legL.rotation.x = 0;
        legR.rotation.x = 0;
        armL.rotation.x = Math.sin(t * 1.8) * 0.05;
        armR.rotation.x = -Math.sin(t * 1.8) * 0.05;
        bodyRoot.position.y = Math.sin(t * 2.2) * 0.025;
      }
    },
  };
}

export function createBabylonAnimalMesh(scene, def, mutated = false) {
  const root = new BABYLON.TransformNode(`ani_${Math.random()}`, scene);
  const v = def?.visual || {};
  const col = mutated ? '#fde047' : (v.color || '#ffffff');
  const acc = mutated ? '#f97316' : (v.accent || '#cbd5e1');
  const matMain = makePBR(scene, `am_${Math.random()}`, col, { roughness: 0.6, emissiveHex: mutated ? '#f59e0b' : null, emissiveIntensity: 0.45 });
  const matAcc = makePBR(scene, `aa_${Math.random()}`, acc, { roughness: 0.5 });

  let wingL = null;
  let wingR = null;
  if (def.habitat === 'sky') {
    const body = BABYLON.MeshBuilder.CreateSphere('ab', { diameterX: 0.5, diameterY: 0.45, diameterZ: 0.8 }, scene);
    body.material = matMain;
    body.parent = root;
    wingL = BABYLON.MeshBuilder.CreateBox('awl', { width: 0.75, height: 0.05, depth: 0.3 }, scene);
    wingL.position.x = -0.4;
    wingL.material = matAcc;
    wingL.parent = root;
    wingR = BABYLON.MeshBuilder.CreateBox('awr', { width: 0.75, height: 0.05, depth: 0.3 }, scene);
    wingR.position.x = 0.4;
    wingR.material = matAcc;
    wingR.parent = root;
  } else if (def.habitat === 'water') {
    const fish = BABYLON.MeshBuilder.CreateSphere('af', { diameterX: 0.42, diameterY: 0.48, diameterZ: 1.0 }, scene);
    fish.material = matMain;
    fish.parent = root;
  } else {
    const body = BABYLON.MeshBuilder.CreateCapsule('al', { radius: 0.35, height: 0.95 }, scene);
    body.rotation.x = Math.PI / 2;
    body.position.y = 0.55;
    body.material = matMain;
    body.parent = root;
    const head = BABYLON.MeshBuilder.CreateSphere('alh', { diameter: 0.4 }, scene);
    head.position.set(0, 0.82, 0.55);
    head.material = matAcc;
    head.parent = root;
  }

  return {
    root,
    animate(t) {
      if (wingL && wingR) {
        wingL.rotation.z = Math.sin(t * 10) * 0.5;
        wingR.rotation.z = -Math.sin(t * 10) * 0.5;
      }
    },
  };
}

export function createBabylonCropMesh(scene, seedDef, progress01, mutated = false) {
  const root = new BABYLON.TransformNode(`crop_${Math.random()}`, scene);
  const v = seedDef?.visual || {};
  const stem = BABYLON.MeshBuilder.CreateCylinder('stem', { diameter: 0.16, height: 0.85 }, scene);
  stem.position.y = 0.42;
  stem.material = makePBR(scene, `stm_${Math.random()}`, v.topColor || '#22c55e', { roughness: 0.7 });
  stem.parent = root;

  const fruitCol = mutated ? '#fde047' : (v.color || '#f97316');
  const fruit = BABYLON.MeshBuilder.CreateSphere('fruit', { diameter: 0.55 }, scene);
  fruit.position.y = 0.88;
  fruit.material = makePBR(scene, `frm_${Math.random()}`, fruitCol, {
    roughness: 0.35,
    emissiveHex: mutated ? '#f59e0b' : null,
    emissiveIntensity: 0.6,
  });
  fruit.parent = root;

  const s = 0.3 + Math.min(1, progress01) * 0.95;
  root.scaling.setAll(s);
  return root;
}
