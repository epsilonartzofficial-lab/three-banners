// Taking things over: a builder stands at an enemy building or machine, works on it for a while, and then it is ours.
//
//   sim.issue({ type: 'capture', units, target, queue })     orders.js walks them there, everything else is here
//   unit.spare                                               null, or { by, until }: his own guns leave it alone that long, see spare()
//   unit.grip                                                null, or { by, share, hands }: who is taking it over, 0..1, builders at it now
//   'capturing' { id, defId, owner, by, x, z }               somebody has begun
//   'captured'  { id, defId, from, to, x, z }                it has changed hands
//   'gotAway'   { id, defId, by, x, z }                      it drove off, and the builder at x, z let it go
//
// Without that command nothing here ever runs. Who can do it is in canTake, what can be taken in whyNotTake, both only here.
import { isBuilder } from '../data/units.js';
import { CELL } from './map.js';
import { DT, edgeDist, halfSize, hasTag, isAir } from './util.js';
import { dropOrder, dropOrders } from './orders.js';
import { reportReclaim } from './build.js';

export const TOUCH = 5;            // metres from the edge of the thing: hands on it, not build range
export const LET_GO = 60;          // metres a machine may drive from where it was when the order came: no builder follows it home
const LEAST = 7, PER_ALLOY = 1 / 50, MOST = 25;      // seconds one plain builder needs: 7, and one more for every 50 alloy it cost
const PLAIN = 5;                   // build power of a plain builder
const FADE = 0.05;                 // share lost per second while nobody works on it
const SPARE_FROM = 30;             // metres
const TELL_AFTER = 8;              // seconds of rest after which going on with it is news again

/** Who can take things over: every builder on foot or wheels. A Marshal has other things to do. */
export const canTake = def => isBuilder(def) && !hasTag(def, 'command');

/** Seconds one plain builder needs. */
export const takeTime = def => Math.min(MOST, LEAST + def.cost.alloy * PER_ALLOY);
/** How much faster these builders are together: twice as fast takes four of them. */
export const takeSpeed = crew => Math.sqrt(crew.reduce((s, u) => s + u.def.build.power, 0) / PLAIN);

/** Why this can never be ours, or not now, in a few words. '' when it can. */
export function whyNotTake(sim, owner, t) {
  // asked first: a mark on the radar must not say what it is by the reason we give
  if (t && !t.dead && t.owner !== owner && sim.intel.level(owner, t) < 2) return 'Somebody has to see it first';
  const why = barred(sim, owner, t);
  if (why) return why;
  return halfSize(t.def) && !sideOf(sim, t, t) ? 'There is no way up to it' : '';
}

/** The same without the question whether anybody sees it: an order that has begun goes and looks. */
export function barred(sim, owner, t) {
  if (!t || t.dead) return 'There is nothing to take over';
  if (t.owner === owner) return 'That is ours already';
  if (hasTag(t.def, 'soldier')) return 'People do not change sides';
  if (hasTag(t.def, 'command')) return `A ${sim.setup.skirmish ? 'Frame' : 'Marshal'} does not change sides`;
  if (t.def.experimental) return 'Too big to take over';
  // Quill Point's relay and the Votive Spires. The mission asks for the one whether it stands in League hands, counts the
  // others by whether they stand at all, and people walk out of them
  if (hasTag(t.def, 'objective')) return 'It answers only to its own people';
  if (!sim.diplomacy.hostile(owner, t.owner)) return 'Only from somebody we are at war with';
  if (t.built < 1) return 'It is not finished yet';
  if (isAir(t) && t.alt > 1) return 'Not while it is in the air';
  return sim.players[t.owner].cheats.safe ? 'Nothing of theirs can be lost now' : '';
}

/** The free cell beside a building that is closest to `from`, or null when it is walled in. */
export function sideOf(sim, t, from) {
  const half = halfSize(t.def) + CELL / 2, { nav } = sim, here = nav.comp[nav.cellOf(from.x, from.z)] || nav.mainComp;
  let best = null, least = Infinity;
  for (let a = -half + CELL; a < half; a += CELL) for (const [dx, dz] of [[a, -half], [a, half], [-half, a], [half, a]]) {
    const k = nav.cellOf(t.x + dx, t.z + dz), d = Math.hypot(t.x + dx - from.x, t.z + dz - from.z);
    if (nav.comp[k] === here && d < least) { least = d; best = { x: nav.cellX(k), z: nav.cellZ(k) }; }
  }
  return best;
}

