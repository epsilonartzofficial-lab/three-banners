// Rally flags that stand with an army instead of on the ground. All factories that send their units there hold the same flag:
// { way, owner, x, z, on: ids of the army, lead: who carries it }. New units go there like on an attack-move and belong to the
// army once they reach it. A flag without `on` is an ordinary one, and nothing here touches it.
import { isBuilder } from '../data/units.js';
import { cellOf } from './map.js';
import { cellX, cellZ } from './nav.js';
import { isAir } from './util.js';
import { newOrder, dropOrders, restart } from './orders.js';
import { formation, formationSpot } from './formation.js';
import { canHit } from './combat.js';

const EVERY = 3;                 // ticks between looks
const STRAY = 12;                // the flag changes hands only when somebody else is this much nearer the middle of the army
const DRIFT = 10;                // new units look for a new way only when the flag has moved this far, or one walk would cost a search a tick
const REACH = 22, TOUCH = 12;    // a new unit has arrived this close to the flag, or to anybody of the army who is with the flag
const camp = n => 20 + 6 * Math.sqrt(n);         // how far from the flag an army of n reaches. Whoever is further away was left behind somewhere

/** Puts a flag on an army and hands it to these factories. */
export function plant(sim, owner, yards, army, way) {
  const flag = { way, owner, x: army[0].x, z: army[0].z, on: army.map(u => u.id), lead: 0 };
  sim.flags.set(way, flag);
  for (const u of yards) u.rally = flag;
  stand(sim, flag); aim(sim, flag);
  return flag;
}
/** The army is gone, or the player wants the flag on the ground: from now on it is an ordinary one. */
export function strike(sim, flag) {
  sim.flags.delete(flag.way);
  for (const k of ['on', 'lead', 'ax', 'az', 'fx', 'fz']) delete flag[k];
}

/** What a unit is told that is to go to the army of a flag. It never arrives by itself: carryFlags takes it in. */
export const joinOrder = flag => newOrder('attackMove', { ...heading(flag), way: flag.way, join: true });
const heading = f => ({ x: f.ax, z: f.az, fx: f.fx, fz: f.fz, gx: f.x, gz: f.z });

/** Where new units walk to: the flag as it stood when they last looked. One goal for all of them, so a stream of units costs one search. */
function aim(sim, flag) {
  const k = sim.nav.isBlocked(flag.x, flag.z) ? sim.nav.nearest(flag.x, flag.z, sim.nav.mainComp) : cellOf(flag.x, flag.z);
  flag.ax = flag.x; flag.az = flag.z; flag.fx = cellX(k); flag.fz = cellZ(k);
}

/** A fixed wing never stands still, so it is where it circles. */
const place = u => (isAir(u) && !u.def.hover ? { x: u.air.cx, z: u.air.cz } : u);
const middle = list => list.sort((a, b) => a - b)[list.length >> 1];

/** Finds the living and puts the flag beside the one nearest the middle: guns on the ground first, then whoever is armed. False when nobody is left. */
function stand(sim, flag) {
  const men = flag.on.map(id => sim.units.get(id)).filter(u => u && !u.dead && u.owner === flag.owner);
  if (men.length !== flag.on.length) flag.on = men.map(u => u.id);
  if (!men.length) return false;
  const armed = men.filter(u => u.def.weapons.length), land = armed.filter(u => !isAir(u)), body = land.length ? land : armed.length ? armed : men;
  const at = body.map(place), x = middle(at.map(p => p.x)), z = middle(at.map(p => p.z)), far = p => Math.hypot(p.x - x, p.z - z);
  let best = 0;
  for (let i = 1; i < at.length; i++) if (far(at[i]) < far(at[best])) best = i;
  const now = body.findIndex(u => u.id === flag.lead), i = now >= 0 && far(at[now]) < far(at[best]) + STRAY ? now : best;
  flag.lead = body[i].id; flag.x = at[i].x; flag.z = at[i].z;
  return true;
}

