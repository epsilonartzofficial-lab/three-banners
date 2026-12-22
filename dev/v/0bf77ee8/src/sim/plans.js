// Plans that outlive their builder. A building order that was given with `keep` stays on the ground when the last builder who
// had it is lost: one batch per lost builder, in the order he had it, in player.loose:
//
//   [{ id, from: def id of the lost builder, sites: [{ def, x, z, rot, ruins? }] }]
//
// Nobody works on a batch until a builder takes it over ('adopt' in commands.js). No keep, no batch: then nothing in here ever
// changes a battle. The computer players never ask for it.
import { DEFS, isBuilder } from '../data/units.js';
import { CELL } from './map.js';
import { canPlace, canBuild, padCells } from './build.js';
import { newOrder, restart, MAX_CHAIN } from './orders.js';

const sameSite = (a, b) => a.def === b.def && Math.abs(a.x - b.x) < 1 && Math.abs(a.z - b.z) < 1;
const isSite = o => o.type === 'build';
const half = def => padCells(DEFS[def]) * CELL / 2;
export const orderFor = s => newOrder('build', { x: s.x, z: s.z, def: s.def, rot: s.rot, site: 0, ...(s.ruins && { ruins: true }), keep: true });

/** The structure of ours that stands on a site, begun or finished, or null. */
function standing(sim, owner, s) {
  const [k] = sim.nav.footprintCells(s.x, s.z, 2), v = sim.units.get(sim.nav.occ[k]);
  return v && v.owner === owner && sameSite({ def: v.def.id, x: v.x, z: v.z }, s) ? v : null;
}

/** Is there still room for it, as far as this player knows? The frame that was begun there is no obstacle. */
export function stillFree(sim, owner, s) {
  const frame = standing(sim, owner, s); if (frame && frame.built >= 1) return false;
  const spot = canPlace(sim, owner, s.def, s.x, s.z, false, frame ? frame.id : 0);
  return spot.ok && Math.abs(spot.x - s.x) < 1 && Math.abs(spot.z - s.z) < 1;
}

/**
 * A unit has just left the world. What it still had to build, and nobody else has, goes to the builders who were helping it:
 * one of them leads from now on and the others help him. With nobody there, or for what they cannot raise, it waits as a loose
 * batch. Returns null, or { id of the batch or 0, sites, left (how many of them wait), heir: id or 0, x, z of the middle one }.
 */
export function leavePlan(sim, u) {
  if (!u.orders.some(o => isSite(o) && o.keep)) return null;
  const { owner } = u, p = sim.players[owner], own = sim.unitsOf(owner), sites = [];
  const spoken = o => sites.some(s => sameSite(s, o)) || own.some(v => v.orders.some(q => isSite(q) && sameSite(q, o))) || p.loose.some(b => b.sites.some(s => sameSite(s, o)));
  for (const o of u.orders) {
    if (!isSite(o) || !o.keep || spoken(o) || standing(sim, owner, o)?.built >= 1) continue;
    sites.push({ def: o.def, x: o.x, z: o.z, rot: o.rot, ...(o.ruins && { ruins: true }) });
  }
  if (!sites.length) return null;
  const helps = o => o.type === 'guard' && o.target === u.id, crew = own.filter(v => isBuilder(v.def) && v.built >= 1 && v.orders.some(helps));
  const free = crew.length ? sites.filter(s => stillFree(sim, owner, s)) : [], can = v => free.filter(s => canBuild(sim, v, s.def)), far = v => Math.hypot(v.x - sites[0].x, v.z - sites[0].z);
  const [lead] = crew.filter(v => can(v).length).sort((a, b) => can(b).length - can(a).length || far(a) - far(b) || a.id - b.id), his = lead ? can(lead).slice(0, MAX_CHAIN - lead.orders.length + 1) : [];
  if (lead) {
    lead.orders.splice(lead.orders.findIndex(helps), 1, ...his.map(orderFor)); restart(lead, lead.orders[0]);
    for (const v of crew) if (v !== lead) for (const o of v.orders) if (helps(o)) o.target = lead.id;
  }
  const left = (lead ? free : sites).filter(s => !his.includes(s)), id = left.length ? ++p.batches : 0;
  if (id) p.loose.push({ id, from: u.def.id, sites: left });
  const about = left.length ? left : his, mid = k => about.reduce((n, s) => n + s[k], 0) / about.length, off = s => Math.hypot(s.x - mid('x'), s.z - mid('z')), at = about.reduce((a, b) => (off(b) < off(a) ? b : a));
  return { id, sites: his.length + left.length, left: left.length, heir: lead ? lead.id : 0, x: at.x, z: at.z };
}

/** Something else goes up here, or this very site is in a living plan now: whatever waited on that ground no longer does. */
export function clearLoose(sim, owner, def, x, z) {
  const p = sim.players[owner]; if (!p.loose.length) return;
  for (const b of p.loose) b.sites = b.sites.filter(s => { const room = half(s.def) + half(def) - 0.1; return Math.abs(s.x - x) >= room || Math.abs(s.z - z) >= room; });
  p.loose = p.loose.filter(b => b.sites.length);
}

/** A frame that belongs to a plan which is to be kept does not rot, whether somebody has that plan or it waits for somebody. */
export function spokenFor(sim, site) {
  const here = { def: site.def.id, x: site.x, z: site.z };
  return sim.players[site.owner].loose.some(b => b.sites.some(s => sameSite(s, here))) || sim.unitsOf(site.owner).some(u => u.orders.some(o => isSite(o) && o.keep && sameSite(o, here)));
}
