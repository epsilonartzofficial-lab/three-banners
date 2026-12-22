// The workbench every sound in the game is made on: raw noise, a few shaped bursts, tones and metal, and the
// offline renderer that turns a recipe into a finished AudioBuffer. Nothing here is a recording.

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const dbToGain = db => 10 ** (db / 20);
export const gainToDb = g => 20 * Math.log10(Math.max(1e-9, g));

// Seeded randomness, so a baked variation is the same on every machine.
export function rngFrom(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let v = Math.imul(s ^ (s >>> 15), s | 1);
    v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- raw material

const NOISE_SECONDS = 4;
const noiseCache = new Map(); // `${color}@${rate}` -> AudioBuffer

function fillWhite(d, rnd) {
  for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
}

// Stacked random steps, each row half as fast as the one before: energy falls 3 dB per octave.
function fillPink(d, rnd) {
  const rows = new Float32Array(13);
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    const row = Math.min(12, 31 - Math.clz32((i + 1) & -(i + 1)));
    sum -= rows[row];
    rows[row] = rnd() * 2 - 1;
    sum += rows[row];
    d[i] = (sum + (rnd() * 2 - 1)) * 0.2;
  }
}

// A leaky random walk: falls 6 dB per octave. Rubble and ground.
function fillBrown(d, rnd) {
  let v = 0;
  for (let i = 0; i < d.length; i++) {
    v = v * 0.996 + (rnd() * 2 - 1) * 0.06;
    d[i] = v * 2.4;
  }
}

// Not audible by itself: a jagged positive curve used to chop other noise into tearing and crackling.
function fillGrit(d, rnd, rate) {
  let from = 0, to = rnd(), left = 0, span = 1;
  for (let i = 0; i < d.length; i++) {
    if (left <= 0) {
      from = to;
      to = rnd() ** 2.4;
      span = left = Math.max(8, Math.floor(rate * (0.004 + rnd() * 0.022)));
    }
    d[i] = to + (from - to) * (left / span);
    left--;
  }
}

const FILLERS = { white: fillWhite, pink: fillPink, brown: fillBrown, grit: fillGrit };

function noiseBuffer(ctx, color) {
  const key = `${color}@${ctx.sampleRate}`;
  let b = noiseCache.get(key);
  if (!b) {
    b = ctx.createBuffer(1, Math.floor(NOISE_SECONDS * ctx.sampleRate), ctx.sampleRate);
    FILLERS[color](b.getChannelData(0), rngFrom(color.charCodeAt(0) * 977 + 13), ctx.sampleRate);
    noiseCache.set(key, b);
  }
  return b;
}

const curveCache = new Map();
function driveCurve(amount) {
  let c = curveCache.get(amount);
  if (!c) {
    c = new Float32Array(1025);
    const top = Math.tanh(amount);
    for (let i = 0; i < c.length; i++) c[i] = Math.tanh(((i / 512) - 1) * amount) / top;
    curveCache.set(amount, c);
  }
  return c;
}

// ---------------------------------------------------------------- the kit a recipe works with

const SILENT = 0.0001;

// Every method takes one options object. Shared names: t start, a attack, hold, d decay (time to fall 60 dB),
// g gain, f0 -> f1 a pitch or filter sweep that takes fd seconds.
export class Kit {
  constructor(ctx, out, rnd) {
    this.ctx = ctx;
    this.out = out;
    this.rnd = rnd;
  }

  vary(v, amount) { return v * (1 + (this.rnd() * 2 - 1) * amount); }
  between(a, b) { return a + (b - a) * this.rnd(); }

