// Drills, power plants and stores. Alloy shows as pale mint wherever it is held, power as warm yellow light.
import { SOLMARK as S, VARN as V, TIDE as T, PI, SLAB_TOP as Y, slab, hood, solarPlate, exhaust, steps, chimney, grate, buttress, bridge, mast, domeOn, rail, cutRect, circle } from './style.js';
import { mat } from './kit.js';

export const ALLOY = mat('#a4dcc8'), ALLOY_GLOW = mat('#8fe8cb', { glow: 0.75 }), CELL = mat('#ffd45e', { glow: 0.85 });

// ------------------------------------------------------------------ alloy drills
// An auger: a shaft with one continuous screw thread wound round it.
function auger(s, S0, r, h, m = S0.blade) {
  s.cyl(S0.dark, 0, 0, 0, r * 0.26, h, { n: 8, b: 0 });
  const pitch = r * 1.5, per = 9, n = Math.floor((h - 0.3) / pitch * per), rings = [];
  for (let i = 0; i <= n; i++) {
    const a = i / per * PI * 2, y = 0.1 + i / per * pitch, c = Math.cos(a), q = Math.sin(a), out = r * Math.min(1, 0.35 + i / per * 1.3);
    rings.push([[c * r * 0.2, y, q * r * 0.2], [c * out, y - 0.12, q * out], [c * out, y - 0.02, q * out], [c * r * 0.2, y + 0.12, q * r * 0.2]]);
  }
  s.loft(m, rings, { crease: 0.6, band: (k, j) => (j === 1 ? 0.8 : 0) });
}
// A few faceted lumps of ore.
function ore(s, x, y, z, r, n = 5, m = ALLOY) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, d = i ? r * 0.62 : 0;
    s.in(x + Math.cos(a) * d, y, z + Math.sin(a) * d, { ry: i * 1.3 },
      () => s.box(m, 0, -0.1, 0, r * 0.8, r * (i ? 0.5 : 0.95), r * 0.7, { tx: 0.45, tz: 0.5, b: 0.05 }));
  }
}
function pit(s, S0, r, rim) {
  s.lathe(rim, 0, Y - 0.02, 0, [[r * 1.3, 0], [r * 1.22, 0.34], [r, 0.34], [r * 0.94, 0.06]], { n: 12, crease: 0, capB: ALLOY_GLOW });
}
function solDrill(k, two) {
  const b = k.part('base'); slab(b, S, 8);
  const top = two ? 8.0 : 5.0, foot = 2.15, r = two ? 1.0 : 0.8;
  pit(b, S, r * 1.25, S.plate);
  // four legs of exposed lattice up to a crown block
  for (const [x, z] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    b.box(S.dark, x * foot, Y, z * foot, 0.62, 0.28, 0.62, { b: 0.06 });
    b.tube(S.trim, [[x * foot, Y, z * foot], [x * 0.5, top, z * 0.5]], [0.17, 0.12], { n: 4, crease: 0, phase: PI / 4 });
  }
  for (let i = 1; i < (two ? 4 : 3); i++) {
    const t = i / (two ? 4 : 3), a = foot + (0.5 - foot) * t, y = Y + (top - Y) * t;
    b.spin(4, () => b.bar(S.steel, [-a, y, a], [a, y, a], 0.07));
    const u = t - (two ? 0.25 : 0.33), c = foot + (0.5 - foot) * u, y0 = Y + (top - Y) * u;
    b.spin(4, q => b.bar(S.steel, q % 2 ? [-c, y0, c] : [c, y0, c], q % 2 ? [a, y, a] : [-a, y, a], 0.045));
  }
  b.box(S.team, 0, top, 0, 1.5, 0.5, 1.5, { c: 0.24, b: 0.1 }); b.cyl(S.dark, 0, top + 0.46, 0, 0.36, 0.42, { n: 8 });
  // engine shed with a bonnet, and a hopper of alloy opposite
  b.in(2.35, Y, 0.1, () => { hood(b, S, S.team, 0, 0, -1.1, 1.15, 1.25, 1.2, { r: 0.42 }); exhaust(b, S, 0.3, 1.1, -0.6, 1.1, 0.1); });
  b.in(-2.5, Y, 0, () => {
    b.up(S.plate, cutRect(1.05, 1.9, 0.2), 0, 1.0, { grow: 1.22, b: 0.06, top: S.dark });
    ore(b, 0, 1.0, 0.25, 0.55);
    ore(b, 0, 1.0, -0.45, 0.5, 4);
  });
  b.bar(S.plate, [-0.9, 2.4, 0], [-2.3, 1.75, 0], 0.16);
  solarPlate(b, S, 0, 1.55, -2.75, 2.7, 1.3, { rx: -0.55, nx: 5, nz: 2 }); b.bar(S.steel, [0, Y, -2.6], [0, 1.5, -2.75], 0.09);
  if (two) {
    b.mir(() => { solarPlate(b, S, 1.75, 5.4, 0, 1.7, 2.3, { rz: -0.3, nx: 3, nz: 3 }); b.bar(S.steel, [0.8, 4.8, 0], [1.6, 5.3, 0], 0.09); });
    b.cyl(S.plate, 2.55, Y, 2.55, 0.72, 2.5, { n: 10, b: 0.04 });
    b.lathe(S.team, 2.55, Y + 2.5, 2.55, [[0.82, 0], [0.12, 0.7]], { n: 10 });
    b.cyl(ALLOY_GLOW, 2.55, Y + 1.5, 2.55, 0.74, 0.22, { n: 10, b: 0 });
    b.cyl(S.plate, -2.55, Y, 2.55, 0.72, 1.9, { n: 10, b: 0.04 });
    b.lathe(S.team, -2.55, Y + 1.9, 2.55, [[0.82, 0], [0.12, 0.7]], { n: 10 });
    b.cyl(ALLOY_GLOW, -2.55, Y + 1.0, 2.55, 0.74, 0.22, { n: 10, b: 0 });
  }
  const d = k.part('drill', b, [0, Y - 0.1, 0], { type: 'spin', axis: 'y', speed: two ? 3.4 : 2.4, when: 'always' }); auger(d, S, r, top - Y);
}
function varnDrill(k, two) {
  const b = k.part('base'); slab(b, V, 8);
  const top = two ? 6.4 : 4.1, wr = two ? 1.35 : 1.05;
  // the shaft mouth: a square hole with light coming out of it
  b.box(V.stoneDark, 0, Y, 1.15, 2.9, 0.55, 2.6, { b: 0.1, c: 0.3, top: V.stone });
  b.box(V.dark, 0, Y + 0.5, 1.15, 1.8, 0.16, 1.6, { b: 0.04, top: ALLOY_GLOW });
  for (let i = -1; i <= 1; i++) b.box(V.dark, i * 0.6, Y + 0.62, 1.15, 0.12, 0.12, 1.6, { b: 0 });
  // headframe: two leaning slabs carrying the winding wheel
  b.mir(() => {
    b.across(V.plate, [[-2.7, Y], [-1.0, Y], [0.62, top], [0.1, top + 0.35], [-0.75, top], [-2.8, Y + 1.2]], 1.05, 0.5, { b: 0.1 });
    b.across(V.hull, [[0.9, Y], [1.7, Y], [0.62, top - 0.2], [0.1, top - 0.2]], 1.05, 0.36, { b: 0.07 });
    b.across(V.team, [[-2.3, Y + 0.55], [-1.3, Y + 0.55], [0.12, top - 0.35], [-0.5, top - 0.25]], 1.34, 0.12, { b: 0.04 });
    b.studs(V.trim, [1.28, top - 0.05, -0.1], [1.28, top - 0.05, 0.3], 2, 0.16, 0.12);
    buttress(b, V, 2.6, Y, -1.8, 0.75, 1.9, 1.1);
  });
  b.box(V.team, 0, top + 0.12, -0.35, 2.7, 0.36, 0.9, { c: 0.16, b: 0.09 });
  // winding house
  steps(b, V, 0, Y, -2.0, [[3.3, 1.3, 2.0, 0, V.hull], [2.7, 0.6, 1.5, 0, V.plate]], { c: 0.24 });
  b.box(V.team, 0, Y + 1.88, -2.0, 2.0, 0.22, 1.0, { c: 0.18, b: 0.08 });
  grate(b, V, 0, Y + 0.62, -3.02, 1.5, 0.4, 5);
  b.in(-2.5, Y, 1.9, () => { b.box(V.hull, 0, 0, 0, 1.3, 0.7, 1.7, { b: 0.08, top: V.soot }); ore(b, 0, 0.7, 0, 0.62, 6); });
  chimney(b, V, 2.45, Y, 0.6, 0.85, two ? 7.4 : 4.9);
  if (two) {
    chimney(b, V, 2.5, Y, 2.3, 0.75, 5.6);
    b.box(V.team, 0, top + 0.46, -0.35, 1.8, 0.5, 0.7, { c: 0.14, b: 0.09 });
    chimney(b, V, 0, top + 0.9, -0.35, 0.5, 1.2);
    b.mir(() => {
      b.box(V.stoneDark, 2.6, Y, -2.5, 1.2, 1.9, 1.3, { c: 0.2, tx: 0.82, tz: 0.82, b: 0.1 });
      b.sign(V.heat, 2.6, Y + 1.0, -1.72, 0.5, 0.5, { rx: -0.1 });
    });
  }
  const w = k.part('wheel', b, [0, top - 0.45, 0.2], { type: 'spin', axis: 'x', speed: two ? 2.6 : 1.8, when: 'always' });
  w.cyl(V.dark, -0.95, 0, 0, 0.2, 1.9, { n: 8, axis: 'x', b: 0 });
  for (const x of two ? [-0.42, 0.42] : [0]) {
    w.lathe(V.trim, x - 0.17, 0, 0, [[wr * 0.8, 0], [wr, 0], [wr * 0.9, 0.17], [wr, 0.34], [wr * 0.8, 0.34], [wr * 0.8, 0.001]],
      { n: 14, axis: 'x', capA: false, capB: false, crease: 0.4 });
    for (let i = 0; i < 3; i++) w.in(x, 0, 0, { rx: i / 3 * PI }, () => w.box(V.plate, 0, -wr * 0.84, 0, 0.2, wr * 1.68, 0.18, { b: 0 }));
  }
  w.bar(V.steel, [0, 0, wr * 0.96], [0, 0, wr * 0.9], 0.02);
}
function tideDrill(k, two) {
  const b = k.part('base'); slab(b, T, 8);
  const top = two ? 7.0 : 4.6;
  pit(b, T, 1.25, T.trim);
  // three raked legs, like sheerlegs over a mooring
  b.spin(3, () => {
    b.cyl(T.trim, 0, Y, 2.5, 0.42, 0.3, { n: 8 });
    b.tube(T.trim, [[0, Y, 2.5], [0, top, 0.55]], [0.2, 0.13], { n: 7 });
    b.tube(T.team, [[0, Y + 0.9, 2.12], [0, Y + 2.1, 1.55]], [0.26, 0.23], { n: 7 });
  }, 0);
  b.tube(T.steel, circle(two ? 1.45 : 1.35, 12).map(([x, z]) => [x, Y + (top - Y) * 0.48, z]), 0.09, { n: 5, closed: true });
  b.lathe(T.team, 0, top - 0.35, 0, [[0.6, 0], [0.86, 0.25], [0.86, 0.62], [0.5, 0.95]], { n: 12 });
  b.cyl(T.trim, 0, top + 0.55, 0, 0.34, 0.3, { n: 8 });
  // tank, pipe and cabin on the quay
  b.lathe(T.plate, -2.35, Y + 0.72, -2.7, [[0.3, 0], [0.62, 0.22], [0.62, 2.5], [0.3, 2.72]], { n: 10, axis: 'z' });
  b.lathe(T.team, -2.35, Y + 0.72, -1.7, [[0.655, 0], [0.655, 0.6]], { n: 10, axis: 'z', capA: false, capB: false });
  b.box(T.dark, -2.35, Y, -1.4, 0.7, 0.3, 2.0, { b: 0.04 });
  b.tube(T.steel, [[-2.0, Y + 1.0, -0.2], [-1.6, Y + 1.0, 0.0], [-0.9, Y + 0.3, 0]], 0.14, { n: 6 });
  bridge(b, T, 2.45, Y, -1.9, 1.5, 1.35, 1.7);
  mast(b, T, 2.8, Y + 1.4, -2.3, two ? 3.6 : 2.4, { r: 0.07, yards: [[0.7, 0.8]] });
  b.in(2.3, Y, 1.9, () => {
    b.box(T.plate, 0, 0, 0, 1.3, 0.55, 1.5, { b: 0.08, top: T.dark });
    b.box(ALLOY, 0, 0.42, 0.3, 0.95, 0.32, 0.36, { b: 0.05 });
    b.box(ALLOY, 0, 0.42, -0.25, 0.95, 0.32, 0.36, { b: 0.05 });
  });
  if (two) {
    domeOn(b, T, 0, top + 0.8, 0, 0.56);
    b.mir(() => {
      b.lathe(T.plate, 2.45, Y, 0.2, [[0.66, 0], [0.7, 0.2], [0.7, 2.6], [0.4, 3.0]], { n: 11 });
      b.lathe(T.team, 2.45, Y + 1.9, 0.2, [[0.73, 0], [0.73, 0.5]], { n: 11, capA: false, capB: false });
      b.cyl(ALLOY_GLOW, 2.45, Y + 1.2, 0.2, 0.72, 0.18, { n: 11, b: 0 });
      b.tube(T.steel, [[2.3, Y + 2.9, 0.2], [1.9, Y + 3.6, 0.15], [0.9, top - 0.2, 0]], 0.12, { n: 6 });
    });
    rail(b, T, circle(1.35, 6).map(([x, z]) => [x, top + 0.2, z]), 0.4, 0.035);
  }
  // the head turns and the rod rides up and down inside it
  const d = k.part('drill', b, [0, Y, 0], { type: 'spin', axis: 'y', speed: two ? 3.2 : 2.2, when: 'always' });
  d.lathe(T.steel, 0, 0, 0, [[0.05, -0.1], [0.72, 0.7], [0.72, 1.05], [0.34, 1.3], [0.34, 1.7]], { n: 10, crease: 0.4 });
  d.spin(5, () => d.box(T.blade, 0.6, 0.35, 0, 0.42, 0.62, 0.14, { b: 0.03 }));
  d.cyl(ALLOY_GLOW, 0, 1.34, 0, 0.36, 0.12, { n: 10, b: 0 });
  const p = k.part('rod', b, [0, (two ? 3.4 : 2.5), 0], { type: 'bob', amp: two ? 0.55 : 0.38, speed: 2.6 });
  p.cyl(T.trim, 0, -1.4, 0, 0.17, two ? 4.2 : 2.6, { n: 8, b: 0 });
  p.cyl(T.team, 0, -0.1, 0, 0.42, 0.34, { n: 10 });
}

