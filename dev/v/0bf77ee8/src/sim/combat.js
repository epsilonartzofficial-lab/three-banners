// Guns: who to shoot, turning towards them, leading them, and pulling the trigger. Also regeneration, domes and Forsworn tricks.
import { DEFS, dps } from '../data/units.js';
import { CELL } from './map.js';
import { DT, TAU, wrap, clamp, approach, edgeDist, isAir, hasTag } from './util.js';
import { joinOrder } from './flags.js';
import { muzzle, launch, lobPitch, splash, domeOnPath, hitDome, dropDome } from './projectiles.js';
import { real, lead, loft } from './shots.js';

const LOOK_EVERY = 5;              // ticks between searches for a better target, spread over units
const AIM_OK = 0.09;               // a turret may fire this close to its mark (radians)
const HULL_OK = 0.16;              // a gun fixed to the body may be a little further off
const BEAM_ARC = 0.55;             // a beam burns while sweeping in from this far off its target
export const WILD = 3;             // extra spread when firing at a radar mark, or at a place nobody sees
// what the target search needs to know about a unit type, worked out once
const appraise = d => ({
  power: 30 + Math.min(20, dps(d) / 10),
  air: d.weapons.some(w => w.targets === 'both' || w.targets === 'air'),
  ground: d.weapons.some(w => w.targets !== 'air'),
  command: hasTag(d, 'command'),
});
const THREAT = new Map(Object.values(DEFS).map(d => [d, appraise(d)]));
/** The guns of a type were changed (tuning.js). */
export const reappraise = d => { THREAT.set(d, appraise(d)); };
const threatOf = def => THREAT.get(def) || THREAT.get(DEFS[def.id]);

export const canHit = (w, t) => w.targets === 'both' || (w.targets === 'air') === isAir(t);
const isLobbed = w => w.arc === 'high';
export const inReach = (u, w, t, slack = 0) => edgeDist(u.x, u.z, t) <= w.range + slack && (!w.minRange || Math.hypot(t.x - u.x, t.z - u.z) >= w.minRange);

/** The weapon that decides how a unit fights this target: its first one that can hurt it. -1 if none can. */
export function mainWeapon(u, t) {
  const list = u.def.weapons;
  for (let i = 0; i < list.length; i++) if (list[i].kind !== 'stomp' && canHit(list[i], t)) return i;
  return -1;
}

/** A few looks at the ground between gun and target. Lobbed rounds and anything airborne do not care. */
export function clearShot(sim, u, i, t) {
  const w = u.def.weapons[i];
  if (isLobbed(w) || isAir(u) || isAir(t)) return true;
  const y0 = u.y + u.def.height * 0.72, y1 = t.y + t.def.height * 0.6, dx = t.x - u.x, dz = t.z - u.z, n = Math.min(12, Math.ceil(Math.hypot(dx, dz) / 5));
  for (let k = 1; k < n; k++) {
    const f = k / n;
    if (sim.map.heightAt(u.x + dx * f, u.z + dz * f) > y0 + (y1 - y0) * f + 0.2) return false;
  }
  return true;
}

/** May this unit's guns pick t by themselves? */
export const mayEngage = (sim, u, t) => sim.diplomacy.mayTarget(u.owner, t) && sim.intel.contact(u.owner, t) >= 1 && !(t.spare && spared(sim, u, t));
/** Our own builders are making it ours, see capture.js: nobody shoots at it now unless he is told to. */
const spared = (sim, u, t) => t.spare.by === u.owner && t.spare.until > sim.time;

/** May it open fire unasked? On 'return' only just after having been hit. 'stand' shoots like 'fire', but does not walk for it, see orders.js. */
export const onAlert = (sim, u) => u.stance === 'fire' || u.stance === 'stand' || (u.stance === 'return' && sim.time - u.lastHit < 6);

