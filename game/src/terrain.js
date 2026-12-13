// terrain.js — tile definitions and their tactical effects.
// Movement cost, evade/hit modifiers and line-of-sight all read from this table,
// so the forecast, the AI and the renderer always agree about a tile.

export const TERRAIN = {
  '.': { id: 'grass',  name: 'Grassland', cost: 1, evade: 0,  hit: 0,   range: 0, blocksLos: false },
  'f': { id: 'forest', name: 'Forest',    cost: 2, evade: 20, hit: 0,   range: 0, blocksLos: false },
  'h': { id: 'hill',   name: 'Hill',      cost: 2, evade: 10, hit: 10,  range: 1, blocksLos: false },
  'w': { id: 'water',  name: 'River',     cost: Infinity, evade: 0, hit: 0, range: 0, blocksLos: false },
  '#': { id: 'wall',   name: 'Stone wall', cost: Infinity, evade: 0, hit: 0, range: 0, blocksLos: true },
  'r': { id: 'road',   name: 'Road',      cost: 1, evade: 0,  hit: 0,   range: 0, blocksLos: false },
  'b': { id: 'bridge', name: 'Bridge',    cost: 1, evade: 0,  hit: 0,   range: 0, blocksLos: false },
  's': { id: 'stone',  name: 'Stone floor', cost: 1, evade: 0, hit: 0,  range: 0, blocksLos: false },
  'l': { id: 'lava',   name: 'Lava',      cost: Infinity, evade: 0, hit: 0, range: 0, blocksLos: false },
};

export function parseTerrain(rows) {
  return rows.map((row) => [...row].map((ch) => TERRAIN[ch] || TERRAIN['.']));
}

export function tileAt(grid, x, y) {
  if (y < 0 || y >= grid.length || x < 0 || x >= grid[0].length) return null;
  return grid[y][x];
}

export function isPassable(grid, x, y) {
  const t = tileAt(grid, x, y);
  return !!t && t.cost !== Infinity;
}

// One-line explanation used in the unit card / hover tooltip, e.g.
// "Forest — cost 2 · +20% evade".
export function describeTile(t) {
  if (!t) return '';
  const bits = [];
  bits.push(t.cost === Infinity ? 'impassable' : `move cost ${t.cost}`);
  if (t.evade) bits.push(`+${t.evade}% evade`);
  if (t.hit) bits.push(`+${t.hit}% hit`);
  if (t.range) bits.push(`+${t.range} range`);
  if (t.blocksLos) bits.push('blocks arrows');
  return `${t.name} — ${bits.join(' · ')}`;
}

// Deterministic per-tile hash (0..1) so painted variation is stable between frames.
export function tileHash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
