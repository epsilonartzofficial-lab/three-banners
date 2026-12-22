// The score. Nothing is looped: a small conductor writes the next bar just before it is needed.
//
// Theme: D, A, E. Three notes, each a fifth from the next, one per banner: Solmark's horn, Varn's bell, Tidewright glass.
// They fit under almost any chord the score uses, so they keep turning up in a new light. When the Forsworn come a
// fourth note, E flat, sits between two of them and spoils it. In the last stand all three are struck together.
import { Fader } from './mixer.js';
import { clamp, spaceFor } from './synth.js';

const rand = (a, b) => a + Math.random() * (b - a);
const chance = p => Math.random() < p;
const pick = list => list[(Math.random() * list.length) | 0];

// Chords by the bass note and the pitch classes above it (C is 0). Most hold D, A and E, or leave room for them.
const CHORDS = {
  dsus: [2, [2, 9, 4]], dm9: [2, [5, 9, 0, 4]], am11: [9, [0, 4, 7, 2]], fmaj: [5, [9, 0, 4, 7]], cadd: [0, [4, 7, 2]],
  g69: [7, [11, 2, 9, 4]], bflat: [10, [2, 5, 9, 4]], em11: [4, [7, 11, 2, 9]], gm9: [7, [10, 2, 5, 9]],
  dmaj: [2, [6, 9, 2, 4]], gmaj: [7, [11, 2, 6, 9]], asus: [9, [2, 4, 9]], bm7: [11, [2, 6, 9]],
  dark: [2, [3, 9, 2]], sunk: [0, [3, 7, 2]], split: [8, [2, 3, 8]], glare: [3, [7, 9, 2]],
};
const PATHS = {
  open: { dm9: ['fmaj', 'g69', 'bflat', 'am11'], fmaj: ['cadd', 'am11', 'dm9', 'g69'], g69: ['dm9', 'am11', 'cadd'], am11: ['fmaj', 'dm9', 'em11'], cadd: ['g69', 'am11', 'dsus'], bflat: ['cadd', 'fmaj', 'dm9'], em11: ['fmaj', 'g69'], dsus: ['bflat', 'g69', 'fmaj'] },
  worry: { dm9: ['bflat', 'gm9', 'dsus'], bflat: ['dm9', 'am11', 'gm9'], gm9: ['dm9', 'bflat', 'am11'], am11: ['dm9', 'bflat'], dsus: ['gm9', 'bflat'] },
  march: { dsus: ['bflat', 'gm9', 'cadd'], bflat: ['cadd', 'gm9', 'dsus'], cadd: ['dsus', 'dm9'], gm9: ['am11', 'bflat'], am11: ['dsus', 'dm9'], dm9: ['bflat', 'gm9'] },
  dread: { dark: ['split', 'sunk', 'dark'], split: ['dark', 'glare'], sunk: ['dark', 'split'], glare: ['dark', 'sunk'] },
  home: { dmaj: ['gmaj', 'bm7', 'asus'], gmaj: ['dmaj', 'asus', 'dmaj'], bm7: ['gmaj', 'asus'], asus: ['dmaj', 'dmaj', 'gmaj'] },
};

// Which instrument carries which banner's note, and where that note lives.
const VOICES = {
  solmark: { ins: 'horn', midi: 62, g: 0.78, wet: 0.42, pan: -0.22 },
  varn: { ins: 'bell', midi: 57, g: 0.66, wet: 0.45, pan: 0.24 },
  tidewright: { ins: 'glass', midi: 76, g: 0.5, wet: 0.6, pan: 0.08 },
  forsworn: { ins: 'broken', midi: 63, g: 0.62, wet: 0.6, pan: 0 },
};

// ---------------------------------------------------------------- one mood playing

