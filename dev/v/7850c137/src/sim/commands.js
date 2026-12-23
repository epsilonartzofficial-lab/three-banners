// The single door into the simulation. Checks who is asking, what may be done, and turns it into orders.
// Never throws: anything that makes no sense is refused with false.
import { DEFS, ABILITIES, isBuilder } from '../data/units.js';
import { RULES } from '../data/rules.js';
import { CELL } from './map.js';
import { clamp, isAir, isNum, hasTag } from './util.js';
import { newOrder, dropOrders, dropOrder, restart, covers, MAX_CHAIN, canShell, groundGun } from './orders.js';
import { canBuild, canPlace, padCells, reportReclaim } from './build.js';
import { formation, firingPosts } from './formation.js';
import { stepOver, noseFirst } from './steps.js';
import { face, wanted, setsOutFrom } from './facing.js';
import { canHit } from './combat.js';
import { newColumn, pressed, LONG } from './columns.js';
import { plant, strike, joinOrder, goesToArmy } from './flags.js';
import { clearGoal } from './movement.js';
import { cheat } from './cheats.js';
import { canTake, whyNotTake } from './capture.js';
import { orderFor, stillFree, clearLoose } from './plans.js';

const MAX_QUEUE = 99, TOGETHER = 22, LOOSE = 40;        // TOGETHER: how far apart two neighbours of one crowd may stand. LOOSE: the same for a crowd that is to close up on the way
const GIFT_MOST = 20;         // the most goodwill one shipment can buy

export function issue(sim, cmd) {
  try {
    if (!cmd || typeof cmd !== 'object') return false;
    const handler = COMMANDS[cmd.type] || EXTRA[cmd.type];
    if (!handler) return false;
    const owner = cmd.owner === undefined ? 0 : cmd.owner;
    if (!sim.players[owner]) return false;
    return !!handler(sim, cmd, owner);
  } catch (err) {
    if (!sim.warned) { sim.warned = true; console.error('A command could not be carried out:', cmd && cmd.type, err); }
    return false;
  }
}

/** The caller's own living, finished units among the ids. */
function pick(sim, cmd, owner, test = () => true) {
  if (!Array.isArray(cmd.units)) return [];
  const out = [];
  for (const id of new Set(cmd.units)) {
    const u = sim.units.get(id);
    if (u && u.owner === owner && u.built >= 1 && test(u)) out.push(u);
  }
  return out;
}

const mobile = u => u.def.speed > 0;
const onMap = cmd => isNum(cmd.x) && isNum(cmd.z);
const spot = (sim, cmd) => ({ x: clamp(cmd.x, 0, sim.map.size - 0.5), z: clamp(cmd.z, 0, sim.map.size - 0.5) });
/** What stands on this point. */
const standing = (sim, x, z) => sim.units.get(sim.nav.occ[sim.map.cellOf(x, z)]);

function give(sim, u, order, queue) {
  if (!queue) {
    if (u.picked) reportReclaim(sim, u);
    dropOrders(u);
  } else for (const o of u.orders) delete o.step;            // a way of several points is walked like any other from its first one on
  if (u.orders.length < MAX_CHAIN) u.orders.push(order);
}

/** `pace` only where it makes a difference: 'together' for a group that will keep together, 'hurry' for one that runs. */
const ping = (sim, kind, owner, x, z, target = 0, pace = '') => sim.emit({ t: 'order', kind, x, z, target, owner, ...(pace && { pace }) });

// ---------------------------------------------------------------- going places

/** A place on the ground that several units were sent to together. The orders carry its number and where it is, so that
 *  the player sees one point for all of them and can move it (reroute). x, z of an order is each unit's own spot near it. */
const waypoint = (sim, x, z) => ({ way: ++sim.ways, gx: x, gz: z });

