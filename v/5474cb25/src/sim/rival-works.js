// Alloy, power and everything that is built with them. A list of wishes in order of need, builders who are free, and a place for each
// wish. No role is named in here: what a thing is good for comes from rival-book.js, who can build it from
// the lists in data/units.js.
import { DEFS } from '../data/units.js';
import { CELL } from './map.js';
import { padCells } from './build.js';
import { dist, nearestTo } from './commander.js';
import { cellAt, walk } from './rival-land.js';
import { worthOf } from './rival-book.js';
import { clamp } from './util.js';

const REACH = 84;                        // how far around a place he looks for room
const SPOTS = [];                        // every step of the building grid around a point, the nearest first
for (let z = -REACH; z <= REACH; z += CELL) for (let x = -REACH; x <= REACH; x += CELL) { const d = Math.hypot(x, z); if (d <= REACH) SPOTS.push([x, z, d]); }
SPOTS.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
const TRIES = 90;                        // places looked at closely before he gives up for now
const SULK = 90;                         // seconds nobody builds where a builder was lost
const LEASH = 82;                        // how far from home the Frame goes to build something

export class Works {
  constructor(me) {
    this.me = me;
    this.draw = 0;                      // power asked for, smoothed: one busy moment is no reason to build another plant
    this.earn = 6;                      // alloy that comes in, smoothed the same way
    this.flow = 1;                      // and how much of what is asked for is there
    this.shunned = [];                  // { x, z, until }
    this.crew = new Map();              // builder id -> where it was last
    this.full = {};                     // trade -> until when there is no room for one
    this.flags = new Map();             // factory id -> which rally point it was told
    this.menu = new Map();              // def id -> how much he would like one
    this.scared = new Map();            // builder id -> until when it keeps away from work
    this.big = 0;                       // the giant he is raising
    this.roads = null;                  // how far every seam is from home and from the others
  }

  lose(u) { this.crew.delete(u.id); }
  /** Share of what he earns that may go into soldiers now. */
  share() { const { army, grown } = this.me.who, m = this.me.minute(); return army[0] + (army[1] - army[0]) * clamp((m - 2) / Math.max(1, grown - 2), 0, 1); }
  rich() { const { player: p } = this.me; return p.alloy / Math.max(1, p.capAlloy); }

  // -------------------------------------------------------------- once a second: who builds what

  build() {
    const { me } = this, { sim, player: p } = me, r = me.roster();
    this.earn += (p.inAlloy - this.earn) * 0.12; this.flow += (p.effAlloy - this.flow) * 0.15;
    this.draw += (p.upkeep + (p.wantPower - p.upkeep) * clamp(p.effAlloy + 0.1, 0.4, 1) - this.draw) * 0.1;
    this.watch(r);
    const free = r.builders.filter(u => !(this.scared.get(u.id) > sim.time) && (u !== r.frame || !(me.guard.busy() || me.war.leads(u))) && this.idle(u)); if (!free.length) return;
    const take = u => { const i = free.indexOf(u); if (i >= 0) free.splice(i, 1); };
    // a half-built thing nobody works on is the cheapest thing there is
    for (const site of r.sites) {
      if (!free.length || me.hands < 1) break;
      if (sim.time - site.touched < 4 || this.isShunned(site) || !this.calm(site, 1)) continue;
      const who = this.choose(free.filter(u => this.mayGo(u, site)), site); if (who && me.order('repair', [who], { target: site.id })) take(who);
    }
    let open = r.sites.length + r.plans.length, room = 2 + Math.floor(this.earn / 14);
    for (const want of this.wants(r).sort((a, b) => a.p - b.p)) {
      if (!free.length || me.hands < 1) break;
      if (!want.vital && (open >= room || p.effAlloy < 0.55)) continue;
      const got = this.start(want, free, r); if (!got) continue;
      take(got); open++;
    }
    for (const u of [...free]) if (me.hands >= 2 && this.help(u, r)) take(u);
  }

