// Paints the basin once at start-up, on the GPU, so the running shader only has to read a few textures.
//   light   sun and shade marched through the height field, ambient occlusion, edge wear, nearness to cliffs
//   albedo  ground colour for the whole region (square root encoded); alpha = how much salt
//   surf    rg: small-scale slope, b: sun reaching the spot 0..1, a: ambient occlusion
//   detail  four tiling textures for the close view (ground, salt, rock, ripple). Mipmaps average them to plain grey, so detail melts away with distance
//           and never shimmers.
import * as THREE from 'three';
import { NOISE, STRATA, VERT_QUAD } from './world-glsl.js';
import { SUN_DIR } from './sky.js';
import { outerOf, outerHeight, outerHeights, trackMask } from './world-ground.js';

const FIELD = /* glsl */`
precision highp float; precision highp sampler2D;
in vec2 vUv;
uniform sampler2D tHeight; uniform vec4 uGrid;     // uGrid: first sample x and z (they are equal), cell size, samples per side
uniform vec4 uRegion;                              // world corner and size of the picture being painted
float H(vec2 p) { return textureLod(tHeight, ((p - uGrid.x) / uGrid.y + 0.5) / uGrid.z, 0.0).r; }
vec3 slopeAt(vec2 p, float e) { return normalize(vec3(H(p - vec2(e, 0)) - H(p + vec2(e, 0)), 2.0 * e, H(p - vec2(0, e)) - H(p + vec2(0, e)))); }
`;

const LIGHT = /* glsl */`${FIELD}
uniform vec3 uSun; uniform float uStep;
out vec4 o;
void main() {
  vec2 p = uRegion.xy + vUv * uRegion.zw; float h = H(p);
  // sun: walk towards it and keep the narrowest gap; the gap needed grows with distance, which makes far shadows soft
  vec2 dir = normalize(uSun.xz); float rise = uSun.y / length(uSun.xz), t = 1.0 * uStep, sun = 1.0;
  for (int i = 0; i < 72; i++) {
    float y = h + 0.45 * uStep + t * rise; if (y > 72.0) break;
    sun = min(sun, 0.5 + 0.5 * (y - H(p + dir * t)) / (0.12 + t * 0.045));
    if (sun <= 0.0) break;
    t += uStep * (0.7 + t * 0.012);
  }
  sun = smoothstep(0.0, 1.0, clamp(sun, 0.0, 1.0));
  // sky: how much of it the land around hides
  float shut = 0.0, near = 0.0, mean = 0.0;
  for (int a = 0; a < 12; a++) {
    float r = float(a) * 0.5236 + 0.2; vec2 d = vec2(cos(r), sin(r)); float top = 0.0;
    for (int i = 1; i <= 7; i++) {
      float s = uStep * (float(i * i) * 0.62 + 0.8), up = H(p + d * s) - h;
      top = max(top, up / sqrt(up * up + s * s));
      if (i < 6) near = max(near, smoothstep(2.5, 9.0, up) * (1.0 - s / (uStep * 17.0)));
    }
    shut += top * top; mean += H(p + d * 3.2 * uStep);
  }
  float ao = 1.0 - shut / 12.0;
  o = vec4(sun, ao * ao, clamp(0.5 + (h - mean / 12.0) * 0.16, 0.0, 1.0), near);
}`;

// Smooth noise fields, kept in their own pass: the paint pass reads them back, which makes both quick to compile.
const FIELDS = /* glsl */`
precision highp float; in vec2 vUv; uniform vec4 uRegion;
${NOISE}
layout(location = 0) out vec4 a; layout(location = 1) out vec4 b;
void main() {
  vec2 p = uRegion.xy + vUv * uRegion.zw;
  a = vec4(fbm(p / 88.0 + 4.0), fbm(p / 23.0), fbm(p / 6.1 + 9.0), 0.0);
  b = vec4(fbm(p / 13.0 + 31.0), fbm(p / 31.0 + vec2(a.z * 0.42)), vnoise(p / 6.3) * 0.7 + a.z * 0.3, vnoise(p / 6.3 + 40.0) * 0.7 - a.z * 0.3);
  a = a * 0.5 + 0.5; b = b * 0.5 + 0.5;      // kept in 0..1 so that plain byte targets would do as well
}`;

