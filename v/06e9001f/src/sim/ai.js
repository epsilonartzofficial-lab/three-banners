// Everyone on the field who is not the player.
//   'column'  the Varn Third Column: a full opponent that lives by the same economy rules as the player
//   'keeper'  the Tidewrights at Quill Point: mend, guard, mind their own business
//   'script'  the Forsworn: no economy, no fear, always walking towards something worth breaking
// They only act through sim.issue, a few orders at a time, and only know what their own eyes and radar tell them.
// The mission steers them through a small set of fields: stage, loaned, march.
import { DEFS, ABILITIES, isBuilder, isStructure } from '../data/units.js';
import { CELL } from './map.js';
import { clamp, isAir, isNum, hasTag, edgeDist } from './util.js';

/** Creates a controller for a player and hangs it into the simulation. */
export function createAI(sim, playerIndex, kind, difficulty) {
  const Kind = { column: Column, keeper: Keeper, script: Script }[kind];
  if (!Kind || !sim.players[playerIndex]) { console.warn('No such AI:', kind, 'for player', playerIndex); return null; }
  const ai = new Kind(sim, playerIndex, difficulty);
  sim.controllers.push(ai);
  return ai;
}

/** The controller of a player, if a computer runs it. */
export const aiOf = (sim, index) => sim.controllers.find(c => c instanceof Commander && c.index === index) || null;

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const armed = u => u.def.weapons.length > 0;
const isSoldier = u => u.built >= 1 && u.def.speed > 0 && armed(u) && !isAir(u) && !isBuilder(u.def);
const middle = list => ({ x: list.reduce((s, u) => s + u.x, 0) / list.length, z: list.reduce((s, u) => s + u.z, 0) / list.length });
const value = list => list.reduce((s, u) => s + u.def.cost.alloy, 0);
const nearestTo = (p, list) => list.reduce((best, u) => (!best || dist(p, u) < dist(p, best) ? u : best), null);
/** What a unit can do to things on the ground, per second. Shells that fall on crowds count for more. */
const punch = def => def.weapons.reduce((s, w) => s + (w.targets === 'air' || w.kind === 'stomp' ? 0 : (w.dps ? w.damage : w.damage * w.salvo / Math.max(0.1, w.reload)) * (w.arc === 'high' ? 1.4 : 1)), 0);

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

// ================================================================ what all of them share

