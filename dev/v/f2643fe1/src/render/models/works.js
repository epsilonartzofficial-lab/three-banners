// Factories, radar and the relay. Machines roll or lift out of the +Z side.
import { SOLMARK as S, VARN as V, TIDE as T, PI, SLAB_TOP as Y, slab, bay, hood, cab, solarPlate, exhaust, steps, chimney, buttress, bridge, mast, domeOn, rail, cutRect, circle, shipPlan } from './style.js';
import { mat } from './kit.js';

const WORK = mat('#f2b266', { glow: 0.55 }), WORK_BLUE = mat('#9fe4f7', { glow: 0.55 }), PAINT = mat('#d9cfae'), WIND = mat('#d8553a');
// The opening of a hall: a dark recess with a lit back wall, seen past the door.
function mouth(s, S0, x, z, w, h, light) {
  s.box(S0.bore, x, Y, z - 0.25, w, h, 0.5, { b: 0 });
  s.sign(light, x, Y + h * 0.42, z + 0.012, w * 0.86, h * 0.5);
  for (let i = -2; i <= 2; i++) s.box(S0.dark, x + i * w * 0.17, Y, z, 0.14, h * 0.9, 0.06, { b: 0 });
}
const door = (k, b, at) => k.part('door', b, at, { type: 'bob', amp: 0.24, speed: 0.7, when: 'working' });

