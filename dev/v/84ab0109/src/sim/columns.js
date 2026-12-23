// Groups that march together. A plain move with `together` gives the orders of everybody who sets out from one place the same
// number, `band`. Twice a second each band gets its pace here: whoever is ahead of the main body goes slower, whoever is behind
// goes as fast as he can, so they close up while they walk. Nobody stops and nobody turns back. Under fire, or with an enemy
// close, everybody goes at his own full speed: a retreat is never slowed. Orders without a band know nothing of all this.
import { clamp, isAir } from './util.js';

const EVERY = 5;                 // ticks between looks
export const LONG = 60;          // a shorter way is not worth lining up for
const GAP = 70;                  // whoever is further than this behind the next one is on his own, and so are those ahead of him
const CRAWL = 0.6;               // slower than this share of the usual speed of the group ...
const FEW = 0.25;                // ... and fewer than this share of it: they come after, and do not set the pace
const EASE = 60, SLOWEST = 0.6;  // this far ahead of the main body a unit would stand still, but it never goes slower than this share of the pace
const SPARE = 1.1;               // beside the main body it may do this much more than the pace
const CATCH = 10;                // this far behind it a unit runs at full speed
const NEAR = 15, WINGS = 45;     // an enemy counts from this far outside his range. Aircraft are there within two seconds
const FURTHEST = 80;             // and no gun counts for more than this
const HURT = 6, CALM = 4;        // seconds after a hit, and seconds after the last alarm, before they close up again

/** A new column. long: worth keeping together at all. alarm: when somebody last had a reason to run. leg: the whole way, for those who have not begun it. */
export function newColumn(sim, long) {
  const band = ++sim.bands;
  sim.columns.set(band, { long, alarm: -99, leg: 0 });
  return band;
}

const ranges = new Map();
const groundRange = def => { let r = ranges.get(def); if (r === undefined) ranges.set(def, r = def.weapons.reduce((m, w) => (w.targets === 'air' ? m : Math.max(m, w.range)), 0)); return r; };

/** Everybody who could shoot at this player's people on the ground, as far as he knows, each with the reach that counts as close. */
function foes(sim, owner) {
  const { war, tense } = sim.diplomacy, out = [];
  for (const t of sim.list) {
    if (t.owner === owner || t.dead || t.built < 1 || !(war[t.owner][owner] || tense[t.owner][owner])) continue;
    const r = groundRange(t.def);
    if (r > 0 && sim.intel.level(owner, t) >= 1) out.push({ t, r: Math.min(r, FURTHEST) + t.def.radius + (isAir(t) ? WINGS : NEAR) });
  }
  return out;
}

/** Is one of them being shot at, or close to somebody who could? */
export function pressed(sim, owner, units, near = foes(sim, owner)) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const u of units) {
    if (sim.time - u.lastHit < HURT) return true;
    x0 = Math.min(x0, u.x); x1 = Math.max(x1, u.x); z0 = Math.min(z0, u.z); z1 = Math.max(z1, u.z);
  }
  for (const { t, r } of near) {
    if (t.x < x0 - r || t.x > x1 + r || t.z < z0 - r || t.z > z1 + r) continue;          // not even near the crowd
    for (const u of units) if ((u.x - t.x) ** 2 + (u.z - t.z) ** 2 < r * r && sim.diplomacy.mayTarget(t.owner, u)) return true;
  }
  return false;
}

export function marchTogether(sim) {
  if (!sim.columns.size || sim.tickNo % EVERY) return;
  const bands = new Map(), left = new Set(), near = new Map();
  const add = (band, one) => { const b = bands.get(band); if (b) b.push(one); else bands.set(band, [one]); };
  for (const u of sim.list) {
    if (u.dead || !u.orders.length || isAir(u)) continue;
    for (const o of u.orders) if (o.band) left.add(o.band);
    const [o, next] = u.orders, m = u.mv;
    if (o.type !== 'move' || !m.on || m.arrived || m.failed) continue;
    if (o.band) add(o.band, { u, rem: m.rem, late: false });
    // the others of a plan of several points are round the corner already: this one still has to get there
    if (next?.band && next.band !== o.band) add(next.band, { u, rem: m.rem, late: true });
  }
  for (const band of sim.columns.keys()) if (!left.has(band)) sim.columns.delete(band);
  for (const [band, men] of bands) {
    const c = sim.columns.get(band), { owner } = men[0].u;
    if (!c) continue;
    for (const p of men) if (!p.late) c.leg = Math.max(c.leg, p.rem);
    for (const p of men) if (p.late) p.rem += c.leg;
    if (!near.has(owner)) near.set(owner, foes(sim, owner));
    if (pressed(sim, owner, men.map(p => p.u), near.get(owner))) c.alarm = sim.time;
    const run = sim.time - c.alarm < CALM;
    for (const p of men) if (!p.late) p.u.mv.keep = 0;
    men.sort((a, b) => a.rem - b.rem || a.u.id - b.u.id);
    let from = 0;
    for (let i = 1; i <= men.length; i++) if (i === men.length || men[i].rem - men[i - 1].rem > GAP) { if (i - from > 1) setPace(c, men.slice(from, i), run); from = i; }
  }
}

/** One party, the foremost first. Its pace is that of its slowest, unless those are a few that would hold up all the others. */
function setPace(c, men, run) {
  const speeds = men.map(p => p.u.def.speed).sort((a, b) => a - b), line = speeds[speeds.length >> 1] * CRAWL;
  const crawl = speeds.filter(s => s < line).length < speeds.length * FEW ? line : 0;
  const body = men.filter(p => p.u.def.speed >= crawl), pace = Math.min(...body.map(p => p.u.def.speed));
  // the main body is where its slowest are, but a straggler or two cannot pull it back
  const most = body[Math.ceil((body.length - 1) * 0.75)].rem, slow = body.filter(p => p.u.def.speed < pace * 1.05);
  const main = clamp(slow.reduce((s, p) => s + p.rem, 0) / slow.length, most, most + EASE * (1 - SLOWEST));
  if (main > LONG) c.long = true;                // also when the point was dragged further away
  if (!c.long || run) return;
  for (const { u, rem, late } of men) {
    const lead = main - rem, { speed } = u.def;
    if (late || speed < crawl) continue;
    // a little above the pace beside the main body, so that the slowest are not held up by small differences
    u.mv.keep = lead > 0 ? pace * Math.max(SLOWEST, SPARE - lead / EASE) : lead > -CATCH ? pace * SPARE + Math.max(0, speed - pace * SPARE) * -lead / CATCH : 0;
  }
}
