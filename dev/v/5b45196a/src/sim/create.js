// Wires a playable game: simulation, opponents, mission script.
import { Sim } from './sim.js';
import { createAI } from './ai.js';
import { Mission } from './mission.js';
import { MISSION1 } from '../data/mission1.js';
export function createGame({ difficulty = 'marshal', setup = MISSION1, cheats = false } = {}) {
  const sim = new Sim({ setup, difficulty, cheats });
  setup.players.forEach((p, i) => { if (p.ai) createAI(sim, i, p.ai, difficulty); });
  new Mission(sim, setup, difficulty);
  return sim;
}
