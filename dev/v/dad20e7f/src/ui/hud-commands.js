// What the player's hands can say to the simulation. Used by the mouse, the keyboard, the minimap and the HUD buttons,
// so that a right click means the same thing wherever it lands. Nothing here draws or touches the page.
import { DEFS, buildList, isBuilder, isStructure } from '../data/units.js';
import { say } from './device.js';

/** Selected units that belong to the player and still exist. */
export function ownSelected(game) {
  const out = [];
  for (const id of game.ui.selection) { const u = game.sim.unit(id); if (u && !u.dead && u.owner === game.me) out.push(u); }
  return out;
}
export const ids = units => units.map(u => u.id);
export const isMobile = u => !isStructure(u.def);
export const canBuild = u => isBuilder(u.def) && u.built >= 1;
export const isFactory = u => !!u.def.factory && u.built >= 1;
export const isMarshal = u => u.def.role === 'marshal';
/** Can any gun on this unit be turned on that target? Flak cannot hit tanks, tanks cannot hit bombers. */
export const canHit = (u, t) => u.def.weapons.some(w => w.targets === 'both' || (w.targets === 'air') === (t.def.domain === 'air'));
/** Ground a type covers when it is built, in world units. Walking giants are assembled on a pad of their own size. */
export const padSize = d => (d.footprint || Math.max(2, Math.ceil(d.radius * 2 / 4 / 2) * 2)) * 4;
export const isIdleEngineer = u => canBuild(u) && !isMarshal(u) && u.state === 'idle' && !u.orders.length;

/** What a group can do between them. Drives which order buttons exist. */
export function capabilities(units) {
  const c = { count: units.length, mobile: 0, armed: 0, builders: 0, reclaimers: 0, factories: 0, structures: 0, upgradable: 0, upgrading: 0, workers: 0, breach: null, buildPower: 0 };
  for (const u of units) {
    const d = u.def, up = u.built >= 1;
    if (isStructure(d)) c.structures++; else c.mobile++;
    if (d.weapons.length && up) c.armed++;
    if (canBuild(u)) { c.builders++; c.buildPower += d.build.power; }
    if (d.reclaim && up) c.reclaimers++;
    if (isFactory(u)) c.factories++;
    if (d.upgradeTo && up) { if (u.upgrading == null) c.upgradable++; else c.upgrading++; }
    if (up && (d.build || d.upkeep)) c.workers++;
    if (d.abilities.includes('breach') && !c.breach) c.breach = u;
  }
  return c;
}

/** How the player stands to the owner of a unit: 'own' | 'ally' | 'neutral' | 'enemy'. */
export function standing(game, owner) {
  if (owner === game.me) return 'own';
  const { sim } = game, d = sim.diplomacy;
  if (d.allied(game.me, owner)) return 'ally';
  if (d.hostile(game.me, owner)) return 'enemy';
  const band = d.band(sim.players[game.me].faction, sim.players[owner].faction);
  if (band?.id === 'friendly') return 'ally';
  return band && (band.id === 'war' || band.id === 'hostile') ? 'enemy' : 'neutral';
}

/** A unit, a wreck or nothing for an id. */
export function targetOf(game, id) {
  if (!id) return null;
  const unit = game.sim.unit(id);
  if (unit) return { kind: 'unit', unit, id };
  const wreck = game.sim.wrecks.get(id);
  return wreck ? { kind: 'wreck', wreck, id } : null;
}

/** The sensible thing for a right click on this target. Returns null when the selection can do nothing. */
export function contextVerb(game, units, target) {
  if (!units.length) return null;
  const c = capabilities(units);
  if (target?.kind === 'unit' && units.length === 1 && target.unit === units[0]) target = null;
  if (target?.kind === 'unit') {
    const u = target.unit, how = standing(game, u.owner);
    if (how === 'enemy') return units.some(q => q.built >= 1 && canHit(q, u)) ? 'attack' : c.mobile ? 'move' : c.factories ? 'rally' : null;
    if (!c.mobile) return c.factories ? 'rally' : null;
    if (how === 'neutral') return 'move';
    if (c.builders && (u.built < 1 || u.hp < u.maxHp - 1)) return 'repair';
    return 'guard';
  }
  if (!c.mobile) return c.factories ? 'rally' : null;
  if (target?.kind === 'wreck' && c.reclaimers) return 'reclaim';
  return 'move';
}