// ------------------------------------------------------------------ small power
function solTable(k) {
  const b = k.part('base'); slab(b, S, 8);
  b.cyl(S.plate, 0, Y, 0, 1.15, 0.5, { n: 12, r2: 0.95 });
  b.cyl(S.hull, 0, Y + 0.45, 0, 0.42, 1.9, { n: 9, r2: 0.34, b: 0 });
  b.cyl(CELL, 0, Y + 1.2, 0, 0.46, 0.3, { n: 9, b: 0 });
  b.mir(() => {
    b.in(2.5, Y, -2.4, () => { hood(b, S, S.team, 0, 0, -0.8, 0.8, 1.2, 0.95, { r: 0.36 }); });
    b.tube(S.dark, [[2.5, Y + 0.3, -1.5], [2.3, Y + 0.12, 0], [0.9, Y + 0.12, 0.3]], 0.1, { n: 5 });
  });
  b.box(S.plate, 0, Y, -2.7, 1.8, 0.7, 1.0, { b: 0.08 });
  for (let i = -2; i <= 2; i++) b.box(CELL, i * 0.32, Y + 0.68, -2.7, 0.16, 0.06, 0.6, { b: 0 });
  // every table on the field looks at the sun and hunts a little for the best angle
  const t = k.part('table', b, [0, 2.75, 0], { type: 'face', to: 'sun', sway: 0.052, speed: 0.25 });
  t.cyl(S.dark, 0, -0.3, 0, 0.5, 0.5, { n: 9 });
  t.in(0, 0.42, 0, { rx: 0.38 }, () => {
    t.mir(() => {
      t.bar(S.steel, [0.1, -0.35, 0], [2.6, -0.1, 0], 0.09);
      for (const z of [1.36, -1.36]) solarPlate(t, S, 1.42, 0.08, z, 2.7, 2.6, { nx: 4, nz: 4, t: 0.14 });
    });
    t.box(S.trim, 0, -0.12, 0, 0.16, 0.24, 5.3, { b: 0.03 }); t.cyl(S.team, 0, 0.02, 0, 0.42, 0.22, { n: 8 });
  });
}
function varnBoiler(k) {
  const b = k.part('base'); slab(b, V, 8);
  // a riveted drum lying in a stone cradle, fire door at the front
  b.mir(() => {
    b.box(V.stoneDark, 1.5, Y, -0.3, 0.8, 1.0, 5.0, { b: 0.12, tx: 0.7 });
    buttress(b, V, 1.6, Y, 1.2, 1.0, 1.7, 0.7);
    buttress(b, V, 1.6, Y, -1.6, 1.0, 1.7, 0.7);
  });
  b.lathe(V.hull, 0, 2.15, 0, [[1.2, -2.7], [1.5, -2.4], [1.5, 1.9], [1.3, 2.2]], { n: 12, axis: 'z', phase: PI / 12, crease: 0.3 });
  for (const z of [-1.9, -0.3, 1.3]) b.lathe(V.team, 0, 2.15, z, [[1.58, -0.24], [1.62, -0.2], [1.62, 0.2], [1.58, 0.24]],
    { n: 12, axis: 'z', phase: PI / 12, crease: 0.3, capA: false, capB: false });
  b.box(V.plate, 0, Y, 2.3, 2.3, 2.7, 0.7, { c: 0.2, b: 0.1 });
  grate(b, V, 0, 1.75, 2.68, 1.3, 0.95, 4);
  b.box(V.plate, 0, 2.3, 2.7, 1.7, 0.2, 0.3, { b: 0.05 });
  chimney(b, V, 0, 3.4, -1.1, 0.95, 1.35); chimney(b, V, 0, 3.4, 0.6, 0.7, 1.0); b.box(V.team, 0, 3.55, -0.25, 0.6, 0.18, 0.8, { b: 0.05 });
  b.cyl(CELL, 2.8, Y, 2.4, 0.3, 0.9, { n: 6, b: 0.05 });
  b.cyl(V.dark, 2.8, Y + 0.85, 2.4, 0.38, 0.2, { n: 6 });
  b.cyl(CELL, -2.8, Y, 2.4, 0.3, 0.9, { n: 6, b: 0.05 });
  b.cyl(V.dark, -2.8, Y + 0.85, 2.4, 0.38, 0.2, { n: 6 });
  const w = k.part('flywheel', b, [2.75, 2.0, -0.3], { type: 'spin', axis: 'x', speed: 3, when: 'always' });
  w.lathe(V.trim, -0.17, 0, 0, [[0.98, 0], [1.22, 0], [1.22, 0.34], [0.98, 0.34], [0.98, 0.001]],
    { n: 14, axis: 'x', capA: false, capB: false, crease: 0.4 });
  for (let i = 0; i < 3; i++) w.in(0, 0, 0, { rx: i / 3 * PI }, () => w.box(V.plate, 0, -1.0, 0, 0.18, 2.0, 0.18, { b: 0 }));
  w.cyl(V.dark, -1.0, 0, 0, 0.18, 1.3, { n: 7, axis: 'x' });
}
function tideTurbine(k) {
  const b = k.part('base'); slab(b, T, 8);
  // a wide ring on four fins, a slow bladed rotor inside
  b.lathe(T.hull, 0, Y, 0, [[1.9, 0], [1.5, 0.7], [1.0, 1.4], [0.8, 2.0]], { n: 14 }); b.cyl(CELL, 0, Y + 0.95, 0, 1.36, 0.16, { n: 14, b: 0 });
  b.spin(4, () => b.across(T.trim, [[1.2, Y], [3.1, Y], [3.35, 3.3], [2.7, 3.3], [2.3, 1.7]], 0, 0.36, { b: 0.07 }), PI / 4);
  b.lathe(T.team, 0, 2.9, 0, [[2.72, 0.1], [3.2, 0], [3.5, 0.5], [3.4, 1.1], [3.05, 1.3], [2.72, 1.1], [2.72, 0.101]],
    { n: 20, capA: false, capB: false, edges: [0, 0, 0, 1, 0, -0.6] });
  b.spin(8, () => b.box(T.trim, 0, 4.12, 3.1, 0.24, 0.16, 0.5, { b: 0.04 }), PI / 8);
  const r = k.part('rotor', b, [0, 3.2, 0], { type: 'spin', axis: 'y', speed: 2.1, when: 'always' });
  r.lathe(T.team, 0, -0.4, 0, [[0.6, 0], [0.78, 0.4], [0.66, 0.9], [0.3, 1.3], [0, 1.42]], { n: 12 });
  r.spin(7, () => r.in(0, 0.12, 1.6, { rz: 0.5 },
    () => r.up(T.trim, [[-0.2, -1.0], [0.2, -1.0], [0.42, 0.95], [-0.3, 0.95]], -0.05, 0.1, { b: 0.02 })));
}

