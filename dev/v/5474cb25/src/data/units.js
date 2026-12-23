// Every number here is our own. Roles are shared by the three banners, then bent by each faction's mods and named by its people.
// Units of measure: distance = world units (map is 512 x 512), time = seconds, hp = points, rates = per second.
// cost.time is work: seconds of construction at build power 1.
import { FACTIONS } from './factions.js';

const W = (id, o) => ({ id, turret: true, turretRate: 2.4, targets: 'land', splash: 0, minRange: 0, salvo: 1, salvoGap: 0.12, spread: 0.02, ...o });

// kind drives look and sound: 'mg' 'shell' 'heavyshell' 'arty' 'missile' 'flak' 'aamissile' 'bomb' 'beam' 'cannon' 'lance' 'needle' 'stomp'
const ROLES = {
  // ---------------------------------------------------------------- command
  marshal: { tier: 0, domain: 'land', cost: { alloy: 0, power: 0, time: 1 }, hp: 7600, regen: 9, speed: 7, accel: 14, turnRate: 2.6, radius: 3, height: 8.5, vision: 58, radar: 0, legs: true,
    econ: { alloy: 3, power: 34, storeAlloy: 900, storePower: 4500 }, build: { power: 13, range: 22 }, reclaim: 22,
    weapons: [W('cannon', { kind: 'cannon', damage: 95, reload: 0.9, range: 40, speed: 95, splash: 2.2 })],
    abilities: ['breach'], deathBlast: { damage: 3200, radius: 34 }, icon: { shape: 'command', glyph: 'star', pips: 0 }, tags: ['command', 'builder'] },
  // ---------------------------------------------------------------- land, tier 1
  engineer: { tier: 1, domain: 'land', cost: { alloy: 60, power: 320, time: 70 }, hp: 170, speed: 8.5, radius: 1.8, height: 2.6, vision: 34, build: { power: 5, range: 15 }, reclaim: 14, icon: { shape: 'land', glyph: 'wrench', pips: 1 }, tags: ['builder'] },
  scout: { tier: 1, domain: 'land', cost: { alloy: 22, power: 130, time: 30 }, hp: 70, speed: 18, radius: 1.4, height: 1.8, vision: 66, radar: 50, weapons: [W('mg', { kind: 'mg', damage: 3, reload: 0.35, range: 24, speed: 160 })], icon: { shape: 'land', glyph: 'eye', pips: 1 }, tags: ['scout'] },
  raider: { tier: 1, domain: 'land', cost: { alloy: 46, power: 220, time: 50 }, hp: 230, speed: 13, radius: 1.7, height: 3, vision: 42, legs: true, weapons: [W('mg', { kind: 'mg', damage: 5, reload: 0.33, range: 27, speed: 150 })], icon: { shape: 'land', glyph: 'slash', pips: 1 }, tags: ['direct'] },
  tank: { tier: 1, domain: 'land', cost: { alloy: 78, power: 360, time: 80 }, hp: 400, speed: 9.6, radius: 2.3, height: 2.6, vision: 40, weapons: [W('gun', { kind: 'shell', damage: 23, reload: 1.1, range: 33, speed: 92 })], icon: { shape: 'land', glyph: 'bar', pips: 1 }, tags: ['direct'] },
  arty: { tier: 1, domain: 'land', cost: { alloy: 74, power: 430, time: 84 }, hp: 200, speed: 8.2, radius: 2.1, height: 2.6, vision: 34, weapons: [W('mortar', { kind: 'arty', damage: 62, splash: 6, reload: 4.4, range: 66, minRange: 15, speed: 42, spread: 0.05, arc: 'high' })], icon: { shape: 'land', glyph: 'arc', pips: 1 }, tags: ['indirect'] },
  aa: { tier: 1, domain: 'land', cost: { alloy: 58, power: 310, time: 64 }, hp: 250, speed: 9.2, radius: 2, height: 2.8, vision: 46, weapons: [W('flak', { kind: 'flak', damage: 13, splash: 4, reload: 0.5, range: 54, speed: 130, targets: 'air', turretRate: 4 })], icon: { shape: 'land', glyph: 'up', pips: 1 }, tags: ['antiair'] },
  // ---------------------------------------------------------------- land, tier 2
  engineer2: { tier: 2, domain: 'land', cost: { alloy: 160, power: 900, time: 150 }, hp: 440, speed: 8.8, radius: 2.1, height: 3.2, vision: 36, build: { power: 12, range: 17 }, reclaim: 26, icon: { shape: 'land', glyph: 'wrench', pips: 2 }, tags: ['builder'] },
  heavy: { tier: 2, domain: 'land', cost: { alloy: 275, power: 1500, time: 270 }, hp: 1750, speed: 7.8, radius: 3, height: 3.6, vision: 42, weapons: [W('gun', { kind: 'heavyshell', damage: 78, splash: 1.5, reload: 1.6, range: 37, speed: 98 })], icon: { shape: 'land', glyph: 'bar', pips: 2 }, tags: ['direct'] },
  rocket: { tier: 2, domain: 'land', cost: { alloy: 240, power: 1450, time: 240 }, hp: 640, speed: 7.6, radius: 2.6, height: 3.4, vision: 38, weapons: [W('rack', { kind: 'missile', damage: 42, splash: 5, reload: 6, salvo: 4, salvoGap: 0.22, range: 92, minRange: 20, speed: 52, spread: 0.05, arc: 'high' })], icon: { shape: 'land', glyph: 'arc', pips: 2 }, tags: ['indirect'] },
  warden: { tier: 2, domain: 'land', cost: { alloy: 210, power: 1900, time: 230 }, hp: 460, speed: 8.4, radius: 2.4, height: 3.4, vision: 36, upkeep: 45, shield: { hp: 1200, radius: 15, regen: 24, recharge: 14 }, icon: { shape: 'land', glyph: 'dome', pips: 2 }, tags: ['support'] },
  // ---------------------------------------------------------------- air
  airscout: { tier: 1, domain: 'air', cost: { alloy: 40, power: 440, time: 52 }, hp: 60, speed: 36, turnRate: 2.2, accel: 22, radius: 1.8, height: 1.2, altitude: 26, vision: 74, radar: 62, icon: { shape: 'air', glyph: 'eye', pips: 1 }, tags: ['scout'] },
  interceptor: { tier: 1, domain: 'air', cost: { alloy: 54, power: 740, time: 68 }, hp: 280, speed: 34, turnRate: 2.4, accel: 24, radius: 1.8, height: 1.2, altitude: 24, vision: 48, weapons: [W('guns', { kind: 'mg', damage: 9, reload: 0.22, range: 32, speed: 190, targets: 'air', turret: false })], icon: { shape: 'air', glyph: 'slash', pips: 1 }, tags: ['antiair'] },
  bomber: { tier: 1, domain: 'air', cost: { alloy: 112, power: 1350, time: 124 }, hp: 350, speed: 25, turnRate: 1.5, accel: 16, radius: 2.4, height: 1.5, altitude: 22, vision: 40, weapons: [W('bay', { kind: 'bomb', damage: 200, splash: 9, reload: 7, range: 9, speed: 0, turret: false })], icon: { shape: 'air', glyph: 'bomb', pips: 1 }, tags: ['bomber'] },
  gunship: { tier: 2, domain: 'air', cost: { alloy: 265, power: 3300, time: 290 }, hp: 960, speed: 18, turnRate: 2.6, accel: 20, hover: true, radius: 2.8, height: 2, altitude: 15, vision: 42, weapons: [W('pods', { kind: 'missile', damage: 28, splash: 1.5, reload: 1.1, salvo: 2, salvoGap: 0.15, range: 28, speed: 75, turretRate: 5 })], icon: { shape: 'air', glyph: 'bar', pips: 2 }, tags: ['direct'] },
  // ---------------------------------------------------------------- structures: footprint is in nav cells of 4 world units
  extractor1: { tier: 1, domain: 'structure', footprint: 2, onSeam: true, cost: { alloy: 40, power: 300, time: 46 }, hp: 640, radius: 4, height: 6, vision: 20, econ: { alloy: 4 }, upkeep: 5, upgradeTo: 'extractor2', build: { power: 9, range: 0 }, icon: { shape: 'structure', glyph: 'seam', pips: 1 }, tags: ['economy', 'extractor'] },
  extractor2: { tier: 2, domain: 'structure', footprint: 2, onSeam: true, cost: { alloy: 480, power: 3000, time: 400 }, hp: 1800, radius: 4, height: 9, vision: 22, econ: { alloy: 11 }, upkeep: 20, upgradeOnly: true, icon: { shape: 'structure', glyph: 'seam', pips: 2 }, tags: ['economy', 'extractor'] },
  power1: { tier: 1, domain: 'structure', footprint: 2, cost: { alloy: 76, power: 300, time: 72 }, hp: 520, radius: 4, height: 5, vision: 16, econ: { power: 30 }, icon: { shape: 'structure', glyph: 'bolt', pips: 1 }, tags: ['economy', 'power'], adj: 'power' },
  power2: { tier: 2, domain: 'structure', footprint: 4, cost: { alloy: 600, power: 4000, time: 540 }, hp: 2200, radius: 8, height: 14, vision: 20, econ: { power: 230 }, deathBlast: { damage: 700, radius: 16 }, icon: { shape: 'structure', glyph: 'bolt', pips: 2 }, tags: ['economy', 'power'], adj: 'power' },
  storeA: { tier: 1, domain: 'structure', footprint: 2, cost: { alloy: 120, power: 500, time: 80 }, hp: 900, radius: 4, height: 6, vision: 14, econ: { storeAlloy: 600 }, icon: { shape: 'structure', glyph: 'box', pips: 1 }, tags: ['economy'], adj: 'storeA' },
  storeP: { tier: 1, domain: 'structure', footprint: 2, cost: { alloy: 90, power: 800, time: 80 }, hp: 700, radius: 4, height: 5, vision: 14, econ: { storePower: 4000 }, icon: { shape: 'structure', glyph: 'cell', pips: 1 }, tags: ['economy'], adj: 'storeP' },
  landfac1: { tier: 1, domain: 'structure', footprint: 4, cost: { alloy: 230, power: 900, time: 250 }, hp: 3500, radius: 8, height: 9, vision: 26, build: { power: 9, range: 0 }, factory: 'land', upgradeTo: 'landfac2', icon: { shape: 'factory', glyph: 'bar', pips: 1 }, tags: ['factory'] },
  landfac2: { tier: 2, domain: 'structure', footprint: 4, cost: { alloy: 600, power: 4000, time: 560 }, hp: 7200, radius: 8, height: 12, vision: 28, build: { power: 22, range: 0 }, factory: 'land', upgradeOnly: true, icon: { shape: 'factory', glyph: 'bar', pips: 2 }, tags: ['factory'] },
  airfac1: { tier: 1, domain: 'structure', footprint: 4, cost: { alloy: 220, power: 1500, time: 260 }, hp: 3000, radius: 8, height: 9, vision: 26, build: { power: 9, range: 0 }, factory: 'air', upgradeTo: 'airfac2', icon: { shape: 'factory', glyph: 'up', pips: 1 }, tags: ['factory'] },
  airfac2: { tier: 2, domain: 'structure', footprint: 4, cost: { alloy: 640, power: 5000, time: 580 }, hp: 6400, radius: 8, height: 13, vision: 28, build: { power: 22, range: 0 }, factory: 'air', upgradeOnly: true, icon: { shape: 'factory', glyph: 'up', pips: 2 }, tags: ['factory'] },
  radar: { tier: 1, domain: 'structure', footprint: 2, cost: { alloy: 70, power: 900, time: 110 }, hp: 300, radius: 4, height: 14, vision: 36, radar: 145, upkeep: 14, icon: { shape: 'structure', glyph: 'wave', pips: 1 }, tags: ['intel'] },
  pd1: { tier: 1, domain: 'structure', footprint: 2, cost: { alloy: 160, power: 900, time: 150 }, hp: 1800, radius: 4, height: 6, vision: 46, weapons: [W('gun', { kind: 'heavyshell', damage: 60, reload: 1, range: 44, speed: 110, turretRate: 3 })], icon: { shape: 'defence', glyph: 'bar', pips: 1 }, tags: ['defence', 'direct'] },
  pd2: { tier: 2, domain: 'structure', footprint: 2, cost: { alloy: 430, power: 3200, time: 420 }, hp: 3900, radius: 4, height: 9, vision: 60, weapons: [W('twin', { kind: 'heavyshell', damage: 72, splash: 2, reload: 1.1, salvo: 2, salvoGap: 0.14, range: 60, speed: 125, turretRate: 2.6 })], icon: { shape: 'defence', glyph: 'bar', pips: 2 }, tags: ['defence', 'direct'] },
  aa1: { tier: 1, domain: 'structure', footprint: 2, cost: { alloy: 130, power: 900, time: 140 }, hp: 1500, radius: 4, height: 7, vision: 50, weapons: [W('flak', { kind: 'aamissile', damage: 48, splash: 5, reload: 0.95, range: 66, speed: 120, targets: 'air', turretRate: 5 })], icon: { shape: 'defence', glyph: 'up', pips: 1 }, tags: ['defence', 'antiair'] },
  arty2: { tier: 2, domain: 'structure', footprint: 4, cost: { alloy: 880, power: 6500, time: 880 }, hp: 2500, radius: 8, height: 12, vision: 30, weapons: [W('long', { kind: 'arty', damage: 250, splash: 10, reload: 7.5, range: 175, minRange: 42, speed: 70, spread: 0.035, arc: 'high', turretRate: 0.6 })], icon: { shape: 'defence', glyph: 'arc', pips: 2 }, tags: ['defence', 'indirect'] },
  shield2: { tier: 2, domain: 'structure', footprint: 2, cost: { alloy: 470, power: 5200, time: 500 }, hp: 560, radius: 4, height: 8, vision: 18, upkeep: 105, shield: { hp: 5600, radius: 30, regen: 70, recharge: 22 }, icon: { shape: 'defence', glyph: 'dome', pips: 2 }, tags: ['defence', 'support'] },
};

