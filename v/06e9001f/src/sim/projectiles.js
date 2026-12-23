// Things in flight and what happens when they land: ballistics, homing, flak fuses, shield domes, splash and blasts.
import { WATER } from './map.js';
import { DT, clamp, halfSize, isAir } from './util.js';
import { send, touchdown } from './shots.js';

export const BOMB_GRAVITY = 26, BOMB_DRAG = 0.85;       // a bomb keeps this share of the aircraft's speed
const GRAVITY = { shell: 14, heavyshell: 14, cannon: 10, flak: 4 };     // kinds not listed fly flat
const FULL_SPLASH = 0.35;            // inside this share of the radius splash hurts in full ...
const EDGE_SPLASH = 0.3;             // ... and falls to this share at the rim
const LAUNCH_TILT = 1.05;            // how steeply high-arc rockets leave the rack

// ---------------------------------------------------------------- launching

/** Where weapon i of a unit fires from, in world space. */
export function muzzle(u, i) {
  const a = u.aim[i], yaw = u.h + (a ? a.yaw : 0), out = u.def.radius * 0.8;
  return { x: u.x + Math.sin(yaw) * out, y: u.y + u.def.height * 0.72, z: u.z + Math.cos(yaw) * out };
}

/** Which way a high-arc gun points at a given distance. */
export const lobPitch = (distance, speed) => {
  const t = distance / speed, apex = 4 + distance * 0.32;
  return Math.atan2(4 * apex / t, speed);
};

/**
 * Fires one round of weapon w towards aim { x, y, z, target, forced, wild }.
 * wild multiplies the spread (firing at a radar mark). Real travel: the round can miss, be blocked or be outrun.
 */
export function launch(sim, u, i, w, aim) {
  const from = muzzle(u, i);
  let ax = aim.x, ay = aim.y, az = aim.z;
  const reach = Math.hypot(ax - from.x, az - from.z), loose = w.spread * reach * (aim.wild || 1);
  const jx = (sim.rng() + sim.rng() - 1) * loose, jz = (sim.rng() + sim.rng() - 1) * loose;
  ax += jx; az += jz;
  // a round fired on purpose at someone we are not at war with (an order, a trespasser) strikes that one unit all the same
  const mark = aim.target ? sim.units.get(aim.target) : null, marked = mark && (aim.forced || !sim.diplomacy.war[u.owner][mark.owner]) ? mark.id : 0;
  const dx = ax - from.x, dy = ay - from.y, dz = az - from.z, flat = Math.max(0.5, Math.hypot(dx, dz)), len = Math.hypot(flat, dy);
  const p = {
    id: sim.newId(), kind: w.kind, x: from.x, y: from.y, z: from.z, px: from.x, py: from.y, pz: from.z, vx: 0, vy: 0, vz: 0,
    owner: u.owner, unit: u.id, damage: w.damage, splash: w.splash || 0, hits: w.targets, target: aim.target || 0, forced: marked,
    g: 0, age: 0, life: w.range / w.speed * 1.35 + 0.3, high: w.arc === 'high', turn: 0, tx: ax, ty: ay, tz: az, jx, jz,
  };
  if (w.kind === 'missile' || w.kind === 'aamissile') {
    p.speed = w.speed;
    p.turn = w.kind === 'aamissile' ? 5 : p.high ? 2 : 3.6;
    if (p.high) {
      const s = Math.cos(LAUNCH_TILT) * w.speed / flat;
      p.vx = dx * s; p.vz = dz * s; p.vy = Math.sin(LAUNCH_TILT) * w.speed;
      p.life = flat / w.speed * 2 + 2;
    } else { p.vx = dx / len * w.speed; p.vy = dy / len * w.speed; p.vz = dz / len * w.speed; p.life += 0.8; }
  } else if (p.high) {
    // shells lobbed over the line: the flight time follows from the distance, gravity is fitted to a good-looking arc
    const t = flat / w.speed, apex = 4 + flat * 0.32;
    p.g = 8 * apex / (t * t);
    p.vx = dx / t; p.vz = dz / t; p.vy = dy / t + p.g * t / 2;
    p.life = t * 1.6 + 1;
  } else if (w.real) send(p, w, dx, dy, dz);
  else {
    const g = GRAVITY[w.kind] || 0, t = (g ? flat : len) / w.speed;
    p.g = g; p.vx = dx / t; p.vz = dz / t; p.vy = dy / t + g * t / 2;
    if (w.kind === 'flak') p.life = t;                  // the fuse is set for where the aircraft should be
  }
  sim.projectiles.push(p);
  const v = Math.hypot(p.vx, p.vy, p.vz) || 1;
  sim.emit({ t: 'fire', unit: u.id, weapon: i, kind: w.kind, x: from.x, y: from.y, z: from.z, dx: p.vx / v, dy: p.vy / v, dz: p.vz / v });
  return p;
}

