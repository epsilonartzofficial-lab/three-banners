// The story of "First Light at Saltglass", told by watching the battlefield.
// Words live in data/story.js (and data/mission1.js), numbers in data/mission1.js. This file decides when things happen.
//
// Phases only ever move forward: landing, column, relay, picket, anvil, arrival, stand, done. With `chapters` (sim/chapters.js)
// there is one more: 'second' lies between anvil and arrival, while Harrow holds his second line.
// 'relay' runs from the first finished column until the fight for Quill Point is settled; the army for the Gate is already
// on the list then, so there is always something to do. Anything done ahead of time counts the moment it is asked for.
import { DEFS } from '../data/units.js';
import { TRUCE_CHOICE } from '../data/story.js';
import { splash } from './projectiles.js';
import { clamp, hasTag, isAir } from './util.js';
import { aiOf, might } from './ai.js';
import { CHAPTERS } from '../data/chapters.js';
import { Chapters } from './chapters.js';
import { unseen } from './second-line.js';

const ME = 0, VARN = 1, TIDE = 2, FORSWORN = 3;
const SOLMARK = 'solmark', HARROW = 'varn', LEAGUE = 'tidewright';
const PHASES = ['landing', 'column', 'relay', 'picket', 'anvil', 'second', 'arrival', 'stand', 'done'];

const ANSWER_TIME = 45;               // seconds before silence counts as yes
const REMIND_EVERY = 90;
const TIER2_AT = 540;                 // when Lunn brings up better machines, unless there is a reason to do so earlier
const RISE = 8;                       // seconds the Hierarch needs to get up from one knee; until then he touches nobody
const QUIET = 75;                     // and how long it may be silent during the last fight
const ADVICE = ['rockets', 'counting', 'south', 'shafts'], ADVICE_FROM = 780, SILENCE = 150;   // another idea for whoever has heard nothing new for so long
const WIN_PAUSE = 35, LOSE_PAUSE = 8; // seconds between the last blow and the result screen
const GLOAT = 6.5;                    // and so much more when Corvin has something to say about it
const RELAY_SAVED = 34, RELAY_ALONE = 12, RELAY_LOST = -20;
const RELAY_THANKS = 30;              // and wherever relations stood before, whoever came to help is at least this welcome
const JOIN_AT = 20;                   // relations from which Quill Point sends its wing
const PAN_WAIT = 70, PAN_WAIT_MOST = 200;   // seconds the Hierarch stands in the pan before he walks: he waits for a crowd
const UNHURRIED = 780;                // before this second he is in even less of a hurry
const CROWD = 0.62;                   // and this is one: Solmark's fighting worth as a share of his
const FRAME_FLOOR = 0.4;              // Osk's Frame cannot fall below this share while his question is open
const SPIRES_STANDING = 3;
// When he starts to walk, and again each time he has lost another quarter of his health, soldiers fall in beside him if the
// banners are too strong for a fair fight: the worth of the Forsworn is brought up to this share of everyone standing against
// them, a limited number of soldiers at a time. Whoever is barely holding on gets no more on top, and whoever brought this
// about before second `full` meets fewer of them.
const FURY = { recruit: 0.6, marshal: 0.86, warlord: 1.1, refused: 0.5, first: 24, hurt: 20, later: 6, full: 960 };
// Whoever let the count run out behind an unbroken Gate gave them all the time they wanted: his health and the number of soldiers
// at a time, times this. Sitting still must not be the better plan. Recruits are spared.
const RIPE = { health: 2, soldiers: 2.5 };

// The Varn detachment that marches on Quill Point: a little more than the garrison can handle by itself.
const DETACHMENT = { men: [['tank', 13], ['arty', 4], ['raider', 3]], least: 0.85, most: 1.15 };
const WING = { gunship: 5, interceptor: 4 };
const RESERVE = [['heavy', 4], ['tank', 6], ['arty', 2], ['rocket', 2]];     // what Osk still has behind the mountain
const RESERVE_FLOOR = 2600;           // and the army value below which he sends it; more for newcomers, less for veterans

// marker: a zone or a place of the ground, by its name.
const OBJECTIVES = {
  drills: { title: 'Set two Seam Drills', detail: 'Select the Marshal, pick the Seam Drill and place one on a seam, then the next. It waits its turn.', need: 2, marker: 'firstSeam' },
  power: { title: 'Raise two Sun Tables', detail: 'Drills and factories slow down without power.', need: 2 },
  works: { title: 'Build a Field Works', detail: 'It makes ground units. Beside a Sun Table it runs cheaper.', need: 1 },
  furrows: { title: 'Build six Furrows', detail: 'Queue them in the Field Works.', need: 6 },
  tiller: { title: 'Build a Tiller', detail: 'It builds, helps factories and picks up wrecks.', need: 1 },
  relay: { title: 'Save Quill Point', detail: 'Destroy the Varn column before the relay falls.', need: 1, primary: false, marker: 'relay' },
  force: { title: 'Gather an army', need: 1 },
  picket: { title: 'Break Gravel Gate', detail: 'Destroy the Firing Slits. Flails outrange them.', need: 1, marker: 'picket' },
  osk: { title: 'Beat Osk Harrow', detail: 'Break his Warden Frame or his forges on the Anvil Shelf.', need: 1, marker: 'varnBase' },
  tier2: { title: 'Upgrade a Field Works', detail: 'A Foundry Works builds Ploughshares, Hailseeds and Canopies.', need: 1, primary: false },
  hierarch: { title: 'Bring down the Hierarch', detail: 'One soldier. Bring everything.', need: 1, marker: 'centre' },
  spires: { title: 'Break the Votive Spires', detail: 'Penitents walk out of them until they fall.', need: 1, primary: false },
  daybreaker: { title: 'Build the Daybreaker', detail: 'The Marshal and Masons can build it.', need: 1, primary: false },
};

const EARLY = ['drills', 'power', 'works', 'furrows', 'tiller', 'force', 'picket'];      // nobody asks for these once the sky has opened

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const isGun = u => u.def.weapons.length > 0 && u.def.speed > 0 && !hasTag(u.def, 'command');
const isLine = u => u.built >= 1 && isGun(u) && !isAir(u) && !hasTag(u.def, 'scout') && !hasTag(u.def, 'antiair');

