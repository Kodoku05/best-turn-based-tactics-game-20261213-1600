// input.js — mouse + keyboard translation into game intents.
// Emits plain callbacks (onTile, onHover, onKey...) so main.js stays the
// single owner of rules; this module knows pixels and key names only.

import { TILE, COLS, ROWS } from './config.js';

export function bindInput(canvas, handlers) {
  const toTile = (ev) => {
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor((ev.clientX - rect.left) / rect.width * COLS);
    const y = Math.floor((ev.clientY - rect.top) / rect.height * ROWS);
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
    return { x, y };
  };

  canvas.addEventListener('mousemove', (ev) => {
    const t = toTile(ev);
    if (t) handlers.onHover(t.x, t.y);
  });
  canvas.addEventListener('mouseleave', () => handlers.onHoverLeave());
  canvas.addEventListener('click', (ev) => {
    const t = toTile(ev);
    if (t) handlers.onTile(t.x, t.y);
  });
  canvas.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    handlers.onCancel();
  });

  window.addEventListener('keydown', (ev) => {
    const k = ev.key.toLowerCase();
    const moves = {
      arrowup: [0, -1], w: [0, -1],
      arrowdown: [0, 1], s: [0, 1],
      arrowleft: [-1, 0], a: [-1, 0],
      arrowright: [1, 0], d: [1, 0],
    };
    if (moves[k]) {
      ev.preventDefault();
      handlers.onCursor(moves[k][0], moves[k][1]);
    } else if (k === 'enter' || k === ' ') {
      ev.preventDefault();
      handlers.onConfirm();
    } else if (k === 'tab') {
      ev.preventDefault();
      handlers.onCycle(ev.shiftKey ? -1 : 1);
    } else if (k === 'escape') handlers.onCancel();
    else if (k === 'e') handlers.onEndTurn();
    else if (k === 'm') handlers.onMute();
    else if (k === '1' || k === '2' || k === '3') handlers.onAbilityKey(Number(k));
    else if (k === 'u' || k === 'z') handlers.onUndo();
  });

  return { tileSize: TILE };
}
