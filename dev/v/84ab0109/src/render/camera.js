// The one camera of the game: a continuous zoom from a commander's shoulder to the whole basin.
//
// The rig looks at a ground point (x, z) from `dist` away. Height angle and lens follow the distance: low and wide when close,
// straight down when far. Yaw 0 has north (smaller z) at the top of the screen. All motion is eased by elapsed time, so it
// behaves the same at 30 and at 240 frames per second.
import * as THREE from 'three';

const DEG = Math.PI / 180;
const DIST_MIN = 26, DIST_HIGH = 760;      // from DIST_HIGH on the view is straight down
const TOP_BAR = 90;                        // pixels under the gauges along the top edge
const ELEV_NEAR = 36 * DEG, ELEV_FAR = 90 * DEG, LENS_NEAR = 54, LENS_FAR = 40, TILT_NEAR = 11.5 * DEG;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const num = (v, d) => Number.isFinite(v) ? v : d;
const EASE = {
  linear: t => t, in: t => t * t * t, out: t => 1 - (1 - t) ** 3,
  inout: t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2, soft: t => t * t * t * (t * (t * 6 - 15) + 10),
};
const easeOf = e => typeof e === 'function' ? e : EASE[String(e || 'inout').toLowerCase().replace(/[^a-z]/g, '').replace(/^ease/, '')] || EASE.inout;
const angleTo = (from, to) => from + ((((to - from) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;

/**
 * First point where a ray meets the ground or the brine, or null. Walks in steps no longer than half a height cell sideways,
 * then halves the last step until it is exact, so cliffs are hit where they are seen.
 */
export function marchGround(map, ox, oy, oz, dx, dy, dz, reach = 6000) {
  const size = map.size, top = 60, level = map.waterLevel;
  // clip the ray to the box that can hold ground
  let t0 = 0, t1 = reach;
  for (const [o, d, lo, hi] of [[ox, dx, 0, size], [oz, dz, 0, size], [oy, dy, -8, top]]) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return null; continue; }
    const a = (lo - o) / d, b = (hi - o) / d; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
  }
  if (t0 > t1) return null;
  const gap = t => oy + dy * t - Math.max(level, map.heightAt(ox + dx * t, oz + dz * t));
  const step = Math.min(4, 0.9 / Math.max(1e-4, Math.hypot(dx, dz)));
  let a = t0;
  if (gap(a) <= 0) { const t = a; return t0 > 0 ? { x: ox + dx * t, y: oy + dy * t, z: oz + dz * t } : null; }
  for (let t = t0; t < t1;) {
    t = Math.min(t1, t + step);
    const g = gap(t);
    if (g <= 0) {
      let lo = a, hi = t;
      for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (gap(m) > 0) lo = m; else hi = m; }
      const x = ox + dx * hi, z = oz + dz * hi;
      return { x, y: Math.max(level, map.heightAt(x, z)), z };
    }
    a = t;
  }
  return null;
}

export class CameraRig {
  constructor(map, { width = 1280, height = 720, x = map.size / 2, z = map.size / 2, dist = 120, yaw = 0 } = {}) {
    this.map = map;
    this.camera = new THREE.PerspectiveCamera(LENS_FAR, width / height, 1, 4000);
    this.camera.rotation.order = 'YXZ';
    this.x = x; this.z = z; this.dist = dist; this.yaw = yaw;
    this.goal = { x, z, dist, yaw };
    this.far = 0;
    this.coverBelow = 0;                 // share of the screen height hidden by panels at the bottom: the far view stays clear of it
    this.coverAbove = null;              // the same along the top; null is the bar of a computer screen
    this.shakeScale = 1;                 // set from the player's settings every frame; 0 turns shaking off
    this.updates = 0;                    // counts calls to update(), so the World knows when somebody else drives the rig
    this._anchor = null; this._tween = null; this._film = null;
    this._trauma = 0; this._clock = 0; this._rise = 0; this._tilt = 1;
    this._pitch = null; this._pitchMix = 0; this._lift = 0;     // a film's own height angle, and how much of it still applies
    this._ray = { o: new THREE.Vector3(), d: new THREE.Vector3() };
    this._soften();
    this.setViewport(width, height);
    this._place(0);
  }

  get playing() { return !!this._film; }
  get _coverAbove() { return this.coverAbove ?? TOP_BAR / this.height; }
  /** Share of the screen height between the gauges and the panels. */
  get _free() { return Math.max(0.6, 1 - this._coverAbove - this.coverBelow); }
  /** Far enough back that the whole map fits into the free part of the screen, and between its sides. */
  get maxDist() { return this.map.size / 2 / Math.tan(LENS_FAR * DEG / 2) * Math.max(1 / this._free, 1.08 / this.aspect); }

