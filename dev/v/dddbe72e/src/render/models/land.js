// Ground vehicles. One builder per role and banner; the shared pieces live in style.js.
import { SOLMARK as S, VARN as V, TIDE as T, PI, belt, triTrack, slabTrack, wheel, solBarrel, varnBarrel, tideBarrel, hood, cab, solarPlate, exhaust, plough, steps, chimney, grate, shipHull, bridge, mast, rail, cutRect, circle, hoodSection } from './style.js';

// Turret, mantlet and barrel for weapon w. at: turret ring on the hull. gun: trunnion inside the turret.
export function gunMount(k, hull, at, gun, { w = 0, kick = 0.35, name = '' } = {}) {
  const turret = k.part(name + 'turret', hull, at, { type: 'yaw', weapon: w });
  const mantlet = k.part(name + 'mantlet', turret, gun, { type: 'pitch', weapon: w });
  const tube = k.part(name + 'barrel', mantlet, [0, 0, 0], { type: 'recoil', weapon: w, dist: kick });
  return { turret, mantlet, tube };
}

// ------------------------------------------------------------------ running gear, scaled per vehicle
// Solmark: long belts that rise to a big rear drive wheel, under rounded fenders. Written for a 4 unit belt, 1.12 tall.
export function solBelts(h, x, w, len, ht, { z = 0, fender = S.team, wheels = 2 } = {}) {
  const a = len / 4.05, b = ht / 1.12, put = l => l.map(([zz, y]) => [z + zz * a, y * b]);
  h.mir(() => {
    const road = Array.from({ length: wheels }, (_, i) => [z + (0.5 - i * 0.9) * a, 0.3 * b, 0.24 * b]);
    belt(h, S, put([[-1.5, 0], [1.35, 0], [1.95, 0.42], [1.8, 0.78], [0.4, 0.86], [-1.2, 1.12], [-1.85, 0.98], [-2.1, 0.55], [-1.9, 0.15]]), x, w,
      { step: 0.34 * Math.max(0.75, a), hubs: [[z - 1.42 * a, 0.58 * b, 0.44 * b, S.team], [z + 1.42 * a, 0.4 * b, 0.3 * b], ...road] });
    if (fender) h.across(fender, put([[1.95, 0.84], [1.4, 0.98], [0.3, 1.02], [-1.1, 1.26], [-1.95, 1.18], [-2.2, 0.9], [-2.25, 0.98], [-2.0, 1.32],
      [-1.1, 1.42], [0.35, 1.18], [1.45, 1.13], [2.02, 0.94]]), x + 0.02, w * 1.16, { b: 0.05 * Math.min(1, a) ** 2, edge: 0.15 });
  });
}
// Varn: a low belt hidden behind a side slab, with a capping slab in team colour and a line of studs.
export function varnBelts(h, x, w, len, ht, { z = 0, cap = V.team, studs = 6, skirt = V.plate, split = 1 } = {}) {
  h.mir(() => {
    slabTrack(h, V, x, z, w, len, ht);
    h.box(skirt, x + w * 0.46, ht * 0.36, z, 0.2, ht * 0.74, len * 0.87, { b: 0.05, tz: 0.96 });
    const run = len * 0.91, one = run / split;
    if (cap) for (let i = 0; i < split; i++) h.box(cap, x, ht, z + (i + 0.5) * one - run / 2, w * 1.2, 0.22, one - (split > 1 ? 0.12 : 0),
      { b: 0.07 });
    if (studs) h.studs(V.trim, [x + w * 0.61, ht * 0.86, z - len * 0.36], [x + w * 0.61, ht * 0.86, z + len * 0.34], studs, 0.1, 0.1);
  });
}
// Tidewright: road wheels in a row, half under the hull.
export function tideWheels(h, x, r, w, zs) { h.mir(() => { for (const z of zs) wheel(h, T, x, r, z, r, w); }); }

// ------------------------------------------------------------------ tank
function solTank(k) {
  const h = k.part('hull');
  solBelts(h, 1.3, 0.72, 4.05, 1.12);
  hood(h, S, S.hull, 0, 0.34, -1.95, 1.85, 1.86, 1.0, { r: 0.42, nose: 0.8 });
  h.box(S.plate, 0, 0.5, -1.98, 1.5, 0.7, 0.3, { tx: 0.9 });
  h.mir(() => { h.bar(S.steel, [0.62, 0.55, 1.6], [0.95, 0.34, 2.15], 0.09); h.box(S.lamp, 0.62, 0.92, 1.72, 0.22, 0.14, 0.14, { b: 0 }); });
  plough(h, S, 0, 0.12, 2.0, 3.3, 0.72);
  exhaust(h, S, 0.62, 1.2, -1.6, 0.75);
  const { turret, mantlet, tube } = gunMount(k, h, [0, 1.36, -0.25], [0, 0.42, 0.7]);
  turret.cyl(S.dark, 0, -0.12, 0, 0.82, 0.18, { n: 12 });
  turret.along(S.plate, hoodSection(1.72, 0.78, 0.34, 2), -1.0, 0.82, { s1: [0.7, 0.86], b: 0.08, crease: 0.7 });
  turret.box(S.team, 0, 0.74, -0.24, 1.16, 0.12, 1.3, { tx: 0.86, tz: 0.88 });
  turret.box(S.glass, 0.34, 0.5, 0.62, 0.36, 0.2, 0.12, { b: 0 });
  turret.cyl(S.dark, -0.3, 0.84, -0.3, 0.24, 0.12, { n: 8 });
  solarPlate(turret, S, 0, 0.72, -1.25, 1.5, 0.7, { rx: 0.5, nx: 4, nz: 2 });
  mantlet.cyl(S.hull, -0.34, 0, 0, 0.26, 0.68, { n: 8, axis: 'x' });
  solBarrel(tube, S, 2.35, 0.115);
  k.muzzle(0, tube, 0, 0, 2.4);
}
function varnTank(k) {
  const h = k.part('hull');
  varnBelts(h, 1.35, 0.8, 4.5, 0.98, { split: 2 });
  h.across(V.hull, [[-2.1, 0.35], [2.1, 0.35], [2.35, 0.7], [1.35, 1.18], [-1.9, 1.18], [-2.2, 0.85]], 0, 1.95, { b: 0.07 });
  h.box(V.plate, 0, 1.12, -0.35, 1.8, 0.2, 2.7, { c: 0.2, b: 0.08 });
  grate(h, V, 0, 0.82, -2.16, 1.1, 0.28, 4);
  h.mir(() => chimney(h, V, 0.62, 1.14, -1.75, 0.34, 0.72));
  const { turret, mantlet, tube } = gunMount(k, h, [0, 1.32, 0.05], [0, 0.44, 0.85], { kick: 0.4 });
  // anvil-shaped turret: waist, wide top slab, horn at the back
  turret.box(V.hull, 0, 0, 0, 1.6, 0.42, 1.7, { c: 0.25, tx: 1.06, tz: 1.06, b: 0 });
  turret.box(V.plate, 0, 0.4, 0, 1.96, 0.4, 2.0, { c: 0.32, b: 0.09 });
  turret.box(V.team, 0, 0.78, -0.1, 1.5, 0.16, 1.5, { c: 0.24, b: 0.07 });
  turret.box(V.dark, 0.38, 0.94, -0.2, 0.5, 0.12, 0.5, { c: 0.1 });
  turret.box(V.hull, 0, 0.3, -1.2, 1.1, 0.42, 0.6, { tz: 0.7, sz: 0.1 });
  turret.studs(V.trim, [-0.82, 0.8, 0.86], [0.82, 0.8, 0.86], 5, 0.1, 0.05);
  mantlet.box(V.hull, 0, -0.3, 0.12, 0.8, 0.6, 0.4, { b: 0.08, bb: 0.08 });
  varnBarrel(tube, V, 1.95, 0.17, { z: 0.15 });
  k.muzzle(0, tube, 0, 0, 2.15);
}
function tideTank(k) {
  const h = k.part('hull');
  tideWheels(h, 1.22, 0.46, 0.5, [-1.55, -0.55, 0.45, 1.4]);
  shipHull(h, T, { z0: -2.2, z1: 2.75, w: 2.7, y0: 0.42, y1: 1.3, rake: 0.9, keel: 0.7, stripe: T.team, sheer: 0.22, lip: 0.1, deck: T.plate });
  h.mir(() => h.box(T.team, 1.18, 1.12, -0.6, 0.42, 0.2, 2.9, { b: 0.06, tx: 0.7 }));
  bridge(h, T, 0, 1.2, -1.5, 1.1, 0.62, 0.8);
  mast(h, T, 0.32, 1.8, -1.7, 1.1, { r: 0.045, yards: [[0.72, 0.6]], rake: 0.2 });
  h.box(T.dark, 0, 1.2, 1.55, 0.5, 0.08, 0.5, { c: 0.1 });
  const { turret, mantlet, tube } = gunMount(k, h, [0, 1.24, 0.25], [0, 0.34, 0.55], { kick: 0.4 });
  turret.cyl(T.dark, 0, -0.06, 0, 0.78, 0.14, { n: 12 });
  // low raked gunhouse
  turret.across(T.plate, [[-0.95, 0.05], [0.95, 0.05], [0.72, 0.4], [0.1, 0.66], [-0.85, 0.6], [-1.05, 0.34]], 0, 1.5,
    { b: 0.07, widthAt: (z, y) => 1 - Math.max(0, z) * 0.28 - y * 0.16 });
  turret.across(T.team, [[0.42, 0.55], [0.1, 0.72], [-0.8, 0.66], [-0.84, 0.56]], 0, 0.95, { b: 0.04 });
  turret.box(T.glass, 0.44, 0.42, 0.46, 0.26, 0.12, 0.16, { b: 0 });
  mantlet.cyl(T.hull, -0.24, 0, 0, 0.2, 0.48, { n: 8, axis: 'x' });
  tideBarrel(tube, T, 2.7, 0.105);
  k.muzzle(0, tube, 0, 0, 2.75);
}

