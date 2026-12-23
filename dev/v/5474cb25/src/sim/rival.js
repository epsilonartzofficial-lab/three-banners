// The computer in a skirmish. He starts with one Frame like everybody else and plays by the same rules: every order goes through
// sim.issue, a few a second, and he knows only what his eyes and his radar have told him.
//
//   rival-land.js   the ground: which way round         rival-book.js    what a machine is good for
//   rival-eyes.js   what he has seen, and his maps       rival-works.js   building, alloy and power, factories
//   rival-war.js    the army: where, when, how many      rival-guard.js   defence, the Frame, scouts       rival-wings.js  aircraft
//
// Who he is stands in data/minds.js, how good he is in data/skirmish.js. In here is what they share: his clock, his hands, the places he
// thinks in, and one list of what he owns. All he keeps is plain data, so a battle can be put away and taken up again (snapshot.js).
import { DEFS, buildList } from '../data/units.js';
import { MINDS, MIND_IDS } from '../data/minds.js';
import { LEVELS } from '../data/skirmish.js';
import { Commander, dist } from './commander.js';
import { landOf, plainly, follow, walk, cellAt, openAt, STEP } from './rival-land.js';
import { read } from './rival-book.js';
import { Eyes } from './rival-eyes.js';
import { Works } from './rival-works.js';
import { War } from './rival-war.js';
import { Guard } from './rival-guard.js';
import { Wings } from './rival-wings.js';

/** What he looks after, how often in seconds, and how much thought it takes. A tick has room for so much thought, so that no tick is long: what has waited longest goes first. */
const JOBS = [
  ['look', 0.8, 0], ['alarm', 0.6, 1], ['frame', 0.6, 0], ['paint', 1.2, 3], ['lead', 0.3, 0], ['build', 1, 2], ['feed', 0.8, 1], ['fly', 0.9, 1],
  ['gather', 1.6, 1], ['plan', 2.6, 2], ['improve', 2.4, 0], ['scout', 2.2, 1], ['weigh', 5, 1], ['learn', 30, 1],
];
const ROOM = 3;                      // thought in one tick
const FULL = 5;                      // orders a hand can save up

export class Rival extends Commander {
  constructor(sim, index, difficulty) {
    super(sim, index, difficulty);
    const { setup, map } = sim, seat = setup.players[index], wanted = MIND_IDS.includes(seat.mind) ? MINDS[seat.mind] : null;
    this.mind = wanted ? wanted.id : MIND_IDS[Math.floor(sim.rng() * MIND_IDS.length)];
    this.level = { ...LEVELS.marshal, ...this.level };
    this.hands = 1; this.given = 0;
    this.wakes = 1.5 * this.level.think;
    this.shelf = new Map();                                   // what he knows about every machine, see read()
    this.prior = [];
    const at = seat.start || sim.unitsOf(index)[0] || { x: map.size / 2, z: map.size / 2 };
    this.home = { x: at.x, z: at.z };
    this.doors = [];                                          // where the others may live
    this.lanes = null; this.settle();
    this.eyes = new Eyes(this); this.works = new Works(this); this.war = new War(this); this.guard = new Guard(this); this.wings = new Wings(this);
    this.list = null;
    this.learn();
  }

  /** His character. Asked for every time, so that a kept battle takes the newer numbers. */
  get who() { return MINDS[this.mind] || MINDS.general; }
  get land() { return landOf(this.sim.map); }
  minute() { return this.sim.time / 60; }
  /** How much of something his level allows by now. After twenty minutes even a careful one lets go: every war has to end. */
  limit(what) { const l = this.level[what], m = this.minute(); return l ? l[0] + l[1] * m * (1 + Math.max(0, m - 20) * 0.12) : Infinity; }
  out() { return !!this.sim.mission?.out?.[this.index] || !!this.sim.mission?.ending; }

