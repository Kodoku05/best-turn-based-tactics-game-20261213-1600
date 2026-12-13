// audio.js — fully synthesized WebAudio SFX + a soft ambient pad.
// No audio files, no network. Starts lazily on first user gesture.

let ctx = null;
let master = null;
let muted = false;
let padNodes = null;

export function isMuted() { return muted; }

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    startPad();
  } catch { /* audio is optional */ }
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

// Two detuned triangle oscillators through a slow LFO filter: a warm drone
// that sits under the battle without ever demanding attention.
function startPad() {
  if (!ctx || padNodes) return;
  const gain = ctx.createGain(); gain.gain.value = 0.035;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 420;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 160;
  lfo.connect(lfoGain); lfoGain.connect(filter.frequency);
  const oscs = [110, 164.8, 220].map((f) => {
    const o = ctx.createOscillator();
    o.type = 'triangle'; o.frequency.value = f; o.detune.value = Math.random() * 6 - 3;
    o.connect(filter); o.start();
    return o;
  });
  filter.connect(gain); gain.connect(master);
  lfo.start();
  padNodes = { oscs, gain, lfo };
}

function tone(freq, dur, { type = 'sine', vol = 0.2, slide = 0, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.02);
}

function noise(dur, { vol = 0.25, freq = 900, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = 0.8;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(filter); filter.connect(g); g.connect(master);
  src.start(t0);
}

export const sfx = {
  select()  { tone(660, 0.07, { type: 'triangle', vol: 0.12 }); },
  move()    { noise(0.12, { vol: 0.08, freq: 500 }); tone(220, 0.1, { type: 'triangle', vol: 0.06, slide: 60 }); },
  hit()     { noise(0.16, { vol: 0.32, freq: 700 }); tone(140, 0.18, { type: 'square', vol: 0.14, slide: -70 }); },
  crit()    { noise(0.22, { vol: 0.4, freq: 1400 }); tone(880, 0.22, { type: 'sawtooth', vol: 0.14, slide: -420 }); tone(1320, 0.18, { vol: 0.1, delay: 0.05 }); },
  miss()    { noise(0.2, { vol: 0.16, freq: 2400 }); tone(520, 0.16, { type: 'sine', vol: 0.07, slide: -240 }); },
  heal()    { [523, 659, 784].forEach((f, i) => tone(f, 0.28, { type: 'sine', vol: 0.13, delay: i * 0.09 })); },
  fireball(){ noise(0.55, { vol: 0.42, freq: 320 }); tone(90, 0.55, { type: 'sawtooth', vol: 0.2, slide: -40 }); noise(0.4, { vol: 0.2, freq: 1800, delay: 0.08 }); },
  volley()  { for (let i = 0; i < 5; i++) noise(0.14, { vol: 0.14, freq: 2600, delay: i * 0.07 }); },
  shield()  { tone(392, 0.3, { type: 'triangle', vol: 0.16 }); tone(587, 0.34, { type: 'triangle', vol: 0.12, delay: 0.08 }); },
  dash()    { noise(0.24, { vol: 0.16, freq: 1600 }); tone(330, 0.2, { type: 'sine', vol: 0.08, slide: 330 }); },
  death()   { tone(220, 0.5, { type: 'sawtooth', vol: 0.14, slide: -160 }); noise(0.35, { vol: 0.18, freq: 400 }); },
  turn()    { tone(440, 0.12, { type: 'triangle', vol: 0.1 }); tone(554, 0.16, { type: 'triangle', vol: 0.1, delay: 0.1 }); },
  victory() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, { type: 'triangle', vol: 0.18, delay: i * 0.16 })); },
  defeat()  { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.55, { type: 'triangle', vol: 0.16, delay: i * 0.2 })); },
};