// ------------------------------------------------------------------ engineer: a small chassis with one tool arm
// The working head spins while it builds. k.tool marks where the build beam leaves the machine.
function toolHead(k, parent, at, S0, r = 0.24) {
  const t = k.part('tool', parent, at, { type: 'spin', axis: 'z', speed: 7, when: 'working' });
  t.cyl(S0.dark, 0, 0, -r * 0.8, r, r * 1.3, { n: 8, axis: 'z', b: 0.03 });
  for (let i = 0; i < 3; i++) t.in(0, 0, 0, { rz: i / 3 * PI * 2 },
    () => t.box(S0.trim, 0, r * 0.62, r * 0.4, r * 0.34, r * 0.4, r * 1.5, { b: 0.02, tz: 0.6 }));
  t.cyl(S0.weld, 0, 0, r * 0.45, r * 0.42, r * 0.5, { n: 6, axis: 'z', b: 0 });
  k.tool = { part: k.parts.indexOf(t), x: 0, y: 0, z: r * 1.4 };
  return t;
}
function solEngineer(k) {
  const h = k.part('hull');
  solBelts(h, 0.98, 0.5, 3.1, 0.92, { wheels: 1 });
  hood(h, S, S.team, 0, 0.36, 0.1, 1.75, 1.16, 0.86, { r: 0.4, nose: 0.82 });
  h.box(S.hull, 0, 0.36, -0.6, 1.4, 0.56, 1.7, { b: 0.07 });
  cab(h, S, 0, 0.9, -0.36, 1.12, 0.92, 0.95);
  exhaust(h, S, 0.42, 1.1, 0.42, 0.72, 0.07);
  // tiller drum across the back, with curved teeth
  h.cyl(S.steel, -1.0, 0.5, -1.92, 0.2, 2.0, { n: 7, axis: 'x', b: 0 });
  for (let i = 0; i < 7; i++) h.in(-0.9 + i * 0.3, 0.5, -1.92, { rx: i * 1.1 },
    () => h.across(S.blade, [[-0.06, 0], [0.08, 0], [0.16, 0.36], [0.02, 0.46], [0.06, 0.3]], 0, 0.09, { b: 0 }));
  h.mir(() => h.bar(S.hull, [0.62, 0.72, -1.3], [0.7, 0.52, -1.92], 0.07));
  // boom over the shoulder
  const a = k.part('boom', h, [-0.62, 1.0, -1.1], { type: 'bob', amp: 0.05, speed: 1.3 });
  a.cyl(S.team, 0, -0.1, 0, 0.26, 0.3, { n: 8 });
  a.tube(S.trim, [[0, 0.1, 0], [0, 1.32, 0.35]], [0.13, 0.1], { n: 4, crease: 0, phase: PI / 4 });
  a.cyl(S.dark, -0.14, 1.34, 0.36, 0.16, 0.28, { n: 8, axis: 'x' });
  a.tube(S.trim, [[0, 1.34, 0.36], [0, 1.02, 2.1]], [0.11, 0.08], { n: 4, crease: 0, phase: PI / 4 });
  a.bar(S.steel, [0, 0.7, 0.32], [0, 1.18, 1.1], 0.045);
  toolHead(k, a, [0, 1.0, 2.2], S, 0.2);
}
function varnEngineer(k) {
  const h = k.part('hull');
  varnBelts(h, 1.05, 0.62, 3.3, 0.8, { studs: 4, cap: V.plate });
  h.mir(() => h.box(V.team, 1.05, 0.98, -0.7, 0.6, 0.12, 1.4, { b: 0.05 }));
  steps(h, V, 0, 0.3, -0.1, [[1.5, 0.62, 3.1], [1.6, 0.34, 1.5, -0.62, V.plate]]);
  // dozer slab
  h.across(V.blade, [[1.72, 0.08], [2.02, 0.04], [1.9, 0.5], [2.04, 0.92], [1.84, 0.98], [1.68, 0.5]], 0, 2.7, { b: 0.05 });
  h.mir(() => h.box(V.hull, 0.6, 0.28, 1.5, 0.24, 0.24, 0.7, { b: 0.04 }));
  // blockhouse cab with an ember slit
  h.box(V.plate, 0.3, 1.24, -0.4, 0.9, 0.62, 0.95, { c: 0.12, tx: 0.86, tz: 0.86 });
  h.box(V.team, 0.3, 1.84, -0.4, 0.92, 0.14, 0.98, { c: 0.12, b: 0.05 });
  h.sign(V.glass, 0.3, 1.58, 0.06, 0.62, 0.13);
  chimney(h, V, 0.42, 1.2, -1.35, 0.3, 0.9);
  // ore box behind the cab
  h.box(V.hull, -0.38, 1.2, -1.2, 0.8, 0.3, 0.8, { b: 0.05, top: V.soot });
  h.box(V.rust, -0.38, 1.42, -1.2, 0.5, 0.2, 0.5, { b: 0.08, ry: 0.5, tx: 0.6, tz: 0.6 });
  const a = k.part('boom', h, [-0.6, 1.2, -0.15], { type: 'bob', amp: 0.04, speed: 1.1 });
  a.box(V.hull, 0, -0.1, 0, 0.5, 0.5, 0.56, { c: 0.1 });
  a.in(0, 0.32, 0, { rx: -0.62 }, () => {
    a.box(V.plate, 0, -0.17, 0.7, 0.32, 0.34, 1.5, { b: 0.05, bb: 0.05 });
    a.box(V.team, 0, 0.17, 0.6, 0.24, 0.05, 1.0, { b: 0 });
  });
  a.box(V.dark, 0, 1.02, 1.16, 0.42, 0.42, 0.42, { b: 0.06, bb: 0.06 });
  a.box(V.plate, 0, 1.05, 1.62, 0.28, 0.28, 0.7, { b: 0.04, bb: 0.04 });
  toolHead(k, a, [0, 1.18, 2.1], V, 0.24);
}
function tideEngineer(k) {
  const h = k.part('hull');
  tideWheels(h, 0.92, 0.4, 0.4, [-1.05, 0, 1.0]);
  shipHull(h, T, { z0: -1.7, z1: 2.05, w: 2.1, y0: 0.4, y1: 1.12, rake: 0.55, stripe: T.team, sheer: 0.22, lip: 0.1 });
  h.mir(() => h.tube(T.rubber, [[1.04, 1.06, -1.5], [1.1, 1.08, 0], [0.86, 1.16, 1.0], [0.3, 1.28, 1.75]], 0.09, { n: 5 }));
  bridge(h, T, 0, 1.02, 0.42, 1.0, 0.72, 0.85);
  h.cyl(T.plate, 0.0, 1.72, 0.0, 0.16, 0.5, { n: 8, r2: 0.13 }); h.cyl(T.team, 0, 1.96, 0, 0.17, 0.12, { n: 8, b: 0 });
  const a = k.part('boom', h, [0, 1.02, -0.85], { type: 'bob', amp: 0.05, speed: 1.2 });
  a.cyl(T.dark, 0, 0, 0, 0.36, 0.18, { n: 10 });
  a.cyl(T.team, 0, 0.14, 0, 0.24, 0.42, { n: 8 });
  // lattice crane jib reaching over the bridge
  a.mir(() => a.bar(T.trim, [0.17, 0.4, -0.1], [0.06, 1.5, 2.3], 0.05));
  for (let i = 1; i < 5; i++) {
    const t = i / 5;
    a.bar(T.trim, [0.17 - t * 0.1, 0.4 + t * 1.1, -0.1 + t * 2.4], [-0.17 + t * 0.12, 0.4 + (t + 0.12) * 1.1, -0.1 + (t + 0.12) * 2.4], 0.03);
  }
  a.bar(T.steel, [0, 0.5, -0.1], [0, 1.45, -0.45], 0.05); a.bar(T.dark, [0, 1.45, -0.45], [0, 1.5, 2.3], 0.02);
  toolHead(k, a, [0, 1.22, 2.45], T, 0.2);
  a.bar(T.dark, [0, 1.5, 2.3], [0, 1.3, 2.4], 0.03);
}