  /** Nothing to do, or only lending a hand, or just putting down the last plate. */
  idle(u) {
    const o = u.orders[0]; if (!o || o.type === 'guard') return true;
    if (u.orders.length > 1 || o.type !== 'build' || !o.site) return false;
    const site = this.me.sim.units.get(o.site); return !!site && (1 - site.built) * site.def.cost.time < u.def.build.power * 1.2;
  }
  mayGo(u, at) { return u !== this.me.roster().frame || dist(at, this.me.home) < LEASH; }
  isShunned(at) { const { time } = this.me.sim; return this.shunned.some(s => s.until > time && dist(s, at) < 34); }
  /** Nobody we know of could shoot there, as far as we know. `bold`: how many of our own guns make up for theirs. */
  calm(at, bold = 0) { const { eyes } = this.me, foe = eyes.at(eyes.ground, at); return foe <= 12 || foe < eyes.at(eyes.mine, at) * bold; }
  choose(list, at) { return nearestTo(at, list); }

  /** Where a builder disappeared nobody goes for a while, and whoever is in danger runs. */
  watch(r) {
    const { me } = this, { sim } = me, { time } = sim, here = new Set();
    for (const u of r.builders) { here.add(u.id); if (u !== r.frame) this.crew.set(u.id, { x: u.x, z: u.z }); }
    for (const [id, p] of this.crew) if (!here.has(id)) { this.crew.delete(id); this.scared.delete(id); if (dist(p, me.home) > 40) this.shunned.push({ ...p, until: time + SULK }); }
    this.shunned = this.shunned.filter(s => s.until > time);
    for (const u of r.builders) {
      if (u === r.frame || u.def.weapons.length || this.scared.get(u.id) > time || me.hands < 1) continue;
      const near = me.eyes.near(u.x, u.z, 46, n => me.eyes.now(n) && me.eyes.armed(n) && !me.eyes.book(n).air); if (!near.length || me.eyes.at(me.eyes.mine, u) > near.reduce((s, n) => s + me.eyes.weigh(n), 0) * 1.1) continue;
      const at = dist(u, me.home) > 34 ? me.home : me.back; const o = u.orders[0]; if (me.order('move', [u], at)) { this.scared.set(u.id, time + 9); if (o && dist(o, me.home) > 60) this.shunned.push({ x: o.x, z: o.z, until: time + 45 }); }
    }
  }

  /** One wish comes true: what, where, by whom. Returns the builder. */
  start(want, free, r) {
    const { me } = this, { sim, player: p } = me, key = want.key || want.trade; if (this.full[key] > sim.time) return null;
    let best = null;
    for (const u of free) {
      if (!this.mayGo(u, want.at || want.near)) continue;
      const id = this.pickDef(want, u); if (!id) continue;
      const d = dist(u, want.at || want.near) / (want.quick ? u.def.build.power : 1) + (want.at && u === r.frame ? 14 : 0); if (!best || d < best.d) best = { u, id, d };
    }
    if (!best) return null;
    const def = DEFS[best.id]; if (!want.vital && p.alloy < Math.min(def.cost.alloy * 0.4, p.capAlloy * 0.6)) return null;
    const at = want.at || this.site(best.id, want.near, want);
    if (!at) { this.full[key] = sim.time + 25; return null; }
    const rot = def.factory ? Math.round(Math.atan2(me.front.x - at.x, me.front.z - at.z) / (Math.PI / 2)) * (Math.PI / 2) : 0;
    if (!me.order('build', [best.u], { def: best.id, x: at.x, z: at.z, rot, ruins: true, queue: best.u.orders.length === 1 && best.u.orders[0].type === 'build' })) { this.full[key] = sim.time + 6; return null; }
    me.list = null; me.roster();
    return best.u;
  }

  /** The best thing of a trade this builder can put up. */
  pickDef(want, u) {
    const { me } = this, list = me.builds(u).filter(id => { const d = DEFS[id], b = me.read(id); return b.trade === want.trade && !d.upgradeOnly && (!want.kind || d.factory === want.kind); });
    if (!list.length) return null;
    const cheap = (a, b) => me.read(a).price - me.read(b).price || (a < b ? -1 : 1); list.sort(cheap);
    if (list.length === 1 || want.small) return list[0];
    const last = list[list.length - 1], cost = DEFS[last].cost.alloy;
    if (want.trade === 'power') return this.draw > 260 && this.earn > 22 ? last : list[0];
    return cost < this.earn * 14 ? last : list[0];
  }

  // -------------------------------------------------------------- the wishes

  yards(r, kind) { return r.yards.filter(u => u.def.factory === kind).length + r.sites.filter(u => u.def.factory === kind).length + r.plans.filter(q => DEFS[q.o.def].factory === kind).length; }

