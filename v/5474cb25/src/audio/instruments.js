// The small orchestra. Sustained instruments are baked as loops at a few pitches and stretched a little to reach the
// rest; struck ones are single notes. Each banner owns one: Solmark the horn, Varn the bell, the Tidewrights glass.

export const mtof = midi => 440 * 2 ** ((midi - 69) / 12);

const HOLD = 7.4; // longer than any loop plus its overhang

// Many players, none of them quite together: that is all an ensemble is.
function players(k, f, { count, wave = 'sawtooth', spread = 9, vibrato = 7, g = 0.2 }) {
  for (let i = 0; i < count; i++) {
    const rate = k.between(4.4, 5.9);
    k.tone({
      t: k.rnd() * 0.04, wave, f0: f, detune: k.between(-spread, spread), a: 0.02, hold: HOLD, d: 0.3, g,
      fm: f * k.between(0.4, 1) * vibrato / 1731, fmEnd: f * vibrato / 3400, ratio: rate / f,
    });
  }
}

export const INSTRUMENTS = {
  strings: { roots: [38, 45, 52, 59, 67, 74], sec: 6, level: -20, loop: true, channels: 2, make: (k, midi) => {
    const f = mtof(midi), top = Math.min(4200, 700 + f * 5);
    for (const pan of [-0.75, 0.75]) {
      const desk = k.group({ pan, lp: top, open: [[0, top * 1.3], [8, top * 1.3]], gain: 0.5 });
      players(desk, f, { count: 5, g: 0.2 });
      if (f < 130) desk.tone({ wave: 'triangle', f0: f, a: 0.02, hold: HOLD, d: 0.3, g: 0.42 }); // a floor under the low desks, whose slow beating is too deep
      desk.noise({ color: 'pink', type: 'bandpass', f0: Math.min(2600, f * 6), q: 0.8, a: 0.02, hold: HOLD, d: 0.3, g: 0.05, tear: 0.4, rate: 0.4 }); // bow hair
    }
  } },
  choir: { roots: [45, 52, 59, 66], sec: 6, level: -20, loop: true, channels: 2, make: (k, midi) => {
    const f = mtof(midi);
    for (const pan of [-0.6, 0.6]) {
      const mouth = k.group({ pan, gain: 0.6 }).formants([[440, 4.5, 1], [820, 6, 0.6], [2450, 7, 0.14], [3100, 8, 0.07]]);
      players(mouth, f, { count: 5, spread: 13, vibrato: 14, g: 0.2 });
      mouth.noise({ color: 'pink', type: 'bandpass', f0: 1200, q: 0.5, a: 0.02, hold: HOLD, d: 0.3, g: 0.07 }); // breath
    }
  } },
  horn: { roots: [50, 57, 62, 69], sec: 4.6, level: -20, make: (k, midi) => {
    const f = mtof(midi);
    const bore = k.group({ drive: 1.3, gain: 0.7, open: [[0, 260 + f * 0.5], [0.16, 700 + f * 2.2], [1.4, 420 + f * 1.6], [3.4, 240 + f * 0.7]] });
    for (const cents of [-5, 4]) bore.tone({ wave: 'sawtooth', f0: f * 0.988, f1: f, fd: 0.07, detune: cents, a: 0.09, hold: 1.5, d: 2.8, g: 0.34, fm: f * 0.0004, fmEnd: f * 0.0045, ratio: 4.9 / f });
    bore.tone({ wave: 'triangle', f0: f, a: 0.07, hold: 1.5, d: 2.6, g: 0.3 });
    k.noise({ color: 'pink', type: 'bandpass', f0: f * 2.2, q: 1.4, a: 0.03, d: 0.16, g: 0.14 });
  } },
  bell: { roots: [33, 45, 57], sec: 6.5, level: -20, make: (k, midi) => {
    // a long bar of mountain iron, struck with felt
    const f = mtof(midi);
    k.metal({ base: f, partials: [1, 2, 2.76, 4.07, 5.41], d: 6, g: 0.4, a: 0.004 });
    k.tone({ f0: f * 1.003, a: 0.01, d: 5, g: 0.2 });
    k.tone({ f0: f * 1.5, a: 0.02, d: 2.6, g: 0.07 });
    k.noise({ color: 'pink', f0: 900, f1: 200, fd: 0.05, a: 0.002, d: 0.09, g: 0.5 });
  } },
  glass: { roots: [64, 76, 86], sec: 4.4, level: -21, make: (k, midi) => {
    const f = mtof(midi);
    for (const [r, g, d] of [[1, 0.5, 3.8], [1.003, 0.25, 3.4], [2, 0.12, 2], [3.01, 0.05, 1.1], [5.2, 0.018, 0.5]]) k.tone({ f0: f * r, a: 0.006, d, g });
    k.noise({ type: 'bandpass', f0: Math.min(6000, f * 4), q: 4, a: 0.001, d: 0.03, g: 0.12 });
  } },
  broken: { roots: [51, 63], sec: 6, level: -20, make: (k, midi) => {
    // the fourth voice: two people a hair apart, breathing in when they should breathe out
    const f = mtof(midi);
    const mouth = k.formants([[390, 5, 1], [760, 7, 0.6], [2100, 9, 0.16]]);
    for (const cents of [-17, 2, 19]) mouth.tone({ wave: 'sawtooth', f0: f, f1: f * 0.985, fd: 5, detune: cents, a: 2, hold: 0.7, d: 3, g: 0.4, fm: f * 0.004, fmEnd: f * 0.011, ratio: 3.3 / f });
    k.tone({ f0: f * 0.5, a: 2.2, hold: 0.4, d: 2.8, g: 0.12 });
    k.noise({ type: 'bandpass', f0: f * 3, f1: f * 5, fd: 2.6, q: 9, a: 2.3, d: 1.6, g: 0.22 });
  } },
  zither: { roots: [50, 62, 74], sec: 3.4, level: -21, make: (k, midi) => {
    // copper strings, plucked with a fingertip
    const f = mtof(midi);
    for (let h = 1; h <= 7; h++) k.tone({ f0: f * h * Math.sqrt(1 + 0.0005 * h * h), a: 0.002, d: 3.1 / h ** 0.7, g: 0.42 / h ** 1.5 });
    k.tone({ f0: f * 1.0025, a: 0.003, d: 2.6, g: 0.2 });
    k.noise({ color: 'pink', type: 'bandpass', f0: f * 5, q: 1, a: 0.0008, d: 0.022, g: 0.3 });
  } },
  short: { roots: [38, 45, 50, 57], sec: 0.7, level: -20, make: (k, midi) => {
    // low strings, bow bounced once
    const f = mtof(midi);
    const desk = k.group({ gain: 0.7, open: [[0, 500 + f * 5], [0.3, 200 + f * 2]] });
    for (const cents of [-9, -3, 4, 10]) desk.tone({ t: k.rnd() * 0.008, wave: 'sawtooth', f0: f, detune: cents, a: 0.012, hold: 0.05, d: 0.42, g: 0.22 });
    k.noise({ color: 'pink', type: 'bandpass', f0: 1300, q: 0.9, a: 0.003, d: 0.05, g: 0.16 });
  } },
  // Drums use roots as take numbers.
  deep: { roots: [0, 1, 2], sec: 2.4, level: -17, make: k => {
    const skin = k.group({ drive: 1.9, gain: 0.8 });
    skin.tone({ f0: k.vary(88, 0.03), f1: 41, fd: 0.13, a: 0.002, d: 1.7, g: 1.1 });
    skin.tone({ f0: 142, f1: 71, fd: 0.09, a: 0.002, d: 0.5, g: 0.35 });
    k.noise({ color: 'pink', f0: 900, f1: 170, fd: 0.07, a: 0.0015, d: 0.16, g: 0.9 });
    k.noise({ t: 0.02, color: 'brown', f0: 240, f1: 80, fd: 0.8, a: 0.03, d: 1.3, g: 0.4 });
  } },
  drum: { roots: [0, 1, 2], sec: 1.1, level: -18, make: k => {
    const skin = k.group({ drive: 1.7, gain: 0.8 });
    const f = k.vary(118, 0.03);
    skin.tone({ f0: f * 1.5, f1: f * 0.62, fd: 0.07, a: 0.0015, d: 0.62, g: 1 });
    skin.tone({ f0: f * 2.3, f1: f * 1.6, fd: 0.05, a: 0.001, d: 0.2, g: 0.3 });
    k.noise({ color: 'pink', f0: 1700, f1: 280, fd: 0.05, a: 0.0008, d: 0.11, g: 0.9 });
  } },
  skin: { roots: [0, 1, 2], sec: 0.4, level: -23, make: k => {
    k.tone({ f0: k.vary(260, 0.05), f1: 170, fd: 0.03, a: 0.001, d: 0.14, g: 0.6 });
    k.noise({ color: 'pink', type: 'bandpass', f0: k.vary(1500, 0.1), f1: 700, fd: 0.04, q: 1, a: 0.0006, d: 0.07, g: 1 });
  } },
  tick: { roots: [0, 1, 2], sec: 0.5, level: -27, make: k => {
    k.metal({ base: k.vary(1975, 0.01), partials: [1, 2.41, 3.9], d: 0.22, g: 0.2, a: 0.0005 });
    k.noise({ type: 'bandpass', f0: 4200, q: 3, a: 0.0004, d: 0.012, g: 0.5 });
  } },
};
