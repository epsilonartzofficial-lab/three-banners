// What units do about their orders, once per tick. Each handler returns true when its order is finished.
import { DEFS, ABILITIES } from '../data/units.js';
import { MAP_SIZE, cellOf } from './map.js';
import { DT, edgeDist, isAir, isGround, hasTag, clamp, halfSize, wrap, velocity } from './util.js';
import { setGoal, clearGoal } from './movement.js';
import { mainWeapon, inReach, clearShot, pickTarget, mayEngage, onAlert, blink } from './combat.js';
import { launch, muzzle } from './projectiles.js';
import { armOf } from './cheats.js';
import { hold } from './facing.js';
import { real, lead } from './shots.js';
import {
  runStructure, decaySite, inBuildRange, workSite, workRepair, workReclaim, workProduction, workUpgrade, placeSite, wrecksUnder, ruinAt, reportReclaim, canPlace,
} from './build.js';
import { LET_GO, canTake, barred, sideOf, inTouch, spare, takeHold } from './capture.js';
import { tend } from './tending.js';

const LOOK_EVERY = 5;
const CHASE = 12;                // how far past its range an idle unit will notice someone
const AIR_NOTICE = 34;           // the same for aircraft, which cover ground quickly
const LEASH = 24;                // and how far from its post it will follow them
const PUSHED = 2.5;              // whoever stands fast walks back when he was pushed this far off his post ...
const BACK_AGAIN = 5;            // ... and tries again after this many seconds when somebody was in the way
const ESCORT_REACH = 34;         // an escort fights whatever comes this close to its charge
export const HOLD_BACK = 36;            // people who cannot fight stop this far short of people who can
const GIVE_UP = 4;               // seconds of standing at the closest point without being able to act
const PATIENCE = 10;             // seconds of walking after a mark without once having it in the sights
const CONTENT = 45;              // and how long after such a chase only what is already in range counts
const SALVOS = 2.3;              // a shelled place with more orders behind it gets three salvos: this many reloads
const CHAIN = 4;                 // builders guarding builders: how far along the line a helper looks for work
const CROWD = 20;                // whoever is jammed this close to the place an army gathers at is as good as there
export const MAX_CHAIN = 60;     // orders one unit can have

const NO_WAY = 'There is no way through', NO_CLOSER = 'There is no way to get close enough';

const HANDLERS = {
  move: doMove, attackMove: doAttackMove, patrol: doPatrol, attack: doAttack, guard: doGuard,
  build: doBuild, reclaim: doReclaim, repair: doRepair, ability: doAbility, capture: doCapture,
};

export function newOrder(type, props) {
  return { type, x: 0, z: 0, target: 0, def: null, rot: 0, ...props };
}

export function runOrders(sim) {
  for (const u of sim.list) {
    if (u.dead) continue;
    u.work = null; u.strike = null; u.cmd = 0; u.cmdGround = null; u.mv.face = NaN;
    if (u.built < 1) { u.state = 'idle'; decaySite(sim, u); continue; }
    if (u.def.domain === 'structure') { runStructure(sim, u); aimStructure(sim, u); continue; }
    if (u.def.build) u.eff = 1;
    runUnit(sim, u);
    if (u.picked && u.state !== 'reclaim') reportReclaim(sim, u);
  }
}

function runUnit(sim, u) {
  // several finished orders may fall away in one tick, so a queue of waypoints is walked without stopping
  for (let n = 0; n < 4 && u.orders.length; n++) {
    const o = u.orders[0], handler = HANDLERS[o.type];
    if (handler && !handler(sim, u, o)) return;
    finishOrder(u);
  }
  if (!u.orders.length) { idle(sim, u); hold(u); }
}

function finishOrder(u) {
  const o = u.orders.shift(); u.chore = null;
  u.engage = 0; u.waitFrom = -1;
  clearGoal(u);
  if (!u.orders.length) { u.home.x = u.x; u.home.z = u.z; u.home.done = o.way ? o : null; }        // done: what brought it here, and how it is to stand, see facing.js
}

