// The lookout: reads what the player's radar and eyes show him, bundles strangers on the move into groups, follows them, and
// says once when a group is really on its way to his buildings. No page and no clock in here, so it runs in Node.
//
// It goes by sim.intel.level and nothing else. Of a radar mark it knows the place, how it moves, and ground or air; what it is
// only once somebody has seen it. Speeds are measured from one look to the next, as a person watching the marks would.
//
//   new Lookout(sim, me, placeName)
//   .look(quiet) -> reports     several times a second. quiet: a film is running, follow but keep still
//   .struck(x, z)               one of ours was hit there: whoever is there needs no report any more, the shooting is one
//   .radio(line)                the mission's own radio announced an attack
//   report = { text, group, n, air, eta, to, from }      group.x, group.z go on moving with the group
//          | { text, airfield, owner, x, z }             the first sight of a hostile air factory
import { hasTag } from '../sim/util.js';
import { calledIn } from '../render/sides.js';

const STEP = 0.4, CELL = 24, COLS = 4096;         // seconds between two looks; who is this close belongs together, neighbours of neighbours too; more cells in a row than any map has
const FRESH = 2, FORGET = 120, LOST = 25;         // seconds: a mark may be missing, is forgotten, and a group was away
// least: fewer are no attack. hold: seconds it must keep coming, and one more for every so many metres beyond FAR. reach: how far out they begin to hurt.
// wind: nobody on the ground walks a straight line, there are rocks in the way. late: with fewer seconds left than this the first shot says it all. Between that and SOON it is said without a number: who comes round the rocks shows late where he is going.
// settle: a column comes into radar man by man, so its number is waited for that long after the last newcomer, unless time presses
const LAND = { least: 3, hold: 1.5, reach: 28, wind: 1.25, late: 3, settle: 1.6, press: 10 }, AIR = { least: 2, hold: 0.8, reach: 8, wind: 1, late: 2, settle: 0.7, press: 3 };
const FAR = 100, DOUBT = 35;                      // from far away it is harder to tell where somebody is going
const SOON = 8, HORIZON = 90;                     // seconds. Below SOON no number is said, it would be wrong before it is read
const REST = 12, SAME = 60, TURN = 0.64;          // seconds between two reports; for so long whoever comes from the same side (cosine) is the same attack
const GROWN = 1.7, MORE = 4;                      // a group is told again when it is this much larger, and by at least so many
const AWAY = 45;                                  // it went back this far and comes again
const FIGHT = 8, NEAR = 60, SAID = 30;            // seconds a hit keeps a group quiet, how near the hit must be, and seconds a radio line does
const RADIO = { raid1: 'land', bombers: 'air' };
const WORDS = { raider: 'light walkers', tank: 'tanks', arty: 'artillery', aa: 'anti-air', heavy: 'heavy tanks', rocket: 'rockets', interceptor: 'fighters', bomber: 'bombers', gunship: 'gunships', penitent: 'soldiers', revenant: 'soldiers' };
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

/** North is towards smaller z. */
export const compass = (dx, dz) => COMPASS[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];
export const aboutMany = n => (n < 8 ? Math.round(n) : n < 20 ? Math.round(n / 2) * 2 : n < 50 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10);
export const aboutTime = s => (s < SOON ? 'seconds away' : s < 27 ? `about ${Math.max(10, Math.round(s / 5) * 5)} s` : s < 85 ? `about ${Math.round(s / 10) * 10} s` : `about ${Math.round(s / 30) / 2} min`);
/** 'Tanks and artillery' once eyes have seen what half of them are, else only how they move. */
export function whatComes(air, kinds, n) {
  const count = {}; let known = 0; for (const k of kinds) if (WORDS[k]) { count[WORDS[k]] = (count[WORDS[k]] || 0) + 1; known++; }
  if (known * 2 < n) return air ? 'Aircraft' : 'Column';
  const [a, b] = Object.entries(count).sort((p, q) => q[1] - p[1]), text = b && a[1] < known * 0.6 ? `${a[0]} and ${b[0]}` : a[0];
  return text[0].toUpperCase() + text.slice(1);
}

/** Where they will come in: the last ground of ours on the line from the building they want to where they are now. h is the way they are heading. */
export function edgeOf(own, { to, from, group }) {
  const far = Math.max(12, Math.hypot(group.x - to.x, group.z - to.z) - 12); let t = 12;
  while (t < far && t < 90 && own.some(b => Math.hypot(b.x - to.x - from.x * t, b.z - to.z - from.z * t) < 14)) t += 4;
  return { x: to.x + from.x * t, z: to.z + from.z * t, h: Math.atan2(-from.x, -from.z) };
}

export class Lookout {
  constructor(sim, me, placeName = () => '') {
    this.sim = sim; this.me = me; this.placeName = placeName;
    this.marks = new Map(); this.groups = new Set(); this.at = -9; this.lastSaid = -99; this.waves = []; this.hits = []; this.hush = { land: -9, air: -9 }; this.fields = new Set();
  }