  setViewport(w, h) {
    this.width = Math.max(1, w); this.height = Math.max(1, h); this.aspect = this.width / this.height;
    this.camera.aspect = this.aspect;
    this.goal.dist = clamp(this.goal.dist, DIST_MIN, this.maxDist);
    this._place(0);
  }

  // ---------------------------------------------------------------- what the player does
  /** Wheel zoom. Positive deltaY moves away. The ground under (sx, sy) stays under it for the whole glide. */
  zoomAt(deltaY, sx, sy) {
    if (this._film || !Number.isFinite(deltaY)) return;
    this._tween = null;
    const a = this._anchor;
    sx = num(sx, this.width / 2); sy = num(sy, this.height / 2);
    if (!a || Math.hypot(a.sx - sx, a.sy - sy) > 2) {
      const p = this.surfaceAt(sx, sy) || this._onPlane(sx, sy, this._focusY);
      this._anchor = p ? { sx, sy, x: p.x, y: p.y, z: p.z } : null;
    }
    this.goal.dist = clamp(this.goal.dist * Math.exp(clamp(deltaY, -400, 400) * 0.0016), DIST_MIN, this.maxDist);
  }

  /** Drag the ground by this many screen pixels (middle mouse, one finger). Follows the hand with no lag. */
  panPixels(dx, dy) {
    if (this._film) return;
    this._takeOver();
    const upp = 2 * this.dist * Math.tan(this.camera.fov * DEG / 2) / this.height, lean = Math.max(0.35, Math.sin(this._axis));
    const [x, z] = this._turn(-num(dx, 0) * upp, -num(dy, 0) * upp / lean);
    this.goal.x += x; this.goal.z += z; this._fence(this.goal, this.goal.dist);
    this.x += x; this.z += z; this._fence(this, this.dist);
  }

  /** Steady movement from keys or screen edges: dx right and dz down the screen, each -1..1, for dt seconds. */
  pan(dx, dz, dt) {
    if (this._film || !(dx || dz)) return;
    this._takeOver();
    const v = (this.goal.dist * 0.85 + 14) * num(dt, 0), [x, z] = this._turn(num(dx, 0) * v, num(dz, 0) * v);
    this.goal.x += x; this.goal.z += z; this._fence(this.goal, this.goal.dist);
  }

  /** Turn the view by d radians. */
  rotate(d) { if (this._film) return; this._takeOver(); this.goal.yaw += num(d, 0); }

  /** Glide to a place. A long trip pulls back on the way so the player keeps their bearings. */
  jumpTo(x, z, dist = this.goal.dist, ms = 550) {
    if (this._film) return;
    this._takeOver();
    const to = { x: num(x, this.x), z: num(z, this.z), dist: clamp(num(dist, this.goal.dist), DIST_MIN, this.maxDist), yaw: this.goal.yaw };
    this._fence(to, to.dist);
    if (!(ms > 0)) { Object.assign(this, to); Object.assign(this.goal, to); this._focusY = undefined; this._place(0); return; }
    const trip = Math.hypot(to.x - this.x, to.z - this.z);
    this._tween = { t: 0, ms, from: { x: this.x, z: this.z, dist: this.dist, yaw: this.yaw }, to, arc: clamp(trip / Math.max(this.dist, to.dist) - 1, 0, 1.6) * 0.35 };
  }

