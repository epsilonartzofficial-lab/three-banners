// The Forsworn: people remade by the Byonders. No wheels, no turrets, no rivets.
// White ceramic over dark sinew, long limbs, bowed faceless heads split by one violet slit, and cloth in the owner's colour.
import { PI, circle } from './style.js';
import { mat } from './kit.js';
import { legs } from './walkers.js';

const BONE = mat('#dcd5c6'), BONE_DARK = mat('#a79d90'), SINEW = mat('#33293c'), CORD = mat('#4b3b54'), VOID = mat('#17111d');
const CLOTH = mat('#5d4b68', { team: 1 }), CLOTH_DARK = mat('#3f3249', { team: 0.8 });
const LIGHT = mat('#b266ff', { glow: 0.95 }), HEART = mat('#d9a8ff', { glow: 1 }), EMBER = mat('#a058ee', { glow: 0.8 });
const ROOT = mat('#4a4150'), ROOT_DARK = mat('#2c2533');

// ------------------------------------------------------------------ anatomy helpers
// A curved ceramic plate wrapped round a vertical limb. Stations: [x, y, z, rx, rz, from, to]; angle 0 faces +Z, positive towards +X.
function shell(s, m, stations, { n = 6, t = 0.1, crease = 0.7, edges = [] } = {}) {
  const rings = stations.map(([x, y, z, rx, rz, a0, a1]) => {
    const at = (a, off) => [x + Math.sin(a) * (rx - off), y, z + Math.cos(a) * (rz - off)], ring = [];
    for (let i = 0; i <= n; i++) ring.push(at(a0 + (a1 - a0) * i / n, 0));
    for (let i = n; i >= 0; i--) ring.push(at(a0 + (a1 - a0) * i / n, t));
    return ring;
  });
  // the two long edges of the plate catch the light
  return s.loft(m, rings, { crease, edges, band: (k, j) => (j === n || j === 2 * n + 1 ? 0.8 : 0) });
}
// A hanging strip of cloth. path: points, widths: one per point, face: which way the cloth looks.
function ribbon(s, m, path, widths, { face = [0, 0, 1], t = 0.05 } = {}) {
  const N = path.length;
  const rings = path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(N - 1, i + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    let side = [d[1] * face[2] - d[2] * face[1], d[2] * face[0] - d[0] * face[2], d[0] * face[1] - d[1] * face[0]];
    let l = Math.hypot(...side) || 1; side = side.map(v => v / l);
    let nrm = [side[1] * d[2] - side[2] * d[1], side[2] * d[0] - side[0] * d[2], side[0] * d[1] - side[1] * d[0]];
    l = Math.hypot(...nrm) || 1; nrm = nrm.map(v => v / l * t / 2);
    const w = widths[i] / 2, q = (u, v) => p.map((c, k) => c + side[k] * w * u + nrm[k] * v);
    return [q(1, 1), q(-1, 1), q(-1, -1), q(1, -1)];
  });
  return s.loft(m, rings, { crease: 0.5 });
}
// The face: a smooth mask with no features but the slit. One unit from chin to brow, origin at the top of the neck.
function mask(s, x, y, z, size, { bow = 0.45, n = 10 } = {}) {
  s.in(x, y, z, { rx: bow, s: size }, () => {
    const at = (yy, rx, rz, zz) => circle(1, n, PI / 2).map(([a, b]) => [a * rx, yy, zz + b * rz]);
    s.loft(BONE, [at(-0.12, 0.09, 0.1, 0.24), at(0.12, 0.24, 0.27, 0.14), at(0.45, 0.35, 0.42, 0.06), at(0.8, 0.37, 0.5, -0.04),
      at(1.06, 0.27, 0.44, -0.16), at(1.2, 0.09, 0.2, -0.3)], { crease: 0.62 });
    const slit = [[0, -0.04, 0.36], [0, 0.12, 0.42], [0, 0.45, 0.49], [0, 0.8, 0.47], [0, 1.02, 0.31]];
    ribbon(s, VOID, slit, [0.05, 0.16, 0.2, 0.17, 0.04], { t: 0.05 });
    ribbon(s, LIGHT, slit.map(p => [p[0], p[1], p[2] + 0.03]), [0.02, 0.08, 0.1, 0.08, 0.02], { t: 0.05 });
    // plates lapped over the back of the skull
    s.mir(() => shell(s, BONE_DARK, [[0, 0.1, 0, 0.28, 0.3, 1.5, 2.6], [0, 0.5, 0, 0.43, 0.5, 1.35, 2.8], [0, 0.95, -0.1, 0.38, 0.5, 1.6, 2.9]],
      { n: 3, t: 0.06 }));
  });
}
// Shoulder armour: a cap and `lames` lapped plates below it. Each one starts inside the plate above and flares out past it.
function pauldron(s, x, y, z, r, lames, { n = 7, t = r * 0.09, point = 0.5 } = {}) {
  shell(s, BONE, [[x - r * 0.3, y + r * 0.62, z, r * 0.3, r * 0.4, -0.5, PI + 0.5],
    [x - r * 0.12, y + r * 0.42, z, r * 0.74, r * 0.88, -0.4, PI + 0.4], [x, y, z, r, r * 1.08, -0.25, PI + 0.25],
    [x + r * 0.03, y - r * 0.34, z, r * 1.12, r * 1.14, -0.05, PI + 0.05]], { n, t, crease: 0.55 });
  for (let i = 0; i < lames; i++) {
    const top = y - r * (0.2 + i * 0.44), last = i === lames - 1, a = 0.05 + i * 0.08;
    shell(s, i % 2 ? BONE : BONE_DARK, [[x, top, z, r * 0.92, r * 0.96, a, PI - a],
      [x + r * 0.05, top - r * 0.62, z, r * 1.08, r * 1.08, a + 0.1, PI - a - 0.1],
      ...(last ? [[x + r * 0.03, top - r * (0.62 + point), z, r * 1.0, r * 0.9, 1.25, PI - 1.25]] : [])], { n, t, crease: 0.55 });
  }
}
// Draw in the coordinates of the whole body although the part has its own pivot.
const placed = (part, pivot, fn) => part.in(-pivot[0], -pivot[1], -pivot[2], {}, fn);

