// Emberfall Command — pure game engine (no DOM, no rendering).
// Grid tactics with action points, terrain cover, line of sight, the headline
// FLANKING + OVERWATCH systems, morale/panic, class abilities, enemy AI and a
// 12-mission campaign. Fully deterministic per seed; the test suite imports
// this file directly in Node and simulates whole missions headlessly.

import { Rng } from './rng.js';
import { TILE, TILE_INFO, CLASSES, ENEMY_TYPES, MISSIONS, PERKS, freshSquadStats, SOLDIER_NAMES } from './data.js';

export const W = 14, H = 10;
export const idx = (x, y) => y * W + x;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const euclid = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ---------------------------------------------------------------- mission gen
// Seeded layout per biome: wall clusters, cover lines, high ground, rough and
// hazard patches, an objective zone / relays, squad deploy left, enemies right.
export function generateMission(missionIndex, seed, squadStats = freshSquadStats(), squadHp = null) {
  const mission = MISSIONS[missionIndex];
  const rng = new Rng(`${seed}:mission:${missionIndex}`);
  const grid = new Array(W * H).fill(TILE.PLAIN);
  const put = (x, y, t) => { if (inBounds(x, y)) grid[idx(x, y)] = t; };
  const scatter = (t, n, x0, x1) => {
    for (let i = 0; i < n; i++) {
      const x = rng.int(x0, x1), y = rng.int(0, H - 1);
      if (grid[idx(x, y)] === TILE.PLAIN) put(x, y, t);
    }
  };
  // Wall clusters (ruins / depot blocks / foundry machinery) shape the lanes.
  const clusters = 4 + mission.biome;
  for (let c = 0; c < clusters; c++) {
    const cx = rng.int(3, W - 4), cy = rng.int(1, H - 2), len = rng.int(2, 4), vert = rng.chance(0.5);
    for (let i = 0; i < len; i++) put(cx + (vert ? 0 : i), cy + (vert ? i : 0), TILE.WALL);
  }
  scatter(TILE.HIGH, 7, 2, W - 3);
  scatter(TILE.ROUGH, 9, 2, W - 3);
  scatter(TILE.HAZARD, 3 + mission.biome * 2, 3, W - 4);
  scatter(TILE.HALF, 12, 2, W - 3);
  scatter(TILE.FULL, 7, 2, W - 3);
  // Guaranteed cover lines near both deploy zones so turn 1 has real choices.
  for (let y = 1; y < H - 1; y += 2) { put(2, y, TILE.HALF); put(W - 3, y, TILE.HALF); }
  put(3, 2, TILE.FULL); put(3, H - 3, TILE.FULL); put(W - 4, 2, TILE.FULL); put(W - 4, H - 3, TILE.FULL);
  put(6, 4, TILE.HIGH); put(7, 5, TILE.HIGH); put(6, 5, TILE.HALF); put(7, 4, TILE.HALF);

  const state = {
    missionIndex, mission, seed: String(seed), grid, rng: new Rng(`${seed}:combat:${missionIndex}`),
    turn: 1, phase: 'player', units: [], relays: [], log: [], stats: squadStats,
    holdTurns: 0, kills: 0, shotsFired: 0, flankShots: 0, owShots: 0, over: false, won: false,
    secondWindUsed: false, killRefundUsed: false, score: 0,
  };
  // Objective furniture.
  if (mission.objective === 'hold' || mission.objective === 'extract') {
    const zx = mission.objective === 'hold' ? 7 : W - 2;
    for (let dy = -1; dy <= 1; dy++) for (let dx = 0; dx <= 1; dx++) put(zx + dx, 4 + dy, TILE.ZONE);
  }
  if (mission.objective === 'relays') {
    [[10, 1], [11, 5], [10, 8]].forEach(([x, y], i) => {
      put(x, y, TILE.PLAIN);
      state.relays.push({ id: 'relay' + i, x, y, hp: 10, maxHp: 10, alive: true, name: 'Signal Relay' });
    });
  }
  // Squad: all 8 classes deploy (6 on early missions, full 8 later).
  const squadSize = missionIndex < 2 ? 6 : 8;
  const deploy = [[0, 1], [0, 3], [0, 5], [0, 7], [1, 2], [1, 4], [1, 6], [1, 8]];
  for (let i = 0; i < squadSize; i++) {
    const c = CLASSES[i];
    const maxHp = c.hp + squadStats.bonusHp;
    state.units.push(makeUnit({
      id: 'p' + i, side: 'player', cls: c, name: SOLDIER_NAMES[i], x: deploy[i][0], y: deploy[i][1],
      hp: squadHp && squadHp[i] != null ? Math.min(maxHp, Math.max(1, squadHp[i])) : maxHp, maxHp,
      move: c.move + squadStats.bonusMove, range: c.range + squadStats.bonusRange,
      dmg: c.dmg + squadStats.bonusDmg, acc: c.acc + squadStats.bonusAcc,
      armor: c.armor + squadStats.bonusArmor, dir: 1,
    }));
  }
  if (mission.objective === 'extract') {
    state.units.push(makeUnit({
      id: 'courier', side: 'player', cls: null, name: 'Courier', glyph: '!', color: '#ffe27a',
      x: 0, y: 4, hp: 15, maxHp: 15, move: 6, range: 0, dmg: 0, acc: 0, armor: 1, dir: 1, courier: true,
    }));
  }
  // Enemy force: composition escalates with tierCap; boss mission gets the Overlord.
  const pool = ENEMY_TYPES.filter((e) => e.tier <= mission.tierCap && e.archetype !== 'overlord');
  const spots = [];
  for (let x = W - 1; x >= W - 5; x--) for (let y = 0; y < H; y++) if (grid[idx(x, y)] !== TILE.WALL) spots.push({ x, y });
  const shuffled = rng.shuffle(spots);
  let si = 0;
  const placeEnemy = (type) => {
    while (si < shuffled.length && unitAt(state, shuffled[si].x, shuffled[si].y)) si++;
    if (si >= shuffled.length) return;
    const s = shuffled[si++];
    state.units.push(makeUnit({
      id: 'e' + state.units.length, side: 'enemy', cls: null, type, name: type.name,
      glyph: type.glyph, color: type.color, x: s.x, y: s.y, hp: type.hp, maxHp: type.hp,
      move: type.move, range: type.range, dmg: type.dmg, acc: type.acc, armor: type.armor, dir: 3,
    }));
  };
  for (let i = 0; i < mission.enemies; i++) {
    // Later slots roll higher tiers; early slots stay readable.
    const tierBias = i / Math.max(1, mission.enemies - 1);
    const wantTier = Math.min(mission.tierCap, Math.floor(tierBias * (mission.tierCap + 1) + rng.range(-0.3, 0.3)));
    const cands = pool.filter((e) => e.tier === Math.max(0, wantTier));
    placeEnemy(rng.pick(cands.length ? cands : pool));
  }
  if (mission.objective === 'boss') {
    placeEnemy(ENEMY_TYPES.find((e) => e.id === 'overlord-3'));
    placeEnemy(ENEMY_TYPES.find((e) => e.id === 'warden-2'));
    placeEnemy(ENEMY_TYPES.find((e) => e.id === 'howler-2'));
  }
  log(state, `${mission.name}: ${mission.brief}`);
  return state;
}

