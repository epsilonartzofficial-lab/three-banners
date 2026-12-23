// Everything close to home: who comes too near, how many are sent against them, where the Frame is while that goes on, and the scouts,
// who are the eyes of all the rest.
import { DEFS, ABILITIES } from '../data/units.js';
import { dist, nearestTo } from './commander.js';
import { walk } from './rival-land.js';
import { isAir } from './util.js';

const NEAR = 54;                        // this close to something of ours an enemy is an alarm
const HOME = 105;                       // and this close to home it is everybody's business

export class Guard {
  constructor(me) {
    this.me = me;
    this.hot = 0;                        // enemy might at our home right now
    this.posts = new Map();              // unit id -> until when it defends something
    this.sores = [];                     // { x, z, at, weight }: where we were attacked
    this.wary = 0;                       // until when the Frame keeps back
    this.trips = new Map();              // scout id -> { x, z, until }
  }

  holds(u) { return (this.posts.get(u.id) || 0) > this.me.sim.time; }
  busy() { return this.wary > this.me.sim.time; }
  /** The place that hurts the most and has not been seen to, or null. */
  sore() { const { time } = this.me.sim, list = this.sores.filter(s => time - s.at < 240 && s.weight > 40); return list.length ? list.reduce((a, b) => (b.weight > a.weight ? b : a)) : null; }
  mark(at, weight) {
    const { time } = this.me.sim, s = this.sores.find(q => dist(q, at) < 40); if (s) { s.weight = Math.min(900, s.weight * 0.9 + weight * 0.4); s.at = time; } else this.sores.push({ x: at.x, z: at.z, at: time, weight });
    if (this.sores.length > 10) this.sores.shift();
  }

  // -------------------------------------------------------------- alarms

  watch() {
    const { me } = this, { sim, eyes, war } = me, { time } = sim, r = me.roster();
    for (const [id, until] of this.posts) if (until < time) this.posts.delete(id);
    const firm = r.firm.concat(r.sites), mates = sim.list.filter(u => u.owner !== me.index && !me.isFoe(u) && !u.dead && u.built >= 1 && u.def.footprint), threats = [];
    this.hot = 0;
    for (const n of eyes.notes.values()) {
      if (n.firm || !eyes.now(n)) continue;
      const b = eyes.book(n); if ((!b.down && b.trade !== 'line') || b.air) continue;
      const at = firm.find(u => Math.abs(u.x - n.x) < NEAR && Math.abs(u.z - n.z) < NEAR && dist(u, n) < Math.max(NEAR, b.reach + 10)) || (r.frame && dist(r.frame, n) < NEAR ? r.frame : null), friend = at ? null : mates.find(u => dist(u, n) < 40); if (!at && !friend) continue;
      const w = eyes.weigh(n), t = threats.find(q => dist(q, n) < 46); if (t) { t.notes.push(n); t.might += w; if (at && !t.at) { t.at = at; t.friend = null; } } else threats.push({ x: n.x, z: n.z, notes: [n], might: w, at, friend });
      if (dist(n, me.home) < HOME) this.hot += w;
    }
    for (const t of threats) if (t.at) this.mark(t.at, t.might);
    if (!threats.length) return;
    // the worst first, and home before everything else
    const weight = t => t.might * (t.friend ? 0.3 : 1) + (dist(t, me.home) < HOME ? 1000 : 0) - dist(t, me.home), pool = war.free(r).filter(u => me.read(u.def.id).down);
    for (const t of threats.sort((a, b) => weight(b) - weight(a)).slice(0, 3)) {
      if (me.hands < 1) return;
      const home = dist(t, me.home) < HOME, theirs = eyes.hands(t.notes), guns = firm.filter(u => u.built >= 1 && me.read(u.def.id).down && dist(u, t) < me.read(u.def.id).reach + 8), list = war.hands(guns), men = [];
      if (home && r.frame && dist(r.frame, t) < 50 && !this.busy()) list.push({ b: me.read(r.frame.def.id), n: Math.sqrt(r.frame.hp / r.frame.maxHp) * 0.7 });
      const near = pool.filter(u => !men.includes(u) && (this.posts.get(u.id) || 0) < time + 1.5).sort((a, b) => dist(a, t) - dist(b, t) || a.id - b.id), want = home ? 1.7 : 1.35; let odds = eyes.odds(list, theirs);
      for (let i = 0; i < near.length && odds < want; i += 2) { for (const u of near.slice(i, i + 2)) { if (dist(u, t) > (home ? 260 : 190)) continue; men.push(u); list.push(...war.hands([u])); } odds = eyes.odds(list, theirs); }
      // not one after the other into their guns: a place far out is let go, home is held by everybody
      if (odds < 0.75 && !home) continue;
      if (home && odds < 0.95 && war.finale() < 0.6) for (const q of war.squads) if (q.state === 'march' && q.at && dist(q.at, me.home) < me.far * 0.6 && !(dist(q.at, q.goal) < 70)) war.recall(q);
      if (!men.length) continue;
      for (const u of men) { this.posts.set(u.id, time + 5); pool.splice(pool.indexOf(u), 1); }
      const close = nearestTo(men[0], t.notes); me.send(men.filter(u => !u.engage), close.x, close.z, 'attackMove', 10);
    }
  }

