// Procedural modelling kit. Pure data: no three.js and no DOM, so every model can be built and checked in Node.
//
// A Kit holds the parts of one model. A Part (Sculpt) collects faces through shape helpers.
// Shapes are given as "verts + polygons"; the kit works out winding by signed volume, so helpers never worry about it.
// Kit.finish() bakes light: a voxel occlusion pass darkens crevices and the ground line, bevels tagged as edges get a highlight.
//
// Axes: +Z forward, +Y up, +X is the unit's left (port) side. Helpers take the centre of the base, with y at the bottom.

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ vectors and matrices (3x4, row major)
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

function mulMat(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
    }
  }
  return o;
}
// Translate, then turn by ry, rx, rz (applied to the shape in the order rz, rx, ry), then scale.
function compose(x, y, z, { rx = 0, ry = 0, rz = 0, s = 1, sx = s, sy = s, sz = s } = {}) {
  const cx = Math.cos(rx), sX = Math.sin(rx), cy = Math.cos(ry), sY = Math.sin(ry), cz = Math.cos(rz), sZ = Math.sin(rz);
  return [
    (cy * cz + sY * sX * sZ) * sx, (-cy * sZ + sY * sX * cz) * sy, sY * cx * sz, x,
    cx * sZ * sx, cx * cz * sy, -sX * sz, y,
    (-sY * cz + cy * sX * sZ) * sx, (sY * sZ + cy * sX * cz) * sy, cy * cx * sz, z,
  ];
}
const apply = (m, p) => [
  m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
  m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
  m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
];

// ------------------------------------------------------------------ materials
const toLinear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export function hex(h) {
  const n = parseInt(h.slice(1), 16);
  return [toLinear((n >> 16 & 255) / 255), toLinear((n >> 8 & 255) / 255), toLinear((n & 255) / 255)];
}
// team: share of the surface that takes the owner's colour. glow: emissive share.
export const mat = (color, { team = 0, glow = 0 } = {}) => ({ c: typeof color === 'string' ? hex(color) : color, team, glow });

// ------------------------------------------------------------------ 2D outlines
// Points on an arc, inclusive of both ends.
export function arc(cx, cy, r, a0, a1, n, ry = r) {
  const o = [];
  for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); o.push([cx + Math.cos(a) * r, cy + Math.sin(a) * ry]); }
  return o;
}
// Square foot, rounded shoulders: the Solmark hood section. Base sits on y = 0.
export function hoodSection(w, h, r, n = 3) {
  const x = w / 2, k = Math.min(r, x, Math.max(h * 0.4, h - 0.22)); // keep a strip of upright side, bevels need it
  return [[x, 0], ...arc(x - k, h - k, k, 0, Math.PI / 2, n), ...arc(k - x, h - k, k, Math.PI / 2, Math.PI, n), [-x, 0]];
}
// Rectangle with cut corners, centred.
export function cutRect(w, d, c) {
  const x = w / 2, z = d / 2;
  if (!c) return [[x, -z], [x, z], [-x, z], [-x, -z]];
  return [[x, c - z], [x, z - c], [x - c, z], [c - x, z], [-x, z - c], [-x, c - z], [c - x, -z], [x - c, -z]];
}
export const circle = (r, n, a = 0) => Array.from({ length: n }, (_, i) => [Math.cos(a + i / n * TAU) * r, Math.sin(a + i / n * TAU) * r]);
// Plan of a ship: square-ish stern at z0, widest at the shoulders, pointed bow at z1.
export function shipPlan(w, z0, z1, { stern = 0.78, shoulder = 0.45 } = {}) {
  const x = w / 2, l = z1 - z0, zs = z0 + l * shoulder;
  const side = [[x * stern, z0], [x, z0 + l * 0.18], [x, zs], [x * 0.82, zs + (z1 - zs) * 0.45], [x * 0.44, zs + (z1 - zs) * 0.8]];
  return [...side, [0, z1], ...side.map(([a, z]) => [-a, z]).reverse()];
}
// Move every edge of a closed outline inwards by d (mitred, with the miter clamped).
export function inset(poly, d) {
  const n = poly.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const s = area > 0 ? 1 : -1;
  return poly.map((p, i) => {
    const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n];
    let e0 = [p[0] - a[0], p[1] - a[1]], e1 = [b[0] - p[0], b[1] - p[1]];
    const l0 = Math.hypot(...e0) || 1, l1 = Math.hypot(...e1) || 1;
    e0 = [e0[0] / l0, e0[1] / l0]; e1 = [e1[0] / l1, e1[1] / l1];
    const nx = -(e0[1] + e1[1]) * s, ny = (e0[0] + e1[0]) * s, l = Math.hypot(nx, ny) || 1;
    const cos = clamp((nx * -e0[1] * s + ny * e0[0] * s) / l, 0.4, 1);
    return [p[0] + nx / l * d / cos, p[1] + ny / l * d / cos];
  });
}
// Ear clipping for a simple polygon given as 2D points. Returns index triples.
function earClip(pts) {
  const idx = pts.map((_, i) => i), out = [];
  let area = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
  const s = area >= 0 ? 1 : -1;
  const turn = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * s;
  let guard = 0;
  while (idx.length > 3 && guard++ < 500) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
      const a = pts[ia], b = pts[ib], c = pts[ic];
      if (turn(a, b, c) <= 1e-12) continue;
      if (idx.some(k => k !== ia && k !== ib && k !== ic && turn(a, b, pts[k]) > 0 && turn(b, c, pts[k]) > 0 && turn(c, a, pts[k]) > 0)) continue;
      out.push([ia, ib, ic]); idx.splice(i, 1); cut = true;
      break;
    }
    if (!cut) idx.splice(0, 1);
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return out;
}

