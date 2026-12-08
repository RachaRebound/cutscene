// Sound is off by default and only starts after a click (browser autoplay rules).
// Recorded effects live in assets/sfx/; if one is missing, a small synthesized version plays instead.

const FILES = {
  click: 'assets/sfx/click.mp3',
  snip: 'assets/sfx/snip.mp3',
  whoosh: 'assets/sfx/whoosh.mp3',
  reveal: 'assets/sfx/reveal.mp3',
  hello: 'assets/sfx/hello.mp3',
};
const BGM = 'assets/sfx/bgm.mp3';

let ctx = null;
let master = null;
let enabled = false;
const buffers = new Map();
let bgmEl = null;

function ensureCtx() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(ctx.destination);
  return ctx;
}

async function loadBuffer(name) {
  if (buffers.has(name)) return buffers.get(name);
  const p = fetch(FILES[name])
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('missing'))))
    .then((ab) => ctx.decodeAudioData(ab))
    .catch(() => null);
  buffers.set(name, p);
  return p;
}

export function isOn() { return enabled; }

export async function enable(on) {
  enabled = !!on;
  if (enabled) {
    if (!ensureCtx()) { enabled = false; return false; }
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    Object.keys(FILES).forEach((n) => loadBuffer(n));
    startBgm();
  } else {
    stopBgm();
  }
  return enabled;
}

export async function play(name) {
  if (!enabled || !ensureCtx()) return;
  const buf = await loadBuffer(name);
  if (buf) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = name === 'hello' ? 1 : 0.8;
    src.connect(g).connect(master);
    src.start();
    return;
  }
  synth(name);
}

function startBgm() {
  if (!bgmEl) {
    bgmEl = new Audio(BGM);
    bgmEl.loop = true;
    bgmEl.volume = 0.22;
    bgmEl.addEventListener('error', () => { bgmEl = null; }, { once: true });
  }
  bgmEl?.play().catch(() => {});
}
function stopBgm() { bgmEl?.pause(); }

// ---------- synthesized fallbacks ----------
function noiseBuffer(seconds) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function burst(at, dur, freq, q, gain) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(dur);
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + dur);
  src.connect(f).connect(g).connect(master);
  src.start(at);
}

function tone(at, freq, dur, type = 'sine', gain = 0.25) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(master);
  o.start(at);
  o.stop(at + dur + 0.02);
}

function synth(name) {
  const t = ctx.currentTime + 0.01;
  if (name === 'snip') {
    burst(t, 0.045, 5200, 1.4, 0.9);
    burst(t + 0.075, 0.05, 6400, 1.6, 0.8);
  } else if (name === 'click') {
    tone(t, 1250, 0.05, 'triangle', 0.18);
  } else if (name === 'whoosh') {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(0.45);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(3200, t + 0.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
    src.connect(f).connect(g).connect(master);
    src.start(t);
  } else if (name === 'reveal') {
    [523.25, 659.25, 783.99, 1046.5].forEach((fq, i) => tone(t + i * 0.09, fq, 0.5, 'triangle', 0.16));
  }
}
