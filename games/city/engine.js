import {
  ITEMS_CATALOG,
  VEHICLES_CATALOG,
  JOBS_CATALOG,
  MISSIONS_CATALOG,
  RARITY_CONFIG,
  ENHANCE_TABLE,
  WORLD_ZONES,
  getItemDef,
  getVehicleDef,
} from './catalog.js';
import {
  db,
  Currencies,
  getVNDate,
  safeJsonParse,
  ensureCityDatabase,
  ensureCityPlayer,
  getWorldStateMap,
  setWorldStateValue,
  addSeasonPoints,
  addAdminLog,
  setPlayerPassword,
} from './db.js';

const HOOKS = {
  onBroadcast: null, // (eventType, payload) => void
  onNotifyUser: null, // (userId, text) => void
  onNotifyGroups: null, // (text) => void
};

export function registerCityHooks(hooks = {}) {
  if (hooks.onBroadcast) HOOKS.onBroadcast = hooks.onBroadcast;
  if (hooks.onNotifyUser) HOOKS.onNotifyUser = hooks.onNotifyUser;
  if (hooks.onNotifyGroups) HOOKS.onNotifyGroups = hooks.onNotifyGroups;
}

export function isPlayerAdmin(userId, botConfig) {
  const uid = String(userId || '');
  const list = Array.isArray(botConfig?.adminIds) ? botConfig.adminIds.map(String) : [];
  return list.includes(uid);
}

function expNeededForLevel(level) {
  return Math.floor(100 * Math.pow(Math.max(1, level), 1.45));
}

export async function addPlayerExp(userId, expGain) {
  const gain = Math.max(0, Math.floor(expGain || 0));
  if (!gain) return null;
  const p = await db.get('SELECT * FROM city_players WHERE userId = ?;', [String(userId)]);
  if (!p) return null;

  let level = Number(p.level || 1);
  let exp = Number(p.exp || 0) + gain;
  let maxHp = Number(p.maxHp || 240);
  let atk = Number(p.atk || 28);
  let def = Number(p.def || 12);
  let leveledUp = false;

  while (exp >= expNeededForLevel(level)) {
    exp -= expNeededForLevel(level);
    level += 1;
    maxHp += 38;
    atk += 5;
    def += 3;
    leveledUp = true;
  }

  await db.run(
    `UPDATE city_players SET level = ?, exp = ?, maxHp = ?, hp = ?, atk = ?, def = ?, updatedAt = ? WHERE userId = ?;`,
    [level, exp, maxHp, maxHp, atk, def, Date.now(), String(userId)]
  );
  return { level, exp, leveledUp };
}

export function computeEffectiveStats(player, inventoryRows = []) {
  const base = {
    hp: Number(player.maxHp || 240),
    atk: Number(player.atk || 28),
    def: Number(player.def || 12),
    crit: Number(player.crit || 8),
    spd: Number(player.spd || 12),
    fashionScore: 0,
  };

  const equippedMap = {};
  for (const row of inventoryRows) {
    if (!row.equippedSlot) continue;
    const defItem = getItemDef(row.itemId);
    if (!defItem) continue;
    const rarityMult = RARITY_CONFIG[row.rarity || defItem.rarity || 'common']?.mult || 1;
    const enhanceLevel = Number(row.enhanceLevel || 0);
    const enhanceMult = 1 + enhanceLevel * 0.14;

    const itemStats = defItem.stats || defItem.petStats || {};
    const bonusStats = safeJsonParse(row.bonusStats, {});

    base.hp += Math.round((itemStats.hp || 0) * rarityMult * enhanceMult) + (bonusStats.hp || 0);
    base.atk += Math.round((itemStats.atk || 0) * rarityMult * enhanceMult) + (bonusStats.atk || 0);
    base.def += Math.round((itemStats.def || 0) * rarityMult * enhanceMult) + (bonusStats.def || 0);
    base.crit += Math.round((itemStats.crit || 0) + enhanceLevel * 0.5 + (bonusStats.crit || 0));
    base.spd += Math.round((itemStats.spd || 0) + (bonusStats.spd || 0));

    const fScore = (defItem.fashionScore || 0) + enhanceLevel * 25 + (row.mutated ? 120 : 0);
    base.fashionScore += fScore;

    equippedMap[row.equippedSlot] = {
      invId: row.id,
      itemId: row.itemId,
      name: defItem.name,
      rarity: row.rarity || defItem.rarity,
      enhanceLevel,
      mutated: Boolean(row.mutated),
      visual: defItem.visual || null,
      habitat: defItem.habitat || null,
    };
  }

  // Cộng điểm thời trang cho các món thời trang/thú biến dị sở hữu trong túi
  const seenFashionIds = new Set();
  for (const row of inventoryRows) {
    const defItem = getItemDef(row.itemId);
    if (!defItem) continue;
    if ((defItem.category === 'fashion' || row.mutated) && !seenFashionIds.has(row.itemId)) {
      seenFashionIds.add(row.itemId);
      base.fashionScore += Math.round((defItem.fashionScore || 80) * 0.5);
    }
  }

  const combatPower = Math.round(base.atk * 3.2 + base.def * 2.4 + base.hp * 0.45 + base.crit * 6 + base.spd * 3);

  return {
    ...base,
    combatPower,
    equippedMap,
  };
}

export async function getFullPlayerProfile(userId, botConfig = null, nameHint = '', groupId = '', groupName = '') {
  await ensureCityDatabase();
  const player = await ensureCityPlayer(userId, nameHint, groupId, groupName);
  const uid = String(userId);
  const { money: coins } = await Currencies.getData(uid);
  const inventory = await db.all('SELECT * FROM city_inventory WHERE userId = ? ORDER BY id DESC;', [uid]);
  const farms = await db.all('SELECT * FROM city_farms WHERE userId = ? ORDER BY plotIdx ASC;', [uid]);
  const animals = await db.all('SELECT * FROM city_animals WHERE userId = ? ORDER BY habitat, slotIdx ASC;', [uid]);
  const mail = await db.all('SELECT * FROM city_mail WHERE userId = ? AND claimed = 0 ORDER BY id DESC;', [uid]);
  const worldState = await getWorldStateMap();

  const stats = computeEffectiveStats(player, inventory);
  const isAdmin = isPlayerAdmin(uid, botConfig);

  // Đồng bộ điểm thời trang mùa hiện tại
  await addSeasonPoints(uid, player.name, { fashion: stats.fashionScore });

  return {
    userId: uid,
    name: player.name,
    isAdmin,
    godMode: isAdmin && Boolean(player.godMode),
    banned: Boolean(player.banned),
    banReason: player.banReason || '',
    tradeLocked: Boolean(player.tradeLocked),
    groupOriginId: player.groupOriginId || '',
    groupOriginName: player.groupOriginName || '',
    coins: Number(coins || 0),
    bankCoins: Number(player.bankCoins || 0),
    hasPassword: Boolean(player.passwordHash),
    characterCreated: Boolean(player.characterCreated),
    armor: Number(player.armor ?? 100),
    maxArmor: Number(player.maxArmor ?? 100),
    hunger: Number(player.hunger ?? 100),
    thirst: Number(player.thirst ?? 100),
    garage: safeJsonParse(player.garageJson, []),
    activeVehicleId: player.activeVehicleId || '',
    vehicleFuel: Number(player.vehicleFuel ?? 100),
    jobId: player.jobId || '',
    missions: safeJsonParse(player.missionsJson, {}),
    level: Number(player.level || 1),
    exp: Number(player.exp || 0),
    expNext: expNeededForLevel(Number(player.level || 1)),
    stats,
    pkPoints: Number(player.pkPoints || 1000),
    pkWins: Number(player.pkWins || 0),
    pkLosses: Number(player.pkLosses || 0),
    wantedBounty: Number(player.wantedBounty || 0),
    title: player.title || 'Cư Dân Mới',
    skinConfig: safeJsonParse(player.skinConfig, {}),
    farmSlots: Number(player.farmSlots || 4),
    skySlots: Number(player.skySlots || 2),
    landSlots: Number(player.landSlots || 2),
    waterSlots: Number(player.waterSlots || 2),
    guardActive: Number(player.guardUntil || 0) > Date.now(),
    guardUntil: Number(player.guardUntil || 0),
    position: {
      x: Number(player.posX || 0),
      y: Number(player.posY || 0),
      z: Number(player.posZ || 6),
    },
    inventory: inventory.map((r) => {
      const def = getItemDef(r.itemId);
      return {
        ...r,
        name: def?.name || r.itemId,
        category: def?.category || 'misc',
        slot: def?.slot || null,
        habitat: def?.habitat || null,
        desc: def?.desc || '',
        visual: def?.visual || null,
        price: def?.price || 0,
        sellPrice: def?.sellPrice || Math.floor((def?.price || 100) * 0.4),
        bonusStats: safeJsonParse(r.bonusStats, {}),
      };
    }),
    farms,
    animals,
    unreadMailCount: mail.length,
    mails: mail.map((m) => ({ ...m, items: safeJsonParse(m.itemsJson, []) })),
    worldState,
  };
}

export async function giveItemToPlayer(userId, itemId, qty = 1, { enhanceLevel = 0, rarity = null, bonusStats = {}, mutated = 0 } = {}) {
  await ensureCityDatabase();
  const def = getItemDef(itemId);
  if (!def) throw new Error(`Không tìm thấy vật phẩm ${itemId}`);

  const uid = String(userId);
  const amount = Math.max(1, Math.floor(qty || 1));
  const finalRarity = rarity || def.rarity || 'common';
  const isStackable = ['material', 'seed', 'fertilizer', 'feed', 'animal_supply', 'supply', 'consumable'].includes(def.category);

  if (isStackable && enhanceLevel === 0 && !mutated) {
    const existing = await db.get(
      `SELECT * FROM city_inventory WHERE userId = ? AND itemId = ? AND enhanceLevel = 0 AND mutated = 0 LIMIT 1;`,
      [uid, itemId]
    );
    if (existing) {
      await db.run(`UPDATE city_inventory SET qty = qty + ? WHERE id = ?;`, [amount, existing.id]);
      return existing.id;
    }
    const res = await db.run(
      `INSERT INTO city_inventory (userId, itemId, qty, enhanceLevel, rarity, bonusStats, mutated, createdAt)
       VALUES (?, ?, ?, 0, ?, '{}', 0, ?);`,
      [uid, itemId, amount, finalRarity, Date.now()]
    );
    return res.lastID;
  }

  let lastId = null;
  for (let i = 0; i < amount; i++) {
    const res = await db.run(
      `INSERT INTO city_inventory (userId, itemId, qty, enhanceLevel, rarity, bonusStats, mutated, createdAt)
       VALUES (?, ?, 1, ?, ?, ?, ?, ?);`,
      [uid, itemId, enhanceLevel, finalRarity, JSON.stringify(bonusStats || {}), mutated ? 1 : 0, Date.now()]
    );
    lastId = res.lastID;
  }
  return lastId;
}

