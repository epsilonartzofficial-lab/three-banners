// Models for the scenery, built from code: basalt columns, boulders, salt crystals, reeds, dead pylons, the wrecked freighter,
// ore and the glass. All are flat-shaded triangle soup with position, normal, colour and `glow` (0..1, meaning depends on the material).
import * as THREE from 'three';

/** Small seeded generator, so the basin looks the same every time. */
export function seeded(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const rgb = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const tint = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

class Soup {
  constructor() { this.p = []; this.n = []; this.c = []; this.g = []; }
  tri(a, b, c, col, ga = 0, gb = ga, gc = ga) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const m = Math.hypot(nx, ny, nz); if (m < 1e-9) return this;
    nx /= m; ny /= m; nz /= m;
    this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { this.n.push(nx, ny, nz); this.c.push(...col); } this.g.push(ga, gb, gc);
    return this;
  }
  quad(a, b, c, d, col, ga = 0, gb = ga, gc = gb, gd = ga) { this.tri(a, b, c, col, ga, gb, gc); return this.tri(a, c, d, col, ga, gc, gd); }
  /** A box from -s/2 to s/2, moved by a matrix. */
  box(w, h, d, matrix, col, glow = 0) {
    const v = []; for (const [x, y, z] of [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]) { const q = new THREE.Vector3(x * w / 2, y * h / 2, z * d / 2).applyMatrix4(matrix); v.push([q.x, q.y, q.z]); }
    for (const [a, b, c, e] of [[4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6], [0, 4, 7, 3], [7, 6, 2, 3], [0, 1, 5, 4]]) this.quad(v[a], v[b], v[c], v[e], col, glow);
    return this;
  }
  at(x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0, glow = 0) { return this.box(w, h, d, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)), col, glow); }
  /** A square bar between two points. */
  bar(a, b, t, col) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), l = d.length(); if (l < 1e-4) return this;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(l));
    return this.box(t, l, t, new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)), col);
  }
  geometry(matrix) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('glow', new THREE.Float32BufferAttribute(this.g, 1));
    if (matrix) g.applyMatrix4(matrix);
    g.computeBoundingSphere(); return g;
  }
}

/** An upright prism with a slanted, chamfered top. Skips the sides that face away from `front` when asked to. */
function prism(s, x, z, r, y0, y1, sides, rnd, col, { taper = 1, lean = [0, 0], slant = 0.12, chamfer = 0.16, simple = false, topCol = col, glowLow = 0, glowHigh = 0 } = {}) {
  const spin = rnd() * 6.28, dir = rnd() * 6.28, ring = (y, rr, tilt) => Array.from({ length: sides }, (_, i) => { const a = spin - i / sides * Math.PI * 2, k = (y - y0), px = x + Math.cos(a) * rr + lean[0] * k, pz = z + Math.sin(a) * rr + lean[1] * k; return [px, y + tilt * Math.cos(a - dir) * r, pz]; });
  const low = ring(y0, r, 0), high = ring(y1 - r * chamfer, r * taper, slant), top = ring(y1, r * taper * (1 - chamfer * 1.3), slant), mid = [0, 0, 0];
  for (const p of top) { mid[0] += p[0] / sides; mid[1] += p[1] / sides; mid[2] += p[2] / sides; }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides, c = tint(col, 0.86 + rnd() * 0.28);
    if (simple) { s.quad(low[i], low[j], top[j], top[i], c, glowLow, glowLow, glowHigh, glowHigh); if (i > 0 && j > 0) s.tri(top[0], top[i], top[j], topCol, glowHigh); continue; }
    s.quad(low[i], low[j], high[j], high[i], c, glowLow, glowLow, glowHigh, glowHigh);
    s.quad(high[i], high[j], top[j], top[i], tint(topCol, 1.25), glowHigh); s.tri(top[i], top[j], mid, topCol, glowHigh);
  }
}

/**
 * A stand of basalt columns. +z looks out from the wall; height is 1 and is stretched to the cliff; width is about 7.
 * `simple` leaves out the worn edges, for half the triangles.
 */
