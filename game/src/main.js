// Emberfall Command — application shell: screens (campaign / battle / end),
// mouse + keyboard input, event-to-effects translation, campaign persistence,
// and deterministic ?shot=N scenes used for the entry screenshots.
// Play: click a soldier, click green tiles to move, click enemies to shoot.
// Q ability, W overwatch, Tab next soldier, Space end turn, H help.

import { TILE, CLASSES, PERKS, freshSquadStats } from './data.js';
import {
  generateMission, reachable, canShoot, shoot, moveUnit, setOverwatch, useAbility,
  endPlayerTurn, unitAt, tileAt, living, gradeFor, idx,
} from './engine.js';
import { drawBattle, drawCampaign, drawEnd, VIEW, BOARD, tileCenter } from './render.js';
import { initAudio, sfx, toggleMute } from './audio.js';
import { Rng } from './rng.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

const ui = {
  selectedId: null, hoverUnitId: null, hoverTile: null, moveTiles: null, pathPreview: null,
  aoeTile: null, buttons: [], tracers: [], floaters: [], particles: [], shake: 0,
  banner: null, help: false, paused: false, hoverMission: -1, hoverPerk: -1, frozen: false,
};
let screen = 'campaign'; // campaign | battle | end
let state = null;
let targeting = null; // ability id awaiting a target click

// ------------------------------------------------------------- campaign save
function loadCampaign() {
  const seed = params.get('seed') || 'EMBER-7';
  let saved = null;
  if (!shotMode) {
    try { saved = JSON.parse(localStorage.getItem('emberfall-v1') || 'null'); } catch { saved = null; }
  }
  const camp = {
    seed: saved?.seed || seed, completed: saved?.completed || 0, score: saved?.score || 0,
    perks: [], stats: freshSquadStats(), squadHp: saved?.squadHp || null, draft: [],
    nodePos: [], draftRects: [],
  };
  for (const id of saved?.perkIds || []) {
    const perk = PERKS.find((p) => p.id === id);
    if (perk) { perk.apply(camp.stats); camp.perks.push(perk); }
  }
  return camp;
}
let camp = loadCampaign();
function saveCampaign() {
  if (shotMode) return;
  try {
    localStorage.setItem('emberfall-v1', JSON.stringify({
      seed: camp.seed, completed: camp.completed, score: camp.score,
      perkIds: camp.perks.map((p) => p.id), squadHp: camp.squadHp,
    }));
  } catch { /* storage unavailable: play session-only */ }
}

// ------------------------------------------------------------------- effects
function spawnFx(events) {
  for (const e of events) {
    if (e.type === 'shot') {
      ui.tracers.push({ ...e, life: 1 });
      if (e.flank) sfx.flank(); else if (e.overwatch) sfx.overwatch(); else sfx.shot();
      if (!e.hit) {
        const c = tileCenter(e.to.x, e.to.y);
        ui.floaters.push({ x: c.x, y: c.y - 30, text: 'MISS', color: '#b8ab93', life: 1 });
        sfx.miss();
      }
    } else if (e.type === 'damage') {
      const c = tileCenter(e.x, e.y);
      ui.floaters.push({
        x: c.x, y: c.y - 32, life: 1.2, big: e.label === 'CRIT' || e.label === 'FLANK',
        text: `${e.label ? e.label + ' ' : ''}-${e.amount}`,
        color: e.label === 'FLANK' || e.label === 'CRIT' ? '#ffb454' : e.side === 'player' ? '#ff5a4d' : '#ffe9c4',
      });
      burst(c.x, c.y, e.side === 'player' ? '#ff5a4d' : '#ffb454', 10);
      ui.shake = Math.max(ui.shake, 3);
      sfx.hit();
    } else if (e.type === 'death') {
      const c = tileCenter(e.x, e.y);
      burst(c.x, c.y, e.side === 'player' ? '#6bd5ff' : '#ff5a4d', 26);
      ui.floaters.push({ x: c.x, y: c.y - 40, text: `${e.name} DOWN`, color: '#fff', life: 1.4, big: true });
      ui.shake = Math.max(ui.shake, 5);
      sfx.death();
    } else if (e.type === 'heal') {
      const c = tileCenter(e.x, e.y);
      ui.floaters.push({ x: c.x, y: c.y - 32, text: `+${e.amount} HP`, color: '#7ee08a', life: 1.1 });
      burst(c.x, c.y, '#7ee08a', 8); sfx.heal();
    } else if (e.type === 'grenade') {
      const c = tileCenter(e.x, e.y);
      burst(c.x, c.y, '#ff7a2e', 40); ui.shake = 8; sfx.grenade();
    } else if (e.type === 'overwatch') {
      const c = tileCenter(e.x, e.y);
      ui.floaters.push({ x: c.x, y: c.y - 34, text: 'OVERWATCH', color: '#6bd5ff', life: 1 });
      sfx.overwatch();
    } else if (e.type === 'mark' || e.type === 'suppress' || e.type === 'howl' || e.type === 'cloak' || e.type === 'rally' || e.type === 'dash' || e.type === 'deploy') {
      const c = tileCenter(e.x, e.y);
      const label = { mark: 'MARKED +15', suppress: 'SUPPRESSED', howl: 'MORALE BREAK', cloak: 'CLOAKED', rally: '+1 AP', dash: 'DASH', deploy: 'FULL COVER' }[e.type];
      ui.floaters.push({ x: c.x, y: c.y - 34, text: label, color: '#ffd76b', life: 1.1 });
    }
  }
}
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (i % 3) * 0.4;
    ui.particles.push({ x, y, vx: Math.cos(a) * (1 + (i % 4)), vy: Math.sin(a) * (1 + (i % 3)) - 1, life: 0.9, color });
  }
}
function banner(text, ms = 1400) {
  ui.banner = text;
  if (!ui.frozen) setTimeout(() => { if (ui.banner === text) ui.banner = null; }, ms);
}

