// Aircraft. Origin is the ground under the machine when landed; the belly or skids touch y = 0.
import { SOLMARK as S, VARN as V, TIDE as T, PI, grate, chimney, cutRect, shipPlan } from './style.js';

// Flat wing from a plan outline of the port side ([x, z], root first). Mirrored. dihedral lifts the tip.
function wing(s, m, plan, y, t, { dihedral = 0, b = 0.03, root = 0 } = {}) {
  s.mir(() => s.in(root, y, 0, { rz: dihedral }, () => s.up(m, plan.map(([x, z]) => [x - root, z]), -t / 2, t, { b, bb: b })));
}
// A strip along the wing, for paint bands and flaps.
function band(s, m, plan, y, { dihedral = 0, root = 0 } = {}) {
  s.mir(() => s.in(root, y, 0, { rz: dihedral }, () => s.flat(m, plan.map(([x, z]) => [x - root, z]), 0)));
}
// Rotor inside a duct: fan part spins, the ring stays on the body.
function fan(k, body, at, r, S0, { axis = 'y', speed = 17, blades = 5, hub = S0.dark } = {}) {
  const f = k.part('fan', body, at, { type: 'spin', axis, speed, when: 'always' });
  const lay = axis === 'z' ? { rx: PI / 2 } : {};
  f.in(0, 0, 0, lay, () => {
    f.cyl(hub, 0, -0.06, 0, r * 0.2, 0.14, { n: 7, b: 0.02 });
    f.spin(blades, () => f.in(0, 0.01, 0, { rz: 0 },
      () => f.in(0, 0, r * 0.52, { rz: 0.42 }, () => f.box(S0.trim, 0, -0.015, 0, r * 0.2, 0.03, r * 0.82, { b: 0, tx: 1 }))));
  });
  return f;
}
function duct(s, m, inner, x, y, z, r, h, { n = 14, square = false } = {}) {
  const prof = [[r * 0.98, 0], [r * 1.18, h * 0.3], [r * 1.18, h * 0.8], [r * 1.08, h], [r, h * 0.86], [r * 0.96, 0.02]];
  s.lathe(m, x, y, z, prof, { n: square ? 4 : n, phase: square ? PI / 4 : 0, crease: square ? 0 : 0.62, capA: inner, capB: inner,
    edges: [0, 0, 1, 0, -0.4] });
}

