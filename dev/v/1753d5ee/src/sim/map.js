// Saltglass Basin: level layout + height field. Pure data, no DOM, deterministic. Shared by the sim and the terrain renderer.
// World: x runs east 0..512, z runs south 0..512, y is up. Height grid is 2 units, nav grid is 4 units.
export const MAP_SIZE = 512, HCELL = 2, HN = MAP_SIZE / HCELL + 1, CELL = 4, GN = MAP_SIZE / CELL, WATER = 3;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
function hash(ix, iz, s) { let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, z, s) { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz); return lerp(lerp(hash(ix, iz, s), hash(ix + 1, iz, s), ux), lerp(hash(ix, iz + 1, s), hash(ix + 1, iz + 1, s), ux), uz) * 2 - 1; }
export const fbm = (x, z, s = 1, o = 4) => { let a = 0.5, v = 0, f = 1; for (let i = 0; i < o; i++) { v += a * vnoise(x * f, z * f, s + i * 17); a *= 0.5; f *= 2.03; } return v; };

// Named places. radius = how much ground the place claims.
export const ZONES = {
  playerBase: { x: 96, z: 416, r: 58, name: 'Harvest Shelf' },
  varnBase: { x: 416, z: 96, r: 60, name: 'The Anvil Shelf' },
  relay: { x: 112, z: 108, r: 34, name: 'Quill Point' },
  centre: { x: 256, z: 256, r: 58, name: 'The Saltglass' },
  picket: { x: 338, z: 214, r: 26, name: 'Gravel Gate' },
  southFlats: { x: 372, z: 392, r: 50, name: 'Long Flats' },
};
// Alloy seams. Every one is a legal 2x2-cell site; x,z is the site centre (multiples of 4).
export const SEAMS = [
  { x: 72, z: 400, zone: 'playerBase' }, { x: 76, z: 440, zone: 'playerBase' }, { x: 112, z: 448, zone: 'playerBase' }, { x: 124, z: 404, zone: 'playerBase' },
  { x: 64, z: 324, zone: 'west' }, { x: 196, z: 452, zone: 'south' }, { x: 164, z: 368, zone: 'approach' },
  { x: 440, z: 112, zone: 'varnBase' }, { x: 436, z: 72, zone: 'varnBase' }, { x: 400, z: 64, zone: 'varnBase' }, { x: 388, z: 108, zone: 'varnBase' },
  { x: 448, z: 188, zone: 'east' }, { x: 316, z: 60, zone: 'north' }, { x: 348, z: 144, zone: 'approachV' },
  { x: 240, z: 224, zone: 'centre' }, { x: 276, z: 288, zone: 'centre' }, { x: 224, z: 280, zone: 'centre' },
  { x: 136, z: 136, zone: 'relay' }, { x: 136, z: 80, zone: 'relay' },
  { x: 384, z: 364, zone: 'southFlats' }, { x: 400, z: 400, zone: 'southFlats' }, { x: 344, z: 420, zone: 'southFlats' }, { x: 448, z: 324, zone: 'southFlats' },
  { x: 60, z: 244, zone: 'westShore' },
];
const D = Math.SQRT1_2, L = 452.5;
const uv = (u, v) => [96 + D * u * L + D * v, 416 - D * u * L + D * v]; // u: 0 player .. 1 Varn, v: + is south-east
// Raised shelves with cliff edges and gentle ramps at the listed bearings (radians, 0 = east, clockwise because z is south).
const SHELVES = [
  { ...ZONES.playerBase, h: 17, ramps: [[-0.78, 0.42], [-1.9, 0.26], [0.12, 0.28]] },
  { ...ZONES.varnBase, h: 19, ramps: [[2.36, 0.42], [1.25, 0.28], [3.05, 0.26]] },
  { ...ZONES.picket, h: 13, ramps: [[2.3, 0.7], [-0.8, 0.8]] },
];
const M = (u, v, rx, rz, a, h) => { const [x, z] = uv(u, v); return { x, z, rx, rz, a, h }; };
const MESAS = [
  M(0.30, -62, 34, 17, -0.78, 31), M(0.30, 60, 30, 16, -0.78, 28), M(0.70, -60, 32, 16, -0.78, 30), M(0.72, 66, 34, 17, -0.78, 32),
  M(0.50, -118, 20, 34, -0.78, 27), M(0.50, 116, 18, 36, -0.78, 29), M(0.47, 78, 12, 12, 0, 22), M(0.53, -80, 11, 13, 0.4, 21),
  { x: 262, z: 436, rx: 24, rz: 13, a: 0.3, h: 26 }, { x: 250, z: 92, rx: 13, rz: 26, a: 0.2, h: 27 }, { x: 440, z: 252, rx: 13, rz: 24, a: 0.1, h: 25 },
  { x: 188, z: 152, rx: 12, rz: 18, a: 0.9, h: 24 }, { x: 420, z: 452, rx: 26, rz: 12, a: -0.2, h: 25 },
];
const LAKES = [{ x: 68, z: 160, rx: 44, rz: 46, a: 0.5, d: 12 }, { x: 176, z: 66, rx: 26, rz: 34, a: 0.9, d: 11 }, { x: 476, z: 400, rx: 26, rz: 44, a: 0.1, d: 11 }];
const ell = (m, x, z) => { const dx = x - m.x, dz = z - m.z, c = Math.cos(m.a), s = Math.sin(m.a), px = (dx * c + dz * s) / m.rx, pz = (-dx * s + dz * c) / m.rz; return Math.hypot(px, pz); };