  // ---------------------------------------------------------------- films
  /**
   * Play camera shots one after another. A shot is { x, z, dist, yaw, pitch, ms, hold, ease }: travel there in `ms`, then stay
   * for `hold` ms. lift raises the point looked at above the ground, for tall things. Left-out values keep what the shot before had. ms 0 is a cut. pitch is the angle below the horizon.
   * Angles are radians; a pitch above 1.7 or a yaw beyond 7 can only be degrees and is read as such. Input is ignored meanwhile.
   */
  play(shots, onDone) {
    const list = (Array.isArray(shots) ? shots : [shots]).filter(s => s && typeof s === 'object');
    if (this._film) this._endFilm(false);
    if (!list.length) { if (onDone) onDone(); return; }
    this._takeOver();
    let last = { x: this.x, z: this.z, dist: this.dist, yaw: this.yaw, pitch: this._elev, lift: 0 };
    const from = { ...last }, back = clamp(this.aspect ** -0.7, 1, 1.75);      // shots are composed for a wide screen; an upright phone steps back to see as much
    const plan = list.map(s => {
      let pitch = num(s.pitch, last.pitch), yaw = num(s.yaw, last.yaw);
      if (Math.abs(pitch) > 1.7) pitch *= DEG;
      if (Math.abs(yaw) > 7) yaw *= DEG;
      last = { x: num(s.x, last.x), z: num(s.z, last.z), dist: clamp(Number.isFinite(s.dist) ? s.dist * back : last.dist, 8, this.maxDist), yaw: angleTo(last.yaw, yaw), pitch: clamp(pitch, 2 * DEG, 90 * DEG), lift: num(s.lift, last.lift) };
      return { to: last, ms: Math.max(0, num(s.ms, 1500)), hold: Math.max(0, num(s.hold, 0)), ease: easeOf(s.ease) };
    });
    this._film = { plan, i: 0, t: 0, from, onDone };
    this._pitch = from.pitch; this._pitchMix = 1;
    this._film.stepping = false;
  }

  /** End the film now, standing where it would have ended. Also finishes a jumpTo. */
  skip() {
    if (this._film) { this._setPose(this._film.plan[this._film.plan.length - 1].to); this._endFilm(true); }
    else if (this._tween) { Object.assign(this, this._tween.to); Object.assign(this.goal, this._tween.to); this._tween = null; }
    this._place(0);
  }

  /** Add a jolt. 0.1 is a nearby shell, 1 is a commander going up. It fades by itself. */
  shake(amount) { this._trauma = clamp(this._trauma + num(amount, 0), 0, 1); }

  // ---------------------------------------------------------------- questions
  /** Where the four corners of the screen meet the ground: top left, top right, bottom right, bottom left. */
  footprint() {
    const w = this.width, h = this.height, y = num(this._focusY, 10);
    return [[0, 0], [w, 0], [w, h], [0, h]].map(([sx, sy]) => this._onPlane(sx, sy, y));
  }
  /** Ground or water under a screen point, or null when the ray leaves the map. */
  surfaceAt(sx, sy) { const { o, d } = this.ray(sx, sy); return marchGround(this.map, o.x, o.y, o.z, d.x, d.y, d.z); }
  /** The same ray once the camera has let go of a film's angle: where things will be when it comes to rest. */
  restingRay(sx, sy) {
    const mix = this._pitchMix; if (!mix) return this.ray(sx, sy);
    this._pitchMix = 0; this._pose(0, true);
    const { o, d } = this.ray(sx, sy), rest = { o: { x: o.x, y: o.y, z: o.z }, d: { x: d.x, y: d.y, z: d.z } };
    this._pitchMix = mix; this._pose(0, true);
    return rest;
  }
  ray(sx, sy) {
    const { o, d } = this._ray, c = this.camera, t = Math.tan(c.fov * DEG / 2);
    o.copy(c.position);
    d.set((sx / this.width * 2 - 1) * t * this.aspect, (1 - sy / this.height * 2) * t, -1).applyQuaternion(c.quaternion).normalize();
    return this._ray;
  }

  // ---------------------------------------------------------------- every frame
  update(dt) {
    dt = clamp(num(dt, 0), 0, 0.25);
    this.updates++; this._clock += dt;
    if (this._film) this._runFilm(dt);
    else if (this._tween) this._runTween(dt);
    else this._glide(dt);
    if (!this._film && this._pitchMix > 0) this._pitchMix = Math.max(0, this._pitchMix - dt / 0.9);
    this._trauma = Math.max(0, this._trauma - dt * (0.55 + this._trauma * 0.9));
    this._place(dt);
  }

  _glide(dt) {
    const g = this.goal, kz = 1 - Math.exp(-dt * 11), kp = 1 - Math.exp(-dt * 13);
    this.dist *= Math.pow(g.dist / this.dist, kz);
    if (Math.abs(Math.log(g.dist / this.dist)) < 0.0008) { this.dist = g.dist; }
    this.yaw = lerp(this.yaw, g.yaw, 1 - Math.exp(-dt * 9));
    if (this._anchor) {
      // solve for the look-at point that puts the anchored ground back under the cursor at this distance
      this._solveAnchor(this._anchor);
      g.x = this.x; g.z = this.z;
      if (this.dist === g.dist) this._anchor = null;
    } else {
      this.x = lerp(this.x, g.x, kp); this.z = lerp(this.z, g.z, kp);
      this._fence(g, g.dist); this._fence(this, this.dist);
    }
  }

