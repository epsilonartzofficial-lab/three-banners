// The place: owns the renderer, the scene, the light and the camera rig, and draws Saltglass Basin.
//
//   const world = new World(canvas, sim, { graphics });      graphicsOf(settings), or { quality: 'low' | 'high' } for short
//   world.resize(w, h);                 CSS pixels
//   each frame:  world.update(dt); world.render();
//   world.setGraphics(graphics);        at any time; what is the same as before is left alone
//
// graphics = { res, shadows, ground, effects, smooth, bright, fps, adapt }. Every part stands alone and changes during a battle, except
// smooth: a browser fixes edge smoothing when the canvas is first used.
//
// Put anything else into world.scene. Built-in three.js materials get the sun, shadows, haze and tone curve by themselves.
// For the fog of war there are two ways in: world.fog.at(x, z) returns 0 never seen, 0.5 remembered, 1 visible, eased in step
// with the ground; and patchFog(material, world.fog) makes a material fade by itself.
import * as THREE from 'three';
import { CameraRig } from './camera.js';
import { Sky, SUN_DIR, installToneCurve } from './sky.js';
import { Bake } from './world-bake.js';
import { FogOfWar, patchFog } from './world-fog.js';
import { Terrain } from './terrain.js';
import { Brine } from './world-water.js';
import { Props } from './props.js';
import { screenClock } from './screen-clock.js';
import { homeOf } from './sides.js';

export { patchFog, SUN_DIR };

const SHORT = {
  low: { get res() { return Math.min(1, 1.25 / Math.min(globalThis.devicePixelRatio || 1, SHARPEST)); }, shadows: 'off', ground: 'low', effects: 'low', smooth: false, bright: 1, fps: 0, adapt: true },
  high: { res: 1, shadows: 'high', ground: 'high', effects: 'high', smooth: true, bright: 1, fps: 0, adapt: true },
};
// Off: rocks, pylons and wrecks of the old war keep a shade that is painted once for the whole map. Units get a dark spot, see overlays.js.
const SHADOWS = { off: { size: 2048, soft: 1.6, still: true }, low: { size: 1024, soft: 1.6, every: 2 }, high: { size: 2048, soft: 2.4, every: 1 } };
const LIGHTS = { low: 0, medium: 2, high: 3 };      // how many explosions may light up the ground at a time
const SHARPEST = 2;           // drawn dots per CSS pixel at res 1. A phone has three, but nobody can see the third and it costs double
const EXPOSURE = 1.1;
const SHADOW_END = 262;       // beyond this distance units are symbols and only the baked shade is needed
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

let weak = null;
/** Is the chip that will draw the game part of the processor? Such a machine runs the low preset sharp and quick, and high neither. */
export function weakGpu() {
  if (weak !== null) return weak;
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), info = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''; gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return (weak = /Intel(?!.*\bArc\b)|Radeon(\(TM\))? (Vega \d+ )?Graphics|Adreno|Mali|SwiftShader|Basic Render/i.test(name));
}

