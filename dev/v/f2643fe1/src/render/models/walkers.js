// Things on legs that are still machines: raiders, the three command Frames, and the Daybreaker.
// Every leg is a thigh and a shin. The shin runs a quarter step behind the thigh, so the knee folds as the foot lifts.
import { SOLMARK as S, VARN as V, TIDE as T, PI, solBarrel, varnBarrel, tideBarrel, hood, cab, solarPlate, exhaust, steps, chimney, grate, shipHull, bridge, mast, domeOn, rail, cutRect, circle, hoodSection } from './style.js';
import { mat } from './kit.js';

// Adds both legs. draw(thigh, shin, side) is called once per leg in a frame where +X is outward.
export function legs(k, body, hip, knee, { swing = 0.42, bend = 0.3, lift = 0.3 } = {}, draw) {
  for (const s of [1, -1]) {
    const phase = s > 0 ? 0 : PI, n = s > 0 ? 'L' : 'R';
    const thigh = k.part('thigh' + n, body, [hip[0] * s, hip[1], hip[2]], { type: 'leg', phase, swing, lift });
    const shin = k.part('shin' + n, thigh, [knee[0] * s, knee[1], knee[2]], { type: 'leg', phase: phase - PI / 2, swing: bend, lift: 0 });
    const flip = { sx: s, sy: 1, sz: 1 };
    thigh.in(0, 0, 0, flip, () => shin.in(0, 0, 0, flip, () => draw(thigh, shin, s)));
  }
}

