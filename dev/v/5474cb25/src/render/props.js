// Everything that stands on the ground and is not a unit: basalt columns, boulders, salt crystals, reeds, the dead power line,
// the wrecked freighter, the glass in the middle of the pan, and the marks on the alloy seams.
// Large things keep to ground nobody can walk on; what stands in the open is small.
import * as THREE from 'three';
import { fbm } from '../sim/map.js';
import { sceneryMaterial } from './world-fog.js';
import { STRATA, FOW, SKY } from './world-glsl.js';
import { SpotMarks } from './spots-view.js';
import { skyUniforms } from './sky.js';
import { seeded, columnStand, boulder, crystalBurst, reedTuft, oreLump, glassShard, pylon, cable, freighter, saltCollar } from './world-shapes.js';

const REGION = 128;                    // instances are grouped in squares this wide, so what is off screen is not drawn

const ROCK = {
  // seen from very high, single rocks are only grain: they shrink into the cliffs, which keep their own baked texture
  vertexHead: 'uniform float uKeep;', vertex: 'transformed *= vec3(mix(0.6, 1.0, uKeep), uKeep, mix(0.6, 1.0, uKeep));',
  head: /* glsl */`uniform sampler2D tRock, tGround; ${STRATA}`,
  light: /* glsl */`
    { float side = step(abs(upN.x), abs(upN.z)); vec4 rk = texture2D(tRock, mix(vWorld.zy, vWorld.xy, side) / vec2(19.0, 15.0)), gr = texture2D(tGround, vWorld.xz / 13.0);
      vec3 stone = strataColor(vWorld.y, 0.15) * (0.34 + 1.45 * rk.r), cap = vec3(0.112, 0.103, 0.090) * (0.45 + 1.15 * gr.r);
      diffuseColor.rgb *= mix(stone, cap, smoothstep(0.50, 0.85, upN.y)); }`,
  // the low sun catches the edges
  glow: /* glsl */`{ vec3 V = normalize(cameraPosition - vWorld); outgoingLight += vec3(1.0, 0.56, 0.27) * pow(1.0 - max(dot(upN, V), 0.0), 3.0) * ground.b * (0.2 + 0.8 * max(0.0, dot(upN, uSunDir))) * 0.26; }`,
};
// painted steel left out for thirty years: grime in patches, rust running down
const WORN = {
  head: 'uniform sampler2D tGround;',
  light: /* glsl */`
    { float along = abs(upN.x) > abs(upN.z) ? vWorld.z : vWorld.x; vec4 run = texture2D(tGround, vec2(along / 8.0, vWorld.y / 46.0)), grit = texture2D(tGround, vec2(along, vWorld.y + vWorld.x * 0.7) / 6.0);
      float stain = smoothstep(0.50, 0.80, run.a) * (1.0 - 0.5 * abs(upN.y));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.135, 0.056, 0.027), stain * 0.62) * (0.40 + 1.20 * grit.r); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.40, 0.35), smoothstep(0.62, 0.86, run.a * 0.5 + grit.a * 0.5) * max(0.0, upN.y) * 0.55); }`,
};
const CRUST = {
  head: 'uniform sampler2D tSalt;',
  light: /* glsl */`{ vec4 a = texture2D(tSalt, vWorld.xz / 9.0), b = texture2D(tSalt, vWorld.zx / 29.0); diffuseColor.rgb *= vec3(0.50, 0.475, 0.41) * (0.25 + 1.0 * a.r + 0.5 * b.r) * (1.0 - 0.35 * b.a); normal = normalize(normal + (viewMatrix * vec4(a.g - 0.5, 0.0, a.b - 0.5, 0.0)).xyz * 0.9); }`,
};
const CRYSTAL = {
  vertexHead: 'attribute float glow; varying float vGlow;', vertex: 'vGlow = glow;', head: 'varying float vGlow;',
  // salt lets some sun through: the side turned away from it still glows a little
  glow: /* glsl */`{ vec3 V = normalize(cameraPosition - vWorld); float back = pow(max(0.0, dot(-V, uSunDir)), 2.0); outgoingLight += diffuseColor.rgb * ground.b * vec3(1.0, 0.80, 0.62) * (0.05 + 0.55 * back) * (0.3 + vGlow);
    outgoingLight += vec3(1.0, 0.86, 0.68) * ground.b * pow(max(0.0, dot(upN, normalize(uSunDir + V))), 40.0) * 0.55; }`,
};
const REED = {
  vertexHead: 'attribute float glow; uniform float uTime;',
  vertex: /* glsl */`{ vec3 root = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float gust = sin(uTime * 1.1 + root.x * 0.09 + root.z * 0.05) * 0.6 + sin(uTime * 2.3 + root.x * 0.31) * 0.25; transformed.xz += vec2(-0.16, -0.10) * glow * glow * (1.0 + gust); }`,
};
const GLASS = {
  vertexHead: 'attribute float glow; varying float vGlow;', vertex: 'vGlow = glow;', head: 'varying float vGlow; uniform vec4 uGlass; uniform sampler2D tGround;',
  light: 'diffuseColor.rgb *= vec3(0.0050, 0.0050, 0.0070);',
  glow: /* glsl */`{ vec3 V = normalize(cameraPosition - vWorld); vec2 at = vec2(vWorld.x + vWorld.z, vWorld.y * 0.45);
    // broken glass is never flat: shallow ripples bend what it mirrors
    vec4 wave = texture2D(tGround, at / 17.0), hair = texture2D(tGround, at / vec2(5.0, 12.0)); vec3 N = normalize(upN + (wave.gba - 0.5) * vec3(0.26, 0.16, 0.26)), R = reflect(-V, N);
    float facing = max(dot(N, V), 0.0), edge = pow(1.0 - facing, 3.0), toSun = max(0.0, dot(normalize(R.xz + 1e-4), normalize(uSunDir.xz)));
    vec3 sky = mix(mix(vec3(0.30, 0.34, 0.37), vec3(0.95, 0.60, 0.33), toSun * toSun), vec3(0.075, 0.125, 0.180), smoothstep(0.0, 0.65, R.y)); sky = mix(vec3(0.055, 0.050, 0.044), sky, smoothstep(-0.45, 0.12, R.y));
    outgoingLight += sky * (0.10 + 0.90 * edge) * mix(0.55, 1.0, ground.b) + vec3(1.0, 0.74, 0.46) * ground.b * pow(max(0.0, dot(R, uSunDir)), 60.0) * 2.4;
    // light from inside: a core at the foot, seen best through the flat of the shard, in threads, never quite still
    float breath = 0.78 + 0.22 * sin(uTime * 0.9 + vWorld.x * 0.35 + vWorld.z * 0.22), threads = smoothstep(0.50, 0.85, hair.a);
    outgoingLight += (vec3(0.066, 0.013, 0.210) * pow(vGlow, 3.2) * (0.25 + 0.75 * facing) + vec3(0.20, 0.06, 0.60) * threads * pow(vGlow, 2.5) * 0.30 + vec3(0.030, 0.010, 0.085) * edge) * uGlass.w * breath; }`,
};