// name + one-line description per role, per people
const NAMES = {
  solmark: { marshal: 'Marshal Frame', engineer: 'Tiller', scout: 'Hare', raider: 'Sickle', tank: 'Furrow', arty: 'Flail', aa: 'Scarecrow', engineer2: 'Mason', heavy: 'Ploughshare', rocket: 'Hailseed', warden: 'Canopy', airscout: 'Lark', interceptor: 'Kestrel', bomber: 'Sower', gunship: 'Locust', extractor1: 'Seam Drill', extractor2: 'Deep Drill', power1: 'Sun Table', power2: 'Helio Tower', storeA: 'Alloy Silo', storeP: 'Cell Bank', landfac1: 'Field Works', landfac2: 'Foundry Works', airfac1: 'Sky Shed', airfac2: 'Sky Works', radar: 'Watchmast', pd1: 'Fencepost', pd2: 'Gatehouse', aa1: 'Weathervane', arty2: 'Long Acre', shield2: 'Sunshade' },
  varn: { marshal: 'Warden Frame', engineer: 'Mule', scout: 'Pick', raider: 'Chisel', tank: 'Anvil', arty: 'Rockfall', aa: 'Grate', engineer2: 'Foreman', heavy: 'Buttress', rocket: 'Cinderbox', warden: 'Lintel', airscout: 'Gnat', interceptor: 'Shrike', bomber: 'Scree', gunship: 'Bellows', extractor1: 'Shaft', extractor2: 'Deep Shaft', power1: 'Boiler', power2: 'Reactor Vault', storeA: 'Ore Vault', storeP: 'Charge Vault', landfac1: 'Forge', landfac2: 'Great Forge', airfac1: 'Hangar Cut', airfac2: 'Deep Hangar', radar: 'Listening Post', pd1: 'Firing Slit', pd2: 'Keep', aa1: 'Flue', arty2: 'Mountain Gun', shield2: 'Slab Shield' },
  tidewright: { marshal: 'Harbour Frame', engineer: 'Bosun', scout: 'Skiff', raider: 'Cutter', tank: 'Lugger', arty: 'Ketch', aa: 'Gaff', engineer2: 'Shipwright', heavy: 'Frigate', rocket: 'Broadside', warden: 'Breakwater', airscout: 'Gull', interceptor: 'Petrel', bomber: 'Pelican', gunship: 'Stormcrow', extractor1: 'Tide Drill', extractor2: 'Deep Tide', power1: 'Turbine', power2: 'Tide Engine', storeA: 'Hold', storeP: 'Capstan', landfac1: 'Drydock', landfac2: 'Great Drydock', airfac1: 'Flight Deck', airfac2: 'Long Deck', radar: 'Lighthouse', pd1: 'Bollard', pd2: 'Battery', aa1: 'Rigging', arty2: 'Long Nine', shield2: 'Sea Wall' },
};
const DESC = {
  marshal: 'You. Builds, repairs, and carries the biggest gun in the early field. If it falls, the mission is lost.',
  engineer: 'Builds tier 1 structures, helps factories, repairs, and reclaims wrecks for alloy.', scout: 'Fast eyes with a short radar.', raider: 'Quick walker. Good at killing drills, bad at killing tanks.', tank: 'The line. Cheap, honest and always useful.', arty: 'Lobs shells over the line. Outranges point defence. Helpless up close.', aa: 'Shoots at aircraft only.',
  engineer2: 'Builds tier 2 structures and works more than twice as fast.', heavy: 'Slow plate and a big gun. Beats four tanks if they come one by one.', rocket: 'Four rockets, very long reach. Breaks defences from outside their range.', warden: 'Carries a shield bubble that moves with the column.',
  airscout: 'Unarmed eyes with radar.', interceptor: 'Kills aircraft. Cannot hit the ground.', bomber: 'One heavy bomb per pass. Hates flak.', gunship: 'Hovers and hammers. Needs cover from flak.',
  extractor1: 'Pulls alloy from a seam. Everything starts here.', extractor2: 'Nearly three times the alloy from the same seam.', power1: 'Steady power. Place it touching factories to make their work cheaper.', power2: 'Seven small plants in one. Explodes badly.', storeA: 'Holds more alloy. Touching a drill, it raises that drill\'s output.', storeP: 'Holds more power for shields and big guns.',
  landfac1: 'Builds tier 1 ground units. Can be upgraded in place.', landfac2: 'Builds tier 1 and 2 ground units, quickly.', airfac1: 'Builds tier 1 aircraft. Can be upgraded in place.', airfac2: 'Builds tier 1 and 2 aircraft, quickly.', radar: 'Shows movement far past what you can see.', pd1: 'A dug-in gun for ground attackers.', pd2: 'Twin guns with long reach.', aa1: 'Missiles for aircraft only.', arty2: 'Shells anything within a third of the map, given eyes on it.', shield2: 'A large dome that soaks fire until it breaks.',
};