/** Right click, or a tap on touch. Returns the verb that was carried out, or null. */
/** Can a building of this kind use this neighbour bonus? */
export const gains = (def, key) => !!({ buildPowerCost: def.factory, upkeep: def.upkeep > 0, extract: def.tags.includes('extractor'), powerGen: def.tags.includes('power') })[key];
/** The same in as few letters as the unit card has room for. */
export function bonusShort(def, bonus) {
  const pc = v => Math.round(v * 100);
  if (bonus.buildPowerCost > 0 && def.factory) return `\u2212${pc(bonus.buildPowerCost)}% power`;
  if (bonus.extract > 0 && def.tags.includes('extractor')) return `+${pc(bonus.extract)}% alloy`;
  if (bonus.powerGen > 0 && def.tags.includes('power')) return `+${pc(bonus.powerGen)}% power`;
  return bonus.upkeep > 0 && def.upkeep > 0 ? `\u2212${pc(bonus.upkeep)}% upkeep` : '';
}
/** A neighbour bonus in words, one sentence a piece. */
export function bonusText(def, bonus) {
  const pc = v => `${Math.round(v * 100)}%`, out = [];
  if (bonus.buildPowerCost > 0 && def.factory) out.push(`Neighbours: builds with ${pc(bonus.buildPowerCost)} less power`);
  else if (bonus.upkeep > 0 && def.upkeep > 0) out.push(`Neighbours: runs on ${pc(bonus.upkeep)} less power`);
  if (bonus.extract > 0 && def.tags.includes('extractor')) out.push(`Neighbours: ${pc(bonus.extract)} more alloy`);
  if (bonus.powerGen > 0 && def.tags.includes('power')) out.push(`Neighbours: ${pc(bonus.powerGen)} more power`);
  return out;
}

export function issueContext(game, x, z, targetId, queue) {
  const units = ownSelected(game), target = targetOf(game, targetId), verb = contextVerb(game, units, target);
  if (!verb) return null;
  const movers = units.filter(isMobile);
  const go = (type, who, rest) => who.length > 0 && game.issue({ type, units: ids(who), queue, ...rest });
  // whoever cannot take part in the main order at least comes along
  const follow = who => go('move', movers.filter(u => !who.includes(u)), { x, z });
  let ok = false;
  if (verb === 'attack') { const who = units.filter(u => canHit(u, target.unit)); ok = go('attack', who, { target: target.id }); follow(who); }
  else if (verb === 'repair') {
    const who = movers.filter(canBuild), rest = movers.filter(u => !who.includes(u));
    ok = go('repair', who, { target: target.id });
    if (rest.length) go('guard', rest, { target: target.id });
  }
  else if (verb === 'guard') ok = go('guard', movers.filter(u => u.id !== target.id), { target: target.id });
  else if (verb === 'reclaim') { const who = movers.filter(u => u.def.reclaim); ok = go('reclaim', who, { target: target.id }); follow(who); }
  else if (verb === 'rally') ok = game.issue({ type: 'rally', units: ids(units.filter(isFactory)), x, z });
  else ok = go('move', movers, { x, z });
  return ok ? verb : null;
}

/** Can this selection hold this order mode at all? */
export function modeFits(c, mode) {
  if (!mode) return true;
  if (mode.kind === 'build') return c.builders > 0;
  if (mode.kind === 'ability') return !!c.breach;
  switch (mode.order) {
    case 'move': case 'patrol': case 'guard': return c.mobile > 0;
    case 'attackMove': return c.armed > 0;
    case 'reclaim': return c.reclaimers > 0;
    case 'repair': return c.builders > 0;
    case 'rally': return c.factories > 0;
    default: return false;
  }
}

