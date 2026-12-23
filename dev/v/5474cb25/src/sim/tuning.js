// The toolkit's side of the simulation: other numbers for units, buildings and the battle itself while it runs, and a hand that
// reaches onto the map. What may be changed, and how far, is written in data/knobs.js. Development only: the live game never
// loads this file, so there the command below is simply unknown.
//
//   sim.issue({ type: 'tune', do: 'set', at, key, value })          at: id of a unit or building, or 'battle'. null puts it back
//   sim.issue({ type: 'tune', do: 'back' })                         every number as usual
//   sim.issue({ type: 'tune', do: 'put', def, to, count, x, z })    so many of them for player `to`, finished, around that place
//   sim.issue({ type: 'tune', do: 'remove' | 'mend', units })       takes them away without a wreck, or makes them as good as new
//   sim.issue({ type: 'tune', do: 'give', to, alloy, power })
//   sim.issue({ type: 'tune', do: 'relation', a, b, value })        between the peoples of players a and b, -100 to 100
//   sim.issue({ type: 'tune', do: 'lock', on })                     on: everything as usual and nothing more until it is off again
//
// Refused unless the battle was made for it, createGame({ tuning: openBook }), and a human asks. A command acts between two
// ticks like every other, so the same changes at the same ticks give the same battle, and without any not one number differs.
//
// The numbers live where they always did, in data/units.js, data/rules.js and the AI, and whoever reads them there sees the new
// one at once. This file writes them, carries them over to what was copied from them when a unit was born, and remembers in
// sim.tuning = { used, locked, hand, set: { 'solmark_tank.speed': 12 }, usual } what differs, and in `hand` how many were put down or
// taken away. All of that is plain data.
import { DEFS } from '../data/units.js';
import { RULES } from '../data/rules.js';
import { BATTLE, knobsOf, knobAt, addressOf, parse, inside } from '../data/knobs.js';
import { NOT_BY_HAND, MOST } from '../data/wire.js';
import { EXTRA } from './commands.js';
import { reappraise } from './combat.js';
import { dress } from './tier2.js';
import { canPlace } from './build.js';
import { CELL } from './map.js';
import { clamp, isAir, isNum, hasTag } from './util.js';

export const CROWD = 1200;                        // units on the map beyond which nobody else is put down
const AROUND = 60, PLOTS = 48;                    // how far from the place asked for: units, and buildings

/** Before a battle: every number as usual, whatever the last one did, and an empty book. */
export function openBook() {
  for (const at of [...Object.keys(DEFS), BATTLE]) for (const k of knobsOf(at)) if (!k.sim) write(k, k.raw);
  Object.values(DEFS).forEach(reappraise); return { used: false, locked: false, hand: 0, set: {}, usual: {} };
}
/** A battle that was carried over from somewhere else brings its book: from now on its numbers count. Whoever unpacked it may have
 *  given its units the usual ones, so they get theirs again. Units that have them already are not touched at all.
 *  What this version of the game does not know any more is dropped. */
export function adopt(sim) {
  dress(sim); openBook(); if (!sim.tuning) return; const mine = [];
  for (const [address, v] of Object.entries(sim.tuning.set)) { const k = parse(address); if (!k || k.fit(v) === null) delete sim.tuning.set[address]; else if (!k.sim) { mine.push(k); write(k, inside(k, v)); } }
  Object.values(DEFS).forEach(reappraise);
  for (const k of mine) if (k.at !== BATTLE) reach(sim, k, inside(k, sim.tuning.set[addressOf(k.at, k.key)])); for (const u of sim.list) if (!u.dead) body(u);
}

function write(k, raw) {
  if (k.of) { k.of[k.as] = raw; return; }
  const { path } = k, last = path[path.length - 1]; path.slice(0, -1).reduce((o, p) => o[p], DEFS[k.at])[last] = raw;
}
/** What it is in this battle when nobody changes it. Some of it belongs to the difficulty. */
export function usualOf(sim, k) { if (!k.sim) return k.usual; const raw = sim?.tuning?.usual[k.key] ?? (sim ? k.sim[0](sim) : k.raw) ?? k.raw; return Number((raw * k.per).toFixed(k.digits)); }
export const valueOf = (sim, k) => sim?.tuning?.set[addressOf(k.at, k.key)] ?? usualOf(sim, k);

// ------------------------------------------------------------------ the command
function tune(sim, cmd, owner) {
  const book = sim.tuning; if (!book || !sim.players[owner].human) return false;
  if (cmd.do === 'lock') { if (cmd.on) back(sim); book.locked = !!cmd.on; return true; }
  if (book.locked || !Object.hasOwn(DEEDS, cmd.do)) return false;
  return DEEDS[cmd.do](sim, cmd, book);
}
const DEEDS = { set, back, put, remove, mend, give, relation };
EXTRA.tune = tune;

