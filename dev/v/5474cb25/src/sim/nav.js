// Navigation on the grid of 4-unit cells, 128 x 128 of them on a ground 512 wide.
// Routes are flow fields: one Dijkstra from the goal gives every cell its distance, and units walk downhill.
// Fields are cached per goal cell, so a whole army heading to one place costs one search.
import { CELL, GN as FIRST_GN } from './map.js';

export const INF = 0x3fffffff;
export const BIG_RADIUS = 5;        // units this wide use the clearance field
const BIG_CLEAR = 3;                // cells to the nearest obstacle a big unit would like to keep
const POCKET = 40;                  // a walled-in area smaller than this is a trap, not a place
const MAX_FIELDS = 72;
const FIELDS_PER_TICK = 6;

// Middle of a cell of the first ground, for tests. In the game ask the ground of the battle: nav.cellX(k), sim.map.cellX(k).
export const cellX = k => (k % FIRST_GN) * CELL + CELL / 2;
export const cellZ = k => ((k / FIRST_GN) | 0) * CELL + CELL / 2;

export class Nav {
  constructor(map) {
    this.map = map;
    this.gn = map.gn;                       // cells on a side
    const N = this.count = map.gn * map.gn;
    this.occ = new Int32Array(N);           // id of the structure standing in the cell, 0 = none
    this.blocked = new Uint8Array(N);       // terrain or structure
    this.clear = new Uint8Array(N);         // Chebyshev distance to the nearest blocked cell, capped
    this.extra = new Uint8Array(N);         // added cost of walking close to obstacles
    this.extraBig = new Uint16Array(N);     // the same for wide units, much steeper
    this.comp = new Int32Array(N);          // connected area label, 0 = blocked
    this.compSize = [0];
    this.mainComp = 0;
    this.version = 0;                       // goes up when structures change
    this.dirty = true;
    this.fields = new Map();
    this.pool = [];
    this.buckets = Array.from({ length: 512 }, () => []);
    this.budget = FIELDS_PER_TICK;
    this.clock = 0;
    this.refresh();
  }

  cellOf(x, z) { return this.map.cellOf(x, z); }
  cellX(k) { return (k % this.gn) * CELL + CELL / 2; }
  cellZ(k) { return ((k / this.gn) | 0) * CELL + CELL / 2; }

  beginTick() {
    this.clock++;
    this.budget = FIELDS_PER_TICK;
    this.refresh();
  }

  // ------------------------------------------------------------ obstacles

  /** Cells under a square footprint of `size` cells centred on x,z (a cell corner). */
  footprintCells(x, z, size) {
    const i0 = Math.round(x / CELL - size / 2), j0 = Math.round(z / CELL - size / 2), GN = this.gn, out = [];
    for (let j = j0; j < j0 + size; j++) {
      for (let i = i0; i < i0 + size; i++) if (i >= 0 && j >= 0 && i < GN && j < GN) out.push(j * GN + i);
    }
    return out;
  }

  occupy(cells, id) {
    for (const k of cells) this.occ[k] = id;
    this.dirty = true;
  }

  release(cells, id) {
    for (const k of cells) if (this.occ[k] === id) this.occ[k] = 0;
    this.dirty = true;
  }

  /** Rebuilds everything derived from obstacles. Cheap enough to run whenever a structure appears or falls. */
  refresh() {
    if (!this.dirty) return;
    this.dirty = false;
    this.version++;
    const { blocked, clear, occ, extra, extraBig, gn: GN, count: N } = this, pass = this.map.pass;
    for (let k = 0; k < N; k++) {
      blocked[k] = pass[k] && !occ[k] ? 0 : 1;
      clear[k] = blocked[k] ? 0 : 6;
    }
    // exact Chebyshev distance in two sweeps (the map rim is always blocked, so no edge cases)
    for (let j = 1; j < GN - 1; j++) for (let i = 1; i < GN - 1; i++) {
      const k = j * GN + i;
      if (clear[k]) clear[k] = Math.min(clear[k], 1 + Math.min(clear[k - 1], clear[k - GN], clear[k - GN - 1], clear[k - GN + 1]));
    }
    for (let j = GN - 2; j > 0; j--) for (let i = GN - 2; i > 0; i--) {
      const k = j * GN + i;
      if (clear[k]) clear[k] = Math.min(clear[k], 1 + Math.min(clear[k + 1], clear[k + GN], clear[k + GN + 1], clear[k + GN - 1]));
    }
    for (let k = 0; k < N; k++) {
      const c = clear[k];
      extra[k] = c === 1 ? 9 : c === 2 ? 2 : 0;
      extraBig[k] = c >= BIG_CLEAR ? (c === BIG_CLEAR ? 4 : 0) : c === 2 ? 60 : 380;
    }
    this.label();
  }

