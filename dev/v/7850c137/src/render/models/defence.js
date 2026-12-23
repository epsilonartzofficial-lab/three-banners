// Guns, missiles and shields that stand still.
import { SOLMARK as S, VARN as V, TIDE as T, PI, SLAB_TOP as Y, slab, solBarrel, varnBarrel, tideBarrel, hood, cab, solarPlate, exhaust, plough, steps, chimney, grate, buttress, shipHull, bridge, mast, domeOn, cutRect, circle, hoodSection } from './style.js';
import { gunMount } from './land.js';

// ------------------------------------------------------------------ point defence, one gun
function solFencepost(k) {
  const b = k.part('base'); slab(b, S, 8);
  // ring of plough shares driven into the ground, a post in the middle
  b.spin(8, i => {
    b.bar(S.trim, [0, Y, 2.9], [0, 1.9, 2.75], 0.13);
    if (i !== 4) b.across(i % 2 ? S.team : S.blade, [[2.7, Y], [3.3, Y], [3.0, 1.0], [2.95, 1.7], [3.2, 2.2], [2.9, 2.2], [2.7, 1.5]], 0, 1.9,
      { b: 0.05 });
  });
  b.cyl(S.plate, 0, Y, 0, 1.9, 1.1, { n: 12, r2: 1.5, b: 0.12 });
  b.cyl(S.hull, 0, 1.5, 0, 1.0, 1.4, { n: 10, r2: 0.85 });
  b.cyl(S.team, 0, 2.5, 0, 1.25, 0.32, { n: 12, b: 0.08, bb: 0.06 });
  const { turret, mantlet, tube } = gunMount(k, b, [0, 2.86, 0], [0, 1.1, 0.95], { kick: 0.6 });
  turret.cyl(S.dark, 0, -0.08, 0, 1.0, 0.25, { n: 12 });
  turret.along(S.plate, hoodSection(2.3, 1.75, 0.65, 3), -1.45, 1.1, { y: 0.15, b: 0.12, s1: [0.78, 0.9], crease: 0.7 });
  turret.box(S.team, 0, 1.86, -0.3, 1.5, 0.16, 1.7, { b: 0.06, tx: 0.88, tz: 0.88 });
  turret.mir(() => turret.box(S.team, 1.18, 0.5, -0.2, 0.22, 0.9, 1.6, { b: 0.07 }));
  turret.box(S.glass, 0.5, 1.4, 0.92, 0.5, 0.28, 0.2, { b: 0 });
  solarPlate(turret, S, 0, 2.0, -1.55, 2.2, 1.2, { rx: 0.6, nx: 4 });
  turret.tube(S.steel, [[-0.8, 1.7, -1.0], [-0.8, 3.0, -1.15]], [0.05, 0.02], { n: 4 });
  mantlet.cyl(S.hull, -0.5, 0, 0, 0.42, 1.0, { n: 10, axis: 'x' }); solBarrel(tube, S, 2.9, 0.2); k.muzzle(0, tube, 0, 0, 2.95);
}
function varnSlit(k) {
  const b = k.part('base'); slab(b, V, 8);
  // a drum of stone sunk in a sloped bunker; the slit turns with the gun
  b.up(V.stoneDark, cutRect(6.6, 6.6, 1.9), Y, 1.5, { grow: 0.84, b: 0.16 });
  b.up(V.hull, cutRect(4.9, 4.9, 1.4), 1.9, 0.6, { grow: 0.94, b: 0.12 });
  b.spin(4, i => { buttress(b, V, 2.2, Y, 0, 1.2, 1.6, 1.3); if (i % 2) b.box(V.team, 2.35, 1.96, 0, 0.8, 0.3, 1.6, { b: 0.08 }); }, PI / 4);
  b.studs(V.trim, [-1.6, 2.0, 2.55], [1.6, 2.0, 2.55], 5, 0.2, 0.12);
  const { turret, mantlet, tube } = gunMount(k, b, [0, 2.5, 0], [0, 1.0, 1.1], { kick: 0.55 });
  turret.up(V.hull, circle(2.0, 10, PI / 10), 0, 0.7, { b: 0 });
  turret.mir(() => turret.box(V.hull, 1.25, 0.6, 0.1, 1.3, 0.9, 2.9, { b: 0.06, c: 0.3 }));
  turret.box(V.hull, 0, 0.6, -0.9, 2.6, 0.9, 1.5, { b: 0 });
  turret.sign(V.heat, 0, 1.05, -0.12, 1.2, 0.5);
  turret.up(V.plate, cutRect(4.0, 4.1, 1.1), 1.45, 0.7, { b: 0.18, bb: 0.12 });
  turret.up(V.team, cutRect(3.0, 3.0, 0.85), 2.12, 0.34, { b: 0.12 });
  turret.box(V.dark, 0.6, 2.44, -0.3, 0.8, 0.2, 0.8, { c: 0.16 });
  chimney(turret, V, -0.8, 2.3, -0.8, 0.46, 0.8);
  mantlet.box(V.dark, 0, -0.4, -0.1, 1.05, 0.8, 0.6, { b: 0.08, bb: 0.08 });
  varnBarrel(tube, V, 2.6, 0.27, { z: 0.1 });
  k.muzzle(0, tube, 0, 0, 2.8);
}
function tideBollard(k) {
  const b = k.part('base'); slab(b, T, 8);
  // the turret is a mooring bollard big enough to live in
  b.lathe(T.hull, 0, Y, 0, [[2.9, 0], [2.8, 0.5], [1.9, 0.9], [1.6, 2.0]], { n: 18, crease: 0.4 });
  b.lathe(T.team, 0, 1.5, 0, [[1.78, 0], [1.72, 0.45]], { n: 18, capA: false, capB: false });
  b.spin(6, () => { b.cyl(T.trim, 0, Y, 2.95, 0.2, 0.9, { n: 7 }); b.bar(T.dark, [0, 1.2, 2.95], [2.55, 1.2, 1.47], 0.05); });
  const { turret, mantlet, tube } = gunMount(k, b, [0, 2.45, 0], [0, 0.95, 0.9], { kick: 0.65 });
  turret.lathe(T.trim, 0, -0.1, 0, [[1.5, 0], [1.6, 0.5], [1.6, 1.3], [1.3, 1.7]], { n: 18, crease: 0.5 });
  turret.lathe(T.team, 0, 1.5, 0, [[1.95, 0], [2.05, 0.22], [1.9, 0.5], [1.0, 0.86], [0.4, 0.94]], { n: 18, crease: 0.5 });
  turret.lathe(T.glass, 0, 0.95, 0, [[1.63, 0], [1.63, 0.26]], { n: 18, capA: false, capB: false });
  turret.across(T.plate, [[0.6, 0.2], [1.75, 0.4], [1.75, 1.35], [0.6, 1.5]], 0, 1.3, { b: 0.1 });
  domeOn(turret, T, 0, 2.35, -0.3, 0.4);
  mast(turret, T, 0.7, 2.2, -0.7, 1.2, { r: 0.05 });
  mantlet.cyl(T.hull, -0.4, 0, 0.6, 0.34, 0.8, { n: 9, axis: 'x' }); tideBarrel(tube, T, 3.5, 0.17, { z: 0.6, n: 9 }); k.muzzle(0, tube, 0, 0, 4.15);
}