/** An order ends without having been carried out. Its owner hears where and why, once. Always true, which is what ends the order. */
function fail(sim, u, o, why, stuck = false) {
  if (!o.told) sim.emit({ t: 'gaveUp', id: u.id, owner: u.owner, type: o.type, def: o.def, target: o.target, way: o.way || 0, x: o.gx ?? o.x, z: o.gz ?? o.z, why, stuck });
  o.told = true;                 // a patrol walks on to its next point and comes by here again
  return true;
}

/** Takes one order out of the line. The rest stays as it was. */
export function dropOrder(u, o) {
  const i = u.orders.indexOf(o);
  if (i === 0) finishOrder(u); else if (i > 0) u.orders.splice(i, 1);
}

/** The order in hand has changed under the unit's feet: think again about how to get there. */
export function restart(u, o) {
  if (u.orders[0] !== o) return;
  u.engage = 0; u.waitFrom = -1;
  clearGoal(u);
}

/** Throws away everything a unit was told. */
export function dropOrders(u) {
  u.orders = []; u.chore = null;
  u.engage = 0; u.waitFrom = -1; u.returning = false;
  clearGoal(u);
  u.home.x = u.x; u.home.z = u.z; u.home.done = null;
}

/** Can a gun that never moves hit this unit, or this point on the ground? */
export function covers(u, at) {
  const w = u.def.weapons[0], d = Math.hypot(at.x - u.x, at.z - u.z);
  return at.def ? inReach(u, w, at) : d <= w.range && d >= w.minRange;
}

/** The gun that fires at the ground, if there is one. */
export const groundGun = def => def.weapons.find(w => w.targets !== 'air' && w.kind !== 'stomp' && w.kind !== 'bomb');
/** Can this one be told to shell a place? On wheels only what lobs its rounds, and every fixed gun that fires at the ground. */
export const canShell = u => (u.def.domain === 'structure' ? !!u.def.weapons.length && u.def.weapons[0].targets !== 'air' : hasTag(u.def, 'indirect') && !!groundGun(u.def));

/** Guns that cannot walk still take attack orders for as long as the target is in reach. */
function aimStructure(sim, u) {
  const o = u.orders[0];
  if (!o) return;
  if (o.type !== 'attack' || !u.def.weapons.length) { u.orders.shift(); return; }
  const t = o.target ? sim.units.get(o.target) : null;
  if ((o.target && !t) || !covers(u, t || o) || (t && sim.intel.level(u.owner, t) < 1)) { u.orders.shift(); return; }
  if (t) u.cmd = t.id; else u.cmdGround = o;
  if (u.state === 'idle') u.state = 'attack';
  if (o.place) { o.spent = (o.spent || 0) + DT; if (u.orders.length > 1 && o.spent > u.def.weapons[0].reload * SALVOS) u.orders.shift(); }
}

// ---------------------------------------------------------------- moving

function doMove(sim, u, o) {
  u.state = 'move';
  setGoal(sim, u, o.x, o.z, o);
  if (u.mv.failed) return amongThem(u, o) || fail(sim, u, o, NO_WAY, true);
  if (u.mv.arrived) return true;
  // with more to do afterwards, cut the corner instead of stopping on the mark
  return u.orders.length > 1 && Math.hypot(o.x - u.x, o.z - u.z) < 4;
}

/** Has he reached the ground his army covers round its waypoint? In a dense crowd somebody always finds his own spot taken, and that is no failure. */
const amongThem = (u, { x, z, gx = x, gz = z }) => Math.hypot(u.x - gx, u.z - gz) < Math.hypot(x - gx, z - gz) + CROWD;

function doAttackMove(sim, u, o) {
  if (fightOnTheWay(sim, u)) return false;
  if (o.join && u.orders.length < 2) {           // on its way to an army, which may be anywhere by now: flags.js says when it is there
    doMove(sim, u, o);
    if (u.mv.failed) clearGoal(u);
    return false;
  }
  return doMove(sim, u, o);
}