// ------------------------------------------------------------------ land factories
// A barn: gambrel hall with ribs in team colour, a skylight strip and solar plates on the south pitch.
function barn(b, x, w, h, z0, z1, { sky = true, solar = true, ribs = 4 } = {}) {
  const sec = [[w / 2, 0], [w / 2, h * 0.5], [w * 0.36, h * 0.84], [w * 0.13, h], [-w * 0.13, h], [-w * 0.36, h * 0.84], [-w / 2, h * 0.5],
    [-w / 2, 0]];
  b.along(S.plate, sec, z0, z1, { x, y: Y, b: 0.12 });
  const rib = sec.map(([a, q]) => [a * 1.045, q * 1.035]);
  for (let i = 0; i < ribs; i++) {
    const z = z0 + (z1 - z0) * (i + 0.02) / (ribs - 0.96 + 0.0001);
    b.along(S.team, rib, Math.min(z, z1 - 0.78), Math.min(z, z1 - 0.78) + 0.7, { x, y: Y, b: 0.1 });
  }
  const len = z1 - z0, step = len / (ribs - 0.96);
  for (let i = 0; i < ribs - 1; i++) {
    const z = z0 + step * (i + 0.5) + 0.3;
    if (sky) b.box(WORK, x, Y + h - 0.02, z, w * 0.2, 0.08, step * 0.52, { b: 0 });
    const tilt = Math.atan2(h * 0.34, w * 0.14), slope = Math.hypot(h * 0.34, w * 0.14);
    if (solar) for (const s of [1, -1]) b.in(x + s * w * 0.43, Y + h * 0.67, z, { rz: -s * tilt },
      () => solarPlate(b, S, s * 0.07, 0.1, 0, slope * 0.82, step * 0.56, { nx: 2, nz: 2, t: 0.1 }));
  }
}
function solField(k, two) {
  const b = k.part('base'); slab(b, S, 16); bay(b, S, two ? -2.6 : -1.6, 6.1, 5.6, 2.6);
  if (!two) {
    barn(b, -1.6, 9.6, 6.6, -6.6, 4.6); mouth(b, S, -1.6, 4.62, 6.4, 3.8, WORK);
    b.box(S.team, -1.6, Y + 3.9, 4.75, 7.4, 0.6, 0.5, { b: 0.1 });
  } else {
    barn(b, -2.6, 9.4, 9.4, -6.8, 4.6, { ribs: 5 });
    mouth(b, S, -2.6, 4.62, 6.4, 5.0, WORK);
    b.box(S.team, -2.6, Y + 5.1, 4.8, 7.4, 0.8, 0.6, { b: 0.12 });
    barn(b, 4.9, 4.6, 5.2, -6.6, 1.2, { ribs: 3, solar: false }); mouth(b, S, 4.9, 1.22, 3.0, 2.8, WORK);
    for (const z of [-5.4, -3.6, -1.8]) exhaust(b, S, 2.5, 6.0, z, 5.6, 0.34);
  }
  // engine house with stacks, seed-elevator tower and a leaning conveyor
  const ex = two ? 5.4 : 5.2, ez = two ? 4.2 : -4.0;
  b.in(ex, Y, ez, () => {
    hood(b, S, S.team, 0, 0, -1.9, 1.9, 2.6, 2.4, { r: 0.9 });
    exhaust(b, S, 0.6, 2.2, -0.9, two ? 3.4 : 3.6, 0.22);
    exhaust(b, S, -0.5, 2.2, -0.9, two ? 2.8 : 3.0, 0.22);
  });
  if (!two) {
    b.box(S.plate, 5.2, Y, 1.0, 2.0, 7.0, 2.0, { b: 0.12, tx: 0.92, tz: 0.92 });
    b.box(S.team, 5.2, Y + 7.0, 1.0, 2.4, 0.9, 2.4, { tx: 0.5, tz: 0.7, b: 0.1 });
    b.sign(S.glass, 5.2, Y + 6.1, 1.98, 1.1, 0.7);
    b.tube(S.trim, [[4.6, 6.6, 0.7], [1.6, 7.0, -0.4]], 0.34, { n: 4, crease: 0, phase: PI / 4 });
    b.in(5.2, Y, 5.0, () => { b.up(S.plate, cutRect(2.2, 2.0, 0.3), 0, 0.9, { grow: 1.15, b: 0.08, top: S.rust }); });
  }
  b.mir(() => {
    for (const z of [2.6, 6.7]) { b.cyl(S.dark, 7.0, Y, z, 0.22, 0.9, { n: 7 }); b.cyl(S.team, 7.0, Y + 0.5, z, 0.25, 0.26, { n: 7, b: 0 }); }
  });
  const d = door(k, b, [two ? -2.6 : -1.6, Y + (two ? 3.4 : 2.7), 4.85]);
  const w = 6.2, h = two ? 1.9 : 1.4;
  d.box(S.hull, 0, -h / 2, 0, w, h, 0.22, { b: 0.05, bb: 0.05 });
  for (let i = -1; i <= 1; i++) d.box(S.team, i * 1.95, -h * 0.32, 0.1, 1.5, h * 0.62, 0.1, { b: 0.03 });
  // travelling jib over the apron, swings while it works
  const j = k.part('jib', b, two ? [2.6, 0, 6.2] : [3.4, 0, 6.2], { type: 'spin', axis: 'y', speed: 0.35, when: 'working' });
  const jh = two ? 10.7 : 7.7;
  j.cyl(S.dark, 0, Y, 0, 0.6, 0.4, { n: 9 });
  j.tube(S.trim, [[0, Y, 0], [0, jh, 0]], [0.24, 0.18], { n: 4, crease: 0, phase: PI / 4 });
  j.bar(S.team, [0, jh - 0.3, 1.0], [0, jh - 0.1, -4.0], 0.2);
  j.bar(S.steel, [0, jh + 0.9, 0], [0, jh, -3.8], 0.05);
  j.bar(S.steel, [0, jh, 0], [0, jh + 0.9, 0], 0.09);
  j.box(S.dark, 0, jh - 0.9, 0.9, 0.7, 0.7, 0.7, { b: 0.08 });
  j.bar(S.dark, [0, jh - 0.2, -3.7], [0, jh - 1.9, -3.7], 0.04);
  j.box(S.blade, 0, jh - 2.2, -3.7, 0.4, 0.3, 0.4, { b: 0.05 });
}
function varnForge(k, two) {
  const b = k.part('base'); slab(b, V, 16); bay(b, V, 0, 6.3, 6.2, 2.0);
  const H = two ? 6.6 : 4.7;
  // a cut mountain: two shoulders, a lintel, and the fire behind them
  b.mir(() => {
    b.box(V.hull, 5.0, Y, -0.8, 4.2, H * 0.62, 11.6, { c: 0.9, tx: 0.9, tz: 0.94, b: 0.25 });
    b.box(V.plate, 4.8, Y + H * 0.6, -1.2, 3.2, H * 0.4, 9.4, { c: 0.7, tx: 0.9, tz: 0.94, b: 0.22 });
    b.box(V.team, 4.8, Y + H * 0.98, -1.2, 2.3, 0.4, 7.6, { c: 0.5, b: 0.14 });
    for (const z of [-4.4, -1.2, 2.0]) buttress(b, V, 6.7, Y, z, 0.8, H * 0.6, 1.0);
    b.studs(V.trim, [6.3, Y + H * 0.62, -4.6], [6.3, Y + H * 0.62, 3.2], 6, 0.3, 0.2);
    b.sign(V.heat, 4.9, Y + 1.5, 5.0, 1.6, 0.5);
    b.box(V.dark, 4.9, Y + 1.3, 4.92, 0.16, 0.9, 0.16, { b: 0 });
    b.box(V.plate, 4.9, Y + 1.85, 4.9, 2.2, 0.26, 0.4, { b: 0.07 });
  });
  b.box(V.hull, 0, Y, -3.4, 6.6, H + 0.2, 6.8, { b: 0.2 });
  b.box(V.plate, 0, Y + H, -2.9, 6.4, 1.0, 6.4, { c: 0.8, b: 0.2 });
  b.box(V.team, 0, Y + H + 0.96, -3.2, 4.4, 0.44, 4.2, { c: 0.7, b: 0.15 });
  mouth(b, V, 0, 0.3, 5.8, H * 0.72, V.heat);
  b.box(V.plate, 0, Y + H * 0.7, 1.5, 6.8, H * 0.32, 3.2, { b: 0.2, bb: 0.12, tz: 0.9 });
  b.box(V.team, 0, Y + H * 0.76, 3.12, 5.4, H * 0.16, 0.24, { b: 0.08 });
  b.studs(V.trim, [-2.8, Y + H * 1.02, 2.0], [2.8, Y + H * 1.02, 2.0], 5, 0.3, 0.16);
  b.mark(V.heat, 0, Y + 0.03, 1.8, 2.6, 3.0);
  if (!two) { chimney(b, V, 2.9, Y + H, -5.0, 1.5, 3.4); chimney(b, V, -2.9, Y + H, -5.0, 1.5, 2.8); } else {
    for (const [x, z, h, w] of [[3.4, -5.2, 5.0, 1.7], [-3.4, -5.2, 4.4, 1.7], [5.0, -1.6, 3.4, 1.2], [-5.0, -1.6, 3.0, 1.2]]) chimney(b, V, x,
      Y + H, z, w, h);
    // crucible on the roof
    b.box(V.dark, 0, Y + H + 1.3, -2.6, 3.0, 1.0, 3.0, { c: 0.8, b: 0.16 });
    b.up(V.plate, cutRect(2.2, 2.2, 0.6), Y + H + 2.2, 1.5, { grow: 1.25, b: 0.14, top: V.heat });
    b.mir(() => b.box(V.team, 5.0, Y, 5.4, 2.4, 2.6, 2.0, { c: 0.4, tx: 0.8, tz: 0.8, b: 0.18 }));
  }
  const d = door(k, b, [0, Y + H * 0.56, 3.0]);
  d.box(V.dark, 0, -0.5, 0, 5.4, 1.1, 0.3, { b: 0.06, bb: 0.05 });
  for (let i = -2; i <= 2; i++) d.box(V.trim, i * 1.1, -0.95, 0, 0.3, 1.4, 0.36, { b: 0.04, bb: 0.04 });
  // drop hammer over the mouth
  const m = k.part('hammer', b, [0, Y + H + (two ? 0.4 : 0.6), 2.0], { type: 'bob', amp: 0.42, speed: 2.4, when: 'working' });
  m.box(V.steel, 0, -0.4, 0, 1.0, 2.0, 1.0, { b: 0.12, bb: 0.1 });
  m.box(V.team, 0, 1.5, 0, 1.6, 0.7, 1.5, { c: 0.2, b: 0.14, bb: 0.08 });
  b.mir(() => { b.box(V.hull, 1.35, Y + H * 0.98, 2.0, 0.6, two ? 3.0 : 2.8, 0.9, { b: 0.1, tx: 0.8 }); });
  b.box(V.hull, 0, Y + H * 0.98 + (two ? 2.9 : 2.7), 2.0, 3.4, 0.5, 1.1, { b: 0.12 });
}
function tideDock(k, two) {
  const b = k.part('base'); slab(b, T, 16); const H = two ? 5.2 : 3.6, wall = two ? 5.4 : 5.2;
  // two dock walls, a cradle between them and the ribs of something half built
  b.mir(() => {
    b.box(T.hull, wall, Y, -0.6, 3.0, H, 13.0, { c: 0.6, tx: 0.86, b: 0.18 });
    b.box(T.team, wall - 0.02, Y + H - 0.02, -0.6, 2.3, 0.3, 12.0, { c: 0.5, b: 0.1 });
    b.box(T.trim, wall - 1.52, Y + H * 0.5, -0.6, 0.2, 0.5, 11.4, { b: 0.05 });
    for (const z of [-5, -2, 1, 4]) b.box(T.plate, wall + 1.36, Y, z, 0.5, H * 0.8, 0.9, { b: 0.1, tx: 0.5 });
    rail(b, T, [[wall + 1.1, Y + H, 5.0], [wall + 1.1, Y + H, 1.0], [wall + 1.1, Y + H, -3.0]], 0.6, 0.05);
    for (const z of [-4.2, -2.4, -0.6, 1.2]) b.tube(T.trim, [[0.2, Y + 0.7, z], [1.5, Y + 0.9, z], [2.3, Y + 1.7, z], [2.45, Y + 2.9, z]], 0.13,
      { n: 4, crease: 0, phase: PI / 4 });
    b.tube(T.trim, [[2.45, Y + 2.85, -4.6], [2.45, Y + 2.85, 1.4], [1.4, Y + 3.0, 3.4], [0, Y + 3.2, 4.4]], 0.1, { n: 4 });
    b.box(T.deckDark, 1.6, Y, 0, 0.6, 0.8, 10.0, { b: 0.08 });
  });
  b.bar(T.trim, [0, Y + 0.7, -4.8], [0, Y + 0.7, 3.0], 0.2);
  b.bar(T.trim, [0, Y + 0.7, 3.0], [0, Y + 3.2, 4.4], 0.16);
  b.mark(WORK_BLUE, 0, Y + 0.04, 0, 1.6, 9.0);
  b.box(T.hull, 0, Y, -6.0, 8.0, H + 0.6, 1.8, { c: 0.4, b: 0.16 });
  b.box(T.team, 0, Y + H + 0.58, -6.0, 7.0, 0.3, 1.3, { b: 0.08 });
  // harbour office
  b.in(-wall, Y + H + 0.26, -4.6, () => {
    bridge(b, T, 0, 0, 0, 2.3, 1.7, 2.6);
    bridge(b, T, 0, 1.86, -0.2, 1.4, 1.0, 1.5);
    mast(b, T, 0, 2.9, -0.5, two ? 2.9 : 2.0, { r: 0.09, yards: [[0.5, 1.4], [0.8, 0.8]] });
  });
  if (two) {
    b.in(wall, Y + H + 0.26, -4.4, () => {
      b.lathe(T.team, 0, 0, 0, [[0.95, 0], [0.8, 2.8], [0.86, 3.1], [0.6, 3.1], [0.55, 2.7]], { n: 12, capB: T.bore });
      domeOn(b, T, 0, 0, 3.0, 0.8);
    });
    // sail roof over the slip
    for (const z of [-5.0, -2.2]) b.across(T.team, [[z, 9.0], [z + 2.5, 8.2], [z + 2.5, 8.05], [z, 8.8]], 0, 7.4, { b: 0.05 });
    b.mir(() => {
      for (const z of [-5.0, -2.2, 0.3]) b.tube(T.trim, [[wall - 1.0, Y + H, z], [3.7, z > 0 ? 8.1 : 8.95, z]], [0.16, 0.11], { n: 6 });
    });
  }
  // gantry crane rides the walls
  for (const [i, z] of (two ? [[0, 2.3], [1, 5.2]] : [[0, 1.6]])) {
    const g = k.part('gantry' + i, b, [0, Y + H + 0.26, z], { type: 'bob', amp: 0.12, speed: 1.4 + i * 0.3, when: 'working' }), h = two ? 4.6 : 3.8;
    g.mir(() => {
      g.box(T.dark, wall - 0.1, 0, 0, 0.8, 0.36, 1.7, { b: 0.07 });
      g.tube(T.team, [[wall - 0.1, 0.3, 0.6], [wall - 0.4, h, 0.15]], 0.2, { n: 4, crease: 0, phase: PI / 4 });
      g.tube(T.team, [[wall - 0.1, 0.3, -0.6], [wall - 0.4, h, -0.15]], 0.2, { n: 4, crease: 0, phase: PI / 4 });
    });
    g.box(T.trim, 0, h - 0.1, 0, wall * 2 - 0.4, 0.55, 0.7, { b: 0.1 });
    g.box(T.plate, 1.1 - i * 2.2, h - 0.7, 0, 1.2, 0.6, 1.1, { b: 0.08 });
    g.bar(T.dark, [1.1 - i * 2.2, h - 0.6, 0], [1.1 - i * 2.2, 1.0, 0], 0.05);
    g.box(T.heat, 1.1 - i * 2.2, 0.75, 0, 0.36, 0.3, 0.36, { b: 0.06 });
  }
}

