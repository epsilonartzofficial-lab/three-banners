// The spots worth having, as one sees them on the ground: a mast with a lamp for the lookout, a workshop with a crane for the repair
// yard, and around each a ring in the colour of whoever holds it. While somebody is taking it his colour runs round the ring.
// What they do: sim/spots.js.
import * as THREE from 'three';
import { FACTIONS } from '../data/factions.js';
import { TAKE } from '../sim/spots.js';
import { sceneryMaterial } from './world-fog.js';
import { FOW, SKY } from './world-glsl.js';
import { skyUniforms } from './sky.js';
import { lookout, workshop } from './world-shapes.js';

const NOBODY = '#aab6b0';
const VERT = /* glsl */`
attribute vec4 spot; attribute vec3 tint, next; attribute float part;       // spot: centre, half width of the ring
varying vec2 vAt; varying vec3 vWorld; varying float vR; varying vec3 vTint, vNext; varying float vPart;
uniform sampler2D uHeight; uniform float uCell;
void main() {
  vAt = position.xz * (spot.w + 1.5); vR = spot.w; vTint = tint; vNext = next; vPart = part;
  vec2 p = spot.xz + vAt; vWorld = vec3(p.x, texture2D(uHeight, (p / uCell + 0.5) / vec2(textureSize(uHeight, 0))).r + 0.14, p.y); vec3 toEye = cameraPosition - vWorld;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld + toEye * min(0.012, 0.004 * length(toEye) / 300.0), 1.0);
}`;
const FRAG = /* glsl */`
#include <common>
varying vec2 vAt; varying vec3 vWorld; varying float vR; varying vec3 vTint, vNext; varying float vPart;
${FOW}${SKY}
void main() {
  float r = length(vAt), eyeDist = distance(cameraPosition, vWorld), px = max(fwidth(r), 1e-4), wide = max(0.45, px * 1.1), off = abs(r - vR);
  float line = 1.0 - smoothstep(wide * 0.5, wide * 0.5 + px, off), turn = fract(atan(vAt.x, -vAt.y) / 6.28318 + 1.0), run = step(turn, vPart);
  float glow = smoothstep(vR - 5.0, vR, r) * step(r, vR) * 0.16 + step(r, vR) * 0.035;
  float a = max(line * 0.9, glow + run * step(r, vR) * 0.10); if (a < 0.01) discard;
  vec3 col = mix(vTint, vNext, run); float vis = fowAt(vWorld.xz).r;
  gl_FragColor = vec4(fowMix(col, col * 0.30, vis), a * mix(0.55, 1.0, smoothstep(0.1, 0.6, vis)));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeTint((vWorld - cameraPosition) / eyeDist), hazeAmount(eyeDist));
}`;

export const spotColor = (sim, owner) => (owner < 0 ? NOBODY : FACTIONS[sim.players[owner].faction].color);

export class SpotMarks {
  constructor(parent, sim, fog, bake, worn) {
    this.sim = sim; const list = this.list = sim.map.spots, n = list.length, { map } = sim;
    const quad = new THREE.PlaneGeometry(2, 2, 40, 40).rotateX(-Math.PI / 2), g = this.geometry = new THREE.InstancedBufferGeometry();
    g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.instanceCount = n;
    const of = size => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.at = { tint: of(3), next: of(3), part: of(1) }; for (const k in this.at) g.setAttribute(k, this.at[k]);
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(s => [s.x, map.heightAt(s.x, s.z), s.z, s.r])), 4));
    this.height = new THREE.DataTexture(map.height, map.hn, map.hn, THREE.RedFormat, THREE.FloatType); this.height.needsUpdate = true;
    this.material = new THREE.ShaderMaterial({ name: 'world-spots', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { ...fog.uniforms, ...skyUniforms, uHeight: { value: this.height }, uCell: { value: 2 } } });
    this.mesh = new THREE.Mesh(g, this.material); this.mesh.frustumCulled = false; this.mesh.name = 'spot-rings'; this.mesh.renderOrder = -4; this.mesh.matrixAutoUpdate = false; parent.add(this.mesh);
    // what stands there; its lamps and its cloth wear the colour of the holder
    this.things = list.map(s => {
      const cloth = sceneryMaterial(fog, { bake, vertexHead: 'attribute float glow; varying float vGlow;', vertex: 'vGlow = glow;', head: 'varying float vGlow;', glow: 'outgoingLight += diffuseColor.rgb * vGlow * (0.55 + 0.35 * sin(uTime * 2.2));' }, { name: 'world-spot-cloth' });
      const body = s.kind === 'view' ? lookout() : workshop(), y = Math.min(...[-3, 3].flatMap(a => [-3, 3].map(b => map.heightAt(s.x + a, s.z + b))));
      const both = [new THREE.Mesh(body.steel, worn), new THREE.Mesh(body.cloth, cloth)];
      for (const m of both) { m.name = `spot-${s.kind}`; m.position.set(s.x, y, s.z); m.rotation.y = s.turn || 0; m.castShadow = m.receiveShadow = true; m.updateMatrix(); m.updateMatrixWorld(); m.matrixAutoUpdate = false; parent.add(m); }
      return { both, cloth };
    });
    this.seen = ''; this.update();
  }

  update() {
    const { sim, at } = this, c = new THREE.Color(), now = sim.spots.map(s => `${s.owner},${s.by},${s.hold.toFixed(1)}`).join(' ');
    if (now === this.seen) return; this.seen = now;
    sim.spots.forEach((s, i) => {
      c.set(spotColor(sim, s.owner)).toArray(at.tint.array, i * 3); this.things[i].cloth.uniforms.diffuse.value.copy(c);
      c.set(spotColor(sim, s.by)).toArray(at.next.array, i * 3); at.part.array[i] = s.by < 0 ? 0 : s.hold / TAKE;
    });
    for (const k in at) at[k].needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent(); this.geometry.dispose(); this.material.dispose(); this.height.dispose();
    for (const { both, cloth } of this.things) { for (const m of both) { m.removeFromParent(); m.geometry.dispose(); } cloth.dispose(); }
  }
}