// ------------------------------------------------------------------ one part
export class Sculpt {
  constructor(name, parent, pivot, anim) {
    this.name = name; this.parent = parent; this.pivot = pivot; this.anim = anim;
    this.pos = []; this.nrm = []; this.base = []; this.team = []; this.glow = []; this.edge = []; this.probe = []; this.idx = [];
    this.m = IDENTITY; this.stack = [];
  }

  // Run fn with everything inside moved, turned or scaled.
  in(x, y, z, o, fn) {
    if (typeof o === 'function') { fn = o; o = {}; }
    this.stack.push(this.m);
    this.m = mulMat(this.m, compose(x, y, z, o));
    fn();
    this.m = this.stack.pop();
    return this;
  }
  // Run fn twice: as written, and mirrored to the other side (x to -x). fn gets +1 or -1.
  mir(fn) {
    fn(1);
    this.stack.push(this.m);
    this.m = mulMat(this.m, compose(0, 0, 0, { sx: -1 }));
    fn(-1);
    this.m = this.stack.pop();
    return this;
  }
  // Run fn n times around the vertical axis. fn gets the index and the angle.
  spin(n, fn, a0 = 0) {
    for (let i = 0; i < n; i++) this.in(0, 0, 0, { ry: a0 + i / n * TAU }, () => fn(i, a0 + i / n * TAU));
    return this;
  }
  // A point in the current local space, in part space (for muzzles).
  point(x, y, z) { return apply(this.m, [x, y, z]); }