  tick() {
    const { sim } = this;
    this.hands = Math.min(FULL, this.hands + this.level.orders * 0.1);
    if (sim.time < this.wakes || this.out()) return;
    this.list = null; let room = ROOM; const due = [];
    for (const job of JOBS) { const at = this.clocks[job[0]] ?? (this.clocks[job[0]] = sim.time + sim.rng() * job[1]); if (sim.time >= at) due.push({ job, late: (sim.time - at) / job[1] }); }
    for (const { job: [name, every, weight] } of due.sort((a, b) => b.late - a.late)) {
      if (weight > room) continue;
      room -= weight; this.clocks[name] = sim.time + every * (name === 'learn' ? 1 : this.level.think) * (0.85 + sim.rng() * 0.3);
      this[name]();
    }
    this.list = null;                                         // units come and go: nobody keeps this list
  }

  look() { this.eyes.look(); }
  paint() { this.sim.mission.out?.forEach((at, i) => { if (at) this.eyes.drop(i); }); this.eyes.paint(this.own()); this.settle(); }
  build() { this.works.build(); }
  feed() { this.works.feed(); }
  improve() { this.works.improve(); this.guard.help(this.roster()); }
  weigh() { this.works.weigh(); }
  alarm() { this.guard.watch(); }
  frame() { this.guard.frame(); }
  scout() { this.guard.scout(); }
  gather() { this.war.gather(); }
  plan() { this.war.plan(); }
  lead() { this.war.lead(); }
  fly() { this.wings.fly(); }

  // -------------------------------------------------------------- his hands

  /** One command costs one movement of the hand, however many machines it is for. With no hand free nothing happens, and he tries again. */
  order(type, units, extra) {
    if (this.hands < 1 || !super.order(type, units, extra)) return false;
    this.hands--; this.given++;
    return true;
  }
  handedOver(u, from) { if (from === this.index) { this.war.forget(u.id); this.wings.forget(u.id); this.works.lose(u); } }

  // -------------------------------------------------------------- what he knows about machines

  read(id) { let b = this.shelf.get(id); if (!b) this.shelf.set(id, b = read(DEFS[id])); return b; }
  /** Numbers may change while a battle runs (toolkit, a newer version), so the book is opened anew now and then. */
  learn() {
    this.shelf.clear();
    // everything his people could ever build, from the Frame on. What he expects from a stranger is what he would build himself
    const seen = new Set(), todo = Object.values(DEFS).filter(d => d.faction === this.faction && d.tags.includes('command')).map(d => d.id);
    while (todo.length) { const id = todo.pop(), d = DEFS[id]; if (!d || seen.has(id)) continue; seen.add(id); todo.push(...buildList(d, this.player.unlocked).filter(q => DEFS[q])); if (d.upgradeTo) todo.push(d.upgradeTo); }
    const all = [...seen].filter(id => DEFS[id]), cheapest = trade => all.filter(id => this.read(id).trade === trade).sort((a, b) => this.read(a).price - this.read(b).price || (a < b ? -1 : 1))[0];
    this.can = all; this.lord = all.find(id => this.read(id).trade === 'frame') || '';
    this.prior = [['line', 0.6], ['runner', 0.2], ['gun', 0.2]].map(([t, n]) => ({ id: cheapest(t), n })).filter(q => q.id);
  }
  /** What this builder or factory can make. */
  builds(u) { return buildList(u.def, this.player.unlocked).filter(id => DEFS[id]); }
  usual() { return this.prior.map(q => ({ b: this.read(q.id), n: q.n })); }
  knows(trade, test = null) { return this.can.some(id => this.read(id).trade === trade && (!test || test(this.read(id)))); }

  // -------------------------------------------------------------- the places he thinks in