// ------------------------------------------------------------------ air scout
function solLark(k) {
  const b = k.part('body');
  // a crop duster with a radar pod slung under it
  b.lathe(S.hull, 0, 0.52, 0, [[0.03, -1.7], [0.13, -1.45], [0.3, -0.2], [0.34, 0.5], [0.3, 1.1], [0.2, 1.32]], { n: 9, axis: 'z' });
  b.across(S.team, [[0.95, 0.72], [0.2, 0.86], [-1.2, 0.68], [-1.5, 0.6], [0.95, 0.55]], 0, 0.36, { b: 0.04 });
  b.across(S.glass, [[0.72, 0.76], [0.42, 1.02], [-0.1, 1.0], [-0.35, 0.78]], 0, 0.34, { b: 0.05 });
  wing(b, S.team, [[0, 0.72], [1.95, 0.5], [2.08, 0.3], [2.05, -0.05], [0, -0.12]], 0.88, 0.07, { dihedral: 0.05 });
  band(b, S.solar, [[0.4, 0.52], [1.7, 0.4], [1.7, 0.1], [0.4, 0.05]], 0.93, { dihedral: 0.05 });
  band(b, S.solarLine, [[1.02, 0.46], [1.07, 0.46], [1.07, 0.06], [1.02, 0.06]], 0.94, { dihedral: 0.05 });
  wing(b, S.team, [[0, -1.28], [0.72, -1.4], [0.72, -1.62], [0, -1.68]], 0.62, 0.05);
  b.across(S.team, [[-1.2, 0.6], [-1.5, 1.12], [-1.74, 1.12], [-1.68, 0.56]], 0, 0.06, { b: 0.02 });
  b.mir(() => {
    b.bar(S.steel, [0.12, 0.4, 0.4], [0.5, 0.12, 0.5], 0.03);
    b.cyl(S.rubber, 0.46, 0.13, 0.5, 0.13, 0.1, { n: 8, axis: 'x', b: 0.02 });
  });
  b.ball(S.trim, 0, 0.2, -0.2, 0.22, { n: 9, m: 5, sy: 0.8 });
  const f = k.part('prop', b, [0, 0.52, 1.36], { type: 'spin', axis: 'z', speed: 19, when: 'always' });
  f.lathe(S.dark, 0, 0, -0.04, [[0.12, 0], [0.1, 0.12], [0, 0.24]], { n: 8, axis: 'z' });
  for (const a of [0, PI]) f.in(0, 0, 0, { rz: a }, () => f.box(S.trim, 0, 0.08, 0.04, 0.11, 0.48, 0.03, { b: 0, tx: 0.6 }));
}
function varnGnat(k) {
  const b = k.part('body');
  b.up(V.hull, [[0.42, -0.9], [0.5, 0.5], [0.26, 1.12], [-0.26, 1.12], [-0.5, 0.5], [-0.42, -0.9]], 0.16, 0.52, { b: 0.08, bb: 0.08 });
  b.box(V.team, 0, 0.66, -0.12, 0.66, 0.14, 1.0, { c: 0.12, b: 0.05 }); b.sign(V.glass, 0, 0.6, 1.0, 0.36, 0.1, { rx: -0.8 });
  // two square burners on stub wings
  b.mir(() => {
    b.box(V.plate, 0.78, 0.34, 0.08, 0.7, 0.14, 0.62, { b: 0.04 });
    b.box(V.team, 1.32, 0.14, 0, 0.56, 0.52, 1.36, { b: 0.08, bb: 0.06 });
    b.sign(V.dark, 1.32, 0.4, 0.69, 0.4, 0.32);
    b.in(1.32, 0.4, -0.69, { ry: PI }, () => b.sign(V.heat, 0, 0, 0, 0.36, 0.28));
    b.box(V.dark, 1.32, 0.64, -0.3, 0.3, 0.1, 0.4, { b: 0.02 });
  });
  b.mir(() => b.across(V.plate, [[-0.7, 0.5], [-0.95, 1.05], [-1.3, 1.05], [-1.2, 0.45]], 0.36, 0.1, { b: 0.02 }));
  b.box(V.plate, 0, 0.2, -1.02, 0.7, 0.3, 0.4, { b: 0.05 });
  b.mir(() => {
    b.studs(V.trim, [1.1, 0.66, 0.5], [1.54, 0.66, 0.5], 3, 0.09, 0.05);
    b.box(V.hull, 1.32, 0.02, 0.05, 0.16, 0.14, 0.9, { b: 0.03 });
    b.box(V.trim, 1.62, 0.3, 0, 0.06, 0.16, 1.0, { b: 0.02 });
    b.box(V.dark, 0.3, 0.3, 0.98, 0.1, 0.1, 0.3, { b: 0 });
  });
  const r = k.part('radar', b, [0, 0.78, 0.1], { type: 'spin', axis: 'y', speed: 2, when: 'always' });
  r.box(V.dark, 0, 0, 0, 0.14, 0.16, 0.14, { b: 0 });
  r.box(V.trim, 0, 0.14, 0, 0.62, 0.14, 0.14, { b: 0.03 });
}
function tideGull(k) {
  const b = k.part('body');
  b.lathe(T.trim, 0, 0.4, 0, [[0.02, -1.6], [0.12, -1.2], [0.26, -0.2], [0.27, 0.4], [0.16, 1.1], [0, 1.6]], { n: 9, axis: 'z' });
  b.across(T.glass, [[1.0, 0.5], [0.6, 0.72], [0.2, 0.7], [0.05, 0.56]], 0, 0.22, { b: 0.04 });
  // the crooked wing: up from the body, then down to the tip
  b.mir(() => {
    b.in(0.12, 0.46, 0, { rz: 0.42 }, () => b.up(T.trim, [[0, 0.42], [0.84, 0.36], [0.84, -0.3], [0, -0.3]], -0.05, 0.1, { b: 0.03, bb: 0.03 }));
    b.in(0.88, 0.8, 0, { rz: -0.2 }, () => {
      b.up(T.team, [[0, 0.36], [0.5, 0.2], [1.3, -0.42], [1.34, -0.62], [0.6, -0.36], [0, -0.3]], -0.05, 0.1, { b: 0.03, bb: 0.03 });
    });
    b.across(T.team, [[-1.0, 0.44], [-1.4, 0.86], [-1.66, 0.86], [-1.5, 0.4]], 0.24, 0.05, { b: 0.01 });
    b.in(0.05, 0.42, 0, { rz: 0.3 }, () => b.up(T.team, [[0, -1.05], [0.5, -1.36], [0.5, -1.56], [0, -1.5]], -0.03, 0.06, { b: 0.02 }));
  });
  b.cyl(T.heat, 0, 0.4, -1.58, 0.05, -0.12, { n: 6, axis: 'z', b: 0 }); b.box(T.dark, 0, 0.02, 0.1, 0.12, 0.16, 0.9, { b: 0.03, bb: 0.03 });
  const r = k.part('radar', b, [0, 0.66, -0.3], { type: 'spin', axis: 'y', speed: 2.4, when: 'always' });
  r.lathe(T.team, 0, 0, 0, [[0.1, 0], [0.42, 0.1], [0.42, 0.14], [0.1, 0.22]], { n: 12 });
  r.flat(T.trim, [[-0.05, -0.05], [0.05, -0.05], [0.14, 0.36], [-0.14, 0.36]], 0.235);
}

