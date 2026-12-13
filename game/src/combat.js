// combat.js — the combat forecast (shown before confirming) and resolution.
// Forecast and resolution share forecast() so the numbers never lie:
// terrain evade/hit, backstab, charge, shield and counterattacks included.

import { tileAt } from './terrain.js';
import { effectiveDef, hasStatus, manhattan } from './units.js';
import { canHitFrom } from './pathfinding.js';

// Is `attacker` flanking `defender` (an ally of the attacker is also
// adjacent to the defender)? Rogues turn this into a backstab.
export function isFlanking(units, attacker, defender) {
  return units.some((u) => u.alive && u.team === attacker.team && u !== attacker
    && manhattan(u, defender) === 1);
}

export function forecast(grid, units, attacker, defender, from = null) {
  const ax = from ? from.x : attacker.x;
  const ay = from ? from.y : attacker.y;
  const aTile = tileAt(grid, ax, ay);
  const dTile = tileAt(grid, defender.x, defender.y);
  const flank = isFlanking(units, attacker, defender);
  const backstab = flank && attacker.cls === 'rogue';
  const charging = hasStatus(attacker, 'charge');

  let dmg = Math.max(1, attacker.atk - effectiveDef(defender));
  if (backstab) dmg += 4;
  if (charging) dmg += 6;
  if (hasStatus(defender, 'hexed')) dmg += 2;

  let hit = attacker.hit + (aTile?.hit || 0) - (dTile?.evade || 0);
  if (flank) hit += 10;
  hit = Math.max(5, Math.min(100, hit));

  let crit = attacker.crit + (backstab ? 45 : 0) + (flank ? 5 : 0);
  crit = Math.min(95, crit);

  // Counterattack: defender strikes back if the attacker is in its band.
  let counter = null;
  if (canHitFrom(grid, defender, defender.x, defender.y, { x: ax, y: ay })) {
    const cdmg = Math.max(1, defender.atk - effectiveDef(attacker));
    const chit = Math.max(5, Math.min(100,
      defender.hit + (dTile?.hit || 0) - (aTile?.evade || 0)));
    counter = { dmg: cdmg, hit: chit, crit: defender.crit };
  }

  const notes = [];
  if (dTile?.evade) notes.push(`${dTile.name} cover −${dTile.evade}% hit`);
  if (aTile?.hit) notes.push(`High ground +${aTile.hit}% hit`);
  if (backstab) notes.push('Backstab! +4 dmg, +45% crit');
  else if (flank) notes.push('Flanking +10% hit');
  if (charging) notes.push('Charge +6 dmg & knockback');
  if (hasStatus(defender, 'shield')) notes.push('Shield Wall +4 DEF');

  return {
    dmg, hit, crit, counter, notes, backstab, flank, charging,
    lethal: dmg >= defender.hp,
    expected: Math.round(dmg * hit / 100 * (1 + crit / 100)),
  };
}

// Resolve one strike. Returns an event describing exactly what happened,
// including *why* a shot missed (forest cover vs plain dodge) for feedback.
export function resolveStrike(grid, units, attacker, defender, rng, from = null) {
  const f = forecast(grid, units, attacker, defender, from);
  const roll = Math.floor(rng() * 100) + 1;
  if (roll > f.hit) {
    const dTile = tileAt(grid, defender.x, defender.y);
    const why = dTile?.evade ? `${dTile.name} cover` : 'dodged';
    return { hit: false, dmg: 0, crit: false, why, forecast: f,
      text: `MISS — ${why}`, log: `<b>${attacker.name}</b> misses <b>${defender.name}</b> — ${why}.` };
  }
  const crit = Math.floor(rng() * 100) + 1 <= f.crit;
  const dmg = crit ? Math.round(f.dmg * 1.6) : f.dmg;
  defender.hp -= dmg;
  defender.flash = 1;
  const died = defender.hp <= 0;
  if (died) { defender.hp = 0; defender.alive = false; }
  // Signature on-hit riders.
  let rider = '';
  if (!died && attacker.cls === 'rogue') { defender.statuses.poison = 3; rider = ' ☠ poisoned'; }
  if (!died && attacker.cls === 'mage') { defender.statuses.burn = 2; rider = ' 🔥 burning'; }
  if (!died && attacker.cls === 'hexer') { defender.statuses.hexed = 2; rider = ' 🌀 hexed'; }
  return {
    hit: true, dmg, crit, died, forecast: f,
    text: crit ? `CRIT! -${dmg}` : `-${dmg}`,
    log: `<b>${attacker.name}</b> ${crit ? '<span class="bad">CRITS</span>' : 'hits'} `
      + `<b>${defender.name}</b> for <b>${dmg}</b>${rider}${died ? ' — <span class="good">defeated!</span>' : ''}`,
  };
}