  // -------------------------------------------------------------- the Frame

  /** The one machine that must not fall. It fights when it is stronger, and is gone before it is not. */
  frame() {
    const { me } = this, { sim, eyes, level, war } = me, { time } = sim, { frame, own } = me.roster(); if (!frame || me.hands < 1) return;
    const foes = eyes.near(frame.x, frame.z, 74, n => eyes.now(n) && eyes.armed(n) && !eyes.book(n).air), health = frame.hp / frame.maxHp; let odds = 9;
    if (foes.length) {
      const list = war.hands(own.filter(u => u !== frame && u.built >= 1 && me.read(u.def.id).down && dist(u, frame) < 62)); list.push({ b: me.read(frame.def.id), n: Math.sqrt(health) });
      odds = eyes.odds(list, eyes.hands(foes));
      if (this.breach(frame, foes)) return;
    }
    if (war.leads(frame)) return;                               // the last march of all: there it stays with the others
    const shy = 0.7 + 0.5 * level.wits, danger = foes.length && (odds < shy || (health < 0.5 && odds < shy * 1.9)), hurt = health < 0.4 && foes.length > 0;
    if (danger || hurt) {
      if (this.wary > time + 2.5 && frame.orders[0]?.type === 'move') return;
      const to = this.refuge(frame, foes); this.wary = time + 7; if (to && dist(to, frame) > 8) me.order('move', [frame], to); return;
    }
    if (this.busy()) return;
    if (dist(frame, me.home) > 100 && !frame.orders.length) { me.order('move', [frame], me.home); return; }
    // whoever is weaker than the Frame is met by it, as long as that does not lead it away
    const close = foes.length && nearestTo(frame, foes); if (close && odds > 1.6 && health > 0.6 && dist(close, me.home) < 74 && dist(close, frame) > 40 && !frame.orders.some(o => o.type === 'attackMove') && level.wits > 0.5) me.order('attackMove', [frame], { x: close.x, z: close.z });
  }

  /** Where it is quiet: behind, between his own guns, anywhere but here. */
  refuge(frame, foes) {
    const { me } = this, { eyes, land } = me, list = [me.back, me.home]; for (const u of me.roster().firm) if (me.read(u.def.id).down || u.def.factory || u.def.shield) list.push(u);
    for (let a = 0; a < 8; a++) { const x = frame.x + Math.sin(a * Math.PI / 4) * 60, z = frame.z + Math.cos(a * Math.PI / 4) * 60; if (x > 14 && z > 14 && x < land.size - 14 && z < land.size - 14 && walk(land, { x, z }, me.home) < 400) list.push({ x, z }); }
    let best = null, least = Infinity;
    for (const p of list) { let v = eyes.at(eyes.ground, p) - eyes.at(eyes.mine, p) * 0.4 + dist(p, frame) * 0.8 + dist(p, me.home) * 0.5; for (const n of foes) v += Math.max(0, 70 - dist(p, n)) * 3; if (v < least) { least = v; best = p; } }
    return best && { x: best.x, z: best.z };
  }

