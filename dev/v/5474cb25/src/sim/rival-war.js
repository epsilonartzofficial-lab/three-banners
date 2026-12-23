// The army on the ground. Whoever is new waits at the rally point. From there groups set out: small ones that look for drills without
// guards, and big ones that go where much stands and little guards it. Every fight is reckoned before it is taken, again on the way, and
// again while it lasts. A group is a plain list of ids with a goal, a way and a leg of that way.
//
//   squad = { id, kind: 'main' | 'raid', ids, state: 'march' | 'back' | 'home', goal: { x, z, id }, path, leg, legAt, since, worth, odds, ... }
import { dist, middle, value, nearestTo } from './commander.js';
import { openAt, plainly, spread, follow, walk, cellAt, STEP, FAR } from './rival-land.js';
import { PATCH } from './rival-eyes.js';
import { clamp } from './util.js';

const CLOSE = 46;                       // this near to its middle somebody counts as being with his group
const EARSHOT = 66;                     // enemies this near to it are part of the fight

export class War {
  constructor(me) {
    this.me = me;
    this.squads = []; this.number = 0; this.turn = 0;
    this.last = 0;                       // when the last big attack set out
    this.lastRaid = 0;
    this.upper = 0;                      // how much stronger than the others he thinks he is, 0 is even
    this.fled = [];                      // { x, z, until }: where a group turned back lately
    this.lesson = 0; this.taught = -999; // what the next march has to be worth after one was beaten, and since when
  }

  forget(id) { for (const q of this.squads) { const i = q.ids.indexOf(id); if (i >= 0) q.ids.splice(i, 1); } }
  members(q) { const { sim, index } = this.me, out = []; for (const id of q.ids) { const u = sim.units.get(id); if (u && !u.dead && u.owner === index) out.push(u); } return out; }
  /** Everybody who belongs to no group. */
  free(r) { const out = new Set(); for (const q of this.squads) for (const id of q.ids) out.add(id); return r.men.filter(u => !out.has(u.id)); }
  hands(units) { return units.map(u => ({ b: this.me.read(u.def.id), n: Math.sqrt(u.hp / u.maxHp) })); }
  might(units) { let s = 0; for (const u of units) s += this.me.read(u.def.id).might * Math.sqrt(u.hp / u.maxHp); return s; }
  wealth(r) { return value(r.men) + value(r.planes); }
  reach(units) { let s = 0, n = 0; for (const u of units) { const b = this.me.read(u.def.id); if (b.down && !b.lob) { s += b.reach; n++; } } return n ? s / n : 30; }

  /** The middle of the thick of a group, not of a line that is drawn out over half the map. */
  heart(units) {
    let c = middle(units); for (let i = 0; i < 2; i++) { const near = units.filter(u => dist(u, c) < CLOSE + 14); c = near.length ? middle(near) : nearestTo(c, units); }
    return { x: c.x, z: c.z };
  }

  // -------------------------------------------------------------- the pool

  gather() {
    const { me } = this, { sim } = me, r = me.roster();
    for (const q of this.squads) {
      const units = this.members(q); q.ids = units.map(u => u.id); if (q.kind !== 'main' || q.told) continue;
      // a march that was beaten teaches him something: for some minutes the next one has to be half as big again
      if (value(units) < q.worth * 0.3) { q.told = true; this.lesson = q.worth * 1.5; this.taught = sim.time; }
    }
    this.squads = this.squads.filter(q => q.ids.length); this.fled = this.fled.filter(f => f.until > sim.time);
    // two groups that have met on the same way go on as one
    for (const a of this.squads) for (const b of this.squads) {
      if (a.id >= b.id || a.kind !== b.kind || a.state !== 'march' || b.state !== 'march' || a.kind === 'raid') continue;
      const ma = this.members(a), mb = this.members(b); if (!ma.length || !mb.length || dist(this.heart(ma), this.heart(mb)) > 40 || dist(a.goal, b.goal) > 90) continue;
      a.ids.push(...b.ids); a.worth += b.worth; b.ids = [];
    }
    this.squads = this.squads.filter(q => q.ids.length);
    const idle = this.free(r).filter(u => !me.guard.holds(u) && !(u.orders.length && u.orders[0].type === 'attack')); if (idle.length) me.send(idle, me.rally.x, me.rally.z, 'attackMove', 18);
  }