export class Mission {
  constructor(sim, setup, difficultyId, { chapters = false } = {}) {
    this.sim = sim; this.setup = setup;
    this.zones = sim.map.zones; this.places = sim.map.places;     // where things happen belongs to the ground, see maps/first.js
    this.difficulty = setup.difficulty?.[difficultyId] ? difficultyId : 'marshal';
    this.level = { income: 1, wave: 1, hier: 1, pace: 160, first: 225, strike: [30, 12], alone: 1, ...setup.difficulty?.[this.difficulty] };
    this.arrival = setup.arrival;
    this.phase = 'landing';
    this.phaseAt = 0;
    this.objectives = [];
    this.choice = null; this.choiceUntil = null;
    this.truce = null;
    this.boss = null;
    this.timers = [];
    this.said = new Set();
    this.newsAt = 0;                          // when the last line was spoken
    this.assault = null;                      // the army at Gravel Gate: { most, lost }
    this.reminded = {};
    this.short = { power: 0, alloy: 0 };      // how long the player has been out of something
    this.worksAt = null;                      // when the first Field Works stood
    this.relay = null;                        // the fight for Quill Point: { state, ids, size, relay }
    this.quarters = 0;                        // of the Hierarch's health, lost so far
    this.ripe = false;                        // has he come in his own good time?
    this.spires = [];                         // ids of every spire that has landed
    this.ending = null;

    const own = i => sim.unitsOf(i), { zones } = sim.map;
    this.gateGuns = own(VARN).filter(u => u.def.role === 'pd1' && dist(u, zones.picket) < zones.picket.r + 8).map(u => u.id);
    this.frame = own(VARN).find(u => hasTag(u.def, 'command')) || null;
    this.forges = { most: 0, now: 0 };
    this.varn = aiOf(sim, VARN); this.tide = aiOf(sim, TIDE); this.script = aiOf(sim, FORSWORN);
    this.chapters = chapters ? new Chapters(this) : null;       // every chapter happens: a second line, rewards, growth named in time

    sim.mission = this;
    sim.controllers.push(this);
    this.open('drills');
    this.after(9, 'firstWord');
  }

  firstWord() { if (this.phase === 'landing') { this.say('land1'); this.announce('drills'); } }

  stats() {
    const { built, lost, killed, alloy, reclaimed } = this.sim.players[ME].stats;
    return { time: this.sim.time, built, lost, killed, alloy: Math.round(alloy), reclaimed: Math.round(reclaimed), truce: this.truce, words: this.words || null };
  }

  // ------------------------------------------------------------ every tick

  tick() {
    const { sim } = this;
    if (sim.over) return;
    this.runTimers();
    if (this.ending) return;
    if (this.boss && this.boss.dead && this.phase !== 'done') { this.win(); return; }
    if (!this.marshal()) { this.lose(); return; }

    if (this.choice && sim.time >= this.choiceUntil) this.answer(this.choice.id, 'accept');
    this.keepFrameAlive();
    this.watchBoss();
    if (this.relay?.state === 'fight' && this.quillTalks()) sim.intel.stamp(sim.intel.vis[ME], this.relay.relay.x, this.relay.relay.z, 46, 2);   // whoever calls for help shows where it burns
    if (sim.tickNo % 5) return;             // the rest is about seconds, not tenths
    this.countForges();
    this[`in_${this.phase}`]?.();
    this.progress('tier2', this.count('landfac2') + this.count('airfac2'));
    this.chapters?.tick();
    this.watchRelay();
    if (this.at('arrival') < 0) { this.watchVarn(); this.watchSky(); this.advise(); if (!this.chapters) this.watchForArrival(); }
    if (this.holding) this.holdFire(true);  // also for what has just been finished
    this.watchNeighbours();
    this.remind();
  }

  runTimers() {
    const now = this.sim.time;
    if (!this.timers.length || this.timers[0].at > now) return;
    const due = this.timers.filter(t => t.at <= now);
    this.timers = this.timers.filter(t => t.at > now);
    for (const t of due) this[t.run](...t.args);
  }

  /** Calls one of the methods here in so many seconds of game time. By its name, never a function: what waits must fit into a snapshot (snapshot.js). */
  after(seconds, run, ...args) {
    this.timers.push({ at: this.sim.time + seconds, run, args });
    this.timers.sort((a, b) => a.at - b.at);
  }

  /** Below 0: that phase is still ahead. 0: now. Above 0: behind us. */
  at(phase) { return PHASES.indexOf(this.phase) - PHASES.indexOf(phase); }

  enter(phase) {
    if (this.at(phase) >= 0) return;
    this.phase = phase;
    this.phaseAt = this.sim.time;
    this[`begin_${phase}`]?.();
  }

  say(id) {
    if (this.said.has(id)) return;
    this.said.add(id);
    this.newsAt = this.sim.time;
    this.speak(id);
  }

  sayDuring(phase, id) { if (this.phase === phase) this.say(id); }
  /** A word about a task, unless it is done by then. */
  sayIfOpen(goal, id) { if (this.goal(goal)?.state === 'active') this.say(id); }

  /** A line of the campaign goes out by its id, one of this mission's own with its words. */
  speak(id) {
    const own = this.setup.radio?.[id] || (this.chapters && CHAPTERS.radio[id]);
    this.sim.emit(own ? { t: 'comms', id, speaker: own[0], text: own[1] } : { t: 'comms', line: id });
  }

  /** Is it still standing, and still Varn's? */
  stillHis(id) { return this.sim.units.get(id)?.owner === VARN; }
  /** Whoever was taken over (capture.js) is lost to his column like a dead man. */
  handedOver(u) { for (const list of [this.relay?.ids, this.flank]) if (list?.includes(u.id)) list.splice(list.indexOf(u.id), 1); }

  marshal() { return this.sim.unitsOf(ME).find(u => hasTag(u.def, 'command')) || null; }
  count(role, owner = ME) { return this.sim.unitsOf(owner).reduce((n, u) => n + (u.built >= 1 && u.def.role === role ? 1 : 0), 0); }

  // ------------------------------------------------------------ objectives

