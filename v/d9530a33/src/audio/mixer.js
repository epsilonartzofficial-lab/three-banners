// The desk: buses, the basin echo, a compressor and a hard ceiling at the end, and a fixed set of voice strips.
//
//   world voices -> strip (low-pass, gain, pan) -> field -> battle compressor --\
//   big voices   -> strip ------------------------------------------------------> world -> [sfx] -\
//   strips' send -> basin echo ------------------------------------------------>/                  \
//   wind, brine, the hum of the base -> air -> [ambience] ------------------------------------------\
//   the radio -> [radio]    interface -> [uiSound] -------------------------------------------------> glue -> ceiling -> [volume] -> out
//   music -> [music] -> music duck ----------------------------------------------------------------->/
// Names in brackets are the player's sliders; level(name, gain) moves them, and 0 is nothing at all.
import { clamp, dbToGain, spaceFor } from './synth.js';

export const MAX_VOICES = 28, PHONE_VOICES = 18;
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
const makeupOf = ({ threshold, knee, ratio }) => dbToGain(0.6 * (threshold + knee / 2) * (1 - 1 / ratio)); // close enough inside the soft knee
function undoMakeup(ctx, spec) {
  const g = ctx.createGain();
  g.gain.value = makeupOf(spec);
  return g;
}
const GLUE = { threshold: -11, knee: 8, ratio: 5, attack: 0.004, release: 0.18 };
const NIGHT = { threshold: -32, knee: 10, ratio: 4, attack: 0.003, release: 0.32, lift: 6 };

export class Mixer {
  constructor(ctx, { voices = MAX_VOICES, levels = {} } = {}) {
    this.ctx = ctx;
    this.voices = voices;
    const gain = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };

    // the player's sliders
    this.sliders = {};
    const slider = name => { const g = gain(); this.sliders[name] = Object.assign(new Fader(g.gain, levels[name] ?? 1), { node: g }); return g; };
    this.out = slider('volume');
    const ceiling = ctx.createWaveShaper();
    ceiling.curve = ceilingCurve();
    const fit = gain(1 / HEADROOM);
    this.glue = compressor(ctx, GLUE);
    this.trim = undoMakeup(ctx, GLUE);
    this.sum = gain();
    const door = gain();                            // shut while the page is away
    this.door = new Fader(door.gain, 1);
    this.sum.connect(this.glue).connect(this.trim).connect(fit).connect(ceiling).connect(this.out).connect(door).connect(ctx.destination);

    this.world = gain();
    this.worldFade = new Fader(this.world.gain, 1);
    this.sfx = slider('sfx');
    this.world.connect(this.sfx).connect(this.sum);
    this.air = gain();
    this.airFade = new Fader(this.air.gain, 1);
    this.air.connect(slider('ambience')).connect(this.sum);
    this.big = gain();
    this.big.connect(this.world);
    this.field = gain();
    this.fieldDuck = new Fader(this.field.gain, 1);
    const fieldSpec = { threshold: -17, knee: 10, ratio: 2.6, attack: 0.012, release: 0.14 };
    this.fieldComp = compressor(ctx, fieldSpec);
    this.field.connect(this.fieldComp).connect(undoMakeup(ctx, fieldSpec)).connect(this.world);

    this.ui = slider('uiSound');
    this.ui.connect(this.sum);
    this.radio = slider('radio');
    this.radio.connect(this.sum);

    this.music = slider('music');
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
    for (let i = 0; i < voices + SPARE; i++) this.strips.push(this.strip());
    this.active = 0;
    this.peakVoices = 0;
    for (const f of [this.duck, this.fieldDuck]) { f.recover = 0; f.back = 1; }        // when a dip should start to lift, and how long that takes
    this.leanTo = 1; this.leanUntil = 0;            // a speaker holds the music here until then, and only the music
    this.musicRest = 1;                             // where the music sits between dips; lower while paused
  }

  level(name, gain, now) { this.sliders[name].go(gain, 0.12, now); }

  // Night sound: the last compressor takes hold much earlier, and everything comes up a little behind it.
  setNight(on) {
    const spec = on ? NIGHT : GLUE, now = this.ctx.currentTime, to = (p, v) => p.setTargetAtTime(v, now, 0.05);
    for (const key of ['threshold', 'knee', 'ratio', 'attack', 'release']) to(this.glue[key], spec[key]);
    to(this.trim.gain, makeupOf(spec) * dbToGain(spec.lift || 0));
  }

  // The basin: slaps off the cliffs, then a dark open tail. Takes some milliseconds, so it is not part of the first click.
  openSpace(small, atOnce) {
    spaceFor(this.ctx, {
      seconds: small ? 1.6 : 2.4, dark: 1700, tail: 0.8, build: 0.09, seed: 71,
      echoes: [[0.061, 0.5], [0.137, 0.42], [0.221, 0.36], [0.348, 0.26], [0.51, 0.16]],
    }, b => { this.echo.buffer = b; }, atOnce);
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
    amp.connect(send);                              // joined to the desk only while it sounds: a strip nobody uses costs nothing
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
    s.last.disconnect(s.route);
    s.send.disconnect();
    s.route = s.src = null;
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
    if (this.active >= this.voices) {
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
    s.last.connect(route);
    s.send.connect(this.echo);
    s.route = route;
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
  steer(s, { gain, pan, cut, rate }, now, tau = 0.06) {
    s.amp.gain.setTargetAtTime(gain, now, tau);
    s.filter.frequency.setTargetAtTime(clamp(cut, 60, 18000), now, tau);
    if (s.pan) s.pan.pan.setTargetAtTime(clamp(pan, -1, 1), now, tau);
    if (rate) s.src.playbackRate.setTargetAtTime(rate, now, tau);
  }

  // Push the music and the small stuff down, then let them back up.
  dip(now, music, field, back) {
    for (const [f, v] of [[this.duck, music], [this.fieldDuck, field]]) {
      if (v >= f.at(now)) continue;
      f.go(v, 0.03, now);
      f.recover = now + 0.12;
      f.back = back;
    }
  }

  // The music makes room for a speaker until he is done, and comes back to this level from a dip in between.
  lean(now, music, until) {
    this.leanTo = music; this.leanUntil = until;
    this.dip(now, music, 1, 1.4);
    this.duck.recover = Math.min(this.duck.recover || Infinity, now + 0.12);
  }

  // Called every frame; ends a dip.
  settle(now) {
    const { duck, fieldDuck } = this, talk = now < this.leanUntil;
    if (duck.recover && now >= duck.recover) { duck.recover = talk ? this.leanUntil : 0; duck.go(talk ? Math.min(this.leanTo, this.musicRest) : this.musicRest, duck.back, now); }
    if (fieldDuck.recover && now >= fieldDuck.recover) { fieldDuck.recover = 0; fieldDuck.go(1, fieldDuck.back * 0.6, now); }
  }

  // Everything on the field stops: the page went away, and nobody wants to hear the end of it an hour later.
  cut(now) { for (const s of this.strips) if (s.src && !s.leaving) this.drop(s, now, 0.02); }

  hush(name, now, fade = 0.06) {
    for (const s of this.strips) if (s.src && !s.leaving && s.name === name) this.drop(s, now, fade);
  }
}