  wants(r) {
    const { me } = this, { sim, player: p, who, eyes, level } = me, out = [], m = me.minute(), n = t => (r.count[t] || 0) + (r.coming[t] || 0), add = (trade, prio, o) => out.push({ trade, p: prio, near: me.home, ...o });
    const seams = this.seams(r), need = {}; let step = 0, spot = 0, opened = true;
    // the opening. What was lost of it comes first again
    for (const what of who.open) {
      const trade = what === 'airworks' ? 'works' : what, kind = what === 'airworks' ? 'air' : what === 'works' ? 'land' : null; need[what] = (need[what] || 0) + 1;
      if (!me.can.some(id => me.read(id).trade === trade && !DEFS[id].upgradeOnly && (!kind || DEFS[id].factory === kind))) continue;                   // a banner without one skips it
      if ((kind ? this.yards(r, kind) : n(trade)) >= need[what] || (trade === 'drill' && !seams[spot])) continue;      // nor does he wait for a drill when every seam is taken
      opened = false; step++;
      if (trade === 'drill') add('drill', step * 0.02, { at: seams[spot++], vital: true });
      else add(trade, step * 0.02, { kind, vital: true, key: what, near: trade === 'gun' ? me.front : trade === 'power' ? this.behind(r) : trade === 'works' ? this.yardSpot() : me.home, small: true });
      if (step >= 3) break;
    }
    if (n('drill') + 1 <= me.limit('drills')) seams.slice(spot, spot + 3).forEach((s, i) => add('drill', 0.5 + i * 0.15 + (opened ? 0 : 0.3), { at: s, vital: true }));
    if (!r.yards.length && !r.sites.some(u => u.def.factory) && !opened) return out;
    // power, a little ahead of what is asked for. A store that is running dry is an emergency
    const short = p.power < p.capPower * 0.35 && p.inPower < p.wantPower * 0.97, coming = (r.coming.power || 0) * 30, goal = this.draw * 1.12 + 14 + (this.big ? 60 : 0);
    if (p.inPower + coming < goal && (p.power < p.capPower * 0.8 || p.inPower + coming < this.draw * 0.8)) add('power', short ? 0.1 : 0.9, { vital: short, near: this.behind(r) });
    // factories: as many hands as the income can feed
    const feed = this.earn * this.share() * who.works, hands = r.yards.reduce((s, u) => s + u.def.build.power, 0) + r.sites.reduce((s, u) => s + (u.def.factory ? 9 : 0), 0), land = this.yards(r, 'land'), air = this.yards(r, 'air');
    if (opened && !r.sites.some(u => u.def.factory) && land + air + 1 <= Math.min(10, me.limit('works') * who.works + (this.rich() > 0.85 && m > 6 ? 2 : 0)) && (hands + 7 < feed || (p.alloy > 380 && hands < feed * 1.5 + 9))) {
      const wing = me.knows('hunter') || me.knows('bomber') || me.knows('gunship'), sky = wing && (air === 0 ? m > 6.5 - who.air * 4 || eyes.flew : air + 1 <= (land + air + 1) * who.air + 0.25) && this.earn > 16;
      add('works', p.alloy > 380 ? 0.55 : 1.6, { kind: sky ? 'air' : 'land', key: sky ? 'airworks' : 'works', near: this.yardSpot() });
    }
    if (!opened) return out;
    if (!n('radar') && this.earn > 15 && m > 3.2) add('radar', 1.5, { near: { x: (me.home.x + me.front.x) / 2, z: (me.home.z + me.front.z) / 2 } });
    // guns: where it hurt, then where the enemy would come, never more than his share of what he has earned. From minute 36 on less and less:
    // two fortresses would look at each other for ever
    const dig = 1 - clamp((m - 36) / 8, 0, 1), total = p.stats.alloy * dig, held = Math.min(total, 9000 + m * 450), spent = t => r.firm.concat(r.sites).reduce((s, u) => s + (me.read(u.def.id).trade === t ? u.def.cost.alloy : 0), 0), sore = me.guard.sore();
    const raw = eyes.belief(0).air, flush = this.rich() > 0.8 && m > 10 ? 0.06 : 0, wall = spent('gun'), roof = spent('flakgun');
    if (eyes.flew && roof < Math.min(total * 0.14, 130 + raw * 0.9) && roof < total * 0.14) add('flakgun', sim.time - eyes.flew < 60 && !n('flakgun') ? 0.6 : 1.7, { near: this.roofSpot(r), vital: !n('flakgun') });
    if (sore && wall < held * (who.guns + 0.05) + 80 && this.guns(r, sore, 26) < 2) add('gun', 1.3, { near: sore, key: 'sore' });
    else if (wall < held * (who.guns * Math.min(1, 0.5 + level.wits) + (me.war.upper < -0.15 && m > 4 ? 0.09 : 0))) add('gun', 2.2 - who.guns * 5, { near: this.wallSpot(r), vital: who.guns > 0.1 });         // who lives by guns does not wait until the factories leave him something
    if (this.rich() > 0.85 && this.earn > 14 && n('silo') < 1 + this.earn / 40) add('silo', 2.4, { near: this.behind(r) });
    if (total * (who.domes + flush) > spent('dome') + 160 && this.earn > 24) add('dome', 2.6 - who.domes * 12, { near: this.domeSpot(r), vital: who.domes > 0.05 && m > 7 });
    if (total * (who.long + flush) > spent('longgun') + 240 && this.earn > 28) add('longgun', 2.5 - who.long * 7, { near: me.front, vital: who.long > 0.05 && m > 9 });
    if (who.giant && this.earn > who.giant && m > who.tier2 * me.level.late && !this.big && p.inPower > this.draw * 1.05 && me.knows('giant') && (r.count.giant || 0) < 1 + this.earn / 70 && !(r.coming.giant)) add('giant', 1.9, { near: me.front, reach: 60 });
    return out;
  }
  guns(r, at, reach) { return r.firm.concat(r.sites).filter(u => this.me.read(u.def.id).trade === 'gun' && dist(u, at) < reach).length + r.plans.filter(q => this.me.read(q.o.def).trade === 'gun' && dist(q.o, at) < reach).length; }