/** move, attackMove and patrol: one goal for all, one place in the ranks for each. With `face` the first two say how they stand there, see facing.js. */
function march(sim, cmd, owner) {
  if (!onMap(cmd)) return false;
  const units = pick(sim, cmd, owner, mobile), { x, z } = spot(sim, cmd);
  if (!units.length) return cmd.type === 'move' && rally(sim, cmd, owner);
  const heading = wanted(cmd), spots = formation(sim, units, x, z, heading, u => (cmd.queue && u.orders.at(-1)) || u), ground = units.filter(u => !isAir(u)), extra = shared(sim, ground, x, z), point = waypoint(sim, x, z);
  if (isNum(heading)) point.face = heading;
  // a short way: the whole group moves over as it stands, see steps.js. Only by hand, the computer sends its people to a place to gather there
  const step = cmd.type === 'move' && (cmd.together || cmd.step) && !cmd.queue && !isNum(heading) ? stepOver(sim, ground, x, z) : null;
  if (step) { extra.step = noseFirst(sim, owner, step); for (const [u, at] of step) spots.set(u, at); }
  // an attack in formation goes at the pace of its slowest gun
  if (ground.length > 1 && cmd.type !== 'move') extra.pace = Math.min(...ground.map(u => u.def.speed)) * 1.1;
  // tend: builders work along their round (tending.js)
  const works = u => (cmd.tend && cmd.type === 'patrol' && isBuilder(u.def) ? { tend: true } : null);
  const orders = new Map(units.map(u => [u, newOrder(cmd.type, { ...spots.get(u), ...point, ...(isAir(u) ? null : extra), ...works(u) })]));
  const pace = cmd.type === 'move' && cmd.together ? column(sim, owner, ground, orders, cmd.queue, x, z) : '';
  if (cmd.type === 'patrol') patrol(sim, units, orders, cmd.queue);
  else for (const u of units) give(sim, u, orders.get(u), cmd.queue);
  ping(sim, cmd.type, owner, x, z, 0, pace);
  return true;
}
/** Whoever sets out from the same place keeps together on the way, see columns.js. Tells which sign the player gets: none when it is one unit or a short walk. */
function column(sim, owner, ground, orders, queue, x, z) {
  const from = ground.map(u => { const o = queue && u.orders[u.orders.length - 1]; return o ? { u, x: o.x, z: o.z, of: -o.band || o.way || 0 } : { u, x: u.x, z: u.z, of: 0 }; }); let far = false;
  for (const crowd of crowds(from, LOOSE)) {
    if (crowd.length < 2) continue;
    const mid = k => crowd.reduce((s, p) => s + p[k], 0) / crowd.length, long = Math.hypot(mid('x') - x, mid('z') - z) > LONG, band = newColumn(sim, long);
    for (const { u } of crowd) orders.get(u).band = band;
    far ||= long;
  }
  return !far ? '' : !queue && pressed(sim, owner, ground) ? 'hurry' : 'together';
}
/** Never mind the others: everybody at his own full speed, to wherever he is going. Refused when nobody was waiting for anybody. quiet: no mark on the ground. */
function hurry(sim, cmd, owner) {
  let last = null, far = false;
  for (const u of pick(sim, cmd, owner, mobile)) for (const o of u.orders) {
    if (!o.band) continue;
    far ||= !!sim.columns.get(o.band)?.long; delete o.band; u.mv.keep = 0;
    if (!last || o.way > last.way) last = o;
  }
  if (last && !cmd.quiet) ping(sim, last.type, owner, last.gx, last.gz, 0, far ? 'hurry' : '');
  return !!last;
}
/** The point a whole group finds its way to, so that an army costs one search. */
function shared(sim, ground, x, z) {
  if (ground.length < 2) return {};
  const k = sim.nav.isBlocked(x, z) ? sim.nav.nearest(x, z, sim.nav.mainComp) : sim.nav.cellOf(x, z);
  return k >= 0 ? { fx: sim.nav.cellX(k), fz: sim.nav.cellZ(k) } : {};
}

/**
 * A round through every point that was given, from the last one back to the first. One point alone is no round: then the
 * place they come from is the other end, until a second point takes its turn.
 */