export async function consumeInventoryByItemId(userId, itemId, qty = 1) {
  const uid = String(userId);
  const row = await db.get(
    `SELECT * FROM city_inventory WHERE userId = ? AND itemId = ? AND qty >= ? LIMIT 1;`,
    [uid, itemId, qty]
  );
  if (!row) return false;
  if (row.qty > qty) {
    await db.run(`UPDATE city_inventory SET qty = qty - ? WHERE id = ?;`, [qty, row.id]);
  } else {
    await db.run(`DELETE FROM city_inventory WHERE id = ?;`, [row.id]);
  }
  return true;
}

export async function rewardPlayerIncome(userId, userName, amount, { bypassWorldMultiplier = false } = {}) {
  const world = await getWorldStateMap();
  const mult = (!bypassWorldMultiplier && world.x2IncomeActive) ? 2 : 1;
  const finalAmount = Math.max(0, Math.floor(amount * mult));
  if (finalAmount > 0) {
    await Currencies.increaseMoney(String(userId), finalAmount, userName || '');
    await addSeasonPoints(String(userId), userName || '', { income: finalAmount });
  }
  return finalAmount;
}

// === CHECK-IN & AFK ===
export async function claimDailyReward(userId, botConfig = null) {
  const profile = await getFullPlayerProfile(userId, botConfig);
  const vnToday = getVNDate().date;
  const lastDate = profile.lastDailyAt ? getVNDate(new Date(Number(profile.lastDailyAt))).date : '';
  const row = await db.get('SELECT lastDailyAt FROM city_players WHERE userId = ?;', [String(userId)]);
  const actualLastDate = row?.lastDailyAt ? getVNDate(new Date(Number(row.lastDailyAt))).date : '';

  if (actualLastDate === vnToday && !profile.godMode) {
    throw new Error('Hôm nay bạn đã điểm danh nhận quà rồi!');
  }

  const baseCoins = 1200 + profile.level * 250;
  const coinsEarned = await rewardPlayerIncome(userId, profile.name, baseCoins);
  await giveItemToPlayer(userId, 'mat_enhance_stone', 2);
  await giveItemToPlayer(userId, 'seed_corn', 2);
  await addPlayerExp(userId, 80);
  await db.run(`UPDATE city_players SET lastDailyAt = ?, updatedAt = ? WHERE userId = ?;`, [Date.now(), Date.now(), String(userId)]);

  return {
    coinsEarned,
    bonusText: '+2 Đá Cường Hóa, +2 Hạt Ngô Vàng, +80 EXP',
  };
}

export async function claimAfkReward(userId, botConfig = null) {
  const profile = await getFullPlayerProfile(userId, botConfig);
  const row = await db.get('SELECT lastAfkAt FROM city_players WHERE userId = ?;', [String(userId)]);
  const now = Date.now();
  const last = Number(row?.lastAfkAt || now);
  const elapsedMin = Math.min(720, Math.floor((now - last) / 60_000));
  if (elapsedMin < 1 && !profile.godMode) {
    throw new Error('Cần tối thiểu 1 phút AFK để nhận thưởng tích lũy!');
  }
  const mins = Math.max(1, elapsedMin);
  const rawCoins = mins * (25 + profile.level * 6);
  const coinsEarned = await rewardPlayerIncome(userId, profile.name, rawCoins);
  const expGain = mins * 8;
  await addPlayerExp(userId, expGain);
  await db.run(`UPDATE city_players SET lastAfkAt = ?, updatedAt = ? WHERE userId = ?;`, [now, now, String(userId)]);

  return {
    minutes: mins,
    coinsEarned,
    expGain,
  };
}

// === SHOP & TRANG BỊ ===
export async function buyShopItem(userId, itemId, qty = 1, botConfig = null) {
  const def = getItemDef(itemId);
  if (!def) throw new Error('Vật phẩm không tồn tại trong cửa hàng!');
  const count = Math.max(1, Math.min(99, Math.floor(qty || 1)));
  const profile = await getFullPlayerProfile(userId, botConfig);
  if (profile.banned) throw new Error(`Tài khoản đang bị khóa: ${profile.banReason || 'Vi phạm'}`);

  const totalCost = def.price * count;
  if (!profile.godMode) {
    if (profile.coins < totalCost) {
      throw new Error(`Không đủ tiền! Cần ${totalCost.toLocaleString()} coins (hiện có ${profile.coins.toLocaleString()}).`);
    }
    await Currencies.decreaseMoney(String(userId), totalCost);
  }

  if (itemId === 'con_guard_dog') {
    const newGuardUntil = Math.max(Date.now(), Number(profile.guardUntil || 0)) + 24 * 3600_000 * count;
    await db.run(`UPDATE city_players SET guardUntil = ?, updatedAt = ? WHERE userId = ?;`, [newGuardUntil, Date.now(), String(userId)]);
  } else {
    await giveItemToPlayer(userId, itemId, count);
  }

  return {
    item: def,
    qty: count,
    totalCost: profile.godMode ? 0 : totalCost,
  };
}

export async function equipInventoryItem(userId, invId, botConfig = null) {
  const uid = String(userId);
  const row = await db.get(`SELECT * FROM city_inventory WHERE id = ? AND userId = ?;`, [Number(invId), uid]);
  if (!row) throw new Error('Không tìm thấy vật phẩm trong túi đồ!');
  const def = getItemDef(row.itemId);
  if (!def) throw new Error('Dữ liệu vật phẩm không hợp lệ!');

  const targetSlot = def.slot || (def.category === 'animal' && row.mutated ? 'pet' : null);
  if (!targetSlot) throw new Error('Vật phẩm này không thể trang bị lên nhân vật!');

  if (row.equippedSlot === targetSlot) {
    await db.run(`UPDATE city_inventory SET equippedSlot = '' WHERE id = ?;`, [row.id]);
    const prof = await getFullPlayerProfile(uid, botConfig);
    return { action: 'unequip', slot: targetSlot, item: def, profile: prof };
  }

  await db.run(`UPDATE city_inventory SET equippedSlot = '' WHERE userId = ? AND equippedSlot = ?;`, [uid, targetSlot]);
  await db.run(`UPDATE city_inventory SET equippedSlot = ? WHERE id = ?;`, [targetSlot, row.id]);

  const prof = await getFullPlayerProfile(uid, botConfig);
  return { action: 'equip', slot: targetSlot, item: def, profile: prof };
}

export async function updatePlayerAppearance(userId, skinPatch = {}) {
  const uid = String(userId);
  const row = await db.get('SELECT skinConfig FROM city_players WHERE userId = ?;', [uid]);
  const current = safeJsonParse(row?.skinConfig, {});
  const next = {
    ...current,
    ...(skinPatch.hairColor ? { hairColor: String(skinPatch.hairColor).slice(0, 20) } : {}),
    ...(skinPatch.skinColor ? { skinColor: String(skinPatch.skinColor).slice(0, 20) } : {}),
    ...(skinPatch.shirtColor ? { shirtColor: String(skinPatch.shirtColor).slice(0, 20) } : {}),
    ...(skinPatch.pantsColor ? { pantsColor: String(skinPatch.pantsColor).slice(0, 20) } : {}),
    ...(skinPatch.hairStyle ? { hairStyle: String(skinPatch.hairStyle).slice(0, 20) } : {}),
  };
  await db.run(`UPDATE city_players SET skinConfig = ?, updatedAt = ? WHERE userId = ?;`, [JSON.stringify(next), Date.now(), uid]);
  return next;
}