// ------------------------------------------------------------------ interceptor
function solKestrel(k) {
  const b = k.part('body');
  b.lathe(S.hull, 0, 0.5, 0, [[0.2, -1.5], [0.3, -1.1], [0.33, 0.2], [0.24, 1.1], [0.1, 1.7], [0, 1.82]], { n: 9, axis: 'z' });
  b.across(S.team, [[1.2, 0.62], [0.3, 0.84], [-1.3, 0.8], [-1.45, 0.6]], 0, 0.36, { b: 0.05 });
  b.across(S.glass, [[0.95, 0.68], [0.6, 0.94], [0.1, 0.95], [-0.15, 0.8]], 0, 0.28, { b: 0.05 });
  // sickle wings, hooked forward at the tip
  wing(b, S.team, [[0.1, 0.55], [0.9, 0.28], [1.5, 0.5], [2.05, 1.1], [2.02, 0.4], [1.6, -0.3], [0.9, -0.62], [0.1, -0.55]], 0.52, 0.09,
    { dihedral: 0.06 });
  band(b, S.trim, [[0.4, 0.38], [0.9, 0.22], [1.02, 0.24], [1.02, -0.52], [0.4, -0.5]], 0.575, { dihedral: 0.06 });
  b.mir(() => {
    b.cyl(S.steel, 0.62, 0.42, 0.2, 0.06, 1.0, { n: 6, axis: 'z', b: 0 });
    b.across(S.team, [[-0.95, 0.6], [-1.4, 1.14], [-1.78, 1.14], [-1.6, 0.52]], 0.4, 0.07, { b: 0.02 });
    b.box(S.dark, 0.36, 0.3, 0.5, 0.2, 0.3, 0.8, { b: 0.05, bb: 0.05 });
    b.bar(S.steel, [0.3, 0.3, -0.3], [0.45, 0.02, -0.35], 0.04);
  });
  b.cyl(S.dark, 0, 0.5, -1.45, 0.24, -0.2, { n: 9, axis: 'z', b: 0, top: S.heat }); b.bar(S.steel, [0, 0.3, 0.9], [0, 0.02, 0.95], 0.04);
  for (const x of [0.62, -0.62]) k.muzzle(0, b, x, 0.42, 1.25);
}
function varnShrike(k) {
  const b = k.part('body');
  // an arrowhead of slab, intakes like letterboxes
  b.up(V.plate, [[0.5, -1.35], [0.62, 0.1], [0.12, 1.75], [-0.12, 1.75], [-0.62, 0.1], [-0.5, -1.35]], 0.24, 0.46,
    { b: 0.1, bb: 0.12, grow: [0.82, 0.9], sz: -0.05 });
  b.box(V.glass, 0, 0.68, 0.5, 0.26, 0.12, 0.44, { b: 0.04, tz: 0.7 });
  b.mir(() => {
    b.box(V.hull, 0.74, 0.18, -0.25, 0.46, 0.52, 1.7, { b: 0.07, bb: 0.06 });
    b.sign(V.bore, 0.74, 0.44, 0.61, 0.34, 0.36);
    b.in(0.74, 0.44, -1.11, { ry: PI }, () => b.sign(V.heat, 0, 0, 0, 0.32, 0.32));
    b.across(V.team, [[-0.4, 0.68], [-0.9, 1.18], [-1.4, 1.18], [-1.25, 0.64]], 0.74, 0.12, { b: 0.03 });
    b.box(V.dark, 0.3, 0.3, 1.0, 0.14, 0.14, 0.75, { b: 0.02 });
  });
  wing(b, V.team, [[0.9, 0.5], [1.85, -0.5], [1.85, -1.0], [0.9, -0.95]], 0.46, 0.14, { b: 0.05 });
  b.box(V.team, 0, 0.69, -0.5, 0.52, 0.1, 1.1, { b: 0.04, tz: 0.9 });
  b.mir(() => {
    b.studs(V.trim, [0.74, 0.7, 0.4], [0.74, 0.7, -0.3], 3, 0.1, 0.05);
    b.box(V.trim, 1.35, 0.44, -0.86, 0.8, 0.1, 0.16, { b: 0.02 });
    b.box(V.hull, 0.36, 0.62, -0.9, 0.12, 0.16, 0.8, { b: 0.03 });
    b.box(V.dark, 1.72, 0.36, -0.7, 0.12, 0.14, 1.0, { b: 0.03 });
  });
  b.box(V.dark, 0, 0.02, -0.2, 0.7, 0.24, 1.2, { b: 0.05 });
  for (const x of [0.3, -0.3]) k.muzzle(0, b, x, 0.37, 1.4);
}
function tidePetrel(k) {
  const b = k.part('body');
  b.lathe(T.trim, 0, 0.46, 0, [[0.12, -1.55], [0.22, -1.0], [0.24, 0.0], [0.17, 0.9], [0.06, 1.7], [0, 2.0]], { n: 9, axis: 'z' });
  b.across(T.glass, [[1.0, 0.56], [0.55, 0.76], [0.1, 0.74], [-0.1, 0.62]], 0, 0.2, { b: 0.04 });
  wing(b, T.team, [[0.08, 0.7], [0.5, 0.2], [1.2, -0.45], [1.95, -1.5], [1.35, -1.2], [0.6, -1.0], [0.08, -1.1]], 0.48, 0.07);
  band(b, T.trim, [[0.62, -0.02], [0.78, -0.18], [0.78, -0.96], [0.62, -0.92]], 0.53);
  wing(b, T.team, [[0.05, 1.3], [0.52, 0.98], [0.52, 0.86], [0.05, 0.94]], 0.54, 0.05);
  b.across(T.team, [[-0.6, 0.62], [-1.35, 1.16], [-1.7, 1.16], [-1.5, 0.56]], 0, 0.06, { b: 0.02 });
  b.mir(() => {
    b.lathe(T.plate, 0.4, 0.36, 0, [[0.12, -1.4], [0.17, -1.0], [0.17, 0.1], [0.13, 0.3]], { n: 8, axis: 'z', capB: T.bore, capA: T.heat });
    b.cyl(T.dark, 0.72, 0.4, -0.15, 0.04, 0.8, { n: 5, axis: 'z', b: 0 });
  });
  b.box(T.dark, 0, 0.02, -0.1, 0.12, 0.26, 1.1, { b: 0.03, bb: 0.03 });
  for (const x of [0.72, -0.72]) k.muzzle(0, b, x, 0.4, 0.7);
}

