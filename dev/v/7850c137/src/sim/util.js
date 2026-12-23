// Small maths shared by the simulation modules, plus the numbers several of them must agree on.
export const DT = 0.1;                 // seconds per tick
export const TAU = Math.PI * 2;

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Any angle folded into -PI..PI. */
export function wrap(a) {
  a %= TAU;
  if (a > Math.PI) return a - TAU;
  if (a < -Math.PI) return a + TAU;
  return a;
}

/** Moves v towards goal by at most step. */
export const approach = (v, goal, step) => (v < goal ? Math.min(goal, v + step) : Math.max(goal, v - step));

/** Turns heading h towards want by at most step. The result stays continuous with h, so the view can interpolate it. */
export function turnToward(h, want, step) {
  const d = wrap(want - h);
  return h + (Math.abs(d) <= step ? d : Math.sign(d) * step);
}

export const isNum = v => typeof v === 'number' && Number.isFinite(v);

/** mulberry32: small, fast and the same on every machine. makeRng(roll.at()) goes on exactly where another one stands. */
export function makeRng(seed) {
  let s = seed >>> 0;
  const roll = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  roll.at = () => s;
  return roll;
}

/** Half the side of a structure's square footprint in world units (0 for anything without one). */
export const halfSize = def => def.footprint * 2;

/** Distance from a point to the edge of a unit: its square footprint if it has one, else its radius. Never negative. */
export function edgeDist(x, z, u) {
  const half = halfSize(u.def);
  if (half) {
    const dx = Math.max(0, Math.abs(x - u.x) - half), dz = Math.max(0, Math.abs(z - u.z) - half);
    return Math.sqrt(dx * dx + dz * dz);
  }
  const dx = x - u.x, dz = z - u.z;
  return Math.max(0, Math.sqrt(dx * dx + dz * dz) - u.def.radius);
}

export const isAir = u => u.def.domain === 'air';
/** Walks or rolls right now: a mobile ground unit that is finished. */
export const isGround = u => u.def.domain === 'land' && u.built >= 1;

/** Ground velocity from heading and speed. Right at any point of the tick, also before the unit has made its move. */
export function velocity(u) {
  if (u.def.hover) return { x: u.air.vx, z: u.air.vz };
  const at = u.h + u.mv.slip;
  return { x: Math.sin(at) * u.speed, z: Math.cos(at) * u.speed };
}
export const hasTag = (def, tag) => def.tags.includes(tag);
