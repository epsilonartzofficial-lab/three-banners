// The three building languages, and the parts every family shares: running gear, barrels, slabs, cabs, masts.
// Solmark   farm machinery at war: rounded hoods, amber glass, tilted solar plates, exposed struts, plough steel.
// Varn      mine and mountain: stepped slabs, rivets, chimneys, buttresses, big square muzzles, ember grates.
// Tidewright ships on land: raked bows, masts, pale superstructure, sensor domes, rails, wheels under a hull.
import { mat, arc, cutRect, circle, shipPlan, hoodSection } from './kit.js';

export const PI = Math.PI;

// Shared by all three.
const common = {
  rubber: mat('#1d1c1b'), black: mat('#121314'), steel: mat('#8b8a84'), bore: mat('#0a0a0b'),
};

export const SOLMARK = {
  id: 'solmark',
  hull: mat('#646055'), plate: mat('#918a78'), trim: mat('#cbbd97'), dark: mat('#2f2d28'), ...common,
  steel: mat('#9c978a'), blade: mat('#b9b4a6'), rust: mat('#7a5230'),
  team: mat('#5a574c', { team: 1 }), teamHalf: mat('#857f6e', { team: 0.55 }),
  glass: mat('#ffcb5c', { glow: 0.72 }), lamp: mat('#ffe2a0', { glow: 1 }), heat: mat('#ff9a30', { glow: 1 }),
  solar: mat('#1b2a4c'), solarLine: mat('#5f7aa8'),
  ground: mat('#8a8370'), groundDark: mat('#5d574a'), weld: mat('#b8ffd9', { glow: 1 }),
};
export const VARN = {
  id: 'varn',
  hull: mat('#544d49'), plate: mat('#7b716b'), trim: mat('#9a8d84'), dark: mat('#262120'), ...common,
  steel: mat('#7d7672'), blade: mat('#8f8781'), rust: mat('#5c3a2c'),
  team: mat('#4a4441', { team: 1 }), teamHalf: mat('#6e6560', { team: 0.5 }),
  glass: mat('#ff6a24', { glow: 0.7 }), lamp: mat('#ffb27a', { glow: 1 }), heat: mat('#ff5416', { glow: 1 }),
  stone: mat('#79706a'), stoneDark: mat('#4f4844'), soot: mat('#1a1716'),
  ground: mat('#736a64'), groundDark: mat('#4c4541'), weld: mat('#b8ffd9', { glow: 1 }),
};
export const TIDE = {
  id: 'tidewright',
  hull: mat('#566670'), plate: mat('#8497a1'), trim: mat('#d8e2e5'), dark: mat('#222c33'), ...common,
  steel: mat('#9fb0b8'), blade: mat('#c2ced3'), rust: mat('#8f7a58'),
  team: mat('#4d5c66', { team: 1 }), teamHalf: mat('#8497a1', { team: 0.5 }),
  glass: mat('#74dcf5', { glow: 0.6 }), lamp: mat('#d5f8ff', { glow: 1 }), heat: mat('#5fd8ff', { glow: 1 }),
  deck: mat('#a18d6a'), deckDark: mat('#79684c'),
  ground: mat('#77858b'), groundDark: mat('#4a575e'), weld: mat('#b8ffd9', { glow: 1 }),
};
export const STYLE = { solmark: SOLMARK, varn: VARN, tidewright: TIDE };