// Written for one ground: its width, and how many trodden places, lakes and parts of the pan it has.
const paintPass = (size, worn, lakes, pans) => /* glsl */`${FIELD}
${NOISE}${STRATA}
layout(location = 0) out vec4 oAlbedo;
layout(location = 1) out vec2 oMicro;
uniform sampler2D tLight, tTrack, tFieldA, tFieldB; uniform vec4 uShelf[${worn}]; uniform vec4 uLake[${lakes}]; uniform ${lakes > 3 ? `float uLakeTurn[${lakes}]` : 'vec3 uLakeTurn'}; uniform vec3 uPan;${pans > 1 ? ` uniform vec3 uPans[${pans - 1}];` : ''} uniform float uWater;
vec3 hex(float r, float g, float b) { return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }
// how salty the ground is at p before it breaks into plates; second value: closeness to a lake
vec2 saltAt(vec2 p, float h) {
  vec4 f = textureLod(tFieldA, (p - uRegion.xy) / uRegion.zw, 0.0) * 2.0 - 1.0; float n = f.g + f.r * 0.8, reach = length(p - uPan.xy);${pans > 1 ? `
  for (int i = 0; i < ${pans - 1}; i++) reach = min(reach, length(p - uPans[i].xy) + uPan.z - uPans[i].z);` : ''}
  float pan = 1.0 - smoothstep(uPan.z - 13.0, uPan.z + 12.0, reach + n * 26.0 + f.b * 7.0), shore = 0.0;
  // thin crusts that the wind has carried a little further out
  pan = max(pan, 0.62 * smoothstep(0.10, 0.34, f.g + f.b * 0.25) * (1.0 - smoothstep(uPan.z + 10.0, uPan.z + 46.0, reach)));
  for (int i = 0; i < ${lakes}; i++) {
    vec2 d = p - uLake[i].xy; float c = cos(uLakeTurn[i]), s = sin(uLakeTurn[i]);
    float e = length(vec2(d.x * c + d.y * s, -d.x * s + d.y * c) / uLake[i].zw);
    shore = max(shore, 1.0 - smoothstep(1.12, 1.62, e + n * 0.16));
  }
  return vec2(max(pan, shore * (1.0 - smoothstep(uWater + 0.8, uWater + 3.4, h + n * 1.6))), shore);
}
void main() {
  vec2 p = uRegion.xy + vUv * uRegion.zw; float h = H(p); vec3 n = slopeAt(p, 1.6); vec4 light = textureLod(tLight, vUv, 0.0);
  vec4 fa = textureLod(tFieldA, vUv, 0.0) * 2.0 - 1.0, fb = textureLod(tFieldB, vUv, 0.0) * 2.0 - 1.0;
  float steep = 1.0 - n.y, broad = fa.r, mid = fa.g, small = fa.b, tiny = fbm3(p / 1.7);
  float micro = tiny * 0.10 + small * 0.22;

  // ---- lowland: slate silt, moss in the damp hollows, gravel where wind has scoured
  vec3 c = mix(hex(70.0, 82.0, 80.0), hex(102.0, 111.0, 99.0), clamp(0.5 + mid * 1.2 + small * 0.35, 0.0, 1.0));
  float moss = smoothstep(0.05, 0.24, broad * 0.9 + small * 0.60 + mid * 0.40 + tiny * 0.14 - max(0.0, h - 12.0) * 0.05) * (1.0 - smoothstep(0.05, 0.22, steep));
  c = mix(c, mix(hex(68.0, 82.0, 57.0), hex(108.0, 114.0, 78.0), clamp(0.5 + tiny * 0.6 + small * 0.6, 0.0, 1.0)), moss * 0.70);
  float scour = smoothstep(0.12, 0.30, fb.r + small * 0.40 - broad * 0.35 + tiny * 0.12);
  c = mix(c, hex(128.0, 123.0, 108.0), scour * 0.55 * (1.0 - moss * 0.6));
  // dry rills: thin pale threads that run down the slope of the land
  float rill = 1.0 - smoothstep(0.0, 0.05, abs(fb.g));
  c = mix(c, hex(148.0, 140.0, 120.0), rill * 0.40 * (1.0 - moss * 0.5)); micro -= rill * 0.22;

  // ---- shelves: paler, trodden flat
  float shelf = 0.0;
  for (int i = 0; i < ${worn}; i++) shelf = max(shelf, (1.0 - smoothstep(uShelf[i].z - 7.0, uShelf[i].z + 2.0, length(p - uShelf[i].xy) + mid * 7.0)) * uShelf[i].w);
  float paths = 1.0 - smoothstep(0.0, 0.07, abs(fb.r * 0.8 + mid * 0.35));     // foot and wheel paths wander over it
  vec3 worn = mix(hex(108.0, 106.0, 95.0), hex(150.0, 142.0, 121.0), clamp(0.5 + mid * 1.1 + small * 0.6, 0.0, 1.0)); worn = mix(worn, hex(168.0, 157.0, 132.0), paths * 0.55);
  c = mix(c, worn, shelf * clamp(0.74 + broad * 0.8 + mid * 0.5 - moss * 0.25, 0.30, 0.92)); micro -= paths * shelf * 0.10;
  vec4 clay = cells(p / 3.1 + fb.ba * 0.35, vec2(0.0), 1.0); float dry = (1.0 - smoothstep(0.02, 0.13, clay.x)) * smoothstep(-0.05, 0.25, mid + small * 0.5) * shelf;   // sun-cracked clay
  c *= 1.0 - dry * 0.38; c *= 1.0 + shelf * (hash21(clay.yz) - 0.5) * 0.16; micro -= dry * 0.12; micro = mix(micro, micro * 0.65, shelf);

  // ---- tracks: two pale ruts with a darker crown
  float track = textureLod(tTrack, clamp(p / ${size.toFixed(1)}, 0.0, 1.0), 0.0).r; vec2 off = abs(p - ${(size / 2).toFixed(1)}); track *= step(max(off.x, off.y), ${(size / 2).toFixed(1)});
  float away = (1.0 - track) * 8.0 + small * 1.1, dust = 1.0 - smoothstep(1.2, 6.0, away + mid * 2.0), rut = 1.0 - smoothstep(0.25, 0.75, abs(away - 1.5));
  c = mix(c, hex(153.0, 143.0, 120.0), dust * 0.58); c *= 1.0 - rut * dust * 0.20; micro -= rut * dust * 0.16;

  // ---- scree under the cliffs
  float scree = smoothstep(0.10, 0.55, light.a + small * 0.30 + tiny * 0.10) * (1.0 - smoothstep(0.32, 0.5, steep));
  vec4 rub = cells(p / 1.5, vec2(0.0), 1.0); float stone = smoothstep(0.03, 0.22, rub.x);
  c = mix(c, mix(hex(48.0, 48.0, 49.0), hex(104.0, 97.0, 88.0), hash21(rub.yz)) * (0.45 + 0.55 * stone), scree * 0.85); micro += scree * stone * (0.15 + 0.35 * hash21(rub.yz + 3.0));

  // ---- salt: polygon plates with curled rims; at the edge whole plates go missing
  vec2 raw = saltAt(p, h), warp = fb.ba;
  vec4 plate = cells(p / 5.4 + warp * 0.22, vec2(0.0), 0.92); float rim = plate.x * 5.4, id = hash21(plate.yz);
  float whole = smoothstep(0.40, 0.66, saltAt((plate.yz + 0.5) * 5.4, h).x + (id - 0.5) * 0.62), salt = clamp(mix(whole, raw.x * raw.x, 0.40) * smoothstep(0.04, 0.45, raw.x + small * 0.2), 0.0, 1.0);
  salt *= 1.0 - smoothstep(0.10, 0.30, steep);
  float crack = 1.0 - smoothstep(0.05, 0.30, rim), curl = smoothstep(0.12, 0.42, rim) * (1.0 - smoothstep(0.42, 1.30, rim));
  vec3 crust = mix(hex(170.0, 165.0, 151.0), hex(206.0, 201.0, 187.0), clamp(0.45 + (id - 0.5) * 0.8 + small * 0.45, 0.0, 1.0));
  crust = mix(crust, hex(146.0, 131.0, 113.0), smoothstep(0.02, 0.42, mid + broad * 0.6) * 0.55);     // iron and dust stains
  crust += curl * 0.10; crust *= 1.0 - crack * 0.58;
  crust = mix(crust, crust * 0.86, track * dust);
  c = mix(c, crust, salt); micro = mix(micro, tiny * 0.05 + small * 0.08 + curl * 0.16 - crack * 0.24, salt);

  // ---- old shorelines: the lakes have been sinking for years and leave a white line each time
  float line = h + small * 0.35 + mid * 0.30, rings = smoothstep(0.62, 0.96, sin(line * 5.2)) * raw.y * (1.0 - smoothstep(uWater + 2.0, uWater + 7.5, h)) * (1.0 - smoothstep(0.2, 0.45, steep));
  c = mix(c, hex(180.0, 174.0, 158.0), rings * 0.42 * (0.55 + 0.9 * fb.r + 0.45) * (1.0 - salt)); salt = max(salt, rings * 0.5);
  float crustLine = (1.0 - smoothstep(0.0, 0.55, abs(h - uWater - 0.32 + small * 0.25))) * raw.y;
  c = mix(c, hex(222.0, 217.0, 204.0), crustLine * 0.85); salt = max(salt, crustLine * 0.9); micro += crustLine * 0.10;
  // the bed under the brine: pale silt, darker with depth
  float under = smoothstep(uWater + 0.05, uWater - 0.4, h);
  c = mix(c, mix(hex(150.0, 158.0, 140.0), hex(52.0, 78.0, 74.0), smoothstep(uWater - 0.3, uWater - 4.0, h)) * (0.85 + 0.3 * tiny), under); salt *= 1.0 - under * 0.7;

  // ---- bare rock on steep ground, for the view from above; the running shader adds the beds seen from the side
  float rock = smoothstep(0.24, 0.42, steep + small * 0.06);
  c = mix(c, strataColor(h + small * 1.6, mid) * (0.95 + 0.5 * tiny), rock); salt *= 1.0 - rock;
  // high tops: bare weathered stone
  float crown = smoothstep(19.5, 23.0, h + mid * 2.0) * (1.0 - rock);
  c = mix(c, mix(hex(78.0, 76.0, 72.0), hex(118.0, 109.0, 94.0), clamp(0.5 + small * 0.9 + mid * 0.6, 0.0, 1.0)), crown * 0.82); micro += crown * small * 0.3;
  // worn lips catch the light, creases hold dust
  float bend = light.b - 0.5;
  c *= 1.0 + clamp(bend, 0.0, 0.35) * 2.1 * (1.0 - salt); c *= 1.0 - clamp(-bend, 0.0, 0.3) * 0.8;
  c *= mix(0.80, 1.0, light.g);

  oAlbedo = vec4(sqrt(clamp(c, 0.0, 1.0)), clamp(salt, 0.0, 1.0));
  float q = clamp(micro * 0.4 + 0.5, 0.0, 0.99999) * 255.0; oMicro = vec2(floor(q) / 255.0, fract(q));
}`;

