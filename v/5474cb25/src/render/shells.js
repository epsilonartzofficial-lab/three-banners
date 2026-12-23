// How a round looks in a battle with real shells (sim.dodge, the switch realShots). It is slow enough to be watched, so it is
// a glowing ball with a short tail, a thin line of smoke along its arc and a shadow on the ground, and no longer a long streak.
// fx.js draws them; this file says what they look like. Kinds not listed look as they always did.

// glow: tint, w: radius of the ball and its glow, len: tail, px: least radius on screen, trail: smoke line width and how it
// widens, haze: how thick the smoke is, life: how long it hangs, earth: how much ground a miss throws up
export const SHELLS = {
  mg: { glow: [1.9, 1.2, 0.45], w: 0.13, len: 2.3, px: 0.9 },
  shell: { ball: true, glow: [2.7, 1.25, 0.34], w: 0.62, len: 2.8, px: 3, trail: 0.15, wide: 2.8, haze: 0.95, life: 0.95, earth: 1 },
  heavyshell: { ball: true, glow: [3, 1.2, 0.3], w: 0.86, len: 3.6, px: 3.6, trail: 0.21, wide: 2.8, haze: 0.95, life: 1.1, earth: 1.4 },
  cannon: { ball: true, glow: [3.4, 2, 0.75], w: 1, len: 4.4, px: 4, trail: 0.21, wide: 2.8, haze: 0.9, life: 0.95, earth: 1.5 },
  breach: { ball: true, glow: [4, 3, 1.6], w: 1.7, len: 7, px: 4.6, trail: 0.5, wide: 2.4, haze: 0.85, life: 1.2 },
};

// two more kinds for the streak shader: the ball, and its shadow
export const BALL = 4, SHADE = 5;
/** A quad round the head b and back to the tail a that shows a true circle from every side. q: place in radii, the head is 0,0. */
export const BALL_VERT = /* glsl */`
  vec4 ball(vec3 a, vec3 b, float along, float side, float wide, float px, out vec3 q) {
    vec3 va = (viewMatrix * vec4(a, 1.0)).xyz, vb = (viewMatrix * vec4(b, 1.0)).xyz, eye = normalize(-vb), s = cross(vb - va, eye);
    wide = max(wide, max(0.01, -vb.z) * uPx * px); float l = length(s); s = l > 1e-4 ? s / l : vec3(1.0, 0.0, 0.0);
    vec3 f = cross(eye, s); float tail = max(0.0, dot(vb - va, f)); q = vec3(mix(-tail / wide - 1.0, 1.0, along), side, tail / wide);
    return vec4(vb + f * q.x * wide + s * side * wide, 1.0);
  }`;
/** The shadow lies flat on the ground, a little lifted towards the eye, and is drawn out along the flight. */
export const SHADE_VERT = /* glsl */`
  vec4 shadow(vec3 a, vec3 b, float along, float side, float wide, out vec3 q) {
    vec2 d = b.xz - a.xz; float tail = length(d); vec2 f = tail > 1e-4 ? d / tail : vec2(0.0, 1.0);
    q = vec3(mix(-tail / wide - 1.0, 1.0, along), side, tail / wide); vec2 p = b.xz + f * q.x * wide + vec2(-f.y, f.x) * side * wide;
    return lifted(viewMatrix * vec4(p.x, surfaceY(p) + 0.06, p.y, 1.0), 0.25);
  }`;
export const BALL_FRAG = /* glsl */`
  void ballLight(vec3 q, vec3 c, out vec3 e, out float a) {
    float r = length(q.xy), t = clamp(1.0 + q.x / (q.z + 0.6), 0.0, 1.0), core = smoothstep(0.36, 0.14, r), body = smoothstep(0.62, 0.46, r),
      halo = max(0.0, exp(-r * r * 3.4) - 0.035), wake = step(q.x, 0.0) * t * smoothstep(0.5 * t + 0.02, 0.1 * t, abs(q.y));
    // the body covers what is behind it: light alone would drown on pale ground
    e = shade(c * 0.62) * max(body, wake * t * 0.85) + shade(c) * halo * 0.4 + shade(c + 2.0) * core; a = clamp(max(body, wake * 0.8) + halo * 0.15, 0.0, 1.0);
  }`;