export function columnStand(seed, simple = false) {
  const rnd = seeded(seed), s = new Soup(), rows = [[-1.7, 0.97, 0.10, 1.10], [0.0, 0.76, 0.24, 1.02], [1.55, 0.42, 0.30, 0.92]];
  for (const [z, h, vary, r] of rows) {
    const n = z > 1 ? 4 : 5; for (let i = 0; i < n; i++) {
      if (z > 1 && rnd() < 0.28) continue;
      const x = (i - (n - 1) / 2) * 1.62 + (rnd() - 0.5) * 0.5, side = 1 - Math.abs(x) / 9, top = Math.max(0.16, h * side - rnd() * vary);
      // the prism works in real units; heights are normalised afterwards, so give it a typical 14-unit cliff
      prism(s, x, z + (rnd() - 0.5) * 0.7, r * (0.86 + rnd() * 0.3), 0, top * 14, 6, rnd, tint([1, 1, 1], 0.8 + rnd() * 0.45), { slant: 0.05 + rnd() * 0.14, chamfer: 0.14, simple });
    }
  }
  return s.geometry(new THREE.Matrix4().makeScale(1, 1 / 14, 1));
}

/** A boulder about 2 across: a ball cut by random planes. */
export function boulder(seed, detail = 1) {
  const rnd = seeded(seed), g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, s = new Soup(), cuts = [];
  for (let i = 0; i < 9; i++) { const v = new THREE.Vector3(rnd() - 0.5, (rnd() - 0.5) * 0.8, rnd() - 0.5).normalize(); cuts.push([v, 0.52 + rnd() * 0.30]); }
  const v = new THREE.Vector3(), pt = i => { v.fromBufferAttribute(p, i); for (const [n, d] of cuts) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over); } return [v.x * 1.15, v.y * 0.92, v.z]; };
  for (let i = 0; i < p.count; i += 3) s.tri(pt(i), pt(i + 1), pt(i + 2), tint([1, 1, 1], 0.88 + rnd() * 0.24));
  g.dispose(); return s.geometry();
}

/** A burst of salt crystals about 2.4 across. */
export function crystalBurst(seed) {
  const rnd = seeded(seed), s = new Soup(), n = 6 + (rnd() * 3 | 0);
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.28 + rnd(), out = i ? 0.30 + rnd() * 0.55 : 0, h = i ? 0.35 + rnd() * 0.75 : 1.45, r = i ? 0.22 + rnd() * 0.18 : 0.40, k = 0.18 + rnd() * 0.38;
    prism(s, Math.cos(a) * out, Math.sin(a) * out, r, -0.2, h, 5, rnd, mix(rgb('#b9b5a8'), rgb('#c9bcb0'), rnd()), { taper: 0.80, lean: i ? [Math.cos(a) * k, Math.sin(a) * k] : [0.05, 0.04], slant: 0.7, chamfer: 0.3, glowLow: 0, glowHigh: 0.5 });
  }
  return s.geometry();
}

/** A tuft of dead reeds, about 1.6 high. `glow` holds height along the blade, for the wind. */
export function reedTuft(seed) {
  const rnd = seeded(seed), s = new Soup(), low = rgb('#4f4a36'), high = rgb('#9c8f68');
  for (let i = 0; i < 13; i++) {
    const a = rnd() * 6.28, r = rnd() * 0.42, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.8 + rnd() * 1.0, bx = (rnd() - 0.5) * 0.7, bz = (rnd() - 0.5) * 0.7, w = 0.030 + rnd() * 0.028, b = rnd() * 3.14, wx = Math.cos(b) * w, wz = Math.sin(b) * w, c = mix(low, high, 0.35 + rnd() * 0.65);
    const p0 = [x - wx, -0.1, z - wz], p1 = [x + wx, -0.1, z + wz], m0 = [x + bx * 0.35 - wx * 0.8, h * 0.6, z + bz * 0.35 - wz * 0.8], m1 = [x + bx * 0.35 + wx * 0.8, h * 0.6, z + bz * 0.35 + wz * 0.8], t = [x + bx, h, z + bz];
    s.quad(p0, p1, m1, m0, c, 0, 0, 0.5, 0.5); s.tri(m0, m1, t, tint(c, 1.15), 0.5, 0.5, 1);
    if (rnd() < 0.35) s.at(t[0], t[1], t[2], 0.09, 0.3, 0.09, rgb('#4c3a24'), rnd(), 0, 0, 1);
  }
  const g = s.geometry(), n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * 0.4, 0.9, n.getZ(i) * 0.4);   // lit like the ground they stand on
  return g;
}