/** How much weapon w of u would like to shoot t. Higher is better. */
function appeal(u, w, t, gap, current, contact) {
  const threat = threatOf(t.def);
  const armed = t.def.weapons.length > 0, structure = t.def.domain === 'structure';
  let s = 40 * (1 - gap / Math.max(1, w.range));
  if (armed) s += t.built >= 1 && (isAir(u) ? threat.air : threat.ground) ? threat.power : 8;
  else if (structure) s -= 15;
  if (t.built < 1) s -= 20;
  if (t.def.shield) s += 10;
  if (threat.command) s += 8;
  if (isLobbed(w)) s += structure ? 18 : -t.def.speed * 0.8;
  if (t.id === current) s += 12;
  if (t.target === u.id) s += 8;
  s += 10 * (1 - t.hp / t.maxHp);
  if (contact === 1) s -= 6;
  return s;
}

/** Best thing for weapon i to shoot within `radius` of the unit (its own range by default). */
export function pickTarget(sim, u, i, radius = 0, current = 0) {
  const w = u.def.weapons[i], reach = radius || w.range;
  let best = null, bestS = -Infinity;
  sim.spatial.near(u.x, u.z, reach, t => {
    // cheapest questions first: this runs for every pair of units that are close to each other
    if (t.owner === u.owner || !canHit(w, t)) return;
    const gap = edgeDist(u.x, u.z, t);
    if (gap > reach || (w.minRange && Math.hypot(t.x - u.x, t.z - u.z) < w.minRange)) return;
    if (!sim.diplomacy.mayTarget(u.owner, t) || (t.spare && spared(sim, u, t))) return;
    const contact = sim.intel.contact(u.owner, t);
    if (contact < 1) return;
    const s = appeal(u, w, t, gap, current, contact);
    if (s <= bestS || (gap <= w.range && !clearShot(sim, u, i, t))) return;
    best = t; bestS = s;
  });
  return best;
}

export function updateCombat(sim) {
  sim.domes.length = 0;
  for (const u of sim.list) if (!u.dead && u.shieldUp && u.built >= 1 && u.def.shield) sim.domes.push(u);
  for (const u of sim.inTurn()) {
    if (u.dead || u.built < 1) continue;
    upkeep(sim, u);
    if (u.def.weapons.length && !u.dead) for (let i = 0; i < u.def.weapons.length; i++) updateWeapon(sim, u, i);
  }
}

// ---------------------------------------------------------------- one weapon

function updateWeapon(sim, u, i) {
  const w = sim.dodge ? real(u.def.weapons[i]) : u.def.weapons[i], st = u.wp[i], a = u.aim[i];
  if (a.recoil > 0) a.recoil = Math.max(0, a.recoil - 0.34);
  if (st.cool > 0) st.cool -= DT;
  if (w.kind === 'bomb') { if (i === 0) u.target = u.strike?.id || 0; return; }     // released by the flight code
  if (w.kind === 'stomp') { stomp(sim, u, i, w, st, a); return; }

  // a point on the ground, on orders
  if (u.cmdGround && w.targets !== 'air') {
    const g = u.cmdGround, d = Math.hypot(g.x - u.x, g.z - u.z);
    if (d <= w.range && d >= w.minRange) {
      if (i === 0) u.target = 0;
      st.target = 0;
      const blind = g.place && sim.intel.vis[u.owner][sim.map.cellOf(g.x, g.z)] !== 2;      // shelling the spot beside a building is no better than shelling the building
      shootAt(sim, u, i, w, st, a, g.x, sim.map.heightAt(g.x, g.z), g.z, null, false, blind ? WILD : 1);
      return;
    }
  }

  let t = st.target ? sim.units.get(st.target) || null : null, forced = false;
  const order = u.cmd ? sim.units.get(u.cmd) : null;
  const look = (sim.tickNo + u.id * 3 + i) % LOOK_EVERY === 0;
  // on orders a lobbed gun may shell a place it only remembers; every other gun needs sight or radar right now
  if (order && canHit(w, order) && inReach(u, w, order) && sim.intel[isLobbed(w) ? 'level' : 'contact'](u.owner, order) >= 1) {
    if (t !== order || look) st.clear = clearShot(sim, u, i, order);
    if (st.clear) { t = order; forced = true; }
  }
  if (t && !forced && (!canHit(w, t) || !inReach(u, w, t, 1) || !mayEngage(sim, u, t) || u.stance === 'hold')) t = null;
  // look around on schedule, and at once when the last target has just gone
  const lost = !t && st.target !== 0;
  if ((look || lost) && !forced && onAlert(sim, u)) t = pickTarget(sim, u, i, 0, st.target);
  st.target = t ? t.id : 0;
  if (i === 0 || !u.target) u.target = st.target;
  if (!t) {
    st.salvo = 0;
    if (w.kind === 'beam') st.lit = false;
    rest(w, a);
    return;
  }
  let wild = sim.intel.contact(u.owner, t) === 3 ? 1 : WILD;
  if (isLobbed(w)) wild *= 1 + t.speed / 9;                 // a crew guesses where a runner will be; the faster it is, the worse the guess
  shootAt(sim, u, i, w, st, a, t.x, t.y, t.z, t, forced, wild);
}

