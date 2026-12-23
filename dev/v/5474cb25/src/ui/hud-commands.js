// What the player's hands can say to the simulation. Used by the mouse, the keyboard, the minimap and the HUD buttons,
// so that a right click means the same thing wherever it lands. Nothing here draws or touches the page.
import { DEFS, buildList, isBuilder, isStructure } from '../data/units.js';
import { canTake, whyNotTake } from '../sim/capture.js';
import { canShell, covers } from '../sim/orders.js';
import { say } from './device.js';
import { on } from '../features.js';
import { isSkirmish } from '../render/sides.js';

/** Selected units that belong to the player and still exist. */
export function ownSelected(game) {
  const out = [];
  for (const id of game.ui.selection) { const u = game.sim.unit(id); if (u && !u.dead && u.owner === game.me) out.push(u); }
  return out;
}
export const ids = units => units.map(u => u.id);
export const isMobile = u => !isStructure(u.def);
export const canBuild = u => isBuilder(u.def) && u.built >= 1;
/** May this one take over what belongs to an enemy? */
export const takes = u => canTake(u.def) && u.built >= 1;
export const isFactory = u => !!u.def.factory && u.built >= 1;
export const isMarshal = u => u.def.tags.includes('command');
/** What everything hangs on is called. In the mission it is the Marshal, a person. In a skirmish it is the Frame, whatever a people calls its own. */
export const frameWord = game => (isSkirmish(game.sim) ? 'Frame' : 'Marshal');
/** The plainest thing this people can make for a purpose, or null: for advice and pictures. The banners do not all have the same machines. */
export const plainest = (faction, can) => Object.values(DEFS).filter(d => d.faction === faction && d.cost.alloy > 0 && can(d)).sort((a, b) => a.tier - b.tier || a.cost.alloy - b.cost.alloy)[0] || null;
/** Can any gun on this unit be turned on that target? Flak cannot hit tanks, tanks cannot hit bombers. */
export const canHit = (u, t) => u.def.weapons.some(w => w.targets === 'both' || (w.targets === 'air') === (t.def.domain === 'air'));
/** Ground a type covers when it is built, in world units. Walking giants are assembled on a pad of their own size. */
export const padSize = d => (d.footprint || Math.max(2, Math.ceil(d.radius * 2 / 4 / 2) * 2)) * 4;
export const isIdleEngineer = u => canBuild(u) && !isMarshal(u) && u.state === 'idle' && !u.orders.length;