export class Props {
  constructor(scene, sim, fog, bake, { fine = true, player = 0 } = {}) {
    this.sim = sim; this.map = sim.map; this.area = (sim.map.size / 512) ** 2;      // how many times the first ground: small things lie as thick everywhere
    this.player = player; this.fine = fine; this.fog = fog;
    this.group = new THREE.Group(); this.group.name = 'props'; scene.add(this.group);
    this.glow = 0.8;                                  // how strongly the glass burns; the World hands it on to the ground
    this.glass = { value: new THREE.Vector4(this.map.zones.centre.x, this.map.zones.centre.z, 15, 0.8) };
    this.keep = { value: 1 };                         // 1 rocks stand, 0 they have shrunk into the ground
    this._own = []; this._near = []; this._mid = []; this._shards = []; this._clock = 0; this._look = 0;
    const m = (options, settings) => this._keep(sceneryMaterial(fog, { bake, ...options }, settings));
    this.mats = {
      worn: m({ ...WORN, uniforms: { tGround: bake.detail.ground } }, { name: 'world-worn' }),
      crust: m({ ...CRUST, uniforms: { tSalt: bake.detail.salt } }, { name: 'world-crust' }),
      rock: m({ ...ROCK, uniforms: { uKeep: this.keep, tRock: bake.detail.rock, tGround: bake.detail.ground } }, { name: 'world-rock' }),
      crystal: m(CRYSTAL, { name: 'world-crystal' }),
      reed: m(REED, { name: 'world-reed', side: THREE.DoubleSide }), glass: m({ ...GLASS, uniforms: { uGlass: this.glass, tGround: bake.detail.ground } }, { name: 'world-glass' }),
    };
    this._keepClear();
    this._rocks(); this._shoreThings(); this._powerLine(); this._freighter(); this._glass();
    this.seams = new SeamMarks(this.group, sim, fog, bake, player);
    this.spots = this.map.spots.length ? new SpotMarks(this.group, sim, fog, bake, this.mats.worn) : null;
    this.setFine(fine);
  }
  _keep(x) { this._own.push(x); return x; }

  // ---------------------------------------------------------------- where things may stand
  /** Distance to the nearest seam, base centre and starting place, for keeping things off them. */
  _keepClear() {
    const z = this.map.zones, spots = this.map.seams.map(s => [s.x, s.z, 9.5]);
    for (const k of [z.playerBase, z.varnBase]) if (k) spots.push([k.x, k.z, k.r * 0.72]);
    for (const k of [z.relay, z.picket]) if (k) spots.push([k.x, k.z, k.r * 0.6]);
    for (const k of [...this.map.spots, ...(this.map.starts || [])]) spots.push([k.x, k.z, k.r || 30]);
    this._spots = spots;
  }
  _clear(x, z, r = 0) { return this.map.inside(x, z) && !this._spots.some(s => Math.hypot(s[0] - x, s[1] - z) < s[2] + r); }
  _walkable(x, z) { return this.map.inside(x, z) && this.map.pass[this.map.cellOf(x, z)] === 1; }
  /** True when no unit can stand within r. */
  _shut(x, z, r) { for (let a = 0; a < 8; a++) if (this._walkable(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r)) return false; return !this._walkable(x, z); }
  _slope(x, z, e = 2) { const h = this.map.heightAt; return [(h(x + e, z) - h(x - e, z)) / (2 * e), (h(x, z + e) - h(x, z - e)) / (2 * e)]; }