  /** Seams he could take now, the best first: near home, not in front of somebody's guns, and not further over than he dares. */
  seams(r) {
    const { me } = this, { sim, eyes, land, who } = me, { seams } = sim.map, m = me.minute();
    if (!this.roads || this.roads.for !== me.doors.length) {
      const mates = sim.setup.players.filter((p, i) => i !== me.index && p.start && !sim.diplomacy.hostile(me.index, i));
      this.roads = { for: me.doors.length, list: seams.map(s => ({ id: s.id, home: walk(land, s, me.home), foe: Math.min(Infinity, ...me.doors.map(d => walk(land, s, d))), mate: Math.min(Infinity, ...mates.map(p => walk(land, s, p.start))) })) };
    }
    const taken = new Set(); for (const u of sim.list) if (!me.isFoe(u) && !u.dead && u.def.onSeam) taken.add(u.seam);
    for (const { o } of r.plans) for (const s of seams) if (Math.abs(s.x - o.x) < 3 && Math.abs(s.z - o.z) < 3) taken.add(s.id);
    const mayBe = eyes.near(me.home.x, me.home.z, 9999, n => n.firm && !!n.def && DEFS[n.def].onSeam), men = r.men.length, out = [];
    // how far over he goes: his own half, more when his army is the stronger one
    const bold = who.reach * me.level.reach + clamp(me.war.upper * 0.4, 0, 0.6);
    for (const q of this.roads.list) {
      const s = seams[q.id]; if (taken.has(q.id) || !(q.home < Infinity)) continue;
      if (q.home > q.foe * bold / Math.max(0.2, 2 - bold) || (q.mate < q.home && m < 9)) continue;
      if (mayBe.some(n => dist(n, s) < 4) || this.isShunned(s) || !this.calm(s, 0.8)) continue;
      if (q.home > 170 && m < 2.2) continue;
      if (q.home > 230 && men < 3) continue;
      out.push({ x: s.x, z: s.z, cost: q.home / (s.rich || 1) ** 0.5 + eyes.at(eyes.burnt, s) * 1.5 });
    }
    return out.sort((a, b) => a.cost - b.cost);
  }

  // -------------------------------------------------------------- places

