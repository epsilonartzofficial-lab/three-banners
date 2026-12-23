// Fog of war for the picture: turns the sim's intel grids into one small texture that eases between states,
// and teaches any three.js material to respect it.
import * as THREE from 'three';
import { FOW, SKY } from './world-glsl.js';
import { skyUniforms } from './sky.js';

export class FogOfWar {
  constructor(sim, player = 0) {
    this.sim = sim; this.player = player;
    const N = this.n = sim.map.gn;               // one dot for every cell of the ground
    this.now = new Float32Array(N * N * 2);      // what is drawn: r knowledge 0..1, g radar 0..1
    this.goal = new Float32Array(N * N * 2);
    this.bytes = new Uint8Array(N * N * 2);
    this.texture = new THREE.DataTexture(this.bytes, N, N, THREE.RGFormat, THREE.UnsignedByteType);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.unpackAlignment = 1; this.texture.needsUpdate = true;
    /** Share these by reference in a material's uniforms. */
    this.uniforms = { uFow: { value: this.texture }, uTime: { value: 0 }, uFowOut: { value: 0 } };   // uFowOut: knowledge of the land beyond the map
    this.reveal = false;                         // true lights the whole map: test pages and the end of the mission
    this._version = -1; this._settled = false; this._revealed = null;
    this.update(0, true);
  }

  /** 0 never seen, 0.5 seen before, 1 visible now, as drawn at this moment. Use it to fade things in step with the ground. */
  at(x, z) {
    const N = this.n, fx = Math.min(N - 1.001, Math.max(0, x / 4 - 0.5)), fz = Math.min(N - 1.001, Math.max(0, z / 4 - 0.5)), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = (j * N + i) * 2, a = this.now;
    return (a[k] * (1 - u) + a[k + 2] * u) * (1 - v) + (a[k + N * 2] * (1 - u) + a[k + N * 2 + 2] * u) * v;
  }

  update(dt, snap = false) {
    this.uniforms.uTime.value += dt;
    const intel = this.sim?.intel;
    if (this._revealed !== this.reveal || (intel && intel.version !== this._version)) {
      this._version = intel ? intel.version : 0; this._revealed = this.reveal; this._settled = false;
      const vis = intel?.vis?.[this.player], radar = intel?.radar?.[this.player];
      for (let k = 0; k * 2 < this.goal.length; k++) { this.goal[k * 2] = this.reveal ? 1 : vis ? vis[k] * 0.5 : 0; this.goal[k * 2 + 1] = this.reveal || !radar ? 0 : radar[k] ? 1 : 0; }
    }
    this.uniforms.uFowOut.value = this.reveal ? 1 : 0;
    if (this._settled && !snap) return;
    // land lights up quickly when it comes into sight and dims slowly when it is lost
    const up = snap ? 1 : 1 - Math.exp(-dt * 5.5), down = snap ? 1 : 1 - Math.exp(-dt * 1.6), { now, goal, bytes } = this;
    let still = true;
    for (let k = 0; k < now.length; k++) {
      const d = goal[k] - now[k]; if (d === 0) continue;
      if (Math.abs(d) < 0.003) now[k] = goal[k]; else { now[k] += d * (d > 0 ? up : down); still = false; }
      bytes[k] = now[k] * 255 + 0.5;
    }
    this._settled = still;
    this.texture.needsUpdate = true;
  }

  dispose() { this.texture.dispose(); }
}

/**
 * Rewrites a three.js shader so that it obeys the fog of war and the basin's haze. Options:
 *   uniforms   more uniforms, shared by reference
 *   bake       a Bake: also take the ground's baked sun and shade at that spot
 *   vertexHead, vertex     GLSL: declarations; code after `transformed` and `objectNormal` are known and may still be changed
 *   head, light, glow      GLSL: declarations; code before lighting (edit diffuseColor, normal); code after it (edit outgoingLight).
 *                          Both may read vWorld and upN, the surface normal in world space.
 */
function dress(shader, fog, { uniforms = {}, bake = null, vertexHead = '', vertex = '', head = '', light = '', glow = '' } = {}) {
  const lit = shader.fragmentShader.includes('#include <normal_fragment_begin>');      // unlit materials have no surface normal
  Object.assign(shader.uniforms, fog.uniforms, skyUniforms, uniforms, bake ? { tSurf: bake.inner.surf, uRect: bake.inner.rect } : {});
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vWorld; varying float vRise;\n${vertexHead}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
    .replace('#include <fog_vertex>', `#include <fog_vertex>
      vec4 wp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp = instanceMatrix * wp;
        vRise = wp.y - instanceMatrix[3].y;
      #else
        vRise = wp.y;
      #endif
      vWorld = (modelMatrix * wp).xyz;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vWorld; varying float vRise;\n${FOW}\n${SKY}\n${bake ? 'uniform sampler2D tSurf; uniform vec4 uRect;' : ''}\n${head}`)
    .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\nvec3 upN = inverseTransformDirection(normal, viewMatrix);\n${light}`)
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
      // tall things stand out of the ground's shade: look up the spot on the ground whose sunbeam passes through this point
      ${bake ? `vec4 ground = texture2D(tSurf, (vWorld.xz - uRect.xy) / uRect.zw); ground.b = texture2D(tSurf, (vWorld.xz - uSunDir.xz / uSunDir.y * max(0.0, vRise) - uRect.xy) / uRect.zw).b;
      reflectedLight.directDiffuse *= ground.b; reflectedLight.indirectDiffuse *= mix(0.55, 1.0, ground.a);` : ''}`)
    .replace('#include <opaque_fragment>', `${glow}
      float vis = fowAt(vWorld.xz).r;
      float hill = ${lit ? '0.5 + 0.5 * dot(upN, uSunDir)' : '0.75'};
      outgoingLight = fowMix(outgoingLight, mix(vec3(0.0125, 0.0190, 0.0225), vec3(0.0300, 0.0420, 0.0470), hill * hill), vis);
      #include <opaque_fragment>`)
    .replace('#include <fog_fragment>', `vec3 toEye = vWorld - cameraPosition; float eyeDist = length(toEye);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeTint(toEye / eyeDist), hazeAmount(eyeDist));`);
}

/** Make any built-in lit three.js material obey the fog of war and the haze. Options as for dress(). Returns the material. */
export function patchFog(material, fog, options = {}) {
  material.onBeforeCompile = shader => dress(shader, fog, options);
  const key = `world-fog-${options.key || JSON.stringify([!!options.bake, options.vertexHead, options.vertex, options.head, options.light, options.glow])}`;
  material.customProgramCacheKey = () => key;
  return material;
}

/** three's own Lambert shader as raw material: sun, sky light and shadows, without the reflection lookups we have no use for. */
export function lambertSource() {
  const base = THREE.ShaderLib.lambert;
  return { uniforms: THREE.UniformsUtils.clone(base.uniforms), vertexShader: base.vertexShader, fragmentShader: base.fragmentShader };
}

/** A matte material for scenery: vertex colours, sun and shadow, baked shade, fog of war, haze. */
export function sceneryMaterial(fog, options = {}, settings = {}) {
  const shader = lambertSource(); dress(shader, fog, options);
  return new THREE.ShaderMaterial({ ...shader, lights: true, fog: false, vertexColors: true, ...settings });
}
