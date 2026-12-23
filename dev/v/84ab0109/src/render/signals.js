// The end of the mission: nine hundred points of violet light over the basin, one after another, then all at once.
import * as THREE from 'three';

export const SIGNALS = 900;
const SPREAD = 9.5;                 // seconds until the last one is up
const rand = seed => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

export class Signals {
  constructor(scene, map) {
    const rng = rand(900), pos = new Float32Array(SIGNALS * 3), born = new Float32Array(SIGNALS), c = map.size / 2;
    for (let i = 0; i < SIGNALS; i++) {
      // even cover over a field much larger than the basin, so they run off every edge of the screen
      const gx = (i * 0.754877666) % 1, gz = (i * 0.569840296) % 1;
      pos[i * 3] = c + (gx - 0.5) * map.size * 2.5 + (rng() - 0.5) * 18; pos[i * 3 + 1] = 46 + rng() * 60; pos[i * 3 + 2] = c + (gz - 0.5) * map.size * 1.7 + (rng() - 0.5) * 18;
      born[i] = SPREAD * Math.pow(i / SIGNALS, 0.42);      // a few, then a flood
    }
    const g = this.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('born', new THREE.BufferAttribute(born, 1));
    this.time = { value: 0 }; this.ratio = { value: 1 };
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { t: this.time, ratio: this.ratio },
      vertexShader: `attribute float born; uniform float t, ratio; varying float age; varying float seed;
        void main() { age = t - born; seed = fract(born * 57.31); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = age < 0.0 ? 0.0 : 52.0 * ratio; }`,
      fragmentShader: `varying float age; varying float seed;
        void main() {
          if (age < 0.0) discard;
          vec2 p = gl_PointCoord * 2.0 - 1.0; float r = length(p), d = abs(p.x) + abs(p.y);
          float core = smoothstep(0.19, 0.09, d) * (0.78 + 0.22 * sin(age * 2.6 + seed * 6.283)), halo = exp(-r * 5.0) * 0.75;
          float k = min(age / 1.1, 1.0), ring = smoothstep(0.07, 0.0, abs(r - k * 0.92)) * (1.0 - k);
          vec3 violet = vec3(0.46, 0.11, 1.0), bone = vec3(0.95, 0.86, 1.0);
          gl_FragColor = vec4(mix(violet, bone, core * 0.55) * (core + halo + ring * 0.9), 1.0);
        }`,
    });
    this.points = new THREE.Points(g, this.material); this.points.frustumCulled = false; this.points.renderOrder = 999; this.scene = scene; scene.add(this.points);
  }
  /** How many are up now. */
  get count() { const k = Math.min(1, this.time.value / SPREAD); return Math.max(1, Math.floor(SIGNALS * Math.pow(k, 1 / 0.42))); }
  update(dt, ratio = 1) { this.time.value += dt; this.ratio.value = ratio; }
  dispose() { this.scene.remove(this.points); this.geometry.dispose(); this.material.dispose(); }
}