/** Raw alloy breaking out of the ground, about 1 across. */
export function oreLump(seed) {
  const rnd = seeded(seed), s = new Soup();
  for (let i = 0; i < 4; i++) {
    const a = i * 1.9 + rnd(), o = i ? 0.22 + rnd() * 0.25 : 0, k = 0.2 + rnd() * 0.5;
    prism(s, Math.cos(a) * o, Math.sin(a) * o, 0.16 + rnd() * 0.14, -0.15, i ? 0.25 + rnd() * 0.4 : 0.85, 4, rnd, mix(rgb('#6f8d84'), rgb('#a9cfc2'), rnd()),
      { taper: 0.55, lean: i ? [Math.cos(a) * k, Math.sin(a) * k] : [0.1, 0], slant: 0.6, chamfer: 0.25, glowLow: 0.1, glowHigh: 1 });
  }
  return s.geometry();
}

/** One shard of the glass: a tall splinter with a cut tip, 1 high and about 0.16 wide, leaning towards +x. */
export function glassShard(seed) {
  const rnd = seeded(seed), s = new Soup(), n = 5, spin = rnd() * 6.28, col = [1, 1, 1];
  const ring = (y, r, jag) => Array.from({ length: n }, (_, i) => { const a = spin - i / n * 6.283 + (i % 2 ? 0.22 : -0.1), k = r * (i % 2 ? 0.72 : 1); return [Math.cos(a) * k + y * y * 0.13 + y * 0.05, y + jag * Math.cos(a - spin * 2), Math.sin(a) * k * 0.72]; });
  const rings = [ring(-0.08, 0.085, 0), ring(0.27 + rnd() * 0.1, 0.094, 0.11), ring(0.64 + rnd() * 0.08, 0.066, 0.09), ring(0.88, 0.040, 0.075)], light = [1, 0.60, 0.2, 0.0], tip = [0.185, 1.0, 0.01];
  for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; s.quad(rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i], tint(col, 0.8 + rnd() * 0.4), light[k], light[k], light[k + 1], light[k + 1]); }
  for (let i = 0; i < n; i++) s.tri(rings[3][i], rings[3][(i + 1) % n], tip, tint(col, 0.8 + rnd() * 0.5), 0, 0, 0);
  return s.geometry();
}

/** A dead transmission mast, 20 high. kind: 'whole', 'snapped' (head hangs down) or 'fallen' (lies along +z). */
export function pylon(kind, seed) {
  const rnd = seeded(seed), s = new Soup(), steel = ['#4d5150', '#5b5a54', '#6b4a35', '#54403a'].map(rgb), pick = () => tint(steel[rnd() * steel.length | 0], 0.8 + rnd() * 0.4);
  const half = y => y < 12 ? 1.9 - y * 0.108 : 0.6 - (y - 12) * 0.045, corner = (y, i) => { const w = half(y); return [(i === 0 || i === 3 ? -w : w), y, (i < 2 ? -w : w)]; };
  const levels = [0, 4.2, 7.8, 10.6, 12.8, 15, 17.2, 19.2], end = kind === 'snapped' ? 4 : levels.length - 1;
  for (let k = 0; k < end; k++) for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, a = corner(levels[k], i), b = corner(levels[k + 1], i), c = corner(levels[k], j), d = corner(levels[k + 1], j);
    s.bar(a, b, 0.24, pick()); if (rnd() < 0.86) s.bar(a, d, 0.12, pick()); if (k < 4 && rnd() < 0.86) s.bar(c, b, 0.12, pick()); if (rnd() < 0.8) s.bar(b, d, 0.13, pick());
  }
  const arms = (S, y, w, dz = 0) => { for (const side of [-1, 1]) { S.bar([0, y, dz], [side * w, y + 0.2, dz], 0.2, pick()); S.bar([0, y + 1.3, dz], [side * w, y + 0.25, dz], 0.14, pick()); if (rnd() < 0.85) S.at(side * w, y - 0.45, dz, 0.22, 1.1, 0.22, rgb('#8a8f86')); } };
  if (kind !== 'snapped') { arms(s, 13.2, 4.6); arms(s, 16.4, 3.6); s.bar([0, 19.2, 0], [0, 20.6, 0], 0.16, pick()); }
  else {     // the head folded over and hangs beside the trunk
    const head = new Soup(); for (let i = 0; i < 4; i++) { const x = i % 2 ? 0.5 : -0.5, z = i < 2 ? -0.5 : 0.5; head.bar([x, 0, z], [x * 0.6, 6, z * 0.6], 0.2, pick()); head.bar([x, 1, z], [-x * 0.8, 3, z * 0.8], 0.12, pick()); }
    arms(head, 1.6, 4.2); arms(head, 4.4, 3.2);
    const g = head.geometry(new THREE.Matrix4().compose(new THREE.Vector3(0.5, 12.4, 0.3), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0.4, -2.35)), new THREE.Vector3(1, 1, 1)));
    s.p.push(...g.attributes.position.array); s.n.push(...g.attributes.normal.array); s.c.push(...g.attributes.color.array); s.g.push(...g.attributes.glow.array); g.dispose();
  }
  for (let i = 0; i < 4; i++) { const c = corner(0, i); s.at(c[0], -0.3, c[2], 0.9, 1.1, 0.9, rgb('#77746a')); }
  return s.geometry(kind === 'fallen' ? new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.045).setPosition(0, 1.3, 0) : undefined);
}

