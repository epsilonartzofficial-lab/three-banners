// What units do about their orders, once per tick. Each handler returns true when its order is finished.
import { DEFS, ABILITIES } from '../data/units.js';
import { MAP_SIZE, cellOf } from './map.js';
import { DT, edgeDist, isAir, hasTag, clamp, halfSize, wrap, velocity } from './util.js';
import { setGoal, clearGoal } from './movement.js';
import { mainWeapon, inReach, clearShot, pickTarget, mayEngage, onAlert, blink } from './combat.js';
import { launch, muzzle } from './projectiles.js';
import { armOf } from './cheats.js';
import {
  runStructure, decaySite, inBuildRange, workSite, workRepair, workReclaim, workProduction, workUpgrade, placeSite, wrecksUnder, reportReclaim, canPlace,
} from './build.js';

const LOOK_EVERY = 5;
const CHASE = 12;                // how far past its range an idle unit will notice someone
const AIR_NOTICE = 34;           // the same for aircraft, which cover ground quickly
const LEASH = 24;                // and how far from its post it will follow them
const ESCORT_REACH = 34;         // an escort fights whatever comes this close to its charge
const HOLD_BACK = 36;            // people who cannot fight stop this far short of people who can
const GIVE_UP = 4;               // seconds of standing at the closest point without being able to act
const PATIENCE = 10;             // seconds of walking after a mark without once having it in the sights
const CONTENT = 45;              // and how long after such a chase only what is already in range counts
const CHAIN = 4;                 // builders guarding builders: how far along the line a helper looks for work

const HANDLERS = {
  move: doMove, attackMove: doAttackMove, patrol: doPatrol, attack: doAttack, guard: doGuard,
  build: doBuild, reclaim: doReclaim, repair: doRepair, ability: doAbility,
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
  if (!u.orders.length) idle(sim, u);
}

function finishOrder(u) {
  u.orders.shift();
  u.engage = 0; u.waitFrom = -1;
  clearGoal(u);
  if (!u.orders.length) { u.home.x = u.x; u.home.z = u.z; }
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
  u.orders = [];
  u.engage = 0; u.waitFrom = -1; u.returning = false;
  clearGoal(u);
  u.home.x = u.x; u.home.z = u.z;
}

/** Can a gun that never moves hit this unit, or this point on the ground? */
export function covers(u, at) {
  const w = u.def.weapons[0], d = Math.hypot(at.x - u.x, at.z - u.z);
  return at.def ? inReach(u, w, at) : d <= w.range && d >= w.minRange;
}

/** Guns that cannot walk still take attack orders for as long as the target is in reach. */
function aimStructure(sim, u) {
  const o = u.orders[0];
  if (!o) return;
  if (o.type !== 'attack' || !u.def.weapons.length) { u.orders.shift(); return; }
  const t = o.target ? sim.units.get(o.target) : null;
  if ((o.target && !t) || !covers(u, t || o) || (t && sim.intel.level(u.owner, t) < 1)) { u.orders.shift(); return; }
  if (t) u.cmd = t.id; else u.cmdGround = o;
  if (u.state === 'idle') u.state = 'attack';
}

// ---------------------------------------------------------------- moving

function doMove(sim, u, o) {
  u.state = 'move';
  setGoal(sim, u, o.x, o.z, o);
  if (u.mv.arrived || u.mv.failed) return true;
  // with more to do afterwards, cut the corner instead of stopping on the mark
  return u.orders.length > 1 && Math.hypot(o.x - u.x, o.z - u.z) < 4;
}

function doAttackMove(sim, u, o) {
  if (fightOnTheWay(sim, u)) return false;
  return doMove(sim, u, o);
}

