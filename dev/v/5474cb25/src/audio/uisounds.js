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

// What a click on a unit and an order say, in the two notes of whoever plays. The mission is played for Solmark.
const picked = faction => def({ n: 3, sec: 0.6, level: -29, gap: 0.09 }, k => { relay(k, { f: 2600, g: 0.5, body: 0.25 }); answer(k, faction, { t: 0.02, g: 0.3 }); });
const sent = faction => def({ n: 3, sec: 0.6, level: -28.5, gap: 0.12, family: 'command' }, k => { relay(k, { f: 1900, g: 0.7, body: 0.5 }); answer(k, faction, { t: 0.015, swap: true, g: 0.3 }); });
/** The same two for a player of another banner. Baked only when he comes, see Bank.wear. */
export const notesOf = faction => ({ [`select_${faction}`]: picked(faction), [`order_${faction}`]: sent(faction) });

export const UI_SOUNDS = {
  click: def({ n: 3, sec: 0.2, level: -28 }, k => { relay(k, {}); copper(k, { t: 0.001, base: 1500, d: 0.05, g: 0.06 }); }),
  hover: def({ n: 3, sec: 0.12, level: -38, gap: 0.05 }, k => { k.noise({ type: 'bandpass', f0: 3100, q: 3, a: 0.0004, d: 0.012, g: 0.6 }); k.tone({ f0: 1300, d: 0.022, g: 0.12 }); }),
  select: picked('solmark'),
  order: sent('solmark'),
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
  tier2: def({ sec: 2.4, level: -21, gap: 2 }, k => {
    // the doors of the bigger works: two blows on an anvil, and the theme's three notes at once behind them, low and wide
    for (const [t, g] of [[0, 1], [0.26, 1.25]]) {
      k.tone({ t, f0: 118, f1: 44, fd: 0.13, a: 0.002, d: 0.42, g: 0.75 * g }); k.noise({ t, color: 'pink', f0: 1700, f1: 220, fd: 0.09, a: 0.001, d: 0.2, g: 0.8 * g });
      k.metal({ t, base: 293.66, partials: [1, 1.52, 2.43, 3.6], d: 0.8, g: 0.14 * g });
    }
    const horn = k.group({ drive: 1.4, gain: 0.5, lp: 1900 });
    for (const f of [146.83, 220, 293.66]) for (const cents of [-6, 5]) horn.tone({ t: 0.28, wave: 'sawtooth', f0: f, detune: cents, a: 0.05, hold: 0.55, d: 1.1, g: 0.17 });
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

// ---------------------------------------------------------------- the rest of the desk

// A pair of soft reeds, for orders: every order is a relay and two notes, and the notes say which one it was.
function reed(k, notes, { g = 0.3, wave = 'triangle', d = 0.13, lp = 2400 } = {}) {
  const out = k.group({ lp });
  for (const [t, f, more = 1] of notes) out.tone({ t, wave, f0: f, a: 0.005, hold: 0.02, d: d * more, g });
}

Object.assign(UI_SOUNDS, {
  // ------------------------------------------------ menus and panels
  tab: def({ n: 3, sec: 0.16, level: -30 }, k => { relay(k, { f: 2900, g: 0.55, body: 0.22 }); relay(k, { t: 0.03, f: 3500, g: 0.35, body: 0.1 }); }),
  on: def({ n: 2, sec: 0.26, level: -29 }, k => { relay(k, { f: 1900, g: 0.6 }); relay(k, { t: 0.045, f: 2700, g: 0.5, body: 0.2 }); copper(k, { t: 0.046, base: 1174.7, d: 0.09, g: 0.08 }); }),
  off: def({ n: 2, sec: 0.26, level: -30 }, k => { relay(k, { f: 2600, g: 0.5, body: 0.2 }); relay(k, { t: 0.045, f: 1500, g: 0.6 }); copper(k, { t: 0.046, base: 740, d: 0.07, g: 0.07 }); }),
  slide: def({ n: 3, sec: 0.1, level: -37, gap: 0.045 }, k => { k.noise({ type: 'bandpass', f0: 2500, q: 4, a: 0.0004, d: 0.012, g: 0.7 }); k.tone({ f0: 880, d: 0.026, g: 0.2 }); }),
  page: def({ n: 3, sec: 0.42, level: -30, gap: 0.08 }, k => {
    // a sheet of canvas turned over
    k.noise({ color: 'pink', type: 'bandpass', f0: 700, f1: 2300, fd: 0.09, f2: 900, fd2: 0.14, q: 0.8, a: 0.05, d: 0.17, g: 1, tear: 0.5, rate: 3 });
    k.noise({ t: 0.16, color: 'pink', f0: 1300, f1: 300, fd: 0.05, a: 0.002, d: 0.08, g: 0.9 });
  }),
  bound: def({ sec: 0.5, level: -28, gap: 0.1 }, k => { relay(k, { f: 1500, g: 0.8, body: 0.8 }); copper(k, { t: 0.03, base: 880, d: 0.2, g: 0.14 }); copper(k, { t: 0.1, base: 1320, d: 0.24, g: 0.12 }); }),
  launch: def({ sec: 2.4, level: -21, gap: 1.5, rate: 32000 }, k => {
    // the banner goes up: one drum, the horn's fifth
    k.tone({ f0: 104, f1: 44, fd: 0.13, a: 0.002, d: 1, g: 0.9 });
    k.noise({ color: 'pink', f0: 1100, f1: 180, fd: 0.09, a: 0.002, d: 0.24, g: 0.9 });
    const horn = k.group({ drive: 1.4, gain: 0.55, lp: 1900 });
    for (const [t, f] of [[0.04, 146.83], [0.3, 220]]) for (const cents of [-6, 5]) horn.tone({ t, wave: 'sawtooth', f0: f, detune: cents, a: 0.04, hold: 0.5, d: 1.2, g: 0.24 });
  }),
  hint: def({ sec: 0.7, level: -32, gap: 1 }, k => { copper(k, { base: 880, d: 0.34, g: 0.18 }); copper(k, { t: 0.1, base: 1174.7, d: 0.4, g: 0.14 }); }),

  // ------------------------------------------------ the clock
  pause_clock: def({ sec: 0.7, level: -28, gap: 0.12, family: 'clock' }, k => {
    for (let i = 0; i < 3; i++) relay(k, { t: i * (0.05 + i * 0.025), f: 2300 - i * 450, g: 0.6 - i * 0.1 });
    k.tone({ t: 0.2, f0: 150, f1: 74, fd: 0.12, a: 0.003, d: 0.28, g: 0.7 });
  }),
  resume_clock: def({ sec: 0.5, level: -28, gap: 0.12, family: 'clock' }, k => {
    k.tone({ f0: 80, f1: 150, fd: 0.1, a: 0.003, d: 0.16, g: 0.6 });
    for (let i = 0; i < 3; i++) relay(k, { t: 0.05 + i * (0.075 - i * 0.012), f: 1500 + i * 420, g: 0.45 + i * 0.08 });
  }),
  faster: def({ sec: 0.4, level: -29, gap: 0.06, family: 'clock' }, k => { for (let i = 0; i < 4; i++) relay(k, { t: i * (0.062 - i * 0.008), f: 1700 + i * 380, g: 0.55, body: 0.2 }); }),
  slower: def({ sec: 0.5, level: -29, gap: 0.06, family: 'clock' }, k => { for (let i = 0; i < 4; i++) relay(k, { t: i * (0.04 + i * 0.012), f: 2800 - i * 400, g: 0.55, body: 0.2 }); }),

  // ------------------------------------------------ hands on the map
  arm: def({ n: 3, sec: 0.24, level: -30, gap: 0.05, family: 'mode' }, k => { relay(k, { f: 2200, g: 0.6, body: 0.4 }); k.tone({ t: 0.012, wave: 'triangle', f0: 392, f1: 587, fd: 0.05, a: 0.004, d: 0.1, g: 0.2 }); }),
  disarm: def({ n: 2, sec: 0.24, level: -32, gap: 0.05, family: 'mode' }, k => { relay(k, { f: 1600, g: 0.5, body: 0.4 }); k.tone({ t: 0.01, wave: 'triangle', f0: 494, f1: 330, fd: 0.05, a: 0.004, d: 0.09, g: 0.18 }); }),
  deselect: def({ n: 2, sec: 0.14, level: -35, gap: 0.08 }, k => relay(k, { f: 1350, g: 0.6, body: 0.3 })),
  inspect: def({ n: 2, sec: 0.4, level: -31, gap: 0.09 }, k => { relay(k, { f: 2400, g: 0.4, body: 0.2 }); k.group({ hp: 500, lp: 2600 }).tone({ t: 0.02, wave: 'triangle', f0: 523, a: 0.02, hold: 0.05, d: 0.16, g: 0.26, fm: 9, ratio: 0.05 }); }),
  box: def({ n: 2, sec: 0.12, level: -29, gap: 0.1 }, k => { relay(k, { f: 1800, g: 0.7, body: 0.7 }); k.tone({ f0: 210, f1: 130, fd: 0.02, a: 0.001, d: 0.05, g: 0.5 }); }),
  look: def({ n: 3, sec: 0.4, level: -35, gap: 0.3 }, k => k.noise({ color: 'pink', type: 'bandpass', f0: 420, f1: 1250, fd: 0.12, f2: 560, fd2: 0.16, q: 0.9, a: 0.08, d: 0.2, g: 1 })),
  empty: def({ n: 2, sec: 0.3, level: -31, gap: 0.2 }, k => { relay(k, { f: 1200, g: 0.5, body: 0.5 }); k.tone({ t: 0.05, f0: 196, f1: 165, fd: 0.06, a: 0.004, d: 0.1, g: 0.4 }); }),
  group_set: def({ n: 2, sec: 0.6, level: -28, gap: 0.12 }, k => { relay(k, { f: 1700, g: 0.7, body: 0.6 }); relay(k, { t: 0.055, f: 2300, g: 0.6, body: 0.4 }); copper(k, { t: 0.056, base: 587.3, d: 0.26, g: 0.16 }); copper(k, { t: 0.12, base: 880, d: 0.26, g: 0.12 }); }),
  replan: def({ n: 3, sec: 0.4, level: -29, gap: 0.08 }, k => { relay(k, { f: 2500, g: 0.45, body: 0.2 }); copper(k, { t: 0.02, base: 784, d: 0.07, g: 0.12 }); relay(k, { t: 0.09, f: 1700, g: 0.6, body: 0.6 }); copper(k, { t: 0.092, base: 1174.7, d: 0.12, g: 0.15 }); }),   // lifted, and set down
  unqueue: def({ n: 3, sec: 0.3, level: -31, gap: 0.04 }, k => { relay(k, { f: 1900, g: 0.5, body: 0.3 }); copper(k, { t: 0.02, base: 784, d: 0.08, g: 0.14 }); copper(k, { t: 0.055, base: 587.3, d: 0.1, g: 0.12 }); }),

  // ------------------------------------------------ orders. order, attack and build are above
  patrol: def({ n: 2, sec: 0.6, level: -28.5, gap: 0.12, family: 'command' }, k => { relay(k, { f: 1900, g: 0.7 }); reed(k, [[0.015, 440], [0.105, 293.66], [0.195, 440, 1.4]], { d: 0.09 }); }),
  guard: def({ n: 2, sec: 0.6, level: -28.5, gap: 0.12, family: 'command' }, k => { relay(k, { f: 1500, g: 0.7, body: 0.7 }); reed(k, [[0.015, 220, 1.6], [0.02, 293.66, 1.6], [0.11, 146.83, 1.8]], { g: 0.26 }); }),
  repair: def({ n: 2, sec: 0.6, level: -28.5, gap: 0.12, family: 'command' }, k => { for (const t of [0, 0.05, 0.1]) copper(k, { t, base: k.vary(1480, 0.02), d: 0.06, g: 0.16 }); relay(k, { f: 2100, g: 0.5 }); reed(k, [[0.13, 440, 1.5]], { g: 0.24 }); }),
  reclaim: def({ n: 2, sec: 0.6, level: -28, gap: 0.12, family: 'command' }, k => {
    k.noise({ color: 'pink', type: 'bandpass', f0: 2600, f1: 900, fd: 0.14, q: 1, a: 0.004, d: 0.18, g: 1, tear: 0.8, rate: 4 });
    k.metal({ t: 0.09, base: 520, partials: [1, 1.71, 2.63], d: 0.16, g: 0.14 }); reed(k, [[0.1, 293.66, 1.2]], { g: 0.2 });
  }),
  rally: def({ n: 2, sec: 0.6, level: -28.5, gap: 0.12, family: 'command' }, k => { relay(k, { f: 1800, g: 0.7 }); reed(k, [[0.015, 293.66], [0.085, 440], [0.155, 587.3, 1.7]], { d: 0.1, g: 0.26 }); }),
  breach: def({ sec: 1, level: -25, gap: 0.12, family: 'command' }, k => {
    // the coil takes the load
    relay(k, { f: 1400, g: 0.8, body: 0.8 });
    const coil = k.group({ drive: 1.8, gain: 0.5, lp: 2600 });
    coil.tone({ t: 0.02, wave: 'sawtooth', f0: 82, f1: 392, fd: 0.5, a: 0.2, hold: 0.22, d: 0.3, g: 0.36, fm: 22, ratio: 1.01 });
    k.noise({ t: 0.05, type: 'bandpass', f0: 900, f1: 3600, fd: 0.5, q: 3, a: 0.4, d: 0.24, g: 0.4 });
  }),
  stop: def({ n: 2, sec: 0.5, level: -28, gap: 0.12, family: 'command' }, k => { relay(k, { f: 1300, g: 0.8, body: 0.9 }); k.tone({ f0: 190, f1: 92, fd: 0.06, a: 0.002, d: 0.14, g: 0.6 }); reed(k, [[0.03, 220, 0.8]], { g: 0.18 }); }),
  stance: def({ n: 2, sec: 0.3, level: -29, gap: 0.12, family: 'command' }, k => { relay(k, { f: 1700, g: 0.7, body: 0.6 }); relay(k, { t: 0.06, f: 1300, g: 0.6, body: 0.6 }); }),
  pause: def({ n: 2, sec: 0.6, level: -29, gap: 0.12, family: 'command' }, k => { relay(k, { f: 1700, g: 0.6 }); k.group({ lp: 1000 }).tone({ wave: 'sawtooth', f0: 220, f1: 110, fd: 0.22, a: 0.006, d: 0.3, g: 0.34 }); }),
  pause_off: def({ n: 2, sec: 0.6, level: -29, gap: 0.12, family: 'command' }, k => { relay(k, { f: 1900, g: 0.6 }); k.group({ lp: 1200 }).tone({ wave: 'sawtooth', f0: 110, f1: 220, fd: 0.2, a: 0.03, hold: 0.06, d: 0.22, g: 0.34 }); }),
  repeat: def({ n: 2, sec: 0.5, level: -29, gap: 0.12, family: 'command' }, k => { relay(k, { f: 2100, g: 0.6 }); for (let i = 0; i < 4; i++) copper(k, { t: 0.02 + i * 0.05, base: i % 2 ? 1174.7 : 880, d: 0.09, g: 0.13 }); }),
  repeat_off: def({ n: 2, sec: 0.4, level: -30, gap: 0.12, family: 'command' }, k => { relay(k, { f: 1700, g: 0.6 }); copper(k, { t: 0.02, base: 1174.7, d: 0.08, g: 0.13 }); copper(k, { t: 0.075, base: 740, d: 0.12, g: 0.13 }); }),
  upgrade: def({ sec: 0.9, level: -27, gap: 0.12, family: 'command' }, k => {
    for (let i = 0; i < 4; i++) relay(k, { t: i * 0.042, f: 1500 + i * 260, g: 0.5, body: 0.3 });
    reed(k, [[0.17, 220, 2], [0.27, 293.66, 2], [0.37, 440, 2.6]], { g: 0.24 });
  }),
  cancelUpgrade: def({ sec: 0.7, level: -28, gap: 0.12, family: 'command' }, k => { relay(k, { f: 1500, g: 0.7, body: 0.7 }); reed(k, [[0.03, 440], [0.12, 293.66], [0.21, 220, 1.8]], { g: 0.24 }); }),
  destruct_arm: def({ sec: 0.9, level: -24, gap: 0.2 }, k => {
    // a guard lifted off a switch. Two pulses, and it waits for the third
    for (const t of [0, 0.22]) { const s = k.group({ drive: 1.8, gain: 0.5, lp: 1500 }); s.tone({ t, wave: 'square', f0: 233, a: 0.004, hold: 0.07, d: 0.07, g: 0.3 }); s.tone({ t, wave: 'square', f0: 330, a: 0.004, hold: 0.07, d: 0.07, g: 0.24 }); relay(k, { t, f: 1200, g: 0.7, body: 0.7 }); }
  }),
  selfDestruct: def({ sec: 0.6, level: -25, gap: 0.2, family: 'command' }, k => { relay(k, { f: 900, g: 0.9, body: 1 }); k.noise({ t: 0.03, color: 'pink', type: 'bandpass', f0: 700, f1: 3000, fd: 0.24, q: 1.4, a: 0.22, d: 0.05, g: 0.9 }); }),

  // ------------------------------------------------ news
  objective_new: def({ sec: 1.5, level: -26, gap: 0.8 }, k => {
    // the theme's first two notes, left open: something still to do
    relay(k, { f: 1900, g: 0.4 });
    for (const [t, f, d] of [[0.03, 293.66, 0.7], [0.21, 440, 1.1]]) { k.tone({ t, wave: 'triangle', f0: f, a: 0.005, d, g: 0.26 }); k.metal({ t, base: f * 2, partials: [1, 2.01], d: d * 0.8, g: 0.07 }); }
  }),
  contact: def({ sec: 1.3, level: -24, gap: 4 }, k => {
    // the radar has somebody: a sweep comes round and touches metal, twice, the second one nearer
    for (const [t, f, g] of [[0, 1174.7, 0.2], [0.26, 1318.5, 0.32]]) {
      k.tone({ t, f0: f, f1: f * 0.985, fd: 0.3, a: 0.004, hold: 0.03, d: 0.46, g });
      k.tone({ t: t + 0.09, f0: f, a: 0.02, d: 0.3, g: g * 0.25 }); k.metal({ t, base: f * 2, partials: [1, 1.5], d: 0.16, g: g * 0.16 });
    }
    relay(k, { f: 1500, g: 0.35, body: 0.3 });
  }),
  alert_marshal: def({ sec: 1.4, level: -19.5, gap: 2.5, family: 'alarm' }, k => {
    // the horn again, but it is for you: three short, one long
    for (const [t, len] of [[0, 0.06], [0.13, 0.06], [0.26, 0.06], [0.39, 0.42]]) {
      const horn = k.group({ drive: 2, gain: 0.5, lp: 2200 });
      horn.tone({ t, wave: 'sawtooth', f0: 587.3, detune: -5, a: 0.008, hold: len, d: 0.1, g: 0.4 });
      horn.tone({ t, wave: 'sawtooth', f0: 415.3, detune: 6, a: 0.008, hold: len, d: 0.1, g: 0.4 });
      relay(k, { t, f: 1900, g: 0.5 });
    }
  }),
  marshal_low: def({ sec: 2, level: -20, gap: 6, rate: 32000 }, k => {
    // the frame's own warning: a heart, and a tone that will not settle
    for (const t of [0, 0.19, 0.95, 1.14]) k.tone({ t, f0: 82, f1: 44, fd: 0.09, a: 0.004, d: 0.24, g: 0.8 });
    const s = k.group({ drive: 1.6, gain: 0.5, lp: 1700 });
    for (const t of [0.02, 0.97]) { s.tone({ t, wave: 'sawtooth', f0: 466.2, f1: 440, fd: 0.4, a: 0.02, hold: 0.3, d: 0.2, g: 0.3 }); s.tone({ t, wave: 'sawtooth', f0: 311.1, a: 0.02, hold: 0.3, d: 0.2, g: 0.26 }); }
  }),
  lost: def({ n: 2, sec: 1.1, level: -26, gap: 5 }, k => { // a building of ours is gone
    const low = k.group({ lp: 1000 });
    relay(k, { f: 1000, g: 0.6, body: 0.8 });
    for (const [t, f] of [[0.02, 220], [0.2, 146.83]]) low.tone({ t, wave: 'triangle', f0: f, a: 0.008, hold: 0.06, d: 0.6, g: 0.42 });
  }),
  stall_alloy: def({ sec: 1.1, level: -28, gap: 12 }, k => {
    // the hopper runs dry: a rattle with less and less in it
    let t = 0;
    for (let i = 0; i < 7; i++) { k.metal({ t, base: k.between(560, 760) * (1 - i * 0.05), partials: [1, 1.71, 2.63], d: 0.12, g: 0.17 * (1 - i * 0.1) }); t += 0.05 + i * 0.022; }
    k.group({ lp: 900 }).tone({ t: 0.62, wave: 'triangle', f0: 196, f1: 147, fd: 0.14, a: 0.01, hold: 0.04, d: 0.3, g: 0.5 });
  }),
  stall_over: def({ n: 2, sec: 0.9, level: -31, gap: 6 }, k => { k.group({ lp: 1200 }).tone({ wave: 'sawtooth', f0: 98, f1: 196, fd: 0.34, a: 0.12, hold: 0.12, d: 0.4, g: 0.36 }); relay(k, { t: 0.3, f: 1900, g: 0.4 }); copper(k, { t: 0.31, base: 880, d: 0.2, g: 0.1 }); }),
  store_full: def({ sec: 1, level: -30, gap: 45 }, k => { // the last ingot does not fit
    k.metal({ base: 196, partials: [1, 2.02, 2.9, 4.1], d: 0.7, g: 0.24, a: 0.002 }); k.metal({ t: 0.16, base: 196, partials: [1, 2.02, 2.9], d: 0.6, g: 0.15, a: 0.002 });
    k.noise({ t: 0.15, color: 'pink', f0: 1200, f1: 300, fd: 0.06, a: 0.001, d: 0.12, g: 0.6 });
  }),
  factory_idle: def({ n: 2, sec: 0.9, level: -31, gap: 6 }, k => { copper(k, { base: 587.3, d: 0.3, g: 0.16 }); copper(k, { t: 0.16, base: 440, d: 0.44, g: 0.16 }); k.noise({ type: 'bandpass', f0: 3000, f1: 1800, fd: 0.4, q: 0.8, a: 0.03, d: 0.42, g: 0.1 }); }),
  ready: def({ sec: 0.8, level: -29, gap: 2 }, k => { relay(k, { f: 2300, g: 0.5 }); k.tone({ t: 0.01, wave: 'triangle', f0: 440, f1: 880, fd: 0.09, a: 0.02, hold: 0.04, d: 0.42, g: 0.24 }); copper(k, { t: 0.1, base: 1760, d: 0.3, g: 0.05 }); }),
  promoted: def({ sec: 1, level: -32, gap: 4 }, k => { for (const [t, f] of [[0, 587.3], [0.08, 880], [0.16, 1174.7]]) copper(k, { t, base: f, d: 0.4, g: 0.12 }); }),
  countdown: def({ n: 2, sec: 0.3, level: -29, gap: 0.5 }, k => { relay(k, { f: 1500, g: 0.7, body: 0.6 }); k.tone({ f0: 293.66, a: 0.003, d: 0.16, g: 0.2 }); }),
  pact: def({ sec: 3, level: -21, gap: 2, family: 'answer', rate: 32000 }, k => {
    // two of the three notes, struck by two hands
    k.metal({ base: 146.83, partials: [1, 2, 2.76, 4.1], d: 2.6, g: 0.26, a: 0.003 });
    const horn = k.group({ drive: 1.3, gain: 0.55, lp: 2100 });
    for (const [t, f] of [[0.1, 146.83], [0.34, 220], [0.34, 293.66]]) for (const cents of [-5, 5]) horn.tone({ t, wave: 'sawtooth', f0: f, detune: cents, a: 0.05, hold: 0.8, d: 1.4, g: 0.17 });
  }),
  refused: def({ sec: 2.6, level: -21, gap: 2, family: 'answer', rate: 32000 }, k => {
    // a door in a mountain
    k.tone({ f0: 92, f1: 36, fd: 0.2, a: 0.002, d: 1.1, g: 1 });
    k.noise({ color: 'pink', f0: 1500, f1: 160, fd: 0.2, a: 0.002, d: 0.6, g: 1.4 });
    k.metal({ t: 0.004, base: 110, partials: [1, 1.48, 2.23, 3.41], d: 1.4, g: 0.2 });
    k.group({ lp: 700, drive: 1.4, gain: 0.6 }).tone({ t: 0.12, wave: 'sawtooth', f0: 155.6, f1: 146.83, fd: 0.8, a: 0.05, hold: 0.4, d: 1.4, g: 0.26 });
  }),
  betrayal: def({ sec: 3, level: -20.5, gap: 4, family: 'answer', rate: 32000 }, k => {
    // the pact chord with the wrong note in it, and the string goes
    const low = k.group({ drive: 1.6, gain: 0.55, lp: 1300 });
    for (const [f, cents] of [[146.83, -6], [155.56, 5], [220, 0], [233.1, 7]]) low.tone({ wave: 'sawtooth', f0: f, f1: f * 0.94, fd: 1.6, detune: cents, a: 0.01, hold: 0.5, d: 1.9, g: 0.2 });
    k.noise({ color: 'pink', f0: 3800, f1: 300, fd: 0.2, a: 0.001, d: 0.4, g: 1 });
    k.tone({ f0: 98, f1: 38, fd: 0.2, a: 0.002, d: 0.9, g: 0.8 });
  }),
});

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
// The set being switched off again, once somebody has finished talking.
UI_SOUNDS.comms_end = def({ n: 2, sec: 0.2, level: -34, gap: 0.2 }, k => {
  const set = k.group({ hp: 380, lp: 3400 });
  set.noise({ type: 'bandpass', f0: 2100, q: 0.8, a: 0.002, hold: 0.03, d: 0.03, g: 0.4, tear: 0.4, rate: 5 });
  relay(k, { t: 0.05, f: 1500, g: 0.4, body: 0.3 });
});

/** Baked before the music: what the title screen needs. The rest of the desk comes after the instruments. */
export const UI_FIRST = ['click', 'hover', 'open', 'close', 'tab', 'on', 'off', 'slide', 'page', 'launch'];