// === CƯỜNG HÓA (LÒ RÈN +1 -> +15) ===
export async function enhanceInventoryItem(userId, invId, { useProtect = false, useLucky = false } = {}, botConfig = null) {
  const uid = String(userId);
  const profile = await getFullPlayerProfile(uid, botConfig);
  const row = await db.get(`SELECT * FROM city_inventory WHERE id = ? AND userId = ?;`, [Number(invId), uid]);
  if (!row) throw new Error('Không tìm thấy trang bị để cường hóa!');

  const def = getItemDef(row.itemId);
  if (!def || !['weapon', 'armor', 'accessory', 'fashion'].includes(def.category)) {
    throw new Error('Chỉ có thể cường hóa Trang bị hoặc Thời trang!');
  }

  const currentLevel = Number(row.enhanceLevel || 0);
  if (currentLevel >= 15) {
    throw new Error('Trang bị này đã đạt cấp tối đa (+15)!');
  }

  const step = ENHANCE_TABLE[currentLevel];
  if (!profile.godMode) {
    if (profile.coins < step.cost) {
      throw new Error(`Cần ${step.cost.toLocaleString()} coins để rèn lên +${step.level}!`);
    }
    const okStone = await consumeInventoryByItemId(uid, 'mat_enhance_stone', step.stones);
    if (!okStone) {
      throw new Error(`Thiếu ${step.stones} Đá Cường Hóa!`);
    }
    if (useProtect) {
      const okProt = await consumeInventoryByItemId(uid, 'mat_protect_charm', 1);
      if (!okProt) {
        await giveItemToPlayer(uid, 'mat_enhance_stone', step.stones);
        throw new Error('Bạn không có Bùa Bảo Hộ trong túi!');
      }
    }
    if (useLucky) {
      const okLuck = await consumeInventoryByItemId(uid, 'mat_lucky_clover', 1);
      if (!okLuck) {
        await giveItemToPlayer(uid, 'mat_enhance_stone', step.stones);
        if (useProtect) await giveItemToPlayer(uid, 'mat_protect_charm', 1);
        throw new Error('Bạn không có Đá May Mắn trong túi!');
      }
    }
    await Currencies.decreaseMoney(uid, step.cost);
  }

  const world = await getWorldStateMap();
  let successRate = step.rate + (useLucky ? 0.15 : 0) + (world.x2EnhanceActive ? 0.2 : 0);
  if (profile.godMode) successRate = 1.0;

  const success = Math.random() <= Math.min(1.0, successRate);
  let newLevel = currentLevel;
  let downgraded = false;

  if (success) {
    newLevel = currentLevel + 1;
    await db.run(`UPDATE city_inventory SET enhanceLevel = ? WHERE id = ?;`, [newLevel, row.id]);
    await addPlayerExp(uid, 45 + newLevel * 12);

    if (newLevel >= 10) {
      const msg = `🔥 [LÒ RÈN] ${profile.name} vừa đập thành công [${def.name} +${newLevel}] phát sáng rực rỡ toàn Thành Phố!`;
      HOOKS.onBroadcast?.('world_toast', { message: msg, kind: 'legend' });
      HOOKS.onNotifyGroups?.(msg);
    }
  } else if (step.downgrade && !useProtect) {
    newLevel = Math.max(0, currentLevel - 1);
    downgraded = true;
    await db.run(`UPDATE city_inventory SET enhanceLevel = ? WHERE id = ?;`, [newLevel, row.id]);
  }

  return {
    success,
    downgraded,
    protectedByCharm: Boolean(!success && step.downgrade && useProtect),
    itemName: def.name,
    oldLevel: currentLevel,
    newLevel,
    ratePct: Math.round(Math.min(1, successRate) * 100),
  };
}

// === TRỒNG TRỌT ===
export async function expandFarmPlots(userId, botConfig = null) {
  const uid = String(userId);
  const profile = await getFullPlayerProfile(uid, botConfig);
  if (profile.farmSlots >= 12) throw new Error('Đã mở tối đa 12 ô đất trồng trọt!');
  const cost = profile.farmSlots * 1500;
  if (!profile.godMode) {
    if (profile.coins < cost) throw new Error(`Cần ${cost.toLocaleString()} coins để mở ô đất mới!`);
    await Currencies.decreaseMoney(uid, cost);
  }
  const nextSlots = profile.farmSlots + 1;
  await db.run(`UPDATE city_players SET farmSlots = ?, updatedAt = ? WHERE userId = ?;`, [nextSlots, Date.now(), uid]);
  return { farmSlots: nextSlots, cost: profile.godMode ? 0 : cost };
}

export async function plantCrop(userId, plotIdx, seedId, botConfig = null) {
  const uid = String(userId);
  const profile = await getFullPlayerProfile(uid, botConfig);
  const idx = Number(plotIdx);
  if (Number.isNaN(idx) || idx < 0 || idx >= profile.farmSlots) {
    throw new Error(`Ô đất không hợp lệ (0 - ${profile.farmSlots - 1})!`);
  }
  const existing = await db.get(`SELECT * FROM city_farms WHERE userId = ? AND plotIdx = ?;`, [uid, idx]);
  if (existing) throw new Error(`Ô đất #${idx + 1} đang có cây trồng!`);

  const seed = getItemDef(seedId);
  if (!seed || seed.category !== 'seed') throw new Error('Hạt giống không hợp lệ!');

  if (!profile.godMode) {
    const ok = await consumeInventoryByItemId(uid, seedId, 1);
    if (!ok) throw new Error(`Bạn không còn ${seed.name} trong túi!`);
  }

  const now = Date.now();
  const growMs = profile.godMode ? 5_000 : seed.growSec * 1000;
  const world = await getWorldStateMap();
  const mutateRate = 0.06 * (world.x2MutateActive ? 2 : 1);
  const mutated = Math.random() < mutateRate ? 1 : 0;

  await db.run(
    `INSERT INTO city_farms (userId, plotIdx, seedId, plantedAt, readyAt, watered, fertilizerId, mutated)
     VALUES (?, ?, ?, ?, ?, 0, '', ?);`,
    [uid, idx, seedId, now, now + growMs, mutated]
  );

  return { plotIdx: idx, seed, readyAt: now + growMs, mutated: Boolean(mutated) };
}

export async function waterFarmPlot(userId, plotIdx = null) {
  const uid = String(userId);
  if (plotIdx === null || plotIdx === undefined) {
    const plots = await db.all(`SELECT * FROM city_farms WHERE userId = ? AND watered = 0;`, [uid]);
    for (const p of plots) {
      const remaining = Math.max(0, p.readyAt - Date.now());
      const reducedReady = Date.now() + Math.floor(remaining * 0.85);
      await db.run(`UPDATE city_farms SET watered = 1, readyAt = ? WHERE id = ?;`, [reducedReady, p.id]);
    }
    return { wateredCount: plots.length };
  }

  const plot = await db.get(`SELECT * FROM city_farms WHERE userId = ? AND plotIdx = ?;`, [uid, Number(plotIdx)]);
  if (!plot) throw new Error('Ô đất đang trống!');
  if (plot.watered) throw new Error('Ô đất này đã tưới nước rồi!');
  const remaining = Math.max(0, plot.readyAt - Date.now());
  const reducedReady = Date.now() + Math.floor(remaining * 0.85);
  await db.run(`UPDATE city_farms SET watered = 1, readyAt = ? WHERE id = ?;`, [reducedReady, plot.id]);
  return { wateredCount: 1 };
}

export async function fertilizeFarmPlot(userId, plotIdx, fertilizerId, botConfig = null) {
  const uid = String(userId);
  const profile = await getFullPlayerProfile(uid, botConfig);
  const fert = getItemDef(fertilizerId);
  if (!fert || fert.category !== 'fertilizer') throw new Error('Loại phân bón không hợp lệ!');

  const plot = await db.get(`SELECT * FROM city_farms WHERE userId = ? AND plotIdx = ?;`, [uid, Number(plotIdx)]);
  if (!plot) throw new Error('Ô đất đang trống!');
  if (plot.fertilizerId) throw new Error('Ô cây này đã được bón phân rồi!');

  if (!profile.godMode) {
    const ok = await consumeInventoryByItemId(uid, fertilizerId, 1);
    if (!ok) throw new Error(`Bạn không có ${fert.name} trong túi!`);
  }

  const remaining = Math.max(0, plot.readyAt - Date.now());
  const nextReady = Date.now() + Math.floor(remaining * (1 - fert.speedPct));
  const world = await getWorldStateMap();
  const bonusMutate = fert.mutateBonus * (world.x2MutateActive ? 2 : 1);
  const mutated = plot.mutated || (Math.random() < bonusMutate ? 1 : 0);

  await db.run(
    `UPDATE city_farms SET fertilizerId = ?, readyAt = ?, mutated = ? WHERE id = ?;`,
    [fertilizerId, nextReady, mutated, plot.id]
  );

  return { plotIdx: Number(plotIdx), mutated: Boolean(mutated), readyAt: nextReady };
}

export async function harvestFarmPlots(userId, plotIdx = null, botConfig = null) {
  const uid = String(userId);
  const profile = await getFullPlayerProfile(uid, botConfig);
  const now = Date.now();
  const rows = plotIdx !== null && plotIdx !== undefined
    ? await db.all(`SELECT * FROM city_farms WHERE userId = ? AND plotIdx = ?;`, [uid, Number(plotIdx)])
    : await db.all(`SELECT * FROM city_farms WHERE userId = ?;`, [uid]);

  const readyRows = rows.filter((r) => profile.godMode || r.readyAt <= now);
  if (readyRows.length === 0) {
    throw new Error('Chưa có cây nào chín để thu hoạch!');
  }

  let totalRawCoins = 0;
  let totalXp = 0;
  let mutatedCount = 0;
  const harvestedItems = [];

  for (const r of readyRows) {
    const seed = getItemDef(r.seedId);
    if (!seed) continue;
    const mult = (r.mutated ? 3 : 1) * (r.watered ? 1.15 : 1);
    const earn = Math.round((seed.harvestCoins || 200) * mult);
    totalRawCoins += earn;
    totalXp += seed.farmXp || 20;
    if (r.mutated) mutatedCount += 1;
    harvestedItems.push({ name: seed.name, mutated: Boolean(r.mutated), coins: earn });
    await db.run(`DELETE FROM city_farms WHERE id = ?;`, [r.id]);
  }

  const actualCoins = await rewardPlayerIncome(uid, profile.name, totalRawCoins);
  await addPlayerExp(uid, totalXp);
  await addSeasonPoints(uid, profile.name, { farm: readyRows.length * 25 + mutatedCount * 80 });

  return {
    count: readyRows.length,
    mutatedCount,
    coinsEarned: actualCoins,
    expGain: totalXp,
    harvestedItems,
  };
}

// === CHĂN NUÔI 3 HỆ (sky | land | water) ===
export async function expandAnimalHabitat(userId, habitat, botConfig = null) {
  if (!['sky', 'land', 'water'].includes(habitat)) throw new Error('Khu chăn nuôi không hợp lệ!');
  const uid = String(userId);
  const profile = await getFullPlayerProfile(uid, botConfig);
  const field = habitat === 'sky' ? 'skySlots' : habitat === 'land' ? 'landSlots' : 'waterSlots';
  const cur = Number(profile[field] || 2);
  if (cur >= 8) throw new Error('Đã mở tối đa 8 chuồng cho khu vực này!');
  const cost = cur * 2200;

  if (!profile.godMode) {
    if (profile.coins < cost) throw new Error(`Cần ${cost.toLocaleString()} coins để mở chuồng mới!`);
    await Currencies.decreaseMoney(uid, cost);
  }
  await db.run(`UPDATE city_players SET ${field} = ?, updatedAt = ? WHERE userId = ?;`, [cur + 1, Date.now(), uid]);
  return { habitat, slots: cur + 1, cost: profile.godMode ? 0 : cost };
}

