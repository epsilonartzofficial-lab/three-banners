// Puts the numbers of data/tier2.js on for a battle that was made with createGame({ tier2: true }), and the usual ones for any
// other. Everybody reads a machine's numbers in DEFS, rules and interface alike, so they are written there: the machine stays the
// same object, its parts (guns, shield, tools) are new ones every time. Sim calls wear() when it is born, and again before a tick
// when another battle in this process has changed the clothes meanwhile, so no battle ever sees the numbers of another.
import { DEFS } from '../data/units.js';
import { FACTIONS } from '../data/factions.js';
import { STEP, onWear } from '../data/tier2.js';
import { reappraise } from './combat.js';

const round = x => Math.round(x * 10) / 10;
const chevron = d => d.tier === 2 && d.faction !== 'forsworn' && !d.tags.includes('objective');
/** The parts of a machine that differ, as they stand in DEFS. */
function better(d, s) {
  const m = FACTIONS[d.faction].mods, out = { ...(s.desc && { desc: s.desc }), ...(s.look && { look: s.look, radius: round(d.radius * s.look), height: round(d.height * s.look) }) };
  if (chevron(d)) out.icon = { ...d.icon, chevron: true };
  if (s.hp) out.hp = Math.round(s.hp * m.hp);
  for (const key of ['vision', 'reclaim', 'speed']) if (s[key]) out[key] = key === 'speed' ? s.speed * m.speed : s[key];
  if (s.power) out.econ = { ...d.econ, power: Math.round(s.power * m.power) };
  if (s.build) out.build = { ...d.build, ...s.build };
  if (s.shield) out.shield = { ...s.shield, hp: Math.round(s.shield.hp * m.shield) };
  if (s.gun) out.weapons = d.weapons.map((w, i) => (i ? w : { ...w, ...s.gun, damage: round((s.gun.damage ?? w.damage) * (s.gun.damage ? m.damage : 1)), range: round((s.gun.range ?? w.range) * (s.gun.range ? m.range : 1)) }));
  return out;
}
// both sets, worked out before anybody can have touched them
const SETS = Object.values(DEFS).filter(d => STEP[d.role] || chevron(d)).map(d => {
  const on = better(d, STEP[d.role] || {}), off = Object.fromEntries(Object.keys(on).map(k => [k, d[k]]));
  return { d, on: structuredClone(on), off: structuredClone(off) };
});

let worn = false;                                // about DEFS, not about a battle: every battle says in sim.tier2 what it wants, see dress()
/** The ids whose numbers differ, for whoever keeps a list of what is usual. */
export const CHANGED = SETS.map(q => q.d.id);
export function wear(on) {
  if (on === worn) return;                       // they are on already, perhaps with changes of the toolkit, which cleans up after itself
  for (const q of SETS) { for (const [key, v] of Object.entries(structuredClone(on ? q.on : q.off))) if (v === undefined) delete q.d[key]; else q.d[key] = v; reappraise(q.d); }
  worn = on; for (const tell of onWear) tell(CHANGED);
}
/** Before anything of a battle happens: are its numbers on? Costs one comparison. */
export const dress = sim => { if (sim.tier2 !== worn) wear(sim.tier2); };
