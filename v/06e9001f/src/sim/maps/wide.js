// The wide basin: a new drawing of the same story, one and a half times as wide and long, with room for more than one army.
// Nothing in it faces its own mirror image, and every region is a country of its own:
//
//   the west    a long hook of brine under the wall, one road on either side of it, and a pocket behind it that few find
//   Quill Point alone in the north-west, between two waters, behind the long back of a ridge
//   the ribs    steep ridges side by side in the north, with narrow ways between them that come out behind Harrow's shelf
//   the pan     a long bent field of salt, off the middle; the short road crosses it to Gravel Gate
//   the south   a wide bay under the wall, squeezed shut in one place, then the Long Flats: open ground, and a great lake
//   the east    a quiet valley behind two ridges, and the back road up to Harrow's forges
//
// Six places are worth a march, the nearest one a quarter of a minute from home and each next one within reach of the last: see
// `spots` and the rich seams. How a ground is described: see ../map.js.
import { WATER, fbm, smooth, lerp, blob, pool, curve, strand, fence } from './shapes.js';

const SIZE = 768;
// Named places. radius = how much ground the place claims.
const ZONES = {
  playerBase: { x: 136, z: 548, r: 60, name: 'Harvest Shelf' },
  varnBase: { x: 600, z: 144, r: 64, name: 'The Anvil Shelf' },
  relay: { x: 168, z: 176, r: 34, name: 'Quill Point' },
  centre: { x: 330, z: 396, r: 50, name: 'The Saltglass' },
  picket: { x: 464, z: 288, r: 28, name: 'Gravel Gate' },
  southFlats: { x: 588, z: 540, r: 56, name: 'Long Flats' },
  fallback: { x: 596, z: 552, r: 48, from: { x: 560, z: 690 } },      // where Harrow makes his last stand, and where help comes to him over the edge. No name, so nothing is written there
};
// Alloy seams. Every one is a legal 2x2-cell site; x,z is the site centre (multiples of 4). rich: so many times the alloy.
const SEAMS = [
  { x: 108, z: 532, zone: 'playerBase' }, { x: 112, z: 580, zone: 'playerBase' }, { x: 156, z: 588, zone: 'playerBase' }, { x: 168, z: 528, zone: 'playerBase' },
  { x: 136, z: 456, zone: 'west' }, { x: 224, z: 508, zone: 'approach' }, { x: 236, z: 548, zone: 'south' }, { x: 196, z: 628, zone: 'south' },
  { x: 144, z: 396, zone: 'west' }, { x: 40, z: 332, zone: 'westShore', rich: 2 }, { x: 72, z: 188, zone: 'westShore' },
  { x: 192, z: 148, zone: 'relay' }, { x: 192, z: 204, zone: 'relay' }, { x: 120, z: 112, zone: 'relay' },
  { x: 296, z: 416, zone: 'centre' }, { x: 340, z: 356, zone: 'centre' }, { x: 380, z: 400, zone: 'centre' },
  { x: 304, z: 224, zone: 'north' }, { x: 380, z: 124, zone: 'north' }, { x: 432, z: 60, zone: 'north', rich: 2 },
  { x: 640, z: 128, zone: 'varnBase' }, { x: 604, z: 100, zone: 'varnBase' }, { x: 560, z: 132, zone: 'varnBase' }, { x: 616, z: 180, zone: 'varnBase' },
  { x: 500, z: 96, zone: 'approachV' }, { x: 532, z: 256, zone: 'approachV' }, { x: 688, z: 244, zone: 'east' }, { x: 588, z: 284, zone: 'east' },
  { x: 556, z: 388, zone: 'east' }, { x: 708, z: 444, zone: 'eastBay', rich: 2 },
  { x: 556, z: 512, zone: 'southFlats' }, { x: 624, z: 520, zone: 'southFlats' }, { x: 588, z: 596, zone: 'southFlats' }, { x: 548, z: 572, zone: 'southFlats' },
  { x: 332, z: 572, zone: 'south' }, { x: 256, z: 676, zone: 'southBay' }, { x: 344, z: 648, zone: 'southBay' }, { x: 452, z: 564, zone: 'south' },
];
// Spots worth having, see ../spots.js.
const SPOTS = [
  { kind: 'view', x: 288, z: 608, r: 14, see: 112, owner: 1, turn: 0.4 },       // the lookout over the south bay
  { kind: 'yard', x: 436, z: 512, r: 16, mend: 0.025, owner: 1, turn: 2.2 },    // the repair yard where the roads from the pan and from the south meet
  { kind: 'view', x: 348, z: 256, r: 14, see: 124, owner: 1, turn: 1.4 },       // the lookout over the pan and the mouths of the ribs
];