  goal(id) { return this.objectives.find(o => o.id === id) || null; }
  isDone(id) { return this.goal(id)?.state === 'done'; }

  open(id, extra) {
    if (this.goal(id)) return this.goal(id);
    const { title, detail, need, primary = true, marker: at = null } = { ...OBJECTIVES[id], ...extra }, marker = typeof at === 'string' ? this.zones[at] || this.places[at] : at;
    const o = { id, title, detail, primary, state: 'active', have: 0, need, marker: marker && { x: marker.x, z: marker.z } };
    this.objectives.push(o);
    if (this.sim.time > 0) this.announce(id);
    return o;
  }

  /** Done once, and to be done again. */
  reopen(id) {
    const o = this.goal(id);
    if (!o || o.state === 'active') return;
    o.state = 'active';
    this.announce(id);
  }

  /** Takes unfinished tasks off the list without a word. */
  forget(ids) { this.objectives = this.objectives.filter(o => o.state !== 'active' || !ids.includes(o.id)); }

  announce(id) {
    const o = this.goal(id);
    if (o?.state === 'active') this.sim.emit({ t: 'objective', id, state: 'active' });
  }

  settle(id, state) {
    const o = this.goal(id);
    if (!o || o.state !== 'active') return;
    o.state = state;
    if (state === 'done') o.have = o.need;
    this.sim.emit({ t: 'objective', id, state });
  }

  /** Writes the count of an open objective and closes it when it is reached. True once it is done. */
  progress(id, have) {
    const o = this.goal(id);
    if (!o) return false;
    if (o.state === 'active') {
      o.have = Math.min(have, o.need);
      if (have >= o.need) this.settle(id, 'done');
    }
    return o.state === 'done';
  }

  // ------------------------------------------------------------ landing

  /** The ring on the ground lies on the nearest home seam that has no drill yet. */
  showSeam() {
    const o = this.goal('drills'), { sim } = this, m = this.marshal();
    if (o?.state !== 'active' || !m) return;
    const mine = sim.unitsOf(ME).filter(u => hasTag(u.def, 'extractor')), free = sim.map.seams.filter(s => s.zone === 'playerBase' && !mine.some(u => dist(u, s) < 4));
    const next = free.sort((a, b) => dist(a, this.zones.playerBase) - dist(b, this.zones.playerBase))[0];
    if (next) { o.marker.x = next.x; o.marker.z = next.z; }
  }

  in_landing() {
    const drills = this.count('extractor1') + this.count('extractor2');
    this.showSeam();
    if (!this.progress('drills', drills)) return;
    if (!this.goal('power')) { this.open('power'); this.say('power1'); }
    if (!this.progress('power', this.count('power1') + this.count('power2') * 2)) return;
    if (!this.goal('works')) { this.open('works'); this.say('factory1'); }
    if (this.progress('works', this.count('landfac1') + this.count('landfac2'))) this.enter('column');
  }

  // ------------------------------------------------------------ the first column

  begin_column() {
    this.worksAt ??= this.sim.time;
    this.open('furrows'); this.open('tiller');
    this.after(2, 'say', 'column1');
  }

  in_column() {
    const army = this.count('tank') + this.count('heavy') * 2, hands = this.count('engineer') + this.count('engineer2');
    const a = this.progress('furrows', army), b = this.progress('tiller', hands);
    if (a && b) this.enter(this.relay?.state === 'over' || !this.relayStands() ? 'picket' : 'relay');
  }

  // ------------------------------------------------------------ Quill Point

  relayUnit() { return this.sim.unitsOf(TIDE).find(u => u.def.role === 'relay') || null; }
  relayStands() { return !!this.relayUnit(); }

  begin_relay() { this.askForForce(); }
  in_relay() {
    this.gateProgress();
    if (this.isDone('picket')) this.enter('anvil');
    else if (this.relay?.state === 'over' || !this.relayStands()) this.enter('picket');
  }

  /** The Varn march on the relay. It happens on its own clock, whatever the player is busy with. */
  watchRelay() {
    const { sim } = this, now = sim.time;
    if (!this.relay) {
      if (this.at('arrival') >= 0 || this.worksAt === null || now < (this.chapters ? this.chapters.quillAt() : Math.max(this.setup.relayAttackAt, this.worksAt + 90))) return;
      const relay = this.relayUnit();
      if (!relay || sim.diplomacy.friendly(VARN, TIDE)) { this.relay = { state: 'over' }; return; }
      this.sendDetachment(relay);
      return;
    }
    const r = this.relay;
    if (r.state === 'over') return;
    const men = r.ids.map(id => sim.units.get(id)).filter(Boolean);
    if (r.state === 'march') {
      // with chapters whoever meets them on their way there hears at once what they were after
      const met = !!this.chapters && men.length && (men.length < r.size || men.some(u => now - u.lastHit < 2));
      if (met && sim.unitsOf(ME).some(u => u.def.weapons.length && u.built >= 1 && men.some(v => dist(u, v) < 70))) r.helped = true;
      if (met || men.some(u => dist(u, r.relay) < 140) || this.quillIsHurt()) this.callForHelp(r);
      else if (!men.length) { r.helped = true; this.endRelay('saved'); return; }       // caught on the road
    }
    if (r.relay.dead) { this.endRelay('lost'); return; }
    if (r.state === 'fight') {
      if (sim.unitsOf(ME).some(u => u.def.weapons.length && u.built >= 1 && dist(u, r.relay) < 120)) r.helped = true;
      if (!this.quillTalks()) this.settle('relay', 'failed');            // whoever turns on them in the middle of it has not come to help
      this.progress('relay', r.size - men.length);
      if (men.length <= Math.floor(r.size * 0.2) || now - r.calledAt > 260) { this.endRelay('saved'); return; }
    }
    if (sim.tickNo % 15 === 0) this.driveDetachment(r, men);
  }