const SURF = /* glsl */`
precision highp float; precision highp sampler2D;
in vec2 vUv; out vec4 o;
uniform sampler2D tMicro, tLight; uniform vec4 uRegion;
float M(ivec2 k) { ivec2 s = textureSize(tMicro, 0); vec2 v = texelFetch(tMicro, clamp(k, ivec2(0), s - 1), 0).rg; return (floor(v.x * 255.0 + 0.5) + v.y) / 255.0 * 2.5; }
void main() {
  ivec2 k = ivec2(gl_FragCoord.xy); float cell = uRegion.z / float(textureSize(tMicro, 0).x);
  float gx = (M(k + ivec2(1, 0)) - M(k - ivec2(1, 0))) * 2.0 + M(k + ivec2(1, 1)) - M(k + ivec2(-1, 1)) + M(k + ivec2(1, -1)) - M(k + ivec2(-1, -1));
  float gz = (M(k + ivec2(0, 1)) - M(k - ivec2(0, 1))) * 2.0 + M(k + ivec2(1, 1)) - M(k + ivec2(1, -1)) + M(k + ivec2(-1, 1)) - M(k + ivec2(-1, -1));
  vec4 light = textureLod(tLight, vUv, 0.0);
  o = vec4(clamp(vec2(-gx, -gz) / (8.0 * cell) * 0.5 + 0.5, 0.0, 1.0), light.r, light.g);
}`;

