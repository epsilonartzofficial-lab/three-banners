// Who is who by ear. Every kind of unit answers with a short sound of its own when it is picked or sent (is_* on the
// interface bus, over the order's two notes), and while it moves it feeds one of a few shared motors (LOOPS in sounds.js).
import { UI_SOUNDS } from './uisounds.js';

const KIND = { engineer: 'builder', engineer2: 'builder', aa: 'flak', extractor1: 'drill', extractor2: 'drill', power1: 'plant', power2: 'plant', storeA: 'store', storeP: 'store',
  landfac1: 'works', landfac2: 'works', airfac1: 'works', airfac2: 'works', pd1: 'guns', pd2: 'guns', aa1: 'guns', arty2: 'guns', shield2: 'dome' };
/** The name of the answer, without its is_. '' when this kind has none. */
export const kindOf = def => { const k = KIND[def.role] || def.role; return UI_SOUNDS[`is_${k}`] ? k : ''; };

// role -> [motor, pitch, share]. A tier 2 hull is slower and lower than a tier 1 hull on the same motor.
const MOTORS = {
  scout: ['motor_small', 1.32, 0.7], aa: ['motor_small', 1.08, 0.8], engineer: ['motor_small', 0.96, 0.8], arty: ['motor_small', 0.82, 0.9],
  tank: ['motor_heavy', 1.18, 0.85], engineer2: ['motor_heavy', 1.3, 0.7], warden: ['motor_heavy', 1.06, 0.9], rocket: ['motor_heavy', 0.96, 1], heavy: ['motor_heavy', 0.8, 1.3],
  raider: ['legs', 1, 0.8], penitent: ['march', 1.05, 0.9], revenant: ['march', 0.86, 1],
  airscout: ['jet', 1.3, 0.7], interceptor: ['jet', 1.12, 0.9], bomber: ['jet', 0.74, 1.2], gunship: ['rotor', 1, 1.1],
};
export const motorOf = def => MOTORS[def.role] || null;
export const MOTOR_NAMES = [...new Set(Object.values(MOTORS).map(m => m[0]))];

// Half a walking cycle in world units, for whoever is heavy enough to be heard one foot at a time (render/units-view.js measures the same from the legs).
const STRIDE = { solmark_marshal: 2.5, varn_marshal: 2, tidewright_marshal: 3, solmark_daybreaker: 3.3, forsworn_hierarch: 10 };
export const strideOf = def => STRIDE[def.id] || 0;

// ---------------------------------------------------------------- the answers

const say = (sec, level, make) => ({ sec, n: 2, level, gap: 0.16, family: 'answer_unit', rate: 32000, make });
// An electric motor taking a load and letting it go again.
function servo(k, { t = 0, f, up = 1.6, len = 0.16, g = 0.3, lp = 1800, down = 0.8 }) {
  const box = k.group({ drive: 1.5, gain: 0.6, lp });
  box.tone({ t, wave: 'sawtooth', f0: f, f1: f * up, fd: len * 0.4, f2: f * up * down, fd2: len * 0.6, a: 0.012, hold: len * 0.5, d: len * 0.6, g });
  box.tone({ t, wave: 'square', f0: f * 2.01, f1: f * up * 2.01, fd: len * 0.4, a: 0.012, hold: len * 0.4, d: len * 0.5, g: g * 0.2 });
}
const latch = (k, t, f, g = 0.6) => k.noise({ t, type: 'bandpass', f0: k.vary(f, 0.05), q: 2.4, a: 0.0004, d: 0.016, g });
// An engine asked a question: it catches, and settles.
function rev(k, { t = 0, f, len = 0.34, g = 0.5, lp = 700, rough = 0.8 }) {
  const box = k.group({ drive: 2.4, gain: 0.6, lp });
  box.tone({ t, wave: 'sawtooth', f0: f * 0.7, f1: f * 1.35, fd: len * 0.35, f2: f * 0.8, fd2: len * 0.7, a: 0.02, hold: len * 0.35, d: len * 0.7, g });
  box.tone({ t, wave: 'sawtooth', f0: f * 1.06, f1: f * 2.02, fd: len * 0.35, f2: f * 1.2, fd2: len * 0.7, a: 0.02, hold: len * 0.3, d: len * 0.6, g: g * 0.6 });
  box.noise({ t, color: 'pink', type: 'bandpass', f0: f * 7, q: 0.8, a: 0.02, hold: len * 0.3, d: len * 0.6, g: g * 1.8, tear: rough, rate: 1.4 });
}

