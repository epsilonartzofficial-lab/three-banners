// Brine: teal, heavy, nearly still. Clear at the edge, dark in the middle, with slow glints from the low sun.
import * as THREE from 'three';
import { FOW, SKY } from './world-glsl.js';
import { skyUniforms } from './sky.js';
import { brineGeometry } from './world-ground.js';

const FRAG = /* glsl */`
#include <common>
varying vec3 vWorld; varying float vDepth;
uniform sampler2D tRipple, tSurf; uniform vec4 uRect;
${FOW}${SKY}
void main() {
  vec2 p = vWorld.xz; vec3 toEye = cameraPosition - vWorld; float eyeDist = length(toEye); vec3 V = toEye / eyeDist;
  vec4 a = texture2D(tRipple, p / 21.0 + uTime * vec2(0.0065, 0.0040)), b = texture2D(tRipple, vec2(p.y, -p.x) / 12.0 + uTime * vec2(-0.0080, 0.0050)), c = texture2D(tRipple, p / 71.0 - uTime * vec2(0.0018, 0.0026));
  vec2 lean = (a.gb - 0.5) * 0.30 + (b.gb - 0.5) * 0.22 + (c.gb - 0.5) * 0.30;
  vec3 N = normalize(vec3(lean.x, 1.0, lean.y));
  float depth = max(0.0, vDepth), sun = texture2D(tSurf, (p - uRect.xy) / uRect.zw).b;
  // what the water lets through: pale jade over the shelf, deep teal below
  float thick = 1.0 - exp(-depth * 0.55), swirl = c.r * 0.6 + a.r * 0.4;
  vec3 body = mix(vec3(0.175, 0.335, 0.285), vec3(0.030, 0.135, 0.140), smoothstep(0.05, 0.62, thick + (swirl - 0.5) * 0.28)); body = mix(body, vec3(0.007, 0.048, 0.062), smoothstep(0.50, 0.98, thick + (swirl - 0.5) * 0.18));
  // light bent by the surface dances on the shallow bed
  float web = pow(clamp(1.0 - abs(a.r - b.r) * 3.2, 0.0, 1.0), 6.0); body += vec3(0.10, 0.13, 0.095) * web * (1.0 - smoothstep(0.1, 0.8, thick)) * sun;
  body *= (0.50 + 0.62 * sun) * (0.88 + 0.24 * a.r);
  float facing = max(dot(N, V), 0.0), mirror = 0.035 + 0.965 * pow(1.0 - facing, 4.0);
  vec3 R = reflect(-V, N); R.y = abs(R.y);
  vec3 sky = mix(mix(vec3(0.40, 0.44, 0.46), vec3(0.95, 0.60, 0.34), pow(max(0.0, dot(normalize(R.xz + 1e-4), normalize(uSunDir.xz))), 3.0) * 0.8), vec3(0.090, 0.165, 0.235), smoothstep(0.05, 0.75, R.y));
  vec3 col = mix(body, sky, clamp(mirror * 1.15 + 0.10, 0.0, 1.0));
  // glints: broad sheen plus sparse hard flashes
  float s = max(dot(N, normalize(uSunDir + V)), 0.0);
  col += vec3(1.0, 0.72, 0.42) * sun * (pow(s, 90.0) * 0.55 + smoothstep(0.55, 0.9, a.r * b.r * 2.2) * pow(s, 24.0) * 0.60);
  // small facets throw sparks towards the eye from every side, more where the ripples cross
  vec2 chop = (texture2D(tRipple, p / 5.3 + uTime * vec2(0.021, -0.013)).gb + texture2D(tRipple, p.yx / 7.9 - uTime * vec2(0.017, 0.011)).gb - 1.0) * 1.5;
  float spark = max(dot(normalize(vec3(chop.x, 1.0, chop.y)), normalize(uSunDir + V + vec3(0.0, 1.3, 0.0))), 0.0), nearby = 1.0 - smoothstep(110.0, 300.0, eyeDist);
  col += vec3(1.0, 0.80, 0.55) * sun * nearby * pow(spark, 260.0) * smoothstep(0.45, 0.62, c.r * 0.5 + b.r * 0.5) * 1.1;
  // scum and salt rafts that gather at the shore
  float lap = depth + (a.r - 0.5) * 0.25 + sin(uTime * 0.5 + p.x * 0.12 + p.y * 0.09) * 0.03, raft = smoothstep(0.50, 0.10, lap) * smoothstep(0.38, 0.62, b.a + (c.r - 0.5) * 0.5);
  col = mix(col, vec3(0.62, 0.60, 0.53) * (0.45 + 0.65 * sun), raft * 0.75);
  float alpha = max(clamp(smoothstep(0.0, 0.45, depth) * (0.46 + 0.52 * smoothstep(0.0, 0.75, thick)), 0.0, 1.0), raft * 0.8 * smoothstep(0.0, 0.08, depth));
  float vis = fowAt(p).r, known = smoothstep(0.10, 0.44, vis);
  col = fowMix(col, vec3(0.0080, 0.0225, 0.0285), vis);
  alpha = mix(smoothstep(0.0, 0.3, depth) * 0.95, alpha, known);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeTint(-V), hazeAmount(eyeDist));
}`;

export class Brine {
  constructor(scene, map, fog, bake) {
    const g = brineGeometry(map);
    this.material = new THREE.ShaderMaterial({
      name: 'world-brine', transparent: true, depthWrite: false, toneMapped: true,
      uniforms: { ...fog.uniforms, ...skyUniforms, tRipple: bake.detail.ripple, tSurf: bake.inner.surf, uRect: bake.inner.rect },
      vertexShader: 'attribute float depth; varying vec3 vWorld; varying float vDepth; void main() { vWorld = position; vDepth = depth; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: FRAG,
    });
    this.mesh = new THREE.Mesh(g, this.material); this.mesh.name = 'brine'; this.mesh.renderOrder = -10; this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = !!g.index?.count;
    scene.add(this.mesh);
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.material.dispose(); }
}