function rawHeight(x, z) {
  let h = 10.5 + fbm(x / 74, z / 74, 3) * 3.4 + fbm(x / 21, z / 21, 9, 3) * 0.8;
  const wob = fbm(x / 17, z / 17, 21, 3);
  // the salt pan: a shallow dish, dead flat in the middle
  const c = ZONES.centre, dc = Math.hypot(x - c.x, z - c.z) + wob * 4;
  h = lerp(5.2 + fbm(x / 40, z / 40, 5, 2) * 0.35, h, smooth(c.r - 8, c.r + 16, dc));
  for (const l of LAKES) { const e = ell(l, x, z) + wob * 0.12; h = lerp(WATER - l.d * 0.5, h, smooth(0.55, 1.18, e)); }
  // Quill Point stands on a low causeway between the two lakes
  { const r = ZONES.relay, d = Math.hypot(x - r.x, z - r.z) + wob * 3; h = lerp(11, h, smooth(r.r - 4, r.r + 14, d)); }
  const big = fbm(x / 34, z / 34, 61, 4), fine = fbm(x / 9, z / 9, 67, 2);
  for (const m of MESAS) {
    const e = ell(m, x, z) + big * 0.75 + fine * 0.13, w = 5 / Math.min(m.rx, m.rz);
    h += 3.6 * (1 - smooth(1, 1.75, e)); // talus skirt
    const upper = smooth(0.52, 0.52 + w, e + fine * 0.2); // a second, higher step in the middle
    h = lerp(m.h + (1 - upper) * 8 + fbm(x / 13, z / 13, 31, 2) * 2.2, h, smooth(1, 1 + w * 1.2, e));
  }
  for (const s of SHELVES) {
    const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz) + wob * 2.4, a = Math.atan2(dz, dx);
    let ramp = 0; for (const [ra, w] of s.ramps) { let da = Math.abs(((a - ra + Math.PI * 3) % (Math.PI * 2)) - Math.PI); ramp = Math.max(ramp, 1 - smooth(w, w + 0.16, da)); }
    h = lerp(s.h + wob * 0.25, h, smooth(s.r, s.r + lerp(5, 34, ramp), d));
  }
  // rim: the basin wall
  let calm = 1; for (const s of [ZONES.playerBase, ZONES.varnBase]) calm = Math.min(calm, smooth(s.r, s.r + 60, Math.hypot(x - s.x, z - s.z)));
  const edge = Math.min(x, z, 512 - x, 512 - z) + fbm(x / 30, z / 30, 44, 3) * 11 - calm * Math.max(0, 6 + fbm(x / 52, z / 52, 71, 3) * 58);
  h = lerp(38 + fbm(x / 24, z / 24, 51, 3) * 13, h, smooth(9, 19, edge));
  return h;
}

