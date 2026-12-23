// Everything the player reads off the ground: selection rings, bars, order chains, ghosts, ranges, rally flags, pings.
// Also home to two small tools shared with fx.js: Ground (terrain height on the GPU) and Layer (instanced quads).
import * as THREE from 'three';
import { DEFS, ADJACENCY, ABILITIES } from '../data/units.js';
import { HCELL, WATER } from '../sim/map.js';
import { SUN_DIR } from './sky.js';
import { same, planOf, looseOf } from '../ui/plan.js';
import { groundOf } from '../ui/ring.js';
import { on } from '../features.js';
import { fallOf, bystander } from '../ui/guns.js';
import { canShell } from '../sim/orders.js';
import { Swing, exitArrow, lineUpMarks } from './facing-marks.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

// ================================================================== shared tools

/** The height field as a texture, so flat things can hug the terrain in the vertex shader. */
export class Ground {
  constructor(map) {
    this.texture = new THREE.DataTexture(map.height, map.hn, map.hn, THREE.RedFormat, THREE.FloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter; this.texture.needsUpdate = true;
    this.uniform = { value: this.texture };
  }
  dispose() { this.texture.dispose(); }
}
export const GROUND_GLSL = /* glsl */`
  uniform highp sampler2D uHeight;
  float groundY(vec2 p) {
    vec2 f = clamp(p / ${HCELL.toFixed(1)}, vec2(0.0), vec2(float(textureSize(uHeight, 0).x) - 1.001));
    ivec2 i = ivec2(f); vec2 u = f - vec2(i);
    float a = texelFetch(uHeight, i, 0).r, b = texelFetch(uHeight, i + ivec2(1, 0), 0).r;
    float c = texelFetch(uHeight, i + ivec2(0, 1), 0).r, d = texelFetch(uHeight, i + ivec2(1, 1), 0).r;
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float surfaceY(vec2 p) { return max(groundY(p), ${WATER.toFixed(1)} + 0.02); }
  // Slide a view-space point towards the eye. It keeps its place on screen and wins the depth test against the terrain.
  vec4 lifted(vec4 mv, float by) { float d = length(mv.xyz); mv.xyz *= max(0.05, 1.0 - (by + d * 0.0025) / d); return mv; }`;

/** Instanced geometry with named float attributes. Immediate mode: begin, slot, end. Ring mode: ring, flush. */
export class Layer {
  constructor(scene, base, material, capacity, spec, order, name) {
    const g = new THREE.InstancedBufferGeometry();
    for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
    g.setIndex(base.index);
    this.cap = this.limit = capacity; this.n = 0; this.head = 0; this.from = 0; this.dirty = 0; this.at = {}; this.list = []; this.fresh = true;
    for (const k in spec) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * spec[k]), spec[k]);
      a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); this.at[k] = a.array; this.list.push(a);
    }
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
    this.mesh.name = name || 'layer'; this.mesh.matrixAutoUpdate = false;
    g.instanceCount = 0; scene.add(this.mesh); this.scene = scene;
  }
  begin() { this.n = 0; }
  slot() { return this.n < this.cap ? this.n++ : -1; }
  end() {
    this.mesh.visible = this.n > 0 || this.fresh; this.fresh = false; // drawn once even when empty, so the shader is ready
    this.mesh.geometry.instanceCount = this.n;
    if (this.n) for (const a of this.list) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }
  /** Ring mode: use only the first `limit` places. */
  setLimit(limit) {
    this.flush(); limit = Math.min(this.cap, limit); this.n = Math.min(this.n, limit);
    if (limit > this.limit || this.head >= limit) this.head = this.n % limit;
    this.limit = limit;
  }
  // Ring mode writes an instance once and lets the shader age it. The oldest is overwritten when the ring is full.
  ring() {
    if (!this.dirty) this.from = this.head;
    const i = this.head; this.head = (i + 1) % this.limit; this.dirty = Math.min(this.limit, this.dirty + 1); if (i >= this.n) this.n = i + 1;
    return i;
  }
  flush() {
    this.mesh.geometry.instanceCount = this.n;
    if (!this.dirty) return;
    const end = this.from + this.dirty, cap = this.limit;
    for (const a of this.list) {
      if (a.updateRanges.length > 6 || this.dirty >= cap) { a.clearUpdateRanges(); a.addUpdateRange(0, this.cap * a.itemSize); } else {
        a.addUpdateRange(this.from * a.itemSize, (Math.min(end, cap) - this.from) * a.itemSize);
        if (end > cap) a.addUpdateRange(0, (end - cap) * a.itemSize);
      }
      a.needsUpdate = true;
    }
    this.dirty = 0;
  }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