// The wall of the basin: the line along which it comes down to the floor. Three headlands reach far in: one in the north between
// Quill Point and the ribs, one in the south that pinches the south road, one in the east below Harrow's back road.
const RIM = curve([[34, 200], [50, 146], [88, 104], [120, 58], [174, 34], [226, 50], [262, 92], [286, 142], [304, 150], [312, 96], [342, 48], [398, 28], [452, 32], [496, 54], [536, 44], [594, 30], [650, 36], [702, 62], [732, 108], [728, 162], [744, 214], [724, 262], [688, 300],
  [686, 324], [716, 356], [742, 404], [740, 462], [754, 536], [744, 606], [708, 662], [654, 702], [590, 724], [540, 704], [512, 658], [486, 618], [458, 612], [438, 646], [404, 684], [360, 700], [312, 712], [262, 726], [214, 706], [178, 664],
  [132, 634], [82, 624], [50, 586], [44, 536], [60, 490], [38, 444], [24, 396], [22, 344], [20, 300], [40, 262], [28, 232]], true);
const EDGE = fence(RIM, SIZE);
// Raised shelves: circles that flow together. ramps: from the lip to the foot, and half their width.
const SHELVES = [
  { at: [[132, 552, 44], [104, 578, 32], [158, 584, 34], [176, 544, 26], [110, 520, 32], [150, 512, 32], [184, 516, 14], [84, 556, 24]], h: 17, ramps: [[186, 510, 212, 484, 14], [104, 494, 96, 460, 10], [196, 566, 232, 572, 12]] },
  { at: [[596, 144, 42], [564, 124, 32], [632, 136, 34], [656, 120, 24], [612, 98, 32], [616, 182, 26], [576, 170, 30], [644, 166, 22], [548, 140, 20]], h: 19, ramps: [[556, 192, 532, 224, 14], [642, 186, 668, 216, 11], [538, 114, 502, 108, 10]] },
  { at: [[462, 290, 21], [480, 276, 14], [446, 302, 13], [472, 306, 11]], h: 13, ramps: [[442, 308, 410, 328, 14], [482, 270, 500, 244, 13]] },
  { at: [[286, 610, 18], [270, 618, 12], [300, 600, 11]], h: 18, ramps: [[262, 610, 238, 600, 9]] },              // the southern lookout
  { at: [[348, 256, 17], [362, 248, 12]], h: 19, ramps: [[348, 268, 340, 298, 10]] },                              // the northern one
];
// Ridges that wind: [x, z, half width] along the crest, and how high.
const RIDGES = [
  { line: [[192, 268, 5], [218, 252, 11], [252, 264, 17], [284, 292, 13], [306, 316, 6]], h: 30 },          // the long back
  { line: [[172, 432, 5], [192, 406, 11], [222, 390, 17], [252, 356, 12], [262, 332, 6]], h: 27 },
  { line: [[256, 496, 6], [288, 506, 11], [330, 496, 17], [366, 474, 11], [384, 448, 6]], h: 26 },
  { line: [[334, 502, 9], [348, 530, 7], [346, 548, 4]], h: 23 },
  { line: [[336, 204, 5], [350, 172, 11], [342, 136, 14], [356, 104, 6]], h: 31 },                          // the ribs
  { line: [[404, 262, 5], [398, 226, 11], [414, 190, 15], [404, 152, 10], [410, 108, 8], [402, 66, 10], [394, 20, 16]], h: 33 },     // this one hangs on the wall: the way on its west side ends there
  { line: [[468, 226, 5], [474, 190, 12], [460, 156, 14], [468, 116, 9], [456, 92, 5]], h: 30 },
  { line: [[504, 330, 6], [534, 340, 12], [574, 334, 17], [614, 312, 11], [636, 284, 5]], h: 32 },          // below Harrow's valley
  { line: [[440, 398, 5], [464, 416, 14], [500, 424, 26], [528, 450, 13], [534, 476, 5]], h: 29 },          // a broad table, not a ridge
  { line: [[620, 384, 5], [648, 400, 12], [664, 434, 14], [656, 470, 6]], h: 27 },                          // the quiet valley lies behind this one
  { line: [[372, 600, 5], [400, 586, 10], [428, 588, 6]], h: 23 },
  { line: [[250, 208, 6], [258, 200, 7]], h: 23 },
  { line: [[446, 344, 3], [452, 350, 5]], h: 19 },
  { line: [[624, 232, 4], [634, 238, 6]], h: 21 },
  { line: [[20, 262, 14], [52, 256, 9], [84, 260, 9], [108, 250, 4]], h: 24 },                              // reaches out from the wall: the pocket behind the brine has one door in the south and a narrow one here
  { line: [[640, 580, 5], [656, 574, 8], [672, 580, 4]], h: 21 },
].map(r => ({ ...r, line: curve(r.line) }));
// Broad swells and hollows of the open land: [x, z, reach, how much].
const SWELLS = [[540, 540, 90, -2.6], [640, 400, 60, 2.6], [250, 200, 70, 2.8], [90, 300, 70, -2.4], [260, 660, 70, -2.8], [420, 340, 60, 2.2], [240, 460, 60, 2.4], [700, 420, 60, -1.8], [380, 90, 60, 3], [560, 270, 50, 2], [420, 640, 50, 2.6], [120, 140, 60, 2]];
// Brine. Each lake is made of ellipses that flow together.
const LAKES = [
  [{ x: 84, z: 380, rx: 32, rz: 26, a: 0.3 }, { x: 98, z: 340, rx: 28, rz: 30, a: -0.2 }, { x: 134, z: 316, rx: 32, rz: 16, a: 0.15 }, { x: 168, z: 330, rx: 18, rz: 10, a: 0.4 }],
  [{ x: 212, z: 92, rx: 30, rz: 18, a: 0.75 }, { x: 240, z: 124, rx: 20, rz: 14, a: 0.7 }],
  [{ x: 712, z: 588, rx: 26, rz: 46, a: 0.15 }, { x: 684, z: 640, rx: 44, rz: 28, a: -0.5 }, { x: 636, z: 676, rx: 36, rz: 16, a: -0.3 }],
  [{ x: 508, z: 520, rx: 21, rz: 12, a: 0.9 }],
  [{ x: 612, z: 432, rx: 16, rz: 10, a: 1.1 }],
];
const PAN = [[304, 412, 40], [340, 380, 40], [376, 372, 30], [284, 436, 26], [392, 396, 24], [398, 346, 16]];

