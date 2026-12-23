// Shader text shared by the terrain, water, sky and props. Nothing here touches WebGL; it is only strings.

/** Value noise, fbm and cell noise. `P` versions repeat every `per` cells, for tiling textures. Used by the bakers only. */
export const NOISE = /* glsl */`
float hash21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x), mix(hash21(i + vec2(0, 1)), hash21(i + 1.0), u.x), u.y) * 2.0 - 1.0;
}
float vnoiseP(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 a = mod(i, per), b = mod(i + 1.0, per);
  return mix(mix(hash21(a), hash21(vec2(b.x, a.y)), u.x), mix(hash21(vec2(a.x, b.y)), hash21(b), u.x), u.y) * 2.0 - 1.0;
}
const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = TURN * p * 2.03 + 17.3; a *= 0.5; } return v; }
float fbm3(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { v += a * vnoise(p); p = TURN * p * 2.03 + 17.3; a *= 0.5; } return v; }
float fbmP(vec2 p, vec2 per) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * vnoiseP(p, per); p = p * 2.0 + 11.0; per *= 2.0; a *= 0.5; } return v; }
// Cell pattern: x = distance to the nearest cell border, yz = id of the cell, w = distance to its centre.
vec4 cells(vec2 p, vec2 per, float jitter) {
  vec2 n = floor(p), f = fract(p), mg = vec2(0.0), mr = vec2(0.0); float md = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), o = 0.5 + (hash22(per.x > 0.0 ? mod(n + g, max(per, 1.0)) : n + g) - 0.5) * jitter, r = g + o - f;
    float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; }
  }
  float edge = 8.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 g = mg + vec2(float(i), float(j)), o = 0.5 + (hash22(per.x > 0.0 ? mod(n + g, max(per, 1.0)) : n + g) - 0.5) * jitter, r = g + o - f;
    vec2 dif = r - mr; if (dot(dif, dif) > 0.00001) edge = min(edge, dot(0.5 * (mr + r), normalize(dif)));
  }
  return vec4(edge, n + mg, sqrt(md));
}
`;

/**
 * Sky and haze colours. These are written as final screen colours (after tone mapping), because three.js also blends its own
 * fog at that point; it keeps the sky, the haze and the fog on units in one family.
 */
export const SKY = /* glsl */`
uniform vec3 uSunDir;
uniform vec4 uHaze;       // x: distance where haze starts, y: distance over which it thickens, z: 1 when looking straight down, w: strongest haze
uniform float uBright;    // the player's brightness. Everything else gets it from the tone curve, before these colours are mixed in
vec3 hazeLift(vec3 c) {
  if (uBright == 1.0) return c;
  vec3 l = pow(c, vec3(2.2)); return pow(l * uBright / (1.0 + max(0.0, uBright - 1.0) * l), vec3(1.0 / 2.2));
}
vec3 hazeColor(vec3 d) {
  float toSun = max(0.0, dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))));
  vec3 cool = vec3(0.560, 0.610, 0.640), warm = vec3(0.945, 0.775, 0.590);
  vec3 level = mix(cool, warm, 0.18 + 0.82 * pow(toSun, 2.2));
  vec3 deep = vec3(0.165, 0.215, 0.235);   // looking down through the air: dark slate, so the map keeps its frame
  return mix(level, deep, max(uHaze.z, smoothstep(0.12, 0.85, -d.y)));
}
vec3 hazeTint(vec3 d) { return hazeLift(hazeColor(d)); }
float hazeAmount(float dist) { float t = max(0.0, dist - uHaze.x) / uHaze.y; return uHaze.w * (1.0 - exp(-t * t * 1.6 - t * 0.35)); }
`;

/** Fog of war. uFow holds r: 0 never seen, 0.5 seen before, 1 visible; g: 1 under radar. It is already smoothed over time. */
export const FOW = /* glsl */`
uniform sampler2D uFow;
uniform float uTime;
vec2 fowAt(vec2 xz) {
  // B-spline filter in four taps, so the 4-unit cells never show as squares
  float side = float(textureSize(uFow, 0).x);
  vec2 st = xz / 4.0 - 0.5, i = floor(st), f = st - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (i - 0.5 + w1 / g0) / side, h1 = (i + 1.5 + w3 / g1) / side;
  vec2 v = (texture2D(uFow, h0).rg * g0.x + texture2D(uFow, vec2(h1.x, h0.y)).rg * g1.x) * g0.y + (texture2D(uFow, vec2(h0.x, h1.y)).rg * g0.x + texture2D(uFow, h1).rg * g1.x) * g1.y;
  return v;
}
vec3 fowMix(vec3 lit, vec3 chart, float vis) {
  float known = smoothstep(0.10, 0.44, vis), live = smoothstep(0.56, 0.94, vis), l = dot(lit, vec3(0.2126, 0.7152, 0.0722));
  vec3 memory = mix(vec3(l), lit, 0.30) * vec3(0.36, 0.41, 0.45);
  return mix(chart, mix(memory, lit, live), known);
}
`;

/** Basalt colour by height: broad beds of different rock, shared by the cliffs and every loose rock so they belong together. */
export const STRATA = /* glsl */`
vec3 strataColor(float y, float wob) {
  float b = y * 0.30 + wob * 1.15;
  vec3 dark = vec3(0.036, 0.040, 0.046), mid = vec3(0.079, 0.079, 0.080), rust = vec3(0.150, 0.093, 0.062), ash = vec3(0.215, 0.193, 0.165);
  vec3 c = mix(dark, mid, 0.5 + 0.5 * sin(b * 2.1 + 0.6));
  c = mix(c, rust, 0.62 * smoothstep(0.55, 0.95, sin(b * 1.27 + 2.2)));
  c = mix(c, ash, 0.46 * smoothstep(0.80, 0.985, sin(b * 1.93 + 4.0)));
  return c;
}
`;

export const VERT_QUAD = /* glsl */`
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