/** What a group can do between them. Drives which order buttons exist. */
export function capabilities(units) {
  const c = { count: units.length, mobile: 0, armed: 0, builders: 0, reclaimers: 0, factories: 0, structures: 0, upgradable: 0, upgrading: 0, workers: 0, guns: 0, breach: null, buildPower: 0, takers: 0 };
  for (const u of units) {
    const d = u.def, up = u.built >= 1;
    if (isStructure(d)) c.structures++; else c.mobile++;
    if (d.weapons.length && up) { c.armed++; if (canShell(u)) c.guns++; }
    if (canBuild(u)) { c.builders++; c.buildPower += d.build.power; }
    if (takes(u)) c.takers++;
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

// ---------------------------------------------------------------- armies, and the flags that stand with them

const CROWD = 22;                // how far apart two neighbours of one crowd may stand, as in the simulation
const fights = u => u.def.weapons.length > 0 && !u.def.build, air = u => u.def.domain === 'air', count = n => `${n} ${n === 1 ? 'unit' : 'units'}`;

/** Who belongs together with this unit of ours: { units, group }, group -1 when they have no number. Its numbered group, else whoever has the same place to go, else the fighters round it. */
export function armyOf(game, u) {
  const { sim, me, ui: { groups = [] } } = game, ours = sim.unitsOf(me).filter(v => isMobile(v) && v.built >= 1), group = groups.findIndex(g => g?.includes(u.id));
  if (group >= 0) return { units: ours.filter(v => groups[group].includes(v.id)), group };
  const way = u.orders.at(-1)?.way, flag = way && sim.flags.get(way);
  if (way) return { units: ours.filter(v => v === u || flag?.on.includes(v.id) || (fights(v) && v.orders.at(-1)?.way === way)), group };
  const units = [u], left = new Set(ours.filter(v => v !== u && fights(v) && air(v) === air(u) && !v.orders.some(o => o.way)));
  for (const a of units) for (const b of left) if (Math.hypot(a.x - b.x, a.z - b.z) < CROWD) { units.push(b); left.delete(b); }
  return { units, group };
}
/** The unit of ours a rally flag would be put on here, or null. */
export const flagTarget = (game, id) => { const u = on('flagOnArmy') && id ? game.sim.unit(id) : null; return u && !u.dead && u.owner === game.me && isMobile(u) && u.built >= 1 ? u : null; };
/** The flag of these factories goes with the army of this unit. way: a flag that stands already, and whoever is on the way to it comes along. */
export function flagOn(game, yards, u, way = 0) {
  const { units, group } = armyOf(game, u), at = { x: u.x, z: u.z, on: ids(units) }, ok = game.issue(way ? { type: 'reroute', way, ...at } : { type: 'rally', units: ids(yards), ...at });
  if (ok) game.hud?.notify(`New units join ${group >= 0 ? `group ${group}, ${count(units.length)}` : units.length > 1 ? `these ${units.length} units` : 'this unit'}${say('. Tap again to select', '')}`);
  return ok;
}
/** The army a flag stands with, in a few words, or nothing for a flag on the ground. */
export function flagWith(game, rally) {
  if (!rally?.on) return '';
  const army = new Set(rally.on), group = (game.ui.groups || []).findIndex(g => g?.length && half(army, g));
  return group >= 0 ? `group ${group}, ${count(rally.on.length)}` : count(rally.on.length);
}
/** At least half of the army has the number of this group. */
const half = (army, g) => { let n = 0; for (const id of g) if (army.has(id)) n++; return n > 0 && n * 2 >= army.size; };
/** A new unit has reached its army: it belongs to the same numbered groups, and to the selection when that is the whole army, or the next order would leave it behind. */
export function takeIn(game, e) {
  const { groups, selection } = game.ui, army = new Set(game.sim.flags.get(e.way)?.on); army.delete(e.id); if (!army.size) return;
  for (const g of groups) if (g?.includes(e.mate) && !g.includes(e.id) && half(army, g)) g.push(e.id);
  if (!game.hud?.sheet && [...army].every(id => selection.has(id))) game.select([e.id], true);        // an open sheet on a phone would shut under the finger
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
    // builders on their own have a use for it. Beside fighters it is something to shoot at
    if (how === 'enemy' && on('capture') && c.takers === units.length && !whyNotTake(game.sim, game.me, u)) return 'capture';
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

/** A plain move says so when the group is to keep together on the way. Without that it still says that a short one was given by hand, see sim/steps.js. */
const marching = game => (on('together') ? { together: true } : game.sim?.dodge ? { step: true } : null);
const rally = (game, yards, x, z, targetId) => { const u = flagTarget(game, targetId); return u ? flagOn(game, yards, u) : game.issue({ type: 'rally', units: ids(yards), x, z }); };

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
  else if (verb === 'capture') ok = go('capture', movers, { target: target.id });
  else if (verb === 'guard') ok = go('guard', movers.filter(u => u.id !== target.id), { target: target.id });
  else if (verb === 'reclaim') { const who = movers.filter(u => u.def.reclaim); ok = go('reclaim', who, { target: target.id }); follow(who); }
  else if (verb === 'rally') ok = rally(game, units.filter(isFactory), x, z, targetId);
  else ok = go('move', movers, { x, z, ...marching(game) });
  return ok ? verb : null;
}

/** Can this selection hold this order mode at all? */
export function modeFits(c, mode) {
  if (!mode) return true;
  if (mode.kind === 'build') return c.builders > 0;
  if (mode.kind === 'put') return true;                                    // the toolkit puts units down for nobody in particular
  if (mode.kind === 'ability') return !!c.breach;
  switch (mode.order) {
    case 'move': case 'patrol': case 'guard': return c.mobile > 0;
    case 'attackMove': return c.armed > 0;
    case 'shell': return c.guns > 0 && on('shellPlace');
    case 'reclaim': return c.reclaimers > 0;
    case 'repair': return c.builders > 0;
    case 'capture': return on('capture') && c.takers > 0;
    case 'rally': return c.factories > 0;
    default: return false;
  }
}

/** Why none of these guns can shell this place, or ''. Those on wheels go where they have to. */
export function shellWhy(units, x, z) {
  const guns = units.filter(u => u.built >= 1 && canShell(u));
  if (!guns.length) return 'Only artillery and fixed guns can shell a place';
  if (guns.some(u => isMobile(u) || covers(u, { x, z }))) return '';
  const near = guns.some(u => Math.hypot(u.x - x, u.z - z) < u.def.weapons[0].minRange);
  return near ? 'Too close for a gun that cannot move' : 'Out of range of a gun that cannot move';
}

/** A click while an order mode is active. Returns { ok, why }: `why` is a short sentence when nothing could be done. */
export function issueMode(game, mode, x, z, targetId, queue) {
  if (mode.kind === 'put') return mode.run(x, z);
  const units = ownSelected(game), target = targetOf(game, targetId), movers = units.filter(isMobile);
  const answer = (ok, why = 'That cannot be done there') => ({ ok: !!ok, why: ok ? '' : why });
  if (mode.kind === 'ability') {
    const who = units.filter(u => u.def.abilities.includes(mode.ability));
    if (!who.length) return answer(false, `Select the ${frameWord(game)} first`);
    const spot = target?.kind === 'unit' && target.unit.owner !== game.me ? { target: target.id } : { x, z };
    return answer(game.issue({ type: 'ability', units: ids(who), ability: mode.ability, queue, ...spot }),
      target?.unit?.def.domain === 'air' ? 'The breach shot cannot hit aircraft' : 'The breach shot is not ready');
  }
  switch (mode.order) {
    case 'move': return answer(game.issue({ type: 'move', units: ids(movers), x, z, queue, ...marching(game) }));
    case 'patrol': return answer(game.issue({ type: 'patrol', units: ids(movers), x, z, queue, ...(on('tendingRound') ? { tend: true } : null) }));
    case 'shell': {
      // a click on something means the place where it stands
      const at = target?.unit || target?.wreck || { x, z };
      return answer(game.issue({ type: 'attack', units: ids(units), x: at.x, z: at.z, place: true, queue }), shellWhy(units, at.x, at.z) || undefined);
    }
    case 'rally': return answer(rally(game, units.filter(isFactory), x, z, targetId));
    case 'attackMove': {
      const armed = units.filter(u => u.def.weapons.length);
      // An explicit attack on a neutral is allowed. That is how the player starts a second war on purpose.
      if (target?.kind === 'unit' && target.unit.owner !== game.me) return answer(game.issue({ type: 'attack', units: ids(armed), target: target.id, queue }), 'None of these guns can reach that');
      return answer(movers.length ? game.issue({ type: 'attackMove', units: ids(movers), x, z, queue }) : game.issue({ type: 'attack', units: ids(armed), x, z, queue, ...(on('shellPlace') ? { place: true } : null) }));
    }
    case 'guard':
      if (target?.kind !== 'unit') return answer(false, say('Tap a unit or building to guard', 'Click a unit or building to guard'));
      return answer(game.issue({ type: 'guard', units: ids(movers.filter(u => u.id !== target.id)), target: target.id, queue }), 'That cannot be guarded');
    case 'repair':
      if (target?.kind !== 'unit') return answer(false, say('Tap something damaged or unfinished', 'Click something damaged or unfinished'));
      return answer(game.issue({ type: 'repair', units: ids(movers.filter(u => canBuild(u) && u.id !== target.id)), target: target.id, queue }), 'Nothing to repair there');
    case 'capture': {
      if (target?.kind !== 'unit') return answer(false, say('Tap an enemy building or machine', 'Click an enemy building or machine'));
      const why = whyNotTake(game.sim, game.me, target.unit);
      return answer(!why && game.issue({ type: 'capture', units: ids(units.filter(takes)), target: target.id, queue }), why || undefined);
    }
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

/** Somebody is taking this over: ours or theirs, both sides may read it. */
export const gripLine = u => ({ text: `Being taken over, ${Math.round(u.grip.share * 100)}%`, progress: u.grip.share });

/** A plain sentence about what a unit is doing right now, with progress 0..1 where there is any. */
export function doing(sim, u) {
  if (u.built < 1) return { text: `Under construction, ${Math.round(u.built * 100)}%`, progress: u.built };
  if (u.grip) return gripLine(u);
  if (u.paused) return { text: 'Work paused', progress: null };
  const nameOf = id => { const t = id && sim.unit(id); if (t) return t.def.name; const w = id && sim.wrecks.get(id); return w ? (DEFS[w.defId]?.name || 'the') + ' wreck' : ''; };
  const order = u.orders[0], on = nameOf(u.work?.id) || nameOf(order?.target);
  if (u.upgrading != null) return { text: `Upgrading to ${DEFS[u.def.upgradeTo]?.name || 'the next tier'}, ${Math.round(u.upgrading * 100)}%`, progress: u.upgrading };
  if (u.producing) return { text: `Building ${DEFS[u.producing.def]?.name || 'a unit'}, ${Math.round(u.producing.progress * 100)}%`, progress: u.producing.progress };
  if (order?.place) return { text: u.cmdGround || !isMobile(u) ? 'Shelling a place' : 'Going to shell a place', progress: null };
  if (order?.tend) {
    const c = u.chore, job = c && nameOf(c.id);
    if (u.wary && u.state === 'move') return { text: 'Keeping back from an enemy', progress: null };        // also with a job in mind: it waits until he is gone
    if (job && u.state === 'move') return { text: `Going to ${{ mend: 'repair', raise: 'finish', salvage: 'reclaim' }[c.kind]} ${job}`, progress: null };
    if (job && u.state === 'idle') return { text: 'Waiting for alloy and power', progress: null };
    if (!job && u.still > sim.time) return { text: 'Being repaired', progress: null };
    if (!job && u.state !== 'attack') return { text: 'On patrol, looking for work', progress: null };
  }
  switch (u.state) {
    case 'attack': { const t = nameOf(u.target) || on; return { text: t ? `Firing on ${t}` : 'Attacking', progress: null }; }
    case 'build': {
      const t = u.work && sim.unit(u.work.id);
      if (t && t.built < 1) return { text: `Building ${t.def.name}, ${Math.round(t.built * 100)}%`, progress: t.built };
      return { text: order?.def && DEFS[order.def] ? `Going to build ${DEFS[order.def].name}` : 'Building', progress: null };
    }
    case 'assist': return { text: on ? `Helping ${on}` : 'Helping', progress: null };
    case 'reclaim': return { text: on ? `Reclaiming ${on}` : 'Reclaiming', progress: null };
    case 'capture': { const t = u.work && sim.unit(u.work.id), share = t?.grip?.by === u.owner ? t.grip.share : 0; return { text: `Taking over ${on || 'it'}, ${Math.round(share * 100)}%`, progress: share }; }
    case 'repair': return { text: on ? `Repairing ${on}` : 'Repairing', progress: null };
    case 'upgrade': return { text: 'Upgrading', progress: null };
    case 'produce': return { text: 'Working', progress: null };
    case 'move':
      if (order?.type === 'attackMove') return { text: 'Advancing, ready to fire', progress: null };
      if (order?.type === 'patrol') return { text: 'On patrol', progress: null };
      if (order?.type === 'guard') return { text: on ? `Guarding ${on}` : 'Guarding', progress: null };
      if (order?.type === 'build' && DEFS[order.def]) return { text: `Going to build ${DEFS[order.def].name}`, progress: null };
      if (order?.type === 'capture') return { text: on ? `Going to take over ${on}` : 'On the move', progress: null };
      if (order?.type === 'attack') return { text: on ? `Closing on ${on}` : 'Closing in', progress: null };
      return { text: 'On the move', progress: null };
  }
  if (order?.type === 'patrol') return { text: 'On patrol', progress: null };
  if (order?.type === 'guard') return { text: on ? `Guarding ${on}` : 'Guarding', progress: null };
  if (u.def.factory) return { text: 'Idle, queue is empty', progress: null };
  if (isStructure(u.def) && (u.def.econ.alloy || u.def.econ.power)) return { text: u.eff < 0.995 ? `Running at ${Math.round(u.eff * 100)}%` : 'Running', progress: null };
  if (isStructure(u.def)) return { text: 'On watch', progress: null };
  return { text: u.stance === 'stand' ? 'Standing fast' : 'Waiting for orders', progress: null };
}

const ROLE_WORDS = {
  marshal: 'Command frame', engineer: 'Engineer', engineer2: 'Senior engineer', scout: 'Scout', raider: 'Raider', tank: 'Tank', arty: 'Mobile artillery', aa: 'Mobile flak',
  heavy: 'Heavy tank', rocket: 'Rocket carrier', warden: 'Shield carrier', airscout: 'Scout plane', interceptor: 'Interceptor', bomber: 'Bomber', gunship: 'Gunship',
  extractor1: 'Alloy drill', extractor2: 'Alloy drill', power1: 'Power plant', power2: 'Power plant', storeA: 'Alloy store', storeP: 'Power store',
  landfac1: 'Ground factory', landfac2: 'Ground factory', airfac1: 'Air factory', airfac2: 'Air factory', radar: 'Radar', pd1: 'Gun tower', pd2: 'Gun tower', aa1: 'Missile tower',
  arty2: 'Heavy artillery', shield2: 'Shield dome', daybreaker: 'Experimental walker', relay: 'Signal station', penitent: 'Remade soldier', revenant: 'Remade soldier', votive: 'Landing spire', hierarch: 'Experimental soldier',
};
// where tier 2 is a step of its own it has words of its own, not those of tier 1 with something in front
const BIG_WORDS = { heavy: 'Siege tank', engineer2: 'Master engineer', rocket: 'Rocket battery' };
/** For a machine only one people has, until somebody finds it a word of its own. */
const PLAIN_WORDS = { structure: 'Building', air: 'Aircraft' };
/** "Tier 1 tank" */
export function roleLine(def) {
  const word = (def.icon.chevron && BIG_WORDS[def.role]) || ROLE_WORDS[def.role] || PLAIN_WORDS[def.domain] || 'Unit';
  return def.role === 'marshal' || def.experimental || def.faction === 'forsworn' || !def.tier ? word : `Tier ${def.tier} ${word.toLowerCase()}`;
}
