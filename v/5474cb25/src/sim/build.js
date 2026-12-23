// Everything builders and factories do: placing sites, sharing work, production lines, upgrades, repair and reclaim.
// The orders phase only files jobs. updateEconomy decides the share, then runJobs turns power into progress.
import { DEFS, RUINS, buildList } from '../data/units.js';
import { RULES } from '../data/rules.js';
import { CELL } from './map.js';
import { DT, edgeDist, isNum, clamp, halfSize } from './util.js';
import { formationSpot } from './formation.js';
import { joinOrder, goesToArmy } from './flags.js';
import { setGoal } from './movement.js';
import { rushed, rush, armOf } from './cheats.js';
import { spokenFor } from './plans.js';

const SITE_HP = 0.05;             // health share a site starts with
const DECAY = 0.01;               // share of the whole lost per second once a site rots
const MAX_SLOPE = 46;             // steepest cell (map.slope units) a structure may stand on
const MAX_STEP = 4.2;             // and the most the ground may rise across it

/** Cells a def covers while it is being built. Mobile giants are assembled on a pad of their own size. */
export const padCells = def => def.footprint || Math.max(2, Math.ceil(def.radius * 2 / CELL / 2) * 2);
export const canBuild = (sim, u, defId) => buildList(u.def, sim.players[u.owner].unlocked).includes(defId);

// ---------------------------------------------------------------- placement

/**
 * Where would this def go if ordered at x,z, and may it? Snaps to the grid and to seams.
 * Structures the player has never seen do not count unless `strict`, so the ghost gives nothing away.
 * `except`: the id of a structure that would be gone by then, for a site that moves over a little.
 */