function doPatrol(sim, u, o) {
  const works = o.tend && u.def.build && !u.paused;
  if (!works) u.chore = null;
  // hands that are at a job stay at it, also with an enemy in sight: a wall under fire is what they are for. Nobody walks to one then
  else if (!u.def.weapons.length && tend(sim, u, true)) return false;
  if (fightOnTheWay(sim, u)) return false;
  if (works && tend(sim, u)) return false;
  if (doMove(sim, u, o)) {
    if (u.orders.length < 2) return true;
    o.walked = true;                             // a point added now comes next, see patrol() in commands.js
    u.orders.push(u.orders.shift());
    clearGoal(u);
  }
  return false;
}

/** Engages whoever is near while marching. Unarmed company waits behind the guns. */
function fightOnTheWay(sim, u) {
  const look = (sim.tickNo + u.id) % LOOK_EVERY === 0;
  if (u.def.weapons.length) {
    if (standsFast(u)) return false;               // shoots while it walks, but stops for nobody
    if (!onAlert(sim, u)) return false;
    let t = u.engage ? sim.units.get(u.engage) : null;
    if (t && !mayEngage(sim, u, t)) t = null;
    if (t && edgeDist(u.x, u.z, t) > reachOf(u, t) + CHASE * 2) t = giveUp(sim, u);
    if (look || (u.engage && !t)) t = pickTarget(sim, u, 0, noticeRange(sim, u), u.engage) || t;
    u.engage = t ? t.id : 0;
    if (t && pursue(sim, u, t)) return true;
    if (u.def.weapons[0].targets !== 'air') return false;
  }
  if (isAir(u)) return false;
  if (look) u.wary = threatNear(sim, u, HOLD_BACK);
  if (!u.wary) return false;
  clearGoal(u);
  u.state = 'move';
  return true;
}

/** Is there somebody with a gun near this unit, or near the place it wants to go to? */
export function threatNear(sim, u, r, at = u) {
  let near = false;
  sim.spatial.near(at.x, at.z, r, t => {
    if (!near && t.owner !== u.owner && t.def.weapons.length && !isAir(t) && t.built >= 1 && mayEngage(sim, u, t) && Math.hypot(t.x - at.x, t.z - at.z) < r) near = true;
  });
  return near;
}

// ---------------------------------------------------------------- fighting

const noticeRange = (sim, u) => u.def.weapons[0].range + (isAir(u) ? AIR_NOTICE : sim.time < u.content ? 0 : CHASE);
const reachOf = (u, t) => { const i = mainWeapon(u, t); return i < 0 ? 0 : u.def.weapons[i].range; };

/**
 * Closes to firing range and stands there. Returns false if this unit has nothing that can hurt the target.
 * The guns themselves are run by combat.js; this only puts the body in the right place.
 */
function fight(sim, u, t) {
  const i = mainWeapon(u, t);
  if (i < 0) return false;
  u.state = 'attack';
  if (isAir(u)) { u.strike = t; return true; }
  const w = u.def.weapons[i], gap = edgeDist(u.x, u.z, t), d = Math.hypot(t.x - u.x, t.z - u.z);
  if (u.def.special?.type === 'blink' && gap > w.range * 0.8 && blink(sim, u, t)) return true;
  if (w.minRange && d < w.minRange + 1) {
    // too close for this gun: back away from the target
    const back = (w.minRange + 6 - d), sx = d > 0.1 ? (u.x - t.x) / d : 1, sz = d > 0.1 ? (u.z - t.z) / d : 0;
    setGoal(sim, u, clamp(u.x + sx * back, 10, MAP_SIZE - 10), clamp(u.z + sz * back, 10, MAP_SIZE - 10));
    return true;
  }
  // a little hysteresis: come well inside the range, then stay until the target is truly out of it
  const near = gap <= w.range * (u.mv.on ? 0.9 : 0.99);
  if (near && clearShot(sim, u, i, t)) {
    clearGoal(u);
    u.waitFrom = -1;
    if (!w.turret || hasTag(u.def, 'experimental')) u.mv.face = Math.atan2(t.x - u.x, t.z - u.z);
    return true;
  }
  setGoal(sim, u, t.x, t.z);
  return true;
}