export function dropBomb(sim, u, target) {
  const w = u.def.weapons[0], st = u.wp[0], v = u.speed * BOMB_DRAG, y = u.y - 0.6;
  st.cool = w.reload;
  if (u.aim[0]) u.aim[0].recoil = 1;
  sim.projectiles.push({
    id: sim.newId(), kind: 'bomb', x: u.x, y, z: u.z, px: u.x, py: y, pz: u.z, vx: Math.sin(u.h) * v, vy: 0, vz: Math.cos(u.h) * v,
    owner: u.owner, unit: u.id, damage: w.damage, splash: w.splash, hits: 'land', target: target.id || 0, forced: u.cmd && target.id === u.cmd ? target.id : 0,
    g: BOMB_GRAVITY, age: 0, life: 12, high: false, turn: 0, tx: target.x, ty: 0, tz: target.z, jx: 0, jz: 0,
  });
  sim.emit({ t: 'fire', unit: u.id, weapon: 0, kind: 'bomb', x: u.x, y, z: u.z, dx: 0, dy: -1, dz: 0 });
}

// ---------------------------------------------------------------- flight

export function updateProjectiles(sim) {
  const list = sim.projectiles;
  let keep = 0;
  for (let n = 0; n < list.length; n++) {
    const p = list[n];
    if (fly(sim, p)) list[keep++] = p;
  }
  list.length = keep;
  runBlasts(sim);
}

/** One tick of flight. Returns false when the round is spent. */
function fly(sim, p) {
  p.px = p.x; p.py = p.y; p.pz = p.z;
  p.age += DT;
  if (p.turn) steer(sim, p);
  const nx = p.x + p.vx * DT, ny = p.y + p.vy * DT - p.g * DT * DT / 2, nz = p.z + p.vz * DT;
  p.vy -= p.g * DT;

  let at = 1, victim = null, hit = '';
  const dome = domeOnPath(sim, p.owner, p.forced, p.x, p.y, p.z, nx, ny, nz);
  if (dome) { at = dome.at; hit = 'shield'; }
  // lobbed rounds pass over heads on the way up
  if (!p.high || p.vy < 0) {
    const found = unitOnPath(sim, p, nx, ny, nz, at);
    if (found) { at = found.at; victim = found.unit; hit = 'unit'; }
  }
  // a fast round crosses 15 units a tick: look for the ground along the way too
  const steps = Math.max(1, Math.ceil(Math.hypot(nx - p.x, nz - p.z) / 5));
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    if (f > at) break;
    const x = p.x + (nx - p.x) * f, z = p.z + (nz - p.z) * f, floor = Math.max(WATER, sim.map.heightAt(x, z));
    if (p.y + (ny - p.y) * f > floor) continue;
    at = f; victim = null;
    if (p.real) touchdown(sim, p, nx, ny, nz, (i - 1) / steps, f); else { p.x = x; p.y = floor; p.z = z; }
    hit = sim.map.heightAt(p.x, p.z) < WATER ? 'water' : 'ground';
    explode(sim, p, null, hit);
    return false;
  }
  p.x += (nx - p.x) * at; p.y += (ny - p.y) * at; p.z += (nz - p.z) * at;
  if (hit === 'shield') {
    hitDome(sim, dome.unit, p.damage, p.owner);
    sim.emit({ t: 'impact', kind: p.kind, x: p.x, y: p.y, z: p.z, splash: p.splash, hit, owner: p.owner, shot: p.id });
    return false;
  }
  if (hit === 'unit') { explode(sim, p, victim, hit); return false; }
  if (p.kind === 'flak' && nearAircraft(sim, p)) { explode(sim, p, null, 'unit'); return false; }
  if (p.age >= p.life) {
    if (p.kind === 'flak' || p.turn) explode(sim, p, null, 'unit');       // bursts in the air; the rest just fizzle out of range
    return false;
  }
  const far = sim.map.size + 20;
  return p.x > -20 && p.z > -20 && p.x < far && p.z < far;
}