// ------------------------------------------------------------------ point defence, twin guns
function solGatehouse(k) {
  const b = k.part('base'); slab(b, S, 8);
  // two gate towers with a bridge between, the guns ride on top
  b.mir(() => {
    b.box(S.plate, 2.25, Y, 0, 1.9, 3.9, 4.4, { c: 0.4, tx: 0.86, tz: 0.88, b: 0.14 });
    b.box(S.team, 2.12, 4.36, 0, 1.8, 0.4, 4.1, { c: 0.36, b: 0.12 });
    b.box(S.glass, 2.2, 3.2, 1.92, 0.9, 0.4, 0.3, { b: 0 });
    for (const z of [-1.3, 0.2, 1.5]) b.bar(S.steel, [3.35, Y, z], [2.9, 3.2, z], 0.12);
    plough(b, S, 2.3, Y, 2.5, 1.9, 1.3);
    solarPlate(b, S, 3.15, 2.3, -0.2, 0.9, 2.6, { rz: -1.1, nx: 1, nz: 4 });
  });
  b.box(S.hull, 0, 2.5, -0.2, 3.0, 1.7, 3.4, { b: 0.12, bb: 0.12 });
  b.box(S.bore, 0, Y, -0.2, 2.6, 2.1, 0.4, { b: 0 });
  for (let i = -2; i <= 2; i++) b.box(S.trim, i * 0.5, Y, 0.06, 0.12, 2.1, 0.12, { b: 0 });
  b.cyl(S.dark, 0, 4.1, 0, 1.75, 0.6, { n: 14 });
  const { turret, mantlet, tube } = gunMount(k, b, [0, 4.8, 0], [0, 1.35, 1.0], { kick: 0.7 });
  turret.cyl(S.plate, 0, -0.1, 0, 1.6, 0.45, { n: 14 });
  turret.along(S.plate, hoodSection(3.5, 2.0, 0.8, 3), -1.9, 1.3, { y: 0.3, b: 0.15, s1: [0.84, 0.9], crease: 0.7 });
  turret.along(S.team, hoodSection(3.62, 0.72, 0.7, 3), -1.7, 0.4, { y: 1.68, b: 0.1, crease: 0.7 });
  turret.box(S.glass, 0, 1.75, 1.14, 1.0, 0.34, 0.3, { b: 0 });
  turret.mir(() => { exhaust(turret, S, 1.1, 2.0, -1.5, 1.5, 0.15); });
  turret.cyl(S.dark, 0, 2.4, -0.7, 0.5, 0.26, { n: 9 }); solarPlate(turret, S, 0, 2.9, -1.9, 2.4, 1.2, { rx: 0.7, nx: 4 });
  mantlet.cyl(S.hull, -1.15, 0, 0, 0.5, 2.3, { n: 10, axis: 'x' });
  for (const x of [0.7, -0.7]) { solBarrel(tube, S, 3.6, 0.21, { x }); k.muzzle(0, tube, x, 0, 3.65); }
}
function varnKeep(k) {
  const b = k.part('base'); slab(b, V, 8);
  steps(b, V, 0, Y, 0, [[6.8, 1.9, 6.8, 0, V.stoneDark], [5.6, 1.7, 5.6, 0, V.hull], [4.6, 0.7, 4.6, 0, V.plate]], { c: 1.1, b: 0.2 });
  b.spin(4, () => {
    buttress(b, V, 2.6, Y, 0, 0.85, 3.2, 1.5);
    b.box(V.team, 0, 2.32, 3.05, 3.0, 0.24, 0.5, { b: 0.08 });
    b.box(V.team, 0, 4.06, 2.5, 2.6, 0.3, 0.6, { b: 0.08 });
    b.sign(V.glass, 0, 3.4, 2.82, 1.2, 0.24);
    b.in(0, 0, 0, { ry: PI / 4 }, () => b.box(V.plate, 0, 4.0, 2.75, 1.5, 0.9, 0.8, { b: 0.12, top: V.team }));
  });
  const { turret, mantlet, tube } = gunMount(k, b, [0, 4.8, 0], [0, 1.15, 1.2], { kick: 0.65 });
  turret.box(V.hull, 0, -0.1, 0, 3.5, 0.8, 3.6, { c: 0.7, b: 0, tx: 1.06, tz: 1.06 });
  turret.box(V.plate, 0, 0.68, -0.1, 4.2, 1.2, 4.0, { c: 0.8, b: 0.18, bb: 0.1 });
  turret.box(V.team, 0, 1.86, -0.2, 3.2, 0.42, 2.9, { c: 0.6, b: 0.14 });
  turret.box(V.hull, 0, 2.24, -0.5, 1.6, 0.7, 1.5, { c: 0.3, b: 0.12 });
  turret.sign(V.glass, 0, 2.62, 0.262, 1.0, 0.18);
  turret.mir(() => { chimney(turret, V, 1.2, 2.1, -1.2, 0.6, 2.0); turret.box(V.team, 2.14, 0.8, 0, 0.3, 0.9, 2.2, { b: 0.08 }); });
  turret.studs(V.trim, [-1.5, 1.88, 1.6], [1.5, 1.88, 1.6], 5, 0.22, 0.1);
  mantlet.box(V.dark, 0, -0.55, 0.3, 3.0, 1.1, 0.8, { c: 0.2, b: 0.12, bb: 0.12 });
  for (const x of [0.8, -0.8]) { varnBarrel(tube, V, 3.0, 0.3, { x, z: 0.5 }); k.muzzle(0, tube, x, 0, 3.6); }
}
function tideBattery(k) {
  const b = k.part('base'); slab(b, T, 8);
  // naval mount: barbette, long low gunhouse, rangefinder ears
  b.lathe(T.hull, 0, Y, 0, [[3.2, 0], [3.0, 0.9], [2.3, 1.3], [2.3, 3.3]], { n: 20, crease: 0.4 });
  b.lathe(T.team, 0, 2.1, 0, [[2.38, 0], [2.38, 0.6]], { n: 20, capA: false, capB: false });
  b.cyl(T.trim, 0, 3.7, 0, 2.5, 0.3, { n: 20, b: 0.08, bb: 0.08 });
  b.spin(8, () => b.box(T.plate, 0, Y, 2.5, 0.35, 2.4, 0.7, { b: 0.06, tz: 0.4, sz: -0.14 }));
  const { turret, mantlet, tube } = gunMount(k, b, [0, 4.05, 0], [0, 1.25, 1.5], { kick: 0.8 });
  turret.across(T.plate, [[-2.4, 0.1], [2.3, 0.1], [2.0, 1.2], [0.6, 2.2], [-2.2, 2.0], [-2.7, 1.0]], 0, 3.7,
    { b: 0.16, widthAt: (z, y) => 1 - Math.max(0, z) * 0.12 - y * 0.06 });
  turret.across(T.team, [[1.5, 1.72], [0.6, 2.32], [-2.1, 2.12], [-2.2, 1.9]], 0, 2.6, { b: 0.08 });
  turret.mir(() => {
    turret.cyl(T.trim, 1.5, 1.6, -1.2, 0.32, 0.75, { n: 9, axis: 'x' });
    turret.box(T.glass, 2.18, 1.42, -0.92, 0.1, 0.34, 0.08, { b: 0 });
  });
  bridge(turret, T, 0, 2.1, -1.0, 1.5, 0.75, 1.3); mast(turret, T, 0, 2.9, -1.2, 2.0, { r: 0.08, yards: [[0.5, 1.5], [0.8, 0.9]], rake: 0.2 });
  mantlet.cyl(T.hull, -1.1, 0, 0, 0.42, 2.2, { n: 10, axis: 'x' });
  for (const x of [0.66, -0.66]) { tideBarrel(tube, T, 4.6, 0.19, { x, n: 9 }); k.muzzle(0, tube, x, 0, 4.7); }
}