// ------------------------------------------------------------------ running gear
// A closed belt around a [z, y] outline, resampled so alternate faces read as tread pads.
function resample(poly, step) {
  const out = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  });
  return out;
}
export function belt(s, S, outline, x, w, { step = 0.34, hubs = [], rim = S.dark } = {}) {
  const loop = resample(outline, step);
  s.across(S.rubber, loop, x, w, { b: 0.05, side: rim, band: (k, j) => (k === 1 ? (j % 2 ? 0.9 : -0.35) : 0) });
  // wheel faces sit just proud of the outer side
  for (const [z, y, r, m] of hubs) {
    s.cyl(m || S.steel, x + w / 2 - 0.02, y, z, r, 0.07, { n: 9, axis: 'x', b: 0.03, top: S.dark });
    s.cyl(S.trim, x + w / 2 + 0.03, y, z, r * 0.34, 0.07, { n: 6, axis: 'x', b: 0 });
  }
}
// Solmark: a triangle of rubber track with a big drive wheel up top, one per corner or one per side.
export function triTrack(s, S, x, z, w, len, h) {
  const l = len / 2, r = h * 0.2;
  const outline = [
    ...arc(z + l - r, r, r, -PI / 2, PI * 0.2, 2), ...arc(z, h - h * 0.3, h * 0.3, PI * 0.25, PI * 0.75, 3),
      ...arc(z - l + r, r, r, PI * 0.8, PI * 1.5, 2),
  ];
  belt(s, S, outline, x, w, { step: Math.max(0.28, len / 9),
    hubs: [[z, h * 0.66, h * 0.25, S.team], [z + l - r, r, r * 0.62], [z - l + r, r, r * 0.62]] });
}
// Varn: a long low belt, meant to be hidden behind side slabs.
export function slabTrack(s, S, x, z, w, len, h) {
  const l = len / 2, k = h * 0.42;
  const outline = [[z + l - k, 0], [z + l, k], [z + l - k * 0.4, h - 0.05], [z + l - k, h], [z - l + k, h], [z - l + k * 0.4, h - 0.05], [z - l, k],
    [z - l + k, 0]];
  belt(s, S, outline, x, w, { step: 0.4 });
}
// A road wheel standing at the side of a ship.
export function wheel(s, S, x, y, z, r, w, { n = 11, hub = S.plate } = {}) {
  s.cyl(S.rubber, x - w / 2, y, z, r, w, { n, axis: 'x', b: r * 0.16, bb: r * 0.16, top: S.dark });
  s.cyl(hub, x + w / 2 - 0.02, y, z, r * 0.56, w * 0.18, { n: 8, axis: 'x', b: r * 0.1 });
}

// ------------------------------------------------------------------ guns: all point along +Z from the current origin
// Solmark barrels are pipe with a cooling sleeve and a flared drill-tube mouth.
export function solBarrel(s, S, len, r, { x = 0, y = 0, z = 0 } = {}) {
  s.cyl(S.hull, x, y, z, r * 1.5, len * 0.3, { n: 8, axis: 'z', b: r * 0.3 });
  s.cyl(S.steel, x, y, z + len * 0.3, r, len * 0.52, { n: 8, axis: 'z', b: 0 });
  s.cyl(S.trim, x, y, z + len * 0.46, r * 1.22, len * 0.07, { n: 8, axis: 'z', b: 0.02 });
  s.cyl(S.dark, x, y, z + len * 0.82, r * 1.15, len * 0.18, { n: 8, axis: 'z', r2: r * 1.6, b: 0.02, top: S.bore });
}
// Varn barrels are square: a thick block, a square tube, and a slotted brake as wide as a man.
export function varnBarrel(s, S, len, r, { x = 0, y = 0, z = 0 } = {}) {
  const sq = k => cutRect(r * 2 * k, r * 2 * k, r * 0.4 * k);
  s.along(S.hull, sq(1.5), z, z + len * 0.34, { x, y, b: r * 0.24 });
  s.along(S.steel, sq(1), z + len * 0.34, z + len * 0.76, { x, y, b: 0 });
  s.along(S.dark, sq(1.75), z + len * 0.74, z + len, { x, y, b: r * 0.26, front: S.bore });
  s.along(S.plate, sq(1.95), z + len * 0.8, z + len * 0.87, { x, y, b: r * 0.12 });
}
// Tidewright barrels are long and slim, stepped like a naval rifle, with a pale collar.
export function tideBarrel(s, S, len, r, { x = 0, y = 0, z = 0, n = 8 } = {}) {
  s.lathe(S.plate, x, y, z, [[r * 1.5, 0], [r * 1.5, len * 0.16], [r * 1.1, len * 0.22], [r * 0.86, len * 0.94]], { n, axis: 'z', capB: S.bore });
  s.cyl(S.trim, x, y, z + len * 0.5, r * 1.24, len * 0.05, { n, axis: 'z', b: 0.02 });
  s.cyl(S.dark, x, y, z + len * 0.93, r * 1.12, len * 0.07, { n, axis: 'z', b: 0.02, top: S.bore });
}
export const barrel = (s, S, ...a) => (S === SOLMARK ? solBarrel : S === VARN ? varnBarrel : tideBarrel)(s, S, ...a);

