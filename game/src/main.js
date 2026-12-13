// main.js — game state, turn flow (initiative activations), player intents,
// combat execution with animation, campaign progression and ?shot=N staging.
// Rules live in combat/abilities/ai/pathfinding; this file orchestrates them.

import { MAPS, makeRng } from './config.js';
import { parseTerrain, tileAt, isPassable } from './terrain.js';
import { makeHero, makeFoe, unitAt, tickStatuses, manhattan } from './units.js';
import { moveRange, pathTo, attackTiles, threatTiles, canHitFrom, tileKey } from './pathfinding.js';
import { forecast, resolveStrike } from './combat.js';
import { ABILITIES, abilityOf, abilityReady, shapeTiles, applySupportAbility, applyHeal } from './abilities.js';
import { planEnemyTurn } from './ai.js';
import { draw, spawnParticles, addFloater } from './render.js';
import * as ui from './ui.js';
import { bindInput } from './input.js';
import { ensureAudio, toggleMute, isMuted, sfx } from './audio.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || 20261213;
const shot = params.get('shot');

const state = {
  rng: makeRng(seed),
  mapIndex: 0, map: MAPS[0], grid: [], units: [], order: [],
  active: null, selected: null, turn: 1, foesTotal: 0,
  phase: 'title', mode: 'move', busy: false,
  moveTiles: new Map(), threat: [], aoeTiles: [], hoverPath: null,
  hoverTile: null, cursor: { x: 4, y: 4 }, forecastTarget: null,
  undoStack: null, actionDone: false, abilityTarget: null,
  log: [], particles: [], floaters: [],
  stats: { damage: 0, lost: 0, turns: 0 },
  shot: !!shot,
};

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ setup
function loadMap(index) {
  state.mapIndex = index;
  state.map = MAPS[index];
  state.grid = parseTerrain(state.map.terrain);
  const foeCounts = {};
  state.units = [
    ...state.map.heroes.map(([cls, x, y]) => makeHero(cls, x, y)),
    ...state.map.foes.map(([type, x, y]) => {
      const i = foeCounts[type] || 0;
      foeCounts[type] = i + 1;
      return makeFoe(type, x, y, i);
    }),
  ];
  state.foesTotal = state.map.foes.length;
  state.turn = 1;
  state.order = [...state.units].sort((a, b) =>
    b.spd - a.spd || (a.team === 'hero' ? -1 : 1));
  state.active = state.order[0];
  state.selected = state.active;
  state.cursor = { x: state.active.x, y: state.active.y };
  state.mode = 'move';
  state.busy = false;
  state.undoStack = null;
  state.actionDone = false;
  state.forecastTarget = null;
  state.aoeTiles = [];
  state.hoverPath = null;
  state.particles = [];
  state.floaters = [];
  state.log = [
    `🗺 <b>${state.map.name}</b> — ${state.map.intro}`,
    `🎯 ${state.map.objective}. Blue tiles = move, red = strike range.`,
  ];
  refreshOverlays();
  refreshUi();
}

function refreshUi() {
  ui.updateHeader(state);
  ui.updateTurnBar(state);
  ui.updateUnitCard(state);
  ui.updateActions(state, actionHandlers);
  ui.updateLog(state);
}

function addLog(line) {
  state.log.push(line);
  if (state.log.length > 40) state.log.shift();
  ui.updateLog(state);
}

function refreshOverlays() {
  const u = state.active;
  state.moveTiles = new Map();
  state.threat = [];
  if (!u || u.team !== 'hero' || state.phase !== 'play' || state.busy || state.actionDone) return;
  if (state.mode === 'ability') return; // AoE preview replaces range paint
  state.moveTiles = moveRange(state.grid, state.units, u);
  state.threat = threatTiles(state.grid, u, state.moveTiles)
    .filter((t) => !state.moveTiles.has(tileKey(t.x, t.y)));
}

