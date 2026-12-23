// Ground movement: following routes, turning, arriving, squeezing past each other and never getting stuck for good.
// Orders only ever say where to go (setGoal) or which way to look (mv.face); everything else happens here.
import { CELL } from './map.js';
import { INF, BIG_RADIUS } from './nav.js';
import { DT, clamp, wrap, turnToward, approach, isGround, isAir } from './util.js';
import { STEP } from '../data/rules.js';
import { updateAir } from './air.js';
import { stride, settle, backed } from './steps.js';

const PLAN_EVERY = 5;            // ticks between looks at the route
const LOOKAHEAD = 16;            // cells of the route searched for the furthest point in plain sight
const ARRIVE = 0.8;
const STUCK_AFTER = 2.5;         // seconds without progress before trying something else
const SQUEEZE_STAGE = 2;         // failed tries between two friends before they may overlap to get past
const GIVE_UP_STAGE = 12;        // that many tries (about 30 s) and the order is dropped
const ESCAPE_SPEED = 16;         // units per second when pushed out of a building site
const MAX_PUSH = 1.3;            // furthest a crowd may shove someone in one tick

export function newMotion(x, z) {
  return {
    on: false, arrived: false, failed: false,
    rx: x, rz: z,                // where the order wants us
    x, z,                        // the reachable point that stands for it
    fx: NaN, fz: NaN,            // shared field goal of a group, so an army costs one search
    wx: x, wz: z,                // the point being walked to right now
    final: false,                // the waypoint is the goal itself
    rem: 0,                      // walking distance left
    dirty: true, ver: 0, next: 0,
    best: Infinity, bestAt: 0, stage: 0, detourUntil: 0,
    side: 0,                     // sidestep around someone in the way, -1..1
    pushX: 0, pushZ: 0,
    face: NaN,                   // heading to hold while standing
    pace: 0,                     // speed cap while marching with a group, 0 = none
    keep: 0,                     // the same while a group closes up on a long walk, see columns.js
    step: 0, slip: 0, back: 0,   // on a short step (2: nose first), the angle between hull and way on it, and how far it has backed up, see steps.js
    escape: null,
  };
}

/** Asks a unit to go to x,z. Safe to call every tick with a drifting target. */
export function setGoal(sim, u, x, z, { fx = NaN, fz = NaN, pace = 0, step = 0 } = {}) {
  const m = u.mv, MAP_SIZE = sim.map.size;
  x = clamp(x, 0, MAP_SIZE - 0.01); z = clamp(z, 0, MAP_SIZE - 0.01);
  m.pace = pace; m.step = step;
  if (m.on) {
    const moved = Math.hypot(m.rx - x, m.rz - z);
    if (moved < 0.05) return;
    if (moved < 12) {
      // the same trip with a target that moved a little: allow for its movement, keep the progress watch running
      m.rx = x; m.rz = z; m.fx = fx; m.fz = fz; m.dirty = true; m.arrived = false; m.best += moved;
      return;
    }
  }
  m.on = true; m.arrived = false; m.failed = false; m.dirty = true;
  m.rx = m.x = m.wx = x; m.rz = m.z = m.wz = z; m.fx = fx; m.fz = fz;
  m.final = false; m.rem = Math.hypot(x - u.x, z - u.z);
  m.best = Infinity; m.bestAt = sim.time; m.stage = 0; m.detourUntil = 0; m.next = 0;
}

export function clearGoal(u) {
  const m = u.mv;
  m.on = false; m.arrived = false; m.failed = false; m.pace = 0; m.keep = 0; m.step = 0;
}

export function updateMovement(sim) {
  const nav = sim.nav, checkTraps = sim.navSeen !== nav.version;
  sim.navSeen = nav.version;
  const walkers = [];
  for (const u of sim.inTurn()) {
    if (u.dead || u.built < 1 || u.def.domain === 'structure') continue;
    if (isAir(u)) { updateAir(sim, u); continue; }
    if (checkTraps) checkTrap(nav, u);
    walkers.push(u);
    if (u.mv.escape) escapeStep(nav, u);
    else walk(sim, u);
  }
  separate(sim, walkers);
  for (const u of walkers) {
    settlePush(nav, u);
    u.y = sim.map.heightAt(u.x, u.z);
  }
}

// ---------------------------------------------------------------- one unit

