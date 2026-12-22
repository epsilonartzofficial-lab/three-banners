// The desk: buses, the basin echo, a compressor and a hard ceiling at the end, and a fixed set of voice strips.
//
//   world voices -> strip (low-pass, gain, pan) -> field -> battle compressor --\
//   big voices   -> strip ------------------------------------------------------> world -\
//   strips' send -> basin echo ------------------------------------------------>/        \
//   interface    -> ui bus --------------------------------------------------------------> glue -> ceiling -> volume -> out
//   music        -> music level -> music duck ------------------------------------------>/
import { clamp, dbToGain, makeSpace } from './synth.js';

export const MAX_VOICES = 28;
const RELEASE = 0.03;           // a stolen voice gets this long to get out of the way
const SPARE = 10;               // strips that may still be letting go while the rest play

// A gain that can be sent somewhere from wherever it is right now, without clicks and without cancelAndHold.
export class Fader {
  constructor(param, value = 1) {
    this.param = param;
    this.from = this.to = value;
    this.t0 = this.t1 = 0;
    param.value = value;
  }
  at(t) {
    if (t >= this.t1) return this.to;
    if (t <= this.t0) return this.from;
    return this.from + (this.to - this.from) * (t - this.t0) / (this.t1 - this.t0);
  }
  go(value, seconds, now) {
    if (value === this.to && now + seconds >= this.t1) return; // already on its way, and no slower than asked
    this.from = this.at(now);
    this.to = value;
    this.t0 = now;
    this.t1 = now + Math.max(0.005, seconds);
    this.param.cancelScheduledValues(0);
    this.param.setValueAtTime(this.from, now);
    this.param.linearRampToValueAtTime(value, this.t1);
  }
}

// Straight up to 0.7, then bends over and never reaches 1, whatever comes in. Input is scaled by 1/4 to fit the curve.
const CEILING = 0.97, KNEE = 0.7, HEADROOM = 4;
function ceilingCurve() {
  const n = 8193, c = new Float32Array(n), room = CEILING - KNEE;
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * HEADROOM, m = Math.abs(x);
    c[i] = Math.sign(x) * (m <= KNEE ? m : KNEE + room * Math.tanh((m - KNEE) / room));
  }
  return c;
}

function compressor(ctx, { threshold, knee, ratio, attack, release }) {
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = threshold;
  c.knee.value = knee;
  c.ratio.value = ratio;
  c.attack.value = attack;
  c.release.value = release;
  return c;
}

// Browsers add make-up gain to every compressor: 0.6 of what a full-scale signal would lose. Take it back out.
function undoMakeup(ctx, { threshold, knee, ratio }) {
  const loss = -(threshold + knee / 2) * (1 - 1 / ratio); // close enough inside the soft knee
  const g = ctx.createGain();
  g.gain.value = dbToGain(-0.6 * loss);
  return g;
}

export class Mixer {
  constructor(ctx) {
    this.ctx = ctx;
    const gain = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };

    this.out = gain();                              // player's volume
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = ceilingCurve();
    const fit = gain(1 / HEADROOM);
    const glueSpec = { threshold: -11, knee: 8, ratio: 5, attack: 0.004, release: 0.18 };
    this.glue = compressor(ctx, glueSpec);
    this.sum = gain();
    this.sum.connect(this.glue).connect(undoMakeup(ctx, glueSpec)).connect(fit).connect(ceiling).connect(this.out).connect(ctx.destination);

    this.world = gain();
    this.worldFade = new Fader(this.world.gain, 1);
    this.world.connect(this.sum);
    this.big = gain();
    this.big.connect(this.world);
    this.field = gain();
    this.fieldDuck = new Fader(this.field.gain, 1);
    const fieldSpec = { threshold: -17, knee: 10, ratio: 2.6, attack: 0.012, release: 0.14 };
    this.fieldComp = compressor(ctx, fieldSpec);
    this.field.connect(this.fieldComp).connect(undoMakeup(ctx, fieldSpec)).connect(this.world);

    this.ui = gain();
    this.ui.connect(this.sum);

    this.music = gain();                            // player's music level
    this.musicDuck = gain();
    this.duck = new Fader(this.musicDuck.gain, 1);
    this.music.connect(this.musicDuck).connect(this.sum);

    this.echo = ctx.createConvolver();              // dry until openSpace
    this.echo.normalize = false;
    const echoTrim = ctx.createBiquadFilter();
    echoTrim.type = 'highpass';
    echoTrim.frequency.value = 110;                 // keep the low end single and tight
    this.echo.connect(echoTrim).connect(this.world);