export function carryFlags(sim) {
  if (!sim.flags.size || sim.tickNo % EVERY) return;
  const held = new Set(), coming = new Map();
  for (const u of sim.list) {
    if (u.dead) continue;
    if (u.rally?.on) held.add(u.rally.way);
    const [o] = u.orders;
    if (o?.join) { const list = coming.get(o.way); if (list) list.push(u); else coming.set(o.way, [u]); }
  }
  for (const flag of [...sim.flags.values()]) {
    const on = coming.get(flag.way) || [], { way, owner } = flag;
    if (!held.has(way) && !on.length) { strike(sim, flag); continue; }          // nobody needs it any more
    if (!stand(sim, flag)) {
      strike(sim, flag);
      // whoever is on the way goes on to where the last one stood
      const spots = formation(sim, on, flag.x, flag.z);
      for (const u of on) { const [o] = u.orders; delete o.join; Object.assign(o, spots.get(u), { gx: flag.x, gz: flag.z }); restart(u, o); }
      if (held.has(way)) sim.emit({ t: 'flagLost', owner, way, x: flag.x, z: flag.z });
      continue;
    }
    if (Math.hypot(flag.x - flag.ax, flag.z - flag.az) > DRIFT) aim(sim, flag);
    for (const u of on) {
      Object.assign(u.orders[0], heading(flag));
      if (u.orders.length < 2 && arrived(sim, flag, u)) join(sim, flag, u);      // whoever was told something else for afterwards goes on with that
    }
  }
}

function arrived(sim, flag, u) {
  const { mv } = u, room = camp(flag.on.length);
  if (Math.hypot(u.x - flag.x, u.z - flag.z) < REACH) return true;
  if (mv.arrived && Math.hypot(mv.rx - flag.ax, mv.rz - flag.az) < 0.1) return true;        // as near as it can get: aircraft rest above water and cliffs as well
  // meeting somebody who is under repair at home is not meeting the army: from there on it would walk without fighting
  return flag.on.some(id => { const v = sim.units.get(id); return v && Math.hypot(v.x - flag.x, v.z - flag.z) < room && Math.hypot(v.x - u.x, v.z - u.z) < TOUCH + v.def.radius + u.def.radius; });
}

/** Do these two flags stand with the same people? Factories that were sent to one army one after the other have a flag each. */
function sameArmy(a, b) {
  if (a === b) return true; if (a.owner !== b.owner) return false;
  const on = new Set(b.on); let n = 0; for (const id of a.on) if (on.has(id)) n++;
  return n > 0 && n * 2 >= Math.max(a.on.length, b.on.length);
}

/** It belongs to the army from here on: it does what the one with the flag is doing. */
function join(sim, flag, u) {
  const lead = sim.units.get(flag.lead);
  for (const f of [...sim.flags.values()].filter(f => sameArmy(f, flag))) if (!f.on.includes(u.id)) f.on.push(u.id);
  dropOrders(u);
  for (const o of lead.orders) { const mine = share(sim, u, o); if (mine) u.orders.push(mine); }
  if (!u.orders.length && !isAir(u)) u.orders.push(newOrder('move', formationSpot(sim, u, flag.x, flag.z)));       // they are at rest: a place among them
  if (!u.orders.length) u.orders.push(newOrder('move', { x: flag.x, z: flag.z }));
  sim.emit({ t: 'joined', id: u.id, owner: u.owner, way: flag.way, mate: lead.id });
}

/** The same order for one more, with a place of its own. Null for what it cannot do. */
function share(sim, u, o) {
  if (o.type === 'move' || o.type === 'attackMove' || o.type === 'patrol') {
    const x = o.gx ?? o.x, z = o.gz ?? o.z, mine = { ...o, ...(isAir(u) ? { x, z } : formationSpot(sim, u, x, z)) };
    if (isAir(u)) for (const k of ['fx', 'fz', 'pace', 'band']) delete mine[k];
    return mine;
  }
  if (o.type === 'attack') { const t = o.target && sim.units.get(o.target); return u.def.weapons.some(w => (t ? canHit(w, t) : w.targets !== 'air')) ? { ...o } : null; }
  return o.type === 'guard' && o.target !== u.id ? { ...o } : null;
}

/** Does this unit go to the army, or is it needed at home? */
export const goesToArmy = u => !isBuilder(u.def);