  /** Plants lean on the factory that has the fewest: that makes its work cheaper. Without one they go behind the home. */
  behind(r) {
    const { me } = this, list = r.yards.filter(u => dist(u, me.home) < 90); if (!list.length) return me.back;
    const n = f => r.firm.concat(r.sites).filter(u => u.def.adj === 'power' && dist(u, f) < 20).length, f = list.reduce((a, b) => (n(b) < n(a) ? b : a));
    return n(f) < 5 ? f : me.back;
  }
  yardSpot() { const { home, front } = this.me; return { x: home.x + (front.x - home.x) * 0.45, z: home.z + (front.z - home.z) * 0.45 }; }
  /** Flak stands where the alloy is, and one after the other covers something else. */
  roofSpot(r) {
    const { me } = this, dear = r.firm.filter(u => u.def.factory || u.def.econ.alloy || u.def.econ.power > 100), n = q => r.firm.concat(r.sites).filter(u => me.read(u.def.id).trade === 'flakgun' && dist(u, q) < 48).length;
    return [me.home, ...dear].reduce((a, b) => (n(b) < n(a) ? b : a));
  }
  /** Guns at the drill that is furthest out and has none, or at the front of the base. */
  wallSpot(r) {
    const { me } = this, bare = r.firm.filter(u => u.def.econ.alloy && dist(u, me.home) > 60 && !this.guns(r, u, 26) && !this.isShunned(u)), out = bare.sort((a, b) => dist(a, me.doors[0]) - dist(b, me.doors[0]))[0];
    if (this.guns(r, me.front, 34) < 1 + me.minute() / 8 || !out) return me.front;
    const d = me.doors[0], l = dist(out, d) || 1; return { x: out.x + (d.x - out.x) / l * 10, z: out.z + (d.z - out.z) / l * 10 };
  }
  domeSpot(r) { const { me } = this, n = q => r.firm.concat(r.sites).filter(u => u.def.shield && dist(u, q) < 40).length; return [me.front, me.home, ...r.yards].reduce((a, b) => (n(b) < n(a) ? b : a)); }

  /** Level ground near a point with room around it. Roads and factory doors stay free. */
  site(id, near, { reach = 72 } = {}) {
    const { me } = this, { sim, index, land, lanes } = me, def = DEFS[id], half = padCells(def) * CELL / 2, r = me.roster();
    const firm = []; for (const u of sim.list) if (!me.isFoe(u) && !u.dead && u.def.footprint && Math.abs(u.x - near.x) < reach + 28 && Math.abs(u.z - near.z) < reach + 28) firm.push({ x: u.x, z: u.z, h: u.def.footprint * 2, works: !!u.def.factory, blast: !!u.def.deathBlast, power: u.def.adj === 'power', mine: u.owner === index, rot: u.h });
    for (const { o } of r.plans) { const d = DEFS[o.def]; firm.push({ x: o.x, z: o.z, h: padCells(d) * 2, works: !!d.factory, blast: !!d.deathBlast, power: false, mine: true, rot: o.rot }); }
    const x0 = Math.round(near.x / CELL) * CELL, z0 = Math.round(near.z / CELL) * CELL, plant = def.adj === 'power', gun = def.weapons.length > 0; let best = null, least = Infinity, tries = 0;
    for (const [dx, dz, d] of SPOTS) {
      if (d > reach || d - 16 >= least || tries >= TRIES) break;
      const x = x0 + dx, z = z0 + dz; let score = d, ok = true;
      if (this.onRoad(x, z, half)) continue;
      for (const q of firm) {
        const gx = Math.abs(x - q.x) - half - q.h, gz = Math.abs(z - q.z) - half - q.h, gap = Math.max(gx, gz); if (gap >= 16) continue;
        if (gap < 0) { ok = false; break; }
        if (q.works) {
          const ahead = (x - q.x) * Math.sin(q.rot) + (z - q.z) * Math.cos(q.rot), aside = Math.abs((x - q.x) * Math.cos(q.rot) - (z - q.z) * Math.sin(q.rot));
          if (ahead > 0 && aside < q.h + half - 1) { ok = false; break; }                       // in front of the door
          if (plant && !def.deathBlast && q.mine && gap < 0.1 && Math.min(gx, gz) < -0.1 && ahead <= half) { score -= 12; continue; }
          if (gap < 8) { ok = false; break; }
        }
        if (def.factory && gap < 8) { ok = false; break; }
        if ((def.deathBlast || q.blast) && gap < 8) { ok = false; break; }
        if (gap > 0 && gap < 4) { ok = false; break; }
      }
      if (!ok || score >= least) continue;
      tries++; if (!sim.canPlace(index, id, x, z).ok) continue;
      best = { x, z }; least = score;
    }
    return best;
  }
  onRoad(x, z, half) { const { land, lanes } = this.me; for (let b = z - half + 1; b <= z + half; b += 7) for (let a = x - half + 1; a <= x + half; a += 7) if (lanes[cellAt(land, a, b)]) return true; return false; }