  struck(x, z) { this.hits.push({ x, z, t: this.sim.time }); if (this.hits.length > 24) this.hits.shift(); }
  radio(line) { if (RADIO[line]) this.hush[RADIO[line]] = this.sim.time + SAID; }

  look(quiet = false) {
    const { sim, me } = this, now = sim.time; if (now - this.at < STEP - 0.01) return [];
    const before = this.at, field = this.read(now, before), own = sim.unitsOf(me).filter(u => u.def.domain === 'structure' && u.built >= 1); this.at = now;
    for (const air of [false, true]) for (const list of this.bundles(air, now)) this.follow(list, air, now);
    for (const g of this.groups) this.measure(g, own, now, before);
    const out = []; if (quiet || !own.length) return out;
    if (field) { const r = this.airfield(field); if (r) out.push(r); }
    const r = this.report(own, now); if (r) out.push(r);
    return out;
  }

  // ---------------------------------------------------------------- what is known
  /** One look at everything that shows. before: when the last one was. Returns a hostile air factory nobody has spoken of yet. */
  read(now, before) {
    const { sim, me, marks, fields } = this, { intel, diplomacy } = sim; let field = null;
    for (const u of sim.list) {
      const { def } = u; if (u.dead || u.owner === me || !diplomacy.hostile(me, u.owner)) continue;
      if (def.domain === 'structure') { if (def.factory === 'air' && !field && !fields.has(u.owner) && intel.level(me, u) >= 2) field = u; continue; }
      const level = intel.level(me, u); if ((level !== 1 && level !== 3) || (level === 3 && hasTag(def, 'boss'))) continue;           // the story and the bar on top speak of the boss
      const { x, z } = u; let m = marks.get(u.id);
      if (!m) marks.set(u.id, m = { air: def.domain === 'air', def: null, group: null, t: -99 });
      if (now - m.t > FRESH && m.t !== before) { m.a = m.b = { x, z, t: now }; m.vx = m.vz = 0; }               // new, or out of sight for a while: no guessing what it did there
      else {
        const dt = now - m.a.t; if (dt > 0) { m.vx = (x - m.a.x) / dt; m.vz = (z - m.a.z) / dt; }
        if (now - m.b.t > 1.4) { m.a = m.b; m.b = { x, z, t: now }; }
      }
      m.x = x; m.z = z; m.t = now; if (level === 3) m.def = def;
    }
    for (const [id, m] of marks) if (now - m.t > FORGET) marks.delete(id);
    while (this.hits.length && now - this.hits[0].t > FIGHT) this.hits.shift();
    return field;
  }

  /** Marks on the move that are close to each other. A coarse grid and a walk from cell to cell, so nobody is held against everybody. */
  bundles(air, now) {
    const cells = new Map(), out = [];
    for (const m of this.marks.values()) {
      if (m.t !== now || m.air !== air || Math.hypot(m.vx, m.vz) < 1.5 || harmless(m)) continue;
      const k = ((m.z / CELL) | 0) * COLS + ((m.x / CELL) | 0), c = cells.get(k); if (c) c.push(m); else cells.set(k, [m]);
    }
    for (const first of cells.keys()) {
      const list = cells.get(first); if (!list.length) continue;
      const all = [], open = [first];
      while (open.length) {
        const k = open.pop(), c = cells.get(k); if (!c?.length) continue;
        all.push(...c); cells.set(k, []);
        for (const j of [-COLS, 0, COLS]) for (const i of [-1, 0, 1]) open.push(k + j + i);
      }
      out.push(all);
    }
    return out.sort((a, b) => b.length - a.length);        // when a group splits, its larger part goes on as the group
  }

  // ---------------------------------------------------------------- the same group from look to look
  follow(list, air, now) {
    const votes = new Map(); let g = null, most = 0;
    for (const m of list) if (m.group) { const n = (votes.get(m.group) || 0) + 1; votes.set(m.group, n); if (n > most) { most = n; g = m.group; } }
    if (!g || g.moved === now) {                       // nobody knows them, or the larger part of a group that split has taken its place
      const old = g; g = { air, x: 0, z: 0, told: old?.told ? list.length : 0, toldAt: old ? old.toldAt : -99, near: old ? old.near : Infinity, away: false, since: 0, size: 0, grew: now, moved: now, coming: null };
      this.groups.add(g);
    }
    if (now - g.moved > LOST && g.told) { g.away = true; g.near = Infinity; }
    for (const [o, n] of votes) if (o !== g && n >= o.list.length / 2) g.told = Math.max(g.told, Math.min(o.told, n));            // two that met: what was said of either still holds
    if (list.length > g.size) g.grew = now;
    g.size = list.length; g.list = list; g.moved = now; for (const m of list) m.group = g;
  }