export function gridGeometry(n) { // -1..1 patch
  const p = [], ix = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) p.push((i / n) * 2 - 1, (j / n) * 2 - 1, 0);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; ix.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
  return g;
}
export function stripGeometry(n) { // x runs 0..1 along, y is -1 or 1
  const p = [], ix = [];
  for (let i = 0; i <= n; i++) p.push(i / n, -1, 0, i / n, 1, 0);
  for (let i = 0; i < n; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
  return g;
}

// ================================================================== ground marks

export const MARK = { circle: 0, square: 1, hover: 2, node: 3, ping: 4, pad: 5, lit: 6, reticle: 7, blocked: 8, shade: 9, link: 10, area: 11, linked: 12, rush: 13, take: 14, coming: 15, shell: 16, tool: 17 };

const MARK_VERT = /* glsl */`
  ${GROUND_GLSL}
  attribute vec4 iRect; attribute vec4 iCol; attribute vec4 iPar;
  varying vec2 vM; flat varying vec2 vHalf; flat varying vec4 vCol; flat varying vec4 vPar;
  void main() {
    float c = cos(iPar.y), s = sin(iPar.y); vec2 m = position.xy * iRect.zw;
    vec2 p = iRect.xy + vec2(m.x * c + m.y * s, m.y * c - m.x * s);
    vM = m; vHalf = iRect.zw; vCol = iCol; vPar = iPar;
    gl_Position = projectionMatrix * lifted(viewMatrix * vec4(p.x, surfaceY(p) + 0.1, p.y, 1.0), 0.25);
  }`;
const MARK_FRAG = /* glsl */`
  uniform float uTime;
  varying vec2 vM; flat varying vec2 vHalf; flat varying vec4 vCol; flat varying vec4 vPar;
  float px;                                                      // world size of one pixel here
  float band(float d, float w) { w = max(w, px * 1.5); return 1.0 - smoothstep(w * 0.5 - px * 0.5, w * 0.5 + px, abs(d)); }
  float box(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
  float seg(vec2 p, vec2 a, vec2 b) { vec2 e = b - a, w = p - a; return length(w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0)); }
  void main() {
    vec2 fw = fwidth(vM); px = max(max(fw.x, fw.y), 1e-4);
    int kind = int(vPar.x + 0.5); float R = min(vHalf.x, vHalf.y), r = length(vM), a = 0.0, ang = atan(vM.y, vM.x); vec3 col = vCol.rgb;
    if (kind == 0) {                                             // selection: four arcs and a faint floor
      float gap = smoothstep(0.10, 0.17, abs(abs(fract(ang / 1.5707963 + 0.0) - 0.5) - 0.5) * 1.5707963);
      float d = r - R * 0.9;
      a = band(d, R * 0.055 + 0.05) * (0.25 + 0.75 * gap) + 0.3 * smoothstep(R * 0.32, 0.0, abs(d + R * 0.16)) * step(d, 0.0);
    } else if (kind == 1) {                                      // selection for buildings: corner brackets
      vec2 b = vHalf * 0.94; float d = box(vM, b); vec2 q = abs(vM) / b;
      float corner = smoothstep(0.52, 0.56, min(q.x, q.y));
      a = band(d, 0.32) * (0.12 + 0.88 * corner) + 0.16 * smoothstep(1.6, 0.0, abs(d)) * step(d, 0.0);
    } else if (kind == 2) { a = band(r - R * 0.92, 0.06) * 0.9;
    } else if (kind == 3) {                                      // end of an order leg
      float d = abs(vM.x) + abs(vM.y), p = fract(uTime * 0.9 + vPar.z);
      a = max(band(d - R * 0.42, R * 0.13), 1.0 - smoothstep(R * 0.12, R * 0.12 + px, d));
      a = max(a, band(d - R * mix(0.42, 0.95, p), R * 0.05) * (1.0 - p) * 0.8);
    } else if (kind == 4) {                                      // an order was given here
      float t = vPar.z, e = 1.0 - pow(1.0 - t, 3.0);
      a = band(r - R * mix(1.0, 0.24, e), R * 0.07) * (1.0 - t * t);
      vec2 q = abs(vM); if (q.x < q.y) q = q.yx;                 // four chevrons closing in
      float c = R * mix(0.95, 0.4, e);
      a = max(a, band(q.x - c - q.y, R * 0.1) * step(q.y, R * 0.18) * (1.0 - t));
    } else if (kind == 5) {                                      // building plot: a grid of light
      vec2 g = abs(fract(vM / 2.0 + 0.0) - 0.5) * 2.0; float ln = max(band(1.0 - g.x, 0.05), band(1.0 - g.y, 0.05));
      float d = box(vM, vHalf - 0.15), wave = 0.55 + 0.45 * sin(uTime * 3.0 - r * 0.8);
      a = (ln * 0.4 * wave + 0.1) * step(d, 0.0) + band(d, 0.2) * 0.9;
    } else if (kind == 6) { float d = box(vM, vHalf - 0.3); a = band(d, 0.28) * 0.95
      + 0.42 * exp(-abs(d) * 1.1) * step(d, 0.0) * (0.8 + 0.2 * sin(uTime * 4.0));
    } else if (kind == 7) {                                      // under attack orders: three closing claws
      float w = ang + uTime * 0.9, s = abs(fract(w / 2.0943951) - 0.5);
      a = band(r - R * 0.88, R * 0.09) * smoothstep(0.18, 0.2, s) + band(r - R * 0.7, R * 0.04) * 0.5;
    } else if (kind == 8) {                                      // cannot build: hatched
      float d = box(vM, vHalf - 0.15), h = abs(fract((vM.x + vM.y) / 1.7) - 0.5) * 1.7;
      a = band(h, 0.3) * 0.6 * step(d, 0.0) + band(d, 0.24);
    } else if (kind == 9) { a = 0.62 * (1.0 - smoothstep(0.4, 1.0, r / R));
    } else if (kind == 18) {                                     // an arrow that lies on the ground and points along +y
      float w = vHalf.x, l = vHalf.y, y = vM.y, x = abs(vM.x), neck = l - w * 1.1;
      float d = min(max((x * 1.1 - (l - y)) * 0.67, neck - y), max(x - w * 0.36, max(y - neck, -l - y)));
      float edge = max(w * 0.075, px * 1.6), run = fract((y + l) / (w * 1.5) - uTime * 0.9);
      a = (1.0 - smoothstep(-px, px, d)) * (0.42 + 0.3 * smoothstep(0.35, 1.0, run)); a = max(a, band(d + edge * 0.5, edge));
      a *= smoothstep(-l, -l + w * 0.9, y) * 0.9 + 0.1 * step(d, 0.0);
    } else if (kind == 10) {                                     // a working neighbour bond
      float p = 0.75 + 0.25 * sin(uTime * 5.0), d = min(seg(vM, vec2(-R * 0.7, 0.0), vec2(R * 0.7, 0.0)), 9.0);
      a = max(1.0 - smoothstep(R * 0.16, R * 0.16 + px, d), 0.5 * exp(-d * 2.4)) * p;
      a = max(a, 1.0 - smoothstep(R * 0.28, R * 0.28 + px, length(vec2(abs(vM.x) - R * 0.7, vM.y))));
    } else if (kind == 12) {                                     // they keep together: three in a row, holding on to each other
      float d = min(length(vM), length(vec2(abs(vM.x) - R * 0.66, vM.y))), w = R * 0.1;
      a = max(1.0 - smoothstep(R * 0.24, R * 0.24 + px, d), 1.0 - smoothstep(w, w + px, seg(vM, vec2(-R * 0.66, 0.0), vec2(R * 0.66, 0.0))));
    } else if (kind == 13) {                                     // everybody as fast as he can: three arrowheads, running
      for (int i = 0; i < 3; i++) {
        float x = (float(i) - 1.0) * R * 0.5, d = min(seg(vM, vec2(x - R * 0.16, R * 0.34), vec2(x + R * 0.18, 0.0)), seg(vM, vec2(x - R * 0.16, -R * 0.34), vec2(x + R * 0.18, 0.0)));
        a = max(a, (1.0 - smoothstep(R * 0.09, R * 0.09 + px, d)) * (0.45 + 0.55 * smoothstep(0.35, 0.65, sin(uTime * 14.0 - float(i) * 1.4) * 0.5 + 0.5)));
      }
    } else if (kind == 14) {                                     // changing hands: a ring in the old colour that the new one fills like a clock
      float w = R * 0.09, d = r - R * 0.88, rim = w + px * 4.0, b = band(d, w), done = step(fract(atan(vM.x, -vM.y) / 6.2831853), vPar.z);
      a = vPar.w > 0.5 ? max(b, 0.8 * band(d, rim)) : b * done; if (vPar.w > 0.5) col = mix(vec3(0.004, 0.007, 0.0065), col, b);
    } else if (kind == 15) {                                     // they will come in here: three chevrons on the march, y is the way they are heading
      vec2 q = vec2(abs(vM.x), vM.y) / R; float lit = 0.0, rim = 0.0;
      for (int i = 0; i < 3; i++) {
        float d = (q.y + q.x * 0.8 - 0.62 + float(i) * 0.5) * R * 0.78, up = 0.5 + 0.5 * (1.0 - fract(uTime * 1.2 + float(i) * 0.33));
        lit = max(lit, band(d, R * 0.17) * (1.0 - smoothstep(0.6, 0.6 + px / R, q.x)) * up); rim = max(rim, band(d, R * 0.17 + px * 3.5) * (1.0 - smoothstep(0.6, 0.6 + px * 2.5 / R, q.x)) * up);
      }
      col = mix(vec3(0.004, 0.007, 0.0065), col, lit / max(rim, 0.001)); a = max(lit, rim * 0.75);       // a dark rim, for light ground
    } else if (kind == 16) {                                     // a place under fire: as wide as the shells fall. vPar.z: they are falling
      float w = R * 0.022 + 0.06, p = fract(uTime * 0.55); vec2 q = abs(vM); if (q.x < q.y) q = q.yx;
      a = max(band(r - R * 0.97, w), band(q.y, w) * step(R * 0.8, q.x) * step(r, R * 0.97));      // a rim with four marks for the gunners
      a = max(a, (0.07 + 0.13 * smoothstep(R * 0.55, R, r)) * step(r, R * 0.97));
      a = max(a, band(r - R * mix(0.9, 0.12, p * p), w * 1.4) * p * 0.75 * vPar.z);               // and what comes down on it
    } else if (kind == 17) {                                     // a spanner: builders work along this line
      vec2 q = vM / R; float s = px / R, d = seg(q, vec2(0.0, -0.66), vec2(0.0, 0.2)) - 0.17, jaw = length(q - vec2(0.0, 0.46)) - 0.42;
      d = min(d, max(jaw, -box(q - vec2(0.0, 0.8), vec2(0.17, 0.38))));
      a = max(1.0 - smoothstep(0.0, s * 1.5, d), 0.0);
    } else { float s = step(0.4, fract(ang * vHalf.x * 0.35 - uTime * 0.6)); a = band(r - R * 0.985, 0.2) * s + 0.07 * step(r, R); }
    a = clamp(a, 0.0, 1.0) * vCol.a; if (a < 0.004) discard;
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }`;

MARK.arrow = 18;                                                 // facing-marks.js. 13 to 17 belong to other ideas

// ================================================================== lines, rings, bars, flags

// Ground lines are cut into short runs so they follow the terrain; width is in pixels.
const LINE_VERT = /* glsl */`
  ${GROUND_GLSL}
  uniform vec2 uView;
  attribute vec4 iSeg; attribute vec4 iCol; attribute vec4 iPar;   // iPar: distance at start, width px, dashed, lift
  varying float vD; varying float vY; flat varying vec4 vCol; flat varying vec2 vF;
  void main() {
    vec2 a = iSeg.xy, b = iSeg.zw, e = b - a; float len = max(length(e), 1e-3); vec2 p = mix(a, b, position.x), q = p + e / len;
    float y = surfaceY(p) + iPar.w;
    vec4 c0 = projectionMatrix * lifted(viewMatrix * vec4(p.x, y, p.y, 1.0), 0.5),
      c1 = projectionMatrix * lifted(viewMatrix * vec4(q.x, y, q.y, 1.0), 0.5);
    vec2 s = (c1.xy / max(c1.w, 1e-3) - c0.xy / max(c0.w, 1e-3)) * uView; float l = length(s);
    vec2 n = l > 1e-4 ? vec2(-s.y, s.x) / l : vec2(0.0, 1.0);
    c0.xy += n * position.y * (iPar.y + 1.0) / uView * c0.w;
    vD = iPar.x + len * position.x; vY = position.y; vCol = iCol; vF = vec2(iPar.y, iPar.z);
    gl_Position = c0;
  }`;
const LINE_FRAG = /* glsl */`
  uniform float uTime; uniform float uDash;
  varying float vD; varying float vY; flat varying vec4 vCol; flat varying vec2 vF;
  void main() {
    float a = 1.0 - smoothstep(vF.x / (vF.x + 1.0) - 0.25, 1.0, abs(vY));
    if (vF.y > 0.5) {
      float f = fract(vD / uDash - uTime * 1.6), w = fwidth(vD) / uDash;
      a *= smoothstep(0.0, w + 0.02, f) * (1.0 - smoothstep(0.6, 0.6 + w + 0.02, f)) * (0.55 + 0.75 * f);
    }
    a *= vCol.a; if (a < 0.01) discard;
    gl_FragColor = vec4(vCol.rgb, a);
    #include <colorspace_fragment>
  }`;

const RING_VERT = /* glsl */`
  ${GROUND_GLSL}
  uniform float uPx;                                              // world units per pixel at distance 1
  attribute vec4 iRing; attribute vec4 iCol;                      // iRing: x, z, radius, dashed
  varying float vA; varying float vPx; flat varying vec4 vCol; flat varying vec2 vF;
  void main() {
    float an = position.x * ${TAU.toFixed(6)}; vec2 d = vec2(cos(an), sin(an)), o = iRing.xy + d * iRing.z;
    float dist = distance(cameraPosition, vec3(o.x, surfaceY(o), o.y)), wpp = dist * uPx;
    float wide = max(5.0 * wpp, iRing.z * 0.045), t = position.y * 0.5 + 0.5;
    vec2 p = o - d * wide * t + d * wpp * (1.0 - t);
    vA = an * iRing.z; vPx = t * wide / wpp; vCol = iCol; vF = vec2(iRing.w, max(1.5, wpp * 9.0));
    gl_Position = projectionMatrix * lifted(viewMatrix * vec4(p.x, surfaceY(p) + 0.25, p.y, 1.0), 0.4);
  }`;
const RING_FRAG = /* glsl */`
  uniform float uTime;
  varying float vA; varying float vPx; flat varying vec4 vCol; flat varying vec2 vF;
  void main() {
    float a = 1.0 - smoothstep(1.6, 2.6, vPx);
    if (vF.x > 0.5) a *= step(0.45, fract(vA / vF.y + uTime * 0.4));
    a = max(a, 0.24 * exp(-vPx * 0.09)) * vCol.a;
    if (a < 0.008) discard;
    gl_FragColor = vec4(vCol.rgb, a);
    #include <colorspace_fragment>
  }`;

const BAR_VERT = /* glsl */`
  uniform vec2 uView;
  // iPos: anchor, width px. iVal: health, shield, work (-1 = none), rank. iX: alpha, enemy
  attribute vec4 iPos; attribute vec4 iVal; attribute vec2 iX;
  varying vec2 vP; flat varying vec4 vVal; flat varying vec3 vS; flat varying float vMe;
  void main() {
    vec4 c = projectionMatrix * viewMatrix * vec4(iPos.xyz, 1.0);
    float h = 6.0 + (iVal.y >= 0.0 ? 4.0 : 0.0) + (iVal.z >= 0.0 ? 4.0 : 0.0) + (iVal.w > 0.0 ? 5.0 : 0.0), w = iPos.w + 2.0;
    vec2 s = floor((c.xy / c.w * 0.5 + 0.5) * uView) + vec2(-floor(w * 0.5), 4.0);
    vP = vec2(position.x * 0.5 + 0.5, position.y * 0.5 + 0.5) * vec2(w, h);
    vVal = iVal; vS = vec3(w, h, iX.x); vMe = iX.y;
    gl_Position = c.w > 0.0 ? vec4((s + vP) / uView * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const BAR_FRAG = /* glsl */`
  varying vec2 vP; flat varying vec4 vVal; flat varying vec3 vS; flat varying float vMe;
  vec3 bg = vec3(0.004, 0.007, 0.0065); vec4 o = vec4(0.0);
  void row(float y0, float h, float v, vec3 col, float ticks) {
    float y = vP.y - y0; if (y < 0.0 || y >= h) return;
    o = vec4(bg, 0.82);
    if (y >= 1.0 && y < h - 1.0 && vP.x >= 1.0 && vP.x < vS.x - 1.0) {
      float x = (vP.x - 1.0) / (vS.x - 2.0);
      if (x < v) {
        o = vec4(col * (0.8 + 0.35 * (y / h)), 1.0);
        if (ticks > 0.0 && fract(x * ticks) * (vS.x - 2.0) / ticks < 1.0 && x > 0.02) o.rgb *= 0.45;
      } else o.a = 0.7;
    }
  }
  void main() {
    float y = 0.0;
    if (vVal.w > 0.0) {                                           // rank: small gold studs under the bar
      if (vP.y < 5.0) {
        float k = floor((vP.x - 1.0) / 5.0), x = vP.x - 1.0 - k * 5.0;
        if (k >= 0.0 && k < vVal.w && x < 4.0) {
          o = vec4(bg, 0.8); if (x >= 1.0 && x < 3.0 && vP.y >= 1.5 && vP.y < 3.5) o = vec4(1.0, 0.72, 0.22, 1.0);
        }
      }
      y += 5.0;
    }
    if (vVal.z >= 0.0) { row(y, 5.0, vVal.z, vec3(1.0, 0.6, 0.12), 0.0); y += 4.0; }
    float hp = vVal.x; vec3 good = vMe > 0.5 ? vec3(0.23, 0.72, 0.33) : vec3(0.80, 0.30, 0.16);
    vec3 col = vMe > 0.5 ? (hp > 0.5 ? mix(vec3(0.89, 0.46, 0.10), good, (hp - 0.5) * 2.0)
      : mix(vec3(1.0, 0.13, 0.07), vec3(0.89, 0.46, 0.10), hp * 2.0)) : good;
    row(y, 6.0, hp, col, vS.x > 60.0 ? 8.0 : 4.0); y += 5.0;
    if (vVal.y >= 0.0) row(y, 5.0, vVal.y, vec3(0.27, 0.68, 1.0), 0.0);
    if (o.a < 0.01) discard;
    gl_FragColor = vec4(o.rgb, o.a * vS.z);
    #include <colorspace_fragment>
  }`;

function flagGeometry() {
  const pole = new THREE.CylinderGeometry(0.07, 0.09, 4.4, 6).translate(0, 2.2, 0).toNonIndexed(),
    knob = new THREE.OctahedronGeometry(0.18).translate(0, 4.5, 0),
    cloth = new THREE.PlaneGeometry(2.3, 1.35, 8, 3).translate(1.2, 3.6, 0).toNonIndexed();
  const parts = [[pole, 0], [knob, 0], [cloth, 1]], p = [], n = [], k = [];
  for (const [g, c] of parts) {
    p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) k.push(c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('cloth', new THREE.Float32BufferAttribute(k, 1));
  return g;
}

// ================================================================== colours

export const ORDER_COLOR = {
  move: lin('#9fe6b4'), attackMove: lin('#ff9a4d'), attack: lin('#ff5a3c'), patrol: lin('#6db8ff'), guard: lin('#d9f1ff'), build: lin('#ffcf5e'),
  reclaim: lin('#a8dcca'), reclaimArea: lin('#a8dcca'), repair: lin('#7fe58f'), capture: lin('#58e6d9'), ability: lin('#fff0c4'), rally: lin('#ffcf5e'),
    stop: lin('#c9c4b4'),
};
const SIGN = 1400;                                                            // ms the sign beside a new order stays
const RANGE = { direct: lin('#ff6f4a'), high: lin('#ffc24d'), air: lin('#6db8ff'), radar: lin('#46d6c0'), shield: lin('#bfe6ff'),
  work: lin('#a8dcca') };
const plot = o => Math.round(o.x) * 4099 + Math.round(o.z);
const SELECT = lin('#ffe9b0'), GOOD = lin('#5cf0a0'), BAD = lin('#ff4a32'), FOE = lin('#ff5a3c'), NEUTRAL = lin('#e8dcae'),
  GOAL = lin('#f2a31b'), WARN = lin('#ffd45e'), CARE = lin('#ffe24a'), BOND = lin('#eafff2'), LOOSE = lin('#c9dcd9'), SHADE = [0, 0, 0];
const SLANT_X = SUN_DIR.x / SUN_DIR.y, SLANT_Z = SUN_DIR.z / SUN_DIR.y;      // how far a shadow falls for every step up

// Does structure `a` give something useful to its neighbour `b`?
function helps(a, b) {
  const g = a.adj && ADJACENCY[a.role];
  if (!g) return false;
  return !!((g.buildPowerCost && b.factory) || (g.upkeep && b.upkeep > 0) || (g.extract && b.tags?.includes('extractor'))
    || (g.powerGen && b.tags?.includes('power')));
}
const tmpRGB = [0, 0, 0], rgbOf = c => { tmpRGB[0] = c.r; tmpRGB[1] = c.g; tmpRGB[2] = c.b; return tmpRGB; };
const defOf = d => (typeof d === 'string' ? DEFS[d] : d && d.id ? DEFS[d.id] || d : null);

// ================================================================== the view

const MAX_CHAIN = 420, COMING = 9;          // seconds the arrow of a warning stays on the ground

export class Overlays {
  constructor(ctx) {
    this.ctx = ctx; const scene = ctx.world.scene, h = ctx.ground.uniform;
    this.u = { uHeight: h, uTime: { value: 0 }, uDash: { value: 4 }, uView: { value: new THREE.Vector2(1, 1) }, uPx: { value: 0.001 } };
    const mat = (vertexShader, fragmentShader, extra) => new THREE.ShaderMaterial({ uniforms: this.u, vertexShader, fragmentShader,
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, ...extra });
    const patch = gridGeometry(12), quad = gridGeometry(1), mark = { iRect: 4, iCol: 4, iPar: 4 };
    this.marks = new Layer(scene, patch, mat(MARK_VERT, MARK_FRAG), 900, mark, 8, 'marks');
    this.top = new Layer(scene, patch, mat(MARK_VERT, MARK_FRAG, { depthTest: false }), 420, mark, 50, 'marks-top');
    this.rings = new Layer(scene, stripGeometry(180), mat(RING_VERT, RING_FRAG), 48, { iRing: 4, iCol: 4 }, 9, 'ranges');
    this.lines = new Layer(scene, stripGeometry(14), mat(LINE_VERT, LINE_FRAG), 3000, { iSeg: 4, iCol: 4, iPar: 4 }, 10, 'orders');
    this.bars = new Layer(scene, quad, mat(BAR_VERT, BAR_FRAG, { depthTest: false }), 700, { iPos: 4, iVal: 4, iX: 2 }, 55, 'bars');
    this.flags = new Layer(scene, flagGeometry(), new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.DoubleSide,
      vertexShader: /* glsl */`
        uniform float uTime; attribute float cloth; attribute vec4 iPos; attribute vec4 iCol; varying vec3 vC; varying vec3 vN; varying vec4 vF;
        void main() {
          vF = vec4(position.xy, cloth, iCol.w);
          vec3 p = position; float w = cloth * p.x; p.z += sin(p.x * 2.6 - uTime * 6.0 + iPos.x) * 0.16 * w; p.y -= 0.05 * w * w;
          vN = normalize(normal + cloth * vec3(cos(p.x * 2.6 - uTime * 6.0 + iPos.x) * -0.5, 0.0, 0.0));
          vC = mix(vec3(0.45, 0.42, 0.34), iCol.rgb, cloth);
          if (iCol.w > 0.5) p = p.x * vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) + p.y * vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);   // held up to whoever looks: seen from high above, a flag on the ground is a thin line
          gl_Position = projectionMatrix * viewMatrix * vec4(iPos.xyz + p * iPos.w, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vC; varying vec3 vN; varying vec4 vF;
        void main() {
          float l = 0.55 + 0.55 * abs(dot(normalize(vN), normalize(vec3(-0.5, 0.6, -0.55)))); vec3 c = vC;
          if (vF.w > 0.5 && vF.z > 0.5) {                         // the flag of an army: pale, so that it stands out from units of its own colour, with two tails and a broad band
            float y = abs(vF.y - 3.6);
            if (vF.x > 1.6 + y * 1.2) discard;
            if (y > 0.27) c = vec3(0.95, 0.88, 0.7);
          }
          gl_FragColor = vec4(c * l, 1.0);
          #include <colorspace_fragment>
        }`,
    }), 48, { iPos: 4, iCol: 4 }, 0, 'flags');
    // the flag of an army stands in the thick of it, so it is drawn after the symbols (icons.js, 60): from far away they would hide it
    const cloth = this.flags.mesh.material.clone(); cloth.uniforms = this.u; cloth.transparent = true; cloth.depthTest = false; this.high = new Layer(scene, flagGeometry(), cloth, 24, { iPos: 4, iCol: 4 }, 61, 'flags-army');
    this.pings = Array.from({ length: 24 }, () => ({ t: 1, life: 0.7, x: 0, z: 0, r: 3, c: SELECT }));
    this.sign = { at: -1e9, x: 0, z: 0, kind: 0, c: SELECT };                // how a group goes where it was just sent: only the last order has one
    this.banners = new Map();                                                // way -> { x, z, lift }: flags that stand with an army, as the picture shows them
    this.goals = []; this.swing = new Swing();
    this.fires = new Map(); this.falls = new Map(); this.dt = 0;
    this.legs = new Set(); this.laid = new Set(); this.pt = { x: 0, z: 0, y: 0 }; this.nChain = 0;
  }

  // ---------------------------------------------------------------- primitives
  mark(layer, kind, x, z, hx, hz, rot, c, alpha, p1 = 0, p2 = 0) {
    const i = layer.slot(); if (i < 0) return; const { iRect: R, iCol: C, iPar: P } = layer.at, k = i * 4;
    R[k] = x; R[k + 1] = z; R[k + 2] = hx; R[k + 3] = hz; C[k] = c[0]; C[k + 1] = c[1]; C[k + 2] = c[2]; C[k + 3] = alpha; P[k] = kind;
    P[k + 1] = rot; P[k + 2] = p1; P[k + 3] = p2;
  }
  line(x0, z0, x1, z1, c, alpha, width, dashed = true, lift = 0.35) {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.min(14, Math.max(1, Math.ceil(len / 34))), { iSeg: S, iCol: C, iPar: P } = this.lines.at;
    for (let j = 0; j < n; j++) {
      const i = this.lines.slot(); if (i < 0) return; const k = i * 4, a = j / n, b = (j + 1) / n;
      S[k] = x0 + (x1 - x0) * a; S[k + 1] = z0 + (z1 - z0) * a; S[k + 2] = x0 + (x1 - x0) * b; S[k + 3] = z0 + (z1 - z0) * b;
      C[k] = c[0]; C[k + 1] = c[1]; C[k + 2] = c[2]; C[k + 3] = alpha; P[k] = len * a; P[k + 1] = width; P[k + 2] = dashed ? 1 : 0; P[k + 3] = lift;
    }
  }
  range(x, z, r, c, alpha, dashed = 0) {
    if (!(r > 0)) return;
    const { iRing: R, iCol: C } = this.rings.at;
    // a stack of guns needs one ring
    for (let i = 0; i < this.rings.n; i++) if (R[i * 4 + 2] === r && Math.abs(R[i * 4] - x) + Math.abs(R[i * 4 + 1] - z) < 5) return;
    const i = this.rings.slot(); if (i < 0) return; const k = i * 4;
    R[k] = x; R[k + 1] = z; R[k + 2] = r; R[k + 3] = dashed; C[k] = c[0]; C[k + 1] = c[1]; C[k + 2] = c[2]; C[k + 3] = alpha;
  }
  bar(x, y, z, px, hp, shield, work, rank, alpha, mine) {
    const i = this.bars.slot(); if (i < 0) return; const { iPos: A, iVal: V, iX: X } = this.bars.at, k = i * 4;
    A[k] = x; A[k + 1] = y; A[k + 2] = z; A[k + 3] = px; V[k] = hp; V[k + 1] = shield; V[k + 2] = work; V[k + 3] = rank; X[i * 2] = alpha;
    X[i * 2 + 1] = mine ? 1 : 0;
  }
  flag(x, z, c, scale, army = 0, lift = 0) {
    const l = army ? this.high : this.flags, i = l.slot(); if (i < 0) return; const { iPos: P, iCol: C } = l.at, k = i * 4;
    P[k] = x; P[k + 1] = Math.max(WATER, this.ctx.sim.map.heightAt(x, z)) + lift; P[k + 2] = z; P[k + 3] = scale; C[k] = c.r;
    C[k + 1] = c.g; C[k + 2] = c.b; C[k + 3] = army;
  }
  /** The flag of an army rides on the one who carries it, and glides over when somebody else takes it. */
  _banner(rally, dt) {
    if (this.banners.get(rally.way)?.seen) return this.banners.get(rally.way);          // several factories hold the same flag
    const r = this.ctx.units.recs.get(rally.lead), on = r && !r.unit.dead && r.def.domain !== 'air' ? r : null, x = on ? on.x : rally.x, z = on ? on.z : rally.z, lift = on ? on.model.height * 0.8 + this.zoomPx * 6 : 0;
    const b = this.banners.get(rally.way) || { x, z, lift, size: 1.4, lead: 0, slide: 0 }; this.banners.set(rally.way, b); b.seen = true;
    if (b.lead !== rally.lead) { b.slide = b.lead ? 1 : 0; b.lead = rally.lead; }
    b.slide = Math.max(0, b.slide - dt * 1.6); const k = on && !b.slide ? 1 : 1 - Math.exp(-dt * 5); b.x += (x - b.x) * k; b.z += (z - b.z) * k; b.lift += (lift - b.lift) * k;
    return b;
  }

  /** An order landed on the ground. pace: how a group goes there, see 'order' in the contract. */
  ping(kind, x, z, r = 3.4, pace = '') {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    Object.assign(this.sign, pace ? { at: performance.now(), x, z, kind: pace === 'hurry' ? MARK.rush : MARK.linked, c: pace === 'hurry' ? ORDER_COLOR.rally : ORDER_COLOR.move } : { at: -1e9 });
    let p = this.pings[0]; for (const q of this.pings) if (q.t >= 1) { p = q; break; } else if (q.t > p.t) p = q;
    p.t = 0; p.x = x; p.z = z; p.r = r; p.c = ORDER_COLOR[kind] || SELECT;
  }

  // ---------------------------------------------------------------- frame

  update(dt) {
    const { ctx } = this, { sim, me, units, game } = ctx, ui = game?.ui || {}, sel = ui.selection, far = ctx.world.rig.far || 0, cam = ctx.camera;
    this.u.uTime.value = (this.u.uTime.value + dt) % 3600; this.u.uView.value.set(ctx.viewW, ctx.viewH); this.u.uPx.value = ctx.pxAt1;
    // world units per pixel near the middle of the screen
    this.zoomPx = Math.max(0.01, ctx.world.rig.dist ? ctx.world.rig.dist * ctx.pxAt1 : cam.position.y * ctx.pxAt1);
    this.u.uDash.value = 2 ** Math.round(Math.log2(Math.max(1.5, this.zoomPx * 20)));
    for (const l of [this.marks, this.top, this.rings, this.lines, this.bars, this.flags, this.high]) l.begin();
    this.barsFor = game?.settings?.bars || 'hurt';       // the player may change it at any moment
    this.swing.begin();
    const near = 1 - clamp((far - 0.34) / 0.16, 0, 1), rangesOn = !!(ui.showRanges || ui.alt), blob = !units.shadows && near > 0;

    for (const r of units.recs.values()) {
      if (r.frame !== units.frame || !r.shown) continue;
      const u = r.unit, d = r.def, picked = !!sel?.has(u.id), hover = ui.hover === u.id, structure = d.domain === 'structure';
      if (blob && u.built > 0.3 && ctx.inView(r.x, r.y, r.z, d.radius * 2)) {
        const air = d.domain === 'air', s = d.radius * (air ? 1.5 : 1.7), off = air ? u.alt : Math.min(r.model.height, d.radius) * 0.42;
        this.mark(this.marks, MARK.shade, r.x - off * SLANT_X, r.z - off * SLANT_Z, s, s, 0, SHADE, air ? 0.45 : 0.75);
      }
      if (u.built < 1 && structure && r.vis === 3) {
        const c = ctx.teamColor(u.owner), s = (d.footprint || 2) * 2 + 0.5;
        this.mark(this.marks, MARK.pad, r.x, r.z, s, s, 0, rgbOf(c), 0.85 * near);
      }
      if (picked || hover) this._ring(r, u, d, picked, structure);
      if (u.grip && r.vis === 3) this._grip(r, u, d, structure);
      if (near > 0.01 && (picked || hover || r.vis === 3)) this._bars(r, u, d, picked, hover, near);
      if (picked && rangesOn) this._ranges(r.x, r.z, d, d.weapons?.length && (d.tags?.includes('defence') || d.tags?.includes('indirect'))
        ? 0.85 : 0.5, true);
    }
    const routes = ui.way?.all ? sim.unitsOf(me).filter(u => u.orders.length || u.rally).map(u => u.id) : sel ? [...sel] : [];
    this.dt = dt; if (routes.length) this._chains(routes, near, ui.way, dt);
    for (const [way, b] of this.banners) if (b.seen) b.seen = false; else this.banners.delete(way);
    if (ui.way?.army) for (const id of ui.way.army) {                                  // whom the flag in the hand, or under the mouse, would go with
      const r = units.recs.get(id); if (!r || r.unit.dead || sel?.has(id)) continue;
      const s = Math.max(this.zoomPx * 7, r.def.radius * 1.4 + 0.5); this.mark(this.top, MARK.hover, r.x, r.z, s, s, 0, ORDER_COLOR.rally, 1);
    }
    if (ui.aim && sel) this._aim(ui.aim, sel);
    this._goals(near);
    this._plans(ui, near); this._loose(ui); this._ghosts(ui); if (ui.face) lineUpMarks(this, ui.face);
    if (ui.mode?.kind === 'ability' && sel) {
      const a = ABILITIES[ui.mode.ability];
      if (a) for (const id of sel) {
        const r = units.recs.get(id);
        if (r && r.def.abilities?.includes(ui.mode.ability)) this.range(r.x, r.z, a.range, ORDER_COLOR.ability, 0.95);
      }
    }
    for (const p of this.pings) if (p.t < 1) {
      const s = Math.max(p.r, this.zoomPx * 26); this.mark(this.top, MARK.ping, p.x, p.z, s, s, 0.785, p.c, 1, p.t); p.t += dt / p.life;
    }
    const g = this.sign, t = (performance.now() - g.at) / SIGN;                          // by the clock on the wall: an order given while the war stands still shows it too, and lets go of it
    if (t < 1) {                                                                        // above the point on the screen, whichever way the view is turned
      const s = Math.max(2.6, this.zoomPx * 24), up = Math.max(3.4, this.zoomPx * 26) * 1.3 + s * 0.55, { yaw = 0 } = ctx.world.rig, c = Math.cos(yaw), n = Math.sin(yaw);
      this.mark(this.top, g.kind, g.x - n * up, g.z - c * up, s, s, yaw, g.c, Math.min(1, 0.5 + t * 6, (1 - t) * 4));
    }
    if (ui.coming?.length) {
      const real = dt / (game?.speed || 1);                  // the seconds of the player, so that it can be read at 4x too
      for (const w of ui.coming) { w.t += real; const s = Math.max(6, this.zoomPx * 24); if (!ctx.world.rig.playing) this.mark(this.top, MARK.coming, w.x, w.z, s, s, w.h, WARN, clamp(w.t * 5, 0, 1) * clamp(COMING - w.t, 0, 1)); }
      ui.coming = ui.coming.filter(w => w.t < COMING);
    }
    for (const l of [this.marks, this.top, this.rings, this.lines, this.bars, this.flags, this.high]) l.end();
  }

  _ring(r, u, d, picked, structure) {
    const foe = u.owner !== this.ctx.me, war = foe && this.ctx.sim.diplomacy?.hostile?.(this.ctx.me, u.owner),
      c = foe ? (war ? FOE : NEUTRAL) : SELECT, a = picked ? 1 : 0.6, min = this.zoomPx * 7;
    if (structure) { const s = Math.max(min, (d.footprint || 2) * 2 + 0.7); this.mark(this.marks, MARK.square, r.x, r.z, s, s, 0, c, a); return; }
    const s = Math.max(min, d.radius * 1.4 + 0.5);
    this.mark(this.marks, picked ? MARK.circle : MARK.hover, r.x, r.z, s, s, -r.h, c, a);
    if (d.domain === 'air' && u.alt > 4) this.line(r.x, r.z, r.x + Math.sin(r.h) * s, r.z + Math.cos(r.h) * s, c, 0.5 * a, 1.2, false);
  }

  /** Somebody is taking this over: what is left of the old colour, and how much of the new. */
  _grip(r, u, d, structure) {
    const s = Math.max(structure ? (d.footprint || 2) * 2 * 1.45 : d.radius * 1.8 + 1, this.zoomPx * 13), { top, ctx } = this;
    this.mark(top, MARK.take, r.x, r.z, s, s, 0, rgbOf(ctx.teamColor(u.owner)), 0.75, 1, 1);
    this.mark(top, MARK.take, r.x, r.z, s, s, 0, rgbOf(ctx.teamColor(u.grip.by)), 1, u.grip.share);
  }

  _bars(r, u, d, picked, hover, near) {
    const building = u.built < 1, busy = u.upgrading != null || (u.producing && (picked || hover)),
      hurt = u.hp < u.maxHp * 0.985 || (u.maxShield > 0 && u.shield < u.maxShield * 0.97);
    if (this.barsFor === 'selected') { if (!picked && !hover && !building && u.upgrading == null) return;
    } else if (this.barsFor !== 'always') {
      if (!picked && !hover && !hurt && !building && !busy) return;
      if (u.owner !== this.ctx.me && !hover && !picked && u.built >= 1 && u.hp >= u.maxHp * 0.985) return;
    }
    if (!this.ctx.inView(r.x, r.y, r.z, d.radius + 6)) return;
    const y = r.y + r.model.height * (d.look || 1) * (building ? Math.max(0.3, u.built) : 1) + 0.7, dist = this.ctx.distTo(r.x, y, r.z),
      px = clamp((d.radius * 1.7) / (dist * this.ctx.pxAt1), 16, d.experimental ? 150 : 76);
    const work = building ? u.built : u.upgrading != null ? u.upgrading : busy ? u.producing.progress || 0 : -1;
    this.bar(r.x, y, r.z, Math.round(px), clamp(u.hp / (u.maxHp || 1), 0, 1),
      u.maxShield > 0 && u.built >= 1 ? clamp(u.shield / u.maxShield, 0, 1) : -1, work, u.vet || 0, near * (picked || hover ? 1 : 0.8),
      u.owner === this.ctx.me);
  }

  _ranges(x, z, d, alpha, own) {
    for (const w of d.weapons || []) {
      if (w.kind === 'stomp' || w.kind === 'bomb') continue;
      const c = w.targets === 'air' ? RANGE.air : w.arc === 'high' ? RANGE.high : RANGE.direct;
      this.range(x, z, w.range, c, alpha); if (w.minRange > 0) this.range(x, z, w.minRange, c, alpha * 0.8, 1);
    }
    if (d.shield?.radius) this.range(x, z, d.shield.radius, RANGE.shield, alpha);
    if (d.radar && (d.domain === 'structure' || !d.weapons?.length)) this.range(x, z, d.radar, RANGE.radar, alpha * 0.8);
    if (own && d.build?.range && !this.ctx.sim.players[this.ctx.me].cheats.reach) this.range(x, z, d.build.range, RANGE.work, alpha * 0.7, 1);
  }

  /** Where an order points, into this.pt. */
  _goal(o, held) {
    const p = this.pt;
    if (o.way) { const at = o.way === held?.way ? held : { x: o.gx, z: o.gz }; p.x = at.x; p.z = at.z; return true; }        // one point for everybody who was sent there together
    if (o.target) {
      const r = this.ctx.units.recs.get(o.target);
      if (r && r.vis > 0 && !r.unit.dead) { p.x = r.x; p.z = r.z; return true; }
      const w = this.ctx.sim.wrecks?.get?.(o.target); if (w) { p.x = w.x; p.z = w.z; return true; }
    }
    if (Number.isFinite(o.x) && Number.isFinite(o.z)) { p.x = o.x; p.z = o.z; return true; }
    return false;
  }

  _chains(sel, near, { lit = 0, held = null } = {}, dt = 0) {
    const { units } = this.ctx, crowd = sel.length, spot = (x, z) => Math.round(x) * 4099 + Math.round(z), first = clamp(1.15 - crowd / 60, 0.3, 0.9), node = Math.max(1.5, this.zoomPx * 7);
    this.legs.clear(); let count = 0; const own = [];
    for (const id of sel) {
      const r = units.recs.get(id); if (!r || r.owner !== this.ctx.me || r.unit.dead) continue;
      const u = r.unit; let x = r.x, z = r.z, px = 0, pz = 0, patrols = 0;
      if (u.orders) for (let i = 0; i < u.orders.length && count < MAX_CHAIN; i++) {
        const o = u.orders[i]; if (!o || !this._goal(o, held)) continue;
        const gx = this.pt.x, gz = this.pt.z, c = ORDER_COLOR[o.type] || SELECT;
        // Legs shared by a whole group are drawn once, and there and back is one line as well. The way of each unit to its first
        // point comes last: should there ever be too many lines, only some of a crowd that goes the same way are missing
        if (!i) own.push([x, z, gx, gz, c]);
        else {
          const a = spot(x, z), b = spot(gx, gz), turn = a > b && o.type === 'patrol' && u.orders[i - 1].type === 'patrol' && u.orders.filter(q => q.type === 'patrol').length === 2;
          const leg = turn ? b * 4194304 + a : a * 4194304 + b;
          if (!this.legs.has(leg)) { this.legs.add(leg); count++; this.line(x, z, gx, gz, c, 0.85, 1.8); }
          if (o.tend && u.orders[i - 1].tend) this._tool(leg, x, z, gx, gz);
        }
        const end = spot(gx, gz) * 16 + 7.5, mine = o.way && o.way === lit;
        if (!this.legs.has(end)) {
          this.legs.add(end);
          if (o.type === 'attack' && o.target) {
            const t = units.recs.get(o.target), s = Math.max(node, (t?.def.radius || 2) * 1.6);
            this.mark(this.top, MARK.reticle, gx, gz, s, s, 0, c, 0.95);
          } else this.mark(this.top, MARK.node, gx, gz, mine ? node * 1.5 : node, mine ? node * 1.5 : node, 0, mine ? SELECT : c, 0.95, i * 0.13);
          if (mine) this.mark(this.top, MARK.hover, gx, gz, node * 1.9, node * 1.9, 0, SELECT, 1);
          if (o.type === 'build') this._queued(o, near);
        }
        if (o.place) this._fire(u, o, gx, gz, i);
        if (o.type === 'patrol') { if (!patrols++) { px = gx; pz = gz; } }
        x = gx; z = gz;
      }
      // a round looks the same all the way, so the leg that closes it does too
      const home = spot(x, z) * 4194304 + spot(px, pz);
      if (patrols > 2 && !this.legs.has(home)) { this.legs.add(home); this.line(x, z, px, pz, ORDER_COLOR.patrol, 0.85, 1.8); }
      if (patrols > 2 && u.orders.some(q => q.tend)) this._tool(home, x, z, px, pz);
      if (u.rally && Number.isFinite(u.rally.x)) {
        const army = u.rally.on && u.rally.way !== held?.way, at = u.rally.way && u.rally.way === held?.way ? held : army ? this._banner(u.rally, dt) : u.rally, big = Math.max(1, this.zoomPx * 7);
        this.line(r.x, r.z, at.x, at.z, ORDER_COLOR.rally, 0.7, 1.5);
        if (u.rally.way && u.rally.way === lit) this.mark(this.top, MARK.hover, at.x, at.z, big * 1.9, big * 1.9, 0, SELECT, 1);
        const flag = spot(at.x, at.z) * 16 + 9.5; if (!this.legs.has(flag)) { this.legs.add(flag); this.flag(at.x, at.z, this.ctx.teamColor(u.owner), army ? big * at.size : big, army ? 1 : 0, army ? at.lift : 0); }
      }
    }
    for (const [x, z, gx, gz, c] of own) this.line(x, z, gx, gz, c, first, 1.8);
    this._fires();
  }

  /** The spanner on a round that builders work along: small, upright, in the middle of the leg. Once for each leg, also when tanks go the same round and drew the line. */
  _tool(leg, x0, z0, x1, z1) {
    if (this.legs.has(leg + 0.25)) return; this.legs.add(leg + 0.25);
    const s = Math.max(1.1, this.zoomPx * 8.5), len = Math.hypot(x1 - x0, z1 - z0), x = (x0 + x1) / 2, z = (z0 + z1) / 2; if (len < s * 6) return;
    this.mark(this.top, MARK.shade, x, z, s * 2, s * 2, 0, SHADE, 1); this.mark(this.top, MARK.tool, x, z, s, s, Math.PI * 0.75 + this.ctx.world.rig.yaw, ORDER_COLOR.repair, 1);
  }

  // A place under fire is drawn once for all its guns, as wide as the widest of them scatters.
  _fire(u, o, x, z, turn) {
    let f = this.fires.get(o.way); if (!f) this.fires.set(o.way, f = { x, z, guns: [], live: false, turn });
    f.guns.push(u); f.live = f.live || u.cmdGround === o; f.turn = Math.min(f.turn, turn);
  }
  _fires() {
    const { sim, me } = this.ctx, falls = new Map();
    for (const [way, { x, z, guns, live, turn }] of this.fires) {
      const want = fallOf(sim, me, guns, x, z), was = this.falls.get(way), r = was && this.dt ? was + (want - was) * Math.min(1, this.dt * 5) : want;
      falls.set(way, r); const s = Math.max(r, this.zoomPx * 22); this.mark(this.top, MARK.shell, x, z, s, s, 0, bystander(sim, me, x, z, r) ? CARE : ORDER_COLOR.attack, turn ? 0.65 : 1, live ? 1 : 0);
    }
    this.falls = falls; this.fires.clear();
  }
  /** The same under the pointer before the order is given. Guns that cannot move show how far they reach. */
  _aim({ x, z, r, why, who }, sel) {
    const { sim, me } = this.ctx;
    const s = Math.max(r, this.zoomPx * 22); this.mark(this.top, MARK.shell, x, z, s, s, 0, why ? NEUTRAL : who ? CARE : ORDER_COLOR.attack, why ? 0.7 : 0.8, 0);       // a tower hits one spot: still a ring that can be seen
    for (const id of sel) {
      const u = sim.unit(id), w = u?.def.weapons[0]; if (!u || u.owner !== me || u.def.domain !== 'structure' || !canShell(u)) continue;
      this.range(u.x, u.z, w.range, RANGE.high, 0.9); if (w.minRange > 0) this.range(u.x, u.z, w.minRange, RANGE.high, 0.7, 1);
    }
  }
  // A building that is ordered but not started stands on its plot as a pale ghost.
  _queued(o) {
    this.laid.add(plot(o));
    const d = defOf(o.def), at = this.ctx.game?.ui?.site, lit = same(at?.lit, o), half = d ? (d.footprint || Math.ceil(d.radius)) * 2 : 0;
    if (same(at?.lifted, o)) { this.mark(this.marks, MARK.pad, o.x, o.z, half, half, 0, ORDER_COLOR.build, 0.3); return; }        // it is in the player's hand
    if (lit) { const s = Math.max(half + 0.6, this.zoomPx * 11); this.mark(this.top, MARK.lit, o.x, o.z, s, s, 0, SELECT, 1); }
    if (!d || d.domain !== 'structure') {
      if (d) this.ctx.units.holo(d.id, o.x, this.ctx.sim.map.heightAt(o.x, o.z), o.z, o.rot || 0, 1, 0.72, 0.25, 0.4); return;
    }
    // already begun
    for (const r of this.ctx.units.recs.values()) if (r.def.domain === 'structure' && r.frame === this.ctx.units.frame
      && Math.abs(r.x - o.x) < 2 && Math.abs(r.z - o.z) < 2) return;
    const s = (d.footprint || 2) * 2; this.mark(this.marks, MARK.pad, o.x, o.z, s, s, 0, ORDER_COLOR.build, 0.45);
    this.ctx.units.holo(d.id, o.x, this.ctx.sim.map.heightAt(o.x, o.z), o.z, this.swing.to(plot(o), o.rot || 0), 1, 0.68, 0.22, 0.42);
    if (same(at?.exit, o)) exitArrow(this, o.x, o.z, o.def, this.swing.to(plot(o), o.rot || 0), at.exit.exit, BAD);
  }

  // The plans of all our other builders, while the player wants to see them: what is not on the ground yet, without the routes.
  _plans(ui, near) {
    if (ui.plans) {
      const { sim, me } = this.ctx, node = Math.max(1.5, this.zoomPx * 7);
      for (const s of planOf(sim, sim.unitsOf(me))) {
        if (this.laid.has(plot(s)) || s.frame) continue;                                  // begun: the frame itself stands there
        this.mark(this.top, MARK.node, s.x, s.z, node, node, 0, ORDER_COLOR.build, 0.95);
        if (!ui.ghosts?.some(g => same(g, s))) this._queued(s, near);                     // under the hand it is the building in hand that shows
      }
    }
    this.laid.clear();
  }

  // Plans whose builder is lost. Nobody works on them, so they are only the outline of a plan, but they show without being asked for.
  _loose(ui) {
    const { sim, me, units, game } = this.ctx, node = Math.max(1.1, this.zoomPx * 5); if (this.ctx.world.rig.playing) return;
    for (const b of looseOf(sim, me)) {
      const lit = game?.ui?.site?.batch === b.id; let last = null;
      for (const s of b.sites) {
        const d = defOf(s.def), half = (d.footprint || Math.ceil(d.radius)) * 2;
        if (lit && last) this.line(last.x, last.z, s.x, s.z, LOOSE, 0.8, 1.6); last = s;               // whose turn it is after whom
        if (lit) { const e = Math.max(half + 0.6, this.zoomPx * 11); this.mark(this.top, MARK.lit, s.x, s.z, e, e, 0, SELECT, 1); }
        this.mark(this.top, MARK.node, s.x, s.z, node, node, 0, LOOSE, 0.8);
        if (s.frame) continue;
        this.mark(this.marks, MARK.pad, s.x, s.z, half, half, 0, LOOSE, lit ? 0.6 : 0.35);
        if (!ui.ghosts?.some(g => same(g, s))) units.holo(d.id, s.x, sim.map.heightAt(s.x, s.z), s.z, s.rot || 0, LOOSE[0], LOOSE[1], LOOSE[2], lit ? 0.5 : 0.24);
      }
    }
  }

  // Where the active objectives are: a ring on the ground when near, corner brackets of a steady size in the far view. signs.js writes the title under it.
  _goals(near) {
    this.goals.length = 0; if (this.ctx.world.rig.playing) return;
    for (const o of this.ctx.sim.mission?.objectives || []) {
      if (o.state !== 'active' || !o.marker) continue;
      const { x, z } = o.marker, r = Math.max(12, this.zoomPx * 18), c = o.primary ? GOAL : NEUTRAL; this.goals.push({ o, x, z, r });
      if (near > 0) this.range(x, z, r, c, 0.9 * near, 1);
      if (near < 1) this.mark(this.top, MARK.square, x, z, r, r, 0, c, 1 - near);
    }
  }

  // The building in hand: light in the shape of the thing, its reach, and which neighbours would gain from it.
  _ghosts(ui) {
    const ghosts = ui.ghosts; if (!ghosts || !ghosts.length) return;
    const { units, sim, me } = this.ctx, d0 = defOf(ghosts[0].def), planned = d0?.footprint && on('ringIt') ? groundOf(sim, me, ui.site?.lifted).filter(v => v.planned) : [];
    let rings = 0;
    for (const g of ghosts) {
      const d = defOf(g && g.def); if (!d || !Number.isFinite(g.x) || !Number.isFinite(g.z)) continue;
      const ok = g.ok !== false, c = ok ? GOOD : BAD, s = d.footprint ? d.footprint * 2 : d.radius * 1.2, y = sim.map.heightAt(g.x, g.z);
      this.mark(this.marks, ok ? MARK.pad : MARK.blocked, g.x, g.z, s, s, 0, c, 0.9);
      const rot = this.swing.to('hand', g.rot || 0); units.holo(d.id, g.x, y + 0.05, g.z, rot, c[0], c[1], c[2], ok ? 0.86 : 0.8);
      if (g.exit) exitArrow(this, g.x, g.z, g.def, rot, g.exit, BAD);
      if (g.way && (ui.plans || g.way.batch)) {                                                            // the planned building it would stand on
        const w = defOf(g.way.def), e = Math.max((w?.footprint || 2) * 2 + 0.6, this.zoomPx * 11); this.mark(this.top, MARK.lit, g.way.x, g.way.z, e, e, 0, BAD, 1);
      }
      if (rings++ < 4) this._ranges(g.x, g.z, d, 0.8, false);
      if (!ok || !d.footprint) continue;
      for (const r of units.recs.values()) { // neighbours that already stand
        const n = r.def; if (r.owner !== me || !n.footprint || r.frame !== units.frame) continue;
        this._bond(g.x, g.z, d, r.x, r.z, n, true);
      }
      for (const v of planned) this._bond(g.x, g.z, d, v.x, v.z, v.def, true);        // and the ones that will
      // and the rest of a dragged row
      for (const q of ghosts) {
        if (q === g) break; const n = defOf(q.def); if (n?.footprint && q.ok !== false) this._bond(g.x, g.z, d, q.x, q.z, n, false);
      }
    }
  }
  _bond(x, z, d, nx, nz, n, light) {
    const reach = d.footprint * 2 + n.footprint * 2, dx = nx - x, dz = nz - z, ax = Math.abs(dx), az = Math.abs(dz);
    const touchX = Math.abs(ax - reach) < 1.2 && az < reach - 1.2, touchZ = Math.abs(az - reach) < 1.2 && ax < reach - 1.2;
    if ((!touchX && !touchZ) || (!helps(d, n) && !helps(n, d))) return;
    const s = n.footprint * 2 + 0.2; if (light) this.mark(this.top, MARK.lit, nx, nz, s, s, 0, GOOD, 0.9);
    const ex = touchX ? x + Math.sign(dx) * d.footprint * 2 : (Math.max(x - d.footprint * 2, nx - n.footprint * 2)
      + Math.min(x + d.footprint * 2, nx + n.footprint * 2)) / 2;
    const ez = touchZ ? z + Math.sign(dz) * d.footprint * 2 : (Math.max(z - d.footprint * 2, nz - n.footprint * 2)
      + Math.min(z + d.footprint * 2, nz + n.footprint * 2)) / 2;
    this.mark(this.top, MARK.link, ex, ez, 2, 2, touchX ? 0 : Math.PI / 2, BOND, 1);
  }

  dispose() { for (const l of [this.marks, this.top, this.rings, this.lines, this.bars, this.flags, this.high]) l.dispose(); }
}
