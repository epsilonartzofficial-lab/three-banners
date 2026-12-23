// Fire, smoke, light and noise you can see.
//
// Most effects are written once into a ring buffer and then aged by the vertex shader, so a particle costs the CPU
// nothing after it is born. Because birth times may lie in the future, whole sequences (flash, fireball, smoke,
// falling debris with its own trail) are laid down in one go. Things that follow the sim (shots, beams, domes) are
// rewritten every frame. Every pool has a hard cap; when it is full the oldest effect gives way.
import * as THREE from 'three';
import { DEFS } from '../data/units.js';
import { WATER } from '../sim/map.js';
import { Layer, gridGeometry, stripGeometry, GROUND_GLSL, lin } from './overlays.js';
import { WIND } from './sky.js';
import { SHELLS, BALL, SHADE, BALL_VERT, SHADE_VERT, BALL_FRAG } from './shells.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const sway = a => (Math.random() * 2 - 1) * a;

// particle kinds
const PUFF = 0, FIRE = 1, GLOW = 2, FLARE = 3, SPARK = 4, RING = 5, SHARD = 6, MOTE = 7, EMBER = 8, CLOD = 9, FLAME = 10;
// ground kinds
const SCORCH = 0, DUST = 1, POOL = 2, BURN = 3, PULSE = 4, RIPPLE = 5;
// streak kinds
const TRACER = 0, BEAM = 1, STREAM = 2, PILLAR = 3;

const HOT = [1, 1, 1], VIOLET = lin('#b45cff'), VIOLET_HOT = [1.5, 0.75, 3.2], AMBER_HOT = [3.4, 2.1, 0.9], MINT = lin('#a8dcca');
const SALT = [0.6, 0.57, 0.5], EARTH = [0.27, 0.25, 0.2], SOOT = [0.062, 0.057, 0.054], ASH = [0.17, 0.165, 0.16],
  STEAM = [0.62, 0.66, 0.68], BRINE = [0.5, 0.66, 0.66];

const OUT = /* glsl */`
  vec3 shade(vec3 c) {
    #ifdef TONE_MAPPING
      c = toneMapping(c);
    #endif
    return linearToOutputTexel(vec4(c, 1.0)).rgb;
  }`;

// ================================================================== puff texture: r = inner density, g = lumpy edge

