// Buildings that help the ones they touch (ADJACENCY in data/units.js), for the hand that places them. ring(): all the places
// round a building that bring it its full bonus, at once. brings(): what the buildings in hand are worth where they are held,
// all of them together, counting what is only planned like what stands. No page in here, the tests ask it anything.
import { DEFS, ADJACENCY } from '../data/units.js';
import { CELL } from '../sim/map.js';
import { touching } from '../sim/economy.js';
import { looseOf, siteInWay, siteHit, same } from './plan.js';
import { gains, bonusText } from './hud-commands.js';

const DOOR = 16;                      // how far the ground in front of a factory stays open: new units come out and gather there
const EVEN = 40, ALSO = 60, ONE = 1000;        // what a place is worth: lying flat along the side, helping another building too, being a place at all
const SIDES = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const half = def => def.footprint * CELL / 2;
const clash = (a, b, ax, az) => Math.abs(a.x - b.x) < ax - 0.1 && Math.abs(a.z - b.z) < az - 0.1;
const keysOf = (def, to) => { const g = def.adj && ADJACENCY[def.role]; return g ? Object.keys(g).filter(k => k !== 'max' && gains(to, k)) : []; };
export const helps = (def, to) => keysOf(def, to).length > 0;

/** Every building of ours, standing, begun or planned by anybody: [{ def, x, z, rot, planned }]. `but`: a planned site that is in the hand. */
export function groundOf(sim, me, but = null) {
  const own = sim.unitsOf(me), out = [], fits = d => d.footprint && d.domain === 'structure';
  for (const u of own) if (fits(u.def) && !(but?.frame === u && u.built < 1)) out.push({ def: u.def, x: u.x, z: u.z, rot: u.h, planned: false });
  const at = s => s.x * 8192 + s.z, there = new Set(out.map(at));                     // several have the same site in their plans, and a begun one stands already
  const plan = s => { const d = DEFS[s.def]; if (!d || !fits(d) || there.has(at(s)) || same(s, but)) return; there.add(at(s)); out.push({ def: d, x: s.x, z: s.z, rot: s.rot || 0, planned: true }); };
  for (const u of own) for (const o of u.orders) if (o.type === 'build') plan(o);
  for (const b of looseOf(sim, me)) b.sites.forEach(plan);
  return out;
}

/** What a building gets from the ones around it, by the same rules as refreshAdjacency in the simulation. */
export function bonusOf(t, around) {
  const sum = {}, cap = {};
  for (const v of around) {
    const keys = v !== t ? keysOf(v.def, t.def) : []; if (!keys.length || !touching(t, v)) continue;
    const g = ADJACENCY[v.def.role]; for (const k of keys) { sum[k] = (sum[k] || 0) + g[k]; cap[k] = Math.max(cap[k] || 0, g.max); }
  }
  for (const k in sum) sum[k] = Math.min(sum[k], cap[k]);
  return sum;
}
const more = (was, is) => Object.fromEntries(Object.keys(is).map(k => [k, is[k] - (was[k] || 0)]).filter(([, v]) => v > 1e-6));

/** The building under the pointer that the one in hand helps, or null. `ray` as from the camera, else the point on the ground. What stands in front counts. */
export function targetAt(sim, me, def, ray, ground) {
  let best = null, near = Infinity; if (!def?.adj) return null;
  for (const t of groundOf(sim, me)) {
    const d = ray ? siteHit(ray, sim.map, t.def, t.x, t.z) : ground && Math.max(Math.abs(ground.x - t.x), Math.abs(ground.z - t.z)) <= half(t.def) ? 0 : Infinity;
    if (d < near) { near = d; best = t; }
  }
  return best && helps(def, best.def) ? best : null;
}

/** The ground in front of a factory: { x, z, hx, hz }. */
function doorOf(f) {
  const sx = Math.sin(f.rot), sz = Math.cos(f.rot), alongX = Math.abs(sx) > Math.abs(sz), b = half(f.def), out = b + DOOR / 2;
  return alongX ? { x: f.x + Math.sign(sx) * out, z: f.z, hx: DOOR / 2, hz: b } : { x: f.x, z: f.z + Math.sign(sz) * out, hx: b, hz: DOOR / 2 };
}

/**
 * Places round `t` for as many `def` as are missing to its full bonus: { sites: [{ x, z }], gain, why }, the ones nearest to
 * `from` first, so that whoever builds them walks a short round. No place is on a slope, on a seam, on a plan, on another one
 * or in front of a factory. `why` says what is wrong when there is none.
 */