  // A sub-mix: everything made with the returned kit goes through this chain first.
  // open moves the low-pass over time: [[seconds, Hz], ...].
  group({ gain = 1, drive = 0, lp = 0, hp = 0, pan = 0, open = null } = {}) {
    const { ctx } = this;
    const input = ctx.createGain();
    let tail = input;
    const add = node => { tail.connect(node); tail = node; };
    if (drive) {
      const s = ctx.createWaveShaper();
      s.curve = driveCurve(drive);
      s.oversample = '2x';
      add(s);
    }
    for (const [type, f] of [['highpass', hp], ['lowpass', lp]]) {
      if (!f) continue;
      const q = ctx.createBiquadFilter();
      q.type = type;
      q.frequency.value = f;
      add(q);
    }
    if (open) {
      const q = ctx.createBiquadFilter();
      q.type = 'lowpass';
      open.forEach(([t, f], i) => (i ? q.frequency.exponentialRampToValueAtTime(f, t) : q.frequency.setValueAtTime(f, t)));
      add(q);
    }
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      add(p);
    }
    const o = ctx.createGain();
    o.gain.value = gain;
    add(o);
    o.connect(this.out);
    return new Kit(ctx, input, this.rnd);
  }

  // A mouth: the returned kit is heard only through these resonances, [[Hz, q, gain], ...].
  formants(list) {
    const input = this.ctx.createGain();
    for (const [f, q, g] of list) {
      const b = this.ctx.createBiquadFilter();
      b.type = 'bandpass';
      b.frequency.value = f;
      b.Q.value = q;
      const amp = this.ctx.createGain();
      amp.gain.value = g;
      input.connect(b).connect(amp).connect(this.out);
    }
    return new Kit(this.ctx, input, this.rnd);
  }

  // Attack, optional hold, then an exponential fall that ends in true zero.
  envelope(param, { t = 0, a = 0.001, hold = 0, d = 0.2, g = 1 }) {
    const peak = Math.max(SILENT * 2, Math.abs(g));
    param.setValueAtTime(0, t);
    param.linearRampToValueAtTime(peak, t + a);
    if (hold) param.setValueAtTime(peak, t + a + hold);
    param.exponentialRampToValueAtTime(peak * 0.001, t + a + hold + d);
    param.linearRampToValueAtTime(0, t + a + hold + d + 0.004);
    return t + a + hold + d + 0.006;
  }

  sweep(param, { t = 0, f0, f1, fd = 0.1, f2, fd2 = 0.1 }) {
    param.setValueAtTime(Math.max(1, f0), t);
    if (f1) param.exponentialRampToValueAtTime(Math.max(1, f1), t + fd);
    if (f2) param.exponentialRampToValueAtTime(Math.max(1, f2), t + fd + fd2);
  }

  // Filtered noise. tear 0..1 chops it with the grit curve; rate sets how fine the chopping is.
  noise(o) {
    const { ctx } = this;
    const { t = 0, color = 'white', type = 'lowpass', q = 0.7, tear = 0, rate = 1, speed = 1 } = o;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, color);
    src.loop = true;
    src.playbackRate.value = speed;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    this.sweep(filter.frequency, { f0: 1000, ...o, t });
    const amp = ctx.createGain();
    const end = this.envelope(amp.gain, { ...o, t });
    src.connect(filter);
    if (tear) {
      const chop = ctx.createGain();
      chop.gain.value = 1 - tear;
      const lfo = ctx.createBufferSource();
      lfo.buffer = noiseBuffer(ctx, 'grit');
      lfo.loop = true;
      lfo.playbackRate.value = rate;
      const depth = ctx.createGain();
      depth.gain.value = tear * 1.9;
      lfo.connect(depth).connect(chop.gain);
      lfo.start(t, this.rnd() * (NOISE_SECONDS - 0.5));
      lfo.stop(end);
      filter.connect(chop).connect(amp);
    } else {
      filter.connect(amp);
    }
    amp.connect(this.out);
    src.start(t, this.rnd() * (NOISE_SECONDS - 0.5));
    src.stop(end);
    return end;
  }

  // One oscillator with a pitch sweep. fm adds a second oscillator bending the first: ratio of pitch, depth in Hz.
  tone(o) {
    const { ctx } = this;
    const { t = 0, wave = 'sine', detune = 0, fm = 0, ratio = 2, fmEnd = 0 } = o;
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.detune.value = detune;
    this.sweep(osc.frequency, { f0: 200, ...o, t });
    const amp = ctx.createGain();
    const end = this.envelope(amp.gain, { ...o, t });
    if (fm) {
      const mod = ctx.createOscillator();
      const s = f => (f ? f * ratio : 0);
      this.sweep(mod.frequency, { ...o, t, f0: s(o.f0 || 200), f1: s(o.f1), f2: s(o.f2) });
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(fm, t);
      depth.gain.linearRampToValueAtTime(fmEnd, end);
      mod.connect(depth).connect(osc.frequency);
      mod.start(t);
      mod.stop(end);
    }
    osc.connect(amp).connect(this.out);
    osc.start(t);
    osc.stop(end);
    return end;
  }

  // Struck metal: a handful of partials that do not line up, the high ones dying first.
  metal({ t = 0, base = 400, partials = [1, 1.61, 2.41, 3.37, 4.76, 6.1], d = 0.3, g = 0.3, a = 0.0008, bend = 0 }) {
    let end = 0;
    partials.forEach((r, i) => {
      const f = this.vary(base * r, 0.025);
      end = Math.max(end, this.tone({
        t, f0: f * (1 + bend), f1: f, fd: d * 0.4, a, d: d / (1 + i * 0.42), g: g / (1 + i * 0.55),
      }));
    });
    return end;
  }

  // Loose bits landing: count small clicks scattered over dur, thinning out towards the end.
  debris({ t = 0, dur = 0.8, count = 20, lo = 700, hi = 3200, g = 0.2, size = 0.02 }) {
    for (let i = 0; i < count; i++) {
      const at = dur * this.rnd() ** 1.7;
      const fade = 1 - (at / dur) * 0.75;
      this.noise({
        t: t + at, type: 'bandpass', f0: this.between(lo, hi), q: this.between(1.5, 6),
        a: 0.0006, d: this.between(size * 0.5, size * 2.2), g: g * fade * this.between(0.3, 1),
      });
    }
  }
}

