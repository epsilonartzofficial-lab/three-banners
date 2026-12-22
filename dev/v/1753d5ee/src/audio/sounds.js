// The battlefield, sound by sound. Each entry is a recipe for the Kit in synth.js plus how it behaves in the mix.
//
//   sec     longest it can last          n       how many different takes are baked
//   level   loudness in dB when close    pri     who wins when voices run out (0 low .. 10 always)
//   limit   voices at once               gap     seconds that must pass between two of them
//   spread  seconds of random lateness allowed when the field is busy, so shots of one tick do not land as one click
//   wet     how much goes to the basin echo
//   loud    carries past what the player can see
//   late    seconds after the event it starts      floor  own news is never quieter than this, however far the camera is
//   big     skips the battle compressor and pushes the music down for a moment
//
// Weight comes from the same four layers every time: a short bright crack, a noise body whose filter closes fast,
// a sine that drops in pitch through a soft clipper (so small speakers hear it too), and a dark tail over the flats.

const FIELD = { sec: 1, n: 3, level: -20, pri: 4, limit: 3, gap: 0.03, spread: 0.03, wet: 0.2, late: 0, floor: 0, loud: false, big: false };
const def = (o, make) => ({ ...FIELD, ...o, make });

// ---------------------------------------------------------------- shared layers

// Fireball and ground shake, used at every size. s stretches it in time, low sets the depth of the thump.
function explosion(k, { s = 1, low = 1, bright = 1, debris = 14, late = 0 }) {
  k.noise({ type: 'highpass', f0: 2400, a: 0.0004, d: 0.022 * s, g: 0.9 * bright });
  k.noise({ color: 'pink', f0: 4200, f1: 900, fd: 0.04 * s, a: 0.0006, d: 0.07 * s, g: 3.4 }); // the punch, kept clear of the clipper
  const body = k.group({ drive: 2.6, gain: 0.8 });
  body.noise({ color: 'pink', f0: 7000 * bright, f1: 360, fd: 0.5 * s, q: 0.9, a: 0.001, d: 0.8 * s, g: 2.4 });
  body.noise({ color: 'pink', type: 'bandpass', f0: 1300 * bright, f1: 320, fd: 0.4 * s, q: 0.6, a: 0.001, d: 0.75 * s, g: 2.4 });
  body.tone({ f0: 150 * low, f1: 36 * low, fd: 0.2 * s, a: 0.001, d: 0.62 * s, g: 1 });
  // the second push, when the air comes back
  k.noise({ t: 0.05 * s, color: 'pink', type: 'bandpass', f0: 560, f1: 170, fd: 0.6 * s, q: 0.7, a: 0.05 * s, d: 0.95 * s, g: 1.5 });
  k.noise({ t: 0.04 * s, color: 'pink', f0: 700, f1: 130, fd: 1.1 * s, a: 0.06 * s, d: 1.7 * s, g: 0.75, tear: 0.35, rate: 0.7 });
  if (debris) k.debris({ t: 0.12 * s, dur: 0.95 * s, count: debris, lo: 500, hi: 2600, g: 0.4, size: 0.022 });
  if (late) k.noise({ t: 0.35 * s, color: 'pink', f0: 420, f1: 110, fd: 1.6 * s, a: 0.35 * s, d: 2.3 * s, g: late, tear: 0.5, rate: 0.5 });
}

// Gun of a given calibre. s 1 is a tank gun.
function gun(k, { s = 1, low = 1, crack = 0.8, tail = 0.8, breech = 0.05 }) {
  k.noise({ type: 'highpass', f0: 2600 / s ** 0.5, a: 0.0004, d: 0.016 * s, g: crack });
  k.noise({ color: 'pink', f0: 5200 / s ** 0.4, f1: 1100, fd: 0.02 * s, a: 0.0005, d: 0.045 * s, g: 2.6 }); // the punch, kept clear of the clipper
  const body = k.group({ drive: 2.4, gain: 0.75 });
  body.noise({ color: 'pink', f0: k.vary(7500 / s ** 0.4, 0.12), f1: 520 / s ** 0.6, fd: 0.13 * s, q: 1, a: 0.0006, d: 0.23 * s, g: 2 });
  body.noise({ type: 'bandpass', f0: 1500 / s ** 0.5, f1: 420 / s ** 0.5, fd: 0.09 * s, q: 0.8, a: 0.0006, d: 0.16 * s, g: 1.3 });
  body.tone({ f0: k.vary(200 * low, 0.05), f1: 52 * low, fd: 0.09 * s, a: 0.001, d: 0.22 * s, g: 0.85 });
  k.noise({ t: 0.012, color: 'pink', type: 'bandpass', f0: 900 / s ** 0.7, f1: 300 / s ** 0.7, fd: 0.45 * s, q: 0.5, a: 0.02, d: 0.8 * s, g: tail });
  if (breech) k.metal({ t: 0.05 * s, base: k.vary(680 / s, 0.06), d: 0.13 * s, g: breech });
}

// ---------------------------------------------------------------- the list