// -------------------------------------------------------------------- battle
function startMission(i) {
  state = generateMission(i, camp.seed, camp.stats, camp.squadHp);
  screen = 'battle';
  targeting = null;
  ui.tracers = []; ui.floaters = []; ui.particles = [];
  select(living(state, 'player').find((u) => !u.courier));
  banner(`MISSION ${i + 1}: ${state.mission.name.toUpperCase()}`);
}
function selected() { return state?.units.find((u) => u.id === ui.selectedId) || null; }
function select(unit) {
  if (!unit) return;
  ui.selectedId = unit.id;
  targeting = null; ui.aoeTile = null;
  refreshMoveTiles();
  sfx.select();
}
function refreshMoveTiles() {
  const u = selected();
  if (!u || !u.alive || u.ap <= 0 || state.phase !== 'player') { ui.moveTiles = null; ui.pathPreview = null; return; }
  const budget = u.dashMove ? u.dashMove : u.move;
  ui.moveTiles = reachable(state, u, budget).tiles;
}
function afterAction(events) {
  spawnFx(events);
  const u = selected();
  if (u && (!u.alive || u.ap <= 0)) {
    const next = living(state, 'player').find((p) => p.ap > 0 && !p.courier) || living(state, 'player')[0];
    if (next && next !== u) select(next); else refreshMoveTiles();
  } else refreshMoveTiles();
  if (state.over) finishMission();
}
function finishMission() {
  screen = 'end';
  if (state.won) sfx.victory(); else sfx.defeat();
  camp.squadHp = state.units.filter((u) => u.side === 'player' && !u.courier)
    .map((u) => (u.alive ? Math.min(u.maxHp, u.hp + camp.stats.postHeal) : Math.ceil(u.maxHp / 2)));
  if (state.won) {
    camp.completed = Math.max(camp.completed, state.missionIndex + 1);
    camp.score += state.score;
    const rng = new Rng(`${camp.seed}:draft:${camp.completed}:${camp.score}`);
    const pool = PERKS.filter((p) => !camp.perks.includes(p));
    camp.draft = rng.shuffle(pool).slice(0, 3);
  }
  saveCampaign();
}
function doEndTurn() {
  if (screen !== 'battle' || state.phase !== 'player' || state.over) return;
  sfx.endTurn();
  banner('ENEMY PHASE', 900);
  const events = endPlayerTurn(state);
  spawnFx(events);
  const next = living(state, 'player').find((p) => p.ap > 0 && !p.courier) || living(state, 'player')[0];
  if (next) select(next);
  if (!state.over) banner(`TURN ${state.turn}`, 900);
  if (state.over) finishMission();
}
function doAbility() {
  const u = selected();
  if (!u || !u.cls || u.cd > 0 || u.ap <= 0) return;
  const ab = u.cls.ability;
  if (ab === 'cloak' || ab === 'dash' || ab === 'rally') {
    const events = useAbility(state, u, null);
    u.ap--;
    afterAction(events);
  } else {
    targeting = ab;
    banner({ heal: 'CHOOSE AN ALLY TO PATCH', mark: 'CHOOSE A TARGET TO MARK', suppress: 'CHOOSE A TARGET TO SUPPRESS', grenade: 'CHOOSE BLAST CENTER', deploy: 'CHOOSE ADJACENT TILE' }[ab], 1600);
  }
}
function doOverwatch() {
  const u = selected();
  if (!u || u.ap <= 0 || u.courier) return;
  const events = setOverwatch(state, u);
  u.ap = 0;
  afterAction(events);
}