/** Nothing to shoot: the turret drifts back to straight ahead. */
function rest(w, a) {
  const pitch = w.kind === 'arty' ? 0.55 : 0;               // mortars wait with their barrels up
  a.pitch = approach(a.pitch, pitch, DT);
  a.yaw = w.turret ? approach(a.yaw, 0, w.turretRate * 0.4 * DT) : 0;
}

function shootAt(sim, u, i, w, st, a, tx, ty, tz, t, forced, wild) {
  const from = muzzle(u, i);
  let x = tx, z = tz, y = ty + (t ? t.def.height * (isLobbed(w) ? 0.2 : 0.5) : 0);
  if (t && w.real) ({ x, y, z } = lead(sim, from, t, w.speed));
  else if (t && w.speed && !isLobbed(w) || (t && w.kind === 'arty')) {
    // lead: where will it be when the round gets there? two passes are plenty at these speeds
    const vx = (t.x - t.px) / DT, vy = isAir(t) ? (t.y - t.py) / DT : 0, vz = (t.z - t.pz) / DT;
    let time = Math.hypot(tx - from.x, tz - from.z) / w.speed;
    for (let n = 0; n < 2; n++) { x = tx + vx * time; z = tz + vz * time; time = Math.hypot(x - from.x, z - from.z) / w.speed; }
    y += vy * time;
  }
  const dx = x - u.x, dz = z - u.z, flat = Math.max(0.5, Math.hypot(dx, dz));
  const yaw = wrap(Math.atan2(dx, dz) - u.h);
  const pitch = isLobbed(w) ? (w.kind === 'missile' ? 1.05 : lobPitch(flat, w.speed)) : w.real ? loft(w, flat, y - from.y) : Math.atan2(y - from.y, flat);
  let off;
  if (w.turret) {
    const d = wrap(yaw - a.yaw), step = w.turretRate * DT;
    a.yaw += clamp(d, -step, step);
    off = Math.abs(wrap(yaw - a.yaw));
  } else { a.yaw = clamp(yaw, -HULL_OK, HULL_OK); off = Math.abs(yaw); }
  a.pitch = approach(a.pitch, clamp(pitch, -1.2, 1.45), 3 * DT);

  if (w.kind === 'beam') { burn(sim, u, i, w, st, a, off, flat, t, y, forced); return; }
  if (off > (w.turret ? AIM_OK + 0.6 / flat : HULL_OK) && st.salvo <= 0) return;
  const aim = { x, y, z, target: t ? t.id : 0, forced, wild };
  if (st.salvo > 0) {
    // the rest of a salvo follows at its own pace, sometimes more than one round in a tick
    st.gap -= DT;
    while (st.salvo > 0 && st.gap <= 1e-6) { st.salvo--; st.gap += w.salvoGap; launch(sim, u, i, w, aim); a.recoil = 1; }
  } else if (st.cool <= 0) {
    st.cool += w.reload;
    st.salvo = w.salvo - 1; st.gap = w.salvoGap;
    launch(sim, u, i, w, aim);
    a.recoil = 1;
  }
}