// ------------------------------------------------------------- turn flow
async function beginActivation(unit) {
  state.active = unit;
  state.selected = unit;
  state.cursor = { x: unit.x, y: unit.y };
  state.mode = 'move';
  state.actionDone = false;
  state.undoStack = null;
  state.forecastTarget = null;
  state.aoeTiles = [];
  state.hoverPath = null;
  ui.hideForecast();
  unit.moveLeft = unit.mov;

  // Status ticks can wound or kill before the unit acts.
  for (const ev of tickStatuses(unit)) {
    addFloater(state, ev.unit, ev.text, ev.kind);
    addLog(ev.log);
  }
  if (!unit.alive) {
    addLog(`☠ <b>${unit.name}</b> succumbs to their wounds.`);
    sfx.death();
    refreshUi();
    if (!checkEnd()) await endActivation();
    return;
  }
  refreshOverlays();
  refreshUi();
  if (unit.team === 'foe') {
    await sleep(420);
    await runEnemy(unit);
  } else {
    sfx.turn();
    addLog(`▶ <b>${unit.name}</b> (${unit.title}) — move ${unit.mov}, then strike, use ${abilityOf(unit).name}, or Wait.`);
    refreshUi();
  }
}

async function endActivation() {
  if (state.active) state.active.acted = true;
  state.forecastTarget = null;
  state.aoeTiles = [];
  state.hoverPath = null;
  ui.hideForecast();
  if (checkEnd()) return;
  const next = state.order.find((u) => u.alive && !u.acted);
  if (next) { await beginActivation(next); return; }
  // New round.
  state.turn += 1;
  state.stats.turns += 1;
  for (const u of state.units) u.acted = false;
  state.order = [...state.units].filter((u) => u.alive)
    .sort((a, b) => b.spd - a.spd || (a.team === 'hero' ? -1 : 1));
  ui.showBanner(`TURN ${state.turn}`, state.map.name);
  sfx.turn();
  addLog(`— <b>Turn ${state.turn}</b> — initiative reshuffled by speed.`);
  await sleep(500);
  await beginActivation(state.order[0]);
}

function checkEnd() {
  const foes = state.units.filter((u) => u.alive && u.team === 'foe').length;
  const heroes = state.units.filter((u) => u.alive && u.team === 'hero').length;
  if (foes > 0 && heroes > 0) return false;
  state.phase = 'end';
  state.busy = false;
  refreshOverlays();
  refreshUi();
  if (heroes === 0) {
    sfx.defeat();
    ui.showEnd({
      victory: false, stars: 0, title: 'DEFEAT',
      text: `The Ashen host holds <b>${state.map.name}</b>. Regroup, use forests and hills, `
        + 'and check the combat forecast before every strike.',
      stats: [['Turns', state.turn], ['Foes felled', `${state.foesTotal - foes}/${state.foesTotal}`],
        ['Damage dealt', state.stats.damage]],
      buttonLabel: '↻ Retry this map',
      onButton: () => { ui.hideEnd(); state.phase = 'play'; loadMap(state.mapIndex); beginActivation(state.active); },
    });
    return true;
  }
  sfx.victory();
  const lostThisMap = state.units.filter((u) => u.team === 'hero' && !u.alive).length;
  const stars = lostThisMap === 0 ? 3 : lostThisMap === 1 ? 2 : 1;
  const last = state.mapIndex >= MAPS.length - 1;
  ui.showEnd({
    victory: true, stars,
    title: last ? 'EMBERFALL IS FREE!' : 'VICTORY!',
    text: last
      ? 'Warchief Gorath falls from his throne of cinders. The ford, the hollow and the '
        + 'throne are yours — the campaign is complete, heroes of Emberfall.'
      : `<b>${state.map.name}</b> is yours. The Ashen host breaks and flees — `
        + `next: <b>${MAPS[state.mapIndex + 1].name}</b>. Heroes rest and heal fully.`,
    stats: [['Turns', state.turn], ['Heroes lost', lostThisMap],
      ['Damage dealt', state.stats.damage]],
    buttonLabel: last ? '↻ Play the campaign again' : `Next map: ${MAPS[state.mapIndex + 1].name} ▶`,
    onButton: () => {
      ui.hideEnd();
      state.phase = 'play';
      loadMap(last ? 0 : state.mapIndex + 1);
      ui.showBanner(state.map.name.toUpperCase(), state.map.objective);
      beginActivation(state.active);
    },
  });
  return true;
}

// --------------------------------------------------------------- movement
async function animatePath(unit, steps) {
  state.busy = true;
  refreshOverlays(); refreshUi();
  for (const step of steps.slice(1)) {
    const sx = unit.px, sy = unit.py;
    const t0 = performance.now();
    await new Promise((resolve) => {
      const tick = (now) => {
        const k = Math.min(1, (now - t0) / 150);
        unit.px = sx + (step.x - sx) * k;
        unit.py = sy + (step.y - sy) * k;
        if (k < 1) requestAnimationFrame(tick); else resolve();
      };
      requestAnimationFrame(tick);
    });
    unit.x = step.x; unit.y = step.y;
    unit.px = step.x; unit.py = step.y;
  }
  state.busy = false;
}

