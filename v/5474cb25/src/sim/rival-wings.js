// The aircraft. Fighters stay over home and go up against whatever comes, bombers gather until there are enough for one good run and go
// where little shoots back, gunships do the same but stay until it is done. All of them fly around the flak he knows of.
import { dist, middle, nearestTo } from './commander.js';
import { clamp } from './util.js';

export class Wings {
  constructor(me) {
    this.me = me;
    this.out = [];                       // { kind: 'bomber' | 'gunship', ids, goal, since }
    this.stuck = { bomber: 0, gunship: 0 };       // since when they have found nothing they could reach alive: then nobody builds more of them
  }
  forget(id) { for (const f of this.out) { const i = f.ids.indexOf(id); if (i >= 0) f.ids.splice(i, 1); } }

  fly() {
    const { me } = this, { sim, eyes, level } = me, { time } = sim, r = me.roster(); if (!r.planes.length) { this.out = []; return; }
    const of = t => r.planes.filter(u => me.read(u.def.id).trade === t), base = me.home;
    for (const f of this.out) f.ids = f.ids.filter(id => sim.units.get(id) && !sim.units.get(id).dead);
    this.out = this.out.filter(f => f.ids.length);
    this.hunt(of('hunter'), base);
    for (const kind of ['bomber', 'gunship']) {
      const all = of(kind), away = new Set(this.out.filter(f => f.kind === kind).flatMap(f => f.ids)), idle = all.filter(u => !away.has(u.id)), least = (kind === 'bomber' ? 2 + Math.min(7, me.minute() * 0.35) * (0.5 + me.who.air) : 2 + me.minute() * 0.08) * (level.wits > 0.5 ? 1 : 0.7);
      for (const f of this.out) if (f.kind === kind) this.run(f);
      const fit = idle.filter(u => u.hp > u.maxHp * 0.55 && dist(u, base) < 120);
      if (fit.length >= least && me.hands >= 2 && time > level.first * me.who.first * 0.8) {
        const goal = this.pick(fit, base, (1 + clamp((time - (this.stuck[kind] || time)) / 240, 0, 2)) * (1 + me.war.finale()) * me.war.storm()); this.stuck[kind] = goal ? 0 : this.stuck[kind] || time; if (goal && this.go(fit, goal, base)) { this.escort(of('hunter'), goal); this.out.push({ kind, ids: fit.map(u => u.id), goal: { x: goal.x, z: goal.z, id: goal.id }, since: time }); continue; }
      }
      const lost = idle.filter(u => dist(u, base) > 60 && !u.orders.length); if (lost.length) me.order('move', lost, { x: base.x, z: base.z });
    }
  }

  /** Fighters meet what flies near us. With nothing about they circle where they are needed. */
  hunt(list, base) {
    const { me } = this, { eyes, sim } = me; if (!list.length || me.hands < 1) return;
    const firm = me.roster().firm, near = eyes.near(base.x, base.z, 9999, n => eyes.now(n) && !!n.def && eyes.book(n).air && sim.units.has(n.id) && (dist(n, base) < 130 || firm.some(u => dist(u, n) < 55) || list.some(u => dist(u, n) < 60)));
    const idle = list.filter(u => !(u.orders[0]?.type === 'attack' && sim.units.has(u.orders[0].target)));
    if (near.length && idle.length) {
      const care = n => dist(n, base) - eyes.book(n).price * 0.4 + eyes.at(eyes.sky, n) * 0.6, n = near.reduce((a, b) => (care(b) < care(a) ? b : a)), some = idle.slice(0, Math.max(2, Math.ceil(idle.length / Math.min(3, near.length))));
      if (eyes.at(eyes.sky, n) < 200 + list.length * 60 && me.order('attack', some, { target: n.id })) return;
    }
    const lost = idle.filter(u => !u.orders.length && !u.engage && dist(u, base) > 70); if (lost.length) me.order('attackMove', lost, { x: base.x, z: base.z });
  }