Object.assign(UI_SOUNDS, {
  is_marshal: say(0.8, -27, k => {
    // the biggest frame you have, standing up straight
    servo(k, { f: 73.4, up: 1.5, len: 0.3, g: 0.5, lp: 1100 });
    k.metal({ t: 0.02, base: 236, partials: [1, 1.48, 2.23], d: 0.3, g: 0.12 });
    k.tone({ t: 0.02, f0: 110, f1: 52, fd: 0.1, a: 0.002, d: 0.26, g: 0.7 });
    k.group({ lp: 1500 }).tone({ t: 0.12, wave: 'triangle', f0: 220, a: 0.03, hold: 0.08, d: 0.36, g: 0.2 });
  }),
  is_builder: say(0.5, -30, k => { for (let i = 0; i < 4; i++) latch(k, i * 0.032, 1900 + i * 130, 0.55); servo(k, { t: 0.1, f: 208, up: 1.5, len: 0.15, g: 0.26 }); }),
  is_scout: say(0.4, -31, k => { rev(k, { f: 165, len: 0.13, g: 0.34, lp: 2100, rough: 0.5 }); servo(k, { t: 0.12, f: 392, up: 1.5, len: 0.09, g: 0.16, lp: 2600 }); }),
  is_raider: say(0.5, -30, k => {
    for (const t of [0, 0.105]) { k.tone({ t, f0: 180, f1: 76, fd: 0.035, a: 0.001, d: 0.08, g: 0.7 }); k.noise({ t, color: 'pink', type: 'bandpass', f0: 1300, q: 1, a: 0.001, d: 0.04, g: 1.1 }); }
    servo(k, { t: 0.03, f: 294, up: 1.7, len: 0.2, g: 0.2 });
  }),
  is_tank: say(0.6, -29, k => { rev(k, { f: 62, len: 0.3 }); latch(k, 0.25, 1300, 0.7); }),
  is_heavy: say(0.9, -28, k => { rev(k, { f: 39, len: 0.16, g: 0.6, lp: 420 }); rev(k, { t: 0.27, f: 36, len: 0.34, g: 0.7, lp: 480 }); k.metal({ t: 0.25, base: 165, partials: [1, 1.52, 2.31, 3.18], d: 0.45, g: 0.24 }); k.tone({ t: 0.25, f0: 96, f1: 42, fd: 0.1, a: 0.002, d: 0.24, g: 0.6 }); }),
  is_arty: say(0.7, -30, k => {
    // the tube goes up, and knocks when it is there
    servo(k, { f: 131, up: 1.34, len: 0.26, g: 0.3, down: 1 }); latch(k, 0.27, 1100, 0.8);
    k.noise({ t: 0.28, color: 'pink', type: 'bandpass', f0: 330, q: 5, a: 0.001, d: 0.16, g: 3.4 });
  }),
  is_rocket: say(0.6, -30, k => { for (let i = 0; i < 4; i++) { latch(k, i * 0.055, 2300 - i * 160, 0.6); k.tone({ t: i * 0.055, f0: 330 - i * 26, f1: 200, fd: 0.02, d: 0.05, g: 0.3 }); } k.noise({ t: 0.2, type: 'bandpass', f0: 3200, f1: 1500, fd: 0.2, q: 0.9, a: 0.02, d: 0.24, g: 0.28 }); }),
  is_flak: say(0.45, -30, k => { servo(k, { f: 262, up: 2, len: 0.12, g: 0.22, lp: 2600, down: 1 }); for (const t of [0.15, 0.2]) latch(k, t, 2600, 0.7); }),
  is_warden: say(0.7, -30, k => { k.tone({ wave: 'triangle', f0: 147, f1: 220, fd: 0.22, a: 0.09, hold: 0.06, d: 0.34, g: 0.4 }); k.tone({ f0: 440, f1: 660, fd: 0.22, a: 0.12, d: 0.36, g: 0.12, fm: 40, ratio: 2 }); k.noise({ type: 'bandpass', f0: 900, f1: 2600, fd: 0.24, q: 4, a: 0.16, d: 0.26, g: 0.34 }); }),
  is_airscout: say(0.5, -32, k => { k.noise({ type: 'bandpass', f0: 2100, f1: 3300, fd: 0.14, f2: 2500, fd2: 0.2, q: 9, a: 0.05, d: 0.28, g: 1.6 }); k.tone({ f0: 1175, f1: 1760, fd: 0.12, a: 0.04, d: 0.2, g: 0.08 }); }),
  is_interceptor: say(0.55, -30, k => { k.noise({ color: 'pink', type: 'bandpass', f0: 700, f1: 2500, fd: 0.14, f2: 1100, fd2: 0.24, q: 1, a: 0.06, d: 0.32, g: 1.5, tear: 0.4, rate: 2 }); k.noise({ type: 'bandpass', f0: 1600, f1: 2700, fd: 0.16, q: 12, a: 0.05, d: 0.26, g: 1 }); }),
  is_bomber: say(0.85, -29.5, k => { const b = k.group({ drive: 1.8, gain: 0.6, lp: 760 }); for (const f of [82, 84.5, 123]) b.tone({ wave: 'sawtooth', f0: f * 0.85, f1: f, fd: 0.2, a: 0.09, hold: 0.16, d: 0.42, g: 0.3 }); k.noise({ color: 'pink', type: 'bandpass', f0: 420, f1: 900, fd: 0.24, q: 0.8, a: 0.12, d: 0.44, g: 0.8 }); }),
  is_gunship: say(0.6, -29.5, k => { for (let i = 0; i < 6; i++) { const t = i * 0.068, g = 0.5 + i * 0.09; k.tone({ t, f0: 124, f1: 56, fd: 0.03, a: 0.003, d: 0.07, g }); k.noise({ t, color: 'pink', type: 'bandpass', f0: 520, q: 0.9, a: 0.003, d: 0.05, g: g * 1.4 }); } }),
  is_daybreaker: say(1.3, -25, k => {
    rev(k, { f: 33, len: 0.7, g: 0.6, lp: 420 });
    const lens = k.group({ drive: 1.5, gain: 0.55, lp: 2600 });
    for (const [t, f] of [[0.05, 146.83], [0.14, 220], [0.23, 329.63]]) lens.tone({ t, wave: 'sawtooth', f0: f, a: 0.05, hold: 0.14, d: 0.6, g: 0.2 });
    k.noise({ t: 0.1, type: 'bandpass', f0: 1500, f1: 4200, fd: 0.4, q: 5, a: 0.3, d: 0.4, g: 0.3 });
  }),
  // ------------------------------------------------ buildings
  is_drill: say(0.6, -31, k => { const b = k.group({ drive: 2, gain: 0.6, lp: 1900 }); for (let i = 0; i < 5; i++) { const t = i * 0.074, f = 110 + i * 16; b.tone({ t, wave: 'sawtooth', f0: f, f1: f * 0.8, fd: 0.05, a: 0.004, d: 0.055, g: 0.4 }); b.noise({ t, color: 'pink', type: 'bandpass', f0: 900 + i * 160, q: 1.4, a: 0.003, d: 0.05, g: 1.8 }); } }),
  is_plant: say(0.6, -32, k => { for (const [f, g] of [[110, 0.5], [220, 0.26], [331, 0.12]]) k.tone({ wave: 'triangle', f0: f, a: 0.05, hold: 0.14, d: 0.3, g }); k.noise({ type: 'bandpass', f0: 3000, q: 2, a: 0.03, d: 0.24, g: 0.3, tear: 1, rate: 3 }); }),
  is_store: say(0.8, -31, k => { k.metal({ base: 147, partials: [1, 2.02, 2.9, 4.1], d: 0.6, g: 0.3, a: 0.002 }); k.noise({ color: 'pink', f0: 700, f1: 240, fd: 0.06, a: 0.001, d: 0.1, g: 0.7 }); }),
  is_works: say(0.6, -30, k => { k.tone({ f0: 120, f1: 50, fd: 0.08, a: 0.002, d: 0.2, g: 0.8 }); k.noise({ color: 'pink', f0: 1500, f1: 260, fd: 0.07, a: 0.001, d: 0.14, g: 1.2 }); k.noise({ t: 0.12, type: 'bandpass', f0: 3300, f1: 2100, fd: 0.26, q: 0.8, a: 0.03, d: 0.28, g: 0.22 }); }),
  is_radar: say(1, -32, k => { for (const [t, g] of [[0, 0.4], [0.26, 0.13], [0.5, 0.05]]) k.tone({ t, f0: 1174.7, a: 0.004, d: 0.24, g }); }),
  is_guns: say(0.5, -30, k => { servo(k, { f: 104, up: 1.5, len: 0.18, g: 0.34, lp: 1300 }); latch(k, 0.2, 1200, 0.8); k.metal({ t: 0.205, base: 360, d: 0.1, g: 0.1 }); }),
  is_dome: say(0.8, -31, k => { k.tone({ wave: 'triangle', f0: 110, f1: 165, fd: 0.3, a: 0.14, hold: 0.08, d: 0.4, g: 0.46 }); k.noise({ type: 'bandpass', f0: 500, f1: 2100, fd: 0.32, q: 4, a: 0.24, d: 0.32, g: 0.4 }); }),
});