    this.strips = [];
    for (let i = 0; i < MAX_VOICES + SPARE; i++) this.strips.push(this.strip());
    this.active = 0;
    this.peakVoices = 0;
    this.recover = 0;                               // when a dip should start to lift
    this.recoverTime = 1;
    this.musicRest = 1;                             // where the music sits between dips; lower while paused
  }

  // The basin: slaps off the cliffs, then a dark open tail. Takes some milliseconds, so it is not part of the first click.
  openSpace() {
    this.echo.buffer = makeSpace(this.ctx, {
      seconds: 2.4, dark: 1700, tail: 0.8, build: 0.09, seed: 71,
      echoes: [[0.061, 0.5], [0.137, 0.42], [0.221, 0.36], [0.348, 0.26], [0.51, 0.16]],
    });
  }

  strip() {
    const { ctx } = this;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.3;
    const amp = ctx.createGain();
    amp.gain.value = 0;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const send = ctx.createGain();
    send.gain.value = 0;
    filter.connect(amp);
    const last = pan ? amp.connect(pan) : amp;
    amp.connect(send).connect(this.echo);
    return { filter, amp, pan, send, last, route: null, src: null, name: '', start: 0, end: 0, weight: 0, held: false, leaving: false };
  }

  // Counts what is sounding and forgets what has finished. Call once per frame before starting anything.
  sweep(now) {
    let n = 0;
    for (const s of this.strips) {
      if (!s.src) continue;
      if (!s.held && now >= s.end) this.release(s);
      else if (!s.leaving) n++;
    }
    this.active = n;
    if (n > this.peakVoices) this.peakVoices = n;
    return n;
  }

  release(s) {
    s.src.disconnect();
    s.src = null;
    s.name = '';
    s.held = false;
    s.leaving = false;
  }

  count(name) {
    let n = 0;
    for (const s of this.strips) if (s.src && !s.leaving && s.name === name) n++;
    return n;
  }

  // The quietest, least important voice; only one that matters less than weight may be taken. name limits the search.
  victim(weight, name, now) {
    let best = null, low = weight;
    for (const s of this.strips) {
      if (!s.src || s.leaving || s.held || (name && s.name !== name)) continue;
      const age = clamp((now - s.start) / Math.max(0.1, s.end - s.start), 0, 1);
      const w = s.weight * (1 - age * 0.85);        // a tail is worth less than a fresh hit
      if (w < low) { low = w; best = s; }
    }
    return best;
  }

  drop(s, now, fade = RELEASE) {
    s.leaving = true;
    s.held = false;
    s.end = now + fade + 0.01;
    s.amp.gain.cancelScheduledValues(now);
    s.amp.gain.setTargetAtTime(0, now, fade / 5);
    try { s.src.stop(s.end); } catch { /* it had already finished */ }
    this.active--;
  }

  // Finds a strip for a new voice, or null when nothing playing is worth less.
  claim(name, weight, limit, now) {
    if (limit && this.count(name) >= limit) {
      const v = this.victim(weight, name, now);
      if (!v) return null;
      this.drop(v, now);
    }
    if (this.active >= MAX_VOICES) {
      const v = this.victim(weight, '', now);
      if (!v) return null;
      this.drop(v, now);
    }
    for (const s of this.strips) if (!s.src) return s;
    return null;                                    // everything spare is still letting go: skip, it will not be missed
  }

  // v: { name, buffer, gain, pan, cut, wet, rate, delay, weight, limit, big, loop, attack, damp }
  // damp: start letting go this many seconds in, for when tails would only pile up
  start(v, now) {
    const s = this.claim(v.name, v.weight, v.limit, now);
    if (!s) return null;
    const at = now + (v.delay || 0) + 0.003;
    const route = v.big ? this.big : this.field;
    if (s.route !== route) {
      if (s.route) s.last.disconnect(s.route);
      s.last.connect(route);
      s.route = route;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = v.buffer;
    src.loop = !!v.loop;
    src.playbackRate.value = v.rate || 1;
    src.connect(s.filter);
    s.filter.frequency.cancelScheduledValues(0);
    s.filter.frequency.setValueAtTime(clamp(v.cut, 60, 18000), now);
    if (s.pan) {
      s.pan.pan.cancelScheduledValues(0);
      s.pan.pan.setValueAtTime(clamp(v.pan, -1, 1), now);
    }
    s.send.gain.cancelScheduledValues(0);
    s.send.gain.setValueAtTime(v.wet || 0, now);
    s.amp.gain.cancelScheduledValues(0);
    if (v.attack) {
      s.amp.gain.setValueAtTime(0, now);
      s.amp.gain.setTargetAtTime(v.gain, at, v.attack / 3);
    } else {
      s.amp.gain.setValueAtTime(v.gain, now);
    }
    if (v.loop) src.start(at, Math.random() * v.buffer.duration);
    else src.start(at);
    s.src = src;
    s.name = v.name;
    s.start = at;
    s.end = at + v.buffer.duration / (v.rate || 1) + 0.02;
    if (v.damp) {
      const from = Math.max(0.07, v.damp), tau = from * 0.55;
      s.amp.gain.setTargetAtTime(0, at + from, tau);
      const end = at + from + tau * 6;
      if (end < s.end) { s.end = end; src.stop(end); }
    }
    s.weight = v.weight;
    s.held = !!v.loop;
    s.leaving = false;
    this.active++;
    return s;
  }

  // Follow a moving source.
  steer(s, { gain, pan, cut }, now) {
    s.amp.gain.setTargetAtTime(gain, now, 0.06);
    s.filter.frequency.setTargetAtTime(clamp(cut, 60, 18000), now, 0.06);
    if (s.pan) s.pan.pan.setTargetAtTime(clamp(pan, -1, 1), now, 0.06);
  }

  // Push the music and the small stuff down, then let them back up.
  dip(now, music, field, back) {
    for (const [f, v] of [[this.duck, music], [this.fieldDuck, field]]) {
      if (v >= f.at(now)) continue;
      f.go(v, 0.03, now);
      this.recover = Math.max(this.recover, now + 0.12);
      this.recoverTime = back;
    }
  }

  // Called every frame; ends a dip.
  settle(now) {
    if (!this.recover || now < this.recover) return;
    this.recover = 0;
    this.duck.go(this.musicRest, this.recoverTime, now);
    this.fieldDuck.go(1, this.recoverTime * 0.6, now);
  }

  hush(name, now, fade = 0.06) {
    for (const s of this.strips) if (s.src && !s.leaving && s.name === name) this.drop(s, now, fade);
  }
}