// ------------------------------------------------------------------ large power
function solHelio(k) {
  const b = k.part('base'); slab(b, S, 16);
  // twelve mirrors in a ring, all looking at the lamp at the top of the tower
  b.spin(12, i => {
    b.box(S.dark, 0, Y, 6.1, 0.7, 0.3, 0.7, { b: 0.06 }); b.bar(S.steel, [0, Y, 6.1], [0, 1.9, 6.1], 0.13);
    b.in(0, 2.1, 6.1, { rx: -0.62 }, () => {
      b.box(i % 2 ? S.team : S.trim, 0, -0.1, 0, 2.5, 0.16, 2.3, { b: 0.05 });
      b.mark(mat('#dfe9ee'), 0, 0.075, 0, 2.15, 1.95);
      b.mark(S.solarLine, 0, 0.09, 0, 0.07, 1.95);
      b.mark(S.solarLine, 0, 0.09, 0, 2.15, 0.07);
    });
  });
  b.cyl(S.plate, 0, Y, 0, 3.0, 1.0, { n: 16, r2: 2.7, b: 0.14 }); b.spin(4, () => hood(b, S, S.team, 0, Y, 1.6, 3.9, 1.5, 1.5, { r: 0.6 }), PI / 4);
  b.lathe(S.hull, 0, 1.4, 0, [[1.9, 0], [1.25, 2.6], [0.95, 8.0], [1.3, 8.6]], { n: 12 });
  for (const y of [3.4, 5.4, 7.4]) b.cyl(S.team, 0, y, 0, 1.55 - y * 0.05, 0.42, { n: 12, b: 0.08, bb: 0.06 });
  b.spin(3, () => { b.tube(S.trim, [[0, 1.2, 2.4], [0, 9.6, 0.85]], [0.16, 0.12], { n: 5 }); });
  b.cyl(S.dark, 0, 9.9, 0, 1.5, 0.4, { n: 12 });
  b.cyl(S.lamp, 0, 10.3, 0, 1.15, 2.0, { n: 12, b: 0.2 });
  b.spin(6, () => b.box(S.dark, 0, 10.2, 1.2, 0.2, 2.2, 0.2, { b: 0.03 }));
  b.lathe(S.team, 0, 12.35, 0, [[1.6, 0], [1.3, 0.4], [0.3, 1.0]], { n: 12 });
  b.bar(S.steel, [0, 13.2, 0], [0, 14, 0], 0.08);
  const r = k.part('collar', b, [0, 11.3, 0], { type: 'spin', axis: 'y', speed: 0.7, when: 'always' });
  r.tube(S.trim, circle(2.0, 16).map(([x, z]) => [x, 0, z]), 0.13, { n: 5, closed: true });
  r.spin(4, () => { r.bar(S.steel, [0, 0, 1.2], [0, 0, 2.0], 0.07); solarPlate(r, S, 0, 0.1, 2.35, 0.9, 0.8, { rx: 0.9, nx: 2, nz: 2 }); });
}
function varnReactor(k) {
  const b = k.part('base'); slab(b, V, 16);
  // a stepped mountain with fire showing between the courses
  b.box(V.stoneDark, 0, Y, 0, 13.0, 2.2, 13.0, { c: 2.4, b: 0.3 });
  b.box(V.heat, 0, 2.62, 0, 10.6, 0.3, 10.6, { c: 2.1, b: 0 });
  b.box(V.hull, 0, 2.9, 0, 11.2, 1.9, 11.2, { c: 2.2, b: 0.3 });
  b.box(V.heat, 0, 4.72, 0, 7.8, 0.3, 7.8, { c: 1.6, b: 0 });
  b.box(V.plate, 0, 5.0, 0, 8.4, 1.8, 8.4, { c: 1.8, b: 0.3 });
  b.box(V.team, 0, 6.76, 0, 6.0, 0.7, 6.0, { c: 1.4, b: 0.22 });
  b.spin(4, () => {
    b.across(V.plate, [[5.2, Y], [7.3, Y], [7.3, 1.5], [5.6, 4.6], [4.6, 4.6]], 0, 1.9, { b: 0.18 });
    b.box(V.team, 0, 4.55, 5.0, 2.0, 0.5, 1.1, { b: 0.12 });
    b.mir(() => {
      b.across(V.hull, [[5.4, Y], [6.9, Y], [6.9, 1.2], [5.7, 2.9], [5.2, 2.9]], 2.9, 0.9, { b: 0.12 });
      b.studs(V.trim, [1.6, 4.75, 5.35], [3.2, 4.75, 5.35], 3, 0.26, 0.16);
    });
  });
  // cooling stacks: waisted and eight-sided
  for (const [x, z, h] of [[2.9, -2.9, 14], [-2.9, -2.9, 12.4], [-2.9, 2.9, 10.4]]) {
    b.lathe(V.stone, x, 5.6, z, [[1.7, 0], [1.2, (h - 5.6) * 0.6], [1.35, h - 6.0], [1.5, h - 5.6], [1.12, h - 5.6], [1.0, h - 6.6]],
      { n: 8, crease: 0, capB: V.heat, edges: [0, 0, 0, 1] });
    b.cyl(V.team, x, h - 2.0, z, 1.36, 0.7, { n: 8, crease: 0, b: 0.08 });
  }
  const r = k.part('core', b, [1.4, 7.4, 1.4], { type: 'spin', axis: 'y', speed: 0.9, when: 'always' });
  r.box(V.dark, 0, 0, 0, 2.6, 0.5, 2.6, { c: 0.7, b: 0.12 });
  r.box(V.heat, 0, 0.46, 0, 1.5, 1.3, 1.5, { c: 0.4, b: 0.2 });
  r.spin(4, () => { r.box(V.plate, 0, 0.4, 1.05, 0.7, 1.7, 0.4, { b: 0.08 }); });
  r.box(V.hull, 0, 1.95, 0, 2.5, 0.4, 2.5, { c: 0.7, b: 0.1 });
}
function tideEngine(k) {
  const b = k.part('base'); slab(b, T, 16);
  b.up(T.hull, cutRect(10.4, 12.6, 2.6), Y, 1.6, { b: 0.24, grow: 0.95 }); b.up(T.deck, cutRect(9.0, 11.2, 2.3), 2.0, 0.16, { b: 0.04 });
  // pressure sphere in a cradle of ribs
  b.lathe(T.plate, 0, 2.1, 0, [[3.7, 0], [3.4, 1.4], [3.0, 1.9]], { n: 18 });
  b.ball(T.trim, 0, 5.6, 0, 3.3, { n: 18, m: 10 });
  b.cyl(CELL, 0, 5.45, 0, 3.36, 0.3, { n: 18, b: 0 });
  b.spin(6, () => {
    const p = [];
    for (let i = 0; i <= 7; i++) { const a = -0.75 + i / 7 * 1.9; p.push([0, 5.6 + Math.sin(a) * 3.55, Math.cos(a) * 3.55]); }
    b.tube(T.team, p, 0.34, { n: 4, crease: 0.7, phase: PI / 4 });
  });
  b.lathe(T.team, 0, 8.7, 0, [[1.5, 0], [1.2, 0.5], [0.6, 0.8]], { n: 14 });
  mast(b, T, 0, 9.3, 0, 4.7, { r: 0.15, yards: [[0.35, 2.6], [0.62, 1.6]] });
  b.mir(() => {
    for (const z of [-4.6, 4.6]) {
      b.lathe(T.plate, 4.3, Y, z, [[1.0, 0], [1.05, 0.2], [1.05, 3.2], [0.5, 3.9]], { n: 11 });
      b.lathe(T.team, 4.3, 2.4, z, [[1.09, 0], [1.09, 0.7]], { n: 11, capA: false, capB: false });
      b.tube(T.steel, [[4.2, 4.2, z], [3.7, 5.1, z * 0.75], [2.4, 5.6, z * 0.5]], 0.22, { n: 6 });
    }
    b.box(T.trim, 5.0, Y, 0, 1.0, 3.6, 1.2, { b: 0.12, tz: 0.6 });
  });
  bridge(b, T, 0, 2.1, 5.1, 2.4, 1.3, 1.5);
  rail(b, T, [[-4.0, 2.15, -5.2], [-2.0, 2.15, -5.6], [0, 2.15, -5.6], [2.0, 2.15, -5.6], [4.0, 2.15, -5.2]], 0.6, 0.05);
  // two paddle wheels, one each side
  for (const s of [1, -1]) {
    const w = k.part(s > 0 ? 'wheelL' : 'wheelR', b, [s * 6.2, 3.9, 0], { type: 'spin', axis: 'x', speed: 1.3, when: 'always' });
    w.cyl(T.dark, -0.9, 0, 0, 0.36, 1.8, { n: 9, axis: 'x' });
    for (const x of [-0.6, 0.42]) w.lathe(T.team, x, 0, 0, [[2.2, 0], [2.55, 0], [2.55, 0.18], [2.2, 0.18], [2.2, 0.001]],
      { n: 18, axis: 'x', capA: false, capB: false, crease: 0.45 });
    for (let i = 0; i < 9; i++) w.in(0, 0, 0, { rx: i / 9 * PI * 2 }, () => {
      w.box(T.trim, 0, 1.5, 0, 1.1, 1.2, 0.12, { b: 0 });
      w.bar(T.steel, [0, 0.2, 0], [0, 1.6, 0], 0.09);
    });
  }
}

