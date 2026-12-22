// What a shelled place looks like before and while it is shelled: how wide the shells fall there, and who stands in it that
// should not. Asked by the ground marks (render/overlays.js) and by the hand that aims (input.js). Reads, never changes.
import { FACTIONS } from '../data/factions.js';
import { cellOf } from '../sim/map.js';
import { WILD } from '../sim/combat.js';
import { canShell, groundGun } from '../sim/orders.js';
import { edgeDist, isAir } from '../sim/util.js';

/** Does nobody of ours see this spot? Then the shells scatter. */
export const isBlind = (sim, me, x, z) => sim.intel.vis[me][cellOf(x, z)] !== 2;

/** How far from the middle a shell of these guns can still hurt: the widest miss, and the splash on top. Who is on the way is counted from where he will stand. */
export function fallOf(sim, me, guns, x, z) {
  const wild = isBlind(sim, me, x, z) ? WILD : 1; let r = 0;
  for (const u of guns) {
    const w = canShell(u) && groundGun(u.def); if (!w) continue;
    const d = Math.hypot(u.x - x, u.z - z), reach = d <= w.range && d >= w.minRange ? d : w.range * 0.9;
    r = Math.max(r, w.splash + w.spread * reach * wild);
  }
  return r;
}

/** Shells spare our own people and our friends, but not those we are at peace with. The name of such a people inside the circle, or ''. A mark on the radar has no name. */
export function bystander(sim, me, x, z, r) {
  const { friend, war } = sim.diplomacy; let who = '';
  sim.spatial.near(x, z, r, v => { if (!who && !friend[me][v.owner] && !war[me][v.owner] && !isAir(v) && edgeDist(x, z, v) <= r && sim.visibility(me, v) > 1) who = FACTIONS[sim.players[v.owner].faction].short; });
  return who;
}