export const inTouch = (u, t) => edgeDist(u.x, u.z, t) <= TOUCH;

/**
 * Whoever wants it whole does not shoot at it meanwhile: his fighters pass it over unless they are told to attack it. For
 * something that cannot shoot back this begins when his builder comes near, for a gun only once hands are on it.
 */
export function spare(sim, u, t) {
  if (t.def.weapons.length ? !inTouch(u, t) : edgeDist(u.x, u.z, t) > SPARE_FROM) return;
  t.spare ||= { by: 0, until: 0 }; t.spare.by = u.owner; t.spare.until = sim.time + 0.5;
}

/** One builder has its hands on it this tick. */
export function takeHold(sim, u, t) {
  const g = t.grip ||= { by: u.owner, share: 0, hands: 0, told: -99, crew: [] };
  g.crew.push(u);
  sim.taking.set(t.id, t);
  u.state = 'capture'; u.eff = 1;
  u.work = { x: t.x, y: t.y + t.def.height * 0.5, z: t.z, id: t.id };
}

/** Once per tick, after the orders: everything somebody has a grip on. Two sides at one thing pull against each other. */
export function updateTaking(sim) {
  for (const [id, t] of sim.taking) {
    const g = t.grip;
    if (t.dead || !g) { sim.taking.delete(id); continue; }
    // whoever was taken over himself a moment ago no longer counts
    const crew = g.crew.filter(u => !u.dead && u.owner !== t.owner), ours = crew.filter(u => u.owner === g.by), others = crew.filter(u => u.owner !== g.by);
    g.crew = []; g.hands = ours.length;
    const step = (ours.length ? takeSpeed(ours) : 0) - (others.length ? takeSpeed(others) : 0);
    g.share += (crew.length ? step / takeTime(t.def) : -FADE) * DT;
    if (ours.length) {
      sim.noticeHit(t);                            // its owner is alarmed like for a hit
      if (sim.time - g.told > TELL_AFTER) sim.emit({ t: 'capturing', id, defId: t.def.id, owner: t.owner, by: g.by, x: t.x, z: t.z });
      g.told = sim.time;
    }
    if (g.share >= 1) handOver(sim, t, g.by);
    else if (g.share <= 0 && others.length) { g.by = others[0].owner; g.share = 0; g.told = -99; }
    else if (g.share <= 0) { t.grip = null; sim.taking.delete(id); }
  }
}

/**
 * Something gets a new owner. It keeps its place, health and level and forgets everything else: line, upgrade, orders, flag.
 * Its id stays the same, so the ground it stands on and the seam it holds (nav, sim.seamUnit) need no word of this.
 */
export function handOver(sim, u, to) {
  const from = u.owner;
  if (u.dead || !sim.players[to] || to === from) return false;
  if (u.picked) reportReclaim(sim, u);
  dropOrders(u);
  u.queue = []; u.producing = null; u.repeat = false; u.rally = null; u.upgrading = null; u.paused = false;
  u.stance = 'fire'; u.state = 'idle'; u.work = null; u.grip = u.spare = u.chore = u.shun = null;
  u.target = 0; u.strike = null; u.cmd = 0; u.cmdGround = null; u.wary = false; u.content = 0;
  for (const st of u.wp) { st.target = 0; st.salvo = 0; st.lit = false; }
  u.owner = to; u.touched = sim.time;
  sim.owned[from] = sim.owned[to] = null;
  sim.taking.delete(u.id);
  if (u.def.domain === 'structure') { u.known |= 1 << from; sim.adjacencyDirty = true; }       // they know very well where it stands
  callOff(sim, u, to);
  sim.players[from].stats.lost++;
  for (const c of sim.controllers) c.handedOver?.(u, from, to);
  sim.emit({ t: 'captured', id: u.id, defId: u.def.id, from, to, x: u.x, z: u.z });
  return true;
}

/** Whoever is not at war with the new owner stops shooting at it, also those who were told to. */
function callOff(sim, u, to) {
  for (const v of sim.list) {
    if (v.dead || v === u || sim.diplomacy.hostile(v.owner, to)) continue;
    if (v.engage === u.id) v.engage = 0;
    if (v.cmd === u.id) v.cmd = 0;
    if (v.strike === u) v.strike = null;
    if (v.target === u.id) v.target = 0;
    for (const st of v.wp) if (st.target === u.id) { st.target = 0; st.salvo = 0; st.lit = false; }
    for (const o of v.orders.filter(q => q.target === u.id && (q.type === 'attack' || q.type === 'ability'))) dropOrder(v, o);
  }
}
