// Harrow's second line. Beaten on his hill he walks away under a dome while his men stand in the way, digs in at the place
// `fallback` of the map and attacks from there. Nothing appears in his camp: machines and builders come from the edge of the
// map on foot, walls are raised by the builders, and the forge there makes the rest out of what the road brings him.
// He keeps his old mind (Column in ai.js) and its habits; from start() on this runs in its place and tells it where he lives now.
import { DEFS, isBuilder, isStructure } from '../data/units.js';
import { CHAPTERS } from '../data/chapters.js';
import { CELL } from './map.js';
import { clamp, hasTag, isAir } from './util.js';
import { might } from './ai.js';

const ME = 0, NEAR = 62;                       // NEAR: what counts as his camp
const LEAVE = 45;                              // seconds after which a Frame that is lost or stuck no longer keeps the camp waiting
const MEND = 75;                               // and for so long after he got there he cannot be beaten by what was done to him on the hill
const COLUMN = ['heavy', 'tank', 'heavy', 'rocket', 'tank', 'heavy', 'warden', 'tank'];             // who walks in a column, over and over
const MIX = { heavy: 5, tank: 3, rocket: 2, arty: 1.4, warden: 0.8 };        // what his forge there makes, in shares
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const armed = u => u.def.weapons.length > 0;
const middle = list => ({ x: list.reduce((s, u) => s + u.x, 0) / list.length, z: list.reduce((s, u) => s + u.z, 0) / list.length });
const nearestTo = (p, list) => list.reduce((best, u) => (!best || dist(p, u) < dist(p, best) ? u : best), null);
const price = list => list.reduce((s, u) => s + u.def.cost.alloy, 0);

/** Open ground for so many machines around a spot, two cells apart, the nearest first, and none of it where the player looks at this moment. Whoever comes from outside comes from there. */
export function unseen(sim, at, count, reach = 130) {
  const vis = sim.intel.vis[ME], { nav } = sim, { gn: GN } = sim.map, ci = Math.floor(at.x / CELL), cj = Math.floor(at.z / CELL), n = Math.ceil(reach / CELL), all = [], out = [];
  const lit = (i, j) => [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].some(([a, b]) => vis[(j + b) * GN + i + a] === 2);
  for (let j = Math.max(3, cj - n); j <= Math.min(GN - 4, cj + n); j++) for (let i = Math.max(3, ci - n); i <= Math.min(GN - 4, ci + n); i++) {
    const k = j * GN + i; if (!nav.blocked[k] && nav.comp[k] === nav.mainComp) all.push({ i, j, d: Math.hypot(i - ci, j - cj) + (lit(i, j) ? 1000 : 0) });      // seen from everywhere: then the nearest will have to do
  }
  for (const c of all.sort((a, b) => a.d - b.d || a.j - b.j || a.i - b.i)) { if (out.length >= count) break; if (!out.some(o => Math.abs(o.i - c.i) < 2 && Math.abs(o.j - c.j) < 2)) out.push(c); }
  return Array.from({ length: count }, (_, k) => (out[k] ? { x: (out[k].i + 0.5) * CELL, z: (out[k].j + 0.5) * CELL } : { x: at.x, z: at.z }));
}

export class SecondLine {
  constructor(sim, ai, level) {
    this.sim = sim; this.ai = ai; this.level = level;
    const { playerBase, fallback = playerBase } = sim.map.zones, d = Math.max(1, dist(fallback, playerBase));
    this.place = { x: fallback.x, z: fallback.z };
    this.from = { ...(fallback.from || this.place) };                                            // where the road comes over the edge
    this.ahead = { x: (playerBase.x - fallback.x) / d, z: (playerBase.z - fallback.z) / d };     // towards the Solmark shelf
    this.far = clamp(d / 305, 1, 1.35);                                                      // on a wide ground everybody walks longer, so the clock gives more time there
    this.muster = this.spot(20, 0);
    this.dug = false; this.early = new Set();          // has the digging begun, and who came for it: nobody else may order them about until he is here
    this.on = false;                     // does he live here yet?
    this.state = 'flight';               // 'flight' until his Frame is there, 'camp' after that
    this.beaten = false;
    this.leftAt = 0; this.campAt = null;
    this.marches = []; this.left = [];   // columns still to come, and what he still has to blow up on his hill
    this.sites = level.build.map(() => null);          // where each wall of the plan went, and how often it was begun
    this.columns = 0; this.strikes = 0; this.nextStrike = Infinity;
    this.spent = 0;                      // alloy that went into machines from the forge here, see `forge` of the level
    this.mended = false; this.forged = false; this.most = 0;  // has the forge ever stood, and the best army he had here
    if (ai) ai.line = this;
  }