async function moveActiveTo(node) {
  const u = state.active;
  if (!state.undoStack) {
    state.undoStack = { x: u.x, y: u.y, moveLeft: u.moveLeft };
  }
  const steps = pathTo(node);
  u.moveLeft -= node.cost;
  sfx.move();
  await animatePath(u, steps);
  const tile = tileAt(state.grid, u.x, u.y);
  addLog(`👣 <b>${u.name}</b> moves to ${tile.name.toLowerCase()} (${u.moveLeft} move left).`);
  state.hoverPath = null;
  refreshOverlays();
  refreshUi();
}

// ---------------------------------------------------------------- combat
async function lunge(unit, target) {
  unit.lungeDx = Math.sign(target.x - unit.x);
  unit.lungeDy = Math.sign(target.y - unit.y);
  unit.lunge = 1;
  await sleep(190);
  unit.lunge = 0;
}

async function executeAttack(attacker, defender, { ability = null } = {}) {
  state.busy = true;
  state.forecastTarget = null;
  ui.hideForecast();
  refreshOverlays(); refreshUi();
  await lunge(attacker, defender);
  let bonus = 0;
  if (ability === 'slam') { attacker.atk += 4; bonus = 4; }
  const ev = resolveStrike(state.grid, state.units, attacker, defender, state.rng);
  if (bonus) attacker.atk -= bonus;
  if (ability === 'slam' || ability === 'hex') attacker.cooldown = ABILITIES[ability].cooldown;
  addFloater(state, defender, ev.text, ev.crit ? 'crit' : ev.hit ? 'dmg' : 'miss');
  spawnParticles(state, defender.x, defender.y, ev.hit ? 'hit' : 'ember', ev.crit ? 26 : 14);
  if (!ev.hit) sfx.miss(); else if (ev.crit) sfx.crit(); else sfx.hit();
  addLog(ev.log);
  if (attacker.team === 'hero') state.stats.damage += ev.dmg;
  if (ev.died) {
    sfx.death();
    spawnParticles(state, defender.x, defender.y, 'fire', 30);
    if (defender.team === 'hero') state.stats.lost += 1;
  }
  // Charge knockback.
  if (ev.hit && !ev.died && attacker.statuses.charge) {
    delete attacker.statuses.charge;
    const dx = Math.sign(defender.x - attacker.x), dy = Math.sign(defender.y - attacker.y);
    const nx = defender.x + dx, ny = defender.y + dy;
    if (isPassable(state.grid, nx, ny) && !unitAt(state.units, nx, ny)) {
      defender.x = nx; defender.y = ny; defender.px = nx; defender.py = ny;
      addFloater(state, defender, '💥 KNOCKED BACK', 'buff');
      addLog(`🐎 <b>${defender.name}</b> is knocked back by the charge!`);
    }
  }
  refreshUi();
  await sleep(520);
  // Counterattack if the defender survived and can reach.
  if (defender.alive && attacker.alive
      && canHitFrom(state.grid, defender, defender.x, defender.y, attacker)) {
    await lunge(defender, attacker);
    const cev = resolveStrike(state.grid, state.units, defender, attacker, state.rng);
    addFloater(state, attacker, cev.text, cev.crit ? 'crit' : cev.hit ? 'dmg' : 'miss');
    spawnParticles(state, attacker.x, attacker.y, 'hit', 12);
    if (!cev.hit) sfx.miss(); else sfx.hit();
    addLog(`↩ Counter: ${cev.log}`);
    if (cev.died) {
      sfx.death();
      if (attacker.team === 'hero') state.stats.lost += 1;
    }
    refreshUi();
    await sleep(480);
  }
  state.busy = false;
  state.actionDone = true;
  refreshOverlays(); refreshUi();
}