function patrol(sim, units, orders, queue) {
  const fresh = [];
  for (const u of units) {
    const order = orders.get(u), legs = queue ? u.orders.filter(o => o.type === 'patrol') : [];
    if (!legs.length) { fresh.push(u); continue; }
    for (const o of legs) if (order.tend) o.tend = true; else delete o.tend;             // one round is of one kind, as it was asked for last
    const back = legs.find(o => o.back), newest = legs.reduce((a, b) => (b.way > a.way ? b : a));        // they walk in a circle, so the newest point need not be the last in line
    if (back) { const i = u.orders.indexOf(back); restart(u, back); u.orders[i] = order; }
    else if (u.orders.length < MAX_CHAIN) {
      const i = u.orders.indexOf(newest);
      // whoever has just been at the newest point goes on to the next one, not all the way round first
      if (newest.walked && i === u.orders.length - 1) { restart(u, u.orders[0]); u.orders.unshift(order); }
      else u.orders.splice(i + 1, 0, order);
    }
  }
  if (!fresh.length) return;
  // whoever has shelled a place before comes back to where he stood then, not to where his shells fell
  const from = fresh.map(u => { const o = (queue && u.orders[u.orders.length - 1]) || u; return o.place ? { u, ...endOf(u), of: 0 } : { u, x: o.x, z: o.z, of: o.way || 0, gx: o.gx, gz: o.gz }; });
  for (const crowd of crowds(from)) {
    const [a] = crowd, mid = k => crowd.reduce((s, p) => s + p[k], 0) / crowd.length;
    const home = { ...(a.of ? waypoint(sim, a.gx, a.gz) : waypoint(sim, mid('x'), mid('z'))), of: a.of };
    for (const { u, x, z } of crowd) { give(sim, u, orders.get(u), queue); give(sim, u, newOrder('patrol', { x, z, ...home, back: true, ...(orders.get(u).tend ? { tend: true } : null) }), true); }
  }
}
/** Who comes from the same place: from one waypoint, or from ground where each has a neighbour close by. */
function crowds(from, gap = TOGETHER) {
  let out = [];
  for (const p of from) {
    const mine = out.filter(c => c[0].of === p.of && (p.of || c.some(q => Math.hypot(q.x - p.x, q.z - p.z) < gap)));
    out = out.filter(c => !mine.includes(c)); out.push([...mine.flat(), p]);
  }
  return out;
}

/** One waypoint moves, and takes along everybody who still has it ahead, and every factory that sends its units there. Who has arrived no longer has the order, and stays. */
function reroute(sim, cmd, owner) {
  if (!onMap(cmd) || !isNum(cmd.way)) return false;
  const { x, z } = spot(sim, cmd), legs = new Map(), homes = new Map(), yards = []; let kind = '';
  for (const u of sim.unitsOf(owner)) {
    const o = u.orders.find(q => q.way === cmd.way); if (o) { legs.set(u, o); kind = o.type; }
    const home = u.orders.find(q => q.back && q.of === cmd.way); if (home) homes.set(u, home);        // a patrol that comes back to this point
    if (u.rally?.way === cmd.way) yards.push(u);
  }
  if (!legs.size && !yards.length) return false;
  if (kind === 'attack' && !shellElsewhere(sim, legs, x, z)) return false;
  const flag = sim.flags.get(cmd.way);
  if (cmd.on) return (yards.length > 0 || !!flag) && moveToArmy(sim, cmd, owner, yards, legs);
  if (flag) { strike(sim, flag); for (const o of legs.values()) delete o.join; }        // back on the ground, and an ordinary flag again
  for (const u of yards) { u.rally.x = x; u.rally.z = z; }
  // the far end of a patrol that the player has put somewhere is a point like any other, and stays when he adds more
  for (const o of legs.values()) { delete o.back; delete o.of; }
  for (const goals of legs.size && kind !== 'attack' ? [legs, homes] : []) {
    const units = [...goals.keys()], spots = formation(sim, units, x, z, goals.get(units[0])?.face, u => setsOutFrom(u, goals.get(u))), extra = shared(sim, units.filter(u => !isAir(u)), x, z);
    for (const [u, o] of goals) {
      delete o.fx; delete o.fz; delete o.told; delete o.step; Object.assign(o, spots.get(u), { gx: x, gz: z }, isAir(u) ? null : extra);
      restart(u, o);
    }
  }
  const bands = [...legs.values()].map(o => sim.columns.get(o.band)).filter(Boolean); for (const c of bands) c.leg = 0;       // the way is another one now
  ping(sim, yards.length ? 'rally' : kind, owner, x, z, 0, bands.some(c => c.long) ? 'together' : '');
  return true;
}
/** The flag, and everybody on the way to it, goes to an army of ours instead. Builders stop where they are: they are not sent to war. */
function moveToArmy(sim, cmd, owner, yards, legs) {
  const army = pick(sim, { units: cmd.on }, owner, mobile);
  if (!army.length) return false;
  const flag = plant(sim, owner, yards, army, cmd.way);
  for (const [u, o] of legs) {
    if (army.includes(u) || !goesToArmy(u)) { dropOrder(u, o); continue; }
    u.orders[u.orders.indexOf(o)] = joinOrder(flag); u.engage = 0; u.waitFrom = -1; clearGoal(u);
  }
  ping(sim, 'rally', owner, flag.x, flag.z);
  return true;
}