  // Core emitter. verts: [x,y,z][]; faces: { i: index[], e: edge tone, m: material override }[].
  // crease: faces meeting at less than this angle (radians) share smooth normals. keep: trust the given winding.
  emit(material, verts, faces, { crease = 0, keep = false } = {}) {
    const P = verts.map(v => apply(this.m, v));
    const F = faces.filter(f => f.i.length > 2);
    // winding: a closed shell must have positive volume about its own centre
    let flip = false;
    if (keep) {
      const m = this.m;
      const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]);
      flip = det < 0;
    } else {
      const c = mul3(P.reduce(add3, [0, 0, 0]), 1 / P.length);
      let vol = 0;
      for (const f of F) {
        const a = sub(P[f.i[0]], c);
        for (let k = 1; k < f.i.length - 1; k++) vol += dot(a, cross(sub(P[f.i[k]], c), sub(P[f.i[k + 1]], c)));
      }
      flip = vol < 0;
    }
    const polys = F.map(f => (flip ? [...f.i].reverse() : f.i));
    // Newell normals carry the face area in their length, which is what smooth shading wants to weight by
    const N = polys.map(i => {
      const n = [0, 0, 0];
      for (let k = 0; k < i.length; k++) {
        const a = P[i[k]], b = P[i[(k + 1) % i.length]];
        n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
      }
      return n;
    });
    const U = N.map(unit);
    let around = null, cache = null;
    const limit = Math.cos(crease);
    if (crease > 0) {
      around = verts.map(() => []); cache = verts.map(() => []);
      polys.forEach((i, f) => i.forEach(v => around[v].push(f)));
    }
    polys.forEach((poly, f) => {
      const src = F[f], M = src.m || material, e = src.e || 0;
      if (Math.hypot(...N[f]) < 1e-9) return;
      const mid = mul3(poly.map(i => P[i]).reduce(add3, [0, 0, 0]), 1 / poly.length);
      const out = poly.map(v => {
        let n = U[f];
        if (crease > 0) {
          let sum = [0, 0, 0];
          for (const g of around[v]) if (dot(U[g], U[f]) >= limit) sum = add3(sum, N[g]);
          n = unit(sum);
          const hit = cache[v].find(c => c.m === M && c.e === e && dot(c.n, n) > 0.9995);
          if (hit) return hit.k;
        }
        const k = this.push(P[v], n, M, e, lerpPoint(P[v], mid, 0.12));
        if (crease > 0) cache[v].push({ n, m: M, e, k });
        return k;
      });
      for (const [a, b, c] of this.triangulate(poly, P, U[f])) this.idx.push(out[a], out[b], out[c]);
    });
    return this;
  }
  triangulate(poly, P, n) {
    if (poly.length === 3) return [[0, 1, 2]];
    if (poly.length === 4) {
      const d = (a, b) => Math.hypot(...sub(P[poly[a]], P[poly[b]]));
      // the split must keep both halves facing the same way as the whole
      const ok = (a, b, c) => dot(cross(sub(P[poly[b]], P[poly[a]]), sub(P[poly[c]], P[poly[a]])), n) > 0;
      const first = [[0, 1, 2], [0, 2, 3]], second = [[1, 2, 3], [1, 3, 0]];
      if (!first.every(t => ok(...t))) return second;
      if (!second.every(t => ok(...t))) return first;
      return d(0, 2) <= d(1, 3) ? first : second;
    }
    // flatten on the dominant axis and clip ears, so concave caps come out right
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    const [u, v] = ax > ay && ax > az ? [1, 2] : ay > az ? [2, 0] : [0, 1];
    return earClip(poly.map(i => [P[i][u], P[i][v]]));
  }
  push(p, n, M, e, probe) {
    this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.base.push(M.c[0], M.c[1], M.c[2]);
    this.team.push(M.team); this.glow.push(M.glow); this.edge.push(e); this.probe.push(probe[0], probe[1], probe[2]);
    return this.pos.length / 3 - 1;
  }

  // Skin a list of closed rings. A ring with one point is a tip.
  // edges[k]: tone of the band between ring k and k+1. capA / capB: false, true, or a material. band: per-face tone fn(k, j).
  loft(material, rings, { capA = true, capB = true, crease = 0, edges = [], edgeA = 0, edgeB = 0, band = null, mats = [] } = {}) {
    const verts = [], start = [], faces = [];
    for (const r of rings) { start.push(verts.length); for (const p of r) verts.push(p); }
    for (let k = 0; k < rings.length - 1; k++) {
      const a = rings[k].length, b = rings[k + 1].length, n = Math.max(a, b);
      for (let j = 0; j < n; j++) {
        const q = (j + 1) % n, A = start[k], B = start[k + 1];
        const i = a === 1 ? [A, B + q, B + j] : b === 1 ? [A + j, A + q, B] : [A + j, A + q, B + q, B + j];
        faces.push({ i, e: (edges[k] || 0) + (band ? band(k, j) : 0), m: mats[k] });
      }
    }
    const last = rings.length - 1;
    const cap = (k, m, e, rev) => {
      if (!m || rings[k].length < 3) return;
      const i = rings[k].map((_, j) => start[k] + j);
      faces.push({ i: rev ? i.reverse() : i, e, m: m === true ? undefined : m });
    };
    cap(0, capA, edgeA, true); cap(last, capB, edgeB, false);
    return this.emit(material, verts, faces, { crease });
  }

  // Bevelled block. b: top bevel, c: cut on the upright corners, bb: bottom bevel, tx/tz: top size as a share, sx/sz: top shift.
  box(material, x, y, z, w, h, d, { b, c = 0, bb = 0, tx = 1, tz = 1, sx = 0, sz = 0, rx = 0, ry = 0, rz = 0, top, open = false } = {}) {
    if (b === undefined) b = clamp(Math.min(w * tx, h, d * tz) * 0.16, 0.02, 0.22);
    c = Math.min(c, Math.max(0, Math.min(w * tx, d * tz) / 2 - b - 0.02));
    const plan = cutRect(1, 1, 0), cw = c / w, cd = c / d;
    const p = c ? [[0.5, cd - 0.5], [0.5, 0.5 - cd], [0.5 - cw, 0.5], [cw - 0.5, 0.5], [-0.5, 0.5 - cd], [-0.5, cd - 0.5], [cw - 0.5, -0.5],
      [0.5 - cw, -0.5]] : plan;
    const ring = (t, ins) => p.map(([a, q]) => {
      const W = w * lerp(1, tx, t), D = d * lerp(1, tz, t);
      return [a * W - Math.sign(a) * Math.min(ins, W / 2 - 0.001) * (Math.abs(a) > 0.499 ? 1 : 0.6) + sx * t, h * t,
        q * D - Math.sign(q) * Math.min(ins, D / 2 - 0.001) * (Math.abs(q) > 0.499 ? 1 : 0.6) + sz * t];
    });
    const rings = [], edges = [];
    if (bb) { rings.push(ring(0, bb), ring(bb / h, 0)); edges.push(-0.6); } else rings.push(ring(0, 0));
    edges.push(0);
    if (b) { rings.push(ring(1 - b / h, 0), ring(1, b)); edges.push(1); } else rings.push(ring(1, 0));
    this.in(x, y, z, { rx, ry, rz }, () => this.loft(material, rings, { edges, capA: !open, edgeA: -0.6, capB: top || true, edgeB: 0.15 }));
    return this;
  }

  // Outline in plan ([x, z] points) pulled straight up. b: top bevel. grow: scale of the top outline, or [sx, sz].
  up(material, plan, y, h, { b = 0.08, bb = 0, grow = 1, sx = 0, sz = 0, top, crease = 0, open = false, mid = null } = {}) {
    const [gx, gz] = Array.isArray(grow) ? grow : [grow, grow];
    const at = (pl, t) => pl.map(([px, pz]) => [px * lerp(1, gx, t) + sx * t, y + h * t, pz * lerp(1, gz, t) + sz * t]);
    const rings = [], edges = [];
    if (bb) { rings.push(at(inset(plan, bb), 0), at(plan, bb / h)); edges.push(-0.6); } else rings.push(at(plan, 0));
    if (mid) { rings.push(at(mid.plan, mid.t)); edges.push(0); }
    edges.push(0);
    if (b) { rings.push(at(plan, 1 - b / h), at(inset(plan, b), 1)); edges.push(1); } else rings.push(at(plan, 1));
    return this.loft(material, rings, { edges, capA: !open, edgeA: -0.6, capB: top || true, edgeB: 0.15, crease });
  }

  // Side profile ([z, y] points) pulled across x, centred on x. b: bevel on both sides. widthAt(z, y) scales the half width.
  across(material, profile, x, w, { b = 0.06, widthAt = null, crease = 0, side, band = null, edge = 0 } = {}) {
    const half = w / 2, k = ([z, y]) => (widthAt ? widthAt(z, y) : 1);
    const at = (pr, src, xx, s) => pr.map(([z, y], i) => [x + s * xx * k(src[i]), y, z]);
    const thin = b ? inset(profile, b) : profile;
    const rings = b
      ? [at(thin, profile, half, -1), at(profile, profile, half - b, -1), at(profile, profile, half - b, 1), at(thin, profile, half, 1)]
      : [at(profile, profile, half, -1), at(profile, profile, half, 1)];
    return this.loft(material, rings, { edges: b ? [0.7, edge, 0.7] : [edge], capA: side || true, capB: side || true, crease, band });
  }

  // Cross-section ([x, y] points) pulled along z from z0 to z1. s0 / s1 scale the ends, dy lifts the far end.
  along(material, section, z0, z1, { b = 0.06, s0 = 1, s1 = 1, dy = 0, crease = 0, x = 0, y = 0, capA = true, capB = true, front, edge = 0 } = {}) {
    const S0 = Array.isArray(s0) ? s0 : [s0, s0], S1 = Array.isArray(s1) ? s1 : [s1, s1];
    const l = z1 - z0, thin = b ? inset(section, b) : section;
    const at = (sec, t) => sec.map(([px, py]) => [x + px * lerp(S0[0], S1[0], t), y + dy * t + py * lerp(S0[1], S1[1], t), z0 + l * t]);
    const k = Math.min(0.45, b / Math.abs(l));
    const rings = b ? [at(thin, 0), at(section, k), at(section, 1 - k), at(thin, 1)] : [at(section, 0), at(section, 1)];
    return this.loft(material, rings, { edges: b ? [0.7, edge, 0.7] : [edge], capA, capB: front || capB, crease });
  }

  // Round body: profile of [radius, distance along the axis]. A radius of 0 closes to a point.
  lathe(material, x, y, z, profile, { n = 12, axis = 'y', crease = 0.62, capA = true, capB = true, edges = [], phase = 0, mats = [] } = {}) {
    const put = axis === 'y' ? (a, r, t) => [x + Math.cos(a) * r, y + t, z + Math.sin(a) * r]
      : axis === 'z' ? (a, r, t) => [x + Math.cos(a) * r, y + Math.sin(a) * r, z + t]
        : (a, r, t) => [x + t, y + Math.cos(a) * r, z + Math.sin(a) * r];
    const rings = profile.map(([r, t]) => (r < 1e-4 ? [put(0, 0, t)] : Array.from({ length: n }, (_, i) => put(phase + i / n * TAU, r, t))));
    return this.loft(material, rings, { capA, capB, crease, edges, mats });
  }
  cyl(material, x, y, z, r, h, { r2 = r, n = 10, axis = 'y', b = Math.min(0.08, Math.min(r, r2) * 0.25, Math.abs(h) * 0.3), bb = 0, crease = 0.72,
    phase = 0, top, open = false } = {}) {
    const s = Math.sign(h) || 1, prof = [], edges = [];
    if (bb) { prof.push([r - bb, 0], [r, bb * s]); edges.push(0); } else prof.push([r, 0]);
    edges.push(0);
    if (b) { prof.push([r2, h - b * s], [r2 - b, h]); edges.push(1); } else prof.push([r2, h]);
    return this.lathe(material, x, y, z, prof, { n, axis, crease, edges, phase, capA: !open, capB: top || true });
  }
  dome(material, x, y, z, r, { n = 12, m = 4, h = r, axis = 'y', crease = 1.2, open = false } = {}) {
    const prof = [];
    for (let i = 0; i <= m; i++) { const a = i / m * Math.PI / 2; prof.push([i === m ? 0 : Math.cos(a) * r, Math.sin(a) * h]); }
    return this.lathe(material, x, y, z, prof, { n, axis, crease, capA: !open });
  }
  ball(material, x, y, z, r, { n = 10, m = 6, sy = 1, crease = 1.4 } = {}) {
    const prof = [];
    for (let i = 0; i <= m; i++) { const a = i / m * Math.PI - Math.PI / 2; prof.push([i % m ? Math.cos(a) * r : 0, Math.sin(a) * r * sy]); }
    return this.lathe(material, x, y, z, prof, { n, crease });
  }
  // Thin bowl opening along +axis: outside, lip, inside.
  dish(material, x, y, z, r, depth, { n = 14, axis = 'z', inner, t = 0.08, m = 2 } = {}) {
    const prof = [], mats = [], edges = [];
    for (let i = 0; i <= m; i++) { const k = i / m; prof.push([Math.max(0.02, r * k), depth * k * k - t]); }
    prof.push([r, depth]);
    for (let i = m - 1; i >= 0; i--) { const k = i / m; prof.push([i ? r * k : 0, depth * k * k]); }
    for (let i = 0; i < prof.length - 1; i++) { mats.push(i > m ? inner : undefined); edges.push(i === m ? 1 : 0); }
    return this.lathe(material, x, y, z, prof, { n, axis, crease: 0.8, mats, edges });
  }

  // Round bar along a path. r may be a number or one radius per point. sq: flatten to this height share.
  tube(material, pts, r, { n = 6, crease = 1.1, capA = true, capB = true, sq = 1, up = null, closed = false, phase = 0, edges = [] } = {}) {
    const radius = i => (Array.isArray(r) ? r[i] : r), N = pts.length;
    const dir = i => unit(sub(pts[closed ? (i + 1) % N : Math.min(N - 1, i + 1)], pts[closed ? (i + N - 1) % N : Math.max(0, i - 1)]));
    let side = null;
    const rings = pts.map((p, i) => {
      const t = dir(i);
      // carry the frame along the path so the bar does not twist
      let s = side ? sub(side, mul3(t, dot(side, t))) : cross(up || (Math.abs(t[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]), t);
      if (Math.hypot(...s) < 1e-4) s = cross([1, 0, 0], t);
      s = unit(s); side = s;
      const u = cross(t, s), R = radius(i);
      if (R < 1e-4) return [p];
      return Array.from({ length: n }, (_, k) => {
        const a = phase + k / n * TAU;
        return add3(p, add3(mul3(s, Math.cos(a) * R), mul3(u, Math.sin(a) * R * sq)));
      });
    });
    if (closed) rings.push(rings[0]);
    return this.loft(material, rings, { capA: capA && !closed, capB: capB && !closed, crease, edges });
  }
  // Straight square strut, the cheapest bar.
  bar(material, a, b, r, { n = 4, r2 = r } = {}) {
    return this.tube(material, [a, b], [r, r2], { n, crease: n > 5 ? 1 : 0, phase: n === 4 ? Math.PI / 4 : 0 });
  }

  // Flat marking laid on a surface that faces up (or turned by the transform). Drawn just proud of the surface.
  mark(material, x, y, z, w, d, { ry = 0, rx = 0, rz = 0, e = 0 } = {}) {
    return this.in(x, y, z, { rx, ry, rz }, () => this.emit(material,
      [[-w / 2, 0, -d / 2], [-w / 2, 0, d / 2], [w / 2, 0, d / 2], [w / 2, 0, -d / 2]], [{ i: [0, 1, 2, 3], e }], { keep: true }));
  }
  // Same, facing +Z.
  sign(material, x, y, z, w, h, { ry = 0, rx = 0, rz = 0, e = 0 } = {}) {
    return this.in(x, y, z, { rx, ry, rz }, () => this.emit(material,
      [[-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0]], [{ i: [0, 1, 2, 3], e }], { keep: true }));
  }
  // Arbitrary marking polygon in plan, facing up.
  flat(material, plan, y, { e = 0 } = {}) {
    let area = 0;
    plan.forEach((p, i) => { const q = plan[(i + 1) % plan.length]; area += p[0] * q[1] - q[0] * p[1]; });
    const pl = area > 0 ? [...plan].reverse() : plan;
    return this.emit(material, pl.map(([x, z]) => [x, y, z]), [{ i: pl.map((_, i) => i), e }], { keep: true });
  }
  // A subdivided top so baked shade has somewhere to sit. Used by slabs.
  sheet(material, x, y, z, w, d, nx, nz, tone = null) {
    const verts = [], faces = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) verts.push([x + (i / nx - 0.5) * w, y, z + (j / nz - 0.5) * d]);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      faces.push({ i: [a, a + nx + 1, a + nx + 2, a + 1], e: tone ? tone(i, j) : 0 });
    }
    return this.emit(material, verts, faces, { keep: true });
  }
  // A row of small studs from a to b.
  studs(material, a, b, n, size = 0.08, h = size * 0.6) {
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1);
      this.box(material, lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), size, h, size, { b: 0, tx: 0.6, tz: 0.6, open: true });
    }
    return this;
  }
}
const lerpPoint = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// ------------------------------------------------------------------ one model
export class Kit {
  constructor(def) { this.def = def; this.parts = []; this.muzzles = {}; }
  // parent: part object or null. pivot: in parent space.
  part(name, parent = null, pivot = [0, 0, 0], anim = null) {
    const p = new Sculpt(name, parent ? this.parts.indexOf(parent) : -1, pivot, anim);
    this.parts.push(p);
    return p;
  }
  // Register where weapon w fires from, in the part's current local space.
  muzzle(w, part, x, y, z) {
    const [a, b, c] = part.point(x, y, z);
    (this.muzzles[w] ||= []).push({ part: this.parts.indexOf(part), x: a, y: b, z: c });
    return this;
  }
  restOffset(i) {
    let o = [0, 0, 0];
    for (let k = i; k >= 0; k = this.parts[k].parent) o = add3(o, this.parts[k].pivot);
    return o;
  }