export function createMap() {
  const height = new Float32Array(HN * HN);
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) height[j * HN + i] = rawHeight(i * HCELL, j * HCELL);
  // flatten every seam site so drills sit level
  for (const s of SEAMS) {
    const y = rawHeight(s.x, s.z);
    for (let j = Math.floor((s.z - 12) / 2); j <= (s.z + 12) / 2; j++) for (let i = Math.floor((s.x - 12) / 2); i <= (s.x + 12) / 2; i++) {
      if (i < 0 || j < 0 || i >= HN || j >= HN) continue;
      const k = j * HN + i, d = Math.hypot(i * 2 - s.x, j * 2 - s.z); height[k] = lerp(y, height[k], smooth(6, 12, d));
    }
  }
  const heightAt = (x, z) => {
    const fx = Math.min(HN - 1.001, Math.max(0, x / HCELL)), fz = Math.min(HN - 1.001, Math.max(0, z / HCELL)), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * HN + i;
    return (height[k] * (1 - u) + height[k + 1] * u) * (1 - v) + (height[k + HN] * (1 - u) + height[k + HN + 1] * u) * v;
  };
  const normalAt = (x, z, out = [0, 1, 0]) => { const e = 2, a = heightAt(x - e, z) - heightAt(x + e, z), b = heightAt(x, z - e) - heightAt(x, z + e), l = Math.hypot(a, 2 * e, b); out[0] = a / l; out[1] = 2 * e / l; out[2] = b / l; return out; };
  // pass: 1 = ground units can stand here. slope: steepness 0..255 for building rules. water: 1 = under the brine.
  const pass = new Uint8Array(GN * GN), water = new Uint8Array(GN * GN), slope = new Uint8Array(GN * GN);
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
    let lo = 1e9, hi = -1e9;
    for (let b = 0; b <= 2; b++) for (let a = 0; a <= 2; a++) { const h = height[(j * 2 + b) * HN + i * 2 + a]; lo = Math.min(lo, h); hi = Math.max(hi, h); }
    const s = (hi - lo) / CELL, k = j * GN + i, mid = height[(j * 2 + 1) * HN + i * 2 + 1];
    slope[k] = Math.min(255, s * 100); water[k] = mid < WATER ? 1 : 0;
    pass[k] = s < 0.72 && mid > WATER - 0.4 && i > 1 && j > 1 && i < GN - 2 && j < GN - 2 ? 1 : 0;
  }
  // keep only ground connected to the player's shelf, so mesa tops and pockets never count as passable
  const seen = new Uint8Array(GN * GN), q = [((ZONES.playerBase.z / CELL) | 0) * GN + ((ZONES.playerBase.x / CELL) | 0)]; seen[q[0]] = 1;
  while (q.length) { const k = q.pop(); for (const d of [1, -1, GN, -GN]) { const n = k + d; if (!seen[n] && pass[n]) { seen[n] = 1; q.push(n); } } }
  for (let k = 0; k < pass.length; k++) if (!seen[k]) pass[k] = 0;
  return { size: MAP_SIZE, name: 'Saltglass Basin', height, heightAt, normalAt, pass, water, slope, seams: SEAMS.map((s, i) => ({ id: i, x: s.x, z: s.z, zone: s.zone })), zones: ZONES, mesas: MESAS, lakes: LAKES, waterLevel: WATER };
}
export const cellOf = (x, z) => Math.min(GN - 1, Math.max(0, (z / CELL) | 0)) * GN + Math.min(GN - 1, Math.max(0, (x / CELL) | 0));
export const inMap = (x, z) => x >= 0 && z >= 0 && x < MAP_SIZE && z < MAP_SIZE;