// ------------------------------------------------------------------ stores
function solSilo(k) {
  const b = k.part('base'); slab(b, S, 8);
  const silo = (x, z, r, h) => {
    b.cyl(S.plate, x, Y, z, r, h, { n: 14, b: 0 });
    for (const t of [0.24, 0.52]) b.cyl(S.steel, x, Y + h * t, z, r * 1.035, 0.14, { n: 14, b: 0 });
    b.cyl(S.team, x, Y + h * 0.72, z, r * 1.03, h * 0.18, { n: 14, b: 0 });
    b.lathe(S.team, x, Y + h, z, [[r * 1.1, 0], [r * 0.24, r * 0.72], [r * 0.24, r * 0.85]], { n: 14, crease: 0.5 });
    b.box(ALLOY_GLOW, x, Y + h * 0.36, z + r * 0.98, r * 0.32, h * 0.3, 0.1, { b: 0 });
  };
  silo(-1.5, -1.3, 1.7, 3.9); silo(1.75, -1.7, 1.35, 3.1); silo(1.6, 1.5, 1.5, 2.5);
  b.bar(S.trim, [-1.5, 5.5, -1.3], [1.7, 4.55, -1.7], 0.12); b.bar(S.trim, [1.75, 4.4, -1.7], [1.6, 4.0, 1.5], 0.12);
  b.in(-1.8, Y, 2.3, () => {
    b.up(S.plate, cutRect(2.2, 1.4, 0.2), 0, 0.8, { grow: 1.12, b: 0.06, top: S.dark });
    ore(b, 0.4, 0.8, 0, 0.55);
    ore(b, -0.5, 0.8, 0, 0.55);
  });
  b.tube(S.steel, [[-3.0, Y, 0.1], [-3.05, 4.4, -0.6]], 0.05, { n: 4 });
  for (let i = 1; i < 7; i++) b.bar(S.steel, [-3.24, Y + i * 0.55, -0.08 - i * 0.09], [-2.8, Y + i * 0.55, 0.1 - i * 0.09], 0.035);
}
function varnVault(k) {
  const b = k.part('base'); slab(b, V, 8);
  // thick walls round an open bin, heaped
  b.box(V.hull, 0, Y, -0.2, 6.2, 2.6, 5.8, { c: 0.9, tx: 0.9, tz: 0.9, b: 0.2 });
  b.box(V.plate, 0, 3.0, -0.2, 5.2, 0.8, 4.8, { c: 0.8, b: 0.16, top: V.soot });
  b.box(V.dark, 0, 3.72, -0.2, 3.9, 0.1, 3.5, { c: 0.6, b: 0 });
  ore(b, 0.7, 3.85, 0.2, 1.25, 6); ore(b, -0.9, 3.85, -0.7, 1.15, 6); ore(b, -0.6, 3.85, 0.9, 0.8, 5);
  b.mir(() => {
    buttress(b, V, 2.7, Y, 1.3, 0.95, 2.9, 0.8);
    buttress(b, V, 2.7, Y, -1.6, 0.95, 2.9, 0.8);
    b.box(V.team, 2.4, 3.55, -0.2, 0.7, 0.55, 3.6, { b: 0.12 });
  });
  b.box(V.team, 0, 3.55, -2.4, 3.6, 0.55, 0.7, { b: 0.12 }); b.box(V.team, 0, 3.55, 2.0, 3.6, 0.45, 0.6, { b: 0.1 });
  // vault door with a hand wheel
  b.box(V.plate, 0, Y, 2.8, 3.2, 2.5, 0.6, { c: 0.4, b: 0.12 });
  b.cyl(V.trim, 0, 1.7, 3.05, 1.05, 0.24, { n: 12, axis: 'z', b: 0.08, top: V.dark });
  b.cyl(V.steel, 0, 1.7, 3.25, 0.5, 0.14, { n: 8, axis: 'z', b: 0.04 });
  for (let i = 0; i < 4; i++) b.in(0, 1.7, 3.36, { rz: i * PI / 4 }, () => b.box(V.trim, 0, -0.75, 0, 0.12, 1.5, 0.08, { b: 0 }));
  b.box(V.plate, 0, 3.7, -2.7, 0.8, 2.0, 0.8, { c: 0.1, b: 0.1 });
  b.box(V.dark, 0, 5.5, -1.6, 0.5, 0.36, 3.0, { b: 0.06, bb: 0.05 });
  b.bar(V.steel, [0, 5.5, -0.3], [0, 4.7, -0.3], 0.05);
}
function tideHold(k) {
  const b = k.part('base'); slab(b, T, 8);
  // a hatch coaming on the quay with stacked crates and a derrick
  b.box(T.hull, 0, Y, -0.3, 6.0, 1.5, 5.6, { c: 0.7, b: 0.16 }); b.box(T.trim, 0, 1.92, -0.3, 5.0, 0.36, 4.6, { c: 0.4, b: 0.08, top: T.dark });
  const crate = (x, y, z, w, d, h, m) => {
    b.box(m, x, y, z, w, h, d, { b: 0.06 });
    for (const s of [-1, 0, 1]) b.box(T.plate, x + s * w * 0.32, y + 0.04, z, 0.1, h - 0.02, d + 0.05, { b: 0 });
  };
  crate(-1.25, 2.2, -1.3, 2.1, 1.9, 1.15, T.team);
  crate(1.2, 2.2, -1.3, 2.1, 1.9, 1.15, ALLOY);
  crate(-1.25, 2.2, 0.85, 2.1, 1.9, 1.15, ALLOY);
  crate(1.2, 2.2, 0.85, 2.1, 1.9, 1.15, T.team);
  crate(-1.2, 3.35, -1.2, 2.1, 1.9, 1.05, T.trim);
  crate(1.15, 3.35, -0.2, 1.9, 2.1, 1.05, T.team);
  b.tube(T.trim, [[-2.9, Y, 2.5], [-2.9, 5.7, 2.5]], [0.18, 0.12], { n: 7 });
  b.bar(T.team, [-2.9, 2.6, 2.5], [0.4, 5.3, 0.6], 0.12);
  b.bar(T.dark, [-2.9, 5.6, 2.5], [0.4, 5.3, 0.6], 0.03);
  b.bar(T.dark, [0.4, 5.3, 0.6], [0.4, 4.5, 0.6], 0.03);
  b.mir(() => { for (const z of [-2.0, -0.3, 1.4]) b.box(T.team, 3.0, Y, z, 0.3, 1.2, 0.7, { b: 0.06 }); });
  b.box(ALLOY_GLOW, 0, 1.1, 2.52, 2.6, 0.34, 0.08, { b: 0 });
  b.cyl(T.plate, 2.7, Y, 2.8, 0.36, 0.8, { n: 9 });
}
function solCells(k) {
  const b = k.part('base'); slab(b, S, 8);
  b.box(S.hull, 0, Y, 0, 6.2, 0.7, 6.2, { c: 0.7, b: 0.12 });
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const x = i * 1.9, z = j * 1.9, h = 2.7 + ((i + j) & 1 ? 0.0 : 0.35);
    b.cyl(S.plate, x, 1.1, z, 0.78, h, { n: 11, b: 0.1 });
    b.cyl(S.team, x, 1.1 + h * 0.2, z, 0.82, h * 0.34, { n: 11, b: 0 });
    b.cyl(CELL, x, 1.1 + h * 0.66, z, 0.8, 0.26, { n: 11, b: 0 });
    b.cyl(S.dark, x, 1.05 + h, z, 0.42, 0.2, { n: 8 });
  }
  for (const j of [-1.9, 0, 1.9]) { b.bar(S.trim, [-1.9, 4.35, j], [1.9, 4.35, j], 0.1); }
  b.bar(S.trim, [0, 4.5, -1.9], [0, 4.5, 1.9], 0.1);
  b.mir(() => solarPlate(b, S, 3.25, 1.6, 0, 1.0, 4.4, { rz: -0.8, nx: 1, nz: 5 }));
  b.box(S.team, 0, 4.5, 0, 0.9, 0.3, 0.9, { c: 0.16 });
}
function varnCharge(k) {
  const b = k.part('base'); slab(b, V, 8);
  steps(b, V, 0, Y, 0, [[6.4, 1.1, 6.4, 0, V.stoneDark], [5.2, 0.8, 5.2, 0, V.hull]], { c: 0.9, b: 0.18 });
  b.box(V.team, 0, 2.36, 0, 2.2, 0.4, 2.2, { c: 0.5, b: 0.12 });
  for (const [x, z] of [[1.65, 1.65], [-1.65, 1.65], [1.65, -1.65], [-1.65, -1.65]]) {
    b.box(V.plate, x, 2.3, z, 1.3, 0.5, 1.3, { c: 0.2, b: 0.08 });
    b.box(V.dark, x, 2.7, z, 0.7, 2.0, 0.7, { b: 0 });
    for (let i = 0; i < 3; i++) b.box(i === 1 ? V.trim : V.plate, x, 2.86 + i * 0.6, z, 1.15, 0.26, 1.15, { c: 0.2, b: 0.05 });
    for (let i = 0; i < 2; i++) b.box(CELL, x, 3.14 + i * 0.6, z, 0.9, 0.28, 0.9, { c: 0.16, b: 0 });
    b.box(V.team, x, 4.35, z, 1.1, 0.4, 1.1, { c: 0.22, b: 0.1 });
    b.box(V.dark, x, 4.7, z, 0.4, 0.25, 0.4, { b: 0.05 });
  }
  b.spin(4, () => { b.box(V.plate, 0, Y, 3.1, 1.6, 1.5, 0.6, { c: 0.14, b: 0.1, tz: 0.7 }); b.box(CELL, 0, 1.0, 3.38, 0.9, 0.22, 0.1, { b: 0 }); });
  b.box(CELL, 0, 2.7, 0, 0.9, 1.1, 0.9, { c: 0.2, b: 0.1 }); b.box(V.dark, 0, 3.75, 0, 1.3, 0.3, 1.3, { c: 0.3, b: 0.08 });
}
function tideCapstan(k) {
  const b = k.part('base'); slab(b, T, 8);
  b.cyl(T.hull, 0, Y, 0, 3.2, 0.8, { n: 18, r2: 3.0, b: 0.14 });
  b.spin(6, () => { b.box(T.team, 0, Y, 3.05, 1.0, 1.05, 0.5, { b: 0.1, tz: 0.7 }); });
  // drum wound with glowing cable
  b.lathe(T.trim, 0, 1.2, 0, [[2.4, 0], [2.4, 0.3], [1.7, 0.5], [1.7, 2.0], [2.2, 2.3], [2.2, 2.6]], { n: 18, crease: 0.4 });
  for (let i = 0; i < 4; i++) b.cyl(i % 2 ? T.plate : CELL, 0, 1.74 + i * 0.37, 0, 1.9, 0.3, { n: 18, b: 0 });
  b.mir(() => { b.cyl(T.trim, 2.9, Y, 2.8, 0.3, 0.9, { n: 8 }); b.cyl(CELL, 2.9, 1.35, 2.8, 0.2, 0.24, { n: 8, b: 0.05 }); });
  const c = k.part('capstan', b, [0, 3.7, 0], { type: 'spin', axis: 'y', speed: 0.5, when: 'always' });
  c.lathe(T.team, 0, 0, 0, [[1.9, 0], [2.0, 0.24], [1.3, 0.62], [0.8, 0.8], [0.8, 1.0], [0.5, 1.2]], { n: 16, crease: 0.5 });
  c.spin(6, () => {
    c.tube(T.trim, [[0, 0.42, 1.2], [0, 0.42, 2.75]], [0.12, 0.09], { n: 6 });
    c.cyl(T.team, 0, 0.42, 2.7, 0.15, 0.25, { n: 6, axis: 'z' });
  });
}

export const ECONOMY = {
  extractor1: { solmark: k => solDrill(k, false), varn: k => varnDrill(k, false), tidewright: k => tideDrill(k, false) },
  extractor2: { solmark: k => solDrill(k, true), varn: k => varnDrill(k, true), tidewright: k => tideDrill(k, true) },
  power1: { solmark: solTable, varn: varnBoiler, tidewright: tideTurbine },
  power2: { solmark: solHelio, varn: varnReactor, tidewright: tideEngine },
  storeA: { solmark: solSilo, varn: varnVault, tidewright: tideHold },
  storeP: { solmark: solCells, varn: varnCharge, tidewright: tideCapstan },
};