export const SOUNDS = {
  // ------------------------------------------------ weapons
  fire_mg: def({ sec: 0.7, n: 4, level: -25, pri: 2, limit: 3, gap: 0.05, spread: 0.08, wet: 0.14 }, k => {
    const body = k.group({ drive: 1.8, gain: 0.8 });
    let t = 0;
    for (let i = 0; i < 3; i++) {
      const g = 1 - i * 0.14;
      k.noise({ t, type: 'highpass', f0: 2600, a: 0.0004, d: 0.012, g: 0.4 * g });
      body.noise({ t, color: 'pink', type: 'bandpass', f0: k.vary(1500, 0.15), f1: 430, fd: 0.05, q: 0.7, a: 0.0006, d: 0.085, g: 2.1 * g });
      body.tone({ t, f0: k.vary(215, 0.08), f1: 74, fd: 0.045, a: 0.0008, d: 0.08, g: 0.95 * g });
      t += k.vary(0.078, 0.12);
    }
    k.noise({ t: 0.03, color: 'pink', f0: 1300, f1: 260, fd: 0.3, a: 0.03, d: 0.4, g: 0.24 });
  }),
  fire_shell: def({ sec: 1, n: 4, level: -19, pri: 4, limit: 4, gap: 0.04, spread: 0.05 }, k => gun(k, { s: 1 })),
  fire_heavyshell: def({ sec: 1.6, n: 4, level: -16.5, pri: 5, limit: 4, gap: 0.05, spread: 0.04, wet: 0.26 }, k => {
    gun(k, { s: 1.7, low: 0.74, crack: 0.9, tail: 0.95, breech: 0.06 });
    k.noise({ t: 0.03, color: 'pink', f0: 420, f1: 110, fd: 0.7, a: 0.03, d: 1.15, g: 0.6 });
  }),
  fire_cannon: def({ sec: 2, n: 3, level: -15, pri: 7, limit: 2, gap: 0.06, spread: 0, wet: 0.3 }, k => {
    // the Marshal's gun: a heavy shell with a coil winding out behind it
    gun(k, { s: 1.9, low: 0.64, crack: 1, tail: 1, breech: 0.09 });
    k.tone({ wave: 'sawtooth', f0: 1500, f1: 95, fd: 0.16, a: 0.001, d: 0.3, g: 0.16, fm: 120, ratio: 1.51 });
    k.metal({ t: 0.004, base: 236, partials: [1, 1.48, 2.23, 3.41], d: 0.7, g: 0.12 });
    k.noise({ t: 0.03, color: 'pink', f0: 380, f1: 95, fd: 0.9, a: 0.04, d: 1.4, g: 0.7 });
  }),
  fire_arty: def({ sec: 1.8, n: 3, level: -17, pri: 5, limit: 3, gap: 0.07, spread: 0.05, wet: 0.36, loud: true }, k => {
    // a tube, not a rifle: hollow knock, air leaving, and the ground answering late from far off
    const body = k.group({ drive: 2.4, gain: 0.8 });
    body.tone({ f0: k.vary(230, 0.05), f1: 62, fd: 0.13, a: 0.002, d: 0.34, g: 0.9 });
    body.noise({ color: 'pink', type: 'bandpass', f0: 620, f1: 210, fd: 0.18, q: 2.2, a: 0.001, d: 0.42, g: 5 });
    k.noise({ t: 0.01, color: 'pink', type: 'bandpass', f0: 1100, f1: 420, fd: 0.4, q: 0.6, a: 0.015, d: 0.6, g: 0.8 });
    k.noise({ type: 'highpass', f0: 1800, a: 0.0006, d: 0.016, g: 0.3 });
    k.noise({ t: 0.03, type: 'bandpass', f0: 700, f1: 1900, fd: 0.5, q: 1.1, a: 0.08, d: 0.5, g: 0.13 });
    const far = k.vary(0.46, 0.1);
    k.noise({ t: far, color: 'pink', f0: 460, f1: 110, fd: 0.5, a: 0.02, d: 0.95, g: 0.6 });
    k.tone({ t: far, f0: 88, f1: 40, fd: 0.2, a: 0.014, d: 0.42, g: 0.2 });
  }),
  fire_missile: def({ sec: 1.5, n: 3, level: -20, pri: 4, limit: 3, gap: 0.09, spread: 0.05, wet: 0.26 }, k => {
    const body = k.group({ drive: 1.6, gain: 0.85 });
    body.noise({ color: 'pink', f0: 2600, f1: 300, fd: 0.08, a: 0.001, d: 0.14, g: 1.2 }); // ignition
    body.tone({ f0: 130, f1: 54, fd: 0.1, d: 0.18, g: 0.6 });
    body.noise({ t: 0.02, color: 'pink', type: 'bandpass', f0: 520, f1: 2100, fd: 0.24, f2: 620, fd2: 0.8, q: 0.8, a: 0.1, d: 1.05, g: 1.7, tear: 0.45, rate: 2.2 });
    k.noise({ t: 0.03, type: 'highpass', f0: 3800, f1: 2400, fd: 0.6, a: 0.05, d: 0.55, g: 0.1, tear: 0.6, rate: 3 });
    k.noise({ t: 0.04, color: 'pink', f0: 700, f1: 260, fd: 0.9, a: 0.08, d: 1, g: 0.6 });
  }),
  fire_aamissile: def({ sec: 1, n: 3, level: -21, pri: 4, limit: 2, gap: 0.08, spread: 0.05, wet: 0.24 }, k => {
    const body = k.group({ drive: 1.5, gain: 0.8 });
    body.noise({ color: 'pink', f0: 3600, f1: 420, fd: 0.05, a: 0.0008, d: 0.09, g: 1.2 });
    body.tone({ f0: 190, f1: 82, fd: 0.06, d: 0.11, g: 0.5 });
    body.noise({ t: 0.012, type: 'bandpass', f0: 900, f1: 3300, fd: 0.16, f2: 1300, fd2: 0.45, q: 1, a: 0.05, d: 0.62, g: 0.85, tear: 0.4, rate: 3 });
    k.noise({ t: 0.03, color: 'pink', f0: 900, f1: 260, fd: 0.6, a: 0.05, d: 0.65, g: 0.45 });
  }),
  fire_flak: def({ sec: 0.7, n: 4, level: -22.5, pri: 3, limit: 3, gap: 0.05, spread: 0.06, wet: 0.24 }, k => {
    // two barrels, a breath apart
    for (const t of [0, k.vary(0.055, 0.15)]) {
      const g = t ? 0.8 : 1;
      k.noise({ t, type: 'highpass', f0: 2800, a: 0.0003, d: 0.01, g: 0.6 * g });
      const body = k.group({ drive: 2.2, gain: 0.75 * g });
      body.noise({ t, color: 'pink', type: 'bandpass', f0: 1900, f1: 520, fd: 0.05, q: 0.7, a: 0.0005, d: 0.1, g: 2.2 });
      body.tone({ t, f0: 260, f1: 88, fd: 0.05, d: 0.1, g: 0.9 });
    }
    k.noise({ t: 0.04, color: 'pink', type: 'bandpass', f0: 1100, f1: 340, fd: 0.35, q: 0.6, a: 0.02, d: 0.5, g: 0.36 });
  }),
  fire_bomb: def({ sec: 1.9, n: 2, level: -26, pri: 4, limit: 2, gap: 0.15, spread: 0, wet: 0.2 }, k => {
    // rack release, then the whistle
    k.metal({ base: 300, d: 0.1, g: 0.22 });
    k.noise({ color: 'pink', f0: 700, f1: 200, fd: 0.08, d: 0.12, g: 0.6 });
    const top = k.vary(1650, 0.05);
    k.tone({ t: 0.1, f0: top, f1: top * 0.44, fd: 1.6, a: 0.7, hold: 0.6, d: 0.3, g: 0.13, fm: 16, ratio: 0.006 });
    k.tone({ t: 0.1, f0: top * 1.504, f1: top * 0.66, fd: 1.6, a: 0.9, hold: 0.4, d: 0.3, g: 0.035 });
    k.noise({ t: 0.1, type: 'bandpass', f0: top, f1: top * 0.44, fd: 1.6, q: 7, a: 0.8, hold: 0.5, d: 0.3, g: 0.5 });
  }),
  fire_needle: def({ sec: 0.7, n: 4, level: -23, pri: 4, limit: 3, gap: 0.06, spread: 0.05, wet: 0.34 }, k => {
    // Forsworn: something between a blown bottle and a snapped bone
    k.noise({ type: 'bandpass', f0: 3400, q: 3, a: 0.0004, d: 0.02, g: 1.1 });
    k.tone({ f0: k.vary(3100, 0.08), f1: 640, fd: 0.07, a: 0.0008, d: 0.15, g: 0.34, fm: 900, ratio: 1.43 });
    k.tone({ f0: k.vary(420, 0.05), f1: 130, fd: 0.09, a: 0.001, d: 0.17, g: 0.5 });
    k.noise({ t: 0.03, type: 'bandpass', f0: 1200, f1: 2700, fd: 0.3, q: 4, a: 0.06, d: 0.42, g: 0.5 });
  }),
  fire_lance: def({ sec: 1.2, n: 3, level: -20, pri: 5, limit: 3, gap: 0.07, spread: 0.05, wet: 0.36 }, k => {
    // an exhaled spear: two mouth-shaped resonances over a falling voice
    const f = k.vary(1, 0.05);
    for (const [centre, q, g] of [[620, 4, 4.2], [1180, 6, 3]]) {
      k.noise({ type: 'bandpass', f0: centre * f, f1: centre * f * 0.55, fd: 0.34, q, a: 0.004, d: 0.42, g });
    }
    const body = k.group({ drive: 3, gain: 0.6, lp: 1500 });
    body.tone({ wave: 'sawtooth', f0: 196 * f, f1: 74, fd: 0.24, a: 0.003, d: 0.4, g: 0.7 });
    body.tone({ f0: 124, f1: 46, fd: 0.16, a: 0.002, d: 0.3, g: 0.45 });
    k.noise({ type: 'highpass', f0: 2600, a: 0.0005, d: 0.02, g: 0.5 });
    k.noise({ t: 0.05, type: 'bandpass', f0: 3600, f1: 900, fd: 0.6, q: 1.6, a: 0.05, d: 0.8, g: 0.4 });
  }),
  fire_stomp: def({ sec: 2.8, n: 2, level: -12.5, pri: 9, limit: 1, gap: 0.5, spread: 0, wet: 0.36, loud: true, big: true }, k => {
    // the Hierarch puts a foot down
    const body = k.group({ drive: 3.2, gain: 0.95 });
    body.tone({ f0: 100, f1: 30, fd: 0.28, a: 0.004, d: 0.95, g: 1 });
    body.noise({ color: 'pink', f0: 1500, f1: 190, fd: 0.35, a: 0.003, d: 0.8, g: 2.6 });
    k.noise({ color: 'pink', type: 'bandpass', f0: 1100, f1: 320, fd: 0.25, q: 0.6, a: 0.002, d: 0.45, g: 2 });
    k.noise({ t: 0.09, color: 'pink', f0: 520, f1: 110, fd: 1.4, a: 0.1, d: 2.1, g: 0.9, tear: 0.5, rate: 0.6 });
    k.debris({ t: 0.08, dur: 1.3, count: 34, lo: 280, hi: 1900, g: 0.6, size: 0.03 });
  }),
  fire_breach: def({ sec: 3.4, n: 2, level: -10.5, pri: 9, limit: 1, gap: 0.3, spread: 0, wet: 0.42, loud: true, big: true }, k => {
    // everything the coil had, at once
    k.noise({ type: 'highpass', f0: 1800, a: 0.0004, d: 0.05, g: 1 });
    const body = k.group({ drive: 3.4, gain: 0.95 });
    body.noise({ color: 'pink', f0: 9500, f1: 360, fd: 0.55, q: 1, a: 0.001, d: 0.95, g: 2.6 });
    body.noise({ color: 'pink', type: 'bandpass', f0: 1700, f1: 380, fd: 0.5, q: 0.6, a: 0.001, d: 0.9, g: 2.2 });
    body.tone({ f0: 170, f1: 31, fd: 0.32, a: 0.001, d: 1.1, g: 0.95 });
    const coil = k.group({ drive: 2, gain: 0.42 });
    coil.tone({ wave: 'sawtooth', f0: 2300, f1: 64, fd: 0.62, a: 0.001, d: 0.95, g: 0.55, fm: 420, ratio: 1.013 });
    coil.tone({ wave: 'square', f0: 1140, f1: 49, fd: 0.7, a: 0.001, d: 0.85, g: 0.3 });
    k.noise({ t: 0.06, color: 'pink', f0: 800, f1: 110, fd: 2, a: 0.08, d: 2.9, g: 1.1, tear: 0.45, rate: 0.6 });
    k.noise({ t: 0.1, type: 'bandpass', f0: 4200, f1: 1500, fd: 0.9, q: 1.4, a: 0.02, d: 1.2, g: 0.6, tear: 0.95, rate: 1.6 });
  }),

  // ------------------------------------------------ hits
  hit_tick: def({ sec: 0.25, n: 5, level: -33, pri: 1, limit: 2, gap: 0.07, spread: 0.08, wet: 0.08 }, k => {
    k.metal({ base: k.between(900, 1500), partials: [1, 1.71, 2.63], d: k.between(0.05, 0.1), g: 0.2 });
    k.noise({ color: 'pink', type: 'bandpass', f0: 1600, f1: 600, fd: 0.03, q: 1, a: 0.0004, d: 0.05, g: 1 });
    k.tone({ f0: 240, f1: 110, fd: 0.03, d: 0.05, g: 0.3 });
  }),
  hit_plate: def({ sec: 0.8, n: 4, level: -23.5, pri: 3, limit: 3, gap: 0.05, spread: 0.06, wet: 0.16 }, k => {
    const body = k.group({ drive: 2, gain: 0.8 });
    body.noise({ color: 'pink', f0: 5200, f1: 480, fd: 0.09, a: 0.0006, d: 0.19, g: 2.4 });
    body.tone({ f0: 175, f1: 66, fd: 0.07, d: 0.15, g: 0.6 });
    k.metal({ base: k.between(360, 480), d: 0.34, g: 0.2 });
    k.debris({ t: 0.05, dur: 0.35, count: 6, lo: 1200, hi: 3800, g: 0.14, size: 0.014 });
  }),
  hit_heavy: def({ sec: 1.2, n: 4, level: -20, pri: 4, limit: 3, gap: 0.06, spread: 0.05, wet: 0.2 }, k => {
    const body = k.group({ drive: 2.6, gain: 0.85 });
    body.noise({ color: 'pink', f0: 5200, f1: 330, fd: 0.18, a: 0.0008, d: 0.36, g: 2.6 });
    body.tone({ f0: 135, f1: 46, fd: 0.11, d: 0.28, g: 0.75 });
    k.metal({ base: k.between(190, 250), partials: [1, 1.52, 2.31, 3.18, 4.4], d: 0.6, g: 0.16 });
    k.debris({ t: 0.07, dur: 0.6, count: 10, lo: 700, hi: 3000, g: 0.16, size: 0.02 });
  }),
  hit_dirt: def({ sec: 0.9, n: 4, level: -25, pri: 2, limit: 3, gap: 0.06, spread: 0.07, wet: 0.14 }, k => {
    const body = k.group({ drive: 1.8, gain: 0.85 });
    body.noise({ color: 'pink', f0: 1700, f1: 240, fd: 0.13, a: 0.0015, d: 0.3, g: 2.6 });
    body.tone({ f0: 124, f1: 50, fd: 0.08, a: 0.0015, d: 0.17, g: 0.6 });
    k.debris({ t: 0.04, dur: 0.55, count: 16, lo: 380, hi: 1900, g: 0.45, size: 0.016 }); // clods coming down
  }),
  hit_shield: def({ sec: 0.8, n: 4, level: -23, pri: 3, limit: 3, gap: 0.06, spread: 0.06, wet: 0.24 }, k => {
    // a slap on a taut electric skin
    k.noise({ type: 'bandpass', f0: 3000, f1: 850, fd: 0.09, q: 1.4, a: 0.0006, d: 0.13, g: 1.1 });
    k.tone({ f0: k.vary(760, 0.06), f1: 290, fd: 0.22, a: 0.001, d: 0.42, g: 0.42, fm: 520, ratio: 2.76 });
    k.tone({ f0: 160, f1: 74, fd: 0.12, a: 0.001, d: 0.24, g: 0.5 });
    k.noise({ t: 0.03, type: 'bandpass', f0: 2100, f1: 3400, fd: 0.4, q: 5, a: 0.02, d: 0.42, g: 0.4, tear: 0.9, rate: 2.5 });
  }),
  hit_water: def({ sec: 1.1, n: 3, level: -24, pri: 2, limit: 2, gap: 0.08, spread: 0.06, wet: 0.2 }, k => {
    k.tone({ f0: 160, f1: 58, fd: 0.12, a: 0.003, d: 0.22, g: 0.45 });
    k.noise({ color: 'pink', type: 'bandpass', f0: 480, f1: 1900, fd: 0.24, f2: 900, fd2: 0.5, q: 0.8, a: 0.03, d: 0.75, g: 1.5 });
    k.debris({ t: 0.22, dur: 0.75, count: 24, lo: 900, hi: 3400, g: 0.16, size: 0.012 });
  }),
  hit_shard: def({ sec: 0.8, n: 4, level: -25, pri: 3, limit: 3, gap: 0.06, spread: 0.06, wet: 0.3 }, k => {
    // Forsworn needles and lances breaking on something
    k.metal({ base: k.between(1500, 2100), partials: [1, 1.37, 1.92, 2.71], d: 0.26, g: 0.13 });
    k.noise({ type: 'bandpass', f0: 2600, f1: 900, fd: 0.06, q: 0.9, a: 0.0005, d: 0.12, g: 1.5 });
    k.noise({ color: 'pink', f0: 1500, f1: 300, fd: 0.08, a: 0.001, d: 0.16, g: 0.9 });
    k.tone({ f0: 180, f1: 70, fd: 0.09, d: 0.15, g: 0.28 });
    k.debris({ t: 0.03, dur: 0.4, count: 9, lo: 2200, hi: 5200, g: 0.14, size: 0.012 });
  }),
  burst_flak: def({ sec: 1, n: 4, level: -24, pri: 2, limit: 3, gap: 0.07, spread: 0.08, wet: 0.36 }, k => {
    const body = k.group({ drive: 1.8, gain: 0.8, lp: 2600 });
    body.noise({ color: 'pink', f0: 3400, f1: 430, fd: 0.11, a: 0.001, d: 0.26, g: 2.3 });
    body.tone({ f0: 180, f1: 80, fd: 0.07, d: 0.13, g: 0.45 });
    k.noise({ t: 0.03, color: 'pink', type: 'bandpass', f0: 760, f1: 260, fd: 0.5, q: 0.7, a: 0.03, d: 0.75, g: 0.9, tear: 0.5, rate: 1.2 });
  }),

  // ------------------------------------------------ explosions
  boom_small: def({ sec: 1.8, n: 4, level: -18, pri: 5, limit: 4, gap: 0.06, spread: 0.05, wet: 0.28 }, k => explosion(k, { s: 0.62, low: 1.15, debris: 12 })),
  boom_medium: def({ sec: 2.8, n: 4, level: -14.5, pri: 6, limit: 3, gap: 0.08, spread: 0.04, wet: 0.34, loud: true }, k => explosion(k, { s: 1.1, low: 0.92, debris: 20 })),
  boom_large: def({ sec: 4.6, n: 3, level: -11, pri: 8, limit: 2, gap: 0.12, spread: 0, wet: 0.42, loud: true, big: true }, k => explosion(k, { s: 1.75, low: 0.78, debris: 34, late: 0.55 })),
  bomb_blast: def({ sec: 2.8, n: 3, level: -14, pri: 6, limit: 2, gap: 0.1, spread: 0.03, wet: 0.36, loud: true }, k => {
    explosion(k, { s: 1, low: 0.85, bright: 1.35, debris: 26 });
    k.noise({ t: 0.004, type: 'bandpass', f0: 1500, f1: 420, fd: 0.16, q: 0.8, a: 0.001, d: 0.24, g: 0.8 });
  }),
  blast_commander: def({ sec: 8, n: 1, level: -7.5, pri: 10, limit: 1, gap: 1, spread: 0, wet: 0.55, loud: true, big: true }, k => {
    // a white crack, a held breath, then the whole shelf moves
    k.noise({ type: 'highpass', f0: 1200, a: 0.0004, d: 0.09, g: 1 });
    k.noise({ t: 0.02, type: 'bandpass', f0: 500, f1: 3200, fd: 0.13, q: 1.2, a: 0.12, d: 0.03, g: 0.5 });
    const body = k.group({ drive: 3.6, gain: 0.95 });
    const t = 0.16;
    body.noise({ t, color: 'pink', f0: 9500, f1: 320, fd: 1.5, q: 0.9, a: 0.002, d: 2.5, g: 3 });
    body.noise({ t, color: 'pink', type: 'bandpass', f0: 1700, f1: 300, fd: 1.3, q: 0.6, a: 0.002, d: 2.4, g: 2.6 });
    body.tone({ t, f0: 130, f1: 27, fd: 0.7, a: 0.003, d: 2.6, g: 1 });
    k.noise({ t: t + 0.1, color: 'pink', f0: 900, f1: 90, fd: 4, a: 0.25, d: 6.4, g: 1.3, tear: 0.5, rate: 0.45 });
    k.noise({ t: t + 0.05, color: 'pink', type: 'bandpass', f0: 620, f1: 170, fd: 2, q: 0.6, a: 0.12, d: 3.4, g: 1.8 });
    k.debris({ t: t + 0.4, dur: 3.2, count: 60, lo: 260, hi: 2400, g: 0.55, size: 0.035 });
    for (const [at, low] of [[1.05, 1], [1.8, 0.8], [2.5, 0.9]]) { // cells cooking off
      k.noise({ t: t + k.vary(at, 0.08), color: 'pink', f0: 1500, f1: 150, fd: 0.3, a: 0.004, d: 0.75, g: 0.6 });
      k.tone({ t: t + k.vary(at, 0.08), f0: 105 * low, f1: 34, fd: 0.24, a: 0.004, d: 0.6, g: 0.42 });
    }
  }),
  unmake: def({ sec: 2.6, n: 3, level: -18, pri: 6, limit: 2, gap: 0.15, spread: 0.03, wet: 0.5 }, k => {
    // a Forsworn soldier ending: no fuel, no fire, only breath and glass
    k.noise({ color: 'pink', f0: 3200, f1: 260, fd: 0.25, a: 0.001, d: 0.5, g: 1.8 });
    k.tone({ f0: 112, f1: 42, fd: 0.22, a: 0.002, d: 0.5, g: 0.5 });
    for (const [f, g] of [[430, 4.5], [960, 3], [2350, 1]]) k.noise({ t: 0.04, type: 'bandpass', f0: f * 1.3, f1: f * 0.6, fd: 1.4, q: 9, a: 0.16, d: 1.7, g });
    k.metal({ t: 0.02, base: k.between(1250, 1600), partials: [1, 1.37, 1.92, 2.71], d: 0.5, g: 0.06 });
    k.debris({ t: 0.05, dur: 0.9, count: 18, lo: 1800, hi: 4600, g: 0.1, size: 0.014 });
  }),
  wreck: def({ sec: 2.2, n: 4, level: -24, pri: 3, limit: 2, gap: 0.2, spread: 0.05, wet: 0.24, late: 0.16 }, k => {
    // plate settling: a groan, then several unwilling clanks
    const groan = k.group({ drive: 2, gain: 0.55, lp: 1100 });
    groan.tone({ t: 0.05, wave: 'sawtooth', f0: k.vary(74, 0.15), f1: 47, fd: 0.8, a: 0.12, d: 0.95, g: 0.5, fm: 22, ratio: 0.37 });
    let t = 0.02;
    for (let i = 0; i < 6; i++) {
      const base = k.between(150, 420), g = 0.3 * (1 - i * 0.12);
      k.metal({ t, base, d: k.between(0.18, 0.5), g });
      k.noise({ t, color: 'pink', f0: 1700, f1: 240, fd: 0.06, a: 0.001, d: 0.13, g: g * 2.4 });
      t += k.between(0.07, 0.3);
    }
    k.debris({ t: 0.2, dur: 1.2, count: 18, lo: 900, hi: 3200, g: 0.1, size: 0.014 });
  }),

  // ------------------------------------------------ shields, machines, arrivals
  shield_down: def({ sec: 1.7, n: 2, level: -19, pri: 6, limit: 2, gap: 0.2, spread: 0, wet: 0.36 }, k => {
    k.noise({ type: 'bandpass', f0: 4200, f1: 700, fd: 0.2, q: 1, a: 0.001, d: 0.3, g: 0.9 });
    k.tone({ f0: 980, f1: 62, fd: 0.8, a: 0.004, d: 1.05, g: 0.5, fm: 380, ratio: 1.5 });
    k.tone({ wave: 'triangle', f0: 640, f1: 41, fd: 0.95, a: 0.004, d: 1.1, g: 0.5 });
    k.tone({ f0: 130, f1: 46, fd: 0.2, a: 0.002, d: 0.45, g: 0.55 });
    k.noise({ t: 0.1, type: 'bandpass', f0: 2600, f1: 1300, fd: 0.8, q: 3, a: 0.02, d: 0.95, g: 0.5, tear: 1, rate: 1.4 });
  }),
  shield_up: def({ sec: 1.5, n: 2, level: -28.5, pri: 4, limit: 2, gap: 0.2, spread: 0, wet: 0.3 }, k => {
    k.tone({ wave: 'triangle', f0: 82, f1: 293, fd: 0.55, a: 0.3, hold: 0.15, d: 0.7, g: 0.5 });
    k.tone({ f0: 164, f1: 587, fd: 0.55, a: 0.4, hold: 0.1, d: 0.6, g: 0.16, fm: 60, ratio: 2 });
    k.noise({ type: 'bandpass', f0: 500, f1: 2400, fd: 0.6, q: 3, a: 0.45, d: 0.6, g: 0.4 });
    k.noise({ t: 0.56, type: 'bandpass', f0: 2600, q: 2, a: 0.001, d: 0.05, g: 0.4 }); // the skin closing
  }),
  blink: def({ sec: 1.5, n: 3, level: -20.5, pri: 6, limit: 2, gap: 0.12, spread: 0, wet: 0.5 }, k => {
    // the air is pulled in, snaps shut, and something is standing there
    k.noise({ type: 'bandpass', f0: 500, f1: 3600, fd: 0.2, q: 2, a: 0.2, d: 0.02, g: 1.1 });
    k.tone({ f0: 90, f1: 620, fd: 0.2, a: 0.19, d: 0.02, g: 0.3 });
    const t = 0.215;
    k.noise({ t, type: 'highpass', f0: 2200, a: 0.0004, d: 0.02, g: 0.9 });
    const body = k.group({ drive: 2.4, gain: 0.8 });
    body.tone({ t, f0: 165, f1: 48, fd: 0.14, a: 0.001, d: 0.36, g: 0.7 });
    body.noise({ t, color: 'pink', f0: 3400, f1: 300, fd: 0.18, a: 0.001, d: 0.36, g: 2.2 });
    k.metal({ t, base: k.vary(1040, 0.05), partials: [1, 1.37, 1.92, 2.71], d: 0.7, g: 0.07 });
    k.noise({ t: t + 0.02, type: 'bandpass', f0: 1500, f1: 500, fd: 0.8, q: 8, a: 0.03, d: 1.1, g: 1.4 });
  }),
  drop: def({ sec: 7.5, n: 2, level: -8.5, pri: 10, limit: 2, gap: 0.6, spread: 0, wet: 0.5, loud: true, big: true }, k => {
    // it outran its own noise: the hit first, then the sky it tore on the way down
    k.noise({ type: 'highpass', f0: 1500, a: 0.0004, d: 0.06, g: 1.2 });
    k.noise({ color: 'pink', f0: 3600, f1: 700, fd: 0.09, a: 0.0006, d: 0.16, g: 4 });
    const body = k.group({ drive: 3.4, gain: 0.95 });
    body.tone({ f0: 112, f1: 25, fd: 0.55, a: 0.002, d: 2, g: 1.1 });
    body.noise({ color: 'pink', f0: 8000, f1: 280, fd: 0.8, a: 0.001, d: 1.5, g: 2.6 });
    body.noise({ color: 'pink', type: 'bandpass', f0: 1200, f1: 260, fd: 0.7, q: 0.6, a: 0.001, d: 1.3, g: 2.2 });
    k.noise({ t: 0.08, color: 'pink', f0: 700, f1: 90, fd: 3, a: 0.15, d: 4.6, g: 1, tear: 0.45, rate: 0.5 });
    const sky = k.group({ drive: 2.2, gain: 0.36 });
    sky.noise({ t: 0.3, color: 'pink', type: 'bandpass', f0: 420, f1: 2300, fd: 1.4, f2: 3400, fd2: 2.4, q: 0.8, a: 0.6, hold: 0.3, d: 4.6, g: 3.2, tear: 0.85, rate: 1.3 });
    sky.noise({ t: 0.3, color: 'pink', type: 'bandpass', f0: 240, f1: 900, fd: 2.4, q: 0.8, a: 0.5, hold: 0.4, d: 4, g: 2.2, tear: 0.6, rate: 0.8 });
    k.debris({ t: 0.25, dur: 2.2, count: 46, lo: 300, hi: 2800, g: 0.45, size: 0.03 });
  }),
  skyfall: def({ sec: 3.4, n: 1, level: -19.5, pri: 9, limit: 1, gap: 2, spread: 0, wet: 0.25, loud: true, big: true }, k => {
    // for a cinematic that shows it coming: a tear that opens overhead and does not close
    const sky = k.group({ drive: 2.4, gain: 0.7 });
    sky.noise({ color: 'pink', type: 'bandpass', f0: 3300, f1: 850, fd: 2.7, q: 0.9, a: 2.5, hold: 0.15, d: 0.3, g: 2.2, tear: 0.85, rate: 1.4 });
    sky.noise({ color: 'pink', type: 'bandpass', f0: 1100, f1: 260, fd: 2.7, q: 0.8, a: 2.6, hold: 0.1, d: 0.3, g: 2, tear: 0.6, rate: 0.8 });
    sky.tone({ wave: 'sawtooth', f0: 260, f1: 74, fd: 2.7, a: 2.4, hold: 0.2, d: 0.3, g: 0.2, fm: 40, ratio: 0.51 });
    k.noise({ color: 'brown', f0: 120, f1: 380, fd: 2.7, a: 2.5, hold: 0.15, d: 0.4, g: 0.35 });
  }),
  factory_done: def({ sec: 1.5, n: 3, level: -26, pri: 4, limit: 2, gap: 0.35, spread: 0, wet: 0.2, floor: 0.2 }, k => {
    // clamps off, air out, and two copper notes: the banner's own fifth
    k.noise({ color: 'pink', f0: 1500, f1: 260, fd: 0.06, a: 0.001, d: 0.12, g: 1 });
    k.tone({ f0: 145, f1: 66, fd: 0.07, d: 0.14, g: 0.7 });
    k.metal({ base: 310, d: 0.16, g: 0.12 });
    k.noise({ t: 0.07, type: 'bandpass', f0: 3600, f1: 2300, fd: 0.4, q: 0.8, a: 0.02, d: 0.42, g: 0.22 });
    k.metal({ t: 0.16, base: 587.3, partials: [1, 2.01, 3.9], d: 0.55, g: 0.2 });
    k.metal({ t: 0.29, base: 880, partials: [1, 2.01, 3.9], d: 0.75, g: 0.2 });
  }),
  build_done: def({ sec: 1.1, n: 3, level: -26, pri: 4, limit: 2, gap: 0.25, spread: 0, wet: 0.22, floor: 0.2 }, k => {
    for (let i = 0; i < 3; i++) k.noise({ t: i * 0.05, type: 'bandpass', f0: 1500 + i * 260, q: 2.4, a: 0.0005, d: 0.022, g: 0.8 });
    const t = 0.17;
    const body = k.group({ drive: 1.8, gain: 0.8 });
    body.noise({ t, color: 'pink', f0: 2300, f1: 300, fd: 0.1, a: 0.001, d: 0.2, g: 1.9 });
    body.tone({ t, f0: 140, f1: 60, fd: 0.09, d: 0.18, g: 0.6 });
    k.metal({ t, base: 440, partials: [1, 2.01, 3.4], d: 0.5, g: 0.16 });
  }),
  placed: def({ sec: 0.6, n: 3, level: -28, pri: 3, limit: 2, gap: 0.1, spread: 0, wet: 0.16 }, k => {
    k.noise({ color: 'pink', f0: 1700, f1: 280, fd: 0.07, a: 0.001, d: 0.16, g: 2 });
    k.tone({ f0: 165, f1: 72, fd: 0.06, d: 0.12, g: 0.5 });
    k.metal({ t: 0.004, base: 520, partials: [1, 1.61, 2.41], d: 0.12, g: 0.1 });
  }),
  beam_start: def({ sec: 0.9, n: 2, level: -19, pri: 6, limit: 2, gap: 0.15, spread: 0, wet: 0.3 }, k => {
    k.noise({ type: 'highpass', f0: 2400, a: 0.0005, d: 0.03, g: 0.7 });
    k.tone({ wave: 'sawtooth', f0: 60, f1: 420, fd: 0.13, f2: 110, fd2: 0.3, a: 0.004, d: 0.5, g: 0.3 });
    k.noise({ color: 'pink', type: 'bandpass', f0: 500, f1: 3200, fd: 0.12, f2: 700, fd2: 0.4, q: 1, a: 0.01, d: 0.5, g: 1.4 });
    k.tone({ f0: 140, f1: 48, fd: 0.14, d: 0.36, g: 0.9 });
  }),
  beam_stop: def({ sec: 1.1, n: 2, level: -24, pri: 5, limit: 2, gap: 0.15, spread: 0, wet: 0.36 }, k => {
    k.tone({ wave: 'sawtooth', f0: 196, f1: 38, fd: 0.55, a: 0.004, d: 0.7, g: 0.3 });
    k.noise({ color: 'pink', type: 'bandpass', f0: 1800, f1: 260, fd: 0.5, q: 1.2, a: 0.004, d: 0.7, g: 1.2, tear: 0.7, rate: 1.6 });
  }),

  // ------------------------------------------------ feet, turrets, endings and arrivals
  step_frame: def({ sec: 0.6, n: 4, level: -27, pri: 3, limit: 2, gap: 0.12, spread: 0, wet: 0.12 }, k => {
    // the Marshal's foot: ankle, plate, salt giving way
    k.tone({ f0: k.vary(118, 0.05), f1: 46, fd: 0.07, a: 0.002, d: 0.2, g: 0.9 });
    k.noise({ color: 'pink', f0: 1500, f1: 260, fd: 0.07, a: 0.001, d: 0.14, g: 1.7 });
    k.metal({ t: 0.012, base: k.vary(290, 0.05), partials: [1, 1.52, 2.31], d: 0.1, g: 0.06 });
    k.debris({ t: 0.03, dur: 0.24, count: 8, lo: 1400, hi: 4200, g: 0.2, size: 0.008 });
  }),
  step_giant: def({ sec: 1.8, n: 3, level: -18.5, pri: 6, limit: 2, gap: 0.2, spread: 0, wet: 0.3, loud: true }, k => {
    const body = k.group({ drive: 2.6, gain: 0.85 });
    body.tone({ f0: k.vary(84, 0.04), f1: 31, fd: 0.17, a: 0.003, d: 0.62, g: 1 });
    body.noise({ color: 'pink', f0: 1100, f1: 170, fd: 0.2, a: 0.002, d: 0.42, g: 2.2 });
    k.noise({ t: 0.05, color: 'pink', f0: 420, f1: 110, fd: 0.8, a: 0.05, d: 1.2, g: 0.6 });
    k.debris({ t: 0.05, dur: 0.7, count: 18, lo: 420, hi: 2600, g: 0.34, size: 0.018 });
  }),
  turret: def({ sec: 0.8, n: 3, level: -35, pri: 2, limit: 1, gap: 0.45, spread: 0, wet: 0.08 }, k => {
    // a heavy gun being brought round: motor up, motor down, the ring stopping
    const box = k.group({ drive: 1.4, gain: 0.6, lp: 1500 });
    const f = k.vary(128, 0.06);
    box.tone({ wave: 'sawtooth', f0: f * 0.6, f1: f, fd: 0.12, f2: f * 0.7, fd2: 0.36, a: 0.03, hold: 0.24, d: 0.22, g: 0.4 });
    box.tone({ wave: 'square', f0: f * 1.8, f1: f * 3.02, fd: 0.12, f2: f * 2.1, fd2: 0.36, a: 0.03, hold: 0.22, d: 0.2, g: 0.1 });
    k.noise({ color: 'pink', type: 'bandpass', f0: 900, q: 1, a: 0.04, hold: 0.24, d: 0.16, g: 0.3, tear: 0.9, rate: 3 });
    k.noise({ t: 0.52, color: 'pink', f0: 1300, f1: 300, fd: 0.04, a: 0.001, d: 0.08, g: 0.9 });
  }),
  fall_air: def({ sec: 1.9, n: 3, level: -22, pri: 5, limit: 2, gap: 0.12, spread: 0.04, wet: 0.3 }, k => {
    // an aircraft that has stopped being one: the turbine runs down, something flutters, the ground arrives
    const top = k.vary(1180, 0.1);
    k.tone({ wave: 'sawtooth', f0: top, f1: top * 0.24, fd: 0.95, a: 0.02, hold: 0.6, d: 0.35, g: 0.09, fm: 60, ratio: 0.031 });
    k.noise({ color: 'pink', type: 'bandpass', f0: 1700, f1: 420, fd: 0.95, q: 0.9, a: 0.02, hold: 0.62, d: 0.35, g: 1.3, tear: 1, rate: 1.1 });
    const t = 0.98;
    const body = k.group({ drive: 2.2, gain: 0.8 });
    body.tone({ t, f0: 130, f1: 44, fd: 0.12, a: 0.001, d: 0.3, g: 0.9 });
    body.noise({ t, color: 'pink', f0: 3000, f1: 300, fd: 0.16, a: 0.001, d: 0.4, g: 2.4 });
    k.metal({ t, base: k.between(260, 380), d: 0.4, g: 0.14 });
    k.debris({ t: t + 0.05, dur: 0.6, count: 14, lo: 800, hi: 3600, g: 0.24, size: 0.014 });
  }),
  collapse: def({ sec: 2.6, n: 3, level: -20, pri: 5, limit: 2, gap: 0.2, spread: 0.03, wet: 0.24, late: 0.12 }, k => {
    // a building, not a machine: walls first, then the roof
    k.noise({ color: 'pink', f0: 900, f1: 180, fd: 1.2, a: 0.08, d: 2, g: 1.6, tear: 0.8, rate: 0.7 });
    for (let i = 0; i < 5; i++) {
      const t = 0.1 + i * k.vary(0.24, 0.3), g = 1 - i * 0.13;
      k.tone({ t, f0: k.vary(96, 0.15), f1: 40, fd: 0.12, a: 0.003, d: 0.3, g: 0.55 * g });
      k.noise({ t, color: 'pink', f0: k.vary(1300, 0.3), f1: 260, fd: 0.12, a: 0.002, d: 0.26, g: 1.5 * g });
    }
    k.metal({ t: 0.42, base: k.between(120, 180), partials: [1, 1.48, 2.23, 3.41], d: 0.9, g: 0.12 });
    k.debris({ t: 0.15, dur: 1.9, count: 42, lo: 320, hi: 2400, g: 0.4, size: 0.02 });
  }),
  emerge: def({ sec: 1.5, n: 2, level: -25, pri: 4, limit: 1, gap: 0.8, spread: 0, wet: 0.5 }, k => {
    // the spire lets somebody out
    for (const [f, g] of [[380, 4], [820, 2.6]]) k.noise({ type: 'bandpass', f0: f * 0.7, f1: f * 1.4, fd: 0.5, q: 8, a: 0.35, d: 0.6, g });
    k.metal({ t: 0.02, base: 1180, partials: [1, 1.37, 1.92, 2.71], d: 0.8, g: 0.05 });
    k.tone({ t: 0.44, f0: 96, f1: 48, fd: 0.09, a: 0.002, d: 0.26, g: 0.7 });
    k.noise({ t: 0.44, color: 'pink', f0: 1100, f1: 260, fd: 0.08, a: 0.001, d: 0.18, g: 1.2 });
  }),
  boss_rise: def({ sec: 5.4, n: 1, level: -15, pri: 9, limit: 1, gap: 6, spread: 0, wet: 0.5, loud: true }, k => {
    // he gets up from one knee: a throat the size of a hall, joints, and stone sliding off
    const throat = k.group({ drive: 2.4, gain: 0.6 }).formants([[310, 4, 2], [720, 6, 1.2], [2100, 7, 0.2]]);
    for (const [f, cents] of [[55, -9], [55, 8], [58.3, 2], [82.4, -5]]) throat.tone({ wave: 'sawtooth', f0: f * 0.8, f1: f * 1.06, fd: 2.4, f2: f * 0.9, fd2: 1.8, detune: cents, a: 1.5, hold: 1.2, d: 2, g: 0.5, fm: 2.4, ratio: 0.05 });
    k.noise({ color: 'pink', type: 'bandpass', f0: 260, f1: 620, fd: 2.2, f2: 240, fd2: 1.6, q: 0.8, a: 1.2, hold: 0.8, d: 2.4, g: 1.6, tear: 0.8, rate: 0.6 });
    for (const t of [0.5, 1.5, 2.7]) k.metal({ t, base: k.between(70, 110), partials: [1, 1.48, 2.23, 3.41, 4.4], d: 0.9, g: 0.12, bend: 0.08 });
    k.debris({ t: 0.5, dur: 3, count: 40, lo: 280, hi: 2200, g: 0.4, size: 0.022 });
  }),
  boss_wound: def({ sec: 3.4, n: 2, level: -14, pri: 9, limit: 1, gap: 4, spread: 0, wet: 0.55, loud: true, big: true }, k => {
    // a quarter of him is gone. The choir in the chest loses its note
    const throat = k.group({ drive: 3, gain: 0.6 }).formants([[480, 4, 2], [980, 5, 1.5], [2400, 6, 0.4]]);
    for (const [f, cents] of [[146.8, -10], [155.6, 7], [220, -4], [233, 9]]) throat.tone({ wave: 'sawtooth', f0: f * 1.12, f1: f * 0.5, fd: 1.9, detune: cents, a: 0.05, hold: 0.35, d: 1.9, g: 0.5, fm: 7, ratio: 0.041 });
    k.noise({ color: 'pink', f0: 4200, f1: 260, fd: 0.4, a: 0.002, d: 0.8, g: 1.8 });
    k.tone({ f0: 104, f1: 33, fd: 0.3, a: 0.003, d: 0.9, g: 0.8 });
    k.metal({ t: 0.03, base: 620, partials: [1, 1.37, 1.92, 2.71], d: 1.6, g: 0.08 });
    k.debris({ t: 0.1, dur: 1.4, count: 26, lo: 1200, hi: 4200, g: 0.2, size: 0.016 });
  }),
  giant_done: def({ sec: 4.2, n: 1, level: -15, pri: 9, limit: 1, gap: 4, spread: 0, wet: 0.4, floor: 0.5, big: true }, k => {
    // the Daybreaker wakes: clamps, the lens drawing breath, and the three notes of the banners in its hull
    for (let i = 0; i < 4; i++) k.metal({ t: i * 0.11, base: 210 + i * 34, d: 0.22, g: 0.12 });
    k.tone({ f0: 88, f1: 36, fd: 0.2, a: 0.002, d: 0.7, g: 0.9 });
    k.noise({ color: 'pink', f0: 2200, f1: 240, fd: 0.2, a: 0.001, d: 0.4, g: 1.6 });
    k.tone({ t: 0.3, wave: 'sawtooth', f0: 55, f1: 220, fd: 1.1, a: 0.7, d: 0.7, g: 0.1, fm: 30, ratio: 1.5 });
    const hull = k.group({ drive: 1.6, gain: 0.6, lp: 2100 });
    for (const [t, f] of [[0.7, 146.83], [1, 220], [1.3, 329.63]]) for (const cents of [-6, 5]) hull.tone({ t, wave: 'sawtooth', f0: f, detune: cents, a: 0.05, hold: 1.1, d: 1.7, g: 0.2 });
  }),
  upgrade_done: def({ sec: 1.7, n: 2, level: -24, pri: 5, limit: 1, gap: 0.4, spread: 0, wet: 0.24, floor: 0.24 }, k => {
    // the old frame lets go, the bigger one takes the load: three copper notes instead of one
    k.noise({ color: 'pink', f0: 1900, f1: 240, fd: 0.12, a: 0.001, d: 0.24, g: 1.7 });
    k.tone({ f0: 124, f1: 48, fd: 0.12, d: 0.26, g: 0.8 });
    k.metal({ t: 0.004, base: 230, d: 0.24, g: 0.12 });
    for (const [t, f] of [[0.17, 293.66], [0.29, 440], [0.41, 659.26]]) { k.metal({ t, base: f, partials: [1, 2.01, 3.4], d: 0.9, g: 0.17 }); k.noise({ t, type: 'bandpass', f0: 1900, q: 2.4, a: 0.0005, d: 0.02, g: 0.5 }); }
  }),
  gust: def({ sec: 7, n: 2, level: -35, rate: 22050 }, k => {
    const top = k.vary(760, 0.2);
    k.noise({ color: 'pink', type: 'bandpass', f0: 260, f1: top, fd: 2.8, f2: 280, fd2: 3.4, q: 1, a: 2.6, d: 4, g: 1 });
    k.noise({ color: 'pink', type: 'bandpass', f0: 900, f1: top * 2.6, fd: 2.8, f2: 900, fd2: 3.2, q: 4, a: 2.8, d: 3.6, g: 0.4, tear: 0.5, rate: 0.2 });
    k.noise({ t: 1.4, type: 'bandpass', f0: 5200, q: 1.2, a: 1.4, d: 2.8, g: 0.05, tear: 1, rate: 2 }); // loose salt on the move
  }),
  salt: def({ sec: 1.6, n: 4, level: -39 }, k => {
    // the crust of the pan working in the heat
    let t = 0;
    for (let i = 0; i < 3; i++) {
      k.noise({ t, type: 'bandpass', f0: k.between(1500, 2900), q: 5, a: 0.0004, d: 0.022, g: 1.2 * (1 - i * 0.25) });
      k.tone({ t, f0: k.between(700, 1200), f1: 210, fd: 0.09, a: 0.001, d: 0.3, g: 0.26 * (1 - i * 0.25) });
      t += k.between(0.05, 0.32);
    }
    k.tone({ f0: 92, f1: 60, fd: 0.2, a: 0.006, d: 0.5, g: 0.3 });
  }),
};