/** Beams sweep in from wherever the emitter points and burn what they cross. Damage is per second. */
function burn(sim, u, i, w, st, a, off, flat, t, aimY, forced) {
  if (off > BEAM_ARC) { st.lit = false; return; }
  const from = muzzle(u, i), yaw = u.h + a.yaw, reach = Math.min(w.range + 6, flat);
  let x = u.x + Math.sin(yaw) * reach, z = u.z + Math.cos(yaw) * reach;
  const onTarget = off < 0.06 + (t ? t.def.radius * 0.7 / flat : 0);
  let y = onTarget ? aimY : sim.map.heightAt(clamp(x, 0, sim.map.size - 1), clamp(z, 0, sim.map.size - 1)) + 0.3;
  if (!st.lit) {
    st.lit = true;
    const l = Math.hypot(x - from.x, y - from.y, z - from.z) || 1;
    sim.emit({ t: 'fire', unit: u.id, weapon: i, kind: 'beam', x: from.x, y: from.y, z: from.z, dx: (x - from.x) / l, dy: (y - from.y) / l, dz: (z - from.z) / l });
  }
  const marked = t && (forced || !sim.diplomacy.war[u.owner][t.owner]) ? t.id : 0;       // not an enemy, but shot at on purpose
  const damage = w.damage * DT, dome = domeOnPath(sim, u.owner, marked, from.x, from.y, from.z, x, y, z);
  let hit = 'ground';
  if (dome) {
    x = from.x + (x - from.x) * dome.at; y = from.y + (y - from.y) * dome.at; z = from.z + (z - from.z) * dome.at;
    hit = 'shield';
    hitDome(sim, dome.unit, damage, u.owner);
  } else {
    if (onTarget && t) { hit = 'unit'; sim.damage(t, damage, u, u.owner); }
    // the burning end hurts whatever stands close to it, more gently
    splash(sim, x, y, z, w.splash || 2, damage * (hit === 'unit' ? 0.5 : 0.8), { attacker: u, owner: u.owner, except: hit === 'unit' ? t : null, hits: 'land', forced: marked });
  }
  a.recoil = 1;
  sim.beams.push({ unit: u.id, weapon: i, kind: 'beam', x0: from.x, y0: from.y, z0: from.z, x1: x, y1: y, z1: z });
  if ((sim.tickNo + u.id) % 3 === 0) sim.emit({ t: 'impact', kind: 'beam', x, y, z, splash: w.splash, hit, owner: u.owner });
}

function stomp(sim, u, i, w, st, a) {
  if (st.cool > 0 || u.stance === 'hold') return;
  let near = false;
  sim.spatial.near(u.x, u.z, w.range, t => { if (!near && !isAir(t) && t.owner !== u.owner && sim.diplomacy.war[u.owner][t.owner] && edgeDist(u.x, u.z, t) <= w.range) near = true; });
  if (!near) return;
  st.cool = w.reload; a.recoil = 1;
  sim.emit({ t: 'fire', unit: u.id, weapon: i, kind: 'stomp', x: u.x, y: u.y, z: u.z, dx: 0, dy: -1, dz: 0 });
  splash(sim, u.x, u.y, u.z, w.splash, w.damage, { attacker: u, owner: u.owner, except: u, hits: 'land' });
  sim.emit({ t: 'impact', kind: 'stomp', x: u.x, y: u.y, z: u.z, splash: w.splash, hit: 'ground', owner: u.owner });
}

// ---------------------------------------------------------------- upkeep of one unit