  // -------------------------------------------------------------- lending a hand

  /** What a builder does who has nothing to build. True when he was told something. */
  help(u, r) {
    const { me } = this, { sim, player: p } = me, { time } = sim, near = q => this.mayGo(u, q) && !this.isShunned(q) && this.calm(q, 0.8), poor = p.effAlloy < 0.85 || p.effPower < 0.85, o = u.orders[0];
    const job = o?.type === 'guard' ? sim.units.get(o.target) : null;
    // mend what is hurt, the Frame first
    if (!poor) {
      let hurt = null, least = Infinity;
      for (const t of r.own) {
        if (t === u || t.built < 1 || t.hp > t.maxHp * 0.86 || (t.def.speed && (dist(t, me.home) > 110 && dist(t, u) > 30)) || (t.def.speed && t.def.domain === 'air')) continue;
        const d = dist(t, u) + (t === r.frame ? -60 : 0) - (1 - t.hp / t.maxHp) * 20; if (d < Math.min(least, 90) && near(t)) { hurt = t; least = d; }
      }
      if (hurt && me.order('repair', [u], { target: hurt.id })) return true;
    }
    // a big site goes up faster with more hands, as long as there is alloy for them
    if (!poor || p.alloy > 60) {
      const site = r.sites.filter(s => (1 - s.built) * s.def.cost.time > 60 && dist(s, u) < 90 && near(s) && r.builders.filter(b => b.orders[0] && (b.orders[0].site === s.id || b.orders[0].target === s.id)).length < 1 + s.def.cost.time / 130);
      const s = nearestTo(u, site); if (s && !(s.id === this.big && p.effPower < 0.99) && me.order('repair', [u], { target: s.id })) return true;
    }
    if (u !== r.frame && p.alloy < p.capAlloy * 0.7) {
      let wreck = null, least = 110; const { cellOf } = sim.map, vis = sim.intel.vis[me.index];
      for (const w of sim.wrecks.values()) { if (w.alloy < 8 || vis[cellOf(w.x, w.z)] !== 2) continue; const d = dist(w, u) - w.alloy * 0.25; if (d < least && near(w) && dist(w, me.home) < me.far * 0.62) { wreck = w; least = d; } }
      if (wreck && me.order('reclaimArea', [u], { x: wreck.x, z: wreck.z, r: 22 })) return true;
    }
    const busy = f => r.builders.filter(b => b.orders[0]?.type === 'guard' && b.orders[0].target === f.id).length;
    // helping a factory, as far as the alloy goes
    if (job && r.yards.includes(job)) { if (this.flow < 0.72 && p.alloy < 40 && u !== r.frame && busy(job) > 1) return me.order('stop', [u]); return true; }
    if (p.alloy < 60 && this.flow < 0.9) { if (dist(u, me.home) > 70 && !u.orders.length) return me.order('move', [u], me.home); return false; }
    const yard = r.yards.filter(f => (f.queue.length || f.upgrading !== null) && this.mayGo(u, f)).sort((a, b) => busy(a) - busy(b) || dist(a, u) - dist(b, u))[0];
    return !!yard && me.order('guard', [u], { target: yard.id });
  }

  // -------------------------------------------------------------- factories

  /** How many builders he would like: few in the beginning, more with every drill. */
  crewSize(r) { const { who, level } = this.me, m = this.me.minute(); return Math.round(clamp((1.6 + (r.count.drill || 0) * 0.32 + this.earn * 0.045 + (this.rich() > 0.6 && m > 2 ? 2 : 0)) * who.hands, 2, m < 3 ? 4 : 12) * (level.think > 1.5 ? 0.7 : 1)); }