  // Bake shading and return plain typed arrays per part.
  finish({ air = false } = {}) {
    const offsets = this.parts.map((_, i) => this.restOffset(i));
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    this.parts.forEach((p, i) => {
      for (let k = 0; k < p.pos.length; k++) {
        const v = p.pos[k] + offsets[i][k % 3];
        if (v < min[k % 3]) min[k % 3] = v;
        if (v > max[k % 3]) max[k % 3] = v;
      }
    });
    const grid = this.occupancy(offsets, min, max);
    const height = Math.max(0.5, max[1]);
    const parts = this.parts.map((p, i) => this.bake(p, offsets[i], grid, height, air));
    return { parts, muzzles: this.muzzles, bounds: { min, max } };
  }

  // Coarse solid map of the whole model at rest.
  occupancy(offsets, min, max) {
    const floor = Math.max(min[1], -0.5);
    const size = Math.max(max[0] - min[0], max[1] - floor, max[2] - min[2]) / 44 || 0.1;
    const n = [0, 1, 2].map(a => Math.ceil((max[a] - (a === 1 ? floor : min[a])) / size) + 3);
    const o = [min[0] - size, floor - size, min[2] - size], cells = new Uint8Array(n[0] * n[1] * n[2]);
    this.parts.forEach((p, i) => {
      const off = offsets[i];
      for (let t = 0; t < p.idx.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map(k => {
          const v = p.idx[t + k] * 3;
          return [p.pos[v] + off[0], p.pos[v + 1] + off[1], p.pos[v + 2] + off[2]];
        });
        const u = sub(b, a), w = sub(c, a), steps = Math.max(1,
          Math.ceil(Math.max(Math.hypot(...u), Math.hypot(...w), Math.hypot(...sub(c, b))) / (size * 0.75)));
        for (let j = 0; j <= steps; j++) for (let k = 0; k <= steps - j; k++) {
          const q = j / steps, r = k / steps;
          const x = (a[0] + u[0] * q + w[0] * r - o[0]) / size | 0, y = (a[1] + u[1] * q + w[1] * r - o[1]) / size,
            z = (a[2] + u[2] * q + w[2] * r - o[2]) / size | 0;
          if (y >= 0 && x >= 0 && z >= 0 && x < n[0] && y < n[1] && z < n[2]) cells[((y | 0) * n[2] + z) * n[0] + x] = 1;
        }
      }
    });
    return { size, n, o, cells };
  }