// ------------------------------------------------------------------ scout: light, quick, with a spinning radar
function solScout(k) {
  const h = k.part('hull');
  h.mir(() => {
    wheel(h, S, 0.86, 0.56, -0.72, 0.56, 0.42, { hub: S.team }); wheel(h, S, 0.78, 0.38, 0.98, 0.38, 0.3, { hub: S.team });
    h.bar(S.steel, [0.3, 0.6, 0.7], [0.72, 0.4, 0.98], 0.05); h.bar(S.steel, [0.3, 0.75, -0.6], [0.72, 0.56, -0.72], 0.06);
    h.across(S.team, [[-1.3, 0.98], [-0.8, 1.2], [-0.2, 1.1], [0.0, 0.86], [0.02, 0.94], [-0.18, 1.2], [-0.8, 1.32], [-1.36, 1.06]], 0.86, 0.5,
      { b: 0.03 });
  });
  h.along(S.team, hoodSection(0.72, 0.56, 0.24), -0.1, 1.5, { y: 0.4, s1: [0.6, 0.62], b: 0.06, crease: 0.7 });
  h.box(S.hull, 0, 0.4, -0.7, 0.9, 0.46, 1.2, { b: 0.07 });
  cab(h, S, 0, 0.82, -0.2, 0.76, 0.5, 0.7);
  // the ears that gave it the name
  h.mir(() => h.tube(S.trim, [[0.22, 0.9, -1.1], [0.32, 1.5, -1.3], [0.36, 1.85, -1.62]], [0.05, 0.075, 0.02], { n: 5, sq: 0.6 }));
  h.box(S.lamp, 0, 0.62, 1.48, 0.3, 0.1, 0.04, { b: 0 });
  const g = k.part('gun', h, [0, 1.42, -0.2], { type: 'yaw', weapon: 0 });
  g.cyl(S.dark, 0, -0.04, 0, 0.2, 0.12, { n: 8 });
  g.box(S.hull, 0, 0.04, 0.02, 0.2, 0.18, 0.42);
  g.cyl(S.steel, 0, 0.14, 0.2, 0.045, 0.7, { n: 6, axis: 'z', b: 0 });
  k.muzzle(0, g, 0, 0.14, 0.92);
  const d = k.part('radar', h, [0, 0.92, -1.05], { type: 'spin', axis: 'y', speed: 2.2, when: 'always' });
  d.cyl(S.steel, 0, -0.1, 0, 0.05, 0.42, { n: 6, b: 0 });
  d.in(0, 0.36, 0, { rx: -0.25 }, () => d.box(S.trim, 0, -0.12, 0.05, 0.64, 0.24, 0.06, { b: 0.02 }));
}
function varnScout(k) {
  const h = k.part('hull');
  varnBelts(h, 0.72, 0.42, 2.5, 0.62, { studs: 0, cap: null });
  // one long wedge, like the head of a pick
  h.across(V.plate, [[-1.3, 0.3], [1.0, 0.24], [1.72, 0.42], [0.5, 0.98], [-0.9, 1.1], [-1.4, 0.8]], 0, 1.3,
    { b: 0.08, widthAt: (z, y) => (z > 0 ? 1 - z * 0.36 : 1) - (y > 0.9 ? 0.22 : 0) });
  h.across(V.team, [[0.46, 1.02], [-0.88, 1.13], [-0.92, 1.05], [0.42, 0.94]], 0, 0.9, { b: 0.02, widthAt: z => (z > 0 ? 0.84 : 1) });
  h.across(V.blade, [[1.0, 0.28], [1.95, 0.4], [1.0, 0.72]], 0, 0.3, { b: 0.05 });
  h.mir(() => {
    h.box(V.team, 0.72, 0.62, -0.1, 0.56, 0.16, 2.2, { b: 0.05, tz: 0.9 });
    h.sign(V.glass, 0.26, 0.8, 0.96, 0.24, 0.08, { rx: -0.55 });
  });
  chimney(h, V, 0, 1.0, -1.05, 0.26, 0.42);
  const g = k.part('gun', h, [0, 1.14, -0.25], { type: 'yaw', weapon: 0 });
  g.box(V.hull, 0, -0.02, 0, 0.46, 0.26, 0.56, { c: 0.08 });
  g.box(V.steel, 0, 0.06, 0.55, 0.13, 0.13, 0.7, { b: 0 }); g.box(V.dark, 0, 0.02, 0.92, 0.2, 0.2, 0.16, { b: 0.03 });
  k.muzzle(0, g, 0, 0.12, 1.02);
  const d = k.part('radar', h, [0.32, 1.1, -0.85], { type: 'spin', axis: 'y', speed: 1.6, when: 'always' });
  d.box(V.dark, 0, 0, 0, 0.1, 0.42, 0.1, { b: 0 }); d.box(V.trim, 0, 0.36, 0, 0.6, 0.2, 0.12, { b: 0.03 });
}
function tideScout(k) {
  const h = k.part('hull');
  tideWheels(h, 0.66, 0.34, 0.28, [-0.78, 0.62]);
  shipHull(h, T, { z0: -1.35, z1: 1.8, w: 1.36, y0: 0.34, y1: 0.86, rake: 0.7, stripe: T.team, sheer: 0.12, lip: 0.08, deck: T.team });
  h.across(T.glass, [[0.36, 0.8], [0.62, 0.8], [0.2, 1.08], [0.02, 1.06]], 0, 0.62, { b: 0.02 });
  h.across(T.trim, [[0.2, 0.8], [0.1, 1.12], [-0.5, 1.1], [-0.66, 0.8]], 0, 0.7, { b: 0.05 });
  h.mir(() => h.box(T.team, 0.76, 0.72, -0.78, 0.34, 0.09, 0.9, { b: 0.03 }));
  mast(h, T, 0, 0.8, -0.9, 1.0, { r: 0.05, rake: 0.16 });
  const g = k.part('gun', h, [0, 0.92, 0.92], { type: 'yaw', weapon: 0 });
  g.cyl(T.plate, 0, -0.1, 0, 0.17, 0.2, { n: 8 });
  g.cyl(T.dark, 0, 0.14, -0.12, 0.05, 0.86, { n: 6, axis: 'z', b: 0 });
  k.muzzle(0, g, 0, 0.14, 0.76);
  const d = k.part('radar', h, [0, 1.72, -1.05], { type: 'spin', axis: 'y', speed: 2.6, when: 'always' });
  d.dish(T.trim, 0, 0.04, 0.02, 0.26, 0.1, { n: 9, inner: T.team, m: 1, t: 0.04 });
}