// ------------------------------------------------------------------ raider: a quick two-legged gun
function solRaider(k) {
  const p = k.part('pelvis');
  p.box(S.hull, 0, 1.32, 0, 0.72, 0.34, 0.6, { c: 0.1 }); p.cyl(S.dark, -0.55, 1.42, 0, 0.17, 1.1, { n: 8, axis: 'x' });
  legs(k, p, [0.55, 1.42, 0], [0.04, -0.58, -0.42], { swing: 0.55, bend: 0.4, lift: 0.22 }, (a, b) => {
    a.tube(S.plate, [[0, 0, 0], [0.04, -0.58, -0.42]], [0.17, 0.12], { n: 6 });
    a.box(S.team, 0.14, -0.5, -0.2, 0.12, 0.56, 0.5, { rx: 0.62, b: 0.04 });
    b.cyl(S.dark, -0.12, 0, 0, 0.14, 0.24, { n: 7, axis: 'x' }); b.tube(S.trim, [[0, 0, 0], [0, -0.7, 0.4]], [0.1, 0.07], { n: 5 });
    b.across(S.blade, [[0.02, -0.84], [0.95, -0.84], [0.62, -0.7], [0.3, -0.58], [0.1, -0.66]], 0, 0.3, { b: 0.03 });
  });
  const t = k.part('torso', p, [0, 1.62, 0], { type: 'yaw', weapon: 0 });
  t.cyl(S.dark, 0, -0.04, 0, 0.32, 0.12, { n: 8 });
  hood(t, S, S.hull, 0, 0.04, -0.62, 0.72, 0.96, 0.66, { r: 0.28, nose: 0.8, grille: false });
  t.box(S.glass, 0, 0.3, 0.62, 0.52, 0.2, 0.14, { b: 0 }); t.box(S.team, 0, 0.66, -0.1, 0.62, 0.1, 0.95, { b: 0.03 });
  exhaust(t, S, 0, 0.55, -0.66, 0.5, 0.06);
  // the sickles: two long hooks reaching forward over the guns
  t.mir(() => {
    t.box(S.team, 0.62, 0.22, -0.12, 0.34, 0.42, 0.62, { b: 0.08 });
    t.cyl(S.steel, 0.64, 0.24, 0.1, 0.075, 0.95, { n: 6, axis: 'z', b: 0 }); t.cyl(S.dark, 0.64, 0.24, 0.98, 0.1, 0.18, { n: 6, axis: 'z', b: 0 });
    t.across(S.blade, [[-0.3, 0.55], [-0.1, 0.62], [0.05, 1.0], [0.42, 1.2], [0.95, 1.1], [1.5, 0.62], [1.12, 1.28], [0.5, 1.5], [-0.1, 1.28]],
      0.66, 0.08, { b: 0.02 });
  });
  for (const x of [0.64, -0.64]) k.muzzle(0, t, x, 0.24, 1.2);
}
function varnRaider(k) {
  const p = k.part('pelvis');
  p.box(V.hull, 0, 1.02, 0, 0.9, 0.4, 0.8, { c: 0.12 }); p.box(V.dark, 0, 1.1, 0, 1.5, 0.26, 0.34, { b: 0.05 });
  legs(k, p, [0.66, 1.2, 0], [0.04, -0.5, 0.16], { swing: 0.45, bend: 0.25, lift: 0.18 }, (a, b) => {
    a.box(V.plate, 0, -0.52, 0.06, 0.42, 0.66, 0.46, { b: 0.06, bb: 0.05 }); a.box(V.team, 0.2, -0.42, 0.06, 0.12, 0.5, 0.42, { b: 0.04 });
    b.box(V.hull, 0, -0.5, 0, 0.46, 0.6, 0.5, { tx: 0.8, tz: 0.8, b: 0.05 }); b.box(V.dark, 0, -0.7, 0.06, 0.62, 0.24, 0.92, { c: 0.1, b: 0.06 });
    b.box(V.trim, 0, -0.4, 0.27, 0.26, 0.4, 0.08, { b: 0.03 });
  });
  const t = k.part('torso', p, [0, 1.42, 0], { type: 'yaw', weapon: 0 });
  // chisel head: a wedge with a steel cutting edge
  t.across(V.plate, [[-0.75, 0.0], [0.6, 0.0], [1.15, 0.3], [0.5, 0.82], [-0.6, 0.98], [-0.85, 0.6]], 0, 1.25,
    { b: 0.08, widthAt: (z, y) => 1 - Math.max(0, z) * 0.2 - Math.max(0, y - 0.6) * 0.5 });
  t.across(V.blade, [[0.7, 0.05], [1.42, 0.24], [0.85, 0.52]], 0, 1.0, { b: 0.04, widthAt: z => 1.2 - z * 0.24 });
  t.box(V.team, 0, 0.92, -0.2, 0.76, 0.16, 0.76, { c: 0.12, b: 0.06 }); t.sign(V.glass, 0, 0.68, 0.72, 0.6, 0.1, { rx: -0.85 });
  chimney(t, V, 0, 0.84, -0.72, 0.24, 0.5);
  t.mir(() => {
    t.box(V.team, 0.78, 0.3, -0.1, 0.36, 0.5, 0.8, { b: 0.08 });
    t.box(V.steel, 0.78, 0.34, 0.62, 0.16, 0.16, 0.8, { b: 0 });
    t.box(V.dark, 0.78, 0.28, 1.0, 0.28, 0.28, 0.24, { b: 0.04, bb: 0.04 });
  });
  for (const x of [0.78, -0.78]) k.muzzle(0, t, x, 0.42, 1.2);
}
function tideRaider(k) {
  const p = k.part('pelvis');
  p.cyl(T.dark, -0.42, 1.5, 0, 0.16, 0.84, { n: 8, axis: 'x' }); p.box(T.hull, 0, 1.38, 0, 0.5, 0.3, 0.6, { c: 0.1 });
  legs(k, p, [0.48, 1.5, 0], [0.08, -0.62, -0.5], { swing: 0.6, bend: 0.42, lift: 0.24 }, (a, b) => {
    a.tube(T.trim, [[0, 0, 0], [0.08, -0.62, -0.5]], [0.16, 0.09], { n: 6 });
    a.tube(T.team, [[0.08, 0.02, 0.02], [0.14, -0.44, -0.34]], [0.13, 0.08], { n: 5, sq: 0.6 });
    b.cyl(T.dark, -0.1, 0, 0, 0.12, 0.2, { n: 7, axis: 'x' }); b.tube(T.plate, [[0, 0, 0], [0, -0.74, 0.5]], [0.08, 0.06], { n: 5 });
    b.across(T.team, [[0.1, -0.88], [1.0, -0.88], [0.6, -0.72], [0.36, -0.66]], 0, 0.26, { b: 0.03, widthAt: z => 1.1 - z * 0.7 });
  });
  const t = k.part('torso', p, [0, 1.66, 0], { type: 'yaw', weapon: 0 });
  t.in(0, 0, 0, () => shipHull(t, T, { z0: -0.75, z1: 1.35, w: 0.96, y0: 0, y1: 0.52, rake: 0.55, stripe: T.team, deck: T.team, sheer: 0.08,
    lip: 0.05, wall: 0.06 }));
  t.across(T.glass, [[0.36, 0.48], [0.62, 0.48], [0.2, 0.78], [0.06, 0.78]], 0, 0.46, { b: 0.02 });
  t.across(T.trim, [[0.16, 0.46], [0.08, 0.8], [-0.4, 0.78], [-0.56, 0.46]], 0, 0.5, { b: 0.05 });
  // a sail of a tail
  t.across(T.team, [[-0.5, 0.42], [-0.24, 0.5], [-0.62, 1.34], [-0.98, 1.4], [-0.86, 0.8]], 0, 0.1, { b: 0.03 });
  t.mir(() => {
    t.box(T.plate, 0.52, 0.02, -0.1, 0.18, 0.26, 0.6, { b: 0.05 });
    t.cyl(T.dark, 0.52, 0.14, 0.15, 0.055, 1.25, { n: 6, axis: 'z', b: 0 });
  });
  for (const x of [0.52, -0.52]) k.muzzle(0, t, x, 0.14, 1.45);
}

