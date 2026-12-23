// BattleView: the armies and the war. Owns the unit meshes, the strategic symbols, the ground overlays and the effects,
// and answers "what is under the cursor". It reads the sim and never writes to it.
//
// How much is drawn follows world.graphics at birth and setGraphics() after that; what needs other shaders is left to the World.
//
// Per frame, after the camera has moved:  battle.handle(events)  then  battle.update(alpha, dt)  then  world.render().
import * as THREE from 'three';
import { DEFS } from '../data/units.js';
import { on } from '../features.js';
import { say } from '../ui/device.js';
import { UnitsView } from './units-view.js';
import { SymbolLayer, getIconAtlas, iconLevel, iconPriority, iconScale, FULL } from './icons.js';
import { Overlays, Ground } from './overlays.js';
import { Fx } from './fx.js';
import { Signs } from './signs.js';
import { colorOf } from './sides.js';

const TICK = 0.1;
const SYMBOL_PX = 17;                 // height of a plain unit symbol; commands and giants are larger by their shape's scale
const RADAR_GREY = [0.36, 0.4, 0.4];
const GLOW = 0.42, GLOWS = 30, REST = 1.6;        // the light of a symbol that is hit: how strong, how many at once before it is half as strong, and the seconds from one to the next
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class BattleView {
  constructor(world, sim, game) {
    this.world = world; this.sim = sim; this.game = game; this.me = game?.me ?? 0;
    this.colors = []; this.grey = new THREE.Color('#9aa09a');

    // camera facts for this frame, shared by everything below
    this.camera = world.rig.camera;
    this.viewProj = new THREE.Matrix4(); this.planes = new Float32Array(24);
    this.viewW = 1280; this.viewH = 720; this.pxAt1 = 0.001;

    this.ground = new Ground(sim.map);
    this.units = new UnitsView(this);
    this.overlays = new Overlays(this);
    this.signs = new Signs(this);
    this.fx = new Fx(this);
    this.atlas = getIconAtlas();
    this.symbols = new SymbolLayer(world.scene);
    world.looks.push(l => { this.units.setRich(l.fine); this.fx.setLights(l.lights); });
    this.bareCells = new Map(); this.cells = new Map();

    this.clock = null; this.stillFor = 0; this.time = 0; this.symbolFade = 0; this.lit = 0; this.frames = 0;
    this.complaints = new Set();
    this._readCamera();
    // Every shader of the game goes to the driver together. Whoever waits for this before the first frame spares the player a freeze.
    this.ready = world.renderer.compileAsync(world.scene, this.camera);
  }

  // ---------------------------------------------------------------- shared helpers for the parts

  /** Linear colour of a player, see sides.js. Made once per player. */
  teamColor(owner) {
    let c = this.colors[owner];
    if (!c) { const hex = this.sim.players?.[owner] && colorOf(this.sim, owner); c = hex ? new THREE.Color(hex) : this.grey; this.colors[owner] = c; }
    return c;
  }
  /** 0 never seen, 1 seen before, 2 in sight now. */
  cellSeen(x, z) { const v = this.sim.intel?.vis?.[this.me]; return v ? v[this.sim.map.cellOf(x, z)] : 2; }
  seen(x, z) { return this.cellSeen(x, z) === 2; }
  distTo(x, y, z) { const p = this.camera.position; return Math.max(1, Math.hypot(p.x - x, p.y - y, p.z - z)); }

  _readCamera() {
    const c = this.camera = this.world.rig.camera;
    c.updateMatrixWorld(); // also refreshes matrixWorldInverse
    this.viewProj.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    this.viewW = this.world.width; this.viewH = this.world.height;
    this.pxAt1 = (2 * Math.tan((c.fov * Math.PI) / 360)) / this.viewH; // world units per pixel at distance 1
    const m = this.viewProj.elements, P = this.planes;
    for (let i = 0; i < 6; i++) { // left, right, bottom, top, near, far
      const axis = i >> 1, s = i & 1 ? -1 : 1, o = i * 4;
      let a = m[3] + s * m[axis], b = m[7] + s * m[4 + axis], d = m[11] + s * m[8 + axis], w = m[15] + s * m[12 + axis];
      const l = Math.hypot(a, b, d) || 1; a /= l; b /= l; d /= l; w /= l;
      P[o] = a; P[o + 1] = b; P[o + 2] = d; P[o + 3] = w;
    }
  }
  /** Is a sphere at least partly on screen? */
  inView(x, y, z, r) {
    const P = this.planes;
    for (let o = 0; o < 24; o += 4) if (P[o] * x + P[o + 1] * y + P[o + 2] * z + P[o + 3] < -r) return false;
    return true;
  }

  // ---------------------------------------------------------------- frame

  update(alpha, dt) {
    const { sim } = this;
    alpha = clamp(Number.isFinite(alpha) ? alpha : 1, 0, 1); dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.25);
    const fxDt = this._effectTime(alpha, dt);
    this.time += dt; this.frames++;
    this.world.rig.shakeScale = this.game?.settings?.shake === false ? 0 : 1;
    this._readCamera();
    this._blackout();
    this.symbolFade = smooth(0.06, 0.6, this.world.rig.far || 0);
    this.fx.begin(fxDt);
    this.units.begin(alpha, dt, fxDt);
    this.units.update();
    this.overlays.update(dt);           // may add holograms, so it runs before the unit meshes are sent
    this.units.commit();
    this.signs.update();
    this.fx.update(alpha);
    this._symbols();
    this.lastTick = sim.tickNo;
  }

  /** The picture is gone (the driver restarted, the machine slept, or a phone took it away behind another app). Nobody should lose a war they cannot see: stop the clock and say so. */
  _blackout() {
    const { game, world: { lost } } = this;
    if (lost) {
      if (!this.dark) { this.dark = true; this.wasPaused = game.front?.open ? game.held : game.paused; }      // the pause menu stops the clock too, and only until it closes
      game.setPaused?.(true);
      game.hud?.notices.say(performance.now() - lost < 5000 ? 'Bringing the picture back. One moment.' : say('The picture has not come back. Close the game and open it again.', 'The picture has not come back. Reload the page to play on.'), 'warn', game.hud.time);      // every frame, so without the sound of a warning
    } else if (this.dark) {
      this.dark = false; game.hud?.notify('The picture is back.');
      if (!this.wasPaused && !game.front?.open) game.setPaused?.(false);
    }
  }

  // Effects run on battle time: they stop when the game is paused and hurry when it is fast. When the sim has ended but the
  // picture goes on, they fall back to real time so the last explosion finishes.
  _effectTime(alpha, dt) {
    const now = (this.sim.tickNo + alpha) * TICK, was = this.clock; this.clock = now;
    if (was === null) return 0;
    if (this.game?.paused) return 0;
    const step = now - was;
    if (step > 1e-5) { this.stillFor = 0; return Math.min(step, 0.4); }
    this.stillFor += dt;
    return this.stillFor > 0.35 ? dt : 0;
  }

  _cellFor(def) { let c = this.cells.get(def.id); if (c === undefined) this.cells.set(def.id, (c = this.atlas.cellOf(def.icon))); return c; }
  // Radar tells how a thing moves, not what it is: a bare outline.
  _bareCell(def) {
    const shape = def.domain === 'air' ? 'air' : def.domain === 'structure' ? 'structure' : 'land';
    let c = this.bareCells.get(shape); if (c === undefined) this.bareCells.set(shape, (c = this.atlas.cellOf({ shape, glyph: null, pips: 0 })));
    return c;
  }

  /** 0..1: how brightly the symbol of a unit still shines from being hit. One slow breath, and the next one not before REST is over, however fast the shells come.
      The clock here runs with the speed of the game and eyes do not, so its seconds are divided by that: no flicker at 4x. */
  _glow(r) {
    const { hp } = r.unit, was = r.glowHp, pace = this.game?.speed || 1; r.glowHp = hp;
    if (r.glowSeen !== this.frames - 1) r.glowAt = -9;                 // out of the fog, or down from close by: what happened meanwhile is not news
    else if (hp < was - 0.01 && this.time - r.glowAt > REST * pace) r.glowAt = this.time;
    r.glowSeen = this.frames;
    const age = (this.time - r.glowAt) / pace; if (age > 1.2) return 0;
    this.lit++; return Math.min(1, age * 12) * Math.exp(-age * 4);
  }

  _symbols() {
    const S = this.symbols, fade = this.symbolFade, sel = this.game?.ui?.selection, hover = this.game?.ui?.hover, frame = this.units.frame;
    const health = on('symbolHealth'), soft = GLOW / (1 + this.lit / GLOWS); this.lit = 0;       // where hundreds fight, each light is a fainter one
    S.begin();
    for (const r of this.units.recs.values()) {
      if (r.frame !== frame || !r.vis) continue;
      const d = r.def, y = r.y + r.model.height * 0.5;
      if (r.vis === 1) {
        if (this.inView(r.x, y, r.z, 4)) S.add(r.x, y, r.z, this._bareCell(d), RADAR_GREY[0], RADAR_GREY[1], RADAR_GREY[2], 0.92,
          SYMBOL_PX * 0.86, sel?.has(r.id), 1);
        continue;
      }
      if (fade < 0.02 || !this.inView(r.x, y, r.z, 12)) continue;
      const c = this.teamColor(r.owner), old = r.vis === 2 ? 0.55 : 1, young = r.unit.built < 1 ? 0.55 + 0.25 * Math.sin(this.time * 4) : 1,
        lit = hover === r.id ? 1.35 : 1, known = health && r.vis === 3 && r.unit.built >= 1, glow = known ? this._glow(r) * soft : 0;       // what is only remembered keeps its health to itself
      S.add(r.x, y, r.z, this._cellFor(d), c.r * lit + glow, c.g * lit + glow, c.b * lit + glow, fade * old * young,
        SYMBOL_PX * iconScale(d.icon) * (d.tier > 1 || d.domain === 'structure' ? 1.08 : 1), sel?.has(r.id), iconPriority(d.icon), known ? iconLevel(d.icon, r.unit.hp / r.unit.maxHp) : FULL);
    }
    S.end(this.viewW, this.viewH, this.time);
  }

  // ---------------------------------------------------------------- events

  handle(events) {
    if (!events || !events.length) return;
    for (const e of events) {
      if (!e) continue;
      try {
        if (e.t === 'order') this._ordered(e); else this.fx.event(e, events);
      } catch (err) { // one bad event must not stop the rest; say so once per kind
        if (!this.complaints.has(e.t)) { this.complaints.add(e.t); console.warn('battle: could not show event', e.t, err); }
      }
    }
  }
  _ordered(e) {
    if ((e.owner ?? 0) !== this.me) return;
    const t = e.target ? this.units.recs.get(e.target) : null, w = !t && e.target ? this.sim.wrecks?.get?.(e.target) : null;
    if (t && t.vis > 0) this.overlays.ping(e.kind, t.x, t.z, t.def.radius * 1.9 + 1.5);
    else if (w) this.overlays.ping(e.kind, w.x, w.z, (DEFS[w.defId]?.radius || 2) * 1.8 + 1.2);
    else this.overlays.ping(e.kind, e.x, e.z, undefined, e.pace);
  }
  /** Where the flag of an army is on the picture: { x, z, lift }, or null for one that nobody looks at. */
  flagAt(way) { return this.overlays.banners.get(way) || null; }

  // ---------------------------------------------------------------- picking

  // Project into this._p: x, y in CSS pixels, w = distance along the view. False when behind the camera.
  _project(x, y, z) {
    const m = this.viewProj.elements, w = m[3] * x + m[7] * y + m[11] * z + m[15], p = this._p || (this._p = { x: 0, y: 0, w: 1 });
    if (w <= 0.05) return false;
    p.x = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * this.viewW;
    p.y = (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * this.viewH; p.w = w;
    return true;
  }

  /** The unit under a screen point, or 0. Small things are given a generous margin, wider for a fingertip; the nearest wins. */
  pick(sx, sy, finger = false) {
    if (!Number.isFinite(sx) || !Number.isFinite(sy)) return 0;
    this._readCamera();
    const far = this.symbolFade > 0.5; let best = 0, score = 1;
    for (const r of this.units.recs.values()) {
      const u = r.unit; if (!r.vis || u.dead || r.frame !== this.units.frame) continue;
      const d = r.def, h = r.model.height; let gap, size;
      if (far || r.vis === 1) {
        if (!this._project(r.x, r.y + h * 0.5, r.z)) continue;
        size = SYMBOL_PX * 0.55 * (r.vis === 1 ? 1 : iconScale(d.icon)); gap = Math.hypot(this._p.x - sx, this._p.y - sy);
      } else { // distance to the line from the unit's feet to its head, so tall things can be clicked anywhere
        if (!this._project(r.x, r.y, r.z)) continue; const ax = this._p.x, ay = this._p.y;
        if (!this._project(r.x, r.y + h * 0.85, r.z)) continue;
        const bx = this._p.x - ax, by = this._p.y - ay, l = bx * bx + by * by,
          t = l > 1e-3 ? clamp(((sx - ax) * bx + (sy - ay) * by) / l, 0, 1) : 0;
        gap = Math.hypot(ax + bx * t - sx, ay + by * t - sy); size = (d.radius * 0.9) / (this._p.w * this.pxAt1);
      }
      const margin = finger ? Math.max(12, 27 - size * 0.4) : Math.max(7, 15 - size * 0.35), s = gap / (size + margin); // 0 at the middle, 1 at the edge of the margin
      if (s < score) { score = s; best = r.id; }
    }
    return best;
  }

  /** Own mobile units inside a screen rectangle; own structures only when there are no units in it. */
  pickRect(x0, y0, x1, y1) {
    if (![x0, y0, x1, y1].every(Number.isFinite)) return [];
    this._readCamera();
    const l = Math.min(x0, x1), rgt = Math.max(x0, x1), t = Math.min(y0, y1), b = Math.max(y0, y1), mobile = [], fixed = [];
    for (const r of this.units.recs.values()) {
      if (r.owner !== this.me || r.unit.dead || r.frame !== this.units.frame || !this._project(r.x, r.y + r.model.height * 0.4, r.z)) continue;
      const { x, y } = this._p; if (x < l - 2 || x > rgt + 2 || y < t - 2 || y > b + 2) continue;
      (r.def.domain === 'structure' ? fixed : mobile).push(r.id);
    }
    return mobile.length ? mobile : fixed;
  }

  // ---------------------------------------------------------------- settings and end

  setGraphics(g) {
    const { level } = this.fx, shadows = g.shadows !== 'off';
    if (this.units.shadows !== shadows) this.units.setShadows(shadows);
    if (['low', 'medium', 'high'][level] !== g.effects) this.fx.setLevel(g.effects);
  }
  dispose() {
    this.units.dispose(); this.overlays.dispose(); this.signs.dispose(); this.fx.dispose(); this.symbols.dispose(); this.ground.dispose();
  }
}