// ------------------------------------------------------------------ artillery: the tube is the vehicle
function solArty(k) {
  const h = k.part('hull');
  solBelts(h, 1.12, 0.6, 3.7, 0.95);
  h.box(S.hull, 0, 0.36, -0.05, 1.7, 0.5, 3.5, { b: 0.08 });
  hood(h, S, S.team, 0, 0.5, 0.95, 2.05, 1.3, 0.62, { r: 0.28, nose: 0.84 });
  cab(h, S, 0.52, 0.82, 0.78, 0.66, 0.62, 0.66);
  // two spades that dig in behind
  h.mir(() => {
    h.bar(S.steel, [0.55, 0.55, -1.6], [0.8, 0.45, -2.15], 0.09);
    h.across(S.blade, [[-2.1, 0.02], [-2.02, 0.02], [-2.1, 0.7], [-2.26, 0.7]], 0.8, 0.62, { b: 0.02 });
  });
  const { turret, mantlet, tube } = gunMount(k, h, [0, 0.9, -0.5], [0, 0.5, 0], { kick: 0.6 });
  turret.cyl(S.dark, 0, -0.04, 0, 0.74, 0.16, { n: 12 });
  turret.mir(() => {
    turret.across(S.team, [[-0.6, 0.08], [0.55, 0.08], [0.25, 0.66], [-0.2, 0.72]], 0.46, 0.14, { b: 0.03 });
    turret.cyl(S.trim, 0.5, 0.5, 0, 0.16, 0.08, { n: 7, axis: 'x', b: 0.02 });
  });
  // spring boxes either side of a fat tube
  mantlet.box(S.hull, 0, -0.26, 0.1, 0.72, 0.5, 0.9, { b: 0.08, bb: 0.08 });
  mantlet.mir(() => mantlet.cyl(S.steel, 0.29, 0.12, -0.35, 0.08, 1.5, { n: 6, axis: 'z', b: 0 }));
  tube.lathe(S.plate, 0, 0, 0, [[0.27, -0.65], [0.3, -0.4], [0.25, 0.2], [0.22, 1.7], [0.31, 1.78], [0.31, 2.05]],
    { n: 10, axis: 'z', capB: S.bore });
  tube.cyl(S.team, 0, 0, 0.9, 0.28, 0.3, { n: 10, axis: 'z', b: 0.03 });
  k.muzzle(0, tube, 0, 0, 2.1);
}
function varnArty(k) {
  const h = k.part('hull');
  varnBelts(h, 1.2, 0.72, 4.0, 0.84, { studs: 5, cap: V.hull });
  h.mir(() => { for (const z of [-1.1, 1.1]) h.box(V.team, 1.2, 1.02, z, 0.76, 0.14, 1.2, { b: 0.06 }); });
  steps(h, V, 0, 0.32, 0.1, [[1.8, 0.62, 3.8], [1.9, 0.3, 1.0, 1.25, V.plate]]);
  h.across(V.plate, [[1.75, 0.3], [2.25, 0.5], [1.7, 1.32], [1.5, 1.32]], 0, 2.0, { b: 0.07 });
  grate(h, V, 0, 0.75, -1.84, 1.0, 0.26, 4);
  h.mir(() => chimney(h, V, 0.72, 0.9, -1.45, 0.28, 0.6));
  const { turret, mantlet, tube } = gunMount(k, h, [0, 0.94, -0.35], [0, 0.55, 0], { kick: 0.5 });
  turret.box(V.dark, 0, -0.04, 0, 1.6, 0.16, 1.7, { c: 0.4 });
  turret.mir(() => turret.across(V.team, [[-0.75, 0.1], [0.8, 0.1], [0.6, 0.5], [0.2, 0.9], [-0.3, 0.9], [-0.7, 0.55]], 0.62, 0.26, { b: 0.06 }));
  mantlet.box(V.hull, 0, -0.42, -0.1, 0.92, 0.84, 0.95, { c: 0.12, b: 0.1, bb: 0.1 });
  // a bombard: as wide as it is long
  const sq = r => cutRect(r * 2, r * 2, r * 0.5);
  tube.along(V.plate, sq(0.42), 0.2, 1.3, { b: 0.05 });
  tube.along(V.trim, sq(0.5), 0.62, 0.82, { b: 0.05 });
  tube.along(V.dark, sq(0.56), 1.2, 1.62, { b: 0.08, front: V.bore });
  k.muzzle(0, tube, 0, 0, 1.7);
}
function tideArty(k) {
  const h = k.part('hull');
  tideWheels(h, 1.08, 0.42, 0.44, [-1.4, -0.4, 0.6, 1.5]);
  shipHull(h, T, { z0: -2.05, z1: 2.5, w: 2.45, y0: 0.4, y1: 1.12, rake: 0.8, stripe: T.team, sheer: 0.2 });
  bridge(h, T, 0, 1.02, -1.5, 1.0, 0.52, 0.62);
  // two masts, as a ketch should have, with stays to the bow
  mast(h, T, 0, 1.0, -1.05, 1.62, { r: 0.055, yards: [[0.8, 0.9]] });
  mast(h, T, 0, 1.1, 1.55, 1.25, { r: 0.05, yards: [[0.8, 0.6]] });
  h.bar(T.dark, [0, 2.58, -1.05], [0, 2.3, 1.55], 0.014); h.bar(T.dark, [0, 2.3, 1.55], [0, 1.3, 2.4], 0.014);
  const { turret, mantlet, tube } = gunMount(k, h, [0, 1.08, 0.2], [0, 0.42, 0], { kick: 0.55 });
  turret.cyl(T.plate, 0, -0.08, 0, 0.84, 0.24, { n: 14, r2: 0.78 });
  turret.cyl(T.dark, 0, 0.13, 0, 0.62, 0.05, { n: 12, b: 0 });
  turret.mir(() => turret.across(T.team, [[-0.5, 0.12], [0.5, 0.12], [0.16, 0.62], [-0.16, 0.62]], 0.4, 0.14, { b: 0.03 }));
  mantlet.cyl(T.hull, -0.34, 0, 0, 0.24, 0.68, { n: 8, axis: 'x' });
  tube.lathe(T.plate, 0, 0, 0, [[0.1, -0.62], [0.24, -0.5], [0.24, 0.3], [0.17, 0.5], [0.15, 1.75], [0.2, 1.8], [0.2, 1.98]],
    { n: 9, axis: 'z', capB: T.bore });
  k.muzzle(0, tube, 0, 0, 2.05);
}

