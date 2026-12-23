// Land shapes for the picture, worked out on the CPU: the fine ground grid with ribbed cliffs, the country beyond the
// map's edge, the worn tracks between the bases, and the brine surfaces. Reads the shared map; never changes it.
import * as THREE from 'three';
import { fbm, CELL, HCELL } from '../sim/map.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const ridge = (x, z, s, o) => 1 - Math.abs(fbm(x, z, s, o)) * 2.4;

export const fineOf = map => map.size + 1;      // the drawn grid has one vertex per world unit
export const CHUNK = 64;                        // chunks are 64 units wide, 8 x 8 of them on a ground 512 wide
/** The land beyond: 768 units on every side. */
export const outerOf = map => ({ min: -768, size: map.size + 1536, n: (map.size + 1536) / 8 + 1, cell: 8 });

/**
 * One vertex per unit. Wherever ground units can stand the surface is exactly the sim's height field, so nothing floats or
 * sinks. Only cliff faces are reshaped: they are pushed in and out along the slope into buttresses and gullies.
 */
export function buildFineGrid(map) {
  const { gn: GN, hn: HN } = map, n = fineOf(map), pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), H = map.height;
  // stand[k] = 1 where a vertex touches ground that units use
  const stand = new Uint8Array(n * n);
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) if (map.pass[j * GN + i]) for (let b = -1; b <= CELL + 1; b++) for (let a = -1; a <= CELL + 1; a++) { const x = i * CELL + a, z = j * CELL + b; if (x >= 0 && z >= 0 && x < n && z < n) stand[z * n + x] = 1; }
  const at = (i, j) => H[Math.min(HN - 1, Math.max(0, j)) * HN + Math.min(HN - 1, Math.max(0, i))];
  const bilinear = (x, z) => { const i = Math.min(HN - 2, x >> 1), j = Math.min(HN - 2, z >> 1), u = (x - i * 2) / 2, v = (z - j * 2) / 2; return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v); };
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const k = z * n + x; let px = x, pz = z; const y = bilinear(x, z);
    if (!stand[k] && x > 1 && z > 1 && x < n - 2 && z < n - 2) {
      const gx = (bilinear(x + 2, z) - bilinear(x - 2, z)) / 4, gz = (bilinear(x, z + 2) - bilinear(x, z - 2)) / 4, g = Math.hypot(gx, gz);
      const amount = smooth(0.8, 2.4, g);
      if (amount > 0) {
        const push = (ridge(x / 9, z / 9, 83, 2) * 1.5 - 0.6 + fbm(x / 3.4, z / 3.4, 89, 2) * 1.5) * amount;
        px -= gx / g * push; pz -= gz / g * push;
      }
    }
    pos[k * 3] = px; pos[k * 3 + 1] = y; pos[k * 3 + 2] = pz;
  }
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const k = z * n + x, e = stand[k] ? 2 : 1, l = (z * n + Math.max(0, x - e)) * 3, r = (z * n + Math.min(n - 1, x + e)) * 3, u = (Math.max(0, z - e) * n + x) * 3, d = (Math.min(n - 1, z + e) * n + x) * 3;
    const ax = pos[r] - pos[l], ay = pos[r + 1] - pos[l + 1], az = pos[r + 2] - pos[l + 2], bx = pos[d] - pos[u], by = pos[d + 1] - pos[u + 1], bz = pos[d + 2] - pos[u + 2];
    let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax; const m = Math.hypot(nx, ny, nz) || 1;
    nor[k * 3] = nx / m; nor[k * 3 + 1] = ny / m; nor[k * 3 + 2] = nz / m;
  }
  return { pos, nor, stand };
}

/** Index list for one chunk that uses every step-th vertex (1, 2 or 4). All chunks share these lists. */
export function chunkIndex(step) {
  const w = CHUNK + 1, out = new Uint16Array((CHUNK / step) ** 2 * 6); let o = 0;
  for (let j = 0; j < CHUNK; j += step) for (let i = 0; i < CHUNK; i += step) {
    const a = j * w + i, b = a + step, c = a + step * w, d = c + step;
    // alternate the diagonal so ridges do not all lean one way
    if (((i + j) / step) & 1) { out[o++] = a; out[o++] = c; out[o++] = b; out[o++] = b; out[o++] = c; out[o++] = d; } else { out[o++] = a; out[o++] = c; out[o++] = d; out[o++] = a; out[o++] = d; out[o++] = b; }
  }
  return new THREE.BufferAttribute(out, 1);
}

