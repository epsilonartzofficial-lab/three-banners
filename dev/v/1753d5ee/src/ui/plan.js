// What builders still have to raise, as the player sees it: every planned site once, with the frame that already stands there,
// and whether a site may go somewhere else. No page and no drawing in here, so the tests can ask it anything.
// The hands that use it are in plan-edit.js, the row of chips in hud-build.js, the light on the ground in render/overlays.js.
import { DEFS } from '../data/units.js';
import { padCells } from '../sim/build.js';
import { CELL } from '../sim/map.js';

export const same = (a, b) => !!a && !!b && a.def === b.def && Math.abs(a.x - b.x) < 1 && Math.abs(a.z - b.z) < 1;
const half = def => padCells(def) * CELL / 2;
const ordersOf = u => u.orders.filter(o => o.type === 'build' && DEFS[o.def]);

/** [{ def, x, z, rot, frame }], frame being the unfinished building or null. The Marshal leads, else whoever was chosen first; his order comes first. */
export function planOf(sim, units) {
  const crew = units.filter(u => ordersOf(u).length), out = []; if (!crew.length) return out;
  const lead = crew.find(u => u.def.role === 'marshal') || crew[0], frames = sim.unitsOf(lead.owner).filter(u => u.built < 1);
  for (const u of [lead, ...crew.filter(q => q !== lead)]) for (const o of ordersOf(u)) {
    if (out.some(s => same(s, o))) continue;
    out.push({ def: o.def, x: o.x, z: o.z, rot: o.rot || 0, frame: frames.find(f => same({ def: f.def.id, x: f.x, z: f.z }, o)) || null });
  }
  return out;
}

/** Where a site stands in the line, in a few words. */
export const turnOf = (sites, i) => (sites[i].frame ? `In work, ${Math.round(sites[i].frame.built * 100)}% done` : `${i + 1} of ${sites.length} in the plan`);

/** The ghost of a site carried to x, z: { def, x, z, rot, ok, reason, still }. still: it is where it was. The same rules as the simulation's 'replan'. */
export function ghostOf(sim, owner, site, x, z) {
  const r = sim.canPlace(owner, site.def, x, z, site.frame?.id || 0), still = same({ ...r, def: site.def }, site), room = half(DEFS[site.def]);
  const clash = r.ok && !still && sim.unitsOf(owner).some(u => ordersOf(u).some(o => !same(o, site) && Math.max(Math.abs(o.x - r.x), Math.abs(o.z - r.z)) < room + half(DEFS[o.def]) - 0.1));
  return { def: site.def, x: r.x, z: r.z, rot: site.rot, ok: r.ok && !clash, reason: clash ? 'Already in the plan' : r.reason || '', still };
}

/** How far along a ray { o, d } it meets an upright box, or Infinity. The nearest one is what the player sees under the pointer. */
export function boxHit({ o, d }, x, y, z, wide, tall) {
  let a = 0, b = Infinity;
  for (const [p, v, lo, hi] of [[o.x, d.x, x - wide, x + wide], [o.y, d.y, y - 1, y + tall], [o.z, d.z, z - wide, z + wide]]) {
    if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) return Infinity; continue; }
    a = Math.max(a, Math.min((lo - p) / v, (hi - p) / v)); b = Math.min(b, Math.max((lo - p) / v, (hi - p) / v));
  }
  return a <= b ? a : Infinity;
}
/** The same for something that is built, or will be. Ghosts are thin at the top, so only the lower part counts. */
export const siteHit = (ray, map, def, x, z, slack = 0) => boxHit(ray, x, map.heightAt(x, z), z, half(def) + slack, def.height * 0.6);