// ------------------------------------------------------------------ anti-air: guns that look up
function solAA(k) {
  const h = k.part('hull');
  solBelts(h, 1.02, 0.55, 3.4, 0.95);
  h.box(S.hull, 0, 0.36, 0, 1.5, 0.56, 3.1, { b: 0.08 });
  hood(h, S, S.team, 0, 0.6, 0.6, 1.8, 1.1, 0.6, { r: 0.28, nose: 0.82 });
  solarPlate(h, S, 0, 1.02, -1.3, 1.5, 0.8, { rx: 0.25, nx: 4 });
  const { turret, mantlet, tube } = gunMount(k, h, [0, 0.92, -0.2], [0, 1.18, 0], { kick: 0.2 });
  // a post with a crossbar: arms out, a hat, a lamp for a face
  turret.cyl(S.dark, 0, -0.04, 0, 0.5, 0.16, { n: 10 });
  turret.cyl(S.plate, 0, 0.1, 0, 0.2, 0.95, { n: 8, r2: 0.16 });
  turret.box(S.hull, 0, 1.0, -0.05, 0.5, 0.5, 0.5, { c: 0.1 }); turret.sign(S.glass, 0, 1.24, 0.206, 0.36, 0.14);
  turret.cyl(S.team, 0, 1.5, -0.05, 0.46, 0.08, { n: 10, b: 0.02 }); turret.cyl(S.team, 0, 1.56, -0.05, 0.26, 0.24, { n: 10, r2: 0.2 });
  mantlet.bar(S.trim, [-1.3, 0, 0], [1.3, 0, 0], 0.11);
  tube.mir(() => {
    tube.box(S.hull, 1.12, -0.2, -0.05, 0.4, 0.4, 0.75, { b: 0.06, bb: 0.05 }); tube.box(S.team, 1.12, 0.19, -0.05, 0.42, 0.07, 0.66, { b: 0.02 });
    for (const x of [1.02, 1.22]) {
      tube.cyl(S.steel, x, 0, 0.3, 0.05, 1.15, { n: 6, axis: 'z', b: 0 });
      tube.cyl(S.dark, x, 0, 1.3, 0.07, 0.2, { n: 6, axis: 'z', b: 0 });
    }
  });
  for (const x of [1.12, -1.12]) k.muzzle(0, tube, x, 0, 1.5);
}
function varnAA(k) {
  const h = k.part('hull');
  varnBelts(h, 1.12, 0.66, 3.7, 0.8, { studs: 4, split: 3 });
  steps(h, V, 0, 0.3, 0, [[1.66, 0.58, 3.5], [1.7, 0.2, 2.2, -0.2, V.plate]]);
  h.box(V.plate, 0, 0.86, 1.2, 1.2, 0.3, 0.7, { c: 0.1, tz: 0.7 }); h.sign(V.glass, 0, 1.0, 1.5, 0.7, 0.1, { rx: -0.3 });
  const { turret, mantlet, tube } = gunMount(k, h, [0, 1.06, -0.25], [0, 0.62, 0], { kick: 0.22 });
  turret.box(V.dark, 0, -0.04, 0, 1.4, 0.16, 1.4, { c: 0.35 });
  turret.mir(() => turret.box(V.team, 0.72, 0.08, 0, 0.26, 0.95, 0.95, { b: 0.07, tz: 0.6 }));
  // four square barrels in a frame, like bars over a drain
  mantlet.box(V.hull, 0, -0.42, -0.1, 1.08, 0.84, 1.0, { b: 0.1, bb: 0.1 });
  mantlet.box(V.team, 0, 0.42, -0.1, 0.8, 0.06, 0.7, { b: 0.02 });
  for (const [x, y] of [[-0.27, -0.2], [0.27, -0.2], [-0.27, 0.2], [0.27, 0.2]]) {
    tube.box(V.steel, x, y - 0.1, 0.85, 0.2, 0.2, 1.1, { b: 0 });
    tube.box(V.dark, x, y - 0.15, 1.36, 0.3, 0.3, 0.26, { b: 0.04, bb: 0.04 });
    k.muzzle(0, tube, x, y, 1.55);
  }
  tube.box(V.trim, 0, -0.4, 0.95, 0.94, 0.8, 0.1, { b: 0.02 });
}
function tideAA(k) {
  const h = k.part('hull');
  tideWheels(h, 1.0, 0.4, 0.42, [-1.2, -0.15, 0.9]);
  shipHull(h, T, { z0: -1.85, z1: 2.3, w: 2.25, y0: 0.4, y1: 1.1, rake: 0.7, stripe: T.team, sheer: 0.18 });
  h.across(T.trim, [[-1.75, 0.98], [-0.9, 0.98], [-1.05, 1.5], [-1.7, 1.5]], 0, 1.1, { b: 0.05 });
  h.box(T.team, 0, 1.5, -1.38, 0.9, 0.08, 0.6, { b: 0.02 });
  const { turret, mantlet, tube } = gunMount(k, h, [0, 1.06, 0.2], [0, 0.55, -0.1], { kick: 0.3 });
  turret.cyl(T.dark, 0, -0.06, 0, 0.66, 0.16, { n: 12 });
  turret.across(T.team, [[-0.6, 0.06], [0.6, 0.06], [0.24, 0.5], [-0.42, 0.62]], 0, 0.72, { b: 0.06 });
  mantlet.cyl(T.hull, -0.62, 0, 0, 0.2, 1.24, { n: 8, axis: 'x' });
  tube.mir(() => { tube.box(T.plate, 0.5, -0.14, -0.35, 0.26, 0.28, 0.8, { b: 0.05, bb: 0.04 }); tideBarrel(tube, T, 2.2, 0.06, { x: 0.5, n: 6 }); });
  for (const x of [0.5, -0.5]) k.muzzle(0, tube, x, 0, 2.25);
  const d = k.part('radar', h, [0, 1.58, -1.38], { type: 'spin', axis: 'y', speed: 2, when: 'always' });
  d.cyl(T.steel, 0, 0, 0, 0.06, 0.62, { n: 6, b: 0 });
  d.across(T.trim, [[-0.1, 0.5], [0.08, 0.56], [0.12, 0.8], [0.02, 1.04], [-0.06, 1.0], [0.0, 0.8]], 0, 1.15, { b: 0 });
}

// ------------------------------------------------------------------ tier 2 engineer: two arms and a store of parts
function solEngineer2(k) {
  const h = k.part('hull');
  solBelts(h, 1.18, 0.62, 3.9, 1.1, { wheels: 2 });
  h.box(S.hull, 0, 0.42, -0.3, 1.7, 0.62, 3.2, { b: 0.08 });
  hood(h, S, S.team, 0, 0.5, 0.9, 2.05, 1.34, 0.82, { r: 0.36, nose: 0.82 });
  cab(h, S, 0, 1.04, 0.42, 1.3, 0.98, 0.95);
  // hopper of mortar and a rack of beams behind the cab
  h.up(S.plate, cutRect(1.0, 1.0, 0.12), 1.0, 0.8, { grow: 1.36, b: 0.04, top: S.rust });
  h.in(0, 0, -1.05, () => {
    h.up(S.team, cutRect(1.35, 1.35, 0.16), 1.0, 0.3, { grow: 1.1, b: 0.04 });
    h.up(S.plate, cutRect(1.05, 1.05, 0.12), 1.3, 0.55, { grow: 1.34, b: 0.05, top: S.rust });
  });
  exhaust(h, S, 0.58, 1.2, 0.98, 0.95, 0.08);
  plough(h, S, 0, 0.12, 2.06, 2.5, 0.6);
  const arms = [];
  for (const s of [1, -1]) {
    const a = k.part(s > 0 ? 'armL' : 'armR', h, [s * 0.92, 1.12, -0.05], { type: 'bob', amp: 0.06, speed: 1.2 + s * 0.2 });
    a.cyl(S.team, 0, -0.1, 0, 0.27, 0.36, { n: 8 });
    a.tube(S.trim, [[0, 0.2, 0], [s * 0.18, 1.45, 0.3]], [0.15, 0.11], { n: 4, crease: 0, phase: PI / 4 });
    a.cyl(S.dark, s * 0.18 - 0.16, 1.48, 0.3, 0.18, 0.32, { n: 8, axis: 'x' });
    a.tube(S.trim, [[s * 0.18, 1.48, 0.3], [s * 0.02, 1.0, 2.25]], [0.12, 0.08], { n: 4, crease: 0, phase: PI / 4 });
    a.bar(S.steel, [s * 0.04, 0.6, 0.26], [s * 0.1, 1.26, 1.1], 0.05);
    arms.push(a);
  }
  toolHead(k, arms[0], [0.02, 0.98, 2.36], S, 0.24);
  // the second hand is a fixed grab
  arms[1].mir(() => arms[1].across(S.blade, [[2.2, 0.9], [2.45, 0.86], [2.72, 0.55], [2.6, 0.52], [2.38, 0.72], [2.18, 0.74]], 0.12, 0.09, { b: 0 }));
}
function varnEngineer2(k) {
  const h = k.part('hull');
  varnBelts(h, 1.22, 0.74, 4.2, 0.92, { studs: 5, split: 2 });
  steps(h, V, 0, 0.34, 0, [[1.8, 0.7, 4.0], [1.9, 0.26, 2.4, -0.6, V.plate]]);
  h.across(V.blade, [[2.05, 0.08], [2.4, 0.04], [2.26, 0.55], [2.42, 1.05], [2.2, 1.12], [2.0, 0.55]], 0, 3.1, { b: 0.05 });
  h.box(V.plate, 0, 1.0, 1.05, 1.24, 0.72, 0.95, { c: 0.14, tx: 0.86, tz: 0.82 });
  h.box(V.team, 0, 1.7, 1.0, 1.2, 0.14, 0.9, { c: 0.12, b: 0.05 });
  h.sign(V.glass, 0, 1.4, 1.52, 0.9, 0.15);
  // a crucible carried between two pillars
  h.mir(() => { h.box(V.hull, 0.78, 1.28, -1.0, 0.34, 1.1, 0.7, { tx: 0.8, tz: 0.8, b: 0.05 }); chimney(h, V, 0.72, 1.28, -1.75, 0.32, 1.15); });
  h.up(V.dark, circle(0.42, 8).map(([x, z]) => [x, z - 1.0]), 1.3, 0.72, { grow: 1, b: 0.05, top: V.heat });
  h.box(V.team, 0, 1.3, -1.72, 0.9, 0.5, 0.36, { b: 0.06 });
  const arms = [];
  for (const s of [1, -1]) {
    const a = k.part(s > 0 ? 'armL' : 'armR', h, [s * 1.02, 1.3, 0.1], { type: 'bob', amp: 0.05, speed: 1 + s * 0.2 });
    a.box(V.team, 0, -0.18, 0, 0.56, 0.62, 0.66, { c: 0.1 });
    a.in(0, 0.36, 0, { rx: -0.5 }, () => a.box(V.plate, 0, -0.18, 0.72, 0.34, 0.36, 1.4, { b: 0.05, bb: 0.05 }));
    a.box(V.dark, 0, 0.9, 1.22, 0.46, 0.46, 0.46, { b: 0.06, bb: 0.06 });
    a.in(0, 1.1, 1.25, { rx: 0.38 }, () => a.box(V.plate, 0, -0.15, 0.55, 0.28, 0.3, 1.0, { b: 0.04, bb: 0.04 }));
    arms.push(a);
  }
  toolHead(k, arms[0], [0, 0.7, 2.3], V, 0.27);
  arms[1].mir(() => arms[1].box(V.blade, 0.16, 0.46, 2.36, 0.12, 0.4, 0.62, { b: 0.03, bb: 0.03, tz: 0.6 }));
}
function tideEngineer2(k) {
  const h = k.part('hull');
  tideWheels(h, 1.12, 0.44, 0.46, [-1.45, -0.45, 0.55, 1.5]);
  shipHull(h, T, { z0: -2.15, z1: 2.55, w: 2.55, y0: 0.42, y1: 1.26, rake: 0.7, stripe: T.team, sheer: 0.22 });
  bridge(h, T, 0, 1.16, 1.0, 1.3, 0.78, 0.9);
  h.mir(() => h.box(T.team, 1.02, 1.14, -0.7, 0.3, 0.26, 2.0, { b: 0.05 }));
  // parts bins on the deck
  h.box(T.plate, 0.0, 1.14, -1.65, 1.5, 0.42, 0.62, { b: 0.05 });
  h.box(T.rust, 0.34, 1.54, -1.65, 0.5, 0.24, 0.42, { b: 0.04 });
  h.box(T.team, -0.36, 1.54, -1.65, 0.6, 0.16, 0.44, { b: 0.03 });
  // sheerlegs: an A-frame crane that straddles the deck
  const a = k.part('crane', h, [0, 1.2, -0.75], { type: 'bob', amp: 0.05, speed: 1.1 });
  a.mir(() => {
    a.tube(T.trim, [[0.82, 0, 0], [0.12, 1.86, 1.5]], [0.1, 0.07], { n: 6 });
    a.bar(T.plate, [0.82, 0.05, 0], [0.34, 1.5, -0.35], 0.055);
    a.bar(T.dark, [0.34, 1.5, -0.35], [0.12, 1.86, 1.5], 0.025);
  });
  a.bar(T.trim, [0.5, 0.85, 0.68], [-0.5, 0.85, 0.68], 0.05); a.bar(T.trim, [0.34, 1.5, -0.35], [-0.34, 1.5, -0.35], 0.05);
  a.cyl(T.team, -0.26, 1.84, 1.5, 0.17, 0.52, { n: 8, axis: 'x' });
  a.bar(T.dark, [0, 1.8, 1.55], [0, 1.0, 3.0], 0.03);
  toolHead(k, a, [0, 1.0, 3.05], T, 0.24);
  mast(h, T, 0.4, 1.9, 0.85, 0.9, { r: 0.04, yards: [[0.7, 0.5]] });
}