// ------------------------------------------------------------------ Solmark furniture
// Tractor bonnet along Z with rounded shoulders, a dark grille and slatted cheeks.
export function hood(s, S, m, x, y, z0, z1, w, h, { r = h * 0.45, grille = true, nose = 0.86, b = 0.08 } = {}) {
  s.along(m, hoodSection(w, h, r), z0, z1, { x, y, b, s1: [nose, nose], crease: 0.75 });
  if (grille) {
    s.sign(S.dark, x, y + h * nose * 0.45, z1 + 0.012, w * nose * 0.66, h * nose * 0.56);
    for (let i = -1; i <= 1; i++) s.box(S.trim, x + i * w * nose * 0.18, y + h * nose * 0.17, z1, 0.06, h * nose * 0.56, 0.05, { b: 0 });
  }
}
// Glass cab: a dark sill, amber panes all round, thin corner posts, and a roof plate in team colour.
export function cab(s, S, x, y, z, w, h, d, { roof = S.team, lean = 0.06 } = {}) {
  s.box(S.dark, x, y, z, w, h * 0.32, d, { b: 0.03 });
  s.box(S.glass, x, y + h * 0.32, z, w * 0.94, h * 0.68, d * 0.94, { tx: 0.88, tz: 0.8, sz: -lean, b: 0, open: true });
  for (const a of [1, -1]) for (const c of [1, -1]) s.bar(S.dark, [x + a * w * 0.46, y + h * 0.3, z + c * d * 0.46],
    [x + a * w * 0.41, y + h, z + c * d * 0.375 - lean], Math.min(0.07, w * 0.055));
  s.box(roof, x, y + h, z - lean, w * 1.0, h * 0.16, d * 0.94, { b: 0.05 });
}
// Solar plate: dark cells with pale lines in a team frame, tilted about X by rx.
export function solarPlate(s, S, x, y, z, w, d, { rx = 0, ry = 0, rz = 0, nx = 3, nz = 2, frame = S.team, t = 0.09 } = {}) {
  s.in(x, y, z, { rx, ry, rz }, () => {
    s.box(frame, 0, -t, 0, w, t, d, { b: 0.03 });
    s.mark(S.solar, 0, 0.012, 0, w * 0.86, d * 0.86);
    for (let i = 1; i < nx; i++) s.mark(S.solarLine, (i / nx - 0.5) * w * 0.86, 0.024, 0, 0.05, d * 0.86);
    for (let i = 1; i < nz; i++) s.mark(S.solarLine, 0, 0.024, (i / nz - 0.5) * d * 0.86, w * 0.86, 0.05);
  });
}
export function exhaust(s, S, x, y, z, h, r = 0.09) {
  s.cyl(S.steel, x, y, z, r, h, { n: 6, b: 0 });
  s.cyl(S.dark, x, y + h * 0.55, z, r * 1.6, h * 0.34, { n: 6, b: 0.02 });
  s.box(S.bore, x, y + h, z, r * 1.1, 0.02, r * 1.1, { b: 0 });
}
// Curved plough share: a mouldboard that rolls forward. Used wide as a dozer blade or narrow as a shin.
export function plough(s, S, x, y, z, w, h, { sweep = 0, m = S.blade } = {}) {
  const prof = [[z, y], [z + h * 0.42, y - 0.02], [z + h * 0.2, y + h * 0.34], [z + h * 0.16, y + h * 0.7], [z + h * 0.34, y + h],
    [z + h * 0.2, y + h * 1.02], [z - h * 0.02, y + h * 0.72], [z + h * 0.02, y + h * 0.3]];
  s.across(m, prof, x, w, { b: 0.03, widthAt: sweep ? (zz, yy) => 1 - sweep * (yy - y) / h : null });
}

// ------------------------------------------------------------------ Varn furniture
// Steps of slab, each smaller than the last. Every step is [w, h, d, z shift, material].
export function steps(s, S, x, y, z, list, { c = 0.18, b = 0.09 } = {}) {
  let up = y;
  for (const [w, h, d, dz = 0, m = S.hull, o = {}] of list) { s.box(m, x, up, z + dz, w, h, d, { c, b, ...o }); up += h; }
  return up;
}
// Square chimney with a cap and a dull glow down the throat.
export function chimney(s, S, x, y, z, w, h, { glow = true, m = S.plate } = {}) {
  s.box(m, x, y, z, w, h, w, { tx: 0.82, tz: 0.82, b: 0.02 });
  s.box(S.dark, x, y + h - w * 0.1, z, w * 1.12, w * 0.34, w * 1.12, { b: 0.04, top: S.soot });
  if (glow) s.mark(S.heat, x, y + h + w * 0.25, z, w * 0.5, w * 0.5);
}
// Ember grate facing +Z.
export function grate(s, S, x, y, z, w, h, n = 3) {
  s.sign(S.heat, x, y, z, w, h);
  for (let i = 0; i <= n; i++) s.box(S.dark, x + (i / n - 0.5) * w, y - h / 2 - 0.02, z, 0.07, h + 0.04, 0.09, { b: 0 });
}
// Leaning buttress: thick at the foot, against a wall that faces +X.
export function buttress(s, S, x, y, z, reach, h, w, { m = S.plate } = {}) {
  s.in(x, y, z, { ry: PI / 2 }, () => s.across(m, [[0, 0], [reach, 0], [reach, h * 0.14], [reach * 0.28, h], [0, h]], 0, w,
    { b: Math.min(0.1, w * 0.2) }));
}

