// The ground of Saltglass Basin: chunked mesh, the land beyond the map, and the material that dresses both.
import * as THREE from 'three';
import { FOW, SKY, STRATA } from './world-glsl.js';
import { skyUniforms } from './sky.js';
import { lambertSource } from './world-fog.js';
import { buildFineGrid, chunkGeometry, chunkIndex, apronIndex, outerGeometries, CHUNK } from './world-ground.js';

const HEAD = /* glsl */`
varying vec3 vWorld; varying vec3 vUpN;
uniform sampler2D tAlbedo, tSurf, tGround, tSalt, tRock;
uniform vec4 uRect;
uniform vec4 uGlass;      // where the glass stands (x, z), its reach, how strongly it glows
#ifdef BEYOND
  uniform sampler2D tAlbedo2, tSurf2; uniform vec4 uRect2; uniform float uFowOut, uHalf;      // uHalf: half the width of the map
#endif
${FOW}${SKY}${STRATA}
const mat2 SPIN = mat2(0.788, 0.616, -0.616, 0.788);
vec4 groundTone; float sunHere, rockAmount, saltAmount; vec3 groundN;
`;

// Runs in place of three's normal set-up: works out colour and slope for this pixel, then hands both to the stock lighting.
const DRESS = /* glsl */`
vec2 p = vWorld.xz; vec3 N = normalize(vUpN); vec3 toEye = cameraPosition - vWorld; float eyeDist = length(toEye); vec3 V = toEye / eyeDist;
vec4 alb = texture2D(tAlbedo, (p - uRect.xy) / uRect.zw), surf = texture2D(tSurf, (p - uRect.xy) / uRect.zw);
#ifdef BEYOND
  // near the border keep the map's own bake, so the join cannot be seen
  vec2 over = abs(p - uHalf) - uHalf; float outside = length(max(over, 0.0));
  vec2 uvIn = clamp((p - uRect2.xy) / uRect2.zw, 0.001, 0.999); float join = smoothstep(6.0, 30.0, outside);
  alb = mix(texture2D(tAlbedo2, uvIn), alb, join); surf = mix(texture2D(tSurf2, uvIn), surf, join);
#endif
vec3 base = alb.rgb * alb.rgb; float salt = alb.a;
vec4 g1 = texture2D(tGround, p / 13.0), s1 = texture2D(tSalt, p / 9.0);
#ifdef FINE_DETAIL
  vec4 g2 = texture2D(tGround, SPIN * p / 37.0 + 0.37);
#else
  vec4 g2 = vec4(0.5, 0.5, 0.5, g1.a);          // plain ground: one layer, laid flat
#endif
// texture speaks up close and falls quiet further out, so the ground never competes with the units standing on it
float closeUp = 1.0 - smoothstep(35.0, 170.0, eyeDist), grain = g1.r * g2.r * 4.0;
#ifndef FINE_DETAIL
  grain = mix(1.0, grain, 0.45); g1.gb = vec2(0.5);
#endif
base *= mix(mix(1.0, grain, 0.42 + 0.43 * closeUp), mix(1.0, 0.30 + 1.40 * s1.r, 0.6 + 0.4 * closeUp), salt);
vec2 dn = (surf.rg * 2.0 - 1.0) * (0.85 + 0.30 * closeUp) + mix((g1.gb - 0.5) * 1.05 + (g2.gb - 0.5) * SPIN * 0.8, (s1.gb - 0.5) * 1.1, salt) * (0.45 + 0.55 * closeUp);
#ifdef FINE_DETAIL
  // from close by: grit, and loose stones that lie on it, one at most in a square
  float byFoot = 1.0 - smoothstep(28.0, 62.0, eyeDist);
  if (byFoot > 0.0) {
    vec4 g3 = texture2D(tGround, SPIN * p / 3.3); float soil = byFoot * (1.0 - salt * 0.7);
    base *= mix(1.0, 0.70 + 0.60 * g3.r, soil * 0.8); dn += (g3.gb - 0.5) * 0.7 * soil;
    vec2 q = SPIN * p * 0.62, cell = floor(q), h = fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5453);
    float size = 0.08 + 0.22 * h.x * h.x * h.x; vec2 off = fract(q) - mix(vec2(size + 0.08), vec2(0.92 - size), h.yx); off.y *= 1.0 + 0.5 * h.y;
    float there = step(0.62, fract(h.x * 7.31 + h.y * 3.17)) * soil, r = (length(off) + (g3.a - 0.5) * 0.10 * size / 0.2) / size, stone = (1.0 - smoothstep(0.82, 1.0, r)) * there;
    vec2 away = SPIN * -normalize(uSunDir.xz + 1e-4); float dark = (1.0 - smoothstep(0.55, 1.25, length(off - away * size * 0.55) / size)) * there;
    base *= 1.0 - 0.5 * dark * (1.0 - stone); base = mix(base, (base * 0.3 + vec3(0.150, 0.128, 0.104)) * (0.7 + 0.6 * h.y), stone * 0.9);
    dn = mix(dn, (off * SPIN) / size * 1.1, stone);
  }
#endif

// cliffs: read the beds from the side, on whichever plane faces the wall
float steep = 1.0 - N.y, rock = smoothstep(0.27, 0.43, steep + (g2.a - 0.5) * 0.16);
if (rock > 0.002) {
  vec2 w = pow(abs(N.xz), vec2(3.0)); w /= w.x + w.y + 1e-4;
  #ifdef FINE_DETAIL
    vec4 ra = texture2D(tRock, vWorld.zy / vec2(19.0, 15.0)), rb = texture2D(tRock, vWorld.xy / vec2(19.0, 15.0)), rk = ra * w.x + rb * w.y;
  #else
    vec4 rk = texture2D(tRock, (w.x > w.y ? vWorld.zy : vWorld.xy) / vec2(19.0, 15.0)), ra = rk, rb = rk;
  #endif
  float sway = texture2D(tGround, vec2(vWorld.x - vWorld.z, vWorld.y * 0.35) / 90.0).a - 0.5;
  vec3 stone = strataColor(vWorld.y + (rk.a - 0.5) * 1.3, sway * 1.3) * (0.22 + 1.70 * rk.r) * (0.80 + 0.40 * surf.a);
  base = mix(base, stone, rock); salt *= 1.0 - rock;
  vec3 side = vec3((rb.g - 0.5) * w.y, (rk.b - 0.5) * 0.9, (ra.g - 0.5) * w.x) * 2.1;
  dn *= 1.0 - rock * 0.75;
  N = normalize(N + side * rock);
}
N = normalize(N + vec3(dn.x, 0.0, dn.y) * (0.35 + 0.65 * N.y));

// thin cloud shadows drifting west
float cloud = smoothstep(0.44, 0.66, texture2D(tGround, p / 470.0 + uTime * vec2(0.00055, 0.00020)).a);
sunHere = surf.b * (1.0 - cloud * 0.20);
rockAmount = rock; saltAmount = salt; groundN = N;
diffuseColor.rgb = base;
vec3 normal = normalize((viewMatrix * vec4(N, 0.0)).xyz);
vec3 nonPerturbedNormal = normal;
`;

