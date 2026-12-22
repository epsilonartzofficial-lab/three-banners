// Which way a building looks: quarter turns, and whether the way out of a factory is free. No page and no drawing in here, so
// the tests can ask it anything. The hands that use it are in input.js and plan-edit.js, the arrow is render/facing-marks.js.
import { DEFS } from '../data/units.js';
import { padCells } from '../sim/build.js';
import { CELL, cellOf, inMap } from '../sim/map.js';

const HALF = Math.PI / 2, DOOR = 2;                       // DOOR: cells before the door that have to be free, across and out. The widest machine needs both
/** The four ways a building can look, each a quarter to the right of the one before. 0 looks south. */
export const QUARTERS = [0, -HALF, Math.PI, HALF];
/** rot after `step` quarters to the right, or with a negative step to the left, seen from above and so from every side of the map. */
export const turned = (rot, step) => QUARTERS[(((Math.round(-(rot || 0) / HALF) + step) % 4) + 4) % 4];

/**
 * How it is before the door of a factory that would stand at { def, x, z, rot }: 'free', 'blocked', or '' for whatever lets
 * nobody out. The ground, buildings the player knows of, planned ones, and the rest of a drawn row all count. An aircraft
 * factory is always free: they fly over it. `site`: the planned site that is about to leave its place for this one.
 */
export function exitOf(sim, owner, { def, x, z, rot }, { row = [], site = null } = {}) {
  const d = DEFS[def]; if (!d?.factory) return ''; if (d.factory === 'air') return 'free';
  const fx = Math.round(Math.sin(rot || 0)), fz = Math.round(Math.cos(rot || 0)), edge = padCells(d) * CELL / 2, out = DOOR * CELL, { nav, map } = sim;
  for (let i = 0; i < DOOR; i++) for (let j = 0; j < DOOR; j++) {
    const ahead = edge + (i + 0.5) * CELL, side = (j + 0.5 - DOOR / 2) * CELL, cx = x + fx * ahead + fz * side, cz = z + fz * ahead + fx * side, k = cellOf(cx, cz);
    if (!inMap(cx, cz) || !map.pass[k]) return 'blocked';
    const v = sim.units.get(nav.occ[k]); if (v ? v.id !== site?.frame?.id && knows(sim, owner, v) : nav.isTrap(k)) return 'blocked';
  }
  // the square before the door against every other pad
  const mx = x + fx * (edge + out / 2), mz = z + fz * (edge + out / 2);
  const over = o => { const room = out / 2 + padCells(DEFS[o.def]) * CELL / 2 - 0.1; return Math.abs(o.x - mx) < room && Math.abs(o.z - mz) < room; };
  if (row.some(g => g.ok !== false && over(g))) return 'blocked';
  const leaves = o => site && o.def === site.def && Math.abs(o.x - site.x) < 1 && Math.abs(o.z - site.z) < 1;
  for (const u of sim.unitsOf(owner)) for (const o of u.orders) if (o.type === 'build' && DEFS[o.def] && !leaves(o) && over(o)) return 'blocked';
  return 'free';
}
/** Never tell the player about an enemy building he has not seen. */
const knows = (sim, owner, v) => v.owner === owner || sim.visibility(owner, v) >= 2;