export async function buyAndRaiseAnimal(userId, animalId, botConfig = null) {
  const uid = String(userId);
  const profile = await getFullPlayerProfile(uid, botConfig);
  const def = getItemDef(animalId);
  if (!def || def.category !== 'animal') throw new Error('Loài vật nuôi không hợp lệ!');

  const habitat = def.habitat;
  const maxSlots = habitat === 'sky' ? profile.skySlots : habitat === 'land' ? profile.landSlots : profile.waterSlots;
  const existing = await db.all(`SELECT * FROM city_animals WHERE userId = ? AND habitat = ?;`, [uid, habitat]);
  if (existing.length >= maxSlots) {
    throw new Error(`Khu ${habitat === 'sky' ? 'Trên Trời' : habitat === 'land' ? 'Mặt Đất' : 'Dưới Nước'} đã đầy (${existing.length}/${maxSlots})!`);
  }

  const usedSlots = new Set(existing.map((a) => Number(a.slotIdx)));
  let freeSlot = 0;
  while (usedSlots.has(freeSlot)) freeSlot++;

  if (!profile.godMode) {
    if (profile.coins < def.price) throw new Error(`Cần ${def.price.toLocaleString()} coins để mua ${def.name}!`);
    await Currencies.decreaseMoney(uid, def.price);
  }

  const now = Date.now();
  const growMs = profile.godMode ? 8_000 : def.growSec * 1000;
  const world = await getWorldStateMap();
  const mutateRate = 0.08 * (world.x2MutateActive ? 2 : 1);
  const mutated = Math.random() < mutateRate ? 1 : 0;

  const res = await db.run(
    `INSERT INTO city_animals (userId, habitat, slotIdx, animalId, hunger, health, mutated, boughtAt, readyAt, lastHarvestAt)
     VALUES (?, ?, ?, ?, 100, 100, ?, ?, ?, ?);`,
    [uid, habitat, freeSlot, animalId, mutated, now, now + growMs, now]
  );

  return {
    id: res.lastID,
    animal: def,
    habitat,
    slotIdx: freeSlot,
    mutated: Boolean(mutated),
    readyAt: now + growMs,
  };
}

export async function feedAnimals(userId, animalRowId = null, habitatFilter = null, botConfig = null) {
  const uid = String(userId);
  const profile = await getFullPlayerProfile(uid, botConfig);
  let animals = animalRowId
    ? await db.all(`SELECT * FROM city_animals WHERE id = ? AND userId = ?;`, [Number(animalRowId), uid])
    : await db.all(`SELECT * FROM city_animals WHERE userId = ?;`, [uid]);

  if (habitatFilter && ['sky', 'land', 'water'].includes(habitatFilter)) {
    animals = animals.filter((a) => a.habitat === habitatFilter);
  }
  if (animals.length === 0) throw new Error('Bạn chưa nuôi con vật nào để cho ăn!');

  let fedCount = 0;
  for (const a of animals) {
    const feedItemId = a.habitat === 'sky' ? 'feed_sky' : a.habitat === 'land' ? 'feed_land' : 'feed_water';
    if (!profile.godMode) {
      const ok = await consumeInventoryByItemId(uid, feedItemId, 1);
      if (!ok) continue;
    }
    const remaining = Math.max(0, a.readyAt - Date.now());
    const nextReady = Date.now() + Math.floor(remaining * 0.8);
    await db.run(`UPDATE city_animals SET hunger = 100, health = 100, readyAt = ? WHERE id = ?;`, [nextReady, a.id]);
    fedCount++;
  }

  if (fedCount === 0) throw new Error('Không đủ thức ăn đúng hệ (Trên Trời / Mặt Đất / Dưới Nước) trong túi!');
  return { fedCount };
}

export async function applyGrowthElixir(userId, animalRowId, botConfig = null) {
  const uid = String(userId);
  const profile = await getFullPlayerProfile(uid, botConfig);
  const a = await db.get(`SELECT * FROM city_animals WHERE id = ? AND userId = ?;`, [Number(animalRowId), uid]);
  if (!a) throw new Error('Không tìm thấy vật nuôi!');
  if (!profile.godMode) {
    const ok = await consumeInventoryByItemId(uid, 'supply_growth_elixir', 1);
    if (!ok) throw new Error('Bạn cần Thuốc Tăng Trưởng Thú trong túi!');
  }
  const remaining = Math.max(0, a.readyAt - Date.now());
  const nextReady = Date.now() + Math.floor(remaining * 0.4);
  const mutated = a.mutated || (Math.random() < 0.35 ? 1 : 0);
  await db.run(`UPDATE city_animals SET readyAt = ?, mutated = ?, health = 100 WHERE id = ?;`, [nextReady, mutated, a.id]);
  return { id: a.id, mutated: Boolean(mutated), readyAt: nextReady };
}

export async function collectAnimalProduce(userId, animalRowId = null, botConfig = null) {
  const uid = String(userId);
  const profile = await getFullPlayerProfile(uid, botConfig);
  const now = Date.now();
  const rows = animalRowId
    ? await db.all(`SELECT * FROM city_animals WHERE id = ? AND userId = ?;`, [Number(animalRowId), uid])
    : await db.all(`SELECT * FROM city_animals WHERE userId = ?;`, [uid]);

  let totalRaw = 0;
  let collectedCount = 0;

  for (const a of rows) {
    const def = getItemDef(a.animalId);
    if (!def) continue;
    const readyByTime = profile.godMode || (now - a.lastHarvestAt >= 45_000);
    if (!readyByTime) continue;
    const mult = a.mutated ? 2.4 : 1;
    totalRaw += Math.round((def.produceCoins || 250) * mult);
    collectedCount++;
    await db.run(`UPDATE city_animals SET lastHarvestAt = ? WHERE id = ?;`, [now, a.id]);
  }

  if (collectedCount === 0) throw new Error('Vật nuôi chưa đến kỳ thu hoạch sản phẩm (tối thiểu 45s/lần)!');
  const coinsEarned = await rewardPlayerIncome(uid, profile.name, totalRaw);
  await addPlayerExp(uid, collectedCount * 22);
  await addSeasonPoints(uid, profile.name, { farm: collectedCount * 30 });

  return { collectedCount, coinsEarned };
}

export async function sellOrKeepAnimal(userId, animalRowId, mode = 'sell', botConfig = null) {
  const uid = String(userId);
  const profile = await getFullPlayerProfile(uid, botConfig);
  const a = await db.get(`SELECT * FROM city_animals WHERE id = ? AND userId = ?;`, [Number(animalRowId), uid]);
  if (!a) throw new Error('Không tìm thấy vật nuôi!');
  const def = getItemDef(a.animalId);
  if (!def) throw new Error('Dữ liệu vật nuôi lỗi!');

  if (!profile.godMode && a.readyAt > Date.now()) {
    const remainSec = Math.ceil((a.readyAt - Date.now()) / 1000);
    throw new Error(`${def.name} chưa trưởng thành hoàn toàn (còn ${remainSec}s)!`);
  }

  await db.run(`DELETE FROM city_animals WHERE id = ?;`, [a.id]);

  if (mode === 'pet') {
    const invId = await giveItemToPlayer(uid, def.id, 1, { mutated: a.mutated ? 1 : 0, rarity: a.mutated ? 'legend' : def.rarity });
    await addSeasonPoints(uid, profile.name, { farm: 90 });
    return { action: 'pet', invId, animal: def, mutated: Boolean(a.mutated) };
  }

  const rawCoins = Math.round((def.sellCoins || def.price * 2) * (a.mutated ? 2.8 : 1));
  const coinsEarned = await rewardPlayerIncome(uid, profile.name, rawCoins);
  await addPlayerExp(uid, 60);
  await addSeasonPoints(uid, profile.name, { farm: 55 + (a.mutated ? 90 : 0) });
  return { action: 'sell', animal: def, coinsEarned, mutated: Boolean(a.mutated) };
}

export async function visitAndInteractNeighbor(visitorId, targetUserId, mode = 'help', botConfig = null) {
  const vid = String(visitorId);
  const tid = String(targetUserId);
  if (vid === tid) throw new Error('Không thể tự tương tác với chính trang trại của mình!');

  const visitor = await getFullPlayerProfile(vid, botConfig);
  const target = await getFullPlayerProfile(tid, botConfig);

  if (mode === 'help') {
    const watered = await waterFarmPlot(tid, null);
    const coinsEarned = await rewardPlayerIncome(vid, visitor.name, 180 + watered.wateredCount * 50);
    await addSeasonPoints(vid, visitor.name, { farm: 15 });
    return { mode: 'help', targetName: target.name, wateredCount: watered.wateredCount, coinsEarned };
  }

  if (mode === 'steal') {
    if (target.guardActive && !visitor.godMode) {
      throw new Error(`${target.name} đã bật Khiên Chó Săn Bảo Vệ! Không thể trộm.`);
    }
    const readyPlots = target.farms.filter((f) => f.readyAt <= Date.now());
    if (readyPlots.length === 0) {
      throw new Error(`Vườn của ${target.name} hiện chưa có cây chín để hái trộm!`);
    }
    const pick = readyPlots[0];
    const seed = getItemDef(pick.seedId);
    const stealCoins = Math.round((seed?.harvestCoins || 300) * 0.45);
    await db.run(`DELETE FROM city_farms WHERE id = ?;`, [pick.id]);
    const actualCoins = await rewardPlayerIncome(vid, visitor.name, stealCoins);
    HOOKS.onNotifyUser?.(tid, `🚨 [CITY] ${visitor.name} vừa lẻn sang trộm [${seed?.name || 'cây'}] trong vườn của bạn! Gõ !city pk để trả thù.`);
    return { mode: 'steal', targetName: target.name, cropName: seed?.name || 'Nông sản', coinsEarned: actualCoins };
  }

  throw new Error('Hành động thăm nhà không hợp lệ!');
}