/** A structure went up: whoever stands in it, or got walled into a pocket by it, heads for the nearest open ground. */
function checkTrap(nav, u) {
  const m = u.mv;
  m.escape = null;
  if (!nav.isTrap(nav.cellOf(u.x, u.z))) return;
  const k = nav.nearest(u.x, u.z, nav.mainComp);
  if (k >= 0) m.escape = { x: nav.cellX(k), z: nav.cellZ(k) };
}

function escapeStep(nav, u) {
  const m = u.mv, dx = m.escape.x - u.x, dz = m.escape.z - u.z, d = Math.hypot(dx, dz), step = Math.max(ESCAPE_SPEED, u.def.speed) * DT;
  if (d <= step) { u.x = m.escape.x; u.z = m.escape.z; } else { u.x += dx / d * step; u.z += dz / d * step; }
  u.speed = 0;
  if (d <= step || !nav.isTrap(nav.cellOf(u.x, u.z))) { m.escape = null; m.dirty = true; m.next = 0; }
}

function walk(sim, u) {
  const m = u.mv, def = u.def;
  let wantSpeed = 0, wantHeading = m.face, stepped = false;
  if (m.on && !m.arrived && !m.failed) {
    if (sim.tickNo >= m.next) plan(sim, u);
    let dx = m.wx - u.x, dz = m.wz - u.z, d = Math.hypot(dx, dz);
    if (!m.final && d < 2.5 && sim.time >= m.detourUntil) {
      plan(sim, u);
      dx = m.wx - u.x; dz = m.wz - u.z; d = Math.hypot(dx, dz);
    }
    if (m.final && d < ARRIVE) m.arrived = true;
    else if (!m.failed && d > 1e-3) {
      dx /= d; dz /= d;
      if (m.side && d > 3) {
        // lean around whoever is in the way
        const sx = dz * m.side, sz = -dx * m.side, l = Math.hypot(dx + sx, dz + sz) || 1;
        dx = (dx + sx) / l; dz = (dz + sz) / l;
      }
      wantHeading = Math.atan2(dx, dz);
      if (m.step && m.final) { stepped = true; stride(u, wantHeading, Math.min(def.speed, Math.sqrt(2.4 * def.accel * STEP.push * Math.max(0.02, d - 0.2)))); }
      const off = Math.abs(wrap(wantHeading - u.h)), rem = m.final ? d : m.rem;
      const turnFactor = off < 0.3 ? 1 : off > 1.5 ? 0.04 : 1 - (off - 0.3) / 1.2 * 0.96;
      const top = Math.min(def.speed, m.pace || def.speed, m.keep || def.speed);
      wantSpeed = Math.min(top, Math.sqrt(2.4 * def.accel * Math.max(0.02, rem - 0.2))) * turnFactor;
    }
  }
  if (!stepped && !settle(u, wantHeading, wantSpeed)) {
    if (wantHeading === wantHeading) u.h = turnToward(u.h, wantHeading, def.turnRate * DT);
    u.speed = approach(u.speed, wantSpeed, def.accel * (wantSpeed < u.speed ? 2 : 1) * DT);
  }
  if (m.slip || m.back) m.back = backed(u);
  m.side *= 0.8;
  if (Math.abs(m.side) < 0.05) m.side = 0;
  if (u.speed > 0.01 && !tryMove(sim.nav, u, Math.sin(u.h + m.slip) * u.speed * DT, Math.cos(u.h + m.slip) * u.speed * DT)) {
    u.speed *= 0.6;
    if (m.on && m.next > sim.tickNo + 1) m.next = sim.tickNo + 1;      // bumped into something: look again soon
  }
}

