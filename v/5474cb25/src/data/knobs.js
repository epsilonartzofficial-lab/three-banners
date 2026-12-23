// Every number of a battle that can be changed while it runs, in one list: what it is called, its unit, its limits and where it
// lives. The rules (sim/tuning.js), the panel (ui/hud-toolkit.js) and the tool that sends changes (tools/live.mjs) all read it
// here, so a number that is not in this file cannot be changed by any of them. Development only, nobody loads it in the live game.
//
// A number has an address: `at` is the id of a unit or building, or 'battle' for the general ones, `key` is the number itself.
// People see and send it in the units written here, `per` of them make one of the unit the game counts in.
import { DEFS, ABILITIES } from './units.js';
import { RULES, FLIGHT, STEP } from './rules.js';
import { onWear } from './tier2.js';
import { FACTIONS } from './factions.js';
import { MISSION1 } from './mission1.js';

export const BATTLE = 'battle';
const DEG = 180 / Math.PI, WIDE = 25;
// three peoples share these parts of a machine as long as nobody changes them. Here each gets its own
for (const d of Object.values(DEFS)) for (const part of ['build', 'deathBlast', 'special']) if (d[part]) d[part] = { ...d[part] };

const mobile = d => d.speed > 0, priced = d => d.cost.alloy > 0;
/** Who usually makes it, and with how much build power: the build time is told in his seconds. */
const maker = d => (d.domain === 'structure' ? d.upgradeOnly ? ['as an upgrade', DEFS[`${d.faction}_${d.role.replace('2', '1')}`]] : d.tier > 1 ? ['by one', DEFS[`${d.faction}_engineer2`]] : ['by one', DEFS[`${d.faction}_engineer`]]
  : d.experimental ? ['by one', DEFS[`${d.faction}_engineer2`]] : ['in a', DEFS[`${d.faction}_${d.domain === 'air' ? 'air' : 'land'}fac${d.tier > 1 ? 2 : 1}`]]);
const work = new Map(Object.values(DEFS).map(d => { const [how, by] = maker(d), power = by?.build?.power || 9; return [d.id, { power, note: by ? `${how} ${how === 'as an upgrade' ? '' : by.name}`.trim() : 'with nine build power' }]; }));