  sendDetachment(relay) {
    const { sim } = this, { men, least, most } = DETACHMENT, from = this.places.march, share = clamp(this.level.wave, least, most), ids = [];
    // the hill may be ours by now, or our army still stands at the Gate, and nobody appears in front of our guns
    const seen = () => [[-9, -6], [9, -6], [-9, 24], [9, 24], [0, 9]].some(([x, z]) => sim.intel.vis[ME][sim.map.cellOf(from.x + x, from.z + z)] === 2);
    const at = this.chapters && (this.chapters.line.on || seen()) ? unseen(sim, from, 40) : null;
    let n = 0;
    for (const [role, count] of men) {
      for (let i = Math.round(count * share); i--;) {
        const u = sim.spawn(`varn_${role}`, VARN, at ? at[n].x : from.x + (n % 4) * 6 - 9, at ? at[n].z : from.z + Math.floor(n / 4) * 6 - 6, -1.6);
        n++;
        if (u) { ids.push(u.id); this.varn?.loaned.add(u.id); }
      }
    }
    this.relay = { state: 'march', ids, size: ids.length, relay, helped: false, calledAt: 0 };
    sim.diplomacy.set(HARROW, LEAGUE, Math.min(-70, sim.diplomacy.value(HARROW, LEAGUE)), 'Varn marched on Quill Point');
  }

  /** Mortars on the towers first and on the relay after that, everyone else between them and the garrison. */
  driveDetachment(r, men) {
    const { sim } = this, order = (type, units, extra) => units.length && sim.issue({ type, owner: VARN, units: units.map(u => u.id), ...extra });
    const guns = men.filter(u => hasTag(u.def, 'indirect')), line = men.filter(u => !hasTag(u.def, 'indirect')), at = r.relay;
    const tower = sim.unitsOf(TIDE).find(u => u.def.role === 'pd1' && u.built >= 1 && dist(u, at) < 40), aim = tower || at;
    if (sim.intel.level(VARN, aim) >= 1) order('attack', guns.filter(u => dist(u, aim) < 92 && u.orders[0]?.target !== aim.id), { target: aim.id });
    order('attackMove', guns.filter(u => !u.orders.length), { x: at.x, z: at.z });
    order('attackMove', line.filter(u => !u.orders.length), { x: at.x + 12, z: at.z + 6 });
  }

  quillIsHurt() { return this.sim.unitsOf(TIDE).some(u => u.def.domain === 'structure' && u.built >= 1 && u.hp < u.maxHp * 0.97 && this.sim.time - u.lastHit < 5); }

  /** Is anybody at Quill Point still on speaking terms with Solmark? */
  quillTalks() { return this.relayStands() && this.sim.diplomacy.value(SOLMARK, LEAGUE) > -50; }
  /** And would they send aircraft? */
  quillHelps() { return this.relayStands() && this.sim.diplomacy.value(SOLMARK, LEAGUE) >= JOIN_AT; }

  callForHelp(r) {
    r.state = 'fight'; r.calledAt = this.sim.time;
    if (!this.quillTalks()) return;
    this.sim.diplomacy.ceasefire(SOLMARK, LEAGUE, 300);        // nobody counts stray shells while there is a relay to save
    this.open('relay', { need: Math.max(1, r.size - Math.floor(r.size * 0.2)) });
    this.say('relayCall');
    this.after(9, 'relayWord');
  }
  relayWord() { if (this.relay?.state === 'fight') this.say('relayLunn'); }

  endRelay(result) {
    const { diplomacy } = this.sim, r = this.relay, value = diplomacy.value(SOLMARK, LEAGUE);
    r.result = result;
    diplomacy.ceasefire(SOLMARK, LEAGUE, 20);
    if (value <= -50) { this.settle('relay', 'failed'); this.dropRelay(); return; }      // at war with Solmark they fought for themselves
    if (!this.goal('relay')) this.open('relay');
    if (result === 'saved') {
      this.settle('relay', 'done');
      if (r.helped) diplomacy.set(SOLMARK, LEAGUE, Math.max(RELAY_THANKS, value + RELAY_SAVED), 'You came to Quill Point');
      else diplomacy.adjust(SOLMARK, LEAGUE, RELAY_ALONE, 'Quill Point held by itself');
      this.say(r.helped ? 'relaySaved' : 'relayHeld');
    } else {
      this.settle('relay', 'failed');
      this.say('relayLost');
      diplomacy.adjust(SOLMARK, LEAGUE, RELAY_LOST, 'Quill Point fell');
    }
    this.dropRelay();
  }

  dropRelay() {
    const { diplomacy } = this.sim, r = this.relay;
    r.state = 'over';
    // both sides go back to glaring at each other; what is left of the column rejoins Harrow
    if (diplomacy.value(HARROW, LEAGUE) < -45) diplomacy.set(HARROW, LEAGUE, -45, 'Varn pulled back from Quill Point');
    for (const id of r.ids) this.varn?.loaned.delete(id);
    const left = r.ids.filter(id => this.sim.units.has(id));
    if (left.length) this.sim.issue({ type: 'move', owner: VARN, units: left, ...this.places.walkOff });
  }

  // ------------------------------------------------------------ Gravel Gate

  /** Six Furrows would walk into the Gate and stay there. First of all Lunn wants an army, and says how big. */
  askForForce() {
    const [furrows, flails] = this.level.strike;
    if (this.goal('force')) return;
    this.open('force', { need: furrows + flails, detail: `${furrows} Furrows and ${flails} Flails will do. A Ploughshare or a Hailseed counts for three.` });
    this.after(3, 'sayIfOpen', 'force', 'force');
  }

  /** Puts the Gate on the list. Harrow's column at Quill Point may still be on the road then. */
  askForGate() {
    if (this.goal('picket')) return;
    this.open('picket', { need: Math.max(1, this.gateGuns.length) });
    this.after(3, 'sayIfOpen', 'picket', 'picket1');
  }

  /** The Gate comes after the army, but whoever goes there sooner is not held up. */
  gateProgress() {
    const { gateGuns, sim } = this, broken = gateGuns.filter(id => !this.stillHis(id)).length;       // a gun that is ours now is no gun of his
    const army = sim.unitsOf(ME).filter(isLine), there = army.filter(u => dist(u, this.zones.picket) < 80).length;
    const have = army.reduce((n, u) => n + (u.def.tier > 1 ? 3 : 1), 0), ready = this.progress('force', have);
    if (ready || broken || !gateGuns.length || there >= 5) this.askForGate();
    this.progress('picket', gateGuns.length ? broken : 1);
    if (this.isDone('picket')) this.forget(['force']);
    this.watchAssault(there, have);
  }