  _solveAnchor(a) {
    for (let i = 0; i < 4; i++) {
      this._pose(0, true);
      const { o, d } = this.ray(a.sx, a.sy);
      if (d.y > -0.02) break;
      const t = (a.y - o.y) / d.y;
      this.x += a.x - (o.x + d.x * t); this.z += a.z - (o.z + d.z * t);
    }
    this._fence(this, this.dist);
  }

  _runTween(dt) {
    const w = this._tween; w.t = Math.min(1, w.t + dt * 1000 / w.ms);
    const k = EASE.soft(w.t);
    this.x = lerp(w.from.x, w.to.x, k); this.z = lerp(w.from.z, w.to.z, k); this.yaw = lerp(w.from.yaw, w.to.yaw, k);
    this.dist = Math.min(this.maxDist, w.from.dist * Math.pow(w.to.dist / w.from.dist, k) * (1 + w.arc * Math.sin(Math.PI * k)));
    if (w.t >= 1) { Object.assign(this.goal, w.to); this._tween = null; }
  }

  _runFilm(dt) {
    const f = this._film; let ms = dt * 1000;
    // a long frame may finish one shot and start the next
    while (f && ms >= 0) {
      const s = f.plan[f.i], total = s.ms + s.hold, left = total - f.t;
      const use = Math.min(ms, left); f.t += use; ms -= use;
      const k = s.ms ? s.ease(Math.min(1, f.t / s.ms)) : 1, a = f.from, b = s.to;
      this._setPose({ x: lerp(a.x, b.x, k), z: lerp(a.z, b.z, k), dist: a.dist * Math.pow(b.dist / a.dist, k), yaw: lerp(a.yaw, b.yaw, k), pitch: lerp(a.pitch, b.pitch, k), lift: lerp(a.lift, b.lift, k) });
      if (f.t < total) return;
      f.from = b; f.t = 0;
      if (++f.i >= f.plan.length) { this._endFilm(true); return; }
      if (ms <= 0) return;
    }
  }
  _setPose(p) { this.x = p.x; this.z = p.z; this.dist = p.dist; this.yaw = p.yaw; this._pitch = p.pitch; this._lift = p.lift || 0; this._pitchMix = 1; }
  _endFilm(tell) {
    const f = this._film; this._film = null;
    this.yaw = angleTo(0, this.yaw);
    Object.assign(this.goal, { x: this.x, z: this.z, dist: clamp(this.dist, DIST_MIN, this.maxDist), yaw: this.yaw });
    if (tell && f.onDone) f.onDone();
  }

