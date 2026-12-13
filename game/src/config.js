// config.js — board geometry, class/enemy stat blocks and the 3 campaign maps.
// Everything tunable lives here; the other modules read these tables, never hard-code stats.

export const COLS = 14;
export const ROWS = 10;
export const TILE = 62;               // canvas is 868 x 620
export const CANVAS_W = COLS * TILE;
export const CANVAS_H = ROWS * TILE;

// Seeded RNG (mulberry32) so ?shot=N staging and combat rolls are deterministic per seed.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Player classes: hp/atk/def/mov, weapon range band [min,max], speed = initiative,
// hit/crit are base percentages, ability = signature skill (see abilities.js).
export const CLASSES = {
  knight: { name: 'Knight', letter: 'K', icon: '🛡', color: '#4a7fc9', dark: '#2c4f80',
    hp: 42, atk: 11, def: 6, mov: 4, rng: [1, 1], spd: 5, hit: 90, crit: 5,
    ability: 'shieldwall', blurb: 'Tank · Shield Wall guards adjacent allies' },
  archer: { name: 'Archer', letter: 'A', icon: '🏹', color: '#5da33a', dark: '#38631f',
    hp: 28, atk: 10, def: 3, mov: 5, rng: [2, 3], spd: 8, hit: 88, crit: 15,
    ability: 'volley', blurb: 'Range 2–3 · Volley rains on a cross' },
  mage:   { name: 'Mage', letter: 'M', icon: '🔥', color: '#b04ac9', dark: '#6d2c80',
    hp: 24, atk: 13, def: 2, mov: 4, rng: [1, 2], spd: 6, hit: 85, crit: 10,
    ability: 'fireball', blurb: 'Fireball AoE + burn · fragile' },
  cleric: { name: 'Cleric', letter: 'C', icon: '✚', color: '#e8c84a', dark: '#9a7d1e',
    hp: 30, atk: 7, def: 4, mov: 4, rng: [1, 2], spd: 6, hit: 85, crit: 5,
    ability: 'heal', blurb: 'Heal 14 HP at range 3 · smites undead plans' },
  rogue:  { name: 'Rogue', letter: 'R', icon: '🗡', color: '#3aa6a0', dark: '#1f6661',
    hp: 27, atk: 10, def: 3, mov: 6, rng: [1, 1], spd: 10, hit: 92, crit: 20,
    ability: 'dash', blurb: 'Backstab crit + poison · Dash repositions' },
  lancer: { name: 'Lancer', letter: 'L', icon: '🐎', color: '#e07b2a', dark: '#8f4a12',
    hp: 34, atk: 11, def: 4, mov: 6, rng: [1, 1], spd: 7, hit: 88, crit: 10,
    ability: 'charge', blurb: 'Charge: +3 move, next hit +6 & knockback' },
};

// Enemy types. The Warchief is the map-3 boss: big HP pool, rally + slam.
export const ENEMIES = {
  brute:      { name: 'Ash Brute', letter: 'B', icon: '🪓', color: '#a03a2a', dark: '#5f1f14',
    hp: 38, atk: 12, def: 4, mov: 4, rng: [1, 1], spd: 4, hit: 82, crit: 5, ability: 'slam' },
  skirmisher: { name: 'Skirmisher', letter: 'S', icon: '⚔', color: '#c94a4a', dark: '#7d2626',
    hp: 26, atk: 9, def: 3, mov: 6, rng: [1, 1], spd: 9, hit: 88, crit: 15, ability: 'dash' },
  ashbow:     { name: 'Ashbow', letter: 'W', icon: '🏹', color: '#8a5a2a', dark: '#54350f',
    hp: 24, atk: 9, def: 2, mov: 5, rng: [2, 3], spd: 7, hit: 85, crit: 10, ability: 'volley' },
  hexer:      { name: 'Hexer', letter: 'H', icon: '☠', color: '#6a3aa0', dark: '#3d1f5f',
    hp: 23, atk: 11, def: 2, mov: 4, rng: [1, 2], spd: 6, hit: 84, crit: 8, ability: 'hex' },
  warchief:   { name: 'WARCHIEF GORATH', letter: 'G', icon: '👑', color: '#d42a2a', dark: '#6e0f0f',
    hp: 78, atk: 15, def: 6, mov: 4, rng: [1, 1], spd: 6, hit: 88, crit: 12, ability: 'rally', boss: true },
};

