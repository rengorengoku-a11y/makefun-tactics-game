// Emberfall Command — canvas renderer (1280x720 logical space, scaled to fit).
// Draws the grid battlefield, terrain, units with class insignia, movement and
// range overlays, overwatch cones, flanking indicators, turn-order strip,
// hit-chance breakdown panel, squad cards, campaign map and end screens.
// Everything is drawn in code; there are no image assets.

import { TILE, BIOMES, CLASSES, MISSIONS, COUNTS } from './data.js';
import { W, H, tileAt, living, hitBreakdown, canShoot, euclid } from './engine.js';

export const VIEW = { w: 1280, h: 720 };
export const BOARD = { x: 16, y: 66, tile: 52 };
export const tileCenter = (x, y) => ({ x: BOARD.x + x * BOARD.tile + BOARD.tile / 2, y: BOARD.y + y * BOARD.tile + BOARD.tile / 2 });

const INK = '#f4ead8', DIM = '#b8ab93', PANEL = 'rgba(24,20,18,0.92)', LINE = '#5a4a38';
const GOLD = '#ffb454', RED = '#ff5a4d', GREEN = '#7ee08a', CYAN = '#6bd5ff';

export function rr(ctx, x, y, w, h, r = 8) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(ctx, x, y, w, h, title) {
  ctx.fillStyle = PANEL; rr(ctx, x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = LINE; ctx.lineWidth = 1.5; ctx.stroke();
  if (title) {
    ctx.fillStyle = GOLD; ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(title, x + 12, y + 20);
  }
}
function text(ctx, s, x, y, size = 14, color = INK, align = 'left', bold = false) {
  ctx.fillStyle = color; ctx.font = `${bold ? 'bold ' : ''}${size}px system-ui, sans-serif`;
  ctx.textAlign = align; ctx.fillText(s, x, y);
}
function wrap(ctx, s, x, y, maxW, lh, size = 13, color = INK) {
  const words = String(s).split(' '); let line = '', yy = y;
  ctx.font = `${size}px system-ui, sans-serif`;
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW && line) { text(ctx, line, x, yy, size, color); line = ''; yy += lh; }
    line += w + ' ';
  }
  if (line) text(ctx, line.trim(), x, yy, size, color);
  return yy + lh;
}
function bar(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; rr(ctx, x, y, w, h, 3); ctx.fill();
  ctx.fillStyle = color; rr(ctx, x, y, Math.max(3, w * Math.max(0, Math.min(1, frac))), h, 3); ctx.fill();
}