// --------------------------------------------------------------------- input
function toLogical(ev) {
  const r = canvas.getBoundingClientRect();
  const scale = Math.min(r.width / VIEW.w, r.height / VIEW.h);
  const ox = (r.width - VIEW.w * scale) / 2, oy = (r.height - VIEW.h * scale) / 2;
  return { x: (ev.clientX - r.left - ox) / scale, y: (ev.clientY - r.top - oy) / scale };
}
function tileFromPoint(p) {
  const x = Math.floor((p.x - BOARD.x) / BOARD.tile), y = Math.floor((p.y - BOARD.y) / BOARD.tile);
  return x >= 0 && y >= 0 && x < 14 && y < 10 ? { x, y } : null;
}
function layoutButtons() {
  if (screen === 'battle' && state) {
    const u = selected();
    ui.buttons = [
      { id: 'ability', label: u?.cls ? `Q · ${u.cls.abilityName}` : 'Q · Ability', x: 760, y: 644, w: 170, h: 46, disabled: !u?.cls || u.cd > 0 || u.ap <= 0 },
      { id: 'overwatch', label: 'W · Overwatch', x: 940, y: 644, w: 150, h: 46, disabled: !u || u.ap <= 0 || u.courier },
      { id: 'end', label: 'END TURN ▸', x: 1100, y: 644, w: 164, h: 46, primary: true, disabled: state.phase !== 'player' },
    ];
  } else if (screen === 'end' && state) {
    ui.buttons = [
      { id: 'continue', label: state.won ? 'CONTINUE ▸ DRAFT PERK' : 'BACK TO CAMPAIGN', x: 440, y: 486, w: 400, h: 50, primary: true },
      { id: 'replay', label: 'REPLAY MISSION', x: 440, y: 548, w: 400, h: 42 },
    ];
  } else ui.buttons = [];
}

