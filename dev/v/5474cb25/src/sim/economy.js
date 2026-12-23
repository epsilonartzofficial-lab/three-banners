// The river economy. Every tick: add up what flows in, add up what everyone wants to spend, give all of them the same share.
import { ADJACENCY } from '../data/units.js';
import { DT, halfSize } from './util.js';
import { rushed } from './cheats.js';

const SHORT = 0.97, PLENTY = 0.995;     // share below which a resource counts as dry, and above which it is fine again
const STALL_AFTER = 2;                  // seconds the change must last before anyone is told
const MIN_CAP_ALLOY = 300, MIN_CAP_POWER = 1500;     // what a player without any storage can still hold

export function initEconomy(sim) {
  sim.jobs = [];
  for (const p of sim.players) {
    p.reclaimedNow = 0;       // alloy picked up from wrecks last tick, counted as income in this one
    p.stall = { alloy: { on: false, since: -1 }, power: { on: false, since: -1 } };
  }
}

/** Structures that touch help each other. Recomputed whenever the set of finished structures changes. */
export function refreshAdjacency(sim) {
  sim.adjacencyDirty = false;
  const built = sim.list.filter(u => !u.dead && u.built >= 1 && u.def.footprint && u.def.domain === 'structure');
  for (const u of built) {
    const sum = { buildPowerCost: 0, upkeep: 0, extract: 0, powerGen: 0 }, cap = { ...sum };
    for (const v of built) {
      const gives = v !== u && v.owner === u.owner && v.def.adj ? ADJACENCY[v.def.role] : null;
      if (!gives || !touching(u, v)) continue;
      for (const key in sum) if (gives[key]) { sum[key] += gives[key]; cap[key] = Math.max(cap[key], gives.max); }
    }
    for (const key in sum) u.bonus[key] = Math.min(sum[key], cap[key]);
  }
}

/** Footprints share an edge. Corners do not count. */
export function touching(u, v) {
  const reach = halfSize(u.def) + halfSize(v.def), dx = Math.abs(u.x - v.x), dz = Math.abs(u.z - v.z);
  return (Math.abs(dx - reach) < 0.1 && dz < reach - 0.1) || (Math.abs(dz - reach) < 0.1 && dx < reach - 0.1);
}

/** What one job costs per second at full speed. */
export function jobRates(job) {
  const rate = job.power / Math.max(0.1, job.time);
  return { alloy: job.alloy * rate, power: job.energy * rate };
}

export function updateEconomy(sim) {
  if (sim.adjacencyDirty) refreshAdjacency(sim);
  const { players } = sim;
  for (const p of players) {
    p.inPower = p.grant?.power || 0; p.wantAlloy = 0; p.wantPower = 0; p.drills = 0; p.flat = p.grant?.alloy || 0; p.upkeep = 0;      // grant: { alloy, power } a second that the mission has given for good
    p.storeAlloy = 0; p.storePower = 0;
  }
  for (const u of sim.list) {
    if (u.dead || u.built < 1) continue;
    const p = players[u.owner], econ = u.def.econ;
    p.storeAlloy += econ.storeAlloy; p.storePower += econ.storePower;
    if (u.paused && (u.def.domain === 'structure' || u.def.upkeep)) { u.eff = 0; continue; }
    p.inPower += econ.power * (1 + u.bonus.powerGen);
    // a drill is only as good as its power supply; the marshal's own reactor always runs
    if (u.def.upkeep) { p.drills += econ.alloy * (1 + u.bonus.extract) * (sim.map.seams[u.seam]?.rich ?? 1); p.upkeep += u.def.upkeep * (1 - u.bonus.upkeep); }
    else p.flat += econ.alloy;
  }
  for (const job of sim.jobs) {
    if (rushed(sim, job)) continue;           // takes what is there and waits for nothing
    const p = players[job.owner], r = jobRates(job);
    p.wantAlloy += r.alloy; p.wantPower += r.power;
  }
  for (const p of players) {
    p.capAlloy = Math.max(MIN_CAP_ALLOY, p.storeAlloy); p.capPower = Math.max(MIN_CAP_POWER, p.storePower);
    p.wantPower += p.upkeep;
    p.effPower = p.cheats.power ? 1 : share(p.power, p.inPower, p.wantPower);
    const mined = (p.flat + p.drills * p.effPower) * p.incomeMul;
    p.inAlloy = mined + p.reclaimedNow / DT;
    p.effAlloy = p.cheats.alloy ? 1 : share(p.alloy, p.inAlloy, p.wantAlloy);
    p.stats.alloy += p.inAlloy * DT;
    p.reclaimedNow = 0;
    p.work = Math.min(p.effAlloy, p.effPower);
    p.spentAlloy = 0; p.spentPower = p.upkeep * p.effPower * DT;
    watchStall(sim, p, 'alloy', p.effAlloy);
    watchStall(sim, p, 'power', p.effPower);
  }
  for (const u of sim.list) if (!u.dead && u.built >= 1 && u.def.upkeep && !u.paused) u.eff = players[u.owner].effPower;
}

/** One share for everybody: what is in store plus what arrives this tick, against what is asked for this tick. */
function share(stored, income, want) {
  return want > 0 ? Math.min(1, (Math.max(0, stored) + income * DT) / (want * DT)) : 1;
}

/** Closes the books after the jobs have been worked on. */
export function settleEconomy(sim) {
  for (const p of sim.players) {
    p.useAlloy = p.spentAlloy / DT; p.usePower = p.spentPower / DT;
    p.alloy = settle(p.alloy, p.inAlloy * DT, p.spentAlloy, p.capAlloy);
    p.power = settle(p.power, p.inPower * DT, p.spentPower, p.capPower);
    if (p.cheats.alloy) p.alloy = Math.max(p.alloy, p.capAlloy);
    if (p.cheats.power) p.power = Math.max(p.power, p.capPower);
  }
}

// Income above the cap is lost, but a gift that overfills the store may stay there until it is spent.
function settle(stored, income, spent, cap) {
  const next = stored + income - spent;
  return Math.max(0, next > cap ? Math.min(next, Math.max(cap, stored)) : next);
}

function watchStall(sim, p, res, eff) {
  const s = p.stall[res], flips = s.on ? eff >= PLENTY : eff < SHORT;
  if (!flips) { s.since = -1; return; }
  if (s.since < 0) s.since = sim.time;
  if (sim.time - s.since < STALL_AFTER) return;
  s.on = !s.on; s.since = -1;
  sim.emit({ t: 'stall', owner: p.index, res, on: s.on });
}