// ------------------------------------------------------------------ Penitent: the soldier, 5 units
function penitent(k) {
  const p = k.part('pelvis');
  p.tube(SINEW, [[0, 2.35, 0], [0, 2.95, 0.02]], [0.36, 0.26], { n: 8 });
  p.mir(() => shell(p, BONE, [[0, 2.15, 0, 0.5, 0.42, 0.7, 2.1], [0, 2.62, 0, 0.46, 0.38, 0.5, 2.5], [0, 2.8, 0, 0.36, 0.3, 0.8, 2.2]],
    { n: 4, t: 0.07 }));
  // tabard and train: cloth in the owner's colour, torn at the hem
  ribbon(p, CLOTH, [[0, 2.75, 0.4], [0, 2.2, 0.5], [0.02, 1.5, 0.52], [0.04, 0.95, 0.46]], [0.34, 0.44, 0.46, 0.3]);
  p.mir(s => {
    ribbon(p, CLOTH, [[0.22, 2.72, -0.34], [0.26, 2.1, -0.52], [0.3, 1.3, -0.66], [0.3, 0.55 + s * 0.14, -0.8]], [0.4, 0.5, 0.5, 0.26],
      { face: [0, 0, -1] });
    ribbon(p, CLOTH_DARK, [[0.46, 2.5, 0.1], [0.56, 1.95, 0.12], [0.58, 1.55, 0.1]], [0.2, 0.24, 0.1], { face: [1, 0, 0] });
  });
  legs(k, p, [0.3, 2.42, 0], [0.07, -1.12, 0.12], { swing: 0.5, bend: 0.34, lift: 0.2 }, (a, b) => {
    a.tube(SINEW, [[0, 0.05, 0], [0.05, -0.5, 0.1], [0.07, -1.12, 0.12]], [0.19, 0.18, 0.1], { n: 6 });
    shell(a, BONE, [[0.02, -0.12, 0.02, 0.2, 0.22, -0.3, 1.2], [0.05, -0.5, 0.09, 0.25, 0.25, -0.8, 1.7],
      [0.07, -0.95, 0.12, 0.15, 0.17, -0.3, 0.9]], { n: 3, t: 0.05 });
    b.tube(SINEW, [[0, 0, 0], [0, -0.55, -0.08], [0, -1.18, -0.1]], [0.1, 0.12, 0.06], { n: 6 });
    shell(b, BONE, [[0, 0.16, 0.06, 0.08, 0.12, -0.6, 0.6], [0, -0.06, 0.03, 0.16, 0.17, -1.2, 1.2], [0, -0.5, -0.06, 0.17, 0.17, -1.3, 1.3],
      [0, -1.02, -0.09, 0.1, 0.11, -0.8, 0.8]], { n: 3, t: 0.05 });
    b.across(BONE_DARK, [[-0.26, -1.3], [0.44, -1.3], [0.3, -1.2], [0.02, -1.06], [-0.2, -1.12]], 0, 0.22, { b: 0.03 });
  });
  const tp = [0, 2.85, 0], t = k.part('torso', p, tp, { type: 'arm', phase: PI / 2, swing: 0.05 });
  placed(t, tp, () => {
    t.tube(SINEW, [[0, 2.75, 0], [0, 3.2, 0.02], [0, 3.7, 0.0], [0, 4.0, 0.12]], [0.24, 0.3, 0.42, 0.16], { n: 8, sq: 0.8 });
    // breastplate in two halves, lit from behind
    ribbon(t, LIGHT, [[0, 3.05, 0.27], [0, 3.4, 0.36], [0, 3.8, 0.36]], [0.04, 0.12, 0.06]);
    t.mir(() => {
      shell(t, BONE, [[0, 3.02, 0, 0.36, 0.34, 0.25, 1.2], [0, 3.4, 0, 0.5, 0.44, 0.14, 1.7], [0, 3.82, 0.02, 0.5, 0.42, 0.18, 1.7],
        [0, 3.98, 0.04, 0.3, 0.3, 0.3, 1.5]], { n: 4, t: 0.07 });
    });
    for (let i = 0; i < 4; i++) t.box(BONE, 0, 3.0 + i * 0.24, -0.38 - i * 0.02, 0.14, 0.14, 0.16, { b: 0.02 });
    // mantle over the shoulders: the mark you see from above
    shell(t, CLOTH, [[0, 4.12, -0.04, 0.3, 0.26, 0.9, 2 * PI - 0.9], [0, 3.98, -0.04, 0.74, 0.44, 0.75, 2 * PI - 0.75],
      [0, 3.62, -0.06, 0.86, 0.54, 0.95, 2 * PI - 0.95]], { n: 9, t: 0.06, crease: 0.5 });
    t.mir(() => pauldron(t, 0.76, 3.86, 0, 0.3, 1, { n: 4, t: 0.05 }));
    t.lathe(CORD, 0, 3.86, 0, [[0.42, 0], [0.12, 0.3]], { n: 8 });
    t.tube(SINEW, [[0, 3.9, 0.06], [0, 4.2, 0.26]], [0.15, 0.12], { n: 6 }); mask(t, 0, 4.12, 0.3, 0.64, { n: 8 });
  });
  const lp = [-0.72, 3.8, 0], l = k.part('lance', t, [lp[0], lp[1] - tp[1], 0], { type: 'recoil', weapon: 0, dist: 0.32 });
  placed(l, lp, () => {
    l.tube(SINEW, [[-0.72, 3.8, 0], [-0.86, 3.15, -0.18], [-0.8, 2.98, 0.5]], [0.15, 0.1, 0.08], { n: 6 });
    shell(l, BONE, [[-0.76, 3.66, -0.02, 0.16, 0.18, -2.6, 0.2], [-0.82, 3.3, -0.14, 0.15, 0.17, -2.6, 0.2]], { n: 3, t: 0.05 });
    // the lance has no trigger; the forearm ends in it
    l.tube(BONE_DARK, [[-0.8, 2.98, -1.25], [-0.8, 2.98, -0.5], [-0.8, 2.98, 0.7]], [0.02, 0.09, 0.09], { n: 6 });
    for (const q of [1, -1]) l.across(BONE, [[0.3, 2.98 + q * 0.05], [0.5, 2.98 + q * 0.24], [1.5, 2.98 + q * 0.14], [2.25, 2.98 + q * 0.05],
      [1.4, 2.98 + q * 0.045]], -0.8, 0.12, { b: 0.02 });
    l.tube(LIGHT, [[-0.8, 2.98, 0.6], [-0.8, 2.98, 2.0]], [0.05, 0.03], { n: 5 });
    ribbon(l, CLOTH, [[-0.8, 2.9, -0.5], [-0.82, 2.5, -0.6], [-0.8, 2.15, -0.62]], [0.2, 0.22, 0.08], { face: [1, 0, 0] });
    k.muzzle(0, l, -0.8, 2.98, 2.3);
  });
  const ap = [0.72, 3.8, 0], a = k.part('arm', t, [ap[0], ap[1] - tp[1], 0], { type: 'arm', phase: PI, swing: 0.4 });
  placed(a, ap, () => {
    a.tube(SINEW, [[0.72, 3.8, 0], [0.88, 3.1, -0.08], [0.86, 2.35, 0.2]], [0.15, 0.1, 0.06], { n: 6 });
    shell(a, BONE, [[0.86, 3.12, -0.06, 0.12, 0.14, -0.4, 3.0], [0.88, 2.85, 0.0, 0.16, 0.18, -0.6, 3.2], [0.86, 2.48, 0.14, 0.1, 0.11, 0, 2.8]],
      { n: 3, t: 0.05 });
    for (let i = 0; i < 3; i++) a.tube(BONE_DARK, [[0.86, 2.36, 0.14 + i * 0.06], [0.88, 2.14, 0.16 + i * 0.08], [0.82, 1.98, 0.2 + i * 0.07]],
      [0.035, 0.028, 0.01], { n: 4 });
  });
}