  /** Connected areas. Diagonal steps need both sides free, so four-way flooding gives the same answer. */
  label() {
    const { blocked, comp, gn: GN, count: N } = this, stack = [];
    comp.fill(0);
    this.compSize = [0];
    this.mainComp = 0;
    for (let s = 0; s < N; s++) {
      if (blocked[s] || comp[s]) continue;
      const id = this.compSize.length;
      let size = 0;
      comp[s] = id; stack.push(s);
      while (stack.length) {
        const k = stack.pop(); size++;
        for (const n of [k + 1, k - 1, k + GN, k - GN]) if (!blocked[n] && !comp[n]) { comp[n] = id; stack.push(n); }
      }
      this.compSize.push(size);
      if (size > (this.compSize[this.mainComp] || 0)) this.mainComp = id;
    }
  }

  isBlocked(x, z) { return this.blocked[this.map.cellOf(x, z)] === 1; }

  /** True where a ground unit must not be left standing: inside an obstacle or walled into a tiny pocket. */
  isTrap(k) { return this.blocked[k] === 1 || this.compSize[this.comp[k]] < POCKET; }

  /** Nearest free cell to a point, or -1. comp limits it to one connected area, minClear keeps away from walls. */
  nearest(x, z, comp = 0, minClear = 1, maxRing = this.gn) {
    const GN = this.gn, ci = Math.min(GN - 1, Math.max(0, (x / CELL) | 0)), cj = Math.min(GN - 1, Math.max(0, (z / CELL) | 0));
    let best = -1, bestD = Infinity;
    for (let r = 0; r <= maxRing; r++) {
      if (best >= 0 && (r - 1) * CELL > Math.sqrt(bestD)) break;
      for (let j = cj - r; j <= cj + r; j++) {
        if (j < 0 || j >= GN) continue;
        const step = j === cj - r || j === cj + r ? 1 : Math.max(1, 2 * r);
        for (let i = ci - r; i <= ci + r; i += step) {
          if (i < 0 || i >= GN) continue;
          const k = j * GN + i;
          if (this.clear[k] < minClear || (comp && this.comp[k] !== comp)) continue;
          const d = (i * CELL + CELL / 2 - x) ** 2 + (j * CELL + CELL / 2 - z) ** 2;
          if (d < bestD) { bestD = d; best = k; }
        }
      }
    }
    return best;
  }

  /** Free point closest to x,z for a unit that must be able to leave it again. */
  nearestFree(x, z, minClear = 1) {
    const here = this.map.cellOf(x, z);
    if (!this.isTrap(here) && this.clear[here] >= minClear) return { x, z };
    let k = this.nearest(x, z, this.mainComp, minClear);
    if (k < 0) k = this.nearest(x, z, this.mainComp, 1);
    return k < 0 ? { x, z } : { x: this.cellX(k), z: this.cellZ(k) };
  }

  /** Can a ground unit get from a to b? Points inside obstacles count as the free cell next to them. */
  reachable(ax, az, bx, bz) {
    const a = this.nearest(ax, az, 0, 1, 4), b = this.nearest(bx, bz, 0, 1, 4);
    return a >= 0 && b >= 0 && this.comp[a] === this.comp[b];
  }

  // ------------------------------------------------------------ routes

  /**
   * Distance field towards a goal cell, or null when this tick's search budget is spent and nothing usable is cached.
   * A field from before the last structure change is still a decent guide, so it is served while waiting its turn.
   */
  field(goal, big = false) {
    const key = goal * 2 + (big ? 1 : 0);
    let f = this.fields.get(key);
    if (f && f.version === this.version) { f.used = this.clock; return f.dist; }
    if (this.budget <= 0) return f ? f.dist : null;
    this.budget--;
    if (!f) {
      if (this.fields.size >= MAX_FIELDS) this.evict();
      f = { dist: this.pool.pop() || new Int32Array(this.count), version: 0, used: 0 };
      this.fields.set(key, f);
    }
    this.search(goal, big ? this.extraBig : this.extra, big ? 511 : 63, f.dist);
    f.version = this.version;
    f.used = this.clock;
    return f.dist;
  }

  evict() {
    let oldest = null, at = Infinity;
    for (const [key, f] of this.fields) if (f.used < at) { at = f.used; oldest = key; }
    this.pool.push(this.fields.get(oldest).dist);
    this.fields.delete(oldest);
  }

