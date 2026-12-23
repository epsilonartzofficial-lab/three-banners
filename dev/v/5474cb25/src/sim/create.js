// Wires a playable game: simulation, opponents, mission script.
import { Sim } from './sim.js';
import { createAI } from './ai.js';
import { Mission } from './mission.js';
import { MISSION1 } from '../data/mission1.js';
import { MAPS } from './map.js';
import { Skirmish, skirmishSetup } from './skirmish.js';

/** The mission as this ground wants it: data/mission1.js, with what the plan of the ground puts in other places. */
export function setupFor(map) {
  const own = MAPS[map]?.setup; if (!own) return MISSION1;
  const levels = Object.fromEntries(Object.entries(MISSION1.difficulty).map(([id, level]) => [id, { ...level, ...own.difficulty?.[id] }]));      // a bigger ground may ask for a bigger army
  return { ...MISSION1, ...own, difficulty: levels, players: MISSION1.players.map((p, i) => ({ ...p, ...own.players?.[i] })), spawn: { ...MISSION1.spawn, ...own.spawn }, arrival: { ...MISSION1.arrival, ...own.arrival } };
}

/** map: which ground, see maps/index.js. The battle keeps it: sim.map.id. tuning: openBook of tuning.js for a battle whose numbers may be changed, or nothing.
    skirmish: a battle without the story, see skirmish.js; then difficulty means nothing. */
export function createGame({ difficulty = 'marshal', map = 'first', skirmish = null, setup = skirmish ? skirmishSetup(map, skirmish) : setupFor(map), cheats = false, tuning = null, dodge = false, tier2 = false, chapters = false } = {}) {
  const book = tuning ? tuning() : null, sim = new Sim({ setup, difficulty, cheats, dodge, tier2, map }); sim.tuning = book;
  if (setup.skirmish) { new Skirmish(sim); return sim; }
  setup.players.forEach((p, i) => { if (p.ai) createAI(sim, i, p.ai, difficulty); });
  new Mission(sim, setup, difficulty, { chapters });
  return sim;
}
