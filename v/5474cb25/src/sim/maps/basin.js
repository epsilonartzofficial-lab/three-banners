// The basin, drawn anew: the same place with the same names in the same corners, but grown instead of measured out.
//
//   the west   a long brine lake with a hook, a road between it and the ridge, and Quill Point on its causeway
//   the pan    wide in the south-west and pinched in the north-east, with ridges that wind around it and leave four gaps
//   the north  a narrow road under the wall, from Quill Point to Harrow's back door
//   the south  open flats and the shore of the big lake, and from there the long way round to his forges
//
// Away from the short road over the pan lie four spots that Harrow has a small guard on: see `spots` below.
// How a ground is described: see ../map.js.
import { WATER, fbm, smooth, lerp, blob, pool, curve, strand, fence } from './shapes.js';
import { MISSION1 } from '../../data/mission1.js';

const SIZE = 512;
// Named places. radius = how much ground the place claims.
const ZONES = {
  playerBase: { x: 96, z: 416, r: 58, name: 'Harvest Shelf' },
  varnBase: { x: 416, z: 96, r: 60, name: 'The Anvil Shelf' },
  relay: { x: 112, z: 108, r: 34, name: 'Quill Point' },
  centre: { x: 252, z: 258, r: 50, name: 'The Saltglass' },
  picket: { x: 338, z: 214, r: 26, name: 'Gravel Gate' },
  southFlats: { x: 372, z: 384, r: 50, name: 'Long Flats' },
  fallback: { x: 380, z: 388, r: 44, from: { x: 334, z: 474 } },      // where Harrow makes his last stand, and where help comes to him over the edge. No name, so nothing is written there
};
// Alloy seams. Every one is a legal 2x2-cell site; x,z is the site centre (multiples of 4). rich: so many times the alloy.
const SEAMS = [
  { x: 72, z: 400, zone: 'playerBase' }, { x: 76, z: 440, zone: 'playerBase' }, { x: 112, z: 448, zone: 'playerBase' }, { x: 124, z: 404, zone: 'playerBase' },
  { x: 60, z: 324, zone: 'west' }, { x: 196, z: 452, zone: 'south' }, { x: 176, z: 356, zone: 'approach' },
  { x: 440, z: 112, zone: 'varnBase' }, { x: 436, z: 72, zone: 'varnBase' }, { x: 400, z: 64, zone: 'varnBase' }, { x: 388, z: 108, zone: 'varnBase' },
  { x: 464, z: 184, zone: 'east' }, { x: 328, z: 56, zone: 'north' }, { x: 340, z: 144, zone: 'approachV' },
  { x: 236, z: 212, zone: 'centre' }, { x: 288, z: 280, zone: 'centre' }, { x: 216, z: 284, zone: 'centre' },
  { x: 136, z: 136, zone: 'relay' }, { x: 136, z: 80, zone: 'relay' },
  { x: 372, z: 352, zone: 'southFlats' }, { x: 400, z: 416, zone: 'southFlats' }, { x: 336, z: 424, zone: 'southFlats' }, { x: 460, z: 324, zone: 'southFlats' },
  { x: 48, z: 244, zone: 'westShore' },
  { x: 284, z: 44, zone: 'north', rich: 2 }, { x: 432, z: 376, zone: 'southFlats', rich: 2 },
];
// Spots worth having, see ../spots.js. Together with the two rich seams they are the reasons to leave the short road.
const SPOTS = [
  { kind: 'view', x: 240, z: 392, r: 14, see: 104, owner: 1, turn: 0.4 },       // the lookout above the south road
  { kind: 'yard', x: 456, z: 256, r: 16, mend: 0.025, owner: 1, turn: 2.6 },    // the repair yard under the east wall
];

// The wall of the basin: the line along which it comes down to the floor.
const RIM = curve([[24, 122], [38, 84], [72, 50], [122, 26], [172, 16], [212, 38], [238, 58], [258, 32], [306, 14], [362, 24], [404, 20], [448, 28], [478, 54], [496, 98], [488, 140], [482, 166], [490, 192], [470, 220], [488, 252],
  [474, 296], [490, 328], [494, 372], [500, 412], [488, 450], [456, 482], [408, 490], [364, 478], [330, 498], [298, 486], [278, 470], [250, 466], [222, 494], [184, 478], [148, 494], [92, 492], [46, 480], [22, 448], [16, 410], [32, 372],
  [40, 346], [26, 322], [52, 284], [22, 250], [32, 216], [12, 184], [12, 150]], true);