function rally(sim, cmd, owner) {
  if (!onMap(cmd)) return false;
  const units = pick(sim, cmd, owner, u => u.def.factory || u.def.special?.type === 'spawner'), at = spot(sim, cmd), { way } = waypoint(sim, at.x, at.z);
  if (cmd.on) return units.length > 0 && moveToArmy(sim, { ...cmd, way }, owner, units, new Map());          // `on`: the ids of an army, and the flag goes where it goes
  for (const u of units) u.rally = { ...at, way };
  if (units.length) ping(sim, 'rally', owner, at.x, at.z);
  return units.length > 0;
}

function stop(sim, cmd, owner) {
  const units = pick(sim, cmd, owner);
  for (const u of units) {
    if (u.picked) reportReclaim(sim, u);
    dropOrders(u);
    // a factory sweeps its bench as well
    for (const def of new Set(u.queue.map(q => q.def))) dequeue(sim, u, def, Infinity);
  }
  return units.length > 0;
}

// ---------------------------------------------------------------- fighting

/** Where a unit stands when all it was told is done, or only the first n orders. What it attacks is not where it goes. */
function endOf(u, n = u.orders.length) {
  for (let i = n - 1; i >= 0; i--) {
    const o = u.orders[i];
    if (o.place) return { x: o.sx ?? u.x, z: o.sz ?? u.z };
    if (o.type !== 'attack' && o.type !== 'ability') return { x: o.x, z: o.z };
  }
  return { x: u.x, z: u.z };
}

/**
 * attack with place: this spot on the ground is shelled until something else is ordered. Only guns that lob take it, and fixed
 * ones that reach it. It is a waypoint like the others, so it can be seen and moved; x, z is the spot itself for every gun, and
 * sx, sz the post of each.
 */
function shell(sim, cmd, owner) {
  if (!onMap(cmd)) return false;
  const at = spot(sim, cmd), guns = pick(sim, cmd, owner, u => canShell(u) && (mobile(u) || covers(u, at)));
  if (!guns.length) return false;
  const point = waypoint(sim, at.x, at.z), posts = firingPosts(sim, guns.filter(mobile).map(u => ({ u, w: groundGun(u.def), ...endOf(u, cmd.queue ? u.orders.length : 0) })), at.x, at.z);
  for (const u of guns) give(sim, u, newOrder('attack', { ...at, ...point, place: true, ...posts.get(u) }), cmd.queue);
  ping(sim, 'attack', owner, at.x, at.z);
  return true;
}
/** The shelled place moves and its guns with it, as far as they have to. A fixed gun that does not reach the new one lets it go; when nobody can, it stays where it is. */
function shellElsewhere(sim, legs, x, z) {
  const able = [...legs].filter(([u]) => mobile(u) || covers(u, { x, z }));
  if (!able.length) return false;
  for (const [u, o] of legs) if (!mobile(u) && !covers(u, { x, z })) dropOrder(u, o);
  const posts = firingPosts(sim, able.filter(([u]) => mobile(u)).map(([u, o]) => ({ u, w: groundGun(u.def), ...endOf(u, u.orders.indexOf(o)) })), x, z);
  for (const [u, o] of able) { delete o.fx; delete o.fz; Object.assign(o, { x, z, gx: x, gz: z, spent: 0, posted: false }, posts.get(u)); restart(u, o); }
  return true;
}

function attack(sim, cmd, owner) {
  if (cmd.place) return shell(sim, cmd, owner);
  if (cmd.target) {
    const t = sim.units.get(cmd.target);
    if (!t || t.owner === owner || sim.intel.level(owner, t) < 1) return false;
    const units = pick(sim, cmd, owner, u => u.def.weapons.some(w => canHit(w, t)) && (mobile(u) || covers(u, t)));
    for (const u of units) give(sim, u, newOrder('attack', { x: t.x, z: t.z, target: t.id }), cmd.queue);
    if (units.length) ping(sim, 'attack', owner, t.x, t.z, t.id);
    return units.length > 0;
  }
  if (!onMap(cmd)) return false;
  const at = spot(sim, cmd), units = pick(sim, cmd, owner, u => u.def.weapons.some(w => w.targets !== 'air') && (mobile(u) || covers(u, at)));
  for (const u of units) give(sim, u, newOrder('attack', at), cmd.queue);
  if (units.length) ping(sim, 'attack', owner, at.x, at.z);
  return units.length > 0;
}