  /** 0..1, from minute 24 to 36. Two equal sides could trade outposts for ever, so in the end he puts everything on one march to their home and sees it through. */
  finale() { return clamp((this.me.minute() - 24) / 12, 0, 1); }

  /**
   * The last card. Whoever stands at home has his guns and his Frame on his side, so two equals could beat each other back for ever. After
   * three quarters of an hour his own Frame goes along with the big march: that decides it, one way or the other. Earlier where the
   * last factory has to fall, for that takes its time.
   */
  stake() { const { frame } = this.me.roster(); return this.me.minute() > (this.me.sim.setup.rule === 'frame' ? 46 : 38) && frame && frame.hp > frame.maxHp * 0.6 && !this.leads(frame) ? frame : null; }
  leads(u) { return this.squads.some(q => q.state === 'march' && q.ids.includes(u.id)); }

  /** 1 as a rule, more while a big march of his is at their doors: then the aircraft go in with it, for flak cannot shoot at everything at once. */
  storm() { return this.squads.some(q => q.kind === 'main' && q.state === 'march' && q.at && dist(q.at, q.goal) < 150 && this.me.doors.some(d => dist(d, q.goal) < 130)) ? 1.5 + this.finale() * 2.5 : 1; }

  // -------------------------------------------------------------- where to

  /**
   * Places worth going to, the best first: { x, z, id, value, ratio, frame }. What stands there, what guards it as far as he knows, who may
   * come to help, and how far it is. `units` are who would go, `from` where they are.
   */
  targets(units, from, raid = false) {
    const { me } = this, { eyes, land, sim } = me, spots = [], ours = this.hands(units), strength = this.might(units), belief = eyes.belief(this.might(me.roster().men)), field = plainly(land, me.rally.x, me.rally.z), atHome = dist(from, me.rally) < 60;
    const far = p => { if (!atHome) return dist(from, p) * 1.25; const k = field ? openAt(land, p.x, p.z) : -1; return k >= 0 && field[k] < FAR ? field[k] * STEP / 10 : Infinity; };
    const care = { drill: 2.4, works: 1.5, power: 1.2, builder: 1.5 };
    for (const n of [...eyes.notes.values()].sort((a, b) => eyes.book(b).price - eyes.book(a).price || a.id - b.id)) {
      const b = eyes.book(n), frame = b.trade === 'frame'; if (!n.def || (!n.firm && !frame)) continue;
      const v = (frame ? (sim.setup.rule === 'frame' ? 1700 : 700) : Math.max(30, b.price * (care[b.trade] || (b.down ? 0.5 : 0.9)))) * (n.built < 1 ? 0.5 : 1);
      const s = spots.find(q => Math.hypot(q.x - n.x, q.z - n.z) < 38); if (s) { s.value += v; if (frame) { s.frame = true; s.x = n.x; s.z = n.z; s.id = n.id; } } else if (spots.length < 24) spots.push({ x: n.x, z: n.z, id: n.id, value: v, frame });
    }
    if (raid) for (const s of this.likely()) if (!spots.some(q => dist(q, s) < 38)) spots.push({ x: s.x, z: s.z, id: 0, value: 90, frame: false, seam: true });
    // nobody has seen their home yet: something will be there
    if (!raid) for (const d of me.doors) if (eyes.at(eyes.looked, d) < 0 && !spots.some(s => dist(s, d) < 60)) spots.push({ x: d.x, z: d.z, id: 0, value: 900, frame: false });
    if (!spots.length) { const s = this.search(from); if (s) spots.push(s); }
    const last = raid ? 0 : this.finale(); if (last > 0) for (const d of me.doors) { const s = spots.find(q => dist(q, d) < 70); if (s) s.value += 1700 * last; else spots.push({ x: d.x, z: d.z, id: 0, value: 1700 * last, frame: false }); }
    const usual = me.usual()[0], out = [], frames = [...eyes.notes.values()].filter(n => eyes.book(n).trade === 'frame');
    for (const s of spots) {
      const d = far(s); if (!(d < Infinity)) continue;
      const list = eyes.near(s.x, s.z, 62, n => eyes.armed(n) && !eyes.book(n).air), known = list.reduce((sum, n) => sum + (n.firm ? 0 : eyes.weigh(n)), 0);
      // of those he does not see there most will come to help, close to their home nearly all. A raid is gone before they are there
      const door = Math.min(...me.doors.map(p => dist(p, s))), away = Math.max(0, belief.all - known) * (door < 90 ? 0.95 : door < 200 ? 0.75 : 0.5), help = raid ? Math.min(away * 0.12, strength * 0.5) : away, theirs = eyes.hands(list);
      if (usual && help > 0) theirs.push({ b: usual.b, n: help / Math.max(1, usual.b.might) });
      // everybody has a Frame, and it stands at home until somebody has seen it elsewhere. It is worth a dozen tanks
      const lord = frames.length ? (frames.some(n => dist(n, s) >= 62 && dist(n, s) < 140) ? 0.6 : 0) : door < (raid ? 50 : 90) ? 0.9 : door < 150 && !raid ? 0.4 : 0; if (me.lord && lord > 0) theirs.push({ b: me.read(me.lord), n: lord * (raid ? 0.3 : 1) });
      const ratio = Math.min(9, eyes.odds(ours, theirs)), fled = this.fled.some(f => dist(f, s) < 60) ? 0.6 : 1;
      out.push({ ...s, ratio, far: d, score: Math.sqrt(s.value) * Math.min(ratio, 2.6) * fled * (s.frame && sim.setup.rule === 'frame' ? 1 + Math.max(0, this.upper) + last * 3 : 1) * (0.8 + sim.rng() * 0.4) / (raid ? 90 + d : 170 + d) });
    }
    return out.sort((a, b) => b.score - a.score);
  }