// ------------------------------------------------------------------ anti-air towers
function solVane(k) {
  const b = k.part('base'); slab(b, S, 8);
  b.cyl(S.plate, 0, Y, 0, 1.9, 0.9, { n: 12, r2: 1.5 });
  b.spin(3, () => b.tube(S.trim, [[0, Y, 2.6], [0, 3.6, 0.5]], 0.15, { n: 4, crease: 0, phase: PI / 4 }));
  b.cyl(S.hull, 0, 1.2, 0, 0.55, 2.6, { n: 9, r2: 0.42 });
  b.cyl(S.team, 0, 3.5, 0, 0.95, 0.36, { n: 12 });
  b.in(2.3, Y, -2.2, () => hood(b, S, S.team, 0, 0, -0.9, 0.9, 1.4, 1.2, { r: 0.46 }));
  solarPlate(b, S, -2.4, 1.5, -1.9, 1.5, 2.0, { rz: 0.45, nx: 2, nz: 3 });
  b.bar(S.steel, [-2.4, Y, -1.9], [-2.4, 1.4, -1.9], 0.09);
  const { turret, mantlet, tube } = gunMount(k, b, [0, 3.9, 0], [0, 1.0, 0], { kick: 0.25 });
  turret.cyl(S.dark, 0, -0.06, 0, 0.7, 0.3, { n: 10 }); turret.mir(() => turret.box(S.hull, 0.42, 0.2, 0, 0.24, 1.2, 0.8, { b: 0.05, tz: 0.7 }));
  // the vane: an arrow on a long tail, missiles slung under each arm
  mantlet.bar(S.trim, [0, 0.1, -2.1], [0, 0.1, 1.9], 0.13);
  mantlet.up(S.team, [[0, 2.7], [-0.62, 1.7], [0.62, 1.7]], 0.02, 0.18, { b: 0.03 });
  mantlet.across(S.team, [[-1.3, 0.1], [-2.5, 0.1], [-2.9, 1.5], [-2.1, 1.5]], 0, 0.14, { b: 0.04 });
  mantlet.bar(S.trim, [-1.9, 0.05, 0.1], [1.9, 0.05, 0.1], 0.13);
  mantlet.cyl(S.team, 0, 0.1, 0, 0.42, 0.42, { n: 9 });
  for (const x of [1.0, 1.75, -1.0, -1.75]) {
    tube.box(S.hull, x, -0.36, 0.05, 0.3, 0.32, 0.9, { b: 0.04 });
    tube.lathe(S.plate, x, -0.42, 0, [[0.17, -1.0], [0.17, 1.0], [0, 1.6]], { n: 8, axis: 'z' });
    tube.cyl(S.team, x, -0.42, 0.55, 0.185, 0.24, { n: 8, axis: 'z', b: 0 });
    tube.bar(S.trim, [x - 0.4, -0.42, -0.85], [x + 0.4, -0.42, -0.85], 0.045);
    k.muzzle(0, tube, x, -0.42, 1.65);
  }
}
function varnFlue(k) {
  const b = k.part('base'); slab(b, V, 8);
  steps(b, V, 0, Y, 0, [[5.6, 1.2, 5.6, 0, V.stoneDark], [4.2, 1.0, 4.2, 0, V.hull]], { c: 1.0, b: 0.18 });
  b.spin(4, i => { buttress(b, V, 2.0, Y, 0, 1.0, 2.0, 0.9); b.box(V.team, 0, 2.62, 1.6, 1.5, 0.28, 0.7, { b: 0.08 }); });
  grate(b, V, 0, 1.15, 2.82, 1.6, 0.6, 5);
  const { turret, mantlet, tube } = gunMount(k, b, [0, 2.75, 0], [0, 1.5, -0.2], { kick: 0.25 });
  turret.box(V.dark, 0, -0.08, 0, 2.6, 0.35, 2.6, { c: 0.6 });
  turret.mir(() => {
    turret.box(V.plate, 1.35, 0.2, -0.1, 0.5, 2.0, 1.7, { b: 0.1, tz: 0.6 });
    turret.box(V.team, 1.62, 0.45, -0.1, 0.16, 1.1, 1.0, { b: 0.05 });
  });
  // a bundle of flues: six square tubes pointing at the sky
  mantlet.box(V.hull, 0, -0.75, -0.3, 2.1, 1.5, 1.5, { b: 0.12, bb: 0.12 }); mantlet.box(V.team, 0, 0.74, -0.3, 1.7, 0.14, 1.1, { b: 0.05 });
  for (const x of [-0.66, 0, 0.66]) for (const y of [-0.34, 0.34]) {
    tube.box(V.plate, x, y - 0.28, 1.2, 0.56, 0.56, 1.7, { b: 0.04, bb: 0.04 });
    tube.box(V.dark, x, y - 0.33, 1.95, 0.64, 0.66, 0.34, { b: 0.05, bb: 0.05 });
    tube.sign(V.heat, x, y, 2.125, 0.34, 0.34);
    k.muzzle(0, tube, x, y, 2.3);
  }
  tube.box(V.trim, 0, -0.72, 1.3, 2.12, 1.44, 0.24, { b: 0.05 });
}
function tideRigging(k) {
  const b = k.part('base'); slab(b, T, 8);
  b.lathe(T.hull, 0, Y, 0, [[2.5, 0], [2.3, 0.7], [1.3, 1.0], [1.1, 2.9]], { n: 16, crease: 0.4 });
  b.lathe(T.team, 0, 2.3, 0, [[1.24, 0], [1.2, 0.5]], { n: 16, capA: false, capB: false });
  b.spin(4, () => { b.cyl(T.trim, 0, Y, 2.9, 0.24, 0.6, { n: 7 }); b.bar(T.dark, [0, 1.1, 2.9], [0, 3.2, 1.0], 0.04); }, PI / 4);
  const { turret, mantlet, tube } = gunMount(k, b, [0, 3.4, 0], [0, 0.85, 0], { kick: 0.25 });
  turret.cyl(T.plate, 0, -0.08, 0, 1.1, 0.4, { n: 14 });
  mast(turret, T, 0, 0.2, -0.6, 3.4, { r: 0.13, yards: [[0.62, 1.7], [0.86, 1.0]], rake: 0.3 });
  turret.mir(() => { turret.bar(T.dark, [0.0, 3.4, -0.85], [1.3, 0.3, 0.2], 0.025); turret.box(T.hull, 0.5, 0.2, 0, 0.24, 0.9, 0.7, { b: 0.05 }); });
  // rails rigged either side of the mast like booms
  mantlet.cyl(T.hull, -0.7, 0, 0, 0.26, 1.4, { n: 9, axis: 'x' });
  mantlet.mir(() => {
    mantlet.across(T.team, [[-1.3, 0.1], [1.4, 0.1], [1.0, 0.44], [-0.9, 0.5]], 1.25, 1.35, { b: 0.08 });
    mantlet.bar(T.trim, [0.85, -0.1, -1.3], [0.85, -0.1, 1.9], 0.08);
    mantlet.bar(T.trim, [1.65, -0.1, -1.3], [1.65, -0.1, 1.9], 0.08);
  });
  for (const x of [0.85, 1.65, -0.85, -1.65]) {
    tube.lathe(T.trim, x, -0.32, 0, [[0.1, -1.4], [0.17, -1.3], [0.17, 1.1], [0, 1.9]], { n: 8, axis: 'z' });
    tube.cyl(T.team, x, -0.32, 0.6, 0.18, 0.22, { n: 8, axis: 'z', b: 0 });
    tube.bar(T.plate, [x, -0.7, -1.1], [x, 0.06, -1.1], 0.04);
    k.muzzle(0, tube, x, -0.32, 1.95);
  }
}