// ------------------------------------------------------------------ air factories
// Painted landing ring with a cross in the owner's colour.
function pad(b, S0, x, z, r, y) {
  b.cyl(S0.dark, x, y, z, r, 0.14, { n: 20, b: 0.05 });
  b.lathe(S0.team, x, y + 0.15, z, [[r * 0.8, 0], [r * 0.8, 0.02], [r * 0.66, 0.02], [r * 0.66, 0]], { n: 20, capA: false, capB: false, crease: 0 });
  b.mark(PAINT, x, y + 0.165, z, r * 0.9, r * 0.2);
  b.mark(PAINT, x, y + 0.17, z, r * 0.2, r * 0.9);
}
function solShed(k, two) {
  const b = k.part('base'); slab(b, S, 16); const H = two ? 7.4 : 5.6;
  // open-ended arch hangar: ribs outside, light inside
  const arch = (w, h, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * PI; return [Math.cos(a) * w / 2, Math.sin(a) * h]; });
  const hall = (x, w, h, z0, z1) => {
    b.along(S.plate, arch(w, h), z0, z1, { x, y: Y, b: 0.14, crease: 0.5 });
    for (const z of [z0 + 0.2, (z0 + z1) / 2 - 0.4, z1 - 0.95]) b.along(S.team, arch(w * 1.06, h * 1.05), z, z + 0.85,
      { x, y: Y, b: 0.1, crease: 0.5 });
    b.along(S.bore, arch(w * 0.84, h * 0.86), z1 - 0.1, z1 + 0.02, { x, y: Y, b: 0 });
    b.in(0, 0, 0, () => b.along(WORK, arch(w * 0.6, h * 0.5), z1, z1 + 0.05, { x, y: Y, b: 0 }));
    for (const s of [1, -1]) for (const z of [z0 + 2.2, z1 - 2.4]) b.in(x + s * w * 0.35, Y + h * 0.74, z, { rz: -s * 0.72 },
      () => solarPlate(b, S, 0, 0.14, 0, w * 0.26, 1.9, { nx: 2, nz: 2 }));
  };
  hall(-2.9, 8.2, H, -6.8, 1.0); if (two) hall(4.6, 5.4, 4.6, -6.8, -0.4);
  pad(b, S, -2.9, 4.3, 2.9, Y);
  // control mast with a windsock
  const tx = two ? 4.9 : 4.7, tz = two ? 2.4 : -2.4, th = two ? 9.4 : 6.0;
  b.box(S.hull, tx, Y, tz, 2.6, 1.6, 2.8, { b: 0.14 });
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) b.tube(S.trim,
    [[tx + x * 0.95, Y + 1.5, tz + z * 0.95], [tx + x * 0.6, th, tz + z * 0.6]], 0.13, { n: 4, crease: 0, phase: PI / 4 });
  for (let i = 1; i < 4; i++) {
    const y = Y + 1.5 + (th - Y - 1.5) * i / 4;
    b.box(S.steel, tx, y, tz, 1.8 - i * 0.12, 0.12, 1.8 - i * 0.12, { b: 0 });
  }
  cab(b, S, tx, th, tz, 2.4, 1.5, 2.4);
  b.tube(S.steel, [[tx, th + 1.7, tz], [tx, th + 2.9, tz]], 0.07, { n: 5 });
  if (!two) {
    hood(b, S, S.team, 4.9, Y, 2.8, 5.8, 2.2, 1.8, { r: 0.7 });
    exhaust(b, S, 5.4, Y + 1.7, 3.4, 1.8, 0.18);
  } else {
    b.cyl(S.plate, 5.2, Y, 5.6, 1.0, 1.8, { n: 12 });
    b.cyl(S.team, 5.2, Y + 1.0, 5.6, 1.04, 0.5, { n: 12, b: 0 });
    b.mir(() => { for (const z of [-5, -3.4]) b.cyl(S.steel, 0.1, 7.2, z, 0.4, 0.9, { n: 9 }); });
  }
  const f = k.part('sock', b, [tx, th + 2.7, tz], { type: 'face', to: 'wind', sway: 0.1, speed: 0.9 });
  f.lathe(WIND, 0, 0, 0.1, [[0.3, 0], [0.26, 0.6], [0.13, 1.5]], { n: 7, axis: 'z' });
  f.lathe(PAINT, 0, 0, 0.5, [[0.29, 0], [0.24, 0.4]], { n: 7, axis: 'z', capA: false, capB: false });
  // extractor fan on the crown of the hall
  b.lathe(S.dark, -2.9, Y + H - 0.1, -2.9, [[1.2, 0], [1.2, 0.5], [1.0, 0.5], [1.0, 0.12]], { n: 14, crease: 0.4, capB: S.bore });
  const e = k.part('fan', b, [-2.9, Y + H + 0.2, -2.9], { type: 'spin', axis: 'y', speed: 7, when: 'working' });
  e.spin(4, () => e.in(0, 0, 0.5, { rz: 0.5 }, () => e.box(S.trim, 0, -0.03, 0, 0.34, 0.06, 0.92, { b: 0 })));
  e.cyl(S.team, 0, -0.08, 0, 0.22, 0.24, { n: 8 });
  const d = k.part('door', b, [-2.9, Y + H * 0.62, 1.12], { type: 'bob', amp: 0.24, speed: 0.7, when: 'working' });
  d.box(S.hull, 0, -0.35, 0, 5.2, 0.8, 0.16, { b: 0.05, bb: 0.05 });
  d.mir(() => d.box(S.team, 1.3, -0.24, 0.06, 2.1, 0.54, 0.1, { b: 0.03 }));
}
function varnHangar(k, two) {
  const b = k.part('base'); slab(b, V, 16); const H = two ? 7.6 : 5.2;
  // a block of mountain, sloped on three sides, with one long slot cut in the face
  b.across(V.stoneDark, [[-7.2, Y], [4.0, Y], [4.0, Y + H * 0.24], [3.2, Y + H * 0.24], [3.2, Y + H * 0.66], [2.6, Y + H], [-5.0, Y + H],
    [-6.6, Y + H * 0.5]], 0, 14.0, { b: 0.35, widthAt: (z, y) => 1 - (y - Y) / H * 0.16 });
  b.box(V.bore, 0, Y + H * 0.2, 3.0, 10.4, H * 0.44, 0.7, { b: 0 });
  b.sign(V.heat, 0, Y + H * 0.32, 3.36, 9.4, H * 0.12);
  for (let i = -4; i <= 4; i++) b.box(V.dark, i * 1.15, Y + H * 0.2, 3.36, 0.2, H * 0.42, 0.1, { b: 0 });
  b.box(V.plate, 0, Y + H * 0.62, 3.2, 12.2, H * 0.16, 1.3, { c: 0.2, b: 0.16, bb: 0.1 });
  b.box(V.team, 0, Y + H * 0.78, 3.0, 10.6, H * 0.1, 0.9, { b: 0.1 });
  b.studs(V.trim, [-5.4, Y + H * 0.7, 3.9], [5.4, Y + H * 0.7, 3.9], 8, 0.3, 0.2);
  b.mir(() => {
    b.across(V.plate, [[2.6, Y], [6.4, Y], [6.4, Y + 1.0], [4.4, Y + H * 0.6], [2.6, Y + H * 0.8]], 6.0, 1.2, { b: 0.16 });
    buttress(b, V, 6.4, Y, -1.0, 0.9, H * 0.66, 1.3);
    buttress(b, V, 6.4, Y, -4.4, 0.9, H * 0.66, 1.3);
  });
  // launch rail on the roof, a runway of slabs
  for (let i = 0; i < 4; i++) b.box(i % 2 ? V.team : V.plate, two ? -2.6 : 0, Y + H, -4.0 + i * 1.7, two ? 5.0 : 7.0, 0.3, 1.5, { c: 0.2, b: 0.1 });
  pad(b, V, 0, 5.4, 1.9, Y);
  b.mir(() => { if (!two) b.box(V.dark, 4.3, Y + H, -1.4, 0.4, 0.5, 6.4, { b: 0.08 }); });
  if (!two) { chimney(b, V, 4.9, Y + H - 0.4, -4.2, 1.4, 3.2); steps(b, V, -4.8, Y + H - 0.1, -3.9,
    [[2.2, 1.6, 2.4], [2.6, 0.5, 2.8, 0, V.team], [1.2, 0.5, 1.2, 0, V.dark]], { c: 0.3, b: 0.12 }); b.sign(V.glass, -4.8, Y + H + 0.95, -2.66, 1.5,
    0.4); } else {
    steps(b, V, 3.6, Y + H - 0.1, -2.4, [[4.6, 1.6, 5.6], [3.6, 1.3, 4.2, 0, V.plate], [4.0, 0.5, 4.6, 0, V.team], [1.6, 0.6, 1.8, 0, V.dark]],
      { c: 0.6, b: 0.16 });
    b.sign(V.glass, 3.6, Y + H + 2.2, -0.16, 2.4, 0.5, { rx: 0 });
    chimney(b, V, -5.0, Y + H - 0.4, -4.4, 1.5, 4.6);
    chimney(b, V, -3.0, Y + H - 0.4, -5.0, 1.2, 3.6);
  }
  const d = door(k, b, [0, Y + H * 0.5, 3.62]);
  d.box(V.hull, 0, -H * 0.1, 0, 10.2, H * 0.2, 0.28, { b: 0.06, bb: 0.06 });
  for (let i = -2; i <= 2; i++) d.box(V.team, i * 2.0, -H * 0.06, 0.1, 1.5, H * 0.12, 0.16, { b: 0.04 });
  const r = k.part('beacon', b, two ? [3.6, Y + H + 3.9, -2.4] : [-4.8, Y + H + 2.5, -3.9], { type: 'spin', axis: 'y', speed: 1.4, when: 'always' });
  r.box(V.dark, 0, 0, 0, 0.3, 0.5, 0.3, { b: 0 });
  r.box(V.trim, 0, 0.4, 0, 1.7, 0.4, 0.3, { b: 0.06 });
  r.box(V.heat, 0, 0.78, 0, 0.3, 0.2, 0.3, { b: 0.04 });
}
function tideDeck(k, two) {
  const b = k.part('base'); slab(b, T, 16); const D = two ? 6.0 : 4.4;
  // a carrier's flight deck on a hull too short for it, bow over the water that is no longer there
  const at = (w, y, z0, z1) => shipPlan(w, z0, z1, { stern: 0.86, shoulder: 0.62 }).map(([x, z]) => [x, y, z]);
  b.loft(T.hull, [at(6.0, Y, -6.6, 4.4), at(8.6, Y + D * 0.6, -7.0, 6.2), at(11.4, D, -7.3, 7.4), at(11.4, D + 0.45, -7.3, 7.6),
    at(11.0, D + 0.6, -7.1, 7.3)], { mats: [undefined, undefined, T.team, undefined], edges: [0, 0, 0, 1], capB: T.dark });
  b.flat(T.plate, [[-1.9, -6.6], [1.9, -6.6], [1.9, 5.6], [-1.9, 5.6]], D + 0.63);
  for (let i = 0; i < 6; i++) b.mark(PAINT, 0, D + 0.66, -5.8 + i * 2.0, 0.3, 1.1);
  b.mir(() => {
    b.mark(T.team, 2.15, D + 0.65, -0.6, 0.3, 11.6);
    b.flat(T.team, [[4.55, -6.7], [5.0, -6.7], [5.4, -4.6], [5.4, -1.0], [4.5, 2.0], [2.4, 5.6], [2.4, 4.6], [3.95, 1.8], [4.85, -1.2],
      [4.85, -4.6]], D + 0.64);
  });
  b.mark(T.team, 0, D + 0.655, -6.2, 3.6, 0.5);
  b.mir(() => {
    for (const z of [-5.0, -2.0, 1.0]) b.box(T.plate, 4.0, Y, z, 0.7, D * 0.86, 0.9, { b: 0.1, tx: 0.7, sx: 0.5 });
    for (const z of [-3.4, -0.4]) b.sign(WORK_BLUE, 3.72, Y + D * 0.42, z, 1.2, 0.5, { ry: PI / 2 });
  });
  // island
  b.in(-4.2, D + 0.6, -1.4, () => {
    bridge(b, T, 0, 0, 0, 1.9, 1.5, 3.4);
    bridge(b, T, 0, 1.64, 0.3, 1.5, two ? 1.7 : 1.1, 2.0);
    const y = two ? 3.5 : 2.85;
    mast(b, T, 0, y, -0.2, two ? 2.6 : 1.2, { r: 0.1, yards: [[0.6, 1.5]] });
    b.lathe(T.team, 0, 1.5, -1.1, [[0.45, 0], [0.4, 1.3], [0.28, 1.3], [0.26, 1.1]], { n: 9, capB: T.bore });
  });
  if (two) {
    b.in(4.2, D + 0.6, -4.8, () => { b.box(T.plate, 0, 0, 0, 1.8, 0.8, 2.6, { b: 0.1 }); domeOn(b, T, 0, 0.8, 0.3, 0.8); });
    b.across(T.team, [[6.4, D + 0.6], [7.5, D + 0.7], [7.0, D + 1.4], [6.2, D + 1.2]], 0, 2.4, { b: 0.08 });
    b.mir(() => b.across(T.trim, [[-6.9, Y], [-5.6, Y], [-5.6, D], [-7.1, D]], 4.6, 0.6, { b: 0.1 }));
  }
  rail(b, T, [[5.3, D + 0.6, -6.0], [5.4, D + 0.6, -3.0], [5.4, D + 0.6, 0.0], [5.1, D + 0.6, 2.4]], 0.55, 0.05);
  const l = k.part('lift', b, [3.6, D + 0.7, 0.8], { type: 'bob', amp: 0.2, speed: 0.6, when: 'working' });
  l.box(T.trim, 0, -1.2, 0, 2.2, 1.28, 2.8, { b: 0.08 });
  l.mark(T.team, 0, 0.1, 0, 1.7, 0.4);
  l.mark(T.team, 0, 0.1, 0.8, 1.7, 0.4);
  l.mark(T.team, 0, 0.1, -0.8, 1.7, 0.4);
  const r = k.part('radar', b, [-4.2, D + 0.6 + (two ? 5.4 : 3.6), -1.6], { type: 'spin', axis: 'y', speed: 1.7, when: 'always' });
  r.dish(T.trim, 0, 0.3, 0.05, two ? 1.0 : 0.7, 0.35, { n: 12, inner: T.team });
  r.box(T.dark, 0, 0, -0.1, 0.24, 0.4, 0.3, { b: 0 });
}