function upkeep(sim, u) {
  if (u.cooldown.breach > 0) u.cooldown.breach = Math.max(0, u.cooldown.breach - DT);
  if (u.blinkWait > 0) u.blinkWait -= DT;
  const regen = u.def.regen + u.vet * u.maxHp * 0.0015;
  if (regen && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + regen * DT);
  if (u.def.shield) runDome(sim, u);
  if (u.def.special?.type === 'spawner') runSpawner(sim, u);
}

/** Domes regrow on their share of power, sag when the grid is dying, and come back at half strength after a break. */
function runDome(sim, u) {
  const s = u.def.shield, supply = u.paused ? 0 : u.def.upkeep ? sim.players[u.owner].effPower : 1;
  if (!u.shieldUp) {
    u.shieldWait -= DT * supply;
    if (u.shieldWait > 0 || supply < 0.5) return;
    u.shieldUp = true; u.shield = u.maxShield * 0.5;
    sim.emit({ t: 'shieldUp', id: u.id });
    return;
  }
  if (supply < 0.5) {
    if (sim.players[u.owner].cheats.safe) return;
    u.shield -= u.maxShield * 0.06 * (1 - supply * 2) * DT;
    if (u.shield <= 0) dropDome(sim, u);
  } else if (sim.time - u.shieldHitAt > 1.5) u.shield = Math.min(u.maxShield, u.shield + s.regen * supply * DT);
}

function runSpawner(sim, u) {
  const s = u.def.special;
  u.brood = u.brood.filter(id => sim.units.has(id));
  if (u.brood.length >= s.max) { u.spawnWait = Math.max(u.spawnWait, 2); return; }
  u.spawnWait -= DT;
  if (u.spawnWait > 0) return;
  u.spawnWait = s.every;
  const def = DEFS[s.def], a = sim.rng() * TAU, d = u.def.radius * 1.5 + (def?.radius || 1) + 1;
  if (!def) return;
  const child = sim.spawn(s.def, u.owner, u.x + Math.sin(a) * d, u.z + Math.cos(a) * d, a);
  u.brood.push(child.id);
  sim.emit({ t: 'producedUnit', id: child.id, by: u.id });
  if (u.rally?.on) child.orders = [joinOrder(u.rally)];
  else if (u.rally) sim.issue({ type: 'attackMove', owner: u.owner, units: [child.id], x: u.rally.x, z: u.rally.z });
}

/** Steps out of the air next to a target. Returns true if it jumped. */
export function blink(sim, u, target) {
  const s = u.def.special, d = Math.hypot(target.x - u.x, target.z - u.z);
  if (u.blinkWait > 0 || d > s.range + target.def.radius) return false;
  const keep = target.def.radius + u.def.radius + 4, base = Math.atan2(u.x - target.x, u.z - target.z);
  for (let n = 0; n < 12; n++) {
    const a = base + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * (Math.PI / 6), x = target.x + Math.sin(a) * keep, z = target.z + Math.cos(a) * keep;
    if (x < CELL * 2 || z < CELL * 2 || x >= sim.map.size - CELL * 2 || z >= sim.map.size - CELL * 2) continue;
    if (sim.nav.isBlocked(x, z) || Math.hypot(x - u.x, z - u.z) > s.range) continue;
    let free = true;
    sim.spatial.near(x, z, u.def.radius, v => { if (v !== u && !isAir(v) && Math.hypot(v.x - x, v.z - z) < v.def.radius + u.def.radius) free = false; });
    if (!free) continue;
    sim.emit({ t: 'blink', id: u.id, x0: u.x, z0: u.z, x1: x, z1: z });
    u.x = u.px = x; u.z = u.pz = z; u.y = u.py = sim.map.heightAt(x, z);
    u.h = u.ph = Math.atan2(target.x - x, target.z - z);
    u.speed = 0; u.blinkWait = s.cooldown; u.mv.next = 0; u.mv.best = Infinity;
    return true;
  }
  return false;
}