const EDGE = fence(RIM, 512);
// Raised shelves: circles that flow together. ramps: from the lip to the foot, and half their width.
const SHELVES = [
  { at: [[92, 418, 42], [68, 442, 30], [118, 446, 30], [136, 420, 22], [82, 384, 30], [114, 390, 32], [140, 382, 14]], h: 17, ramps: [[142, 376, 168, 350, 13], [72, 352, 62, 316, 9], [156, 428, 192, 440, 11]] },
  { at: [[418, 92, 42], [440, 70, 32], [402, 58, 30], [448, 108, 30], [424, 124, 28], [384, 116, 32], [366, 94, 20], [376, 134, 12]], h: 19, ramps: [[372, 142, 348, 170, 13], [438, 146, 450, 184, 10], [348, 92, 314, 86, 10]] },
  { at: [[336, 216, 20], [352, 202, 15], [324, 226, 13], [344, 230, 11]], h: 13, ramps: [[316, 232, 288, 250, 14], [356, 192, 366, 168, 13]] },
  { at: [[218, 402, 13], [239, 392, 18], [254, 390, 9]], h: 18, ramps: [[208, 404, 184, 408, 9]] },            // the lookout
];
// Ridges that wind: [x, z, half width] along the crest, and how high.
const RIDGES = [
  { line: [[218, 108, 6], [198, 126, 11], [188, 152, 17], [194, 182, 13], [182, 210, 6]], h: 30 },
  { line: [[156, 240, 5], [148, 262, 11], [122, 284, 16], [98, 304, 7]], h: 27 },
  { line: [[204, 340, 6], [226, 332, 10], [254, 346, 17], [284, 338, 11], [300, 322, 5]], h: 26 },
  { line: [[250, 344, 9], [262, 364, 6]], h: 22 },
  { line: [[344, 294, 6], [362, 295, 10], [388, 304, 16], [418, 290, 10], [430, 266, 6]], h: 31 },
  { line: [[366, 238, 6], [390, 230, 12], [410, 210, 14], [414, 184, 6]], h: 28 },
  { line: [[254, 84, 6], [272, 102, 10], [284, 132, 17], [272, 162, 9], [288, 188, 6]], h: 31 },
  { line: [[250, 440, 7], [276, 430, 14], [300, 442, 7]], h: 25 },
  { line: [[320, 116, 6], [312, 134, 8]], h: 23 },
  { line: [[144, 180, 4], [138, 190, 7]], h: 21 },            // small, so that a giant still gets past it to Quill Point
  { line: [[342, 330, 4], [334, 338, 5]], h: 20 },
].map(r => ({ ...r, line: curve(r.line) }));
// Broad swells and hollows of the open land: [x, z, reach, how much].
const SWELLS = [[300, 60, 70, 3.2], [60, 270, 60, -2.6], [404, 440, 80, -3], [196, 440, 60, 2.4], [150, 320, 50, 2.2], [440, 220, 60, 2.4], [230, 150, 50, 2.6], [340, 360, 60, -1.6]];
// Brine. Each lake is made of ellipses that flow together.
const LAKES = [
  [{ x: 48, z: 156, rx: 30, rz: 34, a: 0.3 }, { x: 64, z: 192, rx: 32, rz: 22, a: 0.4 }, { x: 100, z: 210, rx: 24, rz: 13, a: 0.1 }],
  [{ x: 170, z: 54, rx: 28, rz: 20, a: 0.35 }, { x: 194, z: 76, rx: 18, rz: 15, a: 0.6 }],
  [{ x: 478, z: 412, rx: 24, rz: 42, a: 0.1 }, { x: 452, z: 446, rx: 36, rz: 20, a: -0.4 }, { x: 412, z: 466, rx: 28, rz: 12, a: 0.1 }],
  [{ x: 306, z: 384, rx: 20, rz: 11, a: 0.5 }],
];
const PAN = [[250, 260, 42], [214, 288, 28], [280, 246, 32], [238, 220, 24], [296, 282, 18]];