function rawHeight(x, z) {
  let h = 10.6 + fbm(x / 88, z / 88, 211, 3) * 4.4 + fbm(x / 24, z / 24, 219, 3) * 0.9;
  for (const [sx, sz, r, up] of SWELLS) h += up * (1 - smooth(0, r, Math.hypot(x - sx, z - sz)));
  const wob = fbm(x / 17, z / 17, 221, 3), big = fbm(x / 36, z / 36, 261, 4), fine = fbm(x / 9, z / 9, 267, 2);
  // the salt pan: a shallow dish, dead flat in the middle
  h = lerp(5.2 + fbm(x / 40, z / 40, 205, 2) * 0.35, h, smooth(-8, 18, blob(PAN, x, z, 26) + wob * 7));
  for (const l of LAKES) { const d = pool(l, x, z); if (d < 30) h = lerp(WATER - 5.5, h, smooth(-13, 7, d + wob * 5)); }
  // Quill Point stands on level ground
  { const r = ZONES.relay, d = Math.hypot(x - r.x, z - r.z) + wob * 6; h = lerp(11, h, smooth(r.r - 6, r.r + 14, d)); }
  for (const r of RIDGES) {
    const d = strand(r.line, x, z) + big * 10 + fine * 1.6; if (d > 14) continue;
    h += 3.4 * (1 - smooth(0, 11, d));                              // talus skirt
    const upper = smooth(-7.5, -4, d + fine * 2);                     // a second, higher step along the crest
    h = lerp(r.h + (1 - upper) * 7 + fbm(x / 13, z / 13, 231, 2) * 2.4, h, smooth(-1, 3.6, d));
  }
  for (const s of SHELVES) {
    const d = blob(s.at, x, z, 12) + wob * 7 + fine * 1.6; if (d > 40) continue;
    let ramp = 0; for (const [ax, az, bx, bz, w] of s.ramps) ramp = Math.max(ramp, 1 - smooth(w, w + 8, strand([[ax, az, 0], [bx, bz, 0]], x, z)));
    h = lerp(s.h + wob * 0.3, h, smooth(0, lerp(4.5, 34, ramp), d));
  }
  const edge = -EDGE(x, z) + fbm(x / 28, z / 28, 244, 3) * 10;
  return lerp(37 + fbm(x / 24, z / 24, 51, 3) * 13, h, smooth(0, 9, edge));
}

