// Wires a playable game: simulation, opponents, mission script.
import { Sim } from './sim.js';
import { createAI } from './ai.js';
import { Mission } from './mission.js';
import { MISSION1 } from '../data/mission1.js';
/** tuning: openBook of tuning.js for a battle whose numbers may be changed, or nothing. */
export function createGame({ difficulty = 'marshal', setup = MISSION1, cheats = false, tuning = null, dodge = false } = {}) {
  const book = tuning ? tuning() : null, sim = new Sim({ setup, difficulty, cheats, dodge }); sim.tuning = book;
  setup.players.forEach((p, i) => { if (p.ai) createAI(sim, i, p.ai, difficulty); });
  new Mission(sim, setup, difficulty);
  return sim;
}
