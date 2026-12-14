// Emberfall Command — content tables.
// 8 squad classes, 40 enemy types (10 archetypes x 4 tiers), 12 campaign
// missions across 4 biomes, 24 between-mission perks, 7 terrain kinds.
// Everything is plain data; the engine (engine.js) interprets it.

export const TILE = { PLAIN: 0, HALF: 1, FULL: 2, WALL: 3, HIGH: 4, ROUGH: 5, HAZARD: 6, ZONE: 7 };
export const TILE_INFO = [
  { name: 'Open ground', cover: 0, cost: 1, blocksLos: false, passable: true },
  { name: 'Half cover', cover: 20, cost: 1, blocksLos: false, passable: true },
  { name: 'Full cover', cover: 40, cost: 1, blocksLos: false, passable: true },
  { name: 'Wall', cover: 0, cost: 99, blocksLos: true, passable: false },
  { name: 'High ground', cover: 0, cost: 1, blocksLos: false, passable: true },
  { name: 'Rough ground', cover: 0, cost: 2, blocksLos: false, passable: true },
  { name: 'Ember hazard', cover: 0, cost: 1, blocksLos: false, passable: true },
  { name: 'Objective zone', cover: 10, cost: 1, blocksLos: false, passable: true },
];

// Signature ability ids are interpreted by engine.useAbility.
export const CLASSES = [
  { id: 'vanguard', name: 'Vanguard', glyph: 'V', color: '#ffb454', hp: 17, move: 5, range: 4, dmg: 6, acc: 8, armor: 1,
    weapon: 'Scatter carbine', ability: 'dash', abilityName: 'Dash', abilityDesc: 'Free extra move of 4 tiles.', cd: 2 },
  { id: 'ranger', name: 'Ranger', glyph: 'R', color: '#7ee08a', hp: 13, move: 5, range: 9, dmg: 7, acc: 14, armor: 0,
    weapon: 'Long rifle', ability: 'mark', abilityName: 'Mark Target', abilityDesc: '+15 to hit the marked enemy for everyone.', cd: 2 },
  { id: 'heavy', name: 'Heavy', glyph: 'H', color: '#ff7a6b', hp: 22, move: 3, range: 6, dmg: 6, acc: 2, armor: 2,
    weapon: 'Rotary cannon', ability: 'suppress', abilityName: 'Suppress', abilityDesc: 'Pin an enemy: -30 aim, morale shock, no overwatch.', cd: 2 },
  { id: 'medic', name: 'Medic', glyph: '+', color: '#6bd5ff', hp: 13, move: 5, range: 5, dmg: 4, acc: 6, armor: 0,
    weapon: 'Sidearm', ability: 'heal', abilityName: 'Field Patch', abilityDesc: 'Restore 6 HP to an ally in range 5.', cd: 2 },
  { id: 'engineer', name: 'Engineer', glyph: 'E', color: '#ffd76b', hp: 14, move: 4, range: 5, dmg: 5, acc: 6, armor: 1,
    weapon: 'Arc welder', ability: 'deploy', abilityName: 'Deploy Cover', abilityDesc: 'Raise full cover on an adjacent tile.', cd: 3 },
  { id: 'scout', name: 'Scout', glyph: 'S', color: '#c39bff', hp: 12, move: 7, range: 6, dmg: 5, acc: 12, armor: 0,
    weapon: 'Dart pistol', ability: 'cloak', abilityName: 'Cloak', abilityDesc: 'Untargetable until you attack; next shot +20.', cd: 3 },
  { id: 'pyro', name: 'Pyro', glyph: 'P', color: '#ff9d4d', hp: 14, move: 4, range: 5, dmg: 5, acc: 6, armor: 0,
    weapon: 'Ember sprayer', ability: 'grenade', abilityName: 'Ember Grenade', abilityDesc: '3x3 blast: 5 damage, sets tiles burning.', cd: 3 },
  { id: 'commander', name: 'Commander', glyph: 'C', color: '#f2f2f2', hp: 16, move: 4, range: 7, dmg: 6, acc: 10, armor: 1,
    weapon: 'Command rifle', ability: 'rally', abilityName: 'Rally', abilityDesc: 'Allies in 4 tiles regain 1 AP and morale.', cd: 3 },
];