// ------------------------------------------------------------------ radar towers, 14 units tall
function solRadar(k) {
  const b = k.part('base'); slab(b, S, 8); const top = 10.6;
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    b.box(S.dark, x * 1.75, Y, z * 1.75, 0.8, 0.4, 0.8, { b: 0.08 });
    b.tube(S.trim, [[x * 1.75, Y, z * 1.75], [x * 0.5, top, z * 0.5]], [0.17, 0.12], { n: 4, crease: 0, phase: PI / 4 });
  }
  for (let i = 0; i < 5; i++) {
    const t0 = i / 5, t1 = (i + 1) / 5, a0 = 1.75 - 1.25 * t0, a1 = 1.75 - 1.25 * t1, y0 = Y + (top - Y) * t0, y1 = Y + (top - Y) * t1;
    b.spin(4, q => {
      b.bar(S.steel, [-a1, y1, a1], [a1, y1, a1], 0.07);
      b.bar(S.steel, (q + i) % 2 ? [-a0, y0, a0] : [a0, y0, a0], (q + i) % 2 ? [a1, y1, a1] : [-a1, y1, a1], 0.05);
    });
  }
  b.box(S.team, 0, top, 0, 1.7, 0.5, 1.7, { c: 0.3, b: 0.1 });
  b.box(S.team, 0, 5.2, 0, 2.5, 0.3, 2.5, { c: 0.3, b: 0.06 });
  hood(b, S, S.team, 2.1, Y, -2.9, -0.7, 1.7, 1.5, { r: 0.55 });
  solarPlate(b, S, -2.2, 1.7, -1.5, 1.7, 2.4, { rz: 0.4, nx: 2, nz: 3 });
  b.bar(S.steel, [-2.2, Y, -1.5], [-2.2, 1.6, -1.5], 0.1);
  const d = k.part('dish', b, [0, top + 0.5, 0], { type: 'spin', axis: 'y', speed: 0.9, when: 'always' });
  d.cyl(S.dark, 0, -0.05, 0, 0.42, 0.7, { n: 9 });
  d.in(0, 1.35, 0.1, { rx: -0.22 }, () => {
    d.dish(S.team, 0, 0, 0, 1.95, 0.75, { n: 18, inner: S.trim, m: 2, t: 0.12 });
    for (const a of [0.5, 2.6, 4.7]) d.bar(S.steel, [Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0.45], [0, 0, 1.6], 0.05);
    d.cyl(S.lamp, 0, 0, 1.5, 0.18, 0.3, { n: 7, axis: 'z' });
    d.cyl(S.dark, 0, 0, -0.7, 0.5, 0.7, { n: 9, axis: 'z' });
  });
  d.box(S.hull, 0, 0.5, -0.9, 0.7, 0.7, 0.6, { b: 0.08 });
}
function varnRadar(k) {
  const b = k.part('base'); slab(b, V, 8);
  steps(b, V, 0, Y, 0, [[5.6, 1.1, 5.6, 0, V.stoneDark], [4.2, 1.0, 4.2, 0, V.hull]], { c: 0.9, b: 0.18 });
  b.box(V.plate, 0, 2.5, 0, 2.9, 6.2, 2.9, { c: 0.6, tx: 0.72, tz: 0.72, b: 0.12 });
  b.spin(4, () => {
    b.across(V.hull, [[0.9, 2.5], [2.6, 2.5], [2.5, 3.2], [1.3, 7.0], [0.9, 7.0]], 0, 0.6, { b: 0.1 });
    b.sign(V.heat, 0, 7.6, 1.135, 0.5, 0.7, { rx: -0.06 });
  });
  b.box(V.team, 0, 8.6, 0, 2.9, 0.7, 2.9, { c: 0.6, b: 0.16, bb: 0.1 });
  b.box(V.team, 0, 4.6, 0, 2.74, 0.5, 2.74, { c: 0.6, b: 0.05 });
  b.studs(V.trim, [-1.1, 9.28, 1.1], [1.1, 9.28, 1.1], 3, 0.22, 0.12);
  chimney(b, V, 2.5, Y, -2.5, 0.8, 3.0);
  // an ear trumpet the size of a house, turning slowly
  const d = k.part('horn', b, [0, 9.3, 0], { type: 'spin', axis: 'y', speed: 0.5, when: 'always' });
  d.box(V.dark, 0, 0, 0, 1.6, 0.6, 1.6, { c: 0.4 });
  d.mir(() => d.box(V.hull, 0.62, 0.5, -0.1, 0.3, 1.9, 0.9, { b: 0.08 }));
  d.in(0, 2.4, 0, { rx: -0.16 }, () => {
    const r = (w, h, z) => cutRect(w, h, w * 0.18).map(([x, y]) => [x, y, z]);
    d.loft(V.plate, [r(0.8, 0.8, -1.7), r(1.0, 1.0, -0.6), r(1.8, 1.7, 0.6), r(3.7, 3.2, 1.9), r(3.9, 3.4, 2.1), r(3.4, 2.9, 2.1),
      r(1.4, 1.3, 0.6)], { edges: [0, 0, 0, 0.6, 1, -0.6], capB: V.heat, mats: [undefined, undefined, undefined, V.team, V.team, V.dark] });
    d.box(V.hull, 0, -0.5, -1.9, 1.3, 1.0, 0.9, { b: 0.1, bb: 0.1 });
  });
}
function tideRadar(k) {
  const b = k.part('base'); slab(b, T, 8);
  b.lathe(T.hull, 0, Y, 0, [[2.5, 0], [2.4, 0.9], [2.0, 1.2]], { n: 16, crease: 0.4 });
  // lighthouse: white tower, two bands of the League's blue
  const r = y => 1.7 - (y - 1.6) * 0.092, tier = (m, y0, y1, g = 0) => b.lathe(m, 0, y0, 0, [[r(y0) + g, 0], [r(y1) + g, y1 - y0]],
    { n: 16, capA: false, capB: false });
  tier(T.trim, 1.6, 3.6);
  tier(T.team, 3.6, 5.2, 0.02);
  tier(T.trim, 5.2, 7.2);
  tier(T.team, 7.2, 8.6, 0.02);
  tier(T.trim, 8.6, 9.6);
  for (let i = 0; i < 4; i++) b.in(0, 2.8 + i * 1.7, 0, { ry: i * 1.4 },
    () => b.box(T.glass, 0, 0, r(2.8 + i * 1.7) - 0.06, 0.34, 0.6, 0.14, { b: 0 }));
  b.box(T.team, 0, 1.4, 1.75, 0.9, 1.3, 0.5, { b: 0.1 });
  b.cyl(T.plate, 0, 9.5, 0, 1.75, 0.34, { n: 16, b: 0.1, bb: 0.1 });
  rail(b, T, [...circle(1.6, 9), circle(1.6, 9)[0]].map(([x, z]) => [x, 9.84, z]), 0.5, 0.04);
  b.cyl(T.lamp, 0, 9.84, 0, 0.72, 1.5, { n: 12, b: 0 });
  b.spin(6, () => b.box(T.dark, 0, 9.84, 0.78, 0.1, 1.5, 0.1, { b: 0 }));
  b.lathe(T.team, 0, 11.3, 0, [[1.2, 0], [1.0, 0.3], [0.42, 0.95], [0.3, 1.1]], { n: 14 });
  bridge(b, T, -2.5, Y, -2.2, 1.6, 1.3, 1.8); domeOn(b, T, 2.6, Y, -2.5, 0.55);
  const d = k.part('dish', b, [0, 12.35, 0], { type: 'spin', axis: 'y', speed: 1.3, when: 'always' });
  d.cyl(T.dark, 0, 0, 0, 0.2, 0.7, { n: 7, b: 0 });
  d.across(T.trim, [[-0.34, 0.15], [0.1, 0.3], [0.28, 0.8], [0.1, 1.35], [-0.3, 1.6], [0.02, 1.2], [0.12, 0.8], [0.0, 0.42]], 0, 3.4,
    { b: 0.04, widthAt: (z, y) => 1 - Math.abs(y - 0.85) * 0.3 });
  d.bar(T.team, [0, 0.4, 0], [0, 0.75, 1.1], 0.07);
  d.cyl(T.heat, 0, 0.75, 1.0, 0.14, 0.24, { n: 7, axis: 'z' });
  d.box(T.team, 0, 0.5, -0.5, 0.5, 0.5, 0.5, { b: 0.08 });
  const l = k.part('beam', b, [0, 10.55, 0], { type: 'spin', axis: 'y', speed: 1.3, when: 'always' });
  l.mir(() => l.lathe(T.lamp, 0.72, 0, 0, [[0.16, 0], [0.34, 0.5]], { n: 8, axis: 'x' }));
}