function ability(sim, cmd, owner) {
  const a = Object.hasOwn(ABILITIES, cmd.ability) ? ABILITIES[cmd.ability] : null;
  if (!a) return false;
  const t = cmd.target ? sim.units.get(cmd.target) : null;
  if (cmd.target && (!t || t.owner === owner || isAir(t) || sim.intel.level(owner, t) < 1)) return false;
  if (!t && !onMap(cmd)) return false;
  // it has to be ready now unless it is being planned ahead
  const units = pick(sim, cmd, owner, u => u.def.abilities.includes(a.id) && (cmd.queue || !(u.cooldown[a.id] > 0)));
  if (!units.length || (!cmd.queue && sim.players[owner].power < a.power)) return false;
  const at = t ? { x: t.x, z: t.z } : spot(sim, cmd);
  for (const u of units) give(sim, u, newOrder('ability', { ...at, target: t ? t.id : 0, ability: a.id }), cmd.queue);
  ping(sim, 'ability', owner, at.x, at.z, t ? t.id : 0);
  return true;
}

function stance(sim, cmd, owner) {
  if (!['fire', 'return', 'hold', 'stand'].includes(cmd.stance)) return false;
  const units = pick(sim, cmd, owner);
  for (const u of units) {
    // whoever is to stand fast breaks off a chase of his own, and his post is where he is now
    if (cmd.stance === 'stand' && u.stance !== 'stand') { u.engage = 0; u.waitFrom = -1; if (!u.orders.length && !isAir(u)) { u.returning = false; u.home.x = u.x; u.home.z = u.z; clearGoal(u); } }
    u.stance = cmd.stance;
  }
  return units.length > 0;
}

function selfDestruct(sim, cmd, owner) {
  if (!Array.isArray(cmd.units)) return false;
  // construction sites may be scrapped as well, so this one does not ask for finished units
  const units = [...new Set(cmd.units)].map(id => sim.units.get(id)).filter(u => u && u.owner === owner);
  for (const u of units) sim.kill(u, owner);
  return units.length > 0;
}

// ---------------------------------------------------------------- helping

const friendlyTarget = (sim, owner, id) => {
  const t = sim.units.get(id);
  return t && sim.diplomacy.friendly(owner, t.owner) ? t : null;
};

function guard(sim, cmd, owner) {
  const t = friendlyTarget(sim, owner, cmd.target);
  if (!t) return false;
  const units = pick(sim, cmd, owner, u => u !== t && mobile(u));
  for (const u of units) give(sim, u, newOrder('guard', { x: t.x, z: t.z, target: t.id }), cmd.queue);
  if (units.length) ping(sim, 'guard', owner, t.x, t.z, t.id);
  return units.length > 0;
}

function repair(sim, cmd, owner) {
  const t = friendlyTarget(sim, owner, cmd.target);
  if (!t) return false;
  // nothing broken? then stand by it and lend a hand, which is what the click meant
  if (t.built >= 1 && t.hp >= t.maxHp) return guard(sim, cmd, owner);
  const units = pick(sim, cmd, owner, u => u !== t && isBuilder(u.def));
  for (const u of units) give(sim, u, newOrder('repair', { x: t.x, z: t.z, target: t.id }), cmd.queue);
  if (units.length) ping(sim, 'repair', owner, t.x, t.z, t.id);
  return units.length > 0;
}

function reclaim(sim, cmd, owner) {
  const own = sim.units.get(cmd.target), t = sim.wrecks.get(cmd.target) || (own && own.owner === owner && !hasTag(own.def, 'command') ? own : null);
  if (!t) return false;
  const units = pick(sim, cmd, owner, u => u !== t && u.def.reclaim > 0);
  for (const u of units) give(sim, u, newOrder('reclaim', { x: t.x, z: t.z, target: t.id }), cmd.queue);
  if (units.length) ping(sim, 'reclaim', owner, t.x, t.z, t.id);
  return units.length > 0;
}

