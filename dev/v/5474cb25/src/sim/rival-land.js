// The ground as somebody sees it who plans a march: cells of 8, which of them lead into which, and the way from one place to another.
// All of it follows from the ground alone and is shared by every battle on it, so nothing about a battle may be kept in here. How
// machines really walk is the business of nav.js: this only says which way round.

export const STEP = 8;                                  // two cells of the nav grid
export const FAR = 0x3fffffff;                          // no way there
const RING = 256, MOST = RING - 16;                     // the dearest single step has to stay below the number of buckets
const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
const KEPT = 24;                                        // plain distances kept per ground

const lands = new WeakMap();
export function landOf(map) {
  let land = lands.get(map);
  if (!land) lands.set(map, land = survey(map));
  return land;
}

/** Two cells are joined where a machine can drive over their common edge. Around a corner only where both ways round it are open. */
function survey(map) {
  const { gn, pass } = map, n = Math.ceil(gn / 2), open = new Uint8Array(n * n), link = new Uint8Array(n * n);
  const at = (i, j) => (i >= 0 && j >= 0 && i < gn && j < gn ? pass[j * gn + i] : 0);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = i * 2, b = j * 2, k = j * n + i;
    if (at(a, b) + at(a + 1, b) + at(a, b + 1) + at(a + 1, b + 1) < 2) continue;
    open[k] = 1;
    if ((at(a + 1, b) && at(a + 2, b)) || (at(a + 1, b + 1) && at(a + 2, b + 1))) link[k] |= 1;
    if ((at(a, b) && at(a - 1, b)) || (at(a, b + 1) && at(a - 1, b + 1))) link[k] |= 2;
    if ((at(a, b + 1) && at(a, b + 2)) || (at(a + 1, b + 1) && at(a + 1, b + 2))) link[k] |= 4;
    if ((at(a, b) && at(a, b - 1)) || (at(a + 1, b) && at(a + 1, b - 1))) link[k] |= 8;
  }
  const has = (k, bit) => open[k] && (link[k] & (1 << bit));
  for (let k = 0; k < n * n; k++) for (let w = 0; w < 4; w++) if (has(k, w) && !open[k + WAYS[w][0] + WAYS[w][1] * n]) link[k] &= ~(1 << w);
  for (let k = 0; k < n * n; k++) for (let w = 4; w < 8; w++) {
    const [dx, dz] = WAYS[w], h = dx > 0 ? 0 : 1, v = dz > 0 ? 2 : 3;
    if (has(k, h) && has(k + dx, v) && has(k, v) && has(k + dz * n, h)) link[k] |= 1 << w;
  }
  return { size: map.size, n, open, link, plain: new Map() };
}

export const cellAt = (land, x, z) => Math.min(land.n - 1, Math.max(0, (z / STEP) | 0)) * land.n + Math.min(land.n - 1, Math.max(0, (x / STEP) | 0));
export const cellX = (land, k) => (k % land.n) * STEP + STEP / 2;
export const cellZ = (land, k) => ((k / land.n) | 0) * STEP + STEP / 2;

/** The open cell closest to a point, or -1. */
export function openAt(land, x, z, reach = 5) {
  const k = cellAt(land, x, z); if (land.open[k]) return k;
  const { n } = land, i = k % n, j = (k / n) | 0; let best = -1, least = Infinity;
  for (let b = Math.max(0, j - reach); b <= Math.min(n - 1, j + reach); b++) for (let a = Math.max(0, i - reach); a <= Math.min(n - 1, i + reach); a++) {
    if (!land.open[b * n + a]) continue;
    const d = Math.hypot(a * STEP + 4 - x, b * STEP + 4 - z); if (d < least) { least = d; best = b * n + a; }
  }
  return best;
}

const buckets = Array.from({ length: RING }, () => []);
/** How far every cell is from the goal, in tenths of a cell. `toll`: what it costs on top to set foot on a cell, at most MOST - 14. */
export function spread(land, goal, toll = null, dist = new Int32Array(land.n * land.n)) {
  const { n, link } = land, step = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1];
  dist.fill(FAR); dist[goal] = 0; buckets[0].push(goal);
  for (let d = 0, left = 1; left > 0; d++) {
    const b = buckets[d % RING];
    while (b.length) {
      const k = b.pop(); left--;
      if (dist[k] !== d) continue;
      for (let w = 0, bits = link[k]; bits; w++, bits >>= 1) {
        if (!(bits & 1)) continue;
        const q = k + step[w], e = d + (w < 4 ? 10 : 14) + (toll ? Math.min(MOST - 14, toll[q]) : 0);
        if (e < dist[q]) { dist[q] = e; buckets[e % RING].push(q); left++; }
      }
    }
  }
  return dist;
}

/** The walk to this place from everywhere, without a thought for enemies. In metres by walk(). */
export function plainly(land, x, z) {
  const goal = openAt(land, x, z); if (goal < 0) return null;
  let d = land.plain.get(goal);
  if (!d) { if (land.plain.size >= KEPT) land.plain.delete(land.plain.keys().next().value); land.plain.set(goal, d = spread(land, goal)); }
  return d;
}
export function walk(land, from, to) {
  const d = plainly(land, to.x, to.z), k = openAt(land, from.x, from.z), v = d && k >= 0 ? d[k] : FAR;
  return v >= FAR ? Infinity : v * STEP / 10;
}

/** The way downhill from a place, a point about every `gap` metres, the goal itself last. Null where no way leads. */
export function follow(land, dist, from, to, gap = 56) {
  const { n, link } = land, step = [1, -1, n, -n, n + 1, n - 1, -n + 1, -n - 1], points = [];
  let k = openAt(land, from.x, from.z), run = 0; if (k < 0 || dist[k] >= FAR) return null;
  for (let guard = n * n; dist[k] > 0 && guard > 0; guard--) {
    let next = -1, least = dist[k], w = 0, cost = 10;
    for (let bits = link[k]; bits; w++, bits >>= 1) if (bits & 1 && dist[k + step[w]] < least) { least = dist[k + step[w]]; next = k + step[w]; cost = w < 4 ? 10 : 14; }
    if (next < 0) break;
    k = next; run += cost * STEP / 10;
    if (run >= gap && dist[k] > 40) { points.push({ x: cellX(land, k), z: cellZ(land, k) }); run = 0; }
  }
  points.push({ x: to.x, z: to.z });
  return points;
}
