// Where each member of a group should stand when it arrives.
import { clamp, isAir, isNum, hasTag } from './util.js';
import { STEP } from '../data/rules.js';

/** Front line first, then everyone else, then the guns and helpers that belong behind it. */
function rank(u) {
  if (hasTag(u.def, 'experimental')) return 0;
  if (hasTag(u.def, 'direct')) return 0;
  if (hasTag(u.def, 'command') || hasTag(u.def, 'builder') || hasTag(u.def, 'scout')) return 1;
  return 2;
}

/**
 * Loose ranks around x,z facing away from where the group is coming from.
 * Returns a Map from unit to { x, z }. Every place given out can be walked to from the goal.
 * With `face`, a heading, they look that way wherever they come from; `from` then says where each of them sets out.
 */
export function formation(sim, units, x, z, face = NaN, from = self) {
  if (!isNum(face)) from = self;
  const spots = new Map(), ground = units.filter(u => !isAir(u)), air = units.filter(isAir);
  for (const group of [ground, air]) {
    if (group.length === 1) spots.set(group[0], { x, z });
    else if (group.length > 1) layRanks(sim, group, x, z, group === air, spots, face, from);
  }
  if (isNum(face)) for (const group of [ground, air]) untangle(group, spots, from);
  return spots;
}
const self = u => u;

/** Two of a kind change places as long as that makes their ways shorter, because then they do not cross. */
function untangle(units, spots, from) {
  const kinds = new Map();
  for (const u of units) { const kind = rank(u) * 100 + u.def.radius; if (!kinds.has(kind)) kinds.set(kind, []); const { x, z } = from(u); kinds.get(kind).push({ u, x, z, to: spots.get(u) }); }
  for (const list of kinds.values()) {
    for (let n = 0, again = true; again && n < 8; n++) {
      again = false;
      for (let i = 1; i < list.length; i++) for (let j = 0; j < i; j++) {
        const a = list[i], b = list[j], p = a.to, q = b.to;
        if ((a.x - b.x) * (p.x - q.x) + (a.z - b.z) * (p.z - q.z) < -0.01) { a.to = q; b.to = p; again = true; }
      }
    }
    for (const { u, to } of list) spots.set(u, to);
  }
}

/** How much ground is left between two hulls in the ranks. */
export const roomIn = sim => (sim.dodge ? STEP.room : 1.6);

function layRanks(sim, group, x, z, air, spots, face, from) {
  const cx = group.reduce((s, u) => s + from(u).x, 0) / group.length, cz = group.reduce((s, u) => s + from(u).z, 0) / group.length;
  let fx = x - cx, fz = z - cz, l = Math.hypot(fx, fz);
  if (l < 1) { fx = 0; fz = 1; l = 1; }
  if (isNum(face)) { fx = Math.sin(face); fz = Math.cos(face); l = 1; }
  fx /= l; fz /= l;
  const lx = fz, lz = -fx;                                   // sideways
  const across = u => (from(u).x - cx) * lx + (from(u).z - cz) * lz;
  const room = air ? 3 : roomIn(sim), pitch = u => u.def.radius * 2 + room;
  const sorted = [...group].sort((a, b) => rank(a) - rank(b) || b.def.radius - a.def.radius || a.id - b.id);
  const area = sorted.reduce((s, u) => s + pitch(u) ** 2, 0), width = Math.max(8, Math.sqrt(area) * 1.5);

  const rows = [];
  let row = null;
  for (const u of sorted) {
    if (!row || row.width + pitch(u) > width || row.rank !== rank(u) && row.width > width * 0.6) { row = { units: [], width: 0, depth: 0, rank: rank(u) }; rows.push(row); }
    row.units.push(u); row.width += pitch(u); row.depth = Math.max(row.depth, pitch(u));
  }
  const depth = rows.reduce((s, r) => s + r.depth, 0), taken = [];
  let ahead = depth / 2;
  for (const r of rows) {
    r.units.sort((a, b) => across(a) - across(b) || a.id - b.id);       // keep left on the left, so paths do not cross
    let side = -r.width / 2;
    for (const u of r.units) {
      const s = side + pitch(u) / 2, d = ahead - r.depth / 2;
      side += pitch(u);
      const want = { x: x + lx * s + fx * d, z: z + lz * s + fz * d };
      const spot = air ? clampSpot(sim, want) : groundSpot(sim, u, want, x, z, taken);
      taken.push({ x: spot.x, z: spot.z, r: u.def.radius });
      spots.set(u, spot);
    }
    ahead -= r.depth;
  }
}

const clampSpot = (sim, p) => ({ x: clamp(p.x, 14, sim.map.size - 14), z: clamp(p.z, 14, sim.map.size - 14) });
const overlaps = (taken, x, z, r) => taken.some(t => (t.x - x) ** 2 + (t.z - z) ** 2 < ((t.r + r) * 0.98) ** 2);

/** The wanted place if it can be stood on, else a point nearer the goal, else the closest free gap around the goal. */
export function groundSpot(sim, u, want, gx, gz, taken) {
  const nav = sim.nav, MAP_SIZE = sim.map.size, r = u.def.radius, need = r >= 5 ? 2 : 1;
  let hx = gx, hz = gz;
  if (nav.isBlocked(gx, gz)) {
    const k = nav.nearest(gx, gz, nav.mainComp);
    if (k >= 0) { hx = nav.cellX(k); hz = nav.cellZ(k); }
  }
  const fits = (x, z) => x > 8 && z > 8 && x < MAP_SIZE - 8 && z < MAP_SIZE - 8 && nav.clear[nav.cellOf(x, z)] >= need && nav.lineFree(hx, hz, x, z) && !overlaps(taken, x, z, r);
  for (const f of [1, 0.75, 0.5]) {
    const x = hx + (want.x - gx) * f, z = hz + (want.z - gz) * f;
    if (fits(x, z)) return { x, z };
  }
  return spiral(hx, hz, r, fits) || { x: hx, z: hz };
}