// === PK, LÔI ĐÀI & TRUY NÃ ===
export async function runAutoPvpDuel(attackerId, defenderId, betCoins = 0, botConfig = null) {
  const aid = String(attackerId);
  const did = String(defenderId);
  if (aid === did) throw new Error('Không thể tự PK với chính mình!');

  const attacker = await getFullPlayerProfile(aid, botConfig);
  const defender = await getFullPlayerProfile(did, botConfig);
  const bet = Math.max(0, Math.floor(betCoins || 0));

  if (bet > 0 && !attacker.godMode) {
    if (attacker.coins < bet) throw new Error('Bạn không đủ coins để đặt kèo PK!');
    if (defender.coins < bet) throw new Error(`${defender.name} không đủ coins để theo kèo!`);
  }

  let hpA = attacker.stats.hp;
  let hpD = defender.stats.hp;
  const logs = [];
  let turn = attacker.stats.spd >= defender.stats.spd ? 'A' : 'D';

  for (let round = 1; round <= 18 && hpA > 0 && hpD > 0; round++) {
    const isA = turn === 'A';
    const atkUnit = isA ? attacker : defender;
    const defUnit = isA ? defender : attacker;

    let dmg = Math.max(8, Math.round(atkUnit.stats.atk * (0.9 + Math.random() * 0.25) - defUnit.stats.def * 0.48));
    const isCrit = Math.random() * 100 < atkUnit.stats.crit;
    if (isCrit) dmg = Math.round(dmg * 1.65);

    if (isA) hpD = Math.max(0, hpD - dmg);
    else hpA = Math.max(0, hpA - dmg);

    logs.push(`${atkUnit.name} đánh ${defUnit.name} gây ${dmg}${isCrit ? ' (CHÍ MẠNG!)' : ''} sát thương`);
    turn = isA ? 'D' : 'A';
  }

  const attackerWon = hpA >= hpD;
  const winner = attackerWon ? attacker : defender;
  const loser = attackerWon ? defender : attacker;

  let transferCoins = 0;
  if (bet > 0) {
    await Currencies.decreaseMoney(loser.userId, bet);
    await Currencies.increaseMoney(winner.userId, bet, winner.name);
    transferCoins = bet;
  }

  // Cộng/trừ điểm ELO + thưởng săn truy nã nếu có
  let bountyClaimed = 0;
  if (attackerWon && defender.wantedBounty > 0) {
    bountyClaimed = defender.wantedBounty;
    await db.run(`UPDATE city_players SET wantedBounty = 0 WHERE userId = ?;`, [defender.userId]);
    await rewardPlayerIncome(attacker.userId, attacker.name, bountyClaimed);
  }

  await db.run(`UPDATE city_players SET pkWins = pkWins + 1, pkPoints = pkPoints + 25 WHERE userId = ?;`, [winner.userId]);
  await db.run(`UPDATE city_players SET pkLosses = pkLosses + 1, pkPoints = MAX(100, pkPoints - 15) WHERE userId = ?;`, [loser.userId]);

  await addSeasonPoints(winner.userId, winner.name, { pk: 50, income: transferCoins + bountyClaimed });
  await addSeasonPoints(loser.userId, loser.name, { pk: 10 });
  await addPlayerExp(winner.userId, 75);

  const summaryMsg = `⚔️ [LÔI ĐÀI] ${winner.name} đã đánh bại ${loser.name}!${bountyClaimed ? ` (+Nhận truy nã ${bountyClaimed.toLocaleString()} coins!)` : ''}`;
  HOOKS.onBroadcast?.('world_toast', { message: summaryMsg, kind: 'pk' });
  HOOKS.onNotifyUser?.(loser.userId, `⚔️ [CITY] Bạn vừa bị ${winner.name} thách đấu hạ gục trên Lôi Đài!`);

  return {
    winner: { userId: winner.userId, name: winner.name },
    loser: { userId: loser.userId, name: loser.name },
    transferCoins,
    bountyClaimed,
    logs: logs.slice(0, 8),
  };
}

export async function placeWantedBounty(issuerId, targetUserId, amount, botConfig = null) {
  const iid = String(issuerId);
  const tid = String(targetUserId);
  const reward = Math.max(500, Math.floor(amount || 0));
  const issuer = await getFullPlayerProfile(iid, botConfig);
  const target = await getFullPlayerProfile(tid, botConfig);
  if (iid === tid) throw new Error('Không thể tự truy nã bản thân!');

  if (!issuer.godMode) {
    if (issuer.coins < reward) throw new Error(`Cần ${reward.toLocaleString()} coins để treo lệnh Truy Nã!`);
    await Currencies.decreaseMoney(iid, reward);
  }
  await db.run(`UPDATE city_players SET wantedBounty = wantedBounty + ?, updatedAt = ? WHERE userId = ?;`, [reward, Date.now(), tid]);

  const alert = `☠️ [TRUY NÃ] ${issuer.name} treo thưởng ${(target.wantedBounty + reward).toLocaleString()} coins cho ai hạ được ${target.name}!`;
  HOOKS.onBroadcast?.('world_toast', { message: alert, kind: 'pk' });
  HOOKS.onNotifyGroups?.(alert);
  return { targetName: target.name, totalBounty: target.wantedBounty + reward };
}

export async function settleRealtimeDuel(winnerId, loserId, betCoins = 0) {
  const wid = String(winnerId);
  const lid = String(loserId);
  const bet = Math.max(0, Math.floor(betCoins || 0));
  const w = await db.get('SELECT name, wantedBounty FROM city_players WHERE userId = ?;', [wid]);
  const l = await db.get('SELECT name, wantedBounty FROM city_players WHERE userId = ?;', [lid]);

  if (bet > 0) {
    await Currencies.decreaseMoney(lid, bet);
    await Currencies.increaseMoney(wid, bet, w?.name || '');
  }
  let bountyClaimed = 0;
  if (Number(l?.wantedBounty || 0) > 0) {
    bountyClaimed = Number(l.wantedBounty);
    await db.run(`UPDATE city_players SET wantedBounty = 0 WHERE userId = ?;`, [lid]);
    await rewardPlayerIncome(wid, w?.name || '', bountyClaimed);
  }
  await db.run(`UPDATE city_players SET pkWins = pkWins + 1, pkPoints = pkPoints + 35 WHERE userId = ?;`, [wid]);
  await db.run(`UPDATE city_players SET pkLosses = pkLosses + 1, pkPoints = MAX(100, pkPoints - 20) WHERE userId = ?;`, [lid]);
  await addSeasonPoints(wid, w?.name || '', { pk: 80, income: bet + bountyClaimed });
  await addSeasonPoints(lid, l?.name || '', { pk: 15 });
  await addPlayerExp(wid, 110);
  return { bountyClaimed, betCoins: bet };
}

// === CHỢ TRỜI & GIAO DỊCH P2P ===
export async function getMarketListings() {
  await ensureCityDatabase();
  const rows = await db.all(`SELECT * FROM city_market ORDER BY id DESC LIMIT 100;`);
  return rows.map((r) => ({ ...r, bonusStats: safeJsonParse(r.bonusStats, {}) }));
}

export async function listItemOnMarket(sellerId, invId, price, botConfig = null) {
  const sid = String(sellerId);
  const profile = await getFullPlayerProfile(sid, botConfig);
  if (profile.tradeLocked) throw new Error('Tài khoản đang bị khóa quyền giao dịch Chợ Trời!');

  const cleanPrice = Math.max(100, Math.floor(price || 0));
  const row = await db.get(`SELECT * FROM city_inventory WHERE id = ? AND userId = ?;`, [Number(invId), sid]);
  if (!row) throw new Error('Không tìm thấy vật phẩm trong túi đồ!');
  if (row.equippedSlot) throw new Error('Vui lòng tháo vật phẩm khỏi nhân vật trước khi rao bán!');

  const def = getItemDef(row.itemId);
  if (!def) throw new Error('Vật phẩm không hợp lệ!');

  if (row.qty > 1) {
    await db.run(`UPDATE city_inventory SET qty = qty - 1 WHERE id = ?;`, [row.id]);
  } else {
    await db.run(`DELETE FROM city_inventory WHERE id = ?;`, [row.id]);
  }

  const res = await db.run(
    `INSERT INTO city_market (sellerId, sellerName, itemId, itemName, category, enhanceLevel, rarity, bonusStats, mutated, qty, price, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?);`,
    [
      sid,
      profile.name,
      row.itemId,
      def.name,
      def.category,
      Number(row.enhanceLevel || 0),
      row.rarity || def.rarity || 'common',
      row.bonusStats || '{}',
      row.mutated ? 1 : 0,
      cleanPrice,
      Date.now(),
    ]
  );

  return { listingId: res.lastID, itemName: def.name, price: cleanPrice };
}

export async function buyMarketListing(buyerId, listingId, botConfig = null) {
  const bid = String(buyerId);
  const buyer = await getFullPlayerProfile(bid, botConfig);
  if (buyer.tradeLocked) throw new Error('Tài khoản của bạn đang bị khóa quyền giao dịch!');

  const listing = await db.get(`SELECT * FROM city_market WHERE id = ?;`, [Number(listingId)]);
  if (!listing) throw new Error('Món đồ này đã được mua hoặc bị hủy khỏi chợ!');
  if (listing.sellerId === bid) throw new Error('Không thể tự mua đồ của chính mình (hãy bấm Hủy bán)!');

  const world = await getWorldStateMap();
  if (!buyer.godMode) {
    if (buyer.coins < listing.price) {
      throw new Error(`Không đủ tiền mua! Giá: ${listing.price.toLocaleString()} coins.`);
    }
    await Currencies.decreaseMoney(bid, listing.price);
  }

  const tax = Math.floor(listing.price * world.taxRate);
  const sellerEarn = Math.max(1, listing.price - tax);
  await rewardPlayerIncome(listing.sellerId, listing.sellerName, sellerEarn, { bypassWorldMultiplier: true });

  await giveItemToPlayer(bid, listing.itemId, listing.qty, {
    enhanceLevel: listing.enhanceLevel,
    rarity: listing.rarity,
    bonusStats: safeJsonParse(listing.bonusStats, {}),
    mutated: listing.mutated,
  });

  await db.run(`DELETE FROM city_market WHERE id = ?;`, [listing.id]);

  const mailTitle = '💰 Bán hàng trên Chợ Trời thành công!';
  const mailBody = `${buyer.name} đã mua [${listing.itemName}${listing.enhanceLevel ? ` +${listing.enhanceLevel}` : ''}] với giá ${listing.price.toLocaleString()} coins (sau thuế nhận ${sellerEarn.toLocaleString()} coins).`;
  await db.run(
    `INSERT INTO city_mail (userId, title, body, coins, itemsJson, claimed, createdAt) VALUES (?, ?, ?, 0, '[]', 1, ?);`,
    [listing.sellerId, mailTitle, mailBody, Date.now()]
  );

  HOOKS.onNotifyUser?.(listing.sellerId, `💰 [CHỢ CITY] ${mailBody}`);
  return { itemName: listing.itemName, price: listing.price, sellerEarn, tax };
}