// ------------------------------------------------------------------ heavy tank
function solHeavy(k) {
  const h = k.part('hull');
  // four separate track pods, like a machine built to cross furrows
  h.mir(() => {
    for (const z of [-1.55, 1.5]) {
      triTrack(h, S, 1.95, z, 0.95, 2.6, 1.42);
      h.across(S.team, [[z - 1.2, 1.12], [z - 0.7, 1.5], [z + 0.7, 1.5], [z + 1.2, 1.12], [z + 1.28, 1.24], [z + 0.76, 1.66], [z - 0.76, 1.66],
        [z - 1.28, 1.24]], 1.95, 1.08, { b: 0.05, edge: 0.15 });
    }
    h.box(S.plate, 1.5, 0.7, 0, 0.7, 0.62, 1.4, { b: 0.08 });
    h.bar(S.steel, [0.9, 0.6, 2.3], [1.35, 0.35, 3.0], 0.11);
    solarPlate(h, S, 1.0, 1.62, -2.05, 0.95, 1.3, { rx: 0.18, rz: -0.12, nx: 2, nz: 3 });
  });
  hood(h, S, S.hull, 0, 0.55, -2.75, 2.5, 2.5, 1.12, { r: 0.5, nose: 0.82 });
  plough(h, S, 0, 0.14, 2.85, 4.6, 1.15, { sweep: 0.06 });
  h.box(S.team, 0, 1.0, 3.0, 1.2, 0.18, 0.26, { b: 0.03, rx: 0.3 });
  h.mir(() => { exhaust(h, S, 0.4, 1.5, -2.5, 0.85, 0.12); h.box(S.lamp, 0.78, 1.18, 2.36, 0.3, 0.18, 0.12, { b: 0 }); });
  const { turret, mantlet, tube } = gunMount(k, h, [0, 1.66, -0.1], [0, 0.62, 1.05], { kick: 0.55 });
  turret.cyl(S.dark, 0, -0.1, 0, 1.15, 0.2, { n: 14 });
  turret.along(S.plate, hoodSection(2.3, 1.12, 0.48, 3), -1.5, 1.2, { s1: [0.74, 0.88], b: 0.1, crease: 0.7 });
  turret.box(S.team, 0, 1.08, -0.35, 1.5, 0.14, 1.9, { tx: 0.86, tz: 0.9, b: 0.06 });
  turret.mir(() => { turret.box(S.team, 1.16, 0.22, -0.25, 0.22, 0.66, 1.8, { b: 0.07, tz: 0.86 }); });
  turret.box(S.glass, 0.52, 0.82, 0.88, 0.5, 0.24, 0.16, { b: 0 });
  turret.cyl(S.dark, -0.42, 1.2, -0.5, 0.32, 0.16, { n: 9 });
  turret.tube(S.steel, [[0.7, 1.05, -1.2], [0.72, 1.9, -1.35]], [0.035, 0.015], { n: 4 });
  mantlet.cyl(S.hull, -0.55, 0, 0, 0.38, 1.1, { n: 10, axis: 'x' });
  solBarrel(tube, S, 2.9, 0.18);
  k.muzzle(0, tube, 0, 0, 2.95);
}
function varnHeavy(k) {
  const h = k.part('hull');
  varnBelts(h, 1.95, 1.05, 6.0, 1.22, { studs: 9, split: 3 });
  // three courses of slab, buttressed on the flanks
  steps(h, V, 0, 0.42, -0.1, [[2.9, 0.9, 5.7], [3.5, 0.34, 4.7, -0.2, V.plate], [2.7, 0.24, 3.4, -0.1, V.hull]], { c: 0.3, b: 0.1 });
  h.across(V.plate, [[2.5, 0.4], [3.15, 0.75], [2.55, 1.5], [2.2, 1.6]], 0, 2.7, { b: 0.1 });
  h.across(V.blade, [[2.9, 0.4], [3.35, 0.72], [2.95, 0.95]], 0, 1.5, { b: 0.06 });
  h.mir(() => {
    chimney(h, V, 0.95, 1.62, -2.3, 0.48, 1.35);
    for (const z of [-1.2, 0.2, 1.5]) h.box(V.hull, 2.42, 0.3, z, 0.24, 1.0, 0.36, { b: 0.05, tx: 0.6 });
    h.sign(V.glass, 0.6, 1.24, 2.78, 0.5, 0.12, { rx: -0.6 });
  });
  grate(h, V, 0, 1.0, -2.97, 1.7, 0.42, 6);
  const { turret, mantlet, tube } = gunMount(k, h, [0, 1.94, 0.15], [0, 0.66, 1.2], { kick: 0.6 });
  turret.box(V.hull, 0, -0.04, 0, 2.3, 0.6, 2.5, { c: 0.4, tx: 1.05, tz: 1.05, b: 0 });
  turret.box(V.plate, 0, 0.55, 0, 2.75, 0.52, 2.9, { c: 0.5, b: 0.12 });
  turret.box(V.team, 0, 1.06, -0.1, 2.1, 0.22, 2.2, { c: 0.4, b: 0.09 });
  turret.box(V.dark, 0.55, 1.28, -0.35, 0.7, 0.18, 0.7, { c: 0.14 });
  turret.box(V.team, 0, 0.3, -1.65, 1.6, 0.6, 0.7, { tz: 0.7, sz: 0.1, b: 0.08 });
  turret.studs(V.trim, [-1.1, 1.06, 1.3], [1.1, 1.06, 1.3], 6, 0.13, 0.06);
  turret.mir(() => turret.box(V.hull, 1.36, 0.1, 0.1, 0.24, 0.7, 1.4, { b: 0.06 }));
  mantlet.box(V.hull, 0, -0.46, 0.15, 1.2, 0.92, 0.6, { c: 0.14, b: 0.12, bb: 0.12 });
  varnBarrel(tube, V, 2.7, 0.27, { z: 0.2 });
  k.muzzle(0, tube, 0, 0, 2.95);
}
function tideHeavy(k) {
  const h = k.part('hull');
  tideWheels(h, 1.62, 0.52, 0.62, [-2.35, -1.25, -0.15, 0.95, 2.0]);
  shipHull(h, T, { z0: -3.1, z1: 3.75, w: 3.6, y0: 0.5, y1: 1.62, rake: 1.2, stripe: T.team, sheer: 0.36, lip: 0.16, wall: 0.12 });
  h.mir(() => {
    h.box(T.team, 1.66, 1.3, -0.7, 0.5, 0.34, 4.0, { b: 0.08, tx: 0.7 });
    h.cyl(T.dark, 1.5, 1.78, -0.7, 0.07, 1.0, { n: 6, axis: 'z' });
    h.box(T.plate, 1.5, 1.6, -0.95, 0.4, 0.36, 0.5, { b: 0.06 });
  });
  // superstructure aft: bridge, funnel, mast with radar bars
  bridge(h, T, 0, 1.46, -1.6, 1.9, 0.66, 1.5, { band: 0.5, roof: T.trim });
  bridge(h, T, 0, 2.12, -1.4, 1.2, 0.5, 0.9);
  h.lathe(T.team, 0, 1.5, -2.45, [[0.42, 0], [0.34, 1.0], [0.36, 1.12], [0.24, 1.12], [0.22, 0.98]], { n: 10, capB: T.bore });
  mast(h, T, 0, 2.62, -1.65, 0.98, { r: 0.07, yards: [[0.45, 1.3], [0.78, 0.8]], rake: 0.24 });
  rail(h, T, [[1.2, 1.5, 1.9], [0.86, 1.62, 2.6], [0.34, 1.78, 3.2]], 0.3);
  rail(h, T, [[-1.2, 1.5, 1.9], [-0.86, 1.62, 2.6], [-0.34, 1.78, 3.2]], 0.3);
  const { turret, mantlet, tube } = gunMount(k, h, [0, 1.5, 0.75], [0, 0.52, 0.8], { kick: 0.6 });
  turret.cyl(T.dark, 0, -0.06, 0, 1.02, 0.2, { n: 14 });
  turret.across(T.plate, [[-1.35, 0.1], [1.25, 0.1], [0.95, 0.58], [0.1, 0.96], [-1.2, 0.86], [-1.5, 0.5]], 0, 2.05,
    { b: 0.1, widthAt: (z, y) => 1 - Math.max(0, z) * 0.24 - y * 0.12 });
  turret.across(T.team, [[0.62, 0.76], [0.12, 1.02], [-1.14, 0.92], [-1.2, 0.8]], 0, 1.4, { b: 0.05 });
  turret.mir(() => turret.box(T.glass, 0.72, 0.6, 0.4, 0.16, 0.14, 0.3, { b: 0 }));
  mantlet.cyl(T.hull, -0.36, 0, 0, 0.3, 0.72, { n: 9, axis: 'x' });
  tideBarrel(tube, T, 3.5, 0.17, { n: 9 });
  k.muzzle(0, tube, 0, 0, 3.55);
}