// Tiling detail. First pass: height packed in rg, brightness in b, a mask in a. The shared SLOPE pass turns height into slope and
// writes the final order: r brightness around 0.5, gb slope, a mask.
const DETAIL = {
  // pebbles of three sizes bedded in grit
  ground: { size: 1024, strength: 0.0125, glsl: /* glsl */`
    float pebble(vec2 u, float n, float share, out float id) {
      vec2 q = u * n + vec2(vnoiseP(u * n * 3.0, vec2(n * 3.0)), vnoiseP(u * n * 3.0 + 9.0, vec2(n * 3.0))) * 0.16;
      vec4 c = cells(q, vec2(n), 0.9); id = hash21(c.yz + 7.0); float r = mix(0.26, 0.60, hash21(c.yz + 3.0));
      return hash21(c.yz) < share ? min(sqrt(max(0.0, 1.0 - pow(c.w / r, 2.0))) * r, c.x * 1.6) : 0.0;
    }
    vec4 make(vec2 u) {
      float i1, i2, a = pebble(u, 23.0, 0.26, i1), b = pebble(u + 0.31, 53.0, 0.46, i2);
      float soil = fbmP(u * 34.0, vec2(34.0)), sand = vnoiseP(u * 256.0, vec2(256.0)), stones = max(a * 1.9, b * 0.95);
      float tone = 0.49 + soil * 0.34 + sand * 0.09 + smoothstep(0.0, 0.10, a) * (i1 - 0.35) * 0.36 + smoothstep(0.0, 0.08, b) * (i2 - 0.35) * 0.30;
      return vec4(stones + soil * 0.30 + sand * 0.035, tone, 0.5 + fbmP(u * 7.0, vec2(7.0)) * 0.95, 0.0);
    }` },
  // small salt plates inside the big ones, with crystals
  salt: { size: 1024, strength: 0.0075, glsl: /* glsl */`
    vec4 make(vec2 u) {
      vec2 w = vec2(fbmP(u * 9.0, vec2(9.0)), fbmP(u * 9.0 + 5.0, vec2(9.0))) * 0.30; vec4 a = cells(u * 7.0 + w, vec2(7.0), 0.95), b = cells(u * 90.0, vec2(90.0), 1.0);
      float open = 0.35 + 0.65 * smoothstep(-0.15, 0.25, w.x * 3.0), crack = (1.0 - smoothstep(0.004, 0.050, a.x)) * open, curl = smoothstep(0.03, 0.09, a.x) * (1.0 - smoothstep(0.09, 0.26, a.x));
      float grit = smoothstep(0.0, 0.35, b.x) * hash21(b.yz), rough = fbmP(u * 24.0, vec2(24.0));
      return vec4(0.4 - crack * 0.55 + curl * 0.22 * open + grit * 0.16 + rough * 0.24, 0.54 + (hash21(a.yz) - 0.5) * 0.10 + rough * 0.22 + (grit - 0.35) * 0.10 - crack * 0.30, crack, 0.0);
    }` },
  // basalt: flat beds of unequal hardness; some stand in columns, some are broken rubble
  rock: { size: 1024, strength: 0.0135, glsl: /* glsl */`
    vec4 make(vec2 u) {
      float bend = fbmP(u * vec2(3.0, 5.0), vec2(3.0, 5.0)) * 0.040 + fbmP(u * vec2(17.0, 9.0), vec2(17.0, 9.0)) * 0.010, y = u.y + bend;
      float k = y * 7.0 + vnoiseP(vec2(y * 7.0, 0.5), vec2(7.0, 1.0)) * 0.7, bed = mod(floor(k), 7.0), f = fract(k), hard = hash21(vec2(bed, 4.0));
      float ledge = smoothstep(0.0, 0.07, f) * (1.0 - smoothstep(0.86, 1.0, f) * 0.8);
      vec4 col = cells(vec2(u.x * 26.0 + bed * 5.0 + bend * 9.0, u.y * 4.0 + bed * 0.7), vec2(26.0, 4.0), 0.72), rub = cells(vec2(u.x * 17.0, u.y * 15.0) + bend * 6.0, vec2(17.0, 15.0), 1.0);
      float columns = step(0.42, hard), wear = 0.45 + 0.55 * smoothstep(-0.2, 0.25, fbmP(u * 6.0, vec2(6.0)));
      float joint = mix(1.0 - smoothstep(0.0, 0.11, rub.x), 1.0 - smoothstep(0.0, 0.15, col.x), columns) * wear, block = mix(hash21(rub.yz), hash21(col.yz), columns), round = mix(smoothstep(0.0, 0.4, rub.x), smoothstep(0.0, 0.42, col.x), columns);
      float grain = fbmP(u * vec2(24.0, 40.0), vec2(24.0, 40.0)), h = ledge * 0.55 + round * 0.42 * wear + block * 0.38 - joint * 0.18 + grain * 0.38;
      return vec4(h * 0.8, 0.40 + ledge * 0.10 + (block - 0.5) * 0.20 + grain * 0.30 - joint * 0.16 + (hard - 0.5) * 0.12, 0.5 + bend * 7.0, 0.0);
    }` },
  ripple: { size: 256, strength: 0.045, glsl: /* glsl */`
    vec4 make(vec2 u) { float h = fbmP(u * vec2(7.0, 9.0), vec2(7.0, 9.0)) + 0.5 * fbmP(u * vec2(23.0, 19.0), vec2(23.0, 19.0)); return vec4(h * 0.6, 0.5 + h * 0.5, 0.5 + fbmP(u * 5.0, vec2(5.0)) * 0.8, 0.0); }` },
};
const detailPass = kind => `precision highp float; in vec2 vUv; out vec4 o;\n${NOISE}\n${DETAIL[kind].glsl}
void main() { vec4 m = make(vUv); float q = clamp((m.x + 1.0) / 3.0, 0.0, 0.99999) * 255.0; o = vec4(floor(q) / 255.0, fract(q), clamp(m.y, 0.0, 1.0), clamp(m.z, 0.0, 1.0)); }`;
const SLOPE = /* glsl */`
precision highp float; precision highp sampler2D; out vec4 o; uniform sampler2D tRaw; uniform float uStrength; uniform int uStep;      // uStep 2: half the size, four dots averaged, just like a mipmap
float R(ivec2 k) { ivec2 s = textureSize(tRaw, 0); vec2 v = texelFetch(tRaw, (k + s) % s, 0).rg; return (floor(v.x * 255.0 + 0.5) + v.y) / 255.0 * 3.0; }
vec4 at(ivec2 k) {
  vec4 m = texelFetch(tRaw, k, 0); float per = float(textureSize(tRaw, 0).x) * 0.5 * uStrength;
  vec2 slope = vec2(R(k - ivec2(1, 0)) - R(k + ivec2(1, 0)), R(k - ivec2(0, 1)) - R(k + ivec2(0, 1))) * per;
  return vec4(m.b, clamp(slope * 0.5 + 0.5, 0.0, 1.0), m.a);
}
void main() {
  ivec2 k = ivec2(gl_FragCoord.xy) * uStep; o = at(k);
  if (uStep > 1) o = (o + at(k + ivec2(1, 0)) + at(k + ivec2(0, 1)) + at(k + ivec2(1, 1))) * 0.25;
}`;