  /** Who may live where, which way they would come, and where his own people gather. Everybody knows the ground and its starts, but not who took which. */
  settle() {
    const { sim, land } = this, { map, setup } = sim, starts = map.starts || [map.zones.playerBase, map.zones.varnBase], mates = setup.players.filter((p, i) => i === this.index || !this.sim.diplomacy.hostile(this.index, i));
    const empty = p => { if (!this.eyes) return false; const { eyes } = this; return eyes.at(eyes.looked, p) > 0 && ![...eyes.notes.values()].some(n => dist(n, p) < 80) && sim.time - eyes.at(eyes.looked, p) < 400; };
    const all = starts.filter(p => !mates.some(m => m.start && dist(m.start, p) < 30)), full = all.filter(p => !empty(p)), doors = full.length ? full : all;
    if (this.lanes && doors.length === this.doors.length) return;
    this.doors = doors.map(p => ({ x: p.x, z: p.z }));
    const field = plainly(land, this.home.x, this.home.z), way = p => (field ? follow(land, field, p, this.home, 1) || [] : []);
    const roads = this.doors.map(d => ({ d, road: way(d).reverse(), far: walk(land, d, this.home) })).sort((a, b) => a.far - b.far);
    // the roads out of his base stay free of buildings, the ones an army takes three cells wide, and so does the place where it gathers
    this.lanes = new Uint8Array(land.n * land.n);
    const near = map.seams.map(s => ({ s, far: walk(land, s, this.home) })).filter(q => q.far < 260);
    const road = roads[0]?.road || [], along = m => road.find(p => dist(p, this.home) >= m) || road[road.length - 1] || this.home;
    this.front = pick(along(42)); this.rally = pick(along(54)); this.far = roads[0]?.far || map.size;
    const clear = (p, r) => { for (let z = p.z - r; z <= p.z + r; z += STEP) for (let x = p.x - r; x <= p.x + r; x += STEP) if (x > 0 && z > 0 && x < land.size && z < land.size) this.lanes[cellAt(land, x, z)] = 1; };
    for (const { road } of roads) for (const p of road) { const d = dist(p, this.home); if (d < 180 && d > 18) clear(p, STEP); }
    for (const { s } of near) for (const p of way(s)) { const d = dist(p, this.home); if (d < 120 && d > 14) this.lanes[cellAt(land, p.x, p.z)] = 1; }
    clear(this.rally, STEP * 2);
    // a street every 40 metres, so that whatever leaves a factory finds its way out between the buildings, however many there are
    const hi = Math.floor(this.home.x / STEP), hj = Math.floor(this.home.z / STEP);
    for (let j = Math.max(0, hj - 14); j <= Math.min(land.n - 1, hj + 14); j++) for (let i = Math.max(0, hi - 14); i <= Math.min(land.n - 1, hi + 14); i++) if ((i - hi + 52) % 5 === 0 || (j - hj + 52) % 5 === 0) this.lanes[j * land.n + i] = 1;
    const d = dist(this.front, this.home) || 1; this.back = { x: this.home.x - (this.front.x - this.home.x) / d * 22, z: this.home.z - (this.front.z - this.home.z) / d * 22 };
  }
  /** Somewhere on the ground next to a point. */
  ground(p) { const k = openAt(this.land, p.x, p.z, 6); return k < 0 ? this.home : p; }

  // -------------------------------------------------------------- what he owns, looked through once a tick at most

  roster() {
    if (this.list) return this.list;
    const r = this.list = { own: this.own(), frame: null, builders: [], yards: [], sites: [], firm: [], men: [], scouts: [], planes: [], plans: [], count: {}, coming: {}, kinds: {} };
    const add = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
    for (const u of r.own) {
      const b = this.read(u.def.id), t = b.trade;
      if (u.built < 1) { r.sites.push(u); add(r.coming, t); continue; }
      add(r.count, t); add(r.kinds, u.def.id);
      for (const q of u.queue) { const k = this.read(q.def).trade; add(r.coming, k, q.count); add(r.kinds, q.def, q.count); }
      if (b.firm) { r.firm.push(u); if (t === 'works') r.yards.push(u); continue; }
      if (t === 'frame') r.frame = u;
      if (u.def.build) { r.builders.push(u); for (const o of u.orders) if (o.type === 'build' && !o.site) { r.plans.push({ u, o }); add(r.coming, this.read(o.def).trade); } }
      else if (t === 'scout' || t === 'eye') r.scouts.push(u);
      else if (b.air) r.planes.push(u);
      else if (t !== 'ship' && t !== 'other') r.men.push(u);                     // what he does not know how to use stays where it is
    }
    return r;
  }
  has(trade) { const r = this.roster(); return (r.count[trade] || 0) + (r.coming[trade] || 0); }
}

const pick = ({ x, z }) => ({ x, z });