// ------------------------------------------------------------------ Quill Point Relay: the objective, 26 units tall
function relay(k) {
  const b = k.part('base'); slab(b, T, 16);
  b.up(T.hull, cutRect(11.4, 11.4, 3.0), Y, 1.4, { b: 0.24, grow: 0.96 }); b.up(T.deck, cutRect(10.2, 10.2, 2.7), 1.86, 0.12, { b: 0.04 });
  // keepers' house wrapped round the foot of the tower, lamps on
  bridge(b, T, 0, 1.95, 3.0, 6.2, 2.2, 3.0);
  bridge(b, T, 3.6, 1.95, -1.2, 2.8, 1.8, 4.6);
  bridge(b, T, -3.6, 1.95, -1.2, 2.8, 1.8, 4.6);
  b.box(T.team, 0, 1.95, 4.65, 1.4, 1.5, 0.4, { b: 0.1 });
  b.lathe(T.trim, 0, 1.9, 0, [[2.6, 0], [2.0, 2.6], [1.55, 7.0], [1.3, 11.0]], { n: 16 });
  for (const [y, h] of [[5.6, 1.1], [8.6, 0.9], [11.2, 0.7]]) {
    const r = 2.18 - (y - 5) * 0.105;
    b.lathe(T.team, 0, y, 0, [[r + 0.05, 0], [r - h * 0.1 + 0.05, h]], { n: 16, capA: false, capB: false });
  }
  for (let i = 0; i < 5; i++) b.in(0, 4.4 + i * 1.8, 0, { ry: i * 1.3 + 0.4 }, () => b.box(T.glass, 0, 0, 1.96 - i * 0.16, 0.4, 0.8, 0.3, { b: 0 }));
  // gallery, listening room, upper lattice
  b.cyl(T.plate, 0, 12.8, 0, 2.5, 0.5, { n: 16, b: 0.12, bb: 0.2 });
  b.cyl(T.trim, 0, 13.3, 0, 1.7, 1.9, { n: 14, b: 0.1 });
  b.cyl(T.glass, 0, 13.8, 0, 1.74, 0.7, { n: 14, b: 0 });
  b.lathe(T.team, 0, 15.2, 0, [[2.1, 0], [1.7, 0.4], [0.9, 0.9]], { n: 14 });
  rail(b, T, [...circle(2.3, 10), circle(2.3, 10)[0]].map(([x, z]) => [x, 13.3, z]), 0.6, 0.05);
  b.spin(3, () => b.tube(T.trim, [[0, 16.0, 0.8], [0, 21.4, 0.3]], [0.13, 0.09], { n: 5 }));
  for (let i = 1; i < 5; i++) b.cyl(T.plate, 0, 16 + i * 1.1, 0, 0.86 - i * 0.1, 0.1, { n: 9, b: 0 });
  mast(b, T, 0, 21.2, 0, 4.4, { r: 0.12, yards: [[0.3, 2.6], [0.55, 1.8], [0.78, 1.0]] });
  b.ball(T.lamp, 0, 25.72, 0, 0.26, { n: 8, m: 5 });
  // guy wires to four corner masts
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    b.cyl(T.plate, x * 6.2, Y, z * 5.2, 0.55, 0.6, { n: 9 });
    b.tube(T.trim, [[x * 6.2, Y, z * 5.2], [x * 6.4, 5.4, z * 5.4]], [0.16, 0.1], { n: 6 });
    b.ball(T.team, x * 6.4, 5.5, z * 5.4, 0.34, { n: 8, m: 5 });
    b.bar(T.dark, [x * 6.4, 5.4, z * 5.4], [x * 0.3, 20.8, z * 0.3], 0.035);
  }
  b.mir(() => domeOn(b, T, 4.9, 3.85, -4.4, 0.95));
  const r = k.part('array', b, [0, 16.6, 0], { type: 'spin', axis: 'y', speed: 0.55, when: 'always' });
  r.cyl(T.dark, 0, -0.2, 0, 1.0, 0.5, { n: 12 });
  r.spin(3, () => {
    r.bar(T.trim, [0, 0.1, 0.8], [0, 0.6, 2.3], 0.14);
    r.in(0, 1.0, 2.5, { rx: -0.2 }, () => {
      r.dish(T.team, 0, 0, 0, 1.75, 0.65, { n: 16, inner: T.trim, m: 2, t: 0.12 });
      r.bar(T.steel, [0, -1.3, 0.35], [0, 0, 1.4], 0.05);
      r.bar(T.steel, [0, 1.3, 0.35], [0, 0, 1.4], 0.05);
      r.cyl(T.heat, 0, 0, 1.3, 0.15, 0.3, { n: 7, axis: 'z' });
    });
  });
  const u = k.part('sweep', b, [0, 20.6, 0], { type: 'spin', axis: 'y', speed: -1.1, when: 'always' });
  u.box(T.trim, 0, 0, 0, 4.4, 0.5, 0.24, { b: 0.06 });
  u.box(T.team, 0, 0.5, 0, 1.1, 0.24, 0.5, { b: 0.05 });
}

export const WORKS = {
  landfac1: { solmark: k => solField(k, false), varn: k => varnForge(k, false), tidewright: k => tideDock(k, false) },
  landfac2: { solmark: k => solField(k, true), varn: k => varnForge(k, true), tidewright: k => tideDock(k, true) },
  airfac1: { solmark: k => solShed(k, false), varn: k => varnHangar(k, false), tidewright: k => tideDeck(k, false) },
  airfac2: { solmark: k => solShed(k, true), varn: k => varnHangar(k, true), tidewright: k => tideDeck(k, true) },
  radar: { solmark: solRadar, varn: varnRadar, tidewright: tideRadar },
  relay,
};