  /** The Gate has fallen. A crew comes over the edge with a guard and begins to raise walls, long before he needs them. */
  dig() {
    const { sim, ai, level } = this, p = ai.player;
    this.dug = true;
    p.alloy += level.stock.alloy; p.power += level.stock.power;
    for (const u of this.arrive(level.crew)) { this.early.add(u.id); ai.loaned.add(u.id); }
  }
  /** While he still holds his hill the crew here works by itself. */
  prepare() {
    const { ai } = this;
    if (!this.dug || this.on) return;
    ai.every(1, 'camp', () => { this.build(); ai.send(this.men().filter(u => this.early.has(u.id) && u.def.role !== 'warden'), this.muster.x, this.muster.z, 'attackMove', 18); });
  }

  /** He leaves. What stands on the hill he does not leave to anybody: drills, plants and forges go up one after the other. */
  start() {
    const { sim, ai, level } = this, f = ai.frameUnit(), p = ai.player, home = sim.map.zones.varnBase;
    this.on = true; this.leftAt = sim.time;
    if (!this.dug) this.dig();
    for (const id of this.early) ai.loaned.delete(id);
    this.early.clear();
    this.marches = level.marches.map(after => sim.time + after);
    this.left = ai.own().filter(u => isStructure(u.def) && !armed(u) && dist(u, home) < home.r + 20).sort((a, b) => dist(b, f || home) - dist(a, f || home)).map(u => u.id);
    for (const a of ai.attacks) if (a.state !== 'over') ai.disband(a);
    ai.garrison.clear();
    p.grant = { ...level.supply };
    if (!f) return;
    ai.loaned.delete(f.id);
    const { speed, dome } = CHAPTERS.flight;
    this.wear(f, { ...f.def, speed: f.def.speed * speed, shield: { ...dome } });
    sim.emit({ t: 'shieldUp', id: f.id });
    ai.order('move', [f], this.place);
  }

  /** Another body for the same man: his share of health stays. */
  wear(f, def) { const share = f.hp / f.maxHp; this.sim.setDef(f, def); f.hp = f.maxHp * share; }

  spot(ahead, aside) { const a = this.ahead; return { x: this.place.x + a.x * ahead - a.z * aside, z: this.place.z + a.z * ahead + a.x * aside }; }
  since() { return this.sim.time - this.leftAt; }
  here() { return this.ai.own().filter(u => dist(u, this.place) < NEAR); }
  forge() { return this.here().find(u => u.def.factory === 'land' && u.built >= 1) || null; }

  tick() {
    const { ai, sim } = this;
    if (!this.beaten && this.marches.length && sim.time >= this.marches[0]) { this.marches.shift(); this.columns++; this.arrive(this.column()); }
    if (this.left.length && this.since() > 4 && sim.tickNo % 7 === 0) { const u = sim.units.get(this.left.shift()); if (u && u.owner === ai.index) sim.kill(u); }
    ai.every(1, 'economy', () => this.build());
    ai.every(1.3, 'factories', () => this.forgeOn());
    ai.every(0.7, 'frame', () => this.frame());
    ai.every(0.8, 'army', () => this.army());
    ai.every(1.1, 'air', ai.air);
    if (ai.stage === 'stand') ai.every(20, 'shipments', ai.ship);
  }

