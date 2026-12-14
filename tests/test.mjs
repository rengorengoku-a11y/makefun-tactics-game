// Emberfall Command — headless engine tests (node tests/test.mjs).
// Pathfinding, LOS, cover/flank/high-ground math, AP, overwatch, abilities,
// AI turns, full-mission simulation for all 12 missions, determinism.
import assert from 'node:assert/strict';
import { CLASSES, ENEMY_TYPES, MISSIONS, PERKS, BIOMES, TILE, COUNTS } from '../game/src/data.js';
import {
  generateMission, reachable, hasLos, hitBreakdown, flankInfo, canShoot, shoot,
  moveUnit, setOverwatch, useAbility, endPlayerTurn, simulateMission, stateHash,
  living, idx, W, H,
} from '../game/src/engine.js';

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log('ok -', name); };

// Content counts advertised in the title/README are true.
check('content counts: 12 missions, 4 biomes, 8 classes, 40 enemy types, 24 perks', () => {
  assert.equal(MISSIONS.length, 12); assert.equal(BIOMES.length, 4);
  assert.equal(CLASSES.length, 8); assert.equal(ENEMY_TYPES.length, 40);
  assert.equal(PERKS.length, 24); assert.equal(COUNTS.enemyTypes, 40);
  assert.equal(new Set(ENEMY_TYPES.map((e) => e.name)).size, 40);
  for (const c of CLASSES) assert.ok(c.ability && c.abilityName && c.weapon);
});

check('mission generation: squad + enemies placed, no overlaps, grid sized', () => {
  for (let i = 0; i < 12; i++) {
    const s = generateMission(i, 'TEST-SEED');
    assert.equal(s.grid.length, W * H);
    assert.ok(living(s, 'player').length >= 6, 'squad');
    assert.ok(living(s, 'enemy').length >= MISSIONS[i].enemies, 'enemies');
    const seen = new Set();
    for (const u of living(s)) {
      const k = u.x + ',' + u.y;
      assert.ok(!seen.has(k), 'overlap at ' + k); seen.add(k);
      assert.notEqual(s.grid[idx(u.x, u.y)], TILE.WALL);
    }
  }
});

check('pathfinding routes around walls and respects terrain cost', () => {
  const s = generateMission(0, 'PATH');
  s.grid.fill(TILE.PLAIN);
  for (let y = 0; y < H - 1; y++) s.grid[idx(5, y)] = TILE.WALL; // wall with gap at bottom
  const u = living(s, 'player')[0];
  u.x = 2; u.y = 2;
  const reach = reachable(s, u, 30);
  const path = reach.pathTo(8, 2);
  assert.ok(path, 'path exists through the gap');
  assert.ok(path.some((p) => p.y === H - 1), 'path detours to the gap');
  assert.ok(path.every((p) => s.grid[idx(p.x, p.y)] !== TILE.WALL));
  const small = reachable(s, u, 2);
  assert.ok(small.tiles.every((t) => t.cost <= 2));
  s.grid[idx(3, 2)] = TILE.ROUGH;
  assert.equal(reachable(s, u, 9).cost.get('3,2'), 2, 'rough costs 2');
});

check('line of sight blocked by walls, open otherwise', () => {
  const s = generateMission(0, 'LOS');
  s.grid.fill(TILE.PLAIN);
  assert.ok(hasLos(s, { x: 1, y: 5 }, { x: 12, y: 5 }));
  s.grid[idx(6, 5)] = TILE.WALL;
  assert.ok(!hasLos(s, { x: 1, y: 5 }, { x: 12, y: 5 }));
  assert.ok(hasLos(s, { x: 1, y: 5 }, { x: 5, y: 5 }));
});

check('flanking negates cover and adds hit; front shot eats cover', () => {
  const s = generateMission(3, 'FLANK');
  s.grid.fill(TILE.PLAIN);
  const [shooter, ally] = living(s, 'player');
  const target = living(s, 'enemy')[0];
  target.x = 7; target.y = 5; target.dir = 3; // facing west
  s.grid[idx(7, 5)] = TILE.FULL;
  shooter.x = 4; shooter.y = 5; ally.x = 1; ally.y = 9; // frontal
  const front = hitBreakdown(s, shooter, target);
  assert.equal(front.flank.flanked, false);
  shooter.x = 10; shooter.y = 5; // behind the target (rear arc)
  const rear = hitBreakdown(s, shooter, target);
  assert.equal(rear.flank.arc, 'rear');
  assert.equal(rear.flank.flanked, true);
  assert.ok(rear.total >= front.total + 40, `flank ${rear.total} vs front ${front.total}`);
  // Crossfire: frontal shooter + ally opposite also flanks.
  shooter.x = 4; shooter.y = 5; ally.x = 10; ally.y = 5;
  const cross = flankInfo(s, shooter, target);
  assert.equal(cross.crossfire, true); assert.equal(cross.flanked, true);
});