export function chunkGeometry(grid, ci, cj) {
  const w = CHUNK + 1, FINE = Math.sqrt(grid.stand.length), p = new Float32Array(w * w * 3), q = new Float32Array(w * w * 3);
  for (let j = 0; j < w; j++) { const from = ((cj * CHUNK + j) * FINE + ci * CHUNK) * 3; p.set(grid.pos.subarray(from, from + w * 3), j * w * 3); q.set(grid.nor.subarray(from, from + w * 3), j * w * 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3));
  return g;
}

// ---------------------------------------------------------------------------------------------------- beyond the map

/** Height of the land outside the map: the rim goes on as a cut plateau, breaks into buttes, and sinks to a plain with far ranges. */
export function outerHeight(map, x, z) {
  const size = map.size, cx = Math.min(size, Math.max(0, x)), cz = Math.min(size, Math.max(0, z)), d = Math.hypot(x - cx, z - cz), edge = map.heightAt(cx, cz);
  if (d <= 0) return edge;
  const rim = 38 + fbm(x / 24, z / 24, 51, 3) * 13;
  const plain = 9 + fbm(x / 140, z / 140, 12, 3) * 10;
  // canyons cut deeper with distance; what is left standing are flat-topped buttes
  const cut = fbm(x / 118, z / 118, 77, 4) + fbm(x / 37, z / 37, 78, 2) * 0.22 + 0.62 - d / 420;
  const stand = smooth(0.0, 0.07, cut), step = smooth(0.24, 0.30, cut);
  let h = lerp(plain, lerp(rim * 0.72, rim + 5, step), stand);
  const range = smooth(560, 1050, d); h += range * (46 + ridge(x / 260, z / 260, 90, 4) * 74);
  return lerp(edge, h, smooth(0, 26, d));
}

export function outerHeights(map) {
  const { n, cell, min } = outerOf(map), a = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = outerHeight(map, min + i * cell, min + j * cell);
  return a;
}

const RINGS = [0, 2, 4, 7, 11, 15, 20, 26, 33, 41, 50, 60, 71, 84, 98, 114, 132, 152, 176, 204, 238, 280, 334, 400, 490, 600, 740, 920, 1150, 1450];      // distances outside the border

/** Index lists for one apron, at the same three levels of detail as the chunks, so the join stays closed at every level. */
export function apronIndex(map, step) {
  const w = fineOf(map), rows = RINGS.length - 1, out = new Uint16Array(rows * (w - 1) / step * 6); let o = 0;
  for (let r = 0; r < rows; r++) for (let i = 0; i < w - 1; i += step) { const a = r * w + i, b = a + step, c = a + w, d = c + step; out[o++] = a; out[o++] = b; out[o++] = c; out[o++] = b; out[o++] = d; out[o++] = c; }
  return new THREE.BufferAttribute(out, 1);
}