/** Fights of its own accord, but not at any price: a mark on top of a cliff or lost in the crowd is given up after a while. */
function pursue(sim, u, t) {
  if (!fight(sim, u, t)) return false;
  if (isAir(u) || !u.mv.on) return true;
  if (u.waitFrom < 0) u.waitFrom = sim.time;
  if (sim.time - u.waitFrom > PATIENCE) giveUp(sim, u);
  return u.engage > 0;
}

function giveUp(sim, u) {
  u.engage = 0; u.waitFrom = -1;
  u.content = sim.time + CONTENT;
  return null;
}

/** True when a unit has been as close as it can get for a while and still cannot act. */
function stranded(sim, u, o) {
  if (u.mv.failed) return fail(sim, u, o, NO_WAY, true);
  if (!u.mv.on || !u.mv.arrived) { u.waitFrom = -1; return false; }
  if (u.waitFrom < 0) u.waitFrom = sim.time;
  return sim.time - u.waitFrom > GIVE_UP && fail(sim, u, o, NO_CLOSER, true);
}

function doAttack(sim, u, o) {
  if (!o.target) return bombard(sim, u, o);
  const t = sim.units.get(o.target);
  if (!t || t.owner === u.owner) return true;
  if (sim.intel.level(u.owner, t) >= 1) {
    o.x = t.x; o.z = t.z;
    u.cmd = t.id;
    if (!fight(sim, u, t)) return true;
    return !isAir(u) && stranded(sim, u, o);
  }
  // lost sight of it: go and look where it was last
  return doMove(sim, u, o) || (isAir(u) && Math.hypot(o.x - u.x, o.z - u.z) < 12);
}

/** Fire at a point on the ground. Goes on until told otherwise, or for a few salvos if more orders wait. */
function bombard(sim, u, o) {
  const w = u.def.weapons.find(v => v.targets !== 'air' && v.kind !== 'stomp');
  if (!w) return true;
  if (o.place) return shellPlace(sim, u, o, w);
  u.state = 'attack';
  if (isAir(u)) { u.strike = o; }
  else {
    const d = Math.hypot(o.x - u.x, o.z - u.z);
    if (d > w.range * (u.mv.on ? 0.92 : 1)) { setGoal(sim, u, o.x, o.z); return stranded(sim, u, o); }
    if (d < w.minRange) {
      const back = w.minRange + 4 - d;
      setGoal(sim, u, u.x + (u.x - o.x) / (d || 1) * back, u.z + (u.z - o.z) / (d || 1) * back);
      return stranded(sim, u, o);
    }
    clearGoal(u);
    if (!w.turret) u.mv.face = Math.atan2(o.x - u.x, o.z - u.z);
  }
  u.cmdGround = o;
  o.spent = (o.spent || 0) + DT;
  return u.orders.length > 1 && o.spent > 8;
}

/** 'stand': fires at whatever comes into range and never walks for it. An aircraft cannot stand anywhere, so on orders it fights as ever. */
const standsFast = u => u.stance === 'stand' && !isAir(u);
/** A place under fire. Each gun has a post of its own within range (firingPosts), goes there first, and fires from where it first can. */
function shellPlace(sim, u, o, w) {
  const d = Math.hypot(o.x - u.x, o.z - u.z), inside = d <= w.range && d >= w.minRange;
  u.state = inside ? 'attack' : 'move';
  if (inside) { u.cmdGround = o; o.spent = (o.spent || 0) + DT; }
  if (!o.posted) {
    setGoal(sim, u, o.sx, o.sz, o);
    if (u.mv.arrived || u.mv.failed || Math.hypot(o.sx - u.x, o.sz - u.z) < 1.5) { o.posted = true; clearGoal(u); }
  }
  // the post turned out to be no good, or the crowd has pushed us off it
  else if (d > w.range * (u.mv.on ? 0.92 : 1)) { setGoal(sim, u, o.x, o.z); if (stranded(sim, u, o)) return true; }
  else if (d < w.minRange + (u.mv.on ? 3 : 0)) {
    const back = w.minRange + 4 - d;
    setGoal(sim, u, u.x + (u.x - o.x) / (d || 1) * back, u.z + (u.z - o.z) / (d || 1) * back);
    if (stranded(sim, u, o)) return true;
  }
  else clearGoal(u);
  return inside && u.orders.length > 1 && o.spent > w.reload * SALVOS;
}

