// Cheats: what the owner may switch on for his own side. State and rules live here, the menu is ui/cheats.js.
//
//   sim.issue({ type: 'cheat', id, on })                 id is one of CHEATS, on or off
//   sim.issue({ type: 'cheat', id: 'all', on: false })   every one of them off
//   sim.issue({ type: 'cheat', id: 'relation', to, value })   relation with player `to`, -100 to 100, wars start and stop by it
//   sim.issue({ type: 'cheat', id: 'repair' })           once: everything of mine as good as new
//   sim.issue({ type: 'cheat', id: 'lock', on })         on: ends them all and refuses the rest until it is off again
//
// Refused unless the battle was started with { cheats: true } and the player who asks is a human one. sim.cheats is null or
// { used, locked }, players[i].cheats holds what is on. With nothing on, not one number in the battle is different.
import { buildList } from '../data/units.js';
import { clamp } from './util.js';

export const CHEATS = ['alloy', 'power', 'safe', 'build', 'reach', 'map', 'tech', 'breach'];
/** In a player's `unlocked` set: every machine of his people, see buildList in data/units.js. */
export const ALL = 'all';
const RUSH = 0.5;                  // seconds a site, a unit or an upgrade takes with instant building
const CROWD = 200;                 // with this many of his own a player's factories keep their normal pace, or a repeating queue floods the basin

export function cheat(sim, cmd, owner) {
  const book = sim.cheats, p = sim.players[owner];
  if (!book || !p.human) return false;
  if (cmd.id === 'lock') { if (cmd.on) for (const q of sim.players) clear(sim, q); book.locked = !!cmd.on; return true; }
  if (book.locked) return false;
  if (cmd.id === 'all') { if (cmd.on !== false) return false; clear(sim, p); return true; }
  const done = cmd.id === 'relation' ? relation(sim, p, cmd) : cmd.id === 'repair' ? repairAll(sim, p) : CHEATS.includes(cmd.id) && typeof cmd.on === 'boolean' && turn(sim, p, cmd.id, cmd.on);
  if (done && cmd.on !== false) book.used = true;
  return done;
}

function clear(sim, p) { for (const id of CHEATS) turn(sim, p, id, false); }

function turn(sim, p, id, on) {
  if (!!p.cheats[id] === on) return true;
  p.cheats[id] = on;
  if (id === 'alloy' && on) p.alloy = Math.max(p.alloy, p.capAlloy);
  if (id === 'power' && on) p.power = Math.max(p.power, p.capPower);
  if (id === 'map') sim.intel.reveal(p.index, on);
  if (id === 'tech') { if (on) p.unlocked.add(ALL); else { relock(sim, p); p.unlocked.delete(ALL); } }
  if (id === 'breach' && on) for (const u of sim.unitsOf(p.index)) u.cooldown.breach = 0;
  return true;
}

/** What stands may stay. What a factory still has in line and could not make by itself leaves the line and is paid back. */
function relock(sim, p) {
  for (const u of sim.unitsOf(p.index)) {
    if (!u.def.factory) continue;
    const knows = buildList(u.def);
    for (const q of [...u.queue]) if (!knows.includes(q.def)) sim.issue({ type: 'produce', owner: p.index, units: [u.id], def: q.def, count: -q.count });
  }
}

/** The Forsworn talk to nobody, so there is no meter to move, and in a skirmish there are teams and no meters. */
function relation(sim, p, { to, value }) {
  const other = sim.players[to];
  if (sim.setup.skirmish || !other || other === p || other.faction === 'forsworn' || !Number.isFinite(value)) return false;
  sim.diplomacy.set(p.faction, other.faction, Math.round(clamp(value, -100, 100)), 'Cheat');
  return true;
}

function repairAll(sim, p) {
  for (const u of sim.unitsOf(p.index)) {
    u.hp = Math.max(u.hp, u.maxHp * (u.built < 1 ? 0.05 + 0.95 * u.built : 1)); u.scrapped = 0;
    if (u.built < 1 || !u.def.shield) continue;
    if (!u.shieldUp) sim.emit({ t: 'shieldUp', id: u.id });
    u.shieldUp = true; u.shield = u.maxShield;
  }
  return true;
}

/** How far a builder's arm reaches: with building anywhere to the end of the basin. */
export const armOf = (sim, u) => (sim.players[u.owner].cheats.reach ? Infinity : u.def.build?.range || 0);
/** Is this job done in a moment? Repair is not building and keeps its pace. */
export const rushed = (sim, job) => !!sim.players[job.owner].cheats.build && job.kind !== 'repair' && (job.kind !== 'produce' || sim.unitsOf(job.owner).length < CROWD);
/** The share of a rushed job done in dt seconds, whatever is in store. */
export const rush = dt => dt / RUSH;