// key, name, unit, group, decimals, least, most, who has it, and what else there is to say. Most is never more than ten times the usual value (or `wide` times)
const BODY = [
  ['cost.alloy', 'Alloy price', 'alloy', 'Price', 0, 1, 1e5, priced, { floor: 0.1 }],
  ['cost.power', 'Power price', 'power', 'Price', 0, 0, 1e6, priced],
  ['cost.time', 'Build time', 's', 'Price', 1, 0.1, 5000, priced, { per: d => 1 / work.get(d.id).power, note: d => work.get(d.id).note }],
  ['hp', 'Health', 'points', 'Health', 0, 1, 1e6, () => true, { wide: WIDE, note: d => (d.id === 'forsworn_hierarch' ? 'on the Marshal level' : '') }],
  ['regen', 'Heals by itself', 'points a second', 'Health', 1, 0, 2000, () => true, { room: 100 }],
  ['shield.hp', 'Shield strength', 'points', 'Shield', 0, 1, 1e6, d => d.shield, { wide: WIDE }],
  ['shield.radius', 'Shield size', 'm around it', 'Shield', 1, 3, 80, d => d.shield],
  ['shield.regen', 'Shield grows back', 'points a second', 'Shield', 0, 0, 5000, d => d.shield],
  ['shield.recharge', 'Broken shield returns after', 's', 'Shield', 0, 1, 600, d => d.shield],
  ['speed', 'Speed', 'm a second', 'Movement', 1, 0.5, 60, mobile],
  ['accel', 'Picks up speed', 'm a second, every second', 'Movement', 1, 0.5, 200, mobile],
  ['turnRate', 'Turning', 'degrees a second', 'Movement', 0, 5, 1080, mobile, { per: DEG }],
  ['altitude', 'Flying height', 'm', 'Movement', 0, 8, 60, d => d.domain === 'air'],
  ['vision', 'Sight', 'm', 'Sight', 0, 5, 200, () => true],
  ['radar', 'Radar', 'm', 'Sight', 0, 0, 400, d => d.radar > 0],
  ['build.power', 'Build power', 'work a second', 'Work', 1, 0.5, 500, d => d.build],
  ['build.range', 'Build reach', 'm', 'Work', 0, 3, 200, d => d.build?.range > 0],
  ['reclaim', 'Takes wrecks apart', 'alloy a second', 'Work', 0, 1, 1000, d => d.reclaim > 0],
  ['econ.alloy', 'Alloy it brings', 'a second', 'Work', 1, 0, 1000, d => d.econ.alloy > 0],
  ['econ.power', 'Power it brings', 'a second', 'Work', 0, 0, 1e4, d => d.econ.power > 0],
  ['upkeep', 'Power it needs', 'a second', 'Work', 0, 0, 1e4, d => d.upkeep > 0],
  ['econ.storeAlloy', 'Room for alloy', 'alloy', 'Work', 0, 0, 1e6, d => d.econ.storeAlloy > 0],
  ['econ.storePower', 'Room for power', 'power', 'Work', 0, 0, 1e6, d => d.econ.storePower > 0],
  ['special.range', 'Jump reach', 'm', 'Jump', 0, 5, 200, d => d.special?.type === 'blink'],
  ['special.cooldown', 'Next jump after', 's', 'Jump', 1, 0.5, 120, d => d.special?.type === 'blink'],
  ['special.every', 'A new soldier every', 's', 'Soldiers', 0, 2, 600, d => d.special?.type === 'spawner'],
  ['special.max', 'Soldiers at a time', 'at most', 'Soldiers', 0, 0, 40, d => d.special?.type === 'spawner'],
  ['deathBlast.damage', 'Damage', 'points', 'Blast when it dies', 0, 0, 1e5, d => d.deathBlast],
  ['deathBlast.radius', 'Size', 'm around it', 'Blast when it dies', 0, 1, 120, d => d.deathBlast],
];
const flies = w => w.speed > 0, bursts = w => !w.dps && !['bomb', 'stomp'].includes(w.kind);
const GUN = [
  ['damage', 'Damage', w => (w.dps ? 'points a second' : 'points a hit'), 1, 0, 1e5, () => true, { wide: WIDE }],
  ['reload', 'Reload', 's', 2, 0.1, 120, w => !w.dps],
  ['salvo', 'Shots in a row', 'shots', 0, 1, 24, bursts, { room: 12 }],
  ['salvoGap', 'Between two of them', 's', 2, 0.03, 5, w => bursts(w) && w.salvo > 1],
  ['range', 'Range', 'm', 0, 3, 300, w => w.kind !== 'bomb'],
  ['minRange', 'Cannot hit closer than', 'm', 0, 0, 150, w => w.minRange > 0],
  ['speed', 'Shot speed', 'm a second', 0, 10, 400, flies],
  ['spread', 'Scatter', 'm at 100 m', 1, 0, 60, flies, { per: 100, room: 20 }],
  ['splash', 'Blast size', 'm around the hit', 1, 0, 60, () => true, { room: 12 }],
  ['turretRate', 'Gun turning', 'degrees a second', 0, 5, 1080, w => w.turret, { per: DEG }],
];
const GUN_NAMES = { mg: 'Machine gun', shell: 'Gun', heavyshell: 'Heavy gun', arty: 'Mortar', missile: 'Rockets', flak: 'Flak gun', aamissile: 'Missiles', bomb: 'Bomb', beam: 'Beam', cannon: 'Cannon', lance: 'Lance', needle: 'Needles', stomp: 'Step' };
const SIDES = { port: 'Left gun', starboard: 'Right gun', long: 'Long gun', twin: 'Twin guns' };

