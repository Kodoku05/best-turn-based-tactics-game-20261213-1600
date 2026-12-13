// ui.js — DOM side of the HUD: header stats, initiative chips, selected-unit
// card, action buttons, combat forecast panel, battle log and overlays.
// main.js owns state and passes callbacks; this module only paints + wires.

import { abilityOf, abilityReady } from './abilities.js';
import { statusList, hpFrac } from './units.js';
import { tileAt, describeTile } from './terrain.js';

const $ = (id) => document.getElementById(id);

export function updateHeader(state) {
  $('h-map').textContent = `${state.mapIndex + 1} · ${state.map.name}`;
  $('h-turn').textContent = state.turn;
  const foesLeft = state.units.filter((u) => u.alive && u.team === 'foe').length;
  const foesTotal = state.foesTotal;
  $('h-foes').textContent = `${foesLeft} / ${foesTotal}`;
  $('objective').innerHTML =
    `🎯 ${state.map.objective} — <b>${foesTotal - foesLeft}/${foesTotal} defeated</b>`;
}

export function updateTurnBar(state) {
  const wrap = $('chips');
  wrap.innerHTML = '';
  const order = state.order.filter((u) => u.alive);
  const start = Math.max(0, order.indexOf(state.active));
  const shown = [...order.slice(start), ...order.slice(0, start)].slice(0, 11);
  for (const u of shown) {
    const chip = document.createElement('div');
    chip.className = 'chip' + (u.team === 'foe' ? ' foe' : '')
      + (u === state.active ? ' active' : '') + (u.acted && u !== state.active ? ' done' : '');
    chip.title = `${u.name} — ${u.title} · HP ${u.hp}/${u.maxHp} · SPD ${u.spd}`;
    chip.innerHTML = `
      <div class="face" style="background:linear-gradient(180deg,${u.color},${u.dark})">${u.letter}</div>
      <div><div class="nm">${shortName(u)}</div>
      <div class="hp">${u.icon} ${u.hp}/${u.maxHp} HP</div></div>
      <div class="bar" style="width:${Math.round(hpFrac(u) * 100)}%"></div>`;
    wrap.appendChild(chip);
  }
}

function shortName(u) {
  return u.name.replace('WARCHIEF ', '').replace('Ser ', '').replace('Sister ', '');
}

export function updateUnitCard(state) {
  const u = state.selected || state.active;
  if (!u) return;
  const face = $('unitface');
  face.textContent = u.letter;
  face.style.background = `linear-gradient(180deg,${u.color},${u.dark})`;
  $('unitname').textContent = `${u.icon} ${u.name}`;
  const tile = tileAt(state.grid, u.x, u.y);
  $('unitclass').textContent =
    `${u.title}${u.team === 'foe' ? ' · Ashen host' : ''} · on ${tile.name}`;
  const bar = $('unithpbar');
  bar.className = 'hpbar' + (u.team === 'foe' ? ' foe' : '');
  bar.querySelector('i').style.width = `${Math.round(hpFrac(u) * 100)}%`;
  bar.querySelector('span').textContent = `HP ${u.hp} / ${u.maxHp}`;
  const ab = abilityOf(u);
  $('unitstats').innerHTML = [
    ['ATK', u.atk], ['DEF', u.def], ['MOV', u.moveLeft],
    ['RNG', u.rng[0] === u.rng[1] ? u.rng[0] : `${u.rng[0]}–${u.rng[1]}`],
    ['SPD', u.spd], ['HIT', `${u.hit}%`],
  ].map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('');
  const statuses = statusList(u);
  $('unitstatus').innerHTML =
    `<span title="${ab.desc}">${ab.icon} <b>${ab.name}</b>${u.cooldown > 0 ? ` (ready in ${u.cooldown})` : ' — ready'}</span>`
    + (statuses.length ? `<br>${statuses.join(' · ')}` : '')
    + `<br><span style="color:#c9a876;font-size:11.5px">${describeTile(tile)}${u.blurb ? ' · ' + u.blurb : ''}</span>`;
}

