// render.js — all canvas painting: terrain tiles, range overlays that never
// hide the board, code-drawn unit sprites per class, particles and floaters.
// Pure presentation: reads state, never mutates game logic (except timers).

import { COLS, ROWS, TILE } from './config.js';
import { tileHash } from './terrain.js';
import { hpFrac } from './units.js';

const T = TILE;
let time = 0;

export function draw(ctx, state) {
  time += 1 / 60;
  ctx.clearRect(0, 0, COLS * T, ROWS * T);
  drawTerrain(ctx, state);
  drawOverlays(ctx, state);
  drawPathPreview(ctx, state);
  // Units sorted by row so southern sprites overlap northern ones naturally.
  const sorted = [...state.units].filter((u) => u.alive)
    .sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(ctx, state, u);
  drawParticles(ctx, state);
  drawFloaters(ctx, state);
  drawCursor(ctx, state);
  // Soft vignette for depth.
  const v = ctx.createRadialGradient(COLS * T / 2, ROWS * T / 2, 320, COLS * T / 2, ROWS * T / 2, 760);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(10,5,2,0.34)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, COLS * T, ROWS * T);
}

// ---------------------------------------------------------------- terrain
function drawTerrain(ctx, state) {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const tile = state.grid[y][x];
      const px = x * T, py = y * T;
      const h = tileHash(x, y);
      switch (tile.id) {
        case 'grass': paintGrass(ctx, px, py, h, x, y); break;
        case 'forest': paintGrass(ctx, px, py, h, x, y, true); paintForest(ctx, px, py, x, y); break;
        case 'hill': paintGrass(ctx, px, py, h, x, y); paintHill(ctx, px, py, x, y); break;
        case 'water': paintWater(ctx, px, py, x, y); break;
        case 'wall': paintGrass(ctx, px, py, h, x, y, true); paintWall(ctx, px, py, x, y); break;
        case 'road': paintRoad(ctx, px, py, x, y, state); break;
        case 'bridge': paintWater(ctx, px, py, x, y); paintBridge(ctx, px, py); break;
        case 'stone': paintStone(ctx, px, py, x, y); break;
        case 'lava': paintLava(ctx, px, py, x, y); break;
      }
      ctx.strokeStyle = 'rgba(20,14,6,0.20)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
    }
  }
}

function paintGrass(ctx, px, py, h, x, y, dark = false) {
  const g = ctx.createLinearGradient(px, py, px, py + T);
  if (dark) { g.addColorStop(0, '#3d5a2c'); g.addColorStop(1, '#2e4720'); }
  else {
    g.addColorStop(0, h > 0.5 ? '#5d7f38' : '#557636');
    g.addColorStop(1, h > 0.5 ? '#4a6a2e' : '#42602a');
  }
  ctx.fillStyle = g; ctx.fillRect(px, py, T, T);
  // Sun-dappled patches + grass blades + the odd wildflower.
  ctx.fillStyle = 'rgba(255,240,170,0.07)';
  ctx.beginPath();
  ctx.ellipse(px + 12 + h * 38, py + 14 + tileHash(x, y, 3) * 34, 20, 9, h * 3, 0, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,52,18,0.55)'; ctx.lineWidth = 1.4;
  for (let i = 0; i < 7; i++) {
    const bx = px + 5 + tileHash(x, y, 10 + i) * (T - 10);
    const by = py + 8 + tileHash(x, y, 30 + i) * (T - 12);
    ctx.beginPath(); ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + 2, by - 5, bx + (tileHash(x, y, i) - 0.5) * 7, by - 8);
    ctx.stroke();
  }
  if (h > 0.86) {
    ctx.fillStyle = '#ffd166';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(px + 10 + tileHash(x, y, 50 + i) * 42, py + 12 + tileHash(x, y, 60 + i) * 38, 2.2, 0, 7);
      ctx.fill();
    }
  }
}

function paintForest(ctx, px, py, x, y) {
  const trees = [[18, 40, 1], [42, 34, 1.15], [30, 52, 0.9]];
  for (let i = 0; i < trees.length; i++) {
    const [ox, oy, s] = trees[i];
    const jx = (tileHash(x, y, 70 + i) - 0.5) * 6;
    drawPine(ctx, px + ox + jx, py + oy, s);
  }
}

function drawPine(ctx, cx, baseY, s) {
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(cx + 3, baseY + 2, 13 * s, 4.5 * s, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#5a3a1e';
  ctx.fillRect(cx - 2.4 * s, baseY - 9 * s, 4.8 * s, 10 * s);
  const layers = [[17, 0], [13.5, -13], [9.5, -25]];
  layers.forEach(([w, dy], i) => {
    const grad = ctx.createLinearGradient(cx - w * s, 0, cx + w * s, 0);
    grad.addColorStop(0, i % 2 ? '#2c5a2e' : '#356b36');
    grad.addColorStop(0.55, '#46854a');
    grad.addColorStop(1, '#22491f');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx - w * s, baseY - 6 * s + dy * s);
    ctx.lineTo(cx, baseY - 26 * s + dy * s);
    ctx.lineTo(cx + w * s, baseY - 6 * s + dy * s);
    ctx.closePath(); ctx.fill();
  });
  ctx.fillStyle = 'rgba(255,225,150,0.5)';
  ctx.beginPath(); ctx.arc(cx, baseY - 50 * s, 2 * s, 0, 7); ctx.fill();
}