export const DEFS = {};
const LEG_DEFAULT = { accel: 12, turnRate: 2.8 };
function add(faction, role, r, name, desc) {
  const m = FACTIONS[faction].mods, st = r.domain === 'structure';
  const c = r.cost, k = role === 'marshal' ? 1 : m.cost;
  const d = {
    id: `${faction}_${role}`, faction, role, name, desc, tier: r.tier, domain: r.domain,
    cost: { alloy: Math.round(c.alloy * k), power: Math.round(c.power * k), time: c.time },
    hp: Math.round(r.hp * m.hp), regen: r.regen || 0, speed: (r.speed || 0) * (st ? 0 : m.speed), accel: r.accel || LEG_DEFAULT.accel, turnRate: r.turnRate || LEG_DEFAULT.turnRate,
    radius: r.radius, height: r.height, altitude: r.altitude || 0, hover: !!r.hover, legs: !!r.legs,
    vision: r.vision, radar: Math.round((r.radar || 0) * m.radar),
    weapons: (r.weapons || []).map(w => ({ ...w, damage: Math.round(w.damage * m.damage * 10) / 10, range: Math.round(w.range * m.range * 10) / 10 })),
    econ: { alloy: 0, power: 0, storeAlloy: 0, storePower: 0, ...(r.econ || {}) }, upkeep: r.upkeep || 0,
    build: r.build || null, reclaim: r.reclaim || 0, factory: r.factory || null, upgradeTo: r.upgradeTo ? `${faction}_${r.upgradeTo}` : null, upgradeOnly: !!r.upgradeOnly,
    footprint: r.footprint || 0, onSeam: !!r.onSeam, adj: r.adj || null,
    shield: r.shield ? { ...r.shield, hp: Math.round(r.shield.hp * m.shield) } : null,
    abilities: r.abilities || [], deathBlast: r.deathBlast || null, special: r.special || null,
    icon: r.icon, tags: r.tags || [], experimental: !!r.experimental,
  };
  if (r.tags?.includes('power')) d.econ.power = Math.round(d.econ.power * m.power);
  DEFS[d.id] = d;
  return d;
}
for (const f of ['solmark', 'varn', 'tidewright']) for (const role in ROLES) add(f, role, ROLES[role], NAMES[f][role], DESC[role]);