class Commander {
  constructor(sim, index, difficulty) {
    this.sim = sim; this.index = index;
    this.places = sim.map.places;       // every spot in here is one of this ground's own, see maps/first.js
    this.player = sim.players[index];
    this.faction = this.player.faction;
    this.level = { income: 1, wave: 1, pace: 160, first: 225, relief: 0, ...sim.setup.difficulty?.[difficulty] };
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

// ================================================================ the Varn Third Column

const ROUTE_ORDER = ['centre', 'south', 'centre', 'west'];

class Column extends Commander {
  constructor(sim, index, difficulty) {
    super(sim, index, difficulty);
    this.home = sim.map.zones.varnBase; this.gate = sim.map.zones.picket;
    this.attacks = [];                                     // everything ever sent out, newest last; the mission reads this
    this.airRaids = 0;
    this.nextAttack = this.level.first;
    this.nextAirRaid = sim.setup.bombersAt ?? 780;
    this.shunned = [];                                     // places where a builder was lost lately
    this.crew = new Map();                                 // builder id -> where it was last seen
    this.enemyAir = 0;                                     // when enemy aircraft were last seen
    this.chest = 700 * this.level.wave;                    // alloy set aside for soldiers, see recruiting()
    this.alarm = null;                                     // where the shelf or an outpost is under attack
    this.quietAt = 0;                                      // when no outpost was calling for help
    // the men at the Gate stay at the Gate, and whoever guards a spot far from home stays there. Nobody marches out to help those
    const posts = [...sim.map.spots, ...sim.map.seams.filter(s => s.rich)];
    this.outposts = new Set(this.own().filter(u => posts.some(s => dist(u, s) < 30)).map(u => u.id));
    this.garrison = new Set(this.own().filter(u => isSoldier(u) && (this.outposts.has(u.id) || dist(u, this.gate) < this.gate.r + 12)).map(u => u.id));
  }

  tick() {
    if (this.line?.on) { this.line.tick(); return; }              // he has moved: sim/second-line.js
    this.every(1, 'economy', this.economy);
    this.every(1.3, 'factories', this.factories);
    this.every(2.5, 'upgrades', this.upgrades);
    this.every(0.7, 'frame', this.frame);
    this.every(0.8, 'army', this.army);
    this.every(1.1, 'air', this.air);
    this.every(4, 'scouts', this.scouts);
    if (this.stage === 'stand') this.every(20, 'shipments', this.ship);
  }

  minute() { return this.sim.time / 60; }
  /** Power asked for, smoothed over about half a minute: one busy moment is no reason to build another plant. */
  demand() { return (this.usual = this.usual === undefined ? this.player.wantPower : this.usual + (this.player.wantPower - this.usual) * 0.04); }
  count(role) { const id = this.id(role); return this.own().reduce((n, u) => n + (u.def.id === id && u.built >= 1 ? 1 : 0), 0); }
  frameUnit() { return this.own().find(u => hasTag(u.def, 'command')) || null; }
  gateHolds() { return this.own().some(u => u.def.role === 'pd1' && dist(u, this.gate) < this.gate.r + 6); }
  /** Where he gathers. Only on Warlord right behind the Gate: elsewhere nobody's first look at it should be a look at his whole army. */
  rally() { if (this.line?.on) return this.line.muster; return this.stage === 'stand' || (this.level.wave > 1 && this.gateHolds()) ? this.places.rally : this.places.keep; }

  // -------------------------------------------------------------- building

  economy() {
    const { sim, player: p } = this;
    this.watchBuilders();
    const boss = this.boss();
    if (boss) {
      const hole = this.places.deep.reduce((a, b) => (dist(b, boss) > dist(a, boss) ? b : a));
      this.send(this.own().filter(u => isBuilder(u.def) && dist(u, boss) < 98 && dist(u, hole) > 20), hole.x, hole.z, 'move', 8);
    }
    const free = this.spareBuilders().filter(u => !boss || dist(u, boss) > 98);
    if (!free.length) return;
    const frame = free.find(u => hasTag(u.def, 'command')), hands = free.filter(u => u !== frame);
    // a half-built thing nobody works on is the cheapest thing there is
    for (const site of this.own()) {
      if (site.built >= 1 || sim.time - site.touched < 5 || this.isShunned(site) || !free.length) continue;
      const who = nearestTo(site, dist(site, this.home) < 56 && frame && free.includes(frame) ? free : hands.filter(u => free.includes(u)));
      if (who && this.order('repair', [who], { target: site.id })) free.splice(free.indexOf(who), 1);
    }
    const poor = p.effAlloy < 0.6;
    let started = 0;
    for (const want of this.wants()) {
      if (!free.length || started >= 2) break;
      if (poor && !want.vital) continue;
      const at = want.at || this.findSite(want.role, want.near.x, want.near.z);
      if (!at) continue;
      const home = dist(at, this.home) < 54, def = DEFS[this.id(want.role)];
      const able = free.filter(u => (home || u !== frame) && (def.tier < 2 || u.def.role === 'engineer2'));
      const who = nearestTo(at, able);
      if (!who || !this.order('build', [who], { def: def.id, x: at.x, z: at.z })) continue;
      free.splice(free.indexOf(who), 1);
      started++;
    }
    for (const u of free) this.lendAHand(u, u === frame);
  }

  /** What is missing, most urgent first. `vital` things are built even when alloy is short. */
  wants() {
    const { player: p } = this, m = this.minute(), k = this.level.wave, list = [];
    const all = role => this.count(role) + this.pending(role);
    const works = all('landfac1') + all('landfac2'), plants = this.pending('power1') + this.pending('power2') * 3;
    if (!works) list.push({ role: 'landfac1', near: this.places.keep, vital: true });
    for (const s of this.sim.map.seams) if (s.zone === 'varnBase' && this.seamFree(s)) list.push({ role: 'extractor1', at: s, vital: true });
    // power is built before it is missing: running short halves everything at once
    const lean = p.inPower < this.demand() * 1.2 + 16 || p.effPower < 0.98 || p.power < p.capPower * 0.3;
    if (lean && plants < (p.effPower < 0.9 ? 3 : 2)) list.push({ role: this.count('engineer2') && m > 11 ? 'power2' : 'power1', near: this.places.power, vital: true });
    for (const [x, z, from] of this.places.claims) {
      const seam = this.sim.map.seams.find(s => s.x === x && s.z === z);
      if (seam && m >= from && this.seamFree(seam) && !this.isShunned(seam)) list.push({ role: 'extractor1', at: seam });
    }
    if (works < (m > 12 && k >= 1 ? 3 : m > 4 ? 2 : 1)) list.push({ role: 'landfac1', near: this.places.works });
    const guns = all('pd1') - this.own().filter(u => u.def.role === 'pd1' && (this.outposts.has(u.id) || dist(u, this.gate) < this.gate.r + 6)).length;
    if (guns < (m > 13 ? 3 : m > 8 ? 2 : m > 2.5 ? 1 : 0) * Math.max(1, Math.round(k))) list.push({ role: 'pd1', near: this.places.posts[guns % this.places.posts.length] });
    if (this.count('aa1') + this.pending('aa1') < 1 + (this.enemyAir ? 2 : 0) + (m > 10 ? 1 : 0) + (this.gateHolds() ? 1 : 0)) list.push({ role: 'aa1', near: this.places.flak });
    if (m > 9.5 && !all('airfac1') && !all('airfac2')) list.push({ role: 'airfac1', near: this.places.airfield });
    if (!all('radar')) list.push({ role: 'radar', near: this.places.radar });
    if (m > (k > 1 ? 13 : 18) && this.count('engineer2') && all('pd2') < (k > 1 ? 2 : 1)) list.push({ role: 'pd2', near: this.places.posts[0] });
    if (m > 15 && this.count('engineer2') && k >= 1 && !all('shield2')) list.push({ role: 'shield2', near: this.places.dome });
    if (p.alloy > p.capAlloy * 0.92 && all('storeA') < 3 && m > 3) list.push({ role: 'storeA', near: this.places.stores });
    return list;
  }

  seamFree(seam) {
    const { sim, index } = this, holder = sim.units.get(sim.seamUnit[seam.id]);
    if (holder && (holder.owner === index || sim.intel.level(index, holder) >= 2)) return false;
    return !this.pending('extractor1', seam) && this.foes(seam.x, seam.z, 50, armed).length === 0;
  }

  /** Remembers where builders vanish, so the next one is not sent to the same fate at once. */
  watchBuilders() {
    const { sim } = this;
    for (const [id, at] of this.crew) if (!sim.units.has(id)) { this.crew.delete(id); this.shunned.push({ ...at, until: sim.time + 110 }); }
    for (const u of this.own()) if (isBuilder(u.def) && u.built >= 1) this.crew.set(u.id, { x: u.x, z: u.z });
    this.shunned = this.shunned.filter(s => s.until > sim.time);
  }
  isShunned(p) { const boss = this.boss(); return this.shunned.some(s => dist(s, p) < 45) || (!!boss && dist(boss, p) < 105); }

  /** Repairs, then scrap, then a hand in the forge. */
  lendAHand(u, isFrame) {
    const { sim } = this, own = this.own();
    if (isFrame) return;                                                  // the Frame looks after itself, see frame()
    const hurt = own.find(v => v !== u && v.built >= 1 && v.hp < v.maxHp * (hasTag(v.def, 'command') ? 0.9 : 0.6) && (isStructure(v.def) || hasTag(v.def, 'command')) && dist(v, this.home) < 70 && !this.foes(v.x, v.z, 40, armed).length);
    if (hurt && (!u.orders.length || u.orders[0].target !== hurt.id)) { this.order('repair', [u], { target: hurt.id }); return; }
    if (u.orders.length) return;
    for (const w of sim.wrecks.values()) {
      if (w.alloy > 12 && !this.isShunned(w) && (dist(w, this.home) < 80 || dist(w, this.places.rally) < 45) && !this.foes(w.x, w.z, 55, armed).length) { this.order('reclaim', [u], { target: w.id }); return; }
    }
    const busy = own.filter(v => v.upgrading !== null || (v.def.factory && v.producing));
    const f = nearestTo(u, busy.filter(v => v.upgrading !== null)) || nearestTo(u, busy);
    if (f) this.order('guard', [u], { target: f.id });
  }

  /** Better drills and forges from about the seventh minute, one at a time, and never while the shelf is under attack. */
  upgrades() {
    const { player: p } = this, own = this.own(), m = this.minute(), late = this.level.wave < 1 ? 2 : 0;
    if (m < 7 + late || this.alarm || p.effAlloy < 0.75 || p.effPower < 0.95 || own.some(u => u.upgrading !== null)) return;
    const forges = own.filter(u => u.def.role === 'landfac1' && u.built >= 1), great = this.count('landfac2');
    const drills = own.filter(u => u.def.role === 'extractor1' && u.built >= 1 && dist(u, this.home) < this.home.r), deep = this.count('extractor2');
    if (forges.length && !great) { this.order('upgrade', [forges[0]]); return; }
    if (drills.length && m > 8 + late && deep < (m - 7 - late) / 2) { this.order('upgrade', [drills[0]]); return; }
    if (forges.length && great < 2 && m > 13 + late) this.order('upgrade', [forges[0]]);
  }

  // -------------------------------------------------------------- the forges

  /** How big his army may be next to the intended fight. Newcomers meet a much smaller one. As an ally he always gives his best. */
  scale() { const { wave } = this.level; return Math.min(wave, wave ** 1.7); }

  /** How much army Harrow wants standing, in alloy. */
  budget() {
    return this.stage === 'stand' ? 3400 : this.scale() * clamp(1150 + this.sim.time * 2, 0, 2900);
  }

  /**
   * Alloy per second that goes into soldiers. He is a man who fortifies: most of his income goes into the ground, so a
   * column that has been broken takes time to replace, and a player who keeps up the pressure gets through.
   */
  recruiting() {
    return this.stage === 'stand' ? 14 : this.scale() * clamp(10.5 + this.sim.time * 0.006, 10.5, 15.5);
  }

  factories() {
    const own = this.own(), rally = this.rally(), { time } = this.sim;
    this.chest = Math.min(this.chest + this.recruiting() * (time - (this.paid ?? time)), 700 * this.level.wave);
    this.paid = time;
    for (const f of own) {
      if (!f.def.factory || f.built < 1 || f.upgrading !== null) continue;
      const at = f.def.factory === 'air' ? this.places.wings : rally;
      if (!f.rally || dist(f.rally, at) > 4) this.order('rally', [f], at);
      const waiting = f.queue.reduce((s, q) => s + q.count, 0);
      if (waiting > (f.producing && f.producing.progress > 0.7 ? 1 : 0)) continue;
      const role = f.def.factory === 'air' ? this.wishAir() : this.wishLand(f);
      if (!role) continue;
      const { cost } = DEFS[this.id(role)], fighter = !hasTag(DEFS[this.id(role)], 'builder');
      if (fighter && this.chest < cost.alloy) continue;
      if (this.order('produce', [f], { def: this.id(role), count: 1 }) && fighter) this.chest -= cost.alloy;
    }
  }

  /** The next thing a forge should make: builders if they are short, else whatever the army has too little of. */
  wishLand(forge) {
    const own = this.own(), m = this.minute(), have = {};
    for (const u of own) if (u.def.speed) have[u.def.role] = (have[u.def.role] || 0) + 1;
    for (const f of own) for (const q of f.queue || []) { const r = DEFS[q.def].role; have[r] = (have[r] || 0) + q.count; }
    const n = r => have[r] || 0, better = forge.def.tier >= 2;
    if (n('engineer') < (m > 7 ? 5 : m > 2.5 ? 4 : 3)) return 'engineer';
    if (better && n('engineer2') < 2) return 'engineer2';
    if (!n('scout') && m > 0.7) return 'scout';
    const army = own.filter(u => isSoldier(u) && u.def.role !== 'scout' && !this.outposts.has(u.id));      // whoever guards a spot never marches, so he does not count
    if (value(army) >= this.budget()) return null;
    // shares of the army, early raiders first, plate and rockets once there is a Great Forge
    const mix = m < 3.6 ? { raider: 4, tank: 2 } : better ? { heavy: 5, tank: 4, arty: 2, rocket: 2, warden: 1, raider: 1 } : { tank: 7, arty: 2.4, raider: 1.6 };
    mix.aa = this.sim.time - this.enemyAir < 200 && this.enemyAir ? 2 : m > 6 ? 0.4 : 0;
    let pick = null, least = Infinity;
    for (const role in mix) {
      if (!mix[role]) continue;
      const share = (n(role) + 0.5) / mix[role];
      if (share < least) { least = share; pick = role; }
    }
    return pick;
  }

  wishAir() {
    const bombers = this.count('bomber'), fighters = this.count('interceptor'), k = this.level.wave;
    if (this.stage === 'stand') return bombers < 4 ? 'bomber' : null;
    if (fighters < (this.sim.time - this.enemyAir < 240 && this.enemyAir ? 4 : 1)) return 'interceptor';
    return bombers < Math.max(2, Math.round(3 * k)) ? 'bomber' : null;
  }

  // -------------------------------------------------------------- the Frame

  /** Osk Harrow fights from his own doorstep: he builds, fires the breach shot at crowds, and steps back when it gets hot. */
  frame() {
    const { sim } = this, f = this.frameUnit();
    if (!f || this.loaned.has(f.id)) return;
    const near = this.foes(f.x, f.z, 62, u => !isAir(u)), guns = near.filter(armed);
    if (guns.length && f.hp < f.maxHp * 0.5) {
      const foe = middle(guns), hole = this.places.deep.reduce((a, b) => (dist(b, foe) > dist(a, foe) ? b : a));
      if (dist(f, hole) > 8) { this.send([f], hole.x, hole.z, 'move', 2); return; }
    }
    if (this.breach(f, near)) return;
    if (dist(f, this.home) > 52) { this.send([f], this.home.x, this.home.z, 'move', 6); return; }
    if (guns.length && f.hp > f.maxHp * 0.6 && !f.orders.length) {
      const foe = nearestTo(f, guns);
      if (dist(foe, this.home) < 66 && might(guns) < might([f]) * 1.6 + might(this.soldiersNear(f, 50))) this.order('attackMove', [f], { x: foe.x, z: foe.z });
      return;
    }
    if (f.orders.length) return;
    const work = nearestTo(f, this.own().filter(u => dist(u, this.home) < 56 && (u.upgrading !== null || (u.def.factory && u.producing))));
    if (work) this.order('guard', [f], { target: work.id });
  }

  /** The overcharged shell, at whoever stands thickest. Greener opponents hardly think of it. */
  breach(f, near) {
    const { sim, player: p } = this, a = ABILITIES.breach, wait = this.level.wave < 1 ? 34 : 17;
    if (this.stage === 'parley' || !near.length || p.power < a.power * 1.1 || f.cooldown.breach > 0 || sim.time - (this.lastBreach || 0) < wait) return false;
    let best = null, most = 0;
    for (const t of near) {
      if (edgeDist(f.x, f.z, t) > a.range + 6) continue;
      const crowd = near.reduce((s, v) => s + (dist(v, t) < a.splash + v.def.radius ? Math.min(v.hp, a.damage) * (armed(v) ? 1 : 0.4) : 0), 0);
      if (crowd > most) { most = crowd; best = t; }
    }
    if (!best || most < 500 || !this.order('ability', [f], { ability: 'breach', target: best.id })) return false;
    this.lastBreach = sim.time;
    return true;
  }

  soldiersNear(p, r) { return this.own().filter(u => isSoldier(u) && dist(u, p) < r); }

  // -------------------------------------------------------------- the army

  /** Soldiers nobody has claimed: neither the mission, nor an attack, nor the Gate. */
  pool() {
    const out = new Set();
    for (const a of this.attacks) if (a.state !== 'over') for (const id of a.ids) out.add(id);
    return this.own().filter(u => isSoldier(u) && u.def.role !== 'scout' && !out.has(u.id) && !this.loaned.has(u.id) && !this.garrison.has(u.id));
  }

  army() {
    if (this.sim.list.some(u => !u.dead && isAir(u) && armed(u) && this.isFoe(u) && this.sim.intel.contact(this.index, u) === 3)) this.enemyAir = this.sim.time;
    if (this.stage === 'stand') { this.stand(); return; }
    for (const a of this.attacks) if (a.state !== 'over') this.lead(a);
    const pool = this.pool();
    this.alarm = this.findAlarm();
    // the Gate and the outposts have to hold for a while before anybody comes to help
    if (!this.alarm || this.alarm.home) this.quietAt = this.sim.time;
    if (this.alarm && (this.alarm.home || this.sim.time - this.quietAt >= this.level.relief)) { this.defend(pool, this.alarm); return; }
    const at = this.stage === 'parley' ? this.places.keep : this.rally();
    this.send(pool.filter(u => dist(u, at) > 34), at.x, at.z, 'move', 22);
    if (this.marches() && this.sim.time >= this.nextAttack) this.launch(pool);
  }

  /** The enemy force closest to something of ours that is worth defending, or null. */
  findAlarm() {
    const posts = this.own().filter(u => (isStructure(u.def) && !this.outposts.has(u.id)) || hasTag(u.def, 'command')), guns = [];
    for (const u of this.sim.list) {
      if (u.dead || isAir(u) || !(armed(u) || u.state === 'capture') || isStructure(u.def) || !this.isFoe(u) || this.sim.intel.contact(this.index, u) < 1) continue;       // hands on his forge are as bad as guns
      const post = posts.find(p => dist(p, u) < 58);
      if (post) guns.push(u);
    }
    if (!guns.length) return null;
    const lead = nearestTo(this.home, guns), group = guns.filter(u => dist(u, lead) < 46), at = middle(group);
    return { x: at.x, z: at.z, might: might(group), home: dist(lead, this.home) < this.home.r + 26 };
  }

  defend(pool, alarm) {
    const guards = this.own().filter(u => armed(u) && (this.garrison.has(u.id) || isStructure(u.def) || hasTag(u.def, 'command')) && dist(u, alarm) < 60);
    const ours = might([...pool, ...guards]);
    if (!alarm.home && ours < alarm.might * 0.6) {
      // the post is lost; meet them where the ground is ours
      this.send(pool.filter(u => dist(u, this.places.keep) > 30), this.places.keep.x, this.places.keep.z, 'move', 20);
      return;
    }
    const near = pool.filter(u => dist(u, alarm) > 26 || !u.engage);
    this.send(near, alarm.x, alarm.z, 'attackMove', 12);
    // the shelf itself comes before any errand
    if (alarm.home && ours < alarm.might) for (const a of this.attacks) if (a.state === 'march') this.recall(a);
  }

  /** A cheat can make peace without the mission. Then nobody goes to war either. */
  marches() { return this.stage === 'war' && (!this.sim.cheats?.used || this.sim.diplomacy.hostile(this.index, 0)); }

  /** The nth attack. The first is a knock on the door with fast walkers, later ones grow and take different roads. */
  launch(pool) {
    const { wave, pace } = this.level, n = this.attacks.length, raid = n === 0 || n % 4 === 3;
    const want = raid ? wave * (190 + n * 30) : wave * clamp(160 + n * 230, 0, 2600);
    const fast = pool.filter(u => u.def.role === 'raider'), rest = pool.filter(u => u.def.role !== 'raider');
    const order = raid ? [...fast, ...rest.filter(u => u.def.role === 'tank')] : [...rest, ...fast], pick = [];
    let sum = 0, flak = 0, lobbed = 0;
    for (const u of order) {
      if (sum >= want) break;
      if (hasTag(u.def, 'antiair') && flak++ >= 1) continue;
      if (hasTag(u.def, 'indirect') && ++lobbed > 1 + pick.length / 3) continue;
      pick.push(u); sum += u.def.cost.alloy;
    }
    if (pick.length < 2 || sum < want * 0.55) { this.nextAttack = this.sim.time + 12; return null; }       // not enough yet: ask again soon
    this.nextAttack = this.sim.time + pace * (0.9 + this.sim.rng() * 0.2);
    const road = raid ? (n ? 'west' : 'centre') : ROUTE_ORDER[n % ROUTE_ORDER.length];
    const a = { n, kind: raid ? 'raid' : 'assault', road, route: [...this.places.routes[road]], leg: 0, ids: pick.map(u => u.id), size: pick.length, state: 'march', at: this.sim.time, goal: null, target: 0 };
    this.attacks.push(a);
    this.advance(a, pick);
    return a;
  }

  advance(a, units) {
    const p = a.leg < a.route.length ? a.route[a.leg] : a.goal;
    if (p) this.order('attackMove', units, { x: p.x, z: p.z });
  }

  /** One look at one attack: go on, choose something to break, or cut the losses. */
  lead(a) {
    const { sim } = this, men = a.ids.map(id => sim.units.get(id)).filter(Boolean);
    a.ids = men.map(u => u.id);
    if (!men.length || !this.marches()) { this.disband(a); return; }
    const c = middle(men);
    if (a.state === 'retreat') {
      const at = this.rally();
      if (dist(c, at) < 40 || sim.time - a.turned > 90) this.disband(a);
      else this.send(men.filter(u => !u.orders.length), at.x, at.z, 'move', 20);
      return;
    }
    const foes = this.foes(c.x, c.z, 66, u => armed(u) && !isAir(u));
    if (foes.length > 2 && men.length < a.size && might(men) < might(foes) * (a.kind === 'raid' ? 0.55 : 0.36)) { this.recall(a); return; }
    if (a.leg < a.route.length) {
      const p = a.route[a.leg], here = men.filter(u => dist(u, p) < 24).length;
      if (here > men.length * 0.6 || men.every(u => !u.orders.length)) { a.leg++; if (a.leg < a.route.length) this.advance(a, men); }
      else { this.advance(a, men.filter(u => !u.orders.length && dist(u, p) >= 24)); return; }
      if (a.leg < a.route.length) return;
    }
    a.state = 'fight';
    // something to break, and after that the next thing
    const prey = a.target ? sim.units.get(a.target) : null;
    if (!prey || sim.time > a.recheck) {
      const next = this.choosePrey(a, c);
      a.target = next.id || 0; a.recheck = sim.time + 25;
      if (!a.goal || dist(a.goal, next) > 10) { a.goal = { x: next.x, z: next.z }; this.advance(a, men); return; }
    }
    this.advance(a, men.filter(u => !u.orders.length));
  }

  /** Raiders go for drills and for a spot that somebody has taken, everyone else for the nearest thing that matters. With nothing in sight they walk to the shelf. */
  choosePrey(a, from) {
    const known = this.knownStructures(), drills = known.filter(u => hasTag(u.def, 'extractor'));
    const frame = this.foes(from.x, from.z, 80, u => hasTag(u.def, 'command'))[0];
    if (a.kind === 'raid') {
      const lost = this.sim.map.spots.filter((s, i) => this.sim.spots[i].owner >= 0 && this.sim.diplomacy.hostile(this.index, this.sim.spots[i].owner));
      const soft = nearestTo(from, [...drills, ...lost].filter(d => !known.some(u => armed(u) && dist(u, d) < 40)));
      if (soft) return soft;
      if (!known.length && !frame) return { ...this.places.doorstep };
    }
    if (frame) return frame;
    const next = nearestTo(from, known.filter(u => armed(u) || u.def.factory || hasTag(u.def, 'economy')));
    if (next) return next;
    // nothing remembered: sweep the shelf, then the seams around it
    a.sweep = (a.sweep || 0) + 1;
    const stops = [this.sim.map.zones.playerBase, ...this.sim.map.seams.filter(s => this.places.sweep.includes(s.zone))];
    return { x: stops[(a.sweep - 1) % stops.length].x, z: stops[(a.sweep - 1) % stops.length].z };
  }

  recall(a) {
    const men = a.ids.map(id => this.sim.units.get(id)).filter(Boolean), at = this.rally();
    a.state = 'retreat'; a.turned = this.sim.time;
    this.order('move', men, { x: at.x, z: at.z });
  }

  disband(a) { a.state = 'over'; a.ended = this.sim.time; }

  // -------------------------------------------------------------- eyes and wings

  scouts() {
    if (this.stage === 'parley') return;
    const s = this.own().find(u => u.def.role === 'scout' && u.built >= 1);
    if (!s) return;
    // newcomers are looked at, not shot at, until the first raid
    const stance = this.level.wave < 1 && !this.attacks.length ? 'hold' : 'fire';
    if (s.stance !== stance) this.order('stance', [s], { stance });
    if (s.orders.length) return;
    const stops = this.places.beat;
    this.beat = ((this.beat ?? -1) + 1) % stops.length;
    this.order('move', [s], stops[this.beat]);
  }

  air() {
    const { sim } = this, wings = this.own().filter(u => isAir(u) && u.built >= 1 && !this.loaned.has(u.id));
    if (!wings.length) return;
    const bombers = wings.filter(u => hasTag(u.def, 'bomber')), fighters = wings.filter(u => u.def.role === 'interceptor');
    const bandits = nearestTo(this.home, sim.list.filter(u => !u.dead && isAir(u) && this.isFoe(u) && sim.intel.contact(this.index, u) >= 1 && dist(u, this.home) < 150));
    if (bandits) this.order('attack', fighters.filter(u => !u.orders.length || u.orders[0].target !== bandits.id), { target: bandits.id });
    if (this.stage === 'stand') { const boss = this.boss(); if (boss && sim.mission.walking) this.order('attack', bombers.filter(u => !u.orders.length), { target: boss.id }); return; }
    if (this.stage !== 'war' || !bombers.length) return;
    const busy = bombers.filter(u => u.orders.length);
    if (busy.length) return;
    if (sim.time < this.nextAirRaid || bombers.length < Math.max(2, Math.round(2 * this.level.wave))) return;
    // softest thing that hurts: a drill or a plant, as far from flak as can be
    const known = this.knownStructures(), flak = known.filter(u => u.def.role === 'aa1');
    const score = u => (hasTag(u.def, 'extractor') ? 30 : hasTag(u.def, 'power') ? 25 : 0) + Math.min(80, Math.min(...flak.map(f => dist(f, u)), 80)) - dist(u, this.home) * 0.05;
    const prey = known.filter(u => hasTag(u.def, 'economy')).sort((a, b) => score(b) - score(a) || a.id - b.id)[0];
    this.nextAirRaid = sim.time + (prey ? this.level.pace * 0.8 : 15);
    if (!prey) return;
    this.order('attack', bombers, { target: prey.id });
    this.order('move', bombers, { x: this.home.x, z: this.home.z, queue: true });
    this.airRaids++;
  }

  // -------------------------------------------------------------- after the truce

  /** He has alloy in the mountain and Solmark has the plans: he keeps the Daybreaker fed until it stands. */
  ship() {
    const { sim, player: p } = this, friend = sim.players[0];
    if (p.alloy < 900 || friend.alloy > 500 || !friend.unlocked.has('solmark_daybreaker')) return;
    if (sim.unitsOf(0).some(u => u.def.role === 'daybreaker' && u.built < 1)) sim.issue({ type: 'gift', owner: this.index, to: 0, alloy: 300 });
  }

  boss() { return this.sim.mission?.boss && !this.sim.mission.boss.dead ? this.sim.mission.boss : null; }

  /** The whole column against the Forsworn. They close up first and strike together, when he is busy with someone else or comes too near. */
  stand(home = this.places.keep, meet = this.places.rally) {
    const { sim } = this, men = this.own().filter(u => isSoldier(u) && u.def.role !== 'scout' && !this.loaned.has(u.id));
    if (!men.length) return;
    const boss = this.boss();
    if (!boss) {
      const last = nearestTo(middle(men), sim.list.filter(u => !u.dead && this.isFoe(u)));
      if (last) this.send(men, last.x, last.z);
      return;
    }
    // as long as he stands and listens, so does Harrow: nobody walks into that on his own
    const c = middle(men), busy = might(sim.query(boss.x, boss.z, 80, u => u.owner === 0 && isSoldier(u))) > 500;
    // with chapters nobody looks on any more while he walks into the home of a player who has no army left to begin with
    const { playerBase: base } = sim.map.zones, late = !!sim.mission.chapters && dist(boss, base) < base.r + 45;
    if (busy || late || boss.hp < boss.maxHp * 0.5) this.charging = true;
    if (this.charging) {
      const guns = men.filter(u => hasTag(u.def, 'indirect')), line = men.filter(u => !guns.includes(u));
      this.send(line.filter(u => !u.engage || dist(u, boss) > 70), boss.x, boss.z, 'attackMove', 8);
      this.order('attack', guns.filter(u => u.orders[0]?.target !== boss.id && !this.foes(u.x, u.z, 34, armed).length), { target: boss.id });
      return;
    }
    if (!sim.mission.walking) { this.send(men, home.x, home.z, 'move', 26); return; }
    // fall in at the Gate, then walk down after him as one body, out of his reach
    const gap = dist(boss, meet), f = Math.min(1, 104 / Math.max(1, gap)), close = men.filter(u => dist(u, boss) < 88);
    if (gap < 100) { this.send(men, home.x, home.z, 'move', 20); return; }
    this.send(close, meet.x, meet.z, 'move', 20);
    this.send(men.filter(u => !close.includes(u)), boss.x + (meet.x - boss.x) * f, boss.z + (meet.z - boss.z) * f, 'attackMove', 20);
  }
}

// ================================================================ the Tidewrights at Quill Point

class Keeper extends Commander {
  constructor(sim, index, difficulty) {
    super(sim, index, difficulty);
    this.home = sim.map.zones.relay;
    this.wing = new Set();                       // aircraft the mission has sent to help Solmark
    this.plan = this.own().filter(u => isStructure(u.def) && u.def.role !== 'relay').map(u => ({ role: u.def.role, x: u.x, z: u.z }));
  }

  tick() {
    this.every(1.4, 'works', this.works);
    this.every(1, 'watch', this.watch);
    this.every(2, 'dock', this.dock);
    this.every(1, 'wing', this.fly);
  }

  /** Mends first, puts back what was lost, then opens a small dock. */
  works() {
    const own = this.own(), { sim } = this, { quill } = this.places;
    for (const u of this.spareBuilders()) {
      if (this.foes(u.x, u.z, 38, armed).length) { this.send([u], quill.refuge.x, quill.refuge.z, 'move', 6); continue; }
      const site = own.find(v => v.built < 1 && sim.time - v.touched > 4);
      if (site) { this.order('repair', [u], { target: site.id }); continue; }
      const hurt = own.filter(v => v !== u && v.built >= 1 && v.hp < v.maxHp * 0.85 && dist(v, this.home) < 60).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (hurt) { this.order('repair', [u], { target: hurt.id }); continue; }
      const gap = this.plan.find(p => !own.some(v => v.def.role === p.role && dist(v, p) < 5) && !this.pending(p.role, p) && sim.canPlace(this.index, this.id(p.role), p.x, p.z).ok);
      if (gap) { this.order('build', [u], { def: this.id(gap.role), x: gap.x, z: gap.z }); continue; }
      if (sim.time > 40 && !own.some(v => v.def.factory) && !this.pending('landfac1')) {
        const at = this.findSite('landfac1', quill.dock.x, quill.dock.z, 36);
        if (at) { this.order('build', [u], { def: this.id('landfac1'), x: at.x, z: at.z }); continue; }
      }
      const dock = own.find(v => v.def.factory && v.producing);
      if (dock && !u.orders.length) this.order('guard', [u], { target: dock.id });
    }
  }

  /** A guard of a handful, never an army: they have a relay to keep, not a war to win. */
  dock() {
    const own = this.own(), f = own.find(u => u.def.factory && u.built >= 1);
    if (!f || f.queue.length) return;
    if (!f.rally) this.order('rally', [f], this.places.quill.muster);
    const n = role => own.filter(u => u.def.role === role).length;
    const role = n('engineer') < 2 ? 'engineer' : n('tank') < 4 ? 'tank' : n('arty') < 1 ? 'arty' : n('aa') < 2 ? 'aa' : null;
    if (role) this.order('produce', [f], { def: this.id(role), count: 1 });
  }

  watch() {
    const guards = this.own().filter(u => isSoldier(u) && !this.loaned.has(u.id));
    if (!guards.length) return;
    const foes = this.foes(this.home.x, this.home.z, 78, u => !isAir(u) && (armed(u) || dist(u, this.home) < 44));
    if (foes.length) {
      const t = nearestTo(this.home, foes), out = dist(t, this.home);
      // meet them at the edge of the towers' range, not in the open where they want us
      const reach = might(guards) > might(foes) * 0.8 ? 70 : 34, f = out > reach ? reach / out : 1;
      this.send(guards.filter(u => !u.engage), this.home.x + (t.x - this.home.x) * f, this.home.z + (t.z - this.home.z) * f, 'attackMove', 8);
      return;
    }
    const { posts } = this.places.quill;
    guards.forEach((u, i) => { const p = posts[i % posts.length]; if (!u.orders.length && dist(u, p) > 14) this.order('move', [u], p); });
  }

  /** The wing over the pan: gunships on the biggest thing that is not fighting the player's flak, fighters around them. */
  fly() {
    const { sim } = this, up = [...this.wing].map(id => sim.units.get(id)).filter(Boolean);
    this.wing = new Set(up.map(u => u.id));
    const ships = up.filter(u => u.def.hover), fighters = up.filter(u => !u.def.hover);
    if (!up.length) return;
    // nobody pokes him while he stands there listening: they wait over the Solmark line until he comes
    const m = sim.mission?.marshal();
    if (sim.mission?.phase === 'stand' && !sim.mission.walking && m) {
      const spire = nearestTo(m, sim.list.filter(u => !u.dead && u.def.role === 'votive' && this.isFoe(u) && dist(u, sim.mission.boss) > 84));
      if (spire) this.order('attack', ships.filter(u => u.orders[0]?.type !== 'attack'), { target: spire.id });
      else this.send(ships, m.x + 28, m.z - 34, 'move');
      this.order('guard', fighters.filter(u => u.orders[0]?.type !== 'guard' && ships.length), { target: ships[0]?.id });
      return;
    }
    const lead = ships.length ? middle(ships) : middle(up), foes = sim.list.filter(u => !u.dead && this.isFoe(u) && sim.intel.contact(this.index, u) >= 1);
    const prey = foes.filter(u => !isAir(u)).sort((a, b) => dist(a, lead) - (a.def.experimental ? 60 : 0) - dist(b, lead) + (b.def.experimental ? 60 : 0) || a.id - b.id)[0];
    if (prey) this.order('attack', ships.filter(u => !u.orders.length || u.orders[0].type !== 'attack'), { target: prey.id });
    else { const at = sim.mission?.boss || nearestTo(lead, sim.unitsOf(0)) || this.home; this.send(ships, at.x, at.z); }
    const bandit = nearestTo(lead, foes.filter(u => isAir(u) && dist(u, lead) < 120));
    if (bandit) this.order('attack', fighters.filter(u => u.orders[0]?.target !== bandit.id), { target: bandit.id });
    else if (ships.length) this.order('guard', fighters.filter(u => !u.orders.length || u.orders[0].type !== 'guard'), { target: ships[0].id });
    else this.send(fighters, lead.x, lead.z);
  }
}

// ================================================================ the Forsworn

class Script extends Commander {
  constructor(sim, index, difficulty) {
    super(sim, index, difficulty);
    this.retinue = new Set();           // soldiers who walk with the Hierarch
    this.march = null;                  // {x, z} where the mission wants the Hierarch
  }

  tick() {
    if (this.stage === 'over') return;
    this.every(0.7, 'boss', this.lead);
    this.every(0.8, 'soldiers', this.soldiers);
  }

  lead() {
    const boss = this.sim.mission?.boss, to = this.march;
    if (!boss || boss.dead || boss.owner !== this.index) return;
    if (to && isNum(to.x) && isNum(to.z)) {
      // he stops for those he came for and burns the rest in passing. Whom a cheat keeps alive he cannot wait to see fall
      const o = boss.orders[0], type = to.hunt || !this.sim.players[0].cheats.safe && this.foes(boss.x, boss.z, 78, u => u.owner === 0 && !isAir(u)).length ? 'attackMove' : 'move';
      if (dist(boss, to) > 12 && (!o || o.type !== type || Math.hypot(o.x - to.x, o.z - to.z) > 9)) this.order(type, [boss], { x: to.x, z: to.z });
      if (dist(boss, to) > 12 || to.wait) return;
    }
    if (boss.orders.length) return;
    const next = this.prey(boss);
    if (next) this.order('attackMove', [boss], { x: next.x, z: next.z });
  }

  /** They hear every footstep in the basin. Nearest first, with a taste for what keeps an army alive. */
  prey(from) {
    const { sim } = this;
    let best = null, least = Infinity;
    for (const u of sim.list) {
      if (u.dead || isAir(u) || !this.isFoe(u)) continue;
      const d = dist(u, from) - (hasTag(u.def, 'economy') ? 12 : hasTag(u.def, 'command') ? 30 : 0) - (sim.players[u.owner].human ? 40 : 0);
      if (d < least) { least = d; best = u; }
    }
    return best;
  }

  soldiers() {
    const { sim } = this, boss = sim.mission?.boss && !sim.mission.boss.dead ? sim.mission.boss : null;
    const men = this.own().filter(u => isSoldier(u) && !hasTag(u.def, 'boss') && !this.loaned.has(u.id));
    const walk = men.filter(u => boss && this.retinue.has(u.id)), free = men.filter(u => !walk.includes(u) && !u.orders.length);
    if (walk.length) {
      // a loose screen between the Hierarch and whoever comes at him
      const foe = nearestTo(boss, this.foes(boss.x, boss.z, 95, u => !isAir(u))), to = foe || this.march || boss, d = dist(to, boss), f = d > 1 ? Math.min(foe ? d : 26, d) / d : 0;
      const x = boss.x + (to.x - boss.x) * f, z = boss.z + (to.z - boss.z) * f;
      this.send(walk.filter(u => !u.engage), x, z, 'attackMove', 14);
    }
    // the rest go in handfuls, so a dozen of them never arrive as a queue
    for (let n = 0; n < 3 && free.length; n++) {
      const first = free[0], squad = free.filter(u => dist(u, first) < 26).slice(0, 8), next = this.prey(first);
      for (const u of squad) free.splice(free.indexOf(u), 1);
      if (next) this.order('attackMove', squad, { x: next.x, z: next.z });
    }
  }
}