function set(sim, { at, key, value }, book) {
  const k = knobAt(at, key); if (!k) return false;
  if (k.sim && k.sim[0](sim) === undefined) return false;                    // a battle without Harrow has no attacks of his
  const v = value === null ? usualOf(sim, k) : k.fit(value); if (v === null) return false;
  return change(sim, k, v, book);
}
function change(sim, k, v, book = sim.tuning) {
  const address = addressOf(k.at, k.key), usual = usualOf(sim, k); if (v === valueOf(sim, k)) return true;
  if (k.sim) {
    const [read, put] = k.sim; book.usual[k.key] ??= read(sim); put(sim, v === usual ? book.usual[k.key] : v / k.per);
  } else {
    const to = inside(k, v); write(k, to); if (k.at !== BATTLE) reach(sim, k, to);
    if (k.key === 'speed') pace(sim, sim.list.filter(u => !u.dead && u.def.id === k.at));
    if (k.key === 'veteran') for (const u of sim.list) body(u);
    if (k.key === 'breach.cooldown') for (const u of sim.list) u.cooldown.breach = Math.min(u.cooldown.breach, to);
  }
  if (v === usual) delete book.set[address]; else { book.set[address] = v; book.used = true; }
  return true;
}
function back(sim) { for (const address of Object.keys(sim.tuning.set)) { const k = parse(address); if (k) change(sim, k, usualOf(sim, k)); } return true; }

// ------------------------------------------------------------------ what already stands on the map
function body(u) { const share = u.hp / u.maxHp, max = Math.round(u.def.hp * (1 + RULES.veteran * u.vet)); if (max === u.maxHp) return; u.maxHp = max; u.hp = share * max; }

/** The new number of a machine, for everything that was copied from it. */
function reach(sim, k, to) {
  const def = DEFS[k.at], { path } = k, last = path[path.length - 1], home = d => path.slice(0, -1).reduce((o, p) => o[p], d), own = home(def);
  const them = sim.list.filter(u => !u.dead && u.def.id === k.at);
  // the Hierarch, and Harrow at his second line, wear a copy with the health his difficulty gives him, which is worked out anew: a share of a share would drift
  for (const d of new Set(them.map(u => u.def))) { const o = home(d); if (o !== own) o[last] = k.key === 'hp' && sim.mission ? sim.mission.ownHealth(d, to) : to; }
  if (path[0] === 'weapons') { reappraise(def); const i = path[1]; for (const u of them) { const st = u.wp[i], w = u.def.weapons[i]; st.cool = Math.min(st.cool, w.reload); st.salvo = Math.min(st.salvo, w.salvo - 1); st.gap = Math.min(st.gap, w.salvoGap); } }
  else if (k.key === 'hp') them.forEach(body);
  else if (k.key === 'shield.hp') for (const u of them) { if (u.maxShield === to) continue; u.shield = u.maxShield > 0 ? u.shield / u.maxShield * to : 0; u.maxShield = to; }
  else if (k.key === 'shield.recharge') for (const u of them) u.shieldWait = Math.min(u.shieldWait, to);
  else if (k.key === 'special.cooldown') for (const u of them) u.blinkWait = Math.min(u.blinkWait, to);
  else if (k.key === 'special.every') for (const u of them) u.spawnWait = Math.min(u.spawnWait, to);
}
/** Whoever marches together goes at the pace of the slowest, and that was worked out when they set off. */
function pace(sim, them) {
  const marches = new Set(them.flatMap(u => u.orders.filter(o => o.pace).map(o => o.way))); if (!marches.size) return;
  const slowest = new Map(), all = sim.list.filter(u => !u.dead);
  for (const u of all) for (const o of u.orders) if (o.pace && marches.has(o.way)) slowest.set(o.way, Math.min(slowest.get(o.way) ?? Infinity, u.def.speed));
  for (const u of all) for (const o of u.orders) if (o.pace && slowest.has(o.way)) { if (u.mv.pace === o.pace) u.mv.pace = slowest.get(o.way) * 1.1; o.pace = slowest.get(o.way) * 1.1; }
}

// ------------------------------------------------------------------ the hand
const whole = (n, least, most) => Number.isInteger(n) && n >= least && n <= most;