/** Nothing to do. Armed units look after themselves and their patch, then go back to their post. */
function idle(sim, u) {
  u.state = 'idle';
  if (!u.def.weapons.length || u.stance === 'hold') { stay(sim, u); return; }
  const chaser = u.stance === 'fire' && (hasTag(u.def, 'direct') || (isAir(u) && hasTag(u.def, 'antiair')));
  const leash = isAir(u) ? LEASH * 2.5 : LEASH;
  let t = u.engage ? sim.units.get(u.engage) : null;
  if (t && (!mayEngage(sim, u, t) || Math.hypot(t.x - u.home.x, t.z - u.home.z) > leash + reachOf(u, t))) t = null;
  if (chaser && ((sim.tickNo + u.id) % LOOK_EVERY === 0 || (u.engage && !t))) {
    const seen = pickTarget(sim, u, 0, noticeRange(sim, u), u.engage);
    if (seen && Math.hypot(seen.x - u.home.x, seen.z - u.home.z) <= leash + reachOf(u, seen)) t = seen;
  }
  u.engage = t ? t.id : 0;
  if (t && Math.hypot(u.x - u.home.x, u.z - u.home.z) <= leash + 4 && pursue(sim, u, t)) { u.returning = true; return; }
  // something is in range but not worth walking for: turn to it if the gun is fixed to the body
  const shot = u.wp[0].target ? sim.units.get(u.wp[0].target) : null;
  if (shot) {
    u.state = 'attack';
    if (!u.def.weapons[0].turret && !isAir(u)) u.mv.face = Math.atan2(shot.x - u.x, shot.z - u.z);
  }
  stay(sim, u);
}

/** Does somebody else who stands as fast stand on our post? Then two would shove each other about for ever. */
function taken(sim, u) {
  let by = false;
  sim.spatial.near(u.home.x, u.home.z, u.def.radius, v => { if (v !== u && standsFast(v) && isGround(v) && !v.orders.length && Math.hypot(v.x - u.home.x, v.z - u.home.z) < (u.def.radius + v.def.radius) * 0.9) by = true; });
  return by;
}

/** Goes back to the post after a chase; otherwise the post is wherever the crowd has pushed us. Whoever stands fast keeps his post, and walks back to it. */
function stay(sim, u) {
  const fast = standsFast(u), off = Math.hypot(u.x - u.home.x, u.z - u.home.z);
  if (fast && !u.returning && off > PUSHED) {
    if (sim.nav.isBlocked(u.home.x, u.home.z) || taken(sim, u)) { u.home.x = u.x; u.home.z = u.z; }
    else if (sim.time >= u.backAt) { u.returning = true; u.backAt = sim.time + BACK_AGAIN; }
  }
  if (u.returning) {
    if (off > (fast ? 1 : 3) && !u.mv.arrived && !u.mv.failed) {
      setGoal(sim, u, u.home.x, u.home.z);
      if (u.state === 'idle') u.state = 'move';
      return;
    }
    u.returning = false;
  }
  if (u.mv.on) clearGoal(u);
  if (!isAir(u) && !fast) { u.home.x = u.x; u.home.z = u.z; }
}

// ---------------------------------------------------------------- guarding and helping

function doGuard(sim, u, o) {
  const t = sim.units.get(o.target);
  if (!t || t === u || !sim.diplomacy.friend[u.owner][t.owner]) return true;
  o.x = t.x; o.z = t.z;
  if (u.def.build && helpOut(sim, u, t)) return false;
  if (u.def.weapons.length && escort(sim, u, t)) return false;
  follow(sim, u, t);
  return false;
}

