# EMBERFALL COMMAND: Flanking & Overwatch — 12 Missions, 8 Classes, 40 Enemy Types

[![make.fun bounty](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/rengorengoku-a11y/makefun-tactics-game/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/rengorengoku-a11y/makefun-tactics-game/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

A complete, original turn-based tactics campaign that runs offline in a desktop
browser from static files — no network, no libraries, no image or audio assets
(everything is drawn and synthesized in code). Entry for the make.fun bounty
[Make the best turn-based tactics game](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600).

## The headline mechanics: FLANKING & OVERWATCH

- **Flanking** — every unit faces a direction (the wedge on its token). Shoot
  from a target's side or rear arc, or with an ally threatening the opposite
  side (**crossfire**), and their cover is *negated* while you gain +15 to hit
  and +2 damage. Hover any enemy and the panel shows the full hit-chance
  breakdown — base, range, high ground, cover, flank, mark, suppression — so
  every percentage is earned, never mysterious.
- **Overwatch** — bank an action point to reaction-fire on anything that moves
  through your cone (drawn on the board, both sides). The enemy AI sets
  overwatch lanes, avoids yours, seeks cover, hunts flanks, focuses your
  wounded, suppresses, grenades clusters, heals its own, and panics when
  morale breaks.

## Content (all counts real, all playable)

- **12 campaign missions** across **4 biomes** (Ashfall Fields, Verdant Ruins,
  Frostline Depot, Embercore Foundry) with 4 objective types: eliminate, hold
  the zone 3 turns, destroy 3 signal relays, escort the courier — ending in a
  Champion Overlord boss fight.
- **8 squad classes**, each with distinct move/range/HP/armor and a signature
  ability: Vanguard (Dash), Ranger (Mark), Heavy (Suppress), Medic (Field
  Patch), Engineer (Deploy Cover), Scout (Cloak), Pyro (Ember Grenade 3x3),
  Commander (Rally).
- **40 enemy types**: 10 archetypes (Raider, Brute, Deadeye, Gunner, Stalker,
  Acolyte, Sapper, Warden, Howler, Overlord) in 4 tiers (Recruit, Veteran,
  Elite, Champion) with distinct stats, traits and AI roles.
- **24 perks** drafted 1-of-3 after every mission (Flanking Drills, Overwatch
  Doctrine, Second Wind, Ghost Protocols, …), persistent squad HP/wounds,
  campaign score and S–D mission grades, progress saved in localStorage.
- **Terrain that matters**: half/full cover, high ground, LOS-blocking walls,
  rough ground (2-cost), burning ember hazards, objective zones — on a 14x10
  grid with Dijkstra pathfinding and Bresenham line of sight.
- **Systems**: 2 action points per soldier, turn-order strip, morale/panic,
  suppression, marking, cloaking, seeded deterministic RNG (same seed = same
  mission), procedural WebAudio sound, particles/tracers/damage numbers,
  help overlay, pause, restart, reseed.

## How to play

Open `game/index.html` in a desktop browser (or serve the folder). Click a
mission node to deploy. In battle: click a soldier, click green tiles to move,
click an enemy to shoot (hover first to read the hit-chance panel).

| Input | Action |
|---|---|
| Click | Select / move / shoot / target ability |
| Q | Signature ability |
| W | Set overwatch |
| Tab | Next soldier with AP |
| Space / Enter | End turn |
| H / P / M | Help / pause / mute |
| R / Esc | Restart mission / cancel targeting |
| Enter / N (campaign) | Next mission / new campaign seed |

## Requirement mapping

| Bounty requirement | Where it is satisfied |
|---|---|
| Complete turn-based tactics game | `game/src/engine.js` — AP turns, grid, objectives, win/lose, 12-mission campaign |
| Grid, units with moves and ranges | 14x10 board, movement overlay, per-class move/range in `game/src/data.js` |
| Turn order shown | Turn-order strip + phase banner (`game/src/render.js`) |
| Enemy force to defeat, map that ends | Enemy AI (`aiActivate`), objective checks (`checkEnd`), grades |
| Offline, static files, no network | `game/index.html` + ES modules only; zero external URLs in `game/` |
| Keyboard and mouse | `game/src/main.js` input handlers + on-screen buttons |
| Original idea, art, sounds, names | All art drawn in code, WebAudio synth, original names/setting |
| Screenshots are real renders | `screenshots/` captured from `?shot=1..4` deterministic scenes |
| `main.ts` entrypoint (Node 22) | Copies `game/` + `screenshots/` to `/output`, writes `dossier.json` |
| Vendored dossier library unchanged | `vendor/makefun-game.ts` copied from the kit |
| OSI-approved license | MIT, see `LICENSE` |
| Repository ownership claim | `.makefun/owner.json` |

## Development

- Engine tests (pathfinding, LOS, flank/cover math, overwatch, abilities, AI
  turns, all 12 missions simulated headlessly, determinism):
  `node tests/test.mjs`
- Dossier check: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
- Screenshot scenes: open `game/index.html?shot=1&seed=EMBER-7` (1–4).
