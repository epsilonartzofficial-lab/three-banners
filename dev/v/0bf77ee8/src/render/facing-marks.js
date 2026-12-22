// Arrows on the ground: where a factory lets its units out, and which way a group will look. Drawn with the marks of overlays.js.
import { DEFS } from '../data/units.js';
import { MARK, ORDER_COLOR } from './overlays.js';

const TURN_TIME = 0.055;                                  // seconds: a building in hand is round in about a sixth of a second
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** Angles that swing to a new value instead of jumping. Each has a name; one that was not asked for in the last frame starts afresh. By the clock on the wall: a building is turned while the battle is paused, too. */
export class Swing {
  constructor() { this.at = new Map(); this.frame = 0; this.k = 1; this.t = 0; }
  begin(t = performance.now()) { const dt = (t - this.t) / 1000; this.t = t; for (const [key, s] of this.at) if (s.frame < this.frame) this.at.delete(key); this.frame++; this.k = 1 - Math.exp(-dt / TURN_TIME); }
  to(key, angle) {
    let s = this.at.get(key); if (!s) this.at.set(key, s = { a: angle, frame: 0 });
    if (s.frame !== this.frame) { const by = wrap(angle - s.a); s.a = Math.abs(by) < 0.01 ? angle : s.a + by * this.k; s.frame = this.frame; }
    return s.a;
  }
}

/** The way out of a factory: over everything, because the hall itself would often hide it. */
export function exitArrow(view, x, z, def, rot, state, bad) {
  if (!state) return;
  const d = DEFS[def], len = Math.max(4.6, view.zoomPx * 13), at = (d.footprint || 4) * 2 + 1.2 + len;
  view.mark(view.top, MARK.arrow, x + Math.sin(rot) * at, z + Math.cos(rot) * at, len * 0.72, len, rot, state === 'blocked' ? bad : ORDER_COLOR.build, 0.95);
}

/** Where a group will stand and which way it will look, while the hand that sends it pulls the arrow out of the place. */
export function lineUpMarks(view, { x, z, face, len, type, spots }) {
  const c = ORDER_COLOR[type] || ORDER_COLOR.move, px = view.zoomPx, wide = Math.max(1.6, px * 11), long = Math.min(Math.max(len, px * 52), px * 170) / 2;
  for (const s of spots) { const r = Math.max(s.r * 1.25, px * 5); view.mark(view.marks, MARK.hover, s.x, s.z, r, r, 0, c, 0.85); }
  view.mark(view.top, MARK.arrow, x + Math.sin(face) * long, z + Math.cos(face) * long, wide, long, face, c, 1);
}
