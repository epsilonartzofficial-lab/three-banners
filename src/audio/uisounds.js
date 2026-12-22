// Interface sounds: relays, copper and short radio tones. Dry, small and close, so they sit in front of the battle
// without being loud. gap is the shortest time between two plays; family shares one gap between related sounds
// (a click on an order and the order event itself must not both speak).

const UI = { sec: 0.4, n: 1, level: -28, gap: 0.03, family: '', rate: 44100 };
const def = (o, make) => ({ ...UI, ...o, make });

// Each banner answers in two notes. The first is its own note in the theme (see music.js).
export const BANNER_NOTES = {
  solmark: { first: 293.66, second: 440, wave: 'triangle', low: 0 },     // D up to A: open and warm
  varn: { first: 220, second: 164.81, wave: 'sawtooth', low: 900 },      // A down to E: heavy
  tidewright: { first: 659.26, second: 987.77, wave: 'sine', low: 0 },   // E up to B: high and clear
  forsworn: { first: 311.13, second: 293.66, wave: 'sine', low: 0 },     // E flat sinking to D: wrong
};

// A relay: contact, bounce, and the little frame it is bolted to.
function relay(k, { t = 0, f = 2300, g = 0.8, body = 0.5 }) {
  k.noise({ t, type: 'bandpass', f0: k.vary(f, 0.04), q: 2, a: 0.0003, d: 0.012, g });
  k.noise({ t: t + 0.005, type: 'bandpass', f0: k.vary(f * 0.62, 0.05), q: 3, a: 0.0003, d: 0.016, g: g * 0.6 });
  k.tone({ t, f0: f * 0.17, f1: f * 0.09, fd: 0.014, a: 0.0005, d: 0.034, g: body });
}

// A tap on a small copper plate.
function copper(k, { t = 0, base = 1240, d = 0.09, g = 0.2 }) {
  k.metal({ t, base, partials: [1, 1.59, 2.52, 3.4], d, g, a: 0.0005 });
}

function answer(k, faction, { t = 0, swap = false, g = 0.3, len = 0.13 }) {
  const b = BANNER_NOTES[faction] || BANNER_NOTES.solmark;
  const notes = swap ? [b.second, b.first] : [b.first, b.second];
  const out = b.low ? k.group({ lp: b.low }) : k;
  notes.forEach((f, i) => {
    const at = t + i * 0.085;
    out.tone({ t: at, wave: b.wave, f0: f, a: 0.006, hold: 0.02, d: len + i * 0.07, g: g * (b.low ? 0.9 : 1) });
    out.tone({ t: at, f0: f * 2, a: 0.004, d: len * 0.6, g: g * 0.22 });
  });
}