  feed() {
    const { me } = this, { player: p, sim, who } = me, r = me.roster(), n = t => (r.count[t] || 0) + (r.coming[t] || 0); if (!r.yards.length) return;
    const crew = r.builders.length - (r.frame ? 1 : 0) + (r.coming.builder || 0), wish = this.crewSize(r), eyes = r.scouts.length + (r.coming.scout || 0) + (r.coming.eye || 0);
    const tooMuch = me.war.wealth(r) > me.limit('most'); let short = wish - crew, look = me.guard.wantsScouts(r) - eyes;
    const flag = `${Math.round(me.rally.x)},${Math.round(me.rally.z)}`;
    for (const f of [...r.yards].sort((a, b) => b.def.build.power - a.def.build.power || a.id - b.id)) {
      if (me.hands < 1) break;
      if (this.flags.get(f.id) !== flag && me.order('rally', [f], me.rally)) this.flags.set(f.id, flag);
      if (f.upgrading !== null || f.queue.reduce((s, q) => s + q.count, 0) >= 2 || (f.queue.length && f.producing && f.producing.progress < 0.6)) continue;
      const list = me.builds(f), of = t => list.filter(id => me.read(id).trade === t); let id = null, count = 1;
      const hands = of('builder').sort((a, b) => me.read(b).price - me.read(a).price), clever = r.builders.filter(u => u !== r.frame && u.def.tier > 1).length;
      if (short > 0 && hands.length && (f.def.factory === 'land' || !r.yards.some(y => y.def.factory === 'land'))) { id = hands.length > 1 && clever + 1 > (crew + 1) * 0.5 ? hands[hands.length - 1] : hands[0]; short--; }
      else if (look > 0 && (of('scout').length || of('eye').length)) { id = of('eye')[0] || of('scout')[0]; look--; }
      // the best builders are worth it as soon as somebody can make them
      else if (hands.length > 1 && !clever && !r.yards.some(y => y.queue.some(q => q.def === hands[0])) && this.earn > 18) id = hands[0];
      else if (tooMuch) continue;
      else if (this.flow < 0.8 && p.alloy < 60 && this.hungry(r, f)) continue;                          // too many mouths: this one waits
      else { id = this.recruit(list); count = id && DEFS[id].cost.time < f.def.build.power * 6 ? 2 : 1; }
      if (id && me.order('produce', [f], { def: id, count })) { me.list = null; me.roster(); }
    }
  }
  /** Is there more factory at work than the income can feed? The smaller ones stand still first. */
  hungry(r, f) { let sum = 0; for (const u of r.yards) if (u !== f && u.queue.length) sum += u.def.build.power; return sum > this.earn * this.share() * this.me.who.works; }

  /** Draws the next machine from the menu. Never quite the same army twice. */
  recruit(list) {
    let sum = 0; for (const id of list) sum += this.menu.get(id) || 0; if (sum <= 0) return null;
    let x = this.me.sim.rng() * sum; for (const id of list) { x -= this.menu.get(id) || 0; if (x < 0 && this.menu.get(id)) return id; }
    return null;
  }

  /** What would do best against what he has seen, for its price, and as his character likes it. */
  weigh() {
    const { me } = this, { eyes, who, war } = me, r = me.roster(), mix = eyes.mix(), sharp = 1 + 2.2 * who.reads, soldiers = r.men.concat(r.planes); this.menu.clear();
    const ground = mix.filter(q => !q.b.air), worth = t => soldiers.reduce((s, u) => s + (me.read(u.def.id).trade === t ? me.read(u.def.id).price : 0), 0), all = Math.max(300, soldiers.reduce((s, u) => s + me.read(u.def.id).price, 0));
    const scores = new Map(); let top = 0;
    for (const id of me.can) { const b = me.read(id); if (b.firm || !['line', 'runner', 'lobber', 'bomber', 'gunship'].includes(b.trade)) continue; const v = worthOf(b, ground); scores.set(id, v); if (!b.air) top = Math.max(top, v); }
    const { air } = eyes.belief(0), up = soldiers.reduce((s, u) => s + (me.read(u.def.id).up && !me.read(u.def.id).air ? me.read(u.def.id).sting : 0), 0), fly = soldiers.reduce((s, u) => s + (me.read(u.def.id).trade === 'hunter' ? me.read(u.def.id).sting : 0), 0);
    for (const id of me.can) {
      const b = me.read(id), like = who.taste[b.trade] ?? 0.5; let w = 0;
      if (scores.has(id)) w = b.air ? like * (me.wings.stuck[b.trade] ? 0.06 : 0.6) : (scores.get(id) / (top || 1)) ** sharp * like;
      // too much of one kind has gaps. Long guns need a line before them
      if (b.trade === 'lobber' && worth('lobber') > all * (0.2 + 0.18 * like)) w *= 0.12;
      if (b.trade === 'runner' && worth('runner') > all * (0.12 + 0.22 * like)) w *= 0.2;
      if (b.trade === 'flak') w = eyes.flew ? like * clamp((air * 0.4 + 60 - up) / 110, 0, 3) : 0;                       // nobody builds flak against an empty sky
      if (b.trade === 'hunter') w = like * (eyes.flew ? clamp((air * 0.7 + 200 - fly) / 60, 0.05, 8) : fly < 200 ? 0.3 : 0.03);      // the best there is against bombers
      if (b.trade === 'cover') w = like * (worth('cover') < all * 0.09 && all > 700 ? 0.8 : 0);
      // a better factory makes better machines, but a crowd of small ones has its uses
      if (!b.air && b.tier > 1) w *= 1 + who.heavy * 1.6; else if (!b.air && this.earn > 30 && b.trade !== 'flak') w *= Math.max(0.12, 1.15 - who.heavy * (this.earn > 60 ? 1.3 : 0.7));
      if (w > 0) this.menu.set(id, w);
    }
  }