const column = sim => sim.setup.players.findIndex(p => p.ai === 'column'), mind = sim => { const i = column(sim); return sim.controllers.find(c => c.index === i && c.level) || null; }, usually = MISSION1.difficulty.marshal;
/** The mission shares its calendar with every other battle until somebody moves a date in it. */
const calendar = sim => { const m = sim.mission; if (m.arrival === sim.setup.arrival) m.arrival = { ...m.arrival }; return m.arrival; };
// the same, and at the end how to read and write it. Those with `sim` belong to one battle and to its difficulty, and those with
// `story` mean something in the mission only: a skirmish does not show them
const GENERAL = [
  ['wreck', 'What a wreck is worth', '% of its alloy price', 'Rules', 0, 0, 300, { of: RULES, per: 100 }],
  ['repair', 'Price of repairs', '% of a new one', 'Rules', 0, 0, 300, { of: RULES, per: 100 }],
  ['build', 'Speed of all building', 'times the usual', 'Rules', 2, 0.1, 10, { of: RULES }],
  ['rot', 'An unfinished building rots after', 's', 'Rules', 0, 5, 3600, { of: RULES }],
  ['veteran', 'Health gained with every rank', '%', 'Rules', 0, 0, 100, { of: RULES, per: 100 }],
  ['hurt', 'Damage that costs a point of friendship', 'points', 'Rules', 0, 1, 1000, { of: RULES, story: true }],
  ['gift', 'Alloy that buys a point of friendship', 'alloy', 'Rules', 0, 1, 1000, { of: RULES, story: true }],
  ['income', 'His alloy income', 'times what his drills give', 'Harrow and the Third Column', 2, 0, 10, { story: true, usual: usually.income, sim: [s => s.players[column(s)]?.incomeMul, (s, v) => { s.players[column(s)].incomeMul = v; }] }],
  ['wave', 'Size of his attacks', 'times the Marshal level', 'Harrow and the Third Column', 2, 0.1, 6, { story: true, usual: usually.wave, sim: [s => mind(s)?.level.wave, (s, v) => { mind(s).level.wave = v; }] }],
  ['pace', 'Time between his attacks', 's', 'Harrow and the Third Column', 0, 10, 3600, { story: true, usual: usually.pace, sim: [s => mind(s)?.level.pace, (s, v) => {
    // the attack he is waiting for moves with it, but never the first one, which has a date of its own
    const c = mind(s), left = c.nextAttack - s.time; if (c.attacks.length && left > 0) c.nextAttack = s.time + left * v / c.level.pace; c.level.pace = v;
  }] }],
  ['arrival', 'The Hierarch comes at the latest after', 'min', 'The Forsworn', 1, 0.5, 120, { per: 1 / 60, story: true, usual: MISSION1.arrival.latest, sim: [s => s.mission?.arrival?.latest, (s, v) => { calendar(s).latest = v; }] }],
  ['spires', 'A new Votive Spire every', 's', 'The Forsworn', 0, 10, 3600, { story: true, usual: MISSION1.arrival.spireEvery, sim: [s => s.mission?.arrival?.spireEvery, (s, v) => { calendar(s).spireEvery = v; }] }],
  ['fly.shell', 'Flight of tank shells', 's to the end of the range', 'Shots you can dodge', 2, 0.1, 3, { of: FLIGHT.shell, as: 'time' }],
  ['fly.heavyshell', 'Flight of heavy shells', 's to the end of the range', 'Shots you can dodge', 2, 0.1, 3, { of: FLIGHT.heavyshell, as: 'time' }],
  ['fly.cannon', 'Flight of Marshal shells', 's to the end of the range', 'Shots you can dodge', 2, 0.1, 3, { of: FLIGHT.cannon, as: 'time' }],
  ['fly.mg', 'Flight of machine gun rounds', 's to the end of the range', 'Shots you can dodge', 2, 0.05, 3, { of: FLIGHT.mg, as: 'time' }],
  ['step.reach', 'A click this near moves a group as it stands', 'm, 0 is never', 'Shots you can dodge', 0, 0, 120, { of: STEP, as: 'reach' }],
  ['step.push', 'How briskly a short move starts', 'times the usual', 'Shots you can dodge', 2, 0.5, 4, { of: STEP, as: 'push' }],
  ['step.back', 'How far a machine backs up in peace', 'm, then it turns round', 'Shots you can dodge', 0, 0, 1000, { of: STEP, as: 'back' }],
  ['step.room', 'Room between two machines in the ranks', 'm', 'Shots you can dodge', 1, 0, 20, { of: STEP, as: 'room' }],
  ['breach.damage', 'Damage', 'points', 'Breach shot', 0, 0, 1e5, { of: ABILITIES.breach, as: 'damage' }],
  ['breach.splash', 'Blast size', 'm around the hit', 'Breach shot', 1, 0, 60, { of: ABILITIES.breach, as: 'splash' }],
  ['breach.range', 'Range', 'm', 'Breach shot', 0, 5, 300, { of: ABILITIES.breach, as: 'range' }],
  ['breach.power', 'Power it takes', 'power', 'Breach shot', 0, 0, 1e5, { of: ABILITIES.breach, as: 'power' }],
  ['breach.cooldown', 'Next shot after', 's', 'Breach shot', 0, 0, 600, { of: ABILITIES.breach, as: 'cooldown' }],
];