// 10 enemy archetypes; each spawns in 4 tiers (Recruit/Veteran/Elite/Champion)
// with scaled stats and a trait, giving 40 distinct enemy types in the roster.
const ARCHETYPES = [
  { id: 'raider', name: 'Raider', glyph: 'r', color: '#e05252', hp: 8, move: 5, range: 5, dmg: 2, acc: -4, armor: 0, role: 'skirmisher' },
  { id: 'brute', name: 'Brute', glyph: 'B', color: '#b83a3a', hp: 17, move: 3, range: 2, dmg: 5, acc: 0, armor: 2, role: 'charger' },
  { id: 'sniper', name: 'Deadeye', glyph: 'd', color: '#8a5adf', hp: 8, move: 4, range: 10, dmg: 5, acc: 10, armor: 0, role: 'sniper' },
  { id: 'gunner', name: 'Gunner', glyph: 'g', color: '#d97742', hp: 11, move: 4, range: 7, dmg: 3, acc: 0, armor: 1, role: 'suppressor' },
  { id: 'stalker', name: 'Stalker', glyph: 's', color: '#5a8a5a', hp: 9, move: 7, range: 3, dmg: 4, acc: 6, armor: 0, role: 'flanker' },
  { id: 'acolyte', name: 'Acolyte', glyph: 'a', color: '#42b8a6', hp: 9, move: 4, range: 6, dmg: 2, acc: 2, armor: 0, role: 'medic' },
  { id: 'sapper', name: 'Sapper', glyph: 'x', color: '#c9a227', hp: 10, move: 5, range: 5, dmg: 3, acc: -2, armor: 0, role: 'grenadier' },
  { id: 'warden', name: 'Warden', glyph: 'W', color: '#7a7f8a', hp: 15, move: 3, range: 6, dmg: 3, acc: 2, armor: 3, role: 'anchor' },
  { id: 'howler', name: 'Howler', glyph: 'h', color: '#d94f8a', hp: 10, move: 6, range: 4, dmg: 3, acc: 4, armor: 0, role: 'morale' },
  { id: 'overlord', name: 'Overlord', glyph: 'O', color: '#ff3860', hp: 34, move: 4, range: 8, dmg: 6, acc: 8, armor: 2, role: 'boss' },
];
const TIERS = [
  { name: '', hpMul: 1, dmgAdd: 0, accAdd: 0, trait: 'none' },
  { name: 'Veteran ', hpMul: 1.25, dmgAdd: 0, accAdd: 4, trait: 'steady' },
  { name: 'Elite ', hpMul: 1.55, dmgAdd: 1, accAdd: 8, trait: 'armored' },
  { name: 'Champion ', hpMul: 2.0, dmgAdd: 2, accAdd: 12, trait: 'relentless' },
];
export const ENEMY_TYPES = [];
for (const a of ARCHETYPES) {
  TIERS.forEach((t, tier) => {
    ENEMY_TYPES.push({
      id: `${a.id}-${tier}`, archetype: a.id, tier, name: t.name + a.name, glyph: a.glyph,
      color: a.color, role: a.role, trait: t.trait,
      hp: Math.round(a.hp * t.hpMul), move: a.move + (tier === 3 ? 1 : 0),
      range: a.range, dmg: a.dmg + t.dmgAdd, acc: a.acc + t.accAdd,
      armor: a.armor + (t.trait === 'armored' ? 1 : 0),
    });
  });
}

