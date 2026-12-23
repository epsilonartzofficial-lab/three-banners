// A bucket grid over unit positions. Rebuilt once per tick; units spawned in between are added on the spot.
const SIZE = 16;
const MAX_RADIUS = 9;    // the widest unit in the game; queries reach this much further so its edge is found
const DRIFT = 2.5;       // how far a unit can have moved since the last rebuild

export class Spatial {
  /** size: how wide the ground is. */
  constructor(size) {
    this.size = size; this.cols = Math.ceil(size / SIZE);
    this.buckets = Array.from({ length: this.cols * this.cols }, () => []);
  }

  col(v) { return v <= 0 ? 0 : v >= this.size ? this.cols - 1 : (v / SIZE) | 0; }

  rebuild(list) {
    for (const b of this.buckets) b.length = 0;
    for (const u of list) if (!u.dead) this.add(u);
  }

  add(u) {
    this.buckets[this.col(u.z) * this.cols + this.col(u.x)].push(u);
  }

  /** Calls fn(unit) for every living unit whose bucket is near the box. Callers do the exact test themselves. */
  box(x0, z0, x1, z1, fn) {
    const pad = MAX_RADIUS + DRIFT, COLS = this.cols;
    const i0 = this.col(x0 - pad), i1 = this.col(x1 + pad), j0 = this.col(z0 - pad), j1 = this.col(z1 + pad);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const b = this.buckets[j * COLS + i];
        for (let n = 0; n < b.length; n++) if (!b[n].dead) fn(b[n]);
      }
    }
  }

  near(x, z, r, fn) {
    this.box(x - r, z - r, x + r, z + r, fn);
  }
}