  bake(p, off, grid, height, air) {
    const count = p.pos.length / 3, color = new Float32Array(count * 3), team = new Float32Array(count), glow = new Float32Array(p.glow);
    const { size, n, o, cells } = grid;
    const solid = (x, y, z) => {
      if (y < 0) return !air;
      const i = (x - o[0]) / size | 0, j = (y - o[1]) / size | 0, k = (z - o[2]) / size | 0;
      return i >= 0 && j >= 0 && k >= 0 && i < n[0] && j < n[1] && k < n[2] && cells[(j * n[2] + k) * n[0] + i] === 1;
    };
    for (let v = 0; v < count; v++) {
      const N = [p.nrm[v * 3], p.nrm[v * 3 + 1], p.nrm[v * 3 + 2]];
      const P = [p.probe[v * 3] + off[0], p.probe[v * 3 + 1] + off[1], p.probe[v * 3 + 2] + off[2]];
      let shade = 1;
      if (p.glow[v] < 0.5) {
        // seven rays over the hemisphere; near hits count more
        const t = unit(cross(N, Math.abs(N[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0])), b = cross(N, t);
        let hit = 0;
        for (let r = 0; r < 7; r++) {
          const a = r / 6 * TAU, c = r === 6 ? 1 : 0.6, s = r === 6 ? 0 : 0.8;
          const d = [0, 1, 2].map(k => N[k] * c + (t[k] * Math.cos(a) + b[k] * Math.sin(a)) * s);
          for (const [far, w] of RAYS) {
            const l = far * size;
            if (solid(P[0] + N[0] * size * 1.1 + d[0] * l, P[1] + N[1] * size * 1.1 + d[1] * l, P[2] + N[2] * size * 1.1 + d[2] * l)) {
              hit += w;
              break;
            }
          }
        }
        const rise = clamp((P[1] + 0.02 * height) / (height * 0.55), 0, 1);
        shade = (1 - 0.58 * hit / 7) * lerp(air ? 0.88 : 0.76, 1.05, rise) * lerp(0.72, 1, clamp(N[1] * 0.5 + 0.75, 0, 1));
        const e = p.edge[v];
        shade *= e > 0 ? 1 + 0.42 * e : 1 + 0.4 * e;
        // small steady differences between plates, keyed on where the plate is
        shade *= 0.97 + 0.06 * hash(Math.round(N[0] * 9 + P[0] * 1.7) + 31 * Math.round(P[1] * 1.9) + 97 * Math.round(P[2] * 1.7));
      }
      // Team colour replaces `color` by the share `team`, so shade on a painted plate has to live in that share.
      const T = p.team[v], hi = shade > 1 ? Math.min(0.5, (shade - 1) * 0.55) : 0, lo = Math.min(1, shade);
      const share = clamp(T * lo * (1 - hi), 0, 0.995), rest = 1 - share;
      for (let k = 0; k < 3; k++) {
        const own = p.base[v * 3 + k];
        const want = own * (1 - T) * lo * (1 - hi) + hi * (T > 0 ? T * 0.9 + (1 - T) * lerp(own, 1, 0.45) : lerp(own * 1.9, 0.75, 0.3));
        color[v * 3 + k] = p.glow[v] > 0.5 ? own : Math.min(1, want / rest);
      }
      team[v] = share;
    }
    const Index = count > 65535 ? Uint32Array : Uint16Array;
    return { name: p.name, parent: p.parent, pivot: p.pivot, anim: p.anim, position: new Float32Array(p.pos), normal: new Float32Array(p.nrm),
      color, team, glow, index: new Index(p.idx) };
  }
}
const RAYS = [[0.6, 1], [1.7, 0.85], [3.2, 0.6], [5.5, 0.35], [9, 0.18]];
function hash(n) {
  let h = Math.imul(n | 0, 374761393) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