/** A click while an order mode is active. Returns { ok, why }: `why` is a short sentence when nothing could be done. */
export function issueMode(game, mode, x, z, targetId, queue) {
  const units = ownSelected(game), target = targetOf(game, targetId), movers = units.filter(isMobile);
  const answer = (ok, why = 'That cannot be done there') => ({ ok: !!ok, why: ok ? '' : why });
  if (mode.kind === 'ability') {
    const who = units.filter(u => u.def.abilities.includes(mode.ability));
    if (!who.length) return answer(false, 'Select the Marshal first');
    const spot = target?.kind === 'unit' && target.unit.owner !== game.me ? { target: target.id } : { x, z };
    return answer(game.issue({ type: 'ability', units: ids(who), ability: mode.ability, queue, ...spot }),
      target?.unit?.def.domain === 'air' ? 'The breach shot cannot hit aircraft' : 'The breach shot is not ready');
  }
  switch (mode.order) {
    case 'move': return answer(game.issue({ type: 'move', units: ids(movers), x, z, queue }));
    case 'patrol': return answer(game.issue({ type: 'patrol', units: ids(movers), x, z, queue }));
    case 'rally': return answer(game.issue({ type: 'rally', units: ids(units.filter(isFactory)), x, z }));
    case 'attackMove': {
      const armed = units.filter(u => u.def.weapons.length);
      // An explicit attack on a neutral is allowed. That is how the player starts a second war on purpose.
      if (target?.kind === 'unit' && target.unit.owner !== game.me) return answer(game.issue({ type: 'attack', units: ids(armed), target: target.id, queue }), 'None of these guns can reach that');
      return answer(movers.length ? game.issue({ type: 'attackMove', units: ids(movers), x, z, queue }) : game.issue({ type: 'attack', units: ids(armed), x, z, queue }));
    }
    case 'guard':
      if (target?.kind !== 'unit') return answer(false, say('Tap a unit or building to guard', 'Click a unit or building to guard'));
      return answer(game.issue({ type: 'guard', units: ids(movers.filter(u => u.id !== target.id)), target: target.id, queue }), 'That cannot be guarded');
    case 'repair':
      if (target?.kind !== 'unit') return answer(false, say('Tap something damaged or unfinished', 'Click something damaged or unfinished'));
      return answer(game.issue({ type: 'repair', units: ids(movers.filter(u => canBuild(u) && u.id !== target.id)), target: target.id, queue }), 'Nothing to repair there');
    case 'reclaim': {
      const who = ids(movers.filter(u => u.def.reclaim));
      if (target && (target.kind === 'wreck' || target.unit.owner === game.me)) return answer(game.issue({ type: 'reclaim', units: who, target: target.id, queue }), 'Nothing to reclaim there');
      return issueReclaimArea(game, x, z, 10, queue);
    }
    default: return answer(false);
  }
}

export function issueReclaimArea(game, x, z, r, queue) {
  const { sim } = game, who = ids(ownSelected(game).filter(u => isMobile(u) && u.def.reclaim));
  let any = false;
  for (const w of sim.wrecks.values()) if (Math.hypot(w.x - x, w.z - z) <= r) { any = true; break; }
  if (!any) return { ok: false, why: 'No wrecks inside that circle' };
  const ok = game.issue({ type: 'reclaimArea', units: who, x, z, r, queue });
  return { ok, why: ok ? '' : 'Nothing to reclaim there' };
}

/** Selected builders that know how to raise this structure. */
export const buildersFor = (game, defId) => {
  const unlocked = game.sim.players[game.me].unlocked;
  return ownSelected(game).filter(u => canBuild(u) && buildList(u.def, unlocked).includes(defId));
};

/** Places already promised to earlier build orders of the same builders, so a row does not stack two sites on one spot. */
export function orderedSites(game) {
  const out = [];
  for (const u of ownSelected(game)) for (const o of u.orders) if (o.type === 'build' && DEFS[o.def]) out.push({ x: o.x, z: o.z, half: padSize(DEFS[o.def]) / 2 });
  return out;
}