/** Builders walk up to something of the enemy and make it ours, see capture.js. */
function capture(sim, cmd, owner) {
  const t = sim.units.get(cmd.target);
  if (whyNotTake(sim, owner, t)) return false;
  const units = pick(sim, cmd, owner, u => canTake(u.def));
  for (const u of units) give(sim, u, newOrder('capture', { x: t.x, z: t.z, gx: t.x, gz: t.z, target: t.id }), cmd.queue);
  if (units.length) ping(sim, 'capture', owner, t.x, t.z, t.id);
  return units.length > 0;
}

/** Shares out every wreck in a circle: each builder always takes the one nearest to where it will be. */
function reclaimArea(sim, cmd, owner) {
  if (!onMap(cmd) || !isNum(cmd.r)) return false;
  const units = pick(sim, cmd, owner, u => u.def.reclaim > 0), r = clamp(cmd.r, 1, 120);
  const left = [...sim.wrecks.values()].filter(w => Math.hypot(w.x - cmd.x, w.z - cmd.z) <= r);
  if (!units.length || !left.length) return false;
  const ends = units.map(u => ({ u, x: u.x, z: u.z, first: true }));
  for (let n = 0; left.length; n++) {
    const e = ends[n % ends.length];
    let best = 0, bestD = Infinity;
    left.forEach((w, i) => { const d = (w.x - e.x) ** 2 + (w.z - e.z) ** 2; if (d < bestD) { bestD = d; best = i; } });
    const [w] = left.splice(best, 1);
    give(sim, e.u, newOrder('reclaim', { x: w.x, z: w.z, target: w.id }), cmd.queue || !e.first);
    e.first = false; e.x = w.x; e.z = w.z;
  }
  ping(sim, 'reclaim', owner, cmd.x, cmd.z);
  return true;
}

// ---------------------------------------------------------------- building

function build(sim, cmd, owner) {
  if (typeof cmd.def !== 'string' || !Object.hasOwn(DEFS, cmd.def) || !onMap(cmd)) return false;
  const units = pick(sim, cmd, owner, u => isBuilder(u.def) && canBuild(sim, u, cmd.def));
  if (!units.length) return false;
  const place = canPlace(sim, owner, cmd.def, cmd.x, cmd.z);
  if (!place.ok) {
    // a second click on our own unfinished site means: help with it
    const here = standing(sim, place.x, place.z);
    if (!here || here.owner !== owner || here.def.id !== cmd.def || here.built >= 1) return false;
    place.x = here.x; place.z = here.z;
  }
  const rot = isNum(cmd.rot) ? cmd.rot : 0;
  for (const u of units) give(sim, u, newOrder('build', { x: place.x, z: place.z, def: cmd.def, rot, site: 0, ...(cmd.ruins && { ruins: true }), ...(cmd.keep && { keep: true }) }), cmd.queue);
  clearLoose(sim, owner, cmd.def, place.x, place.z);
  ping(sim, 'build', owner, place.x, place.z);
  return true;
}

/** Every order of ours to raise this structure at this place. Several builders may share one site. */
function planned(sim, cmd, owner) {
  const out = [];
  if (typeof cmd.def !== 'string' || !Object.hasOwn(DEFS, cmd.def) || !onMap(cmd)) return out;
  for (const u of sim.unitsOf(owner)) for (const o of u.orders) if (o.type === 'build' && o.def === cmd.def && Math.abs(o.x - cmd.x) < 1 && Math.abs(o.z - cmd.z) < 1) out.push({ u, o });
  return out;
}
/** What already stands there of it, or null. A finished one is no longer part of any plan. */
function begun(sim, cmd, owner) {
  const v = standing(sim, cmd.x, cmd.z);
  return v && v.owner === owner && v.def.id === cmd.def && v.built < 1 ? v : null;
}
/** The frame comes down again and gives back what it has cost. What was shot off it is lost. */
function takeDown(sim, site) {
  // what stood there before was never paid for: it goes back to being ruins
  const all = Math.min(site.built, site.hp / site.maxHp), gift = site.gift || 0, share = Math.max(0, all - gift);
  if (gift) sim.layWreck({ ...site.ruin, alloy: site.ruin.alloy * Math.min(1, all / gift) });
  refund(sim, site.owner, site.def, share, 0);
  sim.remove(site);
  return Math.round(site.def.cost.alloy * share);
}

