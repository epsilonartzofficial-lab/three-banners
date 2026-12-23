// What a computer player knows. He sees through sim.intel and through nothing else, and what he has seen stays in his head as notes:
// a building until he sees that it is gone, a machine for a while. A mark on the radar that he never saw is only "somebody".
// From the notes he paints his maps, one number for every 16 metres of ground.
import { isStructure } from '../data/units.js';
import { against } from './rival-book.js';
import { clamp, isAir } from './util.js';

export const PATCH = 16;
const FORGET = 100;                 // seconds a machine that went out of sight is still reckoned with
const STRANGER = { trade: 'line', down: 22, up: 3, hp: 380, reach: 32, high: 30, near: 0, lob: false, splash: 0, bomb: false, air: false, firm: false, speed: 9, wide: 2.2, price: 95, alloy: 75, tier: 1, might: 91, sting: 33, dome: 0 };       // a mark that nobody has looked at yet

export class Eyes {
  constructor(me) {
    const n = this.n = Math.ceil(me.sim.map.size / PATCH), grid = () => new Float32Array(n * n);
    this.me = me;
    this.notes = new Map();           // unit id -> { id, owner, def, x, z, at, since, hp, built, firm, gone }. def null: never seen, only heard
    this.ground = grid(); this.sky = grid();        // enemy guns by where they reach: against machines, against aircraft
    this.mine = grid(); this.prize = grid();         // our own guns, and what the enemy has that is worth breaking
    this.burnt = grid();              // where we lost people lately
    this.looked = grid().fill(-999);  // when somebody of ours last saw this patch
    this.last = new Map();            // where our own machines were a moment ago
    this.flew = 0; this.met = 0;      // when enemy aircraft with guns were last seen, and enemy soldiers at all
    this.fell = 0; this.fellAt = 0;   // what he has seen falling of their soldiers lately, in might. Half of it is made good within a minute
  }

  patch(x, z) { const { n } = this; return Math.min(n - 1, Math.max(0, (z / PATCH) | 0)) * n + Math.min(n - 1, Math.max(0, (x / PATCH) | 0)); }
  at(grid, p) { return grid[this.patch(p.x, p.z)]; }
  middle(k) { return { x: (k % this.n + 0.5) * PATCH, z: (((k / this.n) | 0) + 0.5) * PATCH }; }
  book(n) { return n.def ? this.me.read(n.def) : STRANGER; }

  // -------------------------------------------------------------- notes

  /** One look over the field. Runs often, so it does no more than write down what is in sight or on the radar this moment. */
  look() {
    const { me, notes } = this, { sim, index } = me, { intel, time } = sim, { vis } = intel, cellOf = sim.map.cellOf;
    this.fell *= 0.5 ** ((time - this.fellAt) / 60); this.fellAt = time;
    for (const u of sim.list) {
      if (u.dead || !me.isFoe(u)) continue;
      const c = intel.contact(index, u); if (!c) continue;
      let n = notes.get(u.id);
      if (!n) notes.set(u.id, n = { id: u.id, owner: u.owner, def: null, x: u.x, z: u.z, at: time, since: time, hp: 1, built: 1, firm: false, vx: 0, vz: 0 });
      const dt = time - n.at; if (dt > 0 && dt < 4) { n.vx = (u.x - n.x) / dt; n.vz = (u.z - n.z) / dt; } else if (dt >= 4) n.vx = n.vz = 0;
      n.x = u.x; n.z = u.z; n.at = time;
      if (c < 3) continue;
      n.def = u.def.id; n.owner = u.owner; n.hp = u.hp / u.maxHp; n.built = u.built; n.firm = isStructure(u.def);
      if (u.def.weapons.length) { if (isAir(u)) this.flew = time; else if (!n.firm) this.met = time; }
    }
    for (const n of notes.values()) {
      const age = time - n.at; if (!age) continue;
      // it was there a moment ago and now it is no more: he saw it fall, if he still sees the place
      if (age < 2.5 && !sim.units.has(n.id) && vis[index][cellOf(n.x, n.z)] === 2) { if (!n.firm) this.fell += this.weigh(n); notes.delete(n.id); }
      else if (n.firm ? vis[index][cellOf(n.x, n.z)] === 2 : age > FORGET || (age > 6 && vis[index][cellOf(n.x, n.z)] === 2)) notes.delete(n.id);
    }
  }

  /** Somebody is out: nobody has to be afraid of his things any more. */
  drop(owner) { for (const n of this.notes.values()) if (n.owner === owner) this.notes.delete(n.id); }

  /** What such a note is worth in a fight on the ground right now. Whoever went out of sight long ago counts for less. */
  weigh(n) { const b = this.book(n); return n.built < 1 ? 0 : b.might * Math.sqrt(n.hp) * this.fresh(n); }
  fresh(n) { return n.firm ? 1 : clamp(1.15 - (this.me.sim.time - n.at) / FORGET, 0.1, 1); }

  /** All notes within r, the ones that pass. */
  near(x, z, r, test = null) {
    const out = []; for (const n of this.notes.values()) { const dx = n.x - x, dz = n.z - z; if (dx * dx + dz * dz <= r * r && (!test || test(n))) out.push(n); }
    return out;
  }
  /** In sight or on the radar right now. */
  now(n) { return this.me.sim.time - n.at < 1.6; }
  armed(n) { return n.built >= 1 && this.book(n).down > 0; }

  // -------------------------------------------------------------- maps

