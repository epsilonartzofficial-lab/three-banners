// Skirmish: a battle without a story. Everybody starts from nothing but the Frame, and whoever is left has won.
//
//   createGame({ map, skirmish: { players: [{ faction, team?, level?, mind?, start? }], rule, seed } })
//     players  the first one is the person at the screen, the others are computers. level: a key of LEVELS. team: a number, everybody
//              alone if nobody says. mind: his character, a key of MINDS in data/minds.js, else the battle draws one. start: which of the
//              ground's starts, the next free one if not said
//     rule     'frame'  who loses the Frame is out          'all'  who can build nothing any more is out
//
// skirmishSetup() turns that into what Sim calls a setup, all plain data, so a kept battle carries it along. The Skirmish object
// stands where a Mission stands (sim.mission) and answers the same questions: phase, objectives, stats(), no boss, no choice.
import { DEFS, isBuilder } from '../data/units.js';
import { FACTIONS } from '../data/factions.js';
import { BANNERS, LEVELS, RULE } from '../data/skirmish.js';
import { groundOf } from './map.js';
import { createAI } from './ai.js';
import { hasTag } from './util.js';

const FALL = 6;                    // seconds in which the army of whoever is out goes silent
const LAST = 5;                    // seconds between the last blow and the last page

/** Where players may start on this ground: its own list, or the two shelves of the basin. */
export const startsOf = map => map.starts || [map.zones.playerBase, map.zones.varnBase];

export function skirmishSetup(mapId, { players = [], rule = 'frame', seed = 1 } = {}) {
  const map = groundOf(mapId), starts = startsOf(map), mid = { x: map.size / 2, z: map.size / 2 }, taken = new Set();
  const list = players.slice(0, starts.length).map((p, i) => ({ ...p, faction: BANNERS.includes(p.faction) ? p.faction : BANNERS[i % BANNERS.length] }));
  while (list.length < 2) list.push({ faction: list[0]?.faction === 'varn' ? 'solmark' : 'varn' });
  for (const p of list) if (starts[p.start] && !taken.has(p.start)) taken.add(p.start); else delete p.start;
  for (const p of list) if (p.start === undefined) { p.start = starts.findIndex((s, i) => !taken.has(i)); taken.add(p.start); }
  const spawn = {}, named = new Set(list.map(p => p.team).filter(Number.isFinite)); let free = 0;
  const alone = () => { while (named.has(free)) free++; named.add(free); return free; };       // whoever names no team stands alone
  const out = list.map((p, i) => {
    const { x, z } = starts[p.start];
    spawn[i] = [[`${p.faction}_marshal`, x, z, Math.atan2(mid.x - x, mid.z - z)]];
    return { faction: p.faction, human: i === 0, ...(i ? { ai: 'rival', level: LEVELS[p.level] ? p.level : 'marshal', ...(p.mind && { mind: p.mind }) } : null), start: { x, z }, place: p.start, team: Number.isFinite(p.team) ? p.team : alone() };
  });
  if (new Set(out.map(p => p.team)).size < 2) out.forEach((p, i) => { p.team = i; });      // a battle needs two sides
  return { id: 'skirmish', skirmish: true, seed: (seed >>> 0) || 1, rule: RULE[rule] ? rule : 'frame', players: out, spawn };
}

/** Everything of this banner that no factory lists: in a skirmish nobody has to earn it first. */
export const giantsOf = faction => Object.values(DEFS).filter(d => d.experimental && d.faction === faction && FACTIONS[faction] && !FACTIONS[faction].hidden).map(d => d.id);

export class Skirmish {
  constructor(sim) {
    const { setup } = sim;
    this.sim = sim; this.rule = setup.rule;
    this.phase = 'skirmish'; this.objectives = []; this.timers = [];
    this.choice = null; this.truce = null; this.boss = null; this.ending = null; this.words = null;
    this.out = setup.players.map(() => 0);                  // when each of them was beaten, 0 while he plays
    sim.mission = this;
    setup.players.forEach((p, i) => { for (const id of giantsOf(p.faction)) sim.players[i].unlocked.add(id); if (p.ai) createAI(sim, i, p.ai, p.level); });
    sim.controllers.push(this);
    const { goal } = RULE[this.rule], foes = this.foes();
    this.objectives.push({ id: 'win', title: goal.title, detail: goal.detail, primary: true, state: 'active', have: 0, need: foes.length, marker: null });
  }
  foes() { const { players } = this.sim.setup; return players.map((p, i) => i).filter(i => players[i].team !== players[0].team); }
  marshal() { return this.sim.unitsOf(0).find(u => hasTag(u.def, 'command')) || null; }
  ownHealth(def, hp) { return hp; }
  stats() {
    const { built, lost, killed, alloy, reclaimed } = this.sim.players[0].stats;
    return { time: this.sim.time, built, lost, killed, alloy: Math.round(alloy), reclaimed: Math.round(reclaimed), truce: null, words: null, skirmish: { ...this.sim.setup, spawn: undefined } };
  }

  stands(i) {
    const own = this.sim.unitsOf(i);
    return this.rule === 'frame' ? own.some(u => hasTag(u.def, 'command')) : own.some(u => u.built >= 1 && (isBuilder(u.def) || u.def.factory));
  }
  tick() {
    const { sim } = this;
    if (sim.over) return;
    for (let i = 0; i < this.out.length; i++) {
      if (this.out[i]) this.fade(i);
      else if (!this.stands(i)) { this.out[i] = sim.time; sim.players[i].defeated = true; sim.emit({ t: 'beaten', owner: i }); }
    }
    if (this.ending) { if (sim.time >= this.closeAt) { sim.over = this.ending; sim.emit({ t: 'over', result: this.ending }); } return; }
    const foes = this.foes(), down = foes.filter(i => this.out[i]).length, goal = this.objectives[0];
    if (goal.have !== down) { goal.have = down; sim.emit({ t: 'objective', id: goal.id, state: goal.state }); }
    if (this.out[0]) this.end('defeat'); else if (down === foes.length) this.end('victory');
  }
  /** Nobody gives orders any more: his machines go dark one after the other. */
  fade(i) {
    const { sim } = this, left = sim.unitsOf(i); if (!left.length) return;
    const n = Math.max(1, Math.ceil(left.length / Math.max(1, (this.out[i] + FALL - sim.time) * 10)));
    for (const u of left.slice(0, n)) sim.kill(u);
  }
  end(result) {
    const goal = this.objectives[0]; goal.state = result === 'victory' ? 'done' : 'failed';
    this.sim.emit({ t: 'objective', id: goal.id, state: goal.state });
    this.ending = result; this.phase = 'done'; this.closeAt = this.sim.time + LAST;
  }
}