/** A builder on guard lends its hands to whatever its charge is doing. Returns true if there was something to do. */
function helpOut(sim, u, t, chain = CHAIN) {
  if (t.built < 1) return approachAnd(sim, u, t, () => workSite(sim, u, t, 'assist'));
  if (t.owner === u.owner && t.upgrading !== null && !t.paused) return approachAnd(sim, u, t, () => assist(sim, u, t, workUpgrade));
  if (t.owner === u.owner && t.producing && !t.paused) return approachAnd(sim, u, t, () => assist(sim, u, t, workProduction));
  // what is being taken apart is not mended unasked
  if (t.hp < t.maxHp - 0.5 && !t.scrapped) return approachAnd(sim, u, t, () => workRepair(sim, u, t));
  if (t.def.build && t.orders.length) {
    const o = t.orders[0], lead = o.type === 'guard' ? sim.units.get(o.target) : null;
    if (lead) return chain > 0 && lead !== u && sim.diplomacy.friend[u.owner][lead.owner] && helpOut(sim, u, lead, chain - 1);
    const site = o.type === 'build' ? sim.units.get(o.site) : null;
    if (site && site.built < 1) return approachAnd(sim, u, site, () => workSite(sim, u, site, 'assist'));
    const patient = o.type === 'repair' ? sim.units.get(o.target) : null;
    if (patient && patient !== u) {
      if (patient.built < 1) return approachAnd(sim, u, patient, () => workSite(sim, u, patient, 'assist'));
      if (patient.hp < patient.maxHp - 0.5) return approachAnd(sim, u, patient, () => workRepair(sim, u, patient));
    }
    const wreck = o.type === 'reclaim' && u.def.reclaim ? sim.wrecks.get(o.target) : null;
    if (wreck) return approachAnd(sim, u, wreck, () => workReclaim(sim, u, wreck));
    const prize = o.type === 'capture' && canTake(u.def) ? sim.units.get(o.target) : null;
    if (prize && !barred(sim, u.owner, prize) && sim.intel.level(u.owner, prize) >= 1) { layHands(sim, u, prize); return true; }
  }
  return false;
}

function assist(sim, u, t, work) {
  work(sim, u, t);
  u.state = 'assist';
  u.work = { x: t.x, y: t.y + t.def.height * 0.4, z: t.z, id: t.id };
}

/** Walks into build range of a unit or wreck, turns to it and does the work. Always counts as busy. */
export function approachAnd(sim, u, t, work) {
  const near = t.def ? inBuildRange(sim, u, t) : Math.hypot(t.x - u.x, t.z - u.z) <= armOf(sim, u);
  if (!near) { u.state = 'move'; setGoal(sim, u, t.x, t.z); return true; }
  clearGoal(u);
  u.mv.face = Math.atan2(t.x - u.x, t.z - u.z);
  if (!u.paused) work();
  return true;
}

function escort(sim, u, t) {
  let foe = u.engage ? sim.units.get(u.engage) : null;
  if (foe && (!mayEngage(sim, u, foe) || Math.hypot(foe.x - t.x, foe.z - t.z) > ESCORT_REACH + reachOf(u, foe))) foe = null;
  if ((sim.tickNo + u.id) % LOOK_EVERY === 0 && u.stance === 'fire') {
    foe = pickTarget(sim, u, 0, noticeRange(sim, u), u.engage);
    if (foe && Math.hypot(foe.x - t.x, foe.z - t.z) > ESCORT_REACH + reachOf(u, foe)) foe = null;
    // whoever our charge is shooting at is our business too
    const theirs = !foe && t.target && sim.time >= u.content ? sim.units.get(t.target) : null;
    if (theirs && mayEngage(sim, u, theirs) && mainWeapon(u, theirs) >= 0) foe = theirs;
  }
  if (foe && Math.hypot(u.x - t.x, u.z - t.z) >= ESCORT_REACH * 1.5) foe = giveUp(sim, u);
  u.engage = foe ? foe.id : 0;
  return !!foe && pursue(sim, u, foe);
}