  /** Paints the maps anew from the notes. Guns count as far as they reach and a little further, more in the middle than at the edge. */
  paint(own) {
    const { me, ground, sky, mine, prize, burnt, looked, n } = this, { sim, index } = me, { time } = sim, vis = sim.intel.vis[index];
    ground.fill(0); sky.fill(0); mine.fill(0); prize.fill(0);
    for (const m of this.notes.values()) {
      const b = this.book(m), share = Math.sqrt(m.hp) * this.fresh(m) * (m.built < 1 ? 0.3 : 1);
      if (b.down) this.stamp(ground, m.x, m.z, b.reach + (b.firm ? 8 : 18), b.might * share);
      if (b.up) this.stamp(sky, m.x, m.z, b.high + (b.firm ? 6 : 14), b.sting * share * (b.air ? 3 : 1));       // fighters go after them, flak does not
      if (m.firm) prize[this.patch(m.x, m.z)] += b.price;
    }
    // where somebody of ours is missing since the last time, it was not safe
    const here = new Map();
    for (const u of own) {
      const b = me.read(u.def.id); if (u.built < 1) continue;
      if (b.down) this.stamp(mine, u.x, u.z, b.reach + 8, b.might * Math.sqrt(u.hp / u.maxHp));
      if (u.def.speed) here.set(u.id, { x: u.x, z: u.z, m: 20 + b.price * 0.6 });
    }
    for (let k = 0; k < burnt.length; k++) burnt[k] *= 0.975;
    for (const [id, p] of this.last) if (!here.has(id) && !sim.units.has(id)) this.stamp(burnt, p.x, p.z, 24, p.m);
    this.last = here;
    const { gn } = sim.map, per = PATCH / 4;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (vis[Math.min(gn - 1, j * per + 2) * gn + Math.min(gn - 1, i * per + 2)] === 2) looked[j * n + i] = time;
  }

  stamp(grid, x, z, r, value) {
    const { n } = this, i0 = Math.max(0, ((x - r) / PATCH) | 0), i1 = Math.min(n - 1, ((x + r) / PATCH) | 0), j0 = Math.max(0, ((z - r) / PATCH) | 0), j1 = Math.min(n - 1, ((z + r) / PATCH) | 0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot((i + 0.5) * PATCH - x, (j + 0.5) * PATCH - z); if (d < r + PATCH / 2) grid[j * n + i] += value * (d < r * 0.6 ? 1 : 1 - 0.7 * (d - r * 0.6) / (r * 0.4 + PATCH / 2));
    }
  }

  // -------------------------------------------------------------- reckoning

  /** What he believes the other side has in soldiers: what was seen, and for what nobody has looked at lately, about as much as he has himself,
   *  less what has just fallen before his eyes. */
  belief(mine) {
    let seen = 0, air = 0;
    for (const n of this.notes.values()) if (!n.firm) { const b = this.book(n), w = Math.sqrt(n.hp) * this.fresh(n); if (b.air) air += (b.down ? b.might : b.sting * 0.25) * w;        // fighters only bother our own aircraft
      else if (b.trade !== 'frame') seen += b.might * w; }
    const { time } = this.me.sim, stale = clamp((time - this.checked()) / 150, 0.4, 1), guess = Math.max(mine * 0.92 * stale - this.fell, mine * 0.3);
    return { seen, air, all: Math.max(seen, guess) };
  }
  /** When somebody last had a look at the home of the enemy. */
  checked() { let t = 0; for (const s of this.me.doors) t = Math.max(t, this.at(this.looked, s)); return t; }

  /** What the other side is made of, as a list for worthOf(). Before anybody has been seen he expects the usual line. */
  mix(firm = 0.4) {
    const kinds = new Map(); let sum = 0;
    for (const n of this.notes.values()) {
      const b = this.book(n); if (!n.def || b.trade === 'frame' || (!b.down && !b.up)) continue;
      const w = b.price * (b.firm ? firm : 1) * (0.4 + 0.6 * this.fresh(n)), k = kinds.get(n.def);
      if (k) k.n += w; else kinds.set(n.def, { b, n: w });
      sum += w;
    }
    const out = [...kinds.values()], usual = this.me.usual(); for (const { b, n } of usual) out.push({ b, n: n * Math.max(120, 500 - sum * 0.6) });
    return out;
  }

  /**
   * A fight, reckoned before it is fought: our people (book entries, health) against these notes. Both sides are weighed by what
   * they can do to each other, not by their price. Above 1 we should win it.
   */
  odds(ours, theirs) {
    const a = group(ours), b = group(theirs); if (!b.length) return Infinity; if (!a.length) return 0;
    let us = 0, them = 0; const wa = a.reduce((s, q) => s + q.n * q.b.price, 0), wb = b.reduce((s, q) => s + q.n * q.b.price, 0);
    for (const p of a) for (const q of b) { us += p.n * against(p.b, q.b) * q.n * q.b.price / wb; them += q.n * against(q.b, p.b) * p.n * p.b.price / wa; }
    for (const p of a) if (p.b.dome) us += Math.min(us, Math.sqrt(p.b.dome * 40) * p.n);
    for (const q of b) if (q.b.dome) them += Math.min(them, Math.sqrt(q.b.dome * 40) * q.n);
    return them > 0 ? us / them : Infinity;
  }
  /** Notes as odds() wants them. */
  hands(notes) { return notes.map(n => ({ b: this.book(n), n: Math.sqrt(n.hp) * this.fresh(n) * (n.built < 1 ? 0 : 1) })); }
}

/** The same kind only once, with their number: big fights are reckoned as quickly as small ones. */
function group(list) {
  const out = new Map(); for (const { b, n } of list) { if (!(n > 0) || !(b.down || b.up || b.dome)) continue; const g = out.get(b); if (g) g.n += n; else out.set(b, { b, n }); }
  return [...out.values()];
}