  /** Who comes next: as many as it takes to stand up to what Solmark has by now. */
  column() {
    const { ai, level } = this, m = this.sim.mission.chapters.strength(), theirs = m * level.match * clamp((m / level.par) ** 2, 0.4, 1.8), men = this.men(), out = [];         // his men from the hill count too: some of them are still on the way
    for (let n = 0; n < level.most && (n < level.least || might(men) < theirs); n++) { const role = COLUMN[n % COLUMN.length], def = DEFS[ai.id(role)]; out.push([role, 1]); men.push({ def, built: 1, hp: def.hp }); }
    return out;
  }

  /** A column over the edge of the map. */
  arrive(men) {
    const { sim, ai } = this, roles = men.flatMap(([role, count]) => Array(count).fill(role)), at = unseen(sim, this.from, roles.length);
    return roles.map((role, i) => sim.spawn(ai.id(role), ai.index, at[i].x, at[i].z, Math.atan2(this.place.x - at[i].x, this.place.z - at[i].z)));
  }

  /** After the truce, however badly he was beaten: machines over the edge until he is worth `missing` alloy more. */
  reserve(ids, missing) {
    const men = [];
    for (let n = 0; missing > 0 && n < 40; n++) { const id = ids[n % ids.length]; men.push([DEFS[id].role, 1]); missing -= DEFS[id].cost.alloy; }
    this.arrive(men);
  }

  // -------------------------------------------------------------- the camp goes up

  build() {
    const { sim, ai } = this, own = ai.own(), boss = ai.boss(), f = ai.frameUnit(), { place } = this;
    let crew = own.filter(u => u.built >= 1 && isBuilder(u.def) && u !== f && (this.on ? !ai.loaned.has(u.id) : this.early.has(u.id)));
    if (boss) { const close = crew.filter(u => dist(u, boss) < 98); ai.send(close, this.from.x, this.from.z, 'move', 20); crew = crew.filter(u => !close.includes(u)); }
    ai.send(crew.filter(u => dist(u, place) > NEAR), place.x, place.z, 'move', 20);              // the builders of the hill come along
    const free = crew.filter(u => dist(u, place) <= NEAR && (!u.orders.length || ['guard', 'move'].includes(u.orders[0].type)));
    if (!free.length) return;
    if (this.state === 'camp' && f && f.hp < f.maxHp * 0.95 && dist(f, place) < NEAR) { ai.order('repair', free.splice(0, 2), { target: f.id }); if (!free.length) return; }
    // all of them at one thing: it stands sooner, and whoever watches sees a camp grow
    const site = own.find(u => u.built < 1 && dist(u, place) < NEAR);
    if (site) { ai.order('repair', free, { target: site.id }); return; }
    const forge = this.forge();
    if (forge?.upgrading != null) { ai.order('guard', free.filter(u => u.orders[0]?.target !== forge.id), { target: forge.id }); return; }
    if (forge?.def.upgradeTo && !forge.producing) { ai.order('upgrade', [forge]); return; }
    for (let i = 0; i < this.sites.length; i++) {
      const [role, ahead, aside] = this.level.build[i], s = this.sites[i];
      if (!this.on && DEFS[ai.id(role)].factory) continue;                                       // the forge waits for the smith
      if (s && (s.tries > 1 || own.some(u => isStructure(u.def) && dist(u, s) < 3))) continue;   // a wall that fell twice is left alone
      const want = this.spot(ahead, aside), at = ai.findSite(role, want.x, want.z, 24);
      if (!at || !ai.order('build', free, { def: ai.id(role), x: at.x, z: at.z })) continue;
      this.sites[i] = { x: at.x, z: at.z, tries: (s?.tries || 0) + 1 };
      return;
    }
    const hurt = this.here().find(u => u.built >= 1 && u !== f && u.hp < u.maxHp * 0.7 && isStructure(u.def));
    if (hurt) ai.order('repair', free, { target: hurt.id });
    else if (forge) ai.order('guard', free.filter(u => u.orders[0]?.target !== forge.id), { target: forge.id });
  }