check('high ground bonus and marked bonus in breakdown', () => {
  const s = generateMission(0, 'HIGH');
  s.grid.fill(TILE.PLAIN);
  const shooter = living(s, 'player')[0], target = living(s, 'enemy')[0];
  shooter.x = 4; shooter.y = 5; shooter.acc = -25; target.x = 8; target.y = 5; target.dir = 1;
  const flat = hitBreakdown(s, shooter, target).total;
  s.grid[idx(4, 5)] = TILE.HIGH;
  assert.equal(hitBreakdown(s, shooter, target).total, flat + 10);
  target.marked = true;
  assert.equal(hitBreakdown(s, shooter, target).total, flat + 25);
});

check('overwatch reaction fire triggers on movement in cone/range', () => {
  const s = generateMission(0, 'OW');
  s.grid.fill(TILE.PLAIN);
  const watcher = living(s, 'player')[1]; // ranger, range 9
  const mover = living(s, 'enemy')[0];
  for (const u of s.units) if (u !== watcher && u !== mover) { u.x = 0; u.y = 0; u.alive = false; }
  watcher.x = 3; watcher.y = 5; watcher.dir = 1;
  mover.x = 9; mover.y = 5; mover.hp = mover.maxHp = 50;
  setOverwatch(s, watcher);
  const events = moveUnit(s, mover, [{ x: 9, y: 5 }, { x: 8, y: 5 }, { x: 7, y: 5 }]);
  assert.ok(events.some((e) => e.type === 'shot' && e.overwatch), 'overwatch shot fired');
  assert.equal(watcher.overwatch, false, 'overwatch consumed');
  assert.equal(s.owShots, 1);
});

check('abilities: heal, mark, suppress, grenade, deploy, cloak, rally, dash', () => {
  const s = generateMission(4, 'ABIL');
  s.grid.fill(TILE.PLAIN);
  const byClass = (id) => s.units.find((u) => u.cls?.id === id);
  const medic = byClass('medic'), hurt = byClass('vanguard');
  hurt.hp = 3; medic.x = 2; medic.y = 2; hurt.x = 3; hurt.y = 2;
  useAbility(s, medic, hurt); assert.ok(hurt.hp > 3);
  const enemy = living(s, 'enemy')[0]; enemy.x = 8; enemy.y = 5;
  useAbility(s, byClass('ranger'), enemy); assert.equal(enemy.marked, true);
  useAbility(s, byClass('heavy'), enemy); assert.equal(enemy.suppressed, true);
  const pyro = byClass('pyro'); pyro.x = 6; pyro.y = 5;
  const hpBefore = enemy.hp;
  useAbility(s, pyro, { x: 8, y: 5 }); assert.ok(enemy.hp < hpBefore || !enemy.alive);
  const eng = byClass('engineer'); eng.x = 2; eng.y = 7;
  useAbility(s, eng, { x: 3, y: 7 }); assert.equal(s.grid[idx(3, 7)], TILE.FULL);
  const scout = byClass('scout');
  useAbility(s, scout, null); assert.equal(scout.cloaked, true);
  assert.equal(canShoot(s, enemy, scout), false, 'cloaked untargetable');
  const cmd = byClass('commander'); cmd.x = 2; cmd.y = 4;
  hurt.ap = 0;
  useAbility(s, cmd, null); assert.ok(hurt.ap >= 1, 'rally grants AP');
  const van = byClass('vanguard'); van.ap = 1;
  useAbility(s, van, null); assert.equal(van.ap, 2); assert.equal(van.dashMove, 4);
});

check('enemy AI completes a full turn; AP resets for player', () => {
  const s = generateMission(5, 'AI');
  const events = endPlayerTurn(s);
  assert.ok(Array.isArray(events));
  assert.equal(s.turn, 2);
  assert.ok(living(s, 'player').every((u) => u.ap >= 1 || u.panicked));
});

check('all 12 missions simulate to a definite end (auto-player vs AI)', () => {
  for (let i = 0; i < 12; i++) {
    const s = simulateMission(i, 'SIM-' + i);
    assert.ok(s.over, `mission ${i} terminated`);
    assert.ok(s.turn <= 41);
    console.log(`   mission ${i + 1} ${MISSIONS[i].name}: ${s.won ? 'WON' : 'lost'} turn ${s.turn} kills ${s.kills} flank ${s.flankShots} ow ${s.owShots} score ${s.score}`);
  }
});

check('determinism: same seed, same outcome hash; different seed differs', () => {
  const a = simulateMission(7, 'DET-1'), b = simulateMission(7, 'DET-1');
  assert.equal(stateHash(a), stateHash(b));
  const c = simulateMission(7, 'DET-2');
  assert.notEqual(stateHash(a), stateHash(c));
});

check('shooting respects range/LOS and consumes cloaks', () => {
  const s = generateMission(0, 'SHOOT');
  s.grid.fill(TILE.PLAIN);
  const shooter = living(s, 'player')[1], target = living(s, 'enemy')[0];
  shooter.x = 2; shooter.y = 5; target.x = 13; target.y = 5;
  assert.equal(canShoot(s, shooter, target), false, 'out of range');
  target.x = 8;
  assert.equal(canShoot(s, shooter, target), true);
  shooter.cloaked = true;
  shoot(s, shooter, target);
  assert.equal(shooter.cloaked, false);
});

console.log(`\nAll ${passed} test groups passed.`);