canvas.addEventListener('mousemove', (ev) => {
  const p = toLogical(ev);
  if (screen === 'campaign') {
    ui.hoverMission = camp.nodePos.findIndex((n) => Math.hypot(n.x - p.x, n.y - p.y) < 30);
    ui.hoverPerk = (camp.draftRects || []).findIndex((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
    return;
  }
  if (screen !== 'battle' || !state) return;
  const tile = tileFromPoint(p);
  ui.hoverTile = tile;
  const unit = tile ? unitAt(state, tile.x, tile.y) : null;
  ui.hoverUnitId = unit ? unit.id : null;
  const u = selected();
  ui.pathPreview = null; ui.aoeTile = null;
  if (tile && targeting === 'grenade') ui.aoeTile = tile;
  if (tile && u && u.ap > 0 && !unit && ui.moveTiles?.some((m) => m.x === tile.x && m.y === tile.y)) {
    ui.pathPreview = reachable(state, u, u.dashMove ? u.dashMove : u.move).pathTo(tile.x, tile.y);
  }
});

canvas.addEventListener('click', (ev) => {
  initAudio();
  const p = toLogical(ev);
  layoutButtons();
  const btn = ui.buttons.find((b) => !b.disabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
  if (btn) {
    if (btn.id === 'ability') doAbility();
    else if (btn.id === 'overwatch') doOverwatch();
    else if (btn.id === 'end') doEndTurn();
    else if (btn.id === 'continue') { screen = 'campaign'; }
    else if (btn.id === 'replay') startMission(state.missionIndex);
    return;
  }
  if (screen === 'campaign') {
    if (ui.hoverPerk >= 0 && camp.draft[ui.hoverPerk]) {
      const perk = camp.draft[ui.hoverPerk];
      perk.apply(camp.stats); camp.perks.push(perk); camp.draft = [];
      sfx.perk(); saveCampaign();
      return;
    }
    if (ui.hoverMission >= 0 && ui.hoverMission <= camp.completed && !camp.draft.length) {
      startMission(ui.hoverMission);
    }
    return;
  }
  if (screen !== 'battle' || !state || state.phase !== 'player' || state.over || ui.paused) return;
  const tile = tileFromPoint(p);
  if (!tile) {
    // Squad cards row.
    if (p.y >= 640 && p.y <= 708) {
      const i = Math.floor((p.x - 16) / 92);
      const squad = state.units.filter((u) => u.side === 'player' && !u.courier);
      if (squad[i]?.alive) select(squad[i]);
    }
    return;
  }
  const clicked = unitAt(state, tile.x, tile.y);
  const u = selected();
  if (targeting && u) {
    const ab = targeting;
    let ok = false;
    if (ab === 'heal') ok = clicked?.side === 'player';
    else if (ab === 'mark' || ab === 'suppress') ok = clicked?.side === 'enemy';
    else if (ab === 'grenade') ok = Math.hypot(tile.x - u.x, tile.y - u.y) <= 7;
    else if (ab === 'deploy') ok = Math.abs(tile.x - u.x) + Math.abs(tile.y - u.y) === 1 && tileAt(state, tile.x, tile.y) === TILE.PLAIN && !clicked;
    if (ok) {
      const events = useAbility(state, u, clicked || tile);
      u.ap--; targeting = null; ui.aoeTile = null;
      afterAction(events);
    } else { targeting = null; ui.aoeTile = null; }
    return;
  }
  if (clicked?.side === 'player') { select(clicked); return; }
  if (!u || u.ap <= 0) return;
  if (clicked?.side === 'enemy') {
    if (canShoot(state, u, clicked)) {
      const events = shoot(state, u, clicked);
      u.ap--;
      afterAction(events);
    } else banner('NO SHOT — range or line of sight', 1000);
    return;
  }
  const relay = state.relays.find((r) => r.alive && r.x === tile.x && r.y === tile.y);
  if (relay && Math.hypot(relay.x - u.x, relay.y - u.y) <= u.range) {
    u.ap--;
    afterAction([{ type: 'shot', from: { x: u.x, y: u.y }, to: { x: relay.x, y: relay.y }, hit: true }]);
    relay.hp -= u.dmg;
    if (relay.hp <= 0) { relay.alive = false; banner('RELAY DESTROYED'); }
    if (state.relays.every((r) => !r.alive)) { state.over = true; state.won = true; state.score = 900; finishMission(); }
    return;
  }
  if (ui.moveTiles?.some((m) => m.x === tile.x && m.y === tile.y)) {
    const budget = u.dashMove ? u.dashMove : u.move;
    const path = reachable(state, u, budget).pathTo(tile.x, tile.y);
    if (path) {
      const events = moveUnit(state, u, path);
      u.ap--; u.dashMove = 0;
      sfx.move();
      afterAction(events);
    }
  }
});

window.addEventListener('keydown', (ev) => {
  initAudio();
  const k = ev.key.toLowerCase();
  if (k === 'h') { ui.help = !ui.help; return; }
  if (k === 'm') { banner(toggleMute() ? 'MUTED' : 'SOUND ON', 800); return; }
  if (screen === 'campaign') {
    if (k === 'enter' && !camp.draft.length) startMission(Math.min(camp.completed, 11));
    if (k === 'n') {
      camp = loadCampaign();
      camp.seed = 'EMBER-' + Math.floor(performance.now() % 100000);
      camp.completed = 0; camp.score = 0; camp.perks = []; camp.stats = freshSquadStats(); camp.squadHp = null; camp.draft = [];
      saveCampaign();
    }
    return;
  }
  if (screen === 'end') {
    if (k === 'enter' || k === ' ') screen = 'campaign';
    if (k === 'r') startMission(state.missionIndex);
    return;
  }
  if (!state) return;
  if (k === 'p') ui.paused = !ui.paused;
  if (ui.paused) return;
  if (k === 'tab') {
    ev.preventDefault();
    const ready = living(state, 'player').filter((u) => u.ap > 0);
    if (ready.length) {
      const i = ready.findIndex((u) => u.id === ui.selectedId);
      select(ready[(i + 1) % ready.length]);
    }
  }
  else if (k === ' ' || k === 'enter') { ev.preventDefault(); doEndTurn(); }
  else if (k === 'q') doAbility();
  else if (k === 'w') doOverwatch();
  else if (k === 'r') startMission(state.missionIndex);
  else if (k === 'escape') { targeting = null; ui.aoeTile = null; ui.help = false; }
});

// ------------------------------------------------------- screenshot scenes
// ?shot=1..4 builds dense, representative, deterministic scenes from the real
// engine so screenshots show the headline systems at full strength.
function place(unit, x, y, dir, hpFrac = 1) {
  unit.x = x; unit.y = y; unit.dir = dir;
  unit.hp = Math.max(1, Math.round(unit.maxHp * hpFrac));
  if (state.grid[idx(x, y)] === TILE.WALL) state.grid[idx(x, y)] = TILE.PLAIN;
}
function setupShot(n) {
  ui.frozen = true;
  const seed = params.get('seed') || 'EMBER-7';
  camp.seed = seed;
  if (n === 3) {
    camp.completed = 5; camp.score = 6840;
    camp.squadHp = CLASSES.map((c, i) => Math.max(3, c.hp - (i % 4)));
    camp.perks = [PERKS[4], PERKS[5]];
    camp.draft = [PERKS[0], PERKS[13], PERKS[16]];
    ui.hoverMission = 5; ui.hoverPerk = 0;
    screen = 'campaign';
    return;
  }
  const missionIndex = n === 1 ? 5 : n === 2 ? 6 : 11;
  state = generateMission(missionIndex, seed, camp.stats, null);
  screen = 'battle';
  const P = living(state, 'player').filter((u) => !u.courier);
  const E = living(state, 'enemy');
  if (n === 1) {
    // Mid-battle: Ranger flanks a Gunner (rear arc + crossfire), overwatch
    // cones both ways, movement overlay, hit-chance panel populated.
    state.turn = 4; state.kills = 3; state.flankShots = 5; state.owShots = 2; state.holdTurns = 1;
    place(P[0], 4, 5, 1, 0.8); place(P[1], 9, 4, 3, 1); place(P[2], 5, 7, 1, 0.65);
    place(P[3], 3, 3, 1, 0.9); place(P[4], 6, 6, 1, 1); place(P[5], 4, 2, 1, 0.75);
    place(P[6], 6, 8, 1, 1); place(P[7], 3, 6, 1, 0.85);
    place(E[0], 7, 4, 3, 0.7); E[0].marked = true;
    place(E[1], 10, 2, 3, 1); E[1].overwatch = true;
    place(E[2], 11, 6, 3, 0.55); place(E[3], 9, 7, 3, 0.9); E[3].suppressed = true;
    place(E[4], 12, 3, 3, 1); place(E[5], 10, 8, 3, 0.8);
    P[2].overwatch = true; P[2].ap = 0; P[5].overwatch = true; P[5].ap = 0;
    P[0].ap = 1;
    state.log.push('Mara fires at Gunner (61%) — HIT.', 'June sets OVERWATCH.', 'Stalker OVERWATCH fires on Tomas!', 'Rin MARKS Gunner (+15 to hit).', 'Zone held 1/3.');
    select(P[1]);
    ui.hoverUnitId = E[0].id; ui.hoverTile = { x: E[0].x, y: E[0].y };
    ui.tracers.push({ from: { x: 4, y: 5 }, to: { x: 7, y: 4 }, hit: true, flank: true, life: 1 });
    const c = tileCenter(7, 4);
    ui.floaters.push({ x: c.x, y: c.y - 44, text: 'FLANK -8', color: '#ffb454', life: 1, big: true });
    burst(c.x, c.y, '#ffb454', 12);
  } else if (n === 2) {
    // Frostline relay sabotage: Pyro grenade targeting a clustered patrol.
    state.turn = 3; state.kills = 2; state.flankShots = 3; state.owShots = 1;
    place(P[0], 5, 4, 1, 0.9); place(P[1], 4, 2, 1, 1); place(P[2], 6, 7, 1, 0.7);
    place(P[3], 3, 6, 1, 0.8); place(P[4], 5, 8, 1, 1); place(P[5], 7, 2, 1, 0.6);
    place(P[6], 6, 5, 1, 1); place(P[7], 4, 5, 1, 0.95);
    place(E[0], 9, 4, 3, 1); place(E[1], 9, 5, 3, 0.8); place(E[2], 10, 4, 3, 0.65);
    place(E[3], 11, 2, 3, 1); E[3].overwatch = true;
    place(E[4], 12, 7, 3, 0.9); place(E[5], 10, 8, 3, 0.75); E[5].marked = true;
    P[1].overwatch = true; P[1].ap = 0; P[2].ap = 1;
    state.log.push('Sable cloaks.', 'Priya patches June (+6 HP).', 'Deadeye sets OVERWATCH.', 'Kofi: grenade ready — cluster spotted!');
    select(P[6]);
    targeting = 'grenade';
    ui.aoeTile = { x: 9, y: 4 };
    ui.hoverUnitId = E[0].id; ui.hoverTile = { x: 9, y: 4 };
    ui.banner = 'EMBER GRENADE — 3 HOSTILES IN BLAST';
  } else {
    // Finale: the Champion Overlord surrounded, squad battered, crossfire set.
    state.turn = 7; state.kills = 9; state.flankShots = 11; state.owShots = 4;
    const boss = E.find((e) => e.type?.archetype === 'overlord') || E[0];
    place(P[0], 6, 5, 1, 0.55); place(P[1], 5, 2, 1, 0.7); place(P[2], 6, 8, 1, 0.8);
    place(P[3], 4, 6, 1, 0.45); place(P[4], 7, 7, 1, 0.65); place(P[5], 8, 3, 1, 0.9);
    place(P[6], 5, 8, 1, 0.6); place(P[7], 9, 6, 3, 0.75);
    place(boss, 8, 5, 3, 0.42); boss.marked = true;
    const rest = E.filter((e) => e !== boss);
    place(rest[0], 11, 3, 3, 0.8); rest[0].overwatch = true;
    place(rest[1], 12, 6, 3, 0.6); place(rest[2], 10, 8, 3, 0.9); rest[2].suppressed = true;
    place(rest[3], 12, 2, 3, 1);
    P[1].overwatch = true; P[1].ap = 0; P[2].ap = 1;
    state.log.push('The Overlord howls — morale breaks!', 'Rin MARKS the Overlord.', 'June SUPPRESSES Warden.', 'Crossfire set: finish it, Commander!');
    select(P[7]);
    ui.hoverUnitId = boss.id; ui.hoverTile = { x: boss.x, y: boss.y };
    ui.banner = 'FINAL MISSION — KILL THE OVERLORD';
    const c = tileCenter(boss.x, boss.y);
    ui.floaters.push({ x: c.x, y: c.y - 48, text: 'CRIT -11', color: '#ffb454', life: 1, big: true });
    burst(c.x, c.y, '#ff5a4d', 16);
  }
  layoutButtons();
}
if (shotMode) setupShot(Math.max(1, Math.min(4, parseInt(shotMode, 10) || 1)));

// -------------------------------------------------------------------- render
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now) {
  const dt = Math.min(50, now - last); last = now;
  if (!ui.frozen && !ui.paused) {
    for (const tr of ui.tracers) tr.life -= dt / 450;
    ui.tracers = ui.tracers.filter((t) => t.life > 0);
    for (const f of ui.floaters) { f.y -= dt / 28; f.life -= dt / 1100; }
    ui.floaters = ui.floaters.filter((f) => f.life > 0);
    for (const p of ui.particles) { p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.life -= dt / 700; }
    ui.particles = ui.particles.filter((p) => p.life > 0);
    ui.shake = Math.max(0, ui.shake - dt / 60);
  }
  const scale = Math.min(canvas.width / VIEW.w, canvas.height / VIEW.h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0d0a08'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, (canvas.width - VIEW.w * scale) / 2, (canvas.height - VIEW.h * scale) / 2);
  layoutButtons();
  if (screen === 'campaign') drawCampaign(ctx, camp, ui, now);
  else if (state) {
    drawBattle(ctx, state, ui, now);
    if (screen === 'end') drawEnd(ctx, state, ui, gradeFor(state));
  }
  const status = document.getElementById('status');
  if (status) status.textContent = screen === 'battle' && state
    ? `Turn ${state.turn}. ${living(state, 'enemy').length} hostiles remain.` : 'Emberfall Command campaign map.';
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