// ---------------------------------------------------------------- offline rendering and finishing

export const canBake = () => typeof OfflineAudioContext !== 'undefined' || typeof webkitOfflineAudioContext !== 'undefined';

function makeOffline(channels, seconds, rate) {
  const Ctx = typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : webkitOfflineAudioContext;
  try {
    return new Ctx(channels, Math.ceil(seconds * rate), rate);
  } catch {
    return new Ctx(channels, Math.ceil(seconds * 44100), 44100); // some browsers refuse low rates
  }
}

// How loud the loudest tenth of a second feels: rumble below 90 Hz counts less, bite above 1.5 kHz counts more.
export function loudness(buffer) {
  const rate = buffer.sampleRate, win = Math.floor(rate * 0.1), hop = win >> 1;
  const kLow = 1 - Math.exp(-2 * Math.PI * 90 / rate), kHigh = 1 - Math.exp(-2 * Math.PI * 1500 / rate);
  let best = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    let low = 0, mid = 0, half = 0, prev = 0, n = 0;
    for (let i = 0; i < d.length; i++) {
      low += (d[i] - low) * kLow;
      const v = d[i] - low * 0.75;
      mid += (v - mid) * kHigh;
      const w = v + (v - mid) * 0.55;
      half += w * w;
      if (++n === hop) {
        best = Math.max(best, (half + prev) / (hop * 2));
        prev = half; half = 0; n = 0;
      }
    }
    best = Math.max(best, (half + prev) / (hop * 2));
  }
  return gainToDb(Math.sqrt(best));
}

// Set the level, cap the peak, trim the silence after the tail and make sure the last sample is zero.
function finish(ctx, buffer, { level, loop }) {
  const channels = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
  let peak = 0, last = 0;
  for (const d of channels) {
    for (let i = 0; i < d.length; i++) {
      const v = Math.abs(d[i]);
      if (v > peak) peak = v;
      if (v > 0.0006 && i > last) last = i;
    }
  }
  if (!(peak > 0)) return buffer;
  const k = Math.min(dbToGain(level - loudness(buffer)), 0.97 / peak);
  const length = loop ? buffer.length : Math.min(buffer.length, last + Math.floor(buffer.sampleRate * 0.03));
  const out = ctx.createBuffer(channels.length, length, buffer.sampleRate);
  const fade = loop ? 0 : Math.min(length >> 2, Math.floor(buffer.sampleRate * 0.025));
  channels.forEach((d, c) => {
    const o = out.getChannelData(c);
    for (let i = 0; i < length; i++) o[i] = d[i] * k;
    for (let i = 0; i < fade; i++) o[length - 1 - i] *= i / fade;
  });
  return out;
}