  /** The big shot goes where it is worth its power: into a crowd, or at something heavy. */
  breach(frame, foes) {
    const { me } = this, { sim, eyes, level, player: p } = me, id = frame.def.abilities.find(a => ABILITIES[a]?.damage); if (!id || frame.cooldown[id] > 0) return false;
    const a = ABILITIES[id]; if (p.power < a.power * 1.15 || level.wits < 0.1 || sim.rng() > 0.25 + level.wits) return false;
    let best = null, most = 95;
    for (const n of eyes.near(frame.x, frame.z, a.range * 0.97, q => eyes.now(q) && !!q.def && !eyes.book(q).air)) {
      let v = 0; for (const q of eyes.near(n.x, n.z, a.splash, t => !!t.def && !eyes.book(t).air)) { const b = eyes.book(q), hp = DEFS[q.def].hp * q.hp; v += b.price * Math.min(1, a.damage / Math.max(1, hp)) * (b.trade === 'frame' ? 6 : 1) * (q === n ? 1 : 0.7); }
      if (v > most) { most = v; best = n; }
    }
    return !!best && me.order('ability', [frame], { ability: id, target: best.id });
  }

  // -------------------------------------------------------------- scouts

  wantsScouts(r) { const { me } = this, m = me.minute(); return m < 0.5 ? 0 : Math.min(1 + (me.doors.length > 1 ? 1 : 0) + (m > 6 ? 1 : 0), 3); }

  /** Each goes where nobody has looked for the longest time: first the homes of the others, then the seams, then the rest. Around guns, not over them. */
  scout() {
    const { me } = this, { sim, eyes, land, war } = me, { time } = sim, r = me.roster(); for (const id of this.trips.keys()) if (!r.scouts.some(u => u.id === id)) this.trips.delete(id);
    const seams = sim.map.seams;
    for (const u of r.scouts) {
      if (me.hands < 1) return;
      const air = isAir(u), grid = air ? eyes.sky : eyes.ground, trip = this.trips.get(u.id), hurt = u.hp < u.maxHp * 0.5;
      if (trip && u.orders.length && time < trip.until && eyes.at(grid, trip) < 420) continue;
      let best = null, most = 0;
      const look = (p, w) => { const age = Math.min(400, time - Math.max(-60, eyes.at(eyes.looked, p))), risk = eyes.at(grid, p); if (age < 25 || [...this.trips].some(([id, t]) => id !== u.id && dist(t, p) < 70)) return; const v = age * w / (90 + dist(p, u)) / (1 + risk / (air ? 60 : 90)); if (v > most) { most = v; best = p; } };
      for (const d of me.doors) look(d, 5);
      for (const s of seams) look(s, dist(s, me.home) < 90 ? 0.4 : 1.3);
      for (let i = 0; i < 8; i++) { const p = { x: 24 + sim.rng() * (land.size - 48), z: 24 + sim.rng() * (land.size - 48) }; if (air || walk(land, p, me.home) < Infinity) look(p, 0.7); }
      if (!best || hurt) { me.send([u], me.home.x, me.home.z, 'move', 20); continue; }
      // it does not have to stand in it to see it
      const far = Math.max(0, u.def.vision * 0.72), d = dist(best, u) || 1, at = eyes.at(grid, best) > 40 && d > far ? { x: best.x + (u.x - best.x) / d * far, z: best.z + (u.z - best.z) / d * far } : { x: best.x, z: best.z };
      this.trips.set(u.id, { x: best.x, z: best.z, until: time + 60 });
      const path = air ? null : war.way(u, me.ground(at), 30, 1.6); if (!path || path.length < 2) { me.order('move', [u], air ? at : me.ground(at)); continue; }
      const mid = path[Math.floor(path.length / 2)]; if (me.order('move', [u], mid)) me.order('move', [u], { ...me.ground(at), queue: true });
    }
  }

  /** What a friend is short of. He would say so himself, so this is no secret. */
  help(r) {
    const { me } = this, { sim, player: p, index } = me; if (p.alloy < p.capAlloy * 0.85) return;
    const poor = sim.setup.players.map((q, i) => i).filter(i => i !== index && !sim.diplomacy.hostile(index, i) && !sim.players[i].defeated && sim.players[i].alloy < sim.players[i].capAlloy * 0.25)[0];
    if (poor !== undefined && r.frame) me.order('gift', [r.frame], { to: poor, alloy: Math.floor(p.alloy * 0.25) });
  }
}