// ------------------------------------------------------------------ Tidewright furniture
// Ship body: keel outline, flared gunwale, bulwark lip and a deck set into it.
export function shipHull(s, S, { z0, z1, w, y0, y1, rake = 0.5, keel = 0.62, lip = 0.12, m = S.hull, sheer = 0, stern = 0.78, deck = S.deck,
  stripe = null, shoulder = 0.45, wall = 0.1, bow = 0.66 }) {
  const at = (plan, y, lift = 0) => plan.map(([x, z]) => [x, y + lift * Math.max(0, (z - z0) / (z1 - z0)) ** 2, z]);
  const k = (z1 - z0) * 0.5, mid = shipPlan(w, z0, z1 - rake * 0.35, { stern, shoulder }),
    top = shipPlan(w * 1.02, z0 - 0.04, z1, { stern, shoulder });
  const low = shipPlan(w * keel, z0 + k * 0.12, z1 - rake, { stern, shoulder });
  const inner = shipPlan(w * 1.02 - wall * 2, z0 + wall, z1 - wall * 2.2, { stern, shoulder });
  const h = y1 - y0, band = stripe ? [undefined, stripe] : [];
  s.loft(m, [at(low, y0), at(mid, y0 + h * 0.55, sheer * 0.5), at(top, y1, sheer), at(inner, y1, sheer), at(inner, y1 - lip, sheer)],
    { edges: [0, 0, 1, -0.5], mats: band, capB: deck, edgeA: -0.6 });
  // painted foredeck: the owner's colour, easy to see from above
  const cut = z0 + (z1 - z0) * bow, front = [];
  inner.forEach((a, i) => {
    const b = inner[(i + 1) % inner.length];
    if (a[1] >= cut) front.push(a);
    if ((a[1] - cut) * (b[1] - cut) < 0) { const t = (cut - a[1]) / (b[1] - a[1]); front.push([a[0] + (b[0] - a[0]) * t, cut]); }
  });
  if (stripe && front.length > 2) s.loft(stripe, [at(front, y1 - lip - 0.02, sheer), at(front, y1 - lip + 0.05, sheer)], { capA: false });
}
// Pale bridge block with a glowing window band.
export function bridge(s, S, x, y, z, w, h, d, { m = S.trim, band = 0.58, roof = S.team } = {}) {
  s.box(m, x, y, z, w, h, d, { tz: 0.82, sz: -d * 0.04, tx: 0.92, b: 0.05, c: Math.min(w, d) * 0.14 });
  s.box(S.glass, x, y + h * band, z + d * 0.02, w * 0.97, h * 0.2, d * 0.95, { b: 0, tz: 0.96, c: Math.min(w, d) * 0.14 });
  s.box(roof, x, y + h, z - d * 0.04, w * 1.0, h * 0.1, d * 0.9, { b: 0.03 });
}
// Tapered mast with yards.
export function mast(s, S, x, y, z, h, { r = 0.07, yards = [], rake = 0, m = S.trim } = {}) {
  s.tube(m, [[x, y, z], [x, y + h, z - rake]], [r, r * 0.45], { n: 6 });
  for (const [t, w] of yards) s.bar(m, [x - w / 2, y + h * t, z - rake * t], [x + w / 2, y + h * t, z - rake * t], r * 0.62);
}
export function domeOn(s, S, x, y, z, r, { m = S.trim, foot = S.plate, n = 10 } = {}) {
  s.cyl(foot, x, y, z, r * 0.8, r * 0.4, { n: 8, b: 0.02 });
  s.ball(m, x, y + r * 1.15, z, r, { n, m: 6 });
}
// Hand rail along a list of points.
export function rail(s, S, pts, h = 0.32, r = 0.025) {
  for (let i = 0; i < pts.length; i++) {
    const [x, y, z] = pts[i];
    s.bar(S.trim, [x, y, z], [x, y + h, z], r);
    if (i) { const [a, b, c] = pts[i - 1]; s.bar(S.trim, [a, b + h, c], [x, y + h, z], r); }
  }
}