export async function cancelMarketListing(userId, listingId, isAdminOverride = false) {
  const listing = await db.get(`SELECT * FROM city_market WHERE id = ?;`, [Number(listingId)]);
  if (!listing) throw new Error('Không tìm thấy đơn rao bán!');
  if (!isAdminOverride && listing.sellerId !== String(userId)) {
    throw new Error('Bạn không phải chủ sở hữu món hàng này!');
  }

  await giveItemToPlayer(listing.sellerId, listing.itemId, listing.qty, {
    enhanceLevel: listing.enhanceLevel,
    rarity: listing.rarity,
    bonusStats: safeJsonParse(listing.bonusStats, {}),
    mutated: listing.mutated,
  });
  await db.run(`DELETE FROM city_market WHERE id = ?;`, [listing.id]);
  return { itemName: listing.itemName, returnedTo: listing.sellerId };
}

export async function executeDirectP2PTrade(sideA, sideB) {
  // side = { userId, coins, invIds: [] }
  const uidA = String(sideA.userId);
  const uidB = String(sideB.userId);
  const pA = await getFullPlayerProfile(uidA);
  const pB = await getFullPlayerProfile(uidB);
  if (pA.tradeLocked || pB.tradeLocked) throw new Error('Một trong hai người chơi đang bị khóa giao dịch!');

  const coinsA = Math.max(0, Math.floor(sideA.coins || 0));
  const coinsB = Math.max(0, Math.floor(sideB.coins || 0));
  if (pA.coins < coinsA) throw new Error(`${pA.name} không đủ coins giao dịch!`);
  if (pB.coins < coinsB) throw new Error(`${pB.name} không đủ coins giao dịch!`);

  const fetchItems = async (uid, invIds = []) => {
    const rows = [];
    for (const rawId of invIds) {
      const r = await db.get(`SELECT * FROM city_inventory WHERE id = ? AND userId = ? AND equippedSlot = '';`, [Number(rawId), uid]);
      if (!r) throw new Error('Có vật phẩm không hợp lệ hoặc đang mặc trên người!');
      rows.push(r);
    }
    return rows;
  };

  const itemsA = await fetchItems(uidA, sideA.invIds);
  const itemsB = await fetchItems(uidB, sideB.invIds);

  if (coinsA > 0) {
    await Currencies.decreaseMoney(uidA, coinsA);
    await Currencies.increaseMoney(uidB, coinsA, pB.name);
  }
  if (coinsB > 0) {
    await Currencies.decreaseMoney(uidB, coinsB);
    await Currencies.increaseMoney(uidA, coinsB, pA.name);
  }

  for (const r of itemsA) {
    await db.run(`UPDATE city_inventory SET userId = ? WHERE id = ?;`, [uidB, r.id]);
  }
  for (const r of itemsB) {
    await db.run(`UPDATE city_inventory SET userId = ? WHERE id = ?;`, [uidA, r.id]);
  }

  return { tradedA: itemsA.length, tradedB: itemsB.length, coinsA, coinsB };
}

// === HÒM THƯ & ĐUA TOP TUẦN / THÁNG / NĂM ===
export async function claimAllMail(userId) {
  const uid = String(userId);
  const mails = await db.all(`SELECT * FROM city_mail WHERE userId = ? AND claimed = 0;`, [uid]);
  if (mails.length === 0) throw new Error('Không có thư quà chưa nhận!');

  let totalCoins = 0;
  let totalItems = 0;
  for (const m of mails) {
    const c = Math.max(0, Number(m.coins || 0));
    if (c > 0) {
      await Currencies.increaseMoney(uid, c);
      totalCoins += c;
    }
    const items = safeJsonParse(m.itemsJson, []);
    for (const it of items) {
      if (it?.itemId) {
        await giveItemToPlayer(uid, it.itemId, it.qty || 1, {
          enhanceLevel: it.enhanceLevel || 0,
          rarity: it.rarity || null,
          mutated: it.mutated || 0,
        });
        totalItems += it.qty || 1;
      }
    }
    await db.run(`UPDATE city_mail SET claimed = 1 WHERE id = ?;`, [m.id]);
  }
  return { count: mails.length, totalCoins, totalItems };
}

export async function getSeasonLeaderboard(category = 'pk', periodType = 'week', limit = 15) {
  await ensureCityDatabase();
  const vn = getVNDate();
  const periodKey = periodType === 'year' ? vn.year : periodType === 'month' ? vn.yearMonth : vn.yearWeek;
  const colMap = {
    pk: 'pkScore',
    farm: 'farmScore',
    income: 'incomeScore',
    fashion: 'fashionScore',
  };
  const col = colMap[category] || 'pkScore';

  const rows = await db.all(
    `SELECT s.userId, COALESCE(NULLIF(p.name, ''), NULLIF(s.userName, ''), s.userId) AS userName,
            p.title, p.level, s.${col} AS score
     FROM city_season_stats s
     LEFT JOIN city_players p ON s.userId = p.userId
     WHERE s.periodType = ? AND s.periodKey = ? AND s.${col} > 0
     ORDER BY s.${col} DESC
     LIMIT ?;`,
    [periodType, periodKey, limit]
  );

  const hallOfFame = await db.all(
    `SELECT * FROM city_season_rewards ORDER BY settledAt DESC LIMIT 20;`
  );

  return {
    category,
    periodType,
    periodKey,
    entries: rows.map((r, idx) => ({ rank: idx + 1, ...r })),
    hallOfFame,
  };
}

export async function settleSeasonPeriod(periodType = 'week', targetPeriodKey = null) {
  await ensureCityDatabase();
  const vn = getVNDate();
  const key = targetPeriodKey || (periodType === 'year' ? vn.year : periodType === 'month' ? vn.yearMonth : vn.yearWeek);
  const categories = ['pk', 'farm', 'income', 'fashion'];
  const colMap = { pk: 'pkScore', farm: 'farmScore', income: 'incomeScore', fashion: 'fashionScore' };

  const rewardTiers = {
    week: [
      { coins: 8000, items: [{ itemId: 'mat_enhance_stone', qty: 8 }, { itemId: 'mat_protect_charm', qty: 2 }], title: 'Bá Chủ Tuần' },
      { coins: 4500, items: [{ itemId: 'mat_enhance_stone', qty: 5 }], title: 'Á Quân Tuần' },
      { coins: 2500, items: [{ itemId: 'mat_enhance_stone', qty: 3 }], title: 'Hạng 3 Tuần' },
    ],
    month: [
      { coins: 35000, items: [{ itemId: 'fas_dragon_wings', qty: 1 }, { itemId: 'mat_protect_charm', qty: 5 }], title: 'Huyền Thoại Tháng' },
      { coins: 18000, items: [{ itemId: 'fas_angel_wings', qty: 1 }, { itemId: 'mat_protect_charm', qty: 3 }], title: 'Tinh Anh Tháng' },
      { coins: 10000, items: [{ itemId: 'mat_protect_charm', qty: 2 }, { itemId: 'fert_super', qty: 3 }], title: 'Top 3 Tháng' },
    ],
    year: [
      { coins: 150000, items: [{ itemId: 'fas_cyber_wings', qty: 1 }, { itemId: 'wp_dragon_slayer', qty: 1, enhanceLevel: 10 }], title: 'Đế Vương Niên Đại' },
      { coins: 80000, items: [{ itemId: 'fas_crown', qty: 1 }, { itemId: 'mat_protect_charm', qty: 10 }], title: 'Á Vương Niên Đại' },
      { coins: 45000, items: [{ itemId: 'fas_royal_suit', qty: 1 }], title: 'Tam Hùng Niên Đại' },
    ],
  };

  const tiers = rewardTiers[periodType] || rewardTiers.week;
  const settledSummary = [];

  for (const cat of categories) {
    const col = colMap[cat];
    const topRows = await db.all(
      `SELECT s.userId, COALESCE(NULLIF(p.name, ''), s.userName, s.userId) AS userName, s.${col} AS score
       FROM city_season_stats s
       LEFT JOIN city_players p ON s.userId = p.userId
       WHERE s.periodType = ? AND s.periodKey = ? AND s.${col} > 0
       ORDER BY s.${col} DESC
       LIMIT 3;`,
      [periodType, key]
    );

    for (let i = 0; i < topRows.length; i++) {
      const winner = topRows[i];
      const rank = i + 1;
      const already = await db.get(
        `SELECT id FROM city_season_rewards WHERE periodType = ? AND periodKey = ? AND category = ? AND rank = ?;`,
        [periodType, key, cat, rank]
      );
      if (already) continue;

      const tier = tiers[i] || tiers[tiers.length - 1];
      const rewardSummary = `${tier.coins.toLocaleString()} coins + ${tier.items.map((x) => `${getItemDef(x.itemId)?.name || x.itemId} x${x.qty}`).join(', ')}`;

      await db.run(
        `INSERT INTO city_season_rewards (periodType, periodKey, category, rank, userId, userName, score, rewardSummary, settledAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [periodType, key, cat, rank, winner.userId, winner.userName, winner.score, rewardSummary, Date.now()]
      );

      await db.run(
        `INSERT INTO city_mail (userId, title, body, coins, itemsJson, claimed, createdAt)
         VALUES (?, ?, ?, ?, ?, 0, ?);`,
        [
          winner.userId,
          `🏆 Quà Đua Top ${periodType.toUpperCase()} (${key}) - Hạng #${rank} [${cat.toUpperCase()}]`,
          `Chúc mừng bạn đạt Hạng #${rank} bảng ${cat.toUpperCase()} kỳ ${key}! Danh hiệu: ${tier.title}`,
          tier.coins,
          JSON.stringify(tier.items),
          Date.now(),
        ]
      );
      if (rank === 1) {
        await db.run(`UPDATE city_players SET title = ? WHERE userId = ?;`, [tier.title, winner.userId]);
      }

      settledSummary.push({ category: cat, rank, userId: winner.userId, userName: winner.userName, rewardSummary });
    }
  }

  if (settledSummary.length > 0) {
    const announce = `🏆 [CHỐT TOP ${periodType.toUpperCase()} - ${key}]\n` +
      settledSummary.slice(0, 6).map((s) => `• #${s.rank} ${s.category.toUpperCase()}: ${s.userName} (${s.rewardSummary})`).join('\n');
    HOOKS.onBroadcast?.('world_toast', { message: announce, kind: 'legend' });
    HOOKS.onNotifyGroups?.(announce);
  }
  return settledSummary;
}