async function executeAreaAbility(caster, cx, cy) {
  const ab = abilityOf(caster);
  state.busy = true;
  state.mode = 'move';
  state.aoeTiles = shapeTiles(ab.shape, cx, cy);
  refreshOverlays(); refreshUi();
  if (caster.ability === 'fireball') sfx.fireball(); else sfx.volley();
  addLog(`${ab.icon} <b>${caster.name}</b> unleashes <b>${ab.name}</b>!`);
  spawnParticles(state, cx, cy, 'fire', 46);
  addFloater(state, { px: cx, py: cy }, ab.icon + ' ' + ab.name.toUpperCase(), 'burn');
  await sleep(420);
  const tiles = shapeTiles(ab.shape, cx, cy);
  for (const t of tiles) spawnParticles(state, t.x, t.y, 'fire', 10);
  const victims = state.units.filter((u) => u.alive && u.team !== caster.team
    && tiles.some((t) => t.x === u.x && t.y === u.y));
  for (const v of victims) {
    const tile = tileAt(state.grid, v.x, v.y);
    const hitChance = 90 - (tile?.evade || 0);
    if (Math.floor(state.rng() * 100) + 1 > hitChance) {
      addFloater(state, v, `MISS — ${tile.name} cover`, 'miss');
      addLog(`<b>${v.name}</b> dives clear — ${tile.name} cover.`);
      continue;
    }
    const dmg = Math.max(1, Math.round(caster.atk * ab.power) - Math.floor(v.def / 2));
    v.hp -= dmg; v.flash = 1;
    if (ab.burn && v.hp > 0) v.statuses.burn = 2;
    addFloater(state, v, `-${dmg}${ab.burn ? ' 🔥' : ''}`, 'burn');
    addLog(`${ab.icon} <b>${v.name}</b> takes <b>${dmg}</b>${ab.burn ? ' and burns' : ''}.`);
    if (caster.team === 'hero') state.stats.damage += dmg;
    if (v.hp <= 0) {
      v.hp = 0; v.alive = false; sfx.death();
      addLog(`☠ <b>${v.name}</b> is defeated!`);
      if (v.team === 'hero') state.stats.lost += 1;
    }
  }
  if (!victims.length) addLog('…but the blast catches only empty ground.');
  caster.cooldown = ab.cooldown;
  state.aoeTiles = [];
  state.busy = false;
  state.actionDone = true;
  refreshOverlays(); refreshUi();
  await sleep(420);
}

// ------------------------------------------------------------------- AI
async function runEnemy(unit) {
  if (state.phase !== 'play') return;
  state.busy = true;
  refreshOverlays(); refreshUi();
  let plan = planEnemyTurn(state, unit);
  if (plan.ability === 'dash-first') {
    const res = applySupportAbility(state.units, unit);
    addLog(res.log);
    res.floaters.forEach((f) => addFloater(state, f.unit, f.text, f.kind));
    sfx.dash();
    await sleep(380);
    plan = planEnemyTurn(state, unit);
  }
  if (plan.ability === 'rally') {
    const res = applySupportAbility(state.units, unit);
    addLog(res.log);
    res.floaters.forEach((f) => { addFloater(state, f.unit, f.text, f.kind); spawnParticles(state, f.unit.x, f.unit.y, 'shield', 8); });
    sfx.shield();
    await sleep(650);
    state.busy = false;
    await endActivation();
    return;
  }
  if (plan.path.length > 1) {
    sfx.move();
    await animatePath(unit, plan.path);
    const tile = tileAt(state.grid, unit.x, unit.y);
    addLog(`👣 <b>${unit.name}</b> advances onto ${tile.name.toLowerCase()}.`);
    refreshUi();
    await sleep(220);
  }
  state.busy = false;
  if (plan.target?.alive && canHitFrom(state.grid, unit, unit.x, unit.y, plan.target)) {
    await executeAttack(unit, plan.target, { ability: plan.ability });
  }
  await endActivation();
}

// ---------------------------------------------------------- player intent
function canAct() {
  return state.phase === 'play' && !state.busy
    && state.active?.team === 'hero' && !state.actionDone;
}

function openForecast(defender) {
  const u = state.active;
  state.forecastTarget = defender;
  state.selected = u; // card stays on the acting hero; forecast names the foe
  const f = forecast(state.grid, state.units, u, defender);
  ui.showForecast(state, u, defender, f, () => confirmAttack());
  refreshUi();
}

async function confirmAttack() {
  const u = state.active, target = state.forecastTarget;
  if (!canAct() || !target?.alive) return;
  if (!canHitFrom(state.grid, u, u.x, u.y, target)) {
    addLog(`⚠ ${target.name} is out of ${u.name}’s range — move closer first.`);
    return;
  }
  await executeAttack(u, target);
  await endActivation();
}