// ------------------------------------------------------------------ foundations
// A run of painted kerb stones along each side of a slab, n to a side.
function kerb(s, S, at, len, d, y, n) {
  const step = len / n;
  s.spin(4, () => {
    for (let i = 0; i < n; i++) s.box(S.team, (i - (n - 1) / 2) * step, y, at, step - (n > 1 ? d * 0.35 : 0), 0.16, d, { b: 0.05 });
  });
}
// size is the footprint edge in world units. Every slab reaches 3 units down so slopes never show a gap.
export const SLAB_TOP = 0.5;
export function slab(s, S, size, { top = SLAB_TOP, m = S.ground } = {}) {
  const w = size - 0.5, n = size > 10 ? 6 : 4, big = size > 10;
  if (S === SOLMARK) {
    // poured pad with cut corners, furrow grooves and a kerb in team colour at the front corners
    s.up(m, cutRect(w, w, size * 0.1), -3, 3 + top - 0.12, { b: 0.14, grow: 0.985 });
    s.up(m, cutRect(w - 0.9, w - 0.9, size * 0.085), top - 0.14, 0.14, { b: 0.05, open: true, top: S.ground });
    s.sheet(m, 0, top + 0.012, 0, w - 2, w - 2, n, n, (i, j) => (j % 2 ? -0.12 : 0.1));
    s.mir(() => s.in(w * 0.5 - size * 0.075, top - 0.12, w * 0.5 - size * 0.075, { ry: PI / 4 },
      () => s.box(S.team, 0, 0, 0, size * 0.12, 0.2, 0.28, { b: 0.05 })));
    kerb(s, S, w / 2 - size * 0.035, w * 0.72, size * 0.055, top - 0.06, 1);
  } else if (S === VARN) {
    // two courses of dressed stone with corner blocks and studs
    s.box(S.groundDark, 0, -3, 0, w, 3 + top * 0.45, w, { b: 0.12, tx: 0.98, tz: 0.98 });
    s.box(m, 0, top * 0.4, 0, w - 0.7, top * 0.6, w - 0.7, { b: 0.1 });
    s.sheet(m, 0, top + 0.012, 0, w - 1, w - 1, n, n, (i, j) => ((i + j) % 2 ? -0.14 : 0.06));
    const k = w / 2 - size * 0.06;
    for (const [a, b] of [[k, k], [-k, k], [k, -k], [-k, -k]]) s.box(S.plate, a, -1, b, size * 0.12, 1 + top + 0.22, size * 0.12,
      { b: 0.08, top: S.team });
    kerb(s, S, w / 2 - size * 0.05, w * 0.72, size * 0.075, top - 0.08, 3);
    s.mir(() => s.studs(S.trim, [w * 0.5 - 0.22, top * 0.44, -w * 0.3], [w * 0.5 - 0.22, top * 0.44, w * 0.3], big ? 5 : 3, 0.16, 0.12));
  } else {
    // quay: rounded pontoon, plank deck, bollards on the corners
    s.up(S.groundDark, cutRect(w, w, size * 0.16), -3, 3 + top - 0.2, { b: 0.1, grow: 0.97 });
    s.up(m, cutRect(w, w, size * 0.16), top - 0.3, 0.3, { b: 0.09, bb: 0.08 });
    s.sheet(S.deck, 0, top + 0.012, 0, w - size * 0.2, w - size * 0.14, big ? 10 : 6, n, i => (i % 2 ? -0.2 : 0.05));
    kerb(s, S, w / 2 - size * 0.04, w * 0.6, size * 0.06, top - 0.07, 2);
    const k = w / 2 - size * 0.085;
    for (const [a, b] of [[k, k], [-k, k], [k, -k], [-k, -k]]) {
      s.cyl(S.trim, a, top - 0.02, b, size * 0.028, 0.26, { n: 7, b: 0.04 });
      s.cyl(S.team, a, top + 0.2, b, size * 0.036, 0.12, { n: 7, b: 0.04 });
    }
  }
}
// Hazard-free ground marking: a painted square corner in team colour.
export function bay(s, S, x, z, w, d, y = SLAB_TOP + 0.03, t = 0.3) {
  for (const [a, b, ww, dd] of [[0, d / 2, w, t], [0, -d / 2, w, t], [w / 2, 0, t, d], [-w / 2, 0, t, d]]) s.mark(S.team, x + a, y, z + b, ww, dd);
}
export { arc, cutRect, circle, shipPlan, hoodSection };