export class World {
  constructor(canvas, sim, { graphics = null, quality = 'high', player = 0, powerPreference = 'high-performance', antialias = (graphics || SHORT[quality]).smooth } = {}) {
    this.canvas = canvas; this.sim = sim; this.map = sim.map;
    const g = this.graphics = { ...(SHORT[quality] || SHORT.high), ...graphics };
    installToneCurve();
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias, stencil: false, powerPreference });
    r.resetState();                                         // a second game gets the first one's context back, with blending and the rest as it was left
    r.debug.checkShaderErrors = !!globalThis.__tb;          // asking makes every shader wait for the driver in turn, so only the test tool asks
    r.toneMapping = THREE.CustomToneMapping; r.setClearColor(0x10181a, 1);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = true;
    const home = homeOf(sim, player), w = canvas.clientWidth || canvas.width || 1280, h = canvas.clientHeight || canvas.height || 720;
    this.rig = new CameraRig(this.map, { width: w, height: h, x: home.x, z: home.z, dist: 110 });
    this.fog = new FogOfWar(sim, player);
    this.sky = new Sky(this.scene, r, this.map.size / 2); this.sun = this.sky.sun; this._setBright();
    const fine = g.ground === 'high', pocket = Math.min(w, h) < 600 && !!globalThis.matchMedia?.('(pointer: coarse)').matches;      // on a phone a texel of the fine detail is smaller than the eye can see
    this.bake = new Bake(r, this.map, { aniso: fine ? 8 : 4, halfDetail: pocket });
    this.terrain = new Terrain(this.scene, this.map, this.fog, this.bake, { fine });
    this.brine = new Brine(this.scene, this.map, this.fog, this.bake);
    this.props = new Props(this.scene, sim, this.fog, this.bake, { fine, player });

    /** What needs other shaders: { fine, lights }. Whoever draws something that depends on it adds a function here. See _dress. */
    this.look = { fine, lights: LIGHTS[g.effects] }; this.looks = [l => { this.terrain.setFine(l.fine); this.props.setFine(l.fine); }]; this._turn = 0;
    this._rigUpdates = 0; this._frame = 0; this._freshPace();
    this._setUpShadow(); this._v = new THREE.Vector3(); this._across = new THREE.Vector3(); this._up = new THREE.Vector3();
    this._across.crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize(); this._up.crossVectors(SUN_DIR, this._across).normalize();
    r.compile(this.scene, this.rig.camera);        // start the driver on these too, then paint while it works
    this.bake.paint();
    this.lost = 0;                                          // when the driver took the picture away (ms), 0 while all is well
    this._onLost = () => { this.lost = performance.now(); this._turn++; };
    this._onRestore = () => this._repaint();
    canvas.addEventListener('webglcontextlost', this._onLost); canvas.addEventListener('webglcontextrestored', this._onRestore);
    this.resize(w, h);
  }

  // ---------------------------------------------------------------- size and settings
  /** Size of the view in CSS pixels. */
  resize(w, h) {
    this.width = Math.max(1, Math.round(w)); this.height = Math.max(1, Math.round(h)); this._fitted = false;
    this.rig.setViewport(this.width, this.height);
  }
  /** Cutting the canvas to size wipes it, so that waits until it is painted: a frame left out by the frame limit must not show it empty. */
  _fit() {
    this._fitted = true; this._screen = globalThis.devicePixelRatio || 1;
    this.renderer.setDrawingBufferSize(this.width, this.height, this._chosen() * this._scale);
  }
  /** Drawn dots per CSS pixel the player asked for. */
  _chosen() { return Math.min(globalThis.devicePixelRatio || 1, SHARPEST) * clamp(this.graphics.res, 0.3, 1); }

  /** What the player asks for. Only what is new is touched, so a volume slider does not undo what _keepPace found out. */
  setGraphics(graphics) {
    const was = this.graphics, g = this.graphics = { ...was, ...graphics }, is = k => g[k] !== was[k];
    if (is('bright')) this._setBright();
    if (is('shadows')) this._setUpShadow();
    if (is('ground')) this.bake.setAniso(g.ground === 'high' ? 8 : 4);
    if (is('ground') || is('effects')) this._dress();
    if (['res', 'shadows', 'ground', 'effects', 'fps', 'adapt'].some(is)) { this._freshPace(); this._fitted = false; }
  }
  _setBright() {
    const b = clamp(this.graphics.bright || 1, 0.5, 2);
    this.renderer.toneMappingExposure = EXPOSURE * b; this.sky.setBright(b);
  }

  /**
   * Some settings need other shaders. The driver makes those on the side while the picture stays as it was, and then everything
   * changes over in one frame. A new wish in the meantime replaces the old one.
   */
  _dress() {
    const g = this.graphics, want = { fine: g.ground === 'high', lights: LIGHTS[g.effects] }, turn = ++this._turn, r = this.renderer;
    const wear = l => { for (const f of this.looks) f(l); };
    if (this.lost || (want.fine === this.look.fine && want.lights === this.look.lights)) return;
    wear(want); r.compile(this.scene, this.rig.camera); wear(this.look);
    this._whenBuilt(turn, () => { this.look = want; wear(want); });
  }
  /** Calls back when the driver has built every shader asked for so far, unless something newer came between. */
  _whenBuilt(turn, then) {
    const all = [...this.renderer.info.programs], from = performance.now();
    const look = () => {
      if (turn !== this._turn) return;
      if (performance.now() - from < 6000 && !all.every(p => p.isReady())) setTimeout(look, 30); else then();
    };
    look();
  }

  /** The driver gives the picture back, empty: everything that was painted on the graphics chip has to be painted again. */
  _repaint() {
    const r = this.renderer;
    r.setClearColor(0x10181a, 1); this.bake.paint(); this.sky.makeEnvironment(r); this._setUpShadow(); this._freshPace();
    r.compile(this.scene, this.rig.camera); this._whenBuilt(++this._turn, () => { this.lost = 0; this._dress(); });
  }

  /**
   * If this machine cannot hold about 52 frames a second, give up some sharpness instead of smoothness. After half a minute of
   * calm it tries one step back up; if that was too much it waits four times as long. A steady 20 ms is a 50 Hz screen, not a slow one,
   * and a phone that saves its battery gives 30 frames a second however little there is to draw.
   * When all the way down is no quicker, sharpness is not what costs the time: then the player gets it back. Only the scale changes
   * here, never the settings, and switched off it does nothing at all.
   */
  _keepPace(dt) {
    const { adapt, fps } = this.graphics; if (!adapt) return;
    if (!(dt > 0) || dt > 0.2) { this._slow = 0; return; }              // a pause or a hidden tab says nothing about speed
    const step = 0.86, lowest = Math.min(1, Math.max(0.6, 0.45 / this._chosen())), beat = Math.max(1, 60 / (fps || 60), screenClock.slow ? 2 : 1);      // a frame limit is not slowness either
    this._mean += (dt - this._mean) * 0.06; this._sway += (Math.abs(dt - this._mean) - this._sway) * 0.06; this._rest = Math.max(0, this._rest - dt);
    const slow = this._mean > 0.0192 * beat && !(this._mean < 0.0215 * beat && this._sway < 0.0006);
    this._slow = clamp(this._slow + (slow ? dt : -dt * 1.5), 0, 3); this._calm = slow ? 0 : this._calm + dt;
    if (this._slow >= 1.8 && !this._rest) {
      if (this._scale === 1) this._before = this._mean;
      if (this._tried) { this._tried = false; this._wait *= 4; }
      if (this._scale > lowest + 0.01) this._setScale(Math.max(lowest, this._scale * step));
      else {
        this.heavy = true;                                    // fewer dots were not enough: only a lower quality helps now, and that is the player's choice
        if (this._mean > this._before * 0.92) { this._rest = this._patience *= 2; this._setScale(1); }
      }
    } else if (this._calm > this._wait && this._scale < 1) { this._tried = true; this._setScale(Math.min(1, this._scale / step)); }
  }
  _setScale(k) { this._slow = this._calm = 0; this._mean = 0.0166; this._scale = k; this._fitted = false; }
  _freshPace() { this._setScale(1); this.heavy = false; this._tried = false; this._sway = this._rest = this._before = 0; this._wait = this._patience = 30; }

  // ---------------------------------------------------------------- frame
  update(dt) {
    dt = Number.isFinite(dt) ? clamp(dt, 0, 0.25) : 0;
    // The rig is ours to drive. If the caller already updated it this frame, do not move it twice.
    if (this.rig.updates === this._rigUpdates) this.rig.update(dt);
    this._rigUpdates = this.rig.updates;
    this._frame++;
    if (!this.lost && this.renderer.getContext().isContextLost()) this._onLost();      // a phone that slept may swallow the event
    this._keepPace(dt);
    if ((globalThis.devicePixelRatio || 1) !== this._screen) this._fitted = false;       // moved to another screen: browsers send no event for that
    this.fog.update(dt);
    this.sky.update(this.rig);
    this.terrain.update(this.rig.dist);
    this.props.update(dt, this.rig);
    this.terrain.glass.value.w = this.props.glow;
    this._followShadow();
  }

  render() { if (this.lost) return; if (!this._fitted) this._fit(); this.renderer.render(this.scene, this.rig.camera); }

  // ---------------------------------------------------------------- shadows
  /** All three ways use the same shaders, so switching costs nothing. The map is ours to make: three.js would add 16 MB of colour nobody reads. */
  _setUpShadow() {
    const s = this.sun.shadow, set = SHADOWS[this.graphics.shadows]; this.sun.castShadow = true; s.camera.near = 1; s.bias = -0.0004; s.autoUpdate = false; this._shadowRadius = 0; this._painted = false;
    if (s.map) { s.map.depthTexture.dispose(); s.map.dispose(); }
    this.props.setShadows(this.graphics.shadows);
    const depth = new THREE.DepthTexture(set.size, set.size, THREE.UnsignedShortType);
    depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter;
    s.map = new THREE.WebGLRenderTarget(set.size, set.size, { format: THREE.RedFormat, depthTexture: depth }); s.mapSize.set(set.size, set.size); s.radius = set.soft; s.needsUpdate = true;
  }

  /** The shadow camera covers what is on screen. It moves in whole texels and grows in steps, so edges do not crawl. */
  _followShadow() {
    const rig = this.rig, s = this.sun.shadow, d = rig.dist, set = SHADOWS[this.graphics.shadows];
    s.intensity = 1 - THREE.MathUtils.smoothstep(d, 185, SHADOW_END - 4);
    if (d > SHADOW_END) { s.matrix.makeScale(0, 0, 0).setPosition(-9, -9, -9); this._shadowRadius = 0; return; }   // every point now falls outside the shadow map, so no shader spends time on it
    if (set.still) { this._paintShade(s); return; }
    if (set.every > 1 && this._frame % set.every && this._shadowRadius) return;
    const want = (24 + d * 0.80) * Math.max(1, Math.min(1.5, rig.aspect / 1.6)); let R = this._shadowRadius;
    if (want > R || want < R * 0.72) {
      R = this._shadowRadius = want * 1.14;
      const c = s.camera, tall = R * SUN_DIR.y + 24; c.left = -R; c.right = R; c.top = tall; c.bottom = -tall; c.far = R * 2 + 260; c.updateProjectionMatrix();
      s.normalBias = 2 * R / s.mapSize.x * 1.3;
    }
    const ahead = d * 0.34 * (1 - rig.far), cx = rig.x - Math.sin(rig.yaw) * ahead, cz = rig.z - Math.cos(rig.yaw) * ahead, v = this._v.set(cx, 12, cz);
    const tx = 2 * R / s.mapSize.x, ty = (s.camera.top * 2) / s.mapSize.y, a = v.dot(this._across), b = v.dot(this._up);
    v.addScaledVector(this._across, Math.round(a / tx) * tx - a).addScaledVector(this._up, Math.round(b / ty) * ty - b);
    this.sun.target.position.copy(v); this.sun.position.copy(v).addScaledVector(SUN_DIR, R + 130);
    this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
    s.needsUpdate = true;
  }

  _paintShade(s) {
    if (this._shadowRadius) return;
    const half = this._shadowRadius = this.map.size / 2, a = this._across, b = this._up, c = s.camera, reach = v => half * (Math.abs(v.x) + Math.abs(v.z)) + 24 * Math.abs(v.y) + 4;
    c.right = reach(a); c.left = -c.right; c.top = reach(b); c.bottom = -c.top; c.far = reach(SUN_DIR) * 2 + 60; c.updateProjectionMatrix(); s.normalBias = 0.35;
    this.sun.target.position.set(half, 12, half); this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIR, reach(SUN_DIR) + 30);
    this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
    if (this._painted) s.updateMatrices(this.sun); else s.needsUpdate = this._painted = true;
  }

  // ---------------------------------------------------------------- questions
  /** Ground or water surface under a screen point (CSS pixels from the canvas corner), or null off the map. */
  groundAt(sx, sy) { return this.rig.surfaceAt(sx, sy); }

  /** Screen position of a world point in CSS pixels. behind is true when it lies behind the camera. */
  project(x, y, z) {
    const c = this.rig.camera, v = this._v.set(x, y, z).applyMatrix4(c.matrixWorldInverse), behind = v.z > -c.near * 0.5;
    v.applyMatrix4(c.projectionMatrix);
    return { x: (v.x * 0.5 + 0.5) * this.width, y: (0.5 - v.y * 0.5) * this.height, behind };
  }

  dispose() {
    this._turn++; const { map } = this.sun.shadow; if (map) map.depthTexture.dispose();
    this.canvas.removeEventListener('webglcontextlost', this._onLost); this.canvas.removeEventListener('webglcontextrestored', this._onRestore);
    this.props.dispose(); this.brine.dispose(); this.terrain.dispose(); this.sky.dispose(); this.fog.dispose(); this.bake.dispose();
    this.renderer.dispose();
  }
}