  /** Steepness of the ground, as rise over run. */
  _steep(x, z, e) { const [gx, gz] = this._slope(x, z, e); return Math.hypot(gx, gz); }

  /** Instances of one geometry, split by region. items: { x, y, z, ry, rx, rz, sx, sy, sz, tint } */
  _scatter(geometry, material, items, { shadow = true, list = null, name = '' } = {}) {
    this._keep(geometry);
    const regions = new Map(), out = [];
    for (const it of items) {
      const key = Math.floor(it.x / REGION) + Math.floor(it.z / REGION) * 64;
      if (!regions.has(key)) regions.set(key, []);
      regions.get(key).push(it);
    }
    const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), angles = new THREE.Euler();
    const place = new THREE.Vector3(), size = new THREE.Vector3(), tint = new THREE.Color();
    for (const group of regions.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, group.length);
      group.forEach((it, i) => {
        turn.setFromEuler(angles.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ'));
        place.set(it.x, it.y, it.z);
        size.set(it.sx || 1, it.sy || it.sx || 1, it.sz || it.sx || 1);
        mesh.setMatrixAt(i, matrix.compose(place, turn, size));
        if (it.tint) mesh.setColorAt(i, tint.setRGB(it.tint, it.tint, it.tint));
      });
      mesh.name = name; mesh.userData.all = group.length; mesh.userData.items = group;
      mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      mesh.computeBoundingSphere();
      this.group.add(mesh); out.push(mesh);
      if (list) list.push(mesh);
    }
    return out;
  }

  // ---------------------------------------------------------------- basalt
  _rocks() {
    const map = this.map, h = map.heightAt, rnd = seeded(9021), wide = map.size;
    const stands = [[], [], []], rocks = [[], [], []], stones = [];
    // a coarse grid of the stands so far, to keep them apart
    const placed = new Map(), key = (i, j) => j * 256 + i;
    const crowded = (x, z, r) => {
      const i = x / 8 | 0, j = z / 8 | 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const p of placed.get(key(i + a, j + b)) || []) if (Math.hypot(p[0] - x, p[1] - z) < r) return true;
      return false;
    };
    const remember = (x, z) => { const k = key(x / 8 | 0, z / 8 | 0); if (!placed.has(k)) placed.set(k, []); placed.get(k).push([x, z]); };

    for (let v = 3; v < wide - 3; v += 2.5) for (let u = 3; u < wide - 3; u += 2.5) {
      const x = u + (rnd() - 0.5) * 2, z = v + (rnd() - 0.5) * 2, [gx, gz] = this._slope(x, z), g = Math.hypot(gx, gz);
      if (g < 1.5) continue;
      // on a wall: walk down to its foot and up to its lip. (dx, dz) points away from the wall
      const dx = -gx / g, dz = -gz / g; let foot = 0, lip = 0;
      while (foot < 9 && this._steep(x + dx * foot, z + dz * foot, 1) > 0.8) foot += 0.75;
      while (lip < 9 && this._steep(x - dx * lip, z - dz * lip, 1) > 0.8) lip += 0.75;
      const fx = x + dx * foot, fz = z + dz * foot, tall = h(x - dx * lip, z - dz * lip) - h(fx, fz);
      if (tall < 5) continue;

      // rubble at the foot of every cliff, large only where nothing can drive
      if (rnd() < 0.34) {
        const out = 0.4 + rnd() * rnd() * 6, along = (rnd() - 0.5) * 3, bx = fx + dx * out + dz * along, bz = fz + dz * out - dx * along;
        const size = this._shut(bx, bz, 2.4) ? 0.7 + rnd() * rnd() * 2.0 : 0.30 + rnd() * 0.40;
        if (this._clear(bx, bz) && h(bx, bz) > map.waterLevel - 1.5) rocks[rnd() * 3 | 0].push({
          x: bx, y: h(bx, bz) + size * 0.18, z: bz, ry: rnd() * 6.28, rx: rnd() * 0.8, rz: rnd() * 0.8,
          sx: size * (0.8 + rnd() * 0.5), sy: size * (0.6 + rnd() * 0.5), sz: size, tint: 0.85 + rnd() * 0.5,
        });
      }

      // columns come in groves; between them the bare beds show
      if (fbm(x / 26, z / 26, 131, 2) < -0.10 || crowded(fx, fz, 5.2 + rnd() * 1.6)) continue;
      let cx = fx - dx * 1.4, cz = fz - dz * 1.4;                    // the front row stands just at the foot
      const wide = 0.72 + rnd() * 0.42;
      // no part of the stand may reach over ground a unit can use: slide it into the wall until none does, or leave it out
      const reaches = () => [[3.3, 0], [3.3, 1.5], [3.3, -1.5], [3.1, 2.8], [3.1, -2.8], [2.6, 4], [2.6, -4], [1, 4.9], [1, -4.9], [-0.4, 5], [-0.4, -5], [-1.8, 5], [-1.8, -5]].some(([o, a]) => this._walkable(cx + (dx * o + dz * a) * wide, cz + (dz * o - dx * a) * wide));
      let tries = 0; while (reaches() && tries < 8) { cx -= dx * 0.6; cz -= dz * 0.6; tries++; }
      if (reaches() || !this._clear(cx, cz, 2)) continue;
      remember(fx, fz);
      const front = [[2.6, 0], [2, 3], [2, -3]].map(([o, a]) => h(cx + dx * o + dz * a, cz + dz * o - dx * a));
      const low = Math.min(...front) - 1.2;
      const wall = Math.max(h(cx - dx * 3, cz - dz * 3), h(cx - dx * 5, cz - dz * 5), low + 4) + 0.8 - low;      // never taller than the wall behind
      stands[rnd() * 3 | 0].push({
        x: cx, y: low, z: cz, ry: Math.atan2(dx, dz) + (rnd() - 0.5) * 0.24,
        sx: wide, sy: Math.min(wall, (tall + 1.2) * (0.72 + rnd() * 0.32)), sz: wide, tint: 0.85 + rnd() * 0.35,
      });
    }

    // single stones all over the lowland, small enough to drive over
    for (let i = 0; i < 2600 * this.area; i++) {
      const x = 8 + rnd() * (wide - 16), z = 8 + rnd() * (wide - 16);
      if (!this._clear(x, z) || h(x, z) < map.waterLevel + 0.2 || this._steep(x, z) > 0.9 || fbm(x / 19, z / 19, 57, 2) < -0.05 + rnd() * 0.3) continue;
      const size = 0.14 + rnd() ** 3 * 0.62;
      stones.push({ x, y: h(x, z) + size * 0.12, z, ry: rnd() * 6.28, rx: rnd(), sx: size * (0.8 + rnd() * 0.6), sy: size * 0.75, sz: size, tint: 0.9 + rnd() * 0.7 });
    }

    stands.forEach((l, i) => {
      const shapes = [columnStand(11 + i * 7, true), columnStand(11 + i * 7)]; this._keep(shapes[0]);
      for (const m of this._scatter(shapes[1], this.mats.rock, l, { name: 'columns', list: this._mid })) m.userData.shapes = shapes;
    });
    rocks.forEach((l, i) => this._scatter(boulder(31 + i * 5), this.mats.rock, l, { name: 'boulders', list: this._mid }));
    this._scatter(boulder(97, 0), this.mats.rock, stones, { name: 'stones', shadow: false, list: this._near });
  }

  // ---------------------------------------------------------------- salt and reeds
  _shoreThings() {
    const map = this.map, h = map.heightAt, rnd = seeded(551), salt = [[], []], reeds = [[], []], c = map.zones.centre;
    const near = (v, r) => v + (rnd() - 0.5) * r;
    const addSalt = (x, z, size) => {
      if (!this._clear(x, z)) return;
      if (this._walkable(x, z)) size = Math.min(size, 0.62);
      salt[rnd() * 2 | 0].push({ x, y: h(x, z) - 0.05, z, ry: rnd() * 6.28, sx: size, sy: size * (0.8 + rnd() * 0.5), tint: 0.9 + rnd() * 0.2 });
    };
    const addReed = (x, z, wide, tall, tint) => { if (this._clear(x, z)) reeds[rnd() * 2 | 0].push({ x, y: h(x, z) - 0.02, z, ry: rnd() * 6.28, sx: wide, sy: tall, tint }); };

    // around the lakes: crystals at the water line, reeds a little higher up
    for (const l of map.lakes) for (let i = 0; i < (l.things ?? 1500); i++) {
      const a = rnd() * 6.28, r = 0.55 + rnd() * 0.95, u = Math.cos(a) * l.rx * r, v = Math.sin(a) * l.rz * r;
      const x = l.x + u * Math.cos(l.a) - v * Math.sin(l.a), z = l.z + u * Math.sin(l.a) + v * Math.cos(l.a);
      if (!map.inside(x, z) || this._steep(x, z) > 0.8) continue;
      const over = h(x, z) - map.waterLevel;
      if (over > -0.7 && over < 0.5 && rnd() < 0.20) {
        for (let n = 1 + (rnd() * 3 | 0); n--;) addSalt(near(x, 3), near(z, 3), 0.35 + rnd() * rnd() * 1.1);
      } else if (over > 0.7 && over < 3.6 && fbm(x / 13, z / 13, 71, 2) > -0.05) {
        for (let n = 2 + (rnd() * 4 | 0); n--;) addReed(near(x, 3.4), near(z, 3.4), 0.7 + rnd() * 0.5, 0.65 + rnd() * 0.7, 0.8 + rnd() * 0.4);
      }
    }
    // small bursts on the pan, away from the glass
    for (let i = 0; i < 260; i++) {
      const a = rnd() * 6.28, r = Math.sqrt(rnd()) * (c.r + 4), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (r > 17 && fbm(x / 15, z / 15, 23, 2) > 0.02) addSalt(x, z, 0.25 + rnd() * 0.4);
    }
    // a few dry tufts in the hollows of the lowland
    for (let i = 0; i < 900 * this.area; i++) {
      const x = 14 + rnd() * (map.size - 28), z = 14 + rnd() * (map.size - 28), y = h(x, z);
      if (y < 7 || y > 12.5 || this._steep(x, z) > 0.45 || map.pans.some(c => Math.hypot(x - c.x, z - c.z) < c.r + 12) || fbm(x / 21, z / 21, 171, 2) < 0.12) continue;
      for (let n = 1 + (rnd() * 3 | 0); n--;) addReed(near(x, 2), near(z, 2), 0.55 + rnd() * 0.35, 0.40 + rnd() * 0.35, 0.7 + rnd() * 0.35);
    }
    salt.forEach((l, i) => this._scatter(crystalBurst(5 + i * 3), this.mats.crystal, l, { name: 'crystals', list: this._mid }));
    reeds.forEach((l, i) => this._scatter(reedTuft(17 + i), this.mats.reed, l, { name: 'reeds', shadow: false, list: this._near }));
  }

  // ---------------------------------------------------------------- the dead power line
  /** The nearest fairly level spot that no unit can reach, or null. */
  _perch(x, z) {
    for (let d = 0; d < 26; d += 1.5) for (let a = 0; a < 12; a++) {
      const u = x + Math.cos(a * 0.5236) * d, v = z + Math.sin(a * 0.5236) * d;
      if (this.map.inside(u, v) && this._shut(u, v, 3) && this._steep(u, v, 3) < 0.62 && this.map.heightAt(u, v) > this.map.waterLevel + 1) return [u, v];
    }
    return null;
  }

  _powerLine() {
    const h = this.map.heightAt, kinds = { whole: [], snapped: [], fallen: [] }, ropes = [];
    // lines that used to cross the basin: over the rims and mesas, where nothing drives
    for (const line of this.map.places.masts) {
      const masts = line.map(([x, z, kind]) => {
        const lies = kind === 'fallen', p = lies ? [x, z] : this._perch(x, z);
        return p && this._clear(p[0], p[1], lies ? 8 : 0) ? { x: p[0], z: p[1], kind, lies } : null;
      });
      masts.forEach((p, i) => {
        if (!p) return;
        const a = masts[i - 1] || p, b = masts[i + 1] || p, along = Math.atan2(b.x - a.x, b.z - a.z);
        p.ry = p.lies ? along + 0.7 : along;
        p.y = p.lies ? h(p.x, p.z) : Math.min(h(p.x - 1.5, p.z - 1.5), h(p.x + 1.5, p.z + 1.5), h(p.x, p.z));
        kinds[p.kind].push({ x: p.x, y: p.y, z: p.z, ry: p.ry, rz: p.lies ? 0 : (i % 3 - 1) * 0.03, sx: p.lies ? 0.8 : 1.05, tint: 1 });
      });
      for (let i = 1; i < masts.length; i++) {
        const a = masts[i - 1], b = masts[i]; if (!a || !b) continue;
        const far = Math.hypot(a.x - b.x, a.z - b.z);
        for (const side of [-1, 1]) {
          const arm = p => [p.x + Math.cos(p.ry) * 4.6 * side, p.y + (p.kind === 'whole' ? 13 : 6), p.z - Math.sin(p.ry) * 4.6 * side];
          if (a.kind === 'whole' && b.kind === 'whole' && far < 130 && !(i % 2 && side > 0)) ropes.push(cable(arm(a), arm(b), far * 0.07, h));
          else if (a.kind === 'whole') ropes.push(cable(arm(a), arm(b), 2, h, Math.min(0.5, 30 / far)));
          else if (b.kind === 'whole') ropes.push(cable(arm(b), arm(a), 2, h, Math.min(0.5, 24 / far)));
        }
      }
    }
    for (const k in kinds) if (kinds[k].length) this._scatter(pylon(k, 40 + k.length), this.mats.worn, kinds[k], { name: 'pylons' });
    for (const g of ropes) {
      const m = new THREE.Mesh(this._keep(g), this.mats.worn);
      m.name = 'cable'; m.matrixAutoUpdate = false; m.receiveShadow = true;
      this.group.add(m); this._mid.push(m);
    }
  }

  // ---------------------------------------------------------------- the freighter
  _freighter() {
    const lake = this.map.lakes[0], { hulk } = this.map.places; if (!lake || !hulk) return;
    for (const [name, geometry, material] of [['freighter', freighter(), this.mats.worn], ['salt-collar', saltCollar(), this.mats.crust]]) {
      const m = new THREE.Mesh(this._keep(geometry), material); m.name = name;
      m.position.set(lake.x + hulk.x, this.map.waterLevel, lake.z + hulk.z); m.rotation.y = hulk.turn; m.castShadow = m.receiveShadow = true;
      m.updateMatrix(); m.updateMatrixWorld(); m.matrixAutoUpdate = false; this.group.add(m);
    }
  }

  // ---------------------------------------------------------------- the glass
  _glass() {
    const c = this.map.zones.centre, h = this.map.heightAt, rnd = seeded(4004), items = [];
    for (let i = 0; i < 13; i++) {                                   // the ring: tall, thin, all leaning outwards, two of them missing
      if (i === 4 || i === 9) continue;
      const a = i / 13 * 6.283 + (rnd() - 0.5) * 0.16, r = 11.2 + (rnd() - 0.5) * 1.6, tall = 9 + rnd() * 7.5;
      items.push({ a, r, tall, wide: tall * (0.95 + rnd() * 0.35), lean: 0 });
    }
    for (let i = 0; i < 26; i++) {                                   // splinters around it
      const a = rnd() * 6.283, r = 7.5 + rnd() * 9, tall = 0.9 + rnd() * rnd() * 3.6;
      items.push({ a, r, tall, wide: tall * 1.5, lean: (rnd() - 0.5) * 0.7 });
    }
    const shapes = [glassShard(3), glassShard(8), glassShard(21)], lists = [[], [], []];
    items.forEach((it, i) => {
      const x = c.x + Math.cos(it.a) * it.r, z = c.z + Math.sin(it.a) * it.r;
      if (this.map.seams.some(s => Math.hypot(s.x - x, s.z - z) < 7)) return;
      lists[i % 3].push({ x, y: h(x, z), z, ry: -it.a, rz: it.lean, sx: it.wide, sy: it.tall, sz: it.wide });
    });
    lists.forEach((l, i) => {
      // the ring lies across four regions; every mesh needs its own part of the list to be able to move its shards
      for (const mesh of this._scatter(shapes[i], this.mats.glass, l, { name: 'glass' })) this._shards.push({ mesh, items: mesh.userData.items.map(it => ({ ...it, up: 1 })) });
    });
  }

  /** Shards sink away where somebody builds, instead of poking through the walls. */
  _sinkShards(dt) {
    const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), angles = new THREE.Euler(), place = new THREE.Vector3(), size = new THREE.Vector3();
    for (const { mesh, items } of this._shards) {
      let moved = false;
      items.forEach((it, i) => {
        const to = it.down ? 0 : 1; if (it.up === to) return;
        it.up += Math.sign(to - it.up) * Math.min(Math.abs(to - it.up), dt * 0.5); moved = true;
        turn.setFromEuler(angles.set(0, it.ry, it.rz, 'YXZ'));
        mesh.setMatrixAt(i, matrix.compose(place.set(it.x, it.y - (1 - it.up) * it.sy, it.z), turn, size.set(it.sx, it.sy, it.sz)));
      });
      if (moved) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------- every frame
  update(dt, rig) {
    const near = rig.dist < 175, keep = 1 - THREE.MathUtils.smoothstep(rig.dist, 330, 480), mid = keep > 0; this.keep.value = keep;
    if (near !== this._isNear) { this._isNear = near; for (const m of this._near) m.visible = near; }
    if (mid !== this._isMid) { this._isMid = mid; for (const m of this._mid) m.visible = mid; }
    // the glass wakes as the mission turns
    const phase = this.sim?.mission?.phase, want = phase === 'arrival' || phase === 'stand' ? 2.6 : phase === 'anvil' || phase === 'second' ? 1.4 : phase === 'done' ? 0.5 : 0.8;
    this.glow += (want - this.glow) * Math.min(1, dt * 0.35); this.glass.value.w = this.glow;
    this._look -= dt;
    if (this._look <= 0) {
      this._look = 0.5; this.seams.look();
      const built = []; for (const u of this.sim?.units?.values?.() || []) if (u.def?.footprint && Math.hypot(u.x - this.glass.value.x, u.z - this.glass.value.y) < 30) built.push(u);
      for (const { items } of this._shards) for (const it of items) it.down = built.some(u => Math.max(Math.abs(u.x - it.x), Math.abs(u.z - it.z)) < u.def.footprint * 2 + 1);
    }
    this._sinkShards(dt); this.seams.update(dt, rig); this.spots?.update();
  }

  /** On plain ground half of the small scatter stays away and columns lose their worn edges. */
  setFine(fine) {
    this.fine = fine;
    for (const m of this._mid) if (m.userData.shapes) m.geometry = m.userData.shapes[+fine];
    for (const m of this._near) if (m.isInstancedMesh) m.count = fine ? m.userData.all : m.userData.all >> 1;
  }

  /** Loose rocks throw a shadow only when it is sharp enough to show their shape. */
  setShadows(how) { for (const m of this._mid) if (m.name === 'boulders' || m.name === 'crystals') m.castShadow = how === 'high'; }

  dispose() { this.seams.dispose(); this.spots?.dispose(); this.group.removeFromParent(); for (const m of this.group.children) if (m.isInstancedMesh) m.dispose(); for (const x of this._own) x.dispose(); }
}