function rawHeight(x, z) {
  let h = 10.6 + fbm(x / 82, z / 82, 103, 3) * 4.2 + fbm(x / 24, z / 24, 109, 3) * 0.9;
  for (const [sx, sz, r, up] of SWELLS) h += up * (1 - smooth(0, r, Math.hypot(x - sx, z - sz)));
  const wob = fbm(x / 17, z / 17, 121, 3), big = fbm(x / 34, z / 34, 161, 4), fine = fbm(x / 9, z / 9, 167, 2);
  // the salt pan: a shallow dish, dead flat in the middle
  h = lerp(5.2 + fbm(x / 40, z / 40, 105, 2) * 0.35, h, smooth(-8, 18, blob(PAN, x, z, 26) + wob * 6));
  for (const l of LAKES) { const d = pool(l, x, z); if (d < 30) h = lerp(WATER - 5.5, h, smooth(-13, 7, d + wob * 5)); }
  // Quill Point stands on a low causeway between two lakes
  { const r = ZONES.relay, d = Math.hypot(x - r.x, z - r.z) + wob * 6; h = lerp(11, h, smooth(r.r - 6, r.r + 14, d)); }
  for (const r of RIDGES) {
    const d = strand(r.line, x, z) + big * 9 + fine * 1.6; if (d > 14) continue;
    h += 3.4 * (1 - smooth(0, 11, d));                              // talus skirt
    const upper = smooth(-7.5, -4, d + fine * 2);                     // a second, higher step along the crest
    h = lerp(r.h + (1 - upper) * 7 + fbm(x / 13, z / 13, 131, 2) * 2.4, h, smooth(-1, 3.6, d));
  }
  for (const s of SHELVES) {
    const d = blob(s.at, x, z, 12) + wob * 7 + fine * 1.6; if (d > 40) continue;
    let ramp = 0; for (const [ax, az, bx, bz, w] of s.ramps) ramp = Math.max(ramp, 1 - smooth(w, w + 8, strand([[ax, az, 0], [bx, bz, 0]], x, z)));
    h = lerp(s.h + wob * 0.3, h, smooth(0, lerp(4.5, 34, ramp), d));
  }
  const edge = -EDGE(x, z) + fbm(x / 26, z / 26, 144, 3) * 9;
  return lerp(37 + fbm(x / 24, z / 24, 51, 3) * 13, h, smooth(0, 9, edge));
}