// ------------------------------------------------------------------ one-offs
add('solmark', 'daybreaker', { tier: 3, domain: 'land', legs: true, experimental: true, cost: { alloy: 3400, power: 36000, time: 3400 }, hp: 27000, regen: 12, speed: 6.4, accel: 6, turnRate: 1.1, radius: 8, height: 20, vision: 70,
  weapons: [W('lens', { kind: 'beam', damage: 640, reload: 0, range: 58, speed: 0, splash: 3, turretRate: 1.1, dps: true }), W('port', { kind: 'heavyshell', damage: 70, splash: 2, reload: 1.2, range: 44, speed: 110 }), W('starboard', { kind: 'heavyshell', damage: 70, splash: 2, reload: 1.2, range: 44, speed: 110 }), W('flak', { kind: 'flak', damage: 26, splash: 5, reload: 0.4, range: 54, speed: 140, targets: 'air' })],
  deathBlast: { damage: 1800, radius: 26 }, icon: { shape: 'experimental', glyph: 'sun', pips: 3 }, tags: ['experimental', 'direct'] },
  'Daybreaker', 'Three banners in one machine: Solmark lens, Varn plate, Tidewright aim. It can stand in front of a Hierarch.');
add('tidewright', 'relay', { tier: 2, domain: 'structure', footprint: 4, cost: { alloy: 900, power: 4000, time: 700 }, hp: 6500, radius: 8, height: 26, vision: 60, radar: 160, econ: { power: 200 }, icon: { shape: 'objective', glyph: 'wave', pips: 2 }, tags: ['objective', 'intel'] },
  'Quill Point Relay', 'A Tidewright signal station. It hears further than anything else on Orrin.');