/** Missiles bend towards their target, more eagerly the longer they fly, so none of them circles for ever. */
function steer(sim, p) {
  const t = p.target ? sim.units.get(p.target) : null;
  if (t && sim.intel.contact(p.owner, t) >= 1) {
    p.tx = t.x + p.jx; p.ty = t.y + t.def.height * 0.5; p.tz = t.z + p.jz;
  }
  if (p.high && p.age < 0.3) return;
  const dx = p.tx - p.x, dy = p.ty - p.y, dz = p.tz - p.z, d = Math.hypot(dx, dy, dz) || 1;
  const cos = clamp((dx * p.vx + dy * p.vy + dz * p.vz) / (d * p.speed), -1, 1), angle = Math.acos(cos);
  const most = (p.turn + p.age * 2.5) * DT, f = angle <= most ? 1 : most / angle;
  let vx = p.vx + (dx / d * p.speed - p.vx) * f, vy = p.vy + (dy / d * p.speed - p.vy) * f, vz = p.vz + (dz / d * p.speed - p.vz) * f;
  if (cos < -0.95) vy += p.speed * 0.3;               // straight behind: tip over the top
  const s = p.speed / (Math.hypot(vx, vy, vz) || 1);
  p.vx = vx * s; p.vy = vy * s; p.vz = vz * s;
}

/** First unit the segment touches. Rounds only strike enemies and the thing they were told to hit. */
function unitOnPath(sim, p, nx, ny, nz, limit) {
  const war = sim.diplomacy.war[p.owner], dx = nx - p.x, dy = ny - p.y, dz = nz - p.z, len2 = dx * dx + dz * dz;
  let best = null, at = limit;
  sim.spatial.box(Math.min(p.x, nx), Math.min(p.z, nz), Math.max(p.x, nx), Math.max(p.z, nz), v => {
    if (v.id === p.unit || (!war[v.owner] && v.id !== p.forced) || (p.hits !== 'both' && (p.hits === 'air') !== isAir(v))) return;
    const ex = v.x - p.x, ez = v.z - p.z, r = v.def.radius + (isAir(v) ? 0.8 : 0.2);
    const mid = len2 > 1e-6 ? (ex * dx + ez * dz) / len2 : 0, cx = ex - dx * mid, cz = ez - dz * mid, off2 = cx * cx + cz * cz;
    if (off2 > r * r) return;
    const half = len2 > 1e-6 ? Math.sqrt((r * r - off2) / len2) : 1, a = Math.max(0, mid - half), b = Math.min(1, mid + half);
    if (a > b || a >= at) return;
    const ya = p.y + dy * a, yb = p.y + dy * b, slack = isAir(v) ? 1.2 : 0.4;
    if (Math.max(ya, yb) < v.y - slack || Math.min(ya, yb) > v.y + v.def.height + slack) return;
    best = v; at = a;
  });
  return best ? { unit: best, at } : null;
}

function nearAircraft(sim, p) {
  const war = sim.diplomacy.war[p.owner], r = p.splash * 0.6;
  let hit = false;
  sim.spatial.near(p.x, p.z, r, v => {
    if (!hit && isAir(v) && (war[v.owner] || v.id === p.forced) && Math.hypot(v.x - p.x, v.y - p.y, v.z - p.z) < r + v.def.radius) hit = true;
  });
  return hit;
}

// ---------------------------------------------------------------- shields

/** First hostile dome the segment enters from outside. Shots fired from inside a dome are not its concern. */
export function domeOnPath(sim, owner, forced, x0, y0, z0, x1, y1, z1) {
  let best = null, at = 1;
  for (const u of sim.domes) {
    if (u.dead || !u.shieldUp || !stops(sim, u, owner, forced)) continue;
    const r = u.def.shield.radius, ox = x0 - u.x, oy = y0 - u.y, oz = z0 - u.z, c = ox * ox + oy * oy + oz * oz - r * r;
    if (c <= 0) continue;
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, a = dx * dx + dy * dy + dz * dz, b = ox * dx + oy * dy + oz * dz, q = b * b - a * c;
    if (q < 0 || a < 1e-9) continue;
    const t = (-b - Math.sqrt(q)) / a;
    if (t >= 0 && t <= at) { at = t; best = u; }
  }
  return best ? { unit: best, at } : null;
}