// ------------------------------------------------------------------ bomber
function solSower(k) {
  const b = k.part('body');
  b.lathe(S.hull, 0, 0.72, 0, [[0.1, -2.3], [0.26, -1.6], [0.5, -0.4], [0.54, 0.7], [0.44, 1.4], [0.24, 1.75], [0, 1.85]], { n: 10, axis: 'z' });
  b.across(S.glass, [[1.62, 0.86], [1.42, 1.08], [1.0, 1.22], [0.8, 1.0]], 0, 0.56, { b: 0.06 });
  // long plank wing with a seed hopper under the middle
  wing(b, S.team, [[0, 0.95], [2.5, 0.72], [2.72, 0.5], [2.7, -0.2], [0, -0.35]], 1.18, 0.13, { dihedral: 0.03 });
  band(b, S.solar, [[1.5, 0.66], [2.4, 0.56], [2.4, 0.0], [1.5, -0.08]], 1.27, { dihedral: 0.03 });
  band(b, S.trim, [[0.5, 0.7], [0.62, 0.7], [0.62, -0.2], [0.5, -0.2]], 1.27, { dihedral: 0.03 });
  b.up(S.plate, [[0.5, -0.9], [0.62, 0.7], [-0.62, 0.7], [-0.5, -0.9]], 0.06, 0.5, { b: 0.05, bb: 0.12 });
  for (let i = 0; i < 4; i++) b.box(S.dark, 0, 0.03, -0.6 + i * 0.36, 0.8, 0.06, 0.14, { b: 0 });
  wing(b, S.team, [[0, -1.75], [1.05, -1.85], [1.05, -2.2], [0, -2.3]], 0.86, 0.07);
  b.mir(() => b.across(S.team, [[-1.8, 0.7], [-2.0, 1.36], [-2.34, 1.36], [-2.3, 0.7]], 1.02, 0.07, { b: 0.02 }));
  b.mir(() => {
    b.lathe(S.plate, 1.18, 1.12, 0, [[0.12, -0.7], [0.27, -0.2], [0.29, 0.9], [0.2, 1.12]], { n: 9, axis: 'z' });
    b.bar(S.steel, [0.45, 0.6, 0.4], [1.5, 1.12, 0.3], 0.04);
  });
  for (const x of [1.18, -1.18]) {
    const f = k.part('prop', b, [x, 1.12, 1.16], { type: 'spin', axis: 'z', speed: 17, when: 'always' });
    f.lathe(S.dark, 0, 0, -0.04, [[0.13, 0], [0.1, 0.14], [0, 0.26]], { n: 7, axis: 'z' });
    for (let i = 0; i < 3; i++) f.in(0, 0, 0, { rz: i / 3 * PI * 2 }, () => f.box(S.trim, 0, 0.08, 0.05, 0.14, 0.56, 0.03, { b: 0, tx: 0.6 }));
  }
  k.muzzle(0, b, 0, 0, -0.1);
}
function varnScree(k) {
  const b = k.part('body');
  // a slab that has been persuaded to fly
  b.up(V.hull, [[1.0, -1.9], [2.5, -1.3], [2.5, -0.1], [0.9, 1.5], [-0.9, 1.5], [-2.5, -0.1], [-2.5, -1.3], [-1.0, -1.9]], 0.5, 0.34,
    { b: 0.12, bb: 0.12 });
  b.up(V.team, [[0.95, -1.55], [2.15, -1.15], [2.15, -0.2], [0.85, 1.1], [-0.85, 1.1], [-2.15, -0.2], [-2.15, -1.15], [-0.95, -1.55]], 0.82, 0.12,
    { b: 0.06 });
  b.box(V.plate, 0, 0.88, -0.2, 1.0, 0.3, 2.3, { c: 0.2, b: 0.09 });
  b.box(V.hull, 0, 1.14, -0.4, 0.6, 0.22, 1.4, { c: 0.14, b: 0.07 });
  b.sign(V.glass, 0, 1.03, 0.9, 0.6, 0.12, { rx: -0.5 });
  b.box(V.plate, 0, 0.06, -0.15, 1.3, 0.5, 2.3, { b: 0.05, bb: 0.12 }); b.box(V.dark, 0, 0.03, -0.15, 0.8, 0.06, 1.6, { b: 0 });
  b.mir(() => {
    b.box(V.hull, 1.45, 0.93, -0.65, 0.5, 0.1, 0.9, { c: 0.1, b: 0.04 });
    for (let i = 0; i < 3; i++) b.box(V.dark, 1.45, 1.02, -0.92 + i * 0.27, 0.36, 0.04, 0.12, { b: 0 });
    chimney(b, V, 0.34, 1.12, -1.3, 0.24, 0.34);
  });
  b.mir(() => {
    for (const x of [0.72, 1.5]) {
      b.box(V.dark, x, 0.36, -1.5, 0.52, 0.52, 1.0, { b: 0.07, bb: 0.06 });
      b.in(x, 0.62, -2.01, { ry: PI }, () => b.sign(V.heat, 0, 0, 0, 0.34, 0.32));
    }
    b.across(V.plate, [[-1.0, 0.9], [-1.4, 1.5], [-2.0, 1.5], [-1.9, 0.85]], 2.2, 0.16, { b: 0.04 });
    b.sign(V.bore, 1.35, 0.68, 1.02, 0.7, 0.16, { ry: 0.78 });
    b.studs(V.trim, [1.0, 0.95, 0.75], [2.0, 0.95, -0.24], 4, 0.12, 0.05);
  });
  k.muzzle(0, b, 0, 0, -0.1);
}
function tidePelican(k) {
  const b = k.part('body');
  // a flying boat: planing hull, high wing, tip floats
  const at = (w, y, z0, z1) => shipPlan(w, z0, z1, { stern: 0.3, shoulder: 0.55 }).map(([x, z]) => [x, y, z]);
  b.loft(T.trim, [at(0.5, 0.06, -1.2, 1.4), at(1.1, 0.5, -2.1, 1.95), at(1.0, 0.86, -2.3, 1.7), at(0.5, 1.08, -2.3, 1.1)],
    { edges: [0, 0, 0.6], crease: 0.5 });
  b.loft(T.team, [at(1.1, 0.42, -2.0, 1.94), at(1.16, 0.52, -2.12, 2.02), at(1.1, 0.62, -2.2, 1.95)], { capA: false, capB: false });
  b.across(T.glass, [[1.25, 0.86], [0.8, 1.16], [0.35, 1.18], [0.2, 1.0]], 0, 0.44, { b: 0.06 });
  b.box(T.plate, 0, 1.0, -0.2, 0.5, 0.36, 0.95, { b: 0.05 });
  wing(b, T.team, [[0, 0.5], [1.1, 0.42], [2.62, -0.1], [2.72, -0.42], [1.1, -0.66], [0, -0.72]], 1.36, 0.12, { dihedral: 0.02 });
  band(b, T.trim, [[1.9, 0.12], [2.1, 0.06], [2.1, -0.46], [1.9, -0.5]], 1.44, { dihedral: 0.02 });
  b.mir(() => {
    b.lathe(T.plate, 1.0, 1.42, 0, [[0.14, -0.9], [0.25, -0.4], [0.27, 0.5], [0.21, 0.72]], { n: 9, axis: 'z', capB: T.bore, capA: T.heat });
    b.cyl(T.dark, 1.0, 1.42, 0.7, 0.24, 0.05, { n: 9, axis: 'z', b: 0, top: T.bore });
    b.bar(T.steel, [2.35, 1.3, -0.2], [2.35, 0.6, -0.2], 0.04);
    b.lathe(T.trim, 2.35, 0.48, -0.2, [[0, -0.7], [0.15, -0.2], [0.13, 0.4], [0, 0.8]], { n: 7, axis: 'z' });
    b.bar(T.steel, [0.5, 0.75, -0.1], [1.4, 1.3, -0.1], 0.04);
  });
  b.across(T.team, [[-1.55, 1.0], [-1.95, 1.74], [-2.36, 1.74], [-2.3, 0.95]], 0, 0.1, { b: 0.03 });
  wing(b, T.team, [[0, -1.9], [0.95, -2.1], [0.95, -2.36], [0, -2.36]], 1.72, 0.07);
  k.muzzle(0, b, 0, 0, -0.1);
}