// ------------------------------------------------------------------ Absolver (id: revenant), the hunter, 6.5 units
function revenant(k) {
  const p = k.part('pelvis');
  p.tube(SINEW, [[0, 3.0, 0], [0, 3.7, 0.1]], [0.4, 0.26], { n: 8 });
  p.mir(() => {
    shell(p, BONE, [[0, 2.8, 0, 0.44, 0.42, 1.0, 2.0], [0, 3.3, 0, 0.56, 0.46, 0.6, 2.5], [0, 3.6, 0, 0.36, 0.3, 0.9, 2.2]], { n: 4, t: 0.08 });
    ribbon(p, CLOTH, [[0.34, 3.3, -0.36], [0.5, 2.6, -0.95], [0.62, 1.9, -1.35], [0.7, 1.3, -1.9]], [0.44, 0.62, 0.56, 0.1], { face: [0, 0.4, -1] });
  });
  ribbon(p, CLOTH_DARK, [[0, 3.4, 0.42], [0, 2.7, 0.56], [0, 2.0, 0.5]], [0.3, 0.36, 0.06]);
  // the leg bends twice, like a dog's
  legs(k, p, [0.38, 3.15, 0], [0.14, -1.25, 0.55], { swing: 0.62, bend: 0.46, lift: 0.34 }, (a, b) => {
    a.tube(SINEW, [[0, 0.05, 0], [0.08, -0.6, 0.32], [0.14, -1.25, 0.55]], [0.24, 0.22, 0.12], { n: 6 });
    shell(a, BONE, [[0.02, -0.1, 0.06, 0.24, 0.26, -0.3, 1.3], [0.08, -0.6, 0.32, 0.3, 0.28, -0.9, 1.8], [0.13, -1.05, 0.5, 0.18, 0.2, -0.4, 1.0]],
      { n: 3, t: 0.06 });
    b.tube(SINEW, [[0, 0, 0], [0.02, -0.72, -0.78], [0.02, -1.78, -0.42]], [0.13, 0.12, 0.07], { n: 6 });
    b.ball(BONE, 0, 0, 0.04, 0.17, { n: 7, m: 4 });
    b.across(BONE, [[0.12, 0.3], [0.2, -0.08], [-0.55, -0.78], [-0.95, -0.72], [-0.62, -0.5]], 0, 0.2, { b: 0.04 });
    shell(b, BONE, [[0.02, -0.8, -0.74, 0.14, 0.16, -1.2, 1.2], [0.02, -1.2, -0.62, 0.15, 0.16, -1.3, 1.3],
      [0.02, -1.6, -0.46, 0.1, 0.1, -0.9, 0.9]], { n: 3, t: 0.05 });
    b.mir(() => b.tube(BONE_DARK, [[0.02, -1.72, -0.44], [0.12, -1.78, -0.05], [0.18, -1.88, 0.32]], [0.09, 0.07, 0.02], { n: 5 }));
    b.tube(BONE_DARK, [[0.02, -1.72, -0.44], [0.02, -1.86, -0.78]], [0.08, 0.02], { n: 5 });
  });
  const tp = [0, 3.6, 0.05], t = k.part('torso', p, tp, { type: 'arm', phase: PI / 2, swing: 0.07 });
  placed(t, tp, () => {
    // runs bent forward, ribs open
    t.tube(SINEW, [[0, 3.5, 0.02], [0, 4.1, 0.2], [0, 4.7, 0.4], [0, 5.2, 0.62]], [0.24, 0.3, 0.4, 0.17], { n: 8 });
    t.ball(HEART, 0, 4.6, 0.62, 0.24, { n: 7, m: 4 });
    for (let i = 0; i < 4; i++) t.mir(() => {
      const y = 4.06 + i * 0.26, z = 0.2 + i * 0.09, r = 0.42 + i * 0.05;
      t.tube(BONE, [[0.05, y + 0.12, z - 0.42], [r * 0.9, y + 0.1, z - 0.2], [r * 1.05, y, z + 0.18], [r * 0.34, y - 0.12, z + 0.5]],
        [0.06, 0.07, 0.065, 0.02], { n: 4 });
    });
    for (let i = 0; i < 5; i++) t.across(BONE, [[-0.3, 0], [0, -0.06], [0, 0.12]].map(([z, y]) => [z - 0.12 + i * 0.085, 3.74 + i * 0.27 + y]), 0,
      0.14, { b: 0.02 });
    t.mir(() => pauldron(t, 0.76, 5.16, 0.42, 0.34, 1, { n: 4, t: 0.055 })); t.lathe(CORD, 0, 5.12, 0.38, [[0.45, 0], [0.12, 0.32]], { n: 8 });
    shell(t, CLOTH, [[0, 5.42, 0.38, 0.32, 0.26, 1.1, 2 * PI - 1.1], [0, 5.26, 0.32, 0.72, 0.52, 0.95, 2 * PI - 0.95],
      [0, 4.86, 0.16, 0.74, 0.62, 1.2, 2 * PI - 1.2]], { n: 8, t: 0.06, crease: 0.5 });
    t.mir(() => ribbon(t, CLOTH, [[0.3, 4.95, -0.4], [0.42, 4.4, -0.8], [0.5, 3.7, -1.15], [0.62, 3.0, -1.6]], [0.5, 0.54, 0.44, 0.06],
      { face: [0, 0.3, -1] }));
    // five quills in an unfinished ring behind the head
    for (let i = 0; i < 5; i++) {
      const q = (i - 2) * 0.5 + 0.12, c = Math.cos(q), n = Math.sin(q);
      t.tube(BONE, [[n * 0.2, 4.95 + c * 0.1, -0.05], [n * 0.8, 5.05 + c * 0.75, -0.42], [n * 1.05, 5.0 + c * 1.48, -0.5]], [0.08, 0.07, 0.01],
        { n: 4 });
      if (i !== 3) t.bar(LIGHT, [n * 0.72, 5.03 + c * 0.6, -0.27], [n * 0.95, 5.02 + c * 1.1, -0.38], 0.03);
    }
    t.tube(SINEW, [[0, 5.1, 0.55], [0, 5.35, 0.95]], [0.16, 0.12], { n: 6 }); mask(t, 0, 5.22, 0.98, 0.68, { bow: 0.3, n: 8 });
  });
  for (const s of [1, -1]) {
    const ap = [0.8 * s, 5.05, 0.42], a = k.part(s > 0 ? 'bladeL' : 'bladeR', t, [ap[0], ap[1] - tp[1], ap[2] - tp[2]],
      { type: 'arm', phase: s > 0 ? PI : 0, swing: 0.42 });
    placed(a, ap, () => a.in(0, 0, 0, { sx: s, sy: 1, sz: 1 }, () => {
      a.tube(SINEW, [[0.8, 5.05, 0.42], [1.16, 4.2, 0.1], [1.08, 3.75, 0.85]], [0.18, 0.12, 0.09], { n: 6 });
      shell(a, BONE, [[0.88, 4.86, 0.36, 0.17, 0.2, -0.3, 3.2], [1.0, 4.5, 0.22, 0.19, 0.2, -0.3, 3.2], [1.12, 4.22, 0.12, 0.12, 0.13, 0.1, 2.9]],
        { n: 3, t: 0.05 });
      // blade grows out of the forearm and past the hand
      a.across(BONE, [[-0.75, 4.75], [0.05, 4.32], [0.9, 3.95], [1.7, 3.5], [2.35, 2.75], [1.5, 3.2], [0.7, 3.5], [0.0, 3.96]], 1.12, 0.13,
        { b: 0.035 });
      a.across(LIGHT, [[0.3, 3.98], [1.1, 3.62], [1.75, 3.2], [1.05, 3.5], [0.3, 3.84]], 1.12, 0.155, { b: 0 });
      k.muzzle(0, a, 1.12, 2.85, 2.3);
    }));
  }
}

