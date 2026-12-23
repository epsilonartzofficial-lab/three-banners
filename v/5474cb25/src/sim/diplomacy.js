// Relations between the banners: the meter, what each band means for shooting and sharing, and the price of firing on people.
import { START_RELATIONS, FACTIONS, bandOf, relKey } from '../data/factions.js';
import { RULES } from '../data/rules.js';
import { clamp } from './util.js';

const FIRST_HIT = 8, FIRST_HIT_EVERY = 20;    // the shock of being fired on, felt once per 20 s
const REPORT_EVERY = 1, REPORT_LATEST = 5;    // seconds between relation events caused by steady fire

// Ground each people treats as its own. A hostile (not yet warring) neighbour is shot at only inside it.
const HOME_GROUND = { solmark: ['playerBase'], varn: ['varnBase', 'picket'], tidewright: ['relay'], forsworn: [] };

export class Diplomacy {
  constructor(sim) {
    this.sim = sim;
    this.values = { ...START_RELATIONS };      // exact meters; everyone outside reads them rounded, so band and number always agree
    this.revealed = false;         // the Forsworn stay off every chart until the mission reveals them
    this.log = [];
    this.lastShock = {};           // pair -> time the first-hit penalty was last paid
    this.pending = new Map();      // pair -> damage penalties not reported yet
    this.quiet = {};               // pair -> time until which only a commanded attack counts, see ceasefire()
    const n = sim.players.length;
    this.war = Array.from({ length: n }, () => new Uint8Array(n));
    this.tense = Array.from({ length: n }, () => new Uint8Array(n));
    this.friend = Array.from({ length: n }, () => new Uint8Array(n));
    this.ally = Array.from({ length: n }, () => new Uint8Array(n));
    this.refresh();
  }

  value(a, b) {
    if (a === b) return 100;
    return Math.round(this.values[relKey(a, b)] ?? 0);
  }

  band(a, b) { return bandOf(this.value(a, b)); }

  factionOf(i) { return this.sim.players[i]?.faction; }

  /** Player indices. True when they shoot on sight. */
  hostile(i, j) { return !!this.war[i]?.[j]; }
  allied(i, j) { return !!this.ally[i]?.[j]; }
  /** Friendly or better, or the same player. */
  friendly(i, j) { return !!this.friend[i]?.[j]; }

  list() {
    return Object.keys(this.values).map(key => {
      const [a, b] = key.split('|'), value = this.value(a, b);
      return { a, b, value, band: bandOf(value), hidden: !this.revealed && (a === 'forsworn' || b === 'forsworn') };
    });
  }

  /** For so many seconds stray shells between two peoples are nobody's fault and trespassers are let through. An attack that was ordered still counts. */
  ceasefire(a, b, seconds) { this.quiet[relKey(a, b)] = this.sim.time + seconds; }
  ceased(i, j) { return this.sim.time < (this.quiet[relKey(this.factionOf(i), this.factionOf(j))] ?? 0); }

  /** May player i's guns pick this unit without being told to? */
  mayTarget(i, unit) {
    const j = unit.owner;
    return this.war[i][j] === 1 || (this.tense[i][j] === 1 && this.trespasses(i, unit) && !this.ceased(i, j));
  }

  /** Is the unit standing on ground that player i calls its own? */
  trespasses(i, unit) {
    for (const name of HOME_GROUND[this.factionOf(i)] || []) {
      const zone = this.sim.map.zones[name];
      const reach = zone.r + unit.def.radius, dx = unit.x - zone.x, dz = unit.z - zone.z;
      if (dx * dx + dz * dz <= reach * reach) return true;
    }
    return false;
  }

  adjust(a, b, delta, reason = '') {
    if (this.sim.setup?.skirmish) return;             // no meters there: a gift between mates must not make peace with a foe of the same banner
    if (a === b || !FACTIONS[a] || !FACTIONS[b] || !Number.isFinite(delta)) return;
    this.flush(relKey(a, b));
    const moved = this.shift(a, b, delta);
    if (moved) this.report(a, b, moved, reason);
  }

  set(a, b, value, reason = '') {
    if (!Number.isFinite(value)) return;
    this.flush(relKey(a, b));
    this.adjust(a, b, value - (this.values[relKey(a, b)] ?? 0), reason);
  }

  /** Changes the number and returns how far it really moved. */
  shift(a, b, delta) {
    const key = relKey(a, b), before = this.values[key] ?? 0, after = clamp(before + delta, -100, 100);
    if (after === before) return 0;
    const bandBefore = this.band(a, b);
    this.values[key] = after;
    const bandAfter = this.band(a, b);
    if (bandBefore !== bandAfter) {
      this.refresh();
      if (bandBefore.id === 'war') this.sim.onPeace?.(a, b);
    }
    return after - before;
  }

  report(a, b, delta, reason) {
    const value = this.value(a, b), rounded = Math.round(delta * 10) / 10;
    this.log.push({ time: this.sim.time, a, b, delta: rounded, reason });
    if (this.log.length > 400) this.log.splice(0, 100);
    this.sim.emit({ t: 'relation', a, b, value, delta: rounded, reason });
  }

  /** Someone's unit was hurt, by `gun` if it is known. Costs goodwill unless the two are already at war. */
  onDamage(victim, attacker, amount, gun = null) {
    if (this.sim.setup.skirmish) return;             // teams hold, whoever hits whom
    if (victim === attacker || !this.sim.players[attacker] || !this.sim.players[victim] || this.war[victim][attacker] || !(amount > 0)) return;
    const ordered = gun && (gun.cmdGround || this.sim.units.get(gun.cmd)?.owner === victim);
    if (!ordered && this.ceased(victim, attacker)) return;
    const a = this.factionOf(attacker), b = this.factionOf(victim), key = relKey(a, b), time = this.sim.time;
    let drop = amount / RULES.hurt;
    if (time - (this.lastShock[key] ?? -Infinity) >= FIRST_HIT_EVERY) { drop += FIRST_HIT; this.lastShock[key] = time; }
    const before = this.band(a, b), moved = this.shift(a, b, -drop);
    if (!moved) return;
    let p = this.pending.get(key);
    if (!p) { p = { a, b, delta: 0, since: time, reason: `${FACTIONS[a].short} fired on ${FACTIONS[b].short}` }; this.pending.set(key, p); }
    p.delta += moved;
    // the first shot and every change of band are news at once; the rest is told once a second
    if (drop >= FIRST_HIT || this.band(a, b) !== before) this.flush(key);
  }

  flush(key) {
    const p = this.pending.get(key);
    if (!p) return;
    this.pending.delete(key);
    this.report(p.a, p.b, p.delta, p.reason);
  }

  tick() {
    for (const [key, p] of this.pending) {
      const age = this.sim.time - p.since;
      if (age >= REPORT_LATEST || (age >= REPORT_EVERY && p.delta <= -1)) this.flush(key);
    }
  }

  /** Rebuilds the player-by-player lookup tables that combat and intel read every tick. */
  refresh() {
    const n = this.sim.players.length, { skirmish, players } = this.sim.setup;        // without a story there are only teams, and two of them may fly the same banner
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const band = i === j ? 'allied' : skirmish ? (players[i].team === players[j].team ? 'allied' : 'war') : this.band(this.factionOf(i), this.factionOf(j)).id;
      this.war[i][j] = band === 'war' ? 1 : 0;
      this.tense[i][j] = band === 'hostile' ? 1 : 0;
      this.friend[i][j] = band === 'friendly' || band === 'allied' ? 1 : 0;
      this.ally[i][j] = band === 'allied' ? 1 : 0;
    }
  }
}
