// The first ground: Saltglass Basin as it was from the start. It stays exactly like this, bit for bit, so that the improved one
// (basin.js) can always be compared with it. tests/maps.test.mjs keeps watch. How a ground is described: see ../map.js.
import { WATER, fbm, smooth, lerp, ell } from './shapes.js';

const SIZE = 512;
// Named places. radius = how much ground the place claims.
const ZONES = {
  playerBase: { x: 96, z: 416, r: 58, name: 'Harvest Shelf' },
  varnBase: { x: 416, z: 96, r: 60, name: 'The Anvil Shelf' },
  relay: { x: 112, z: 108, r: 34, name: 'Quill Point' },
  centre: { x: 256, z: 256, r: 58, name: 'The Saltglass' },
  picket: { x: 338, z: 214, r: 26, name: 'Gravel Gate' },
  southFlats: { x: 372, z: 392, r: 50, name: 'Long Flats' },
  fallback: { x: 396, z: 382, r: 44, from: { x: 472, z: 476 } },      // where Harrow makes his last stand, and where help comes to him over the edge. No name, so nothing is written there
};
// Alloy seams. Every one is a legal 2x2-cell site; x,z is the site centre (multiples of 4).
const SEAMS = [
  { x: 72, z: 400, zone: 'playerBase' }, { x: 76, z: 440, zone: 'playerBase' }, { x: 112, z: 448, zone: 'playerBase' }, { x: 124, z: 404, zone: 'playerBase' },
  { x: 64, z: 324, zone: 'west' }, { x: 196, z: 452, zone: 'south' }, { x: 164, z: 368, zone: 'approach' },
  { x: 440, z: 112, zone: 'varnBase' }, { x: 436, z: 72, zone: 'varnBase' }, { x: 400, z: 64, zone: 'varnBase' }, { x: 388, z: 108, zone: 'varnBase' },
  { x: 448, z: 188, zone: 'east' }, { x: 316, z: 60, zone: 'north' }, { x: 348, z: 144, zone: 'approachV' },
  { x: 240, z: 224, zone: 'centre' }, { x: 276, z: 288, zone: 'centre' }, { x: 224, z: 280, zone: 'centre' },
  { x: 136, z: 136, zone: 'relay' }, { x: 136, z: 80, zone: 'relay' },
  { x: 384, z: 364, zone: 'southFlats' }, { x: 400, z: 400, zone: 'southFlats' }, { x: 344, z: 420, zone: 'southFlats' }, { x: 448, z: 324, zone: 'southFlats' },
  { x: 60, z: 244, zone: 'westShore' },
];
const D = Math.SQRT1_2, L = 452.5;
const uv = (u, v) => [96 + D * u * L + D * v, 416 - D * u * L + D * v]; // u: 0 player .. 1 Varn, v: + is south-east
// Raised shelves with cliff edges and gentle ramps at the listed bearings (radians, 0 = east, clockwise because z is south).
const SHELVES = [
  { ...ZONES.playerBase, h: 17, ramps: [[-0.78, 0.42], [-1.9, 0.26], [0.12, 0.28]] },
  { ...ZONES.varnBase, h: 19, ramps: [[2.36, 0.42], [1.25, 0.28], [3.05, 0.26]] },
  { ...ZONES.picket, h: 13, ramps: [[2.3, 0.7], [-0.8, 0.8]] },
];
const M = (u, v, rx, rz, a, h) => { const [x, z] = uv(u, v); return { x, z, rx, rz, a, h }; };
const MESAS = [
  M(0.30, -62, 34, 17, -0.78, 31), M(0.30, 60, 30, 16, -0.78, 28), M(0.70, -60, 32, 16, -0.78, 30), M(0.72, 66, 34, 17, -0.78, 32),
  M(0.50, -118, 20, 34, -0.78, 27), M(0.50, 116, 18, 36, -0.78, 29), M(0.47, 78, 12, 12, 0, 22), M(0.53, -80, 11, 13, 0.4, 21),
  { x: 262, z: 436, rx: 24, rz: 13, a: 0.3, h: 26 }, { x: 250, z: 92, rx: 13, rz: 26, a: 0.2, h: 27 }, { x: 440, z: 252, rx: 13, rz: 24, a: 0.1, h: 25 },
  { x: 188, z: 152, rx: 12, rz: 18, a: 0.9, h: 24 }, { x: 420, z: 452, rx: 26, rz: 12, a: -0.2, h: 25 },
];
const LAKES = [{ x: 68, z: 160, rx: 44, rz: 46, a: 0.5, d: 12 }, { x: 176, z: 66, rx: 26, rz: 34, a: 0.9, d: 11 }, { x: 476, z: 400, rx: 26, rz: 44, a: 0.1, d: 11 }];
function rawHeight(x, z) {
  let h = 10.5 + fbm(x / 74, z / 74, 3) * 3.4 + fbm(x / 21, z / 21, 9, 3) * 0.8;
  const wob = fbm(x / 17, z / 17, 21, 3);
  // the salt pan: a shallow dish, dead flat in the middle
  const c = ZONES.centre, dc = Math.hypot(x - c.x, z - c.z) + wob * 4;
  h = lerp(5.2 + fbm(x / 40, z / 40, 5, 2) * 0.35, h, smooth(c.r - 8, c.r + 16, dc));
  for (const l of LAKES) { const e = ell(l, x, z) + wob * 0.12; h = lerp(WATER - l.d * 0.5, h, smooth(0.55, 1.18, e)); }
  // Quill Point stands on a low causeway between the two lakes
  { const r = ZONES.relay, d = Math.hypot(x - r.x, z - r.z) + wob * 3; h = lerp(11, h, smooth(r.r - 4, r.r + 14, d)); }
  const big = fbm(x / 34, z / 34, 61, 4), fine = fbm(x / 9, z / 9, 67, 2);
  for (const m of MESAS) {
    const e = ell(m, x, z) + big * 0.75 + fine * 0.13, w = 5 / Math.min(m.rx, m.rz);
    h += 3.6 * (1 - smooth(1, 1.75, e)); // talus skirt
    const upper = smooth(0.52, 0.52 + w, e + fine * 0.2); // a second, higher step in the middle
    h = lerp(m.h + (1 - upper) * 8 + fbm(x / 13, z / 13, 31, 2) * 2.2, h, smooth(1, 1 + w * 1.2, e));
  }
  for (const s of SHELVES) {
    const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz) + wob * 2.4, a = Math.atan2(dz, dx);
    let ramp = 0; for (const [ra, w] of s.ramps) { let da = Math.abs(((a - ra + Math.PI * 3) % (Math.PI * 2)) - Math.PI); ramp = Math.max(ramp, 1 - smooth(w, w + 0.16, da)); }
    h = lerp(s.h + wob * 0.25, h, smooth(s.r, s.r + lerp(5, 34, ramp), d));
  }
  // rim: the basin wall
  let calm = 1; for (const s of [ZONES.playerBase, ZONES.varnBase]) calm = Math.min(calm, smooth(s.r, s.r + 60, Math.hypot(x - s.x, z - s.z)));
  const edge = Math.min(x, z, SIZE - x, SIZE - z) + fbm(x / 30, z / 30, 44, 3) * 11 - calm * Math.max(0, 6 + fbm(x / 52, z / 52, 71, 3) * 58);
  h = lerp(38 + fbm(x / 24, z / 24, 51, 3) * 13, h, smooth(9, 19, edge));
  return h;
}

