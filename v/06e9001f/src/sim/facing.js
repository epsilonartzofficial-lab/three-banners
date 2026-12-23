// Which way a group looks once it is there. move and attackMove may carry `face`, a heading: the ranks are laid for it, and on
// its place every unit turns that way and goes on looking there while nothing else wants its attention (hold).
// The direction may also come a moment after the order, by the number of its waypoint: { type: 'face', way, face }.
import { formation } from './formation.js';
import { isAir, isNum, wrap } from './util.js';

/** The heading a command asks for, or NaN. A patrol goes round and round, so it has none. */
export const wanted = cmd => (cmd.type !== 'patrol' && isNum(cmd.face) ? wrap(cmd.face) : NaN);
/** Where a unit sets out from to carry out an order: from the place before it in the line, or from where it is. */
export const setsOutFrom = (u, o) => u.orders[u.orders.indexOf(o) - 1] || u;

/** Everybody who was sent to this waypoint, on the way or there already and with nothing else to do: { legs: Map(unit -> order), x, z, type }, or null. */
export function sentTo(sim, owner, way) {
  const legs = new Map(); let first = null; if (!way) return null;
  for (const u of sim.unitsOf(owner)) {
    const { done } = u.home, o = u.orders.length ? u.orders.find(q => q.way === way) : done?.way === way ? done : null;
    if (o && (o.type === 'move' || o.type === 'attackMove')) { legs.set(u, o); first ||= o; }
  }
  return first && { legs, x: first.gx, z: first.gz, type: first.type };
}
/** Where each of them would stand if they looked that way. */
export const lineUp = (sim, { legs, x, z }, face) => formation(sim, [...legs.keys()], x, z, face, u => setsOutFrom(u, legs.get(u)));

/** They stand so when they get there. Nobody starts again: only the last steps of the way are other ones. Who is there already goes to his new place. */
export function face(sim, cmd, owner) {
  const at = isNum(cmd.way) && isNum(cmd.face) ? sentTo(sim, owner, cmd.way) : null; if (!at) return false;
  const heading = wrap(cmd.face), spots = lineUp(sim, at, heading);
  for (const [u, o] of at.legs) { delete o.step; Object.assign(o, spots.get(u), { face: heading }); if (!u.orders.length) u.orders.push(o); }
  return true;
}

/** Nothing to do: it looks where it was told to, unless something else has turned it this tick or it is on its way back from a chase. An aeroplane cannot stand and look. */
export function hold(u) {
  const look = u.home.done?.face;
  if (isNum(look) && !u.returning && !isNum(u.mv.face) && (!isAir(u) || u.def.hover)) u.mv.face = look;
}
