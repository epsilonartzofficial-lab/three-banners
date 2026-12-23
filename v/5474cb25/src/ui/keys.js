// The letters that give orders, and who may change them. Everything that shows or reads a letter asks here.
//   keyOf('guard') -> 'G'    actionOf('G') -> 'guard'    setKeys({ guard: 'J' })    rebind(map, id, letter) -> new map
import { on } from '../features.js';
export const ACTIONS = [
  { id: 'attackMove', key: 'A', name: 'Attack-move' }, { id: 'move', key: 'V', name: 'Move, or rally point' }, { id: 'patrol', key: 'P', name: 'Patrol' },
  { id: 'guard', key: 'G', name: 'Guard or help' }, { id: 'repair', key: 'R', get name() { return on('turnBuilding') ? 'Repair, or turn a building' : 'Repair'; } }, { id: 'reclaim', key: 'E', name: 'Reclaim' },
  { id: 'stop', key: 'S', name: 'Stop' }, { id: 'pause', key: 'X', name: 'Pause work' }, { id: 'breach', key: 'O', name: 'Breach shot' },
  { id: 'build', key: 'B', name: 'Build list' }, { id: 'upgrade', key: 'U', name: 'Upgrade' }, { id: 'repeat', key: 'T', name: 'Repeat queue' },
  { id: 'marshal', key: 'C', name: 'Select the Marshal', free: 'Select the Frame' }, { id: 'factory', key: 'F', name: 'Next factory' }, { id: 'ranges', key: 'H', name: 'Range rings' },
  { id: 'relations', key: 'L', name: 'Relations panel', story: true }, { id: 'destruct', key: 'K', name: 'Self-destruct' }, { id: 'map', key: 'M', name: 'Large map' },
  { id: 'capture', key: 'J', name: 'Take over', when: 'capture' },        // when: the switch without which the order does not exist. free: what it is called in a skirmish. story: there is no such thing in one
  { id: 'shell', key: 'N', name: 'Shell a place', when: 'shellPlace' },
];
const FIRST = Object.fromEntries(ACTIONS.map(a => [a.id, a.key]));
let now = { ...FIRST };
export const keyOf = id => now[id] || '';
export const actionOf = letter => { for (const id in now) if (now[id] === letter) return id; return ''; };
export function setKeys(map) { now = allKeys(map); }
const SPARE = [...'VNJIZYQWD', ...Object.values(FIRST)];        // nobody's letters first, those of the build tiles late, another order's old one last
/**
 * Every order with its letter, whatever version wrote the save. What is saved stands. An order the save does not know gets its
 * first letter, or a spare one when the player has that in use. In a broken save the first of two orders on one letter keeps it.
 */
export function allKeys(map) {
  const next = {}, used = new Set(), give = (id, key) => { if (next[id] || used.has(key)) return; next[id] = key; used.add(key); };
  for (const id in FIRST) if (typeof map?.[id] === 'string' && /^[A-Z]$/.test(map[id])) give(id, map[id]);
  for (const id in FIRST) give(id, FIRST[id]);
  for (const id in FIRST) give(id, SPARE.find(k => !used.has(k)));
  return next;
}
/** The letter moves to this order; whoever had it takes the old one, so nothing is ever left without a key. */
export function rebind(map, id, letter) {
  const next = allKeys(map), had = next[id], other = Object.keys(next).find(k => next[k] === letter);
  if (other && other !== id) next[other] = had;
  next[id] = letter; return next;
}