function makeUnit(o) {
  return {
    ap: 2, alive: true, overwatch: false, suppressed: false, marked: false, cloaked: false,
    morale: 100, panicked: false, cd: 0, aimBonus: 0, owTargeted: false, ...o,
    glyph: o.glyph || (o.cls ? o.cls.glyph : '?'), color: o.color || (o.cls ? o.cls.color : '#fff'),
  };
}
export function log(state, msg) { state.log.push(msg); if (state.log.length > 60) state.log.shift(); }
export const living = (state, side) => state.units.filter((u) => u.alive && (!side || u.side === side));
export function unitAt(state, x, y) { return state.units.find((u) => u.alive && u.x === x && u.y === y) || null; }
export const tileAt = (state, x, y) => (inBounds(x, y) ? state.grid[idx(x, y)] : TILE.WALL);

// ------------------------------------------------------------ pathfinding/LOS
// Dijkstra over terrain costs; occupied tiles and walls are impassable
// (allies may be passed through, never stopped on).
export function reachable(state, unit, budget) {
  const cost = new Map(), prev = new Map();
  const key = (x, y) => x + ',' + y;
  cost.set(key(unit.x, unit.y), 0);
  const open = [{ x: unit.x, y: unit.y, c: 0 }];
  while (open.length) {
    open.sort((a, b) => a.c - b.c);
    const cur = open.shift();
    if (cur.c > cost.get(key(cur.x, cur.y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const info = TILE_INFO[tileAt(state, nx, ny)];
      if (!info.passable) continue;
      const occ = unitAt(state, nx, ny);
      if (occ && occ.side !== unit.side) continue;
      const nc = cur.c + info.cost;
      if (nc > budget) continue;
      if (nc < (cost.get(key(nx, ny)) ?? Infinity)) {
        cost.set(key(nx, ny), nc);
        prev.set(key(nx, ny), key(cur.x, cur.y));
        open.push({ x: nx, y: ny, c: nc });
      }
    }
  }
  const tiles = [];
  for (const [k, c] of cost) {
    const [x, y] = k.split(',').map(Number);
    if ((x !== unit.x || y !== unit.y) && !unitAt(state, x, y)) tiles.push({ x, y, cost: c });
  }
  const pathTo = (x, y) => {
    if (!cost.has(key(x, y))) return null;
    const path = []; let k = key(x, y);
    while (k) { const [px, py] = k.split(',').map(Number); path.unshift({ x: px, y: py }); k = prev.get(k); }
    return path;
  };
  return { tiles, cost, pathTo };
}

// Bresenham line of sight; walls block, units do not.
export function hasLos(state, a, b) {
  let x0 = a.x, y0 = a.y;
  const dx = Math.abs(b.x - x0), dy = -Math.abs(b.y - y0);
  const sx = x0 < b.x ? 1 : -1, sy = y0 < b.y ? 1 : -1;
  let err = dx + dy;
  for (let guard = 0; guard < 64; guard++) {
    if (x0 === b.x && y0 === b.y) return true;
    if (!(x0 === a.x && y0 === a.y) && TILE_INFO[tileAt(state, x0, y0)].blocksLos) return false;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
  return true;
}

// ------------------------------------------------------------------- flanking
// A shot FLANKS when it arrives from the target's side/rear arc (facing dir),
// or as CROSSFIRE when an ally of the shooter threatens the opposite side.
// Flanking negates cover and adds hit/damage — the headline mechanic.
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // N E S W
export function flankInfo(state, shooter, target) {
  const vx = shooter.x - target.x, vy = shooter.y - target.y;
  const [fx, fy] = DIRS[target.dir];
  const dot = (vx * fx + vy * fy) / (Math.hypot(vx, vy) || 1);
  const arc = dot < -0.35 ? 'rear' : dot < 0.45 ? 'side' : 'front';
  let crossfire = false;
  for (const ally of living(state, shooter.side)) {
    if (ally === shooter || ally.courier) continue;
    const ax = ally.x - target.x, ay = ally.y - target.y;
    if (Math.hypot(ax, ay) > ally.range + 2) continue;
    if (!hasLos(state, ally, target)) continue;
    const cos = (vx * ax + vy * ay) / ((Math.hypot(vx, vy) || 1) * (Math.hypot(ax, ay) || 1));
    if (cos < -0.45) { crossfire = true; break; }
  }
  const flanked = arc !== 'front' || crossfire || (state.stats.crossfirePlus && crossfire);
  return { arc, crossfire, flanked };
}

// Full hit-chance breakdown, shown verbatim in the UI panel.
export function hitBreakdown(state, shooter, target, opts = {}) {
  const d = euclid(shooter, target);
  const flank = flankInfo(state, shooter, target);
  const parts = [];
  let total = 72 + shooter.acc;
  parts.push(['Base + skill', 72 + shooter.acc]);
  const rangePen = d > 5 ? -Math.round((d - 5) * 4) : d <= 2 ? 10 : 0;
  if (rangePen) { total += rangePen; parts.push([d <= 2 ? 'Point blank' : 'Long range', rangePen]); }
  const shooterTile = tileAt(state, shooter.x, shooter.y);
  const targetTile = tileAt(state, target.x, target.y);
  if (shooterTile === TILE.HIGH && targetTile !== TILE.HIGH) {
    const b = 10 * (shooter.side === 'player' ? state.stats.highMul : 1);
    total += b; parts.push(['High ground', b]);
  }
  if (targetTile === TILE.HIGH && shooterTile !== TILE.HIGH) { total -= 10; parts.push(['Target elevated', -10]); }
  let cover = TILE_INFO[targetTile].cover;
  if (target.side === 'player') cover += cover > 0 ? state.stats.coverBonus : 0;
  if (flank.flanked && cover > 0) { parts.push(['Cover NEGATED (flank)', 0]); cover = 0; }
  else if (cover > 0) { total -= cover; parts.push([TILE_INFO[targetTile].name, -cover]); }
  if (flank.flanked) {
    const b = shooter.side === 'player' ? state.stats.flankHit : 15;
    total += b; parts.push([flank.crossfire ? 'CROSSFIRE flank' : `FLANK (${flank.arc})`, b]);
  }
  if (target.marked) { total += 15; parts.push(['Marked target', 15]); }
  if (shooter.suppressed) { total -= 30; parts.push(['Suppressed', -30]); }
  if (shooter.aimBonus) { total += shooter.aimBonus; parts.push(['Rally aim', shooter.aimBonus]); }
  if (shooter.cloaked) { total += 20; parts.push(['Cloak strike', 20]); }
  if (opts.overwatch) {
    const b = -10 + (shooter.side === 'player' ? state.stats.owAcc : 0);
    total += b; parts.push(['Overwatch reaction', b]);
  }
  total = Math.max(5, Math.min(95, Math.round(total)));
  return { total, parts, flank, distance: d };
}

export function canShoot(state, shooter, target) {
  return shooter.alive && target.alive && shooter.side !== target.side && !target.cloaked &&
    euclid(shooter, target) <= shooter.range + 0.5 && hasLos(state, shooter, target);
}

// -------------------------------------------------------------------- actions
// Every action returns an event list the renderer turns into tracers, damage
// numbers, particles and sound. The engine itself never touches the DOM.
function faceToward(unit, x, y) {
  const dx = x - unit.x, dy = y - unit.y;
  if (Math.abs(dx) >= Math.abs(dy)) unit.dir = dx >= 0 ? 1 : 3;
  else unit.dir = dy >= 0 ? 2 : 0;
}

export function applyDamage(state, target, raw, source, events, label = '') {
  const dmg = Math.max(1, raw - (target.armor || 0));
  target.hp -= dmg;
  events.push({ type: 'damage', x: target.x, y: target.y, amount: dmg, label, side: target.side });
  if (target.hp <= 0 && target.alive) {
    if (target.side === 'player' && state.stats.secondWind && !state.secondWindUsed && !target.courier) {
      state.secondWindUsed = true; target.hp = 4;
      log(state, `${target.name} refuses to fall — Second Wind!`);
      events.push({ type: 'heal', x: target.x, y: target.y, amount: 4, label: 'SECOND WIND' });
      return dmg;
    }
    target.alive = false; target.hp = 0; target.overwatch = false;
    events.push({ type: 'death', x: target.x, y: target.y, name: target.name, side: target.side });
    log(state, `${target.name} is down.`);
    if (source && source.side === 'player' && target.side === 'enemy') {
      state.kills++;
      if (state.stats.killRefund && !state.killRefundUsed && state.phase === 'player') {
        state.killRefundUsed = true; source.ap = Math.min(2, source.ap + 1);
      }
    }
    // Morale shock: nearby allies of the fallen may panic next activation.
    for (const ally of living(state, target.side)) {
      if (dist(ally, target) <= 4) {
        ally.morale -= target.type && target.type.role === 'boss' ? 60 : 22;
        if (ally.side === 'player') ally.morale += state.stats.moraleBonus > 0 ? 22 : 0;
      }
    }
  }
  return dmg;
}

export function shoot(state, shooter, target, opts = {}) {
  const events = [];
  const bd = hitBreakdown(state, shooter, target, opts);
  faceToward(shooter, target.x, target.y);
  const roll = state.rng.int(1, 100);
  const hit = roll <= bd.total;
  const crit = hit && roll <= 10;
  state.shotsFired++;
  if (bd.flank.flanked) state.flankShots++;
  if (opts.overwatch) state.owShots++;
  events.push({
    type: 'shot', from: { x: shooter.x, y: shooter.y }, to: { x: target.x, y: target.y },
    hit, crit, flank: bd.flank.flanked, overwatch: !!opts.overwatch, chance: bd.total,
  });
  log(state, `${shooter.name} fires at ${target.name} (${bd.total}%${bd.flank.flanked ? ', FLANKED' : ''}) — ${hit ? 'HIT' : 'miss'}.`);
  if (hit) {
    let dmg = shooter.dmg + state.rng.int(0, 2);
    if (bd.flank.flanked) dmg += shooter.side === 'player' ? state.stats.flankDmg : 2;
    if (crit) dmg += 3;
    applyDamage(state, target, dmg, shooter, events, crit ? 'CRIT' : bd.flank.flanked ? 'FLANK' : '');
  }
  shooter.cloaked = false;
  checkEnd(state);
  return events;
}

// Moving steps tile by tile; each step may trigger enemy OVERWATCH reaction
// fire (the second headline mechanic). Returns events; mover may die en route.
export function moveUnit(state, unit, path) {
  const events = [];
  for (let i = 1; i < path.length; i++) {
    if (!unit.alive) break;
    const step = path[i];
    faceToward(unit, step.x, step.y);
    unit.x = step.x; unit.y = step.y;
    events.push({ type: 'step', x: step.x, y: step.y, side: unit.side });
    if (tileAt(state, step.x, step.y) === TILE.HAZARD && !(unit.side === 'player' && state.stats.hazardImmune)) {
      applyDamage(state, unit, 2, null, events, 'EMBER');
      if (!unit.alive) break;
    }
    for (const watcher of living(state, unit.side === 'player' ? 'enemy' : 'player')) {
      if (!watcher.overwatch || watcher.suppressed) continue;
      if (unit.side === 'player' && state.stats.ghost && unit.owTargeted) continue;
      if (canShoot(state, watcher, unit)) {
        watcher.overwatch = false;
        unit.owTargeted = true;
        log(state, `${watcher.name} OVERWATCH fires on ${unit.name}!`);
        events.push(...shoot(state, watcher, unit, { overwatch: true }));
        if (!unit.alive) break;
      }
    }
  }
  checkEnd(state);
  return events;
}

export function setOverwatch(state, unit) {
  unit.overwatch = true;
  log(state, `${unit.name} sets OVERWATCH.`);
  return [{ type: 'overwatch', x: unit.x, y: unit.y, side: unit.side }];
}

// Class signature abilities. target is a unit or {x,y} depending on ability.
export function useAbility(state, unit, target) {
  const events = [];
  const ability = unit.cls ? unit.cls.ability : null;
  if (!ability || unit.cd > 0) return events;
  const S = state.stats;
  if (ability === 'heal' && target && target.side === 'player') {
    const amount = 6 + S.healBonus;
    target.hp = Math.min(target.maxHp, target.hp + amount);
    target.morale = Math.min(100, target.morale + 25);
    events.push({ type: 'heal', x: target.x, y: target.y, amount });
    log(state, `${unit.name} patches ${target.name} (+${amount} HP).`);
  } else if (ability === 'mark' && target) {
    target.marked = true;
    events.push({ type: 'mark', x: target.x, y: target.y });
    log(state, `${unit.name} MARKS ${target.name} (+15 to hit).`);
  } else if (ability === 'suppress' && target) {
    target.suppressed = true; target.overwatch = false; target.morale -= 30;
    events.push({ type: 'suppress', x: target.x, y: target.y });
    log(state, `${unit.name} SUPPRESSES ${target.name}.`);
    applyDamage(state, target, 2, unit, events, 'PINNED');
  } else if (ability === 'grenade' && target) {
    events.push({ type: 'grenade', x: target.x, y: target.y });
    log(state, `${unit.name} lobs an ember grenade!`);
    for (const u of living(state)) {
      if (Math.abs(u.x - target.x) <= 1 && Math.abs(u.y - target.y) <= 1) {
        applyDamage(state, u, 5 + S.grenadeBonus, unit, events, 'BLAST');
      }
    }
    for (const r of state.relays) {
      if (r.alive && Math.abs(r.x - target.x) <= 1 && Math.abs(r.y - target.y) <= 1) damageRelay(state, r, 6, events);
    }
    if (tileAt(state, target.x, target.y) === TILE.PLAIN) state.grid[idx(target.x, target.y)] = TILE.HAZARD;
  } else if (ability === 'deploy' && target) {
    state.grid[idx(target.x, target.y)] = TILE.FULL;
    events.push({ type: 'deploy', x: target.x, y: target.y });
    log(state, `${unit.name} deploys full cover.`);
  } else if (ability === 'cloak') {
    unit.cloaked = true;
    events.push({ type: 'cloak', x: unit.x, y: unit.y });
    log(state, `${unit.name} cloaks.`);
  } else if (ability === 'dash') {
    unit.ap += 1; unit.dashMove = 4;
    events.push({ type: 'dash', x: unit.x, y: unit.y });
    log(state, `${unit.name} dashes (extra move).`);
  } else if (ability === 'rally') {
    const radius = 4 + S.rallyBonus;
    for (const ally of living(state, 'player')) {
      if (dist(ally, unit) <= radius) {
        ally.ap = Math.min(3, ally.ap + 1); ally.morale = 100; ally.panicked = false;
        if (S.rallyBonus) ally.aimBonus = 10;
        events.push({ type: 'rally', x: ally.x, y: ally.y });
      }
    }
    log(state, `${unit.name} RALLIES the squad (+1 AP).`);
  } else {
    return events;
  }
  unit.cd = Math.max(1, (unit.cls.cd || 2) - S.cdBonus);
  checkEnd(state);
  return events;
}

export function damageRelay(state, relay, dmg, events) {
  relay.hp -= dmg;
  events.push({ type: 'damage', x: relay.x, y: relay.y, amount: dmg, label: 'RELAY' });
  if (relay.hp <= 0 && relay.alive) {
    relay.alive = false;
    events.push({ type: 'death', x: relay.x, y: relay.y, name: 'Signal Relay', side: 'enemy' });
    log(state, 'Signal relay destroyed!');
  }
  checkEnd(state);
}

// ------------------------------------------------------------- turn structure
export function startPhase(state, side) {
  state.phase = side;
  state.killRefundUsed = false;
  for (const u of living(state, side)) {
    u.ap = 2; u.overwatch = false; u.owTargeted = false; u.aimBonus = 0; u.dashMove = 0;
    if (u.cd > 0) u.cd--;
    // Panic check: broken morale skips the activation (flee handled by AI).
    u.panicked = u.morale < 35 && state.rng.chance(0.65);
    if (u.panicked) { u.ap = 1; log(state, `${u.name} PANICS!`); }
    u.morale = Math.min(100, u.morale + 12);
  }
  // Suppression/marked wear off at the start of the victim's own phase end.
  for (const u of living(state, side === 'player' ? 'enemy' : 'player')) {
    u.suppressed = false;
  }
}

export function endPlayerTurn(state) {
  // Hold objective ticks when a soldier stands in the zone at end of turn.
  if (state.mission.objective === 'hold') {
    const inZone = living(state, 'player').some((u) => tileAt(state, u.x, u.y) === TILE.ZONE);
    if (inZone) { state.holdTurns++; log(state, `Zone held ${state.holdTurns}/3.`); }
  }
  checkEnd(state);
  if (state.over) return [];
  startPhase(state, 'enemy');
  const events = enemyTurn(state);
  if (!state.over) { state.turn++; startPhase(state, 'player'); }
  checkEnd(state);
  return events;
}

export function checkEnd(state) {
  if (state.over) return;
  const players = living(state, 'player').filter((u) => !u.courier);
  const courier = state.units.find((u) => u.courier);
  const enemies = living(state, 'enemy');
  const obj = state.mission.objective;
  let won = null;
  if (players.length === 0) won = false;
  else if (courier && !courier.alive) won = false;
  else if (obj === 'eliminate' || obj === 'boss') { if (enemies.length === 0) won = true; }
  else if (obj === 'relays') { if (state.relays.every((r) => !r.alive)) won = true; }
  else if (obj === 'hold') { if (state.holdTurns >= 3) won = true; }
  else if (obj === 'extract') {
    if (courier && tileAt(state, courier.x, courier.y) === TILE.ZONE) won = true;
    else if (enemies.length === 0) won = true;
  }
  if (won !== null) {
    state.over = true; state.won = won; state.phase = 'done';
    const survivors = players.length;
    const base = state.kills * 100 + survivors * 150 + Math.max(0, (state.mission.par + 4 - state.turn)) * 80;
    state.score = Math.round((won ? base + 500 : Math.round(base / 3)) * state.stats.scoreMul);
    log(state, won ? `VICTORY — score ${state.score}.` : 'The squad has fallen.');
  }
}

export function gradeFor(state) {
  if (!state.won) return 'F';
  const ratio = state.score / (state.mission.enemies * 100 + 8 * 150 + 500);
  return ratio > 0.92 ? 'S' : ratio > 0.78 ? 'A' : ratio > 0.62 ? 'B' : ratio > 0.45 ? 'C' : 'D';
}

// ------------------------------------------------------------------ enemy AI
// Each enemy scores every reachable tile: shot quality (hit% x damage, flank
// and cover aware), its own cover, distance to preferred range, hazard and
// overwatch-lane penalties. Roles bend the weights: stalkers hunt flanks,
// snipers keep distance, brutes charge, acolytes heal, sappers grenade,
// gunners suppress, howlers break morale, wardens anchor, overlord bosses.
function bestTarget(state, unit) {
  let best = null, bestScore = -1;
  for (const t of living(state, unit.side === 'player' ? 'enemy' : 'player')) {
    if (!canShoot(state, unit, t)) continue;
    const bd = hitBreakdown(state, unit, t);
    // Focus wounded targets and the courier; finish kills.
    let score = (bd.total / 100) * unit.dmg + (t.hp <= unit.dmg ? 6 : 0) + (1 - t.hp / t.maxHp) * 3;
    if (t.courier) score += 5;
    if (bd.flank.flanked) score += 2;
    if (score > bestScore) { bestScore = score; best = { target: t, bd, score }; }
  }
  return best;
}

function tileScore(state, unit, x, y) {
  const role = unit.type ? unit.type.role : 'skirmisher';
  const tile = tileAt(state, x, y);
  let score = TILE_INFO[tile].cover * 0.09;
  if (tile === TILE.HIGH) score += 2.2;
  if (tile === TILE.HAZARD) score -= 6;
  const foes = living(state, unit.side === 'player' ? 'enemy' : 'player');
  if (!foes.length) return score;
  const nearest = Math.min(...foes.map((f) => euclid({ x, y }, f)));
  const preferred = role === 'sniper' ? 8 : role === 'charger' || role === 'flanker' ? 2.5
    : role === 'anchor' ? 6 : Math.max(3, unit.range - 2);
  score -= Math.abs(nearest - preferred) * (role === 'charger' ? 1.6 : 0.85);
  // Shot quality from this tile (probe with a ghost position).
  const ghost = { ...unit, x, y };
  let bestShot = 0;
  for (const t of foes) {
    if (euclid(ghost, t) <= unit.range + 0.5 && hasLos(state, ghost, t) && !t.cloaked) {
      const bd = hitBreakdown(state, ghost, t);
      let s = (bd.total / 100) * unit.dmg + (bd.flank.flanked ? 3.2 : 0) + (t.hp <= unit.dmg ? 4 : 0);
      if (role === 'flanker' && bd.flank.flanked) s += 3;
      bestShot = Math.max(bestShot, s);
    }
  }
  score += bestShot * 1.5;
  // No shot from here at all: closing distance dominates, so two units can
  // never deadlock in mutual overwatch across a wall.
  if (bestShot === 0) score -= nearest * 1.35;
  // Standing in a watched lane is dangerous unless you are the boss.
  for (const foe of foes) {
    if (foe.overwatch && euclid(foe, { x, y }) <= foe.range && hasLos(state, foe, { x, y })) score -= 2.5;
  }
  score += state.rng.range(0, 0.6); // seeded tie-break variety
  return score;
}

export function aiActivate(state, unit) {
  const events = [];
  if (!unit.alive || state.over) return events;
  const role = unit.type ? unit.type.role : 'skirmisher';
  if (unit.panicked) {
    // Flee away from the nearest foe, then cower (no shot).
    const foes = living(state, unit.side === 'player' ? 'enemy' : 'player');
    const reach = reachable(state, unit, unit.move);
    let best = null, bestD = -1;
    for (const t of reach.tiles) {
      const d = foes.length ? Math.min(...foes.map((f) => euclid(t, f))) : 0;
      if (d > bestD) { bestD = d; best = t; }
    }
    if (best) events.push(...moveUnit(state, unit, reach.pathTo(best.x, best.y)));
    unit.ap = 0;
    return events;
  }
  // Role abilities first when they clearly pay off.
  if (role === 'medic') {
    const hurt = living(state, unit.side).filter((a) => a.hp < a.maxHp * 0.55 && dist(a, unit) <= 6)
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt) {
      hurt.hp = Math.min(hurt.maxHp, hurt.hp + 6);
      events.push({ type: 'heal', x: hurt.x, y: hurt.y, amount: 6 });
      log(state, `${unit.name} mends ${hurt.name}.`);
      unit.ap--;
    }
  }
  while (unit.ap > 0 && unit.alive && !state.over) {
    const shot = bestTarget(state, unit);
    const grenadeTarget = role === 'grenadier'
      ? living(state, 'player').find((p) => euclid(unit, p) <= 6 && living(state, 'player')
          .filter((q) => Math.abs(q.x - p.x) <= 1 && Math.abs(q.y - p.y) <= 1).length >= 2)
      : null;
    if (grenadeTarget && unit.ap >= 1) {
      events.push({ type: 'grenade', x: grenadeTarget.x, y: grenadeTarget.y });
      log(state, `${unit.name} hurls a grenade!`);
      for (const u of living(state)) {
        if (Math.abs(u.x - grenadeTarget.x) <= 1 && Math.abs(u.y - grenadeTarget.y) <= 1) {
          applyDamage(state, u, 4, unit, events, 'BLAST');
        }
      }
      unit.ap--;
      checkEnd(state);
      continue;
    }
    // Shoot now if the shot is good; otherwise move to a better tile first.
    if (shot && (shot.bd.total >= 55 || unit.ap === 1)) {
      if (role === 'suppressor' && shot.target.hp > unit.dmg + 3 && !shot.target.suppressed && state.rng.chance(0.5)) {
        shot.target.suppressed = true; shot.target.overwatch = false; shot.target.morale -= 25;
        events.push({ type: 'suppress', x: shot.target.x, y: shot.target.y });
        log(state, `${unit.name} suppresses ${shot.target.name}.`);
      } else if (role === 'morale' && state.rng.chance(0.45)) {
        shot.target.morale -= 40;
        events.push({ type: 'howl', x: shot.target.x, y: shot.target.y });
        log(state, `${unit.name} howls — ${shot.target.name}'s nerve breaks!`);
        events.push(...shoot(state, unit, shot.target));
      } else {
        events.push(...shoot(state, unit, shot.target));
      }
      unit.ap--;
      continue;
    }
    // Move: pick the best reachable tile; keep 1 AP to shoot/overwatch after.
    const reach = reachable(state, unit, unit.move);
    let best = null, bestScore = tileScore(state, unit, unit.x, unit.y) + 0.4;
    for (const t of reach.tiles) {
      const s = tileScore(state, unit, t.x, t.y);
      if (s > bestScore) { bestScore = s; best = t; }
    }
    if (best) {
      events.push(...moveUnit(state, unit, reach.pathTo(best.x, best.y)));
      unit.ap--;
    } else if (shot) {
      events.push(...shoot(state, unit, shot.target));
      unit.ap--;
    } else {
      // Nothing to shoot and nowhere better: set overwatch and hold.
      if (unit.ap >= 1 && role !== 'charger') { events.push(...setOverwatch(state, unit)); }
      unit.ap = 0;
    }
  }
  // Face the nearest foe so facing/flanking reads honestly next turn.
  const foes = living(state, unit.side === 'player' ? 'enemy' : 'player');
  if (unit.alive && foes.length) {
    const near = foes.sort((a, b) => euclid(unit, a) - euclid(unit, b))[0];
    faceToward(unit, near.x, near.y);
  }
  return events;
}

export function enemyTurn(state) {
  const events = [];
  for (const unit of living(state, 'enemy')) {
    if (state.over) break;
    events.push(...aiActivate(state, unit));
  }
  checkEnd(state);
  return events;
}

// ------------------------------------------------- headless full-mission sim
// A competent auto-player (same tile scoring as the AI, plus abilities and
// objective play) used by the test suite to prove missions terminate.
export function autoPlayerTurn(state) {
  const events = [];
  for (const unit of living(state, 'player')) {
    if (state.over || !unit.alive) continue;
    if (unit.courier) {
      const zones = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (state.grid[idx(x, y)] === TILE.ZONE) zones.push({ x, y });
      // Escort pace: creep while the field is hot, sprint once it thins out,
      // and prefer cover tiles away from watched overwatch lanes.
      const hot = living(state, 'enemy').length > 4 && state.turn < 4;
      const reach = reachable(state, unit, hot ? 3 : unit.move * 2);
      let best = null, bestScore = -Infinity;
      for (const t of reach.tiles) {
        const d = Math.min(...zones.map((z) => euclid(t, z)));
        let score = -d * 2 + TILE_INFO[tileAt(state, t.x, t.y)].cover * 0.08;
        for (const foe of living(state, 'enemy')) {
          if (foe.overwatch && euclid(foe, t) <= foe.range) score -= 6;
          if (euclid(foe, t) <= foe.range) score -= 1.5;
        }
        if (score > bestScore) { bestScore = score; best = t; }
      }
      if (best) events.push(...moveUnit(state, unit, reach.pathTo(best.x, best.y)));
      unit.ap = 0;
      continue;
    }
    // Abilities: medic heals, pyro grenades clusters, ranger marks, heavy suppresses.
    if (unit.cls && unit.cd === 0 && unit.ap > 0) {
      const ab = unit.cls.ability;
      if (ab === 'heal') {
        const hurt = living(state, 'player').filter((a) => a.hp < a.maxHp * 0.6 && dist(a, unit) <= 5)[0];
        if (hurt) { events.push(...useAbility(state, unit, hurt)); unit.ap--; }
      } else if (ab === 'grenade') {
        const cluster = living(state, 'enemy').find((e) => euclid(unit, e) <= 7 &&
          living(state, 'enemy').filter((q) => Math.abs(q.x - e.x) <= 1 && Math.abs(q.y - e.y) <= 1).length >= 2);
        if (cluster) { events.push(...useAbility(state, unit, cluster)); unit.ap--; }
      } else if (ab === 'mark') {
        const t = living(state, 'enemy').filter((e) => euclid(unit, e) <= 10 && !e.marked)
          .sort((a, b) => b.maxHp - a.maxHp)[0];
        if (t) { events.push(...useAbility(state, unit, t)); unit.ap--; }
      } else if (ab === 'rally' && state.turn > 1) {
        events.push(...useAbility(state, unit, null)); unit.ap--;
      }
    }
    // Objective bias: relays get shot; hold zone gets occupied.
    let guard = 0;
    while (unit.ap > 0 && unit.alive && !state.over && guard++ < 4) {
      const relay = state.relays.find((r) => r.alive && euclid(unit, r) <= unit.range && hasLos(state, unit, r));
      if (relay && state.mission.objective === 'relays') {
        faceToward(unit, relay.x, relay.y);
        events.push({ type: 'shot', from: { x: unit.x, y: unit.y }, to: { x: relay.x, y: relay.y }, hit: true });
        damageRelay(state, relay, unit.dmg, events);
        unit.ap--;
        continue;
      }
      const shot = bestTarget(state, unit);
      if (shot && (shot.bd.total >= 50 || unit.ap === 1)) {
        events.push(...shoot(state, unit, shot.target));
        unit.ap--;
        continue;
      }
      const reach = reachable(state, unit, unit.move);
      const objectiveBias = (t) => {
        let s = 0;
        if (state.mission.objective === 'hold' && tileAt(state, t.x, t.y) === TILE.ZONE) s += 8;
        if (state.mission.objective === 'relays') {
          const r = state.relays.find((rr) => rr.alive);
          if (r) s -= euclid(t, r) * 1.1;
        }
        return s;
      };
      let best = null;
      let bestScore = tileScore(state, unit, unit.x, unit.y) + objectiveBias(unit) + 0.4;
      for (const t of reach.tiles) {
        const s = tileScore(state, unit, t.x, t.y) + objectiveBias(t);
        if (s > bestScore) { bestScore = s; best = t; }
      }
      if (best) { events.push(...moveUnit(state, unit, reach.pathTo(best.x, best.y))); unit.ap--; }
      else if (shot) { events.push(...shoot(state, unit, shot.target)); unit.ap--; }
      else { events.push(...setOverwatch(state, unit)); unit.ap = 0; }
    }
  }
  return events;
}

export function simulateMission(missionIndex, seed, maxTurns = 40) {
  // A real campaign reaches mission N holding N-1 drafted perks; the sim
  // grants a strong representative set so late missions test true difficulty.
  const stats = freshSquadStats();
  const draftOrder = ['plating', 'optics', 'flankdrill', 'hollow', 'servos', 'armorweave',
    'overwatcher', 'medicgel', 'longshot', 'vitality', 'marksman'];
  for (let i = 0; i < missionIndex; i++) {
    const perk = PERKS.find((p) => p.id === draftOrder[i]);
    if (perk) perk.apply(stats);
  }
  const state = generateMission(missionIndex, seed, stats);
  while (!state.over && state.turn <= maxTurns) {
    autoPlayerTurn(state);
    if (state.over) break;
    endPlayerTurn(state);
  }
  if (!state.over) { state.over = true; state.won = false; }
  return state;
}

export function stateHash(state) {
  const parts = [state.turn, state.kills, state.score, state.won ? 1 : 0];
  for (const u of state.units) parts.push(`${u.id}:${u.x},${u.y},${u.hp},${u.alive ? 1 : 0}`);
  return parts.join('|');
}