// ------------------------------------------------------------------ terrain
function drawTerrain(ctx, state, t) {
  const biome = BIOMES[state.mission.biome];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = BOARD.x + x * BOARD.tile, py = BOARD.y + y * BOARD.tile, T = BOARD.tile;
    const tile = tileAt(state, x, y);
    ctx.fillStyle = (x + y) % 2 ? biome.ground : biome.ground2;
    ctx.fillRect(px, py, T, T);
    // Deterministic speckle so ground never looks flat.
    const hsh = ((x * 73856093) ^ (y * 19349663)) >>> 0;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(px + (hsh % 40) + 4, py + ((hsh >> 6) % 40) + 4, 3, 3);
    ctx.fillRect(px + ((hsh >> 12) % 40) + 4, py + ((hsh >> 18) % 40) + 4, 2, 2);
    if (tile === TILE.HIGH) {
      ctx.fillStyle = 'rgba(255,215,130,0.16)'; ctx.fillRect(px, py, T, T);
      ctx.strokeStyle = '#ffd782'; ctx.lineWidth = 2;
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(px + 12, py + 34 - i * 11); ctx.lineTo(px + T / 2, py + 20 - i * 11); ctx.lineTo(px + T - 12, py + 34 - i * 11);
        ctx.stroke();
      }
    } else if (tile === TILE.ROUGH) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      for (let i = 0; i < 6; i++) ctx.fillRect(px + 6 + ((hsh >> (i * 4)) % 38), py + 6 + ((hsh >> (i * 4 + 2)) % 38), 5, 4);
    } else if (tile === TILE.HAZARD) {
      const fl = 0.75 + 0.25 * Math.sin(t / 160 + x * 1.7 + y);
      ctx.fillStyle = 'rgba(255,90,40,0.28)'; ctx.fillRect(px, py, T, T);
      ctx.fillStyle = '#ff7a2e';
      for (let i = 0; i < 3; i++) {
        const fx = px + 12 + i * 15, fh = (16 + ((hsh >> i * 5) % 12)) * fl;
        ctx.beginPath(); ctx.moveTo(fx - 6, py + T - 6); ctx.lineTo(fx, py + T - 6 - fh); ctx.lineTo(fx + 6, py + T - 6); ctx.fill();
      }
      ctx.fillStyle = '#ffd76b';
      ctx.beginPath(); ctx.moveTo(px + T / 2 - 4, py + T - 6); ctx.lineTo(px + T / 2, py + T - 22 * fl); ctx.lineTo(px + T / 2 + 4, py + T - 6); ctx.fill();
    } else if (tile === TILE.HALF || tile === TILE.FULL) {
      const full = tile === TILE.FULL;
      ctx.fillStyle = biome.cover;
      const bh = full ? 30 : 18, by = py + T - bh - 4;
      rr(ctx, px + 4, by, T - 8, bh, 5); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      for (let i = 0; i < 3; i++) ctx.fillRect(px + 8 + i * 14, by + 4, 10, 3);
      if (full) { ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(px + 4, by, T - 8, 4); }
      text(ctx, full ? 'FULL' : 'HALF', px + T / 2, by - 3, 9, full ? '#ffd782' : DIM, 'center', true);
    } else if (tile === TILE.WALL) {
      ctx.fillStyle = biome.wall; rr(ctx, px + 2, py + 2, T - 4, T - 4, 4); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(px + 2, py + 2, T - 4, 6);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + 2, py + T / 2); ctx.lineTo(px + T - 2, py + T / 2);
      ctx.moveTo(px + T / 2, py + 2); ctx.lineTo(px + T / 2, py + T / 2);
      ctx.moveTo(px + T / 4, py + T / 2); ctx.lineTo(px + T / 4, py + T - 2);
      ctx.moveTo(px + (3 * T) / 4, py + T / 2); ctx.lineTo(px + (3 * T) / 4, py + T - 2);
      ctx.stroke();
    } else if (tile === TILE.ZONE) {
      const pulse = 0.5 + 0.5 * Math.sin(t / 300);
      ctx.fillStyle = `rgba(107,213,255,${0.14 + pulse * 0.12})`; ctx.fillRect(px, py, T, T);
      ctx.strokeStyle = CYAN; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      ctx.strokeRect(px + 3, py + 3, T - 6, T - 6); ctx.setLineDash([]);
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
  }
  // Relays are destructible objective structures.
  for (const r of state.relays) {
    const c = tileCenter(r.x, r.y);
    ctx.fillStyle = r.alive ? '#3d4a5a' : '#2a2a2a';
    rr(ctx, c.x - 17, c.y - 17, 34, 34, 5); ctx.fill();
    ctx.strokeStyle = r.alive ? CYAN : '#555'; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, r.alive ? 'RELAY' : 'DEAD', c.x, c.y + 1, 10, r.alive ? CYAN : '#888', 'center', true);
    if (r.alive) bar(ctx, c.x - 17, c.y + 20, 34, 5, r.hp / r.maxHp, CYAN);
  }
}

// -------------------------------------------------------------------- units
const DIRV = [[0, -1], [1, 0], [0, 1], [-1, 0]];
function drawOverwatchCone(ctx, unit) {
  const c = tileCenter(unit.x, unit.y);
  const [dx, dy] = DIRV[unit.dir];
  const base = Math.atan2(dy, dx), spread = 0.62, radius = Math.min(unit.range, 7) * BOARD.tile;
  const grad = ctx.createRadialGradient(c.x, c.y, 10, c.x, c.y, radius);
  const col = unit.side === 'player' ? '107,213,255' : '255,90,77';
  grad.addColorStop(0, `rgba(${col},0.30)`); grad.addColorStop(1, `rgba(${col},0.02)`);
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.moveTo(c.x, c.y);
  ctx.arc(c.x, c.y, radius, base - spread, base + spread); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = `rgba(${col},0.5)`; ctx.lineWidth = 1.5; ctx.stroke();
}