function paintHill(ctx, px, py, x, y) {
  const cx = px + T / 2, cy = py + T / 2 + 6;
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath(); ctx.ellipse(cx + 3, cy + 13, 27, 9, 0, 0, 7); ctx.fill();
  const g = ctx.createLinearGradient(px, py, px, py + T);
  g.addColorStop(0, '#8a9a4e'); g.addColorStop(0.55, '#71823c'); g.addColorStop(1, '#55652c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(px + 3, py + T - 6);
  ctx.quadraticCurveTo(cx - 14, py + 6, cx, py + 8);
  ctx.quadraticCurveTo(cx + 16, py + 8, px + T - 3, py + T - 6);
  ctx.closePath(); ctx.fill();
  // Rocky crown + contour lines read as "high ground" at a glance.
  ctx.fillStyle = '#9a8f7a';
  ctx.beginPath();
  ctx.moveTo(cx - 11, py + 20); ctx.lineTo(cx - 3, py + 10); ctx.lineTo(cx + 5, py + 13);
  ctx.lineTo(cx + 12, py + 21); ctx.lineTo(cx + 3, py + 25); ctx.lineTo(cx - 6, py + 24);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.moveTo(cx - 3, py + 10); ctx.lineTo(cx + 5, py + 13); ctx.lineTo(cx, py + 18); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(40,52,20,0.4)'; ctx.lineWidth = 1.6;
  for (const r of [15, 22]) {
    ctx.beginPath(); ctx.ellipse(cx, cy + 8, r + 6, r * 0.42, 0, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
  }
  if (tileHash(x, y, 9) > 0.5) { // a lone sapling
    ctx.strokeStyle = '#4a3418'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(px + 48, py + 44); ctx.lineTo(px + 48, py + 32); ctx.stroke();
    ctx.fillStyle = '#3f7a3a';
    ctx.beginPath(); ctx.arc(px + 48, py + 27, 8, 0, 7); ctx.fill();
  }
}

function paintWater(ctx, px, py, x, y) {
  const g = ctx.createLinearGradient(px, py, px + T, py + T);
  g.addColorStop(0, '#2e6b8f'); g.addColorStop(0.5, '#35799f'); g.addColorStop(1, '#265a7c');
  ctx.fillStyle = g; ctx.fillRect(px, py, T, T);
  ctx.strokeStyle = 'rgba(210,240,255,0.55)'; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const wy = py + 13 + i * 18 + Math.sin(time * 1.6 + x * 1.3 + y + i * 2) * 2.2;
    const wx = px + 7 + tileHash(x, y, 80 + i) * 16;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.quadraticCurveTo(wx + 9, wy - 4, wx + 18, wy);
    ctx.quadraticCurveTo(wx + 27, wy + 4, wx + 36, wy);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.beginPath();
  ctx.ellipse(px + 16 + tileHash(x, y, 4) * 30, py + 12 + tileHash(x, y, 5) * 36, 9, 3, -0.4, 0, 7);
  ctx.fill();
}

function paintWall(ctx, px, py, x, y) {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(px + 5, py + 12, T - 6, T - 8);
  const g = ctx.createLinearGradient(px, py, px, py + T);
  g.addColorStop(0, '#8d8578'); g.addColorStop(0.25, '#7a7264'); g.addColorStop(1, '#57503f');
  ctx.fillStyle = g; ctx.fillRect(px + 3, py + 5, T - 6, T - 9);
  ctx.fillStyle = '#a39a89'; ctx.fillRect(px + 3, py + 5, T - 6, 8);      // cap stones
  ctx.strokeStyle = 'rgba(30,26,18,0.65)'; ctx.lineWidth = 1.4;
  for (let r = 0; r < 3; r++) {
    const ry = py + 20 + r * 13;
    ctx.beginPath(); ctx.moveTo(px + 3, ry); ctx.lineTo(px + T - 3, ry); ctx.stroke();
    for (let c = 0; c < 3; c++) {
      const cx = px + 16 + c * 16 + (r % 2) * 8;
      ctx.beginPath(); ctx.moveTo(cx, ry); ctx.lineTo(cx, ry + 13); ctx.stroke();
    }
  }
  // Cracks + moss: ruined, not pristine.
  ctx.strokeStyle = 'rgba(25,22,15,0.7)'; ctx.lineWidth = 1.2;
  const cx0 = px + 14 + tileHash(x, y, 6) * 30;
  ctx.beginPath(); ctx.moveTo(cx0, py + 14); ctx.lineTo(cx0 - 4, py + 28); ctx.lineTo(cx0 + 3, py + 42); ctx.stroke();
  ctx.fillStyle = 'rgba(90,130,60,0.75)';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(px + 8 + tileHash(x, y, 90 + i) * 46, py + 8 + tileHash(x, y, 95 + i) * 8, 3.4, 0, 7);
    ctx.fill();
  }
}

function paintRoad(ctx, px, py, x, y, state) {
  paintGrass(ctx, px, py, tileHash(x, y), x, y);
  const horiz = state.grid[y][Math.min(COLS - 1, x + 1)]?.id === 'road'
    || state.grid[y][Math.max(0, x - 1)]?.id === 'road'
    || state.grid[y][Math.min(COLS - 1, x + 1)]?.id === 'bridge';
  ctx.fillStyle = '#a8895c';
  if (horiz) ctx.fillRect(px, py + 12, T, T - 24); else ctx.fillRect(px + 12, py, T - 24, T);
  ctx.fillStyle = '#96754c';
  if (horiz) ctx.fillRect(px, py + 15, T, T - 30); else ctx.fillRect(px + 15, py, T - 30, T);
  // Cobbles + wheel ruts.
  for (let i = 0; i < 9; i++) {
    const sx = px + 6 + tileHash(x, y, 100 + i) * 50;
    const sy = horiz ? py + 16 + tileHash(x, y, 110 + i) * 30 : py + 6 + tileHash(x, y, 110 + i) * 50;
    ctx.fillStyle = i % 2 ? 'rgba(210,185,140,0.8)' : 'rgba(120,95,60,0.8)';
    ctx.beginPath(); ctx.ellipse(sx, sy, 4.6, 3.2, tileHash(x, y, i) * 3, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(90,68,38,0.55)'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  if (horiz) { ctx.moveTo(px, py + 22); ctx.lineTo(px + T, py + 22); ctx.moveTo(px, py + T - 22); ctx.lineTo(px + T, py + T - 22); }
  else { ctx.moveTo(px + 22, py); ctx.lineTo(px + 22, py + T); ctx.moveTo(px + T - 22, py); ctx.lineTo(px + T - 22, py + T); }
  ctx.stroke();
}

function paintBridge(ctx, px, py) {
  ctx.fillStyle = '#7a5326'; ctx.fillRect(px, py + 9, T, T - 18);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#96682f' : '#855a28';
    ctx.fillRect(px + i * (T / 6) + 1, py + 11, T / 6 - 2, T - 22);
  }
  ctx.fillStyle = '#5f3f1a';
  ctx.fillRect(px, py + 7, T, 5); ctx.fillRect(px, py + T - 12, T, 5);
  ctx.fillStyle = '#3f2a10';
  for (const ox of [4, T - 9]) { ctx.fillRect(px + ox, py + 3, 5, 12); ctx.fillRect(px + ox, py + T - 15, 5, 12); }
}

function paintStone(ctx, px, py, x, y) {
  const h = tileHash(x, y);
  ctx.fillStyle = h > 0.5 ? '#6e6257' : '#655a4f';
  ctx.fillRect(px, py, T, T);
  ctx.strokeStyle = 'rgba(28,22,16,0.55)'; ctx.lineWidth = 1.6;
  ctx.strokeRect(px + 3.5, py + 3.5, T - 7, T - 7);
  ctx.beginPath();
  ctx.moveTo(px + T / 2, py + 3); ctx.lineTo(px + T / 2, py + T - 3);
  ctx.moveTo(px + 3, py + T / 2); ctx.lineTo(px + T - 3, py + T / 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,190,120,0.10)';
  ctx.beginPath(); ctx.ellipse(px + 16 + h * 30, py + 16 + tileHash(x, y, 7) * 28, 15, 7, h * 2, 0, 7); ctx.fill();
  if (h > 0.78) { // ember cracks in the throne-room floor
    ctx.strokeStyle = 'rgba(255,120,40,0.85)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px + 10, py + 46); ctx.lineTo(px + 24, py + 34); ctx.lineTo(px + 38, py + 40); ctx.lineTo(px + 50, py + 28);
    ctx.stroke();
  }
}

function paintLava(ctx, px, py, x, y) {
  const g = ctx.createRadialGradient(px + T / 2, py + T / 2, 6, px + T / 2, py + T / 2, T * 0.75);
  g.addColorStop(0, '#ffb03a'); g.addColorStop(0.45, '#f26a1b'); g.addColorStop(1, '#a82e08');
  ctx.fillStyle = g; ctx.fillRect(px, py, T, T);
  // Cooling crust plates drifting on the surface.
  for (let i = 0; i < 4; i++) {
    const cx = px + 10 + tileHash(x, y, 120 + i) * 42;
    const cy = py + 10 + tileHash(x, y, 130 + i) * 42 + Math.sin(time * 0.9 + i * 2 + x) * 1.6;
    ctx.fillStyle = 'rgba(60,24,12,0.88)';
    ctx.beginPath();
    ctx.moveTo(cx - 11, cy); ctx.lineTo(cx - 3, cy - 7); ctx.lineTo(cx + 9, cy - 4);
    ctx.lineTo(cx + 12, cy + 5); ctx.lineTo(cx, cy + 8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,200,90,0.9)'; ctx.lineWidth = 1.3; ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,230,160,0.95)';
  for (let i = 0; i < 3; i++) {
    const bx = px + 12 + tileHash(x, y, 140 + i) * 38;
    const by = py + 14 + tileHash(x, y, 150 + i) * 34;
    const r = 2 + Math.sin(time * 3 + i * 2.1 + x * 3 + y) * 1.1;
    ctx.beginPath(); ctx.arc(bx, by, Math.max(0.6, r), 0, 7); ctx.fill();
  }
}

// ---------------------------------------------------------------- overlays
function drawOverlays(ctx, state) {
  const pulse = 0.5 + Math.sin(time * 4) * 0.12;
  // Attack / threat tiles: soft red wash; strong corner ticks only where a
  // foe actually stands, so the board is never hidden under the overlay.
  if (state.threat?.length && state.mode !== 'ability') {
    const foeTiles = new Set(state.units
      .filter((u) => u.alive && u.team === 'foe')
      .map((u) => `${u.x},${u.y}`));
    for (const t of state.threat) {
      ctx.fillStyle = 'rgba(224,49,49,0.13)';
      ctx.fillRect(t.x * T + 2, t.y * T + 2, T - 4, T - 4);
      if (foeTiles.has(`${t.x},${t.y}`)) {
        ctx.strokeStyle = `rgba(255,84,64,${0.65 + pulse * 0.3})`;
        ctx.lineWidth = 2.6;
        cornerTicks(ctx, t.x * T + 3, t.y * T + 3, T - 6, 13);
      }
    }
  }
  // Move range: translucent blue wash + dotted centre, terrain shows through.
  if (state.moveTiles?.size) {
    for (const node of state.moveTiles.values()) {
      if (state.active && node.x === state.active.x && node.y === state.active.y) continue;
      ctx.fillStyle = 'rgba(64,140,255,0.24)';
      ctx.fillRect(node.x * T + 2, node.y * T + 2, T - 4, T - 4);
      ctx.strokeStyle = 'rgba(150,200,255,0.7)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(node.x * T + 3.5, node.y * T + 3.5, T - 7, T - 7);
      ctx.fillStyle = 'rgba(220,240,255,0.9)';
      ctx.beginPath(); ctx.arc(node.x * T + T / 2, node.y * T + T / 2, 3, 0, 7); ctx.fill();
    }
  }
  // Ability AoE preview (fireball blast / volley cross / heal targets).
  if (state.aoeTiles?.length) {
    for (const t of state.aoeTiles) {
      if (t.x < 0 || t.y < 0 || t.x >= COLS || t.y >= ROWS) continue;
      const g = ctx.createRadialGradient(t.x * T + T / 2, t.y * T + T / 2, 4, t.x * T + T / 2, t.y * T + T / 2, T / 2);
      g.addColorStop(0, 'rgba(255,190,60,0.55)');
      g.addColorStop(1, 'rgba(240,80,20,0.34)');
      ctx.fillStyle = g;
      ctx.fillRect(t.x * T + 2, t.y * T + 2, T - 4, T - 4);
      ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 2.4;
      ctx.strokeRect(t.x * T + 3, t.y * T + 3, T - 6, T - 6);
      ctx.font = '17px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('🔥', t.x * T + T / 2, t.y * T + 20);
    }
  }
  // Forecast target reticle.
  if (state.forecastTarget?.alive) {
    const u = state.forecastTarget;
    const cx = u.px * T + T / 2, cy = u.py * T + T / 2;
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, 27 + Math.sin(time * 5) * 2.5, 0, 7); ctx.stroke();
    ctx.beginPath();
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      ctx.moveTo(cx + dx * 30, cy + dy * 30);
      ctx.lineTo(cx + dx * 38, cy + dy * 38);
    }
    ctx.stroke();
  }
}

function cornerTicks(ctx, x, y, size, len) {
  ctx.beginPath();
  ctx.moveTo(x, y + len); ctx.lineTo(x, y); ctx.lineTo(x + len, y);
  ctx.moveTo(x + size - len, y); ctx.lineTo(x + size, y); ctx.lineTo(x + size, y + len);
  ctx.moveTo(x + size, y + size - len); ctx.lineTo(x + size, y + size); ctx.lineTo(x + size - len, y + size);
  ctx.moveTo(x + len, y + size); ctx.lineTo(x, y + size); ctx.lineTo(x, y + size - len);
  ctx.stroke();
}

function drawPathPreview(ctx, state) {
  if (!state.hoverPath?.length || state.hoverPath.length < 2) return;
  ctx.strokeStyle = 'rgba(255,240,190,0.95)';
  ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.setLineDash([1, 9]);
  ctx.beginPath();
  state.hoverPath.forEach((p, i) => {
    const cx = p.x * T + T / 2, cy = p.y * T + T / 2;
    if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
  });
  ctx.stroke();
  ctx.setLineDash([]);
  const end = state.hoverPath[state.hoverPath.length - 1];
  ctx.fillStyle = '#fff3c9';
  ctx.beginPath(); ctx.arc(end.x * T + T / 2, end.y * T + T / 2, 6, 0, 7); ctx.fill();
  ctx.strokeStyle = '#b4762a'; ctx.lineWidth = 2; ctx.stroke();
}

function drawCursor(ctx, state) {
  if (!state.cursor || state.shot) return;
  const { x, y } = state.cursor;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
  cornerTicks(ctx, x * T + 5, y * T + 5, T - 10, 13);
}

// ---------------------------------------------------------------- units
function drawUnit(ctx, state, u) {
  const bob = Math.sin(time * 2.4 + u.id * 1.7) * 1.6;
  let cx = u.px * T + T / 2 + u.lungeDx * u.lunge * 16;
  let cy = u.py * T + T / 2 + 4 + bob + u.lungeDy * u.lunge * 16;
  const s = u.boss ? 1.34 : 1;
  const dim = u.acted && u.team === 'hero' && state.active !== u;

  // Ground shadow + team ring.
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath(); ctx.ellipse(cx, u.py * T + T - 9, 19 * s, 6.5 * s, 0, 0, 7); ctx.fill();
  const ring = u.team === 'hero' ? '#ffd166' : '#ff5a4a';
  ctx.strokeStyle = ring; ctx.lineWidth = state.active === u ? 3.6 : 2.2;
  ctx.globalAlpha = state.active === u ? 0.75 + Math.sin(time * 5) * 0.25 : 0.8;
  ctx.beginPath(); ctx.ellipse(cx, u.py * T + T - 9, 20 * s, 7.5 * s, 0, 0, 7); ctx.stroke();
  ctx.globalAlpha = 1;
  if (state.active === u) { // bouncing marker above the active unit
    const my = cy - 46 * s + Math.sin(time * 5) * 3;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.moveTo(cx - 8, my); ctx.lineTo(cx + 8, my); ctx.lineTo(cx, my + 11); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a4a08'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  if (dim) ctx.globalAlpha = 0.55;

  drawBody(ctx, u, cx, cy, s);
  if (u.flash > 0) {
    ctx.globalAlpha = u.flash * 0.65;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(cx, cy - 8 * s, 24 * s, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = 1;

  // HP bar with numeric HP for heroes/boss.
  const bw = 46 * s, bx = cx - bw / 2, by = u.py * T + T - 17;
  ctx.fillStyle = 'rgba(10,6,3,0.82)';
  roundRect(ctx, bx - 1.5, by - 1.5, bw + 3, 9, 4); ctx.fill();
  const frac = hpFrac(u);
  ctx.fillStyle = frac > 0.5 ? '#7ec850' : frac > 0.28 ? '#f2b63a' : '#e05252';
  if (frac > 0) { roundRect(ctx, bx, by, bw * frac, 6, 3); ctx.fill(); }
  ctx.font = `800 ${u.boss ? 12 : 10.5}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  const label = `${u.hp}`;
  ctx.strokeText(label, cx, by - 3);
  ctx.fillStyle = '#fff'; ctx.fillText(label, cx, by - 3);

  // Class badge (letter) top-left, status icons top-right.
  const badgeX = u.px * T + 11, badgeY = u.py * T + 11;
  ctx.fillStyle = u.color;
  ctx.beginPath(); ctx.arc(badgeX, badgeY, 10, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = '900 11.5px "Segoe UI", sans-serif';
  ctx.fillText(u.letter, badgeX, badgeY + 4);

  const icons = [];
  if (u.statuses.burn) icons.push('🔥');
  if (u.statuses.poison) icons.push('☠');
  if (u.statuses.shield) icons.push('🛡');
  if (u.statuses.charge) icons.push('🐎');
  if (u.statuses.hexed) icons.push('🌀');
  ctx.font = '13px sans-serif';
  icons.forEach((icon, i) => {
    const ix = u.px * T + T - 11 - i * 17, iy = u.py * T + 12;
    ctx.fillStyle = 'rgba(12,8,4,0.78)';
    ctx.beginPath(); ctx.arc(ix, iy, 9.5, 0, 7); ctx.fill();
    ctx.fillText(icon, ix, iy + 4.5);
  });
}

function drawBody(ctx, u, cx, cy, s) {
  const dir = u.team === 'hero' ? 1 : -1;   // heroes face right, foes face left
  // Cloak / robe: trapezoid with a darker hem and a team-coloured trim.
  const g = ctx.createLinearGradient(cx, cy - 26 * s, cx, cy + 22 * s);
  g.addColorStop(0, u.color); g.addColorStop(1, u.dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(cx - 10 * s, cy - 18 * s);
  ctx.quadraticCurveTo(cx, cy - 24 * s, cx + 10 * s, cy - 18 * s);
  ctx.lineTo(cx + 16 * s, cy + 20 * s);
  ctx.quadraticCurveTo(cx, cy + 25 * s, cx - 16 * s, cy + 20 * s);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.6; ctx.stroke();
  // Belt + chest emblem.
  ctx.fillStyle = 'rgba(30,18,8,0.85)';
  ctx.fillRect(cx - 11 * s, cy + 4 * s, 22 * s, 4.4 * s);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(cx - 3 * s, cy + 4.4 * s, 6 * s, 3.6 * s);
  ctx.font = `${13 * s}px sans-serif`; ctx.textAlign = 'center';
  ctx.fillText(u.icon, cx, cy - 2 * s);

  // Head.
  const hy = cy - 27 * s;
  ctx.fillStyle = u.team === 'foe' ? '#c9a189' : '#f0c49a';
  ctx.beginPath(); ctx.arc(cx, hy, 9.5 * s, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1.2; ctx.stroke();
  // Eyes look toward the enemy.
  ctx.fillStyle = '#241610';
  ctx.beginPath(); ctx.arc(cx + dir * 3.4 * s, hy - 0.5 * s, 1.5 * s, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + dir * 7 * s, hy - 0.5 * s, 1.5 * s, 0, 7); ctx.fill();
  if (u.team === 'foe') { // angry brow
    ctx.strokeStyle = '#241610'; ctx.lineWidth = 1.8 * s;
    ctx.beginPath(); ctx.moveTo(cx + dir * 1 * s, hy - 4.4 * s); ctx.lineTo(cx + dir * 8.6 * s, hy - 2.6 * s); ctx.stroke();
  }

  drawHeadgear(ctx, u, cx, hy, s, dir);
  drawWeapon(ctx, u, cx, cy, s, dir);
}

function drawHeadgear(ctx, u, cx, hy, s, dir) {
  ctx.lineWidth = 1.6;
  switch (u.cls) {
    case 'knight': // steel helm + plume
      ctx.fillStyle = '#c8d2dc';
      ctx.beginPath(); ctx.arc(cx, hy - 1 * s, 10.5 * s, Math.PI, 0); ctx.fill();
      ctx.fillRect(cx - 10.5 * s, hy - 2 * s, 21 * s, 3.4 * s);
      ctx.fillStyle = '#d42a4a';
      ctx.beginPath();
      ctx.moveTo(cx - 2 * s, hy - 11 * s);
      ctx.quadraticCurveTo(cx - 13 * s, hy - 15 * s, cx - 14 * s, hy - 4 * s);
      ctx.quadraticCurveTo(cx - 7 * s, hy - 8 * s, cx + 1 * s, hy - 8 * s);
      ctx.closePath(); ctx.fill();
      break;
    case 'archer': // green hood
      ctx.fillStyle = '#38631f';
      ctx.beginPath();
      ctx.moveTo(cx - 11 * s, hy + 6 * s);
      ctx.quadraticCurveTo(cx - 12 * s, hy - 13 * s, cx + 2 * s, hy - 13 * s);
      ctx.quadraticCurveTo(cx + 12 * s, hy - 10 * s, cx + 10 * s, hy + 4 * s);
      ctx.quadraticCurveTo(cx + 4 * s, hy - 6 * s, cx - 4 * s, hy - 6 * s);
      ctx.quadraticCurveTo(cx - 9 * s, hy - 2 * s, cx - 11 * s, hy + 6 * s);
      ctx.fill();
      break;
    case 'mage': case 'hexer': // pointed hat with a glowing tip
      ctx.fillStyle = u.dark;
      ctx.beginPath();
      ctx.moveTo(cx - 12 * s, hy - 4 * s);
      ctx.lineTo(cx + 3 * s, hy - 30 * s);
      ctx.lineTo(cx + 11 * s, hy - 4 * s);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(cx - 13 * s, hy - 6 * s, 26 * s, 3.6 * s);
      ctx.fillStyle = u.cls === 'mage' ? '#ffb03a' : '#b78aff';
      ctx.beginPath(); ctx.arc(cx + 3 * s, hy - 30 * s, 3.4 * s, 0, 7); ctx.fill();
      break;
    case 'cleric': // golden circlet + veil
      ctx.fillStyle = 'rgba(255,248,220,0.9)';
      ctx.beginPath();
      ctx.moveTo(cx - 10 * s, hy - 8 * s);
      ctx.quadraticCurveTo(cx, hy - 15 * s, cx + 10 * s, hy - 8 * s);
      ctx.lineTo(cx + 12 * s, hy + 12 * s); ctx.lineTo(cx + 6 * s, hy + 2 * s);
      ctx.lineTo(cx - 6 * s, hy + 2 * s); ctx.lineTo(cx - 12 * s, hy + 12 * s);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#e8c84a'; ctx.lineWidth = 3 * s;
      ctx.beginPath(); ctx.arc(cx, hy - 3 * s, 9.6 * s, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
      break;
    case 'rogue': case 'skirmisher': // dark hood + mask
      ctx.fillStyle = u.dark;
      ctx.beginPath(); ctx.arc(cx, hy - 1 * s, 11 * s, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
      ctx.fillRect(cx - 8 * s, hy + 2.6 * s, 16 * s, 5.4 * s);
      break;
    case 'lancer': // winged helm
      ctx.fillStyle = '#d8b25c';
      ctx.beginPath(); ctx.arc(cx, hy - 1 * s, 10.5 * s, Math.PI, 0); ctx.fill();
      ctx.fillRect(cx - 10.5 * s, hy - 2 * s, 21 * s, 3.2 * s);
      ctx.fillStyle = '#f3e7d3';
      for (const w of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + w * 9 * s, hy - 6 * s);
        ctx.quadraticCurveTo(cx + w * 19 * s, hy - 16 * s, cx + w * 20 * s, hy - 6 * s);
        ctx.quadraticCurveTo(cx + w * 14 * s, hy - 8 * s, cx + w * 9 * s, hy - 2 * s);
        ctx.closePath(); ctx.fill();
      }
      break;
    case 'brute': // horned helm
      ctx.fillStyle = '#4a4038';
      ctx.beginPath(); ctx.arc(cx, hy - 1 * s, 10.5 * s, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = '#e8dcc4'; ctx.lineWidth = 3.4 * s; ctx.lineCap = 'round';
      for (const w of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + w * 9 * s, hy - 6 * s);
        ctx.quadraticCurveTo(cx + w * 18 * s, hy - 10 * s, cx + w * 17 * s, hy - 19 * s);
        ctx.stroke();
      }
      break;
    case 'ashbow': // ash-grey hood
      ctx.fillStyle = '#54350f';
      ctx.beginPath(); ctx.arc(cx, hy - 1 * s, 11.4 * s, Math.PI * 0.9, Math.PI * 2.1); ctx.fill();
      break;
    case 'warchief': // crown of cinders
      ctx.fillStyle = '#2a2a2e';
      ctx.beginPath(); ctx.arc(cx, hy - 1 * s, 11 * s, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#f26a1b';
      for (let i = -2; i <= 2; i++) {
        const sx = cx + i * 5.4 * s;
        ctx.beginPath();
        ctx.moveTo(sx - 2.6 * s, hy - 9 * s);
        ctx.lineTo(sx, hy - (17 + (2 - Math.abs(i)) * 3.4) * s);
        ctx.lineTo(sx + 2.6 * s, hy - 9 * s);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(cx, hy - 8 * s, 3 * s, 0, 7); ctx.fill();
      break;
  }
}

function drawWeapon(ctx, u, cx, cy, s, dir) {
  const hx = cx + dir * 14 * s, hy = cy - 4 * s;   // weapon hand
  ctx.lineCap = 'round';
  switch (u.cls) {
    case 'knight': { // sword + big shield
      ctx.strokeStyle = '#e8eef4'; ctx.lineWidth = 3.4 * s;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + dir * 9 * s, hy - 19 * s); ctx.stroke();
      ctx.strokeStyle = '#8a6a2a'; ctx.lineWidth = 2.6 * s;
      ctx.beginPath(); ctx.moveTo(hx - dir * 4 * s, hy - 6 * s); ctx.lineTo(hx + dir * 5 * s, hy - 3 * s); ctx.stroke();
      const sx = cx - dir * 15 * s;
      const g = ctx.createLinearGradient(sx - 8 * s, 0, sx + 8 * s, 0);
      g.addColorStop(0, '#7d99b8'); g.addColorStop(0.5, '#b9cbdd'); g.addColorStop(1, '#5d7a99');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(sx - 8 * s, cy - 14 * s); ctx.lineTo(sx + 8 * s, cy - 14 * s);
      ctx.lineTo(sx + 8 * s, cy + 4 * s);
      ctx.quadraticCurveTo(sx, cy + 17 * s, sx - 8 * s, cy + 4 * s);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#3d546e'; ctx.lineWidth = 1.8; ctx.stroke();
      ctx.fillStyle = '#d42a4a';
      ctx.beginPath(); ctx.arc(sx, cy - 4 * s, 3.6 * s, 0, 7); ctx.fill();
      break;
    }
    case 'archer': case 'ashbow': { // bow + nocked arrow
      ctx.strokeStyle = '#7a4a1e'; ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.arc(hx, hy - 4 * s, 15 * s, dir > 0 ? -1.25 : Math.PI - 1.25, dir > 0 ? 1.25 : Math.PI + 1.25, dir < 0);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(240,240,230,0.9)'; ctx.lineWidth = 1.3;
      const topX = hx + dir * Math.cos(1.25) * 15 * s, topY = hy - 4 * s - Math.sin(1.25) * 15 * s;
      const botY = hy - 4 * s + Math.sin(1.25) * 15 * s;
      ctx.beginPath(); ctx.moveTo(topX, topY); ctx.lineTo(hx - dir * 5 * s, hy - 4 * s); ctx.lineTo(topX, botY); ctx.stroke();
      ctx.strokeStyle = '#d8c9a8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(hx - dir * 6 * s, hy - 4 * s); ctx.lineTo(hx + dir * 13 * s, hy - 4 * s); ctx.stroke();
      ctx.fillStyle = '#e8eef4';
      ctx.beginPath();
      ctx.moveTo(hx + dir * 17 * s, hy - 4 * s); ctx.lineTo(hx + dir * 12 * s, hy - 7 * s); ctx.lineTo(hx + dir * 12 * s, hy - 1 * s);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'mage': case 'hexer': { // staff with glowing orb
      ctx.strokeStyle = '#5a3a1e'; ctx.lineWidth = 3.2 * s;
      ctx.beginPath(); ctx.moveTo(hx, cy + 18 * s); ctx.lineTo(hx + dir * 4 * s, cy - 30 * s); ctx.stroke();
      const ox = hx + dir * 4 * s, oy = cy - 33 * s;
      const glow = ctx.createRadialGradient(ox, oy, 1, ox, oy, 13 * s);
      const c = u.cls === 'mage' ? '255,150,50' : '170,110,255';
      glow.addColorStop(0, `rgba(${c},0.95)`); glow.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(ox, oy, 13 * s, 0, 7); ctx.fill();
      ctx.fillStyle = u.cls === 'mage' ? '#ffd9a0' : '#e2ccff';
      ctx.beginPath(); ctx.arc(ox, oy, 4.6 * s, 0, 7); ctx.fill();
      break;
    }
    case 'cleric': { // mace + holy glow
      ctx.strokeStyle = '#8a6a2a'; ctx.lineWidth = 3 * s;
      ctx.beginPath(); ctx.moveTo(hx, hy + 6 * s); ctx.lineTo(hx + dir * 6 * s, hy - 13 * s); ctx.stroke();
      ctx.fillStyle = '#e8c84a';
      ctx.beginPath(); ctx.arc(hx + dir * 7 * s, hy - 16 * s, 6 * s, 0, 7); ctx.fill();
      ctx.strokeStyle = '#9a7d1e'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = 'rgba(255,240,180,0.85)';
      ctx.font = `${13 * s}px sans-serif`; ctx.textAlign = 'center';
      ctx.fillText('✚', hx + dir * 7 * s, hy - 11.5 * s);
      break;
    }
    case 'rogue': case 'skirmisher': { // twin daggers
      ctx.strokeStyle = '#dfe8ee'; ctx.lineWidth = 2.8 * s;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + dir * 12 * s, hy - 7 * s); ctx.stroke();
      const lx = cx - dir * 13 * s;
      ctx.beginPath(); ctx.moveTo(lx, hy + 6 * s); ctx.lineTo(lx - dir * 10 * s, hy - 1 * s); ctx.stroke();
      break;
    }
    case 'lancer': { // long lance + pennant
      ctx.strokeStyle = '#a87c3f'; ctx.lineWidth = 3.4 * s;
      ctx.beginPath(); ctx.moveTo(cx - dir * 12 * s, cy + 14 * s); ctx.lineTo(cx + dir * 27 * s, cy - 24 * s); ctx.stroke();
      ctx.fillStyle = '#e8eef4';
      ctx.beginPath();
      ctx.moveTo(cx + dir * 32 * s, cy - 28 * s);
      ctx.lineTo(cx + dir * 24 * s, cy - 26 * s);
      ctx.lineTo(cx + dir * 26 * s, cy - 20 * s);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e07b2a';
      ctx.beginPath();
      const fx = cx + dir * 20 * s, fy = cy - 19 * s;
      ctx.moveTo(fx, fy); ctx.lineTo(fx - dir * 13 * s, fy + 4 * s + Math.sin(time * 6) * 1.6);
      ctx.lineTo(fx, fy + 8 * s); ctx.closePath(); ctx.fill();
      break;
    }
    case 'brute': { // huge axe
      ctx.strokeStyle = '#5a3a1e'; ctx.lineWidth = 4 * s;
      ctx.beginPath(); ctx.moveTo(hx, hy + 10 * s); ctx.lineTo(hx + dir * 8 * s, hy - 20 * s); ctx.stroke();
      ctx.fillStyle = '#b9c4cc';
      ctx.beginPath();
      ctx.moveTo(hx + dir * 8 * s, hy - 24 * s);
      ctx.quadraticCurveTo(hx + dir * 24 * s, hy - 20 * s, hx + dir * 22 * s, hy - 4 * s);
      ctx.quadraticCurveTo(hx + dir * 13 * s, hy - 9 * s, hx + dir * 7 * s, hy - 8 * s);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#5d6a72'; ctx.lineWidth = 1.6; ctx.stroke();
      break;
    }
    case 'warchief': { // flaming greatsword
      ctx.strokeStyle = '#3a3a40'; ctx.lineWidth = 5 * s;
      ctx.beginPath(); ctx.moveTo(hx, hy + 6 * s); ctx.lineTo(hx + dir * 13 * s, hy - 26 * s); ctx.stroke();
      ctx.strokeStyle = `rgba(255,${130 + Math.floor(Math.sin(time * 9) * 50)},40,0.9)`;
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath(); ctx.moveTo(hx + dir * 3 * s, hy - 2 * s); ctx.lineTo(hx + dir * 13 * s, hy - 26 * s); ctx.stroke();
      ctx.fillStyle = '#ffb03a';
      ctx.beginPath(); ctx.arc(hx + dir * 13 * s, hy - 27 * s, 4 * s, 0, 7); ctx.fill();
      break;
    }
  }
}

// ---------------------------------------------------------------- fx
export function spawnParticles(state, x, y, kind, n = 16) {
  const colors = {
    fire: ['#ffd166', '#ff8c2e', '#e05252', '#fff3c9'],
    heal: ['#b8e29a', '#eaffd0', '#7ec850'],
    hit: ['#ffffff', '#ffd9a0', '#ff9a86'],
    poison: ['#9ae36e', '#5da33a', '#d0ffb0'],
    shield: ['#a8d4ff', '#ffffff', '#6ab0ff'],
    ember: ['#ffb03a', '#ff8c2e'],
  }[kind] || ['#ffffff'];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 0.4 + Math.random() * 2.2;
    state.particles.push({
      x: x * T + T / 2, y: y * T + T / 2,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (kind === 'heal' ? 1.4 : 0.4),
      life: 1, decay: 0.02 + Math.random() * 0.025,
      r: 2 + Math.random() * 3.6,
      color: colors[i % colors.length],
    });
  }
}

function drawParticles(ctx, state) {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * p.life + 0.6, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Ambient drifting embers over the whole battlefield.
  ctx.fillStyle = 'rgba(255,170,80,0.75)';
  for (let i = 0; i < 22; i++) {
    const ex = ((i * 173 + time * (14 + i % 5 * 4)) % (COLS * T));
    const ey = (i * 97 + Math.sin(time * 1.3 + i * 2.4) * 16 + ROWS * T) % (ROWS * T);
    ctx.globalAlpha = 0.25 + (Math.sin(time * 3 + i * 1.9) + 1) * 0.22;
    ctx.beginPath(); ctx.arc(ex, ey, 1.7, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function addFloater(state, unit, text, kind = 'dmg') {
  state.floaters.push({
    x: unit.px * T + T / 2, y: unit.py * T + 6,
    text, kind, life: 1,
  });
}

function drawFloaters(ctx, state) {
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    const rise = (1 - f.life) * 44;
    const big = f.text.includes('CRIT') || f.text.includes('MISS');
    ctx.font = `900 ${big ? 21 : 18}px "Segoe UI", sans-serif`;
    ctx.globalAlpha = Math.min(1, f.life * 1.6);
    ctx.lineWidth = 4.5; ctx.strokeStyle = 'rgba(15,8,3,0.9)';
    const y = f.y - rise;
    ctx.strokeText(f.text, f.x, y);
    ctx.fillStyle = {
      dmg: '#ffe9c9', crit: '#ffd166', miss: '#bcd6f2', heal: '#a5e36e',
      burn: '#ff9a3c', poison: '#9ae36e', shield: '#a8d4ff', buff: '#ffd9a0',
    }[f.kind] || (f.text.includes('CRIT') ? '#ffd166' : f.text.includes('MISS') ? '#bcd6f2' : '#ffe9c9');
    ctx.fillText(f.text, f.x, y);
  }
  ctx.globalAlpha = 1;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