// ------------------------------------------------------------------ long artillery
function solLongAcre(k) {
  const b = k.part('base'); slab(b, S, 16);
  b.cyl(S.plate, 0, Y, 0, 6.0, 0.7, { n: 24, b: 0.16 });
  b.cyl(S.dark, 0, 1.1, 0, 5.2, 0.3, { n: 24, b: 0.05 });
  b.spin(8, i => { b.box(i % 2 ? S.team : S.trim, 0, Y, 6.2, 1.5, 1.0, 0.8, { b: 0.12, tz: 0.6 }); });
  for (const [x, z] of [[6.2, 6.2], [-6.2, 6.2], [6.2, -6.2], [-6.2, -6.2]]) b.in(x, Y, z, { ry: Math.atan2(x, z) },
    () => hood(b, S, S.team, 0, 0, -0.9, 0.9, 1.6, 1.2, { r: 0.5, grille: false }));
  const { turret, mantlet, tube } = gunMount(k, b, [0, 1.4, 0], [0, 3.6, -0.6], { kick: 1.6 });
  // a carriage like a harvester, trussed barrel twice its length
  turret.box(S.hull, 0, 0, -0.6, 6.2, 1.2, 8.0, { c: 1.0, b: 0.18 });
  turret.mir(() => {
    turret.across(S.team, [[-3.2, 1.1], [2.4, 1.1], [1.0, 3.7], [0.2, 4.5], [-1.4, 4.5], [-2.2, 3.6]], 2.35, 0.7, { b: 0.14 });
    turret.cyl(S.trim, 2.6, 3.6, -0.6, 0.85, 0.36, { n: 10, axis: 'x', b: 0.1 });
    turret.bar(S.steel, [2.35, 1.2, 3.0], [2.35, 3.0, 1.0], 0.16);
    solarPlate(turret, S, 2.35, 4.75, -3.0, 2.0, 2.6, { rx: 0.45, nx: 3, nz: 3 });
    turret.bar(S.steel, [2.35, 1.2, -3.2], [2.35, 4.6, -3.0], 0.12);
    exhaust(turret, S, 1.2, 1.1, -3.9, 3.0, 0.2);
  });
  cab(turret, S, 0, 1.15, 2.4, 2.4, 1.3, 1.6);
  mantlet.box(S.hull, 0, -1.05, -0.4, 2.6, 2.1, 3.6, { c: 0.4, b: 0.18, bb: 0.18 });
  mantlet.box(S.team, 0, 1.04, -0.4, 1.9, 0.2, 2.6, { b: 0.08 });
  mantlet.box(S.dark, 0, -0.9, -2.5, 2.0, 1.7, 0.9, { b: 0.14, bb: 0.14 });
  tube.cyl(S.plate, 0, 0, 1.2, 0.7, 2.4, { n: 12, axis: 'z' });
  solBarrel(tube, S, 9.4, 0.42, { z: 1.4 });
  for (let i = 0; i < 3; i++) tube.in(0, 0, 0, { rz: i * PI * 2 / 3 + PI / 2 }, () => {
    tube.bar(S.trim, [0.62, 0, 3.4], [1.15, 0, 5.4], 0.09);
    tube.bar(S.trim, [1.15, 0, 5.4], [0.5, 0, 8.6], 0.09);
    tube.bar(S.steel, [0.4, 0, 5.4], [1.15, 0, 5.4], 0.07);
  });
  k.muzzle(0, tube, 0, 0, 10.9);
}
function varnMountainGun(k) {
  const b = k.part('base'); slab(b, V, 16);
  steps(b, V, 0, Y, 0, [[13.4, 1.4, 13.4, 0, V.stoneDark], [11.4, 1.2, 11.4, 0, V.hull]], { c: 3.0, b: 0.3 });
  b.spin(4, () => {
    b.across(V.plate, [[5.4, Y], [7.3, Y], [7.3, 1.4], [5.8, 3.4], [5.0, 3.4]], 0, 2.6, { b: 0.2 });
    b.box(V.team, 0, 3.05, 4.9, 3.4, 0.5, 1.2, { b: 0.14 });
  });
  b.spin(4, () => { chimney(b, V, 0, 1.6, 6.9, 1.2, 3.4); }, PI / 4);
  const { turret, mantlet, tube } = gunMount(k, b, [0, 3.1, 0], [0, 3.0, 0], { kick: 1.4 });
  turret.box(V.dark, 0, -0.1, 0, 7.4, 0.8, 7.4, { c: 2.0, b: 0.16 });
  turret.mir(() => {
    turret.across(V.plate, [[-3.4, 0.6], [3.2, 0.6], [3.0, 1.8], [1.4, 4.4], [-1.4, 4.4], [-3.4, 2.4]], 2.7, 1.5, { b: 0.24 });
    turret.box(V.team, 2.75, 4.34, 0, 1.4, 0.4, 2.5, { b: 0.14 });
    turret.box(V.team, 3.5, 1.0, -0.2, 0.3, 1.8, 3.6, { b: 0.1, tz: 0.6 });
    turret.studs(V.trim, [3.46, 0.75, -2.6], [3.46, 0.75, 2.4], 5, 0.3, 0.16);
  });
  turret.box(V.hull, 0, 0.6, -2.9, 4.2, 2.2, 1.6, { c: 0.4, b: 0.18 });
  grate(turret, V, 0, 1.7, -3.73, 2.6, 0.9, 6);
  const sq = r => cutRect(r * 2, r * 2, r * 0.45);
  mantlet.along(V.hull, sq(1.75), -2.6, 1.6, { b: 0.26 });
  mantlet.box(V.team, 0, 1.74, -0.6, 2.2, 0.26, 2.8, { c: 0.3, b: 0.1 });
  tube.along(V.plate, sq(1.3), 1.2, 4.4, { b: 0.14 });
  tube.along(V.trim, sq(1.5), 2.6, 3.1, { b: 0.12 });
  tube.along(V.steel, sq(1.0), 4.3, 6.8, { b: 0.1 });
  tube.along(V.dark, sq(1.65), 6.6, 8.6, { b: 0.24, front: V.bore });
  tube.along(V.team, sq(1.75), 7.2, 7.6, { b: 0.1 });
  tube.mir(() => tube.box(V.bore, 1.62, -0.6, 8.1, 0.12, 1.2, 0.4, { b: 0 }));
  k.muzzle(0, tube, 0, 0, 8.8);
}
function tideLongNine(k) {
  const b = k.part('base'); slab(b, T, 16);
  b.lathe(T.hull, 0, Y, 0, [[6.4, 0], [6.1, 1.0], [5.0, 1.5], [5.0, 2.7]], { n: 26, crease: 0.4 });
  b.lathe(T.team, 0, 1.85, 0, [[5.08, 0], [5.08, 0.6]], { n: 26, capA: false, capB: false });
  b.lathe(T.trim, 0, 2.6, 0, [[5.3, 0], [5.4, 0.15], [5.3, 0.34], [4.6, 0.34]], { n: 26, crease: 0.4 });
  b.spin(10, () => b.box(T.plate, 0, Y, 5.5, 0.5, 1.9, 1.2, { b: 0.08, tz: 0.3, sz: -0.3 }));
  for (const [x, z] of [[6.3, -6.3], [-6.3, -6.3]]) { mast(b, T, x, Y, z, 6.4, { r: 0.14, yards: [[0.7, 1.6]] }); }
  const { turret, mantlet, tube } = gunMount(k, b, [0, 2.95, 0], [0, 2.2, 1.0], { kick: 1.6 });
  // a gunhouse shaped like the bow it was cut from
  turret.in(0, 0, 0, () => shipHull(turret, T,
    { z0: -4.6, z1: 4.4, w: 6.0, y0: 0, y1: 1.5, rake: 0.6, keel: 0.86, stripe: T.team, lip: 0.2, wall: 0.16, sheer: 0.1 }));
  turret.mir(() => turret.across(T.plate, [[-3.0, 1.2], [2.6, 1.2], [1.8, 2.6], [0.6, 3.4], [-1.6, 3.4], [-2.8, 2.4]], 1.75, 0.8, { b: 0.14 }));
  turret.mir(() => {
    turret.across(T.team, [[1.5, 2.9], [0.6, 3.6], [-1.6, 3.6], [-2.4, 2.9]], 1.75, 0.96, { b: 0.1 });
    turret.cyl(T.trim, 2.1, 2.2, 1.0, 0.7, 0.24, { n: 10, axis: 'x', b: 0.08 });
  });
  bridge(turret, T, 0, 1.3, -3.2, 2.6, 1.5, 1.9);
  bridge(turret, T, 0, 2.95, -3.3, 1.5, 0.9, 1.2);
  mast(turret, T, 0, 3.95, -3.5, 4.4, { r: 0.13, yards: [[0.4, 2.2], [0.66, 1.4]], rake: 0.4 });
  mantlet.across(T.hull, [[-2.2, -0.9], [1.2, -0.8], [1.6, 0], [1.2, 0.8], [-2.0, 1.0], [-2.6, 0]], 0, 2.2, { b: 0.18 });
  mantlet.across(T.team, [[1.0, 0.8], [0.8, 1.1], [-1.8, 1.22], [-1.9, 0.9]], 0, 1.5, { b: 0.08 });
  tideBarrel(tube, T, 11.2, 0.46, { z: 0.8, n: 12 });
  for (const z of [4.4, 7.0]) tube.cyl(T.team, 0, 0, z, 0.66, 0.4, { n: 12, axis: 'z' });
  k.muzzle(0, tube, 0, 0, 12.1);
}