// ------------------------------------------------------------------ the command Frames, 8.5 units tall
// Right arm (-X) carries the cannon, left arm (+X) the builder's hand.
function frameArms(k, torso, gunAt, handAt, kick) {
  const arm = k.part('gunArm', torso, gunAt, { type: 'pitch', weapon: 0 });
  const tube = k.part('barrel', arm, [0, 0, 0], { type: 'recoil', weapon: 0, dist: kick });
  const hand = k.part('buildArm', torso, handAt, { type: 'arm', phase: 0, swing: 0.16 });
  return { arm, tube, hand };
}
function buildHand(k, hand, at, S0, r) {
  const t = k.part('tool', hand, at, { type: 'spin', axis: 'z', speed: 5, when: 'working' });
  t.cyl(S0.dark, 0, 0, -r * 0.5, r, r * 0.9, { n: 9, axis: 'z', b: 0.05 });
  t.cyl(S0.weld, 0, 0, r * 0.38, r * 0.45, r * 0.3, { n: 8, axis: 'z', b: 0.03 });
  for (let i = 0; i < 3; i++) t.in(0, 0, 0, { rz: i / 3 * PI * 2 },
    () => t.across(S0.trim, [[0, r * 0.7], [r * 0.9, r * 1.25], [r * 2.1, r * 0.5], [r * 1.9, r * 0.34], [r * 0.9, r * 0.8], [r * 0.1, r * 0.4]], 0,
    r * 0.42, { b: 0.03 }));
  k.tool = { part: k.parts.indexOf(t), x: 0, y: 0, z: r * 1.6 };
}
function solMarshal(k) {
  const p = k.part('pelvis');
  p.along(S.hull, hoodSection(1.7, 0.95, 0.3), -0.8, 0.8, { y: 3.1, b: 0.1 }); p.cyl(S.dark, -1.25, 3.55, 0, 0.42, 2.5, { n: 10, axis: 'x' });
  p.box(S.team, 0, 3.2, 0.82, 0.9, 0.6, 0.16, { b: 0.05 }); p.cyl(S.dark, 0, 3.95, 0, 0.72, 0.4, { n: 12 });
  legs(k, p, [1.3, 3.55, 0], [0.06, -1.55, 0.42], { swing: 0.36, bend: 0.26, lift: 0.45 }, (a, b) => {
    a.cyl(S.team, -0.1, 0, 0, 0.56, 0.62, { n: 10, axis: 'x', b: 0.1 });
    a.tube(S.plate, [[0.1, -0.2, 0], [0.06, -1.5, 0.4]], [0.42, 0.34], { n: 8 }); a.bar(S.steel, [0.1, -0.3, -0.4], [0.06, -1.5, -0.05], 0.1);
    a.across(S.team, [[-0.2, -0.2], [0.42, -0.25], [0.85, -1.2], [0.6, -1.35], [0.0, -1.1]], 0.36, 0.2, { b: 0.05 });
    b.cyl(S.dark, -0.34, 0, 0, 0.4, 0.68, { n: 9, axis: 'x' }); b.cyl(S.trim, 0.3, 0, 0, 0.24, 0.12, { n: 8, axis: 'x' });
    b.tube(S.hull, [[0, -0.1, 0], [0, -1.55, -0.42]], [0.33, 0.28], { n: 8 });
    // shin guard is a plough share
    b.across(S.blade, [[0.3, 0.2], [0.56, 0.0], [0.42, -0.7], [0.3, -1.4], [0.6, -1.7], [0.1, -1.62], [0.04, -0.8]], 0, 0.86, { b: 0.05 });
    b.box(S.team, 0.02, -0.55, 0.5, 0.5, 0.42, 0.1, { b: 0.04, rx: 0.1 });
    b.box(S.dark, 0, -2.0, -0.15, 1.12, 0.36, 1.9, { c: 0.26, b: 0.1, tz: 0.86 });
    b.across(S.trim, [[0.55, -2.0], [1.25, -2.0], [0.85, -1.72], [0.6, -1.62]], 0, 1.0, { b: 0.04 });
  });
  const t = k.part('torso', p, [0, 4.25, 0], { type: 'yaw', weapon: 0 });
  // a great rounded bonnet, cab glass set into the brow
  t.along(S.hull, hoodSection(2.9, 2.5, 0.75, 3), -1.35, 1.0, { b: 0.14, crease: 0.7, s1: [0.88, 0.92] });
  t.along(S.team, hoodSection(3.02, 0.8, 0.72, 3), -1.2, 0.55, { y: 1.82, b: 0.1, crease: 0.7 });
  t.box(S.dark, 0, 1.3, 0.9, 1.9, 0.86, 0.5, { b: 0.08, tz: 0.7, sz: -0.05 }); t.box(S.glass, 0, 1.44, 1.0, 1.62, 0.5, 0.4, { b: 0.04, tz: 0.8 });
  t.mir(() => t.box(S.dark, 0.4, 1.42, 1.02, 0.08, 0.56, 0.42, { b: 0 }));
  t.box(S.plate, 0, 0.3, 1.0, 1.7, 0.86, 0.34, { b: 0.08 });
  for (let i = -2; i <= 2; i++) t.box(S.dark, i * 0.3, 0.42, 1.14, 0.14, 0.6, 0.08, { b: 0 });
  // field pack: two solar wings and stacks
  t.box(S.plate, 0, 0.5, -1.65, 1.9, 1.7, 0.7, { b: 0.1 }); t.mir(() => {
    exhaust(t, S, 0.5, 2.0, -1.75, 1.35, 0.15); t.bar(S.steel, [0.7, 1.7, -1.8], [1.45, 2.75, -2.0], 0.08);
    solarPlate(t, S, 1.6, 2.86, -1.95, 1.5, 1.7, { rx: 0.5, rz: -0.34, nx: 3, nz: 3, t: 0.12 });
    t.ball(S.team, 1.72, 1.75, -0.1, 0.72, { n: 10, m: 6, sy: 0.9 }); t.box(S.lamp, 1.0, 2.22, 0.92, 0.3, 0.2, 0.2, { b: 0 });
  });
  const { arm, tube, hand } = frameArms(k, t, [-2.05, 1.5, 0], [2.05, 1.5, 0], 0.9);
  arm.tube(S.plate, [[0, 0, 0], [-0.12, -1.0, 0.1]], [0.4, 0.34], { n: 8 });
  arm.along(S.hull, hoodSection(1.0, 1.05, 0.36), -0.75, 1.35, { x: -0.12, y: -1.65, b: 0.1, crease: 0.7 });
  arm.box(S.team, -0.12, -0.62, 0.3, 0.8, 0.14, 1.6, { b: 0.05 });
  arm.cyl(S.trim, -0.56, -1.2, -0.25, 0.42, 0.88, { n: 9, axis: 'x' });
  solBarrel(tube, S, 2.9, 0.26, { x: -0.12, y: -1.12, z: 1.2 }); k.muzzle(0, tube, -0.12, -1.12, 4.15);
  hand.tube(S.plate, [[0, 0, 0], [0.12, -1.15, -0.1]], [0.38, 0.3], { n: 8 }); hand.cyl(S.dark, -0.24, -1.2, -0.1, 0.36, 0.72, { n: 9, axis: 'x' });
  hand.along(S.team, hoodSection(0.72, 0.72, 0.26), 0, 1.45, { x: 0.12, y: -1.56, b: 0.08, s1: 0.82, crease: 0.7 });
  hand.bar(S.steel, [0.12, -0.7, 0.3], [0.12, -0.95, 1.3], 0.07);
  buildHand(k, hand, [0.12, -1.24, 1.75], S, 0.36);
}
function varnMarshal(k) {
  const p = k.part('pelvis');
  steps(p, V, 0, 2.75, 0, [[1.7, 0.5, 1.5, 0, V.dark], [2.2, 0.55, 1.7]], { c: 0.24, b: 0.1 });
  p.box(V.dark, 0, 2.95, 0, 3.0, 0.62, 0.8, { b: 0.1 });
  p.box(V.team, 0, 2.5, 0.86, 0.9, 0.95, 0.16, { b: 0.05, tx: 1.2 });
  p.box(V.dark, 0, 3.75, 0, 1.6, 0.35, 1.5, { c: 0.4 });
  legs(k, p, [1.42, 3.2, 0], [0.06, -1.35, 0.2], { swing: 0.32, bend: 0.2, lift: 0.4 }, (a, b) => {
    a.box(V.hull, 0.05, -1.3, 0.1, 0.92, 1.65, 1.05, { c: 0.16, b: 0.1, bb: 0.08 });
    a.box(V.plate, 0.46, -1.0, 0.1, 0.24, 1.3, 1.1, { b: 0.07 });
    a.box(V.team, 0.5, -0.75, 0.1, 0.24, 0.8, 0.74, { b: 0.06 });
    b.box(V.dark, 0, -0.34, 0, 0.8, 0.7, 0.84, { b: 0.06, bb: 0.06 });
    // shins like mine props: stepped slab, studs, a square boot
    b.box(V.plate, 0, -1.45, 0.05, 1.12, 1.35, 1.15, { c: 0.18, tx: 0.86, tz: 0.86, b: 0.1 });
    b.box(V.team, 0, -1.1, 0.62, 0.74, 0.78, 0.14, { b: 0.05, rx: -0.06 });
    b.studs(V.trim, [-0.4, -1.42, 0.68], [0.4, -1.42, 0.68], 3, 0.14, 0.12);
    b.box(V.hull, 0, -1.85, 0.12, 1.5, 0.46, 2.0, { c: 0.26, b: 0.14 }); b.mir(() => b.box(V.dark, 0.4, -1.85, 1.08, 0.46, 0.34, 0.4, { b: 0.08 }));
  });
  const t = k.part('torso', p, [0, 4.05, 0], { type: 'yaw', weapon: 0 });
  // inverted mountain: each course wider than the one below, then a flat keep on top
  steps(t, V, 0, 0, 0, [[2.0, 0.55, 1.7, 0, V.hull], [2.7, 0.65, 2.1, 0, V.plate], [3.3, 0.85, 2.4, 0, V.hull], [2.8, 0.4, 2.1, -0.05, V.team]],
    { c: 0.34, b: 0.12 });
  grate(t, V, 0, 1.0, 1.1, 1.2, 0.62, 5); t.box(V.plate, 0, 1.35, 1.14, 1.7, 0.22, 0.26, { b: 0.06 });
  t.box(V.team, 0, 2.4, 0.2, 1.5, 0.62, 1.25, { c: 0.24, tx: 0.86, tz: 0.86, b: 0.1 });
  t.sign(V.glass, 0, 2.74, 0.8, 1.0, 0.18, { rx: -0.14 });
  t.box(V.hull, 0, 3.0, 0.15, 1.1, 0.2, 0.95, { c: 0.2, b: 0.07 });
  t.mir(() => {
    chimney(t, V, 0.82, 1.9, -1.0, 0.56, 2.35);
    t.box(V.team, 1.95, 1.35, 0, 1.0, 0.75, 1.75, { c: 0.2, b: 0.14, bb: 0.1 });
    t.box(V.team, 1.95, 2.08, 0, 0.8, 0.2, 1.3, { c: 0.16, b: 0.08 });
    t.studs(V.trim, [1.6, 2.27, 0.4], [2.3, 2.27, 0.4], 3, 0.14, 0.07);
  });
  t.box(V.hull, 0, 0.5, -1.35, 2.0, 1.5, 0.7, { b: 0.12 });
  const { arm, tube, hand } = frameArms(k, t, [-2.15, 1.25, 0], [2.15, 1.25, 0], 0.9);
  arm.box(V.dark, -0.05, -1.0, 0, 0.7, 1.1, 0.75, { b: 0.08, bb: 0.08 });
  arm.box(V.hull, -0.1, -1.85, 0.25, 1.3, 1.2, 2.1, { c: 0.2, b: 0.14, bb: 0.14 });
  arm.box(V.team, -0.1, -0.66, 0.25, 0.9, 0.14, 1.5, { c: 0.12, b: 0.06 });
  arm.mir(() => arm.box(V.plate, 0.6, -1.65, 0.3, 0.16, 0.8, 1.6, { b: 0.05 }));
  varnBarrel(tube, V, 2.6, 0.36, { x: -0.1, y: -1.25, z: 1.2 }); k.muzzle(0, tube, -0.1, -1.25, 3.9);
  hand.box(V.dark, 0.05, -1.05, 0, 0.7, 1.15, 0.72, { b: 0.08, bb: 0.08 });
  hand.box(V.plate, 0.1, -1.75, 0.45, 0.95, 0.95, 1.7, { c: 0.16, b: 0.12, bb: 0.12 });
  hand.box(V.team, 0.1, -0.82, 0.45, 0.66, 0.12, 1.2, { b: 0.05 });
  buildHand(k, hand, [0.1, -1.28, 1.6], V, 0.42);
}
function tideMarshal(k) {
  const p = k.part('pelvis');
  p.cyl(T.dark, -1.05, 3.85, 0, 0.36, 2.1, { n: 10, axis: 'x' });
  p.up(T.hull, cutRect(1.4, 1.3, 0.34), 3.4, 0.85, { grow: 1.1, b: 0.1, bb: 0.1 });
  p.across(T.team, [[0.6, 3.3], [0.95, 3.6], [0.78, 4.1], [0.55, 4.1]], 0, 0.8, { b: 0.05 });
  legs(k, p, [1.1, 3.85, 0], [0.16, -1.6, -0.72], { swing: 0.4, bend: 0.3, lift: 0.5 }, (a, b) => {
    a.ball(T.trim, 0.06, 0, 0, 0.5, { n: 9, m: 6 }); a.tube(T.plate, [[0.06, -0.1, 0], [0.16, -1.6, -0.72]], [0.4, 0.24], { n: 8 });
    a.across(T.team, [[0.35, 0.05], [0.42, -0.5], [-0.1, -1.4], [-0.45, -1.5], [-0.4, -0.7], [-0.1, 0.1]], 0.42, 0.18, { b: 0.05 });
    b.cyl(T.dark, -0.26, 0, 0, 0.3, 0.52, { n: 9, axis: 'x' }); b.tube(T.trim, [[0, 0, 0], [0, -1.75, 0.78]], [0.24, 0.17], { n: 8 });
    b.tube(T.plate, [[0, -0.2, -0.2], [0, -1.3, 0.3]], 0.08, { n: 5 });
    // long bow-shaped shin guard and a splayed foot
    b.across(T.team, [[0.12, 0.28], [0.5, -0.1], [1.0, -1.35], [0.62, -1.25], [0.2, -0.45]], 0, 0.5, { b: 0.06 });
    b.across(T.hull, [[0.15, -2.25], [2.0, -2.25], [1.5, -1.98], [0.9, -1.72], [0.5, -1.8]], 0, 0.95,
      { b: 0.06, widthAt: z => 1.08 - Math.max(0, z - 0.4) * 0.42 });
    b.across(T.hull, [[0.4, -2.25], [-0.35, -2.25], [0.3, -1.95]], 0, 0.5, { b: 0.05 });
  });
  const t = k.part('torso', p, [0, 4.35, 0], { type: 'yaw', weapon: 0 });
  // the chest is the forepart of a ship
  t.in(0, 0, 0, () => shipHull(t, T, { z0: -1.35, z1: 2.15, w: 2.7, y0: 0, y1: 1.7, rake: 1.3, keel: 0.5, stripe: T.team, sheer: 0.3, lip: 0.14,
    wall: 0.12, shoulder: 0.42 }));
  bridge(t, T, 0, 1.55, -0.05, 1.5, 0.85, 1.3); bridge(t, T, 0, 2.42, -0.3, 0.8, 0.4, 0.7, { roof: T.trim });
  mast(t, T, 0, 2.4, -0.95, 1.7, { r: 0.09, yards: [[0.45, 1.5], [0.72, 0.9]], rake: 0.3 });
  domeOn(t, T, 0.62, 1.6, -0.95, 0.32);
  domeOn(t, T, -0.62, 1.6, -0.95, 0.32);
  t.across(T.team, [[-0.9, 1.4], [-1.5, 1.6], [-2.3, 3.0], [-1.9, 3.0], [-1.0, 2.1]], 0, 0.14, { b: 0.04 });
  t.mir(() => {
    t.lathe(T.trim, 1.3, 1.25, 0, [[0.34, 0], [0.52, 0.2], [0.52, 0.5], [0.3, 0.72]], { n: 10, axis: 'x' });
    t.across(T.team, [[-0.9, 1.4], [0.9, 1.4], [0.5, 1.95], [-0.7, 1.95]], 1.75, 0.7, { b: 0.1 });
    rail(t, T, [[0.95, 1.65, 0.9], [0.6, 1.76, 1.35], [0.22, 1.88, 1.75]], 0.26);
  });
  const { arm, tube, hand } = frameArms(k, t, [-1.85, 1.35, 0], [1.85, 1.35, 0], 1.0);
  arm.tube(T.plate, [[0, 0, 0], [-0.15, -1.05, -0.15]], [0.3, 0.24], { n: 8 });
  arm.across(T.hull, [[-1.1, -1.5], [1.2, -1.55], [1.5, -1.25], [1.1, -0.86], [-0.7, -0.78], [-1.3, -1.1]], -0.15, 0.76, { b: 0.1 });
  arm.across(T.team, [[1.0, -0.92], [0.9, -0.74], [-0.7, -0.66], [-0.8, -0.84]], -0.15, 0.56, { b: 0.05 });
  tideBarrel(tube, T, 3.7, 0.2, { x: -0.15, y: -1.2, z: 1.2, n: 9 }); k.muzzle(0, tube, -0.15, -1.2, 4.95);
  hand.tube(T.plate, [[0, 0, 0], [0.15, -1.1, -0.35]], [0.28, 0.2], { n: 8 });
  hand.cyl(T.dark, -0.08, -1.12, -0.35, 0.26, 0.46, { n: 8, axis: 'x' });
  hand.tube(T.trim, [[0.15, -1.12, -0.35], [0.12, -1.1, 1.5]], [0.2, 0.15], { n: 7 });
  hand.across(T.team, [[-0.2, -0.92], [1.0, -0.98], [0.8, -0.72], [0.1, -0.66]], 0.14, 0.3, { b: 0.05 });
  hand.bar(T.dark, [0.13, -0.8, 0.0], [0.12, -0.98, 1.4], 0.03);
  buildHand(k, hand, [0.12, -1.1, 1.72], T, 0.32);
}