  /** An army that went to the Gate and did not come back deserves a word, and the next idea. */
  watchAssault(there, have) {
    const { lost } = this.sim.players[ME].stats;
    if (!this.assault) { if (there >= 5) this.assault = { most: there, lost }; return; }
    const a = this.assault;
    a.most = Math.max(a.most, there);
    if (there > a.most / 4) return;
    this.assault = null;
    if (lost - a.lost < a.most * 0.6 || this.isDone('picket')) return;       // they walked home, or through
    this.nudge('gateWiped');
    if (have < (this.goal('force')?.need || 0)) this.reopen('force');      // the reserve at home may be army enough
    this.after(12, 'offerTier2');
  }

  offerTier2() {
    if (this.goal('tier2') || this.at('arrival') >= 0 || this.chapters) return;            // chapters name it themselves, one task at a time
    this.open('tier2');
    if (!this.count('landfac2')) this.say('tier2');
  }

  begin_picket() { this.askForForce(); this.in_picket(); }
  in_picket() {
    this.gateProgress();
    if (this.isDone('picket')) this.enter('anvil');
  }

  // ------------------------------------------------------------ the Anvil Shelf

  begin_anvil() {
    this.after(1, 'say', 'picketDone');
    this.after(10, 'sayDuring', 'anvil', 'anvil1');
    this.after(26, 'offerTier2');
    this.open('osk', this.chapters?.text('osk'));
  }

  countForges() {
    const now = this.sim.unitsOf(VARN).filter(u => u.def.factory && u.built >= 1).length;
    this.forges.now = now;
    this.forges.most = Math.max(this.forges.most, now);
  }

  watchForArrival() {
    const { frame, forges, arrival, sim } = this;
    if (frame && !frame.dead && frame.hp < frame.maxHp * arrival.oskHp) this.arrive('osk');
    else if (frame && frame.dead) this.arrive('frame');
    else if (forges.most > 0 && forges.now <= forges.most / 2) this.arrive('forges');
    else if (sim.time >= arrival.latest) this.arrive('time');
  }

  // ------------------------------------------------------------ the arrival

  arrive(why) {
    if (this.at('arrival') >= 0) return;
    this.arrivedBecause = why;
    this.ripe = why === 'time' && this.level.hier >= 1 && this.gateGuns.length > 0 && this.gateGuns.every(id => this.stillHis(id));
    if (this.relay?.state === 'fight') this.endRelay(this.relay.relay.dead ? 'lost' : 'saved');
    else if (this.relay?.state === 'march') this.dropRelay();
    this.forget(EARLY);                                 // the Gate has other things to worry about now
    this.enter('arrival');
    this.open('hierarch');
    if (why === 'osk' || why === 'forges' || why === 'line') this.say('oskHurt');
    this.say('hum2');
    if (this.varn) this.varn.stage = 'parley';
    const at = 6 + (this.said.has('oskHurt') ? 7 : 0);      // Osk is heard out, and so is the counting
    this.after(at, 'skyOpens');
    this.after(at + 2.7, 'land');
    this.after(at + 6, 'flankSets');
    this.after(at + 15, 'say', 'arrival3');
    this.after(at + 31, 'gunsDown');
    this.after(at + 37, 'ask');
  }
  skyOpens() { const { x, z } = this.arrival.drop; this.sim.emit({ t: 'cine', name: 'arrival', x, z }); this.say('arrival1'); }
  flankSets() { this.say('arrival2'); this.sendFlank(); }
  gunsDown() { this.say('arrival4'); this.holdFire(true); }

  /** What the difficulty, and a gate nobody disturbed, make of the health in his data. */
  /** What a machine with numbers of its own has, when all of its kind have `hp`. */
  ownHealth(def, hp) { return def === this.boss?.def ? this.bossHealth(hp) : this.chapters?.line.state === 'camp' && def === this.frame?.def ? this.chapters.line.plate(hp) : hp; }
  bossHealth(hp) { return Math.round(hp * this.level.hier * (this.ripe ? RIPE.health : 1) * (this.swell ?? 1)); }

  /** He comes down. Everything close to the spot is thrown over. */
  land() {
    const { sim } = this, { drop, retinue } = this.arrival, base = DEFS.forsworn_hierarch;
    sim.diplomacy.revealed = true;
    const boss = this.drop('forsworn_hierarch', drop.x, drop.z, 2.4, 20, 900);
    if (!boss) return;
    // his health is set by the difficulty, on a def of his own so that every bar and rule agrees
    this.swell = this.chapters?.measure() ?? 1;                  // measured once: he does not grow while he stands here
    sim.setDef(boss, { ...base, hp: this.bossHealth(base.hp) });
    boss.hp = boss.maxHp;
    this.boss = boss;
    // he gets up, looks round, and stands where he is until Corvin Ash has said who he was
    if (this.script) this.script.march = { x: boss.x, z: boss.z, wait: true };
    this.stand('hold');
    this.after(RISE, 'stand', 'fire');
    this.after(25, 'hunt');
    let n = 0;
    const total = retinue.reduce((s, [, count]) => s + count, 0);
    for (const [defId, count] of retinue) for (let i = 0; i < count; i++, n++) {
      const a = n / total * Math.PI * 2 + 0.4, r = 22 + (n % 2) * 8;
      this.after(3 + n * 0.45, 'fallIn', defId, a, r);
    }
  }
  stand(stance) { if (!this.boss.dead) this.sim.issue({ type: 'stance', owner: FORSWORN, units: [this.boss.id], stance }); }
  hunt() { if (this.phase === 'arrival' && this.script) this.script.march = { ...this.places.hunt, hunt: true }; }
  /** One soldier comes down beside him. */
  fallIn(defId, a, r) {
    const { boss } = this, u = this.drop(defId, boss.x + Math.sin(a) * r, boss.z + Math.cos(a) * r, a, 5, 60);
    if (u) this.script?.retinue.add(u.id);
  }
  /** The same, called for: nobody comes to a dead man. */
  answerHim(defId, a, r) { if (!this.boss.dead) this.fallIn(defId, a, r); }

