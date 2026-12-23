// A whole battle as plain data, and back. Nobody keeps a list of fields here: everything that can be reached from the
// simulation is copied as it stands, so whatever a new idea adds to a unit, a player or the story is carried by itself.
//
//   snapshot(sim)     { form, map, level, sim }: plain data without a function or a class, fit for IndexedDB. The battle is not touched
//   restore(snap)     { sim, left }: a battle that goes on exactly there. The same snapshot can be used as often as you like
//   rehearse(snap)    restores a second one and lets it run for a moment: throws if this version cannot go on with it
//
// Two things that point at one object do so again afterwards. What never changes (data/*.js and the ground) is not copied but
// named, so a battle that wakes up in a newer version has the newer numbers. What does not fit in here is said loudly by
// tests/snapshot.test.mjs: a function (a battle waits by the name of a method, see Mission.after), or a class that a
// fresh battle does not have. State outside the simulation, in a variable of a module, is not carried: keep it in sim.
import * as units from '../data/units.js';
import * as factions from '../data/factions.js';
import * as mission1 from '../data/mission1.js';
import * as story from '../data/story.js';
import * as chapters from '../data/chapters.js';
import * as ground from './map.js';
import { createGame } from './create.js';
import { padCells } from './build.js';
import { makeRng } from './util.js';

/** Goes up when something in a battle changes its meaning, not only its number: battles kept by an older form are not taken up again. */
export const FORM = 1;
const { DEFS } = units, DATA = { ...units, ...factions, ...mission1, ...story, ...chapters, ...ground };
const REHEARSAL = 60;                                   // ticks
const FAR = 0x3fffffff, WIDE = 4096;                    // the "no way there" of nav.js, and from how many numbers on a list of them is packed

const isView = v => ArrayBuffer.isView(v), isObject = v => typeof v === 'object' && v !== null;
const isPlain = v => { const p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; };
const isBody = v => 'orders' in v && 'def' in v && 'hp' in v && isObject(v.def);

/** Everything that is written down in the data, with the way to it. */
function landmarks(map) {
  const found = new Map(), walk = (v, at) => {
    if (!isObject(v) || found.has(v)) return;
    found.set(v, at);
    if (!isView(v)) for (const k of Object.keys(v)) walk(v[k], [...at, k]);
  };
  for (const name in DATA) walk(DATA[name], [name]);
  walk(map, ['map']);
  return found;
}

// ================================================================ into plain data

export function snapshot(sim) {
  const known = landmarks(sim.map), done = new Map(), trail = [];
  const inside = (key, v) => { trail.push(key); const c = copy(v); trail.pop(); return c; };
  const fields = (from, to) => { for (const k of Object.keys(from)) to[k] = inside(k, from[k]); return to; };
  const copy = v => {
    if (typeof v === 'function') { if (v.at) return { $: 'dice', at: v.at() }; throw new Error(`A function cannot be kept: ${trail.join('.')}`); }
    if (!isObject(v)) return v;
    const twin = done.get(v); if (twin) return twin;
    const keep = c => { done.set(v, c); return c; };
    if (known.has(v)) return keep({ $: 'data', at: known.get(v) });
    if (Array.isArray(v)) { const c = keep([]); c.length = v.length; for (let i = 0; i < v.length; i++) if (i in v) c[i] = inside(i, v[i]); return c; }
    if (v instanceof Map) { const c = keep(new Map()); for (const [k, x] of v) c.set(inside('key', k), inside(k, x)); return c; }
    if (v instanceof Set) { const c = keep(new Set()); for (const x of v) c.add(inside('member', x)); return c; }
    if (isView(v)) return keep(v instanceof Int32Array && v.length >= WIDE ? pack(v) : v.slice());
    if (isPlain(v)) {
      if ('$' in v) throw new Error(`The name $ is taken: ${trail.join('.')}`);
      if (typeof v.id === 'string' && DEFS[v.id] && v.weapons) { const c = keep({ $: 'def' }); return Object.assign(c, ownDef(v, inside)); }
      return fields(v, keep({}));
    }
    const name = v.constructor?.name; if (!name || v instanceof WeakMap || v instanceof WeakSet) throw new Error(`This cannot be kept: ${trail.join('.')}`);
    const c = keep({ $: name, own: {} }); fields(v, c.own); return c;
  };
  return { form: FORM, map: sim.map.id, level: { ...sim.setup.difficulty?.[sim.difficulty] }, ground: shape(sim.map), sim: copy(sim) };
}
/** One number for the ground, so that a battle notices when it wakes up on another one. */
function shape(map) { let h = 7; const add = n => { h = (Math.imul(h, 31) + Math.round(n)) | 0; }; for (const y of map.height) add(y * 50); for (const s of map.seams) { add(s.x); add(s.z); } return h; }