  // -------------------------------------------------------------- better drills, better factories

  improve() {
    const { me } = this, { player: p, who, sim, level } = me, r = me.roster(), m = me.minute(); if (me.hands < 1) return;
    const list = r.firm.filter(u => u.def.upgradeTo && DEFS[u.def.upgradeTo]), going = r.firm.filter(u => u.upgrading !== null), calm = u => this.calm(u, 0.6) && !this.isShunned(u);
    const power = p.inPower > this.draw * 0.98 || p.power > p.capPower * 0.5, ok = p.effAlloy > 0.8 || p.alloy > 200;
    const digs = list.filter(u => u.def.econ.alloy && u.upgrading === null && calm(u)), digging = going.filter(u => u.def.econ.alloy).length;
    if (digs.length && ok && power && (m >= who.deep * level.late || (this.rich() > 0.75 && m > who.deep * level.late * 0.65)) && (r.count.drill || 0) >= 4 && digging < 1 + this.earn / 26) {
      const best = digs.sort((a, b) => (sim.map.seams[b.seam]?.rich || 1) - (sim.map.seams[a.seam]?.rich || 1) || dist(a, me.home) - dist(b, me.home))[0]; if (me.order('upgrade', [best])) return;
    }
    const yards = list.filter(u => u.def.factory), kinds = yards.length ? [...new Set(yards.map(u => u.def.factory))] : [];
    for (const kind of kinds) {
      const all = r.yards.filter(u => u.def.factory === kind), best = all.filter(u => !u.def.upgradeTo || u.upgrading !== null).length, wish = this.rich() > 0.8 && m > 9 ? all.length : Math.max(1, Math.round(all.length * who.heavy)), late = kind === 'air' ? 2.5 - who.air * 3 : 0;
      if (best >= wish || going.some(u => u.def.factory) || m < (who.tier2 + late) * level.late * (this.rich() > 0.75 ? 0.75 : 1) || this.earn < (kind === 'air' ? 28 : 20) || !ok || !power) continue;
      if (all.length === 1 && me.guard.hot) continue;                                           // not while they are at the door and it is the only one
      const f = all.filter(u => u.def.upgradeTo && u.upgrading === null && calm(u)).sort((a, b) => a.queue.length - b.queue.length || a.id - b.id)[0]; if (f && me.order('upgrade', [f])) return;
    }
    if (this.big && !sim.units.has(this.big)) this.big = 0;
    const giant = r.sites.find(u => me.read(u.def.id).trade === 'giant'); this.big = giant ? giant.id : 0;
    // what drinks more power than there is goes to sleep for a while, eyes last
    const thirsty = r.firm.filter(u => u.def.upkeep && !u.def.econ.alloy && u.def.shield);
    if (p.effPower < 0.75) { const u = thirsty.find(t => !t.paused); if (u && !me.guard.hot) me.order('pause', [u], { on: true }); }
    else if (p.power > p.capPower * 0.5 || me.guard.hot) { const u = thirsty.find(t => t.paused); if (u) me.order('pause', [u], { on: false }); }
  }
}