class Section {
  constructor(score, name, now) {
    const { ctx } = score;
    this.score = score;
    this.name = name;
    this.mood = MOODS[name];
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.dry.connect(score.level);
    this.wet.connect(score.hall);
    this.fades = [new Fader(this.dry.gain, 0), new Fader(this.wet.gain, 0)];
    for (const f of this.fades) f.go(this.mood.level, this.mood.fadeIn, now);
    this.beat = 60 / this.mood.bpm;
    this.next = now + 0.08;
    this.bar = 0;
    this.live = [];                       // { src, end } so a change of mood can stop everything
    this.memo = {};                       // whatever the mood wants to remember between bars
    this.over = Infinity;
    this.chordEnd = Infinity;             // free lines must be done by then or they sound against the wrong chord
  }

  write(until, now) {
    if (this.over < Infinity) return;
    if (this.next < now - 0.5) this.next = now + 0.05; // the page was asleep: carry on from here, do not catch up
    while (this.next < until) {
      this.mood.bar(this, this.next, this.bar++);
      this.next += this.beat * (this.mood.beats || 4);
    }
    if (this.live.length > 40) this.live = this.live.filter(n => n.end > now);
  }

  leave(seconds, now) {
    if (this.over < Infinity) seconds = Math.min(seconds, Math.max(0.05, this.over - now));
    this.over = now + seconds + 0.1;
    for (const f of this.fades) f.go(0, seconds, now);
    for (const n of this.live) if (n.end > this.over) try { n.src.stop(this.over); } catch { /* already over */ }
  }

  dispose() {
    for (const n of this.live) n.src.disconnect();
    this.live.length = 0;
    this.dry.disconnect();
    this.wet.disconnect();
  }

  // Plays one note on a baked instrument. dur only matters for sustained ones, or to damp a struck one early.
  note(ins, midi, t, { dur = 0, g = 0.3, a = 0, r = 0.6, pan = 0, wet = 0.4, lp = 0 } = {}) {
    const list = this.score.bank.notes.get(ins);
    if (!list) return;
    let best = list[0];
    for (const n of list) if (Math.abs(n.midi - midi) < Math.abs(best.midi - midi)) best = n;
    const { ctx } = this.score, { buffer } = best, rate = 2 ** ((midi - best.midi) / 12), loop = dur > 0 && a > 0;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.loop = loop;
    const amp = ctx.createGain();
    let end;
    if (loop) {
      amp.gain.setValueAtTime(0, t);
      amp.gain.linearRampToValueAtTime(g, t + a);
      amp.gain.setValueAtTime(g, t + Math.max(a, dur));
      amp.gain.setTargetAtTime(0, t + Math.max(a, dur), r / 4);
      end = t + Math.max(a, dur) + r * 1.7;
      src.start(t, Math.random() * buffer.duration);
    } else {
      amp.gain.setValueAtTime(g, t);
      end = t + buffer.duration / rate + 0.02;
      if (dur) {
        amp.gain.setTargetAtTime(0, t + dur, r / 4);
        end = Math.min(end, t + dur + r * 1.7);
      }
      src.start(t);
    }
    src.stop(end);
    let tail = src;
    if (lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0.2;
      f.frequency.setValueAtTime(lp * 0.6, t);
      f.frequency.linearRampToValueAtTime(lp, t + Math.max(0.05, a * 1.3));
      if (loop) f.frequency.linearRampToValueAtTime(lp * 0.55, end);
      tail = tail.connect(f);
    }
    tail = tail.connect(amp);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      tail = tail.connect(p);
    }
    tail.connect(this.dry);
    if (wet) {
      const send = ctx.createGain();
      send.gain.value = wet;
      tail.connect(send).connect(this.wet);
    }
    this.live.push({ src, end });
  }

  // A drum: the note number only chooses between takes.
  hit(ins, t, g, o = {}) { this.note(ins, (Math.random() * 3) | 0, t + rand(-0.006, 0.008), { g: g * rand(0.86, 1.1), wet: 0.3, ...o }); }

  // A banner sounds its note.
  call(banner, t, { oct = 0, g = 1, dur = 0 } = {}) {
    const v = VOICES[banner];
    this.note(v.ins, v.midi + oct * 12, t, { g: v.g * g, wet: v.wet, pan: v.pan, dur, r: 1.2 });
  }

  chord(path) { return this.score.harmony.move(PATHS[path]); }

  // The strings hold the current chord. Players come in one after another and leave the same way.
  pad(t, seconds, { g = 0.2, a = 3.2, r = 3.4, lp = 1300, ins = 'strings', from = 0, wet = 0.5, late = 0.9 } = {}) {
    this.chordEnd = t + seconds;
    this.score.harmony.voices.forEach((midi, i) => {
      if (i < from) return;
      const start = t + rand(0, late), low = i === 0;
      this.note(ins, midi, start, {
        dur: seconds - (start - t) + rand(0, 0.5), a, r, wet, pan: [0, -0.3, 0.32, 0.05][i],
        g: g * [1.05, 0.8, 0.72, 0.6][i] * rand(0.88, 1.08), lp: lp * (low ? 0.55 : rand(0.85, 1.2)),
      });
    });
  }
}