/** The lookout: a slim mast of steel, 17 high, with a gallery and a lamp. Two pieces, so that lamp and cloth can take the colour of whoever holds it. */
export function lookout() {
  const rnd = seeded(61), s = new Soup(), c = new Soup(), steel = ['#5b5f5c', '#6a675f', '#5a4a3c'].map(rgb), pick = () => tint(steel[rnd() * steel.length | 0], 0.85 + rnd() * 0.35), one = rgb('#ffffff');
  const half = y => 1.7 - y * 0.075, corner = (y, i) => { const w = half(y); return [(i === 0 || i === 3 ? -w : w), y, (i < 2 ? -w : w)]; }, levels = [0, 3.4, 6.4, 9, 11.2, 13];
  for (let k = 0; k < levels.length - 1; k++) for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; s.bar(corner(levels[k], i), corner(levels[k + 1], i), 0.3, pick()); s.bar(corner(levels[k], i), corner(levels[k + 1], j), 0.14, pick()); s.bar(corner(levels[k + 1], i), corner(levels[k + 1], j), 0.16, pick()); }
  s.at(0, 13.1, 0, 3.6, 0.3, 3.6, rgb('#4b4d49')); for (let i = 0; i < 4; i++) { const x = i % 2 ? 1.7 : -1.7, z = i < 2 ? -1.7 : 1.7; s.at(x, 13.8, z, 0.14, 1.3, 0.14, pick()); }
  for (const [x, z, w, d] of [[0, -1.7, 3.4, 0.1], [0, 1.7, 3.4, 0.1], [-1.7, 0, 0.1, 3.4], [1.7, 0, 0.1, 3.4]]) s.at(x, 14.4, z, w, 0.12, d, pick());
  s.at(0, 15.6, 0, 0.2, 5, 0.2, pick()); for (let i = 0; i < 4; i++) { const p = corner(0, i); s.at(p[0], 0, p[2], 1.1, 1.1, 1.1, rgb('#77746a')); }
  c.at(0, 14.5, 0, 1.2, 1.5, 1.2, one, 0.4, 0, 0, 1);                                             // the lamp
  c.at(1.35, 17.2, 0, 2.5, 1.5, 0.08, one, 0, 0, -0.05, 0.25);                                       // the pennant
  return { steel: s.geometry(), cloth: c.geometry() };
}

