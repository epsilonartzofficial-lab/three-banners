// What a machine is good for, read from its numbers and tags and never from its name or its banner. A new unit finds its trade by
// itself, and a banner that has none of a trade simply goes without. Everything here is plain numbers.
import { clamp, hasTag } from './util.js';

/** Alloy and power in one number. Power is cheap to come by, but not free. The Frame costs nothing and is worth what it can do. */
export const price = def => (def.cost.alloy ? def.cost.alloy + def.cost.power * 0.06 : def.hp / 8);

const perSecond = w => (w.dps ? w.damage : w.damage * w.salvo / Math.max(0.1, w.reload));
const lobs = w => w.arc === 'high';

/**
 * trade  what he uses it for:
 *   structures  drill power silo cells works radar gun flakgun longgun dome      mobile  frame builder scout eye giant
 *   on land     line runner lobber flak cover       in the air  hunter bomber gunship        ship: any other element, he does not use those yet
 * down, up    damage a second against the ground and against aircraft, shells that fall on crowds counted for more
 * hp          with its shield           reach, high   range against the ground and against aircraft        lob  its main gun throws in an arc
 */
export function read(def) {
  let down = 0, up = 0, reach = 0, high = 0, near = 0;
  for (const w of def.weapons) {
    const hit = perSecond(w) * (1 + Math.min(1, (w.splash || 0) / 9));
    if (w.targets !== 'air') { if (w.kind !== 'stomp') { down += hit; if (w.range > reach) { reach = w.range; near = w.minRange || 0; } } }
    if (w.targets !== 'land') { up += hit; high = Math.max(high, w.range); }
  }
  const gun = def.weapons.find(w => w.targets !== 'air'), hp = def.hp + (def.shield && def.weapons.length ? def.shield.hp : 0) + def.regen * 25;
  return {
    trade: tradeOf(def), down, up, hp, reach, high, near, lob: !!gun && lobs(gun), splash: gun?.splash || 0, bomb: gun?.kind === 'bomb',
    air: def.domain === 'air', firm: def.domain === 'structure', speed: def.speed, wide: def.radius, price: price(def), alloy: def.cost.alloy, tier: def.tier,
    might: Math.sqrt(hp * down), sting: Math.sqrt(hp * up), dome: def.shield ? def.shield.hp : 0,
  };
}

function tradeOf(def) {
  const guns = def.weapons, down = guns.find(w => w.targets !== 'air' && w.kind !== 'stomp'), tag = t => hasTag(def, t);
  if (def.domain === 'structure') {
    if (tag('objective')) return 'other';
    if (def.factory) return 'works';
    if (def.onSeam) return 'drill';
    if (guns.length) return !down ? 'flakgun' : down.minRange > 0 || lobs(down) ? 'longgun' : 'gun';
    if (def.shield) return 'dome';
    if (def.econ.power > 0) return 'power';
    if (def.econ.storeAlloy > 0) return 'silo';
    if (def.econ.storePower > 0) return 'cells';
    return def.radar > 0 ? 'radar' : 'other';
  }
  if (tag('command')) return 'frame';
  if (def.experimental) return 'giant';
  if (def.build) return 'builder';
  if (def.domain === 'air') return tag('scout') || !guns.length ? 'eye' : !down ? 'hunter' : tag('bomber') || down.kind === 'bomb' ? 'bomber' : 'gunship';
  if (def.domain !== 'land') return 'ship';
  if (tag('scout')) return 'scout';
  if (!guns.length) return def.shield ? 'cover' : 'other';
  if (!down) return 'flak';
  if (lobs(down) || down.minRange > 0) return 'lobber';
  return def.speed > 10.5 && def.cost.alloy < 65 ? 'runner' : 'line';
}

/**
 * How hard a hits b, as a share of what its bare numbers say: 0 when it cannot reach it at all. Reach counts, and so does whether b can
 * answer; a shell in the air is slow for somebody who drives away, and a building stands where it stands.
 */
export function edge(a, b) {
  const hit = b.air ? a.up : a.down; if (!hit) return 0;
  const far = b.air ? a.high : a.reach, back = a.air ? b.up : b.down, theirs = a.air ? b.high : b.reach;
  let k = 1;
  if (!back) k *= a.air || !b.hp ? 1.9 : 1.35;                          // it cannot shoot back
  else if (b.firm) k *= far > theirs + 3 && !a.air ? 1.7 : 0.9;           // shelled from where it cannot reach, or stormed
  else k *= clamp(Math.sqrt((far + 14) / (theirs + 14)), 0.7, 1.45);
  if (a.lob && !a.air && !b.firm) k *= 1 / (1 + b.speed / 22);
  if (a.lob && !a.air && !b.air && !b.firm && a.near) k *= 0.9;            // somebody has to stand before it
  if (a.bomb) k *= b.firm ? 1.25 : clamp(b.wide / 4.5, 0.3, 1.1) / (1 + b.speed / 40);
  return k;
}

/** Might of one a when he meets b. Equal machines give their plain might, so whole crowds can be added up and compared. */
export const against = (a, b) => Math.sqrt(a.hp * (b.air ? a.up : a.down)) * edge(a, b);

/** The share of `list` (entries { b: book, n: weight }) that a deals with, for what it costs. Bigger is better. */
export function worthOf(a, list) {
  let sum = 0, all = 0;
  for (const { b, n } of list) { sum += against(a, b) * n; all += n; }
  return all > 0 ? sum / all / a.price : 0;
}