export function ring(sim, me, def, t, from = t) {
  const all = groundOf(sim, me), g = ADJACENCY[def.role], pad = half(def), body = half(t.def), reach = pad + body, had = bonusOf(t, all);
  const want = Math.max(...keysOf(def, t.def).map(k => Math.ceil((g.max - (had[k] || 0)) / g[k] - 1e-6)));
  if (want <= 0) return { sites: [], gain: {}, why: `The ${t.def.name} has its full bonus already` };
  const doors = all.filter(f => f.def.factory).map(doorOf), others = all.filter(v => (v.x !== t.x || v.z !== t.z) && helps(def, v.def)), spots = [];
  for (const [sx, sz] of SIDES) for (let o = CELL - reach; o < reach; o += CELL) {
    const s = { def, x: t.x + sx * reach + sz * o, z: t.z + sz * reach + sx * o }, r = sim.canPlace(me, def.id, s.x, s.z);
    if (!r.ok || r.x !== s.x || r.z !== s.z || doors.some(d => clash(s, d, pad + d.hx, pad + d.hz)) || siteInWay(sim, me, def.id, s.x, s.z)) continue;
    const flat = (Math.min(body, o + pad) - Math.max(-body, o - pad)) / (2 * Math.min(pad, body));
    s.worth = ONE + EVEN * flat + ALSO * others.filter(v => touching(s, v)).length - Math.hypot(s.x - from.x, s.z - from.z) / 100; spots.push(s);
  }
  const sites = pickBest(spots.sort((a, b) => b.worth - a.worth), want, pad * 2);
  if (!sites.length) return { sites, gain: {}, why: `No free place left around the ${t.def.name}` };
  return { sites: walk(sites, from), gain: more(had, bonusOf(t, [...all, ...sites])), why: '' };
}

/** The most valuable set of at most n places that do not overlap. The list is sorted, best first, so whatever cannot beat the best set so far is left at once. */
function pickBest(spots, n, size) {
  let best = [], top = 0; const set = [];
  (function go(i, sum) {
    if (sum > top) { top = sum; best = [...set]; }
    for (; i < spots.length && set.length < n && sum + (n - set.length) * spots[i].worth > top; i++) {
      if (set.some(s => clash(s, spots[i], size, size))) continue;
      set.push(spots[i]); go(i + 1, sum + spots[i].worth); set.pop();
    }
  })(0, 0);
  return best;
}
/** Always on to the nearest one. */
function walk(sites, from) {
  const left = [...sites], out = []; let at = from;
  while (left.length) { const d = s => Math.hypot(s.x - at.x, s.z - at.z); at = left.reduce((a, b) => (d(b) < d(a) - 1e-6 ? b : a)); left.splice(left.indexOf(at), 1); out.push({ x: at.x, z: at.z }); }
  return out;
}

// ------------------------------------------------------------------ in words
const pc = v => `${Math.round(v * 100)}%`;
/** "+48% alloy" */
export function gainText(b) {
  if (b.extract) return `+${pc(b.extract)} alloy`;
  if (b.powerGen) return `+${pc(b.powerGen)} power`;
  return b.buildPowerCost ? `${pc(b.buildPowerCost)} less power to build` : b.upkeep ? `${pc(b.upkeep)} less upkeep` : '';
}
export const several = (name, n) => (n === 1 || name.endsWith('s') ? name : `${name}s`);          // two Field Works
/** "4 Alloy Silos, +48% alloy, 440 alloy" */
export const ringText = (def, r) => `${r.sites.length} ${several(def.name, r.sites.length)}, ${gainText(r.gain)}, ${Math.round(def.cost.alloy * r.sites.length).toLocaleString('en')} alloy`;

/**
 * What the buildings in hand get from their neighbours and give to them, all of `ghosts` ({ x, z }) together. `t`: the building
 * they are laid round, which has its number in the headline already. `but`: the planned site that is being moved.
 */
export function brings(sim, me, def, ghosts, { t = null, but = null } = {}) {
  if (!def?.footprint || !ghosts.length) return '';
  const hand = ghosts.map(s => ({ def, x: s.x, z: s.z })), here = v => v.def === def && hand.some(s => s.x === v.x && s.z === v.z), all = groundOf(sim, me, but).filter(v => !here(v)), both = [...all, ...hand];
  const got = {}, out = [], given = new Map();
  for (const s of hand) { const b = bonusOf(s, both); for (const k in b) got[k] = (got[k] || 0) + b[k] / hand.length; }
  for (const v of all) {
    if (!helps(def, v.def) || (t && v.x === t.x && v.z === t.z) || !hand.some(s => touching(s, v))) continue;
    const gain = more(bonusOf(v, all), bonusOf(v, both)), e = given.get(v.def.name) || { n: 0, sum: {} }; e.n++; for (const k in gain) e.sum[k] = (e.sum[k] || 0) + gain[k]; given.set(v.def.name, e);
  }
  for (const [name, { n, sum }] of given) {
    for (const k in sum) sum[k] /= n; const text = gainText(sum), who = n > 1 ? `${n} ${several(name, n)}` : `the ${name}`;
    out.push(text ? `${t ? 'Also helps' : 'Helps'} ${who}: ${text}${n > 1 ? ' each' : ''}` : t ? '' : `${n > 1 ? who : `The ${name}`} ${n > 1 ? 'have their' : 'has its'} full bonus already`);
  }
  return [...bonusText(def, got), ...out].filter(Boolean).join('. ');
}
