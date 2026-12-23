// A short way, taken at once. Used only in a battle started with `dodge`, where stepping out from under a shell is worth something.
// A plain move to somewhere near moves a group as it stands: nobody looks for a new place in the ranks, so nobody crosses, waits
// or bunches up. And nobody turns round for it: wheels and tracks back up, legs go sideways. The order says so (`step`), and while
// a unit walks it `mv.slip` is the angle between where its hull points and where it is going. Only in peace, whoever is led home in
// many short clicks backs up a little way and then turns: `step` is 2 for a way that is walked nose first, `mv.back` how far it has backed up.
import { DT, clamp, wrap, turnToward } from './util.js';
import { groundSpot, roomIn } from './formation.js';
import { pressed } from './columns.js';
import { STEP } from '../data/rules.js';

const ROLLING = 2;               // faster than this it is on the move
const BEND = 0.5;                // the share of its speed a hull keeps at least while it still turns
const LOOSE = 3, INTO = 0.4;     // a group whose furthest is this far outside a square of all its hulls does not stand together. And a click this near its middle, as a share of its width, calls it together
const FORGET = 12;               // every second forwards or at rest takes this much off the way it has backed up

/** Where everybody goes when the whole group moves over by the same step, or null when this is no short step of people who stand together. */
export function stepOver(sim, units, x, z) {
  const n = units.length; if (!sim.dodge || !n) return null;
  const cx = units.reduce((s, u) => s + u.x, 0) / n, cz = units.reduce((s, u) => s + u.z, 0) / n, far = Math.hypot(x - cx, z - cz);
  if (far > STEP.reach) return null;
  const wide = Math.max(...units.map(u => Math.hypot(u.x - cx, u.z - cz))), room = roomIn(sim), ranks = Math.sqrt(units.reduce((s, u) => s + (u.def.radius * 2 + room) ** 2, 0));
  if (n > 1 && (wide > ranks + LOOSE || far < wide * INTO)) return null;
  const { nav } = sim, M = sim.map.size - 8, spots = new Map(), taken = [], shut = [], put = (u, at) => { spots.set(u, at); taken.push({ ...at, r: u.def.radius }); };
  const open = (u, { x, z }) => x > 8 && z > 8 && x < M && z < M && nav.clear[nav.cellOf(x, z)] >= (u.def.radius >= 5 ? 2 : 1) && nav.lineFree(u.x, u.z, x, z);
  for (const u of units) { const want = { x: u.x + x - cx, z: u.z + z - cz }; if (open(u, want)) put(u, want); else shut.push([u, want]); }
  const k = !shut.length ? -1 : nav.isBlocked(x, z) ? nav.nearest(x, z, nav.mainComp) : nav.cellOf(x, z);
  if (shut.length && (k < 0 || !nav.lineFree(cx, cz, nav.cellX(k), nav.cellZ(k)))) return null;        // the place lies behind something: they go there together, not one through the gap and the others round it
  for (const [u, want] of shut) put(u, groundSpot(sim, u, want, x, z, taken));        // whoever cannot stand there stands beside the others, once they all have their place
  return spots;
}
/** 1: whichever end is nearer goes first. 2: the nose does, because they have backed up far enough and nobody is shooting. */
export const noseFirst = (sim, owner, spots) => ([...spots].some(([u, at]) => u.mv.back + Math.hypot(at.x - u.x, at.z - u.z) > STEP.back) && !pressed(sim, owner, [...spots.keys()]) ? 2 : 1);
/** How far it has backed up, one tick later. */
export const backed = ({ mv: m, speed }) => Math.max(0, m.back + (Math.cos(m.slip) < -0.5 ? speed : -FORGET) * DT);

/** One tick of it: wants to go towards heading `to` with speed `want`. Turns the hull, changes u.speed and mv.slip. */
export function stride(u, to, want) {
  const m = u.mv, def = u.def, go = def.accel * STEP.push, stop = Math.max(go, def.accel * 2);
  // the end of the hull that is nearer to the way goes first. On the move only a way straight back is worth stopping for, any other is a bend
  const ahead = Math.cos(to - u.h), turn = u.speed > ROLLING ? 0.7 : 0.15, rear = m.step !== 2 && (Math.cos(m.slip) < 0 ? ahead < turn : ahead < -turn), line = rear ? to + Math.PI : to;
  if (def.legs) {
    // legs carry the body any way they like: the way changes as quickly as the body would have turned, and the body follows in its own time, or stays when its gun is fixed to it
    const at = u.h + m.slip, vx = Math.sin(at) * u.speed, vz = Math.cos(at) * u.speed, ax = Math.sin(to) * want - vx, az = Math.cos(to) * want - vz, a = Math.hypot(ax, az);
    const most = (ax * vx + az * vz < 0 ? Math.max(stop, def.speed * def.turnRate) : go) * DT, f = a > most ? most / a : 1, x = vx + ax * f, z = vz + az * f;
    if (def.weapons[0]?.turret !== false || m.step === 2) u.h = turnToward(u.h, line, def.turnRate * 0.5 * DT);
    u.speed = Math.hypot(x, z); m.slip = u.speed > 1e-6 ? wrap(Math.atan2(x, z) - u.h) : 0;
    return;
  }
  const off = Math.abs(wrap(line - u.h)), s = m.slip ? -u.speed : u.speed, w = (rear ? -want : want) * clamp(1 - (off - 0.3) / 1.2 * (1 - BEND), BEND, 1);
  if (s * w >= 0 || u.speed < ROLLING) u.h = turnToward(u.h, line, def.turnRate * DT);
  const most = (s * w < 0 || Math.abs(w) < Math.abs(s) ? stop : go) * DT, v = s < w ? Math.min(w, s + most) : Math.max(w, s - most);
  u.speed = Math.abs(v); m.slip = v < 0 ? Math.PI : 0;
}

/** The step has ended or become a long way. Legs turn into it while they walk, everybody else comes to rest first. Returns true while that lasts, and then everything is as always. */
export function settle(u, to, want) {
  const m = u.mv; if (!m.slip) return false;
  if (u.def.legs && want > 0) {
    stride(u, to, want); const way = u.h + m.slip; u.h = turnToward(u.h, to, u.def.turnRate * DT);
    m.slip = wrap(way - u.h); if (Math.abs(m.slip) < 0.15) m.slip = 0;
    return true;
  }
  u.speed = Math.max(0, u.speed - u.def.accel * 2 * DT);
  if (u.speed < 0.5) m.slip = 0;
  return true;
}