function stops(sim, dome, owner, forced) {
  if (dome.owner === owner) return false;
  if (sim.diplomacy.war[owner]?.[dome.owner]) return true;
  const target = forced ? sim.units.get(forced) : null;
  return !!target && target.owner === dome.owner;
}

export function hitDome(sim, u, amount, owner) {
  if (sim.players[u.owner].cheats.safe) { sim.noticeHit(u); return; }
  u.shield -= amount;
  u.shieldHitAt = sim.time;
  sim.diplomacy.onDamage(u.owner, owner, amount);
  sim.noticeHit(u);
  if (u.shield > 0) return;
  dropDome(sim, u);
}

export function dropDome(sim, u) {
  u.shield = 0; u.shieldUp = false; u.shieldWait = u.def.shield.recharge;
  sim.emit({ t: 'shieldDown', id: u.id });
}

// ---------------------------------------------------------------- impact

function explode(sim, p, victim, hit) {
  const attacker = sim.units.get(p.unit) || null;
  if (victim) sim.damage(victim, p.damage, attacker, p.owner);
  if (p.splash > 0) splash(sim, p.x, p.y, p.z, p.splash, p.damage, { attacker, owner: p.owner, except: victim, hits: p.hits, forced: p.forced });
  sim.emit({ t: 'impact', kind: p.kind, x: p.x, y: p.y, z: p.z, splash: p.splash, hit, owner: p.owner, shot: p.id });
}

/** How far a point is from a unit's body, in three dimensions. */
function bodyDist(u, x, y, z) {
  const half = halfSize(u.def), dy = y < u.y ? u.y - y : Math.max(0, y - u.y - u.def.height);
  let flat;
  if (half) flat = Math.hypot(Math.max(0, Math.abs(x - u.x) - half), Math.max(0, Math.abs(z - u.z) - half));
  else flat = Math.max(0, Math.hypot(x - u.x, z - u.z) - u.def.radius);
  return Math.hypot(flat, dy);
}

export const falloff = (d, radius) => (d <= radius * FULL_SPLASH ? 1 : 1 - (1 - EDGE_SPLASH) * (d - radius * FULL_SPLASH) / (radius * (1 - FULL_SPLASH)));

/**
 * Hurts everyone near a point. Friends and allies of the shooter are spared, unless `blast`: a dying reactor asks nobody.
 * A dome between the burst and a unit keeps it safe.
 */
export function splash(sim, x, y, z, radius, damage, { attacker = null, owner = -1, except = null, hits = 'both', forced = 0, blast = false } = {}) {
  const friend = sim.diplomacy.friend[owner], targets = [];
  sim.spatial.near(x, z, radius, v => {
    if (v === except || (hits !== 'both' && (hits === 'air') !== isAir(v))) return;
    if (!blast && friend && friend[v.owner] && v.id !== forced) return;
    const d = bodyDist(v, x, y, z);
    if (d <= radius && !(blast ? false : domeBetween(sim, owner, v, x, y, z))) targets.push(v, damage * falloff(d, radius));
  });
  for (let i = 0; i < targets.length; i += 2) if (!targets[i].dead) sim.damage(targets[i], targets[i + 1], attacker, owner, blast);
}

function domeBetween(sim, owner, v, x, y, z) {
  for (const u of sim.domes) {
    if (u.dead || !u.shieldUp || (owner >= 0 && sim.diplomacy.friend[owner]?.[u.owner])) continue;
    const r2 = u.def.shield.radius ** 2;
    if ((x - u.x) ** 2 + (y - u.y) ** 2 + (z - u.z) ** 2 > r2 && (v.x - u.x) ** 2 + (v.y - u.y) ** 2 + (v.z - u.z) ** 2 <= r2) return true;
  }
  return false;
}

/** Reactor and commander deaths. Queued rather than nested, because one blast may set off the next. */
function runBlasts(sim) {
  for (let guard = 0; sim.blasts.length && guard < 200; guard++) {
    const b = sim.blasts.shift();
    sim.emit({ t: 'blast', x: b.x, y: b.y, z: b.z, radius: b.radius });
    splash(sim, b.x, b.y, b.z, b.radius, b.damage, { owner: b.owner, blast: true });
  }
}