// Fold the overhang at the end back over the beginning so the loop has no seam.
function closeLoop(ctx, buffer, seconds) {
  const n = Math.floor(seconds * buffer.sampleRate), over = buffer.length - n;
  const out = ctx.createBuffer(buffer.numberOfChannels, n, buffer.sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c), o = out.getChannelData(c);
    for (let i = 0; i < n; i++) {
      if (i >= over) { o[i] = d[i]; continue; }
      const w = (i / over) * Math.PI / 2;
      o[i] = d[i] * Math.sin(w) + d[n + i] * Math.cos(w);
    }
  }
  return out;
}

// recipe(kit) schedules nodes from time 0. Returns a finished AudioBuffer.
export async function bake(recipe, { seconds = 1, level = -18, seed = 1, rate = 32000, channels = 1, loop = false }) {
  const overhang = loop ? Math.min(1, seconds * 0.35) : 0;
  const ctx = makeOffline(channels, seconds + overhang, rate);
  const guard = ctx.createBiquadFilter(); // no direct current, nothing a speaker cannot move
  guard.type = 'highpass';
  guard.frequency.value = 24;
  guard.connect(ctx.destination);
  recipe(new Kit(ctx, guard, rngFrom(seed)));
  let buffer = await ctx.startRendering();
  if (loop) buffer = closeLoop(ctx, buffer, seconds);
  return finish(ctx, buffer, { level, loop });
}

// Impulse response for a space. echoes: [time, level] reflections; the diffuse tail darkens as it dies.
// A generator, because it is a lot of arithmetic: it stops for breath every few thousand samples and spaceFor() decides
// whether anybody else gets a turn in between.
function* shapeSpace(ctx, { seconds, dark = 2600, echoes = [], tail = 1, build = 0.02, seed = 5 }) {
  const rate = ctx.sampleRate, n = Math.floor(seconds * rate), b = ctx.createBuffer(2, n, rate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c), rnd = rngFrom(seed + c * 101);
    let lp = 0, lp2 = 0, fall = 1, k = 0;
    const step = Math.exp(-6.9 / (seconds * rate));
    for (let i = 0; i < n; i++) {
      if ((i & 63) === 0) k = 1 - Math.exp(-2 * Math.PI * (dark * (0.15 + 0.85 * fall)) / rate);
      lp += ((rnd() * 2 - 1) - lp) * k;
      lp2 += (lp - lp2) * k;
      d[i] = lp2 * fall * tail * Math.min(1, i / (rate * build));
      fall *= step;
      if ((i & 16383) === 16383) yield;
    }
    for (const [at, level] of echoes) {
      const from = Math.floor(at * (c ? 1.07 : 0.96) * rate), len = Math.floor(0.035 * rate);
      let v = 0;
      for (let i = 0; i < len && from + i < n; i++) {
        v += ((rnd() * 2 - 1) - v) * 0.22;
        d[from + i] += v * level * Math.exp(-5 * i / len);
      }
    }
    let sum = 0;
    for (let i = 0; i < n; i++) sum += d[i] * d[i];
    const even = 1 / Math.sqrt(sum || 1); // unit energy: the send level alone decides how wet things are
    for (let i = 0; i < n; i++) d[i] *= even;
    yield;
  }
  return b;
}

const spaces = new Map(); // a context that has to be made again finds its rooms ready
/** Hands the finished impulse response to use(). at once: in one go. Otherwise in small bites between frames. */
export function spaceFor(ctx, spec, use, atOnce = false) {
  const key = `${spec.seed}@${spec.seconds}@${ctx.sampleRate}`;
  if (spaces.has(key)) { use(spaces.get(key)); return; }
  const work = shapeSpace(ctx, spec);
  const go = () => {
    const until = performance.now() + 2;
    for (;;) {
      const { done, value } = work.next();
      if (done) { spaces.set(key, value); use(value); return; }
      if (!atOnce && performance.now() > until) { setTimeout(go, 12); return; }
    }
  };
  go();
}