export const FIRST = {
  id: 'first', label: 'First basin', line: 'The ground as it was from the start.', name: 'Saltglass Basin',
  size: SIZE, zones: ZONES, seams: SEAMS, lakes: LAKES, raw: rawHeight,
  places: {
    // ---- Harrow, see Column in ai.js
    rally: { x: 354, z: 180 },                 // behind Gravel Gate
    keep: { x: 392, z: 122 },                  // on the shelf, at the top of the ramp
    deep: [{ x: 444, z: 60 }, { x: 456, z: 110 }, { x: 416, z: 52 }, { x: 420, z: 132 }],      // where the Frame goes to lick its wounds
    posts: [{ x: 380, z: 132 }, { x: 432, z: 142 }, { x: 366, z: 100 }, { x: 396, z: 140 }],   // the tops of the three ramps
    power: { x: 448, z: 94 }, works: { x: 412, z: 104 }, flak: { x: 410, z: 96 }, airfield: { x: 432, z: 124 }, radar: { x: 424, z: 60 }, dome: { x: 412, z: 112 }, stores: { x: 430, z: 82 }, wings: { x: 420, z: 84 },
    // Ways to the Solmark shelf. Attacks take turns, so a wall on one road does not hold for ever.
    routes: {
      centre: [{ x: 300, z: 232 }, { x: 252, z: 266 }, { x: 178, z: 348 }],
      west: [{ x: 262, z: 200 }, { x: 196, z: 226 }, { x: 112, z: 244 }, { x: 72, z: 316 }],
      south: [{ x: 432, z: 166 }, { x: 402, z: 306 }, { x: 342, z: 398 }, { x: 292, z: 392 }, { x: 196, z: 440 }],
    },
    // Seams outside the shelf in the order they are taken, and the minute from which that is worth trying.
    claims: [[348, 144, 1], [316, 60, 2], [448, 188, 3.2], [448, 324, 7.5], [240, 224, 9], [384, 364, 10]],
    doorstep: { x: 120, z: 400 },              // where raiders look first
    sweep: ['playerBase', 'approach', 'west', 'south'],                                         // the zones whose seams an attack goes through when it knows of nothing
    beat: [{ x: 256, z: 262 }, { x: 178, z: 352 }, { x: 150, z: 410 }, { x: 230, z: 420 }, { x: 384, z: 372 }, { x: 96, z: 300 }],     // the round of his scouts
    // ---- Quill Point, see Keeper in ai.js
    quill: {
      posts: [{ x: 126, z: 132 }, { x: 98, z: 134 }, { x: 138, z: 108 }, { x: 116, z: 138 }, { x: 134, z: 92 }, { x: 88, z: 116 }, { x: 128, z: 144 }],
      refuge: { x: 96, z: 84 }, dock: { x: 92, z: 140 }, muster: { x: 118, z: 134 },
    },
    // ---- the course of the mission, see mission.js
    firstSeam: { x: 72, z: 400 },
    march: { x: 372, z: 90 },                  // where the column for Quill Point sets out
    walkOff: { x: 300, z: 60 },                // and where what is left of it goes
    flank: { x: 350, z: 180 },                 // whoever Harrow throws at the Hierarch comes from here
    reserve: { x: 436, z: 126 },               // what he still had behind the mountain
    suri: { x: 88, z: 84 },                    // her aircraft
    hunt: { x: 324, z: 218 },                  // the Hierarch's first walk, towards the Gate
    spires: [{ x: 200, z: 300 }, { x: 240, z: 330 }, { x: 172, z: 326 }, { x: 236, z: 268 }, { x: 208, z: 372 }],      // later spires land on whichever of these is free
    // ---- the films: where the camera looks, how far away, and which way
    film: { over: { x: 256, z: 256, dist: 420 }, gate: { x: 330, z: 190 }, glass: { x: 262, z: 262 }, all: { x: 256, z: 256 } },
    // ---- the briefing table: what it shows ([x, z, how close]) and the roads drawn on it
    table: {
      views: { basin: [256, 256, 1], varn: [366, 160, 1.85], tidewright: [128, 152, 1.85], centre: [256, 256, 2.3] },
      attack: [[116, 396], [164, 352], [206, 310], [252, 266], [296, 236], [324, 220]], climb: [[344, 196], [362, 164], [384, 132]], raid: [[318, 206], [270, 226], [212, 262], [178, 312], [150, 352]], help: [[84, 372], [64, 324], [58, 256], [76, 212], [100, 146]], shelling: [[372, 84], [310, 66], [236, 150], [150, 116]],
    },
    // ---- scenery: two dead power lines, mast by mast, and how the freighter lies from the middle of the first lake
    masts: [
      [[7, 300, 'whole'], [66, 268, 'fallen'], [146, 276, 'whole'], [176, 172, 'snapped'], [206, 136, 'whole'], [252, 90, 'whole'], [258, 7, 'whole']],
      [[506, 292, 'whole'], [441, 256, 'whole'], [372, 236, 'snapped'], [340, 336, 'whole'], [262, 436, 'whole'], [246, 506, 'snapped']],
    ],
    hulk: { x: -6, z: 7, turn: 0.62 },
    // ---- the scripted player (tools/bot.mjs)
    bot: {
      rally: { x: 148, z: 366 },               // foot of the north-east ramp
      seams: [[72, 400], [124, 404], [76, 440], [112, 448], [164, 368], [196, 452], [64, 324], [224, 280], [276, 288], [240, 224], [60, 244], [344, 420]],
      giant: { x: 96, z: 408 }, power: { x: 92, z: 428 }, power2: { x: 84, z: 424 }, more: [{ x: 80, z: 420 }, { x: 124, z: 440 }], works: { x: 100, z: 428 }, works2: { x: 116, z: 424 },
      radar: { x: 88, z: 400 }, guns: { x: 130, z: 384 }, flak: { x: 100, z: 412 }, stores: { x: 84, z: 440 },
      beat: [[256, 256], [300, 230], [200, 260], [300, 300]], quill: { x: 126, z: 122 },
      gate: { x: 268, z: 252 }, close: { x: 288, z: 240 }, through: { x: 338, z: 206 }, ramp: { x: 388, z: 136 }, shelf: { x: 414, z: 100 }, aside: { x: 400, z: 170 }, meet: { x: 138, z: 380 },
      holes: [[70, 440], [120, 452], [64, 396], [96, 460]],
      beyond: [1, -1, 40],                     // a x + b z > c: on Harrow's side of the pan
    },
  },
};