// ==================================================================== alloy seams
const MARK_VERT = /* glsl */`
attribute vec3 seam; attribute float show;     // seam: centre
#ifdef RICH
attribute float rich; varying float vRich;      // a seam that pays more: gold instead of green, and a second ring
#endif
varying vec2 vAt; varying vec3 vWorld; varying float vShow; varying float vSeed;
void main() {
  vAt = position.xz * 9.0; vShow = show;
#ifdef RICH
  vRich = rich;
#endif
  vSeed = seam.x * 0.37 + seam.z * 0.11;
  vWorld = seam + vec3(vAt.x, 0.07, vAt.y); vec3 toEye = cameraPosition - vWorld;
  // from far away the ground is drawn with fewer triangles; a small step towards the eye keeps the mark on top of it
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld + toEye * min(0.012, 0.004 * length(toEye) / 300.0), 1.0);
}`;
const MARK_FRAG = /* glsl */`
#include <common>
varying vec2 vAt; varying vec3 vWorld; varying float vShow; varying float vSeed;
uniform sampler2D tSalt, tGround, tSurf; uniform vec4 uRect;
${FOW}${SKY}
#ifdef RICH
varying float vRich;
#endif
void main() {
  float r = length(vAt), ang = atan(vAt.y, vAt.x), eyeDist = distance(cameraPosition, vWorld); if (r > 9.0 || vShow < 0.01) discard;
  vec2 p = vWorld.xz; vec4 g = texture2D(tGround, p / 13.0), net = texture2D(tSalt, p / 15.0 + vSeed), fine = texture2D(tSalt, p / 6.5 + vSeed * 1.7);
  // stained ground, then veins: a net of cracks filled with metal, thickest on a ring about five units out
  float ragged = (g.a - 0.5) * 1.3 + (net.r - 0.5) * 0.9, ring = 1.0 - smoothstep(0.35, 2.1, abs(r + ragged - 4.9)), body = 1.0 - smoothstep(3.6, 7.6, r + ragged * 1.6);
  float vein = clamp(net.a * 1.4 * smoothstep(7.4, 3.6, r + ragged) + fine.a * ring * 1.2 + smoothstep(0.62, 0.95, ring + (fine.r - 0.5) * 0.9 - fine.a * 0.7) * 0.80, 0.0, 1.0);
  float sun = texture2D(tSurf, (p - uRect.xy) / uRect.zw).b, light = 0.34 + 0.95 * sun;
  float sweep = pow(0.5 + 0.5 * cos(ang * 1.0 - uTime * 0.55 + vSeed * 5.0), 10.0), twinkle = pow(max(0.0, sin(uTime * 1.3 + (g.r + net.r) * 30.0)), 12.0);
  vec3 metal = mix(vec3(0.040, 0.062, 0.058), vec3(0.200, 0.300, 0.265), clamp((g.r - 0.5) * 2.2 + (fine.g + fine.b - 1.0) * 1.6 + 0.42, 0.0, 1.0)) * light + vec3(0.36, 0.66, 0.55) * (max(net.a, fine.a) * 0.55 + sweep * 0.30 + twinkle * 0.25) * vein;
  vec3 stain = vec3(0.050, 0.060, 0.054) * light;
  float alpha = max(body * 0.50, vein * 0.95); vec3 col = mix(stain, metal, smoothstep(0.12, 0.60, vein));
  // from further away the detail sinks below a pixel, so a plain ring takes over
  float px = max(fwidth(r), 1e-4), band = max(0.28, px * 1.15), far = smoothstep(90.0, 230.0, eyeDist), line = (1.0 - smoothstep(band * 0.6, band * 0.6 + px * 1.2, abs(r - 5.4))) * far;
  vec3 ringCol = vec3(0.330, 0.640, 0.530) * (0.75 + 0.5 * sweep);
#ifdef RICH
  if (vRich > 0.5) { col = mix(stain, metal * vec3(2.7, 1.25, 0.42), smoothstep(0.12, 0.60, vein)); ringCol = vec3(0.90, 0.56, 0.16) * (0.80 + 0.5 * sweep); line = max(line, 1.0 - smoothstep(band * 0.5, band * 0.5 + px * 1.2, abs(r - 7.9))); alpha = max(alpha, line * 0.8); }
#endif
  col = mix(col, ringCol, line); alpha = max(alpha * (1.0 - far * 0.35), line * 0.92);
  float vis = fowAt(p).r;
  col = fowMix(col, mix(vec3(0.020, 0.030, 0.032), vec3(0.075, 0.150, 0.128), max(line, vein * 0.8)), vis);
  gl_FragColor = vec4(col, alpha * vShow);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeTint((vWorld - cameraPosition) / eyeDist), hazeAmount(eyeDist));
}`;

