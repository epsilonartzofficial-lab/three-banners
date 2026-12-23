// Spots worth having: a lookout that shows whoever holds it a wide piece of the ground, and a yard that mends his machines.
// They belong to the ground (`spots` in its plan: { kind, x, z, r, owner, see?, mend? }). Nobody builds or breaks them: whoever stands
// there for a few seconds with no enemy about has it, also after he has walked away, until somebody else does the same.
//   sim.spots[i] = { owner, by, hold }     who has it (-1 nobody), who is taking it, and for how many seconds he has stood there
import { isAir } from './util.js';

const EVERY = 5;                 // ticks between two looks
export const TAKE = 6;           // seconds
const GUNS = 12;                 // an enemy gun this far outside the ring still keeps it from being taken
const MOST = 50;                 // health a second that a yard gives to the biggest machines

/** free: nobody holds anything yet, whatever the plan of the ground says about the story. */
export const spotsOf = (map, free = false) => map.spots.map(s => ({ owner: free ? -1 : s.owner ?? -1, by: -1, hold: 0 }));

export function updateSpots(sim) {
  if (!sim.spots.length || sim.tickNo % EVERY) return;
  const dt = EVERY * 0.1, { diplomacy: dip } = sim;
  sim.spots.forEach((s, i) => {
    const at = sim.map.spots[i], men = sim.query(at.x, at.z, at.r, u => !u.dead && u.built >= 1 && u.def.speed > 0 && !isAir(u));
    if (at.mend && s.owner >= 0) for (const u of men) if (u.hp < u.maxHp && (u.owner === s.owner || dip.friendly(s.owner, u.owner))) u.hp = Math.min(u.maxHp, u.hp + Math.min(u.maxHp * at.mend, MOST) * dt);
    // his own men, or his friends, keep it for him
    const here = [...new Set(men.map(u => u.owner))].sort((a, b) => a - b), kept = here.some(p => p === s.owner || (s.owner >= 0 && dip.friendly(s.owner, p)));
    const by = here.length && !kept && here.every(p => !dip.hostile(here[0], p)) ? here[0] : -1;
    if (by < 0 || sim.query(at.x, at.z, at.r + GUNS, u => !u.dead && u.built >= 1 && u.def.weapons.length > 0 && !isAir(u) && dip.hostile(by, u.owner)).length) { s.by = -1; s.hold = 0; return; }
    if (s.by !== by) { s.by = by; s.hold = 0; }
    s.hold += dt;
    if (s.hold < TAKE) return;
    const was = s.owner;
    s.owner = by; s.by = -1; s.hold = 0;
    sim.emit({ t: 'spot', i, kind: at.kind, owner: by, was, x: at.x, z: at.z });
  });
}