  /**
   * What is worth a flight: buildings, and crowds that march in the open, as long as more comes down than is lost to flak on the way. The
   * longer they had to wait the bolder they are, and in the end, when everything is at stake, bolder still. The Frame is left alone in the first minutes: nobody can have flak by then.
   */
  pick(units, from, bold = 1) {
    const { me } = this, { eyes, sim, level } = me, b = me.read(units[0].def.id), force = units.reduce((s, u) => s + u.hp, 0), cost = units.length * b.price, hit = units.length * b.down * (b.bomb ? 4.5 : 8.5), chief = sim.setup.rule === 'frame' ? 4200 * level.wits * clamp(me.minute() / 6 - 1.3, 0, 1) * (1 + 2 * me.war.finale()) : 700; let best = null, most = 0;
    for (const n of eyes.notes.values()) {
      if (!n.def || eyes.book(n).air || (!n.firm && !eyes.now(n))) continue;
      const t = eyes.book(n); let v = 0, sure = 1;
      if (n.firm || t.trade === 'frame') { sure = clamp(hit * 2.2 / Math.max(1, t.hp * n.hp), 0, 1) ** 2; v = (t.trade === 'frame' ? chief : t.price * ({ drill: 2.4, power: 1.5, flakgun: 0.8 }[t.trade] || 1)) * sure; }
      else { const crowd = eyes.near(n.x, n.z, 13, q => !q.firm && !!q.def && !eyes.book(q).air), hp = crowd.reduce((s, q) => s + eyes.book(q).hp * q.hp, 0); if (crowd.length < 3) continue; v = crowd.reduce((s, q) => s + eyes.book(q).price, 0) * clamp(hit * 3 / Math.max(1, hp), 0, 1) * (dist(n, me.home) < 130 ? 1.6 : 1); }
      const risk = this.flak(from, n) / force, loss = cost * clamp(risk * 0.8, 0, 1); if (risk > (t.trade === 'frame' ? 1 : 0.6) * bold || v < loss * 1.3 / bold) continue;
      const score = (v - loss * 0.7 / bold) / (180 + dist(from, n)) * (0.75 + sim.rng() * 0.5); if (score > most) { most = score; best = n; }
    }
    return best;
  }
  /** Guns that reach the straight way there, the goal counted double. */
  flak(a, b) { const { eyes } = this.me, steps = Math.ceil(dist(a, b) / 16); let sum = eyes.at(eyes.sky, b); for (let i = 1; i <= steps; i++) sum += eyes.at(eyes.sky, { x: a.x + (b.x - a.x) * i / steps, z: a.z + (b.z - a.z) * i / steps }) * 0.25; return sum; }

  /** Off they go, in a bend if the straight way leads over flak. */
  go(units, goal, from) {
    const { me } = this, size = me.sim.map.size, c = middle(units), d = dist(c, goal) || 1, side = { x: -(goal.z - c.z) / d, z: (goal.x - c.x) / d }; let via = null, least = this.flak(c, goal) * 0.8 - 4;
    for (const s of [-0.5, -0.28, 0.28, 0.5]) { const p = { x: clamp((c.x + goal.x) / 2 + side.x * d * s, 12, size - 12), z: clamp((c.z + goal.z) / 2 + side.z * d * s, 12, size - 12) }, v = this.flak(c, p) + this.flak(p, goal) - me.eyes.at(me.eyes.sky, p); if (v < least) { least = v; via = p; } }
    if (!via) return me.order('attack', units, { target: goal.id });
    return me.order('move', units, via) && me.order('attack', units, { target: goal.id, queue: true });
  }

  /** With fighters about, half of ours go along. */
  escort(list, goal) {
    const { me } = this, { eyes } = me, known = eyes.near(goal.x, goal.z, 200, n => !!n.def && eyes.book(n).trade === 'hunter').length, some = list.filter(u => !u.engage && u.hp > u.maxHp * 0.5); if (!known || some.length < 4) return;
    me.order('attackMove', some.slice(0, Math.ceil(some.length / 2)), { x: goal.x, z: goal.z });
  }

  /** A flight that is out: on to the next thing while it can, home when it is thin or hurt. */
  run(f) {
    const { me } = this, { sim, eyes } = me, units = f.ids.map(id => sim.units.get(id)), hp = units.reduce((s, u) => s + u.hp / u.maxHp, 0) / units.length, c = nearestTo(middle(units), units);
    if (units.some(u => u.orders.length) && sim.time - f.since < 150 && hp > 0.45) return;
    const next = hp > 0.55 && sim.time - f.since < 110 && this.pick(units, c); f.since = next ? f.since : -999;
    if (next && dist(next, c) < 150 && me.order('attack', units, { target: next.id })) { f.goal = { x: next.x, z: next.z, id: next.id }; return; }
    if (me.order('move', units, { x: me.home.x, z: me.home.z })) f.ids = [];
  }
}
