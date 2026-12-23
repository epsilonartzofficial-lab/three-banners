// Builders on a working round: a patrol whose orders carry `tend`. Beside the way they look for something to do, see it through
// and go on with the round where they left it. First what is hurt, then what stands unfinished, then wrecks.
//
//   u.chore = { id, kind: 'mend' | 'raise' | 'salvage', at, walk, lean } | null      what it is busy with; at: within reach of it already
import { DT, edgeDist, clamp } from './util.js';
import { clearGoal } from './movement.js';
import { inBuildRange, workSite, workRepair, workReclaim } from './build.js';
import { armOf } from './cheats.js';
import { approachAnd, threatNear, HOLD_BACK } from './orders.js';

const LOOK_EVERY = 5;            // ticks between two looks around, spread over the builders
const BESIDE = 30;               // how far off a builder looks for work, and how far off its round it goes for it
const SLACK = 8;                 // what it has begun may move this much further before it is left
const HURT = 0.985;              // a scratch is not worth stopping for. What was begun is mended to the end
const FULL = 0.9, ROOM = 0.85;   // wrecks are left alone above FULL of the alloy store, and looked at again below ROOM
const HANDS = 2, SHARE = 60, MOST = 6;      // hands on a small job; every so much work is worth one more on a large one, up to so many
const TRIES = 5;                 // of the nearest jobs of a kind, how many are looked at closely
const WALK = 14, DETOUR = 90;    // seconds on the way to one job, and metres of road to it, before it counts as out of reach
const SULK = 30, SCARE = 10;     // seconds a thing is left alone that could not be reached, or that has an enemy beside it
const WAIT = 10, REST = 8;       // seconds a builder waits at a job for alloy and power, and then leaves such work alone
const SPARE = { alloy: 30, power: 200 }, DREGS = 0.3;       // work that costs something stops at this share of the reserve, before the store is dry, and goes on once the reserve is back

/** One tick on the round. True while there is work, or somebody mending this builder; false: walk on. stay: only go on with what is already under its hands. */
export function tend(sim, u, stay = false) {
  const c = u.chore;
  if (stay && !c?.at) return false;
  if (c) {
    if (carryOn(sim, u, c)) return true;
    if (u.chore === c) u.chore = null;
    clearGoal(u);
  }
  if (stay) return false;
  if (sim.time < u.still) { clearGoal(u); u.state = 'idle'; return true; }            // a colleague is on the way with a welder
  if (!c && (sim.tickNo + u.id) % LOOK_EVERY) return false;
  u.chore = look(sim, u);
  return !!u.chore && carryOn(sim, u, u.chore);
}

/** Too little in store to mend and build? They stop before it is dry: else their own work would raise the alarm of a shortage, stop, and raise it again a few seconds later. */
const short = (p, share = 1) => p.stall.alloy.on || p.stall.power.on || p.alloy < SPARE.alloy * share || p.power < SPARE.power * share;
const subject = (sim, c) => (c.kind === 'salvage' ? sim.wrecks : sim.units).get(c.id);
const hurt = t => t.built >= 1 && !t.scrapped;
/** The points of the round, as this builder walks them. */
const legsOf = u => u.orders.filter(o => o.type === 'patrol');

/** How far a place is from the round. */
function offRound(legs, x, z) {
  let least = Infinity; const n = legs.length;
  for (let i = 0; i < n; i++) {
    const a = legs[i], b = legs[(i + 1) % n], dx = b.x - a.x, dz = b.z - a.z, f = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    least = Math.min(least, Math.hypot(a.x + dx * f - x, a.z + dz * f - z));
  }
  return least;
}

function shun(sim, u, id, seconds) {
  if (!u.shun) u.shun = new Map();
  if (u.shun.size > 24) for (const [k, until] of u.shun) if (until <= sim.time) u.shun.delete(k);
  u.shun.set(id, sim.time + seconds);
}