/** Marks every alloy seam on the ground, and takes the mark away while a drill stands on it. */
class SeamMarks {
  constructor(parent, sim, fog, bake, player) {
    this.sim = sim; this.player = player; const seams = this.list = sim.map.seams, n = seams.length, rnd = seeded(808);
    this.show = new Float32Array(n).fill(1); this.goal = new Float32Array(n).fill(1); this.moving = true;
    const quad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), g = this.geometry = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.instanceCount = n;
    const at = new Float32Array(n * 3); seams.forEach((s, i) => at.set([s.x, sim.map.heightAt(s.x, s.z), s.z], i * 3));
    g.setAttribute('seam', new THREE.InstancedBufferAttribute(at, 3)); this.attr = new THREE.InstancedBufferAttribute(this.show, 1); this.attr.setUsage(THREE.DynamicDrawUsage); g.setAttribute('show', this.attr);
    const rich = seams.some(s => s.rich); if (rich) g.setAttribute('rich', new THREE.InstancedBufferAttribute(new Float32Array(seams.map(s => (s.rich ? 1 : 0))), 1));
    this.material = new THREE.ShaderMaterial({
      name: 'world-seams', defines: rich ? { RICH: 1 } : {}, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, vertexShader: MARK_VERT, fragmentShader: MARK_FRAG,
      uniforms: { ...fog.uniforms, ...skyUniforms, tSalt: bake.detail.salt, tGround: bake.detail.ground, tSurf: bake.inner.surf, uRect: bake.inner.rect },
    });
    this.mesh = new THREE.Mesh(g, this.material); this.mesh.frustumCulled = false; this.mesh.name = 'seam-marks'; this.mesh.renderOrder = -5; this.mesh.matrixAutoUpdate = false; parent.add(this.mesh);
    // raw ore standing on the ring
    this.lumps = [];
    seams.forEach((s, i) => {
      const many = s.rich ? 26 : 11;
      for (let k = 0; k < many; k++) {
        const a = k / many * 6.283 + (rnd() - 0.5) * 0.5, r = 4.5 + rnd() * (s.rich ? 3.2 : 1.6), size = (0.28 + rnd() * rnd() * 0.85) * (s.rich ? 1.35 : 1), x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
        this.lumps.push({ i, x, z, y: sim.map.heightAt(x, z) - 0.05, ry: rnd() * 6.28, rx: (rnd() - 0.5) * 0.5, size });
      }
    });
    this.oreMaterial = sceneryMaterial(fog, {
      bake, vertexHead: 'attribute float glow; varying float vGlow;', vertex: 'vGlow = glow;', head: 'varying float vGlow;',
      glow: /* glsl */`{ vec3 V = normalize(cameraPosition - vWorld); float glint = pow(max(0.0, dot(upN, normalize(uSunDir + V))), 24.0), slow = pow(0.5 + 0.5 * sin(uTime * 0.8 + vWorld.x * 0.9 + vWorld.z * 1.3), 8.0);
      outgoingLight = outgoingLight * 0.75 + vec3(0.80, 1.0, 0.90) * glint * ground.b * 0.8 + vec3(0.36, 0.72, 0.58) * vGlow * (0.06 + slow * 0.42) + vec3(0.10, 0.14, 0.15) * pow(1.0 - max(dot(upN, V), 0.0), 3.0); }` }, { name: 'world-ore' });
    this.ore = new THREE.InstancedMesh(oreLump(6), this.oreMaterial, this.lumps.length); this.ore.name = 'ore'; if (rich) this.lumps.forEach((l, k) => this.ore.setColorAt(k, new THREE.Color(...(seams[l.i].rich ? [3.0, 1.55, 0.45] : [1, 1, 1])))); this.ore.castShadow = this.ore.receiveShadow = true; this.ore.matrixAutoUpdate = false; parent.add(this.ore);
    this._place(); this.ore.computeBoundingSphere(); this.look();
    for (let i = 0; i < n; i++) this.show[i] = this.goal[i];
    this._place(); this.attr.needsUpdate = true;
  }

  /** Which seams have a drill the player can know about. A drill hidden by the fog must not give itself away. */
  look() {
    const sim = this.sim; if (!sim?.units?.values) return;
    this.goal.fill(1);
    for (const u of sim.units.values()) {
      if (!u.def?.onSeam || u.dead) continue;
      if (u.owner !== this.player && typeof sim.visibility === 'function' && sim.visibility(this.player, u) < 2) continue;
      for (let i = 0; i < this.list.length; i++) if (Math.hypot(this.list[i].x - u.x, this.list[i].z - u.z) < 5) this.goal[i] = 0;
    }
  }

  _place() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    this.lumps.forEach((l, k) => {
      const v = Math.max(0.0001, this.show[l.i]) * l.size * 1.5;
      this.ore.setMatrixAt(k, m.compose(p.set(l.x, l.y, l.z), q.setFromEuler(e.set(l.rx, l.ry, 0)), s.set(v, v, v)));
    });
    this.ore.instanceMatrix.needsUpdate = true;
  }

  update(dt, rig) {
    this.ore.visible = rig.dist < 230;
    let moved = false;
    for (let i = 0; i < this.show.length; i++) { const d = this.goal[i] - this.show[i]; if (!d) continue; moved = true; this.show[i] += Math.sign(d) * Math.min(Math.abs(d), dt * 1.6); }
    if (moved) { this.attr.needsUpdate = true; this._place(); }
  }

  dispose() { this.mesh.removeFromParent(); this.ore.removeFromParent(); this.geometry.dispose(); this.material.dispose(); this.ore.geometry.dispose(); this.ore.dispose(); this.oreMaterial.dispose(); }
}
