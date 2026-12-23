// Shells that take their time. Used only in a battle started with `dodge` (the switch realShots): without it every gun fires
// exactly as units.js says. A shell leaves on a true arc towards the place its target is heading for at that moment and never
// thinks again, so whoever changes direction in time is missed. No dice: a miss comes from the target, never from luck.
import { WATER } from './map.js';
import { DT } from './util.js';
import { FLIGHT } from '../data/rules.js';
import { DEFS } from '../data/units.js';
import { onWear } from '../data/tier2.js';

const known = new WeakMap(), written = new WeakMap(), note = ids => { for (const id of ids) for (const w of DEFS[id].weapons) written.set(w, w.speed); };
note(Object.keys(DEFS)); onWear.push(note);

/** The same gun with real shells. A weapon that keeps its old ways comes back as it is. Copied anew every time, because the toolkit changes guns while they fire; a shot speed it doubled counts double here too. */
export function real(w) {
  const f = FLIGHT[w.kind];
  if (!f || w.targets === 'air' || w.arc === 'high') return w;
  let r = known.get(w);
  if (!r) known.set(w, r = {});
  Object.assign(r, w); r.speed = w.range / f.time * (w.speed / (written.get(w) || w.speed)); r.pull = f.pull; r.real = true;
  return r;
}

/** Where t will be when a round from `from` gets there, if it goes on as it goes now. */
export function lead(sim, from, t, speed, v = { x: (t.x - t.px) / DT, z: (t.z - t.pz) / DT }) {
  let x = t.x, z = t.z, time = 0;
  // bodies move first and rounds after them, so on average a round meets its target half a tick early
  for (let n = 0; n < 5; n++) { time = Math.max(0, Math.hypot(x - from.x, z - from.z) / speed - DT / 2); x = t.x + v.x * time; z = t.z + v.z * time; }
  return { x, y: sim.map.heightAt(x, z) + t.def.height * 0.5, z };
}

/** How steeply the barrel points for a round that has to cover `flat` and climb `up`. */
export const loft = (w, flat, up) => { const t = Math.hypot(flat, up) / w.speed; return Math.atan2(up / t + w.pull * t / 2, flat / t); };

/** Sends p on its way to a point dx, dy, dz from here. It lives until it has come down, also behind somebody who ran. */
export function send(p, w, dx, dy, dz) {
  const t = Math.max(1e-3, Math.hypot(dx, dy, dz) / w.speed);
  p.real = true; p.g = w.pull; p.vx = dx / t; p.vz = dz / t; p.vy = dy / t + p.g * t / 2;
  p.life = w.pull ? t + 6 : Math.max(p.life, t * 1.35 + 0.3);
}

/** Puts p where its last step met the ground, somewhere between the shares a (still above it) and b, so that a miss lands on its arc and not a step further on. */
export function touchdown(sim, p, nx, ny, nz, a, b) {
  const floor = f => Math.max(WATER, sim.map.heightAt(p.x + (nx - p.x) * f, p.z + (nz - p.z) * f));
  for (let n = 0; n < 5; n++) { const f = (a + b) / 2; if (p.y + (ny - p.y) * f > floor(f)) a = f; else b = f; }
  p.y = floor(b); p.x += (nx - p.x) * b; p.z += (nz - p.z) * b;
}