// ---------------------------------------------------------------- held voices: loops that run as long as something does

export const LOOPS = {
  // Daybreaker's lens: a hot, bright fifth with a flutter in it
  beam_sun: { sec: 3, level: -20, wet: 0.24, make: k => {
    const t = 0, hold = 4, d = 0.5;
    const hot = k.group({ drive: 2.6, gain: 0.5, lp: 3600 });
    for (const [f, g, cents] of [[73.4, 0.6, -5], [73.4, 0.6, 6], [110, 0.42, 4], [146.8, 0.3, -7], [220, 0.16, 5]]) hot.tone({ t, wave: 'sawtooth', f0: f, detune: cents, a: 0.01, hold, d, g });
    k.noise({ t, color: 'pink', type: 'bandpass', f0: 1900, q: 0.6, a: 0.01, hold, d, g: 1.7, tear: 0.7, rate: 2.4 });
    k.noise({ t, type: 'highpass', f0: 5200, a: 0.01, hold, d, g: 0.1, tear: 0.8, rate: 4 });
    k.noise({ t, color: 'pink', f0: 420, a: 0.01, hold, d, g: 0.6, tear: 0.4, rate: 1 });
  } },
  // the Hierarch's gaze: a low crowd holding a note that is wrong
  beam_gaze: { sec: 3.6, level: -18.5, wet: 0.36, make: k => {
    const t = 0, hold = 5, d = 0.5;
    const throat = k.group({ drive: 2.2, gain: 0.55 });
    const mouth = throat.formants([[430, 4, 1.8], [880, 6, 1.4], [2300, 6, 0.4]]);
    for (const [f, cents] of [[73.4, -11], [73.4, 9], [77.8, 3], [110, -6], [116.5, 12]]) {
      mouth.tone({ t, wave: 'sawtooth', f0: f, detune: cents, a: 0.01, hold, d, g: 0.5, fm: 1.6, ratio: 0.062 });
    }
    k.tone({ t, f0: 77.8, a: 0.01, hold, d, g: 0.16 });
    k.tone({ t, f0: 73.4, a: 0.01, hold, d, g: 0.16 }); // beats slowly against the one above
    k.noise({ t, color: 'pink', type: 'bandpass', f0: 1300, q: 0.6, a: 0.01, hold, d, g: 1.9, tear: 0.95, rate: 1.7 });
    k.noise({ t, color: 'pink', f0: 380, a: 0.01, hold, d, g: 0.8, tear: 0.6, rate: 0.6 });
  } },
  // builders at work: a soft arc, a small motor, the odd tick of cooling metal
  weld: { sec: 5, level: -33, wet: 0.12, make: k => {
    const t = 0, hold = 6.6, d = 0.4;
    const motor = k.group({ gain: 0.5, lp: 520 });
    motor.tone({ t, wave: 'sawtooth', f0: 98, detune: -6, a: 0.01, hold, d, g: 0.3, fm: 2, ratio: 0.03 });
    motor.tone({ t, wave: 'sawtooth', f0: 147, detune: 5, a: 0.01, hold, d, g: 0.2 });
    k.noise({ t, color: 'pink', type: 'bandpass', f0: 2300, q: 1.1, a: 0.01, hold, d, g: 0.45, tear: 1, rate: 0.9 });
    k.noise({ t, type: 'bandpass', f0: 4300, q: 1.6, a: 0.01, hold, d, g: 0.06, tear: 1, rate: 2.1 });
    for (let i = 0; i < 7; i++) k.metal({ t: 0.4 + i * k.vary(0.66, 0.2), base: k.between(800, 1500), partials: [1, 1.71, 2.63], d: 0.09, g: 0.07 });
  } },
  // the other half of a builder's day: a torch through dead plate, scrap dropping in the hopper
  salvage: { sec: 4, level: -32, wet: 0.12, rate: 22050, make: k => {
    const hold = 5.6, d = 0.4;
    k.noise({ color: 'pink', type: 'bandpass', f0: 2700, q: 0.9, a: 0.01, hold, d, g: 0.7, tear: 1, rate: 2.6 });
    k.noise({ color: 'pink', type: 'bandpass', f0: 620, q: 0.8, a: 0.01, hold, d, g: 0.7, tear: 0.7, rate: 0.7 });
    k.group({ gain: 0.5, lp: 600 }).tone({ wave: 'sawtooth', f0: 73.4, a: 0.01, hold, d, g: 0.36, fm: 5, ratio: 0.05 });
    for (let i = 0; i < 9; i++) k.metal({ t: 0.2 + i * k.vary(0.55, 0.3), base: k.between(420, 900), partials: [1, 1.71, 2.63], d: 0.2, g: 0.3 });
  } },
  // a factory with something on the line: press, hiss, chain
  works: { sec: 4.8, level: -32, wet: 0.16, rate: 22050, make: k => {
    const hold = 6.4, d = 0.4, beat = 1.2;
    const floor = k.group({ gain: 0.6, lp: 420 });
    floor.tone({ wave: 'sawtooth', f0: 55, detune: -5, a: 0.01, hold, d, g: 0.26, fm: 1.5, ratio: 0.03 });
    floor.tone({ wave: 'sawtooth', f0: 82.4, detune: 5, a: 0.01, hold, d, g: 0.14 });
    for (let i = 0; i < 6; i++) {
      const t = i * beat + 0.02;
      k.tone({ t, f0: 112, f1: 48, fd: 0.08, a: 0.003, d: 0.24, g: 0.8 });
      k.noise({ t, color: 'pink', f0: 1500, f1: 240, fd: 0.08, a: 0.001, d: 0.16, g: 1.2 });
      k.metal({ t: t + 0.01, base: i % 2 ? 262 : 294, d: 0.2, g: 0.07 });
      k.noise({ t: t + 0.42, type: 'bandpass', f0: 3400, f1: 2200, fd: 0.3, q: 0.8, a: 0.03, d: 0.32, g: 0.14 });
      for (let j = 0; j < 3; j++) k.metal({ t: t + 0.66 + j * 0.13, base: k.vary(880, 0.05), partials: [1, 1.71], d: 0.05, g: 0.035 });
    }
  } },
  // motors, one per family. Small wheels: a quick buzz with a tick in it
  motor_small: { sec: 3.008, level: -34, wet: 0.06, rate: 22050, make: k => {
    const hold = 4.4, d = 0.3;
    const box = k.group({ drive: 1.6, gain: 0.6, lp: 1300 });
    box.tone({ wave: 'sawtooth', f0: 131, detune: -8, a: 0.01, hold, d, g: 0.26, fm: 5, ratio: 0.06 });
    box.tone({ wave: 'sawtooth', f0: 196, detune: 7, a: 0.01, hold, d, g: 0.2, fm: 6, ratio: 0.04 });
    box.noise({ color: 'pink', type: 'bandpass', f0: 760, q: 0.9, a: 0.01, hold, d, g: 0.6, tear: 0.9, rate: 2.4 });
    for (let t = 0; t < 4.2; t += 0.094) k.noise({ t, color: 'pink', type: 'bandpass', f0: 1900, q: 2, a: 0.001, d: 0.024, g: k.between(0.7, 1.2) });
  } },
  // tracks and plate: slow firing, links slapping, a squeal now and then
  motor_heavy: { sec: 3.6, level: -31.5, wet: 0.08, rate: 22050, make: k => {
    const hold = 5, d = 0.3;
    const box = k.group({ drive: 2.2, gain: 0.6, lp: 620 });
    box.tone({ wave: 'sawtooth', f0: 41, detune: -6, a: 0.01, hold, d, g: 0.5, fm: 2.4, ratio: 0.09 });
    box.tone({ wave: 'sawtooth', f0: 61.7, detune: 6, a: 0.01, hold, d, g: 0.3, fm: 2, ratio: 0.06 });
    box.noise({ color: 'pink', f0: 380, a: 0.01, hold, d, g: 1.1, tear: 0.9, rate: 0.9 });
    for (let t = 0; t < 4.8; t += 0.12) k.noise({ t: t + k.rnd() * 0.012, color: 'pink', type: 'bandpass', f0: k.vary(1050, 0.12), q: 1.2, a: 0.001, d: 0.045, g: k.between(0.35, 0.62) });
    for (let i = 0; i < 3; i++) k.tone({ t: 0.5 + i * k.vary(1.3, 0.2), f0: k.between(1500, 1900), f1: 1250, fd: 0.2, a: 0.05, d: 0.2, g: 0.022 });
  } },
  // two-legged raiders: light feet, quick servos
  legs: { sec: 2.76, level: -34, wet: 0.08, rate: 22050, make: k => {
    k.group({ gain: 0.5, lp: 1700 }).tone({ wave: 'sawtooth', f0: 262, a: 0.01, hold: 4.2, d: 0.3, g: 0.12, fm: 46, ratio: 0.0166 });
    for (let i = 0; i < 36; i++) {
      const t = i * 0.115, g = i % 2 ? 0.8 : 1;
      k.tone({ t, f0: 176, f1: 82, fd: 0.03, a: 0.001, d: 0.055, g: 0.4 * g });
      k.noise({ t, color: 'pink', type: 'bandpass', f0: k.vary(1250, 0.12), q: 1, a: 0.0008, d: 0.034, g: 0.95 * g });
    }
  } },
  // Forsworn on foot: no motor at all, which is the worst part of it
  march: { sec: 3.12, level: -30, wet: 0.24, rate: 22050, make: k => {
    k.noise({ color: 'pink', type: 'bandpass', f0: 520, q: 1.2, a: 0.01, hold: 4.6, d: 0.3, g: 0.3, tear: 0.8, rate: 0.35 });
    for (let i = 0; i < 18; i++) {
      const t = i * 0.26, g = i % 2 ? 0.82 : 1;
      k.tone({ t, f0: k.vary(104, 0.06), f1: 44, fd: 0.06, a: 0.002, d: 0.16, g: 0.8 * g });
      k.noise({ t, color: 'pink', f0: 1100, f1: 260, fd: 0.06, a: 0.001, d: 0.1, g: 1.3 * g });
      k.noise({ t: t + 0.05, type: 'bandpass', f0: 3300, q: 1.6, a: 0.004, d: 0.05, g: 0.12 * g });
    }
  } },
  // wings: a turbine with air tearing round it
  jet: { sec: 3.4, level: -32, wet: 0.2, rate: 22050, make: k => {
    const hold = 4.8, d = 0.3;
    k.noise({ color: 'pink', type: 'bandpass', f0: 820, q: 0.6, a: 0.01, hold, d, g: 1.5, tear: 0.4, rate: 0.6 });
    k.noise({ color: 'pink', f0: 300, a: 0.01, hold, d, g: 0.35, tear: 0.5, rate: 0.4 });
    k.noise({ type: 'bandpass', f0: 2350, q: 18, a: 0.01, hold, d, g: 2.6 });
    k.tone({ f0: 2093, a: 0.01, hold, d, g: 0.05, fm: 9, ratio: 0.0013 });
  } },
  // the gunship: blades first, engine second
  rotor: { sec: 2.88, level: -30.5, wet: 0.14, rate: 22050, make: k => {
    const hold = 4.2, d = 0.3;
    k.noise({ color: 'pink', type: 'bandpass', f0: 620, q: 0.7, a: 0.01, hold, d, g: 0.4, tear: 0.5, rate: 0.8 });
    k.noise({ type: 'bandpass', f0: 1500, q: 12, a: 0.01, hold, d, g: 0.3 });
    for (let i = 0; i < 50; i++) {
      const t = i * 0.08, g = i % 4 ? 0.8 : 1;
      k.tone({ t, f0: 118, f1: 54, fd: 0.03, a: 0.004, d: 0.075, g: 0.9 * g });
      k.noise({ t, color: 'pink', type: 'bandpass', f0: 430, q: 0.9, a: 0.004, d: 0.055, g: 1.2 * g });
    }
  } },
  // the Hierarch, standing there: the note under everything, not quite held
  presence: { sec: 6, level: -27, wet: 0.4, rate: 22050, make: k => {
    const hold = 7.4, d = 0.5;
    const chest = k.group({ drive: 1.6, gain: 0.6 }).formants([[210, 3, 2.2], [560, 6, 0.9], [1900, 8, 0.1]]);
    for (const [f, cents] of [[36.7, -8], [36.7, 9], [38.9, 0], [55, 6], [58.3, -7]]) chest.tone({ wave: 'sawtooth', f0: f, detune: cents, a: 0.01, hold, d, g: 0.5, fm: 0.9, ratio: 0.013 });
    k.noise({ color: 'pink', type: 'bandpass', f0: 300, f1: 640, fd: 3, f2: 300, fd2: 3, q: 1.6, a: 0.01, hold, d, g: 0.7, tear: 0.5, rate: 0.2 });
  } },
  // ---- surroundings: on their own bus, never counted as voices
  // plants, drills and pumps a street away, tuned to the D the score lives on
  base: { sec: 7, level: -36, wet: 0, rate: 22050, make: k => {
    const hold = 8.4, d = 0.4;
    const house = k.group({ gain: 0.7, lp: 520 });
    for (const [f, g, cents] of [[73.4, 0.5, -3], [73.4, 0.5, 3], [110, 0.3, 2], [146.8, 0.2, -4]]) house.tone({ wave: 'triangle', f0: f, detune: cents, a: 0.01, hold, d, g });
    house.tone({ wave: 'sawtooth', f0: 36.7, a: 0.01, hold, d, g: 0.12 });
    k.noise({ color: 'pink', f0: 340, a: 0.01, hold, d, g: 0.5, tear: 0.4, rate: 0.3 });
    for (let i = 0; i < 6; i++) k.tone({ t: 0.3 + i * 1.4, f0: 82, f1: 52, fd: 0.1, a: 0.012, d: 0.3, g: 0.34 }); // a pump
  } },
  // brine against stone, only near the lakes
  shore: { sec: 7, level: -38, wet: 0, rate: 22050, make: k => {
    k.noise({ color: 'pink', type: 'bandpass', f0: 520, q: 0.6, a: 0.01, hold: 8.6, d: 0.4, g: 0.25, tear: 0.5, rate: 0.2 });
    for (let i = 0; i < 5; i++) k.noise({ t: i * 1.75, color: 'pink', type: 'bandpass', f0: 380, f1: 1150, fd: 0.7, f2: 460, fd2: 0.9, q: 0.8, a: 0.6, d: 1.1, g: k.between(0.7, 1.1) });
  } },
  // the basin itself: dry wind over salt
  wind: { sec: 9, level: -38, wet: 0, rate: 22050, make: k => {
    const t = 0, hold = 9.6, d = 0.4;
    k.noise({ t, color: 'pink', type: 'bandpass', f0: 340, f1: 520, fd: 4.5, f2: 330, fd2: 4.5, q: 0.8, a: 0.01, hold, d, g: 1 });
    k.noise({ t, color: 'pink', type: 'bandpass', f0: 1150, f1: 820, fd: 5, f2: 1200, fd2: 4, q: 3.5, a: 0.01, hold, d, g: 0.4, tear: 0.5, rate: 0.12 });
  } },
};