  // ---------------------------------------------------------------- geometry
  /** A new hand on the controls stops whatever glide was running, without a jerk. */
  _takeOver() {
    if (this._tween) { Object.assign(this.goal, { x: this.x, z: this.z, dist: this.dist, yaw: this.yaw }); this._tween = null; }
    this._anchor = null;
  }
  _turn(right, down) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return [right * c + down * s, -right * s + down * c]; }

  /** Keep the look-at point on the map; the leash shortens with distance until the whole map stands in the middle of the free part of the screen. */
  _fence(p, dist) {
    const half = this.map.size / 2, seen = dist * Math.tan(LENS_FAR * DEG / 2), k = smooth(300, DIST_HIGH * 0.97, dist);
    const rx = lerp(half - 10, Math.max(0, half * 1.06 - seen * this.aspect), k), rz = lerp(half - 10, Math.max(0, half - seen * this._free), k);
    const [mx, mz] = this._turn(0, k * seen * (this.coverBelow - this._coverAbove));
    p.x = clamp(p.x, half + mx - rx, half + mx + rx); p.z = clamp(p.z, half + mz - rz, half + mz + rz);
  }

  /** A blurred copy of the ground, so the look-at point rides over the land without bumping along it. */
  _soften() {
    const n = this._softN = 65, cell = this.map.size / (n - 1), a = this._soft = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let s = 0, w = 0;
      for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const k = 1 / (1 + u * u + v * v); s += k * Math.min(22, Math.max(this.map.waterLevel, this.map.heightAt(clamp((i + u) * cell, 0, this.map.size), clamp((j + v) * cell, 0, this.map.size)))); w += k; }
      a[j * n + i] = s / w;
    }
  }
  _softHeight(x, z) {
    const n = this._softN, k = (n - 1) / this.map.size, fx = clamp(x * k, 0, n - 1.001), fz = clamp(z * k, 0, n - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, a = this._soft, q = j * n + i;
    return (a[q] * (1 - u) + a[q + 1] * u) * (1 - v) + (a[q + n] * (1 - u) + a[q + n + 1] * u) * v;
  }

  /** Work out position and angles for the current x, z, dist and yaw. */
  _pose(dt, quiet) {
    const t = clamp(Math.log(this.dist / DIST_MIN) / Math.log(DIST_HIGH / DIST_MIN), 0, 1), auto = lerp(ELEV_NEAR, ELEV_FAR, smooth(0.08, 0.95, t));
    const mix = EASE.soft(this._pitchMix), own = this._pitch ?? auto;
    const base = lerp(auto, own, mix), focusY = lerp(this._softHeight(this.x, this.z), 10, smooth(90, 320, this.dist)) + (mix > 0 ? this._lift * mix : 0);
    this._focusY = focusY;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), map = this.map;
    // rise over anything that stands between the camera and what it looks at
    if (!quiet) {
      let need = base;
      if (this.dist < 260) for (let e = base; e < 86 * DEG; e += 3 * DEG) {
        need = e;
        let clear = true; const ce = Math.cos(e) * this.dist, se = Math.sin(e) * this.dist;
        for (let i = 4; i <= 12 && clear; i++) { const k = i / 12, x = this.x + sy * ce * k, z = this.z + cy * ce * k; if (x > -4 && z > -4 && x < map.size + 4 && z < map.size + 4 && map.heightAt(x, z) + 2.5 > focusY + se * k) clear = false; }
        if (clear) break;
      }
      const want = need - base;
      this._rise = dt > 0 ? lerp(this._rise, want, 1 - Math.exp(-dt * (want > this._rise ? 7 : 2.5))) : want;
    }
    const elev = this._elev = Math.min(ELEV_FAR, base + this._rise);
    // close up, look a little above the subject so the land beyond it is in the picture
    const axis = this._axis = elev - TILT_NEAR * (1 - t) ** 2 * (1 - mix) * smooth(75 * DEG, 40 * DEG, elev);
    const c = this.camera, flat = Math.cos(elev) * this.dist;
    c.position.set(this.x + sy * flat, focusY + Math.sin(elev) * this.dist, this.z + cy * flat);
    c.rotation.set(-axis, this.yaw, 0);
    c.fov = lerp(LENS_NEAR, LENS_FAR, smooth(0, 0.7, t));
    c.quaternion.setFromEuler(c.rotation, false);
  }

  _place(dt) {
    this._pose(dt, false);
    const c = this.camera, map = this.map, p = c.position;
    if (this._trauma > 0 && this.shakeScale > 0) {
      const a = this._trauma ** 2 * this.shakeScale, q = this._clock * 31, wave = k => Math.sin(q * k) * 0.6 + Math.sin(q * k * 1.7 + k * 5) * 0.4;
      const size = a * (0.35 + this.dist * 0.016);
      p.x += wave(1.0) * size; p.y += wave(1.31) * size * 0.7; p.z += wave(0.83) * size;
      c.rotation.z += wave(0.71) * a * 0.022; c.rotation.x += wave(1.13) * a * 0.012;
    }
    // last word: the lens never goes below the ground, whatever a film asks for
    if (p.x > -2 && p.z > -2 && p.x < map.size + 2 && p.z < map.size + 2) p.y = Math.max(p.y, Math.max(map.waterLevel, map.heightAt(p.x, p.z), map.heightAt(p.x + 2, p.z), map.heightAt(p.x - 2, p.z), map.heightAt(p.x, p.z + 2), map.heightAt(p.x, p.z - 2)) + 2.2);
    else p.y = Math.max(p.y, 52);
    c.near = clamp(this.dist * 0.05, 0.6, 24); c.far = 4200;
    c.updateProjectionMatrix(); c.updateMatrixWorld();
    this.far = smooth(150, 260, this.dist);
  }

  /** Ray against a level plane, kept within reach when it points at the sky. */
  _onPlane(sx, sy, y) {
    // from high up, and on a phone, a ray over a wide ground is longer than 1400. The first ground keeps its old number: nothing about it may change
    const { o, d } = this.ray(sx, sy), far = this.map.id === 'first' ? 1400 : Math.max(1400, this.dist * 2), t = d.y < -1e-3 ? Math.min((y - o.y) / d.y, far) : far;
    return { x: o.x + d.x * t, y, z: o.z + d.z * t };
  }
}