// Action buttons for the active hero. `handlers` = {attack, ability, undo, wait, end}.
export function updateActions(state, handlers) {
  const wrap = $('actions');
  wrap.innerHTML = '';
  const u = state.active;
  const mine = u && u.team === 'hero' && state.phase === 'play' && !state.busy;
  const ab = u ? abilityOf(u) : null;
  const mk = (label, fn, { disabled = false, sel = false, wide = false, primary = false, title = '' } = {}) => {
    const b = document.createElement('button');
    b.innerHTML = label;
    b.disabled = disabled;
    b.title = title;
    if (sel) b.className = 'sel';
    if (wide) b.classList.add('wide');
    if (primary) b.classList.add('primary');
    b.onclick = fn;
    wrap.appendChild(b);
    return b;
  };
  if (!mine) {
    mk(u && u.team === 'foe' ? `⏳ ${shortName(u)} is acting…` : '⏳ Enemy turn…',
      () => {}, { disabled: true, wide: true });
    mk('↩ Undo move', handlers.undo, { disabled: true });
    mk('⏭ End turn (E)', handlers.end, { disabled: true });
    return;
  }
  mk('⚔ Attack', handlers.attack, {
    sel: state.mode === 'attack', title: 'Then click a foe in the red tiles',
  });
  mk(`${ab.icon} ${ab.name}${u.cooldown > 0 ? ` (${u.cooldown})` : ''} [1]`, handlers.ability, {
    disabled: !abilityReady(u), sel: state.mode === 'ability', title: ab.desc,
  });
  mk('↩ Undo move', handlers.undo, { disabled: !state.undoStack });
  mk('💤 Wait', handlers.wait, { title: 'End this unit’s activation in place' });
  mk('⏭ End turn (E)', handlers.end, { wide: true, primary: true });
}

export function showForecast(state, attacker, defender, f, onConfirm) {
  const el = $('forecast');
  el.className = 'card show';
  const counter = f.counter
    ? `<tr><td>↩ Counterattack</td><td>${f.counter.dmg} dmg · ${f.counter.hit}% hit</td></tr>`
    : `<tr><td>↩ Counterattack</td><td>none — out of range</td></tr>`;
  el.innerHTML = `
    <h3>⚔ Combat forecast</h3>
    <div class="vs"><span>${attacker.icon} ${shortName(attacker)}</span><span>➜</span>
      <span>${defender.icon} ${shortName(defender)} <small style="color:#ffab9e">${defender.hp} HP</small></span></div>
    <table>
      <tr><td>Damage</td><td class="${f.lethal ? 'kill' : ''}">${f.dmg}${f.lethal ? ' — LETHAL ☠' : ''}</td></tr>
      <tr><td>Hit chance</td><td>${f.hit}%</td></tr>
      <tr><td>Crit chance (×1.6)</td><td>${f.crit}%</td></tr>
      ${counter}
    </table>
    ${f.notes.length ? `<div style="font-size:11.5px;color:#ffd9a0;margin-top:5px">${f.notes.join(' · ')}</div>` : ''}
    <button class="primary" id="btn-confirm-attack">⚔ Strike! (Enter)</button>`;
  $('btn-confirm-attack').onclick = onConfirm;
}

export function hideForecast() {
  const el = $('forecast');
  el.className = 'card';
  el.innerHTML = '';
}

export function updateLog(state) {
  $('loglist').innerHTML = state.log.slice(-6)
    .map((line) => `<li>${line}</li>`).join('');
}

export function showBanner(text, sub = '') {
  const b = $('banner');
  b.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`;
  b.style.opacity = '1';
  clearTimeout(showBanner._t);
  showBanner._t = setTimeout(() => { b.style.opacity = '0'; }, 1500);
}

export function showTitle(show) {
  $('ov-title').classList.toggle('show', show);
}

export function showEnd({ victory, title, text, stats, buttonLabel, onButton, stars }) {
  $('end-icon').textContent = victory ? '🏆' : '💀';
  $('end-stars').textContent = victory ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '';
  $('end-title').textContent = title;
  $('end-text').innerHTML = text;
  $('end-stats').innerHTML = stats
    .map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('');
  const btn = $('btn-next');
  btn.textContent = buttonLabel;
  btn.onclick = onButton;
  $('ov-end').classList.add('show');
}

export function hideEnd() { $('ov-end').classList.remove('show'); }

export function setSoundLabel(muted) {
  $('btn-sound').textContent = muted ? '🔇 Muted' : '🔊 Sound';
}