// ------------------------------------------------------------------ shield generators
function solSunshade(k) {
  const b = k.part('base'); slab(b, S, 8);
  b.cyl(S.plate, 0, Y, 0, 2.7, 0.8, { n: 16, r2: 2.4, b: 0.12 });
  b.cyl(S.hull, 0, 1.2, 0, 1.1, 3.2, { n: 12, r2: 0.6 });
  b.cyl(S.glass, 0, 2.0, 0, 0.98, 0.3, { n: 12, b: 0 });
  b.cyl(S.glass, 0, 2.8, 0, 0.86, 0.3, { n: 12, b: 0 });
  b.spin(4, () => {
    hood(b, S, S.team, 0, Y, 1.2, 3.3, 1.1, 1.1, { r: 0.42 });
    b.in(0, 0, 0, { ry: PI / 4 }, () => b.bar(S.steel, [0, Y, 2.8], [0, 4.2, 0.6], 0.09));
  }, 0);
  b.cyl(S.dark, 0, 4.3, 0, 0.85, 0.5, { n: 12 });
  // two crowns of petals turning against each other round a lamp
  const p = k.part('petals', b, [0, 5.0, 0], { type: 'spin', axis: 'y', speed: 0.4, when: 'always' });
  p.spin(8, i => p.in(0, 0, 0, { rx: 0.2 }, () => {
    p.up(i % 2 ? S.team : S.trim, [[-0.24, 0.5], [0.24, 0.5], [1.1, 2.3], [0.7, 3.3], [-0.7, 3.3], [-1.1, 2.3]], 0, 0.14, { b: 0.04 });
    p.flat(S.solar, [[-0.16, 0.8], [0.16, 0.8], [0.84, 2.28], [0.52, 3.04], [-0.52, 3.04], [-0.84, 2.28]], 0.155);
  }));
  const q = k.part('crown', b, [0, 5.7, 0], { type: 'spin', axis: 'y', speed: -0.7, when: 'always' });
  q.spin(6, () => q.in(0, 0, 0, { rx: -0.62 },
    () => q.up(S.team, [[-0.16, 0.5], [0.16, 0.5], [0.5, 1.4], [0, 2.1], [-0.5, 1.4]], 0, 0.1, { b: 0.03 })));
  q.ball(S.lamp, 0, 1.1, 0, 0.72, { n: 12, m: 8 });
  q.cyl(S.trim, 0, 0, 0, 0.6, 0.5, { n: 10 });
}
function varnSlabShield(k) {
  const b = k.part('base'); slab(b, V, 8);
  steps(b, V, 0, Y, 0, [[6.4, 0.9, 6.4, 0, V.stoneDark], [4.2, 0.6, 4.2, 0, V.hull]], { c: 1.2, b: 0.18 });
  // four leaning slabs guarding a fire
  b.spin(4, () => {
    b.across(V.plate, [[2.0, 1.2], [3.1, 1.2], [2.0, 7.4], [1.3, 7.7], [1.1, 7.2]], 0, 2.2, { b: 0.18, widthAt: (z, y) => 1 - (y - 1.2) * 0.07 });
    b.across(V.team, [[2.9, 2.6], [3.06, 2.3], [2.3, 6.4], [2.14, 6.5]], 0, 1.25, { b: 0.05, widthAt: (z, y) => 1 - (y - 2.3) * 0.05 });
    b.in(0, 7.3, 1.62, { rx: 0 }, () => b.box(V.team, 0, 0, 0, 1.45, 0.42, 0.9, { b: 0.12 }));
    b.box(V.hull, 0, 1.3, 3.0, 2.0, 0.9, 0.7, { b: 0.1, tz: 0.6 });
    b.studs(V.trim, [-0.7, 2.24, 3.0], [0.7, 2.24, 3.0], 3, 0.2, 0.1);
    b.in(0, 0, 0, { ry: PI / 4 }, () => {
      b.box(V.plate, 0, 1.2, 3.0, 0.8, 1.6, 0.8, { b: 0.1, tx: 0.7, tz: 0.7 });
      b.box(V.heat, 0, 2.76, 3.0, 0.3, 0.24, 0.3, { b: 0 });
    });
  });
  const c = k.part('core', b, [0, 4.2, 0], { type: 'spin', axis: 'y', speed: 0.9, when: 'always' });
  c.lathe(V.lamp, 0, -2.2, 0, [[0, 0], [1.25, 1.9], [1.25, 2.5], [0, 4.6]], { n: 4, crease: 0 });
  for (const y of [-1.0, 0.7]) c.lathe(V.dark, 0, y, 0, [[1.1, 0], [1.4, 0], [1.4, 0.3], [1.1, 0.3], [1.1, 0.001]],
    { n: 4, crease: 0, capA: false, capB: false });
}
function tideSeaWall(k) {
  const b = k.part('base'); slab(b, T, 8);
  b.lathe(T.hull, 0, Y, 0, [[2.9, 0], [2.7, 0.6], [1.5, 0.9], [0.9, 2.0], [0.8, 3.2], [1.2, 3.6]], { n: 16, crease: 0.5 });
  // three breaking waves, curling in over the sphere
  b.spin(3, () => {
    const p = [[2.4, Y], [3.5, Y], [3.35, 2.2], [3.05, 4.4], [2.2, 6.4], [0.9, 7.6], [1.7, 6.2], [2.3, 4.4], [2.45, 2.4]];
    b.across(T.team, p, 0, 2.6, { b: 0.14, widthAt: (z, y) => 1.05 - (y / 7.6) ** 2 * 0.55, crease: 0.4 });
    b.across(T.trim, [[3.4, Y], [3.75, Y], [3.5, 2.6], [3.2, 4.4], [3.02, 4.3], [3.3, 2.4]], 0, 1.1, { b: 0.08 });
    b.in(0, 0, 0, { ry: PI / 3 }, () => {
      b.cyl(T.trim, 0, Y, 3.0, 0.34, 1.0, { n: 9 });
      b.cyl(T.heat, 0, 1.45, 3.0, 0.24, 0.3, { n: 9, b: 0.06 });
    });
  });
  b.ball(T.lamp, 0, 4.9, 0, 1.15, { n: 16, m: 10 }); b.lathe(T.plate, 0, 3.6, 0, [[1.1, 0], [1.2, 0.3], [0.8, 0.5]], { n: 14, crease: 0.5 });
  const r = k.part('rings', b, [0, 4.9, 0], { type: 'spin', axis: 'y', speed: 1.1, when: 'always' });
  r.in(0, 0, 0, { rx: 0.5 }, () => r.tube(T.trim, circle(1.75, 20).map(([x, z]) => [x, 0, z]), 0.13, { n: 5, closed: true }));
  r.in(0, 0, 0, { rx: -0.9, rz: 0.4 }, () => r.tube(T.steel, circle(1.45, 18).map(([x, z]) => [x, 0, z]), 0.09, { n: 5, closed: true }));
}

export const DEFENCE = {
  pd1: { solmark: solFencepost, varn: varnSlit, tidewright: tideBollard },
  pd2: { solmark: solGatehouse, varn: varnKeep, tidewright: tideBattery },
  aa1: { solmark: solVane, varn: varnFlue, tidewright: tideRigging },
  arty2: { solmark: solLongAcre, varn: varnMountainGun, tidewright: tideLongNine },
  shield2: { solmark: solSunshade, varn: varnSlabShield, tidewright: tideSeaWall },
};