/** The repair yard: an open shed, a crane over the pad and a few crates. Two pieces, like the lookout. */
export function workshop() {
  const rnd = seeded(62), s = new Soup(), c = new Soup(), steel = ['#5b5f5c', '#6d6759', '#57493d'].map(rgb), pick = () => tint(steel[rnd() * steel.length | 0], 0.85 + rnd() * 0.35), one = rgb('#ffffff');
  s.at(0, 0.1, 0, 8.6, 0.5, 8.6, rgb('#6d6a60'));
  for (const x of [-3.4, 3.4]) for (const z of [-3.4, 0, 3.4]) s.at(x, 2.3, z, 0.36, 4.4, 0.36, pick());
  for (let i = 0; i < 7; i++) s.at(-3.6 + i * 1.2, 4.7 + (i % 2) * 0.12, 0, 1.16, 0.14, 7.8, pick(), 0, 0, 0.05);
  s.at(0, 2.2, -3.4, 6.6, 3.8, 0.16, pick()); s.at(-2.2, 0.9, 1.2, 1.5, 1.3, 1.5, rgb('#7a5a3a'), 0.3); s.at(-2, 0.75, 2.9, 1.1, 1, 1.1, rgb('#6b6f6a'), 0.9); s.at(2.1, 0.8, -1.4, 1.8, 1.1, 1.2, pick(), 0.1);
  s.bar([3.4, 0, 3.4], [3.4, 9.4, 3.4], 0.55, pick()); s.bar([3.4, 9.2, 3.4], [-1.2, 10.4, 11.4], 0.4, pick()); s.bar([3.4, 7, 3.4], [1.2, 9.7, 7.2], 0.24, pick()); s.bar([-1.2, 10.3, 11.4], [-1.2, 5.6, 11.4], 0.1, rgb('#2b2c2b')); s.at(-1.2, 5.3, 11.4, 0.6, 0.7, 0.6, rgb('#2b2c2b'));
  c.at(0, 5.0, 3.95, 7.6, 0.55, 0.12, one, 0, 0, 0, 0.35); c.at(3.4, 9.9, 3.4, 0.8, 0.8, 0.8, one, 0.4, 0, 0, 1);      // a band along the roof, and the lamp on the crane
  return { steel: s.geometry(), cloth: c.geometry() };
}

/** Slack cable between two world points. With `cut` below 1 it has snapped: it drops from a and trails off along the ground. */
export function cable(a, b, sag, heightAt, cut = 1) {
  const s = new Soup(), n = 18, pts = [], col = rgb('#2b2c2b');
  for (let i = 0; i <= n; i++) {
    const u = i / n, t = cut < 1 ? cut * u ** 1.7 : u, side = cut < 1 ? Math.sin(u * 5 + a[0]) * 1.6 * u * u : 0;
    const x = a[0] + (b[0] - a[0]) * t + side, z = a[2] + (b[2] - a[2]) * t - side, ground = heightAt(x, z) + 0.12;
    const y = cut < 1 ? a[1] - (a[1] - ground) * Math.min(1, u * 1.9) ** 1.15 : a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t);
    pts.push([x, Math.max(ground, y), z]);
  }
  for (let i = 0; i < n; i++) s.bar(pts[i], pts[i + 1], 0.13, col);
  return s.geometry();
}

