// Draws every unit, structure, wreck and hologram as instanced meshes.
//
// A model arrives as a small tree of parts. Parts that never move are merged into whatever carries them, so a tank
// is two or three meshes, not nine. Each definition owns one Batch: one InstancedMesh per remaining part, all fed
// from the same per-instance attributes. Every batch shares one material, so there is one shader for the whole army.
import * as THREE from 'three';
import { DEFS } from '../data/units.js';
import { getModel } from './models/index.js';
import { SUN_DIR, WIND } from './sky.js';

const TAU = Math.PI * 2, NO_CLIP = 1e5;
const KNEELS = 3, RISEN = 7.6;       // seconds after landing: the Hierarch begins to get up, and stands. See RISE in sim/mission.js
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const lerpAngle = (a, b, t) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return a + d * t; };
const hash01 = n => {
  let h = Math.imul(n | 0, 374761393) ^ 0x3c6ef35f; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// ================================================================== models: from part tree to draw groups

const YAW = 1, PITCH = 2, RECOIL = 3, SPIN = 4, LEG = 5, ARM = 6, BOB = 7, FACE = 8;
const ANIM = { yaw: YAW, pitch: PITCH, recoil: RECOIL, spin: SPIN, leg: LEG, arm: ARM, bob: BOB, face: FACE };
const AXIS = { x: 0, y: 1, z: 2 };
const HEADING = { sun: Math.atan2(SUN_DIR.x, SUN_DIR.z), wind: Math.atan2(WIND.x, WIND.y) }; // where a 'face' part looks, however its machine stands

// Shown if a model is missing or broken: a plain hull, so that a unit is never invisible.
function spareModel(def) {
  const r = def.radius || 2, h = def.height || 2, g = new THREE.BoxGeometry(r * 1.5, h * 0.8, r * 1.8);
  g.translate(0, h * 0.4, 0);
  const n = g.attributes.position.count, color = new Float32Array(n * 3).fill(0.12), team = new Float32Array(n).fill(0.6),
    glow = new Float32Array(n);
  g.setAttribute('color', new THREE.BufferAttribute(color, 3)); g.setAttribute('team', new THREE.BufferAttribute(team, 1));
  g.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
  return { parts: [{ name: 'hull', geometry: g, parent: -1, pivot: [0, 0, 0], anim: null }], height: h, radius: r, muzzles: {} };
}

function mergeGroup(list) {
  let nv = 0, ni = 0;
  for (const { geometry: g } of list) { const c = g.attributes.position.count; nv += c; ni += g.index ? g.index.count : c; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), tg = new Float32Array(nv * 2),
    idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, k = 0;
  for (const { geometry: g, x, y, z } of list) {
    const { position: P, normal: N, color: C, team: T, glow: G } = g.attributes, c = P.count;
    for (let i = 0; i < c; i++) {
      const o = (v + i) * 3;
      pos[o] = P.getX(i) + x; pos[o + 1] = P.getY(i) + y; pos[o + 2] = P.getZ(i) + z;
      if (N) { nor[o] = N.getX(i); nor[o + 1] = N.getY(i); nor[o + 2] = N.getZ(i); } else nor[o + 1] = 1;
      if (C) { col[o] = C.getX(i); col[o + 1] = C.getY(i); col[o + 2] = C.getZ(i); } else col[o] = col[o + 1] = col[o + 2] = 0.2;
      tg[(v + i) * 2] = T ? T.getX(i) : 0; tg[(v + i) * 2 + 1] = G ? G.getX(i) : 0;
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[k++] = g.index.getX(i) + v; else for (let i = 0; i < c; i++) idx[k++] = i + v;
    v += c;
  }
  const a = (arr, n) => new THREE.BufferAttribute(arr, n);
  return { position: a(pos, 3), normal: a(nor, 3), color: a(col, 3), aTG: a(tg, 2), index: a(idx, 1) };
}

/** Places on the skin where fire and smoke can sit: upward faces, spread as far apart as possible. [x, y, z, x, y, z, ...] */
function burnSpots(groups, height, want = 6) {
  const c = [];
  const gather = g => {
    if (!g.buffers) return;
    let ox = g.px, oy = g.py, oz = g.pz;
    for (let q = g.parent; q > 0; q = groups[q].parent) { ox += groups[q].px; oy += groups[q].py; oz += groups[q].pz; }
    const p = g.buffers.position.array, n = g.buffers.normal.array, ix = g.buffers.index.array;
    for (let i = 0; i < ix.length; i += 3) { // middles of triangles, so a spot is never on a bare corner
      const a = ix[i] * 3, b = ix[i + 1] * 3, d = ix[i + 2] * 3; if (n[a + 1] < 0.6) continue;
      const y = (p[a + 1] + p[b + 1] + p[d + 1]) / 3 + oy; if (y < height * 0.22) continue;
      const area = Math.abs((p[b] - p[a]) * (p[d + 2] - p[a + 2]) - (p[d] - p[a]) * (p[b + 2] - p[a + 2])); if (area < 0.12) continue;
      c.push([(p[a] + p[b] + p[d]) / 3 + ox, y, (p[a + 2] + p[b + 2] + p[d + 2]) / 3 + oz]);
    }
  };
  gather(groups[0]); if (!c.length) groups.forEach(gather); // the still body first: fire must not ride on a spinning part
  if (!c.length) return [0, height * 0.7, 0];
  const out = [], far = c.map(() => Infinity); let k = 0;
  for (let i = 1; i < c.length; i++) if (Math.hypot(c[i][0], c[i][2]) < Math.hypot(c[k][0], c[k][2])) k = i;
  while (out.length < want * 3) {
    const s = c[k]; out.push(s[0], s[1], s[2]); let best = 0; k = -1;
    for (let i = 0; i < c.length; i++) {
      far[i] = Math.min(far[i], Math.hypot(c[i][0] - s[0], c[i][1] - s[1], c[i][2] - s[2])); if (far[i] > best) { best = far[i]; k = i; }
    }
    if (k < 0 || best < 0.5) break;
  }
  return out;
}

const compiled = new Map();
export function compileModel(defId) {
  let c = compiled.get(defId);
  if (c) return c;
  const def = DEFS[defId];
  let m = null;
  try { m = getModel(defId); } catch (e) { console.warn('model failed:', defId, e); }
  if (!m || !m.parts || !m.parts.length) m = spareModel(def || { radius: 2, height: 2 });
  const groups = [{ parent: -1, px: 0, py: 0, pz: 0, kind: 0, list: [] }], at = [];
  const resolve = i => {
    if (at[i]) return at[i];
    const p = m.parts[i], up = p.parent >= 0 && p.parent !== i && m.parts[p.parent] ? resolve(p.parent) : { g: 0, x: 0, y: 0, z: 0 };
    const [x, y, z] = p.pivot || [0, 0, 0], a = p.anim, kind = a ? ANIM[a.type] || 0 : 0;
    if (!kind) at[i] = { g: up.g, x: up.x + x, y: up.y + y, z: up.z + z };
    else {
      groups.push({
        parent: up.g, px: up.x + x, py: up.y + y, pz: up.z + z, kind, list: [], weapon: a.weapon | 0, dist: a.dist ?? 0.6,
          axis: AXIS[a.axis] ?? 1, speed: a.speed ?? 2,
        working: a.when === 'working', phase: a.phase || 0, swing: a.swing ?? 0.5, lift: a.lift ?? 0, amp: a.amp ?? 0.1,
        heading: HEADING[a.to] ?? 0, sway: a.sway ?? 0,
      });
      at[i] = { g: groups.length - 1, x: 0, y: 0, z: 0 };
    }
    return at[i];
  };
  m.parts.forEach((p, i) => {
    const o = resolve(i); if (p.geometry?.attributes?.position) groups[o.g].list.push({ geometry: p.geometry, x: o.x, y: o.y, z: o.z });
  });
  let stride = 0;
  for (const g of groups) {
    g.buffers = g.list.length ? mergeGroup(g.list) : null; g.list = null;
    // How far the body travels in one full walk cycle, from the length and swing of the top leg part, so feet do not slide.
    if (g.kind === LEG && groups[g.parent].kind !== LEG) {
      let h = g.py, q = g.parent;
      while (q > 0) {
        h += groups[q].py; q = groups[q].parent;
      } stride = Math.max(stride, 4 * h * Math.sin(Math.min(1.2, Math.abs(g.swing) || 0.4)));
    }
  }
  const muzzles = {};
  for (const w in m.muzzles || {}) muzzles[w] = (m.muzzles[w] || []).map(q => {
    const o = at[q.part] || { g: 0, x: 0, y: 0, z: 0 }; return { g: o.g, x: o.x + (q.x || 0), y: o.y + (q.y || 0), z: o.z + (q.z || 0) };
  });
  c = { id: defId, def, groups, muzzles, height: m.height || def?.height || 3, radius: m.radius || def?.radius || 2,
    stride: stride || Math.max(1.5, (def?.radius || 2) * 2.2), hasLegs: stride > 0 };
  // the measures of a leg, for whoever has to go down on a knee: hip height, thigh, its lean at rest, shin
  const thigh = groups.findIndex(g => g.kind === LEG && groups[g.parent].kind !== LEG), shin = groups.find(g => g.kind === LEG && g.parent === thigh);
  if (shin) { const hip = groups[thigh].py; c.leg = { hip, thigh: Math.hypot(shin.py, shin.pz), lean: Math.atan2(shin.pz, -shin.py), shin: hip + shin.py }; }
  c.spots = burnSpots(groups, c.height);
  compiled.set(defId, c);
  return c;
}

// ================================================================== small matrix kit (column major, no allocation)

// out = parent * translate(p) * rotate(axis, angle) * translateZ(tz)
function place(o, oi, m, mi, px, py, pz, axis, angle, ty, tz) {
  const m0 = m[mi], m1 = m[mi + 1], m2 = m[mi + 2], m4 = m[mi + 4], m5 = m[mi + 5], m6 = m[mi + 6], m8 = m[mi + 8], m9 = m[mi + 9],
    m10 = m[mi + 10];
  py += ty;
  let x = m0 * px + m4 * py + m8 * pz + m[mi + 12], y = m1 * px + m5 * py + m9 * pz + m[mi + 13], z = m2 * px + m6 * py + m10 * pz + m[mi + 14];
  if (angle === 0) {
    o[oi] = m0; o[oi + 1] = m1; o[oi + 2] = m2; o[oi + 4] = m4; o[oi + 5] = m5; o[oi + 6] = m6; o[oi + 8] = m8; o[oi + 9] = m9;
    o[oi + 10] = m10;
  } else {
    const c = Math.cos(angle), s = Math.sin(angle);
    if (axis === 1) {
      o[oi] = m0 * c - m8 * s; o[oi + 1] = m1 * c - m9 * s; o[oi + 2] = m2 * c - m10 * s; o[oi + 4] = m4; o[oi + 5] = m5; o[oi + 6] = m6;
      o[oi + 8] = m0 * s + m8 * c; o[oi + 9] = m1 * s + m9 * c; o[oi + 10] = m2 * s + m10 * c;
    } else if (axis === 0) {
      o[oi] = m0; o[oi + 1] = m1; o[oi + 2] = m2; o[oi + 4] = m4 * c + m8 * s; o[oi + 5] = m5 * c + m9 * s; o[oi + 6] = m6 * c + m10 * s;
      o[oi + 8] = m8 * c - m4 * s; o[oi + 9] = m9 * c - m5 * s; o[oi + 10] = m10 * c - m6 * s;
    } else {
      o[oi] = m0 * c + m4 * s; o[oi + 1] = m1 * c + m5 * s; o[oi + 2] = m2 * c + m6 * s; o[oi + 4] = m4 * c - m0 * s;
      o[oi + 5] = m5 * c - m1 * s; o[oi + 6] = m6 * c - m2 * s;
      o[oi + 8] = m8; o[oi + 9] = m9; o[oi + 10] = m10;
    }
  }
  if (tz) { x += o[oi + 8] * tz; y += o[oi + 9] * tz; z += o[oi + 10] * tz; }
  o[oi + 3] = o[oi + 7] = o[oi + 11] = 0; o[oi + 12] = x; o[oi + 13] = y; o[oi + 14] = z; o[oi + 15] = 1;
}

// Root matrix from a position, heading, up vector, pitch (nose up) and roll, with uniform scale.
function rootMatrix(o, x, y, z, h, nx, ny, nz, pitch, roll, s) {
  let fx = Math.sin(h), fz = Math.cos(h);
  let rx = ny * fz, ry = nz * fx - nx * fz, rz = -ny * fx; // right = up x forward
  let l = Math.hypot(rx, ry, rz) || 1; rx /= l; ry /= l; rz /= l;
  fx = ry * nz - rz * ny; let fy = rz * nx - rx * nz; fz = rx * ny - ry * nx; // forward = right x up
  if (pitch) {
    const c = Math.cos(pitch), q = Math.sin(pitch);
    const ax = fx * c + nx * q, ay = fy * c + ny * q, az = fz * c + nz * q;
    nx = nx * c - fx * q; ny = ny * c - fy * q; nz = nz * c - fz * q; fx = ax; fy = ay; fz = az;
  }
  if (roll) {
    const c = Math.cos(roll), q = Math.sin(roll);
    const ax = rx * c + nx * q, ay = ry * c + ny * q, az = rz * c + nz * q;
    nx = nx * c - rx * q; ny = ny * c - ry * q; nz = nz * c - rz * q; rx = ax; ry = ay; rz = az;
  }
  o[0] = rx * s; o[1] = ry * s; o[2] = rz * s; o[3] = 0; o[4] = nx * s; o[5] = ny * s; o[6] = nz * s; o[7] = 0;
  o[8] = fx * s; o[9] = fy * s; o[10] = fz * s; o[11] = 0; o[12] = x; o[13] = y; o[14] = z; o[15] = 1;
}

// ================================================================== shaders

const NOISE = /* glsl */`
  float uh(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float un(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(uh(i), uh(i + vec3(1,0,0)), f.x), mix(uh(i + vec3(0,1,0)), uh(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(uh(i + vec3(0,0,1)), uh(i + vec3(1,0,1)), f.x), mix(uh(i + vec3(0,1,1)), uh(i + vec3(1,1,1)), f.x), f.y), f.z); }`;

// iTeam: owner colour, seed.  iA: build clip height, damage, hit flash, wreck.  iB: fade, dimmed, heat, highlight.
const VERT_PARS = /* glsl */`
  attribute vec2 aTG; attribute vec4 iTeam; attribute vec4 iA; attribute vec4 iB;
  varying vec3 vWp; varying vec3 vOp; varying vec2 vTG;
  flat varying vec4 vTeam; flat varying vec4 vA; flat varying vec4 vB;
  ${NOISE}
  vec3 crumple(vec3 p) { // wrecks buckle: the same bend for every vertex at the same point, so no cracks open
    if (iA.w < 0.01) return p;
    vec3 q = p * 0.9 + iTeam.w * 40.0, d = vec3(un(q), un(q + 17.0), un(q + 31.0)) - 0.5;
    return p + d * iA.w * (0.34 + 0.085 * length(p));
  }`;
const VERT_BODY = /* glsl */`
  transformed = crumple(transformed);
  vOp = position; vTG = aTG; vTeam = iTeam; vA = iA; vB = iB;
  vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`;
const FRAG_PARS = /* glsl */`
  varying vec3 vWp; varying vec3 vOp; varying vec2 vTG;
  flat varying vec4 vTeam; flat varying vec4 vA; flat varying vec4 vB;
  uniform float uFade; uniform float uTime;
  ${NOISE}
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;
// The part of a building that is not there yet: a cage of light lines, drawn as solid pixels so it needs no blending.
const CAGE = /* glsl */`
  bool caged = vWp.y > vA.x;
  float cageLit = 0.0;
  if (vB.x * uFade < 0.995 && ign(gl_FragCoord.xy) >= vB.x * uFade) discard;
  if (caged) {
    vec3 q = vWp / 0.95, w = max(fwidth(q), vec3(1e-4)), n = abs(normalize(cross(dFdx(vWp), dFdy(vWp))));
    vec3 g = (0.5 - abs(fract(q) - 0.5)) / w;
    g += step(vec3(0.82), n) * 1e3;                         // a face has no lines along its own normal
    float ln = 1.0 - smoothstep(0.35, 1.25, min(g.x, min(g.y, g.z)));
    float sweep = pow(0.5 + 0.5 * sin(vWp.y * 0.9 - uTime * 3.2), 8.0);
    cageLit = ln * (0.45 + 0.75 * sweep + 0.8 * exp(-(vWp.y - vA.x) * 0.55));
    if (ln < 0.35 || cageLit < 0.2 + 0.35 * ign(gl_FragCoord.yx)) discard;
  }`;

function patchSolid(uniforms, rich) {
  return shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>',
      `#include <common>\n${VERT_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${rich ? '#define RICH' : ''}\n${FRAG_PARS}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${CAGE}`)
      .replace('#include <color_fragment>', /* glsl */`
        vec3 base = mix(vColor.rgb, vTeam.rgb, vTG.x);
        // three turned octaves, so soot and rust never line up with the noise grid
        vec3 gp = vOp.yzx * mat3(0.80, 0.42, -0.42, -0.36, 0.90, 0.22, 0.47, -0.02, 0.88) + vTeam.w * 30.0;
        float grain = un(gp * 0.85) * 0.5 + un(gp.zxy * 2.3 + 5.0) * 0.32 + un(gp.yzx * 6.1 + 9.0) * 0.18;
        #ifdef RICH
          base *= 0.93 + 0.14 * un(vOp * vec3(7.0, 2.2, 7.0) + vTeam.w * 9.0);   // streaks and dust
        #endif
        float dmg = vA.y, wreck = vA.w;
        float soot = smoothstep(0.80 - dmg * 0.55, 1.36 - dmg * 0.55, grain * 0.8 + un(gp * 0.33 + 4.0) * 0.32) * step(0.02, dmg);
        base *= mix(1.0, 0.13, soot);
        vec3 burnt = mix(vec3(0.021, 0.0205, 0.0205), vec3(0.052, 0.034, 0.024), smoothstep(0.52, 0.74, grain));
        base = mix(base, burnt + base * mix(0.05, 0.22, smoothstep(0.55, 0.35, grain)), wreck);
        base = mix(base, vec3(dot(base, vec3(0.3, 0.55, 0.15))) * vec3(0.38, 0.45, 0.47), vB.y * (1.0 - 0.4 * vTG.x));   // remembered, not seen; still whose it is
        diffuseColor.rgb *= base;`)
      .replace('#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + soot * 0.25 + wreck * 0.3 + (grain - 0.5) * 0.18, 0.2, 1.0);')
      .replace('#include <emissivemap_fragment>', /* glsl */`
        float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), rim = 1.0 - ndv; rim *= rim;
        totalEmissiveRadiance += base * vTG.y * 2.6 * (1.0 - wreck) * (1.0 - vB.y) * (1.0 - soot * 0.8);
        totalEmissiveRadiance += vTeam.rgb * rim * (0.05 + vB.w * 0.7);
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.42) * vA.z * (0.35 + 0.9 * rim);
        // fresh wrecks glow in wide soft patches that breathe, broken by thin cracks when close enough to resolve them
        float patchy = un(gp.zxy * 0.62 + 2.0), near = 1.0 - smoothstep(0.03, 0.16, length(fwidth(vOp)));
        float crack = mix(0.45, smoothstep(0.09, 0.0, abs(un(gp * 1.15 + 11.0) - 0.5)), near);
        float ember = smoothstep(0.54, 0.86, patchy) * (0.2 + 1.0 * crack) * (0.8 + 0.2 * sin(uTime * 2.3 + vTeam.w * 40.0 + patchy * 9.0));
        totalEmissiveRadiance += mix(vec3(0.5, 0.04, 0.005), vec3(2.2, 0.55, 0.07), ember * vB.z) * ember * vB.z * vB.z * wreck;
        float edge = exp(-max(0.0, vA.x - vWp.y) * 3.2) * step(vA.x, ${(NO_CLIP * 0.5).toFixed(1)});
        totalEmissiveRadiance += (vTeam.rgb * 1.6 + 0.5) * edge;`)
      .replace('#include <opaque_fragment>', 'if (caged) outgoingLight = vTeam.rgb * 1.9 * cageLit + 0.12 * cageLit;\n#include <opaque_fragment>');
  };
}
function patchDepth(uniforms) {
  return shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>',
      `#include <common>\n${VERT_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vWp.y > vA.x || vB.x * uFade < 0.5) discard;');
  };
}

// Holograms: a build ghost, a queued order, an upgrade in progress. iTeam = colour and strength, iA.x = clip height.
const HOLO_VERT = /* glsl */`
  attribute vec3 color; attribute vec2 aTG; attribute vec4 iTeam; attribute vec4 iA;
  varying vec3 vWp; varying vec3 vN; varying vec2 vTG; varying float vPaint; flat varying vec4 vTeam; flat varying float vClip;
  void main() {
    vec4 w = instanceMatrix * vec4(position, 1.0);
    vPaint = sqrt(dot(color, vec3(0.3, 0.55, 0.15)));               // light and dark paint, so panels and hatches can be told apart
    vWp = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); vTG = aTG; vTeam = iTeam; vClip = iA.x;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const HOLO_FRAG = /* glsl */`
  uniform float uTime;
  varying vec3 vWp; varying vec3 vN; varying vec2 vTG; varying float vPaint; flat varying vec4 vTeam; flat varying float vClip;
  void main() {
    if (vWp.y > vClip) discard;
    vec3 v = normalize(cameraPosition - vWp), n = normalize(vN);
    float rim = 1.0 - abs(dot(n, v)); rim *= rim;
    // same sun side as the world, with more contrast, so the ghost reads as a solid shape made of light
    float sun = max(0.0, dot(n, normalize(vec3(0.66, 0.53, 0.52)))), form = 0.16 + 1.25 * sun * sun + 0.16 * max(0.0, n.y);
    float scan = 0.88 + 0.12 * sin(vWp.y * 9.0 - uTime * 4.0);
    float tone = form * (0.1 + 2.1 * vPaint * vPaint + 0.5 * vTG.x) + rim * 0.9 + vTG.y * 0.5;
    float a = (0.86 + 0.3 * rim) * scan * vTeam.a;
    gl_FragColor = vec4(vTeam.rgb * tone * 1.7 + vec3(0.05 * tone), clamp(a, 0.0, 0.92));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// ================================================================== batches

class Batch {
  constructor(view, model, holo) {
    this.model = model; this.view = view; this.holo = holo;
    this.cap = 0; this.n = 0; this.meshes = [];
    this.fresh = true; // drawn once even when empty, so its shader is ready before it is needed
    for (const g of model.groups) {
      if (!g.buffers) { this.meshes.push(null); continue; }
      const geo = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'color', 'aTG']) geo.setAttribute(k,
        holo ? g.buffers[k].clone() : g.buffers[k]);
      geo.setIndex(holo ? g.buffers.index.clone() : g.buffers.index);
      const mesh = new THREE.InstancedMesh(geo, holo ? view.holoMat : view.solidMat, 0);
      mesh.frustumCulled = false; mesh.count = 0; mesh.matrixAutoUpdate = false; mesh.name = model.id;
      if (holo) {
        mesh.renderOrder = 21;
        const pre = new THREE.InstancedMesh(geo, view.holoDepthMat, 0); // depth first, so only the nearest skin of the ghost glows
        pre.frustumCulled = false; pre.count = 0; pre.matrixAutoUpdate = false; pre.renderOrder = 20; mesh.userData.pre = pre; view.root.add(pre);
      } else { mesh.castShadow = view.shadows; mesh.receiveShadow = view.shadows; mesh.customDepthMaterial = view.depthMat; }
      view.root.add(mesh); this.meshes.push(mesh);
    }
    this._grow(holo ? 4 : 8);
  }
  // Attributes are replaced, never the geometry: growth is by doubling, so it happens a handful of times per game.
  _grow(cap) {
    const at = (old, size) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      if (old) a.array.set(old.array);
      return a;
    };
    this.team = at(this.team, 4); this.a = at(this.a, 4); if (!this.holo) this.b = at(this.b, 4);
    for (const m of this.meshes) {
      if (!m) continue;
      m.instanceMatrix = at(this.cap ? m.instanceMatrix : null, 16);
      m.geometry.setAttribute('iTeam', this.team); m.geometry.setAttribute('iA', this.a); if (this.b) m.geometry.setAttribute('iB', this.b);
      if (m.userData.pre) m.userData.pre.instanceMatrix = m.instanceMatrix;
    }
    this.cap = cap;
  }
  slot() { if (this.n >= this.cap) this._grow(this.cap * 2); return this.n++; }
  commit(visible) {
    const n = this.n;
    for (const m of this.meshes) {
      if (!m) continue;
      m.count = n; m.visible = visible && (n > 0 || this.fresh);
      if (m.userData.pre) { m.userData.pre.count = n; m.userData.pre.visible = m.visible; }
      if (m.visible && n) { const q = m.instanceMatrix; q.clearUpdateRanges(); q.addUpdateRange(0, n * 16); q.needsUpdate = true; }
    }
    if (visible) this.fresh = false;
    if (visible && n > 0) for (const q of [this.team, this.a, this.b]) if (q) {
      q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = true;
    }
  }
  dispose() { for (const m of this.meshes) if (m) { if (m.userData.pre) m.userData.pre.dispose(); m.geometry.dispose(); m.dispose(); } }
}

// ================================================================== the view

/** What the view remembers about one unit between frames. */
function makeRec(u, batch) {
  return {
    id: u.id, def: u.def, unit: u, owner: u.owner, batch, model: batch.model, slot: -1, frame: 0, tick: -1, vis: 0, shown: false, fade: 0, born: 0,
    x: u.x, y: u.y, z: u.z, h: u.h, nx: 0, ny: 1, nz: 0, settled: false,
    knee: 0, front: 0, landed: -1, up: false, walk: hash01(u.id) * TAU, pace: 0, step: 0, spin: hash01(u.id + 7) * TAU, bank: 0, pitch: 0, seed: hash01(u.id * 31 + 5),
    hp: u.hp, flash: 0, muzzle: [0, 0, 0, 0, 0, 0], dust: 0, smoke: hash01(u.id + 3), moved: 0,
  };
}

export class UnitsView {
  /** ctx is the BattleView: { world, sim, game, me, camera, frustum, teamColor(owner), fx } */
  constructor(ctx) {
    this.ctx = ctx; this.root = new THREE.Group(); this.root.name = 'units'; ctx.world.scene.add(this.root);
    this.shadows = ctx.world.graphics.shadows !== 'off'; this.rich = ctx.world.look.fine;
    this.uniforms = { uFade: { value: 1 }, uTime: { value: 0 } };
    this.solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.18 });
    this.solidMat.onBeforeCompile = patchSolid(this.uniforms, this.rich);
    this.solidMat.customProgramCacheKey = () => `tb-units-${this.rich}`;
    this.depthMat = new THREE.MeshDepthMaterial(); this.depthMat.onBeforeCompile = patchDepth(this.uniforms);
    this.depthMat.customProgramCacheKey = () => 'tb-units-depth';
    this.holoMat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: HOLO_VERT, fragmentShader: HOLO_FRAG,
      transparent: true, depthWrite: false });
    this.holoDepthMat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: HOLO_VERT,
      fragmentShader: 'varying vec3 vWp; flat varying float vClip; void main() { if (vWp.y > vClip) discard; gl_FragColor = vec4(1.0); }',
      colorWrite: false });
    this.batches = new Map(); this.holos = new Map();
    this.recs = new Map(); this.wrecks = new Map(); this.corpses = [];
    for (let i = 0; i < 16; i++) this.corpses.push({ on: false });
    this.frame = 0; this.time = 0; this.modelFade = 1; this.fadedAt = 0;
    this.W = new Float32Array(16 * 64); this.normal = [0, 1, 0]; this.tmp = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 };
    this.shownCount = 0;
    // Build every model now, behind the loading screen (about a second), instead of hitching when a new unit type appears.
    for (const id in DEFS) compileModel(id);
    this.holoFor(Object.keys(DEFS)[0]);
  }
  /** Scratches and seams in the armour. */
  setRich(rich) { if (this.rich !== rich) { this.rich = rich; this.solidMat.onBeforeCompile = patchSolid(this.uniforms, rich); this.solidMat.needsUpdate = true; } }
  /** Without shadows a unit stands on a dark spot instead, see overlays.js. */
  setShadows(on) { this.shadows = on; for (const b of this.batches.values()) for (const m of b.meshes) if (m) m.castShadow = m.receiveShadow = on; }
  batchFor(defId) { let b = this.batches.get(defId); if (!b) this.batches.set(defId, (b = new Batch(this, compileModel(defId), false))); return b; }
  holoFor(defId) { let b = this.holos.get(defId); if (!b) this.holos.set(defId, (b = new Batch(this, compileModel(defId), true))); return b; }

  // ---------------------------------------------------------------- frame

  begin(alpha, dt, fxDt) {
    const far = this.ctx.world.rig.far || 0;
    this.frame++; this.time += fxDt; this.dt = dt; this.fxDt = fxDt; this.alpha = alpha; this.shownCount = 0;
    // past a certain height the symbols stand alone; the change takes a quarter of a second, so no zoom level rests half way
    const now = performance.now(), step = this.fadedAt ? (now - this.fadedAt) / 250 : 1; this.fadedAt = now;
    this.solid = far < (this.solid ? 0.83 : 0.79); this.modelFade = clamp(this.modelFade + (this.solid ? step : -step), 0, 1);
    this.uniforms.uFade.value = this.modelFade; this.uniforms.uTime.value += dt;
    for (const b of this.batches.values()) b.n = 0;
    for (const b of this.holos.values()) b.n = 0;
  }
  update() {
    const { sim } = this.ctx;
    for (const u of sim.units.values()) if (!u.dead && u.def) this._unit(u);
    if (sim.wrecks) for (const w of sim.wrecks.values()) this._wreck(w);
    this._corpses();
    if (this.frame % 40 === 0) this._sweep();
  }
  commit() {
    for (const b of this.batches.values()) b.commit(this.modelFade > 0);
    for (const b of this.holos.values()) b.commit(this.modelFade > 0);
  }
  _sweep() { // forget units and wrecks that have been gone for a while
    for (const [id, r] of this.recs) if (this.frame - r.frame > 90) this.recs.delete(id);
    for (const [id, r] of this.wrecks) if (this.frame - r.frame > 90) this.wrecks.delete(id);
  }

  _unit(u) {
    const { sim, me, fx } = this.ctx, def = u.def, dt = this.dt, alpha = this.alpha;
    let r = this.recs.get(u.id);
    if (r && r.def !== def && r.def.id === def.id) r.def = def;       // other numbers on the same machine: nothing to see
    if (!r || r.def !== def) {
      const old = r; r = makeRec(u, this.batchFor(def.id)); r.born = this.time; this.recs.set(u.id, r);
      if (def.tags?.includes('boss') && this.frame > 3 && !old && r.model.leg) r.landed = 0;
    }
    r.frame = this.frame; r.unit = u; r.owner = u.owner; r.slot = -1;
    if (r.tick !== sim.tickNo) { // once per sim tick: visibility and hits
      r.tick = sim.tickNo;
      r.vis = u.owner === me ? 3 : sim.visibility(me, u);
      if (u.hp < r.hp - 0.01 && u.built >= 1) r.flash = Math.min(1, r.flash + 0.22 + ((r.hp - u.hp) / (u.maxHp || 1)) * 5);
      r.hp = u.hp;
    }
    r.flash *= Math.exp(-dt * 9);

    // where it is between the last two ticks; a jump (a blink, a drop) is not smeared
    const mx = u.x - u.px, my = u.y - u.py, mz = u.z - u.pz, reach = (def.speed || 0) * 0.35 + 2.5, jump = mx * mx + mz * mz > reach * reach;
    r.x = jump ? u.x : u.px + mx * alpha; r.y = jump ? u.y : u.py + my * alpha; r.z = jump ? u.z : u.pz + mz * alpha;
    r.h = lerpAngle(u.ph ?? u.h, u.h, alpha);

    const want = r.vis >= 2 ? 1 : 0;
    if (this.frame <= 2) r.fade = want; // what stands on the field at the start is simply there
    r.fade = want > r.fade ? Math.min(1, r.fade + dt * 4.5) : Math.max(want, r.fade - dt * 4.5);
    r.shown = r.vis >= 2;
    if (r.landed >= 0 && r.landed < RISEN) r.landed += this.fxDt;     // he gets up whether anybody watches or not
    if (r.fade <= 0) return;

    const model = r.model, air = def.domain === 'air', land = def.domain === 'land', moved = jump ? 0 : Math.hypot(mx, mz) * 10;
    // gait and wheels run on distance covered, not on time
    const turning = Math.abs(lerpAngle(u.ph ?? u.h, u.h, 1) - (u.ph ?? u.h)) * 10 * def.radius * 0.6;
    r.pace += (Math.max(moved, turning) - r.pace) * Math.min(1, dt * 9); r.moved = moved;
    if (model.hasLegs && r.pace > 0.05) {
      r.walk += (r.pace * this.fxDt * TAU) / model.stride * (Math.cos(u.mv?.slip || 0) < -0.1 ? -1 : 1);      // backwards on a short step
      const step = Math.floor(r.walk / Math.PI);
      if (step !== r.step) { r.step = step; if (def.radius >= 2.8 && r.vis === 3) { fx.footfall(r, step & 1); this.ctx.game?.audio?.step?.(u, step & 1); } }
    }
    const busy = u.built >= 1 && !u.paused && (u.producing || u.work || u.upgrading != null || (!def.speed && !def.build))
      ? Math.max(0.15, u.eff ?? 1) : 0;
    r.spin += this.fxDt * busy;
    if (r.vis === 3 && this.fxDt > 0) fx.ambient(r, u, this.fxDt);
    if (!this.modelFade || !this.ctx.inView(r.x, r.y + model.height * 0.5, r.z, model.radius + model.height * (this.shadows ? 2.2 : 0.7))) return;

    // stance on the ground, or bank and nose in the air
    let nx = 0, ny = 1, nz = 0, pitch = 0, roll = 0, lift = 0;
    if (land && !jump) {
      const n = this._slope(r.x, r.z, def.radius), k = def.legs ? 0.22 : 1, q = r.settled ? Math.min(1, dt * 10) : 1;
      r.nx += (n[0] * k - r.nx) * q; r.nz += (n[2] * k - r.nz) * q; r.settled = true;
      ny = Math.sqrt(Math.max(0.2, 1 - r.nx * r.nx - r.nz * r.nz)); nx = r.nx; nz = r.nz;
      if (model.hasLegs) {
        const s = clamp(r.pace / 3, 0, 1);
        lift = Math.cos(r.walk * 2) * model.height * 0.014 * s; roll = Math.sin(r.walk) * 0.028 * s;
        pitch = -0.045 * s * clamp(r.pace / (def.speed || 1), 0, 1);
      }
      else pitch = clamp((moved - r.pace) * 0.012, -0.05, 0.05);
    } else if (air) {
      const turn = lerpAngle(u.ph ?? u.h, u.h, 1) - (u.ph ?? u.h), q = Math.min(1, dt * 5), level = u.alt > 1 ? 1 : 0;
      r.bank += (clamp(-turn * (def.hover ? 1.6 : 5.5), -1.05, 1.05) * level - r.bank) * q;
      r.pitch += ((def.hover ? -clamp(moved / (def.speed || 1), 0, 1) * 0.2 : clamp(my * 0.35, -0.5, 0.5)) * level - r.pitch) * q;
      roll = r.bank; pitch = r.pitch; if (def.hover && u.alt > 1) lift = Math.sin(this.time * 1.7 + r.seed * TAU) * 0.22;
    }

    // the Hierarch lands on one knee and takes his time getting up. The front foot stays where it is, the body comes over it
    let bx = r.x, bz = r.z; r.knee = 0;
    if (r.landed >= 0 && r.landed < RISEN) {
      const k = r.knee = 1 - smooth(KNEELS, RISEN, r.landed), L = model.leg, toe = L.shin * Math.cos(1.75 * k) + L.shin * 0.27 * Math.sin(1.75 * k);
      const hip = L.thigh * Math.cos(0.15 * k) + Math.max(L.shin * 0.11, toe), front = Math.acos(clamp((hip - L.shin) / L.thigh, -1, 1)), back = L.thigh * (Math.sin(Math.max(front, L.lean)) - Math.sin(L.lean));
      r.front = Math.max(0, front - L.lean); lift = Math.min(0, hip - L.hip); pitch = roll = 0;
      bx -= Math.sin(r.h) * back; bz -= Math.cos(r.h) * back;
      if (k < 0.12 && !r.up) { r.up = true; fx.footfall(r, 1); this.ctx.game?.audio?.step?.(u, 1); }
    }

    const batch = r.batch, i = batch.slot(), o4 = i * 4, c = this.ctx.teamColor(u.owner), t = batch.team.array, a = batch.a.array,
      b = batch.b.array;
    r.slot = i; this.shownCount++;
    rootMatrix(this.W, bx, r.y + lift, bz, r.h, nx, ny, nz, pitch, roll, def.look || 1);
    this._pose(r, u, model);
    this._write(batch, i);
    const hurt = 1 - clamp(u.hp / (u.maxHp || 1), 0, 1), building = u.built < 1;
    t[o4] = c.r; t[o4 + 1] = c.g; t[o4 + 2] = c.b; t[o4 + 3] = r.seed;
    a[o4] = building ? r.y - 0.4 + (model.height + 0.6) * u.built : NO_CLIP; a[o4 + 1] = building ? 0 : clamp(hurt * 1.15 - 0.12, 0, 1);
    a[o4 + 2] = r.flash; a[o4 + 3] = 0;
    b[o4] = r.fade; b[o4 + 1] = r.vis === 2 ? 1 : 0; b[o4 + 2] = 0; b[o4 + 3] = this.ctx.game?.ui?.hover === u.id ? 1 : 0;

    // an upgrade in place: the next form climbs out of the old one as light
    if (u.upgrading != null && def.upgradeTo && DEFS[def.upgradeTo] && r.vis === 3) {
      const next = compileModel(def.upgradeTo);
      this.holo(def.upgradeTo, r.x, r.y, r.z, r.h, c.r, c.g, c.b, sim.tier2 ? 0.85 : 0.5, r.y + next.height * clamp(u.upgrading, 0.02, 1), 1.02);
      if (sim.tier2 && !u.paused) fx.raising(r, u, next, this.fxDt);
    }
  }

  _slope(x, z, r) {
    const { heightAt } = this.ctx.sim.map, e = Math.max(1.2, r * 0.8);
    const a = heightAt(x - e, z) - heightAt(x + e, z), b = heightAt(x, z - e) - heightAt(x, z + e), l = Math.hypot(a, 2 * e, b), n = this.normal;
    n[0] = a / l; n[1] = (2 * e) / l; n[2] = b / l;
    return n;
  }

  // Fill W with one matrix per group. W[0..15] is the root.
  _pose(r, u, model) {
    const W = this.W, G = model.groups, alpha = this.alpha, stride = clamp(r.pace / 2.2, 0, 1);
    for (let g = 1; g < G.length; g++) {
      const p = G[g];
      let axis = 1, angle = 0, ty = 0, tz = 0;
      switch (p.kind) {
        case YAW: case PITCH: case RECOIL: {
          const now = u.aim && u.aim[p.weapon];
          if (now) {
            const was = (u.paim && u.paim[p.weapon]) || now;
            if (p.kind === YAW) angle = lerpAngle(was.yaw || 0, now.yaw || 0, alpha);
            else if (p.kind === PITCH) { axis = 0; angle = -((was.pitch || 0) + ((now.pitch || 0) - (was.pitch || 0)) * alpha); }
            else tz = -((was.recoil || 0) + ((now.recoil || 0) - (was.recoil || 0)) * alpha) * p.dist;
          }
          break;
        }
        case SPIN: axis = p.axis; angle = (p.working ? r.spin : this.time * (u.built >= 1 ? 1 : 0) + r.seed * 9) * p.speed % TAU; break;
        case LEG: {
          axis = 0;
          const w = r.walk + p.phase;
          angle = -Math.sin(w) * p.swing * stride; ty = Math.max(0, Math.cos(w)) * p.lift * stride;
          if (r.knee > 0) { const shin = G[p.parent].kind === LEG, left = Math.cos(shin ? p.phase + Math.PI / 2 : p.phase) > 0; ty = 0; angle = left ? (shin ? r.front : -r.front) : r.knee * (shin ? 1.6 : 0.15); }
          break;
        }
        case ARM: axis = 0;
        angle = -Math.sin(r.walk + p.phase) * p.swing * (0.12 + 0.88 * stride) * (stride > 0.02 ? 1 : 0)
          + Math.sin(this.time * 1.1 + r.seed * 20) * 0.02 - r.knee * 0.75;
        break;
        case BOB: ty = Math.sin((p.working ? r.spin : this.time) * p.speed + r.seed * 20) * p.amp; break;
        case FACE: angle = p.heading - r.h + Math.sin(this.time * p.speed) * p.sway; break;
      }
      place(W, g * 16, W, p.parent * 16, p.px, p.py, p.pz, axis, angle, ty, tz);
      if (r.knee > 0 && p.kind === YAW) place(W, g * 16, W, g * 16, 0, 0, 0, 0, r.knee * 0.5, 0, 0);      // bowed
    }
  }
  _write(batch, slot, src = this.W) {
    const M = batch.meshes;
    for (let g = 0; g < M.length; g++) {
      if (!M[g]) continue;
      const d = M[g].instanceMatrix.array;
      for (let k = 0, s = g * 16, o = slot * 16; k < 16; k++) d[o++] = src[s++];
    }
  }

  // ---------------------------------------------------------------- the dead

  _wreck(w) {
    let r = this.wrecks.get(w.id);
    const def = DEFS[w.defId];
    if (!def) return;
    if (!r) {
      const batch = this.batchFor(w.defId), s = hash01(w.id * 17 + 3);
      const settledAtStart = this.frame < 3; // wrecks that were already lying there when the view opened are cold
      r = { batch, model: batch.model, def, age: settledAtStart ? 99 : 0, seed: s, mats: new Float32Array(16 * batch.model.groups.length),
        done: false, share: -1, frame: 0, vis: 0, tick: -1, seen: false, fade: 0, smoke: s };
      this.wrecks.set(w.id, r);
    }
    r.frame = this.frame; r.age += this.fxDt;
    if (r.tick !== this.ctx.sim.tickNo) { r.tick = this.ctx.sim.tickNo; r.vis = this.ctx.cellSeen(w.x, w.z); if (r.vis === 2) r.seen = true; }
    const want = r.vis === 2 || (r.seen && r.vis === 1) ? 1 : 0;
    r.fade += this.frame <= 2 ? want - r.fade : clamp(want - r.fade, -this.dt * 3, this.dt * 3);
    if (r.fade <= 0) return;
    if (r.vis === 2 && this.fxDt > 0 && r.age < 40) this.ctx.fx.smoulder(r, w, this.fxDt);
    if (!this.modelFade || !this.ctx.inView(w.x, w.y, w.z, r.model.radius + r.model.height)) return;
    const share = Math.round(clamp((w.alloy || 0) / (w.maxAlloy || 1), 0, 1) * 40) / 40, fall = smooth(0, 0.7, r.age);
    if (!r.done || share !== r.share) { this._poseWreck(r, w, fall, share); r.share = share; r.done = r.age > 0.8; }
    const i = r.batch.slot(), o = i * 4, c = this.ctx.teamColor(w.owner), t = r.batch.team.array, a = r.batch.a.array, b = r.batch.b.array;
    this._write(r.batch, i, r.mats);
    t[o] = c.r; t[o + 1] = c.g; t[o + 2] = c.b; t[o + 3] = r.seed;
    a[o] = NO_CLIP; a[o + 1] = 1; a[o + 2] = 0; a[o + 3] = fall;
    b[o] = r.fade; b[o + 1] = r.vis === 2 ? 0 : 0.8; b[o + 2] = clamp(1 - r.age / 26, 0, 1);
    b[o + 3] = this.ctx.game?.ui?.hover === w.id ? 1 : 0; // lit while a reclaimer's cursor is on it
  }
  // Same model, broken: sunk and tilted, turret slewed, barrels drooping, legs folded. It sinks further as it is reclaimed.
  _poseWreck(r, w, fall, share) {
    const { model, def, seed } = r, big = def.domain === 'structure', n = this._slope(w.x, w.z, def.radius), s1 = seed * 2 - 1,
      s2 = hash01(w.id * 7 + 1) * 2 - 1;
    const sink = (big ? model.height * 0.3 : def.legs ? model.height * 0.42 : model.height * 0.13 + 0.12) * fall
      + (1 - share) * model.height * 0.62;
    const ny = Math.sqrt(Math.max(0.2, 1 - n[0] * n[0] - n[2] * n[2]));
    rootMatrix(r.mats, w.x, this.ctx.sim.map.heightAt(w.x, w.z) - sink, w.z, w.h || 0, n[0], ny, n[2],
      s1 * (big ? 0.05 : def.legs ? 0.55 : 0.13) * fall, s2 * (big ? 0.07 : 0.2) * fall, def.look || 1);
    model.groups.forEach((p, g) => {
      if (!g) return;
      const q = hash01(w.id * 13 + g * 5) * 2 - 1;
      let axis = 1, angle = 0, ty = 0;
      if (p.kind === YAW || p.kind === FACE) {
        angle = q * 1.1 * fall; ty = -0.1 * fall;
      } else if (p.kind === PITCH) {
        axis = 0; angle = 0.22 * fall;
      } else if (p.kind === LEG || p.kind === ARM) {
        axis = 0; angle = q * 0.8 * fall;
      } else if (p.kind === SPIN) { axis = p.axis; angle = q * 3; }
      place(r.mats, g * 16, r.mats, p.parent * 16, p.px, p.py, p.pz, axis, angle, ty, 0);
    });
  }

  /** An aircraft that was shot down: it tumbles to the ground, then calls fx.crash. */
  dropCorpse(rec, owner) {
    const c = this.corpses.find(q => !q.on);
    if (!c || !rec) return false;
    const u = rec.unit, v = Math.max(6, rec.moved);
    Object.assign(c, { on: true, model: rec.model, batch: rec.batch, def: rec.def, owner, x: rec.x, y: rec.y, z: rec.z, h: rec.h,
      vx: Math.sin(rec.h) * v * 0.8, vy: 1.5, vz: Math.cos(rec.h) * v * 0.8, pitch: rec.pitch, roll: rec.bank, spin: (rec.seed - 0.5) * 5,
      seed: rec.seed, rec, unit: u, smoke: 0 });
    return true;
  }
  _corpses() {
    const dt = this.fxDt, { map } = this.ctx.sim;
    for (const c of this.corpses) {
      if (!c.on) continue;
      c.vy -= 16 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.roll += c.spin * dt; c.pitch += (-0.8 - c.pitch) * dt;
      c.h += c.spin * 0.3 * dt;
      const ground = map.heightAt(c.x, c.z);
      if (c.y <= ground + 0.3) { c.on = false; this.ctx.fx.crash(c.x, ground, c.z, c.def); continue; }
      if (dt > 0) this.ctx.fx.falling(c, dt);
      if (!this.modelFade || !this.ctx.inView(c.x, c.y, c.z, c.model.radius * 2)) continue;
      const i = c.batch.slot(), o = i * 4, q = this.ctx.teamColor(c.owner), t = c.batch.team.array, a = c.batch.a.array, b = c.batch.b.array;
      rootMatrix(this.W, c.x, c.y, c.z, c.h, 0, 1, 0, c.pitch, c.roll, c.def.look || 1);
      this._pose(c.rec, c.unit, c.model); this._write(c.batch, i);
      t[o] = q.r; t[o + 1] = q.g; t[o + 2] = q.b; t[o + 3] = c.seed;
      a[o] = NO_CLIP; a[o + 1] = 0.9; a[o + 2] = 0; a[o + 3] = 0.55; b[o] = 1; b[o + 1] = 0; b[o + 2] = 1; b[o + 3] = 0;
    }
  }

  // ---------------------------------------------------------------- holograms and muzzles

  /** Draw a model made of light this frame. clip: world height above which nothing is drawn. */
  holo(defId, x, y, z, rot, r, g, b, strength, clip = NO_CLIP, scale = 1) {
    if (!DEFS[defId] || !this.modelFade) return;
    const batch = this.holoFor(defId), i = batch.slot(), W = this.W, G = batch.model.groups, t = batch.team.array;
    rootMatrix(W, x, y, z, rot || 0, 0, 1, 0, 0, 0, scale);
    for (let k = 1; k < G.length; k++) place(W, k * 16, W, G[k].parent * 16, G[k].px, G[k].py, G[k].pz, 1,
      G[k].kind === SPIN && G[k].axis === 1 ? this.time * G[k].speed * 0.5 : G[k].kind === FACE ? G[k].heading - (rot || 0) : 0, 0, 0);
    this._write(batch, i);
    t[i * 4] = r; t[i * 4 + 1] = g; t[i * 4 + 2] = b; t[i * 4 + 3] = strength; batch.a.array[i * 4] = clip;
  }

  /**
   * World position and direction of the next muzzle of a weapon, as last drawn. Returns a shared object, or null when
   * the unit was not drawn this frame or the model names no muzzle.
   */
  muzzle(id, weapon, advance = true) {
    const r = this.recs.get(id);
    if (!r || r.slot < 0 || r.slot >= r.batch.n || this.frame - r.frame > 1) return null;
    const list = r.model.muzzles[weapon];
    if (!list || !list.length) return null;
    const k = r.muzzle[weapon] || 0, m = list[k % list.length];
    if (advance) r.muzzle[weapon] = (k + 1) % list.length;
    let g = m.g, x = m.x, y = m.y, z = m.z;
    // a group without geometry has no matrix of its own
    while (g > 0 && !r.batch.meshes[g]) { const q = r.model.groups[g]; x += q.px; y += q.py; z += q.pz; g = q.parent; }
    const mesh = r.batch.meshes[g];
    if (!mesh) return null;
    const M = mesh.instanceMatrix.array, o = r.slot * 16, out = this.tmp;
    out.x = M[o] * x + M[o + 4] * y + M[o + 8] * z + M[o + 12]; out.y = M[o + 1] * x + M[o + 5] * y + M[o + 9] * z + M[o + 13];
    out.z = M[o + 2] * x + M[o + 6] * y + M[o + 10] * z + M[o + 14];
    out.dx = M[o + 8]; out.dy = M[o + 9]; out.dz = M[o + 10];
    return out;
  }

  dispose() {
    for (const b of this.batches.values()) b.dispose();
    for (const b of this.holos.values()) b.dispose();
    this.batches.clear(); this.holos.clear(); this.recs.clear(); this.wrecks.clear();
    this.ctx.world.scene.remove(this.root);
    for (const m of [this.solidMat, this.depthMat, this.holoMat, this.holoDepthMat]) m.dispose();
  }
}