function spiral(x, z, r, fits) {
  for (let i = 0; i < 160; i++) {
    const d = Math.sqrt(i) * (r + 1.2), a = i * 2.39996, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (fits(px, pz)) return { x: px, z: pz };
  }
  return null;
}

const FULL = 0.9, SIDE_BY_SIDE = 26;       // guns stand at this share of their range; and how far apart along the arc two of them still come from the same side
/**
 * Where guns stand to shell x, z. Whoever has it in range already stays. The others come up on the side they are on and stand
 * beside each other in an arc, near the end of their range; when the arc is full, in a second row behind the first.
 * guns: [{ u, x, z, w }], with the place each one will come from and its gun. Returns a Map from unit to { sx, sz } and, for a
 * group, the point it finds its way to together (fx, fz).
 */
export function firingPosts(sim, guns, x, z) {
  const posts = new Map(), taken = [], kinds = new Map();
  for (const g of guns) {
    const d = Math.hypot(g.x - x, g.z - z), { range, minRange } = g.w;
    if (d <= range && d >= minRange) { posts.set(g.u, { sx: g.x, sz: g.z }); taken.push({ x: g.x, z: g.z, r: g.u.def.radius }); continue; }
    const key = g.u.def.id + (d < minRange ? ' close' : ''), a = d > 0.1 ? Math.atan2(g.x - x, g.z - z) : 0;
    if (!kinds.has(key)) kinds.set(key, []);
    kinds.get(key).push({ u: g.u, w: g.w, a, close: d < minRange });
  }
  for (const kind of kinds.values()) for (const side of sides(kind)) layArc(sim, side, x, z, taken, posts);
  return posts;
}

/** Those who come from about the same direction, in order from one end to the other. */
function sides(kind) {
  kind.sort((a, b) => a.a - b.a || a.u.id - b.u.id);
  const n = kind.length, gap = i => kind[i].a - kind[(i || n) - 1].a + (i ? 0 : Math.PI * 2), near = SIDE_BY_SIDE / (kind[0].w.range * FULL);
  let cut = 0; for (let i = 1; i < n; i++) if (gap(i) > gap(cut)) cut = i;                 // begin behind the widest gap, so no group is cut in two
  const out = []; let last = null;
  for (let k = 0; k < n; k++) {
    const g = kind[(cut + k) % n]; if (last && g.a < last.a) g.a += Math.PI * 2;
    if (last && g.a - last.a <= near) out[out.length - 1].push(g); else out.push([g]);
    last = g;
  }
  return out;
}

function layArc(sim, side, x, z, taken, posts) {
  const { nav } = sim, [{ u, w, close }] = side, r = u.def.radius, pitch = r * 2 + 1.6, need = r >= 5 ? 2 : 1, mid = side.reduce((s, g) => s + g.a, 0) / side.length;
  const MAP_SIZE = sim.map.size, least = w.minRange + 3, most = w.range * 0.97, first = close ? Math.min(most, w.minRange + 6) : w.range * FULL, comp = nav.comp[nav.cellOf(u.x, u.z)] || nav.mainComp;
  const at = (a, d) => ({ x: x + Math.sin(a) * d, z: z + Math.cos(a) * d }), ideal = at(mid, first), k = nav.nearest(clamp(ideal.x, 10, MAP_SIZE - 10), clamp(ideal.z, 10, MAP_SIZE - 10), comp);
  const hub = k < 0 ? ideal : { x: nav.cellX(k), z: nav.cellZ(k) }, spots = [];
  // in open sight of the middle of the arc first, then anywhere on it that can be walked to
  for (const [wide, open] of [[0.6, true], [1.3, true], [1.3, false], [2, false]]) {
    for (let d = first; d >= least && d <= most && spots.length < side.length; d += close ? pitch : -pitch) {
      for (let i = 0; i * pitch / 2 <= wide * d && spots.length < side.length; i++) {
        const a = mid + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * pitch / d, p = at(a, d);
        if (p.x < 8 || p.z < 8 || p.x > MAP_SIZE - 8 || p.z > MAP_SIZE - 8) continue;
        const cell = nav.cellOf(p.x, p.z), seen = nav.lineFree(hub.x, hub.z, p.x, p.z);
        if (nav.comp[cell] !== comp || nav.clear[cell] < need || (open && !seen) || overlaps(taken, p.x, p.z, r)) continue;
        taken.push({ x: p.x, z: p.z, r }); spots.push({ a, ...p, seen });
      }
    }
  }
  spots.sort((a, b) => a.a - b.a);                                // keep left on the left
  side.forEach((g, i) => {
    const p = spots[i] || { ...hub, seen: true };                 // no room anywhere: up to the middle of it, and the crowd sorts itself out
    posts.set(g.u, { sx: p.x, sz: p.z, ...(p.seen && side.length > 1 ? { fx: hub.x, fz: hub.z } : null) });
  });
}

/** A free place near x,z for a single newcomer: not on top of friends who already stand there or are on their way to it. */
export function formationSpot(sim, u, x, z) {
  const taken = [];
  for (const v of sim.unitsOf(u.owner)) {
    if (v === u || v.def.domain !== 'land') continue;
    const last = v.orders.length ? v.orders[v.orders.length - 1] : null, at = last && last.type === 'move' ? last : last ? null : v;
    if (at && Math.abs(at.x - x) < 60 && Math.abs(at.z - z) < 60) taken.push({ x: at.x, z: at.z, r: v.def.radius });
  }
  return groundSpot(sim, u, { x, z }, x, z, taken);
}