  /** Dijkstra with a ring of buckets, one per cost. mask + 1 must be a power of two above the dearest single step. */
  search(goal, extra, mask, dist) {
    const { blocked, buckets, gn: GN } = this;
    dist.fill(INF);
    dist[goal] = 0;
    buckets[0].push(goal);
    let open = 1;
    const relax = (n, d) => {
      if (d < dist[n]) { dist[n] = d; buckets[d & mask].push(n); open++; }
    };
    for (let d = 0; open > 0; d++) {
      const b = buckets[d & mask];
      while (b.length) {
        const k = b.pop(); open--;
        if (dist[k] !== d) continue;             // a cheaper way here was found after this entry was queued
        const e = !blocked[k + 1], w = !blocked[k - 1], s = !blocked[k + GN], n = !blocked[k - GN];
        if (e) relax(k + 1, d + 10 + extra[k + 1]);
        if (w) relax(k - 1, d + 10 + extra[k - 1]);
        if (s) relax(k + GN, d + 10 + extra[k + GN]);
        if (n) relax(k - GN, d + 10 + extra[k - GN]);
        if (s && e && !blocked[k + GN + 1]) relax(k + GN + 1, d + 14 + extra[k + GN + 1]);
        if (s && w && !blocked[k + GN - 1]) relax(k + GN - 1, d + 14 + extra[k + GN - 1]);
        if (n && e && !blocked[k - GN + 1]) relax(k - GN + 1, d + 14 + extra[k - GN + 1]);
        if (n && w && !blocked[k - GN - 1]) relax(k - GN - 1, d + 14 + extra[k - GN - 1]);
      }
    }
  }

  /** The next cell downhill from k in a field, or -1 at the goal or off the field. */
  next(dist, k) {
    const { blocked, gn: GN } = this;
    const here = dist[k];
    let best = -1, bestD = INF;
    const look = (n, step) => {
      if (dist[n] < here && dist[n] + step < bestD) { best = n; bestD = dist[n] + step; }
    };
    const e = !blocked[k + 1], w = !blocked[k - 1], s = !blocked[k + GN], n = !blocked[k - GN];
    if (e) look(k + 1, 10);
    if (w) look(k - 1, 10);
    if (s) look(k + GN, 10);
    if (n) look(k - GN, 10);
    if (s && e && !blocked[k + GN + 1]) look(k + GN + 1, 14);
    if (s && w && !blocked[k + GN - 1]) look(k + GN - 1, 14);
    if (n && e && !blocked[k - GN + 1]) look(k - GN + 1, 14);
    if (n && w && !blocked[k - GN - 1]) look(k - GN - 1, 14);
    return best;
  }

  /**
   * Is the straight walk from a to b open? Visits every cell the line crosses.
   * Away from its two ends the line must also keep `margin` cells of clearance, so nobody scrapes along a cliff.
   */
  lineFree(x0, z0, x1, z1, margin = 1) {
    let i = (x0 / CELL) | 0, j = (z0 / CELL) | 0;
    const GN = this.gn, i1 = (x1 / CELL) | 0, j1 = (z1 / CELL) | 0, i0 = i, j0 = j;
    const dx = x1 - x0, dz = z1 - z0, si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
    const stepI = dx ? Math.abs(CELL / dx) : Infinity, stepJ = dz ? Math.abs(CELL / dz) : Infinity;
    let ti = dx ? ((dx > 0 ? (i + 1) * CELL - x0 : x0 - i * CELL) / Math.abs(dx)) : Infinity;
    let tj = dz ? ((dz > 0 ? (j + 1) * CELL - z0 : z0 - j * CELL) / Math.abs(dz)) : Infinity;
    for (let guard = 0; guard < GN * 2 + 4; guard++) {
      if (i < 0 || j < 0 || i >= GN || j >= GN) return false;
      const c = this.clear[j * GN + i];
      if (c < 1) return false;
      if (c < margin) {
        const nearStart = Math.max(Math.abs(i - i0), Math.abs(j - j0)) < margin, nearEnd = Math.max(Math.abs(i - i1), Math.abs(j - j1)) < margin;
        if (!nearStart && !nearEnd) return false;
      }
      if ((i === i1 && j === j1) || (ti > 1 && tj > 1)) return true;   // arrived (the second test catches rounding)
      if (ti < tj) { i += si; ti += stepI; } else { j += sj; tj += stepJ; }
    }
    return true;
  }
}
