// Emberfall Command — procedural WebAudio sound (oscillators + noise, no assets).
// Created lazily on first user gesture; silent in headless screenshot mode.
let ctx = null, master = null, muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.16;
    master.connect(ctx.destination);
  } catch { ctx = null; }
}
export function toggleMute() { muted = !muted; return muted; }

function tone(freq, dur, type = 'square', vol = 0.5, slide = 0) {
  if (!ctx || muted) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), ctx.currentTime + dur);
  g.gain.setValueAtTime(vol, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  o.connect(g); g.connect(master);
  o.start(); o.stop(ctx.currentTime + dur);
}
function noise(dur, vol = 0.4, freq = 1200) {
  if (!ctx || muted) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Deterministic pseudo-noise (LCG) so the whole game stays Math.random-free.
  let s = 0x2545f491;
  for (let i = 0; i < len; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    data[i] = ((s / 4294967296) * 2 - 1) * (1 - i / len);
  }
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(master);
  src.start();
}

export const sfx = {
  select: () => tone(660, 0.06, 'sine', 0.25),
  move: () => tone(220, 0.09, 'triangle', 0.2, 80),
  shot: () => { noise(0.14, 0.55, 2600); tone(160, 0.12, 'sawtooth', 0.25, -90); },
  hit: () => { noise(0.1, 0.4, 900); tone(110, 0.16, 'square', 0.35, -50); },
  miss: () => noise(0.08, 0.18, 3400),
  death: () => tone(320, 0.4, 'sawtooth', 0.3, -260),
  heal: () => { tone(520, 0.14, 'sine', 0.3); setTimeout(() => tone(780, 0.18, 'sine', 0.3), 90); },
  grenade: () => { noise(0.45, 0.7, 500); tone(70, 0.45, 'sine', 0.6, -30); },
  overwatch: () => { tone(880, 0.08, 'square', 0.2); setTimeout(() => tone(1174, 0.1, 'square', 0.2), 80); },
  flank: () => { tone(494, 0.09, 'square', 0.28); setTimeout(() => tone(988, 0.14, 'square', 0.28), 70); },
  endTurn: () => tone(392, 0.16, 'triangle', 0.3),
  victory: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.28, 'triangle', 0.35), i * 140)),
  defeat: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.34, 'triangle', 0.32), i * 170)),
  perk: () => { tone(659, 0.12, 'sine', 0.3); setTimeout(() => tone(988, 0.2, 'sine', 0.3), 100); },
};