// The Forsworn build no vehicles: every one of these was a person.
add('forsworn', 'penitent', { tier: 2, domain: 'land', legs: true, cost: { alloy: 120, power: 600, time: 90 }, hp: 560, regen: 3, speed: 10.5, radius: 1.6, height: 5, vision: 44, weapons: [W('lance', { kind: 'lance', damage: 40, reload: 1.15, range: 31, speed: 120, turret: false })], icon: { shape: 'soldier', glyph: 'slash', pips: 1 }, tags: ['direct', 'soldier'] },
  'Penitent', 'A volunteer, once. Two and a half storeys tall, and it does not feel the cold.');
add('forsworn', 'revenant', { tier: 2, domain: 'land', legs: true, cost: { alloy: 300, power: 1800, time: 220 }, hp: 1150, regen: 8, speed: 13, radius: 1.9, height: 6.5, vision: 48, weapons: [W('blades', { kind: 'needle', damage: 24, reload: 0.4, range: 20, speed: 150, turret: false })], special: { type: 'blink', range: 38, cooldown: 9 }, icon: { shape: 'soldier', glyph: 'star', pips: 2 }, tags: ['direct', 'soldier'] },
  'Absolver', 'Steps out of the air next to whatever it wants dead.');
add('forsworn', 'votive', { tier: 2, domain: 'structure', footprint: 2, cost: { alloy: 500, power: 2000, time: 300 }, hp: 3200, radius: 4, height: 17, vision: 50, special: { type: 'spawner', def: 'forsworn_penitent', every: 24, max: 6 }, icon: { shape: 'objective', glyph: 'eye', pips: 2 }, tags: ['objective'] },
  'Votive Spire', 'Falls from orbit and opens. Soldiers walk out until it is broken.');