export async function checkAndAutoSettlePreviousSeasons() {
  const vnNow = getVNDate();
  const prevDay = new Date(Date.now() - 24 * 3600_000);
  const vnYesterday = getVNDate(prevDay);

  if (vnYesterday.yearWeek !== vnNow.yearWeek) {
    await settleSeasonPeriod('week', vnYesterday.yearWeek);
  }
  if (vnYesterday.yearMonth !== vnNow.yearMonth) {
    await settleSeasonPeriod('month', vnYesterday.yearMonth);
  }
  if (vnYesterday.year !== vnNow.year) {
    await settleSeasonPeriod('year', vnYesterday.year);
  }
}

// === QUYỀN ADMIN KHÔNG GIỚI HẠN (GM PANEL) ===
export async function adminGetDashboard() {
  await ensureCityDatabase();
  const players = await db.all(
    `SELECT p.*, COALESCE(u.coins, 0) AS coins
     FROM city_players p
     LEFT JOIN users u ON p.userId = u.userId
     ORDER BY p.updatedAt DESC;`
  );
  const worldState = await getWorldStateMap();
  const logs = await db.all(`SELECT * FROM city_admin_logs ORDER BY id DESC LIMIT 40;`);
  const market = await getMarketListings();
  return { players, worldState, logs, market };
}

export async function adminPerformAction(adminId, action, payload = {}, botConfig = null) {
  if (!isPlayerAdmin(adminId, botConfig)) {
    throw new Error('Bạn không có quyền Admin (GM) để thực hiện thao tác này!');
  }
  const adminProfile = await ensureCityPlayer(adminId);
  const targetId = payload.targetId ? String(payload.targetId) : '';

  if (action === 'toggle_god_mode') {
    const next = payload.enabled !== undefined ? (payload.enabled ? 1 : 0) : (adminProfile.godMode ? 0 : 1);
    await db.run(`UPDATE city_players SET godMode = ? WHERE userId = ?;`, [next, String(adminId)]);
    await addAdminLog(adminId, adminProfile.name, 'toggle_god_mode', String(adminId), `godMode=${next}`);
    return { godMode: Boolean(next) };
  }

  if (action === 'set_player_stats') {
    if (!targetId) throw new Error('Thiếu targetId người chơi!');
    await ensureCityPlayer(targetId);
    if (payload.coins !== undefined && payload.coins !== '') {
      await Currencies.setMoney(targetId, Math.max(0, Number(payload.coins) || 0));
    }
    if (payload.addCoins) {
      await Currencies.increaseMoney(targetId, Math.floor(Number(payload.addCoins) || 0));
    }
    const fields = [];
    const vals = [];
    for (const col of ['level', 'maxHp', 'atk', 'def', 'crit', 'spd', 'pkPoints', 'wantedBounty', 'farmSlots', 'skySlots', 'landSlots', 'waterSlots']) {
      if (payload[col] !== undefined && payload[col] !== '') {
        fields.push(`${col} = ?`);
        vals.push(Number(payload[col]) || 0);
      }
    }
    if (payload.title !== undefined && payload.title !== '') {
      fields.push('title = ?');
      vals.push(String(payload.title));
    }
    if (payload.banned !== undefined) {
      fields.push('banned = ?', 'banReason = ?');
      vals.push(payload.banned ? 1 : 0, String(payload.banReason || ''));
    }
    if (payload.tradeLocked !== undefined) {
      fields.push('tradeLocked = ?');
      vals.push(payload.tradeLocked ? 1 : 0);
    }
    if (fields.length > 0) {
      fields.push('updatedAt = ?');
      vals.push(Date.now(), targetId);
      await db.run(`UPDATE city_players SET ${fields.join(', ')} WHERE userId = ?;`, vals);
    }
    await addAdminLog(adminId, adminProfile.name, 'set_player_stats', targetId, JSON.stringify(payload));
    return { ok: true };
  }

  if (action === 'spawn_item') {
    const itemId = String(payload.itemId || '');
    const qty = Math.max(1, Number(payload.qty || 1));
    const enhanceLevel = Math.max(0, Math.min(30, Number(payload.enhanceLevel || 0)));
    const mutated = payload.mutated ? 1 : 0;
    const rarity = payload.rarity || null;

    if (payload.broadcastAll) {
      const allPlayers = await db.all('SELECT userId FROM city_players;');
      for (const p of allPlayers) {
        await db.run(
          `INSERT INTO city_mail (userId, title, body, coins, itemsJson, claimed, createdAt)
           VALUES (?, ?, ?, ?, ?, 0, ?);`,
          [
            p.userId,
            '🎁 Quà Đặc Biệt Từ Admin Thành Phố!',
            String(payload.note || 'Admin gửi tặng toàn bộ cư dân thành phố!'),
            Math.max(0, Number(payload.coinsGift || 0)),
            itemId ? JSON.stringify([{ itemId, qty, enhanceLevel, rarity, mutated }]) : '[]',
            Date.now(),
          ]
        );
      }
      await addAdminLog(adminId, adminProfile.name, 'gift_all_server', 'ALL', `${itemId} x${qty}`);
      HOOKS.onBroadcast?.('world_toast', { message: `🎁 [ADMIN] Đã phát quà toàn server cho ${allPlayers.length} cư dân!`, kind: 'legend' });
      return { ok: true, count: allPlayers.length };
    }

    if (!targetId) throw new Error('Thiếu targetId nhận vật phẩm!');
    await ensureCityPlayer(targetId);
    if (itemId) {
      await giveItemToPlayer(targetId, itemId, qty, { enhanceLevel, rarity, mutated });
    }
    if (Number(payload.coinsGift || 0) > 0) {
      await Currencies.increaseMoney(targetId, Number(payload.coinsGift));
    }
    await addAdminLog(adminId, adminProfile.name, 'spawn_item', targetId, `${itemId} +${enhanceLevel} x${qty}`);
    return { ok: true };
  }

  if (action === 'reset_player') {
    if (!targetId) throw new Error('Thiếu targetId!');
    await db.run(`DELETE FROM city_inventory WHERE userId = ?;`, [targetId]);
    await db.run(`DELETE FROM city_farms WHERE userId = ?;`, [targetId]);
    await db.run(`DELETE FROM city_animals WHERE userId = ?;`, [targetId]);
    await db.run(`DELETE FROM city_players WHERE userId = ?;`, [targetId]);
    await Currencies.setMoney(targetId, 1500);
    await ensureCityPlayer(targetId);
    await addAdminLog(adminId, adminProfile.name, 'reset_player', targetId, 'Full reset');
    return { ok: true };
  }

  if (action === 'world_control') {
    if (payload.maintenance !== undefined) {
      await setWorldStateValue('maintenance', payload.maintenance ? 'true' : 'false');
    }
    if (payload.taxRate !== undefined) {
      await setWorldStateValue('taxRate', String(Math.max(0, Math.min(0.5, Number(payload.taxRate)))));
    }
    if (payload.buffMinutes) {
      const until = Date.now() + Number(payload.buffMinutes) * 60_000;
      if (payload.buffType === 'income') await setWorldStateValue('x2IncomeUntil', String(until));
      if (payload.buffType === 'enhance') await setWorldStateValue('x2EnhanceUntil', String(until));
      if (payload.buffType === 'mutate') await setWorldStateValue('x2MutateUntil', String(until));
      if (payload.buffType === 'all') {
        await setWorldStateValue('x2IncomeUntil', String(until));
        await setWorldStateValue('x2EnhanceUntil', String(until));
        await setWorldStateValue('x2MutateUntil', String(until));
      }
      const buffNotice = `✨ [SỰ KIỆN ADMIN] Đã kích hoạt buff [${payload.buffType}] trong ${payload.buffMinutes} phút!`;
      HOOKS.onBroadcast?.('world_toast', { message: buffNotice, kind: 'legend' });
      HOOKS.onNotifyGroups?.(buffNotice);
    }
    if (payload.announcement) {
      await setWorldStateValue('announcement', String(payload.announcement));
      const loa = `📢 [LOA ADMIN] ${payload.announcement}`;
      HOOKS.onBroadcast?.('world_toast', { message: loa, kind: 'admin' });
      HOOKS.onNotifyGroups?.(loa);
    }
    await addAdminLog(adminId, adminProfile.name, 'world_control', 'WORLD', JSON.stringify(payload));
    return { worldState: await getWorldStateMap() };
  }

  if (action === 'settle_season') {
    const pType = ['week', 'month', 'year'].includes(payload.periodType) ? payload.periodType : 'week';
    const summary = await settleSeasonPeriod(pType, payload.periodKey || null);
    await addAdminLog(adminId, adminProfile.name, 'settle_season', pType, `settled=${summary.length}`);
    return { settled: summary };
  }

  if (action === 'delete_market') {
    const listingId = Number(payload.listingId);
    const res = await cancelMarketListing(adminId, listingId, true);
    await addAdminLog(adminId, adminProfile.name, 'delete_market', res.returnedTo, `listing=${listingId}`);
    return res;
  }

  if (action === 'reset_password') {
    if (!targetId || !payload.newPassword) throw new Error('Thiếu targetId hoặc newPassword!');
    await setPlayerPassword(targetId, payload.newPassword);
    await addAdminLog(adminId, adminProfile.name, 'reset_password', targetId, 'Admin reset password');
    return { ok: true };
  }

  throw new Error(`Hành động Admin không xác định: ${action}`);
}

