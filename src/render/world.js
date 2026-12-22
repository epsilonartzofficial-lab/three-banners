// The place: owns the renderer, the scene, the light and the camera rig, and draws Saltglass Basin.
//
//   const world = new World(canvas, sim, { quality: 'high' });
//   world.resize(w, h);                 CSS pixels
//   each frame:  world.update(dt); world.render();
//
// A world that starts on 'low', or on an integrated chip, has no hardware edge smoothing: there full sharpness is worth more. A browser
// fixes that choice when the canvas is first used, so setQuality('high') later brings everything back except the smoothing.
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

export { patchFog, SUN_DIR };

const QUALITY = {
  low: { ratio: 1.25, shadow: 1024, soft: 1.6, fine: false, every: 2, aniso: 4 },
  high: { ratio: 2, shadow: 2048, soft: 2.4, fine: true, every: 1, aniso: 8 },
};
const SHADOW_END = 262;       // beyond this distance units are symbols and only the baked shade is needed
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

let weak = null;
/** Is the chip that will draw the game part of the processor? Such a machine runs low quality sharp and smooth, and high neither. */
export function weakGpu() {
  if (weak !== null) return weak;
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), info = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''; gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return (weak = /Intel(?!.*\bArc\b)|Radeon(\(TM\))? (Vega \d+ )?Graphics|Adreno|Mali|SwiftShader|Basic Render/i.test(name));
}

