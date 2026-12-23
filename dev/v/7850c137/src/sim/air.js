// Aircraft. Fixed wings never stop: they circle when idle and make passes when attacking. Hover types stop and slide.
// u.strike is set by the orders each tick: the unit (or ground point) this aircraft should be hurting.
import { DT, clamp, wrap, turnToward, approach, velocity } from './util.js';
import { dropBomb, BOMB_GRAVITY, BOMB_DRAG } from './projectiles.js';

const EDGE = 12;               // how close to the rim an aircraft may fly
const CLIMB = 13;              // metres per second

export function updateAir(sim, u) {
  const MAP_SIZE = sim.map.size, m = u.mv, ready = u.alt > u.def.altitude * 0.35;       // no steering stunts until it is off the ground
  if (m.on && !m.arrived) {
    m.x = clamp(m.rx, EDGE, MAP_SIZE - EDGE); m.z = clamp(m.rz, EDGE, MAP_SIZE - EDGE);
  }
  if (u.def.hover) hover(sim, u, ready); else cruise(sim, u, ready);
  u.x = clamp(u.x, 4, MAP_SIZE - 4); u.z = clamp(u.z, 4, MAP_SIZE - 4);

  // fly at a set height above the higher of what is below and what is coming
  const ground = sim.map.heightAt(u.x, u.z), ahead = sim.map.heightAt(clamp(u.x + Math.sin(u.h) * 16, 0, MAP_SIZE - 1), clamp(u.z + Math.cos(u.h) * 16, 0, MAP_SIZE - 1));
  const want = Math.max(ground, ahead) + u.def.altitude;
  u.y = Math.max(ground, approach(u.y, want, CLIMB * DT * (want > u.y ? 1.4 : 0.8)));
  u.alt = u.y - ground;
}

// ---------------------------------------------------------------- fixed wing

function cruise(sim, u, ready) {
  const MAP_SIZE = sim.map.size, m = u.mv, a = u.air, def = u.def;
  let want, throttle = 1;
  if (u.strike) { a.throttle = 1; want = attackHeading(sim, u, u.strike); throttle = a.throttle; }
  else if (m.on && !m.arrived) {
    const dx = m.x - u.x, dz = m.z - u.z, d = Math.hypot(dx, dz);
    want = Math.atan2(dx, dz);
    // there, or beside a point so near that turning towards it would only lead round and round it
    if (d < 7 || (d < def.speed / def.turnRate * 1.1 && Math.cos(want - u.h) < 0.17)) { m.arrived = true; a.cx = m.x; a.cz = m.z; }
  } else {
    // idle: a lazy circle around the last place that mattered
    const r = Math.max(13, def.speed / def.turnRate * 1.15), turn = u.id % 2 ? 1 : -1;
    const now = Math.atan2(u.x - a.cx, u.z - a.cz) + turn * 0.6;
    want = Math.atan2(a.cx + Math.sin(now) * r - u.x, a.cz + Math.cos(now) * r - u.z);
    throttle = 0.72;
  }
  if (u.strike || (m.on && !m.arrived)) { a.cx = clamp(u.x, 30, MAP_SIZE - 30); a.cz = clamp(u.z, 30, MAP_SIZE - 30); }
  // turn back early at the rim
  if (u.x < EDGE || u.z < EDGE || u.x > MAP_SIZE - EDGE || u.z > MAP_SIZE - EDGE) want = Math.atan2(MAP_SIZE / 2 - u.x, MAP_SIZE / 2 - u.z);
  if (!ready) throttle = 0.35;
  u.speed = approach(u.speed, def.speed * throttle, def.accel * DT);
  if (ready) u.h = turnToward(u.h, want, def.turnRate * DT);
  u.x += Math.sin(u.h) * u.speed * DT;
  u.z += Math.cos(u.h) * u.speed * DT;
}

/** Heading for an attack run. Runs straight past and away before turning back, so it never orbits its target helplessly. */
function attackHeading(sim, u, target) {
  const a = u.air, def = u.def, w = def.weapons[0];
  if (a.away > 0) { a.away -= DT; return a.awayH; }
  const { x: vx, z: vz } = target.def ? velocity(target) : { x: 0, z: 0 };
  // everybody steers by where things stood when the tick began, whoever happens to move first
  if (target.def) target = { def: target.def, id: target.id, unit: target, x: target.px, y: target.py, z: target.pz, h: target.ph };
  if (w?.kind === 'bomb') return bombRun(sim, u, target, vx, vz);
  const d = Math.hypot(target.x - u.x, target.z - u.z), t = d / (w?.speed || 100);
  const heading = Math.atan2(target.x + vx * t - u.x, target.z + vz * t - u.z);
  const off = Math.abs(wrap(heading - u.h)), pace = Math.hypot(vx, vz);
  // on its tail: match its speed and stay there instead of overshooting
  if (d < 20 && off < 0.7 && pace > 6 && Math.cos(target.h - u.h) > 0.3) a.throttle = clamp((pace + (d - 12) * 0.8) / def.speed, 0.5, 1);
  else if (d < 9 || (d < def.speed / def.turnRate && off > 1.2)) { a.away = 1.1; a.awayH = u.h; }
  return heading;
}