  /** Only the forge at the camp works: heavy plate first, and builders when there are none left. */
  forgeOn() {
    const { ai, muster } = this, f = this.forge();
    if (!f || f.upgrading !== null) return;
    if (!f.rally || dist(f.rally, muster) > 4) ai.order('rally', [f], muster);
    if (f.queue.reduce((s, q) => s + q.count, 0) > 0 || (f.def.upgradeTo && !this.beaten && ai.own().some(u => u.def.role === 'engineer2'))) return;
    const own = ai.own(), n = role => own.filter(u => u.def.role === role).length;
    let pick = n('engineer2') + n('engineer') ? null : f.def.tier > 1 ? 'engineer2' : 'engineer', least = Infinity;
    if (!pick && price(this.guards()) >= (ai.stage === 'stand' ? Math.max(3000, this.level.army) : this.level.army)) return;
    // the plate he brought runs out, so whoever keeps at him gets through in the end, whatever ground it is and however many drills he has left
    if (!pick && ai.stage === 'war' && this.spent >= (this.level.forge ?? Infinity)) return;
    if (!pick) for (const role in MIX) { const share = (n(role) + 0.5) / MIX[role]; if ((f.def.tier > 1 || DEFS[ai.id(role)].tier < 2) && share < least) { least = share; pick = role; } }
    const id = ai.id(pick);
    if (ai.order('produce', [f], { def: id, count: 1 }) && armed({ def: DEFS[id] })) this.spent += DEFS[id].cost.alloy;
  }

  // -------------------------------------------------------------- the Frame

  frame() {
    const { sim, ai, place } = this, f = ai.frameUnit();
    if (this.state === 'flight') {
      if (!f ? this.since() > LEAVE : dist(f, place) < 18 || this.since() > LEAVE * 2.4) this.settle(f);
      else if (f && f.orders[0]?.type !== 'move') ai.order('move', [f], place);
      return;
    }
    if (!f) return;
    // the dome stays over him until his builders have seen to him
    if (f.def.shield && (f.hp > f.maxHp * 0.92 || !f.shieldUp || sim.time - this.campAt > 25)) this.wear(f, this.body(f));
    const near = ai.foes(f.x, f.z, 62, u => !isAir(u)), guns = near.filter(armed);
    if (ai.breach(f, near)) return;
    if (guns.length && f.hp < f.maxHp * 0.62) {                                                  // behind the forge, where they mend him
      const foe = middle(guns), d = Math.max(1, dist(foe, place)), x = place.x + (place.x - foe.x) / d * 26, z = place.z + (place.z - foe.z) / d * 26;
      if (dist(f, { x, z }) > 12) ai.send([f], x, z, 'move', 6);
      return;
    }
    if (dist(f, place) > 36) { ai.send([f], place.x, place.z, 'move', 6); return; }
    if (guns.length) { const foe = nearestTo(f, guns); if (dist(foe, place) < 58) ai.send([f], foe.x, foe.z, 'attackMove', 8); return; }
    if (f.orders.length) return;
    const site = this.here().find(u => u.built < 1), forge = this.forge();
    if (site) ai.order('repair', [f], { target: site.id }); else if (forge) ai.order('guard', [f], { target: forge.id });
  }

  settle(f) {
    this.state = 'camp'; this.campAt = this.sim.time;
    this.nextStrike = this.sim.time + this.level.pace * 0.7;
    if (!f) return;
    const up = f.shieldUp, left = f.shield;
    this.wear(f, { ...this.body(f), shield: { ...CHAPTERS.flight.dome } });
    f.shieldUp = up; f.shield = up ? left : 0;
  }
  /** His old legs again, and more plate than on the hill. */
  body(f) { const base = DEFS[f.def.id]; return { ...base, hp: this.plate(base.hp) }; }
  plate(hp) { return Math.round(hp * this.level.frame); }