async function useAbility() {
  if (!canAct()) return;
  const u = state.active;
  const ab = abilityOf(u);
  if (!abilityReady(u)) { addLog(`⏳ ${ab.name} is ready in ${u.cooldown} turn(s).`); return; }
  ensureAudio();
  if (ab.target === 'self') {
    const res = applySupportAbility(state.units, u);
    addLog(res.log);
    res.floaters.forEach((f) => {
      addFloater(state, f.unit, f.text, f.kind);
      spawnParticles(state, f.unit.x, f.unit.y, f.kind === 'shield' ? 'shield' : 'ember', 12);
    });
    if (u.ability === 'shieldwall' || u.ability === 'rally') sfx.shield(); else sfx.dash();
    state.undoStack = null; // committing to a skill locks the move in
    refreshOverlays(); refreshUi();
    return;
  }
  state.mode = state.mode === 'ability' ? 'move' : 'ability';
  state.forecastTarget = null;
  ui.hideForecast();
  if (state.mode === 'ability') {
    addLog(`${ab.icon} <b>${ab.name}</b>: ${ab.desc}. Click a highlighted target (Esc cancels).`);
    updateAbilityPreview(state.cursor.x, state.cursor.y);
  } else state.aoeTiles = [];
  refreshOverlays(); refreshUi();
}

function updateAbilityPreview(x, y) {
  const u = state.active;
  const ab = abilityOf(u);
  if (ab.target === 'tile') {
    state.abilityTarget = { x, y };
    state.aoeTiles = shapeTiles(ab.shape, x, y);
  } else if (ab.target === 'ally') {
    state.aoeTiles = state.units
      .filter((a) => a.alive && a.team === 'hero' && manhattan(u, a) <= ab.range[1])
      .map((a) => ({ x: a.x, y: a.y }));
  }
}

async function abilityClick(x, y) {
  const u = state.active;
  const ab = abilityOf(u);
  if (ab.target === 'tile') {
    const d = Math.abs(x - u.x) + Math.abs(y - u.y);
    const bonus = tileAt(state.grid, u.x, u.y)?.range || 0;
    if (d < ab.range[0] || d > ab.range[1] + bonus) {
      addLog(`⚠ ${ab.name} range is ${ab.range[0]}–${ab.range[1] + bonus} — pick a closer tile.`);
      return;
    }
    state.undoStack = null;
    await executeAreaAbility(u, x, y);
    await endActivation();
  } else if (ab.target === 'ally') {
    const target = unitAt(state.units, x, y);
    if (!target || target.team !== 'hero' || manhattan(u, target) > ab.range[1]) {
      addLog(`⚠ ${ab.name}: click a wounded ally within ${ab.range[1]} tiles.`);
      return;
    }
    if (target.hp >= target.maxHp) { addLog(`⚠ ${target.name} is already at full HP.`); return; }
    state.mode = 'move'; state.aoeTiles = [];
    const res = applyHeal(u, target);
    addLog(res.log);
    res.floaters.forEach((f) => addFloater(state, f.unit, f.text, f.kind));
    spawnParticles(state, target.x, target.y, 'heal', 22);
    sfx.heal();
    state.actionDone = true;
    refreshOverlays(); refreshUi();
    await sleep(550);
    await endActivation();
  }
}

async function onTile(x, y) {
  ensureAudio();
  state.cursor = { x, y };
  if (state.phase !== 'play' || state.busy) return;
  const clicked = unitAt(state.units, x, y);
  if (!canAct()) {
    if (clicked) { state.selected = clicked; sfx.select(); refreshUi(); }
    return;
  }
  const u = state.active;
  if (state.mode === 'ability') { await abilityClick(x, y); return; }

  // Clicking a foe in range opens the forecast; clicking again strikes.
  if (clicked && clicked.team === 'foe') {
    if (state.forecastTarget === clicked) { await confirmAttack(); return; }
    if (canHitFrom(state.grid, u, u.x, u.y, clicked)) { openForecast(clicked); sfx.select(); }
    else {
      state.selected = clicked;
      addLog(`🎯 <b>${clicked.name}</b> — ${clicked.hp}/${clicked.maxHp} HP. Move into the red tiles to strike.`);
      refreshUi();
    }
    return;
  }
  if (clicked && clicked.team === 'hero' && clicked !== u) {
    state.selected = clicked; sfx.select(); refreshUi();
    return;
  }
  const node = state.moveTiles.get(tileKey(x, y));
  if (node && (x !== u.x || y !== u.y)) {
    state.selected = u;
    state.forecastTarget = null; ui.hideForecast();
    await moveActiveTo(node);
    return;
  }
  state.selected = u;
  refreshUi();
}

