// What every computer player shares: he acts only through sim.issue, a few orders at a time, and knows only what his own eyes and radar tell
// him. Who they are: ai.js for the story, rival.js for a skirmish.
import { DEFS, isBuilder, isStructure } from '../data/units.js';
import { LEVELS } from '../data/skirmish.js';
import { CELL } from './map.js';
import { isAir } from './util.js';

export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const armed = u => u.def.weapons.length > 0;
export const isSoldier = u => u.built >= 1 && u.def.speed > 0 && armed(u) && !isAir(u) && !isBuilder(u.def);
export const middle = list => ({ x: list.reduce((s, u) => s + u.x, 0) / list.length, z: list.reduce((s, u) => s + u.z, 0) / list.length });
export const value = list => list.reduce((s, u) => s + u.def.cost.alloy, 0);
export const nearestTo = (p, list) => list.reduce((best, u) => (!best || dist(p, u) < dist(p, best) ? u : best), null);
/** What a unit can do to things on the ground, per second. Shells that fall on crowds count for more. */
export const punch = def => def.weapons.reduce((s, w) => s + (w.targets === 'air' || w.kind === 'stomp' ? 0 : (w.dps ? w.damage : w.damage * w.salvo / Math.max(0.1, w.reload)) * (w.arc === 'high' ? 1.4 : 1)), 0);

/** Fighting worth of a group. It grows in step with the number of equal units, so two groups can be compared by their ratio. */
export function might(units) {
  let hp = 0, hit = 0;
  for (const u of units) {
    const p = u.built >= 1 ? punch(u.def) : 0;
    if (!p) continue;
    hit += p; hp += u.hp + (u.shieldUp ? u.shield : 0);
  }
  return Math.sqrt(hp * hit);
}

export class Commander {
  constructor(sim, index, difficulty) {
    this.sim = sim; this.index = index;
    this.places = sim.map.places;       // every spot in here is one of this ground's own, see maps/first.js
    this.player = sim.players[index];
    this.faction = this.player.faction;
    this.level = { income: 1, wave: 1, pace: 160, first: 225, relief: 0, ...(LEVELS[difficulty] && sim.setup.skirmish ? LEVELS[difficulty] : sim.setup.difficulty?.[difficulty]) };
    this.clocks = {};
    this.loaned = new Set();            // units the mission is driving; hands off
    this.stage = 'war';                 // 'war', 'parley' (guns down, waiting for an answer), 'stand' (everyone against the Forsworn)
  }

  /** Runs a job about every so many seconds, each on its own clock, so orders trickle out as they would from a person. */
  every(seconds, name, job) {
    const { time } = this.sim, due = this.clocks[name] ?? (this.clocks[name] = time + this.sim.rng() * seconds);
    if (time < due) return;
    this.clocks[name] = time + seconds * (0.85 + this.sim.rng() * 0.3);
    job.call(this);
  }

  own() { return this.sim.unitsOf(this.index); }

  /** Something of his now obeys somebody else, see capture.js: it is on none of his lists any more. */
  handedOver(u, from) {
    if (from !== this.index) return;
    for (const list of [this.loaned, this.garrison, this.wing, this.retinue]) list?.delete(u.id);
    for (const a of this.attacks || []) a.ids = a.ids.filter(id => id !== u.id);
    if (this.crew?.delete(u.id)) this.shunned.push({ x: u.x, z: u.z, until: this.sim.time + 110 });       // a builder gone is a builder gone, see watchBuilders()
  }

  id(role) { return `${this.faction}_${role}`; }

  /** One command for a list of units. Empty lists are quietly ignored. */
  order(type, units, extra) {
    const ids = units.filter(u => u && !u.dead).map(u => u.id);
    return ids.length > 0 && this.sim.issue({ type, owner: this.index, units: ids, ...extra });
  }

  /** Sends units somewhere, but only those that are not already on their way there. */
  send(units, x, z, type = 'attackMove', slack = 16) {
    const late = units.filter(u => {
      const o = u.orders[u.orders.length - 1];
      return o ? o.type !== type || Math.hypot(o.x - x, o.z - z) > slack + 18 : Math.hypot(u.x - x, u.z - z) > slack + 10;
    });
    return this.order(type, late, { x, z });
  }

  isFoe(u) { return this.sim.diplomacy.hostile(this.index, u.owner); }

  /** Enemies inside a circle that we can see or hear right now. */
  foes(x, z, r, test = null) {
    const { sim, index } = this;
    return sim.query(x, z, r, u => this.isFoe(u) && sim.intel.contact(index, u) >= 1 && (!test || test(u)));
  }

  /** Every enemy structure we know of, seen now or remembered. */
  knownStructures() {
    const { sim, index } = this;
    return sim.list.filter(u => !u.dead && isStructure(u.def) && this.isFoe(u) && sim.intel.level(index, u) >= 2);
  }

  /** Sites under way plus sites somebody is walking to. */
  pending(role, at = null, near = 8) {
    const id = this.id(role);
    let n = 0;
    const here = p => !at || Math.hypot(p.x - at.x, p.z - at.z) <= near;
    for (const u of this.own()) {
      if (u.def.id === id && u.built < 1 && here(u)) n++;
      if (u.def.speed) for (const o of u.orders) if (o.type === 'build' && o.def === id && !o.site && here(o)) { n++; break; }
    }
    return n;
  }

  /**
   * A level spot for a structure close to x,z, or null. Factories keep a lane around them; small things may lean on each
   * other, and generators prefer to lean on a factory because that makes its work cheaper.
   */
  findSite(role, x, z, reach = 44) {
    const { sim, index } = this, id = this.id(role), def = DEFS[id];
    if (!def) return null;
    const half = def.footprint * CELL / 2, near = this.own().filter(u => isStructure(u.def) && Math.abs(u.x - x) < reach + 24 && Math.abs(u.z - z) < reach + 24);
    const x0 = Math.round(x / CELL) * CELL, z0 = Math.round(z / CELL) * CELL;
    let best = null, bestScore = Infinity;
    for (let dz = -reach; dz <= reach; dz += CELL) for (let dx = -reach; dx <= reach; dx += CELL) {
      const px = x0 + dx, pz = z0 + dz;
      let score = Math.hypot(px - x, pz - z);
      if (score > reach || score - 14 >= bestScore) continue;
      let free = true;
      for (const u of near) {
        const h = u.def.footprint * 2, gapX = Math.abs(px - u.x) - half - h, gapZ = Math.abs(pz - u.z) - half - h, gap = Math.max(gapX, gapZ);
        if (gap < 0) { free = false; break; }
        const lane = def.factory || u.def.factory ? 8 : 0;
        const touching = gap < 0.1 && Math.min(gapX, gapZ) < -0.1;
        if (def.adj === 'power' && u.def.factory && touching && pz < u.z + h) { score -= 14; continue; }      // beside or behind a factory, never in its doorway
        if (gap < lane) { free = false; break; }
        if (def.adj === 'power' && touching) score -= 3;
      }
      if (!free || score >= bestScore || !sim.canPlace(index, id, px, pz).ok) continue;
      best = { x: px, z: pz }; bestScore = score;
    }
    return best;
  }

  /** Builders with nothing better to do. Helping a factory counts as nothing better. */
  spareBuilders() {
    return this.own().filter(u => u.built >= 1 && isBuilder(u.def) && !this.loaned.has(u.id) && (!u.orders.length || u.orders[0].type === 'guard'));
  }
}