const V = 'varn_', T = 'tidewright_', S = 'solmark_';
export const WIDE = {
  id: 'wide', label: 'Wide basin', line: 'Half as big again, with six places worth a march.', time: 'About half an hour.', name: 'Saltglass Basin',
  size: SIZE, zones: ZONES, seams: SEAMS, spots: SPOTS, lakes: LAKES.flat(), raw: rawHeight,
  pans: PAN.map(([x, z, r]) => ({ x, z, r: r + 2 })),
  worn: [...SHELVES[0].at.map(c => [...c, 1]), ...SHELVES[1].at.map(c => [...c, 1]), ...SHELVES[2].at.map(c => [...c, 0.9]), ...SHELVES[3].at.map(c => [...c, 0.8]), ...SHELVES[4].at.map(c => [...c, 0.8]), [168, 176, 34, 0.75], [436, 512, 17, 0.8]].map(([x, z, r, w]) => ({ x, z, r: r + 4, w })),
  setup: {
    // Every road is longer here and both sides have more to live on: Harrow musters a bigger army for it, and leaves recruits more time.
    // wave below 0.45 and his first column is worth less than two tanks: he would never send one.
    // fury: how strongly the Hierarch evens the scales with soldiers of his own. More men on our side would otherwise only bring more on his
    difficulty: { recruit: { wave: 0.45, pace: 260, hier: 0.42, fury: 0.55 }, marshal: { wave: 1.4, income: 1.3 }, warlord: { wave: 1.7, income: 1.6, fury: 0.9 } },
    // [defId, x, z, rot], see data/mission1.js: the same men and buildings as there, where they stand on this ground, and Harrow's guards
    spawn: {
      0: [[S + 'marshal', 136, 552, 2.36]],
      1: [
        [V + 'marshal', 596, 140, -0.78], [V + 'extractor1', 640, 128, 0], [V + 'extractor1', 604, 100, 0], [V + 'extractor1', 560, 132, 0], [V + 'extractor1', 616, 180, 0],
        [V + 'power1', 660, 112, 0], [V + 'power1', 660, 120, 0], [V + 'power1', 652, 112, 0], [V + 'power1', 652, 120, 0], [V + 'landfac1', 584, 164, 0], [V + 'radar', 624, 88, 0], [V + 'aa1', 580, 112, 0],
        [V + 'engineer', 588, 128, 0], [V + 'engineer', 608, 148, 0], [V + 'tank', 566, 180, -0.78], [V + 'tank', 558, 172, -0.78],
        [V + 'pd1', 560, 184, 0], [V + 'pd1', 636, 184, 0], [V + 'pd1', 548, 124, 0], [V + 'power1', 652, 104, 0],              // one gun over every ramp of the shelf
        // the picket at Gravel Gate
        [V + 'pd1', 452, 284, 0], [V + 'pd1', 460, 304, 0], [V + 'pd1', 468, 272, 0], [V + 'radar', 476, 288, 0], [V + 'storeA', 464, 288, 0], [V + 'aa1', 480, 300, 0], [V + 'tank', 446, 292, -0.78], [V + 'tank', 450, 298, -0.78], [V + 'arty', 466, 296, -0.78], [V + 'raider', 446, 282, -0.78],
        [V + 'raider', 282, 618, -0.8], [V + 'raider', 296, 616, -0.8], [V + 'tank', 282, 600, -0.8],                     // the southern lookout
        [V + 'raider', 48, 320, 0.4], [V + 'raider', 44, 344, 0.4], [V + 'tank', 48, 344, 0.4],                             // the pocket behind the brine
        [V + 'pd1', 424, 500, 0], [V + 'tank', 424, 516, -0.8], [V + 'arty', 444, 526, -0.8],                               // the yard
        [V + 'tank', 344, 268, -0.8], [V + 'tank', 356, 268, -0.8], [V + 'arty', 356, 250, -0.8],                           // the northern lookout
        [V + 'pd1', 420, 68, 0], [V + 'tank', 416, 56, -1.2], [V + 'tank', 424, 80, -1.2],                                 // the rich seam behind the ribs
        [V + 'pd1', 696, 432, 0], [V + 'tank', 692, 448, -1.2], [V + 'tank', 700, 460, -1.2], [V + 'arty', 712, 456, -1.2], // the rich seam in the quiet valley
      ],
      2: [
        [T + 'relay', 168, 172, 0], [T + 'pd1', 184, 188, 0], [T + 'pd1', 152, 192, 0], [T + 'aa1', 180, 160, 0], [T + 'power1', 148, 160, 0], [T + 'power1', 148, 168, 0], [T + 'extractor1', 192, 148, 0], [T + 'extractor1', 192, 204, 0],
        [T + 'engineer', 160, 184, 0], [T + 'tank', 176, 196, 0.8], [T + 'tank', 168, 198, 0.8], [T + 'aa', 160, 192, 0.8],
      ],
    },
    arrival: { drop: { x: 344, z: 384 }, spires: [{ x: 292, z: 384 }, { x: 368, z: 436 }] },
    players: [{ start: { x: 136, z: 552 } }, { start: { x: 596, z: 140 } }, { start: { x: 168, z: 176 } }, { start: { x: 330, z: 396 } }],
  },
  places: {
    // ---- Harrow, see Column in ai.js
    rally: { x: 500, z: 244 }, keep: { x: 568, z: 172 },
    deep: [{ x: 624, z: 92 }, { x: 660, z: 136 }, { x: 592, z: 88 }, { x: 624, z: 188 }],
    posts: [{ x: 556, z: 180 }, { x: 636, z: 180 }, { x: 548, z: 120 }, { x: 572, z: 188 }],
    power: { x: 656, z: 116 }, works: { x: 588, z: 148 }, flak: { x: 588, z: 136 }, airfield: { x: 632, z: 156 }, radar: { x: 624, z: 88 }, dome: { x: 592, z: 156 }, stores: { x: 632, z: 108 }, wings: { x: 616, z: 124 },
    routes: {
      centre: [{ x: 412, z: 330 }, { x: 336, z: 392 }, { x: 226, z: 470 }],
      west: [{ x: 436, z: 256 }, { x: 372, z: 300 }, { x: 304, z: 336 }, { x: 200, z: 356 }, { x: 140, z: 420 }],
      south: [{ x: 660, z: 250 }, { x: 650, z: 340 }, { x: 588, z: 420 }, { x: 560, z: 540 }, { x: 440, z: 548 }, { x: 330, z: 610 }, { x: 236, z: 580 }],
    },
    claims: [[500, 96, 1], [532, 256, 1.6], [588, 284, 2.6], [688, 244, 3.4], [432, 60, 5], [556, 388, 7], [708, 444, 8.5], [380, 400, 9.5], [624, 520, 10.5]],
    doorstep: { x: 164, z: 532 }, sweep: ['playerBase', 'approach', 'west', 'south'],
    beat: [{ x: 336, z: 396 }, { x: 216, z: 440 }, { x: 212, z: 530 }, { x: 330, z: 620 }, { x: 588, z: 540 }, { x: 150, z: 410 }],
    // ---- Quill Point, see Keeper in ai.js
    quill: {
      posts: [{ x: 182, z: 200 }, { x: 154, z: 202 }, { x: 194, z: 176 }, { x: 172, z: 206 }, { x: 190, z: 160 }, { x: 144, z: 184 }, { x: 184, z: 212 }],
      refuge: { x: 152, z: 152 }, dock: { x: 156, z: 212 }, muster: { x: 174, z: 202 },
    },
    // ---- the course of the mission, see mission.js
    firstSeam: { x: 108, z: 532 }, march: { x: 498, z: 134 }, walkOff: { x: 384, z: 84 }, flank: { x: 500, z: 244 }, reserve: { x: 620, z: 160 }, suri: { x: 144, z: 152 }, hunt: { x: 440, z: 316 },
    spires: [{ x: 264, z: 440 }, { x: 304, z: 440 }, { x: 236, z: 440 }, { x: 300, z: 372 }, { x: 248, z: 470 }],
    film: { over: { x: 384, z: 384, dist: 620 }, gate: { x: 456, z: 262 }, glass: { x: 334, z: 400 }, all: { x: 384, z: 384 } },
    table: {
      views: { basin: [384, 384, 1], varn: [540, 226, 1.9], tidewright: [186, 236, 1.9], centre: [330, 396, 2.4] },
      attack: [[164, 528], [214, 482], [272, 446], [336, 396], [396, 340], [440, 306]], climb: [[484, 268], [510, 238], [560, 188]], raid: [[436, 300], [382, 350], [318, 400], [250, 450], [206, 490]], help: [[116, 512], [100, 456], [150, 410], [180, 370], [186, 300], [172, 232]], shelling: [[506, 110], [430, 80], [330, 170], [270, 180], [210, 176]],
    },
    tracks: [['playerBase', 'centre'], ['centre', 'picket'], ['picket', 'varnBase'], ['playerBase', 'relay'], ['centre', 'southFlats'], ['playerBase', 'southFlats'], ['varnBase', 'southFlats']],
    masts: [
      [[8, 300, 'whole'], [96, 250, 'whole'], [220, 262, 'whole'], [310, 330, 'fallen'], [396, 230, 'whole'], [470, 190, 'snapped'], [500, 20, 'whole']],
      [[760, 300, 'whole'], [650, 330, 'fallen'], [570, 334, 'whole'], [496, 424, 'whole'], [400, 586, 'snapped'], [462, 660, 'whole'], [470, 760, 'whole']],
    ],
    hulk: { x: 8, z: -14, turn: 0.5 },
    // ---- the scripted player (tools/bot.mjs)
    bot: {
      rally: { x: 216, z: 484 },
      seams: [[108, 532], [168, 528], [112, 580], [156, 588], [224, 508], [236, 548], [136, 456], [196, 628], [144, 396], [296, 416], [340, 356], [332, 572], [380, 400], [256, 676], [344, 648], [452, 564], [556, 512], [548, 572]],
      giant: { x: 140, z: 536 }, power: { x: 132, z: 564 }, power2: { x: 124, z: 560 }, more: [{ x: 120, z: 552 }, { x: 168, z: 568 }], works: { x: 144, z: 556 }, works2: { x: 160, z: 552 },
      radar: { x: 128, z: 520 }, guns: { x: 180, z: 512 }, flak: { x: 140, z: 540 }, stores: { x: 124, z: 576 },
      beat: [[336, 396], [400, 340], [250, 440], [380, 390]], quill: { x: 182, z: 190 },
      gate: { x: 406, z: 330 }, close: { x: 414, z: 322 }, through: { x: 476, z: 270 }, ramp: { x: 560, z: 186 }, shelf: { x: 596, z: 148 }, aside: { x: 540, z: 236 }, meet: { x: 192, z: 510 },
      holes: [[104, 580], [164, 592], [84, 552], [132, 600]], beyond: [1, -1, 6], eager: 1.3, near: 135,
    },
  },
};