  /** Where is it, how fast, and which of our buildings does it come for? */
  measure(g, own, now, before) {
    if (g.moved !== now) {                              // it stands, or a larger group took it in, or it is out of sight: it is where its men are, or were seen last
      const left = g.list.filter(m => m.t === now); if (left.length) { g.x = left.reduce((s, m) => s + m.x, 0) / left.length; g.z = left.reduce((s, m) => s + m.z, 0) / left.length; }
      g.coming = null; g.since = 0; if (now - g.moved > FORGET) this.groups.delete(g);
      return;
    }
    let x = 0, z = 0, vx = 0, vz = 0; const n = g.list.length;
    for (const m of g.list) { x += m.x; z += m.z; vx += m.vx; vz += m.vz; }
    g.x = x / n; g.z = z / n; vx /= n; vz /= n; const speed = Math.hypot(vx, vz), { reach, wind } = g.air ? AIR : LAND; let best = null, close = Infinity;
    for (const b of own) {
      const dx = b.x - g.x, dz = b.z - g.z, d = Math.hypot(dx, dz), along = (dx * vx + dz * vz) / (speed || 1), miss = Math.abs(dx * vz - dz * vx) / (speed || 1); close = Math.min(close, d);
      if (speed > 1 && along > 0 && miss < Math.max(40, along * 0.35) && (!best || d < best.d)) best = { b, d, dx, dz };
    }
    if (best) {
      let front = Infinity; for (const m of g.list) front = Math.min(front, Math.hypot(m.x - best.b.x, m.z - best.b.z));
      g.coming = { to: best.b, eta: Math.max(0, front - reach) / speed * wind, ux: -best.dx / (best.d || 1), uz: -best.dz / (best.d || 1), front }; g.since ||= before;           // the way it goes was measured from the last look to this one
    } else { g.coming = null; g.since = 0; }
    if (g.told) { g.near = Math.min(g.near, close); if (close > g.near + AWAY) g.away = true; }
  }

  // ---------------------------------------------------------------- when to speak
  report(own, now) {
    this.waves = this.waves.filter(w => now - w.t < SAME);
    let first = null; const ready = [];
    for (const g of this.groups) {
      const { coming: c } = g, { least, hold, late, settle, press } = g.air ? AIR : LAND; if (!c || now < this.hush[g.air ? 'air' : 'land'] || now - g.since < hold + Math.max(0, c.front - FAR) / DOUBT || c.eta > HORIZON) continue;
      if (g.told && g.away && now - g.toldAt > SAME) { g.told = 0; g.away = false; g.near = Infinity; }
      const n = g.list.length; if (g.told ? n < Math.max(g.told * GROWN, g.told + MORE) : g.list.reduce((s, m) => s + weight(m), 0) < least) continue;
      if (c.eta < late || this.hits.some(h => Math.hypot(h.x - g.x, h.z - g.z) < NEAR || Math.hypot(h.x - c.to.x, h.z - c.to.z) < NEAR)) continue;      // it is here: the first shot says so itself
      if (now - g.grew < settle && now - g.since < settle * 4 && c.eta > press) continue;
      ready.push(g); if (!first || c.eta < first.coming.eta) first = g;
    }
    if (!first) return null;
    // everybody who comes from the same side is one attack, and one sentence
    const { air, coming: { ux, uz, to, eta } } = first, all = ready.filter(g => g.air === air && g.coming.ux * ux + g.coming.uz * uz > TURN), marks = all.flatMap(g => g.list), n = marks.length;
    const wave = this.waves.find(w => w.air === air && w.ux * ux + w.uz * uz > TURN);
    if (wave && n < Math.max(wave.n * GROWN, wave.n + MORE)) { for (const g of all) this.tell(g, wave.t); return null; }
    if (now - this.lastSaid < REST) return null;
    for (const g of all) this.tell(g, now);
    if (wave) { wave.n = n; wave.t = now; wave.ux = ux; wave.uz = uz; } else this.waves.push({ air, ux, uz, n, t: now });
    this.lastSaid = now;
    const text = `${whatComes(air, marks.map(m => m.def?.role), n)} ${this.where(first, to, own)}, about ${aboutMany(n)}, ${aboutTime(eta)}`;
    return { text, group: first, n, air, eta, to, from: { x: ux, z: uz } };
  }
  tell(g, t) { g.told = g.list.length; g.toldAt = t; g.away = false; g.near = Infinity; }

  /** A name says it best when they come for a place far from home, or stand at one now. Else the side they come from. */
  where(g, to, own) {
    const at = u => this.placeName(this.sim, u.x, u.z), home = at(own.find(u => u.def.factory) || own[0]), goal = at(to), here = at(g);
    if (goal && goal !== home) return `heading for ${goal}`;
    return here && here !== home ? `at ${here}` : `from the ${compass(g.x - to.x, g.z - to.z)}`;
  }

  /** Aircraft are too fast for a warning to help much, so the first look at a place where they are built is worth a word. */
  airfield(u) {
    const { sim, me, fields } = this; fields.add(u.owner);
    if (sim.unitsOf(me).some(o => hasTag(o.def, 'antiair') && o.built >= 1)) return null;
    return { airfield: u, owner: u.owner, x: u.x, z: u.z, text: `${calledIn(sim, u.owner)} has an airfield. Build anti-air` };
  }
}

/** Seen, and no danger to anybody: scouts and builders. */
const harmless = m => !!m.def && (hasTag(m.def, 'scout') || hasTag(m.def, 'builder'));
const weight = m => (m.def?.experimental ? 3 : m.def?.tier > 1 ? 1.5 : 1);