// ------------------------------------------------------------------ the list itself
const tidy = (v, digits) => Number(v.toFixed(digits));
const reach = (o, path) => path.reduce((v, k) => v?.[k], o);
/** fit: the number as it would be used, or null when it is no number or outside the limits. */
function knob(k) { k.usual = tidy(k.raw * k.per, k.digits); k.fit = v => { if (typeof v !== 'number' || !Number.isFinite(v)) return null; v = tidy(v, k.digits); return v >= k.min && v <= k.max ? v : null; }; return k; }
/** From what people see to what the game counts in. The usual value goes back to exactly what it was. */
export const inside = (k, v) => (v === k.usual ? k.raw : v / k.per);

const shelf = new Map();
function shelve(d) {
  const list = new Map(), add = (key, name, unit, group, digits, least, most, { per = 1, note = '', wide = 10, floor = 0, room = 0 } = {}, gun = '') => {
    const path = key.split('.'), raw = reach(d, path); per = typeof per === 'function' ? per(d) : per; const usual = tidy(raw * per, digits), step = 10 ** -digits;
    list.set(key, knob({ at: d.id, key, path, name, unit, group, gun, digits, per, raw, note: typeof note === 'function' ? note(d) : note, min: Math.min(usual, Math.max(least, floor ? Math.ceil(usual * floor) : least)), max: Math.max(usual, Math.min(most, Math.max(tidy(usual * wide, digits), room, step * 10))) }));
  };
  for (const [key, name, unit, group, digits, least, most, has, more] of BODY) if (has(d)) add(key, name, unit, group, digits, least, most, more);
  d.weapons.forEach((w, i) => {
    const gun = SIDES[w.id] || GUN_NAMES[w.kind] || 'Gun';
    for (const [key, name, unit, digits, least, most, has, more] of GUN) if (has(w)) add(`weapons.${i}.${key}`, name, typeof unit === 'function' ? unit(w) : unit, gun, digits, least, most, more, gun);
  });
  return list;
}
/** Tier 2 as a step has other usual numbers, see sim/tier2.js. */
export const reshelve = ids => { for (const id of ids) shelf.set(id, shelve(DEFS[id])); };
reshelve(Object.keys(DEFS)); onWear.push(reshelve);
shelf.set(BATTLE, new Map(GENERAL.map(([key, name, unit, group, digits, min, max, { of = null, as = key, per = 1, usual, sim = null, story = false }]) => [key, knob({ at: BATTLE, key, name, unit, group, gun: '', digits, per, min, max, note: '', raw: of ? of[as] : usual, of, as, sim, story })])));