  /** Something falls out of the sky and stands up. */
  drop(defId, x, z, h, radius, damage) {
    const { sim } = this, u = sim.spawn(defId, FORSWORN, x, z, h);
    if (!u) return null;
    sim.emit({ t: 'dropImpact', x: u.x, y: u.y, z: u.z, defId });
    splash(sim, u.x, u.y, u.z, radius + u.def.radius, damage, { attacker: u, owner: FORSWORN, except: u, hits: 'land' });
    return u;
  }

  /** Harrow throws whoever stands near the Gate at him. They do not come back. */
  sendFlank() {
    const { sim, varn, boss } = this;
    if (!boss || boss.dead) return;
    const moved = this.chapters?.line.on, near = moved ? this.chapters.flank(boss) : varn ? varn.pool().filter(u => dist(u, this.zones.picket) < 90).slice(0, 8) : [];
    if (!moved) for (let i = near.length; i < 6; i++) {
      const u = sim.spawn(i % 5 === 4 ? 'varn_arty' : 'varn_tank', VARN, this.places.flank.x + (i % 3) * 6, this.places.flank.z + Math.floor(i / 3) * 7, -0.8);
      if (u) near.push(u);
    }
    for (const u of near) varn?.loaned.add(u.id);
    this.flank = near.map(u => u.id);
    sim.issue({ type: 'attackMove', owner: VARN, units: this.flank, x: boss.x, z: boss.z });
  }

  /** While the question hangs in the air the Third Column shoots only at those who shoot at it. */
  holdFire(on) {
    this.holding = on;
    const ids = this.sim.unitsOf(VARN).filter(u => !on || u.stance === 'fire').map(u => u.id);
    if (ids.length) this.sim.issue({ type: 'stance', owner: VARN, units: ids, stance: on ? 'return' : 'fire' });
  }

  ask() {
    if (this.truce || this.choice) return;
    this.choice = this.chapters?.line.on ? this.chapters.truce() : TRUCE_CHOICE;
    this.choiceUntil = this.sim.time + ANSWER_TIME;
    this.sim.emit({ t: 'choice', id: this.choice.id });
  }

  /** From the arrival until the answer his Frame may burn but not fall: he is the one asking. */
  keepFrameAlive() {
    const { frame } = this;
    if (this.chapters && frame) this.chapters.keepFrame(frame);
    if (this.phase !== 'arrival' || !frame || frame.dead) return;
    frame.hp = Math.max(frame.hp, frame.maxHp * FRAME_FLOOR);
  }

  /** The player's answer, or silence. Returns false for anything that is not an open question. */
  answer(id, option) {
    if (!this.choice || id !== this.choice.id || !this.choice.options.some(o => o.id === option)) return false;
    this.choice = null; this.choiceUntil = null;
    this.truce = option;
    const { diplomacy } = this.sim;
    for (const u of this.flank || []) this.varn?.loaned.delete(u);
    this.holdFire(false);
    for (const id of ['osk', 'line']) this.settle(id, option === 'accept' || !this.frame || this.frame.dead ? 'done' : 'failed');
    if (option === 'accept') {
      // friends from this moment on, whatever is still in the air
      diplomacy.set(SOLMARK, HARROW, Math.max(24, diplomacy.value(SOLMARK, HARROW) + 70), 'Truce at Saltglass');
      diplomacy.ceasefire(SOLMARK, HARROW, 10);
      if (diplomacy.value(HARROW, LEAGUE) < 0) diplomacy.set(HARROW, LEAGUE, 0, 'Both turned on the Forsworn');
      this.say('truceYes');
      if (this.varn) this.varn.stage = 'stand';
      this.raiseReserve();
      this.after(12, 'sharePlans');
    } else {
      diplomacy.set(SOLMARK, HARROW, -100, 'Truce refused');
      this.say('truceNo');
      if (this.varn) { this.varn.stage = 'war'; this.varn.nextAttack = Math.max(this.varn.nextAttack, this.sim.time + 110); }
    }
    this.enter('stand');
    return true;
  }

  /** However badly the shelf was beaten, there is something left behind the mountain to keep his word with. */
  raiseReserve() {
    const { sim } = this, army = sim.unitsOf(VARN).filter(u => isGun(u) && !isAir(u)).reduce((s, u) => s + u.def.cost.alloy, 0);
    const line = RESERVE.flatMap(([role, count]) => Array(count).fill(`varn_${role}`));
    let missing = RESERVE_FLOOR / this.level.hier - army;
    if (this.chapters?.line.on) { this.chapters.line.reserve(line, missing); return; }
    for (let n = 0; missing > 0 && n < 40; n++) {
      const id = line[n % line.length];
      sim.spawn(id, VARN, this.places.reserve.x + (n % 4) * 7, this.places.reserve.z + Math.floor(n / 4) * 7, -0.9);
      missing -= DEFS[id].cost.alloy;
    }
  }

  sharePlans() {
    const p = this.sim.players[ME], { alloy, power } = this.setup.gift;
    p.alloy += alloy; p.power += power;
    if (this.chapters?.paid.hill) { this.say('shipment'); return; }                 // the plans were found on the hill
    p.unlocked.add('solmark_daybreaker');
    this.say(this.quillHelps() ? 'daybreaker' : 'plates');
    if (this.phase === 'stand') this.open('daybreaker');
  }

  // ------------------------------------------------------------ the stand

  begin_stand() {
    const { sim } = this;
    if (this.script) this.script.march = { x: this.zones.centre.x, z: this.zones.centre.z, wait: true };
    // Lunn needs until about here to explain the Daybreaker
    this.after(24, 'callSuri');
    this.after(33, 'nextSpire');
    // whoever got here early finds him patient: there has been no time to build anything yet
    // and so do newcomers, while veterans hardly have time to turn round
    // and a marshal who stands alone is left in peace the longest, because nothing else would give him a chance
    this.calm = (this.truce === 'refuse' ? this.level.alone : 1) / this.level.hier;
    if (this.ripe) this.after(6, 'say', 'ripe');
    this.patience = Math.max(0, UNHURRIED - sim.time) * 0.6;
    this.walkAt = sim.time + PAN_WAIT_MOST * this.calm + this.patience;
    this.walking = false;
  }