function bombRun(sim, u, target, vx, vz) {
  const a = u.air, def = u.def, st = u.wp[0];
  const floor = target.def ? target.y : sim.map.heightAt(target.x, target.z);
  const fall = Math.sqrt(2 * Math.max(1, u.y - floor) / BOMB_GRAVITY);
  const sx = Math.sin(u.h), sz = Math.cos(u.h), carry = u.speed * BOMB_DRAG * fall;
  const tx = target.x + vx * fall, tz = target.z + vz * fall;
  const miss = Math.hypot(u.x + sx * carry - tx, u.z + sz * carry - tz), d = Math.hypot(tx - u.x, tz - u.z);
  const loaded = st.cool <= 0 && u.alt > def.altitude * 0.6;
  const near = 2.6 + (target.def ? target.def.radius * 0.5 : 0);
  if (loaded && (miss < near || (miss > a.miss && a.miss < near * 2.4))) {
    dropBomb(sim, u, target.unit || target);
    a.away = 2.6; a.awayH = u.h; a.miss = Infinity;
    return u.h;
  }
  a.miss = miss;
  const heading = Math.atan2(tx - u.x, tz - u.z);
  // too close to line up, or nothing to drop yet: open the range first
  if (d < def.speed / def.turnRate * 2.2 && Math.abs(wrap(heading - u.h)) > 0.55) { a.away = 1.8; a.awayH = u.h; a.miss = Infinity; }
  else if (st.cool > 2 && d < 60) return Math.atan2(u.x - tx, u.z - tz);
  return heading;
}

// ---------------------------------------------------------------- hover

function hover(sim, u, ready) {
  const m = u.mv, a = u.air, def = u.def, target = u.strike;
  let vx = 0, vz = 0, look = m.face;
  if (target) {
    const dx = target.x - u.x, dz = target.z - u.z, d = Math.hypot(dx, dz) || 1, range = def.weapons[0]?.range || 20;
    look = Math.atan2(dx, dz);
    if (d > range * 0.85) { vx = dx / d * def.speed; vz = dz / d * def.speed; }
    else {
      // in range: slide sideways, changing direction now and then, and keep the distance
      if ((a.slide -= DT) <= 0) { a.slide = 2 + sim.rng() * 2.5; a.side = -a.side; }
      const hold = clamp((d - range * 0.65) / (range * 0.2), -1, 1) * 0.35;
      vx = (dz / d * a.side * 0.4 + dx / d * hold) * def.speed; vz = (-dx / d * a.side * 0.4 + dz / d * hold) * def.speed;
    }
  } else if (m.on && !m.arrived) {
    const dx = m.x - u.x, dz = m.z - u.z, d = Math.hypot(dx, dz);
    if (d < 1) m.arrived = true;
    else {
      const v = Math.min(m.pace || def.speed, def.speed, Math.sqrt(1.6 * def.accel * d));
      vx = dx / d * v; vz = dz / d * v; look = Math.atan2(dx, dz);
    }
  }
  // keep a little air between machines
  sim.spatial.near(u.x, u.z, def.radius * 2, v => {
    if (v === u || !v.def.hover) return;
    const dx = u.x - v.x, dz = u.z - v.z, d = Math.hypot(dx, dz), rr = def.radius + v.def.radius + 1;
    if (d < rr) { const s = d < 0.05 ? u.id : 0; vx += (d < 0.05 ? Math.sin(s) : dx / d) * (rr - d) * 3; vz += (d < 0.05 ? Math.cos(s) : dz / d) * (rr - d) * 3; }
  });
  if (!ready) { vx = 0; vz = 0; }
  const step = def.accel * DT;
  a.vx = approach(a.vx, vx, step); a.vz = approach(a.vz, vz, step);
  u.speed = Math.hypot(a.vx, a.vz);
  u.x += a.vx * DT; u.z += a.vz * DT;
  if (look === look) u.h = turnToward(u.h, look, def.turnRate * DT);
}