export const BIOMES = [
  { id: 'ashfall', name: 'Ashfall Fields', ground: '#3a3330', ground2: '#443b36', accent: '#ff9d4d', wall: '#5c4a3d', cover: '#8a6a4a' },
  { id: 'verdant', name: 'Verdant Ruins', ground: '#2e4034', ground2: '#36493c', accent: '#7ee08a', wall: '#4a5a4a', cover: '#6a8a5a' },
  { id: 'frost', name: 'Frostline Depot', ground: '#33404e', ground2: '#3b4a5a', accent: '#6bd5ff', wall: '#55677a', cover: '#7a93ad' },
  { id: 'ember', name: 'Embercore Foundry', ground: '#402a2a', ground2: '#4a3230', accent: '#ff5a3c', wall: '#63383a', cover: '#96604a' },
];

// 12-mission campaign: 4 biomes x 3 acts. Objectives cycle through
// eliminate / hold the zone / destroy relays / extract the courier.
export const MISSIONS = [
  { name: 'First Embers', biome: 0, objective: 'eliminate', enemies: 6, tierCap: 0, par: 6, brief: 'Raiders torched the supply road. Clear the field.' },
  { name: 'Hold the Crossing', biome: 0, objective: 'hold', enemies: 7, tierCap: 0, par: 7, brief: 'Hold the crossing zone for 3 turns.' },
  { name: 'Relay Breakers', biome: 0, objective: 'relays', enemies: 7, tierCap: 1, par: 7, brief: 'Destroy 3 signal relays before reinforcements land.' },
  { name: 'Green Ambush', biome: 1, objective: 'eliminate', enemies: 8, tierCap: 1, par: 7, brief: 'Stalkers nest in the ruins. Flush them out.' },
  { name: 'Courier Run', biome: 1, objective: 'extract', enemies: 8, tierCap: 1, par: 8, brief: 'Escort the courier to the extraction zone.' },
  { name: 'The Howling Deep', biome: 1, objective: 'hold', enemies: 9, tierCap: 1, par: 8, brief: 'Howlers test your nerve. Hold the shrine zone.' },
  { name: 'Cold Storage', biome: 2, objective: 'relays', enemies: 9, tierCap: 2, par: 8, brief: 'Sabotage the depot relays under sniper fire.' },
  { name: 'Frostline Push', biome: 2, objective: 'eliminate', enemies: 10, tierCap: 2, par: 8, brief: 'Wardens hold the depot. Break the line.' },
  { name: 'Whiteout Extraction', biome: 2, objective: 'extract', enemies: 10, tierCap: 2, par: 9, brief: 'Get the courier out through the whiteout.' },
  { name: 'Foundry Gates', biome: 3, objective: 'hold', enemies: 11, tierCap: 2, par: 9, brief: 'Hold the foundry gate zone against the swarm.' },
  { name: 'Champion of Ash', biome: 3, objective: 'eliminate', enemies: 11, tierCap: 3, par: 9, brief: 'A Champion leads the foundry guard. End them.' },
  { name: 'EMBERFALL', biome: 3, objective: 'boss', enemies: 12, tierCap: 3, par: 10, brief: 'The Overlord waits in the Embercore. Finish it.' },
];