export class World {
  constructor(canvas, sim, { quality = 'high', player = 0, powerPreference = 'high-performance', antialias = quality !== 'low' && !weakGpu() } = {}) {
    this.canvas = canvas; this.sim = sim; this.map = sim.map;
    this.quality = QUALITY[quality] ? quality : 'high';
    installToneCurve();
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias, stencil: false, powerPreference });
    r.resetState();                                         // a second game gets the first one's context back, with blending and the rest as it was left
    r.debug.checkShaderErrors = !!globalThis.__tb;          // asking makes every shader wait for the driver in turn, so only the test tool asks
    r.toneMapping = THREE.CustomToneMapping; r.toneMappingExposure = 1.1; r.setClearColor(0x10181a, 1);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = true;
    const home = this.map.zones?.playerBase || { x: 256, z: 256 }, w = canvas.clientWidth || canvas.width || 1280, h = canvas.clientHeight || canvas.height || 720;
    this.rig = new CameraRig(this.map, { width: w, height: h, x: home.x, z: home.z, dist: 110 });
    this.fog = new FogOfWar(sim, player);
    this.sky = new Sky(this.scene, r); this.sun = this.sky.sun;
    this.bake = new Bake(r, this.map, { aniso: QUALITY[this.quality].aniso });
    const fine = QUALITY[this.quality].fine;
    this.terrain = new Terrain(this.scene, this.map, this.fog, this.bake, { fine });
    this.brine = new Brine(this.scene, this.map, this.fog, this.bake);
    this.props = new Props(this.scene, sim, this.fog, this.bake, { fine, player });

    this._rigUpdates = 0; this._frame = 0; this._shadowRadius = 0; this._scale = this._ceiling = 1; this._slow = this._calm = 0; this._tried = false; this._mean = 0.0166; this._sway = 0;
    this._setUpShadow(); this._v = new THREE.Vector3(); this._across = new THREE.Vector3(); this._up = new THREE.Vector3();
    this._across.crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize(); this._up.crossVectors(SUN_DIR, this._across).normalize();
    r.compile(this.scene, this.rig.camera);        // start the driver on these too, then paint while it works
    this.bake.paint();
    this.lost = 0;                                          // when the driver took the picture away (ms), 0 while all is well
    this._onLost = () => { this.lost = performance.now(); };
    this._onRestore = () => { this.lost = 0; this.bake.paint(); this.sky.makeEnvironment(r); this.fog.texture.needsUpdate = true; this.sun.shadow.needsUpdate = true; };
    canvas.addEventListener('webglcontextlost', this._onLost); canvas.addEventListener('webglcontextrestored', this._onRestore);
    this.setQuality(this.quality);
    this.resize(w, h);
  }

  // ---------------------------------------------------------------- size and quality
  /** Size of the view in CSS pixels. */
  resize(w, h) {
    this.width = Math.max(1, Math.round(w)); this.height = Math.max(1, Math.round(h));
    this._screen = globalThis.devicePixelRatio || 1;
    this.renderer.setPixelRatio(Math.min(this._screen, QUALITY[this.quality].ratio) * this._scale);
    this.renderer.setSize(this.width, this.height, false);
    this.rig.setViewport(this.width, this.height);
  }

  /** What the player asks for. Asking for the same again changes nothing, so a volume slider does not undo what _keepPace found out. */
  setQuality(q) { if (QUALITY[q] && q !== this._asked) { this._asked = q; this._use(q); } }
  _use(q) {
    const set = QUALITY[q], s = this.sun.shadow; this.quality = q; this._scale = this._ceiling = 1; this._slow = this._calm = 0; this._tried = false; this._mean = 0.0166;
    this.terrain.setFine(set.fine); this.props.setFine(set.fine);
    if (s.mapSize.x !== set.shadow) { s.mapSize.set(set.shadow, set.shadow); s.map?.dispose(); s.map = null; s.needsUpdate = true; }
    s.radius = set.soft; this._shadowRadius = 0;
    if (this.width) this.resize(this.width, this.height);
  }

  /**
   * If this machine cannot hold about 52 frames a second, give up some sharpness instead of smoothness. After half a minute of
   * calm it tries one step back up; if that was too much it settles for good. A steady 20 ms is a 50 Hz screen, not a slow one.
   * A machine for which high quality is still too slow after two steps goes over to low, which is quick and sharp again.
   */
  _keepPace(dt) {
    if (!(dt > 0) || dt > 0.2) { this._slow = 0; return; }              // a pause or a hidden tab says nothing about speed
    const step = 0.86; this._mean += (dt - this._mean) * 0.06; this._sway += (Math.abs(dt - this._mean) - this._sway) * 0.06;
    const slow = this._mean > 0.0192 && !(this._mean < 0.0215 && this._sway < 0.0006);
    this._slow = clamp(this._slow + (slow ? dt : -dt * 1.5), 0, 3); this._calm = slow ? 0 : this._calm + dt;
    if (this._slow >= 1.8 && this.quality === 'high' && this._scale < 0.8) this._use('low');
    else if (this._slow >= 1.8 && this._scale > 0.62) { if (this._tried) this._ceiling = this._scale * step; this._setScale(this._scale * step); }
    else if (this._calm > 30 && this._scale < this._ceiling) { this._tried = true; this._setScale(Math.min(this._ceiling, this._scale / step)); }
  }
  _setScale(k) { this._slow = this._calm = 0; this._mean = 0.0166; this._scale = Math.max(0.6, k); this.resize(this.width, this.height); }

  // ---------------------------------------------------------------- frame
  update(dt) {
    dt = Number.isFinite(dt) ? clamp(dt, 0, 0.25) : 0;
    // The rig is ours to drive. If the caller already updated it this frame, do not move it twice.
    if (this.rig.updates === this._rigUpdates) this.rig.update(dt);
    this._rigUpdates = this.rig.updates;
    this._frame++;
    this._keepPace(dt);
    if ((globalThis.devicePixelRatio || 1) !== this._screen) this.resize(this.width, this.height);       // moved to another screen: browsers send no event for that
    this.fog.update(dt);
    this.sky.update(this.rig);
    this.terrain.update(this.rig.dist);
    this.props.update(dt, this.rig);
    this.terrain.glass.value.w = this.props.glow;
    this._followShadow();
  }

  render() { this.renderer.render(this.scene, this.rig.camera); }

  // ---------------------------------------------------------------- shadows
  _setUpShadow() {
    const s = this.sun.shadow; this.sun.castShadow = true; s.camera.near = 1; s.bias = -0.0004; s.autoUpdate = false; s.needsUpdate = true;
  }

  /** The shadow camera covers what is on screen. It moves in whole texels and grows in steps, so edges do not crawl. */
  _followShadow() {
    const rig = this.rig, s = this.sun.shadow, d = rig.dist, set = QUALITY[this.quality];
    s.intensity = 1 - THREE.MathUtils.smoothstep(d, 185, SHADOW_END - 4);
    if (d > SHADOW_END) { s.matrix.makeScale(0, 0, 0).setPosition(-9, -9, -9); this._shadowRadius = 0; return; }   // every point now falls outside the shadow map, so no shader spends time on it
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
    this.canvas.removeEventListener('webglcontextlost', this._onLost); this.canvas.removeEventListener('webglcontextrestored', this._onRestore);
    this.props.dispose(); this.brine.dispose(); this.terrain.dispose(); this.sky.dispose(); this.fog.dispose(); this.bake.dispose();
    this.renderer.dispose();
  }
}