/** Chooses the next point to walk to and notices when nothing is getting any closer. */
function plan(sim, u) {
  const nav = sim.nav, m = u.mv, big = u.def.radius >= BIG_RADIUS, here = nav.cellOf(u.x, u.z), comp = nav.comp[here];
  m.next = sim.tickNo + PLAN_EVERY - ((sim.tickNo + u.id) % 2);
  if (!comp) { checkTrap(nav, u); return; }
  if (m.dirty || m.ver !== nav.version) {
    resolveGoal(nav, m, comp, big);
    m.dirty = false; m.ver = nav.version;
    if (m.failed) return;
  }
  if (sim.time < m.detourUntil) return;

  const margin = big ? 3 : 2;
  if (nav.lineFree(u.x, u.z, m.x, m.z, margin)) {
    m.wx = m.x; m.wz = m.z; m.final = true;
    m.rem = Math.hypot(m.x - u.x, m.z - u.z);
  } else {
    const shared = m.fx === m.fx ? nav.cellOf(m.fx, m.fz) : -1;
    const goal = shared >= 0 && nav.comp[shared] === comp && shared !== here ? shared : nav.cellOf(m.x, m.z);
    const dist = nav.field(goal, big);
    if (!dist) { m.next = sim.tickNo + 1; return; }       // search budget spent: keep walking the old line
    if (dist[here] < INF) m.rem = dist[here] * CELL / 10 + 1;
    followField(nav, u, m, dist, here, margin);
  }
  watchProgress(sim, u, m);
}

/** Turns the wanted point into one this unit can stand on. */
function resolveGoal(nav, m, comp, big) {
  const cell = nav.cellOf(m.rx, m.rz);
  if (nav.comp[cell] === comp && (!big || nav.clear[cell] >= 3)) { m.x = m.rx; m.z = m.rz; return; }
  let k = nav.nearest(m.rx, m.rz, comp, big ? 3 : 1);
  if (big && (k < 0 || Math.hypot(nav.cellX(k) - m.rx, nav.cellZ(k) - m.rz) > 24)) k = nav.nearest(m.rx, m.rz, comp, 1);
  if (k < 0) { m.failed = true; return; }
  m.x = nav.cellX(k); m.z = nav.cellZ(k);
}

/** Walks down the field and aims for the furthest cell that is in plain sight, which straightens the grid's zigzags. */
function followField(nav, u, m, dist, here, margin) {
  let k = here, best = -1;
  for (let step = 0; step < LOOKAHEAD; step++) {
    const n = nav.next(dist, k);
    if (n < 0) break;
    k = n;
    if (step === 0 || nav.lineFree(u.x, u.z, nav.cellX(n), nav.cellZ(n), margin)) best = n;
    else if (step > 4) break;
  }
  if (best < 0) { m.wx = m.x; m.wz = m.z; m.final = true; return; }   // already at the field's goal
  m.wx = nav.cellX(best); m.wz = nav.cellZ(best); m.final = false;
}

/** No progress for a while: settle if we are as good as there, else sidestep and look again, else give the order up. */
function watchProgress(sim, u, m) {
  if (m.rem < m.best - 1) { m.best = m.rem; m.bestAt = sim.time; m.stage = 0; return; }
  const wait = sim.time - m.bestAt;
  if (wait > 1.2 && m.final && m.rem < u.def.radius * 2 + 5) { m.arrived = true; return; }
  if (wait <= STUCK_AFTER * (m.stage + 1)) return;
  m.stage++;
  if (m.stage >= GIVE_UP_STAGE) { m.failed = true; return; }
  const MAP_SIZE = sim.map.size, base = Math.atan2(m.wx - u.x, m.wz - u.z), sign = (m.stage + u.id) % 2 ? 1 : -1, reach = 5 + u.def.radius + m.stage;
  for (const turn of [1.3, -1.3, 2.3, -2.3, 3.1]) {
    const a = base + turn * sign, x = u.x + Math.sin(a) * reach, z = u.z + Math.cos(a) * reach;
    if (x < 0 || z < 0 || x >= MAP_SIZE || z >= MAP_SIZE || !sim.nav.lineFree(u.x, u.z, x, z, 1)) continue;
    m.wx = x; m.wz = z; m.final = false; m.detourUntil = sim.time + 1.3;
    return;
  }
}

// ---------------------------------------------------------------- never into an obstacle

function open(nav, x0, z0, x1, z1) {
  const { cellOf, gn: GN } = nav.map, a = cellOf(x0, z0), b = cellOf(x1, z1);
  if (a === b) return true;
  if (nav.blocked[b]) return false;
  const di = (b % GN) - (a % GN), dj = ((b / GN) | 0) - ((a / GN) | 0);
  return !di || !dj || (!nav.blocked[a + di] && !nav.blocked[a + dj * GN]);     // no cutting corners
}