// ------------------------------------------------------------------ gunship: hovers on fans, hunts with a chin turret
function pods(k, body, at, S0, square) {
  const g = k.part('pods', body, at, { type: 'yaw', weapon: 0 });
  g.cyl(S0.dark, 0, 0.12, 0, 0.36, 0.16, { n: 10 }); g.box(S0.plate, 0, -0.12, 0, 0.5, 0.3, 0.6, { b: 0.05, bb: 0.05 });
  g.mir(() => {
    if (square) {
      g.box(S0.hull, 0.5, -0.24, 0.12, 0.42, 0.42, 1.0, { b: 0.05, bb: 0.05 });
      g.sign(S0.bore, 0.5, -0.03, 0.63, 0.3, 0.3);
      g.box(S0.heat, 0.5, -0.1, 0.6, 0.14, 0.14, 0.1, { b: 0 });
    } else {
      g.cyl(S0.team, 0.48, -0.06, -0.42, 0.21, 1.02, { n: 9, axis: 'z', b: 0.04, bb: 0.05, top: S0.bore });
      g.lathe(S0.trim, 0.48, -0.06, 0.56, [[0.12, 0], [0, 0.2]], { n: 7, axis: 'z', capA: false });
    }
  });
  for (const x of [0.49, -0.49]) k.muzzle(0, g, x, -0.05, 0.8);
}
function solLocust(k) {
  const b = k.part('body');
  // thorax, long ringed abdomen, compound amber eyes
  b.lathe(S.hull, 0, 1.12, 0, [[0.3, -0.7], [0.62, -0.3], [0.72, 0.5], [0.6, 1.2], [0.3, 1.6], [0, 1.68]], { n: 10, axis: 'z' });
  b.across(S.team, [[1.3, 1.62], [0.4, 1.94], [-0.7, 1.74], [-0.8, 1.5]], 0, 0.8, { b: 0.09 });
  b.lathe(S.team, 0, 1.24, 0, [[0.05, -3.05], [0.14, -2.7], [0.3, -2.4], [0.24, -2.34], [0.38, -1.8], [0.31, -1.74], [0.47, -1.2], [0.38, -1.14],
    [0.5, -0.55]], { n: 9, axis: 'z', crease: 0.4 });
  b.mir(() => { b.ball(S.glass, 0.4, 1.3, 1.12, 0.34, { n: 9, m: 6 }); b.bar(S.trim, [0.2, 1.62, 1.3], [0.6, 2.0, 2.1], 0.025); });
  b.mir(() => { b.across(S.plate, [[-0.5, 1.34], [0.75, 1.34], [0.5, 1.52], [-0.4, 1.52]], 0.95, 0.9, { b: 0.04 }); duct(b, S.team, S.dark, 1.95,
    1.2, 0.1, 0.98, 0.42); b.bar(S.dark, [1.0, 1.36, 0.1], [2.9, 1.36, 0.1], 0.05);
    // folded jumping legs double as skids
    b.tube(S.trim, [[0.6, 1.0, -0.3], [1.0, 1.5, -1.3], [0.9, 0.05, -1.7]], [0.12, 0.09, 0.05], { n: 5, crease: 0 }); b.tube(S.trim,
      [[0.5, 0.8, 0.7], [1.0, 0.75, 0.95], [1.0, 0.04, 0.8]], [0.08, 0.07, 0.05], { n: 5, crease: 0 }); });
  wing(b, S.team, [[0, -2.7], [0.8, -2.95], [0.8, -3.2], [0, -3.1]], 1.3, 0.06);
  fan(k, b, [1.95, 1.5, 0.1], 0.94, S); fan(k, b, [-1.95, 1.5, 0.1], 0.94, S, { speed: -17 });
  pods(k, b, [0, 0.42, 0.75], S, false);
}
function varnBellows(k) {
  const b = k.part('body');
  b.up(V.hull, cutRect(1.7, 4.0, 0.42), 0.62, 0.8, { b: 0.14, bb: 0.16 });
  b.box(V.plate, 0, 1.4, -0.35, 1.3, 0.26, 2.6, { c: 0.24, b: 0.1 });
  b.box(V.team, 0, 1.62, -0.35, 0.95, 0.16, 2.0, { c: 0.18, b: 0.07 });
  b.box(V.plate, 0, 0.95, 1.95, 1.1, 0.55, 0.6, { c: 0.14, tz: 0.7 });
  b.sign(V.glass, 0, 1.26, 2.23, 0.8, 0.14, { rx: -0.3 });
  grate(b, V, 0, 1.05, -2.02, 1.0, 0.4, 4);
  b.box(V.dark, 0, 0.0, 0, 0.3, 0.12, 0.3, { b: 0 });
  b.mir(() => {
    b.box(V.dark, 0.62, 0, -0.3, 0.16, 0.12, 2.6, { b: 0.03 });
    b.box(V.dark, 0.62, 0.1, 0.4, 0.14, 0.6, 0.2, { b: 0 });
    b.box(V.dark, 0.62, 0.1, -1.1, 0.14, 0.6, 0.2, { b: 0 });
    chimney(b, V, 0.42, 1.55, -1.5, 0.3, 0.5);
  });
  // four square bellows, one at each corner
  b.mir(() => {
    for (const z of [1.15, -1.25]) {
      duct(b, V.team, V.soot, 1.72, 0.85, z, 1.02, 0.5, { square: true });
      b.box(V.plate, 0.86, 0.95, z, 0.3, 0.34, 0.8, { b: 0.05 });
      b.box(V.dark, 1.72, 1.02, z, 1.5, 0.08, 0.12, { b: 0 });
    }
  });
  for (const [x, z, s] of [[1.72, 1.15, 1], [-1.72, 1.15, -1], [1.72, -1.25, -1], [-1.72, -1.25, 1]]) fan(k, b, [x, 1.2, z], 0.66, V,
    { speed: 15 * s, blades: 4 });
  pods(k, b, [0, 0.42, 1.2], V, true);
}
function tideStormcrow(k) {
  const b = k.part('body');
  b.lathe(T.plate, 0, 1.1, 0, [[0.16, -1.9], [0.36, -1.2], [0.52, 0.0], [0.46, 0.9], [0.24, 1.7], [0.05, 2.5]], { n: 9, axis: 'z' });
  // beak, brow and a fan of tail feathers
  b.across(T.trim, [[1.35, 0.86], [2.75, 0.82], [2.0, 1.2], [1.3, 1.42]], 0, 0.4, { b: 0.05, widthAt: z => 1.5 - Math.max(0, z - 1.3) * 0.8 });
  b.across(T.glass, [[1.5, 1.36], [1.05, 1.66], [0.4, 1.68], [0.2, 1.5]], 0, 0.44, { b: 0.06 });
  b.across(T.team, [[0.4, 1.5], [0.1, 1.76], [-1.6, 1.5], [-1.9, 1.24]], 0, 0.6, { b: 0.08 });
  b.mir(() => { for (const [a, l] of [[0.1, 1.5], [0.42, 1.4], [0.76, 1.15]]) b.in(0.08, 1.16, -1.55, { ry: PI - a, rz: 0 },
    () => b.up(T.team, [[-0.1, 0], [0.12, 0], [0.22, l * 0.8], [0.02, l], [-0.18, l * 0.8]], -0.02 + a * 0.06, 0.07, { b: 0.02 }));
    // cranked wing to a round nacelle
    b.up(T.team, [[0.36, 0.75], [1.4, 0.55], [1.4, -0.35], [0.36, -0.75]], 1.24, 0.16, { b: 0.05, bb: 0.05 });
    duct(b, T.trim, T.dark, 2.05, 1.05, 0.1, 0.9, 0.46);
    b.bar(T.dark, [1.2, 1.22, 0.1], [2.9, 1.22, 0.1], 0.045);
    b.across(T.team, [[0.4, 1.1], [-0.2, 1.1], [-0.8, 1.7], [-0.35, 1.72]], 3.05, 0.1, { b: 0.03 });
    b.bar(T.steel, [0.32, 0.75, 0.6], [0.62, 0.08, 0.7], 0.04); b.bar(T.steel, [0.32, 0.75, -0.7], [0.62, 0.08, -0.7], 0.04); b.bar(T.steel,
      [0.62, 0.06, -1.1], [0.62, 0.06, 1.2], 0.05); });
  fan(k, b, [2.05, 1.38, 0.1], 0.86, T, { blades: 6 }); fan(k, b, [-2.05, 1.38, 0.1], 0.86, T, { speed: -17, blades: 6 });
  pods(k, b, [0, 0.5, 0.8], T, false);
}

export const AIR = {
  airscout: { solmark: solLark, varn: varnGnat, tidewright: tideGull },
  interceptor: { solmark: solKestrel, varn: varnShrike, tidewright: tidePetrel },
  bomber: { solmark: solSower, varn: varnScree, tidewright: tidePelican },
  gunship: { solmark: solLocust, varn: varnBellows, tidewright: tideStormcrow },
};