/** Every number of one unit or building, or the general ones ('battle'). Empty for an id nobody knows. */
export const knobsOf = at => [...(shelf.get(at)?.values() || [])];
export const knobAt = (at, key) => (typeof at === 'string' && typeof key === 'string' && shelf.get(at)?.get(key)) || null;
/** 'solmark_tank.speed' and back. */
export const addressOf = (at, key) => `${at}.${key}`;
export function parse(address) { const i = String(address).indexOf('.'); return i < 0 ? null : knobAt(address.slice(0, i), address.slice(i + 1)); }
/** The same number on every side that has such a machine: Furrow, Anvil and Lugger. */
export function kin(k) {
  if (k.at === BATTLE) return [k];
  const { role } = DEFS[k.at]; return Object.values(DEFS).filter(d => d.role === role).map(d => knobAt(d.id, k.key)).filter(Boolean);
}
/** The other sides follow by the same share, so what sets the peoples apart stays: 9.6 to 12 is a quarter more for everybody. */
export function follow(k, value) {
  const by = k.usual ? value / k.usual : 0;
  return kin(k).map(q => ({ k: q, value: q === k ? value : k.usual && q.usual ? Math.min(q.max, Math.max(q.min, tidy(q.usual * by, q.digits))) : q.fit(value) ?? q.usual }));
}
/** One press on + or −: a round step that suits the size of the number. */
export function stepOf(k, v) { const least = 10 ** -k.digits, size = Math.max(Math.abs(v), least); return Math.max(least, 10 ** (Math.floor(Math.log10(size) + 1e-9) - 1)); }

// ------------------------------------------------------------------ in words
export const figure = (v, digits = 2) => { const [a, b] = String(tidy(v, digits)).split('.'); return a.replace(/\B(?=(\d{3})+$)/g, ',') + (b ? `.${b}` : ''); };
const small = s => s[0].toLowerCase() + s.slice(1);
/** 'Furrow gun damage', 'Price of repairs', 'Breach shot damage'. */
export function nameOf(k) {
  if (k.at === BATTLE) return k.group === 'Breach shot' ? `Breach shot ${small(k.name)}` : k.name === 'His alloy income' ? 'Harrow\'s alloy income' : k.name.replace('his attacks', 'Harrow\'s attacks');
  return `${DEFS[k.at].name} ${k.gun ? `${small(k.gun)} ` : k.group.startsWith('Blast') ? 'last blast ' : ''}${small(k.name)}`;
}
export const inWords = (k, from, to) => `${nameOf(k)} ${figure(from)} to ${figure(to)}${/^%/.test(k.unit) ? '%' : k.unit === 's' || k.unit === 'min' ? ` ${k.unit}` : ''}`;

// ------------------------------------------------------------------ found by what people call it
const plain = s => String(s).toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const ROLE_WORDS = { tank: 'tank', arty: 'artillery', aa: 'anti air', engineer: 'engineer', marshal: 'marshal' };
/** Units and buildings by name ('Furrow'), by id, by what they are ('tank', every side), or 'Varn tank'. */
export function findDefs(text) {
  const t = plain(text); if (!t) return [];
  const all = Object.values(DEFS), named = all.filter(d => plain(d.name) === t || plain(d.id) === t); if (named.length) return named;
  const side = Object.keys(FACTIONS).find(f => t.startsWith(`${f} `)), rest = side ? t.slice(side.length + 1) : t, one = rest.replace(/s$/, '');
  return all.filter(d => (!side || d.faction === side) && [plain(d.role), plain(d.name), ROLE_WORDS[d.role]].some(n => n && (n === rest || n === one)));
}
/** What may be meant by 'speed', 'damage', 'heavy gun damage' or 'cost.alloy': one number, or several when the words are too few to tell.
 *  With no gun named it is the first one, and never the blast when the machine dies. */
export function findKnobs(at, text) {
  const t = plain(text), list = knobsOf(at), full = k => plain(`${k.gun || (k.at === BATTLE || k.group.startsWith('Blast') ? k.group : '')} ${k.name}`), told = at === BATTLE ? t : plain(`${DEFS[at]?.name} ${t}`); if (!t) return [];
  const one = list.find(k => k.key === text) || list.find(k => full(k) === t || plain(k.key) === t || plain(nameOf(k)) === told) || list.find(k => k.gun && plain(k.name) === t) || list.find(k => plain(k.name) === t);
  return one ? [one] : list.filter(k => full(k).includes(t));
}
/** The same when it has to be exactly one. */
export function findKnob(at, text) { const l = findKnobs(at, text); return l.length === 1 ? l[0] : null; }