  in_stand() {
    const { boss, script, sim } = this;
    if (!boss) return;
    if (this.goal('daybreaker')) this.progress('daybreaker', this.count('daybreaker'));
    this.progress('spires', this.spires.filter(id => !sim.units.has(id)).length);
    this.encourage();
    if (!script) return;
    // he listens until there is somebody worth walking to, then goes where the Marshal is; hurt him and he goes at once
    if (!this.walking) {
      const crowd = sim.time > this.phaseAt + PAN_WAIT * this.calm + this.patience && this.balance()[ME] > might([boss]) * CROWD * this.calm;
      if (crowd) this.walkAt = sim.time;
      if (sim.time < this.walkAt && boss.hp > boss.maxHp * 0.86) return;
      this.walking = true;
      this.callSoldiers(FURY.first);
    }
    const m = this.marshal(), at = m || this.zones.playerBase;
    if (!script.march || script.march.wait || dist(script.march, at) > 26) script.march = { x: at.x, z: at.z };
  }

  /** The last fight can take a while. Nobody should have to sit through it in silence. */
  encourage() {
    const now = this.sim.time;
    if (now - Math.max(this.newsAt, this.phaseAt) < QUIET) return;
    const spires = this.spires.some(id => this.sim.units.has(id));
    const lines = this.truce === 'accept' ? ['standFocus', 'standOsk', 'standSpires', 'standNames'] : [...(this.wingSize ? [] : ['aloneBuild']), 'aloneLure', 'standSpires', 'standFocus'];
    const next = lines.find(id => !this.said.has(id) && (id !== 'standSpires' || spires) && (id !== 'standNames' || this.quillTalks()));
    if (next) this.say(next);
  }

  /** Quill Point's answer depends on what the player did for it, or to it. */
  callSuri() {
    const { sim } = this;
    if (this.phase !== 'stand') return;
    if (!this.quillHelps()) {
      const strangers = !this.relay?.result && sim.diplomacy.value(SOLMARK, LEAGUE) > -20;      // she never asked, and nobody did her any harm
      this.say(!this.relayStands() ? 'quillSilent' : strangers ? 'suriNeutral' : 'suriStays');
      return;
    }
    this.say('suriJoins');
    const share = sim.diplomacy.allied(ME, TIDE) ? 1.6 : 1;         // allies send everything that flies
    let n = 0;
    for (const role in WING) for (let i = Math.round(WING[role] * share); i--; n++) {
      const u = sim.spawn(`tidewright_${role}`, TIDE, this.places.suri.x + (n % 3) * 12, this.places.suri.z + Math.floor(n / 3) * 11, 1);
      if (u) this.tide?.wing.add(u.id);
    }
    this.wingSize = n;
    sim.diplomacy.adjust(SOLMARK, LEAGUE, 10, 'Quill Point flew to Solmark');
  }