/** Four aprons around the map. Their inner edge uses the same vertices as the map's border, so there is no seam. */
export function outerGeometries(map, grid) {
  const rings = RINGS, half = map.size / 2, w = fineOf(map), out = [];
  for (let side = 0; side < 4; side++) {
    const pos = new Float32Array(rings.length * w * 3), nor = new Float32Array(rings.length * w * 3);
    for (let r = 0; r < rings.length; r++) for (let i = 0; i < w; i++) {
      const bx = side === 0 ? i : side === 1 ? map.size : side === 2 ? map.size - i : 0, bz = side === 0 ? 0 : side === 1 ? i : side === 2 ? map.size : map.size - i, s = 1 + rings[r] / half;
      const x = half + (bx - half) * s, z = half + (bz - half) * s, k = (r * w + i) * 3;
      if (r === 0) { const g = (bz * w + bx) * 3; pos.set(grid.pos.subarray(g, g + 3), k); nor.set(grid.nor.subarray(g, g + 3), k); continue; }
      const e = 1.5 + rings[r] * 0.02, h = outerHeight(map, x, z), nx = outerHeight(map, x - e, z) - outerHeight(map, x + e, z), nz = outerHeight(map, x, z - e) - outerHeight(map, x, z + e), m = Math.hypot(nx, 2 * e, nz);
      pos[k] = x; pos[k + 1] = h; pos[k + 2] = z; nor[k] = nx / m; nor[k + 1] = 2 * e / m; nor[k + 2] = nz / m;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.computeBoundingSphere(); out.push(g);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------- tracks

/** Cheapest walk between two places on the nav grid, as a softened list of points. */
function findTrack(map, a, b) {
  const GN = map.gn, N = GN * GN, cost = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), start = (a.z / CELL | 0) * GN + (a.x / CELL | 0), end = (b.z / CELL | 0) * GN + (b.x / CELL | 0);
  const near = k => { let s = 0; for (const d of [1, -1, GN, -GN, 2, -2, GN * 2, -GN * 2]) if (!map.pass[k + d]) s++; return s; };
  const buckets = [[start]]; cost[start] = 0;       // a bucket queue: costs are small, so whole steps are fine enough
  for (let q = 0; q < buckets.length; q++) {
    const b0 = buckets[q]; if (!b0) continue;
    for (const k of b0) {
      if (Math.floor(cost[k] * 2) !== q) continue;
      if (k === end) { q = buckets.length; break; }
      for (const [d, len] of [[1, 1], [-1, 1], [GN, 1], [-GN, 1], [GN + 1, 1.41], [GN - 1, 1.41], [-GN + 1, 1.41], [-GN - 1, 1.41]]) {
        const n = k + d; if (n < 0 || n >= N || !map.pass[n]) continue;
        const c = cost[k] + len * (1 + map.slope[n] / 34 + near(n) * 0.7 + Math.max(0, fbm((n % GN) / 7, (n / GN | 0) / 7, 33, 2) + 0.35) * 5);
        if (c < cost[n]) { cost[n] = c; from[n] = k; (buckets[Math.floor(c * 2)] ||= []).push(n); }
      }
    }
  }
  let line = []; for (let k = end; k >= 0; k = from[k]) line.push([(k % GN + 0.5) * CELL, ((k / GN | 0) + 0.5) * CELL]);
  for (let r = 0; r < 12; r++) line = line.map((p, i) => i && i < line.length - 1 ? [(line[i - 1][0] + p[0] * 2 + line[i + 1][0]) / 4, (line[i - 1][1] + p[1] * 2 + line[i + 1][1]) / 4] : p);
  return line;
}

/** One byte for every unit of ground: 255 on the middle of a worn track, falling to 0 about eight units away. */
export function trackMask(map) {
  const n = map.size, out = new Uint8Array(n * n), z = map.zones, reach = 8;
  const legs = (map.places.tracks || [['playerBase', 'centre'], ['centre', 'picket'], ['picket', 'varnBase'], ['playerBase', 'relay'], ['centre', 'southFlats'], ['relay', 'centre']]).map(l => l.map(k => z[k]));
  for (const [a, b] of legs) {
    const line = findTrack(map, a, b);
    for (let i = 1; i < line.length; i++) {
      const [x0, y0] = line[i - 1], [x1, y1] = line[i], dx = x1 - x0, dy = y1 - y0, m = dx * dx + dy * dy || 1;
      for (let v = Math.max(0, Math.floor(Math.min(y0, y1) - reach)); v <= Math.min(n - 1, Math.max(y0, y1) + reach); v++) for (let u = Math.max(0, Math.floor(Math.min(x0, x1) - reach)); u <= Math.min(n - 1, Math.max(x0, x1) + reach); u++) {
        const t = Math.min(1, Math.max(0, ((u - x0) * dx + (v - y0) * dy) / m)), d = Math.hypot(u - x0 - dx * t, v - y0 - dy * t);
        if (d < reach) out[v * n + u] = Math.max(out[v * n + u], (1 - d / reach) * 255);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------- brine

/** One mesh for every surface of standing brine. The `depth` attribute is how far the bed lies below the surface. */
export function brineGeometry(map) {
  const HN = map.hn, y = map.waterLevel, ids = new Map(), pos = [], depth = [], idx = [], H = map.height;
  const vert = (i, j) => { const k = j * HN + i; if (!ids.has(k)) { ids.set(k, pos.length / 3); pos.push(i * HCELL, y, j * HCELL); depth.push(y - H[k]); } return ids.get(k); };
  for (let j = 0; j < HN - 1; j++) for (let i = 0; i < HN - 1; i++) {
    const k = j * HN + i; if (Math.min(H[k], H[k + 1], H[k + HN], H[k + HN + 1]) >= y) continue;
    const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1); idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1)); g.setIndex(idx);
  if (pos.length) g.computeBoundingSphere();
  return g;
}
