// pathfinding.js — Dijkstra movement range with terrain costs, path
// reconstruction for the hover preview, weapon-range tiles and line of sight.

import { COLS, ROWS } from './config.js';
import { tileAt, isPassable } from './terrain.js';
import { unitAt } from './units.js';

const key = (x, y) => `${x},${y}`;
export const tileKey = key;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// All tiles `unit` can reach with `budget` movement points.
// Enemies block passage; allies can be passed through but not stopped on.
// Returns Map "x,y" -> {x, y, cost, prev} for path reconstruction.
export function moveRange(grid, units, unit, budget = unit.moveLeft) {
  const out = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, prev: null };
  out.set(key(unit.x, unit.y), start);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    for (const [dx, dy] of DIRS) {
      const x = cur.x + dx, y = cur.y + dy;
      if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
      if (!isPassable(grid, x, y)) continue;
      const occ = unitAt(units, x, y);
      if (occ && occ.team !== unit.team) continue;          // foes block
      const cost = cur.cost + tileAt(grid, x, y).cost;
      if (cost > budget) continue;
      const k = key(x, y);
      if (!out.has(k) || out.get(k).cost > cost) {
        const node = { x, y, cost, prev: cur };
        out.set(k, node);
        frontier.push(node);
      }
    }
  }
  // Cannot end on an occupied tile (except own start).
  for (const [k, node] of [...out]) {
    const occ = unitAt(units, node.x, node.y);
    if (occ && occ !== unit) out.delete(k);
  }
  return out;
}

// Reconstruct the step list from a moveRange node back to the unit.
export function pathTo(node) {
  const steps = [];
  let cur = node;
  while (cur) { steps.unshift({ x: cur.x, y: cur.y }); cur = cur.prev; }
  return steps;
}

// Tiles a weapon with range band [min,max] can hit from (x,y), honouring the
// hill +1 range bonus and wall line-of-sight for ranged shots.
export function attackTiles(grid, x, y, rng) {
  const bonus = tileAt(grid, x, y)?.range || 0;
  const [min, max0] = rng;
  const max = max0 + (max0 > 1 ? bonus : 0);
  const tiles = [];
  for (let ty = y - max; ty <= y + max; ty++) {
    for (let tx = x - max; tx <= x + max; tx++) {
      const d = Math.abs(tx - x) + Math.abs(ty - y);
      if (d < min || d > max) continue;
      if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) continue;
      if (d > 1 && !hasLineOfSight(grid, x, y, tx, ty)) continue;
      tiles.push({ x: tx, y: ty });
    }
  }
  return tiles;
}

export function canHitFrom(grid, attacker, ax, ay, target) {
  const d = Math.abs(target.x - ax) + Math.abs(target.y - ay);
  const bonus = tileAt(grid, ax, ay)?.range || 0;
  const max = attacker.rng[1] + (attacker.rng[1] > 1 ? bonus : 0);
  if (d < attacker.rng[0] || d > max) return false;
  if (d > 1 && !hasLineOfSight(grid, ax, ay, target.x, target.y)) return false;
  return true;
}

// Bresenham line; intermediate wall tiles block ranged attacks.
export function hasLineOfSight(grid, x0, y0, x1, y1) {
  let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, x = x0, y = y0;
  for (let guard = 0; guard < 64; guard++) {
    if (x === x1 && y === y1) return true;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if ((x !== x0 || y !== y0) && (x !== x1 || y !== y1)) {
      if (tileAt(grid, x, y)?.blocksLos) return false;
    }
  }
  return true;
}

// Threat tiles: union of attack tiles from every reachable position — used
// for the red overlay so the player sees where the selected unit can strike.
export function threatTiles(grid, unit, rangeMap) {
  const set = new Map();
  const origins = rangeMap ? [...rangeMap.values()] : [{ x: unit.x, y: unit.y }];
  for (const o of origins) {
    for (const t of attackTiles(grid, o.x, o.y, unit.rng)) set.set(key(t.x, t.y), t);
  }
  return [...set.values()];
}