  // -------------------------------------------------------------- his men

  men() { return this.ai.own().filter(u => armed(u) && u.def.speed > 0 && !isAir(u) && u.built >= 1 && !hasTag(u.def, 'command')); }
  guards() { return this.men().filter(u => dist(u, this.place) < 90); }

  army() {
    const { sim, ai, muster, place } = this;
    if (ai.stage === 'stand') { ai.stand(place, muster); this.follow(); return; }
    for (const a of ai.attacks) if (a.state !== 'over') ai.lead(a);
    if (this.since() < CHAPTERS.flight.cover) return;                                            // they stand in the way so that he gets out
    const pool = ai.pool();
    this.most = Math.max(this.most, might(this.guards()));
    const guests = ai.stage === 'war' ? ai.foes(place.x, place.z, 92, u => armed(u) && !isAir(u)) : [];
    if (guests.length) {
      const first = nearestTo(place, guests), at = middle(guests.filter(u => dist(u, first) < 40)), home = pool.filter(u => dist(u, place) < 120);
      ai.send(home.filter(u => dist(u, at) > 26 || !u.engage), at.x, at.z, 'attackMove', 12);
      ai.send(pool.filter(u => !home.includes(u)), muster.x, muster.z, 'attackMove', 22);
      return;
    }
    ai.send(pool.filter(u => dist(u, muster) > 34), muster.x, muster.z, this.since() < 40 || ai.stage === 'parley' ? 'move' : 'attackMove', 22);
    this.follow();
    if (this.state === 'camp' && ai.marches() && sim.time >= this.nextStrike) this.strike(pool);
  }

  /** Shields walk with the heaviest machines. */
  follow() {
    const { ai } = this, domes = ai.own().filter(u => u.def.role === 'warden' && u.built >= 1), heavy = this.men().filter(u => u.def.role === 'heavy');
    if (!domes.length) return;
    if (heavy.length) domes.forEach((u, i) => { if (u.orders[0]?.type !== 'guard') ai.order('guard', [u], { target: heavy[i % heavy.length].id }); });
    else ai.send(domes, this.place.x, this.place.z, 'move', 20);
  }

  /** What he can spare goes for the nearest thing of ours that he knows. Each one is a little bigger than the last. */
  strike(pool) {
    const { sim, ai, level } = this, want = level.strike[Math.min(this.strikes, level.strike.length - 1)], here = pool.filter(u => dist(u, this.muster) < 70);
    const spare = price(here) - level.guard, pick = [];
    if (spare < want * 0.6) { this.nextStrike = sim.time + 8; return; }
    let sum = 0;
    for (const u of here.sort((a, b) => b.def.tier - a.def.tier || a.id - b.id)) { if (sum >= Math.min(want, spare)) break; pick.push(u); sum += u.def.cost.alloy; }
    this.strikes++; this.nextStrike = sim.time + level.pace * (0.9 + sim.rng() * 0.2);
    const a = { n: ai.attacks.length, kind: 'assault', road: 'line', route: [], leg: 0, ids: pick.map(u => u.id), size: pick.length, state: 'march', at: sim.time, goal: null, target: 0 };
    ai.attacks.push(a); ai.lead(a);
  }

  /** Broken when his Frame has had enough, or when the forge is gone and hardly anybody is left. */
  broken() {
    if (this.state !== 'camp') return false;
    const f = this.ai.frameUnit(), forge = this.forge(); if (forge) this.forged = true;
    // he came here with holes in his plate: they count only once he has been mended, or has had the time for it
    if (f && f.hp > f.maxHp * 0.6) this.mended = true;
    if (f && (this.mended || this.sim.time - this.campAt > MEND) && f.hp < f.maxHp * CHAPTERS.flight.broken) return true;
    return !forge && (this.forged || this.since() > 200) && might(this.guards()) < clamp(this.most * 0.35, 150, 900);
  }
}