// ------------------------------------------------------------------ Votive Spire: a thorn that has opened, 17 units
function votive(k) {
  const b = k.part('base');
  b.up(ROOT_DARK, circle(3.95, 9, 0.2), -3, 3.35, { b: 0.2 }); b.up(ROOT, circle(3.1, 9, 0.5), 0.3, 0.5, { b: 0.2, grow: 0.86 });
  // roots gripping the ground
  b.spin(9, i => {
    const o = (i % 3) * 0.18;
    b.tube(i % 2 ? SINEW : CORD, [[0, 2.6, 1.0], [0.1, 1.25, 1.9 + o], [-0.1, 0.62, 2.9], [0.12, 0.2, 3.7]], [0.42, 0.36, 0.26, 0.06], { n: 6 });
  });
  // the split thorn: one blade stands to its full height, the four round it have peeled away and curl out at the tip
  const blade = (len, open, m) => {
    const st = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10, shut = 1.75 + Math.sin(Math.min(1, u * 1.9) * PI * 0.62) * 0.95,
        r = shut * (1 - u) ** 0.55 * (open ? 0.55 : 1) + (open ? shut * 0.45 * (1 - u * 0.3) + open * u ** 2.6 : 0) + 0.04;
      const half = Math.min(0.58, 1.35 * (1 - u ** 1.7) / r) + 0.015;
      st.push([0, 0.7 + len * u, 0, r, r, -half, half]);
    }
    shell(b, m, st, { n: 4, t: 0.2, crease: 0.5 });
    // the tall one carries the same slit as their faces
    if (!open) for (const [mm, w, out] of [[VOID, 0.62, 0.0], [LIGHT, 0.34, 0.05]]) ribbon(b, mm, st.slice(3, 9).map(q => [0, q[1], q[4] + out]),
      [0.05, 0.7, 1, 0.9, 0.6, 0.05].map(v => v * w), { t: 0.08 });
  };
  const LEN = [16.2, 10.4, 12.6, 9.6, 11.6], OPEN = [0, 2.5, 1.5, 2.9, 1.9];
  b.spin(5, i => {
    blade(LEN[i], OPEN[i], BONE);
    if (OPEN[i]) ribbon(b, EMBER, [[0, 3.0, 2.38], [0, 6.0, 1.9], [0, LEN[i] - 1.4, 1.5]], [0.1, 0.5, 0.05], { face: [0, 0, -1], t: 0.06 });
    b.in(0, 0, 0, { ry: PI / 5 }, () => {
      b.tube(CORD, [[0, 0.8, 1.5], [0, 3.4, 2.1], [0, 6.0, 1.5], [0, 8.0 + (i % 2), 0.8]], [0.2, 0.17, 0.12, 0.03], { n: 5 });
      b.across(BONE_DARK, [[1.5, 0.9], [2.7, 1.0], [3.0, 2.2], [3.6, 3.3 + (i % 2) * 0.8], [2.7, 2.8], [1.8, 2.0]], 0, 0.36, { b: 0.08 });
    });
  });
  // votive cloths tied round the stem by those who come out of it
  b.spin(5, i => {
    const y = 4.6, r = 2.72;
    ribbon(b, CLOTH, [[0, y, r + 0.05], [0.05, y - 1.0, r + 0.42], [-0.05, y - 2.2, r + 0.6], [0.1, y - 3.2 - (i % 3) * 0.25, r + 0.82]],
      [1.7, 2.0, 1.9, 0.6]);
  });
  b.lathe(CLOTH, 0, 4.4, 0, [[2.74, 0], [2.88, 0.2], [2.78, 0.62], [2.6, 0.6], [2.6, 0.02]], { n: 15, capA: false, capB: false });
  b.tube(SINEW, [[0, 0.6, 0], [0, 4.2, 0]], [1.4, 0.5], { n: 9 });
  b.lathe(EMBER, 0, 0.8, 0, [[1.62, 0], [1.4, 0.3]], { n: 10, capA: false, capB: false });
  const h = k.part('heart', b, [0, 7.0, 0], { type: 'spin', axis: 'y', speed: 0.6, when: 'always' });
  h.lathe(HEART, 0, -2.6, 0, [[0, 0], [0.62, 1.8], [0.74, 2.7], [0.4, 4.4], [0, 6.4]], { n: 6, crease: 0 });
  h.spin(3, () => h.tube(BONE, [[0, -1.5, 0.95], [0.5, 0, 1.05], [0.2, 1.4, 0.8]], [0.02, 0.09, 0.02], { n: 4 }));
  const r = k.part('shards', b, [0, 12.2, 0], { type: 'spin', axis: 'y', speed: -0.35, when: 'always' });
  r.spin(6, i => {
    if (i !== 4) r.in(0, (i % 3) * 0.35, 2.5, { rx: 0.25, rz: 0.2 }, () => {
      r.lathe(i % 2 ? CLOTH : BONE, 0, -0.7, 0, [[0, 0], [0.24, 0.6], [0, 1.7]], { n: 4, crease: 0 });
    });
  });
}