  /** The seams are on every map, and everybody takes the ones close to his home first: there a drill is likely, also when nobody has looked. */
  likely() {
    const { me } = this, { eyes, sim } = me, out = [];
    for (const d of me.doors) for (const s of sim.map.seams.filter(s => dist(s, d) < dist(s, me.home) * 0.9).sort((a, b) => dist(a, d) - dist(b, d)).slice(0, 4 + Math.floor(me.minute()))) if (dist(s, d) > 26 && sim.time - eyes.at(eyes.looked, s) > 100 && !out.includes(s)) out.push(s);
    return out;
  }

  /** Nothing is left that he knows of: the open ground nobody of his has looked at for the longest time. */
  search(from) {
    const { me } = this, { eyes, land, sim } = me; let best = null, most = -Infinity;
    for (let k = 0; k < eyes.looked.length; k++) {
      const p = eyes.middle(k); if (p.x > land.size - 12 || p.z > land.size - 12 || !land.open[cellAt(land, p.x, p.z)]) continue;
      const age = Math.min(600, sim.time - eyes.looked[k]), v = age - dist(p, from) * 0.6; if (age > 45 && v > most && walk(land, p, me.home) < Infinity) { most = v; best = p; }
    }
    return best && { x: best.x, z: best.z, id: 0, value: 200, frame: false, search: true };
  }