function onHover(x, y) {
  state.hoverTile = { x, y };
  state.cursor = { x, y };
  if (!canAct()) { state.hoverPath = null; return; }
  const u = state.active;
  if (state.mode === 'ability') { updateAbilityPreview(x, y); return; }
  const node = state.moveTiles.get(tileKey(x, y));
  state.hoverPath = node && (x !== u.x || y !== u.y) ? pathTo(node) : null;
  const hovered = unitAt(state.units, x, y);
  if (hovered && hovered.team === 'foe' && canHitFrom(state.grid, u, u.x, u.y, hovered)) {
    if (state.forecastTarget !== hovered) openForecast(hovered);
  }
}

const actionHandlers = {
  attack() {
    if (!canAct()) return;
    ensureAudio(); sfx.select();
    state.mode = 'attack';
    addLog(`⚔ <b>${state.active.name}</b>: click a foe in the red tiles — forecast first, then Strike.`);
    refreshOverlays(); refreshUi();
  },
  ability() { useAbility(); },
  undo() {
    if (!canAct() || !state.undoStack) return;
    const u = state.active;
    u.x = state.undoStack.x; u.y = state.undoStack.y;
    u.px = u.x; u.py = u.y;
    u.moveLeft = state.undoStack.moveLeft;
    state.undoStack = null;
    state.forecastTarget = null; ui.hideForecast();
    sfx.select();
    addLog(`↩ <b>${u.name}</b> takes the move back.`);
    refreshOverlays(); refreshUi();
  },
  async wait() {
    if (!canAct()) return;
    ensureAudio();
    addLog(`💤 <b>${state.active.name}</b> waits, watching the field.`);
    await endActivation();
  },
  async end() {
    if (!canAct()) return;
    ensureAudio();
    addLog(`⏭ <b>${state.active.name}</b> ends their activation.`);
    await endActivation();
  },
};

// ------------------------------------------------------------------ input
bindInput(canvas, {
  onTile,
  onHover,
  onHoverLeave() { state.hoverPath = null; },
  onCursor(dx, dy) {
    state.cursor = {
      x: Math.max(0, Math.min(13, state.cursor.x + dx)),
      y: Math.max(0, Math.min(9, state.cursor.y + dy)),
    };
    onHover(state.cursor.x, state.cursor.y);
  },
  onConfirm() {
    if (state.phase === 'title') { startCampaign(); return; }
    if (state.forecastTarget) { confirmAttack(); return; }
    onTile(state.cursor.x, state.cursor.y);
  },
  onCycle(dir) {
    const heroes = state.units.filter((u) => u.alive && u.team === 'hero');
    if (!heroes.length) return;
    const i = heroes.indexOf(state.selected);
    state.selected = heroes[(i + dir + heroes.length) % heroes.length];
    state.cursor = { x: state.selected.x, y: state.selected.y };
    sfx.select(); refreshUi();
  },
  onCancel() {
    state.mode = 'move';
    state.aoeTiles = [];
    state.forecastTarget = null;
    ui.hideForecast();
    if (state.active) state.selected = state.active;
    refreshOverlays(); refreshUi();
  },
  onEndTurn() { actionHandlers.end(); },
  onMute() { ensureAudio(); ui.setSoundLabel(toggleMute()); },
  onAbilityKey() { useAbility(); },
  onUndo() { actionHandlers.undo(); },
});

document.getElementById('btn-sound').onclick = () => {
  ensureAudio(); ui.setSoundLabel(toggleMute());
};
document.getElementById('btn-start').onclick = () => startCampaign();

function startCampaign() {
  ensureAudio();
  ui.showTitle(false);
  state.phase = 'play';
  ui.showBanner(state.map.name.toUpperCase(), state.map.objective);
  sfx.victory();
  beginActivation(state.active);
}