add('forsworn', 'hierarch', { tier: 3, domain: 'land', legs: true, experimental: true, cost: { alloy: 9000, power: 90000, time: 9000 }, hp: 46000, regen: 0, speed: 4.6, accel: 4, turnRate: 0.7, radius: 9, height: 34, vision: 90, radar: 120,
  weapons: [W('gaze', { kind: 'beam', damage: 720, reload: 0, range: 62, speed: 0, splash: 4, turretRate: 0.75, dps: true }), W('choir', { kind: 'needle', damage: 55, splash: 3, reload: 2.4, salvo: 6, salvoGap: 0.08, range: 70, speed: 120, targets: 'both', turretRate: 3 }), W('tread', { kind: 'stomp', damage: 900, splash: 12, reload: 4, range: 13, speed: 0, turret: false })],
  deathBlast: { damage: 2400, radius: 40 }, icon: { shape: 'experimental', glyph: 'eye', pips: 3 }, tags: ['experimental', 'direct', 'soldier', 'boss'] },
  'Hierarch', 'An experimental soldier. One person, remade for thirty years.');

// ------------------------------------------------------------------ who builds what (roles, resolved per faction)
const T1S = ['extractor1', 'power1', 'landfac1', 'airfac1', 'radar', 'pd1', 'aa1', 'storeA', 'storeP'];
const T2S = ['power2', 'pd2', 'shield2', 'arty2'];
const BUILDS = {
  marshal: T1S, engineer: T1S, engineer2: [...T1S, ...T2S],
  landfac1: ['engineer', 'scout', 'raider', 'tank', 'arty', 'aa'], landfac2: ['engineer', 'scout', 'raider', 'tank', 'arty', 'aa', 'engineer2', 'heavy', 'rocket', 'warden'],
  airfac1: ['engineer', 'airscout', 'interceptor', 'bomber'], airfac2: ['engineer', 'airscout', 'interceptor', 'bomber', 'engineer2', 'gunship'],
};
// Def ids this unit can build. `unlocked` is the player's Set of extra def ids (Daybreaker arrives that way).
// With 'all' in it (a cheat, sim/cheats.js) every builder and every factory knows what the best of its kind knows.
const BEST = { marshal: 'engineer2', engineer: 'engineer2', landfac1: 'landfac2', airfac1: 'airfac2' };
export function buildList(def, unlocked) {
  if (unlocked?.has('all') && BUILDS[def.role]) {
    const giants = def.domain === 'structure' ? [] : Object.keys(DEFS).filter(id => DEFS[id].experimental && DEFS[id].faction === def.faction);
    return [...BUILDS[BEST[def.role] || def.role].map(r => `${def.faction}_${r}`), ...giants];
  }
  const l = (BUILDS[def.role] || []).map(r => `${def.faction}_${r}`);
  if (unlocked && (def.role === 'marshal' || def.role === 'engineer2')) for (const id of unlocked) if (DEFS[id] && DEFS[id].experimental) l.push(id);
  return l;
}
export const ABILITIES = {
  breach: { id: 'breach', name: 'Breach shot', key: 'O', desc: 'One overcharged shell. Cripples or destroys a tier 2 unit.', power: 2400, cooldown: 12, damage: 1500, splash: 6, range: 44, speed: 110 },
};
// How much of a building still stands in its own ruins, for whoever raises the same one there again. Thick walls and simple
// machines leave more behind than masts, glass and long barrels.
export const RUINS = {
  extractor1: 0.5, extractor2: 0.4, power1: 0.5, power2: 0.35, storeA: 0.5, storeP: 0.45, landfac1: 0.45, landfac2: 0.4, airfac1: 0.45, airfac2: 0.4,
  radar: 0.3, pd1: 0.5, pd2: 0.45, aa1: 0.4, arty2: 0.3, shield2: 0.3,
};
export const ROLE_LIST = Object.keys(ROLES);
export const isBuilder = d => !!d.build && d.domain !== 'structure';
export const isStructure = d => d.domain === 'structure';
export const dps = d => d.weapons.reduce((s, w) => s + (w.dps ? w.damage : w.damage * w.salvo / Math.max(0.1, w.reload)), 0);
// Adjacency: what touching a structure gives its neighbour.
export const ADJACENCY = { power1: { buildPowerCost: 0.05, upkeep: 0.05, max: 0.3 }, power2: { buildPowerCost: 0.12, upkeep: 0.12, max: 0.3 }, storeA: { extract: 0.12, max: 0.48 }, storeP: { powerGen: 0.1, max: 0.4 } };