function puffTexture() {
  const S = 128, W = S * 4, data = new Uint8Array(W * S * 4);
  const h = (x, y, s) => {
    let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const vn = (x, y, s) => {
    const i = Math.floor(x), j = Math.floor(y);
    let u = x - i, v = y - j;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = h(i, j, s), b = h(i + 1, j, s), c = h(i, j + 1, s), d = h(i + 1, j + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x, y, s) => vn(x, y, s) * 0.5 + vn(x * 2.1, y * 2.1, s + 1) * 0.27 + vn(x * 4.3, y * 4.3, s + 2) * 0.15
    + vn(x * 8.9, y * 8.9, s + 3) * 0.08;
  for (let t = 0; t < 4; t++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = (i + 0.5) / S * 2 - 1, y = (j + 0.5) / S * 2 - 1, r = Math.hypot(x, y), k = (j * W + t * S + i) * 4;
    const n = fbm(x * 2.2 + 9, y * 2.2 + 9, t * 11 + 1), m = fbm(x * 3.1 + 40, y * 3.1 + 40, t * 11 + 5);
    // billows: folded noise reads as rolling smoke, plain noise reads as fog
    const fold = 1 - Math.abs(m * 2 - 1);
    const edge = clamp((1.02 - r - (n - 0.42) * 0.95) / 0.55, 0, 1) * clamp((1 - r) * 5, 0, 1);
    data[k] = clamp(n * 0.55 + fold * 0.5, 0, 1) * 255; data[k + 1] = edge * edge * (3 - 2 * edge) * 255; data[k + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, W, S, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}

// ================================================================== shaders

const PART_VERT = /* glsl */`
  uniform float uTime; uniform float uPx; uniform vec2 uWind;
  attribute vec4 aP; attribute vec4 aV; attribute vec4 aS; attribute vec4 aC; attribute vec4 aK;
  // aP position, birth.  aV velocity, life.  aS size from, size to, turn, turn rate.  aC colour.  aK kind, drag, rise or gravity, heat
  varying vec2 vUv; varying vec2 vQ; varying float vT; flat varying vec4 vC; flat varying vec4 vK; flat varying float vTile;
  void main() {
    float age = uTime - aP.w, t = age / aV.w; int kind = int(aK.x + 0.5);
    vT = t; vC = aC; vK = aK; vQ = position.xy; vUv = vec2(0.0); vTile = 0.0;
    if (t < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float run = aK.y > 0.01 ? (1.0 - exp(-aK.y * age)) / aK.y : age;
    vec3 p, vel = aV.xyz * exp(-aK.y * age);
    if (kind == ${MOTE}) {                                         // aV is the whole way to go; it curls and speeds up
      float e = t * t * (1.6 - 0.6 * t); vec3 side = normalize(cross(aV.xyz, vec3(0.0, 1.0, 0.0)) + 1e-3);
      p = aP.xyz + aV.xyz * e + (side * sin(t * 6.0 + aS.z) + vec3(0.0, 1.2, 0.0)) * sin(t * 3.14159) * aK.z;
    } else {
      p = aP.xyz + aV.xyz * run;
      if (kind <= ${FIRE}) { p.y += aK.z * age; p.xz += uWind * age * min(1.0, age * 0.5); }
      else { p.y += 0.5 * aK.z * age * age; vel.y += aK.z * age; }
      if (kind == ${EMBER}) p += vec3(sin(age * 3.1 + aS.z), 0.0, cos(age * 2.7 + aS.z)) * 0.5 * age;
    }
    vec4 mv = viewMatrix * vec4(p, 1.0); float wpp = max(0.01, -mv.z) * uPx, grow = 1.0 - (1.0 - t) * (1.0 - t), size = mix(aS.x, aS.y, grow);
    if (kind == ${SPARK} || kind == ${CLOD}) {
      vec3 d = mat3(viewMatrix) * vel; float sp = length(d.xy); vec2 ax = sp > 1e-3 ? d.xy / sp : vec2(1.0, 0.0);
      float wide = max(size, wpp * 0.9), len = max(wide, length(vel) * (kind == ${SPARK} ? 0.045 : 0.012));
      mv.xy += ax * position.x * len + vec2(-ax.y, ax.x) * position.y * wide;
    } else if (kind == ${FLAME}) {                                  // stands upright on its spot, leaning a little towards the eye
      vec3 up = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0) + vec3(0.0, 0.55, 0.0));
      mv.xyz += vec3(1.0, 0.0, 0.0) * position.x * size * 0.8 + up * (position.y + 0.82) * size; mv.xyz *= 1.0 - min(0.5, size / length(mv.xyz));
    } else {
      size = max(size, wpp * (kind == ${GLOW} || kind == ${FLARE} ? 2.6 : kind == ${FIRE} ? 1.6 : kind == ${MOTE} || kind == ${EMBER} ? 1.1 : 0.0));
      float an = aS.z + aS.w * age, c = cos(an), s = sin(an); vec2 q = position.xy;
      if (kind == ${SHARD}) { q.y *= cos(age * aS.w * 2.0 + aS.z); }
      mv.xy += vec2(q.x * c - q.y * s, q.x * s + q.y * c) * size;
      // the lit side of smoke must stay towards the sun however the sprite is turned
      if (kind <= ${FIRE}) vQ = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
      // slide along the view ray: same place on screen, but the ground no longer cuts a straight edge through it
      if (kind <= ${FLARE} || kind == ${RING}) mv.xyz *= max(0.12, 1.0 - size * (kind <= ${FIRE} ? 0.55 : 0.95) / length(mv.xyz));
    }
    vTile = mod(floor(aS.z * 7.0), 4.0); vUv = position.xy;
    gl_Position = projectionMatrix * mv;
  }`;
const PART_FRAG = /* glsl */`
  uniform sampler2D uTex; uniform vec3 uSun; uniform vec3 uSunC; uniform vec3 uSky; uniform float uTime;
  varying vec2 vUv; varying vec2 vQ; varying float vT; flat varying vec4 vC; flat varying vec4 vK; flat varying float vTile;
  ${OUT}
  vec3 blackbody(float h) {
    vec3 c = mix(vec3(0.012, 0.006, 0.004), vec3(0.62, 0.075, 0.008), smoothstep(0.04, 0.3, h));
    c = mix(c, vec3(1.9, 0.50, 0.035), smoothstep(0.26, 0.56, h));
    c = mix(c, vec3(3.6, 1.9, 0.42), smoothstep(0.52, 0.86, h));
    return mix(c, vec3(5.5, 4.2, 2.6), smoothstep(0.86, 1.2, h));
  }
  void main() {
    int kind = int(vK.x + 0.5); float r = length(vUv), t = vT, a = 0.0; vec3 e = vec3(0.0);
    if (kind <= ${FIRE}) {
      if (r > 1.0) discard;
      vec2 uv = vec2((vTile + clamp(vUv.x * 0.49 + 0.5, 0.01, 0.99)) * 0.25, vUv.y * 0.49 + 0.5);
      vec4 tx = texture2D(uTex, uv); float d = tx.g * (0.5 + 0.7 * tx.r);
      float cut = mix(0.03, 0.72, t * t);
      a = smoothstep(cut, cut + (kind == ${PUFF} ? 0.62 : 0.4), d) * vC.a * smoothstep(0.0, 0.07, t) * pow(1.0 - t, 0.7);
      if (a < 0.004) discard;
      vec3 n = normalize(vec3(vQ * 0.95 + (tx.r - 0.5) * 0.7, sqrt(max(0.05, 1.0 - r * r))));
      vec3 light = uSky * (0.72 + 0.28 * n.y) + uSunC * smoothstep(-0.25, 0.95, dot(n, uSun)) * (0.55 + 0.6 * tx.r);
      if (kind == ${PUFF}) { gl_FragColor = vec4(shade(vC.rgb * light) * a, a); return; }
      float h = vK.w * (1.0 - t * 1.15) * (0.12 + 1.35 * tx.r * tx.r * (0.35 + 0.75 * tx.g) + 0.25 * tx.g);
      vec3 bb = blackbody(h); if (vC.b > vC.r) bb = dot(bb, vec3(0.36, 0.4, 0.24)) * vC.rgb * 1.7; // Byonder fire burns violet
      float hot = smoothstep(0.05, 0.3, h);
      vec3 c = mix(vec3(0.05, 0.045, 0.042) * light, bb, hot);
      gl_FragColor = vec4(shade(c) * a, a * mix(1.0, 0.72, hot));
      return;
    }
    if (kind == ${FLAME}) {
      float v = vUv.y * 0.5 + 0.5, seed = vTile * 0.37 + vC.a, up1 = abs(fract(v * 0.3 - uTime * 0.62 + seed) * 2.0 - 1.0),
        up2 = abs(fract(v * 0.75 - uTime * 1.25 + seed * 2.3) * 2.0 - 1.0);
      float n = texture2D(uTex, vec2((vTile + 0.5 + vUv.x * 0.3) * 0.25, 0.04 + up1 * 0.92)).r,
        m = texture2D(uTex, vec2((mod(vTile + 1.0, 4.0) + 0.5 - vUv.x * 0.45) * 0.25, 0.04 + up2 * 0.92)).r;
      float side = abs(vUv.x + (n - 0.5) * 1.7 * v * v) / (0.9 * sqrt(max(0.0, 1.0 - v * v)) * smoothstep(-0.25, 0.22, v) + 0.02);
      // the top is eaten away by the noise
      float body = smoothstep(0.0, 0.16, v) * smoothstep(1.0, 0.25, side) * smoothstep(1.0, 0.35, v + (0.62 - m) * 1.1);
      float h = body * (0.98 - 0.62 * v) * (0.3 + 1.05 * n * (0.4 + m)) * smoothstep(0.0, 0.2, t) * smoothstep(1.0, 0.5, t) * vK.w;
      vec3 bb = blackbody(h); if (vC.b > vC.r) bb = dot(bb, vec3(0.36, 0.4, 0.24)) * vC.rgb * 1.7;
      a = smoothstep(0.05, 0.36, h); if (a < 0.01) discard;
      gl_FragColor = vec4(shade(bb) * a, a * 0.62); return;
    }
    if (kind == ${GLOW}) {
      float g = max(0.0, exp(-r * r * 4.5) - 0.011); g *= vC.a * (1.0 - t) * (1.0 - t); e = shade(vC.rgb) * g;
      a = g * (vC.b > vC.r ? 0.7 : 0.3);
    }
    else if (kind == ${FLARE}) {                                    // a muzzle star: uneven rays around a white core
      float an = atan(vUv.y, vUv.x), ray = pow(abs(cos(an * 2.0 + vTile)), 14.0) + 0.6 * pow(abs(cos(an * 3.5 + vTile * 2.0)), 22.0);
      float g = exp(-r * r * 26.0) * 1.6 + exp(-r * 4.6) * ray; e = shade(vC.rgb * 1.6) * max(0.0, g - 0.02) * vC.a * (1.0 - t);
    } else if (kind == ${SPARK}) {
      float g = (1.0 - smoothstep(0.1, 1.0, abs(vUv.y))) * smoothstep(-1.0, 0.8, vUv.x) * (1.0 - smoothstep(0.85, 1.0, vUv.x));
      e = shade(vC.rgb * (1.4 - t)) * g * vC.a * (1.0 - t * t);
    }
    else if (kind == ${RING}) {
      float w = mix(0.2, 0.05, t), g = smoothstep(w, 0.0, abs(r - 0.9 + w * 0.3)) * step(r, 1.0); g *= vC.a * (1.0 - t) * (1.0 - t);
      e = shade(vC.rgb) * g; a = g * 0.5;
    }
    else if (kind == ${SHARD}) {
      float g = step(abs(vUv.x) * 1.1 + max(-vUv.y, vUv.y * 0.5) * 1.2, 0.72);
      float edge = smoothstep(0.34, 0.72, abs(vUv.x) * 1.1 + max(-vUv.y, vUv.y * 0.5) * 1.2);
      e = shade(vC.rgb * (0.12 + 0.9 * edge * edge)) * g * vC.a * (1.0 - t) * (0.65 + 0.35 * sin(t * 40.0 + vTile * 2.0));
    }
    else if (kind == ${CLOD}) {
      float g = smoothstep(1.0, 0.4, abs(vUv.y)) * smoothstep(1.0, 0.5, abs(vUv.x)); a = g * vC.a * (1.0 - t * t);
      gl_FragColor = vec4(shade(vC.rgb * (uSky + uSunC * 0.5)) * a, a);
      return;
    }
    else { float g = exp(-r * r * 5.0) - 0.007; e = shade(vC.rgb) * max(0.0, g) * vC.a * smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.7, t); }
    if (max(e.r, max(e.g, e.b)) < 0.004) discard;
    gl_FragColor = vec4(e, a);
  }`;

const CHUNK_VERT = /* glsl */`
  uniform float uTime; attribute vec4 aP; attribute vec4 aV; attribute vec4 aS; attribute vec4 aC;
  // aS: size, spin x, spin y, time of landing.  aC: colour, heat
  varying vec3 vN; varying vec3 vC; varying float vHeat;
  mat3 turn(vec2 a) {
    float c = cos(a.x), s = sin(a.x), d = cos(a.y), q = sin(a.y);
    return mat3(d, 0.0, -q, 0.0, 1.0, 0.0, q, 0.0, d) * mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
  }
  void main() {
    float age = uTime - aP.w, t = age / aV.w;
    if (t < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float f = min(age, aS.w); mat3 m = turn(aS.yz * f);
    vec3 p = aP.xyz + aV.xyz * f + vec3(0.0, -11.0 * f * f, 0.0);
    if (age > aS.w) p.xz += aV.xz * 0.16 * (1.0 - exp(-(age - aS.w) * 5.0));
    p.y -= smoothstep(0.8, 1.0, t) * aS.x;                          // sinks into the ground instead of popping
    vN = m * normal; vC = aC.rgb; vHeat = aC.w * exp(-age * 1.4);
    gl_Position = projectionMatrix * viewMatrix * vec4(p + m * (position * aS.x), 1.0);
  }`;
const CHUNK_FRAG = /* glsl */`
  uniform vec3 uSunW; uniform vec3 uSunC; uniform vec3 uSky; varying vec3 vN; varying vec3 vC; varying float vHeat;
  ${OUT}
  void main() {
    vec3 n = normalize(vN); vec3 l = uSky * (0.7 + 0.3 * n.y) + uSunC * max(0.0, dot(n, uSunW));
    gl_FragColor = vec4(shade(vC * l + vec3(3.0, 0.75, 0.12) * vHeat * vHeat), 1.0);
  }`;

const EARTH_VERT = /* glsl */`
  ${GROUND_GLSL}
  uniform float uTime; attribute vec4 aP; attribute vec4 aT; attribute vec4 aC;   // aP: x, z, half size, turn.  aT: birth, life, kind, seed
  varying vec2 vQ; varying float vT; varying float vAge; flat varying vec4 vC; flat varying vec2 vF;
  void main() {
    float age = uTime - aT.x, t = age / aT.y; vT = t; vAge = age; vC = aC; vF = aT.zw; vQ = position.xy;
    if (t < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float c = cos(aP.w), s = sin(aP.w); vec2 m = position.xy * aP.z, p = aP.xy + vec2(m.x * c + m.y * s, m.y * c - m.x * s);
    gl_Position = projectionMatrix * lifted(viewMatrix * vec4(p.x, surfaceY(p) + 0.06, p.y, 1.0), aT.z > 0.5 ? 0.35 : 0.12);
  }`;
const EARTH_FRAG = /* glsl */`
  uniform sampler2D uTex; uniform vec3 uSunC; uniform vec3 uSky;
  varying vec2 vQ; varying float vT; varying float vAge; flat varying vec4 vC; flat varying vec2 vF;
  ${OUT}
  float tex(vec2 p, float tile) {
    p = abs(fract(p * 0.5 + 0.25) * 2.0 - 1.0); return texture2D(uTex, vec2((tile + 0.02 + p.x * 0.96) * 0.25, p.y)).r;
  }
  void main() {
    int kind = int(vF.x + 0.5); float r = length(vQ), t = vT, an = atan(vQ.y, vQ.x); if (r > 1.0) discard;
    if (kind == ${SCORCH} || kind == ${BURN}) {
      float n = tex(vQ * 1.3 + vF.y * 7.0, 1.0), rays = 0.16 * sin(an * 7.0 + vF.y * 20.0) + 0.1 * sin(an * 13.0 + vF.y * 50.0);
      float a = smoothstep(1.0, 0.25, r * (1.0 + rays * 0.8) + (n - 0.5) * 0.75);
      a *= vC.a * smoothstep(0.0, 0.08, vAge) * smoothstep(1.0, 0.72, t);
      vec3 e = vec3(0.0);
      if (kind == ${BURN}) {
        float crack = smoothstep(0.13, 0.0, abs(tex(vQ * 2.6 + vF.y * 3.0, 2.0) - 0.5)) * smoothstep(0.95, 0.2, r);
        float h = exp(-vAge * 0.75); e = shade(vC.rgb * h * 2.2) * (crack + 0.5 * h * smoothstep(0.7, 0.0, r)) * min(1.0, h * 1.6);
      }
      gl_FragColor = vec4(shade(vec3(0.012, 0.011, 0.0105)) * a + e, a);
    } else if (kind == ${DUST} || kind == ${RIPPLE}) {
      float f = 1.0 - pow(1.0 - t, 2.6), front = mix(0.06, 0.8, f), wide = mix(0.1, 0.42, t),
        n = tex(vQ * 2.6 + vF.y, 0.0) * 0.6 + tex(vQ * 6.0 - vF.y, 1.0) * 0.4;
      float q = r + (n - 0.5) * 0.34, a = smoothstep(front - wide, front,
        q) * (1.0 - smoothstep(front, front + 0.16, q)) * vC.a * (1.0 - t) * smoothstep(0.32, 0.72, n) * smoothstep(1.0, 0.85, r);
      if (kind == ${RIPPLE}) a = smoothstep(front - wide, front, r) * (1.0 - smoothstep(front, front + 0.05, r)) * vC.a * (1.0 - t) * (0.5
        + 0.5 * sin((r - front) * 50.0));
      gl_FragColor = vec4(shade(vC.rgb * (uSky + uSunC * 0.62)) * a, a);
    } else if (kind == ${POOL}) { float g = max(0.0,
      exp(-r * r * 4.0) - 0.018) * (1.0 - t) * (1.0 - t) * vC.a; gl_FragColor = vec4(shade(vC.rgb * 0.7) * g,
      g * (vC.b > vC.r ? 0.75 : 0.35));
    } else {
      float f = 1.0 - pow(1.0 - t, 3.0), d = abs(r - mix(0.05, 0.94, f)),
        g = (0.8 * smoothstep(0.028, 0.0, d) + 0.3 * exp(-d * 16.0) * step(r, f)) * (1.0 - t) * vC.a;
      gl_FragColor = vec4(shade(vC.rgb * 0.8) * g, g * 0.6);
    }
    if (max(gl_FragColor.a, max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b))) < 0.004) discard;
  }`;

// A quad between two points that always faces the eye. Shared by smoke trails, shots and beams.
const FACE = /* glsl */`
  vec4 face(vec3 a, vec3 b, float along, float side, float wide, float cap, float px) {
    vec4 va = viewMatrix * vec4(a, 1.0), vb = viewMatrix * vec4(b, 1.0), v = mix(va, vb, along); vec3 d = vb.xyz - va.xyz; float l = length(d);
    d = l > 1e-4 ? d / l : vec3(1.0, 0.0, 0.0); wide = max(wide, max(0.01, -v.z) * uPx * px);
    vec3 s = cross(d, normalize(-v.xyz)); float q = length(s); s = q > 0.02 ? s / q : vec3(1.0, 0.0, 0.0);
    v.xyz += s * side * wide + d * (along * 2.0 - 1.0) * wide * cap;
    return v;
  }`;
const TRAIL_VERT = /* glsl */`
  uniform float uTime; uniform float uPx; uniform vec2 uWind;
  attribute vec4 aA; attribute vec4 aB; attribute vec4 aC; attribute vec4 aD;   // ends with birth times, colour, widths, life, seed
  varying float vAge; varying vec2 vQ; flat varying vec4 vC; flat varying vec2 vF;
  ${FACE}
  void main() {
    float ta = uTime - aA.w, tb = uTime - aB.w; vAge = mix(ta, tb, position.x) / aD.z; vC = aC; vF = vec2(aD.w, aD.z);
    vQ = vec2(position.x + aD.w * 9.0, position.y);
    if (ta < 0.0 || tb > aD.z) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec3 da = vec3(uWind.x, 0.35, uWind.y) * max(0.0, ta) * 0.5, db = vec3(uWind.x, 0.35, uWind.y) * max(0.0, tb) * 0.5;
    gl_Position = projectionMatrix * face(aA.xyz + da, aB.xyz + db, position.x, position.y, mix(aD.x, aD.y, clamp(vAge, 0.0, 1.0)), 0.0, 0.8);
  }`;
const TRAIL_FRAG = /* glsl */`
  uniform sampler2D uTex; uniform vec3 uSunC; uniform vec3 uSky;
  varying float vAge; varying vec2 vQ; flat varying vec4 vC; flat varying vec2 vF;
  ${OUT}
  void main() {
    if (vAge < 0.0 || vAge > 1.0) discard;
    float n = texture2D(uTex, vec2(fract(vQ.x * 0.23), vQ.y * 0.4 + 0.5)).r,
      a = smoothstep(1.0, 0.1, abs(vQ.y) + (n - 0.5) * 0.8 * vAge) * vC.a * pow(1.0 - vAge, 1.5) * (0.6 + 0.6 * n);
    a *= smoothstep(0.0, 0.11, vAge * vF.y);                        // the newest end is still forming, so it never shows a cut edge
    if (a < 0.004) discard;
    float glow = exp(-vAge * 26.0); vec3 c = vC.b > vC.r * 1.05 ? vC.rgb : vC.rgb * (uSky + uSunC * 0.6);
    gl_FragColor = vec4(shade(c) * a + shade(vec3(3.0, 1.1, 0.25)) * glow * a * step(vC.b, vC.r * 1.05), a);
  }`;

const STREAK_VERT = /* glsl */`
  // head + width, tail + width, colour, kind, seed, min px, length
  uniform float uPx; attribute vec4 aA; attribute vec4 aB; attribute vec4 aC; attribute vec4 aD;
  varying vec2 vQ; varying vec3 vB; flat varying vec4 vC; flat varying vec4 vF;
  ${FACE}
  ${BALL_VERT}
  ${GROUND_GLSL}
  ${SHADE_VERT}
  void main() {
    vQ = vec2(position.x, position.y); vC = aC; vF = aD; vB = vec3(0.0);
    if (aD.x > 4.5) { gl_Position = projectionMatrix * shadow(aB.xyz, aA.xyz, position.x, position.y, aA.w, vB); return; }
    if (aD.x > 3.5) { gl_Position = projectionMatrix * ball(aB.xyz, aA.xyz, position.x, position.y, aA.w, aD.z, vB); return; }
    gl_Position = projectionMatrix * face(aB.xyz, aA.xyz, position.x, position.y, mix(aB.w, aA.w, position.x),
      aD.x < 0.5 ? 0.6 : aD.x > 2.5 ? 0.0 : 0.25, aD.z);
  }`;
const STREAK_FRAG = /* glsl */`
  uniform float uTime; uniform sampler2D uTex;
  varying vec2 vQ; varying vec3 vB; flat varying vec4 vC; flat varying vec4 vF;
  ${OUT}
  ${BALL_FRAG}
  void main() {
    int kind = int(vF.x + 0.5); float y = abs(vQ.y), x = vQ.x; vec3 e; float a = 0.0;
    if (kind == ${BALL}) ballLight(vB, vC.rgb, e, a);
    else if (kind == ${SHADE}) { e = vec3(0.0); a = smoothstep(1.0, 0.15, length(vec2((vB.x + vB.z * 0.5) / (1.0 + vB.z * 0.5), vB.y))); }
    else if (kind == ${TRACER}) {
      float g = smoothstep(1.0, 0.0, y) * x * x * smoothstep(1.0, 0.93, x),
        core = smoothstep(0.42, 0.0, y) * smoothstep(0.45, 0.95, x) * smoothstep(1.0, 0.95, x);
      e = shade(vC.rgb * 1.5) * g + shade(vC.rgb * 1.2 + 2.2) * core; a = core * 0.7;
    }
    else if (kind == ${BEAM}) {
      float w = x * vF.w, n = texture2D(uTex, vec2(fract(w * 0.03 - uTime * 2.3 + vF.y), 0.5 + vQ.y * 0.18)).r,
        fl = 0.86 + 0.14 * sin(uTime * 61.0 + vF.y * 9.0) * sin(uTime * 37.0);
      float core = exp(-y * y * 150.0 / (0.6 + n)), mid = exp(-y * y * 16.0) * (0.55 + 0.75 * n),
        halo = max(0.0, exp(-y * y * 4.2) - 0.015) * 0.34, ends = smoothstep(0.0, 0.01, x);
      e = (shade(vC.rgb * 1.3 + 3.0) * core + shade(vC.rgb * 0.62) * mid + shade(vC.rgb * 0.34) * halo * 1.5) * fl * ends;
      a = clamp(core + mid * 0.45, 0.0, 0.95) * ends;
    } else if (kind == ${STREAM}) {
      float w = x * vF.w, d = fract(w * 0.55 - uTime * 3.4 + vF.y), g = exp(-y * y * 9.0) * 0.45 + exp(-y * y * 60.0) * 0.8;
      e = shade(vC.rgb * 1.8) * g * (0.35 + 0.85 * smoothstep(0.0, 0.3, d) * smoothstep(0.75, 0.45, d)); a = exp(-y * y * 60.0) * 0.25;
    }
    else {
      float n = texture2D(uTex, vec2(fract(x * 1.6 - uTime * 1.4), 0.5 + vQ.y * 0.3)).r, core = exp(-y * y * 70.0),
        g = max(0.0, exp(-y * y * 4.6) - 0.01) * (0.45 + 0.75 * n), up = pow(1.0 - x, 0.7);
      e = (shade(vC.rgb * 1.2 + 2.6) * core + shade(vC.rgb * 0.7) * g) * up; a = min(0.95, core + g * 0.75) * up;
    }
    e *= vC.a; a *= vC.a; if (max(a, max(e.r, max(e.g, e.b))) < 0.004) discard;
    gl_FragColor = vec4(e, a);
  }`;

const DOME_VERT = /* glsl */`
  // centre + radius, colour + strength, level + seed + kind, hits: direction + time
  attribute vec4 aP; attribute vec4 aC; attribute vec4 aL; attribute vec4 aH0; attribute vec4 aH1; attribute vec4 aH2;
  varying vec3 vW; varying vec3 vN; flat varying vec4 vC; flat varying vec4 vL; flat varying vec4 vP; flat varying vec4 vH0;
  flat varying vec4 vH1; flat varying vec4 vH2;
  void main() {
    vN = position; vW = aP.xyz + position * aP.w; vC = aC; vL = aL; vP = aP; vH0 = aH0; vH1 = aH1; vH2 = aH2;
    gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
  }`;
const DOME_FRAG = /* glsl */`
  ${GROUND_GLSL}
  uniform float uTime;
  varying vec3 vW; varying vec3 vN; flat varying vec4 vC; flat varying vec4 vL; flat varying vec4 vP; flat varying vec4 vH0;
  flat varying vec4 vH1; flat varying vec4 vH2;
  ${OUT}
  float ripple(vec4 h, vec3 n) {
    float t = uTime - h.w;
    if (t < 0.0 || t > 0.9) return 0.0;
    float d = acos(clamp(dot(n, h.xyz), -1.0, 1.0)) * vP.w, f = t * 17.0;
    return (exp(-abs(d - f) * 1.1) * 0.9 + exp(-d * 0.42) * 1.5 * exp(-t * 7.0)) * (1.0 - t / 0.9);
  }
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
    float ndv = abs(dot(n, v)), rim = pow(1.0 - ndv, 3.0), above = vW.y - surfaceY(vW.xz);
    if (above < -0.15) discard;
    if (vL.z > 0.5) { float g = (rim * 1.5 + 0.12) * vC.a; gl_FragColor = vec4(shade(vC.rgb) * g, 0.0); return; }   // a blast front
    float sweep = vL.x * 1.25; if (n.y > sweep) discard;             // it closes from the ground up
    float foot = exp(-max(0.0, above) * 1.5), grow = exp(-abs(n.y - sweep) * 26.0) * step(vL.x, 0.995);
    // a slow weave of three wave trains, faint, so the skin is there without hiding the army under it
    vec3 q = n * vP.w;
    float weave = sin(q.x * 1.3 + uTime * 0.7) + sin(q.y * 1.5 - uTime * 0.5 + q.z * 0.4) + sin(q.z * 1.25 + uTime * 0.6 + q.x * 0.5);
    float net = smoothstep(0.17, 0.0, abs(fract(weave * 0.5) - 0.5));
    float hits = ripple(vH0, n) + ripple(vH1, n) + ripple(vH2, n), weak = 1.0 - vC.a,
      flick = 1.0 - weak * 0.45 * step(0.55, fract(sin(floor(uTime * 14.0) + vL.y * 40.0) * 43758.5));
    float g = (0.012 + rim * 0.4 + net * (0.03 + 0.1 * rim) + foot * 0.34) * flick + hits * (0.4 + net * 0.7) + grow * 1.4;
    vec3 c = mix(vC.rgb, vec3(1.0, 0.45, 0.25), weak * weak * 0.65); if (!gl_FrontFacing) g *= 0.45;
    gl_FragColor = vec4(shade(c * (0.85 + hits * 1.5)) * g, min(0.12, g * 0.1));
  }`;

const BOLT_VERT = /* glsl */`
  attribute vec3 iCol; varying vec3 vN; varying vec3 vC; varying float vZ;
  void main() {
    vN = normalize(mat3(instanceMatrix) * normal); vC = iCol; vZ = position.z;
    gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
  }`;
const BOLT_FRAG = /* glsl */`
  uniform vec3 uSunW; uniform vec3 uSunC; uniform vec3 uSky;
  varying vec3 vN; varying vec3 vC; varying float vZ;
  ${OUT}
  void main() {
    vec3 n = normalize(vN); vec3 c = mix(vec3(0.05, 0.05, 0.05), vC, step(0.2, vZ) * step(vZ, 0.55));
    gl_FragColor = vec4(shade(c * (uSky + uSunC * max(0.0, dot(n, uSunW))) + vec3(3.0, 1.2, 0.3) * step(vZ, -0.97)), 1.0);
  }`;

// ================================================================== how each kind of shot looks

// glow: tint of the streak, w: half width, len: tail length, px: least width on screen, trail: smoke line width, body: solid shell size
const SHOTS = {
  mg: { glow: [1.7, 1.1, 0.42], w: 0.11, len: 3.6, px: 0.75 },
  shell: { glow: [2.4, 1.2, 0.35], w: 0.26, len: 4.4, px: 1.1, body: 0.26 },
  heavyshell: { glow: [3, 1.35, 0.35], w: 0.42, len: 6, px: 1.4, body: 0.4, trail: 0.24, life: 0.45 },
  arty: { glow: [2.6, 1.1, 0.3], w: 0.44, len: 4.6, px: 1.4, body: 0.44, trail: 0.34, life: 1.5 },
  cannon: { glow: [3.4, 2.1, 0.8], w: 0.62, len: 7.5, px: 1.8, trail: 0.4, life: 0.5 },
  breach: { glow: [4, 3, 1.6], w: 1.15, len: 12, px: 2.6, trail: 0.9, life: 1.1 },
  missile: { glow: [3, 1.5, 0.45], w: 0.4, len: 2.6, px: 1.2, body: 0.42, trail: 0.36, life: 1.9 },
  aamissile: { glow: [2.6, 1.9, 1.1], w: 0.32, len: 3, px: 1.1, body: 0.34, trail: 0.26, life: 1.1 },
  flak: { glow: [1.9, 1.5, 0.8], w: 0.15, len: 3, px: 0.85 },
  bomb: { glow: [0.5, 0.3, 0.12], w: 0.3, len: 1.2, px: 0.6, body: 0.95 },
  lance: { glow: [1.9, 0.75, 3.6], w: 0.36, len: 8.5, px: 1.5 },
  needle: { glow: [1.6, 0.7, 3.1], w: 0.17, len: 4.2, px: 1 },
};

function chunkGeometry() { // a bent plate: reads as torn armour at any angle
  const g = new THREE.BoxGeometry(1.5, 0.34, 1, 1, 1, 1).toNonIndexed(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = x > 0 ? 0.62 : 1;
    p.setXYZ(i, x + z * 0.24, y + x * x * 0.36 * Math.sign(x + 0.1), z * k);
  }
  g.computeVertexNormals(); g.deleteAttribute('uv');
  return g;
}

// ================================================================== the effects view

// how many of each may be on the field, for low, medium and high effects
const POOLS = { scars: [80, 140, 190], earth: [48, 72, 96], smoke: [900, 1800, 2600], fire: [1000, 1900, 2800], trails: [500, 1000, 1400], chunks: [130, 280, 420] };

export class Fx {
  constructor(ctx) {
    this.ctx = ctx; this.time = 1; const scene = ctx.world.scene, tex = puffTexture();
    this.tex = tex;
    this.u = {
      uTime: { value: 1 }, uPx: { value: 0.001 }, uWind: { value: WIND }, uTex: { value: tex }, uHeight: ctx.ground.uniform,
      uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunW: { value: new THREE.Vector3(0, 1, 0) },
        uSunC: { value: new THREE.Color(1.9, 1.45, 1) }, uSky: { value: new THREE.Color(0.5, 0.58, 0.66) },
    };
    const mat = (vertexShader, fragmentShader, extra) => new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      // premultiplied: smoke and light share a pass
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        ...extra,
    });
    const part = { aP: 4, aV: 4, aS: 4, aC: 4, aK: 4 }, quad = gridGeometry(1), strip = stripGeometry(1),
      partMat = mat(PART_VERT, PART_FRAG);
    this.scars = new Layer(scene, gridGeometry(14), mat(EARTH_VERT, EARTH_FRAG), 190, { aP: 4, aT: 4, aC: 4 }, 2, 'fx-scars');
    this.earth = new Layer(scene, gridGeometry(14), mat(EARTH_VERT, EARTH_FRAG), 96, { aP: 4, aT: 4, aC: 4 }, 12, 'fx-ground');
    this.smoke = new Layer(scene, quad, partMat, 2600, part, 34, 'fx-smoke');
    this.fire = new Layer(scene, quad, partMat.clone(), 2800, part, 38, 'fx-fire'); this.fire.mesh.material.uniforms = this.u;
    this.trails = new Layer(scene, strip, mat(TRAIL_VERT, TRAIL_FRAG), 1400, { aA: 4, aB: 4, aC: 4, aD: 4 }, 32, 'fx-trails');
    this.chunks = new Layer(scene, chunkGeometry(), new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: CHUNK_VERT,
      fragmentShader: CHUNK_FRAG, side: THREE.DoubleSide }), 420, { aP: 4, aV: 4, aS: 4, aC: 4 }, 0, 'fx-chunks');
    this.streaks = new Layer(scene, strip, mat(STREAK_VERT, STREAK_FRAG), 720, { aA: 4, aB: 4, aC: 4, aD: 4 }, 36, 'fx-streaks');
    this.domes = new Layer(scene, new THREE.SphereGeometry(1, 56, 28), mat(DOME_VERT, DOME_FRAG), 48,
      { aP: 4, aC: 4, aL: 4, aH0: 4, aH1: 4, aH2: 4 }, 30, 'fx-domes');
    // solid shells, bombs and rockets, for when the camera is close
    this.bolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.2, 2, 7).rotateX(Math.PI / 2),
      new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: BOLT_VERT, fragmentShader: BOLT_FRAG }), 128);
    this.boltCol = new THREE.InstancedBufferAttribute(new Float32Array(128 * 3), 3); this.boltCol.setUsage(THREE.DynamicDrawUsage);
    this.bolts.geometry.setAttribute('iCol', this.boltCol); this.bolts.frustumCulled = false;
    this.bolts.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.bolts);
    // a few real lights, always in the scene so that shaders do not recompile in the middle of a fight
    this.lights = Array.from({ length: 3 }, () => {
      const l = new THREE.PointLight(0xffffff, 0, 60, 2);
      l.castShadow = false; scene.add(l);
      return { l, t: 1, life: 1, power: 0 };
    });
    this.shots = new Map(); this.free = []; this.air = []; this.ends = [];
    this.fires = Array.from({ length: 48 }, () => ({ x: 0, y: 0, z: 0, ox: 0, oy: 0, oz: 0, t: -9 })); this.fireHead = 0;
    this.beams = new Map(); this.fades = Array.from({ length: 28 }, () => ({ t: 1 })); this.fronts = Array.from({ length: 4 }, () => ({ t: 1 }));
    this.tick = -1; this.m = new THREE.Matrix4(); this.v = new THREE.Vector3(); this.k = 1; this.budget = 0;
    this.setLevel(ctx.world.graphics.effects); this.setLights(ctx.world.look.lights);
  }

  /** How much there is of everything: 'low', 'medium' or 'high'. What already flies and burns goes on. */
  setLevel(name) {
    this.level = Math.max(0, ['low', 'medium', 'high'].indexOf(name));
    for (const k in POOLS) this[k].setLimit(POOLS[k][this.level]);
  }
  by(low, medium, high) { return this.level > 1 ? high : this.level ? medium : low; }
  /** Every light more or less needs other shaders, so the World says when. */
  setLights(n) { this.lit = n; this.lights.forEach((s, i) => { s.l.visible = i < n; if (i >= n) { s.t = 1; s.l.intensity = 0; } }); }

  // ---------------------------------------------------------------- spawning

  /**
   * Lay down one particle in `layer` (smoke or fire): kind, place, velocity, life in seconds, size at birth and at death,
   * linear colour, strength, air drag, lift (puffs) or gravity (sparks), heat (fire), delay before it is born, and spin.
   */
  p(layer, kind, x, y, z, vx, vy, vz, life, s0, s1, c, a, drag, rise, heat = 0, delay = 0, turn = 0.6) {
    const i = layer.ring() * 4, { aP, aV, aS, aC, aK } = layer.at;
    aP[i] = x; aP[i + 1] = y; aP[i + 2] = z; aP[i + 3] = this.time + delay; aV[i] = vx; aV[i + 1] = vy; aV[i + 2] = vz; aV[i + 3] = life;
    aS[i] = s0; aS[i + 1] = s1; aS[i + 2] = Math.random() * 60; aS[i + 3] = sway(turn); aC[i] = c[0]; aC[i + 1] = c[1]; aC[i + 2] = c[2];
    aC[i + 3] = a; aK[i] = kind; aK[i + 1] = drag; aK[i + 2] = rise; aK[i + 3] = heat;
  }
  glow(x, y, z, size, life, c, a = 1, delay = 0) { this.p(this.fire, GLOW, x, y, z, 0, 0, 0, life, size, size * 0.7, c, a, 0, 0, 0, delay, 0); }
  decal(kind, x, z, half, life, c, a, delay = 0) {
    const L = kind === SCORCH || kind === BURN ? this.scars : this.earth, i = L.ring() * 4, { aP, aT, aC } = L.at;
    aP[i] = x; aP[i + 1] = z; aP[i + 2] = half; aP[i + 3] = Math.random() * TAU; aT[i] = this.time + delay; aT[i + 1] = life;
    aT[i + 2] = kind; aT[i + 3] = Math.random(); aC[i] = c[0]; aC[i + 1] = c[1]; aC[i + 2] = c[2]; aC[i + 3] = a;
  }
  trail(x0, y0, z0, t0, x1, y1, z1, t1, c, a, w0, w1, life) {
    const i = this.trails.ring() * 4, { aA, aB, aC, aD } = this.trails.at;
    aA[i] = x0; aA[i + 1] = y0; aA[i + 2] = z0; aA[i + 3] = t0; aB[i] = x1; aB[i + 1] = y1; aB[i + 2] = z1; aB[i + 3] = t1; aC[i] = c[0];
    aC[i + 1] = c[1]; aC[i + 2] = c[2]; aC[i + 3] = a; aD[i] = w0; aD[i + 1] = w1; aD[i + 2] = life; aD[i + 3] = Math.random();
  }
  streak(kind, hx, hy, hz, hw, tx, ty, tz, tw, c, a, minPx = 1, seed = 0) {
    const i = this.streaks.slot() * 4; if (i < 0) return; const { aA, aB, aC, aD } = this.streaks.at;
    aA[i] = hx; aA[i + 1] = hy; aA[i + 2] = hz; aA[i + 3] = hw; aB[i] = tx; aB[i + 1] = ty; aB[i + 2] = tz; aB[i + 3] = tw; aC[i] = c[0];
    aC[i + 1] = c[1]; aC[i + 2] = c[2]; aC[i + 3] = a; aD[i] = kind; aD[i + 1] = seed; aD[i + 2] = minPx;
    aD[i + 3] = Math.hypot(hx - tx, hy - ty, hz - tz);
  }
  /** A torn plate on a real arc, trailing smoke along the path it is going to take. */
  chunk(x, y, z, vx, vy, vz, size, c, heat, smoky) {
    const ground = this.surface(x + vx * 0.6, z + vz * 0.6) + size * 0.15,
      land = (vy + Math.sqrt(Math.max(0.01, vy * vy + 44 * Math.max(0, y - ground)))) / 22, i = this.chunks.ring() * 4,
      { aP, aV, aS, aC } = this.chunks.at;
    aP[i] = x; aP[i + 1] = y; aP[i + 2] = z; aP[i + 3] = this.time; aV[i] = vx; aV[i + 1] = vy; aV[i + 2] = vz; aV[i + 3] = land + rnd(3, 7);
    aS[i] = size; aS[i + 1] = sway(14); aS[i + 2] = sway(14); aS[i + 3] = land; aC[i] = c[0]; aC[i + 1] = c[1]; aC[i + 2] = c[2]; aC[i + 3] = heat;
    if (smoky) for (let k = 0, n = this.by(4, 6, 9), px = x, py = y, pz = z, pt = 0; k < n; k++) {
      const t = ((k + 1) / n) * land, nx = x + vx * t, ny = y + vy * t - 11 * t * t, nz = z + vz * t;
      this.trail(px, py, pz, this.time + pt, nx, ny, nz, this.time + t, SOOT, 0.8, size * 0.35, size * 1.3, 1.5); px = nx; py = ny; pz = nz;
      pt = t;
    }
  }
  light(x, y, z, c, power, range, life) {
    if (!this.lit) return;
    let s = this.lights[0]; for (const q of this.lights) if (!q.l.visible) break; else if (q.t >= 1) { s = q; break; } else if (q.power * (1 - q.t) < s.power * (1 - s.t)) s = q;
    if (s.t < 1 && s.power * (1 - s.t) > power) return;
    s.t = 0; s.life = life; s.power = power; s.l.position.set(x, y, z); s.l.color.setRGB(c[0], c[1], c[2]); s.l.distance = range;
    s.l.intensity = power;
  }
  /** An additive line that lives for a moment: blink streaks, the pillar of a drop. */
  flashLine(kind, ax, ay, az, bx, by, bz, w, c, life, minPx = 1.5) {
    let f = this.fades[0]; for (const q of this.fades) if (q.t >= 1) { f = q; break; } else if (q.t > f.t) f = q;
    f.kind = kind; f.ax = ax; f.ay = ay; f.az = az; f.bx = bx; f.by = by; f.bz = bz; f.w = w; f.c = c; f.life = life; f.t = 0; f.px = minPx;
  }
  front(x, y, z, r, life, c) {
    const f = this.fronts.find(q => q.t >= 1) || this.fronts[0]; f.x = x; f.y = y; f.z = z; f.r = r; f.life = life; f.c = c; f.t = 0;
  }

  surface(x, z) { return Math.max(WATER, this.ctx.sim.map.heightAt(x, z)); }
  dustColor(x, z) { return this.ctx.sim.map.pans.some(c => Math.hypot(x - c.x, z - c.z) < c.r + 6) ? SALT : EARTH; }
  /** Detail for something this big at this place: 0 when off screen, less when far away or on a weak machine. */
  lod(x, y, z, r) {
    if (!this.ctx.inView(x, y, z, r)) return 0;
    const far = this.ctx.world.rig.far || 0;
    return this.by(0.42, 0.72, 1) * (far > 0.6 ? 0.45 : far > 0.35 ? 0.75 : 1);
  }
  shake(amount, x, z, reach) {
    const g = this.ctx.game; if (g?.settings?.shake === false) return;
    const c = this.ctx.camera.position, d = Math.hypot(c.x - x, c.z - z, c.y * 0.6), a = amount * clamp(1.25 - d / reach, 0, 1);
    if (a > 0.01) this.ctx.world.rig.shake?.(a);
  }

  // ---------------------------------------------------------------- explosions

  /** s = 1 is a tank. One call lays down flash, fireball, sparks, plates, smoke, dust ring and scorch. */
  explode(x, y, z, s, { violet = false, air = false, plates = 1, smoke = 1, colour = null } = {}) {
    const wet = !air && this.ctx.sim.map.heightAt(x, z) < WATER;
    if (!air && !wet) this.decal(SCORCH, x, z, s * 3.4, 55 + s * 25, HOT, 0.8);
    const k = this.lod(x, y, z, s * 12); if (!k) return;
    const F = this.fire, S = this.smoke, n = v => Math.max(1, Math.round(v * k)), q = Math.sqrt(s), tint = violet ? VIOLET_HOT : HOT,
      flash = violet ? VIOLET_HOT : AMBER_HOT, cy = y + s * 0.9;
    this.glow(x, cy, z, s * 8.5, 0.2, flash, 1); this.glow(x, cy, z, s * 4.2, 0.55, violet ? VIOLET_HOT : [2.4, 0.8, 0.18], 0.75);
    this.p(F, FLARE, x, cy, z, 0, 0, 0, 0.13, s * 7.5, s * 5, flash, 1, 0, 0);
    if (!air) this.decal(POOL, x, z, s * 11, 0.5, flash, 0.62);
    this.light(x, y + s * 3, z, violet ? [0.75, 0.4, 1] : [1, 0.62, 0.3], 95 * s * q, 26 + s * 18, 0.35 + s * 0.12);
    for (let i = n(7 + s * 4); i--;) {
      const a = rnd(TAU), u = rnd(0.1, 1), v = s * rnd(3, 8);
      this.p(F, FIRE, x + Math.cos(a) * s * 0.4, cy + rnd(s * 0.4), z + Math.sin(a) * s * 0.4, Math.cos(a) * v * (1 - u * 0.5),
        v * u * 1.05, Math.sin(a) * v * (1 - u * 0.5), rnd(0.55, 1.05) * (0.75 + 0.25 * q), s * 0.8, s * rnd(1.7, 2.7), tint, 0.95, 3.6,
        1.6, rnd(0.95, 1.25), rnd(0.07));
    }
    // second breath
    for (let i = n(4 + s * 1.6); i--;) this.p(F, FIRE, x + sway(s), cy + rnd(s * 1.2), z + sway(s), sway(s), rnd(2, 5) * q, sway(s),
      rnd(0.6, 1.1) * q, s * 0.6, s * rnd(1.4, 2.2), tint, 0.9, 2, 2.4, 1.05, rnd(0.1, 0.32));
    for (let i = n(12 + s * 7); i--;) {
      const a = rnd(TAU), v = rnd(9, 27) * q;
      this.p(F, SPARK, x, cy, z, Math.cos(a) * v, rnd(0.25, 1.1) * v, Math.sin(a) * v, rnd(0.35, 1), 0.07 + 0.05 * s, 0.03,
        violet ? VIOLET_HOT : [3.4, 1.7, 0.5], 1, 1.1, -26);
    }
    if (smoke) for (let i = n((8 + s * 4) * smoke); i--;) {
      const a = rnd(TAU), d = rnd(s * 0.8);
      this.p(S, PUFF, x + Math.cos(a) * d, cy + rnd(s), z + Math.sin(a) * d, Math.cos(a) * s * 1.6, rnd(2, 6) * q, Math.sin(a) * s * 1.6,
        rnd(2.2, 4.2) * (0.7 + 0.3 * q), s * 1.1, s * rnd(2.8, 4.8), i % 3 ? SOOT : ASH, 0.66, 1.5, rnd(0.8, 2.2), 0, rnd(0.08, 0.5));
    }
    if (!air) {
      const dust = wet ? BRINE : this.dustColor(x, z); this.decal(wet ? RIPPLE : DUST, x, z, s * 7.5, 0.85 + s * 0.12, dust, 0.85);
      for (let i = n(8 + s * 4); i--;) {
        const a = rnd(TAU), v = rnd(7, 14) * q;
        this.p(S, PUFF, x + Math.cos(a) * s, y + 0.3, z + Math.sin(a) * s, Math.cos(a) * v, rnd(0.4, 1.6), Math.sin(a) * v, rnd(0.9, 1.9),
          s * 0.6, s * rnd(1.5, 2.5), dust, 0.5, 2.6, 0.5, 0, rnd(0.05));
      }
    }
    if (plates) for (let i = Math.min(22, n((3 + s * 3.2) * plates)); i--;) {
      const a = rnd(TAU), v = rnd(4, 11) * q;
      this.chunk(x + sway(s * 0.6), cy, z + sway(s * 0.6), Math.cos(a) * v, rnd(8, 19) * q, Math.sin(a) * v,
        rnd(0.16, 0.42) * (0.7 + 0.45 * s), colour && i % 3 === 0 ? colour : [0.07, 0.065, 0.06], violet ? 0 : rnd(0.4, 1),
        i < 5 && s > 0.7);
    }
  }

  /** A commander or a reactor goes: whiteout, a front you can watch cross the field, a column that stays. */
  bigBlast(x, y, z, R, violet = false) {
    const F = this.fire, S = this.smoke, hot = violet ? [2.4, 1.3, 5] : [5, 3.6, 2], tint = violet ? VIOLET_HOT : HOT, s = R / 9,
      dust = this.dustColor(x, z), k = this.lod(x, y, z, R * 4);
    this.decal(BURN, x, z, R * 1.05, 200, violet ? VIOLET_HOT : [3.4, 1, 0.2], 0.92); this.shake(1, x, z, 260);
    if (!k) return;
    const n = v => Math.max(3, Math.round(v * k));
    this.glow(x, y + R * 0.3, z, R * 4.2, 0.42, hot, 0.9); this.glow(x, y + R * 0.35, z, R * 1.7, 1.5, hot, 0.7);
    this.p(F, FLARE, x, y + R * 0.3, z, 0, 0, 0, 0.4, R * 4, R * 2.4, hot, 1, 0, 0);
    this.decal(POOL, x, z, R * 3.2, 1.5, hot, 0.6);
    this.light(x, y + R * 0.7, z, violet ? [0.7, 0.4, 1] : [1, 0.72, 0.42], 7500 * (R / 34) ** 2, R * 7, 2.2);
    this.front(x, y, z, R * 1.7, 0.85, hot); this.decal(PULSE, x, z, R * 2.1, 1.1, hot, 0.9); this.decal(DUST, x, z, R * 2.4, 2.2, dust, 1);
    this.decal(DUST, x, z, R * 1.5, 3, dust, 0.8, 0.25);
    for (let i = n(46); i--;) {
      const a = rnd(TAU), v = R * rnd(0.6, 1.5);
      this.p(F, FIRE, x + sway(R * 0.1), y + rnd(R * 0.2), z + sway(R * 0.1), Math.cos(a) * v, rnd(0.1, 1.2) * R * 0.8, Math.sin(a) * v,
        rnd(1, 2), s * 1.6, s * rnd(3, 5), tint, 1, 3.4, 2, rnd(1.05, 1.4), rnd(0.12));
    }
    // the stem climbs
    for (let i = n(40); i--;) {
      const h = rnd();
      this.p(F, FIRE, x + sway(R * 0.13), y + h * R * 0.25, z + sway(R * 0.13), sway(2), R * (0.35 + 0.75 * h), sway(2), rnd(1.4, 2.6),
        s * 1.2, s * rnd(2.2, 3.6), tint, 0.95, 1.1, 1.5, rnd(1, 1.3), rnd(0.9));
    }
    // and opens
    for (let i = n(34); i--;) {
      const a = rnd(TAU), v = R * rnd(0.22, 0.42);
      this.p(S, PUFF, x + Math.cos(a) * R * 0.12, y + R * rnd(0.75, 1), z + Math.sin(a) * R * 0.12, Math.cos(a) * v, R * 0.1,
        Math.sin(a) * v, rnd(4.5, 7.5), s * 2, s * rnd(4.4, 6.6), i % 4 ? SOOT : ASH, 0.86, 0.9, 1.4, 0, rnd(0.7, 1.3));
    }
    for (let i = n(26); i--;) this.p(S, PUFF, x + sway(R * 0.16), y + rnd(R * 0.8), z + sway(R * 0.16), sway(1.5), rnd(2, 6), sway(1.5),
      rnd(4, 7), s * 1.4, s * rnd(3, 4.6), SOOT, 0.8, 0.8, 1.6, 0, rnd(0.5, 1.8));
    for (let i = n(54); i--;) {
      const a = (i / 54) * TAU + sway(0.1), v = R * rnd(1.9, 2.6);
      this.p(S, PUFF, x + Math.cos(a) * R * 0.2, y + 1, z + Math.sin(a) * R * 0.2, Math.cos(a) * v, rnd(1, 4), Math.sin(a) * v, rnd(2.2, 4),
        s * 1.2, s * rnd(2.6, 4), dust, 0.66, 1.5, 0.7, 0, rnd(0.12));
    }
    for (let i = n(80); i--;) {
      const a = rnd(TAU), v = rnd(24, 62);
      this.p(F, SPARK, x, y + 4, z, Math.cos(a) * v, rnd(0.3, 1.3) * v, Math.sin(a) * v, rnd(0.8, 2), 0.24, 0.08, hot, 1, 0.8, -24);
    }
    for (let i = n(26); i--;) {
      const a = rnd(TAU), v = rnd(9, 27);
      this.chunk(x + sway(3), y + 4, z + sway(3), Math.cos(a) * v, rnd(18, 36), Math.sin(a) * v, rnd(0.5, 1.5), [0.07, 0.065, 0.06], 1,
        i < 14);
    }
  }

  /** Something came down from orbit: a pillar of violet light, a hole in the salt, a ring of blown crystal. */
  dropImpact(e) {
    const d = DEFS[e.defId], s = clamp((d?.radius || 4) / 3, 0.6, 3.2), x = e.x, z = e.z, y = this.surface(x, z),
      dust = this.dustColor(x, z), F = this.fire, S = this.smoke;
    this.flashLine(PILLAR, x, y + 300, z, x, y - 1, z, 2.6 * s + 1.4, VIOLET_HOT, 1.5 + s * 0.55, 3);
    this.decal(BURN, x, z, s * 7.5, 90 + s * 40, VIOLET_HOT, 0.9); this.shake(0.3 + s * 0.24, x, z, 150 + s * 50);
    this.light(x, y + 9 * s, z, [0.68, 0.36, 1], 800 * s * s, 50 + 38 * s, 1.5 + s * 0.4);
    const k = this.lod(x, y, z, 26 * s); if (!k) return; const n = v => Math.max(2, Math.round(v * k));
    this.glow(x, y + s * 3, z, 17 * s, 0.4, VIOLET_HOT, 0.9); this.glow(x, y + s * 3, z, 8 * s, 1.6, VIOLET_HOT, 0.6);
    this.p(F, FLARE, x, y + 3 * s, z, 0, 0, 0, 0.35, 21 * s, 12 * s, VIOLET_HOT, 1, 0, 0);
    this.decal(POOL, x, z, 20 * s, 1.5, VIOLET_HOT, 0.7); this.decal(PULSE, x, z, 19 * s, 0.9, VIOLET_HOT, 1);
    this.decal(PULSE, x, z, 28 * s, 1.5, VIOLET_HOT, 0.6, 0.18); this.decal(DUST, x, z, 22 * s, 1.9, dust, 1);
    if (s > 1.2) this.front(x, y, z, 15 * s, 0.7, VIOLET_HOT);
    for (let i = n(34 + 12 * s); i--;) {
      const a = rnd(TAU), v = rnd(16, 34) * Math.sqrt(s);
      this.p(S, PUFF, x + Math.cos(a) * s * 1.6, y + 0.5, z + Math.sin(a) * s * 1.6, Math.cos(a) * v, rnd(1, 6), Math.sin(a) * v,
        rnd(1.8, 3.8), s, s * rnd(2.6, 4.2), dust, 0.72, 1.7, 0.7, 0, rnd(0.1));
    }
    // the crown of salt
    for (let i = n(18 + 8 * s); i--;) {
      const a = rnd(TAU);
      this.p(S, PUFF, x + Math.cos(a) * s * 3, y, z + Math.sin(a) * s * 3, Math.cos(a) * 5 * s, rnd(14, 30) * Math.sqrt(s),
        Math.sin(a) * 5 * s, rnd(2, 4), s * 0.8, s * rnd(2.4, 3.6), dust, 0.75, 1.9, -1.2, 0, rnd(0.12));
    }
    for (let i = n(40 + 14 * s); i--;) {
      const a = rnd(TAU), v = rnd(12, 40);
      this.p(F, i % 3 ? SPARK : SHARD, x, y + 1, z, Math.cos(a) * v, rnd(0.4, 1.4) * v, Math.sin(a) * v, rnd(0.7, 1.7),
        i % 3 ? 0.16 : 0.55 * Math.sqrt(s), i % 3 ? 0.05 : 0.3, i % 3 ? VIOLET_HOT : [1.7, 1.4, 2.4], 1, 1, -24, 0, 0, 5);
    }
    for (let i = Math.round(6 + 5 * s); i--;) {
      const a = rnd(TAU), v = rnd(6, 17);
      this.chunk(x, y + 1, z, Math.cos(a) * v, rnd(14, 27), Math.sin(a) * v, rnd(0.4, 0.95) * s,
        [dust[0] * 0.8, dust[1] * 0.8, dust[2] * 0.85], 0, false);
    }
    for (let i = n(26); i--;) this.p(F, EMBER, x + sway(8 * s), y + rnd(5), z + sway(8 * s), 0, rnd(2, 6), 0, rnd(2, 4), 0.28, 0.12,
      VIOLET_HOT, 0.9, 0.6, 0, 0, rnd(0.3, 1.8));
  }

  // ---------------------------------------------------------------- events

  /** `all` is the batch the event came in, so that a blast can take its colour from the death that caused it. */
  event(e, all) {
    switch (e.t) {
      case 'fire': return this._fire(e);
      case 'impact': return this._impact(e);
      case 'death': return this._death(e);
      case 'blast': {
        if (!this.ctx.seen(e.x, e.z) && !(e.radius > 25)) return;
        const violet = !!all && all.some(d => d?.t === 'death' && DEFS[d.defId]?.faction === 'forsworn' && Math.abs(d.x - e.x)
          + Math.abs(d.z - e.z) < 6);
        this.bigBlast(e.x, e.y ?? this.surface(e.x, e.z), e.z, e.radius || 24, violet); return;
      }
      case 'shieldDown': return this._break(e.id);
      case 'blink': return this._blink(e);
      case 'dropImpact': return this.dropImpact(e);
      case 'built': case 'upgraded': case 'producedUnit': case 'captured': return this._finished(e);
      default:
    }
  }

  _fire(e) {
    if (e.kind === 'beam' || !this.ctx.seen(e.x, e.z)) return;
    const u = this.ctx.sim.unit(e.unit), m = this.ctx.units.muzzle(e.unit, e.weapon | 0);
    let { x, y, z } = e, dx = e.dx || 0, dy = e.dy || 0, dz = e.dz ?? 1;
    if (e.kind === 'stomp') { this._stomp(e, u); return; }
    if (m) {
      x = m.x; y = m.y; z = m.z; dx = m.dx; dy = m.dy; dz = m.dz;
      const f = this.fires[this.fireHead = (this.fireHead + 1) % this.fires.length];
      f.x = e.x; f.y = e.y; f.z = e.z; f.ox = x - e.x; f.oy = y - e.y; f.oz = z - e.z; f.t = this.time;
    }
    const k = this.lod(x, y, z, 6); if (!k) return;
    const F = this.fire, S = this.smoke, n = v => Math.max(1, Math.round(v * k)), violet = e.owner === 3 || u?.owner === 3;
    const flash = (s, life = 0.09, c = AMBER_HOT) => {
      this.glow(x + dx * s * 0.4, y + dy * s * 0.4, z + dz * s * 0.4, s * 2.3, life * 1.4, c, 0.9);
      this.p(F, FLARE, x + dx * s * 0.5, y + dy * s * 0.5, z + dz * s * 0.5, 0, 0, 0, life, s * 2, s * 1.3, c, 1, 0, 0);
    };
    const jet = (count, s, speed, colour, a, life) => { for (let i = n(count); i--;) {
      const v = speed * rnd(0.3, 1);
      this.p(S, PUFF, x + dx * 0.4, y + dy * 0.4, z + dz * 0.4, dx * v + sway(1.4), dy * v + rnd(0.2, 1.4), dz * v + sway(1.4),
        life * rnd(0.7, 1.3), s * 0.5, s * rnd(1.4, 2.2), colour, a, 3.6, 0.8);
    } };
    const licks = (count, s, speed) => { for (let i = n(count); i--;) {
      const v = speed * rnd(0.4, 1);
      this.p(F, FIRE, x, y, z, dx * v + sway(1.5), dy * v + sway(1), dz * v + sway(1.5), rnd(0.1, 0.22), s * 0.4, s, HOT, 1, 5, 0, 1.2);
    } };
    switch (e.kind) {
      case 'mg': flash(0.75, 0.06); break;
      case 'flak': flash(1.1, 0.07); jet(1, 0.5, 5, ASH, 0.35, 0.7); break;
      case 'shell': flash(1.5); licks(3, 0.7, 12); jet(3, 0.8, 8, ASH, 0.45, 1); break;
      case 'heavyshell': {
        const b = u?.def.look || 1;               // a gun that was made bigger (data/tier2.js) says so
        flash(2.3 * b * b, 0.11 * b);
        licks(5 * b, 1.1 * b, 17); jet(5 * b * b, 1.2 * b, 12 * b, ASH, 0.5, 1.4 * b); this.light(x, y + 1, z, [1, 0.7, 0.4], 150 * b ** 4, 22 * b, 0.14 * b); this._kick(x, z, u, b * b);
        if (b > 1) this.shake(0.05, x, z, 60);
        break;
      }
      case 'arty': flash(2.4, 0.13);
      licks(5, 1.2, 15); jet(8, 1.5, 11, ASH, 0.62, 2.2); this._kick(x, z, u, 1.4);
      if (u?.def.domain === 'structure') {
        jet(8, 2.4, 20, ASH, 0.6, 2.8); flash(4.5, 0.16); this.light(x, y, z, [1, 0.7, 0.4], 900, 50, 0.22); this.shake(0.12, x, z, 90);
      } break;
      case 'missile': case 'aamissile': flash(1.3, 0.12);
      for (let i = n(4); i--;) {
        const v = rnd(3, 9);
        this.p(S, PUFF, x - dx, y - dy, z - dz, -dx * v + sway(2), Math.abs(dy) * -v * 0.3 + rnd(1.5), -dz * v + sway(2), rnd(1, 2), 0.6,
          rnd(1.4, 2.2), STEAM, 0.5, 2.6, 0.6);
      } break;
      case 'cannon': case 'breach': {
        const s = e.kind === 'breach' ? 2 : 1;
        flash(3 * s, 0.13 * s, violet ? VIOLET_HOT : AMBER_HOT); licks(7, 1.3 * s, 22); jet(4 * s, 1.3 * s, 14, ASH, 0.45, 1.3);
        this.p(F, RING, x + dx * 1.5, y + dy * 1.5, z + dz * 1.5, dx * 6, dy * 6, dz * 6, 0.22 * s, 0.5, 2.8 * s, AMBER_HOT, 0.8, 3, 0);
        this.light(x, y, z, [1, 0.75, 0.42], 420 * s * s, 32 * s, 0.18 * s); this._kick(x, z, u, 1.2 * s);
        if (s > 1) this.shake(0.25, x, z, 100);
        break;
      }
      case 'lance': flash(1.8, 0.14, VIOLET_HOT);
      for (let i = n(4); i--;) this.p(F, SPARK, x, y, z, dx * 16 + sway(7), dy * 16 + sway(7), dz * 16 + sway(7), 0.25, 0.09, 0.04,
        VIOLET_HOT, 1, 3, 0);
      break;
      case 'needle': flash(1.1, 0.1, VIOLET_HOT); break;
      case 'bomb': break;
      default: flash(1.2);
    }
  }
  // big guns lift dust off the ground under them
  _kick(x, z, u, s) {
    const k = this.lod(x, 0, z, 60) ? 1 : 0;
    if (!k || !u || u.alt > 1 || u.def.height > 12) return;
    const y = this.surface(x, z);
    for (let i = this.by(2, 4, 5); i--;) {
      const a = rnd(TAU);
      this.p(this.smoke, PUFF, x + Math.cos(a), y + 0.2, z + Math.sin(a), Math.cos(a) * 6 * s, 0.5, Math.sin(a) * 6 * s, rnd(0.8, 1.5),
        0.5 * s, 1.5 * s, this.dustColor(x, z), 0.36, 3, 0.4);
    }
  }
  _stomp(e, u) {
    const x = u ? u.x : e.x, z = u ? u.z : e.z, y = this.surface(x, z), dust = this.dustColor(x, z);
    this.shake(0.6, x, z, 170); this.decal(SCORCH, x, z, 8, 80, HOT, 0.6); const k = this.lod(x, y, z, 26); if (!k) return;
    this.decal(DUST, x, z, 20, 1.3, dust, 1); this.decal(PULSE, x, z, 15, 0.7, VIOLET_HOT, 0.8);
    for (let i = Math.round(34 * k); i--;) {
      const a = rnd(TAU), v = rnd(13, 25);
      this.p(this.smoke, PUFF, x + Math.cos(a) * 4, y + 0.4, z + Math.sin(a) * 4, Math.cos(a) * v, rnd(1, 6), Math.sin(a) * v,
        rnd(1.4, 2.7), 1.4, rnd(3, 5), dust, 0.62, 2, 0.5);
    }
    for (let i = 9; i--;) {
      const a = rnd(TAU), v = rnd(8, 16);
      this.chunk(x + Math.cos(a) * 4, y + 0.5, z + Math.sin(a) * 4, Math.cos(a) * v, rnd(9, 20), Math.sin(a) * v, rnd(0.4, 1),
        [dust[0] * 0.7, dust[1] * 0.7, dust[2] * 0.7], 0, false);
    }
  }

  _impact(e, late = false) {
    // a shell the eye can follow flies its last piece too, and the flash waits for it, one tick at most: see _shots and _arrive
    const shot = late ? null : this.shots.get(e.shot), p = shot?.p;
    if (shot?.look.ball) { shot.end = e; shot.part = clamp(Math.hypot(p.x - p.px, p.z - p.pz) / (Math.hypot(p.vx, p.vz) * 0.1 || 1), 0.02, 1); this.ends.push(p); return; }
    if (!this.ctx.seen(e.x, e.z)) return;
    const { x, z } = e, y = Number.isFinite(e.y) ? e.y : this.surface(x, z), violet = e.owner === 3 && e.kind !== 'mg', splash = e.splash || 0;
    if (e.hit === 'shield') return this._shieldHit(e, x, y, z, splash);
    const ground = this.surface(x, z), wet = this.ctx.sim.map.heightAt(x, z) < WATER, high = y > ground + 5;
    const k = this.lod(x, y, z, 5 + splash * 2);
    const F = this.fire, S = this.smoke, n = v => Math.max(1, Math.round(v * k)), hot = violet ? VIOLET_HOT : AMBER_HOT;
    if (e.hit === 'water' || (wet && e.hit === 'ground')) { if (k) this._splash(x, z, Math.max(0.6, splash * 0.35), n); return; }
    if (e.kind === 'arty' || e.kind === 'bomb' || e.kind === 'breach' || (e.kind === 'missile' && splash > 3)) {
      const s = clamp(splash / 5.5, 0.7, 2.2) * (e.kind === 'missile' ? 0.75 : 1);
      this.explode(x, high ? y : ground, z, s, { violet, air: high, plates: 0.35, smoke: 0.8 });
      // earth thrown up
      if (k && !high) {
        const d = this.dustColor(x, z);
        for (let i = n(9 + 6 * s); i--;) this.p(S, PUFF, x + sway(s), ground, z + sway(s), sway(4 * s), rnd(8, 21) * Math.sqrt(s),
          sway(4 * s), rnd(0.9, 1.9), s * 0.6, s * rnd(1.5, 2.4), d, 0.7, 2, -3);
        for (let i = n(12 * s); i--;) this.p(S, CLOD, x, ground + 0.4, z, sway(9 * s), rnd(8, 24), sway(9 * s), rnd(0.6, 1.3), 0.14 * s,
          0.1, [d[0] * 0.5, d[1] * 0.5, d[2] * 0.5], 1, 0.4, -24);
      }
      if (s > 1.3) this.shake(0.13 * s, x, z, 80);
      return;
    }
    if (!k) { if (e.hit === 'ground' && splash > 1) this.decal(SCORCH, x, z, 1.8, 40, HOT, 0.6); return; }
    if (e.kind === 'flak' || e.kind === 'aamissile') { // an air burst: a hard flash and a black flower that hangs there
      const s = e.kind === 'flak' ? 0.85 : 1.25;
      this.glow(x, y, z, 4.6 * s, 0.13, AMBER_HOT, 0.9);
      for (let i = n(5); i--;) this.p(F, FIRE, x, y, z, sway(6), sway(6), sway(6), rnd(0.25, 0.45), 0.5 * s, 1.5 * s, HOT, 0.95, 4, 0, 1.1);
      for (let i = n(4); i--;) this.p(S, PUFF, x + sway(0.8), y + sway(0.8), z + sway(0.8), sway(1.5), sway(1), sway(1.5), rnd(1.3, 2.6),
        0.9 * s, rnd(1.8, 2.8) * s, SOOT, 0.66, 1.6, 0.2, 0, rnd(0.08));
      for (let i = n(7); i--;) this.p(F, SPARK, x, y, z, sway(20), sway(20), sway(20), rnd(0.2, 0.45), 0.08, 0.03, AMBER_HOT, 1, 2, -8);
      return;
    }
    const s = { mg: 0.32, shell: 0.75, heavyshell: splash > 3 ? 1.75 : 1.15, cannon: 1.35, missile: 1, lance: 0.95, needle: 0.5 }[e.kind] || 0.7,
      metal = e.hit === 'unit';
    this.glow(x, y, z, s * 3.6, 0.13, hot, 0.95); if (s > 0.6) this.p(F, FLARE, x, y, z, 0, 0, 0, 0.09, s * 3, s * 2, hot, 0.9, 0, 0);
    for (let i = n(metal ? 5 + 7 * s : 2 + 3 * s); i--;) {
      const a = rnd(TAU), v = rnd(7, 21) * (0.6 + 0.4 * s);
      this.p(F, SPARK, x, y, z, Math.cos(a) * v, rnd(0, 1.1) * v, Math.sin(a) * v, rnd(0.18, 0.55), 0.07 + 0.03 * s, 0.03, hot, 1, 1.4,
        -26);
    }
    if (s >= 0.7) for (let i = n(3 + 3 * s); i--;) this.p(F, FIRE, x, y, z, sway(5 * s), rnd(1, 6) * s, sway(5 * s), rnd(0.25, 0.55),
      s * 0.5, s * rnd(1.1, 1.7), violet ? VIOLET_HOT : HOT, 0.95, 4, 1, 1.12);
    if (!metal) {
      const d = this.dustColor(x, z);
      if (s > 0.6) this.decal(SCORCH, x, z, s * 1.9, 40, HOT, 0.62);
      for (let i = n(2 + 5 * s); i--;) this.p(S, PUFF, x + sway(0.4), ground + 0.2, z + sway(0.4), sway(3 * s), rnd(3, 10) * s, sway(3 * s),
        rnd(0.6, 1.3), s * 0.45, s * rnd(1.2, 2), d, 0.55, 2.6, -1);
      if (s > 0.6) for (let i = n(4 * s); i--;) this.p(S, CLOD, x, ground + 0.2, z, sway(6), rnd(5, 13), sway(6), rnd(0.4, 0.8), 0.09, 0.06,
        [d[0] * 0.5, d[1] * 0.5, d[2] * 0.5], 1, 0.5, -24);
      const up = this.ctx.sim.dodge && !high && SHELLS[e.kind]?.earth;                            // a miss is worth seeing: earth stands up where it went in
      if (up) {
        for (let i = n(5 * up); i--;) this.p(S, PUFF, x + sway(0.3), ground + 0.2, z + sway(0.3), sway(1.6), rnd(6, 15) * Math.sqrt(up), sway(1.6), rnd(0.7, 1.3), 0.4 * up,
          rnd(1, 1.6) * up, d, 0.75, 2.2, -5);
        for (let i = n(6 * up); i--;) this.p(S, CLOD, x, ground + 0.3, z, sway(5), rnd(9, 18), sway(5), rnd(0.6, 1.1), 0.13 * up, 0.08, [d[0] * 0.45, d[1] * 0.45, d[2] * 0.45], 1, 0.4, -24);
      }
    }
    else if (s >= 0.7) for (let i = n(2 * s); i--;) this.p(S, PUFF, x, y, z, sway(1.5), rnd(1, 3), sway(1.5), rnd(0.8, 1.6), s * 0.5,
      s * 1.6, SOOT, 0.5, 2, 1);
  }
  _splash(x, z, s, n) {
    const y = WATER; this.decal(RIPPLE, x, z, 7 * s, 1.8, BRINE, 0.8);
    for (let i = n(8 + 6 * s); i--;) this.p(this.smoke, PUFF, x + sway(s * 0.5), y, z + sway(s * 0.5), sway(3 * s),
      rnd(8, 20) * Math.sqrt(s), sway(3 * s), rnd(0.8, 1.5), 0.4 * s, rnd(1, 1.7) * s, BRINE, 0.6, 1.4, -9);
    for (let i = n(10); i--;) this.p(this.smoke, CLOD, x, y, z, sway(8), rnd(8, 18), sway(8), rnd(0.5, 1), 0.08, 0.05, [0.6, 0.75, 0.75],
      0.8, 0.3, -24);
  }

  _death(e) {
    const d = DEFS[e.defId]; if (!d) return;
    const rec = this.ctx.units.recs.get(e.id), seen = e.owner === this.ctx.me || this.ctx.seen(e.x, e.z), violet = d.faction === 'forsworn';
    if (!seen) return;
    const x = e.x, z = e.z, y = Number.isFinite(e.y) ? e.y : this.surface(x, z), c = this.ctx.teamColor(e.owner),
      colour = [c.r * 0.55, c.g * 0.55, c.b * 0.55], alt = y - this.surface(x, z);
    if (d.domain === 'air' && alt > 4 && rec) {
      this.explode(x, y, z, d.radius / 3, { air: true, smoke: 0.6, plates: 0.7, colour });
      if (this.ctx.units.dropCorpse(rec, e.owner)) return;
    }
    const s = d.domain === 'structure' ? 0.9 + d.footprint * 0.5 : d.experimental ? 5 : d.radius / 2.3 * (d.tier === 2 ? 1.15 : 1);
    if (violet && !d.experimental && d.domain !== 'structure') return this._unmake(x, y, z, d, s);
    this.explode(x, y, z, Math.min(3.4, s), { violet, colour, plates: d.domain === 'structure' ? 1.6 : 1, air: alt > 4 });
    if (d.domain === 'structure') { // a building goes in stages
      const r = d.radius * 0.7;
      for (let i = 0; i < 2 + d.footprint; i++) this._later(x + sway(r), y + rnd(0.2, 0.6) * d.height, z + sway(r), rnd(0.6, 1.2),
        0.15 + i * rnd(0.12, 0.24), violet);
    }
    if (s > 1.6) this.shake(0.12 * s, x, z, 110);
  }
  // A smaller fireball scheduled for later. Everything is laid down now with a future birth time.
  _later(x, y, z, s, delay, violet) {
    const k = this.lod(x, y, z, s * 8); if (!k) return; const tint = violet ? VIOLET_HOT : HOT;
    this.glow(x, y, z, s * 6, 0.2, violet ? VIOLET_HOT : AMBER_HOT, 0.95, delay);
    for (let i = Math.round(7 * k); i--;) this.p(this.fire, FIRE, x, y, z, sway(6 * s), rnd(1, 8) * s, sway(6 * s), rnd(0.5, 0.9), s * 0.6,
      s * rnd(1.5, 2.3), tint, 0.95, 3.4, 1.6, 1.15, delay + rnd(0.06));
    for (let i = Math.round(9 * k); i--;) this.p(this.fire, SPARK, x, y, z, sway(18), rnd(4, 20), sway(18), rnd(0.4, 0.9), 0.1, 0.04,
      violet ? VIOLET_HOT : [3.4, 1.7, 0.5], 1, 1, -26, 0, delay);
    for (let i = Math.round(4 * k); i--;) this.p(this.smoke, PUFF, x, y, z, sway(2), rnd(3, 6), sway(2), rnd(2, 4), s, s * rnd(2.4, 3.6),
      SOOT, 0.76, 1.4, 1.5, 0, delay + rnd(0.1, 0.4));
  }
  // The remade do not burn. They come apart into light and ash.
  _unmake(x, y, z, d, s) {
    const h = d.height;
    this.decal(BURN, x, z, 3.2 * s, 45, VIOLET_HOT, 0.7);
    const k = this.lod(x, y, z, 14);
    if (!k) return;
    const n = v => Math.max(2, Math.round(v * k));
    this.glow(x, y + h * 0.5, z, 9 * s, 0.35, VIOLET_HOT, 1);
    this.p(this.fire, RING, x, y + h * 0.5, z, 0, 0, 0, 0.45, 0.6, 7 * s, VIOLET_HOT, 1, 0, 0);
    this.decal(PULSE, x, z, 8 * s, 0.7, VIOLET_HOT, 0.9); this.light(x, y + 4, z, [0.7, 0.4, 1], 420, 34, 0.5);
    for (let i = n(22); i--;) this.p(this.fire, SHARD, x + sway(0.8), y + rnd(h), z + sway(0.8), sway(9), rnd(1, 11), sway(9),
      rnd(0.6, 1.4), rnd(0.25, 0.6), 0.1, [1.9, 1.5, 2.8], 1, 1.2, -12, 0, rnd(0.12), 6);
    for (let i = n(18); i--;) this.p(this.fire, EMBER, x + sway(1), y + rnd(h), z + sway(1), sway(2), rnd(2, 7), sway(2), rnd(1, 2.4), 0.26,
      0.08, VIOLET_HOT, 1, 1, 0.8);
    for (let i = n(8); i--;) this.p(this.smoke, PUFF, x + sway(0.8), y + rnd(h * 0.8), z + sway(0.8), sway(2), rnd(0.5, 2), sway(2),
      rnd(1.6, 3), 0.8, rnd(1.8, 2.8), [0.2, 0.17, 0.24], 0.7, 1.4, 0.6);
  }

  _blink(e) {
    const a = this.ctx.seen(e.x0, e.z0), b = this.ctx.seen(e.x1, e.z1); if (!a && !b) return;
    const y0 = this.surface(e.x0, e.z0), y1 = this.surface(e.x1, e.z1), dx = e.x1 - e.x0, dz = e.z1 - e.z0;
    for (let i = 0; i < 5; i++) {
      const o = i * 1.3 + 0.6, j = sway(0.7), q = sway(0.7);
      this.flashLine(TRACER, e.x0 + j, y0 + o, e.z0 + q, e.x1 + j, y1 + o, e.z1 + q, 0.4 + rnd(0.3), VIOLET_HOT, 0.22 + i * 0.05, 1.2);
    }
    for (const [x, y, z, out] of [[e.x0, y0, e.z0, 0], [e.x1, y1, e.z1, 1]]) {
      const k = this.lod(x, y, z, 9); if (!k) continue;
      this.glow(x, y + 3, z, 9, 0.28, VIOLET_HOT, 0.95);
      this.p(this.fire, RING, x, y + 3, z, 0, 0, 0, 0.35, out ? 0.6 : 5, out ? 6 : 0.4, VIOLET_HOT, 1, 0, 0);
      this.decal(PULSE, x, z, 6.5, 0.5, VIOLET_HOT, 0.8);
      for (let i = Math.round(12 * k); i--;) this.p(this.fire, EMBER, x + sway(1.4), y + rnd(6), z + sway(1.4),
        dx * 0.1 * (out ? 1 : 0.5) + sway(2), rnd(1, 3), dz * 0.1 * (out ? 1 : 0.5) + sway(2), rnd(0.5, 1.2), 0.24, 0.06, VIOLET_HOT, 1,
        1.6, 0);
    }
  }

  _finished(e) {
    const r = this.ctx.units.recs.get(e.id); if (!r || r.vis !== 3 || !this.lod(r.x, r.y, r.z, 12)) return;
    const won = e.t === 'captured', c = this.ctx.teamColor(won ? e.to : r.owner), t = [c.r * 1.8 + 0.25, c.g * 1.8 + 0.25, c.b * 1.8 + 0.25], s = r.def.radius;
    this.decal(PULSE, r.x, r.z, s * 2.3, 0.8, t, e.t === 'producedUnit' ? 0.5 : 0.95); if (won) this.decal(PULSE, r.x, r.z, s * 3.4, 1.3, t, 0.7, 0.12); else if (r.def.domain !== 'structure') return;
    if (e.t === 'upgraded' && this.ctx.sim.tier2) this._opened(r, t, s);
    this.glow(r.x, r.y + r.model.height * 0.5, r.z, s * 2.6, 0.5, t, 0.5);
    for (let i = this.by(7, 12, 16); i--;) this.p(this.fire, EMBER, r.x + sway(s), r.y + rnd(r.model.height), r.z + sway(s), 0, rnd(2, 6),
      0, rnd(0.8, 1.6), 0.2, 0.08, t, 1, 0.8, 0);
  }

  /** A building became a bigger one: the ground shakes, dust rolls out from under its walls, and its lights go on. */
  _opened(r, t, s) {
    const { x, z } = r, y = this.surface(x, z), dust = this.dustColor(x, z), top = r.y + r.model.height;
    this.shake(0.3, x, z, 130); this.decal(DUST, x, z, s * 2.6, 1.6, dust, 1); this.decal(PULSE, x, z, s * 4, 1.3, t, 1, 0.12);
    this.light(x, top + 3, z, [1, 0.8, 0.5], 1100, 70, 0.9); this.glow(x, r.y + r.model.height * 0.6, z, s * 4.5, 0.7, t, 0.8);
    for (let i = this.by(14, 26, 40); i--;) {
      const a = rnd(TAU), v = rnd(7, 15), c = Math.cos(a), q = Math.sin(a);
      this.p(this.smoke, PUFF, x + c * s, y + 0.4, z + q * s, c * v, rnd(0.6, 2.6), q * v, rnd(1.2, 2.4), 1.1, rnd(2.4, 4), dust, 0.6, 2.2, 0.4);
    }
    for (let i = this.by(10, 20, 34); i--;) this.p(this.fire, SPARK, x + sway(s * 0.7), top - rnd(2), z + sway(s * 0.7), sway(9), rnd(5, 17), sway(9), rnd(0.6, 1.4), 0.11, 0.04, [3.4, 1.9, 0.7], 1, 0.8, -16);
  }

  // ---------------------------------------------------------------- shields

  _dome(r) { return r.dome || (r.dome = { level: r.unit.shieldUp ? 1 : 0, hits: new Float32Array(12).fill(-9), next: 0, seed: Math.random() }); }
  _shieldHit(e, x, y, z, splash) {
    let best = null, gap = 7;
    for (const r of this.ctx.units.recs.values()) {
      const R = r.def.shield?.radius;
      if (!R || !r.shown || r.owner === e.owner) continue;
      const d = Math.abs(Math.hypot(x - r.x, y - r.y, z - r.z) - R);
      if (d < gap) { gap = d; best = r; }
    }
    const s = clamp(0.6 + splash * 0.12 + (e.kind === 'mg' || e.kind === 'needle' ? -0.3 : 0.2), 0.3, 1.8);
    if (best) {
      const D = this._dome(best), R = best.def.shield.radius, i = D.next * 4, l = Math.hypot(x - best.x, y - best.y, z - best.z) || 1;
      D.next = (D.next + 1) % 3; D.hits[i] = (x - best.x) / l; D.hits[i + 1] = (y - best.y) / l; D.hits[i + 2] = (z - best.z) / l;
      D.hits[i + 3] = this.time; x = best.x + D.hits[i] * R; y = best.y + D.hits[i + 1] * R; z = best.z + D.hits[i + 2] * R;
    }
    const k = this.lod(x, y, z, 5); if (!k) return; const c = [0.9, 1.7, 2.9];
    this.glow(x, y, z, 4.4 * s, 0.22, c, 0.9); this.p(this.fire, FLARE, x, y, z, 0, 0, 0, 0.1, 3 * s, 2 * s, [2, 2.4, 3], 0.9, 0, 0);
    for (let i = Math.round(6 * k * s); i--;) this.p(this.fire, SPARK, x, y, z, sway(13), sway(13), sway(13), rnd(0.2, 0.45), 0.08, 0.03, c,
      1, 2, -9);
  }
  _break(id) {
    const r = this.ctx.units.recs.get(id), R = r?.def.shield?.radius; if (!R) return;
    if (!r.shown || !this.lod(r.x, r.y, r.z, R)) return;
    const c = this.ctx.teamColor(r.owner), t = [0.25 + c.r * 1.5, 0.4 + c.g * 1.5, 0.6 + c.b * 1.5],
      n = Math.round(this.by(34, 64, 90) * clamp(R / 22, 0.7, 1.3));
    for (let i = 0; i < n; i++) {
      const a = rnd(TAU), h = rnd(), q = Math.sqrt(1 - h * h), nx = Math.cos(a) * q, nz = Math.sin(a) * q;
      this.p(this.fire, SHARD, r.x + nx * R, r.y + h * R, r.z + nz * R, nx * rnd(1, 7), rnd(-1, 4), nz * rnd(1, 7), rnd(0.7, 1.7),
        rnd(0.4, 1.3), 0.2, t, 1, 0.9, -11, 0, h * 0.14, 5);
    }
    this.glow(r.x, r.y + R * 0.35, r.z, R * 1.5, 0.35, t, 0.55); this.decal(PULSE, r.x, r.z, R * 1.25, 0.8, t, 0.9);
  }

  // ---------------------------------------------------------------- called by the units view

  /** Dust, smoke and fire that belong to a living unit. */
  ambient(r, u, dt) {
    const d = r.def; if ((this.ctx.world.rig.far || 0) > 0.62) return;
    const hp = u.hp / (u.maxHp || 1), k = this.by(0.5, 0.8, 1);
    if (d.domain === 'land' && !d.legs && r.moved > 2) {
      r.dust += r.moved * dt * k;
      if (r.dust > 1.7) {
        r.dust = 0;
        if (this.ctx.inView(r.x, r.y, r.z, 5)) {
          const way = r.h + (u.mv?.slip || 0), s = Math.sin(way), c = Math.cos(way), o = sway(d.radius * 0.6), w = d.radius / 2.3,      // behind it, also when it backs up
            wet = this.ctx.sim.map.heightAt(r.x, r.z) < WATER + 0.1;
          this.p(this.smoke, PUFF, r.x - s * d.radius + c * o, r.y + 0.25, r.z - c * d.radius - s * o, -s * 1.2 + sway(0.5), 0.6,
            -c * 1.2 + sway(0.5), rnd(1, 1.9), 0.45 * w, rnd(1.3, 2.1) * w, wet ? BRINE : this.dustColor(r.x, r.z), 0.34, 1.6, 0.35);
        }
      }
    }
    if (d.tags?.includes('boss')) {
      r.dust += dt;
      if (r.dust > 0.09 / k) {
        r.dust = 0;
        if (this.ctx.inView(r.x, r.y, r.z, 30)) {
          const a = rnd(TAU), q = rnd(3, 10);
          this.p(this.fire, EMBER, r.x + Math.cos(a) * q, r.y + rnd(r.model.height), r.z + Math.sin(a) * q, 0, rnd(1, 3.4), 0, rnd(1.5, 3),
            0.24, 0.08, VIOLET_HOT, 0.85, 0.5, 0);
        }
      }
    }
    if (hp < 0.55 && u.built >= 1) {
      const big = d.domain === 'structure', rate = (0.55 - hp) * (big ? 11 : 8) * k; r.smoke += rate * dt;
      if (r.smoke > 1) {
        r.smoke -= 1; if (r.smoke > 1) r.smoke = 0; if (!this.ctx.inView(r.x, r.y, r.z, d.radius + 8)) return;
        // a structure catches fire in more and more places; a vehicle burns from one
        const S = r.model.spots, open = big ? 1 + Math.floor((0.55 - hp) * 11) : 1,
          i = (Math.floor(rnd(Math.min(open, S.length / 3))) + (big ? 0 : Math.floor(r.seed * 3))) % (S.length / 3) * 3;
        const hs = Math.sin(r.h), hc = Math.cos(r.h), x = r.x + S[i] * hc + S[i + 2] * hs, z = r.z - S[i] * hs + S[i + 2] * hc,
          y = r.y + S[i + 1], s = big ? 1.1 : clamp(d.radius / 2.6, 0.6, 2.4), violet = d.faction === 'forsworn';
        this.p(this.smoke, PUFF, x, y + 0.4, z, sway(0.6), rnd(1.8, 3.4), sway(0.6), rnd(1.8, 3.4), 0.55 * s, rnd(1.8, 2.9) * s,
          violet ? [0.16, 0.12, 0.2] : hp < 0.3 ? SOOT : ASH, 0.62, 0.7, 1);
        if (hp < 0.36) for (let j = big ? 2 : 1; j--;) this.flame(x + sway(0.2 * s), y - 0.15, z + sway(0.2 * s), rnd(0.9, 1.35) * s, violet, 1);
        if (big && hp < 0.3 && Math.random() < 0.25) this.p(this.fire, EMBER, x, y, z, sway(1), rnd(3, 6), sway(1), rnd(1, 2.2), 0.16, 0.06,
          [3.2, 1.3, 0.3], 1, 0.7, 0);
      }
    }
  }
  /** Welders at the edge of what has risen so far, all round the building. */
  raising(r, u, next, dt) {
    if (!dt || !this.lod(r.x, r.y, r.z, 12)) return;
    const s = r.def.radius * 0.8, y = r.y + next.height * clamp(u.upgrading, 0.04, 1);
    if (Math.random() > dt * this.by(4, 8, 12) * Math.max(0.2, u.eff ?? 1)) return;
    const side = Math.random() < 0.5, x = r.x + (side ? (Math.random() < 0.5 ? -s : s) : sway(s)), z = r.z + (side ? sway(s) : Math.random() < 0.5 ? -s : s);
    this.glow(x, y, z, 2.4, 0.14, [2.2, 2.3, 2.6], 0.9);
    for (let i = this.by(3, 5, 7); i--;) this.p(this.fire, SPARK, x, y, z, sway(5), rnd(1, 6), sway(5), rnd(0.4, 0.9), 0.08, 0.03, [3.2, 2, 0.9], 1, 0.8, -16);
  }
  footfall(r, side) {
    const d = r.def, s = d.radius / 3, o = side ? 1 : -1, x = r.x + Math.cos(r.h) * o * d.radius * 0.4 + Math.sin(r.h) * d.radius * 0.35,
      z = r.z - Math.sin(r.h) * o * d.radius * 0.4 + Math.cos(r.h) * d.radius * 0.35, y = this.surface(x, z), k = this.lod(x, y, z, 10);
    if (!k) return;
    const c = this.dustColor(x, z);
    for (let i = Math.round((3 + 4 * s) * k); i--;) {
      const a = rnd(TAU), v = rnd(3, 7) * Math.sqrt(s);
      this.p(this.smoke, PUFF, x, y + 0.2, z, Math.cos(a) * v, rnd(0.3, 1.2), Math.sin(a) * v, rnd(0.9, 1.7), 0.4 * s, rnd(1.1, 1.8) * s, c,
        0.42, 2.8, 0.3);
    }
    if (d.experimental) { this.decal(DUST, x, z, 8, 0.9, c, 0.6); this.decal(SCORCH, x, z, 2.6, 26, HOT, 0.34); this.shake(0.1, x, z, 95); }
  }
  smoulder(r, w, dt) {
    if ((this.ctx.world.rig.far || 0) > 0.6) return;
    const d = r.def, cool = 1 - r.age / 40;
    r.smoke += dt * (1.2 + 3.4 * cool * cool) * this.by(0.45, 0.75, 1);
    if (r.smoke < 1) return; r.smoke = 0; if (!this.ctx.inView(w.x, w.y, w.z, d.radius + 6)) return;
    const s = clamp(d.radius / 2.6, 0.6, 2.2), x = w.x + sway(d.radius * 0.45), z = w.z + sway(d.radius * 0.45),
      y = this.surface(w.x, w.z) + r.model.height * 0.3, violet = d.faction === 'forsworn';
    this.p(this.smoke, PUFF, x, y + 0.5, z, sway(0.4), rnd(1.4, 2.8), sway(0.4), rnd(2, 4), 0.6 * s, rnd(1.8, 3) * s,
      r.age < 14 ? SOOT : ASH, 0.6 * (0.35 + 0.65 * cool), 0.6, 0.9);
    // up to three fires that stay where they are and burn down
    if (r.age < 16) for (let i = 3; i--;) {
      const a = r.seed * 50 + i * 2.2, q = d.radius * (0.18 + 0.14 * i), low = 1 - r.age / 17;
      if (i * 0.3 < low) this.flame(w.x + Math.cos(a) * q, y - r.model.height * 0.1, w.z + Math.sin(a) * q,
        (1.5 - i * 0.28) * s * (0.45 + 0.55 * low), violet, 0.75 + 0.4 * low);
    }
  }
  flame(x, y, z, size, violet, heat) {
    this.p(this.fire, FLAME, x, y, z, 0, 0, 0, rnd(0.55, 0.95), size * 0.85, size, violet ? VIOLET_HOT : HOT, rnd(1), 0, 0, heat, 0, 0);
  }
  falling(c, dt) {
    c.smoke += dt;
    if (c.smoke < 0.045) return;
    c.smoke = 0;
    this.p(this.smoke, PUFF, c.x, c.y, c.z, sway(1), 0.5, sway(1), rnd(1.3, 2.2), 0.7, rnd(1.8, 2.6), SOOT, 0.75, 1, 0.5);
    this.p(this.fire, FIRE, c.x, c.y, c.z, c.vx * 0.4 + sway(1), sway(1), c.vz * 0.4 + sway(1), rnd(0.3, 0.6), 0.8, 1.4, HOT, 1, 1.4, 1,
      1.15);
  }
  crash(x, y, z, d) { this.explode(x, y, z, clamp(d.radius / 2.1, 0.8, 1.8), { plates: 0.8 }); }

  // ---------------------------------------------------------------- frame

  begin(fxDt) { this.time += fxDt; this.dt = fxDt; this.streaks.begin(); this.domes.begin(); this.nBolt = 0; }

  update(alpha) {
    const { ctx } = this, { sim, world, camera } = ctx, dt = this.dt;
    this.u.uTime.value = this.time; this.u.uPx.value = ctx.pxAt1;
    const sun = world.sun;
    if (sun?.position) {
      this.v.copy(sun.position);
      if (sun.target?.position) this.v.sub(sun.target.position);
      if (this.v.lengthSq() < 1e-6) this.v.set(-1, 1, -1);
      this.v.normalize(); this.u.uSunW.value.copy(this.v); this.u.uSun.value.copy(this.v).transformDirection(camera.matrixWorldInverse);
    }
    if (this.tick !== sim.tickNo) { this.tick = sim.tickNo; this._tickShots(); this._tickBeams(); }
    this._shots(alpha); this._beams(alpha, dt); this._units(dt);
    for (const f of this.fades) if (f.t < 1) {
      f.t += dt / f.life;
      const q = Math.max(0, 1 - f.t), a = f.kind === PILLAR ? Math.min(1, q * 1.6) : q;
      this.streak(f.kind, f.ax, f.ay, f.az, f.w * (f.kind === PILLAR ? 0.35 + 0.65 * q * q : q), f.bx, f.by, f.bz,
        f.w * (f.kind === PILLAR ? 0.35 + 0.65 * q * q : q * 0.3), f.c, a, f.px, 0.3);
    }
    for (const f of this.fronts) if (f.t < 1) {
      f.t += dt / f.life;
      const e = 1 - (1 - Math.min(1, f.t)) ** 2.4;
      this._sphere(f.x, f.y, f.z, f.r * (0.1 + 0.9 * e), f.c, Math.max(0, 1 - f.t) * 0.9, 1, 0, 1, null);
    }
    for (const s of this.lights) {
      if (s.t < 1) { s.t += dt / s.life; const q = Math.max(0, 1 - s.t); s.l.intensity = s.power * q * q; } else s.l.intensity = 0;
    }
    this.streaks.end(); this.domes.end();
    for (const l of [this.scars, this.earth, this.smoke, this.fire, this.trails, this.chunks]) l.flush();
    const B = this.bolts;
    B.count = this.nBolt; B.visible = this.nBolt > 0;
    if (this.nBolt) {
      B.instanceMatrix.clearUpdateRanges(); B.instanceMatrix.addUpdateRange(0, this.nBolt * 16); B.instanceMatrix.needsUpdate = true;
      this.boltCol.clearUpdateRanges(); this.boltCol.addUpdateRange(0, this.nBolt * 3); this.boltCol.needsUpdate = true;
    }
  }

  // Once per sim tick: meet new shots, hang smoke behind the ones that make it, forget the rest.
  _tickShots() {
    const { sim } = this.ctx, { air, ends } = this; air.length = 0;
    for (const p of sim.projectiles) air.push(p);
    for (const p of ends) air.push(p);                    // these came down in this tick, which the picture has yet to show
    ends.length = 0;
    for (const p of air) {
      let s = this.shots.get(p.id);
      if (!s) {
        s = this.free.pop() || {}; s.look = (sim.dodge && SHELLS[p.ability || p.kind]) || SHOTS[p.kind] || SHOTS.shell; s.ox = s.oy = s.oz = 0; s.age = 0; s.p = p; s.end = null; s.done = false; s.part = 1; s.sx = p.px; s.sy = p.py;
        s.sz = p.pz; s.seed = Math.random();
        // the sim fires from the middle of the unit; start the shot at the barrel we drew and ease it onto its true path
        let best = 9;
        for (const f of this.fires) {
          if (this.time - f.t > 0.4) continue;
          const d = Math.abs(f.x - p.px) + Math.abs(f.y - p.py) + Math.abs(f.z - p.pz);
          if (d < best) { best = d; s.ox = f.ox; s.oy = f.oy; s.oz = f.oz; }
        }
        this.shots.set(p.id, s);
      }
      s.tick = this.tick;
      const o0 = Math.max(0, 1 - s.age / 0.35), o1 = Math.max(0, 1 - (s.age + 0.1) / 0.35), L = s.look;
      s.o0 = o0; s.o1 = o1; s.age += 0.1;
      if (L.trail && this.ctx.seen(p.x, p.z) && this.ctx.inView(p.x, p.y, p.z, 12)) {
        const v = p.owner === 3, pale = L.ball && this.dustColor(p.x, p.z)[0] > 0.42;       // dark smoke over the salt, a faint grey line over earth
        this.trail(p.px + s.ox * o0, p.py + s.oy * o0, p.pz + s.oz * o0, this.time, p.x + s.ox * o1, p.y + s.oy * o1, p.z + s.oz * o1,
          this.time + 0.1 * s.part, v ? VIOLET : p.kind === 'missile' || p.kind === 'aamissile' ? STEAM : L.ball ? (pale ? SOOT : STEAM) : ASH, L.haze ? L.haze * (pale ? 1 : 0.65) : p.kind === 'missile' ? 0.75 : 0.5,
          L.trail, L.trail * (L.wide || 3), L.life * this.by(0.6, 0.85, 1));
      }
    }
    for (const [id, s] of this.shots) if (s.tick !== this.tick) { this.shots.delete(id); if (s.end && !s.done) this._arrive(s); s.p = s.end = null; if (this.free.length < 256) this.free.push(s); }
  }
  _shots(alpha) {
    const near = (this.ctx.world.rig.far || 0) < 0.3, M = this.bolts.instanceMatrix.array, C = this.boltCol.array;
    for (const p of this.air) {
      const s = this.shots.get(p.id);
      if (!s) continue;
      if (s.end && alpha >= s.part) { if (!s.done) this._arrive(s); continue; }
      const q = alpha / s.part, L = s.look, o = s.o0 + (s.o1 - s.o0) * q, x = p.px + (p.x - p.px) * q + s.ox * o,
        y = p.py + (p.y - p.py) * q + s.oy * o, z = p.pz + (p.z - p.pz) * q + s.oz * o;
      if (!this.ctx.inView(x, y, z, 10) || !(p.owner === this.ctx.me || this.ctx.seen(x, z))) continue;
      let dx = p.x - p.px, dy = p.y - p.py, dz = p.z - p.pz, l = Math.hypot(dx, dy, dz);
      if (l < 1e-4) { dx = p.vx || 0; dy = p.vy || -1; dz = p.vz || 0; l = Math.hypot(dx, dy, dz) || 1; } dx /= l;
      dy /= l; dz /= l;
      const flown = Math.hypot(x - s.sx - s.ox, y - s.sy - s.oy, z - s.sz - s.oz), len = Math.min(L.len, flown + 0.3), v = p.owner === 3,
        c = this.ctx.teamColor(p.owner), g = L.glow, t = this._tint || (this._tint = [0, 0, 0]), mixin = v ? 0 : 0.34;
      t[0] = g[0] * (1 - mixin) + c.r * 2.6 * mixin; t[1] = g[1] * (1 - mixin) + c.g * 2.6 * mixin; t[2] = g[2] * (1 - mixin) + c.b * 2.6 * mixin;
      if (L.ball) { this._ball(x, y, z, dx, dy, dz, L, v ? VIOLET_HOT : t, Math.min(L.len, flown), near); continue; }
      this.streak(TRACER, x + dx * L.w, y + dy * L.w, z + dz * L.w, L.w, x - dx * len, y - dy * len, z - dz * len, L.w * 0.35,
        v ? VIOLET_HOT : t, 1, L.px, s.seed);
      if (L.body && near && this.nBolt < 128) { // z axis along the flight
        const b = L.body, h = Math.hypot(dx, dz) || 1e-4, i = this.nBolt * 16, rx = dz / h, rz = -dx / h;
        M[i] = rx * b; M[i + 1] = 0; M[i + 2] = rz * b; M[i + 3] = 0; M[i + 4] = dy * rz * b; M[i + 5] = (dz * rx - dx * rz) * b;
        M[i + 6] = -dy * rx * b; M[i + 7] = 0; M[i + 8] = dx * b * 1.25; M[i + 9] = dy * b * 1.25; M[i + 10] = dz * b * 1.25; M[i + 11] = 0;
        M[i + 12] = x; M[i + 13] = y; M[i + 14] = z; M[i + 15] = 1;
        C[this.nBolt * 3] = c.r; C[this.nBolt * 3 + 1] = c.g; C[this.nBolt * 3 + 2] = c.b; this.nBolt++;
      }
    }
  }

  /**
   * The ball has come to its end: now the flash. The rules know a unit as a round post, and a shell coming down on it enters that post
   * in the air, short of the hull. So on a unit the flash goes one step further along the way, to the plates.
   */
  _arrive(s) {
    const e = s.end, { vx, vy, vz } = s.p, on = e.hit === 'unit' ? 1 / (Math.hypot(vx, vy, vz) || 1) : 0, x = e.x + vx * on, z = e.z + vz * on; s.done = true;
    this._impact({ ...e, x, y: on ? Math.max(this.surface(x, z) + 0.4, e.y + vy * on) : e.y, z }, true);
  }
  /** A real shell: a ball, a short tail, and near the ground its shadow, which tells how high it is. */
  _ball(x, y, z, dx, dy, dz, L, c, tail, near) {
    this.streak(BALL, x, y, z, L.w, x - dx * tail, y - dy * tail, z - dz * tail, 0, c, 1, L.px);
    if (!near || !this.level) return;
    const s = this.u.uSunW.value, up = y - this.surface(x, z); if (up < 0.5) return;
    const k = up / Math.max(0.35, s.y), gx = x - s.x * k, gz = z - s.z * k, gy = this.surface(gx, gz) + 0.12, w = L.w * 0.75;
    this.streak(SHADE, gx + dx * w * 0.5, gy, gz + dz * w * 0.5, w, gx - dx * w * 0.5, gy, gz - dz * w * 0.5, 0, HOT, 0.42, 1);
  }

  // Beams follow the drawn muzzle and slide between the end points of two ticks, so they sweep instead of jumping.
  _tickBeams() {
    for (const b of this.beams.values()) { b.px = b.x; b.py = b.y; b.pz = b.z; }
    for (const q of this.ctx.sim.beams) {
      const key = q.unit * 8 + (q.weapon | 0); let b = this.beams.get(key);
      if (!b) {
        b = { unit: q.unit, weapon: q.weapon | 0, on: 0, px: q.x1, py: q.y1, pz: q.z1, seed: Math.random(), burn: 0, seen: -1 };
        this.beams.set(key, b);
      }
      if (this.tick - b.seen > 3) { b.px = q.x1; b.py = q.y1; b.pz = q.z1; }
      b.x = q.x1; b.y = q.y1; b.z = q.z1; b.x0 = q.x0; b.y0 = q.y0; b.z0 = q.z0; b.seen = this.tick;
    }
  }
  _beams(alpha, dt) {
    for (const [key, b] of this.beams) {
      const live = this.tick - b.seen < 2; b.on = clamp(b.on + (live ? dt * 9 : -dt * 7), 0, 1);
      if (!live && b.on <= 0) { this.beams.delete(key); continue; }
      const u = this.ctx.sim.unit(b.unit), m = this.ctx.units.muzzle(b.unit, b.weapon, false), sx = m ? m.x : b.x0, sy = m ? m.y : b.y0,
        sz = m ? m.z : b.z0, x = b.px + (b.x - b.px) * alpha, y = b.py + (b.y - b.py) * alpha, z = b.pz + (b.z - b.pz) * alpha;
      if (!this.ctx.seen(x, z) && !this.ctx.seen(sx, sz)) continue;
      const violet = u ? u.owner === 3 : b.violet, c = violet ? VIOLET_HOT : AMBER_HOT, w = (violet ? 1.9 : 1.6) * b.on; b.violet = violet;
      this.streak(BEAM, x, y, z, w * 1.05, sx, sy, sz, w * 0.8, c, b.on, 2.4, b.seed);
      if (dt <= 0) continue;
      // everything below runs on a clock, not per frame, so a beam is equally bright at any frame rate
      b.burn += dt; if (b.burn < 0.035) continue; b.burn = Math.min(0.03, b.burn - 0.035);
      this.glow(sx, sy, sz, 4.4 * b.on + rnd(0.8), 0.1, c, 0.5); this.glow(x, y + 0.4, z, 5.2 * b.on + rnd(1.4), 0.1, c, 0.45);
      if (!live) continue;
      const g = this.surface(x, z), k = this.lod(x, y, z, 8), low = y - g < 5;
      if (low) {
        this.decal(BURN, x + sway(0.8), z + sway(0.8), violet ? rnd(2.6, 3.8) : rnd(2, 3), violet ? 34 : 22,
          violet ? VIOLET_HOT : [3.2, 1.2, 0.25], 0.5);
        if (Math.random() < 0.3) this.decal(POOL, x, z, 13, 0.3, c, 0.4);
      }
      if (!k) continue;
      for (let i = this.by(1, 2, 3); i--;) this.p(this.fire, SPARK, x, y, z, sway(17), rnd(4, 22), sway(17), rnd(0.25, 0.7), 0.13, 0.04, c,
        1, 1.1, -24);
      this.p(this.fire, FIRE, x + sway(1), y, z + sway(1), sway(3), rnd(2, 6), sway(3), rnd(0.35, 0.75), 0.9, rnd(1.8, 2.8),
        violet ? VIOLET_HOT : HOT, 0.95, 2, 1.5, 1.15);
      if (Math.random() < 0.55) this.p(this.smoke, PUFF, x + sway(1), y + 1, z + sway(1), sway(1.5), rnd(3, 6), sway(1.5), rnd(1.6, 3), 1,
        rnd(2.6, 4), violet ? [0.13, 0.1, 0.17] : SOOT, 0.6, 1, 1.4);
      if (Math.random() < 0.25) this.light(x, y + 4, z, violet ? [0.65, 0.35, 1] : [1, 0.75, 0.42], 260, 44, 0.2);
    }
  }

  // Domes, builder beams and reclaim motes: things that hang off units and move with them.
  _units(dt) {
    const { sim, units } = this.ctx; this.budget = this.by(12, 22, 30);
    for (const r of units.recs.values()) {
      if (r.frame !== units.frame || r.vis !== 3) continue; const u = r.unit, R = r.def.shield?.radius;
      if (R && u.built >= 1 && u.maxShield > 0) {
        const D = this._dome(r); D.level = clamp(D.level + (u.shieldUp ? dt * 1.5 : -dt * 7), 0, 1);
        if (D.level > 0.01 && this.ctx.inView(r.x, r.y, r.z, R)) {
          const c = this.ctx.teamColor(u.owner), t = this._dt || (this._dt = [0, 0, 0]);
          t[0] = 0.12 + c.r * 1.05; t[1] = 0.26 + c.g * 1.05; t[2] = 0.42 + c.b * 1.05;
          this._sphere(r.x, r.y, r.z, R, t, clamp(u.shield / u.maxShield, 0.12, 1), D.level, D.seed, 0, D.hits);
        }
      }
      if (u.work && Number.isFinite(u.work.x) && u.built >= 1 && !u.paused && (this.ctx.inView(r.x, r.y, r.z, 24) || this.ctx.inView(u.work.x, u.work.y || 0, u.work.z, 24))) this._work(r, u, dt, sim);
    }
  }
  _sphere(x, y, z, r, c, strength, level, seed, kind, hits) {
    const i = this.domes.slot() * 4; if (i < 0) return; const { aP, aC, aL, aH0, aH1, aH2 } = this.domes.at;
    aP[i] = x; aP[i + 1] = y; aP[i + 2] = z; aP[i + 3] = r; aC[i] = c[0]; aC[i + 1] = c[1]; aC[i + 2] = c[2]; aC[i + 3] = strength;
    aL[i] = level; aL[i + 1] = seed; aL[i + 2] = kind; aL[i + 3] = 0;
    for (let k = 0; k < 4; k++) { aH0[i + k] = hits ? hits[k] : -9; aH1[i + k] = hits ? hits[4 + k] : -9; aH2[i + k] = hits ? hits[8 + k] : -9; }
  }
  _work(r, u, dt, sim) {
    const w = u.work, m = this.ctx.units.muzzle(r.id, 'build', false) || this.ctx.units.muzzle(r.id, 0, false); let
      sx = m ? m.x : r.x + Math.sin(r.h) * r.def.radius * 0.7, sy = m ? m.y : r.y + r.model.height * 0.8,
      sz = m ? m.z : r.z + Math.cos(r.h) * r.def.radius * 0.7;
    const t = sim.unit(w.id), T = this.time, reach = t ? t.def.radius * 0.72 : 1.6,
      tall = t ? t.def.height * (t.built < 1 ? Math.max(0.08, t.built) : 0.7) : 1.6, base = t ? t.y : w.y, c = this.ctx.teamColor(u.owner),
      take = u.state === 'reclaim', col = this._wc || (this._wc = [0, 0, 0]);
    if (take) {
      col[0] = MINT[0] * 1.3; col[1] = MINT[1] * 1.5; col[2] = MINT[2] * 1.3;
    } else if (u.state === 'repair') {
      col[0] = 0.5; col[1] = 1.7; col[2] = 0.7;
    } else { col[0] = c.r * 1.5 + 0.12; col[1] = c.g * 1.5 + 0.12; col[2] = c.b * 1.5 + 0.12; }
    const heavy = (u.def.build?.power || 5) > 8, lines = heavy ? 3 : 2, cx = t ? t.x : w.x, cz = t ? t.z : w.z;
    // with building anywhere the work may be at the other end of the basin: then the light comes down from above it
    if (Math.hypot(cx - sx, cz - sz) > (u.def.build?.range || 0) + (t ? t.def.radius * 1.5 : 4) + 12) { sx = cx; sz = cz; sy = base + tall + 26; }
    for (let i = 0; i < lines; i++) { // each line of light sweeps its own path across the work
      const q = T * (1.5 + i * 0.35) + i * 2.1 + r.seed * 20, x = cx + Math.cos(q) * reach, z = cz + Math.sin(q * 1.31) * reach,
        y = base + (0.55 + 0.45 * Math.sin(q * 0.77)) * tall;
      this.streak(STREAM, x, y, z, 0.3, sx, sy, sz, 0.16, col, take ? 0.6 : 0.95, 1.1, r.seed + i * 0.3);
      if (dt > 0 && this.budget > 0 && Math.random() < dt * this.by(8, 15, 22)) {
        this.budget--;
        if (take) this.p(this.fire, MOTE, x, y, z, sx - x, sy - y, sz - z, rnd(0.6, 1.1), rnd(0.18, 0.34), 0.12,
          [col[0] * 1.6, col[1] * 1.6, col[2] * 1.6], 1, 0, rnd(0.6, 1.8), 0, 0, 0);
        else {
          this.p(this.fire, SPARK, x, y, z, sway(5), rnd(1, 7), sway(5), rnd(0.2, 0.5), 0.06, 0.03,
            [col[0] * 2 + 0.4, col[1] * 2 + 0.4, col[2] * 2 + 0.4], 1, 1, -18);
          this.glow(x, y, z, 1.3, 0.1, col, 0.8);
        }
      }
    }
  }

  dispose() {
    for (const l of [this.scars, this.earth, this.smoke, this.fire, this.trails, this.chunks, this.streaks, this.domes]) l.dispose();
    const { scene } = this.ctx.world;
    scene.remove(this.bolts); this.bolts.geometry.dispose(); this.bolts.material.dispose(); this.bolts.dispose();
    for (const s of this.lights) { scene.remove(s.l); s.l.dispose(); } this.tex.dispose();
  }
}