  /** A way there that keeps out of the reach of known guns as far as that is worth the walk, past places where he lost people, and not always the same. */
  way(from, to, strength, care = 1) {
    const { me } = this, { land, eyes, sim, level } = me, goal = openAt(land, to.x, to.z); if (goal < 0) return null;
    const { n } = land, toll = new Float32Array(n * n), k1 = 46 * care * (0.25 + level.wits) / (strength + 90), blots = [];
    for (let i = 0; i < 6; i++) blots.push({ x: sim.rng() * land.size, z: sim.rng() * land.size, h: 4 + sim.rng() * 13 });
    const m = eyes.n, blot = new Float32Array(m * m);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const x = (i + 0.5) * PATCH, z = (j + 0.5) * PATCH, k = j * m + i; let t = eyes.ground[k] * k1 + eyes.burnt[k] * 0.04 * care; for (const b of blots) if (Math.abs(b.x - x) + Math.abs(b.z - z) < 95) t += b.h; blot[k] = t; }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) toll[j * n + i] = blot[Math.min(m - 1, j >> 1) * m + Math.min(m - 1, i >> 1)] | 0;
    return follow(land, spread(land, goal, toll), from, to, 60);
  }

  // -------------------------------------------------------------- every few seconds: who goes where

  plan() {
    const { me } = this, { sim, who, level, eyes } = me, { time } = sim, r = me.roster(), all = this.might(r.men), belief = eyes.belief(all), m = me.minute();
    this.upper = clamp(all / (belief.all + 60) - 1, -1, 2);
    const first = level.first * who.first; if (time < first * 0.7 || me.hands < 1) return;
    const free = this.free(r).filter(u => !me.guard.holds(u) && u.hp > u.maxHp * 0.45 && dist(u, me.rally) < 75), busy = me.guard.hot > 0;
    if (this.raid(r, free, first)) return;
    if (time < first || (busy && !who.flow)) return;
    // their army has just been broken before his eyes: now or never, before they have a new one
    const open = eyes.fell > all * 0.45 && all > 400 && level.wits > 0.4;
    // one group after the other into the same guns is how armies are lost: the next one takes its time
    if (!open && time - this.last < (who.flow ? 32 : 70) * level.think && this.upper < 1.4 && this.number) return;
    // the longer he has waited the less he asks for, so that no war stands still
    const since = time - Math.max(this.last, first - 60), bored = clamp((since - 100) / 380, 0, 1), late = clamp((m - 18) / 30, 0, 0.45) + this.finale() * 0.4, going = this.squads.filter(q => q.kind === 'main' && q.state === 'march');
    const cap = me.limit('most') * 0.55, small = (who.least[0] + who.least[1] * m) * (1 - 0.45 * bored);
    // one great march does more than five small ones: he waits until most of them are together, and later on nearly all
    const whole = value(r.men) * Math.min(0.85, (who.flow ? 0.4 : 0.55) + clamp((m - 20) / 60, 0, 0.2) + this.finale() * 0.25), learnt = open ? 0 : this.lesson * (1 - clamp((time - this.taught - 150) / 200, 0, 1)), need = Math.min(cap, Math.max(small, whole, learnt));
    const men = this.party(free), lead = this.stake(); if (value(men) < need || going.length > (who.flow ? 4 : 2) + Math.max(0, this.upper)) return;
    if (lead) men.push(lead);
    const nerve = level.nerve * who.nerve * (1 - 0.5 * bored) * (1 - late) * (this.mateMarches() ? 0.8 : 1) * (sim.rng() * 0.2 + 0.9);
    const list = this.targets(men, me.rally).filter(t => t.ratio >= nerve || (bored >= 1 && t.ratio > nerve * 0.7)); if (!list.length) return;
    // while one group is out the next goes to the same place, or, when he is the stronger one, somewhere else at the same time
    const joined = going.length && this.upper < 0.5 && list.find(t => going.some(q => dist(q.goal, t) < 60)), goal = joined || (going.length && list.find(t => !going.some(q => dist(q.goal, t) < 90))) || this.withMates(list) || list[0];
    if (this.launch('main', men, goal)) this.last = time;
  }

  /** Who goes on a big march: everybody, but flak only as far as there are aircraft about. */
  party(all) {
    const { me } = this, { level } = me, free = level.most ? all.slice(0, Math.max(3, Math.ceil(all.length * 0.7))) : all, flak = free.filter(u => me.read(u.def.id).trade === 'flak'), rest = free.filter(u => !flak.includes(u)); if (!rest.length) return [];
    const some = me.eyes.flew ? Math.min(flak.length, Math.ceil(rest.length * 0.25)) : 0; return rest.concat(flak.slice(0, some));
  }

  /** Small groups after things that nobody guards. */
  raid(r, free, first) {
    const { me } = this, { sim, who, level, eyes } = me, { time } = sim, out = this.squads.filter(q => q.kind === 'raid').length; if (out >= who.raids || time - this.lastRaid < 24 * level.think || time < first * 0.8) return false;
    const fast = free.filter(u => ['runner', 'line'].includes(me.read(u.def.id).trade) && u.hp > u.maxHp * 0.6).sort((a, b) => b.def.speed - a.def.speed || a.id - b.id), men = []; let worth = 0;
    const want = who.party * (1 + me.minute() * 0.06), rest = value(free);
    for (const u of fast) { if (worth >= want) break; men.push(u); worth += u.def.cost.alloy; }
    if (worth < want || (who.raids < 3 && rest - worth < want)) return false;
    const list = this.targets(men, me.rally, true).filter(t => (t.id || t.seam) && t.ratio >= Math.max(1.15, level.nerve) && !this.squads.some(q => q.kind === 'raid' && dist(q.goal, t) < 70)); if (!list.length) { this.lastRaid = time - 14; return false; }
    if (!this.launch('raid', men, list[0])) return false;
    this.lastRaid = time; return true;
  }

  launch(kind, men, goal) {
    const { me } = this, { sim } = me, from = this.heart(men), path = this.way(from, goal, this.might(men), kind === 'raid' ? 2.2 : 1); if (!path) return false;
    this.squads.push({ id: ++this.number, kind, ids: men.map(u => u.id), state: 'march', goal: { x: goal.x, z: goal.z, id: goal.id }, path, leg: 0, legAt: sim.time, since: sim.time, worth: value(men), odds: 9, aim: 0, aimAt: 0, siege: 0, far: goal.far || 0, stuck: 0 });
    return true;
  }

  // -------------------------------------------------------------- friends

  mates() { const { me } = this, { sim, index } = me; return sim.controllers.filter(c => c !== me && c.war && c.eyes && !sim.diplomacy.hostile(index, c.index)); }
  /** Friends tell each other when they march. */
  mateMarches() { return this.mates().some(c => c.war.squads.some(q => q.kind === 'main' && q.state === 'march')); }
  withMates(list) { const goals = this.mates().flatMap(c => c.war.squads.filter(q => q.kind === 'main' && q.state === 'march').map(q => q.goal)); return list.find(t => goals.some(g => dist(g, t) < 80)); }

  // -------------------------------------------------------------- leading a group, one of them at a time

  lead() {
    const { me } = this, { sim } = me; if (!this.squads.length || me.hands < 1) return;
    const q = this.squads[this.turn++ % this.squads.length], units = this.members(q); if (!units.length) { q.ids = []; return; }
    const c = this.heart(units); q.at = c;
    if (q.state !== 'march') return this.return(q, units, c);
    const { eyes, level, who } = me, near = units.filter(u => dist(u, c) < CLOSE + units.length * 0.5), foes = eyes.near(c.x, c.z, EARSHOT, n => eyes.armed(n) && !eyes.book(n).air && (n.firm || sim.time - n.at < 6)), live = foes.filter(n => eyes.now(n) || n.firm);
    q.odds = foes.length ? eyes.odds(this.hands(near), eyes.hands(foes)) : 9;
    const reach = this.reach(near), touch = live.some(n => dist(n, c) < Math.max(reach, eyes.book(n).reach) + 14 && !(n.firm && dist(n, c) > eyes.book(n).reach + 14));
    // is it still a good idea? Whoever has the enemy Frame before him and nearly down sees it through
    const prey = eyes.near(c.x, c.z, 60, n => eyes.book(n).trade === 'frame')[0], done = prey && prey.hp < 0.4 && q.odds > 0.25, limit = who.stay * (0.35 + 0.65 * level.wits) * (q.kind === 'raid' ? 1.15 : 1 - clamp((me.minute() - 20) / 25, 0, 0.5) - this.finale() * 0.35);
    if (foes.length && !done && q.odds < (touch ? limit : Math.max(limit, (0.4 + 0.55 * level.wits) * (1 - clamp((me.minute() - 20) / 30, 0, 0.4) - this.finale() * 0.4)))) { this.fled.push({ x: q.goal.x, z: q.goal.z, until: sim.time + 100 }); return this.turnBack(q, units); }
    if (touch) return this.fight(q, near, units, c, live, reach, prey);
    this.walk(q, units, c, foes);
  }

  walk(q, units, c, foes) {
    const { me } = this, { sim, eyes } = me, { time } = sim, p = q.path[Math.min(q.leg, q.path.length - 1)], last = q.leg >= q.path.length - 1, room = 16 + Math.sqrt(units.length) * 4, there = units.filter(u => dist(u, p) < room + 12).length / units.length;
    // siege guns take apart what cannot answer while the others wait out of its reach
    if (q.kind === 'main' && this.siege(q, units, c)) return;
    if (there > 0.85 || (dist(c, p) < room && (there > 0.7 || time - q.legAt > 14))) {
      if (last) return this.arrive(q, units, c);
      q.leg++; q.legAt = time; q.stuck = 0; const n = q.path[q.leg]; me.order('attackMove', units, { x: n.x, z: n.z }); return;
    }
    // the longest a leg may take before he takes another way
    if (time - q.legAt > 75) { q.stuck++; q.legAt = time; const path = q.stuck < 3 && this.way(c, q.goal, this.might(units), 0.6); if (path) { q.path = path; q.leg = 0; } else this.turnBack(q, units); return; }
    me.send(units, p.x, p.z, 'attackMove', room);
  }

  /** Lobbed shells reach further than most guns in the ground. As long as nobody comes out to stop it the rest of the group keeps back. */
  siege(q, units, c) {
    const { me } = this, { sim, eyes, level } = me, { time } = sim, long = units.filter(u => { const b = me.read(u.def.id); return b.lob && dist(u, c) < 70; }); if (long.length < 2 || level.wits < 0.4) return false;
    const guns = eyes.near(c.x, c.z, 110, n => n.firm && eyes.armed(n) && eyes.book(n).reach < me.read(long[0].def.id).reach - 5 && !eyes.book(n).near); if (!guns.length) return false;
    const g = nearestTo(c, guns), b = eyes.book(g); if (!q.siege) q.siege = time; if (time - q.siege > 80) return false;
    if (time - q.aimAt < 3.5) return true;
    q.aimAt = time; const d = dist(c, g) || 1, stand = b.reach + 9, rest = units.filter(u => !long.includes(u));
    me.order('attack', long.filter(u => u.orders[0]?.target !== g.id), { target: g.id }); if (d < stand - 4 || d > stand + 14) me.send(rest, g.x + (c.x - g.x) / d * stand, g.z + (c.z - g.z) / d * stand, 'attackMove', 6);
    q.legAt = time; return true;
  }

  /** Everybody at it. One thing at a time goes down faster, so now and then he points at one. */
  fight(q, near, units, c, live, reach, prey) {
    const { me } = this, { sim, eyes, level } = me, { time } = sim, lost = units.filter(u => !near.includes(u) && dist(u, c) < 120 && !u.engage), close = nearestTo(c, live);
    q.legAt = time;
    if (q.kind === 'main' && !live.some(n => !n.firm && eyes.now(n)) && this.siege(q, units, c)) return;
    if (lost.length && time - (q.called || 0) > 5) { q.called = time; me.send(lost, c.x, c.z, 'attackMove', 14); }
    const slack = near.filter(u => !u.orders.length && !u.engage); if (slack.length > near.length * 0.3 && close) { me.order('attackMove', slack, { x: close.x, z: close.z }); return; }
    if (time - q.aimAt < 2.2 + (1 - level.wits) * 5 || level.wits < 0.35 || me.hands < 2) return;
    let best = null, most = 0;
    for (const n of live.concat(prey ? [prey] : [])) {
      if (!eyes.now(n) && !n.firm) continue;
      const b = eyes.book(n), d = dist(n, c); if (d > reach + 22) continue;
      const left = Math.max(40, b.hp * n.hp), v = (b.trade === 'frame' ? (q.odds > 1.1 ? 260 : 60) : 30 + b.might * (b.lob || b.dome ? 1.3 : 1)) / Math.sqrt(left) / (1 + d / 60); if (v > most) { most = v; best = n; }
    }
    q.aimAt = time; if (!best || best.id === q.aim) return;
    const hit = near.filter(u => { const b = me.read(u.def.id); return b.down && !b.lob && dist(u, best) < b.reach + 16; }).slice(0, 14); if (hit.length < 3) return;
    const p = q.path[Math.min(q.leg, q.path.length - 1)];
    if (me.order('attack', hit, { target: best.id })) { q.aim = best.id; me.order('attackMove', hit, { x: p.x, z: p.z, queue: true }); }
  }

  /** The goal is reached. What stands here comes down first, and then he looks for the next thing in reach. */
  arrive(q, units, c) {
    const { me } = this, { eyes, sim, level, who } = me, left = eyes.near(q.goal.x, q.goal.z, 54, n => n.firm || eyes.book(n).trade === 'frame' || eyes.book(n).trade === 'builder');
    if (left.length) {
      const care = n => dist(n, c) - (eyes.book(n).trade === 'frame' ? 60 : 0) - (eyes.book(n).trade === 'drill' ? 14 : 0) - (eyes.book(n).down ? 30 : 0), n = left.reduce((a, b) => (care(b) < care(a) ? b : a));
      const idle = units.filter(u => !(u.orders[0]?.type === 'attack' && sim.units.has(u.orders[0].target)) && !u.engage); if (!idle.length) return;
      const t = sim.units.get(n.id); if (t && sim.intel.level(me.index, t) >= 1 && me.order('attack', idle.filter(u => me.read(u.def.id).down), { target: n.id })) { me.send(idle.filter(u => !me.read(u.def.id).down), c.x, c.z, 'move', 10); return; }
      me.send(idle, n.x, n.z, 'attackMove', 8); return;
    }
    if (units.length < 2 || value(units) < q.worth * 0.3 * (1 - this.finale())) return this.turnBack(q, units);
    const nerve = q.kind === 'raid' ? Math.max(1.1, level.nerve) : level.nerve * who.nerve * 0.8, next = this.targets(units, c, q.kind === 'raid').find(t => t.ratio > nerve && dist(t, q.goal) > 10 && (t.id || t.seam || q.kind === 'main')), path = next && this.way(c, next, this.might(units), q.kind === 'raid' ? 2 : 0.8);
    if (!path) return this.turnBack(q, units);
    q.goal = { x: next.x, z: next.z, id: next.id }; q.path = path; q.leg = 0; q.legAt = sim.time; q.siege = 0;
  }

  turnBack(q, units) { const { me } = this; q.state = 'back'; q.since = me.sim.time; me.order('move', units, { x: me.rally.x, z: me.rally.z }); }
  /** On the way home, or called there to help. */
  return(q, units, c) {
    const { me } = this, { sim } = me;
    if (dist(c, me.rally) < 52 || sim.time - q.since > 100) { q.ids = []; q.told = true; return; }
    const type = q.state === 'home' ? 'attackMove' : 'move', late = units.filter(u => !u.orders.length && !u.engage); if (late.length) me.order(type, late, { x: me.rally.x, z: me.rally.z });
  }
  /** Home needs them. */
  recall(q) { const { me } = this, units = this.members(q); q.state = 'home'; q.since = me.sim.time; me.order('attackMove', units, { x: me.rally.x, z: me.rally.z }); }
}