// ------------------------------------------------------------------ Hierarch: one soldier, 34 units
function hierarch(k) {
  const p = k.part('pelvis');
  p.tube(SINEW, [[0, 16.0, 0], [0, 17.4, 0], [0, 19.2, 0.1]], [1.5, 2.1, 1.45], { n: 12 }); p.mir(() => {
    // hip plates, three deep
    for (let i = 0; i < 3; i++) shell(p, i === 1 ? BONE_DARK : BONE,
      [[0, 15.0 - i * 1.5, 0, 2.6 + i * 0.32, 2.1 + i * 0.2, 0.9 + i * 0.12, 2.1 - i * 0.1],
      [0, 16.8 - i * 1.0, 0, 2.7 + i * 0.2, 2.25 + i * 0.1, 0.62 + i * 0.12, 2.5 - i * 0.12],
      [0, 18.6 - i * 1.0, 0, 2.05 + i * 0.2, 1.8 + i * 0.1, 0.7 + i * 0.12, 2.3 - i * 0.12]], { n: 6, t: 0.2 });
    ribbon(p, CLOTH, [[2.5, 16.4, 0.7], [3.3, 13.4, 0.9], [3.5, 10.2, 0.8], [3.5, 7.6, 0.6]], [1.0, 1.3, 1.2, 0.3], { face: [1, 0, 0], t: 0.12 });
    ribbon(p, CLOTH_DARK, [[2.6, 16.2, -0.9], [3.4, 12.6, -1.3], [3.7, 8.8, -1.5], [3.7, 6.4, -1.5]], [0.9, 1.2, 1.1, 0.2],
      { face: [1, 0, 0], t: 0.12 });
    // robe behind: long torn panels
    ribbon(p, CLOTH, [[0.75, 17.8, -1.9], [0.95, 14.0, -2.9], [1.15, 9.0, -3.7], [1.2, 4.6, -4.3], [1.25, 2.0, -4.9]], [1.5, 1.95, 2.1, 1.7, 0.3],
      { face: [0, 0, -1], t: 0.14 });
    ribbon(p, CLOTH_DARK, [[2.0, 17.2, -1.5], [2.5, 13.0, -2.5], [2.9, 8.0, -3.3], [3.1, 4.8, -3.8]], [1.1, 1.5, 1.5, 0.3],
      { face: [0.5, 0, -1], t: 0.14 });
  });
  // tabard in front: one wide cloth with the broken ring on it, two narrow ones over it
  ribbon(p, CLOTH, [[0, 18.2, 1.75], [0, 15.2, 2.75], [0, 11.0, 3.2], [0, 7.4, 3.1], [0, 5.0, 2.9]], [1.7, 2.3, 2.5, 2.3, 0.5], { t: 0.14 });
  p.mir(s => ribbon(p, BONE_DARK, [[1.25, 18.0, 1.75], [1.45, 14.6, 2.75], [1.55, 11.4 - s * 0.8, 3.05]], [0.34, 0.36, 0.3], { t: 0.12 }));
  for (let i = 0; i < 9; i++) {
    if (i === 1) continue;
    const a = i / 10 * 2 * PI + 0.5, c = a + 0.5;
    p.bar(BONE, [Math.cos(a) * 0.78, 12.4 + Math.sin(a) * 0.78, 3.2 - Math.sin(a) * 0.08],
      [Math.cos(c) * 0.78, 12.4 + Math.sin(c) * 0.78, 3.2 - Math.sin(c) * 0.08], 0.09);
  }
  p.bar(LIGHT, [0, 11.8, 3.24], [0, 13.0, 3.16], 0.1);
  p.tube(CORD, circle(1, 16).map(([a, b]) => [a * 2.15, 18.0 + b * 0.12, b * 1.95]), 0.2, { n: 5, closed: true });

  legs(k, p, [1.75, 17.0, 0], [0.55, -7.9, 0.9], { swing: 0.3, bend: 0.2, lift: 1.1 }, (a, b) => {
    a.tube(SINEW, [[0, 0.5, 0], [0.2, -2.4, 0.45], [0.42, -5.4, 0.8], [0.55, -7.9, 0.9]], [1.05, 1.15, 0.8, 0.55], { n: 10 });
    for (const [q, r] of [[2.3, 1.0], [3.1, 1.05], [3.9, 1.0], [-0.6, 1.1]]) a.tube(CORD,
      [[Math.sin(q) * 0.5, 0, Math.cos(q) * 0.5], [0.2 + Math.sin(q) * r, -2.6, 0.45 + Math.cos(q) * r],
      [0.42 + Math.sin(q) * 0.7, -5.4, 0.8 + Math.cos(q) * 0.7], [0.55, -7.7, 0.8 + Math.cos(q) * 0.3]], [0.16, 0.24, 0.17, 0.08], { n: 5 });
    shell(a, BONE, [[0.05, -0.5, 0.1, 1.15, 1.2, 0.1, 1.5], [0.18, -2.2, 0.4, 1.42, 1.45, -0.8, 1.9], [0.32, -4.2, 0.65, 1.25, 1.3, -0.95, 1.9],
      [0.48, -6.4, 0.85, 0.85, 0.95, -0.5, 1.3], [0.52, -7.0, 0.88, 0.7, 0.8, -0.1, 0.8]], { n: 7, t: 0.16 });
    shell(a, BONE_DARK, [[0.2, -2.0, 0.4, 1.35, 1.35, 2.15, 3.3], [0.32, -4.2, 0.65, 1.2, 1.2, 2.1, 3.6], [0.44, -5.8, 0.8, 0.85, 0.85, 2.4, 3.3]],
      { n: 4, t: 0.14 });
    ribbon(a, LIGHT, [[-0.62, -2.4, 1.5], [-0.56, -4.0, 1.62], [-0.2, -5.6, 1.5]], [0.05, 0.14, 0.05], { face: [-0.6, 0, 1], t: 0.12 });
    b.ball(SINEW, 0, 0, 0, 0.72, { n: 10, m: 6 });
    b.tube(SINEW, [[0, 0, 0], [0.08, -2.6, -0.75], [0.1, -5.6, -0.9], [0.1, -7.8, -0.9]], [0.6, 0.85, 0.48, 0.4], { n: 9 });
    b.tube(CORD, [[0, -0.6, -0.5], [0.1, -2.8, -1.65], [0.1, -5.8, -1.35], [0.1, -7.9, -1.35]], [0.14, 0.26, 0.14, 0.12], { n: 5 });
    // greave runs up past the knee into a crest
    shell(b, BONE, [[0, 1.9, 0.75, 0.12, 0.3, -0.7, 0.7], [0, 0.8, 0.35, 0.66, 0.8, -1.0, 1.0], [0, -0.4, 0.05, 0.95, 1.0, -1.35, 1.35],
      [0.08, -2.6, -0.6, 1.08, 1.15, -1.45, 1.45], [0.1, -5.2, -0.85, 0.72, 0.85, -1.3, 1.3], [0.1, -7.2, -0.9, 0.62, 0.7, -0.9, 0.9]],
      { n: 8, t: 0.15 });
    b.across(BONE_DARK, [[1.05, 1.0], [1.35, -0.4], [0.75, -2.6], [0.15, -5.0], [0.0, -5.0], [0.5, -2.6], [0.9, -0.4]], 0.04, 0.2, { b: 0.05 });
    // foot: heel spur, arch and three long toes, soles on the ground
    b.across(BONE, [[-1.5, -9.05], [-0.6, -9.05], [0.6, -8.7], [0.5, -8.1], [-0.4, -7.35], [-1.25, -7.5], [-1.9, -8.4]], 0.1, 1.0, { b: 0.14 });
    for (const q of [-0.62, 0, 0.62]) {
      b.tube(BONE, [[0.1 + q * 0.4, -8.1, 0.0], [0.1 + q, -8.45, 1.2], [0.1 + q * 1.45, -8.92, 2.5 - Math.abs(q) * 0.7]], [0.36, 0.3, 0.06],
        { n: 6 });
    }
  });
  const footL = k.parts.find(q => q.name === 'shinL'), footR = k.parts.find(q => q.name === 'shinR');
  k.muzzle(2, footL, 0.1, -9.0, 1.4);
  k.muzzle(2, footR, -0.1, -9.0, 1.4);

  const tp = [0, 18.8, 0.1], t = k.part('torso', p, tp, { type: 'yaw', weapon: 0 });
  placed(t, tp, () => {
    // belly of bare cords, too thin for what it carries
    t.tube(SINEW, [[0, 18.4, 0.1], [0, 20.0, 0.25], [0, 21.6, 0.15], [0, 23.0, -0.3]], [1.4, 1.1, 1.3, 1.5], { n: 10 });
    for (let i = 0; i < 8; i++) {
      const q = i / 8 * 2 * PI + 0.3;
      t.tube(CORD, [[Math.sin(q) * 1.35, 18.5, 0.1 + Math.cos(q) * 1.3], [Math.sin(q) * 1.1, 20.2, 0.25 + Math.cos(q) * 1.1],
        [Math.sin(q) * 1.75, 22.4, Math.cos(q) * 1.4]], [0.2, 0.24, 0.16], { n: 5 });
    }
    // the light in the chest and the dark behind it
    t.lathe(HEART, 0, 22.3, 0.35, [[0, 0], [0.9, 1.1], [1.15, 2.2], [0.7, 3.6], [0, 4.6]], { n: 9, crease: 0.3 });
    shell(t, VOID, [[0, 21.9, 0, 1.6, 1.4, 1.5, 2 * PI - 1.5], [0, 24.0, 0, 2.55, 2.0, 1.25, 2 * PI - 1.25],
      [0, 26.6, 0, 2.7, 1.9, 1.25, 2 * PI - 1.25]], { n: 12, t: 0.25 });
    for (let i = 0; i < 7; i++) t.mir(() => {
      const y = 21.9 + i * 0.68, r = 1.75 + Math.sin((i + 1.2) / 8 * PI) * 1.35, z = 1.45 + Math.sin((i + 1) / 8 * PI) * 0.85,
        gap = 0.42 + (i < 2 ? 0.5 : 0.1);
      t.tube(BONE, [[0.25, y + 0.75, -1.9], [r * 0.75, y + 0.8, -z * 0.82], [r * 1.06, y + 0.35, -0.1], [r * 0.86, y - 0.12, z * 0.72],
        [gap, y - 0.35, z * 1.08]], [0.2, 0.26, 0.27, 0.23, 0.07], { n: 6, sq: 0.7 });
    });
    // spine
    for (let i = 0; i < 12; i++) {
      const y = 18.7 + i * 0.74, z = -1.35 - Math.sin(i / 11 * PI) * 0.6;
      t.across(BONE, [[z + 0.35, y], [z - 0.3, y - 0.12], [z - 0.95 - (i % 3 === 1 ? 0.35 : 0), y - 0.42], [z - 0.5, y + 0.34],
        [z + 0.35, y + 0.42]], 0, 0.5, { b: 0.07 });
      t.mir(() => t.bar(BONE_DARK, [0.2, y + 0.15, z], [0.75, y + 0.05, z + 0.1], 0.12));
    }
    // collar bones, throat, shoulders
    t.tube(SINEW, [[0, 26.4, -0.4], [0, 27.6, 0.1], [0, 28.8, 1.0]], [1.7, 0.95, 0.6], { n: 10 });
    t.mir(() => {
      t.tube(SINEW, [[0, 26.9, -0.4], [2.6, 27.1, -0.4], [4.7, 26.6, -0.1]], [1.2, 1.1, 1.0], { n: 9 });
      t.tube(BONE, [[0.3, 26.7, 1.55], [1.7, 27.3, 1.35], [3.6, 27.5, 0.6]], [0.2, 0.3, 0.2], { n: 6 });
      t.tube(CORD, [[0.5, 26.7, 1.2], [0.5, 27.9, 0.9], [0.35, 28.7, 1.1]], [0.2, 0.2, 0.12], { n: 5 });
    });
    // mantle: cloth over the shoulders and down the back, the owner's colour from above
    shell(t, CLOTH, [[0, 28.5, -0.3, 1.35, 1.2, 1.05, 2 * PI - 1.05], [0, 28.05, -0.4, 3.1, 1.9, 0.98, 2 * PI - 0.98],
      [0, 27.5, -0.45, 4.7, 2.35, 1.0, 2 * PI - 1.0], [0, 26.0, -0.5, 5.2, 2.7, 1.15, 2 * PI - 1.15],
      [0, 24.6, -0.55, 4.9, 2.95, 1.75, 2 * PI - 1.75]], { n: 18, t: 0.16, crease: 0.45 });
    t.lathe(CORD, 0, 27.2, -0.4, [[2.2, 0], [1.7, 0.9], [0.5, 1.5]], { n: 12 }); // closes the collar behind the neck
    for (const [x, len, w] of [[-3.4, 9.5, 1.5], [-1.7, 14.2, 1.8], [0, 12.0, 1.8], [1.7, 15.2, 1.8], [3.4, 10.4, 1.5]]) ribbon(t,
      Math.abs(x) === 1.7 ? CLOTH : CLOTH_DARK,
      [[x, 25.0, -3.1 + Math.abs(x) * 0.2], [x * 1.05, 25.0 - len * 0.35, -3.7 + Math.abs(x) * 0.12], [x * 1.1, 25.0 - len * 0.7, -4.4],
      [x * 1.12, 25.0 - len, -5.0]], [w, w * 1.05, w * 0.95, 0.25], { face: [0, 0, -1], t: 0.13 });
    // shoulder plates, and a horn on each
    t.mir(() => {
      pauldron(t, 5.0, 27.3, -0.1, 1.75, 2, { n: 9, point: 0.7 });
      t.tube(BONE, [[5.0, 28.0, -0.4], [5.9, 29.5, -0.8], [6.1, 31.2, -1.4]], [0.42, 0.26, 0.03], { n: 5 });
    });
    // straps with bone tallies, one for each battle
    t.mir(s => {
      for (let i = 0; i < 3; i++) {
        const x = 2.2 + i * 0.75, y = 25.2, l = 2.4 + ((i * 2 + (s > 0 ? 1 : 0)) % 3) * 0.8, z = 2.35 - i * 0.35;
        t.bar(VOID, [x, y, z], [x + 0.05, y - l, z + 0.15], 0.06);
        t.box(BONE, x + 0.05, y - l - 0.7, z + 0.15, 0.36, 0.72, 0.12, { b: 0.03 });
      }
    });
  });

  const hp = [0, 28.7, 1.0], h = k.part('head', t, hp.map((v, i) => v - tp[i]), { type: 'bob', amp: 0.08, speed: 0.7, when: 'always' });
  h.tube(SINEW, [[0, -0.4, -0.1], [0, 0.4, 0.3]], [0.62, 0.5], { n: 8 });
  mask(h, 0, 0.1, 0.35, 1.9, { bow: 0.42, n: 14 });
  h.mir(() => {
    h.tube(CORD, [[0.5, -0.3, -0.1], [0.75, 0.6, 0.2], [0.6, 1.5, 0.3]], [0.12, 0.13, 0.05], { n: 5 });
    h.tube(BONE, [[0.7, 1.3, 0.5], [1.15, 2.1, -0.4], [1.1, 2.9, -1.4]], [0.17, 0.13, 0.02], { n: 5 });
  });

  // the broken ring, held by nothing
  const op = [0, 29.7, -2.5], o = k.part('halo', t, op.map((v, i) => v - tp[i]), { type: 'spin', axis: 'z', speed: 0.12, when: 'always' });
  const arcPiece = (r, a0, a1, m, w, d, push = 0) => {
    const n = Math.max(3, Math.round((a1 - a0) * 8)), mid = (a0 + a1) / 2, dx = Math.cos(mid) * push, dy = Math.sin(mid) * push;
    o.loft(m, Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n, a = a0 + (a1 - a0) * u, f = 0.35 + 0.65 * Math.sin(Math.min(1, Math.min(u, 1 - u) * 5) * PI / 2), c = Math.cos(a),
        q = Math.sin(a);
      return [[r - w * 0.5 * f, 0, d * f], [r + w * 0.5 * f, 0, 0.3 * d * f], [r + w * 0.5 * f, 0, -0.3 * d * f],
        [r - w * 0.5 * f, 0, -d * f]].map(([R, , z]) => [c * R + dx, q * R + dy, z]);
    }), { crease: 0.3, band: (_, j) => (j === 1 ? 0.8 : 0) });
  };
  arcPiece(3.95, 0.35, 2.35, BONE, 0.62, 0.2);
  arcPiece(3.95, 2.52, 4.1, BONE, 0.62, 0.2);
  arcPiece(3.95, 4.3, 5.25, BONE, 0.62, 0.2);
  arcPiece(3.95, 5.5, 5.95, BONE_DARK, 0.55, 0.18, 0.3);
  arcPiece(3.45, 0.42, 2.28, LIGHT, 0.14, 0.09); arcPiece(3.45, 2.6, 4.02, LIGHT, 0.14, 0.09); arcPiece(3.45, 4.38, 5.17, LIGHT, 0.14, 0.09);
  // six needles point inward from the ring; the choir sings from their tips
  for (const a of [0.7, 1.36, 2.0, 2.9, 3.7, 4.75]) {
    const c = Math.cos(a), q = Math.sin(a);
    o.tube(BONE, [[c * 4.12, q * 4.12, -0.1], [c * 3.0, q * 3.0, 0.1], [c * 1.9, q * 1.9, 0.35]], [0.1, 0.17, 0.02], { n: 4 });
    o.ball(LIGHT, c * 2.9, q * 2.9, 0.3, 0.13, { n: 6, m: 4 });
    k.muzzle(1, o, c * 2.9, q * 2.9, 0.6);
  }

  // right arm: from the elbow down it is the lance
  const lp = [-5.1, 26.5, 0], l = k.part('lance', t, lp.map((v, i) => v - tp[i]), { type: 'pitch', weapon: 0 });
  placed(l, lp, () => {
    l.ball(SINEW, -5.1, 26.5, 0, 1.05, { n: 10, m: 6 });
    l.tube(SINEW, [[-5.1, 26.5, 0], [-6.0, 23.6, -0.9], [-6.4, 21.0, -1.6]], [0.9, 0.8, 0.55], { n: 9 });
    for (const q of [0.4, 2.0, 4.0]) l.tube(CORD,
      [[-5.3 + Math.sin(q) * 0.6, 25.8, Math.cos(q) * 0.6], [-6.0 + Math.sin(q) * 0.85, 23.6, -0.9 + Math.cos(q) * 0.85],
      [-6.4 + Math.sin(q) * 0.4, 21.2, -1.6 + Math.cos(q) * 0.4]], [0.12, 0.2, 0.1], { n: 5 });
    shell(l, BONE, [[-5.7, 24.6, -0.6, 0.95, 1.0, -2.7, 0.2], [-6.0, 23.4, -0.95, 1.08, 1.1, -2.9, 0.4], [-6.25, 21.9, -1.35, 0.8, 0.85, -2.5, 0]],
      { n: 6, t: 0.14 });
    l.ball(BONE_DARK, -6.4, 20.9, -1.6, 0.72, { n: 9, m: 5 });
    l.tube(SINEW, [[-6.4, 20.9, -1.6], [-6.4, 20.7, 0.6], [-6.4, 20.6, 2.6]], [0.55, 0.72, 0.42], { n: 9 });
    for (const q of [1.2, 2.6, 4.2, 5.4]) l.tube(CORD,
      [[-6.4 + Math.cos(q) * 0.4, 20.9 + Math.sin(q) * 0.4, -1.2], [-6.4 + Math.cos(q) * 0.8, 20.7 + Math.sin(q) * 0.8, 0.6],
      [-6.4 + Math.cos(q) * 0.36, 20.6 + Math.sin(q) * 0.36, 3.4]], [0.1, 0.17, 0.08], { n: 5 });
    // haft behind the elbow, two long tines in front with the beam between them
    l.tube(BONE, [[-6.4, 20.6, -5.6], [-6.4, 20.6, -3.6], [-6.4, 20.7, -1.8]], [0.04, 0.4, 0.3], { n: 6, crease: 0 });
    for (const q of [1, -1]) {
      l.across(BONE, [[0.2, 20.6 + q * 0.7], [2.0, 20.6 + q * 1.45], [4.2, 20.6 + q * 1.05], [9.0, 20.6 + q * 0.42], [9.9, 20.6 + q * 0.2],
        [4.2, 20.6 + q * 0.32], [2.4, 20.6 + q * 0.3]], -6.4, 0.72, { b: 0.1, widthAt: z => 1 - Math.max(0, z - 2) * 0.085 });
      l.across(BONE_DARK, [[1.4, 20.6 + q * 1.1], [2.4, 20.6 + q * 2.5], [3.0, 20.6 + q * 1.3]], -6.4, 0.26, { b: 0.05 });
    }
    l.tube(HEART, [[-6.4, 20.6, 2.2], [-6.4, 20.6, 5.0], [-6.4, 20.6, 9.5]], [0.3, 0.2, 0.05], { n: 6 });
    for (const z of [3.2, 5.0, 6.8]) l.tube(BONE_DARK, circle(1, 8).map(([a, b]) => [-6.4 + a * (0.62 - z * 0.03), 20.6 + b * (1.1 - z * 0.09), z]),
      0.08, { n: 4, closed: true });
    ribbon(l, CLOTH, [[-6.4, 20.1, -2.6], [-6.5, 18.2, -3.0], [-6.5, 16.0, -3.2], [-6.4, 14.6, -3.2]], [0.9, 1.05, 0.9, 0.2],
      { face: [1, 0, 0], t: 0.12 });
    ribbon(l, CLOTH, [[-6.4, 20.0, 0.6], [-6.5, 18.4, 0.5], [-6.5, 17.0, 0.6]], [0.8, 0.85, 0.2], { face: [1, 0, 0], t: 0.12 });
    k.muzzle(0, l, -6.4, 20.6, 10.1);
  });

  // left arm: still an arm, hand open
  const ap = [5.1, 26.5, 0], a = k.part('arm', t, ap.map((v, i) => v - tp[i]), { type: 'arm', phase: PI, swing: 0.16 });
  placed(a, ap, () => {
    a.ball(SINEW, 5.1, 26.5, 0, 1.05, { n: 10, m: 6 });
    a.tube(SINEW, [[5.1, 26.5, 0], [6.0, 23.6, -0.5], [6.5, 20.6, -0.7]], [0.9, 0.8, 0.5], { n: 9 });
    a.tube(SINEW, [[6.5, 20.6, -0.7], [6.6, 18.2, 0.1], [6.4, 15.4, 1.3]], [0.5, 0.66, 0.32], { n: 9 });
    a.ball(BONE_DARK, 6.5, 20.6, -0.75, 0.66, { n: 9, m: 5 });
    for (const q of [0.5, 2.4, 4.2]) {
      a.tube(CORD, [[5.4 + Math.sin(q) * 0.6, 25.6, -0.1 + Math.cos(q) * 0.6], [6.0 + Math.sin(q) * 0.86, 23.6, -0.5 + Math.cos(q) * 0.86],
        [6.5 + Math.sin(q) * 0.4, 21.0, -0.7 + Math.cos(q) * 0.4]], [0.12, 0.2, 0.1], { n: 5 });
      a.tube(CORD, [[6.5 + Math.sin(q) * 0.4, 20.2, -0.6 + Math.cos(q) * 0.4], [6.6 + Math.sin(q) * 0.72, 18.4, 0.1 + Math.cos(q) * 0.72],
        [6.4 + Math.sin(q) * 0.26, 15.6, 1.2 + Math.cos(q) * 0.26]], [0.1, 0.18, 0.08], { n: 5 });
    }
    shell(a, BONE, [[5.7, 24.6, -0.3, 0.95, 1.0, -0.2, 2.7], [6.0, 23.4, -0.52, 1.08, 1.1, -0.4, 2.9], [6.25, 21.9, -0.62, 0.8, 0.85, 0, 2.5]],
      { n: 6, t: 0.14 });
    shell(a, BONE, [[6.55, 21.4, -0.75, 0.3, 0.4, 0.9, 2.6], [6.6, 20.0, -0.45, 0.85, 0.9, 0.2, 3.1], [6.6, 18.2, 0.1, 1.0, 1.0, -0.2, 3.2],
      [6.45, 16.2, 0.95, 0.62, 0.66, 0.2, 2.9]], { n: 6, t: 0.14 });
    ribbon(a, LIGHT, [[7.35, 20.8, -0.6], [7.68, 19.0, -0.1], [7.62, 17.4, 0.4]], [0.05, 0.16, 0.05], { face: [1, 0, 0], t: 0.12 });
    // palm and five long fingers
    a.box(SINEW, 6.4, 14.1, 1.4, 0.55, 1.5, 1.15, { b: 0.12, bb: 0.12 });
    a.box(BONE, 6.72, 14.2, 1.4, 0.16, 1.2, 1.0, { b: 0.05, bb: 0.05 });
    for (let i = 0; i < 4; i++) {
      const z = 0.98 + i * 0.29, l = 1.15 - Math.abs(i - 1.4) * 0.14;
      a.tube(BONE, [[6.4, 14.3, z], [6.55, 14.2 - l, z + 0.1 + i * 0.03], [6.3, 14.2 - l * 1.7, z + 0.22 + i * 0.05],
        [5.95, 14.2 - l * 2.15, z + 0.3 + i * 0.05]], [0.15, 0.14, 0.11, 0.03], { n: 5 });
    }
    a.tube(BONE, [[6.2, 15.0, 1.8], [5.85, 14.3, 2.3], [5.7, 13.5, 2.55]], [0.17, 0.14, 0.03], { n: 5 });
    ribbon(a, CLOTH, [[6.6, 17.9, -0.7], [6.8, 16.0, -1.3], [6.8, 13.8, -1.6], [6.8, 12.4, -1.7]], [0.9, 1.0, 0.85, 0.2],
      { face: [1, 0, 0], t: 0.12 });
  });
}

export const FORSWORN = { penitent, revenant, votive, hierarch };