/** A coastal freighter broken in two, 52 long, bow towards +z, keel at y = 0. Its paint has gone to rust and salt. */
export function freighter() {
  const rnd = seeded(77), s = new Soup(), rust = rgb('#6d3b26'), deep = rgb('#3a2620'), paint = rgb('#5f706c'), white = rgb('#b9b3a1'), dark = rgb('#17191a'), salt = rgb('#cbc5b4');
  // cross-sections: position along the ship, half width at deck, depth of deck, how full the bilge is
  const half = z => z > 12 ? 5.0 * Math.pow(Math.max(0, 1 - ((z - 12) / 14.5) ** 2), 0.72) : z < -20 ? 5.0 * (1 - ((-20 - z) / 6.5) ** 2 * 0.45) : 5.0, deck = z => 8.6 + Math.max(0, z - 10) * 0.16 + Math.max(0, -18 - z) * 0.14;
  const section = z => { const w = half(z), d = deck(z), full = z > 12 ? 1 - (z - 12) / 15 * 0.85 : z < -20 ? 0.6 : 1; return [[0.05, 0], [w * 0.80 * full, 0.35], [w * (0.55 + 0.42 * full), 2.4], [w * (0.72 + 0.27 * full), 5.0], [w, d], [w, d + 1.0]]; };
  const skin = (from, to, steps, holes) => {
    for (let i = 0; i < steps; i++) {
      const z0 = from + (to - from) * i / steps, z1 = from + (to - from) * (i + 1) / steps, A = section(z0), B = section(z1);
      for (const side of [1, -1]) for (let k = 0; k < A.length - 1; k++) {
        if (holes && k > 0 && k < 4 && rnd() < 0.14) continue;                              // plates have fallen in
        const y = (A[k][1] + A[k + 1][1]) / 2, streak = rnd(), c = tint(y < 3.4 ? mix(deep, rust, 0.25 + streak * 0.3) : k === A.length - 2 ? mix(white, rust, 0.1 + streak * 0.2) : mix(paint, rust, 0.10 + (streak > 0.86 ? 0.5 : streak * 0.16) + (y < 5 ? 0.12 : 0)), 0.92 + rnd() * 0.16);
        const p = [side * A[k][0], A[k][1], z0], q = [side * B[k][0], B[k][1], z1], r = [side * B[k + 1][0], B[k + 1][1], z1], t = [side * A[k + 1][0], A[k + 1][1], z0];
        if (side > 0) { s.quad(p, t, r, q, c); s.quad(p, q, r, t, dark); } else { s.quad(p, q, r, t, c); s.quad(p, t, r, q, dark); }
      }
      // deck: open holds amidships, planked elsewhere
      const hold = (z0 > -11 && z0 < 10), w0 = half(z0), w1 = half(z1), y0 = deck(z0), y1 = deck(z1), c = tint(mix(rgb('#5a4a3e'), rust, rnd()), 0.8 + rnd() * 0.35);
      if (!hold) s.quad([-w0, y0, z0], [-w1, y1, z1], [w1, y1, z1], [w0, y0, z0], c);
      else for (const side of [1, -1]) { const a = [side * w0, y0, z0], b = [side * w1, y1, z1], e = [side * w1 * 0.62, y1, z1], f = [side * w0 * 0.62, y0, z0]; if (side > 0) s.quad(a, f, e, b, c); else s.quad(a, b, e, f, c); s.at(side * w0 * 0.62, y0 + 0.35, (z0 + z1) / 2, 0.25, 0.9, Math.abs(z1 - z0), rust); }
    }
  };
  const bulkhead = (z, c, face) => { const a = section(z), pts = [...a.map(([x, y]) => [x, y, z]), ...a.slice().reverse().map(([x, y]) => [-x, y, z])]; for (let i = 1; i < pts.length - 1; i++) { if (face > 0) s.tri(pts[0], pts[i], pts[i + 1], c); else s.tri(pts[0], pts[i + 1], pts[i], c); } };
  const stern = new THREE.Matrix4().compose(new THREE.Vector3(0.6, -2.0, -1.8), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.045, 0.09, -0.16)), new THREE.Vector3(1, 1, 1));
  const bow = new THREE.Matrix4().compose(new THREE.Vector3(-1.4, -2.6, 2.6), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.085, -0.13, 0.24)), new THREE.Vector3(1, 1, 1));
  const parts = [], keep = m => { const g = s.geometry(m); parts.push(g); s.p = []; s.n = []; s.c = []; s.g = []; };

  // stern half: engine room, bridge, funnel
  skin(-26.4, 0, 13, true); bulkhead(-26.4, rust, 1); bulkhead(-1.6, dark, -1); s.at(0, 1.4, -6, 7, 0.4, 9, deep);
  s.at(0, 10.7, -20, 8.6, 3.4, 8.6, mix(white, rust, 0.15)); s.at(0, 13.6, -19.6, 7.4, 2.6, 6.8, white); s.at(0, 16.1, -18.8, 8.8, 2.3, 4.6, mix(white, rust, 0.1)); s.at(0, 17.5, -18.8, 9.4, 0.3, 5.2, rust);
  for (let i = -3; i <= 3; i++) { s.at(i * 1.15, 16.3, -16.45, 0.82, 1.0, 0.12, dark); s.at(i * 1.1, 13.8, -16.15, 0.55, 0.6, 0.12, dark); }
  for (const x of [-4.36, 4.36]) for (let i = 0; i < 4; i++) s.at(x, 10.9, -22.9 + i * 1.9, 0.1, 0.7, 0.7, dark);
  prism(s, 0, -23.0, 1.35, 12, 19.4, 8, rnd, mix(rust, rgb('#7c2f22'), 0.4), { slant: 0.2, chamfer: 0.1, topCol: dark, lean: [0, -0.06] }); s.bar([0, 17, -19.5], [0.6, 24, -20.4], 0.28, rust); s.bar([-1.7, 21.4, -20], [2.4, 21.9, -20.1], 0.16, rust);
  keep(stern);
  // bow half: a cargo mast with its boom down, winches, anchor deck
  skin(1.2, 26.4, 13, true); bulkhead(1.2, dark, 1); s.bar([0, 0.2, 26.3], [0, 12.4, 26.5], 0.42, rust); s.at(0, 1.4, 6, 7, 0.4, 8, deep);
  s.at(0, 10.1, 12.4, 5.4, 1.8, 2.6, mix(white, rust, 0.4)); s.bar([0, 9, 12.6], [0.4, 21, 12.2], 0.5, rust); s.bar([0.3, 19.6, 12.2], [3.4, 9.3, 1.6], 0.24, rust); s.bar([0.3, 18.4, 12.2], [-2.4, 11.4, 22.6], 0.2, rust);
  s.at(-1.5, 11.2, 19.4, 1.4, 1.2, 1.2, deep); s.at(1.5, 11.2, 19.4, 1.4, 1.2, 1.2, deep); s.at(0, 9.6, 6.4, 5.0, 0.35, 4.4, mix(rust, paint, 0.4), 0.2, 0.12, 0.05);
  keep(bow);
  // loose cargo and plates around the break
  for (let i = 0; i < 9; i++) { const a = rnd() * 6.28, d = 6.5 + rnd() * 6, col = [rgb('#7a4a2c'), rgb('#49605e'), rgb('#7b6f56')][i % 3]; s.at(Math.cos(a) * d, 1.3 + rnd() * 0.5, Math.sin(a) * d * 1.1, 1.8 + rnd() * 1.4, 1.5, 1.8, tint(col, 0.9), a, rnd() * 0.5, rnd() * 0.5); }
  keep();
  const all = new Soup(); for (const g of parts) { for (const [k, name] of [['p', 'position'], ['n', 'normal'], ['c', 'color'], ['g', 'glow']]) { const a = g.attributes[name].array; for (let i = 0; i < a.length; i++) all[k].push(a[i]); } g.dispose(); }
  return all.geometry();
}

