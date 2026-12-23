// Every chapter happens (switch `chapters`). Hung into the mission, which asks it a few questions and otherwise goes its way:
//   when Quill Point is called, when Harrow leaves his hill, when his second line is beaten, when the sky may open,
//   what a finished step pays, and which piece of growth is named next.
// Only plain data and no closures in here, so that a battle can be put away and taken out again.
import { CHAPTERS } from '../data/chapters.js';
import { TRUCE_CHOICE } from '../data/story.js';
import { clamp, hasTag } from './util.js';
import { SecondLine } from './second-line.js';
import { might } from './ai.js';

const ME = 0, SOLMARK = 'solmark';
const SIGHT = 14;                      // seconds the new place stays lit when Harrow gets there
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Chapters {
  constructor(mission) {
    this.mission = mission; this.sim = mission.sim;
    this.level = { ...(CHAPTERS.level[mission.difficulty] || CHAPTERS.level.marshal), ...(this.sim.tier2 && CHAPTERS.tier2[mission.difficulty]) };
    this.line = new SecondLine(this.sim, mission.varn, this.level);     // waits until he needs it
    this.gateAt = null;                // when the Gate fell
    this.quillAtPeace = null;          // when Quill Point was safe
    this.paid = {};                    // rewards that have been given
    this.words = [];                   // radio lines on their way: { at, id }
    this.shown = false;                // is the new place on the player's list?
    this.lit = false;                  // and has he had a look at the camp?
    this.task = null;                  // the piece of growth on the list: { id, at }
    this.named = {};                   // those that have been there
    this.since = {};                   // how long each has been worth naming
    this.freeAt = 0;                   // when the next may come
    this.rounds = 0;                   // how many old ideas have been said again
    this.assault = null;               // the army at his door: { most, lost }
  }

  soon(seconds, id) { this.words.push({ at: this.sim.time + seconds, id }); }
  text(id) { return CHAPTERS.objectives[id]; }

  // ------------------------------------------------------------ what the mission asks

  /** When Harrow marches on Quill Point: at its hour, or soon after the Gate has fallen. */
  quillAt() {
    const { setup, worksAt } = this.mission, ready = worksAt + 90;
    return Math.max(ready, this.gateAt === null ? setup.relayAttackAt : Math.min(setup.relayAttackAt, this.gateAt + CHAPTERS.gateWait));
  }
  quillSettled() { const m = this.mission; return m.relay ? m.relay.state === 'over' : !m.relayStands(); }
  hasFoundry() { const m = this.mission; return m.count('landfac2') + m.count('airfac2') > 0; }

  truce() { return { ...TRUCE_CHOICE, options: TRUCE_CHOICE.options.map(o => ({ ...o, detail: CHAPTERS.truce[o.id] })) }; }

  /** His flank for the arrival: whoever is nearest of his new line, and he has no others. */
  flank(boss) { const men = this.line.guards().filter(u => !this.line.ai.loaned.has(u.id)); return men.sort((a, b) => dist(a, boss) - dist(b, boss) || a.id - b.id).slice(0, 7); }

  /** Until his line is beaten his Frame cannot fall: he would have nobody left to ask for a truce. */
  keepFrame(frame) {
    if (!frame.dead && this.mission.at('arrival') < 0) frame.hp = Math.max(frame.hp, frame.maxHp * (this.line.on ? CHAPTERS.flight.broken - 0.01 : 0.3));
  }

  /** How much of the Hierarch comes down: more for whoever has built a great army. A Daybreaker counts only in part here too: with all of its worth it brought him up to three times his health. */
  measure() { const { meets, tough, floor = 1 } = this.level; return clamp((this.strength() / meets) ** 2, floor, tough); }

  /** What the others reckon with when they send machines or soldiers, and when the Hierarch looks down. Only a part of a Daybreaker counts, so that it stays worth building. */
  strength() {
    const all = this.mission.balance()[ME], plain = might(this.sim.unitsOf(ME).filter(u => u.def.weapons.length && u.def.speed > 0 && !hasTag(u.def, 'command') && u.def.role !== 'daybreaker'));
    return Math.min(all, plain + (all - plain) * this.level.giant);
  }

  /** Soldiers of the Hierarch for whoever refuses. They were halved because the plans of the Daybreaker came with the truce; whoever took the hill has them anyway. */
  refused() { return this.paid.hill ? CHAPTERS.refused : undefined; }
  /** And how much of Harrow's new army he sets soldiers against: few of them are ever where the fight is, and an ally has to be worth having. */
  ally() { return CHAPTERS.ally; }

  /** Whoever went round the Gate and took the hill first has no such task any more, but breaking it later still counts. */
  gateBroken() { const m = this.mission; return m.isDone('picket') || (this.line.on && m.at('arrival') < 0 && !m.gateGuns.some(id => this.sim.units.has(id))); }

  // ------------------------------------------------------------ twice a second

  tick() {
    const { sim, mission: m, line } = this;
    while (this.words.length && this.words[0].at <= sim.time) m.say(this.words.shift().id);
    if (this.gateAt === null && this.gateBroken()) { this.gateAt = sim.time; if (!line.dug) line.dig(); }       // from now on he knows that the hill may fall
    line.prepare();
    if (this.gateAt !== null && sim.time > this.gateAt + 3) this.pay('gate');                  // a breath later, so that it is read
    if (m.relay?.result === 'saved' && m.relay.helped && m.quillTalks()) { this.quillAtPeace ??= sim.time; if (sim.time > this.quillAtPeace + 3) this.pay('quill'); }
    if (m.goal('daybreaker')) m.progress('daybreaker', m.count('daybreaker'));
    if (m.at('arrival') >= 0) { if (this.task) this.drop(); this.watchLast(); return; }
    if (!line.on) this.watchHill(); else this.watchLine();
    if (m.at('arrival') < 0) { this.grow(); this.watchAssault(); this.hint(); }
  }

  /** The hill is lost when his Frame has had enough or half of his forges are gone, as it always was. */
  watchHill() {
    const { mission: m, sim } = this, { frame, forges, arrival } = m;
    const beaten = !frame || frame.dead || frame.hp < frame.maxHp * (arrival.oskHp + this.tired()) || (forges.most > 0 && forges.now <= forges.most / 2);
    if (beaten) this.fallBack();
    else if (sim.time >= this.clock()) m.arrive('time');
    else if (this.tired() > CHAPTERS.hints.worn) m.say('worn');
  }

  tired() { const { after, over, by } = CHAPTERS.tired; return this.gateAt === null ? 0 : by * clamp((this.sim.time - this.gateAt - after) / over, 0, 1); }

  /** The second at which the sky opens in any case. */
  clock() { const { after, over } = CHAPTERS.tired; return this.line.on ? this.fellBackAt + this.level.clock * (this.line.far ?? 1) : Math.max(this.mission.arrival.latest, this.gateAt === null ? 0 : this.gateAt + after + over + 1); }

  fallBack() {
    const { mission: m, line, sim } = this;
    if (!m.goal('osk')) m.open('osk', this.text('osk'));
    m.settle('osk', 'done');
    m.forget(['force', 'picket']);
    m.enter('second');
    line.start();
    m.say('fallBack');
    this.soon(7, 'secondLine');
    this.soon(24, 'foundPlans');
    this.fellBackAt = sim.time;
  }

  watchLine() {
    const { mission: m, line, sim } = this, gone = sim.time - this.fellBackAt;
    if (!this.shown && gone >= 7) { this.shown = true; m.open('line', { ...this.text('line'), marker: line.place }); }
    if (gone >= 18) this.pay('hill');
    if (line.campAt !== null && !this.lit) { this.lit = true; sim.intel.lights.push({ owner: ME, x: line.place.x, z: line.place.z, r: 48, until: sim.time + SIGHT }); }
    if (line.strikes) { if (!m.said.has('raid1')) m.said.add('raid1').add('raid1done'); m.say('strikeOne'); }       // nobody calls this the first light walkers
    if (line.columns > 1) m.say(`column${line.columns}`);
    const late = sim.time > this.clock(), broken = !line.beaten && line.broken();
    if (!line.beaten && (late || broken)) {
      line.beaten = true;
      if (broken) m.progress('line', 1);                                    // the clock alone breaks nothing: then it stays on the list until the truce is answered
      if (this.goodToGo() || late) { m.arrive('line'); return; }
      m.varn.stage = 'parley'; m.holdFire(true);                            // he has had enough, and the sky is not there yet
      if (!this.hasFoundry()) { m.say('beaten'); if (!m.goal('tier2')) this.name('tier2'); }
    } else if (line.beaten && (late || this.goodToGo())) m.arrive('line');               // the clock is the net here too: a battle has to come to its end
  }
  /** Whoever refused the truce is left to bleed with Harrow for a while. With nothing left of Harrow there is nothing to watch, and nobody watches for ever. */
  watchLast() {
    const { mission: m, sim, line } = this, f = m.frame, { comes, watches } = CHAPTERS;
    if (m.phase !== 'stand' || m.truce !== 'refuse' || m.walking || m.walkAt <= sim.time + comes) return;
    if (sim.time < m.phaseAt + watches && ((f && !f.dead) || line.men().length > 3)) return;
    m.walkAt = sim.time + comes; m.say('seenEnough');
  }
  /** Quill Point is settled one way or the other, and better machines have had their chance. */
  goodToGo() { return this.quillSettled() && (this.hasFoundry() || this.sim.time >= CHAPTERS.tierBy); }

  // ------------------------------------------------------------ a word in a long silence

  /** An army that went up to him and did not come back deserves a word, as it does at the Gate. */
  watchAssault() {
    const { mission: m, sim, line } = this, door = line.on ? line.place : this.gateAt !== null ? sim.map.zones.varnBase : null;
    if (!door || line.beaten) { this.assault = null; return; }
    const there = sim.query(door.x, door.z, 90, u => u.owner === ME && u.def.speed > 0 && u.def.weapons.length > 0).length, { lost } = sim.players[ME].stats, a = this.assault;
    if (!a) { if (there >= 8) this.assault = { most: there, lost }; return; }
    a.most = Math.max(a.most, there);
    if (there > a.most / 4) return;
    this.assault = null;
    if (lost - a.lost >= a.most * 0.6) m.nudge('wiped');
  }

  hint() {
    const { mission: m, sim, line } = this, { from, silence, again, sky, hill, gate, line: camp } = CHAPTERS.hints;
    if (line.beaten || m.relay?.state === 'fight' || m.at('relay') < 0) return;
    if ((this.gateAt !== null || line.on) && sim.time > this.clock() - sky) { m.say('sky'); return; }
    if (sim.time < from || sim.time - m.newsAt < silence) return;
    const ideas = (line.on ? camp : this.gateAt !== null ? hill : [...m.advice(), ...gate]).filter(id => this.helps(id)), next = ideas.find(id => !m.said.has(id));
    if (next) m.say(next);
    else if (this.gateAt === null && ideas.length && sim.time - m.newsAt >= again) { m.nudge(ideas[this.rounds++ % ideas.length]); m.newsAt = sim.time; }
  }
  helps(id) {
    const { mission: m, sim } = this, giant = m.count('daybreaker'), f = m.frame, { ai } = this.line;
    if (id === 'mend') return !!f && !f.dead && f.hp > f.maxHp * 0.6 && ai.own().filter(u => u.def.build && u.def.speed && u !== f).length > 1;
    if (id === 'build') return !giant && !sim.unitsOf(ME).some(u => u.def.role === 'daybreaker');
    if (id === 'bring') return giant > 0;
    if (id === 'reach') return m.count('rocket') < 3;
    if (id === 'ships') return m.count('gunship') > 0;
    return this.gateAt !== null || m.stillTrue(id);
  }

  // ------------------------------------------------------------ steps pay

  pay(id) {
    if (this.paid[id]) return;
    this.paid[id] = true;
    const { sim, mission: m } = this, p = sim.players[ME], [title, text] = CHAPTERS.gifts[id], gift = CHAPTERS.reward[id];
    if (id === 'gate') p.grant = { ...gift };
    if (id === 'quill') this.flyIn(gift);
    if (id === 'hill') { p.unlocked.add(`${SOLMARK}_daybreaker`); m.open('daybreaker'); }
    sim.emit({ t: 'reward', id, title, text });
  }

  /** They start at the relay and come to the Marshal, where they are found. */
  flyIn(list) {
    const { sim, mission: m } = this, at = m.relay.relay, to = m.marshal() || sim.map.zones.playerBase, ids = [];
    let n = 0;
    for (const [role, count] of list) for (let i = 0; i < count; i++, n++) ids.push(sim.spawn(`${SOLMARK}_${role}`, ME, at.x + 10 + n * 12, at.z + 14, 2.6).id);
    sim.issue({ type: 'move', owner: ME, units: ids, x: to.x + 24, z: to.z - 26 });
  }

  // ------------------------------------------------------------ growth, named in time

  /** Is it worth naming, and is nobody on it yet? */
  worth(id) {
    const { mission: m, sim } = this, own = sim.unitsOf(ME), has = role => own.some(u => u.def.role === role), under = role => own.some(u => u.upgrading !== null && u.def.role === role);
    if (id === 'deep') return !has('extractor2') && !under('extractor1') && m.at('column') > 0 && this.shelfTaken(own);
    if (id === 'tier2') return !has('landfac2') && !has('airfac2') && !under('landfac1') && !under('airfac1') && (m.goal('force')?.state === 'active' || this.gateAt !== null) && sim.time > 150;
    return this.hasFoundry() && !has('power2') && !own.some(u => u.orders.some(o => o.type === 'build' && o.def === `${SOLMARK}_power2`));
  }
  /** Every seam of the home shelf carries a drill of ours. */
  shelfTaken(own) {
    const { sim } = this, home = sim.map.seams.filter(s => s.zone === 'playerBase');
    return own.filter(u => u.built >= 1 && hasTag(u.def, 'extractor') && home.some(s => dist(s, u) < 4)).length >= home.length;
  }
  have(id) { const m = this.mission; return id === 'deep' ? m.count('extractor2') : id === 'tier2' ? m.count('landfac2') + m.count('airfac2') : m.count('power2'); }

  grow() {
    const { mission: m, sim } = this, { grace, patience, apart } = CHAPTERS.growth, now = sim.time;
    if (this.task) {
      const { id, at } = this.task;
      if (m.progress(id, this.have(id))) { this.task = null; this.freeAt = now + apart; }
      else if (id !== 'tier2' && now - at > patience) this.drop();       // the Foundry stays: the story waits for it
      return;
    }
    if (m.relay?.state === 'fight') return;
    for (const id of ['deep', 'tier2', 'helio']) {
      if (this.named[id] || !this.worth(id)) { this.since[id] = null; continue; }
      this.since[id] ??= now;
      if (now - this.since[id] < grace || now < this.freeAt) continue;
      this.name(id);
      return;
    }
  }
  name(id) {
    const m = this.mission;
    if (this.task) this.drop();
    this.named[id] = true; this.task = { id, at: this.sim.time };
    m.open(id, this.text(id)); m.say(id);
  }
  /** Off the list without a word. */
  drop() { this.mission.forget([this.task.id]); this.task = null; this.freeAt = this.sim.time + CHAPTERS.growth.apart; }
}