export const UI_SOUNDS = {
  click: def({ n: 3, sec: 0.2, level: -28 }, k => { relay(k, {}); copper(k, { t: 0.001, base: 1500, d: 0.05, g: 0.06 }); }),
  hover: def({ n: 3, sec: 0.12, level: -38, gap: 0.05 }, k => { k.noise({ type: 'bandpass', f0: 3100, q: 3, a: 0.0004, d: 0.012, g: 0.6 }); k.tone({ f0: 1300, d: 0.022, g: 0.12 }); }),
  select: def({ n: 3, sec: 0.6, level: -29, gap: 0.09 }, k => { relay(k, { f: 2600, g: 0.5, body: 0.25 }); answer(k, 'solmark', { t: 0.02, g: 0.3 }); }),
  order: def({ n: 3, sec: 0.6, level: -28.5, gap: 0.12, family: 'command' }, k => { relay(k, { f: 1900, g: 0.7, body: 0.5 }); answer(k, 'solmark', { t: 0.015, swap: true, g: 0.3 }); }),
  attack: def({ n: 3, sec: 0.7, level: -26, gap: 0.12, family: 'command' }, k => {
    relay(k, { f: 1500, g: 0.8, body: 0.7 });
    const hard = k.group({ drive: 2, gain: 0.5, lp: 1800 });
    hard.tone({ t: 0.015, wave: 'sawtooth', f0: 220, a: 0.003, hold: 0.02, d: 0.13, g: 0.45 });
    hard.tone({ t: 0.095, wave: 'sawtooth', f0: 146.83, a: 0.003, hold: 0.04, d: 0.24, g: 0.55 });
  }),
  build: def({ n: 3, sec: 0.6, level: -27, gap: 0.12, family: 'command' }, k => {
    for (let i = 0; i < 3; i++) relay(k, { t: i * 0.034, f: 1900 + i * 320, g: 0.45, body: 0.2 });
    k.noise({ t: 0.12, color: 'pink', f0: 1500, f1: 240, fd: 0.04, a: 0.0006, d: 0.09, g: 1.1 });
    k.tone({ t: 0.12, f0: 170, f1: 74, fd: 0.05, d: 0.12, g: 0.7 });
    copper(k, { t: 0.121, base: 587, d: 0.16, g: 0.13 });
  }),
  deny: def({ sec: 0.5, level: -27, gap: 0.18 }, k => {
    const dull = k.group({ lp: 700, gain: 0.8 });
    for (const t of [0, 0.11]) {
      dull.tone({ t, wave: 'square', f0: 116.5, a: 0.002, hold: 0.035, d: 0.05, g: 0.4 });
      dull.tone({ t, wave: 'square', f0: 123.5, a: 0.002, hold: 0.035, d: 0.05, g: 0.3 });
      relay(k, { t, f: 1100, g: 0.4, body: 0.3 });
    }
  }),
  queue: def({ n: 3, sec: 0.3, level: -30, gap: 0.04 }, k => { relay(k, { f: 2500, g: 0.5, body: 0.3 }); copper(k, { t: 0.02, base: 1174.7, d: 0.11, g: 0.16 }); }),
  alert: def({ sec: 1, level: -22, gap: 2.5 }, k => {
    // a horn on a wall, twice; insistent, not shrill
    for (const [t, len] of [[0, 0.1], [0.17, 0.3]]) {
      const horn = k.group({ drive: 1.8, gain: 0.5, lp: 1900 });
      horn.tone({ t, wave: 'sawtooth', f0: 440, detune: -5, a: 0.012, hold: len, d: 0.14, g: 0.4 });
      horn.tone({ t, wave: 'sawtooth', f0: 311.1, detune: 6, a: 0.012, hold: len, d: 0.14, g: 0.4 });
      relay(k, { t, f: 1700, g: 0.5, body: 0.4 });
    }
  }),
  objective: def({ sec: 2.2, level: -25, gap: 0.8 }, k => {
    // the theme, one copper note per banner
    relay(k, { f: 1700, g: 0.4 });
    for (const [t, f, d] of [[0.03, 293.66, 0.9], [0.19, 440, 1], [0.35, 659.26, 1.5]]) {
      k.tone({ t, wave: 'triangle', f0: f, a: 0.004, d: d * 0.8, g: 0.26 });
      k.metal({ t, base: f * 2, partials: [1, 2.01, 2.99], d, g: 0.1 });
    }
  }),
  objective_failed: def({ sec: 1.8, level: -26, gap: 0.8 }, k => {
    relay(k, { f: 1100, g: 0.5 });
    const low = k.group({ lp: 900 });
    for (const [t, f] of [[0.03, 293.66], [0.24, 220], [0.45, 155.56]]) low.tone({ t, wave: 'triangle', f0: f, a: 0.008, hold: 0.05, d: 0.9, g: 0.4 });
  }),
  open: def({ n: 2, sec: 0.5, level: -29, gap: 0.08 }, k => {
    k.noise({ color: 'pink', type: 'bandpass', f0: 420, f1: 1700, fd: 0.13, q: 1.2, a: 0.07, d: 0.09, g: 0.9 });
    relay(k, { t: 0.13, f: 2100, g: 0.6, body: 0.5 });
    copper(k, { t: 0.131, base: 880, d: 0.12, g: 0.08 });
  }),
  close: def({ n: 2, sec: 0.5, level: -30, gap: 0.08 }, k => {
    k.noise({ color: 'pink', type: 'bandpass', f0: 1500, f1: 360, fd: 0.12, q: 1.2, a: 0.03, d: 0.12, g: 0.9 });
    relay(k, { t: 0.11, f: 1500, g: 0.6, body: 0.6 });
  }),
  victory: def({ sec: 5, level: -19, gap: 8, rate: 32000 }, k => {
    // the three notes arrive one after the other and stay
    const brass = k.group({ drive: 1.4, gain: 0.55, lp: 2400 });
    const chord = [[0, 146.83], [0.32, 220], [0.64, 329.63], [0.96, 293.66], [0.96, 440], [0.96, 659.26]]; // no third: it must sit over whatever the score is playing
    for (const [t, f] of chord) for (const cents of [-6, 5]) brass.tone({ t, wave: 'sawtooth', f0: f, detune: cents, a: 0.05, hold: 1.7 - t * 0.6, d: 2.2, g: 0.17 });
    for (const t of [0, 0.96]) {
      k.tone({ t, f0: 98, f1: 52, fd: 0.12, a: 0.002, d: 0.8, g: 0.8 });
      k.noise({ t, color: 'pink', f0: 900, f1: 180, fd: 0.1, a: 0.002, d: 0.25, g: 0.8 });
    }
    k.metal({ t: 0.96, base: 1174.7, partials: [1, 1.5, 2.01, 2.99], d: 2.6, g: 0.05 });
  }),
  defeat: def({ sec: 5.5, level: -21, gap: 8, rate: 32000 }, k => {
    // the theme going down, and the note that should not be there
    const low = k.group({ drive: 1.4, gain: 0.55, lp: 1100 });
    for (const [t, f, hold] of [[0, 329.63, 0.35], [0.5, 220, 0.35], [1, 146.83, 1.4], [1.7, 155.56, 1.1]]) for (const cents of [-7, 6]) low.tone({ t, wave: 'sawtooth', f0: f, detune: cents, a: 0.06, hold, d: 1.8, g: 0.26 });
    k.tone({ t: 1, f0: 70, f1: 34, fd: 0.3, a: 0.004, d: 2, g: 0.8 });
    k.noise({ t: 1, color: 'brown', f0: 300, f1: 80, fd: 1.5, a: 0.02, d: 2.4, g: 0.6 });
  }),
  choice: def({ sec: 3.6, level: -22, gap: 1.5, rate: 32000 }, k => {
    // a bell in an empty hall: two notes left open
    k.metal({ base: 146.83, partials: [1, 2, 2.76, 4.1, 5.4], d: 3.2, g: 0.3, a: 0.003 });
    k.metal({ t: 0.55, base: 220, partials: [1, 2, 2.76, 4.1], d: 2.6, g: 0.2, a: 0.003 });
    k.tone({ f0: 73.4, a: 0.01, d: 2.4, g: 0.4 });
    relay(k, { f: 1300, g: 0.3 });
  }),
  relation_up: def({ sec: 1.2, level: -30, gap: 1.5, family: 'relation' }, k => {
    for (const [t, f] of [[0, 440], [0.13, 659.26]]) { k.tone({ t, wave: 'triangle', f0: f, a: 0.008, hold: 0.03, d: 0.6, g: 0.3 }); copper(k, { t, base: f * 2, d: 0.3, g: 0.06 }); }
  }),
  relation_down: def({ sec: 1.2, level: -30, gap: 1.5, family: 'relation' }, k => {
    const low = k.group({ lp: 1200 });
    for (const [t, f] of [[0, 311.13], [0.14, 220]]) low.tone({ t, wave: 'triangle', f0: f, a: 0.008, hold: 0.05, d: 0.6, g: 0.4 });
  }),
  reclaimed: def({ n: 3, sec: 0.6, level: -36, gap: 1.4 }, k => { // scrap going into the hopper
    for (let i = 0; i < 3; i++) k.metal({ t: i * k.vary(0.06, 0.2), base: k.between(700, 1000) * (1 + i * 0.12), partials: [1, 1.71, 2.63], d: 0.16, g: 0.16 });
    k.noise({ type: 'bandpass', f0: 1100, f1: 2600, fd: 0.2, q: 1.4, a: 0.05, d: 0.2, g: 0.5 });
  }),
  stall: def({ sec: 1.1, level: -28, gap: 12 }, k => {
    // a motor losing its supply
    const low = k.group({ lp: 1000, gain: 0.7 });
    low.tone({ wave: 'sawtooth', f0: 196, f1: 82, fd: 0.55, a: 0.01, hold: 0.1, d: 0.6, g: 0.4 });
    low.tone({ wave: 'sawtooth', f0: 293.66, f1: 123, fd: 0.55, a: 0.01, hold: 0.1, d: 0.5, g: 0.2 });
    relay(k, { t: 0.5, f: 1200, g: 0.6 });
  }),
};

// The radio opening, one per banner: squelch, latch, and who is calling.
for (const faction of Object.keys(BANNER_NOTES)) {
  UI_SOUNDS[`comms_${faction}`] = def({ sec: 0.9, level: -28, gap: 0.35, family: 'comms' }, k => {
    const set = k.group({ hp: 380, lp: 3400 });
    set.noise({ type: 'bandpass', f0: 1900, q: 0.8, a: 0.002, hold: 0.045, d: 0.025, g: 0.42, tear: 0.4, rate: 5 });
    relay(k, { t: 0.055, f: 2000, g: 0.5, body: 0.3 });
    answer(set, faction, { t: 0.1, g: 0.42, len: 0.16 });
    set.noise({ t: 0.36, type: 'bandpass', f0: 2300, q: 0.9, a: 0.01, d: 0.12, g: 0.07 });
  });
}