/** Somebody with numbers of his own, as the Hierarch has: only what is different, and what stood there before. */
function ownDef(def, inside) {
  const base = DEFS[def.id], own = {}, was = {};
  for (const k of Object.keys(def)) if (def[k] !== base[k]) { own[k] = inside(k, def[k]); if (typeof base[k] === 'number') was[k] = base[k]; }
  return { id: def.id, own, was };
}

/** The maps to a goal are most of the weight. Nearly all their numbers fit into half the room. */
function pack(a) {
  const c = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) { const v = a[i]; if (v === FAR) c[i] = 0xffff; else if (v >= 0 && v < 0xffff) c[i] = v; else return a.slice(); }
  return { $: 'wide', c };
}
function unpack(c) { const a = new Int32Array(c.length); for (let i = 0; i < a.length; i++) a[i] = c[i] === 0xffff ? FAR : c[i]; return a; }

// ================================================================ and back

/** The battle, and how many machines had to stay behind because this version no longer has them. Throws in plain words if it cannot go on here. */
export function restore(snap) {
  if (snap?.form !== FORM || !isObject(snap.sim)) throw new Error('The battle was kept in another form.');
  const head = snap.sim.own, setup = head?.setup?.$ === 'data' ? look(head.setup.at, {}) : head?.setup;
  if (!setup?.players || typeof head.difficulty !== 'string') throw new Error('The record of the battle is damaged.');
  if (snap.map && !ground.MAPS[snap.map]) throw new Error('This ground is no longer there.');
  const fresh = createGame({ difficulty: head.difficulty, map: snap.map || 'first', cheats: !!head.cheats, dodge: !!head.dodge, tier2: !!head.tier2, chapters: !!head.mission?.own?.chapters, ...(head.setup.$ || setup.skirmish ? { setup } : {}) });
  const kinds = new Map(), bodies = new Set(), done = new Map(), gone = new Set();
  classes(fresh, kinds);

  const copy = v => {
    if (!isObject(v)) return v;
    if (done.has(v)) return done.get(v);
    const keep = c => { done.set(v, c); return c; };
    if (Array.isArray(v)) { const c = keep([]); c.length = v.length; for (let i = 0; i < v.length; i++) if (i in v) c[i] = copy(v[i]); return c; }
    if (v instanceof Map) { const c = keep(new Map()); for (const [k, x] of v) c.set(copy(k), copy(x)); return c; }
    if (v instanceof Set) { const c = keep(new Set()); for (const x of v) c.add(copy(x)); return c; }
    if (isView(v)) return keep(v.slice());
    const fill = (to, from) => { for (const k of Object.keys(from)) to[k] = copy(from[k]); return to; };
    switch (v.$) {
      case undefined: { const c = fill(keep({}), v); if (isBody(c)) bodies.add(c); return c; }
      case 'dice': return keep(makeRng(v.at));
      case 'wide': return keep(unpack(v.c));
      case 'data': {
        const found = look(v.at, fresh.map);
        if (found !== undefined) return keep(found);
        if (v.at[0] !== 'DEFS' || v.at.length > 2) throw new Error('The mission has been rewritten.');
        const c = keep({ ...DEFS[Object.keys(DEFS)[0]], id: v.at[1] }); gone.add(v.at[1]); return c;       // enough of a body to be taken off the field
      }
      case 'def': { const c = keep({}), own = {}; fill(own, v.own); return Object.assign(c, ownNumbers(v.id, own, v.was)); }
      default: {
        const kind = kinds.get(v.$); if (!kind) throw new Error(`A fresh battle has no ${v.$}.`);
        return fill(keep(Object.create(kind)), v.own);
      }
    }
  };
  const sim = copy(snap.sim);
  sim.map = fresh.map;
  fillIn(sim, fresh, bodies);
  newNumbers(sim, bodies, snap.level || {});
  if (snap.ground !== shape(sim.map)) newGround(sim);
  return { sim, left: leaveOut(sim, gone) };
}

function look(at, map) { let v = at[0] === 'map' ? map : DATA[at[0]]; for (let i = 1; i < at.length && v !== undefined; i++) v = v?.[at[i]]; return v; }

