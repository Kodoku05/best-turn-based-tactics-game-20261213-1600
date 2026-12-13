// ai.js — enemy decision making. Scores every (reachable tile × target)
// combination with the real combat forecast, so the Ashen host:
//   · prefers kills, then the weakest / most valuable target it can hurt,
//   · stands in forest/hill cover when it can, avoids ending in lava-adjacent
//     kill zones, keeps ranged units at range, and heals/rallies when hurt.
// Returns a plan {path, dest, target|null, ability} that main.js animates.

import { tileAt } from './terrain.js';
import { moveRange, pathTo, canHitFrom } from './pathfinding.js';
import { forecast } from './combat.js';
import { hpFrac, manhattan } from './units.js';

const HERO_VALUE = { cleric: 14, mage: 12, archer: 10, rogue: 9, lancer: 8, knight: 5 };

export function planEnemyTurn(state, unit) {
  const { grid, units } = state;
  const heroes = units.filter((u) => u.alive && u.team === 'hero');
  if (!heroes.length) return { path: [], dest: { x: unit.x, y: unit.y }, target: null };

  // Boss rallies when the host is bloodied and the skill is ready.
  if (unit.ability === 'rally' && unit.cooldown <= 0) {
    const allies = units.filter((u) => u.alive && u.team === 'foe');
    const wounded = allies.filter((u) => hpFrac(u) < 0.75).length;
    if (wounded >= 3 || hpFrac(unit) < 0.55) {
      return { path: [], dest: { x: unit.x, y: unit.y }, target: null, ability: 'rally' };
    }
  }

  const range = moveRange(grid, units, unit);
  let best = null;

  for (const node of range.values()) {
    const tile = tileAt(grid, node.x, node.y);
    // Positional score: cover, high ground, closing distance.
    let pos = (tile.evade * 0.35) + (tile.hit * 0.3);
    const nearest = Math.min(...heroes.map((h) => Math.abs(h.x - node.x) + Math.abs(h.y - node.y)));
    pos -= nearest * 1.6;
    // Ranged units dislike standing adjacent to heroes (they cannot shoot).
    if (unit.rng[0] > 1 && nearest <= 1) pos -= 18;
    // Melee units like ending next to a hero even without a kill.
    if (unit.rng[0] === 1 && nearest === 1) pos += 4;
    // Don't wander away from the fight when already in striking distance.
    pos -= node.cost * 0.15;

    for (const hero of heroes) {
      if (!canHitFrom(grid, unit, node.x, node.y, hero)) continue;
      const f = forecast(grid, units, unit, hero, node);
      let score = pos + f.expected * 2.2 + (HERO_VALUE[hero.cls] || 6);
      if (f.lethal) score += 60;                                  // secure the kill
      score += (1 - hpFrac(hero)) * 22;                           // finish the wounded
      if (f.counter) score -= f.counter.dmg * f.counter.hit / 100 * 1.1;
      // Hexers value hexing a fresh target; brutes slam when ready.
      let ability = null;
      if (unit.cooldown <= 0 && unit.ability === 'hex' && !hero.statuses.hexed) {
        score += 7; ability = 'hex';
      }
      if (unit.cooldown <= 0 && unit.ability === 'slam' && f.dmg >= 8) {
        score += 6; ability = 'slam';
      }
      if (!best || score > best.score) {
        best = { score, node, target: hero, ability };
      }
    }
    // No attack from here: still consider it as an advance position.
    if (!best || pos > best.score) {
      // Only replace an attack plan with a move plan if clearly better —
      // attacking almost always beats walking.
      if (!best || !best.target) {
        if (!best || pos > best.score) best = { score: pos, node, target: null, ability: null };
      }
    }
  }

  if (!best) return { path: [], dest: { x: unit.x, y: unit.y }, target: null };

  // Skirmishers dash when nobody is reachable but a hero is close.
  let ability = best.ability;
  if (!best.target && unit.ability === 'dash' && unit.cooldown <= 0) {
    const nearest = Math.min(...heroes.map((h) => manhattan(unit, h)));
    if (nearest <= unit.mov + 5) ability = 'dash-first';
  }

  return {
    path: pathTo(best.node),
    dest: { x: best.node.x, y: best.node.y },
    target: best.target,
    ability,
  };
}