/** Keeps a personal place around the charge, so a dozen escorts form a ring and not a pile. */
function follow(sim, u, t) {
  const ring = Math.max(halfSize(t.def), t.def.radius) + u.def.radius + 4 + (u.id % 3) * 3, a = u.id * 2.39996;
  const x = clamp(t.x + Math.sin(a) * ring, 10, MAP_SIZE - 10), z = clamp(t.z + Math.cos(a) * ring, 10, MAP_SIZE - 10);
  if (isAir(u) || Math.hypot(u.x - x, u.z - z) > 5) { u.state = 'move'; setGoal(sim, u, x, z); }
  else { u.state = 'idle'; if (u.mv.arrived) clearGoal(u); }
}

// ---------------------------------------------------------------- building

function doBuild(sim, u, o) {
  if (!u.def.build) return true;
  let site = o.site ? sim.units.get(o.site) : null;
  if (o.site && (!site || site.built >= 1)) return true;          // finished, or lost: either way there is nothing left to do here
  const def = DEFS[o.def];
  if (!site) {
    // someone may have started it already
    site = findSite(sim, u.owner, o);
    if (site) { o.site = site.id; if (site.built >= 1) return true; }
  }
  if (site) return reach(sim, u, o, site, () => workSite(sim, u, site));

  const ghost = { x: o.x, z: o.z, def };
  if (!inBuildRange(sim, u, ghost)) {
    u.state = 'move';
    setGoal(sim, u, o.x, o.z);
    return stranded(sim, u, o);
  }
  clearGoal(u);
  u.mv.face = Math.atan2(o.x - u.x, o.z - u.z);
  if (u.paused) return false;
  // wreckage first: it is alloy, and it is in the way. Only the ruins of the same building are left lying, to be built upon
  const ruin = o.ruins ? ruinAt(sim, o.def, o.x, o.z) : null, wreck = wrecksUnder(sim, o.def, o.x, o.z).find(w => w !== ruin);
  if (wreck) {
    if (u.def.reclaim) workReclaim(sim, u, wreck); else sim.removeWreck(wreck.id);
    return false;
  }
  site = placeSite(sim, u, o);
  if (!site) return fail(sim, u, o, canPlace(sim, u.owner, o.def, o.x, o.z, true).reason);
  o.site = site.id;
  workSite(sim, u, site);
  return false;
}

/** The same structure, of ours, at the ordered place. */
function findSite(sim, owner, o) {
  const id = sim.nav.occ[cellOf(o.x, o.z)], v = id ? sim.units.get(id) : null;
  return v && v.owner === owner && v.def.id === o.def && Math.abs(v.x - o.x) < 1 && Math.abs(v.z - o.z) < 1 ? v : null;
}

/** approachAnd for orders that may be given up when the way is barred. */
function reach(sim, u, o, t, work) {
  approachAnd(sim, u, t, work);
  return u.mv.on && stranded(sim, u, o);
}

function doRepair(sim, u, o) {
  const t = sim.units.get(o.target);
  if (!t || t === u || !u.def.build || !sim.diplomacy.friend[u.owner][t.owner]) return true;
  o.x = t.x; o.z = t.z;
  if (t.built < 1) return reach(sim, u, o, t, () => workSite(sim, u, t));
  if (t.hp >= t.maxHp - 0.01) return true;
  return reach(sim, u, o, t, () => workRepair(sim, u, t));
}

function doReclaim(sim, u, o) {
  if (!u.def.reclaim) return true;
  const own = sim.units.get(o.target), t = sim.wrecks.get(o.target) || (own && own.owner === u.owner && own !== u ? own : null);
  if (!t) return true;
  o.x = t.x; o.z = t.z;
  let done = false;
  const lost = reach(sim, u, o, t, () => { done = workReclaim(sim, u, t); });
  if (done) reportReclaim(sim, u);
  return done || lost;
}

// ---------------------------------------------------------------- taking over

