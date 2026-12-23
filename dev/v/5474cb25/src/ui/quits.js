// Units that gave up what they were told ('gaveUp' of the simulation), in words. An army that finds no way fails one by one over
// many seconds, so what belongs together is collected for a moment and told once. No page in here, the tests read it.
import { DEFS } from '../data/units.js';

const GATHER = 1.2, QUIET = 15;       // seconds a report waits for the others, and seconds without another before the same is told again
const WHAT = { move: 'the way', attackMove: 'the way', attack: 'the attack', ability: 'the breach shot', repair: 'the repair', reclaim: 'the salvage', capture: 'the take-over' };

/** One goal, however many were on their way to it. */
const keyOf = e => (e.type === 'build' ? `${e.def}|${Math.round(e.x)}|${Math.round(e.z)}` : e.way ? `way ${e.way}` : e.target ? `${e.type} ${e.target}` : `${e.type}|${Math.round(e.x / 8)}|${Math.round(e.z / 8)}`);

export class Quits {
  /** game: { sim, me }. place(x, z) -> the name of that part of the basin, or ''. */
  constructor(game, place) { this.game = game; this.place = place; this.open = new Map(); this.told = new Map(); }
  add(e) {
    const key = keyOf(e), { sim, me } = this.game;
    // one of several builders cannot get there, but another still has it in his plan
    if (e.type === 'build' && e.stuck && sim.unitsOf(me).some(u => u.id !== e.id && u.orders.some(o => o.type === 'build' && keyOf(o) === key))) return;
    const q = this.open.get(key); if (q) { q.who.add(e.id); return; }
    this.open.set(key, { key, e, since: null, who: new Set([e.id]) });
  }
  /** What is to be told now: [{ text, x, z }]. */
  due(now) {
    const out = [];
    for (const [key, at] of this.told) if (now - at > QUIET) this.told.delete(key);
    for (const q of this.open.values()) {
      q.since ??= now; if (now - q.since < GATHER) continue;
      this.open.delete(q.key); const again = this.told.has(q.key); this.told.set(q.key, now);
      if (!again) out.push({ text: this.words(q), x: q.e.x, z: q.e.z });
    }
    return out;
  }
  words({ e, who }) {
    const { sim } = this.game, spot = this.place(e.x, e.z), at = spot ? ` at ${spot}` : '', name = sim.unit(e.id)?.def.name, some = who.size > 1 ? `${who.size} units` : name || 'A unit';
    if (e.type === 'build') return `Not built: ${DEFS[e.def]?.name}${at}. ${e.why}`;
    if (e.type === 'patrol') return `${some}: one point of the patrol${at} is left out. ${e.why}`;
    return `Gave up: ${some}, ${WHAT[e.type] || 'the order'}${at && WHAT[e.type] === 'the way' ? ` to ${spot}` : at}. ${e.why}`;
  }
}