function drawUnit(ctx, state, unit, ui, t) {
  const c = tileCenter(unit.x, unit.y);
  const bob = Math.sin(t / 420 + unit.x * 2 + unit.y) * 1.5;
  const selected = ui.selectedId === unit.id;
  const hovered = ui.hoverUnitId === unit.id;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(c.x, c.y + 18, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
  if (selected || hovered) {
    ctx.strokeStyle = selected ? GOLD : '#fff'; ctx.lineWidth = selected ? 3 : 2;
    ctx.setLineDash(selected ? [] : [5, 4]);
    ctx.beginPath(); ctx.arc(c.x, c.y, 24 + Math.sin(t / 200) * 2, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  const body = ctx.createRadialGradient(c.x - 6, c.y - 8 + bob, 4, c.x, c.y + bob, 21);
  body.addColorStop(0, '#ffffff'); body.addColorStop(0.25, unit.color); body.addColorStop(1, shade(unit.color, -55));
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(c.x, c.y + bob, 19, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = unit.side === 'player' ? '#ffe9c4' : '#5a1410'; ctx.lineWidth = 2.5; ctx.stroke();
  // Facing wedge + weapon tick: facing is what flanking reads, so make it loud.
  const [dx, dy] = DIRV[unit.dir];
  ctx.fillStyle = unit.side === 'player' ? GOLD : RED;
  ctx.beginPath();
  ctx.moveTo(c.x + dx * 26, c.y + bob + dy * 26);
  ctx.lineTo(c.x + dx * 15 - dy * 7, c.y + bob + dy * 15 + dx * 7);
  ctx.lineTo(c.x + dx * 15 + dy * 7, c.y + bob + dy * 15 - dx * 7);
  ctx.closePath(); ctx.fill();
  text(ctx, unit.glyph, c.x, c.y + bob + 7, 19, '#1c1410', 'center', true);
  if (unit.type && unit.type.tier > 0) {
    text(ctx, '★'.repeat(unit.type.tier), c.x, c.y - 24, 11, GOLD, 'center', true);
  }
  if (unit.courier) text(ctx, 'COURIER', c.x, c.y - 24, 10, '#ffe27a', 'center', true);
  // HP bar + AP pips + status tags.
  bar(ctx, c.x - 20, c.y + 21, 40, 6, unit.hp / unit.maxHp, unit.hp / unit.maxHp > 0.35 ? GREEN : RED);
  text(ctx, `${unit.hp}`, c.x + 25, c.y + 27, 11, INK, 'left', true);
  if (unit.side === 'player') {
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = i < unit.ap ? GOLD : 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(c.x - 14 + i * 11, c.y - 21, 4, 0, Math.PI * 2); ctx.fill();
    }
  }
  const tags = [];
  if (unit.overwatch) tags.push(['OW', CYAN]);
  if (unit.suppressed) tags.push(['PIN', '#ff9d4d']);
  if (unit.marked) tags.push(['MRK', RED]);
  if (unit.cloaked) tags.push(['CLK', '#c39bff']);
  if (unit.panicked) tags.push(['PANIC', RED]);
  tags.forEach(([s, col], i) => {
    const tx = c.x - 20 + i * 30;
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; rr(ctx, tx, c.y + 29, 28, 13, 3); ctx.fill();
    text(ctx, s, tx + 14, c.y + 39, 9, col, 'center', true);
  });
  if (unit.cloaked) { ctx.fillStyle = 'rgba(20,16,40,0.45)'; ctx.beginPath(); ctx.arc(c.x, c.y, 19, 0, Math.PI * 2); ctx.fill(); }
}

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, v + amt));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

// ---------------------------------------------------------------- battle UI
function objectiveText(state) {
  const o = state.mission.objective;
  if (o === 'eliminate') return `Eliminate all hostiles (${living(state, 'enemy').length} left)`;
  if (o === 'boss') return `Destroy the Overlord (${living(state, 'enemy').length} hostiles left)`;
  if (o === 'hold') return `Hold the zone: ${state.holdTurns}/3 turns`;
  if (o === 'relays') return `Destroy relays: ${state.relays.filter((r) => !r.alive).length}/3`;
  if (o === 'extract') return 'Escort the Courier into the extraction zone';
  return '';
}

export function drawBattle(ctx, state, ui, t) {
  const biome = BIOMES[state.mission.biome];
  ctx.fillStyle = '#171210'; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const grad = ctx.createLinearGradient(0, 0, 0, 60);
  grad.addColorStop(0, '#3a2418'); grad.addColorStop(1, '#241812');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, VIEW.w, 58);
  text(ctx, 'EMBERFALL COMMAND', 16, 26, 21, GOLD, 'left', true);
  text(ctx, `Mission ${state.missionIndex + 1}/12 · ${state.mission.name} · ${biome.name} · seed ${state.seed}`, 16, 48, 13, DIM);
  text(ctx, `TURN ${state.turn}`, 560, 28, 20, INK, 'center', true);
  text(ctx, state.phase === 'player' ? 'YOUR MOVE — flank them, set overwatch' : state.phase === 'enemy' ? 'ENEMY PHASE' : 'MISSION OVER',
    560, 48, 12, state.phase === 'player' ? GREEN : RED, 'center', true);
  text(ctx, `Kills ${state.kills} · Flank shots ${state.flankShots} · Overwatch shots ${state.owShots}`, 1264, 26, 13, INK, 'right');
  text(ctx, objectiveText(state), 1264, 48, 13, CYAN, 'right', true);

  ctx.save();
  if (ui.shake > 0) ctx.translate((Math.sin(t * 0.09) * ui.shake), (Math.cos(t * 0.11) * ui.shake));
  drawTerrain(ctx, state, t);
  // Movement range overlay for the selected soldier.
  if (ui.moveTiles) {
    for (const mt of ui.moveTiles) {
      const px = BOARD.x + mt.x * BOARD.tile, py = BOARD.y + mt.y * BOARD.tile;
      ctx.fillStyle = 'rgba(126,224,138,0.34)'; ctx.fillRect(px + 2, py + 2, BOARD.tile - 4, BOARD.tile - 4);
      ctx.strokeStyle = 'rgba(170,255,180,0.85)'; ctx.lineWidth = 1.6;
      ctx.strokeRect(px + 2.5, py + 2.5, BOARD.tile - 5, BOARD.tile - 5);
    }
  }
  if (ui.pathPreview && ui.pathPreview.length > 1) {
    ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ui.pathPreview.forEach((p, i) => { const c = tileCenter(p.x, p.y); i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y); });
    ctx.stroke(); ctx.setLineDash([]);
  }
  if (ui.aoeTile) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const px = BOARD.x + (ui.aoeTile.x + dx) * BOARD.tile, py = BOARD.y + (ui.aoeTile.y + dy) * BOARD.tile;
      ctx.fillStyle = 'rgba(255,90,40,0.35)'; ctx.fillRect(px + 1, py + 1, BOARD.tile - 2, BOARD.tile - 2);
      ctx.strokeStyle = '#ff7a2e'; ctx.strokeRect(px + 1.5, py + 1.5, BOARD.tile - 3, BOARD.tile - 3);
    }
    const c = tileCenter(ui.aoeTile.x, ui.aoeTile.y);
    text(ctx, 'EMBER GRENADE 3x3', c.x, c.y - BOARD.tile - 8, 13, '#ffb454', 'center', true);
  }
  for (const u of living(state)) if (u.overwatch) drawOverwatchCone(ctx, u);
  // Flank/crossfire indicator between selected shooter and hovered target.
  const sel = state.units.find((u) => u.id === ui.selectedId);
  const hov = state.units.find((u) => u.id === ui.hoverUnitId);
  if (sel && hov && sel.side !== hov.side && canShoot(state, sel, hov)) {
    const bd = hitBreakdown(state, sel, hov);
    const a = tileCenter(sel.x, sel.y), b = tileCenter(hov.x, hov.y);
    ctx.strokeStyle = bd.flank.flanked ? GOLD : 'rgba(255,255,255,0.65)';
    ctx.lineWidth = bd.flank.flanked ? 3.5 : 2; ctx.setLineDash([8, 5]);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
    if (bd.flank.flanked) {
      const mx = (a.x + b.x) / 2, my = Math.min(a.y, b.y) - 42;
      ctx.fillStyle = GOLD; rr(ctx, mx - 84, my - 15, 168, 25, 6); ctx.fill();
      ctx.strokeStyle = '#241408'; ctx.lineWidth = 1.5; ctx.stroke();
      text(ctx, bd.flank.crossfire ? 'CROSSFIRE FLANK!' : `FLANKED (${bd.flank.arc})!`, mx, my + 2, 14, '#241408', 'center', true);
    }
  }
  for (const u of living(state)) drawUnit(ctx, state, u, ui, t);
  // Tracers / floaters / particles from the event system.
  for (const tr of ui.tracers) {
    const a = tileCenter(tr.from.x, tr.from.y), b = tileCenter(tr.to.x, tr.to.y);
    ctx.strokeStyle = tr.flank ? GOLD : tr.overwatch ? CYAN : '#ffe9c4';
    ctx.globalAlpha = Math.max(0, tr.life); ctx.lineWidth = tr.flank ? 4 : 2.5;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(b.x, b.y, tr.hit ? 7 : 4, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  for (const p of ui.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
    ctx.fillStyle = p.color; ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
    ctx.globalAlpha = 1;
  }
  for (const f of ui.floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
    text(ctx, f.text, f.x, f.y, f.big ? 24 : 17, f.color, 'center', true);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  drawTurnOrder(ctx, state, ui);
  drawSidePanel(ctx, state, ui);
  drawSquadCards(ctx, state, ui);
  if (ui.banner) {
    ctx.fillStyle = 'rgba(20,12,8,0.82)'; rr(ctx, 120, 74, 620, 46, 10); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.stroke();
    text(ctx, ui.banner, 430, 104, 23, GOLD, 'center', true);
  }
  if (ui.help) drawHelp(ctx);
  if (ui.paused) {
    ctx.fillStyle = 'rgba(10,8,6,0.72)'; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    text(ctx, 'PAUSED', 640, 340, 52, GOLD, 'center', true);
    text(ctx, 'P to resume · R restart mission · H help · M mute', 640, 382, 17, INK, 'center');
  }
}

function drawTurnOrder(ctx, state, ui) {
  // Turn order strip under the board header: squad then hostiles, AP-aware.
  const y = 592;
  panel(ctx, 16, y, 728, 40);
  text(ctx, 'TURN ORDER', 28, y + 25, 12, GOLD, 'left', true);
  const order = [...living(state, 'player'), ...living(state, 'enemy')];
  order.slice(0, 18).forEach((u, i) => {
    const x = 118 + i * 34;
    const active = state.phase === u.side && u.ap > 0;
    ctx.globalAlpha = u.side === 'player' && u.ap === 0 ? 0.4 : 1;
    ctx.fillStyle = u.color; ctx.beginPath(); ctx.arc(x, y + 20, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ui.selectedId === u.id ? '#fff' : active ? GOLD : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = ui.selectedId === u.id || active ? 3 : 1.5; ctx.stroke();
    text(ctx, u.glyph, x, y + 25, 13, '#1c1410', 'center', true);
    if (u.overwatch) text(ctx, 'OW', x, y + 38, 8, CYAN, 'center', true);
    ctx.globalAlpha = 1;
  });
}

function drawSquadCards(ctx, state, ui) {
  const squad = state.units.filter((u) => u.side === 'player' && !u.courier);
  squad.forEach((u, i) => {
    const x = 16 + i * 92, y = 640, w = 86, h = 68;
    ctx.fillStyle = ui.selectedId === u.id ? 'rgba(90,58,24,0.95)' : PANEL;
    rr(ctx, x, y, w, h, 8); ctx.fill();
    ctx.strokeStyle = ui.selectedId === u.id ? GOLD : LINE; ctx.lineWidth = ui.selectedId === u.id ? 2.5 : 1.2; ctx.stroke();
    ctx.globalAlpha = u.alive ? 1 : 0.35;
    ctx.fillStyle = u.color; ctx.beginPath(); ctx.arc(x + 17, y + 19, 12, 0, Math.PI * 2); ctx.fill();
    text(ctx, u.glyph, x + 17, y + 24, 13, '#1c1410', 'center', true);
    text(ctx, u.name, x + 33, y + 17, 13, INK, 'left', true);
    text(ctx, u.cls ? u.cls.name : '', x + 33, y + 31, 10, DIM);
    bar(ctx, x + 8, y + 40, w - 16, 7, u.hp / u.maxHp, u.hp / u.maxHp > 0.35 ? GREEN : RED);
    text(ctx, u.alive ? `HP ${u.hp}/${u.maxHp} · AP ${u.ap}${u.cd ? ' · CD ' + u.cd : ''}` : 'DOWN', x + w / 2, y + 61, 10.5, u.alive ? DIM : RED, 'center');
    ctx.globalAlpha = 1;
  });
}

function drawSidePanel(ctx, state, ui) {
  const x = 760, w = 504;
  panel(ctx, x, 66, w, 566);
  const sel = state.units.find((u) => u.id === ui.selectedId) || living(state, 'player')[0];
  const hov = state.units.find((u) => u.id === ui.hoverUnitId);
  let y = 92;
  if (sel) {
    ctx.fillStyle = sel.color; ctx.beginPath(); ctx.arc(x + 30, y + 8, 17, 0, Math.PI * 2); ctx.fill();
    text(ctx, sel.glyph, x + 30, y + 14, 17, '#1c1410', 'center', true);
    text(ctx, `${sel.name} — ${sel.cls ? sel.cls.name : sel.name}`, x + 56, y + 4, 19, INK, 'left', true);
    text(ctx, sel.cls ? `${sel.cls.weapon} · Move ${sel.move} · Range ${sel.range} · Dmg ${sel.dmg} · Armor ${sel.armor}` : 'Unarmed courier',
      x + 56, y + 24, 12.5, DIM);
    y += 40;
    bar(ctx, x + 16, y, 220, 12, sel.hp / sel.maxHp, GREEN);
    text(ctx, `HP ${sel.hp}/${sel.maxHp}`, x + 244, y + 11, 13, INK, 'left', true);
    text(ctx, `AP ${'●'.repeat(Math.min(3, sel.ap))}${'○'.repeat(Math.max(0, 2 - sel.ap))}`, x + 340, y + 11, 14, GOLD, 'left', true);
    text(ctx, `Morale ${Math.round(sel.morale)}`, x + 420, y + 11, 12.5, DIM);
    y += 26;
    if (sel.cls) {
      text(ctx, `Ability: ${sel.cls.abilityName}${sel.cd ? ` (ready in ${sel.cd})` : ' — READY [Q]'}`, x + 16, y, 13, CYAN, 'left', true);
      y = wrap(ctx, sel.cls.abilityDesc, x + 16, y + 17, w - 32, 15, 12, DIM) + 2;
    }
  }
  // Hit-chance breakdown: the flanking math, fully transparent.
  ctx.strokeStyle = LINE; ctx.beginPath(); ctx.moveTo(x + 14, y); ctx.lineTo(x + w - 14, y); ctx.stroke();
  y += 22;
  if (sel && hov && sel.side !== hov.side) {
    const bd = hitBreakdown(state, sel, hov);
    text(ctx, `SHOT: ${sel.name} → ${hov.name}`, x + 16, y, 15, INK, 'left', true);
    text(ctx, `${bd.total}%`, x + w - 18, y + 4, 30, bd.total >= 70 ? GREEN : bd.total >= 45 ? GOLD : RED, 'right', true);
    y += 8;
    for (const [label, v] of bd.parts) {
      y += 17;
      text(ctx, label, x + 28, y, 12.5, label.includes('FLANK') || label.includes('CROSSFIRE') ? GOLD : DIM);
      text(ctx, (v > 0 ? '+' : '') + v, x + w - 90, y, 12.5, v >= 0 ? GREEN : RED, 'right', true);
    }
    y += 20;
    text(ctx, bd.flank.flanked
      ? `FLANKED: cover negated, +${state.stats.flankHit} hit, +${state.stats.flankDmg} damage`
      : 'No flank — move to their side/rear or set up crossfire.',
      x + 16, y, 12.5, bd.flank.flanked ? GOLD : DIM, 'left', bd.flank.flanked);
    y += 8;
  } else {
    text(ctx, 'HIT CHANCE — hover an enemy to preview the shot', x + 16, y, 13, DIM, 'left', true);
    y += 20;
    y = wrap(ctx, 'FLANKING: shoot from a target\'s side or rear (watch the facing wedge), or with an ally opposite them for CROSSFIRE — cover is negated and damage rises. OVERWATCH: spend AP to reaction-fire on anything that moves in your cone.',
      x + 16, y, w - 32, 16, 12.5, DIM) + 4;
  }
  // Enemy roster mini-list with HP (depth at a glance).
  ctx.strokeStyle = LINE; ctx.beginPath(); ctx.moveTo(x + 14, y); ctx.lineTo(x + w - 14, y); ctx.stroke();
  y += 20;
  text(ctx, `HOSTILES (${living(state, 'enemy').length})`, x + 16, y, 12, RED, 'left', true);
  y += 6;
  const foes = living(state, 'enemy').slice(0, 6);
  foes.forEach((e, i) => {
    const ex = x + 16 + (i % 2) * 244, ey = y + Math.floor(i / 2) * 24;
    ctx.fillStyle = e.color; ctx.beginPath(); ctx.arc(ex + 8, ey + 8, 8, 0, Math.PI * 2); ctx.fill();
    text(ctx, e.glyph, ex + 8, ey + 12, 10, '#1c1410', 'center', true);
    text(ctx, `${e.name}${e.overwatch ? ' [OW]' : ''}${e.marked ? ' [MRK]' : ''}`, ex + 21, ey + 8, 11.5, INK);
    bar(ctx, ex + 21, ey + 13, 90, 5, e.hp / e.maxHp, RED);
    text(ctx, `${e.hp}/${e.maxHp}`, ex + 116, ey + 18, 10.5, DIM);
  });
  y += Math.ceil(foes.length / 2) * 24 + 8;
  // Combat log.
  ctx.strokeStyle = LINE; ctx.beginPath(); ctx.moveTo(x + 14, y); ctx.lineTo(x + w - 14, y); ctx.stroke();
  y += 19;
  text(ctx, 'COMBAT LOG', x + 16, y, 12, GOLD, 'left', true);
  for (const line of state.log.slice(-5)) {
    y += 16;
    text(ctx, line.length > 66 ? line.slice(0, 65) + '…' : line, x + 16, y, 11.5, DIM);
  }
  // Action buttons are positioned by main.js (shared hit-testing); drawn here.
  for (const b of ui.buttons || []) {
    ctx.fillStyle = b.disabled ? 'rgba(60,52,44,0.7)' : b.primary ? '#8a4d14' : 'rgba(70,54,36,0.95)';
    rr(ctx, b.x, b.y, b.w, b.h, 8); ctx.fill();
    ctx.strokeStyle = b.primary ? GOLD : LINE; ctx.lineWidth = 1.5; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 5, 14, b.disabled ? '#8a7a63' : INK, 'center', true);
  }
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(10,8,6,0.86)'; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  panel(ctx, 290, 90, 700, 540, 'HOW TO PLAY — EMBERFALL COMMAND');
  const lines = [
    'GOAL: complete the mission objective. 12 missions, 4 biomes, 8 classes,',
    '40 enemy types, 24 perks to draft between missions.',
    '',
    'Each soldier has 2 AP: move (green tiles), shoot, use ability [Q],',
    'or set OVERWATCH [W] to reaction-fire on enemy movement in your cone.',
    '',
    'FLANKING (headline): enemies face a direction (the wedge). Shoot from',
    'their side/rear, or with an ally opposite them (CROSSFIRE), to negate',
    'cover and gain +15 hit / +2 damage. Hover any enemy for the full math.',
    '',
    'Terrain: HALF cover -20, FULL cover -40, high ground +10 (chevrons),',
    'walls block line of sight, rough costs 2, ember hazards burn for 2.',
    'Morale breaks under losses and suppression — panicked units flee.',
    '',
    'CONTROLS: click select/move/shoot · Tab next soldier · Q ability',
    'W overwatch · Space/Enter end turn · H help · P pause · M mute',
    'R restart mission · Esc cancel targeting. Seed shown top-left;',
    'progress and perks save automatically in your browser.',
  ];
  lines.forEach((l, i) => text(ctx, l, 330, 150 + i * 24, 15.5, i === 0 || l.startsWith('FLANK') ? GOLD : INK));
}

// ------------------------------------------------------- campaign / title UI
export function drawCampaign(ctx, camp, ui, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  grad.addColorStop(0, '#2b1a10'); grad.addColorStop(0.55, '#1d1410'); grad.addColorStop(1, '#120d0b');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Ember particles drifting up.
  for (let i = 0; i < 70; i++) {
    const ex = (i * 181) % VIEW.w, ey = VIEW.h - ((t / 28 + i * 97) % (VIEW.h + 40));
    ctx.fillStyle = `rgba(255,${120 + (i % 5) * 24},60,${0.25 + (i % 4) * 0.14})`;
    ctx.fillRect(ex, ey, 3, 3);
  }
  text(ctx, 'EMBERFALL COMMAND', 640, 62, 46, GOLD, 'center', true);
  text(ctx, 'FLANKING & OVERWATCH — a turn-based tactics campaign', 640, 92, 18, INK, 'center', true);
  text(ctx, `${COUNTS.missions} missions · ${COUNTS.biomes} biomes · ${COUNTS.classes} classes · ${COUNTS.enemyTypes} enemy types · ${COUNTS.perks} perks · seed ${camp.seed}`,
    640, 118, 14.5, DIM, 'center');
  text(ctx, `Campaign score ${camp.score} · Missions cleared ${camp.completed}/12 · Perks owned ${camp.perks.length}`,
    640, 140, 13.5, CYAN, 'center');

  // Mission map: 12 nodes in 4 biome columns, path linked.
  panel(ctx, 36, 158, 760, 330, 'CAMPAIGN MAP — click an unlocked mission');
  const nodePos = MISSIONS.map((m, i) => ({
    x: 130 + m.biome * 185, y: 232 + (i % 3) * 96 + (m.biome % 2) * 18,
  }));
  ctx.strokeStyle = 'rgba(255,180,84,0.4)'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]);
  ctx.beginPath();
  nodePos.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke(); ctx.setLineDash([]);
  BIOMES.forEach((b, i) => text(ctx, b.name.toUpperCase(), 130 + i * 185, 196, 12, b.accent, 'center', true));
  MISSIONS.forEach((m, i) => {
    const p = nodePos[i];
    const done = i < camp.completed, unlocked = i <= camp.completed;
    const hover = ui.hoverMission === i;
    ctx.fillStyle = done ? '#2e5a34' : unlocked ? '#8a4d14' : '#3a332c';
    ctx.beginPath(); ctx.arc(p.x, p.y, hover ? 27 : 24, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = hover ? '#fff' : done ? GREEN : unlocked ? GOLD : '#5a4a38';
    ctx.lineWidth = hover ? 3.5 : 2.5; ctx.stroke();
    text(ctx, done ? '✓' : String(i + 1), p.x, p.y + 7, 19, INK, 'center', true);
    text(ctx, m.name, p.x, p.y + 42, 12, unlocked ? INK : DIM, 'center', true);
    text(ctx, `${m.objective} · ${m.enemies} foes`, p.x, p.y + 57, 10.5, DIM, 'center');
  });
  camp.nodePos = nodePos;

  // Squad roster.
  panel(ctx, 816, 158, 428, 330, 'YOUR SQUAD — 8 CLASSES');
  CLASSES.forEach((c, i) => {
    const x = 832 + (i % 2) * 208, y = 196 + Math.floor(i / 2) * 70;
    ctx.fillStyle = c.color; ctx.beginPath(); ctx.arc(x + 16, y + 16, 14, 0, Math.PI * 2); ctx.fill();
    text(ctx, c.glyph, x + 16, y + 21, 14, '#1c1410', 'center', true);
    const hp = camp.squadHp && camp.squadHp[i] != null ? camp.squadHp[i] : c.hp;
    text(ctx, `${c.name}`, x + 36, y + 12, 13.5, INK, 'left', true);
    text(ctx, `HP ${hp} · MV ${c.move} · RNG ${c.range} · DMG ${c.dmg}`, x + 36, y + 28, 10.5, DIM);
    text(ctx, c.abilityName, x + 36, y + 43, 10.5, CYAN);
  });

  // Perk draft / owned perks strip.
  if (camp.draft && camp.draft.length) {
    panel(ctx, 36, 504, 1208, 178, 'MISSION COMPLETE — DRAFT 1 OF 3 PERKS (click a card)');
    camp.draft.forEach((perk, i) => {
      const x = 60 + i * 400, y = 540, w = 376, h = 118;
      const hover = ui.hoverPerk === i;
      ctx.fillStyle = hover ? 'rgba(110,70,26,0.97)' : 'rgba(52,40,28,0.97)';
      rr(ctx, x, y, w, h, 12); ctx.fill();
      ctx.strokeStyle = hover ? '#fff' : GOLD; ctx.lineWidth = hover ? 3 : 2; ctx.stroke();
      text(ctx, `PERK ${i + 1}`, x + 18, y + 28, 11, CYAN, 'left', true);
      text(ctx, perk.name, x + 18, y + 56, 21, GOLD, 'left', true);
      wrap(ctx, perk.desc, x + 18, y + 84, w - 36, 18, 14.5, INK);
    });
    camp.draftRects = camp.draft.map((_, i) => ({ x: 60 + i * 400, y: 540, w: 376, h: 118 }));
  } else {
    panel(ctx, 36, 504, 1208, 178, 'DOCTRINE — owned perks & how the headline systems work');
    const owned = camp.perks.length ? camp.perks.map((p) => p.name).join(' · ') : 'No perks yet — clear a mission to draft your first.';
    wrap(ctx, owned, 60, 544, 1160, 20, 14, GREEN);
    wrap(ctx, 'FLANKING: shoot from an enemy\'s side or rear arc, or set up CROSSFIRE with an ally opposite them — their cover is negated and you gain +15 to hit and +2 damage. OVERWATCH: bank an action point to reaction-fire on anything that moves through your cone; the AI uses both against you, seeks cover, focuses your wounded, and breaks when morale collapses. Click a mission node to deploy. Keys: Enter = next mission, N = new campaign seed, H = help.',
      60, 596, 1160, 20, 14, DIM);
    camp.draftRects = [];
  }
  if (ui.help) drawHelp(ctx);
}

export function drawEnd(ctx, state, ui, grade) {
  ctx.fillStyle = 'rgba(10,8,6,0.72)'; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  panel(ctx, 340, 150, 600, 420);
  text(ctx, state.won ? 'VICTORY' : 'DEFEAT', 640, 232, 58, state.won ? GOLD : RED, 'center', true);
  text(ctx, `${state.mission.name} · Turn ${state.turn} (par ${state.mission.par})`, 640, 268, 16, DIM, 'center');
  ctx.fillStyle = state.won ? GOLD : '#5a4a38';
  ctx.beginPath(); ctx.arc(640, 338, 44, 0, Math.PI * 2); ctx.fill();
  text(ctx, grade, 640, 356, 52, '#241408', 'center', true);
  text(ctx, `Score ${state.score} · Kills ${state.kills} · Flank shots ${state.flankShots} · Overwatch shots ${state.owShots}`,
    640, 420, 16, INK, 'center');
  const survivors = living(state, 'player').filter((u) => !u.courier).length;
  text(ctx, `Soldiers standing: ${survivors} · Shots fired: ${state.shotsFired}`, 640, 448, 14.5, DIM, 'center');
  for (const b of ui.buttons || []) {
    ctx.fillStyle = b.primary ? '#8a4d14' : 'rgba(70,54,36,0.95)';
    rr(ctx, b.x, b.y, b.w, b.h, 8); ctx.fill();
    ctx.strokeStyle = b.primary ? GOLD : LINE; ctx.lineWidth = 1.5; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 5, 15, INK, 'center', true);
  }
}