/** Right up to it, hands on, until it is ours or can no longer be. What, and how fast: capture.js. */
function doCapture(sim, u, o) {
  const t = sim.units.get(o.target);
  if (!canTake(u.def) || barred(sim, u.owner, t)) return true;
  const gone = () => sim.emit({ t: 'gotAway', id: t.id, defId: t.def.id, by: u.owner, x: u.x, z: u.z });
  if (sim.intel.level(u.owner, t) < 1) { const there = doMove(sim, u, o); if (there) gone(); return there; }          // out of sight: go and look where it was last
  if (t.def.speed && Math.hypot(t.x - o.gx, t.z - o.gz) > LET_GO) { gone(); return true; }
  o.x = t.x; o.z = t.z;
  return layHands(sim, u, t) ? u.mv.on && stranded(sim, u, o) : fail(sim, u, o, NO_WAY, true);
}

/** False when it is a building and no side of it is free. */
function layHands(sim, u, t) {
  if (!u.paused) spare(sim, u, t);
  if (inTouch(u, t)) {
    clearGoal(u);
    u.mv.face = Math.atan2(t.x - u.x, t.z - u.z);
    if (!u.paused) takeHold(sim, u, t);
    return true;
  }
  const at = halfSize(t.def) ? sideOf(sim, t, u) : t;
  if (!at) return false;
  u.state = 'move';
  setGoal(sim, u, at.x, at.z);
  return true;
}

// ---------------------------------------------------------------- the breach shot

function doAbility(sim, u, o) {
  const a = ABILITIES[o.ability];
  if (!a || !u.def.abilities.includes(o.ability)) return true;
  const t = o.target ? sim.units.get(o.target) : null;
  if (o.target && !t) return true;
  if (t && sim.intel.level(u.owner, t) >= 1) { o.x = t.x; o.z = t.z; }
  u.state = 'attack';
  const gap = t ? edgeDist(u.x, u.z, t) : Math.hypot(o.x - u.x, o.z - u.z), i = 0;
  if (gap > a.range * 0.96 || (t && !clearShot(sim, u, i, t))) { setGoal(sim, u, o.x, o.z); return stranded(sim, u, o); }
  clearGoal(u);
  const want = Math.atan2(o.x - u.x, o.z - u.z);
  u.mv.face = want;
  if (t) u.cmd = t.id; else u.cmdGround = o;                  // the gun turns to the mark like for any other shot
  const p = sim.players[u.owner];
  if (u.cooldown[o.ability] > 0 || p.power < a.power) {
    if (u.waitFrom < 0) u.waitFrom = sim.time;
    return sim.time - u.waitFrom > a.cooldown + 3 && fail(sim, u, o, 'The store never had enough power for it');             // the grid cannot feed it: let the rest of the queue go on
  }
  const off = Math.abs(wrap(want - u.h - u.aim[i].yaw));
  if (off > 0.2) return false;
  p.power -= a.power;
  u.cooldown[o.ability] = p.cheats.breach ? 0 : a.cooldown;
  const from = muzzle(u, i), y = t ? t.y + t.def.height * 0.4 : sim.map.heightAt(o.x, o.z);
  const speed = a.speed, time = Math.hypot(o.x - from.x, o.z - from.z) / speed, v = t ? velocity(t) : { x: 0, z: 0 };
  let gun = { kind: 'cannon', damage: a.damage, splash: a.splash, range: a.range, speed, spread: 0, targets: 'land' }, at = { x: o.x + v.x * time, y, z: o.z + v.z * time };
  if (sim.dodge) { gun = real(gun); if (t) at = lead(sim, from, t, gun.speed, v); }
  const shot = launch(sim, u, i, gun, { ...at, target: t ? t.id : 0, forced: !!t });
  shot.ability = o.ability;                                     // lets the view draw it brighter than a normal round
  sim.events[sim.events.length - 1].ability = o.ability;
  u.aim[i].recoil = 1;
  u.wp[i].cool = Math.max(u.wp[i].cool, 0.8);
  return true;
}
