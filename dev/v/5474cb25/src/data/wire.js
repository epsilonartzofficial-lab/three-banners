// live.json: what the assistant sends into a running development game. The tool that writes it (tools/live.mjs) and the page that
// reads it (ui/toolkit-live.js) both go through here, so what the tool lets out is what the game takes. Development only.
//
//   { "set": { "solmark_tank.speed": 12, "battle.pace": 60 },      lasting values, all that hold. One that is gone is put back
//     "do": [{ "n": 1766400000000, "do": "give", "side": "solmark", "alloy": 500 }] }      once each, n is when it was sent
//
// Everything in it is data. An entry with an unknown name, a wrong type or a wild number is left out, and the others stand.
import { DEFS } from './units.js';
import { FACTIONS, relKey } from './factions.js';
import { CHEATS } from '../sim/cheats.js';
import { parse, addressOf, figure } from './knobs.js';

export const KEEP = 30;                           // deeds a file holds on to: a game that looks in seldom may still want the last ones
export const SETS = 400; const LONG = 200;         // values in a file, letters in a message
export const NOT_BY_HAND = ['marshal', 'relay'], MOST = 40;                      // one to a side, and known to the mission by name; units put down at once
const CHEAT_NAMES = { alloy: 'Infinite alloy', power: 'Infinite power', safe: 'No destruction', build: 'Instant building', reach: 'Build anywhere', map: 'Whole map', tech: 'Everything unlocked', breach: 'Ready breach shot' };

const FARTHEST = 1024;            // no ground is wider. The battle itself knows its own edges, see put() in sim/tuning.js
const side = v => typeof v === 'string' && Object.hasOwn(FACTIONS, v), talks = v => side(v) && v !== 'forsworn', whole = (v, least, most) => Number.isInteger(v) && v >= least && v <= most, on = v => typeof v === 'number' && v >= 0 && v <= FARTHEST;
const machine = v => typeof v === 'string' && Object.hasOwn(DEFS, v), byHand = v => machine(v) && !NOT_BY_HAND.includes(DEFS[v].role), near = ['marshal', 'hierarch', 'view'];
const place = d => (near.includes(d.near) ? { near: d.near } : on(d.x) && on(d.z) ? { x: d.x, z: d.z } : null), short = f => FACTIONS[f].short;
const where = d => (d.near === 'marshal' ? 'beside the Marshal' : d.near === 'hierarch' ? 'beside the Hierarch' : d.near === 'view' ? 'where he is looking' : `at ${Math.round(d.x)}, ${Math.round(d.z)}`), many = d => (d.count > 1 ? `${d.count} times ` : '');
/** What can be asked for: check() gives back only what belongs to it, or null. told() is the plain sentence, for the tool and for the player. */
export const DEEDS = {
  give: { check: d => (side(d.side) && whole(d.alloy ?? 0, 0, 1e5) && whole(d.power ?? 0, 0, 1e6) && (d.alloy || d.power) ? { side: d.side, alloy: d.alloy ?? 0, power: d.power ?? 0 } : null),
    told: d => `${[d.alloy && `${figure(d.alloy)} alloy`, d.power && `${figure(d.power)} power`].filter(Boolean).join(' and ')} for ${short(d.side)}` },
  put: { check: d => { const at = place(d); return byHand(d.def) && side(d.side) && whole(d.count ?? 1, 1, MOST) && at ? { def: d.def, side: d.side, count: d.count ?? 1, ...at } : null; }, told: d => `${many(d)}${DEFS[d.def].name} for ${short(d.side)}, ${where(d)}` },
  remove: { check: d => (byHand(d.def) && side(d.side) ? { def: d.def, side: d.side } : null), told: d => `Every ${DEFS[d.def].name} of ${short(d.side)} is taken away` },
  repair: { check: d => (side(d.side) && (d.def === undefined || machine(d.def)) ? { side: d.side, ...(d.def && { def: d.def }) } : null), told: d => `${d.def ? `Every ${DEFS[d.def].name}` : 'Everything'} of ${short(d.side)} is as good as new` },
  relation: { check: d => (talks(d.a) && talks(d.b) && d.a !== d.b && whole(d.value, -100, 100) ? { a: d.a, b: d.b, value: d.value } : null), told: d => `${relKey(d.a, d.b).split('|').map(short).join(' and ')}: relation ${d.value < 0 ? '−' : '+'}${Math.abs(d.value)}` },
  cheat: { check: d => (CHEATS.includes(d.id) && typeof d.on === 'boolean' ? { id: d.id, on: d.on } : null), told: d => `${CHEAT_NAMES[d.id]} ${d.on ? 'on' : 'off'}` },
  speed: { check: d => ([0.5, 1, 2, 3, 4].includes(d.value) ? { value: d.value } : null), told: d => (d.value === 1 ? 'The clock at normal speed' : `The clock at ${d.value === 0.5 ? 'half' : `${d.value} times`} speed`) },
  look: { check: d => (d.near === 'view' ? null : place(d)), told: d => `The view goes ${d.near ? `to the ${d.near === 'marshal' ? 'Marshal' : 'Hierarch'}` : `to ${Math.round(d.x)}, ${Math.round(d.z)}`}` },
  say: { check: d => (typeof d.text === 'string' && d.text.trim() && d.text.length <= LONG ? { text: d.text.trim() } : null), told: d => d.text },
};

export function checkDeed(d) { const kind = d && typeof d === 'object' && typeof d.do === 'string' && Object.hasOwn(DEEDS, d.do) ? DEEDS[d.do] : null, own = kind?.check(d); return own ? { do: d.do, ...own } : null; }
/** The good part of whatever came in, and how much was left out. Never throws. */
export function readWire(file) {
  const set = new Map(), deeds = []; let bad = 0; if (!file || typeof file !== 'object' || Array.isArray(file)) return { set, deeds, bad: file == null ? 0 : 1 };
  const values = file.set && typeof file.set === 'object' && !Array.isArray(file.set) ? Object.entries(file.set) : []; bad += Math.max(0, values.length - SETS);
  for (const [address, value] of values.slice(0, SETS)) { const k = parse(address), v = k ? k.fit(value) : null; if (v === null) bad++; else set.set(addressOf(k.at, k.key), v); }
  for (const d of Array.isArray(file.do) ? file.do.slice(-KEEP) : []) { const own = checkDeed(d); if (own && Number.isSafeInteger(d.n) && d.n > 0) deeds.push({ n: d.n, ...own }); else bad++; }
  deeds.sort((a, b) => a.n - b.n); return { set, deeds, bad };
}