const SHADE = /* glsl */`
reflectedLight.directDiffuse *= sunHere; reflectedLight.indirectDiffuse *= mix(0.42, 1.0, surf.a);
#include <aomap_fragment>
`;

const FINISH = /* glsl */`
vec3 halfway = normalize(uSunDir + V); float sheen = max(dot(groundN, halfway), 0.0), lit = sunHere * max(0.0, dot(groundN, uSunDir));
// salt has a soft gloss, and close up single crystals flash
outgoingLight += vec3(1.0, 0.86, 0.68) * saltAmount * lit * (0.10 * pow(sheen, 14.0));
#ifdef FINE_DETAIL
  float near = 1.0 - smoothstep(30.0, 95.0, eyeDist);
  if (near > 0.0 && saltAmount > 0.2) {
    vec2 facet = texture2D(tSalt, p * 0.57).gb - 0.5; float flash = max(0.0, dot(normalize(vec3(facet.x * 5.0, 1.0, facet.y * 5.0)), halfway));
    outgoingLight += vec3(1.0, 0.92, 0.80) * saltAmount * lit * near * pow(flash, 220.0) * 0.9;
  }
#endif
// warm light grazing the edges of the basalt
if (rockAmount > 0.01) { float grazing = pow(1.0 - max(dot(groundN, V), 0.0), 3.0);
  outgoingLight += vec3(1.0, 0.56, 0.27) * rockAmount * grazing * sunHere * (0.25 + 0.75 * max(0.0, dot(groundN, uSunDir))) * 0.30; }
#ifndef BEYOND
  // violet light under the salt around the glass; it escapes through the cracks
  vec2 toGlass = p - uGlass.xy; float gd = dot(toGlass, toGlass) / (uGlass.z * uGlass.z);
  if (gd < 6.0 && uGlass.w > 0.0) { float breath = 0.82 + 0.18 * sin(uTime * 0.9), leak = 1.0 - smoothstep(0.42, 0.58, dot(alb.rgb, vec3(0.333)));
    outgoingLight += vec3(0.300, 0.075, 0.780) * uGlass.w * breath * exp(-gd * 1.5) * (0.030 + 0.85 * clamp(s1.a * 0.55 + leak, 0.0, 1.0) * saltAmount); }
#endif

// land nobody has seen is a survey chart: slate, hill shading, height lines
vec2 known = fowAt(p); float vis = known.r, inland = 1.0;
#ifdef BEYOND
  vis = mix(vis, uFowOut, smoothstep(0.0, 40.0, outside)); inland = 1.0 - smoothstep(0.0, 12.0, outside);
#endif
float level = vWorld.y / 3.0, rate = max(fwidth(level), 1e-4), thin = (1.0 - smoothstep(0.35, 1.35, abs(fract(level - 0.5) - 0.5) / rate)) * (1.0 - smoothstep(0.30, 0.65, rate));
float level5 = vWorld.y / 15.0, rate5 = max(fwidth(level5), 1e-4), thick = (1.0 - smoothstep(0.6, 1.9, abs(fract(level5 - 0.5) - 0.5) / rate5)) * (1.0 - smoothstep(0.30, 0.65, rate5));
if (vis < 0.985) {
  float hill = 0.5 + 0.5 * dot(normalize(vUpN), uSunDir);
  vec3 chart = mix(vec3(0.0125, 0.0190, 0.0225), vec3(0.0300, 0.0420, 0.0470), hill * hill) * (0.72 + 0.28 * surf.a);
  chart += vec3(0.034, 0.058, 0.058) * max(thin * 0.62, thick);
  // radar lifts the chart out of the dark a little and draws where its reach ends
  chart *= 1.0 + 0.45 * known.g * inland; chart += vec3(0.010, 0.026, 0.024) * inland * (1.0 - smoothstep(0.0, 0.34, abs(known.g - 0.5)));
  outgoingLight = fowMix(outgoingLight, chart, vis);
}
#include <opaque_fragment>
`;