// ------------------------------------------------------------------ rockets: four cells on a tilting rack
function solRocket(k) {
  const h = k.part('hull');
  solBelts(h, 1.4, 0.74, 4.5, 1.14);
  h.box(S.hull, 0, 0.42, -0.4, 2.0, 0.66, 3.8, { b: 0.08 });
  cab(h, S, 0, 0.95, 1.35, 1.7, 0.95, 1.0);
  hood(h, S, S.team, 0, 0.42, 1.6, 2.5, 1.6, 0.66, { r: 0.28, nose: 0.88 });
  const { turret, mantlet, tube } = gunMount(k, h, [0, 1.12, -0.85], [0, 0.72, -0.35], { kick: 0.25 });
  turret.cyl(S.dark, 0, -0.06, 0, 0.9, 0.18, { n: 12 });
  turret.mir(() => turret.across(S.hull, [[-0.6, 0.08], [0.5, 0.08], [-0.2, 0.95], [-0.55, 0.95]], 1.02, 0.18, { b: 0.04 }));
  // seed drill: four round tubes lying on a hopper, clamped by two team bands
  mantlet.across(S.hull, [[-0.6, -0.5], [1.2, -0.5], [1.5, 0.02], [-0.75, 0.02]], 0, 1.8, { b: 0.08 });
  mantlet.mir(() => mantlet.across(S.team, [[-0.85, -0.3], [1.55, -0.3], [1.4, 0.36], [-0.7, 0.36]], 0.98, 0.16, { b: 0.05 }));
  mantlet.box(S.team, 0, 0.34, 0.95, 1.9, 0.14, 0.5, { b: 0.05 }); mantlet.box(S.team, 0, 0.34, -0.4, 1.9, 0.14, 0.5, { b: 0.05 });
  [-0.66, -0.22, 0.22, 0.66].forEach(x => {
    tube.cyl(S.plate, x, 0.2, -0.9, 0.21, 2.6, { n: 9, axis: 'z', b: 0.03, top: S.bore });
    tube.cyl(S.trim, x, 0.2, 1.55, 0.225, 0.22, { n: 9, axis: 'z', b: 0.02, top: S.bore });
    tube.lathe(S.rust, x, 0.2, 1.75, [[0.14, 0], [0.0, 0.28]], { n: 7, axis: 'z', capA: false });
    k.muzzle(0, tube, x, 0.2, 2.05);
  });
}
function varnRocket(k) {
  const h = k.part('hull');
  varnBelts(h, 1.5, 0.86, 4.9, 1.0, { studs: 6, split: 2 });
  steps(h, V, 0, 0.36, 0, [[2.2, 0.72, 4.7], [2.3, 0.24, 3.0, -0.7, V.plate]], { c: 0.24 });
  h.box(V.plate, 0, 1.06, 1.5, 1.5, 0.66, 1.0, { c: 0.16, tx: 0.88, tz: 0.8 });
  h.box(V.team, 0, 1.7, 1.44, 1.44, 0.16, 0.9, { c: 0.14 });
  h.sign(V.glass, 0, 1.42, 1.98, 1.1, 0.16);
  h.mir(() => chimney(h, V, 0.95, 1.06, 0.45, 0.32, 1.0));
  const { turret, mantlet, tube } = gunMount(k, h, [0, 1.3, -1.1], [0, 0.8, -0.2], { kick: 0.25 });
  turret.box(V.dark, 0, -0.04, 0, 1.8, 0.18, 1.8, { c: 0.4 });
  turret.mir(() => turret.box(V.hull, 0.92, 0.1, -0.15, 0.26, 1.0, 0.9, { b: 0.06, tz: 0.6 }));
  // a firebrick box: two by two square cells
  mantlet.box(V.hull, 0, -0.7, 0.2, 1.52, 1.4, 1.9, { b: 0.1, bb: 0.1 });
  mantlet.box(V.team, 0, 0.7, 0.15, 1.3, 0.12, 1.6, { b: 0.05 });
  mantlet.mir(() => mantlet.box(V.team, 0.78, -0.46, 0.2, 0.08, 0.92, 1.4, { b: 0.03 }));
  for (const [x, y] of [[-0.36, 0.33], [0.36, 0.33], [-0.36, -0.33], [0.36, -0.33]]) {
    tube.box(V.trim, x, y - 0.3, 1.18, 0.6, 0.6, 0.16, { b: 0.05, bb: 0.05 });
    tube.sign(V.bore, x, y, 1.265, 0.42, 0.42);
    tube.box(V.heat, x, y - 0.13, 1.26, 0.26, 0.26, 0.08, { b: 0.05 });
    k.muzzle(0, tube, x, y, 1.45);
  }
}
function tideRocket(k) {
  const h = k.part('hull');
  tideWheels(h, 1.4, 0.48, 0.54, [-1.9, -0.8, 0.3, 1.4]);
  shipHull(h, T, { z0: -2.6, z1: 3.15, w: 3.1, y0: 0.46, y1: 1.4, rake: 0.95, stripe: T.team, sheer: 0.26 });
  bridge(h, T, 0, 1.26, 1.15, 1.4, 0.8, 0.95);
  mast(h, T, 0, 2.06, 0.95, 1.25, { r: 0.05, yards: [[0.6, 0.8]], rake: 0.12 });
  h.mir(() => h.box(T.team, 1.4, 1.18, -0.9, 0.36, 0.26, 2.6, { b: 0.06 }));
  const { turret, mantlet, tube } = gunMount(k, h, [0, 1.3, -0.95], [0, 0.55, -0.3], { kick: 0.25 });
  turret.cyl(T.dark, 0, -0.06, 0, 0.92, 0.2, { n: 12 });
  turret.cyl(T.plate, -0.2, 0.55, -0.3, 0.3, 0.4, { n: 8, axis: 'x' }); turret.box(T.plate, 0, 0.1, -0.3, 0.6, 0.5, 0.7, { b: 0.06, tz: 0.7 });
  // two long racks, port and starboard, with a sleek fairing on top
  mantlet.bar(T.hull, [-1.0, 0, 0], [1.0, 0, 0], 0.16);
  [0.86, -0.86].forEach(x => {
    mantlet.across(T.team, [[-1.05, 0.12], [1.2, 0.12], [0.95, 0.44], [-0.7, 0.5]], x, 0.78, { b: 0.07 });
    for (const dx of [-0.19, 0.19]) {
      tube.cyl(T.plate, x + dx, -0.06, -1.1, 0.18, 2.55, { n: 8, axis: 'z', b: 0.02, top: T.bore });
      tube.lathe(T.trim, x + dx, -0.06, 1.42, [[0.12, 0], [0.09, 0.14], [0, 0.32]], { n: 7, axis: 'z', capA: false });
    }
  });
  for (const x of [0.67, -0.67, 1.05, -1.05]) k.muzzle(0, tube, x, -0.06, 1.75);
}