/** A plain sentence about what a unit is doing right now, with progress 0..1 where there is any. */
export function doing(sim, u) {
  if (u.built < 1) return { text: `Under construction, ${Math.round(u.built * 100)}%`, progress: u.built };
  if (u.paused) return { text: 'Work paused', progress: null };
  const nameOf = id => { const t = id && sim.unit(id); if (t) return t.def.name; const w = id && sim.wrecks.get(id); return w ? (DEFS[w.defId]?.name || 'the') + ' wreck' : ''; };
  const order = u.orders[0], on = nameOf(u.work?.id) || nameOf(order?.target);
  if (u.upgrading != null) return { text: `Upgrading to ${DEFS[u.def.upgradeTo]?.name || 'the next tier'}, ${Math.round(u.upgrading * 100)}%`, progress: u.upgrading };
  if (u.producing) return { text: `Building ${DEFS[u.producing.def]?.name || 'a unit'}, ${Math.round(u.producing.progress * 100)}%`, progress: u.producing.progress };
  switch (u.state) {
    case 'attack': { const t = nameOf(u.target) || on; return { text: t ? `Firing on ${t}` : 'Attacking', progress: null }; }
    case 'build': {
      const t = u.work && sim.unit(u.work.id);
      if (t && t.built < 1) return { text: `Building ${t.def.name}, ${Math.round(t.built * 100)}%`, progress: t.built };
      return { text: order?.def && DEFS[order.def] ? `Going to build ${DEFS[order.def].name}` : 'Building', progress: null };
    }
    case 'assist': return { text: on ? `Helping ${on}` : 'Helping', progress: null };
    case 'reclaim': return { text: on ? `Reclaiming ${on}` : 'Reclaiming', progress: null };
    case 'repair': return { text: on ? `Repairing ${on}` : 'Repairing', progress: null };
    case 'upgrade': return { text: 'Upgrading', progress: null };
    case 'produce': return { text: 'Working', progress: null };
    case 'move':
      if (order?.type === 'attackMove') return { text: 'Advancing, ready to fire', progress: null };
      if (order?.type === 'patrol') return { text: 'On patrol', progress: null };
      if (order?.type === 'guard') return { text: on ? `Guarding ${on}` : 'Guarding', progress: null };
      if (order?.type === 'build' && DEFS[order.def]) return { text: `Going to build ${DEFS[order.def].name}`, progress: null };
      if (order?.type === 'attack') return { text: on ? `Closing on ${on}` : 'Closing in', progress: null };
      return { text: 'On the move', progress: null };
  }
  if (order?.type === 'patrol') return { text: 'On patrol', progress: null };
  if (order?.type === 'guard') return { text: on ? `Guarding ${on}` : 'Guarding', progress: null };
  if (u.def.factory) return { text: 'Idle, queue is empty', progress: null };
  if (isStructure(u.def) && (u.def.econ.alloy || u.def.econ.power)) return { text: u.eff < 0.995 ? `Running at ${Math.round(u.eff * 100)}%` : 'Running', progress: null };
  if (isStructure(u.def)) return { text: 'On watch', progress: null };
  return { text: 'Waiting for orders', progress: null };
}

const ROLE_WORDS = {
  marshal: 'Command frame', engineer: 'Engineer', engineer2: 'Senior engineer', scout: 'Scout', raider: 'Raider', tank: 'Tank', arty: 'Mobile artillery', aa: 'Mobile flak',
  heavy: 'Heavy tank', rocket: 'Rocket carrier', warden: 'Shield carrier', airscout: 'Scout plane', interceptor: 'Interceptor', bomber: 'Bomber', gunship: 'Gunship',
  extractor1: 'Alloy drill', extractor2: 'Alloy drill', power1: 'Power plant', power2: 'Power plant', storeA: 'Alloy store', storeP: 'Power store',
  landfac1: 'Ground factory', landfac2: 'Ground factory', airfac1: 'Air factory', airfac2: 'Air factory', radar: 'Radar', pd1: 'Gun tower', pd2: 'Gun tower', aa1: 'Missile tower',
  arty2: 'Heavy artillery', shield2: 'Shield dome', daybreaker: 'Experimental walker', relay: 'Signal station', penitent: 'Remade soldier', revenant: 'Remade soldier', votive: 'Landing spire', hierarch: 'Experimental soldier',
};
/** "Tier 1 tank" */
export function roleLine(def) {
  const word = ROLE_WORDS[def.role] || 'Unit';
  return def.role === 'marshal' || def.experimental || def.faction === 'forsworn' || !def.tier ? word : `Tier ${def.tier} ${word.toLowerCase()}`;
}