/** A number of his own keeps its distance to the common one: a Hierarch twice as tough stays twice as tough when all of them get tougher. */
function ownNumbers(id, own, was) {
  const base = DEFS[id]; if (!base) return { ...DEFS[Object.keys(DEFS)[0]], ...own };
  const d = { ...base, ...own };
  for (const k in was) if (typeof base[k] === 'number' && base[k] !== was[k] && was[k]) d[k] = Math.round(own[k] * base[k] / was[k]);
  return d;
}

/** Every class that a fresh battle is made of, by its name. */
function classes(v, kinds, seen = new Set()) {
  if (!isObject(v) || seen.has(v) || isView(v)) return;
  seen.add(v);
  if (v instanceof Map || v instanceof Set || Array.isArray(v)) { for (const x of v.values()) classes(x, kinds, seen); return; }
  if (!isPlain(v)) kinds.set(v.constructor.name, Object.getPrototypeOf(v));
  for (const k of Object.keys(v)) classes(v[k], kinds, seen);
}

// ---------------------------------------------------------------- a battle from an older version

const kindOf = v => (Array.isArray(v) ? 'list' : v instanceof Map ? 'map' : v instanceof Set ? 'set' : isView(v) ? 'numbers' : '');
/** Whatever this version knows and the kept battle does not is taken from a fresh one. */
function fillIn(sim, fresh, bodies) {
  const pairs = new Map(), list = [], known = landmarks(fresh.map);
  const pair = (mine, model) => {
    if (!isObject(mine) || !isObject(model) || mine === model || pairs.has(model) || known.has(model)) return;
    if (isView(model)) { if (mine.length !== model.length) throw new Error('The ground has another size.'); return; }
    if (Array.isArray(model) || model instanceof Set || Object.getPrototypeOf(mine) !== Object.getPrototypeOf(model)) return;
    pairs.set(model, mine);
    if (model instanceof Map) { for (const [k, x] of model) pair(mine.get(k), x); return; }
    list.push([mine, model]);
    for (const k of Object.keys(model)) { if (kindOf(model[k]) && k in mine && mine[k] !== null && kindOf(mine[k]) !== kindOf(model[k])) throw new Error('The record of the battle is damaged.'); pair(mine[k], model[k]); }
  };
  pair(sim, fresh);
  if (sim.players.length !== fresh.players.length) throw new Error('The record of the battle is damaged.');
  fresh.players.forEach((p, i) => pair(sim.players[i], p));
  const free = [...sim.controllers];
  for (const c of fresh.controllers) {
    const at = free.findIndex(m => Object.getPrototypeOf(m) === Object.getPrototypeOf(c) && m.index === c.index);
    if (at >= 0) pair(free.splice(at, 1)[0], c); else pairs.set(c, null);
  }
  for (const u of fresh.units.values()) if (!pairs.has(u)) pairs.set(u, null);          // long dead
  const adopt = v => {
    if (!isObject(v) || known.has(v)) return typeof v === 'function' ? undefined : v;
    if (pairs.has(v)) return pairs.get(v);
    const keep = c => { pairs.set(v, c); return c; };
    if (isView(v)) return keep(v.slice());
    if (Array.isArray(v)) { const c = keep([]); for (const x of v) c.push(adopt(x)); return c; }
    if (v instanceof Map) { const c = keep(new Map()); for (const [k, x] of v) c.set(adopt(k), adopt(x)); return c; }
    if (v instanceof Set) { const c = keep(new Set()); for (const x of v) c.add(adopt(x)); return c; }
    const c = keep(Object.create(Object.getPrototypeOf(v))); for (const k of Object.keys(v)) c[k] = adopt(v[k]); return c;
  };
  const missing = (mine, model) => { for (const k of Object.keys(model)) if (!(k in mine)) mine[k] = adopt(model[k]); };
  for (const [mine, model] of list) missing(mine, model);
  for (const c of fresh.controllers) if (pairs.get(c) === null) { pairs.delete(c); sim.controllers.push(adopt(c)); }       // somebody new at the table

  // units come and go, so a field that is missing is taken from a new unit of the same kind
  const first = fresh.list[0], models = new Map(), nested = v => isObject(v) && !isView(v) && isPlain(v) && !known.has(v);
  const lacks = (mine, model) => Object.keys(model).some(k => !(k in mine) || (k !== 'def' && nested(model[k]) && nested(mine[k]) && lacks(mine[k], model[k])));
  const teach = (mine, model) => { missing(mine, model); for (const k of Object.keys(model)) if (k !== 'def' && nested(model[k]) && nested(mine[k])) teach(mine[k], model[k]); };
  if (first) for (const u of bodies) {
    if (!lacks(u, first)) continue;
    const id = DEFS[u.def.id] ? u.def.id : first.def.id;
    if (!models.has(id)) models.set(id, fresh.spawn(id, u.owner, u.x, u.z));
    teach(u, models.get(id));
  }
}

