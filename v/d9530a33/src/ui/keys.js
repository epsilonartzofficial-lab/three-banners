// The letters that give orders, and who may change them. Everything that shows or reads a letter asks here.
//   keyOf('guard') -> 'G'    actionOf('G') -> 'guard'    setKeys({ guard: 'J' })    rebind(map, id, letter) -> new map
export const ACTIONS = [
  { id: 'attackMove', key: 'A', name: 'Attack-move' }, { id: 'move', key: 'M', name: 'Move, or rally point' }, { id: 'patrol', key: 'P', name: 'Patrol' },
  { id: 'guard', key: 'G', name: 'Guard or help' }, { id: 'repair', key: 'R', name: 'Repair' }, { id: 'reclaim', key: 'E', name: 'Reclaim' },
  { id: 'stop', key: 'S', name: 'Stop' }, { id: 'pause', key: 'X', name: 'Pause work' }, { id: 'breach', key: 'O', name: 'Breach shot' },
  { id: 'build', key: 'B', name: 'Build list' }, { id: 'upgrade', key: 'U', name: 'Upgrade' }, { id: 'repeat', key: 'T', name: 'Repeat queue' },
  { id: 'marshal', key: 'C', name: 'Select the Marshal' }, { id: 'factory', key: 'F', name: 'Next factory' }, { id: 'ranges', key: 'H', name: 'Range rings' },
  { id: 'relations', key: 'L', name: 'Relations panel' }, { id: 'destruct', key: 'K', name: 'Self-destruct' },
];
const FIRST = Object.fromEntries(ACTIONS.map(a => [a.id, a.key]));
let now = { ...FIRST };
export const keyOf = id => now[id] || '';
export const actionOf = letter => { for (const id in now) if (now[id] === letter) return id; return ''; };
export function setKeys(map) {
  const next = { ...FIRST }, used = new Set();
  for (const id in FIRST) if (/^[A-Z]$/.test(map?.[id] || '')) next[id] = map[id];
  for (const id in next) { if (used.has(next[id])) { now = { ...FIRST }; return; } used.add(next[id]); }        // two orders on one letter: a broken save, start over
  now = next;
}
/** Every order with its letter, for whoever draws the list. */
export const allKeys = map => ({ ...FIRST, ...map });
/** The letter moves to this order; whoever had it takes the old one, so nothing is ever left without a key. */
export function rebind(map, id, letter) {
  const next = allKeys(map), had = next[id], other = Object.keys(next).find(k => next[k] === letter);
  if (other && other !== id) next[other] = had;
  next[id] = letter; return next;
}