/** The bank of salt that has grown around and into the broken hull: a low, lumpy mound that slides under the brine. */
export function saltCollar() {
  const s = new Soup(), rnd = seeded(12), N = 132, rings = 13, wave = (a, k) => 0.5 + 0.23 * Math.sin(a * 3 + 1.1) + 0.16 * Math.sin(a * 7 + 4) + 0.11 * Math.sin(a * 13 + k * 2.1) + 0.05 * Math.sin(a * 29 + k * 5);
  // the two halves of the ship lie at different angles; the mound follows their keels
  const spine = z => z > 0 ? -1.4 - z * 0.13 : 0.6 + z * 0.09, rows = [];
  for (let k = 0; k <= rings; k++) {
    const t = k / rings, inner = Math.min(1, t / 0.42), outer = Math.min(1, Math.max(0, (t - 0.42) / 0.58));          // under the hull first, then the open shore
    rows.push(Array.from({ length: N }, (_, i) => {
      const a = i / N * Math.PI * 2, reach = (0.5 + wave(a, 0) * 1.6) * 4.0, m = Math.hypot(Math.sin(a) * 2.2, Math.cos(a)) || 1, side = Math.pow(Math.abs(Math.sin(a)), 0.75) * Math.sign(Math.sin(a));
      const z = Math.cos(a) * 26 * inner + Math.cos(a) / m * reach * 0.6 * outer, x = spine(z) + side * 5.0 * inner + Math.sin(a) * 2.2 / m * reach * outer, lump = 0.55 * (wave(a * 2 + t * 5, k) - 0.5) * Math.min(1, t * 4);
      return [x, 1.75 * Math.pow(1 - outer, 1.5) + 0.25 * (1 - inner) + lump * (1 - outer * 0.7) - outer * 0.6, z];
    }));
  }
  for (let k = 0; k < rings; k++) for (let i = 0; i < N; i++) { const j = (i + 1) % N; s.quad(rows[k][i], rows[k + 1][i], rows[k + 1][j], rows[k][j], tint([1, 1, 1], 0.94 + rnd() * 0.12)); }
  return s.geometry();
}