// ------------------------------------------------------------------ Daybreaker: Solmark lens, Varn plate, Tidewright aim
const RED = mat('#c23b2b'), RED_DARK = mat('#8c2a20'), BLUE = mat('#2d7fcd'), BLUE_PALE = mat('#bfe0ff');
function daybreaker(k) {
  const b = k.part('platform');
  // deck, belly and the vermilion skirt of slabs the Varn sent drawings for
  b.up(S.hull, cutRect(9.0, 12.4, 2.6), 8.0, 1.5, { b: 0.2, bb: 0.7 });
  b.up(S.plate, cutRect(8.0, 11.2, 2.3), 9.5, 0.7, { b: 0.18 });
  b.cyl(S.dark, 0, 6.7, 0, 2.0, 1.5, { n: 12, r2: 2.9 }); b.cyl(S.glass, 0, 6.55, 0, 1.2, 0.2, { n: 12, b: 0 });
  b.mir(() => {
    for (const z of [-2.7, 0, 2.7]) {
      b.box(RED, 4.62, 8.0, z, 0.6, 1.9, 2.4, { b: 0.14, bb: 0.1, tz: 0.92, sx: -0.14 });
      b.studs(V.trim, [4.94, 8.4, z - 0.8], [4.94, 8.4, z + 0.8], 3, 0.22, 0.2);
    }
    b.in(3.35, 8.0, 5.0, { ry: 0.78 }, () => b.box(RED, 0, 0, 0.3, 2.9, 1.9, 0.6, { b: 0.14, bb: 0.1, sz: -0.1 }));
    b.in(3.35, 8.0, -5.0, { ry: 2.36 }, () => b.box(RED, 0, 0, 0.3, 2.9, 1.9, 0.6, { b: 0.14, bb: 0.1, sz: -0.1 }));
    hood(b, S, S.team, 2.55, 10.1, -4.4, 3.6, 1.9, 1.15, { r: 0.5, nose: 0.8, b: 0.12 });
    solarPlate(b, S, 5.6, 10.35, -2.9, 2.6, 3.4, { rz: -0.3, nx: 3, nz: 4, t: 0.16 });
    b.bar(S.steel, [4.2, 9.5, -2.9], [5.4, 10.1, -2.9], 0.14);
    chimney(b, V, 1.15, 10.0, -5.0, 0.8, 2.2, { m: RED_DARK });
    // Tidewright sensor masts, blue, one at each front corner of the deck
    b.tube(BLUE, [[3.4, 10.0, 4.2], [3.5, 14.4, 4.0]], [0.24, 0.12], { n: 7 });
    b.ball(BLUE_PALE, 3.5, 14.6, 4.0, 0.52, { n: 10, m: 6 });
    b.bar(BLUE, [2.8, 12.6, 4.1], [4.2, 12.6, 4.1], 0.1);
    b.bar(BLUE, [3.0, 13.4, 4.05], [4.0, 13.4, 4.05], 0.08);
  });
  cab(b, S, 0, 9.9, 5.2, 2.7, 1.5, 1.7); b.box(S.team, 0, 9.4, 6.15, 3.4, 0.5, 0.7, { b: 0.1 });
  b.box(RED, 0, 8.0, 6.1, 3.3, 1.5, 0.7, { b: 0.14, bb: 0.1 });
  b.sign(S.lamp, 0.9, 8.9, 6.47, 0.7, 0.34);
  b.sign(S.lamp, -0.9, 8.9, 6.47, 0.7, 0.34);
  // four legs: ploughshare shins, slab knees
  for (const [n, x, z, phase] of [['FL', 1, 1, 0], ['FR', -1, 1, PI], ['BL', 1, -1, PI], ['BR', -1, -1, 0]]) {
    const l = k.part('leg' + n, b, [x * 3.9, 8.3, z * 3.9], { type: 'leg', phase, swing: 0.2, lift: 0.9 });
    l.in(0, 0, 0, { sx: x, sy: 1, sz: 1 }, () => {
      const f = z > 0 ? 1 : -1;
      l.ball(S.dark, 0, 0, 0, 1.2, { n: 10, m: 6 });
      l.tube(S.plate, [[0, 0, 0], [2.4, 0.9, f * 0.9]], [0.95, 0.8], { n: 8 });
      l.in(1.2, 0.55, f * 0.45, { rz: 0.36, ry: -f * 0.36 }, () => l.box(S.team, 0, 0.7, 0, 2.3, 0.35, 1.5, { b: 0.12, c: 0.24 }));
      l.cyl(S.dark, 2.5, 0.9, f * 0.9 - 1.0, 1.05, 2.0, { n: 10, axis: 'z', b: 0.12 });
      l.in(2.95, 0.75, f * 0.9, { rz: -0.35 }, () => l.box(RED, 0.4, -0.6, 0, 0.6, 1.9, 2.3, { b: 0.16, c: 0.2 }));
      l.tube(S.hull, [[2.5, 0.9, f * 0.9], [2.7, -6.6, f * 1.3]], [0.8, 0.62], { n: 8 });
      l.bar(S.steel, [1.8, 0.2, f * 0.9], [2.1, -5.2, f * 1.2], 0.2);
      l.in(2.62, -5.9, f * 1.2, { rz: 0.02 }, () => {
        l.up(S.team, cutRect(1.9, 2.1, 0.5), 1.2, 3.4, { grow: 0.8, b: 0.16, bb: 0.1 });
        l.up(RED, cutRect(2.2, 2.4, 0.6), 0.1, 1.2, { grow: 0.9, b: 0.14, bb: 0.1 });
      });
      l.up(S.dark, circle(1.75, 9).map(([a, c]) => [a + 2.7, c + f * 1.3]), -8.3, 0.95, { b: 0.24, grow: 1 });
      for (const a of [0.2, 2.3, 4.4]) l.in(2.7, -8.3, f * 1.3, { ry: a },
        () => l.across(S.blade, [[1.3, 0], [2.5, 0], [1.9, 0.5], [1.4, 0.95]], 0, 0.9, { b: 0.08 }));
    });
  }
  // the lens: yoke turns, dish tips
  const y = k.part('yoke', b, [0, 10.2, -0.6], { type: 'yaw', weapon: 0 });
  y.cyl(S.dark, 0, -0.1, 0, 2.7, 0.55, { n: 16 }); y.cyl(S.team, 0, 0.4, 0, 2.2, 0.5, { n: 16, r2: 1.7 });
  y.mir(() => y.across(RED, [[-1.4, 0.4], [1.3, 0.4], [0.6, 5.2], [-0.6, 5.2]], 2.3, 0.7, { b: 0.14 }));
  y.mir(() => {
    y.cyl(S.trim, 2.6, 4.7, 0, 0.8, 0.3, { n: 10, axis: 'x', b: 0.08 });
    y.across(S.team, [[-0.8, 1.2], [0.7, 1.2], [0.36, 3.9], [-0.4, 3.9]], 2.68, 0.12, { b: 0.04 });
  });
  const d = k.part('lens', y, [0, 4.7, 0], { type: 'pitch', weapon: 0 });
  d.cyl(S.dark, -2.0, 0, 0, 0.5, 4.0, { n: 10, axis: 'x' });
  d.lathe(S.plate, 0, 0, -2.2, [[0.7, 0], [1.4, 0.5], [1.5, 1.6], [0.9, 2.2]], { n: 14, axis: 'z' });
  d.dish(S.team, 0, 0, -0.1, 4.6, 1.7, { n: 24, inner: mat('#ffe9b8'), t: 0.24, m: 3 });
  d.tube(S.trim, circle(4.62, 24).map(([a, c]) => [a, c, 1.62]), 0.2, { n: 6, closed: true, up: [0, 0, 1] });
  d.lathe(S.glass, 0, 0, 0.35, [[1.5, 0], [1.3, 0.4], [0.7, 0.7], [0, 0.82]], { n: 16, axis: 'z', capA: false });
  d.tube(BLUE, circle(1.62, 16).map(([a, c]) => [a, c, 0.4]), 0.18, { n: 5, closed: true, up: [0, 0, 1] });
  for (let i = 0; i < 3; i++) d.in(0, 0, 0, { rz: i / 3 * PI * 2 + PI / 2 }, () => d.bar(RED, [4.2, 0, 1.5], [0.42, 0, 4.4], 0.13));
  d.cyl(S.dark, 0, 0, 4.0, 0.62, 0.9, { n: 10, axis: 'z', b: 0.1 }); d.ball(S.lamp, 0, 0, 4.95, 0.42, { n: 10, m: 6 }); k.muzzle(0, d, 0, 0, 5.4);
  // side guns; +X is port
  for (const [w, x, n] of [[1, 1, 'port'], [2, -1, 'starboard']]) {
    const g = k.part(n, b, [x * 5.0, 9.75, 1.7], { type: 'yaw', weapon: w });
    g.cyl(S.dark, 0, -0.25, 0, 0.95, 0.4, { n: 12 });
    g.box(RED, 0, 0.1, 0, 1.5, 0.95, 1.8, { c: 0.34, tx: 0.86, tz: 0.86, b: 0.12 });
    g.box(S.team, 0, 1.02, -0.05, 0.9, 0.16, 1.1, { c: 0.16, b: 0.06 });
    varnBarrel(g, V, 2.7, 0.2, { y: 0.55, z: 0.75 }); k.muzzle(w, g, 0, 0.55, 3.5);
  }
  const f = k.part('flak', b, [0, 10.2, -4.3], { type: 'yaw', weapon: 3 });
  f.cyl(S.dark, 0, -0.1, 0, 0.85, 0.35, { n: 10 }); f.box(BLUE, 0, 0.2, 0, 1.2, 0.8, 1.2, { c: 0.26, b: 0.1 });
  f.in(0, 0.85, 0.1, { rx: -0.7 }, () => f.mir(() => {
    for (const c of [0.24, 0.56]) f.cyl(T.trim, c, 0, 0, 0.09, 1.9, { n: 6, axis: 'z', b: 0.02 });
  }));
  for (const c of [0.4, -0.4]) k.muzzle(3, f, c, 2.1, 1.55);
}

export const WALKERS = {
  raider: { solmark: solRaider, varn: varnRaider, tidewright: tideRaider },
  marshal: { solmark: solMarshal, varn: varnMarshal, tidewright: tideMarshal },
  daybreaker,
};
