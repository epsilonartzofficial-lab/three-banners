// The ground of a battle: height field, where one can stand, seams and named places. Pure data, no DOM, deterministic. Shared by the
// sim and the view. World: x runs east 0..size, z runs south 0..size, y is up. Height grid is 2 units, nav grid is 4 units.
//
// There are several grounds (maps/index.js), of different size. A battle owns one: sim.map, made from a plan by groundOf(id), and
// everything that depends on the size or on a place asks it: map.size, map.hn and map.gn (samples and cells on a side), map.cellOf(x, z),
// map.cellX(k), map.cellZ(k), map.inside(x, z), map.zones, map.seams, map.places. Nothing of that may be worked out when a file is
// loaded, for the next battle may be on another ground.
//
// A plan: { id, label and line (its name and one line on the level screen), name, size (a multiple of 64), raw(x, z) -> height,
//   zones     named places { x, z, r, name }. fallback has no name, so nothing is written there, and from: where help comes over the edge
//   seams     [{ x, z, zone, rich? }], x and z multiples of 4. rich: 2 pays twice
//   lakes     ellipses { x, z, rx, rz, a }, only for the look of the shore. The brine is wherever raw() is lower than WATER
//   places    every point that the opponents, the story, the films, the briefing and the scripted player use. first.js explains each
//   starts?   [{ x, z, r }] where the players of a skirmish may start, two or more. Without them: the two shelves, playerBase and varnBase
//   spots?    [{ kind: 'view' | 'yard', x, z, r, owner, see?, mend?, turn? }], see spots.js
//   pans?     circles { x, z, r } of cracked salt, the first is the middle one. Without them: the zone centre
//   worn?     circles { x, z, r, w } where the ground is trodden bare
//   setup? }  what this ground changes in data/mission1.js: spawn, arrival, players
// first.js is the plain example, basin.js the one with everything. tests/maps.test.mjs looks over every ground in maps/index.js.
import { MAPS } from './maps/index.js';
import { FIRST } from './maps/first.js';
import { WATER, fbm, smooth, lerp } from './maps/shapes.js';

export { WATER, fbm, MAPS };
export const HCELL = 2, CELL = 4;

function createMap(plan) {
  const { id, name, size, zones, lakes, worn, pans = [zones.centre], spots = [], places, raw } = plan, HN = size / HCELL + 1, GN = size / CELL;
  const height = new Float32Array(HN * HN);
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) height[j * HN + i] = raw(i * HCELL, j * HCELL);
  // flatten every seam site so drills sit level
  for (const s of plan.seams) {
    const y = raw(s.x, s.z);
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
  for (const s of spots) for (const b of [-1, 0]) for (const a of [-1, 0]) pass[(s.z / CELL + b) * GN + s.x / CELL + a] = 0;        // the mast or the workshop itself stands on 2x2 cells
  // keep only ground connected to the player's shelf, so mesa tops and pockets never count as passable
  const home = zones.playerBase, seen = new Uint8Array(GN * GN), q = [((home.z / CELL) | 0) * GN + ((home.x / CELL) | 0)]; seen[q[0]] = 1;
  while (q.length) { const k = q.pop(); for (const d of [1, -1, GN, -GN]) { const n = k + d; if (!seen[n] && pass[n]) { seen[n] = 1; q.push(n); } } }
  for (let k = 0; k < pass.length; k++) if (!seen[k]) pass[k] = 0;
  const cellOf = (x, z) => Math.min(GN - 1, Math.max(0, (z / CELL) | 0)) * GN + Math.min(GN - 1, Math.max(0, (x / CELL) | 0));
  const cellX = k => (k % GN) * CELL + CELL / 2, cellZ = k => ((k / GN) | 0) * CELL + CELL / 2;
  const inside = (x, z) => x >= 0 && z >= 0 && x < size && z < size;
  const seams = plan.seams.map((s, i) => ({ id: i, x: s.x, z: s.z, zone: s.zone, ...(s.rich ? { rich: s.rich } : {}) }));
  return { id, size, starts: plan.starts || null, hn: HN, gn: GN, name, height, heightAt, normalAt, pass, water, slope, seams, zones, lakes, worn, pans, spots, places, waterLevel: WATER, cellOf, cellX, cellZ, inside };
}

// A ground never changes and nobody writes to it, so everybody in this process who asks for one shares a copy.
const made = new Map();
/** The ground with this name. One that does not exist (any more) is the first one. */
export function groundOf(id = 'first') {
  const plan = MAPS[id] || FIRST;
  if (!made.has(plan.id)) made.set(plan.id, createMap(plan));
  return made.get(plan.id);
}

// Size and places of the first ground by name, for tests that are written for it. Nothing under src/ may use these: with
// another ground they are wrong. tests/maps.test.mjs finds whoever does.
export const MAP_SIZE = FIRST.size, HN = MAP_SIZE / HCELL + 1, GN = MAP_SIZE / CELL, ZONES = FIRST.zones, SEAMS = FIRST.seams;
export const cellOf = (x, z) => Math.min(GN - 1, Math.max(0, (z / CELL) | 0)) * GN + Math.min(GN - 1, Math.max(0, (x / CELL) | 0));
export const inMap = (x, z) => x >= 0 && z >= 0 && x < MAP_SIZE && z < MAP_SIZE;