const V = 'varn_';
export const BASIN = {
  id: 'basin', label: 'Basin', line: 'The same place, grown wild. Four spots worth taking.', name: 'Saltglass Basin',
  size: SIZE, zones: ZONES, seams: SEAMS, spots: SPOTS, lakes: LAKES.flat(), raw: rawHeight,
  pans: PAN.map(([x, z, r]) => ({ x, z, r: r + 2 })),
  worn: [...SHELVES[0].at.map(c => [...c, 1]), ...SHELVES[1].at.slice(0, 6).map(c => [...c, 1]), ...SHELVES[2].at.map(c => [...c, 0.9]), ...SHELVES[3].at.map(c => [...c, 0.8]), [112, 108, 34, 0.75], [456, 256, 17, 0.8]].map(([x, z, r, w]) => ({ x, z, r: r + 4, w })),
  // Only what stands somewhere else than in data/mission1.js: Harrow has men on the four spots.
  setup: {
    // Harrow's men who guard the spots come on top of his army here, so the Hierarch brings a few soldiers fewer
    difficulty: { warlord: { fury: 0.8 } },
    spawn: {
      1: [...MISSION1.spawn[1],
        [V + 'raider', 232, 400, -0.8], [V + 'raider', 248, 400, -0.8], [V + 'tank', 240, 382, -0.8],                     // the lookout
        [V + 'pd1', 296, 56, 0], [V + 'tank', 276, 56, -1.2], [V + 'tank', 272, 44, -1.2],                                 // the rich seam in the north
        [V + 'pd1', 444, 268, 0], [V + 'tank', 442, 256, -0.8], [V + 'arty', 456, 238, -0.8],                               // the yard
        [V + 'pd1', 420, 368, 0], [V + 'tank', 416, 384, -1], [V + 'tank', 424, 392, -1], [V + 'raider', 412, 372, -1],     // the rich seam by the lake
      ],
    },
    arrival: { drop: { x: 266, z: 246 }, spires: [{ x: 214, z: 240 }, { x: 292, z: 302 }] },
  },
  places: {
    // ---- Harrow, see Column in ai.js
    rally: { x: 356, z: 176 }, keep: { x: 392, z: 122 },
    deep: [{ x: 444, z: 60 }, { x: 456, z: 110 }, { x: 410, z: 48 }, { x: 420, z: 132 }],
    posts: [{ x: 380, z: 132 }, { x: 432, z: 138 }, { x: 364, z: 92 }, { x: 396, z: 140 }],
    power: { x: 448, z: 94 }, works: { x: 412, z: 104 }, flak: { x: 410, z: 96 }, airfield: { x: 428, z: 124 }, radar: { x: 424, z: 60 }, dome: { x: 412, z: 112 }, stores: { x: 430, z: 82 }, wings: { x: 420, z: 84 },
    routes: {
      centre: [{ x: 296, z: 246 }, { x: 248, z: 264 }, { x: 182, z: 340 }],
      west: [{ x: 304, z: 196 }, { x: 240, z: 222 }, { x: 170, z: 226 }, { x: 84, z: 240 }, { x: 64, z: 300 }],
      south: [{ x: 446, z: 192 }, { x: 452, z: 290 }, { x: 380, z: 392 }, { x: 306, z: 412 }, { x: 206, z: 440 }],
    },
    claims: [[340, 144, 1], [328, 56, 2], [464, 184, 3.2], [284, 44, 5], [460, 324, 7.5], [236, 212, 9], [432, 376, 9.5], [372, 352, 10]],
    doorstep: { x: 120, z: 400 }, sweep: ['playerBase', 'approach', 'west', 'south'],
    beat: [{ x: 252, z: 262 }, { x: 184, z: 336 }, { x: 160, z: 400 }, { x: 232, z: 452 }, { x: 384, z: 372 }, { x: 72, z: 290 }],
    // ---- Quill Point, see Keeper in ai.js
    quill: {
      posts: [{ x: 126, z: 132 }, { x: 98, z: 134 }, { x: 138, z: 108 }, { x: 116, z: 138 }, { x: 134, z: 92 }, { x: 88, z: 116 }, { x: 128, z: 144 }],
      refuge: { x: 96, z: 84 }, dock: { x: 100, z: 144 }, muster: { x: 118, z: 134 },
    },
    // ---- the course of the mission, see mission.js
    firstSeam: { x: 72, z: 400 }, march: { x: 364, z: 88 }, walkOff: { x: 306, z: 64 }, flank: { x: 356, z: 172 }, reserve: { x: 432, z: 122 }, suri: { x: 88, z: 84 }, hunt: { x: 324, z: 220 },
    spires: [{ x: 196, z: 300 }, { x: 236, z: 306 }, { x: 172, z: 322 }, { x: 226, z: 250 }, { x: 196, z: 330 }],
    film: { over: { x: 256, z: 256, dist: 420 }, gate: { x: 330, z: 190 }, glass: { x: 258, z: 264 }, all: { x: 256, z: 256 } },
    table: {
      views: { basin: [256, 256, 1], varn: [366, 160, 1.85], tidewright: [128, 152, 1.85], centre: [252, 258, 2.3] },
      attack: [[116, 396], [158, 358], [196, 316], [246, 270], [290, 248], [322, 226]], climb: [[350, 198], [356, 168], [382, 132]], raid: [[312, 214], [262, 232], [212, 266], [184, 316], [158, 352]], help: [[84, 372], [64, 320], [72, 262], [128, 232], [168, 214], [160, 150], [128, 124]], shelling: [[364, 86], [300, 64], [230, 88], [150, 112]],
    },
    tracks: [['playerBase', 'centre'], ['centre', 'picket'], ['picket', 'varnBase'], ['relay', 'centre'], ['centre', 'southFlats'], ['playerBase', 'southFlats']],
    masts: [
      [[8, 296, 'whole'], [84, 274, 'fallen'], [130, 276, 'whole'], [190, 160, 'snapped'], [200, 126, 'whole'], [268, 96, 'whole'], [262, 8, 'whole']],
      [[506, 300, 'whole'], [424, 284, 'whole'], [384, 304, 'snapped'], [340, 334, 'whole'], [278, 432, 'whole'], [262, 506, 'snapped']],
    ],
    hulk: { x: 2, z: 4, turn: 0.35 },
    // ---- the scripted player (tools/bot.mjs)
    bot: {
      rally: { x: 156, z: 360 },
      seams: [[72, 400], [124, 404], [76, 440], [112, 448], [176, 356], [196, 452], [60, 324], [216, 284], [288, 280], [236, 212], [48, 244], [336, 424], [372, 352]],
      giant: { x: 96, z: 408 }, power: { x: 92, z: 428 }, power2: { x: 84, z: 424 }, more: [{ x: 80, z: 420 }, { x: 124, z: 440 }], works: { x: 100, z: 428 }, works2: { x: 116, z: 424 },
      radar: { x: 88, z: 400 }, guns: { x: 134, z: 384 }, flak: { x: 100, z: 412 }, stores: { x: 84, z: 440 },
      beat: [[256, 256], [296, 240], [200, 270], [276, 290]], quill: { x: 126, z: 122 },
      gate: { x: 266, z: 256 }, close: { x: 288, z: 246 }, through: { x: 338, z: 206 }, ramp: { x: 388, z: 134 }, shelf: { x: 414, z: 100 }, aside: { x: 404, z: 160 }, meet: { x: 140, z: 378 },
      holes: [[70, 440], [120, 452], [64, 396], [96, 460]], beyond: [1, -1, 40],
    },
  },
};