/**
 * A plan whose builder is lost (player.loose, see plans.js) goes to these builders, all of it and in its old order, behind what
 * they have to build already. Any other order they have ends, unless `queue`. What has become impossible drops out. What none of
 * them can raise goes on waiting.
 */
function adopt(sim, cmd, owner) {
  const p = sim.players[owner], batch = p.loose.find(b => b.id === cmd.batch), units = pick(sim, cmd, owner, u => isBuilder(u.def) && mobile(u));
  if (!batch || !units.length) return false;
  const free = batch.sites.filter(s => stillFree(sim, owner, s)), gone = batch.sites.length - free.length, taken = new Set();
  for (const u of units) {
    let queue = cmd.queue || u.orders.some(o => o.type === 'build');
    for (const s of free) if (canBuild(sim, u, s.def) && (!queue || u.orders.length < MAX_CHAIN)) { give(sim, u, orderFor(s), queue); queue = true; taken.add(s); }
  }
  if (!taken.size && !gone) return false;
  batch.sites = free.filter(s => !taken.has(s)); p.loose = p.loose.filter(b => b.sites.length);
  const [at] = taken; if (at) ping(sim, 'build', owner, at.x, at.z);
  sim.emit({ t: 'adopted', owner, batch: batch.id, taken: taken.size, gone, left: batch.sites.length });
  return true;
}

/** Plans no longer outlive their builder: the ones that wait are gone, and the living ones go with whoever has them. */
function forgetPlans(sim, cmd, owner) {
  sim.players[owner].loose = [];
  for (const u of sim.unitsOf(owner)) for (const o of u.orders) delete o.keep;
  return true;
}

/** One site leaves the plan; everything behind it moves up. */
function unplan(sim, cmd, owner) {
  const list = planned(sim, cmd, owner), site = begun(sim, cmd, owner);
  if (!list.length) return false;
  const alloy = site ? takeDown(sim, site) : 0;
  for (const { u, o } of list) dropOrder(u, o);
  sim.emit({ t: 'unplanned', owner, def: cmd.def, x: cmd.x, z: cmd.z, alloy });
  return true;
}

/** One site moves to toX, toZ and keeps its turn. A frame that already stands is taken down and begun again over there. */
function replan(sim, cmd, owner) {
  const list = planned(sim, cmd, owner), site = begun(sim, cmd, owner);
  if (!list.length || !isNum(cmd.toX) || !isNum(cmd.toZ)) return false;
  const place = canPlace(sim, owner, cmd.def, cmd.toX, cmd.toZ, false, site ? site.id : 0), half = padCells(DEFS[cmd.def]) * CELL / 2;
  if (!place.ok) return false;
  const { x, z } = list[0].o;
  if (Math.abs(place.x - x) < 1 && Math.abs(place.z - z) < 1) {                        // put back where it was
    const turns = isNum(cmd.rot) && list.some(({ o }) => o.rot !== cmd.rot); if (!turns) return true;
    if (!site) { for (const { o } of list) o.rot = cmd.rot; sim.emit({ t: 'replanned', owner, def: cmd.def, x, z, toX: x, toZ: z, alloy: 0 }); return true; }        // only turned, and nobody has to think again
  }
  for (const u of sim.unitsOf(owner)) for (const o of u.orders) {
    if (o.type !== 'build' || list.some(q => q.o === o)) continue;
    const room = half + padCells(DEFS[o.def]) * CELL / 2 - 0.1;
    if (Math.abs(o.x - place.x) < room && Math.abs(o.z - place.z) < room) return false;
  }
  const alloy = site ? takeDown(sim, site) : 0; clearLoose(sim, owner, cmd.def, place.x, place.z);
  for (const { u, o } of list) { o.x = place.x; o.z = place.z; o.site = 0; o.spent = 0; if (isNum(cmd.rot)) o.rot = cmd.rot; restart(u, o); }
  sim.emit({ t: 'replanned', owner, def: cmd.def, x, z, toX: place.x, toZ: place.z, alloy });
  return true;
}