export function canPlace(sim, owner, defId, x, z, strict = false, except = 0) {
  const def = DEFS[defId];
  if (!def || !isNum(x) || !isNum(z)) return { ok: false, reason: 'Nothing to place', x: 0, z: 0 };
  const no = reason => ({ ok: false, reason, x, z });
  let seam = -1;
  x = Math.round(x / CELL) * CELL; z = Math.round(z / CELL) * CELL;
  if (def.onSeam) {
    seam = seamNear(sim, x, z);
    if (seam < 0) return no('Drills need an alloy seam');
    x = sim.map.seams[seam].x; z = sim.map.seams[seam].z;
    const holder = sim.units.get(sim.seamUnit[seam]);
    if (holder && holder.id !== except && (strict || known(sim, owner, holder))) return no('This seam already has a drill');
  }
  const size = padCells(def), half = size * CELL / 2, MAP_SIZE = sim.map.size;
  if (x - half < CELL * 2 || z - half < CELL * 2 || x + half > MAP_SIZE - CELL * 2 || z + half > MAP_SIZE - CELL * 2) return no(`Too close to the edge of the ${sim.setup.skirmish ? 'map' : 'basin'}`);
  let lo = Infinity, hi = -Infinity;
  for (const k of sim.nav.footprintCells(x, z, size)) {
    if (sim.map.water[k]) return no('The brine is too deep here');
    if (!sim.map.pass[k] || sim.map.slope[k] > MAX_SLOPE) return no('The ground is too steep');
    const other = sim.units.get(sim.nav.occ[k]);
    if (other && other.id !== except && (strict || known(sim, owner, other))) return no('Something is already standing here');
    const h = sim.map.heightAt(sim.map.cellX(k), sim.map.cellZ(k));
    lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  if (hi - lo > MAX_STEP) return no('The ground is not level enough');
  if (!def.onSeam) {
    for (const s of sim.map.seams) if (Math.abs(s.x - x) < half + 4 && Math.abs(s.z - z) < half + 4) return no('Keep the seam clear for a drill');
  }
  return { ok: true, reason: '', x, z };
}

const known = (sim, owner, u) => u.owner === owner || sim.intel.level(owner, u) >= 2;

export function seamNear(sim, x, z, reach = 10) {
  let best = -1, bestD = reach;
  for (const s of sim.map.seams) {
    const d = Math.hypot(s.x - x, s.z - z);
    if (d <= bestD) { bestD = d; best = s.id; }
  }
  return best;
}

// ---------------------------------------------------------------- jobs

const job = (sim, u, kind, target, power, alloy, energy, time) =>
  sim.jobs.push({ unit: u, owner: u.owner, kind, target, power: power * RULES.build, alloy, energy, time });

/** Points the builder's beam at something and shows how fast it is really working. */
function workOn(sim, u, state, x, y, z, id, eff) {
  u.state = state;
  u.work = { x, y, z, id };
  u.eff = eff;
}

export const inBuildRange = (sim, u, target) => edgeDist(u.x, u.z, target) <= armOf(sim, u);

/** One builder adds its power to a construction site. */
export function workSite(sim, u, site, state = 'build') {
  const c = site.def.cost;
  job(sim, u, 'build', site, u.def.build.power, c.alloy, c.power, c.time);
  workOn(sim, u, state, site.x, site.y + site.def.height * clamp(site.built, 0.15, 0.85), site.z, site.id, sim.players[u.owner].work);
}

export function workRepair(sim, u, target) {
  const d = target.def, perWork = clamp(d.hp / d.cost.time, 4, 14);
  // expressed as a job of `maxHp` hit points; free units (the marshal) are priced by their size.
  // What was taken off to be melted down has to be bought again in full
  const price = target.scrapped > 0 ? 1 : RULES.repair, alloy = (d.cost.alloy || d.hp * 0.12) * price, energy = (d.cost.power || d.hp * 0.9) * price;
  job(sim, u, 'repair', target, u.def.build.power, alloy, energy, target.maxHp / perWork);
  workOn(sim, u, 'repair', target.x, target.y + d.height * 0.5, target.z, target.id, sim.players[u.owner].work);
}

/** Reclaim costs nothing, so it is done on the spot. Returns true when nothing is left. */
export function workReclaim(sim, u, target) {
  const p = sim.players[u.owner], amount = u.def.reclaim * DT;
  if (target.def) {
    // our own machine: health and alloy come off together
    const worth = Math.max(20, target.def.cost.alloy), share = Math.min(amount / worth, target.hp / target.maxHp);
    const got = target.def.cost.alloy * Math.min(share, 1 - target.scrapped) * target.built;
    target.hp -= share * target.maxHp; target.scrapped = Math.min(1, target.scrapped + share);
    p.reclaimedNow += got; p.stats.reclaimed += got; u.picked += got;
    workOn(sim, u, 'reclaim', target.x, target.y + target.def.height * 0.4, target.z, target.id, 1);
    if (target.hp > 0.5) return false;
    sim.remove(target);
    return true;
  }
  const got = Math.min(amount, target.alloy);
  target.alloy -= got;
  p.reclaimedNow += got; p.stats.reclaimed += got; u.picked += got;
  workOn(sim, u, 'reclaim', target.x, target.y + 1, target.z, target.id, 1);
  if (target.alloy > 0.01) return false;
  sim.removeWreck(target.id);
  return true;
}

/** Tells the owner how much a builder brought home, once per wreck or when it stops. */
export function reportReclaim(sim, u) {
  if (u.picked >= 0.5) sim.emit({ t: 'reclaimed', owner: u.owner, alloy: Math.round(u.picked) });
  u.picked = 0;
}

/** Puts down the frame of a new structure. Returns the site or null if the ground will not take it. */
export function placeSite(sim, u, order) {
  const spot = canPlace(sim, u.owner, order.def, order.x, order.z, true);
  if (!spot.ok) return null;
  const ruin = order.ruins ? ruinAt(sim, order.def, spot.x, spot.z) : null, site = sim.spawn(order.def, u.owner, spot.x, spot.z, order.rot || 0, { built: 0 });
  if (ruin) {
    // what still stands is built upon, not melted down first
    site.gift = ruinShare(order.def, ruin); site.built = site.gift; site.hp = site.maxHp * (SITE_HP + site.gift * (1 - SITE_HP)); site.ruin = ruin;
    sim.removeWreck(ruin.id);
  }
  sim.emit({ t: 'placed', id: site.id });
  return site;
}

/** Wrecks lying where a structure should go. */
export function wrecksUnder(sim, defId, x, z) {
  const half = padCells(DEFS[defId]) * CELL / 2 + 1, out = [];
  for (const w of sim.wrecks.values()) if (Math.abs(w.x - x) < half && Math.abs(w.z - z) < half) out.push(w);
  return out;
}

/** The ruins of the same building at exactly this place, or null. What it was upgraded to counts as well: nobody can build that from the ground. */
export function ruinAt(sim, defId, x, z, reach = 1) {
  let best = null, near = reach;
  for (const w of sim.wrecks.values()) {
    if (!w.structure || (w.defId !== defId && w.defId !== DEFS[defId].upgradeTo)) continue;
    const d = Math.max(Math.abs(w.x - x), Math.abs(w.z - z)); if (d < near) { near = d; best = w; }
  }
  return best;
}
/** The share of the building that stands at once. What has been carried off, or was never finished, is missing. */
export const ruinShare = (defId, w) => (RUINS[DEFS[defId].role] || 0) * clamp(w.alloy / Math.max(1, w.maxAlloy), 0, 1);

/** Turns this tick's shares into progress. Costs are paid strictly in step with the work done. */
export function runJobs(sim) {
  for (const j of sim.jobs) {
    const p = sim.players[j.owner], t = j.target;
    if (t.dead) continue;
    const fast = rushed(sim, j);
    let part = fast ? rush(DT) : j.power * DT * p.work / Math.max(0.1, j.time);
    if (part <= 0) { t.touched = sim.time; continue; }
    if (j.kind === 'build') part = Math.min(part, 1 - t.built);
    else if (j.kind === 'repair') part = Math.min(part, 1 - t.hp / t.maxHp);
    else if (j.kind === 'upgrade') part = t.upgrading === null ? 0 : Math.min(part, 1 - t.upgrading);
    else if (j.kind === 'produce') part = t.producing ? Math.min(part, 1 - t.producing.progress) : 0;
    if (part <= 0) continue;
    if (fast) {                                  // paid as far as the store reaches
      p.spentAlloy += Math.min(j.alloy * part, Math.max(0, p.alloy + p.inAlloy * DT - p.spentAlloy));
      p.spentPower += Math.min(j.energy * part, Math.max(0, p.power + p.inPower * DT - p.spentPower));
    } else { p.spentAlloy += j.alloy * part; p.spentPower += j.energy * part; }
    t.touched = sim.time;
    if (j.kind === 'build') {
      t.built += part;
      t.hp = Math.min(t.maxHp, t.hp + part * t.maxHp * (1 - SITE_HP));
      if (t.built > 1 - 1e-6) sim.finish(t, j.unit);
    } else if (j.kind === 'repair') { t.hp = Math.min(t.maxHp, t.hp + part * t.maxHp); t.scrapped = Math.max(0, t.scrapped - part); }
    else if (j.kind === 'upgrade') t.upgrading += part;
    else t.producing.progress += part;
  }
  sim.jobs.length = 0;
}

/** Sites nobody has worked on for a minute crumble. */
export function decaySite(sim, site) {
  if (sim.players[site.owner].cheats.safe) site.touched = sim.time;
  if (sim.time - site.touched <= RULES.rot) return;
  if (spokenFor(sim, site)) { site.touched = sim.time; return; }
  site.built -= DECAY * DT;
  site.hp = Math.min(site.hp, site.maxHp * Math.max(0.01, site.built));
  if (site.built <= 0) sim.remove(site);
}

// ---------------------------------------------------------------- factories and upgrades

/** Files the structure's own work for this tick: an upgrade if one is running, else the head of the queue. */
export function runStructure(sim, u) {
  u.state = 'idle';
  if (!u.def.upkeep) u.eff = 1;
  if (u.first && rollOut(sim, u, DEFS[u.first], true)) u.first = null;
  if (u.upgrading !== null) {
    if (u.upgrading >= 1 - 1e-6) { finishUpgrade(sim, u); return; }
    if (!u.paused) workUpgrade(sim, u, u);
    u.state = 'upgrade';
    return;
  }
  if (!u.def.factory) return;
  startNext(u);
  if (!u.producing) return;
  u.state = 'produce';
  if (u.producing.progress >= 1 - 1e-6) { deliver(sim, u); return; }
  if (!u.paused) workProduction(sim, u, u);
}

function startNext(u) {
  while (u.queue.length && !(u.queue[0].count > 0 && DEFS[u.queue[0].def])) u.queue.shift();
  const next = u.queue[0]?.def || null;
  if (!next) u.producing = null;
  else if (!u.producing || u.producing.def !== next) u.producing = { def: next, progress: 0 };
}

export function workProduction(sim, worker, factory) {
  if (!factory.producing || factory.paused || factory.producing.progress >= 1) return false;
  const c = DEFS[factory.producing.def].cost;
  job(sim, worker, 'produce', factory, worker.def.build.power, c.alloy, c.power * (1 - factory.bonus.buildPowerCost), c.time);
  worker.eff = sim.players[factory.owner].work;
  return true;
}

export function workUpgrade(sim, worker, target) {
  if (target.upgrading === null || target.paused) return false;
  const c = DEFS[target.def.upgradeTo].cost;
  job(sim, worker, 'upgrade', target, worker.def.build?.power || 9, c.alloy, c.power * (1 - target.bonus.buildPowerCost), c.time);
  worker.eff = sim.players[target.owner].work;
  return true;
}

/** Out of the door and on to the rally flag. Nothing if the yard is jammed: then it waits inside. */
function rollOut(sim, f, def, first = false) {
  const out = exitSpot(sim, f, def);
  if (!out) return null;
  const u = sim.spawn(def.id, f.owner, out.x, out.z, Math.atan2(out.x - f.x, out.z - f.z), { built: 1, landed: true });
  sim.players[f.owner].stats.built++;
  u.stance = f.stance;
  sim.emit({ t: 'producedUnit', id: u.id, by: f.id, ...(first && { first }) });
  sendToRally(sim, f, u);
  return u;
}

function deliver(sim, f) {
  if (!rollOut(sim, f, DEFS[f.producing.def])) return;
  const head = f.queue[0];
  head.count--;
  if (f.repeat) {
    const last = f.queue[f.queue.length - 1];
    if (last.def === head.def && (last !== head || head.count > 0)) last.count++;
    else f.queue.push({ def: head.def, count: 1 });
  }
  if (head.count <= 0) f.queue.shift();
  f.producing = null;
  startNext(f);
}

/** The nearest free place to the front door, big enough, empty, and with a way out. */
export function exitSpot(sim, f, def) {
  const nav = sim.nav, MAP_SIZE = sim.map.size, reach = halfSize(f.def) + def.radius + 1, air = def.domain === 'air';
  for (let ring = 0; ring < 7; ring++) {
    for (let step = 0; step < 12; step++) {
      const a = f.h + (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 6), d = reach + ring * (def.radius + 2.5);
      // walk around the square, not a circle, so the corners of the building are respected
      const sx = Math.sin(a), sz = Math.cos(a), square = 1 / Math.max(Math.abs(sx), Math.abs(sz));
      const x = f.x + sx * d * square, z = f.z + sz * d * square;
      if (x < 8 || z < 8 || x > MAP_SIZE - 8 || z > MAP_SIZE - 8) continue;
      const k = nav.cellOf(x, z);
      if (!air && nav.isTrap(k)) continue;
      if (!crowded(sim, x, z, def.radius, air)) return { x, z };
    }
  }
  return null;
}

function crowded(sim, x, z, radius, air) {
  let hit = false;
  sim.spatial.near(x, z, radius, v => {
    if (hit || v.def.domain === 'structure' || (v.def.domain === 'air') !== air || (air && v.alt > 6)) return;
    if (Math.hypot(v.x - x, v.z - z) < (radius + v.def.radius) * 0.95) hit = true;
  });
  return hit;
}

function sendToRally(sim, f, u) {
  const fx = Math.sin(f.h), fz = Math.cos(f.h), out = halfSize(f.def) + 14;
  // a flag on an army is not for builders: they stay at the door
  const army = f.rally?.on, flag = army ? null : f.rally, aim = flag || { x: f.x + fx * out, z: f.z + fz * out };
  if (army && goesToArmy(u)) { u.orders = [joinOrder(f.rally)]; return; }
  const spot = u.def.domain === 'air' ? aim : formationSpot(sim, u, aim.x, aim.z);
  // the number of the flag goes with it: whoever moves the flag moves everybody who has not reached it yet
  u.orders = [{ type: 'move', x: spot.x, z: spot.z, target: 0, def: null, rot: 0, ...(flag && { way: flag.way, gx: aim.x, gz: aim.z }) }];
  setGoal(sim, u, spot.x, spot.z);
}

/** Swaps the def on the spot. Same id, same queue and rally, same share of health. */
function finishUpgrade(sim, u) {
  const next = DEFS[u.def.upgradeTo], share = u.hp / u.maxHp;
  sim.setDef(u, next);
  u.hp = u.maxHp * share;
  u.upgrading = null;
  u.state = 'idle';
  sim.players[u.owner].stats.built++;
  sim.adjacencyDirty = true;
  sim.emit({ t: 'upgraded', id: u.id });
  if (sim.tier2 && FIRST[next.role]) u.first = `${next.faction}_${FIRST[next.role]}`;
}
/** Where tier 2 is a step of its own (tier2.js) a works opens with its first big machine, for everybody alike. */
const FIRST = { landfac2: 'heavy', airfac2: 'gunship' };