const HAZE = /* glsl */`
float haze = hazeAmount(eyeDist);
#ifdef BEYOND
  // from above, the land outside the map sinks into dark air so the basin stays the subject
  haze = max(haze, uHaze.z * (0.50 * smoothstep(2.0, 34.0, outside) + 0.44 * smoothstep(20.0, 170.0, outside)));
#endif
gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeTint(-V), haze);
`;

function groundMaterial(fog, uniforms, beyond, fine) {
  const s = lambertSource(), defines = {}; if (beyond) defines.BEYOND = ''; if (fine) defines.FINE_DETAIL = '';
  Object.assign(s.uniforms, fog.uniforms, skyUniforms, uniforms);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld; varying vec3 vUpN;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = transformed; vUpN = normal;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}`)
    .replace('#include <normal_fragment_begin>', DRESS).replace('#include <aomap_fragment>', SHADE)
    .replace('#include <opaque_fragment>', FINISH).replace('#include <fog_fragment>', HAZE);
  return new THREE.ShaderMaterial({ ...s, name: beyond ? 'world-beyond' : 'world-ground', defines, lights: true, fog: false });
}

/**
 * The ground throws shadows on units, but its own shade is already baked. The copy that goes into the shadow map is sunk a
 * little, so the ground never shades itself in stripes.
 */
function sunkenDepth() {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y -= 0.9;'); };
  m.customProgramCacheKey = () => 'world-sunken-depth';
  return m;
}

export class Terrain {
  constructor(scene, map, fog, bake, { fine = true } = {}) {
    this.group = new THREE.Group(); this.group.name = 'terrain'; scene.add(this.group);
    const { ground, salt, rock } = bake.detail, { inner, outer } = bake, c = map.zones.centre;
    this.glass = { value: new THREE.Vector4(c.x, c.z, 15, 0.8) };
    const shared = { tGround: ground, tSalt: salt, tRock: rock, uGlass: this.glass };
    this.material = groundMaterial(fog, { ...shared, tAlbedo: inner.albedo, tSurf: inner.surf, uRect: inner.rect }, false, fine);
    this.beyond = groundMaterial(fog, { ...shared, tAlbedo: outer.albedo, tSurf: outer.surf, uRect: outer.rect, tAlbedo2: inner.albedo, tSurf2: inner.surf, uRect2: inner.rect, uHalf: { value: map.size / 2 } }, true, fine);
    this.depth = sunkenDepth();

    const grid = buildFineGrid(map), CHUNKS = map.size / CHUNK;
    this.levels = [1, 2, 4].map(step => [chunkIndex(step), apronIndex(map, step)]); this.level = -1; this.fine = fine;
    this.chunks = [];
    for (let j = 0; j < CHUNKS; j++) for (let i = 0; i < CHUNKS; i++) {
      const g = chunkGeometry(grid, i, j); g.setIndex(this.levels[0][0]); g.computeBoundingSphere(); g.computeBoundingBox();
      const m = new THREE.Mesh(g, this.material);
      m.castShadow = m.receiveShadow = true; m.customDepthMaterial = this.depth; m.matrixAutoUpdate = false; m.name = `ground-${i}-${j}`;
      this.group.add(m); this.chunks.push(m);
    }
    this.aprons = outerGeometries(map, grid).map((g, i) => { g.setIndex(this.levels[0][1]); const m = new THREE.Mesh(g, this.beyond); m.matrixAutoUpdate = false; m.name = `beyond-${i}`; this.group.add(m); return m; });
  }

  /** Fewer triangles when far away or on plain ground. The whole ground changes together, so there are never cracks. */
  update(dist) {
    const was = this.level, end = this.fine ? 430 : 270, level = dist > (was === 2 ? end * 0.93 : end) ? 2 : !this.fine || dist > (was === 1 ? 205 : 225) ? 1 : 0;
    if (level === was) return;
    this.level = level;
    for (const m of this.chunks) m.geometry.setIndex(this.levels[level][0]);
    for (const m of this.aprons) m.geometry.setIndex(this.levels[level][1]);
  }

  setFine(fine) {
    if (fine === this.fine) return;
    this.fine = fine; this.level = -1;
    for (const m of [this.material, this.beyond]) { if (fine) m.defines.FINE_DETAIL = ''; else delete m.defines.FINE_DETAIL; m.needsUpdate = true; }
  }

  dispose() {
    this.group.removeFromParent();
    for (const m of [...this.chunks, ...this.aprons]) m.geometry.dispose();
    this.material.dispose(); this.beyond.dispose(); this.depth.dispose();
  }
}
