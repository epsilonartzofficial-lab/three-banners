// Dawn over Saltglass: the sun and fill lights, the sky dome, the haze settings, the tone curve, and a small
// environment map so metal hulls have something to reflect.
import * as THREE from 'three';
import { SKY, NOISE } from './world-glsl.js';

/** Unit vector from the ground towards the sun: low, from the south-east (x is east, z is south). */
export const SUN_DIR = new THREE.Vector3(0.66, 0.53, 0.52).normalize();
export const WIND = new THREE.Vector2(1.1, 0.55);     // metres a second, x and z: smoke drifts with it and windsocks point along it

/** Uniforms shared by reference between every world material. Whoever holds one of these sees each frame's value. */
export const skyUniforms = {
  uSunDir: { value: SUN_DIR },
  uHaze: { value: new THREE.Vector4(120, 600, 0, 0.9) },
  uBright: { value: 1 },                              // the player's brightness, for colours that are painted after the tone curve
};
/** hazeLift() of world-glsl.js, for the one haze colour that three.js mixes in by itself. */
const lift = (c, b) => { if (b === 1) return c; const l = c ** 2.2 * b; return (l / (1 + Math.max(0, b - 1) * c ** 2.2)) ** (1 / 2.2); };

/**
 * Our tone curve, installed as three's CustomToneMapping so that units, effects and ground all pass through it.
 * It leaves colours alone up to a shoulder and then rolls off by the brightest channel, which keeps banner colours saturated.
 * A light split tone puts cool air in the shadows and warmth in the highlights.
 */
const TONE = /* glsl */`
vec3 CustomToneMapping(vec3 c) {
  c = max(vec3(0.0), c * toneMappingExposure);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(vec3(0.90, 1.00, 1.13), vec3(1.0), smoothstep(0.0, 0.20, l));
  c *= mix(vec3(1.0), vec3(1.035, 1.0, 0.95), smoothstep(0.25, 0.9, l));
  float peak = max(c.r, max(c.g, c.b));
  const float knee = 0.62; const float room = 1.0 - knee;
  if (peak > knee) {
    float to = 1.0 - room * room / (peak + room - knee);
    c *= to / peak;
    c = mix(c, vec3(to), 1.0 - 1.0 / (0.14 * (peak - to) + 1.0));
  }
  return c;
}`;
let toneInstalled = false;
export function installToneCurve() {
  if (toneInstalled) return;
  toneInstalled = true;
  const key = 'tonemapping_pars_fragment', stock = /vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/;
  // if a later three.js words this differently we simply keep its stock curve
  if (stock.test(THREE.ShaderChunk[key])) THREE.ShaderChunk[key] = THREE.ShaderChunk[key].replace(stock, TONE);
}

const SKY_FRAG = /* glsl */`
varying vec3 vDir;
${SKY}
${NOISE}
vec3 skyAt(vec3 d) {
  float up = max(d.y, 0.0), toSun = max(0.0, dot(d, uSunDir));
  vec3 horizon = hazeColor(vec3(d.x, 0.0, d.z));
  vec3 middle = mix(vec3(0.555, 0.640, 0.690), vec3(0.860, 0.760, 0.650), pow(toSun, 3.0));
  vec3 top = vec3(0.250, 0.375, 0.470);
  vec3 c = mix(horizon, middle, smoothstep(0.0, 0.16, up));
  c = mix(c, top, smoothstep(0.10, 0.75, up));
  // long thin cloud banks, lit from below on the sun side
  vec2 q = d.xz / (up + 0.16);
  float bank = fbm(vec2(q.x * 0.55 + q.y * 0.2, q.y * 1.9 - q.x * 0.35) + 3.0), wisps = fbm(q * vec2(1.6, 4.2) + 9.0);
  float cloud = smoothstep(0.02, 0.42, bank + wisps * 0.35) * smoothstep(0.015, 0.14, up) * (1.0 - smoothstep(0.55, 0.95, up));
  c = mix(c, mix(vec3(0.520, 0.565, 0.610), vec3(1.0, 0.855, 0.690), 0.18 + 0.82 * pow(toSun, 2.0)), cloud * 0.55);
  // the sun itself: a small disc inside two haloes
  c += vec3(1.0, 0.74, 0.44) * (0.42 * pow(toSun, 9.0) + 0.55 * pow(toSun, 90.0));
  c = mix(c, vec3(1.0, 0.965, 0.880), smoothstep(0.99925, 0.99965, toSun));
  return min(c, vec3(1.0));
}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyAt(d);
  #ifdef FOR_ENVIRONMENT
    // linear light for reflections, with the ground below the horizon
    c = c * c; c *= 1.15;
    c += vec3(9.0, 6.0, 3.4) * smoothstep(0.985, 0.999, dot(d, uSunDir));
    c = mix(c, vec3(0.115, 0.108, 0.095), smoothstep(0.02, -0.10, d.y));
  #else
    c = hazeLift(c);
  #endif
  gl_FragColor = vec4(c, 1.0);
}`;