// ---------------------------------------------------------------- harmony, shared so that a change of mood keeps its key

const RANGES = [[36, 47], [50, 61], [57, 68], [64, 76]];

class Harmony {
  constructor() {
    this.name = 'dm9';
    this.voices = [38, 53, 60, 69];
  }
  set(name) {
    this.name = name;
    const [bass, tones] = CHORDS[name], used = new Set(), before = this.voices;
    this.voices = RANGES.map(([lo, hi], i) => {
      let best = 0, cost = Infinity;
      for (let m = lo; m <= hi; m++) {
        const pc = m % 12;
        if (i === 0 ? pc !== bass : !tones.includes(pc)) continue;
        // smallest step wins, a note nobody else has is worth a few semitones, and the last chord must not simply repeat
        const c = Math.abs(m - before[i]) + (used.has(pc) ? 5 : 0) + (m === before[i] ? 1.3 : 0) + rand(0, 1.6);
        if (c < cost) { cost = c; best = m; }
      }
      used.add(best % 12);
      return best;
    });
    return this;
  }
  move(path) {
    const from = path[this.name] ? this.name : Object.keys(path)[0];
    return this.set(path[this.name] ? pick(path[from]) : from);
  }
  // Nearest chord tone to a wished-for pitch.
  near(midi) {
    const tones = CHORDS[this.name][1];
    for (let d = 0; d < 12; d++) for (const m of [midi - d, midi + d]) if (tones.includes(((m % 12) + 12) % 12)) return m;
    return midi;
  }
}

// ---------------------------------------------------------------- phrases

const ORDERS = [['solmark', 'varn', 'tidewright'], ['varn', 'solmark', 'tidewright'], ['tidewright', 'solmark', 'varn'], ['solmark', 'tidewright', 'varn']];

function theme(s, t, { gap = 2, order = ORDERS[0], g = 1, oct = 0 } = {}) {
  order.forEach((b, i) => s.call(b, t + i * gap * s.beat + rand(-0.02, 0.03), { g, oct }));
  return order.length * gap;
}

// A few plucked notes drifting down through the chord: the answer to a call.
function answer(s, t, { from = 74, count = 4, g = 0.3, step = 1 }) {
  let m = from, at = t;
  for (let i = 0; i < count && at < s.chordEnd - 0.4; i++) {
    m = s.score.harmony.near(m);
    s.note('zither', m, at, { g: g * (1 - i * 0.1) * rand(0.85, 1.1), wet: 0.5, pan: rand(-0.35, 0.35) });
    m += pick([-3, -3, -5, -2, 4]);
    at += s.beat * step * pick([1, 1, 1.5, 0.5]);
  }
}

// ---------------------------------------------------------------- the moods
// bar(s, t, n) writes bar n starting at time t. level is the mood's place in the overall balance.