export const HERO_NAMES = {
  knight: 'Ser Branna', archer: 'Wren', mage: 'Pyra', cleric: 'Sister Alba',
  rogue: 'Fenn', lancer: 'Cassian',
};

// Terrain legend (see terrain.js): . grass  f forest  h hill  w water  # wall
// r road  b bridge  s stone floor  l lava (impassable, blocks nothing else)
export const MAPS = [
  {
    name: 'Emberford Crossing',
    objective: 'Rout the Ashen host at the ford',
    intro: 'Hold the bridge, use the hills — the Ashen come in two waves of steel.',
    terrain: [
      '....ff..w..ff.',
      '..f....hw...h.',
      '....h..w..f...',
      '.ff....w.##...',
      '....rrrrbrrr..',
      '..h....w......',
      '....f..w..ff..',
      '.f.....w....h.',
      '...hh..w..f...',
      '....ff.w....f.',
    ],
    heroes: [ // [class, x, y]
      ['knight', 4, 4], ['lancer', 3, 5], ['rogue', 4, 6],
      ['archer', 2, 3], ['mage', 2, 5], ['cleric', 1, 4],
    ],
    foes: [ // [type, x, y]
      ['brute', 10, 4], ['skirmisher', 10, 3], ['skirmisher', 11, 6],
      ['ashbow', 12, 2], ['ashbow', 12, 7], ['hexer', 11, 4],
      ['brute', 12, 5], ['skirmisher', 9, 6],
    ],
  },
  {
    name: 'The Ashen Hollow',
    objective: 'Clear the ruined hollow — mind the walls',
    intro: 'Broken walls block arrows. Bunch them up and let Pyra light the hollow.',
    terrain: [
      '.ff....##...f.',
      '..f..h....h...',
      '....##..ff....',
      '.h..#....#..f.',
      '....#.rr.#....',
      '..f...rr...h..',
      '.##...rr..##..',
      '....h.rr......',
      '..f...##...ff.',
      '.f....##....h.',
    ],
    heroes: [
      ['knight', 5, 5], ['lancer', 4, 6], ['rogue', 6, 7],
      ['archer', 3, 4], ['mage', 4, 4], ['cleric', 3, 6],
    ],
    foes: [
      ['brute', 9, 4], ['brute', 10, 6], ['skirmisher', 8, 3],
      ['skirmisher', 9, 7], ['ashbow', 12, 3], ['ashbow', 12, 6],
      ['hexer', 10, 4], ['hexer', 11, 7], ['skirmisher', 11, 2],
    ],
  },
  {
    name: 'Throne of Cinders',
    objective: 'Slay Warchief Gorath on his throne',
    intro: 'Lava moats, stone halls, and Gorath himself. Everything you have — now.',
    terrain: [
      'ssss..##..ssss',
      's..s..ss..s..s',
      's.hs.slls.sh.s',
      'ss.s.slls.s.ss',
      '...s.slls.s...',
      '.rrrs.sss.srrr',
      '...s..ss..s...',
      'ss.s.####.s.ss',
      's..s......s..s',
      'ssss..rr..ssss',
    ],
    heroes: [
      ['knight', 5, 8], ['lancer', 4, 7], ['rogue', 8, 8],
      ['archer', 3, 8], ['mage', 6, 9], ['cleric', 7, 9],
    ],
    foes: [
      ['warchief', 6, 1], ['brute', 5, 2], ['brute', 8, 2],
      ['hexer', 4, 1], ['hexer', 9, 1], ['ashbow', 2, 3],
      ['ashbow', 11, 3], ['skirmisher', 3, 5], ['skirmisher', 10, 5],
      ['brute', 5, 4],
    ],
  },
];