function heightTexture(data, n) {
  const half = new Uint16Array(data.length); for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]);
  const t = new THREE.DataTexture(half, n, n, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}
const target = (size, { mips = false, wrap = THREE.ClampToEdgeWrapping, aniso = 1, count = 1, type = THREE.UnsignedByteType, near = false } = {}) => new THREE.WebGLRenderTarget(size, size, {
  count, type, depthBuffer: false, generateMipmaps: mips, magFilter: near ? THREE.NearestFilter : THREE.LinearFilter, minFilter: near ? THREE.NearestFilter : mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, wrapS: wrap, wrapT: wrap, anisotropy: aniso,
});

/** The map's own bake reaches this far past the border, so the join with the land beyond lies outside the map. */
const MARGIN = 32, innerOf = map => ({ min: -64, cell: 2, n: (map.size + 128) / 2 + 1 });
function innerHeights(map) {
  const { n, cell, min } = innerOf(map), HN = map.hn, a = new Float32Array(n * n), off = -min / cell;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = i - off, v = j - off; a[j * n + i] = u >= 0 && v >= 0 && u < HN && v < HN ? map.height[v * HN + u] : outerHeight(map, min + i * cell, min + j * cell); }
  return a;
}

/**
 * The painted textures, held as uniform objects ({ value }) so that materials share them by reference. If the browser drops
 * the WebGL context, paint() fills the same holders again and every material picks the new pictures up.
 */