const MOODS = {
  // The hall with four poles, seen from outside. The theme is told plainly here.
  menu: { bpm: 58, level: 1, fadeIn: 2.5, bar(s, t, n) {
    const b = s.beat, turn = n % 8, told = Math.floor(n / 8) % 3;
    if (n % 2 === 0) {
      n === 0 ? s.score.harmony.set('dsus') : s.chord('open');
      s.pad(t, b * 8 - 0.4, { g: 0.24, lp: turn < 4 ? 1900 : 2600 });
    }
    if (turn === 0) s.hit('deep', t, 0.16, { wet: 0.5 });
    if (turn === 0 && told !== 2) theme(s, t + b * (n ? 0 : 2), { gap: 2.5, order: told ? pick(ORDERS) : ORDERS[0] });
    if (turn === 3) answer(s, t, { from: 77, count: 5, g: 0.26 });
    if (turn === 4 && told === 0) { // the horn finishes the sentence
      s.note('horn', 69, t, { g: 0.3, wet: 0.45, dur: b * 2, r: 1, pan: -0.2 });
      s.note('horn', s.score.harmony.near(67), t + b * 2.5, { g: 0.27, wet: 0.45, dur: b, r: 0.8, pan: -0.2 });
      s.note('horn', s.score.harmony.near(64), t + b * 4, { g: 0.32, wet: 0.45, pan: -0.2 });
    }
    if (turn === 6 && chance(0.6)) answer(s, t + b, { from: 69, count: 3, g: 0.2, step: 1.5 });
  } },

  // Building. Mostly air; a phrase now and then, never twice the same way.
  calm: { bpm: 54, level: 1.05, fadeIn: 4, bar(s, t, n) {
    const m = s.memo, b = s.beat;
    if (n === 0) { m.chordIn = 0; m.quiet = 2; m.rest = 5; }
    if (m.chordIn-- <= 0) {
      if (--m.rest <= 0) { // let the basin be silent for a moment
        m.rest = 5 + (rand(0, 4) | 0);
        m.chordIn = 1;
        if (chance(0.6)) s.call('varn', t + b, { oct: -1, g: 0.55 });
        return;
      }
      const bars = pick([3, 3, 4]);
      m.chordIn = bars - 1;
      s.chord('open');
      s.pad(t, bars * 4 * b - 0.8, { g: 0.2, a: 4.2, r: 4.5, lp: rand(1000, 2300), from: chance(0.25) ? 1 : 0, late: 1.8 });
    }
    if (m.quiet-- > 0) return;
    m.quiet = 3 + (rand(0, 4) | 0);
    const kind = Math.random();
    if (kind < 0.34) theme(s, t + rand(0, b), { gap: pick([2, 2.5, 3]), order: pick(ORDERS), g: 0.72 });
    else if (kind < 0.62) answer(s, t + b, { from: pick([69, 74, 77]), count: 3 + (rand(0, 3) | 0), g: 0.24, step: pick([1, 1.5]) });
    else if (kind < 0.84) { s.call(pick(['solmark', 'varn', 'tidewright']), t, { g: 0.62 }); answer(s, t + b * 2.5, { from: 72, count: 3, g: 0.2 }); }
    else { s.note('horn', s.score.harmony.near(57), t, { g: 0.24, wet: 0.5, pan: -0.2 }); if (t + b * 3 < s.chordEnd - 1) s.note('horn', s.score.harmony.near(62), t + b * 3, { g: 0.24, wet: 0.5, pan: -0.2 }); }
  } },

  // Something is on the scope. A slow heartbeat, and the theme never gets its third note.
  tension: { bpm: 66, level: 1.05, fadeIn: 3, bar(s, t, n) {
    const b = s.beat, m = s.memo;
    if (n % 3 === 0) {
      s.chord('worry');
      s.pad(t, b * 12 - 0.5, { g: 0.2, a: 2.6, r: 3, lp: 1000, late: 0.6 });
    }
    if (n % 2 === 0) { s.hit('deep', t, 0.3); s.hit('deep', t + b * 0.52, 0.17); }
    const root = s.score.harmony.voices[0];
    for (let i = 0; i < 8; i++) {
      if (i % 2 && !chance(0.35)) continue;
      s.note('short', root + (i === 6 && chance(0.3) ? 7 : 0), t + i * b / 2 + rand(-0.01, 0.01), { g: 0.15 * (i === 0 ? 1.35 : rand(0.7, 1)), wet: 0.25, lp: 700 });
    }
    if (chance(0.3)) s.hit('tick', t + b * pick([1.5, 2.5, 3.5]), 0.2, { wet: 0.7, pan: rand(-0.7, 0.7) });
    m.wait = (m.wait ?? 2) - 1;
    if (m.wait <= 0) {
      m.wait = 5 + (rand(0, 4) | 0);
      theme(s, t + b, { gap: 1.5, order: pick([['solmark', 'varn'], ['varn', 'solmark'], ['tidewright', 'solmark']]), g: 0.75 });
    }
  } },

  // Fighting. Three-three-two in the low strings, drums that thin out every few bars so the guns have room.
  battle: { bpm: 96, level: 1, fadeIn: 1.4, bar(s, t, n) {
    const b = s.beat, m = s.memo, step = b / 4, block = Math.floor(n / 8), inBlock = n % 8;
    if (n % 4 === 0) {
      s.chord('march');
      s.pad(t, b * 16 - 0.2, { g: 0.17, a: 0.9, r: 1.8, lp: 1500, late: 0.12, wet: 0.35 });
    }
    if (inBlock === 0) {
      m.thin = block % 3 === 2 || (n > 0 && chance(0.15));
      m.beats = pick([[0, 3, 6, 10, 12], [0, 3, 6, 8, 11, 14], [0, 4, 6, 10, 13], [0, 3, 7, 10, 12, 14]]);
      m.theme = !m.thin && chance(0.65);
    }
    const root = s.score.harmony.voices[0], up = root + 12;
    for (let i = 0; i < 8; i++) {
      const accent = i === 0 || i === 3 || i === 6;
      if (!accent && m.thin && chance(0.55)) continue;
      const midi = i === 6 && n % 2 ? root + 7 : i === 3 && chance(0.4) ? up : root;
      s.note('short', midi, t + i * b / 2 + rand(-0.006, 0.008), { g: (accent ? 0.27 : 0.15) * rand(0.88, 1.08), wet: 0.16, lp: accent ? 1500 : 900 });
    }
    if (m.thin) {
      if (inBlock % 2 === 0) s.hit('deep', t, 0.36);
    } else {
      s.hit('deep', t, 0.5);
      for (const i of m.beats) s.hit('drum', t + i * step, i % 4 === 0 ? 0.34 : 0.25, { pan: i % 3 ? 0.2 : -0.2 });
      for (let i = 1; i < 16; i++) if (!m.beats.includes(i) && chance(0.22)) s.hit('skin', t + i * step, 0.17, { pan: rand(-0.5, 0.5) });
      if (inBlock === 7) for (let i = 10; i < 16; i++) s.hit(i > 13 ? 'deep' : 'drum', t + i * step, 0.18 + (i - 10) * 0.035); // turn the corner
    }
    if (m.theme && inBlock === 2) theme(s, t, { gap: 4, g: 0.95, order: pick([ORDERS[0], ORDERS[1]]) });
    if (inBlock === 6 && chance(0.4)) s.note('horn', s.score.harmony.near(57), t, { g: 0.3, wet: 0.35, dur: b * 4, r: 1 });
  } },

  // One of them is standing in the pan. No pulse to hold on to; something counting; and the fourth note.
  dread: { bpm: 48, level: 0.9, fadeIn: 2.2, bar(s, t, n) {
    const b = s.beat, m = s.memo;
    if (n % 3 === 0) {
      n === 0 ? s.score.harmony.set('dark') : s.chord('dread');
      s.pad(t, b * 12, { g: 0.21, a: 3.6, r: 4, lp: 620, late: 1.4, wet: 0.6 });
      s.note('strings', 38, t, { g: 0.24, a: 2.4, dur: b * 12, r: 4, wet: 0.3, lp: 300 });
      if (n) s.pad(t + b * 2, b * 7, { ins: 'choir', g: 0.12, a: 4, r: 4, lp: 1500, from: 2, wet: 0.7, late: 1.6 });
    }
    if (n % 2 === 1) { s.hit('deep', t + rand(0, 0.2), 0.42, { wet: 0.5 }); if (chance(0.6)) s.hit('deep', t + b * 0.7, 0.24, { wet: 0.5 }); }
    if (n % 4 === 0) {
      ['solmark', 'varn', 'tidewright'].forEach((v, i) => s.call(v, t + i * b * 1.6, { g: 0.72, oct: i === 0 ? -1 : 0 }));
      s.call('forsworn', t + b * 3.4, { g: 1.05 });      // breathes in under the third note and lands on top of it
    } else if (n % 4 === 2 && chance(0.7)) {
      s.call('forsworn', t + b, { g: 0.7, oct: -1 });
    }
    // the carrier wave: counting, one fewer each time
    m.count = m.count > 1 ? m.count : 9;
    if (n % 2 === 0) {
      m.count--;
      for (let i = 0; i < m.count; i++) s.note('tick', 0, t + b * 1.1 + i * 0.31, { g: 0.13, wet: 0.9, pan: -0.4 });
    }
  } },

  // Three armies, one line. The notes that never met are struck as one chord, over and over, on bigger ground each time.
  stand: { bpm: 88, level: 0.95, fadeIn: 1.2, bar(s, t, n) {
    const b = s.beat, m = s.memo, turn = n % 8, round = Math.floor(n / 8), step = b / 4;
    if (n % 2 === 0) {
      const line = round % 3 === 2 ? ['gm9', 'bflat', 'cadd', 'dsus'] : ['dsus', 'bflat', 'fmaj', 'cadd'];
      s.score.harmony.set(line[turn / 2]);
      s.pad(t, b * 8 - 0.1, { g: 0.19, a: 0.6, r: 1.6, lp: 2300, late: 0.08, wet: 0.4 });
      if (round % 2 || turn >= 4) s.pad(t, b * 8 - 0.1, { ins: 'choir', g: 0.15, a: 0.9, r: 1.8, lp: 2600, from: 1, late: 0.1, wet: 0.5 });
    }
    if (n % 4 === 0) for (const v of ['solmark', 'varn', 'tidewright']) s.call(v, t, { g: 1.1 });
    if (n % 4 === 0) s.call('varn', t, { g: 0.9, oct: -1 });
    // the long tune, horn and high strings, on every second round
    if (round % 2 === 0) {
      const tune = [[[0, 62, 2], [2, 69, 2]], [[0, 76, 4]], [[0, 74, 3], [3, 72, 1]], [[0, 69, 4]], [[0, 65, 2], [2, 69, 2]], [[0, 76, 3], [3, 77, 1]], [[0, 79, 2], [2, 76, 2]], [[0, 74, 4]]][turn];
      for (const [at, midi, len] of tune) {
        s.note('strings', midi, t + at * b, { g: 0.2, a: 0.14, dur: len * b, r: 0.7, wet: 0.45, lp: 2600 });
        s.note('horn', midi - 12, t + at * b, { g: 0.32, wet: 0.36, dur: len * b, r: 0.5, pan: -0.15 });
      }
    }
    const root = s.score.harmony.voices[0];
    for (let i = 0; i < 8; i++) s.note('short', i % 4 === 3 ? root + 12 : root, t + i * b / 2, { g: i % 4 ? 0.15 : 0.25, wet: 0.16, lp: 1300 });
    m.beats = m.beats && turn ? m.beats : pick([[0, 6, 8, 11, 14], [0, 4, 8, 12, 14], [0, 3, 8, 11, 12]]);
    s.hit('deep', t, 0.52);
    if (turn % 2) s.hit('deep', t + b * 2, 0.4);
    for (const i of m.beats) s.hit('drum', t + i * step, 0.28, { pan: i % 4 ? 0.22 : -0.22 });
    if (turn === 7) for (let i = 8; i < 16; i++) s.hit('drum', t + i * step, 0.14 + (i - 8) * 0.026);
  } },

  // It is down. Two bars of rise, then daylight.
  victory: { bpm: 64, level: 1, fadeIn: 0.8, bar(s, t, n) {
    const b = s.beat, turn = n % 8;
    const rise = ['bflat', 'cadd', 'dmaj'];
    if (n < 6 ? n % 2 === 0 : n % 3 === 0) {
      n < 6 ? s.score.harmony.set(rise[n / 2]) : s.chord('home');
      const early = n < 6;
      s.pad(t, b * (early ? 8 : 12) - 0.3, { g: early ? 0.25 : 0.22, a: early ? 1.2 : 3.4, r: 3, lp: early ? 2600 : 2100, late: early ? 0.1 : 1 });
      if (early) { s.pad(t, b * 8, { ins: 'choir', g: 0.14, a: 1.6, r: 3, lp: 2400, from: 1 }); s.hit('deep', t, 0.42, { wet: 0.5 }); }
    }
    if (n === 4) for (const v of ['solmark', 'varn', 'tidewright']) s.call(v, t, { g: 1.1 });
    if (n > 6 && turn === 1) theme(s, t, { gap: 2.5, g: 0.8, order: pick(ORDERS) });
    if (n > 6 && turn === 5) answer(s, t, { from: 78, count: 5, g: 0.24 });
  } },

  // The salt keeps what falls on it. The theme backwards, alone.
  defeat: { bpm: 46, level: 1, fadeIn: 1.5, bar(s, t, n) {
    const b = s.beat;
    if (n % 3 === 0) {
      s.score.harmony.set(['dm9', 'bflat', 'gm9', 'am11'][(n / 3) % 4]);
      s.pad(t, b * 12 - 0.5, { g: 0.2, a: 4, r: 5, lp: 950, late: 1.5, wet: 0.6 });
    }
    if (n % 6 === 1) {
      s.call('tidewright', t, { g: 0.6 });
      s.call('varn', t + b * 2.5, { g: 0.7 });
      s.call('solmark', t + b * 5, { g: 0.8, oct: -1 });
    }
    if (n % 6 === 4) s.call('forsworn', t, { g: 0.55, oct: -1 });
    if (n % 6 === 0) s.hit('deep', t, 0.3, { wet: 0.6 });
  } },
};

