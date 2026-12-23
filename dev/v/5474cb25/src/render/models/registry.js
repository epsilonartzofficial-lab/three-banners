// Def id -> builder. Pure data in, pure data out; index.js wraps the result for three.js.
import { DEFS } from '../../data/units.js';
import { Kit } from './kit.js';
import { STYLE } from './style.js';
import { LAND } from './land.js';
import { WALKERS } from './walkers.js';
import { AIR } from './air.js';
import { ECONOMY } from './economy.js';
import { WORKS } from './works.js';
import { DEFENCE } from './defence.js';
import { FORSWORN } from './forsworn.js';

const TABLES = [LAND, WALKERS, AIR, ECONOMY, WORKS, DEFENCE, FORSWORN];
function builderFor(def) {
  for (const t of TABLES) if (t[def.role]) return typeof t[def.role] === 'function' ? t[def.role] : t[def.role][def.faction];
  return null;
}
// Something plain to draw if a def is added without a model: a crate on a pallet in the owner's colour.
function crate(k, def) {
  const S = STYLE[def?.faction] || STYLE.solmark, r = def?.radius || 2, h = def?.height || 2, p = k.part('crate');
  p.box(S.hull, 0, 0, 0, r * 1.5, h * 0.7, r * 1.5, { c: r * 0.2 });
  p.box(S.team, 0, h * 0.7, 0, r * 1.2, h * 0.3, r * 1.2, { c: r * 0.2 });
  (def?.weapons || []).forEach((_, i) => k.muzzle(i, p, 0, h * 0.8, r));
}

// The battle line stands as close as its radius allows, so these hulls are built a little smaller than drawn: a parked group touches, it does not merge.
const FIT = { tank: 0.88, heavy: 0.88 };
function shrink(raw, k) {
  const by = v => v.map(q => q * k);
  for (const p of raw.parts) {
    p.position = by(p.position); p.pivot = by(p.pivot);
    if (p.anim) for (const key of ['dist', 'lift', 'amp']) if (p.anim[key]) p.anim = { ...p.anim, [key]: p.anim[key] * k };
  }
  for (const m of Object.values(raw.muzzles).flat()) { m.x *= k; m.y *= k; m.z *= k; }
  raw.bounds.min = by(raw.bounds.min); raw.bounds.max = by(raw.bounds.max);
}

export function hasModel(defId) { return !!(DEFS[defId] && builderFor(DEFS[defId])); }
export function buildRaw(defId) {
  const def = DEFS[defId], build = def && builderFor(def);
  let k = new Kit(def);
  try { (build || crate)(k, def); } catch (e) {
    console.error(`model ${defId} failed, using a crate:`, e);
    k = new Kit(def); crate(k, def);
  }
  // every weapon must have somewhere to fire from
  (def?.weapons || []).forEach((_, i) => { if (!k.muzzles[i]) k.muzzle(i, k.parts[0], 0, def.height * 0.8, def.radius * 0.6); });
  const raw = k.finish({ air: def?.domain === 'air' }), fit = FIT[def?.role] || 1;
  if (fit !== 1) shrink(raw, fit);
  // made once and kept, at the usual size: a battle where it is bigger (data/tier2.js) scales it when it draws it
  const look = def?.look || 1;
  return { ...raw, tool: k.tool || null, height: (def?.height || 2) / look * fit, radius: (def?.radius || 2) / look };
}