/** Moves by dx,dz, or slides along whichever axis is open. Returns false when it hit something. */
export function tryMove(nav, u, dx, dz) {
  if (open(nav, u.x, u.z, u.x + dx, u.z + dz)) { u.x += dx; u.z += dz; return true; }
  if (Math.abs(dx) > 1e-4 && open(nav, u.x, u.z, u.x + dx, u.z)) u.x += dx;
  else if (Math.abs(dz) > 1e-4 && open(nav, u.x, u.z, u.x, u.z + dz)) u.z += dz;
  return false;
}

// ---------------------------------------------------------------- each other

const isMoving = u => u.mv.on && !u.mv.arrived && !u.mv.failed;

/** Pushes overlapping units apart by weight and makes moving units lean around those ahead of them. */
function separate(sim, walkers) {
  for (const u of walkers) {
    const ur = u.def.radius, um = u.mv;
    sim.spatial.near(u.x, u.z, ur + 5, v => {
      if (v.id <= u.id || !isGround(v)) return;
      const vr = v.def.radius, vm = v.mv, rr = (ur + vr) * 0.95;
      let dx = v.x - u.x, dz = v.z - u.z, d = Math.hypot(dx, dz);
      if (d > rr + 5) return;
      if (d < 0.01) { const a = u.id * 2.4; dx = Math.sin(a); dz = Math.cos(a); d = 0.01; } else { dx /= d; dz /= d; }
      const uGoes = isMoving(u), vGoes = isMoving(v);
      if (d < rr) {
        let mu = ur * ur, mv = vr * vr;
        // people with nothing to do make way for their own side
        if (uGoes !== vGoes && sim.diplomacy.friend[u.owner][v.owner]) {
          if (!uGoes) mu *= u.state === 'idle' ? 0.2 : 0.6;
          if (!vGoes) mv *= v.state === 'idle' ? 0.2 : 0.6;
        }
        // a jam that has lasted a while is solved by letting friends squeeze through each other
        const squeeze = um.stage + vm.stage >= SQUEEZE_STAGE && sim.diplomacy.friend[u.owner][v.owner] ? 0.12 : 1;
        const push = (rr - d) * 0.6 * squeeze, su = mv / (mu + mv);
        um.pushX -= dx * push * su; um.pushZ -= dz * push * su;
        vm.pushX += dx * push * (1 - su); vm.pushZ += dz * push * (1 - su);
      }
      if (uGoes && ur <= vr * 1.6) lean(u, v, dx, dz, d - rr);
      if (vGoes && vr <= ur * 1.6) lean(v, u, -dx, -dz, d - rr);
    });
  }
}

/** u is moving and v is in direction dx,dz: pick a side if v is ahead and not going the same way. */
function lean(u, v, dx, dz, room) {
  if (u.mv.step && v.mv.step && u.orders[0]?.way === v.orders[0]?.way) return;        // the whole group shifts, so nobody is in the way
  const at = u.h + u.mv.slip, fx = Math.sin(at), fz = Math.cos(at);
  if (fx * dx + fz * dz < 0.55) return;
  if (v.speed > 2 && fx * Math.sin(v.h + v.mv.slip) + fz * Math.cos(v.h + v.mv.slip) > 0.3) return;
  const across = dx * fz - dz * fx;                       // which side of our nose v is on
  const side = (across > 0.04 ? -1 : 1) * clamp(1 - Math.max(0, room) / 5, 0, 1) * 1.1;
  if (Math.abs(side) > Math.abs(u.mv.side)) u.mv.side = side;
}

/** Applies the shoves collected this tick, and keeps hulls off cliffs and walls. */
function settlePush(nav, u) {
  const m = u.mv;
  if (m.escape) { m.pushX = m.pushZ = 0; return; }
  const r = Math.min(4.5, u.def.radius * 0.85), { cellOf } = nav.map, at = (x, z) => nav.blocked[cellOf(x, z)];
  const e = at(u.x + r, u.z), w = at(u.x - r, u.z), s = at(u.x, u.z + r), n = at(u.x, u.z - r);
  if (e !== w) m.pushX += e ? -0.12 : 0.12;
  if (s !== n) m.pushZ += s ? -0.12 : 0.12;
  const d = Math.hypot(m.pushX, m.pushZ);
  if (d > 1e-4) {
    const f = d > MAX_PUSH ? MAX_PUSH / d : 1;
    tryMove(nav, u, m.pushX * f, m.pushZ * f);
  }
  m.pushX = m.pushZ = 0;
}