// ------------------------------------------------------------- shot staging
// Deterministic rich scenes built from the real state/render code.
function place(unit, x, y, hp = null) {
  unit.x = x; unit.y = y; unit.px = x; unit.py = y;
  if (hp !== null) unit.hp = hp;
  return unit;
}
const byCls = (cls) => state.units.find((u) => u.cls === cls);
const foesOf = (cls) => state.units.filter((u) => u.cls === cls);
function kill(u) { u.alive = false; u.hp = 0; u.acted = true; }
function setActive(u, turn) {
  state.turn = turn;
  state.phase = 'play';
  state.active = u;
  state.selected = u;
  state.cursor = { x: u.x, y: u.y };
  u.moveLeft = u.mov;
  for (const other of state.units) {
    if (other !== u && other.spd > u.spd) other.acted = true;
  }
  refreshOverlays();
  refreshUi();
}

function stageShot(n) {
  if (n === 1) {
    loadMap(0);
    place(byCls('knight'), 8, 4, 34).statuses.shield = 2;
    place(byCls('archer'), 7, 4, 24);
    place(byCls('lancer'), 6, 4, 29);
    place(byCls('rogue'), 7, 5, 27);
    place(byCls('mage'), 5, 5, 24);
    place(byCls('cleric'), 5, 4, 30);
    const [brute] = foesOf('brute'); place(brute, 10, 4, 21);
    const [sk1, sk2, sk3] = foesOf('skirmisher');
    place(sk1, 10, 3, 14).statuses.poison = 2;
    place(sk2, 9, 6, 26); kill(sk3);
    place(byCls('hexer'), 11, 4, 23);
    const [bow1, bow2] = foesOf('ashbow');
    place(bow1, 12, 2, 24); kill(bow2);
    place(foesOf('brute')[1], 12, 5, 33);
    state.stats.damage = 96;
    setActive(byCls('archer'), 3);
    state.hoverPath = [{ x: 7, y: 4 }, { x: 7, y: 3 }, { x: 6, y: 3 }];
    state.log = [
      '🐎 <b>Cassian</b> charges the bridge — <b>Brute I</b> knocked back!',
      '🗡 <b>Fenn</b> backstabs <b>Skirmisher I</b> — <span class="bad">CRIT 13</span> ☠ poisoned',
      '🛡 <b>Ser Branna</b> raises a <b>Shield Wall</b> on the bridge.',
      '🏹 <b>Ashbow I</b> misses <b>Wren</b> — forest cover.',
      '▶ <b>Wren</b> (Archer) — check the forecast, then Strike!',
    ];
    openForecast(brute);
    addFloater(state, brute, '-11', 'dmg');
    addFloater(state, sk1, '☠ -3', 'poison');
    refreshUi();
  } else if (n === 2) {
    loadMap(1);
    place(byCls('mage'), 6, 5, 17);
    place(byCls('knight'), 7, 4, 30).statuses.shield = 2;
    place(byCls('rogue'), 7, 6, 22);
    place(byCls('archer'), 5, 3, 28);
    place(byCls('cleric'), 5, 6, 26);
    place(byCls('lancer'), 6, 7, 34);
    const [b1, b2] = foesOf('brute');
    place(b1, 9, 4, 26); place(b2, 10, 6, 31);
    const [h1, h2] = foesOf('hexer');
    place(h1, 10, 4, 15).statuses.burn = 2;
    place(h2, 11, 7, 23);
    const [s1, s2, s3] = foesOf('skirmisher');
    place(s1, 8, 3, 18).statuses.burn = 1;
    place(s2, 9, 7, 26); kill(s3);
    const [bow1, bow2] = foesOf('ashbow');
    place(bow1, 12, 3, 24); place(bow2, 12, 6, 19);
    state.stats.damage = 121;
    setActive(byCls('mage'), 4);
    state.mode = 'ability';
    state.abilityTarget = { x: 9, y: 5 };
    state.aoeTiles = shapeTiles('blast', 9, 5);
    state.forecastTarget = b1;
    state.log = [
      '🔥 <b>Pyra</b>’s last Fireball set <b>Hexer I</b> burning.',
      '🪓 <b>Brute I</b> slams <b>Ser Branna</b> for 5 — shield absorbs the rest.',
      '✚ <b>Sister Alba</b> heals <b>Pyra</b> for <span class="good">9 HP</span>.',
      '☠ <b>Hexer I</b> hexes <b>Fenn</b> — +2 damage taken.',
      '🔥 <b>Fireball</b>: three Ashen in the blast — click to detonate!',
    ];
    spawnParticles(state, 9, 5, 'fire', 30);
    spawnParticles(state, 10, 4, 'fire', 16);
    addFloater(state, byCls('mage'), '🔥 FIREBALL', 'burn');
    refreshOverlays(); refreshUi();
    // Ability mode hides range paint; keep AoE visible.
    state.aoeTiles = shapeTiles('blast', 9, 5);
  } else if (n === 3) {
    loadMap(2);
    place(byCls('knight'), 6, 6, 26).statuses.shield = 2;
    place(byCls('lancer'), 5, 7, 21).statuses.shield = 1;
    place(byCls('rogue'), 8, 7, 15).statuses.poison = 2;
    place(byCls('archer'), 4, 8, 19);
    place(byCls('mage'), 6, 8, 13);
    place(byCls('cleric'), 7, 8, 24);
    const boss = byCls('warchief'); place(boss, 5, 3, 41);
    const [b1, b2, b3] = foesOf('brute');
    place(b1, 7, 6, 18).statuses.burn = 2;
    place(b2, 8, 3, 27); kill(b3);
    const [h1, h2] = foesOf('hexer');
    place(h1, 4, 1, 23); kill(h2);
    const [bow1, bow2] = foesOf('ashbow');
    place(bow1, 11, 3, 24); kill(bow2);
    const [s1, s2] = foesOf('skirmisher');
    place(s1, 10, 5, 20); kill(s2);
    state.stats.damage = 264;
    setActive(byCls('knight'), 6);
    state.log = [
      '👑 <b>WARCHIEF GORATH</b> <b>RALLIES</b> the Ashen host — shielded and healed!',
      '🔥 <b>Pyra</b>’s Fireball catches <b>Brute I</b> — burning.',
      '☠ <b>Fenn</b> is poisoned — Sister Alba, he needs you.',
      '🏹 <b>Wren</b> crits <b>Gorath</b> for <span class="bad">14</span> from the stone steps!',
      '▶ <b>Ser Branna</b> (Knight) — hold the line, then strike!',
    ];
    openForecast(b1);
    addFloater(state, boss, '-14 CRIT!', 'crit');
    addFloater(state, byCls('rogue'), '☠ -3', 'poison');
    spawnParticles(state, 5, 3, 'fire', 18);
    refreshUi();
  } else if (n === 4) {
    loadMap(1);
    place(byCls('knight'), 8, 5, 31);
    place(byCls('lancer'), 9, 6, 28);
    place(byCls('rogue'), 10, 4, 24);
    place(byCls('archer'), 6, 4, 28);
    place(byCls('mage'), 7, 6, 20);
    place(byCls('cleric'), 6, 6, 30);
    for (const f of state.units.filter((u) => u.team === 'foe')) kill(f);
    state.stats.damage = 187;
    setActive(byCls('knight'), 5);
    state.phase = 'end';
    state.moveTiles = new Map(); state.threat = [];
    state.log = [
      '🔥 <b>Pyra</b>’s Fireball fells the last <b>Hexer</b>!',
      '🏹 <b>Wren</b> drops <b>Ashbow II</b> — forest cover was not enough.',
      '🛡 <b>Ser Branna</b> holds the hollow gate. No hero fell.',
      '🏆 <b>The Ashen Hollow is yours!</b>',
    ];
    spawnParticles(state, 8, 5, 'heal', 26);
    spawnParticles(state, 10, 4, 'fire', 20);
    addFloater(state, byCls('knight'), '🏆 VICTORY', 'buff');
    refreshUi();
    ui.showEnd({
      victory: true, stars: 3, title: 'VICTORY!',
      text: '<b>The Ashen Hollow</b> is yours. The Ashen host breaks and flees — '
        + 'next: <b>Throne of Cinders</b>, where Warchief Gorath waits. Heroes rest and heal fully.',
      stats: [['Turns', 5], ['Heroes lost', 0], ['Damage dealt', 187]],
      buttonLabel: 'Next map: Throne of Cinders ▶',
      onButton: () => {},
    });
  }
}

// ------------------------------------------------------------------- loop
function frame() {
  for (const p of state.particles) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.03; p.life -= p.decay;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) f.life -= 0.011;
  state.floaters = state.floaters.filter((f) => f.life > 0);
  for (const u of state.units) if (u.flash > 0) u.flash = Math.max(0, u.flash - 0.06);
  draw(ctx, state);
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------- boot
if (shot) {
  stageShot(Math.max(1, Math.min(4, Number(shot) || 1)));
} else {
  loadMap(0);
  state.phase = 'title';
  ui.showTitle(true);
  refreshUi();
}
ui.setSoundLabel(isMuted());
requestAnimationFrame(frame);