function doPatrol(sim, u, o) {
  if (fightOnTheWay(sim, u)) return false;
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

function threatNear(sim, u, r) {
  let near = false;
  sim.spatial.near(u.x, u.z, r, t => {
    if (!near && t.owner !== u.owner && t.def.weapons.length && !isAir(t) && t.built >= 1 && mayEngage(sim, u, t) && Math.hypot(t.x - u.x, t.z - u.z) < r) near = true;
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
function stranded(sim, u) {
  if (u.mv.failed) return true;
  if (!u.mv.on || !u.mv.arrived) { u.waitFrom = -1; return false; }
  if (u.waitFrom < 0) u.waitFrom = sim.time;
  return sim.time - u.waitFrom > GIVE_UP;
}

function doAttack(sim, u, o) {
  if (!o.target) return bombard(sim, u, o);
  const t = sim.units.get(o.target);
  if (!t || t.owner === u.owner) return true;
  if (sim.intel.level(u.owner, t) >= 1) {
    o.x = t.x; o.z = t.z;
    u.cmd = t.id;
    if (!fight(sim, u, t)) return true;
    return !isAir(u) && stranded(sim, u);
  }
  // lost sight of it: go and look where it was last
  return doMove(sim, u, o) || (isAir(u) && Math.hypot(o.x - u.x, o.z - u.z) < 12);
}

/** Fire at a point on the ground. Goes on until told otherwise, or for a few salvos if more orders wait. */
function bombard(sim, u, o) {
  const w = u.def.weapons.find(v => v.targets !== 'air' && v.kind !== 'stomp');
  if (!w) return true;
  u.state = 'attack';
  if (isAir(u)) { u.strike = o; }
  else {
    const d = Math.hypot(o.x - u.x, o.z - u.z);
    if (d > w.range * (u.mv.on ? 0.92 : 1)) { setGoal(sim, u, o.x, o.z); return stranded(sim, u); }
    if (d < w.minRange) {
      const back = w.minRange + 4 - d;
      setGoal(sim, u, u.x + (u.x - o.x) / (d || 1) * back, u.z + (u.z - o.z) / (d || 1) * back);
      return stranded(sim, u);
    }
    clearGoal(u);
    if (!w.turret) u.mv.face = Math.atan2(o.x - u.x, o.z - u.z);
  }
  u.cmdGround = o;
  o.spent = (o.spent || 0) + DT;
  return u.orders.length > 1 && o.spent > 8;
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

/** Goes back to the post after a chase; otherwise the post is wherever the crowd has pushed us. */
function stay(sim, u) {
  if (u.returning) {
    if (Math.hypot(u.x - u.home.x, u.z - u.home.z) > 3 && !u.mv.arrived && !u.mv.failed) {
      setGoal(sim, u, u.home.x, u.home.z);
      if (u.state === 'idle') u.state = 'move';
      return;
    }
    u.returning = false;
  }
  if (u.mv.on) clearGoal(u);
  if (!isAir(u)) { u.home.x = u.x; u.home.z = u.z; }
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
  }
  return false;
}

function assist(sim, u, t, work) {
  work(sim, u, t);
  u.state = 'assist';
  u.work = { x: t.x, y: t.y + t.def.height * 0.4, z: t.z, id: t.id };
}

/** Walks into build range of a unit or wreck, turns to it and does the work. Always counts as busy. */
function approachAnd(sim, u, t, work) {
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
  if (site) return reach(sim, u, site, () => workSite(sim, u, site));

  const ghost = { x: o.x, z: o.z, def };
  if (!inBuildRange(sim, u, ghost)) {
    u.state = 'move';
    setGoal(sim, u, o.x, o.z);
    return stranded(sim, u);
  }
  clearGoal(u);
  u.mv.face = Math.atan2(o.x - u.x, o.z - u.z);
  if (u.paused) return false;
  // wreckage first: it is alloy, and it is in the way
  const [wreck] = wrecksUnder(sim, o.def, o.x, o.z);
  if (wreck) {
    if (u.def.reclaim) workReclaim(sim, u, wreck); else sim.removeWreck(wreck.id);
    return false;
  }
  site = placeSite(sim, u, o);
  if (!site) return !canPlace(sim, u.owner, o.def, o.x, o.z, true).ok;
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
function reach(sim, u, t, work) {
  approachAnd(sim, u, t, work);
  return u.mv.on && stranded(sim, u);
}

function doRepair(sim, u, o) {
  const t = sim.units.get(o.target);
  if (!t || t === u || !u.def.build || !sim.diplomacy.friend[u.owner][t.owner]) return true;
  o.x = t.x; o.z = t.z;
  if (t.built < 1) return reach(sim, u, t, () => workSite(sim, u, t));
  if (t.hp >= t.maxHp - 0.01) return true;
  return reach(sim, u, t, () => workRepair(sim, u, t));
}

function doReclaim(sim, u, o) {
  if (!u.def.reclaim) return true;
  const own = sim.units.get(o.target), t = sim.wrecks.get(o.target) || (own && own.owner === u.owner && own !== u ? own : null);
  if (!t) return true;
  o.x = t.x; o.z = t.z;
  let done = false;
  const lost = reach(sim, u, t, () => { done = workReclaim(sim, u, t); });
  if (done) reportReclaim(sim, u);
  return done || lost;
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
  if (gap > a.range * 0.96 || (t && !clearShot(sim, u, i, t))) { setGoal(sim, u, o.x, o.z); return stranded(sim, u); }
  clearGoal(u);
  const want = Math.atan2(o.x - u.x, o.z - u.z);
  u.mv.face = want;
  if (t) u.cmd = t.id; else u.cmdGround = o;                  // the gun turns to the mark like for any other shot
  const p = sim.players[u.owner];
  if (u.cooldown[o.ability] > 0 || p.power < a.power) {
    if (u.waitFrom < 0) u.waitFrom = sim.time;
    return sim.time - u.waitFrom > a.cooldown + 3;             // the grid cannot feed it: let the rest of the queue go on
  }
  const off = Math.abs(wrap(want - u.h - u.aim[i].yaw));
  if (off > 0.2) return false;
  p.power -= a.power;
  u.cooldown[o.ability] = p.cheats.breach ? 0 : a.cooldown;
  const from = muzzle(u, i), y = t ? t.y + t.def.height * 0.4 : sim.map.heightAt(o.x, o.z);
  const speed = a.speed, time = Math.hypot(o.x - from.x, o.z - from.z) / speed, v = t ? velocity(t) : { x: 0, z: 0 };
  const shot = launch(sim, u, i, { kind: 'cannon', damage: a.damage, splash: a.splash, range: a.range, speed, spread: 0, targets: 'land' }, { x: o.x + v.x * time, y, z: o.z + v.z * time, target: t ? t.id : 0, forced: !!t });
  shot.ability = o.ability;                                     // lets the view draw it brighter than a normal round
  sim.events[sim.events.length - 1].ability = o.ability;
  u.aim[i].recoil = 1;
  u.wp[i].cool = Math.max(u.wp[i].cool, 0.8);
  return true;
}