// 24 squad perks; after each mission the player drafts 1 of 3.
export const PERKS = [
  { id: 'plating', name: 'Reinforced Plating', desc: 'Squad +3 max HP', apply: (s) => { s.bonusHp += 3; } },
  { id: 'servos', name: 'Servo Legs', desc: 'Squad +1 move', apply: (s) => { s.bonusMove += 1; } },
  { id: 'optics', name: 'Smart Optics', desc: 'Squad +8 accuracy', apply: (s) => { s.bonusAcc += 8; } },
  { id: 'hollow', name: 'Hollow Rounds', desc: 'Squad +1 damage', apply: (s) => { s.bonusDmg += 1; } },
  { id: 'flankdrill', name: 'Flanking Drills', desc: 'Flank bonus +10 hit, +2 damage', apply: (s) => { s.flankHit += 10; s.flankDmg += 2; } },
  { id: 'overwatcher', name: 'Overwatch Doctrine', desc: 'Overwatch shots +15 accuracy', apply: (s) => { s.owAcc += 15; } },
  { id: 'medicgel', name: 'Trauma Gel', desc: 'Heal ability +4, squad heals 3 after missions', apply: (s) => { s.healBonus += 4; s.postHeal += 3; } },
  { id: 'armorweave', name: 'Armor Weave', desc: 'Squad +1 armor', apply: (s) => { s.bonusArmor += 1; } },
  { id: 'adrenal', name: 'Adrenal Surge', desc: 'First kill each turn refunds 1 AP', apply: (s) => { s.killRefund = true; } },
  { id: 'longshot', name: 'Longshot Training', desc: 'Squad +2 weapon range', apply: (s) => { s.bonusRange += 2; } },
  { id: 'highground', name: 'High Ground Doctrine', desc: 'High ground bonus doubled', apply: (s) => { s.highMul = 2; } },
  { id: 'covercraft', name: 'Cover Craft', desc: 'Your cover is +10 stronger', apply: (s) => { s.coverBonus += 10; } },
  { id: 'grenadier', name: 'Demolitions Kit', desc: 'Grenade +3 damage, bigger cooldown refund', apply: (s) => { s.grenadeBonus += 3; } },
  { id: 'morale', name: 'Iron Morale', desc: 'Squad immune to panic; enemies panic easier', apply: (s) => { s.moraleBonus += 30; } },
  { id: 'scavenger', name: 'Scavengers', desc: '+50% score from every mission', apply: (s) => { s.scoreMul += 0.5; } },
  { id: 'swift', name: 'Swift Hands', desc: 'Abilities cool down 1 turn faster', apply: (s) => { s.cdBonus += 1; } },
  { id: 'vitality', name: 'Vitality Implants', desc: 'Squad +5 max HP', apply: (s) => { s.bonusHp += 5; } },
  { id: 'marksman', name: 'Marksman School', desc: 'Squad +12 accuracy, +1 damage', apply: (s) => { s.bonusAcc += 12; s.bonusDmg += 1; } },
  { id: 'bulwark', name: 'Bulwark Frames', desc: 'Squad +2 armor, -0 move', apply: (s) => { s.bonusArmor += 2; } },
  { id: 'ghost', name: 'Ghost Protocols', desc: 'Overwatch cannot target your squad twice', apply: (s) => { s.ghost = true; } },
  { id: 'emberproof', name: 'Emberproofing', desc: 'Immune to hazard tiles', apply: (s) => { s.hazardImmune = true; } },
  { id: 'crossfire', name: 'Crossfire Net', desc: 'Crossfire counts as flanking everywhere', apply: (s) => { s.crossfirePlus = true; } },
  { id: 'secondwind', name: 'Second Wind', desc: 'Once per mission, a fallen soldier stands at 4 HP', apply: (s) => { s.secondWind = true; } },
  { id: 'commandnet', name: 'Command Net', desc: 'Rally range +3 and grants +10 aim', apply: (s) => { s.rallyBonus += 3; } },
];

export function freshSquadStats() {
  return {
    bonusHp: 0, bonusMove: 0, bonusAcc: 0, bonusDmg: 0, bonusArmor: 0, bonusRange: 0,
    flankHit: 15, flankDmg: 2, owAcc: 0, healBonus: 0, postHeal: 0, coverBonus: 0,
    grenadeBonus: 0, moraleBonus: 0, scoreMul: 1, cdBonus: 0, highMul: 1,
    killRefund: false, ghost: false, hazardImmune: false, crossfirePlus: false,
    secondWind: false, rallyBonus: 0,
  };
}

export const SOLDIER_NAMES = ['Mara', 'Ilya', 'June', 'Tomas', 'Priya', 'Kofi', 'Sable', 'Rin'];
export const COUNTS = {
  missions: MISSIONS.length, biomes: BIOMES.length, classes: CLASSES.length,
  enemyTypes: ENEMY_TYPES.length, perks: PERKS.length,
};