function put(sim, { def, to, count = 1, x, z }, book) {
  const d = typeof def === 'string' && Object.hasOwn(DEFS, def) ? DEFS[def] : null; let n = 0;
  if (!d || !sim.players[to] || NOT_BY_HAND.includes(d.role) || !whole(count, 1, MOST) || !isNum(x) || !isNum(z) || x < 0 || z < 0 || x > sim.map.size || z > sim.map.size || sim.list.length + count > CROWD) return false;
  sim.nav.refresh();
  for (const spot of d.domain === 'structure' ? plots(sim, d, to, x, z) : stands(sim, d, x, z)) {
    const h = d.domain === 'structure' ? 0 : Math.atan2(sim.map.size / 2 - spot.x, sim.map.size / 2 - spot.z);
    if (sim.spawn(def, to, spot.x, spot.z, h)) n++;
    if (n >= count) break;
  }
  if (n) { book.used = true; book.hand += n; }
  return n > 0;
}
/** Places for units, from the middle outwards, on ground they can leave again. */
function* stands(sim, d, x, z) {
  const gap = d.radius * 2 + 1.4, { nav } = sim, air = d.domain === 'air';
  for (let r = 0; r * gap <= AROUND; r++) for (let i = 0, n = Math.max(1, Math.round(r * 6)); i < n; i++) {
    const a = i / n * Math.PI * 2, px = x + Math.sin(a) * r * gap, pz = z + Math.cos(a) * r * gap; if (px < 8 || pz < 8 || px > sim.map.size - 8 || pz > sim.map.size - 8) continue;
    if (!air && (nav.isBlocked(px, pz) || nav.isTrap(nav.cellOf(px, pz)))) continue;
    if (!sim.list.some(u => !u.dead && isAir(u) === air && Math.hypot(u.x - px, u.z - pz) < u.def.radius + d.radius + 0.4)) yield { x: px, z: pz };
  }
}
/** Places for a building: the one asked for, then the nearest ones the ground allows. A drill looks for free seams. */
function* plots(sim, d, to, x, z) {
  const seen = new Set(), all = [];
  if (d.onSeam) for (const s of sim.map.seams) all.push(s);
  else for (let r = 0; r <= PLOTS; r += CELL) for (let i = -r; i <= r; i += CELL) for (let j = -r; j <= r; j += Math.abs(i) === r ? CELL : 2 * r || CELL) all.push({ x: x + i, z: z + j });
  all.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z) || a.x - b.x || a.z - b.z);
  for (const p of all) {
    if (Math.hypot(p.x - x, p.z - z) > PLOTS) return;
    const spot = canPlace(sim, to, d.id, p.x, p.z, true), id = `${spot.x}|${spot.z}`; if (!spot.ok || seen.has(id)) continue; seen.add(id);
    const half = d.radius + 1; if (sim.list.some(u => !u.dead && u.def.domain === 'land' && Math.abs(u.x - spot.x) < half && Math.abs(u.z - spot.z) < half)) continue;      // not on top of somebody
    yield spot;
  }
}

const chosen = (sim, units) => (Array.isArray(units) ? [...new Set(units)].map(id => sim.units.get(id)).filter(Boolean) : []);
/** The battle hangs on the player's Marshal, and its end on the Hierarch who came for him. */
const stays = (sim, u) => (hasTag(u.def, 'command') || u === sim.mission?.boss);
function remove(sim, { units }, book) {
  const gone = chosen(sim, units).filter(u => !stays(sim, u)); if (!gone.length) return false;
  for (const u of gone) sim.remove(u); book.used = true; book.hand += gone.length; return true;
}
function mend(sim, { units }, book) {
  const list = chosen(sim, units); if (!list.length) return false;
  for (const u of list) {
    u.hp = Math.max(u.hp, u.maxHp * (u.built < 1 ? 0.05 + 0.95 * u.built : 1)); u.scrapped = 0; if (u.built < 1 || !u.def.shield) continue;
    if (!u.shieldUp) sim.emit({ t: 'shieldUp', id: u.id }); u.shieldUp = true; u.shield = u.maxShield;
  }
  book.used = true; return true;
}
function give(sim, { to, alloy = 0, power = 0 }, book) {
  const p = sim.players[to]; if (!p || !whole(alloy, 0, 1e5) || !whole(power, 0, 1e6) || alloy + power < 1) return false;
  p.alloy += alloy; p.power += power; book.used = true; return true;
}
function relation(sim, { a, b, value }, book) {
  const p = sim.players[a], q = sim.players[b]; if (sim.setup.skirmish || !p || !q || p === q || [p, q].some(o => o.faction === 'forsworn') || !Number.isFinite(value)) return false;
  sim.diplomacy.set(p.faction, q.faction, Math.round(clamp(value, -100, 100)), 'Cheat'); book.used = true; return true;        // the word the mission knows: nobody fired on anybody
}
