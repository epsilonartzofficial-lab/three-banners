// What builders still have to raise, as the player sees it: every planned site once, with the frame that already stands there,
// and whether a site may go somewhere else. No page and no drawing in here, so the tests can ask it anything.
// The hands that use it are in plan-edit.js, the row of chips in hud-build.js, the light on the ground in render/overlays.js.
import { DEFS } from '../data/units.js';
import { padCells } from '../sim/build.js';
import { CELL } from '../sim/map.js';
import { on } from '../features.js';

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

/** The plans that wait on the ground because their builder is lost: [{ id, from, sites }], every site as above and with the number of its batch. None while that idea is switched off. */
export function looseOf(sim, owner) {
  const list = (on('planStays') && sim.players?.[owner]?.loose) || []; if (!list.length) return list;
  const frames = sim.unitsOf(owner).filter(u => u.built < 1);
  return list.map(b => ({ ...b, sites: b.sites.map(s => ({ ...s, batch: b.id, frame: frames.find(f => same({ def: f.def.id, x: f.x, z: f.z }, s)) || null })) }));
}

/** Where a site stands in the line, in a few words. */
export const turnOf = (sites, i) => (sites[i].frame ? `In work, ${Math.round(sites[i].frame.built * 100)}% done` : `${i + 1} of ${sites.length} in the plan`);

/**
 * The planned site, of any of our builders, that a building at x, z would stand on, or null. Edge to edge is no clash. Nor is the
 * very same building on the very same spot when nobody of `crew` (ids) has it in his plan: they join whoever has, and it is one
 * site, paid for once. Without a crew every overlap counts. `but`: a site that is about to leave its place. A plan that waits for a
 * builder keeps its ground as well, and has the number of its `batch`.
 */
export function siteInWay(sim, owner, def, x, z, { crew = null, but = null } = {}) {
  const room = half(DEFS[def]) - 0.1, here = { def, x, z };
  for (const u of sim.unitsOf(owner)) for (const o of ordersOf(u)) {
    if (same(o, but) || Math.max(Math.abs(o.x - x), Math.abs(o.z - z)) >= room + half(DEFS[o.def])) continue;
    if (!crew || crew.has(u.id) || !same(o, here)) return o;
  }
  for (const b of looseOf(sim, owner)) for (const s of b.sites) if (Math.max(Math.abs(s.x - x), Math.abs(s.z - z)) < room + half(DEFS[s.def])) return s;
  return null;
}

/** The ghost of a site carried to x, z: { def, x, z, rot, ok, reason, still, way }. still: it is where it was. way: the planned site it would stand on. The same rules as the simulation's 'replan'. */
export function ghostOf(sim, owner, site, x, z) {
  const r = sim.canPlace(owner, site.def, x, z, site.frame?.id || 0), still = same({ ...r, def: site.def }, site);
  const way = r.ok && !still ? siteInWay(sim, owner, site.def, r.x, r.z, { but: site }) : null;
  return { def: site.def, x: r.x, z: r.z, rot: site.rot, ok: r.ok && !way, reason: way ? (way.batch ? 'A plan waits here. Let a builder take it over first' : 'Already in the plan') : r.reason || '', still, way };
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