export const MOOD_NAMES = Object.keys(MOODS);

// ---------------------------------------------------------------- the conductor

const AHEAD = 0.7; // seconds of music always written in advance, enough to ride out a slow frame

export class Score {
  constructor(ctx, out, bank) {
    this.ctx = ctx;
    this.bank = bank;
    this.harmony = new Harmony();
    this.level = ctx.createGain();
    this.level.gain.value = 1.2;
    this.level.connect(out);
    this.hall = ctx.createConvolver();    // dry until openSpace
    this.hall.normalize = false;
    this.hall.connect(this.level);
    this.sections = [];
    this.wanted = null;
    this.current = null;
  }

  // A long stone hall; a shorter one on a phone, where every second of it is work for the processor.
  openSpace(small, atOnce) {
    spaceFor(this.ctx, { seconds: small ? 2.6 : 4.2, dark: 3200, build: 0.05, seed: 23, echoes: [[0.031, 0.16], [0.067, 0.12]] }, b => { this.hall.buffer = b; }, atOnce);
  }

  // Ask for a mood. Asking again for the one that is playing does nothing.
  play(mood) {
    if (!MOODS[mood]) mood = null;
    this.wanted = mood;
    this.pump();
  }

  pump(now = this.ctx.currentTime) {
    if (!this.bank.musicReady) return;
    if (this.wanted !== (this.current ? this.current.name : null)) {
      const fade = this.wanted ? clamp(MOODS[this.wanted].fadeIn * 1.35, 1.6, 5) : 2;
      for (const s of this.sections) s.leave(s === this.current ? fade : 0.8, now);
      this.current = this.wanted ? new Section(this, this.wanted, now) : null;
      if (this.current) this.sections.push(this.current);
    }
    for (const s of this.sections) s.write(now + AHEAD, now);
    if (this.sections.some(s => now > s.over)) {
      for (const s of this.sections) if (now > s.over) s.dispose();
      this.sections = this.sections.filter(s => now <= s.over);
    }
  }

  stop(seconds = 0.5, now = this.ctx.currentTime) {
    this.wanted = null;
    for (const s of this.sections) s.leave(seconds, now);
    this.current = null;
  }
}