  /** Evens the scales with soldiers from the sky, never more than `most` at a time and never when he is already winning. */
  callSoldiers(most) {
    const { sim, boss } = this, worth = this.balance(), scale = FURY[this.difficulty] * (this.level.fury ?? 1) * clamp(this.phaseAt / FURY.full, 0.5, 1) * (this.truce === 'refuse' ? this.chapters?.refused() ?? FURY.refused : 1);
    const against = (this.chapters?.strength() ?? worth[ME]) + worth[TIDE] + (this.truce === 'accept' ? worth[VARN] * (this.chapters?.ally() ?? 1) : 0), one = might([{ def: DEFS.forsworn_penitent, built: 1, hp: DEFS.forsworn_penitent.hp }]);
    const count = Math.min(this.ripe ? most * RIPE.soldiers : most, Math.round((against * scale - worth[FORSWORN]) / (one * 1.2)));
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2 + sim.rng(), r = 20 + (i % 3) * 7;
      this.after(0.5 + i * 0.3, 'answerHim', i % 5 === 4 ? 'forsworn_revenant' : 'forsworn_penitent', a, r);
    }
  }

  nextSpire() {
    const { sim } = this;
    if (this.phase !== 'stand') return;
    this.after(this.arrival.spireEvery, 'nextSpire');
    if (this.walking) this.callSoldiers(FURY.later);
    if (this.spires.filter(id => sim.units.has(id)).length >= SPIRES_STANDING) return;
    const first = this.arrival.spires[this.spires.length], free = this.places.spires.filter(p => !sim.query(p.x, p.z, 14, u => u.def.domain === 'structure').length);
    const at = first || free[Math.floor(sim.rng() * free.length)];
    if (!at) return;
    const u = this.drop('forsworn_votive', at.x, at.z, 0, 8, 260);
    if (!u) return;
    this.spires.push(u.id);
    this.say('spire');
    const o = this.open('spires');
    o.need = this.spires.length;
    o.marker = { x: u.x, z: u.z };
    this.reopen('spires');
  }

  /** The boss bar, the marker, the line at half health. He is lit well enough for every eye in the basin. */
  watchBoss() {
    const { boss, sim } = this;
    if (!boss || boss.dead) return;
    boss.xp = 0;                                       // he was finished long ago: no more to learn
    if (this.at('done') < 0) { sim.intel.stamp(sim.intel.vis[ME], boss.x, boss.z, this.phase === 'arrival' ? 72 : 30, 2); }
    const o = this.goal('hierarch');
    if (o?.marker) { o.marker.x = boss.x; o.marker.z = boss.z; }
    const quarters = Math.floor((1 - boss.hp / boss.maxHp) * 4);
    if (quarters > this.quarters) { this.quarters = quarters; this.callSoldiers(FURY.hurt); }
    if (quarters >= 2) this.say('hierHalf');
  }

  // ------------------------------------------------------------ endings

  /** Whatever was still to be said or to fall from the sky is of no interest now. */
  stopScript() { this.timers = []; this.choice = null; this.choiceUntil = null; }

  win() {
    const { sim } = this, { diplomacy } = sim, together = this.truce === 'accept', quill = this.quillTalks();
    // who stood here in the end decides the words: all three, two of them, Solmark and Quill Point, or nobody else
    this.words = together ? (quill ? 'victory' : 'pair') : this.wingSize ? 'wing' : 'alone';
    this.stopScript();
    this.settle('hierarch', 'done');
    if (this.goal('spires')) this.settle('spires', 'done');
    this.enter('done');
    this.ending = 'victory';
    diplomacy.ceasefire(SOLMARK, HARROW, WIN_PAUSE + 5);
    if (together) {
      diplomacy.set(SOLMARK, HARROW, Math.max(62, diplomacy.value(SOLMARK, HARROW)), 'Stood together at Saltglass');
      diplomacy.adjust(HARROW, LEAGUE, 15, 'Stood together at Saltglass');
    } else diplomacy.set(SOLMARK, HARROW, Math.max(-45, diplomacy.value(SOLMARK, HARROW)), 'Both sides stopped firing');
    if (this.wingSize) diplomacy.adjust(SOLMARK, LEAGUE, 20, 'Stood together at Saltglass');
    // the counting has stopped, and so do they
    const left = sim.unitsOf(FORSWORN);
    sim.issue({ type: 'stance', owner: FORSWORN, units: left.map(u => u.id), stance: 'hold' });
    sim.issue({ type: 'stop', owner: FORSWORN, units: left.map(u => u.id) });
    if (this.script) this.script.stage = 'over';
    if (this.varn && !together) this.varn.stage = 'parley';
    left.forEach((u, i) => this.after(1.5 + i * 0.35, 'goOut', u));
    sim.emit({ t: 'cine', name: 'ending', x: this.boss.x, z: this.boss.z });
    this.after(1.5, 'say', { victory: 'victory1', pair: 'pairDown', wing: 'wingDown', alone: 'alone' }[this.words]);
    this.after(4, 'say', quill ? 'victory2' : 'signals');
    this.after(7, 'say', together ? 'victory3' : this.wingSize ? 'wingCorvin' : 'aloneCorvin');
    if (this.truce) this.after(9.5, 'say', together ? 'victory4' : 'aloneOsk');      // nobody offers a hand he was never asked for
    this.after(WIN_PAUSE, 'close', 'victory');
  }
  goOut(u) { if (!u.dead) this.sim.kill(u); }

  lose() {
    this.ending = 'defeat';
    this.stopScript();
    const him = this.boss && !this.boss.dead;
    this.sim.emit({ t: 'cine', name: 'defeat' });            // clears the radio: these are the last words
    this.say('defeat');
    if (him) this.after(1.5, 'say', 'defeatHier');
    this.after(LOSE_PAUSE + (him ? GLOAT : 0), 'close', 'defeat');
  }

  close(result) {
    if (this.sim.over) return;
    this.sim.over = result;
    this.sim.emit({ t: 'over', result });
  }

  // ------------------------------------------------------------ small talk

  watchVarn() {
    const { varn } = this;
    if (!varn) return;
    const first = varn.attacks[0];
    if (first) {
      this.say('raid1');
      if (first.state === 'over' && !this.said.has('raid1done')) this.say('raid1done');
    }
    if (varn.airRaids) this.say('bombers');
    if (!first && !this.said.has('scout')) {
      const eye = varn.own().find(u => u.def.role === 'scout');
      if (eye && this.sim.intel.found(ME, eye) && dist(eye, this.zones.playerBase) < 90) this.say('scout');
    }
  }

  /** Better machines when it is time for them, and another way up the hill for whoever has been stuck in front of it for a while. */
  advise() {
    const now = this.sim.time;
    if (this.chapters || this.at('relay') < 0 || this.relay?.state === 'fight') return;
    if (now >= TIER2_AT) this.offerTier2();
    if (now >= ADVICE_FROM && now - this.newsAt > SILENCE) { const next = ADVICE.find(id => !this.said.has(id) && this.stillTrue(id)); if (next) this.say(next); }
  }
  advice() { return ADVICE; }
  /** All of it is about a wall that has to stand, and nobody needs to hear of machines he already has. */
  stillTrue(id) {
    if (this.isDone('picket') || this.at('anvil') >= 0) return false;
    return id !== 'rockets' || !(this.count('landfac2') || this.count('rocket'));
  }

  /** The glass in the pan. Both warnings come before the sky opens, however long that takes. */
  watchSky() {
    const { time } = this.sim, { humAt } = this.setup;
    if (time < humAt) return;
    if (!this.humAt) { this.humAt = time; this.say(this.quillTalks() ? 'hum1' : 'hum'); }
    if (time > this.humAt + 150 || (this.phase === 'anvil' && time > Math.max(this.humAt, this.phaseAt) + 45)) this.say('hum2');
  }

  watchNeighbours() {
    const { diplomacy } = this.sim;
    const last = () => diplomacy.log.filter(e => e.a === SOLMARK && e.b === LEAGUE || e.a === LEAGUE && e.b === SOLMARK).pop();
    if (diplomacy.value(SOLMARK, LEAGUE) <= -50 && !this.said.has('relayBetrayed') && last()?.reason !== 'Cheat') this.say('relayBetrayed');        // a cheat fired on nobody
    if (!this.said.has('gift') && diplomacy.log.some(e => e.reason === 'Alloy shipment' && e.a === SOLMARK && e.b === LEAGUE)) this.say('gift');
  }

  /** Lunn speaks up when something is badly wrong, but not more often than once in a minute and a half about the same thing. */
  remind() {
    const p = this.sim.players[ME], m = this.marshal(), now = this.sim.time, step = 0.5;
    this.short.power = p.effPower < 0.75 ? this.short.power + step : 0;
    this.short.alloy = p.effAlloy < 0.35 ? this.short.alloy + step : 0;
    if (now < 25 || this.phase === 'done') return;
    if (m && m.hp < m.maxHp * 0.35) this.nudge('marshalLow');
    if (this.short.power > 8) this.nudge('noPower');
    if (this.short.alloy > 14 && this.count('landfac1') + this.count('landfac2')) this.nudge('noAlloy');
  }

  nudge(id) {
    const now = this.sim.time;
    if (now - (this.reminded[id] ?? -Infinity) < REMIND_EVERY) return;
    this.reminded[id] = now;
    this.speak(id);
  }

  /** How the sides stand, for tools and tests: fighting worth of each player's mobile units. */
  balance() { return this.sim.players.map((p, i) => Math.round(might(this.sim.unitsOf(i).filter(isGun)))); }
}