function produce(sim, cmd, owner) {
  const count = Math.trunc(cmd.count === undefined ? 1 : cmd.count);
  if (!isNum(count) || !count || typeof cmd.def !== 'string' || !Object.hasOwn(DEFS, cmd.def)) return false;
  const units = pick(sim, cmd, owner, u => u.def.factory && canBuild(sim, u, cmd.def));
  let done = false;
  for (const u of units) done = (count > 0 ? enqueue(u, cmd.def, count) : dequeue(sim, u, cmd.def, -count)) || done;
  return done;
}

function enqueue(u, def, count) {
  const total = u.queue.reduce((s, q) => s + q.count, 0), room = Math.min(count, MAX_QUEUE - total), last = u.queue[u.queue.length - 1];
  if (room <= 0) return false;
  if (last && last.def === def) last.count += room;
  else u.queue.push({ def, count: room });
  return true;
}

/** Takes orders off the back of the line first; the one on the bench goes last and gives its materials back. */
function dequeue(sim, u, def, count) {
  let left = count;
  for (let i = u.queue.length - 1; i >= 0 && left > 0; i--) {
    const q = u.queue[i];
    if (q.def !== def) continue;
    const n = Math.min(left, q.count);
    q.count -= n; left -= n;
    if (q.count > 0) continue;
    u.queue.splice(i, 1);
    if (i === 0 && u.producing && u.producing.def === def) {
      refund(sim, u.owner, DEFS[def], u.producing.progress, u.bonus.buildPowerCost);
      u.producing = null;
    }
  }
  return left < count;
}

function refund(sim, owner, def, share, discount) {
  const p = sim.players[owner];
  // what does not fit into the stores is lost, like any other income
  p.alloy = Math.max(p.alloy, Math.min(p.capAlloy, p.alloy + def.cost.alloy * share));
  p.power = Math.max(p.power, Math.min(p.capPower, p.power + def.cost.power * share * (1 - discount)));
}

function repeat(sim, cmd, owner) {
  const units = pick(sim, cmd, owner, u => u.def.factory);
  for (const u of units) u.repeat = !!cmd.on;
  return units.length > 0;
}

function pause(sim, cmd, owner) {
  const units = pick(sim, cmd, owner);
  for (const u of units) u.paused = !!cmd.on;
  return units.length > 0;
}

function upgrade(sim, cmd, owner) {
  const units = pick(sim, cmd, owner, u => u.def.upgradeTo && DEFS[u.def.upgradeTo] && u.upgrading === null);
  for (const u of units) u.upgrading = 0;
  return units.length > 0;
}

function cancelUpgrade(sim, cmd, owner) {
  const units = pick(sim, cmd, owner, u => u.upgrading !== null);
  for (const u of units) { refund(sim, owner, DEFS[u.def.upgradeTo], u.upgrading, u.bonus.buildPowerCost); u.upgrading = null; }
  return units.length > 0;
}

// ---------------------------------------------------------------- talking

function gift(sim, cmd, owner) {
  const from = sim.players[owner], to = sim.players[cmd.to], amount = Math.floor(cmd.alloy);
  if (!to || to === from || !isNum(amount) || amount < 1 || amount > from.alloy) return false;
  if (to.faction === 'forsworn' || from.faction === 'forsworn') return false;
  from.alloy -= amount; to.alloy += amount;
  sim.diplomacy.adjust(from.faction, to.faction, Math.min(GIFT_MOST, amount / RULES.gift), 'Alloy shipment');
  return true;
}

/** Questions belong to the mission; it is given the answer under whichever name it listens to. */
function choice(sim, cmd) {
  const m = sim.mission, answer = m && (m.answer || m.choose || m.onChoice || m.decide);
  return typeof answer === 'function' ? answer.call(m, cmd.id, cmd.option) !== false : false;
}

const COMMANDS = {
  move: march, attackMove: march, patrol: march, face, hurry, rally, reroute, stop, attack, ability, stance, selfDestruct,
  guard, repair, reclaim, reclaimArea, capture, build, adopt, forgetPlans, unplan, replan, produce, repeat, pause, upgrade, cancelUpgrade, gift, choice, cheat,
};
Object.setPrototypeOf(COMMANDS, null);          // so that a type like 'constructor' is simply unknown
/** What is only there while the game is being made brings its own commands when it is loaded (tuning.js). The live game never loads any. */
export const EXTRA = Object.create(null);
