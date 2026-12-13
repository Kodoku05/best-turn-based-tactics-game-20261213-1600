// units.js — unit factory, status effects and small unit queries.
// A unit is a plain object; render/combat/ai all read the same fields.

import { CLASSES, ENEMIES, HERO_NAMES } from './config.js';

let nextId = 1;

export function makeHero(cls, x, y) {
  const s = CLASSES[cls];
  return baseUnit({ cls, team: 'hero', name: HERO_NAMES[cls], title: s.name, stats: s, x, y });
}

export function makeFoe(type, x, y, index = 0) {
  const s = ENEMIES[type];
  const suffix = s.boss ? '' : ` ${['I', 'II', 'III', 'IV', 'V'][index] || index + 1}`;
  return baseUnit({ cls: type, team: 'foe', name: s.name + suffix, title: s.name, stats: s, x, y });
}

function baseUnit({ cls, team, name, title, stats, x, y }) {
  return {
    id: nextId++, cls, team, name, title,
    letter: stats.letter, icon: stats.icon, color: stats.color, dark: stats.dark,
    blurb: stats.blurb || '', boss: !!stats.boss,
    x, y, px: x, py: y,            // px/py = animated pixel-grid position
    hp: stats.hp, maxHp: stats.hp,
    atk: stats.atk, def: stats.def, mov: stats.mov,
    rng: [...stats.rng], spd: stats.spd, hit: stats.hit, crit: stats.crit,
    ability: stats.ability,
    alive: true, acted: false, moved: false, moveLeft: stats.mov,
    cooldown: 0, statuses: {},     // burn/poison/shield/charge -> turns left
    flash: 0, lunge: 0, lungeDx: 0, lungeDy: 0,
  };
}

// --- statuses -------------------------------------------------------------
export function addStatus(unit, id, turns) {
  unit.statuses[id] = Math.max(unit.statuses[id] || 0, turns);
}
export function hasStatus(unit, id) { return (unit.statuses[id] || 0) > 0; }
export function statusList(unit) {
  const meta = {
    burn: '🔥 Burn', poison: '☠ Poison', shield: '🛡 Shield',
    charge: '🐎 Charging', hexed: '🌀 Hexed',
  };
  return Object.entries(unit.statuses)
    .filter(([, t]) => t > 0)
    .map(([id, t]) => `${meta[id] || id} (${t})`);
}

// Tick burn/poison at the start of the unit's activation. Returns log lines
// and damage events so main.js can show floaters; never kills below 1 HP
// from poison, burn can kill (it is fire).
export function tickStatuses(unit) {
  const events = [];
  if (hasStatus(unit, 'burn')) {
    const dmg = 4;
    unit.hp -= dmg;
    events.push({ unit, text: `-${dmg} 🔥`, kind: 'burn', log: `<b>${unit.name}</b> burns for ${dmg}.` });
  }
  if (hasStatus(unit, 'poison') && unit.hp > 1) {
    const dmg = Math.min(3, unit.hp - 1);
    unit.hp -= dmg;
    events.push({ unit, text: `-${dmg} ☠`, kind: 'poison', log: `<b>${unit.name}</b> suffers ${dmg} poison.` });
  }
  for (const id of Object.keys(unit.statuses)) {
    unit.statuses[id] -= 1;
    if (unit.statuses[id] <= 0) delete unit.statuses[id];
  }
  if (unit.cooldown > 0) unit.cooldown -= 1;
  if (unit.hp <= 0) { unit.hp = 0; unit.alive = false; }
  return events;
}

// --- queries ---------------------------------------------------------------
export function unitAt(units, x, y) {
  return units.find((u) => u.alive && u.x === x && u.y === y) || null;
}
export function manhattan(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }
export function hpFrac(u) { return Math.max(0, u.hp / u.maxHp); }
export function isWounded(u) { return u.alive && u.hp < u.maxHp; }

// Effective defence including the Knight's Shield Wall.
export function effectiveDef(u) {
  return u.def + (hasStatus(u, 'shield') ? 4 : 0);
}