/** Machines whose numbers were changed since: the new ones count, and whoever was half broken is half broken. */
function newNumbers(sim, bodies, was) {
  for (const u of bodies) {
    if (u.dead) continue;
    const now = { vet: u.vet, built: u.built }; sim.setDef(now, u.def);
    if (u.maxHp !== now.maxHp) { u.hp *= now.maxHp / u.maxHp; u.maxHp = now.maxHp; }
    if (u.maxShield !== now.maxShield) { u.shield = u.maxShield ? u.shield * now.maxShield / u.maxShield : now.shield; u.shieldUp = u.maxShield ? u.shieldUp && now.maxShield > 0 : now.shieldUp; u.maxShield = now.maxShield; }
    for (const k of ['aim', 'paim', 'wp']) if (u[k].length !== now[k].length) u[k] = now[k].map((x, i) => u[k][i] || x);
    if (u.cells && u.cells.length !== padCells(u.def) ** 2 && DEFS[u.def.id]) { sim.nav.release(u.cells, u.id); u.cells = sim.nav.footprintCells(u.x, u.z, padCells(u.def)); sim.nav.occupy(u.cells, u.id); }
  }
  // the numbers of the level, unless somebody has changed them in this very battle
  const now = sim.setup.difficulty?.[sim.difficulty] || {}, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const k in now) if (!same(now[k], was[k])) {
    for (const c of sim.controllers) if (c.level && same(c.level[k], was[k])) c.level[k] = now[k];
    if (k === 'income') for (const p of sim.players) if (!p.human && p.incomeMul === was[k]) p.incomeMul = now[k];
  }
  for (const t of sim.mission?.timers || []) if (typeof sim.mission[t.run] !== 'function') throw new Error('The story has been rewritten.');
}

/** The land was changed. Everybody stands where he stood, on whatever is there now, and all ways are looked for anew. A wreck or a building gets the new height at once, the others with their next step. */
function newGround(sim) {
  sim.nav.fields.clear(); sim.nav.dirty = true; sim.seamUnit = sim.map.seams.map(() => 0);
  for (const u of sim.list) if (u.cells) { u.y = u.py = sim.map.heightAt(u.x, u.z); if (u.def.onSeam) { u.seam = sim.map.seams.findIndex(s => s.x === u.x && s.z === u.z); if (u.seam >= 0) sim.seamUnit[u.seam] = u.id; } }
  for (const w of sim.wrecks.values()) w.y = sim.map.heightAt(w.x, w.z);
}

/** What this version no longer has leaves the field without a sound. Returns how many machines that were. */
function leaveOut(sim, gone) {
  const known = id => !id || !!DEFS[id];
  let left = 0;
  if (gone.size) for (const u of [...sim.units.values()]) if (gone.has(u.def.id)) { sim.takeOut(u); left++; }
  sim.sweep();
  for (const [id, w] of sim.wrecks) if (!known(w.defId)) sim.wrecks.delete(id);
  for (const u of sim.list) {
    if (u.queue.some(q => !known(q.def))) u.queue = u.queue.filter(q => known(q.def));
    if (u.producing && !known(u.producing.def)) u.producing = null;
    if (u.orders.some(o => typeof o.def === 'string' && !known(o.def))) u.orders = u.orders.filter(o => typeof o.def !== 'string' || known(o.def));
  }
  if (sim.events.some(e => !known(e.defId))) sim.events = sim.events.filter(e => known(e.defId));
  return left;
}

/** Plays a moment of the kept battle on the side. Throws if anything in it breaks; the snapshot itself is not touched. */
export function rehearse(snap, ticks = REHEARSAL) {
  const { sim } = restore(snap), broken = new Set(sim.controllers.filter(c => c.faulty)), wild = o => !Number.isFinite(o.x + o.y + o.z);
  if (sim.nav.map !== sim.map || sim.controllers.some(c => typeof c?.tick !== 'function')) throw new Error('The record of the battle is damaged.');
  for (let i = 0; i < ticks && !sim.over; i++) { sim.tick(); sim.drain(); }
  if (sim.controllers.some(c => c.faulty && !broken.has(c))) throw new Error('Somebody in the battle has lost his mind.');
  if (sim.list.some(u => wild(u) || !Number.isFinite(u.hp)) || sim.projectiles.some(wild)) throw new Error('The numbers of the battle do not add up.');
  return sim;
}