export class Bake {
  constructor(renderer, map, { size = 2048, lightSize = 1024, aniso = 8, halfDetail = false } = {}) {
    const box = names => Object.fromEntries(names.map(k => [k, { value: null }])), rect = (min, size2) => ({ value: new THREE.Vector4(min, min, size2, size2) });
    this.inner = { ...box(['albedo', 'surf']), rect: rect(-MARGIN, map.size + MARGIN * 2) };
    this.outer = { ...box(['albedo', 'surf']), rect: rect(outerOf(map).min, outerOf(map).size) };
    this.detail = box(Object.keys(DETAIL));
    const z = map.zones; this.worn = map.worn || [{ ...z.playerBase, w: 1 }, { ...z.varnBase, w: 1 }, { ...z.picket, w: 0.9 }, { ...z.relay, w: 0.75 }];       // ground that has been trodden flat and pale
    this.renderer = renderer; this.map = map; this.size = size; this.lightSize = lightSize; this.aniso = aniso; this.halfDetail = halfDetail; this._made = [];
    this._scene = new THREE.Scene(); this._cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this._quad.frustumCulled = false; this._scene.add(this._quad);
    this.warm();
  }

  /** Hand every program to the driver at once: it compiles them side by side while the CPU builds the meshes. */
  warm() {
    if (this._programs) return;
    const make = fragmentShader => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT_QUAD, fragmentShader, uniforms: {}, depthTest: false, depthWrite: false, toneMapped: false });
    const list = { fields: FIELDS, light: LIGHT, paint: paintPass(this.map.size, this.worn.length, Math.max(3, this.map.lakes.length), this.map.pans.length), surf: SURF, slope: SLOPE };
    for (const k in DETAIL) list[k] = detailPass(k);
    this._programs = {};
    const small = target(4), before = this.renderer.getRenderTarget(); this.renderer.setRenderTarget(small);
    for (const k in list) { this._quad.material = this._programs[k] = make(list[k]); this.renderer.compile(this._scene, this._cam); }
    this.renderer.setRenderTarget(before); small.dispose();
  }

  _run(rt, name, values) {
    const m = this._programs[name]; for (const k in values) (m.uniforms[k] ||= { value: null }).value = values[k];
    m.uniformsNeedUpdate = true; this._quad.material = m; this.renderer.setRenderTarget(rt); this.renderer.render(this._scene, this._cam);
    return rt;
  }

  paint() {
    this.warm();
    const { renderer, map } = this, keep = [], before = renderer.getRenderTarget(), aniso = Math.min(this.aniso, renderer.capabilities.getMaxAnisotropy());
    let temp = []; const drop = () => { for (const t of temp) t.dispose(); temp = []; };                        // at once, so that a phone never holds two regions' worth of scaffolding
    const floats = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
    const track = new THREE.DataTexture(trackMask(map), map.size, map.size, THREE.RedFormat, THREE.UnsignedByteType);
    track.minFilter = track.magFilter = THREE.LinearFilter; track.unpackAlignment = 1; track.needsUpdate = true;
    const [pan, ...pans] = map.pans.map(c => new THREE.Vector3(c.x, c.z, c.r)), lakes = [...map.lakes]; while (lakes.length < 3) lakes.push({ x: -9999, z: -9999, rx: 1, rz: 1, a: 0 });
    const places = {
      uShelf: this.worn.map(k => new THREE.Vector4(k.x, k.z, k.r, k.w)),
      uLake: lakes.map(l => new THREE.Vector4(l.x, l.z, l.rx, l.rz)), uLakeTurn: lakes.length > 3 ? lakes.map(l => l.a) : new THREE.Vector3(lakes[0].a, lakes[1].a, lakes[2].a),
      uPan: pan, ...(pans.length ? { uPans: pans } : {}), uWater: map.waterLevel, tTrack: track,
    };
    const region = (heights, grid, part, n, lightN, step) => {
      const tHeight = heightTexture(heights, grid.n); temp.push(tHeight);
      const uRegion = part.rect.value, at = { tHeight, uGrid: new THREE.Vector4(grid.min, grid.cell, grid.n, 0), uRegion };
      const light = this._run(target(lightN), 'light', { ...at, uSun: SUN_DIR, uStep: step });
      const fields = this._run(target(n >> 1, { count: 2, type: floats ? THREE.HalfFloatType : THREE.UnsignedByteType }), 'fields', { uRegion }); temp.push(light, fields);
      const paint = target(n, { mips: true, aniso, count: 2 });
      paint.textures[1].generateMipmaps = false; paint.textures[1].minFilter = paint.textures[1].magFilter = THREE.NearestFilter; paint.textures[1].format = THREE.RGFormat;
      this._run(paint, 'paint', { ...at, ...places, tLight: light.texture, tFieldA: fields.textures[0], tFieldB: fields.textures[1] });
      const surf = this._run(target(n, { mips: true, aniso }), 'surf', { tMicro: paint.textures[1], tLight: light.texture, uRegion });
      this._shed(paint); keep.push(paint, surf); part.albedo.value = paint.textures[0]; part.surf.value = surf.texture; drop();
    };
    region(innerHeights(map), innerOf(map), this.inner, this.size, this.lightSize, 1);
    region(outerHeights(map), outerOf(map), this.outer, 1024, 512, 3.2);
    for (const k in DETAIL) {
      const n = DETAIL[k].size, raw = this._run(target(n, { near: true, wrap: THREE.RepeatWrapping }), k, {}); temp.push(raw);
      const half = this.halfDetail && n > 512 ? 2 : 1, rt = this._run(target(n / half, { mips: true, wrap: THREE.RepeatWrapping, aniso }), 'slope', { tRaw: raw.texture, uStrength: DETAIL[k].strength, uStep: half });
      keep.push(rt); this.detail[k].value = rt.texture; drop();
    }
    renderer.setRenderTarget(before); track.dispose();
    for (const t of this._made) t.dispose();
    this._made = keep;
    for (const k in this._programs) this._programs[k].dispose();
    this._programs = null;
  }

  /** The second picture of the paint pass is only a step on the way to the slopes. Its 8 MB go back now, with the frame that holds on to them. */
  _shed(paint) {
    const { renderer } = this, gl = renderer.getContext(), of = x => renderer.properties.get(x); renderer.setRenderTarget(null);
    gl.deleteFramebuffer(of(paint).__webglFramebuffer); gl.deleteTexture(of(paint.textures[1]).__webglTexture);
  }

  /** How far the painted ground stays crisp towards the horizon. */
  setAniso(n) {
    const { renderer } = this, gl = renderer.getContext(), ext = renderer.extensions.get('EXT_texture_filter_anisotropic'); this.aniso = n; if (!ext) return;
    n = Math.min(n, renderer.capabilities.getMaxAnisotropy());
    for (const { value: t } of [this.inner.albedo, this.inner.surf, this.outer.albedo, this.outer.surf, ...Object.values(this.detail)]) {
      const own = renderer.properties.get(t).__webglTexture; if (!own) continue;
      renderer.state.bindTexture(gl.TEXTURE_2D, own); gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, n);
    }
    renderer.state.unbindTexture();
  }

  dispose() { for (const t of this._made) t.dispose(); this._made = []; this._quad.geometry.dispose(); }
}