// ------------------------------------------------------------------ warden: the shield carrier
function solWarden(k) {
  const h = k.part('hull');
  solBelts(h, 1.25, 0.66, 4.0, 1.02);
  h.box(S.hull, 0, 0.4, -0.1, 1.8, 0.62, 3.5, { b: 0.08 });
  hood(h, S, S.team, 0, 0.5, 1.1, 2.2, 1.4, 0.72, { r: 0.32, nose: 0.84 });
  cab(h, S, 0, 0.96, 1.0, 1.24, 0.72, 0.8);
  h.cyl(S.plate, 0, 1.0, -0.75, 0.62, 0.34, { n: 12, r2: 0.5 }); h.cyl(S.team, 0, 1.3, -0.75, 0.4, 0.5, { n: 10, r2: 0.22 });
  for (let i = 0; i < 3; i++) h.in(0, 1.0, -0.75, { ry: i * PI * 2 / 3 + PI }, () => h.bar(S.steel, [0, 0.1, 0.72], [0, 1.3, 0.12], 0.05));
  // six solar petals held open like a sunshade
  const p = k.part('petals', h, [0, 2.56, -0.75], { type: 'spin', axis: 'y', speed: 0.45, when: 'always' });
  p.cyl(S.trim, 0, -0.8, 0, 0.12, 0.9, { n: 8, b: 0 });
  p.spin(6, i => p.in(0, 0.16, 0, { rx: 0.42 }, () => {
    p.up(i % 2 ? S.team : S.trim, [[-0.2, 0.22], [0.2, 0.22], [0.7, 1.16], [0.44, 1.6], [-0.44, 1.6], [-0.7, 1.16]], 0, 0.08, { b: 0.02 });
    p.flat(S.solar, [[-0.13, 0.4], [0.13, 0.4], [0.52, 1.14], [0.33, 1.46], [-0.33, 1.46], [-0.52, 1.14]], 0.095);
  }));
  p.ball(S.lamp, 0, 0.34, 0, 0.26, { n: 10, m: 5 }); p.cyl(S.dark, 0, 0.02, 0, 0.3, 0.16, { n: 10 });
}
function varnWarden(k) {
  const h = k.part('hull');
  varnBelts(h, 1.35, 0.78, 4.4, 0.92, { studs: 5 });
  steps(h, V, 0, 0.34, 0, [[2.0, 0.66, 4.2], [2.1, 0.22, 2.6, -0.2, V.plate]], { c: 0.22 });
  h.box(V.plate, 0, 0.98, 1.5, 1.1, 0.42, 0.8, { c: 0.12, tz: 0.7 }); h.sign(V.glass, 0, 1.2, 1.86, 0.7, 0.12, { rx: -0.25 });
  // a doorway: two leaning posts and the stone across them
  h.mir(() => {
    h.box(V.plate, 0.98, 1.0, -0.3, 0.62, 1.7, 1.15, { tx: 0.76, tz: 0.76, sx: -0.12, b: 0.08 });
    h.box(V.hull, 0.98, 1.0, -0.3, 0.8, 0.4, 1.4, { b: 0.08 });
    h.sign(V.heat, 0.66, 1.9, 0.0, 0.05, 0.9, { ry: -PI / 2 });
  });
  h.box(V.hull, 0, 2.62, -0.3, 2.5, 0.34, 1.3, { c: 0.16, b: 0.08, bb: 0.06 }); h.box(V.team, 0, 2.95, -0.3, 2.1, 0.2, 1.1, { c: 0.14, b: 0.07 });
  h.studs(V.trim, [-0.9, 3.13, -0.3], [0.9, 3.13, -0.3], 4, 0.16, 0.08);
  h.mir(() => chimney(h, V, 0.7, 1.0, -1.65, 0.32, 0.8));
  const c = k.part('core', h, [0, 1.78, -0.3], { type: 'spin', axis: 'y', speed: 1.2, when: 'always' });
  c.lathe(V.lamp, 0, -0.5, 0, [[0, 0], [0.36, 0.5], [0, 1.0]], { n: 4, crease: 0 });
  c.spin(4, () => c.box(V.dark, 0, -0.09, 0.5, 0.36, 0.18, 0.12, { b: 0.03 }));
}
function tideWarden(k) {
  const h = k.part('hull');
  tideWheels(h, 1.22, 0.46, 0.5, [-1.6, -0.55, 0.5, 1.5]);
  shipHull(h, T, { z0: -2.4, z1: 2.8, w: 2.75, y0: 0.44, y1: 1.32, rake: 0.85, stripe: T.team, sheer: 0.24 });
  bridge(h, T, 0, 1.2, 1.15, 1.1, 0.56, 0.75);
  // two curling breakers either side of the emitter
  h.mir(() => h.across(T.team, [[-1.9, 1.16], [0.3, 1.16], [0.1, 1.7], [0.42, 2.3], [0.95, 2.62], [0.1, 2.72], [-0.7, 2.3], [-1.3, 1.6]], 0.98, 0.2,
    { b: 0.05 }));
  h.mir(() => h.across(T.trim, [[-1.0, 1.2], [-0.2, 1.2], [-0.12, 1.7], [0.05, 2.14], [-0.4, 2.0], [-0.8, 1.6]], 0.82, 0.16, { b: 0.04 }));
  h.lathe(T.plate, 0, 1.2, -0.75, [[0.66, 0], [0.5, 0.3], [0.24, 0.62], [0.22, 0.8]], { n: 12 });
  h.ball(T.lamp, 0, 2.36, -0.75, 0.42, { n: 12, m: 7 });
  const r = k.part('ring', h, [0, 2.36, -0.75], { type: 'spin', axis: 'y', speed: 1.4, when: 'always' });
  r.in(0, 0, 0, { rx: 0.35 }, () => r.tube(T.trim, circle(0.72, 16).map(([x, z]) => [x, 0, z]), 0.07, { n: 5, closed: true }));
  r.in(0, 0, 0, { rx: -0.5, rz: 0.4 }, () => r.tube(T.steel, circle(0.6, 14).map(([x, z]) => [x, 0, z]), 0.045, { n: 4, closed: true }));
}

export const LAND = {
  engineer: { solmark: solEngineer, varn: varnEngineer, tidewright: tideEngineer },
  scout: { solmark: solScout, varn: varnScout, tidewright: tideScout },
  tank: { solmark: solTank, varn: varnTank, tidewright: tideTank },
  arty: { solmark: solArty, varn: varnArty, tidewright: tideArty },
  aa: { solmark: solAA, varn: varnAA, tidewright: tideAA },
  engineer2: { solmark: solEngineer2, varn: varnEngineer2, tidewright: tideEngineer2 },
  heavy: { solmark: solHeavy, varn: varnHeavy, tidewright: tideHeavy },
  rocket: { solmark: solRocket, varn: varnRocket, tidewright: tideRocket },
  warden: { solmark: solWarden, varn: varnWarden, tidewright: tideWarden },
};