/** The work in hand. False when it is done, or no longer wants doing. */
function carryOn(sim, u, c) {
  const t = subject(sim, c), p = sim.players[u.owner];
  if (!t || t.dead) return false;
  if (c.kind === 'mend' ? !hurt(t) || t.hp >= t.maxHp - 0.01 || !sim.diplomacy.friend[u.owner][t.owner] : c.kind === 'raise' ? t.built >= 1 || t.scrapped > 0 : p.alloy > p.capAlloy * FULL) return false;
  const near = c.at = t.def ? inBuildRange(sim, u, t) : Math.hypot(t.x - u.x, t.z - u.z) <= armOf(sim, u);
  if (!near) {
    c.walk += DT;
    if (c.walk > WALK || u.mv.failed || (u.mv.on && !u.mv.dirty && u.mv.rem > DETOUR)) { shun(sim, u, c.id, SULK); return false; }
    if ((sim.tickNo + u.id) % LOOK_EVERY === 0) {
      if (offRound(legsOf(u), t.x, t.z) > BESIDE + SLACK) { shun(sim, u, c.id, SCARE); return false; }
      if (threatNear(sim, u, HOLD_BACK, t)) { shun(sim, u, c.id, SCARE); return false; }
    }
  } else c.walk = 0;
  if (c.kind === 'mend' && t.orders[0]?.tend) t.still = sim.time + 0.3;            // stand still, this will not take long
  let work = c.kind === 'mend' ? () => workRepair(sim, u, t) : c.kind === 'raise' ? () => workSite(sim, u, t) : () => workReclaim(sim, u, t);
  if (c.kind !== 'salvage' && short(p, c.lean ? 1 : DREGS)) {
    // nothing to work with: a wreck beside the way is the cure, else it waits a little before it goes on
    c.lean += DT;
    const wreck = (sim.tickNo + u.id) % LOOK_EVERY === 0 && wreckNear(sim, u, legsOf(u));
    if (wreck) { u.chore = wreck; clearGoal(u); return true; }
    if (c.lean > WAIT) { u.rest = sim.time + REST; return false; }
    work = () => { u.state = 'idle'; };
  } else c.lean = 0;
  approachAnd(sim, u, t, work);
  return true;
}

// ---------------------------------------------------------------- looking around

const chore = (t, kind) => ({ id: t.id, kind, at: false, walk: 0, lean: 0 });

function look(sim, u) {
  const legs = legsOf(u);
  if (sim.time >= u.rest && !short(sim.players[u.owner], DREGS)) {
    const mend = [], raise = [], friend = sim.diplomacy.friend[u.owner];
    sim.spatial.near(u.x, u.z, BESIDE, t => {
      if (t === u) return;
      const list = t.built < 1 ? (t.owner === u.owner && !t.scrapped ? raise : null) : t.hp < t.maxHp * HURT && friend[t.owner] && hurt(t) ? mend : null;
      if (!list) return;
      // whoever drives off cannot be caught. Another builder on its round stops for it
      if (t.speed > u.def.speed * 0.5 && !t.orders[0]?.tend) return;
      const d = edgeDist(u.x, u.z, t);
      if (d <= BESIDE) list.push({ t, d });
    });
    const t = best(sim, u, legs, mend); if (t) return chore(t, 'mend');
    const site = best(sim, u, legs, raise); if (site) return chore(site, 'raise');
  }
  return wreckNear(sim, u, legs);
}

function wreckNear(sim, u, legs) {
  const p = sim.players[u.owner], list = [];
  if (!u.def.reclaim || p.alloy > p.capAlloy * ROOM) return null;
  for (const t of sim.wrecks.values()) { const d = Math.hypot(t.x - u.x, t.z - u.z); if (d <= BESIDE) list.push({ t, d }); }
  const t = best(sim, u, legs, list);
  return t && chore(t, 'salvage');
}

/** The nearest that is worth going to, those with nobody at them first. */
function best(sim, u, legs, list) {
  let pick = null, least = Infinity, tries = 0;
  list.sort((a, b) => a.d - b.d || a.t.id - b.t.id);
  for (const { t, d } of list) {
    if (d >= least || tries >= TRIES) break;
    if (u.shun?.get(t.id) > sim.time || offRound(legs, t.x, t.z) > BESIDE) continue;
    tries++;
    const n = handsAt(sim, u, t), cost = d + n * BESIDE;
    if (n >= room(t) || cost >= least || threatNear(sim, u, HOLD_BACK, t)) continue;
    pick = t; least = cost;
  }
  return pick;
}

/** How many may work at one thing: two, and more where it would take two of them long. */
function room(t) {
  if (!t.def) return HANDS;
  const { hp, cost } = t.def, work = t.built < 1 ? (1 - t.built) * cost.time : (t.maxHp - t.hp) / clamp(hp / cost.time, 4, 14);
  return clamp(Math.ceil(work / SHARE), HANDS, MOST);
}

/** Builders who are at this already or on their way to it, whoever sent them. */
function handsAt(sim, u, t) {
  let n = 0;
  sim.spatial.near(t.x, t.z, BESIDE + 15, v => {
    if (v === u || !v.def.build || !v.def.speed) return;
    const o = v.orders[0];
    if (v.chore?.id === t.id || v.work?.id === t.id || (o && (o.type === 'build' ? o.site : o.type === 'repair' || o.type === 'reclaim' ? o.target : 0) === t.id)) n++;
  });
  return n;
}