function domeMaterial(environment) {
  return new THREE.ShaderMaterial({
    name: 'world-sky',
    uniforms: { ...skyUniforms },
    defines: environment ? { FOR_ENVIRONMENT: '' } : {},
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = position;
        #ifdef FOR_ENVIRONMENT
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #else
          vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          gl_Position = p.xyww;    // always on the far plane, whatever the zoom
        #endif
      }`,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false,
  });
}

export class Sky {
  /** middle: half the width of the ground. */
  constructor(scene, renderer, middle = 256) {
    this.scene = scene;
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), domeMaterial(false));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 900;       // after the solid ground, so hidden sky costs nothing
    this.dome.name = 'sky';
    scene.add(this.dome);

    this.sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.785, 0.535), 5.7);
    this.sun.position.copy(SUN_DIR).multiplyScalar(400).add(new THREE.Vector3(middle, 0, middle));
    this.sun.target.position.set(middle, 0, middle);
    this.fill = new THREE.HemisphereLight(new THREE.Color(0.49, 0.69, 0.97), new THREE.Color(0.30, 0.27, 0.23), 1.62);
    scene.add(this.sun, this.sun.target, this.fill);

    // three's own fog, so unit materials fade into the same air. Colour and range follow the camera.
    scene.fog = new THREE.Fog(new THREE.Color(0.68, 0.68, 0.64), 200, 1400);
    scene.background = null;

    this.envTarget = null;
    this.makeEnvironment(renderer);
    scene.environmentIntensity = 0.55;
  }

  /** What shiny hulls reflect: the same sky, blurred by three for each roughness. */
  makeEnvironment(renderer) {
    const room = new THREE.Scene(), inner = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), domeMaterial(true));
    room.add(inner);
    const pmrem = new THREE.PMREMGenerator(renderer), haze = skyUniforms.uHaze.value, down = haze.z;
    haze.z = 0;
    this.envTarget?.dispose();
    this.envTarget = pmrem.fromScene(room, 0.02, 0.1, 100);
    haze.z = down;
    pmrem.dispose(); inner.geometry.dispose(); inner.material.dispose();
    this.scene.environment = this.envTarget.texture;
  }

  setBright(b) { skyUniforms.uBright.value = b; }

  /** Haze thins out as the camera rises: from above nothing is ever veiled, near the ground the far cliffs are. */
  update(rig) {
    const d = rig.dist, down = THREE.MathUtils.smoothstep(d, 150, 520), u = skyUniforms.uHaze.value;
    const start = d * 1.35 + 45, spread = 620 + d * 1.6;
    u.set(start, spread, down, THREE.MathUtils.lerp(0.93, 0.55, down));
    const f = this.scene.fog;
    f.near = start + spread * 0.12; f.far = start + spread * 2.1;
    const mix = (a, c) => lift(THREE.MathUtils.lerp(a, c, down), skyUniforms.uBright.value);
    f.color.setRGB(mix(0.42, 0.03), mix(0.43, 0.045), mix(0.43, 0.055), THREE.LinearSRGBColorSpace);
  }

  dispose() {
    this.dome.geometry.dispose(); this.dome.material.dispose();
    this.envTarget.dispose(); this.sun.dispose(); this.fill.dispose();
    this.scene.environment = null; this.scene.fog = null;
  }
}