// === NGÂN HÀNG (BANKING) ===
export async function bankAction(userId, action, amount, targetUserId = null, botConfig = null) {
  const uid = String(userId);
  const amt = Math.floor(Number(amount) || 0);
  if (amt <= 0) throw new Error('Số tiền giao dịch phải lớn hơn 0!');
  const prof = await getFullPlayerProfile(uid, botConfig);

  if (action === 'deposit') {
    if (!prof.godMode && prof.coins < amt) throw new Error('Tiền mặt không đủ để gửi ngân hàng!');
    if (!prof.godMode) await Currencies.decreaseMoney(uid, amt);
    await db.run(`UPDATE city_players SET bankCoins = bankCoins + ?, updatedAt = ? WHERE userId = ?;`, [amt, Date.now(), uid]);
    return { action, amount: amt, bankCoins: prof.bankCoins + amt };
  }

  if (action === 'withdraw') {
    if (!prof.godMode && prof.bankCoins < amt) throw new Error('Số dư ngân hàng không đủ!');
    if (!prof.godMode) {
      await db.run(`UPDATE city_players SET bankCoins = bankCoins - ?, updatedAt = ? WHERE userId = ?;`, [amt, Date.now(), uid]);
    }
    await Currencies.increaseMoney(uid, amt, prof.name);
    return { action, amount: amt, bankCoins: Math.max(0, prof.bankCoins - (prof.godMode ? 0 : amt)) };
  }

  if (action === 'transfer') {
    if (!targetUserId || String(targetUserId) === uid) throw new Error('UID người nhận không hợp lệ!');
    const target = await getFullPlayerProfile(String(targetUserId), botConfig);
    if (!prof.godMode && prof.bankCoins < amt) throw new Error('Số dư ngân hàng không đủ để chuyển khoản!');
    if (!prof.godMode) {
      await db.run(`UPDATE city_players SET bankCoins = bankCoins - ?, updatedAt = ? WHERE userId = ?;`, [amt, Date.now(), uid]);
    }
    await db.run(`UPDATE city_players SET bankCoins = bankCoins + ?, updatedAt = ? WHERE userId = ?;`, [amt, Date.now(), target.userId]);
    HOOKS.onNotifyUser?.(target.userId, `🏦 [MAZE BANK] ${prof.name} vừa chuyển khoản +${amt.toLocaleString()} coins vào tài khoản ngân hàng của bạn!`);
    return { action, amount: amt, targetName: target.name };
  }

  throw new Error('Thao tác ngân hàng không hợp lệ!');
}

// === GARAGE & MUA XE ===
export async function buyVehicle(userId, vehicleId, botConfig = null) {
  const uid = String(userId);
  const veh = getVehicleDef(vehicleId);
  if (!veh) throw new Error('Phương tiện không tồn tại!');
  const prof = await getFullPlayerProfile(uid, botConfig);
  const garage = Array.isArray(prof.garage) ? prof.garage : [];
  if (garage.includes(vehicleId)) throw new Error(`Bạn đã sở hữu ${veh.name} trong Garage!`);

  if (!prof.godMode) {
    if (prof.coins < veh.price) throw new Error(`Cần ${veh.price.toLocaleString()} coins để mua ${veh.name}!`);
    await Currencies.decreaseMoney(uid, veh.price);
  }
  garage.push(vehicleId);
  await db.run(
    `UPDATE city_players SET garageJson = ?, activeVehicleId = ?, vehicleFuel = 100, updatedAt = ? WHERE userId = ?;`,
    [JSON.stringify(garage), vehicleId, Date.now(), uid]
  );
  await markMissionDone(uid, 'm_first_vehicle');
  return { vehicle: veh, garage };
}

export async function selectGarageVehicle(userId, vehicleId) {
  const uid = String(userId);
  const row = await db.get(`SELECT garageJson FROM city_players WHERE userId = ?;`, [uid]);
  const garage = safeJsonParse(row?.garageJson, []);
  if (vehicleId && !garage.includes(vehicleId)) {
    throw new Error('Bạn chưa sở hữu phương tiện này!');
  }
  await db.run(`UPDATE city_players SET activeVehicleId = ?, updatedAt = ? WHERE userId = ?;`, [vehicleId || '', Date.now(), uid]);
  return { activeVehicleId: vehicleId || '' };
}

export async function consumeItemUse(userId, itemId, botConfig = null) {
  const uid = String(userId);
  const def = getItemDef(itemId);
  if (!def || def.category !== 'consumable') throw new Error('Vật phẩm này không thể sử dụng trực tiếp!');
  const prof = await getFullPlayerProfile(uid, botConfig);
  if (!prof.godMode) {
    const ok = await consumeInventoryByItemId(uid, itemId, 1);
    if (!ok) throw new Error(`Bạn không còn ${def.name} trong túi!`);
  }
  const r = def.restore || {};
  const nextHunger = Math.min(100, prof.hunger + (r.hunger || 0));
  const nextThirst = Math.min(100, prof.thirst + (r.thirst || 0));
  const nextArmor = Math.min(prof.maxArmor, prof.armor + (r.armor || 0));
  const nextFuel = Math.min(100, prof.vehicleFuel + (r.fuel || 0));
  await db.run(
    `UPDATE city_players SET hunger = ?, thirst = ?, armor = ?, vehicleFuel = ?, updatedAt = ? WHERE userId = ?;`,
    [nextHunger, nextThirst, nextArmor, nextFuel, Date.now(), uid]
  );
  return { item: def, hunger: nextHunger, thirst: nextThirst, armor: nextArmor, vehicleFuel: nextFuel };
}

// === NGHỀ NGHIỆP & NHIỆM VỤ & TẠO NHÂN VẬT ===
const jobCooldowns = new Map();

export async function selectAndRunJob(userId, jobId, mode = 'work', botConfig = null) {
  const uid = String(userId);
  const job = JOBS_CATALOG[jobId];
  if (!job) throw new Error('Nghề nghiệp không tồn tại!');
  const prof = await getFullPlayerProfile(uid, botConfig);

  if (mode === 'select') {
    await db.run(`UPDATE city_players SET jobId = ?, updatedAt = ? WHERE userId = ?;`, [jobId, Date.now(), uid]);
    return { job, action: 'select' };
  }

  const last = jobCooldowns.get(uid) || 0;
  const remain = Math.ceil((last + job.cooldownSec * 1000 - Date.now()) / 1000);
  if (remain > 0 && !prof.godMode) {
    throw new Error(`Nghỉ ngơi chút nào! Chờ ${remain}s nữa mới làm ca tiếp theo.`);
  }
  jobCooldowns.set(uid, Date.now());
  const pay = await rewardPlayerIncome(uid, prof.name, job.basePay + prof.level * 60);
  await addPlayerExp(uid, 45);
  await db.run(`UPDATE city_players SET hunger = MAX(10, hunger - 8), thirst = MAX(10, thirst - 10), jobId = ? WHERE userId = ?;`, [jobId, uid]);
  return { job, action: 'work', coinsEarned: pay };
}

export async function markMissionDone(userId, missionId) {
  const uid = String(userId);
  const row = await db.get(`SELECT missionsJson FROM city_players WHERE userId = ?;`, [uid]);
  const m = safeJsonParse(row?.missionsJson, {});
  if (!m[missionId]) {
    m[missionId] = { done: true, claimed: false };
    await db.run(`UPDATE city_players SET missionsJson = ? WHERE userId = ?;`, [JSON.stringify(m), uid]);
  }
}

export async function claimMissionReward(userId, missionId, botConfig = null) {
  const uid = String(userId);
  const def = MISSIONS_CATALOG.find((x) => x.id === missionId);
  if (!def) throw new Error('Nhiệm vụ không tồn tại!');
  const prof = await getFullPlayerProfile(uid, botConfig);
  const m = { ...(prof.missions || {}) };
  if (m[missionId]?.claimed) throw new Error('Bạn đã nhận thưởng nhiệm vụ này rồi!');

  m[missionId] = { done: true, claimed: true };
  await db.run(`UPDATE city_players SET missionsJson = ? WHERE userId = ?;`, [JSON.stringify(m), uid]);
  const coinsEarned = await rewardPlayerIncome(uid, prof.name, def.rewardCoins);
  await addPlayerExp(uid, def.rewardXp);
  return { mission: def, coinsEarned };
}

export async function saveCharacterCreation(userId, patch = {}) {
  const uid = String(userId);
  const row = await db.get(`SELECT skinConfig FROM city_players WHERE userId = ?;`, [uid]);
  const curSkin = safeJsonParse(row?.skinConfig, {});
  const nextSkin = {
    ...curSkin,
    gender: patch.gender === 'female' ? 'female' : 'male',
    hairStyle: String(patch.hairStyle || curSkin.hairStyle || 'spiky'),
    hairColor: String(patch.hairColor || curSkin.hairColor || '#1e293b'),
    skinColor: String(patch.skinColor || curSkin.skinColor || '#f1c27d'),
    shirtColor: String(patch.shirtColor || curSkin.shirtColor || '#2563eb'),
    pantsColor: String(patch.pantsColor || curSkin.pantsColor || '#1e293b'),
  };
  const nextName = patch.name ? String(patch.name).trim().slice(0, 24) : null;
  await db.run(
    `UPDATE city_players SET skinConfig = ?, characterCreated = 1, name = COALESCE(?, name), updatedAt = ? WHERE userId = ?;`,
    [JSON.stringify(nextSkin), nextName, Date.now(), uid]
  );
  return nextSkin;
}

export { WORLD_ZONES, ITEMS_CATALOG, VEHICLES_CATALOG, JOBS_CATALOG, MISSIONS_CATALOG };
