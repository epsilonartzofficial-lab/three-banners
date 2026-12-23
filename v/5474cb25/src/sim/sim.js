// The simulation: players, units and one fixed tick of 0.1 s. No DOM, no clock, no Math.random, so every run can be repeated.
// The work is in the modules next door; this file owns the state and the order in which they run.
import { DEFS } from '../data/units.js';
import { FACTIONS } from '../data/factions.js';
import { MISSION1 } from '../data/mission1.js';
import { RULES } from '../data/rules.js';
import { spotsOf, updateSpots } from './spots.js';
import { groundOf, CELL } from './map.js';
import { DT, makeRng, isAir, isNum, wrap, clamp, hasTag } from './util.js';
import { Nav } from './nav.js';
import { Spatial } from './spatial.js';
import { Diplomacy } from './diplomacy.js';
import { Intel } from './intel.js';
import { newMotion, updateMovement } from './movement.js';
import { initEconomy, refreshAdjacency, updateEconomy, settleEconomy } from './economy.js';
import { runOrders } from './orders.js';
import { marchTogether } from './columns.js';
import { carryFlags } from './flags.js';
import { runJobs, canPlace, padCells, seamNear } from './build.js';
import { updateCombat } from './combat.js';
import { updateProjectiles } from './projectiles.js';
import { issue } from './commands.js';
import { updateTaking } from './capture.js';
import { leavePlan, clearLoose } from './plans.js';
import { wear, dress } from './tier2.js';
import { LEVELS as RIVALS } from '../data/skirmish.js';

const MAX_EVENTS = 20000;          // if nobody ever reads them, old events are dropped instead of filling memory
const MAX_WRECKS = 320;
const INTEL_EVERY = 2;             // ticks, so five times a second
const VET_LEVELS = 5;
const HIT_EVERY = 4, HIT_FAR = 60; // one alarm per owner in this many seconds, unless it is somewhere else entirely

/** What a unit is worth when counting kills. Free units (the marshals) are worth a small army. */
const worth = def => def.cost.alloy || 1500;

export class Sim {
  constructor({ setup = MISSION1, difficulty = 'marshal', cheats = false, dodge = false, tier2 = false, map = 'first' } = {}) {
    this.setup = setup;
    this.tier2 = !!tier2; wear(this.tier2);                             // see tier2.js
    this.cheats = cheats ? { used: false, locked: false } : null;       // see cheats.js
    this.tuning = null;              // what the toolkit has changed, see tuning.js. Development only
    this.dodge = !!dodge;            // slower shells that can be dodged, see shots.js
    this.difficulty = difficulty;
    this.time = 0; this.tickNo = 0;
    this.over = null;
    this.rng = makeRng((setup.seed || 1) >>> 0);
    this.map = groundOf(map);            // the ground of this battle, for as long as it lasts
    this.nav = new Nav(this.map);
    this.spatial = new Spatial(this.map.size);
    this.units = new Map(); this.wrecks = new Map();
    this.list = [];                  // living units in the order they appeared; loops use this
    this.owned = [];                 // the same per player, rebuilt when it changes
    this.projectiles = []; this.beams = []; this.events = []; this.blasts = []; this.domes = [];
    this.seamUnit = this.map.seams.map(() => 0);     // which unit holds each seam
    this.spots = spotsOf(this.map, setup.skirmish);                  // who holds the lookouts and the yards of this ground, see spots.js
    this.controllers = [];
    this.mission = null;
    this.lastId = 0;
    this.taking = new Map();         // what somebody is taking over right now, see capture.js
    this.ways = 0;                   // waypoints given out so far, see commands.js
    this.bands = 0; this.columns = new Map();        // groups on a long walk together, see columns.js
    this.flags = new Map();          // rally flags that stand with an army, by the number of their waypoint, see flags.js
    this.navSeen = 0;
    this.adjacencyDirty = true;

    const level = setup.difficulty?.[difficulty];
    this.players = setup.players.map((p, index) => ({
      index, faction: p.faction, def: FACTIONS[p.faction], human: !!p.human,
      alloy: 0, power: 0, capAlloy: 0, capPower: 0, inAlloy: 0, inPower: 0, useAlloy: 0, usePower: 0, wantAlloy: 0, wantPower: 0,
      effAlloy: 1, effPower: 1, incomeMul: p.ai === 'rival' ? RIVALS[p.level]?.income ?? 1 : p.ai === 'column' && level ? level.income : 1,
      unlocked: new Set(), defeated: false, stats: { built: 0, lost: 0, killed: 0, alloy: 0, reclaimed: 0 }, alarm: { time: -99, x: 0, z: 0 }, cheats: {},
      loose: [], batches: 0,         // building plans whose builder is lost, see plans.js
    }));
    initEconomy(this);
    this.diplomacy = new Diplomacy(this);
    this.intel = new Intel(this);

    for (const key in setup.spawn || {}) {
      for (const [defId, x, z, rot] of setup.spawn[key]) this.spawn(defId, Number(key), x, z, rot || 0);
    }
    this.nav.refresh();
    updateEconomy(this);                                  // fills in the caps
    // stores start well filled, with room for what comes in before the first drill is placed
    for (const p of this.players) { p.alloy = Math.round(p.capAlloy * 0.8); p.power = Math.round(p.capPower * 0.8); p.stats.alloy = 0; }
    this.spatial.rebuild(this.list);
    this.intel.update();
    this.events.length = 0;                               // the starting line-up is not news
  }

  // ------------------------------------------------------------ the tick

  tick() {
    dress(this);
    this.tickNo++;
    this.time = Math.round(this.tickNo * DT * 10) / 10;
    this.beams.length = 0;
    if (this.events.length > MAX_EVENTS) this.events.splice(0, MAX_EVENTS / 2);
    this.nav.beginTick();
    this.remember();
    this.spatial.rebuild(this.list);

    if (this.adjacencyDirty) refreshAdjacency(this);
    carryFlags(this);
    runOrders(this);
    if (this.taking.size) updateTaking(this);
    updateEconomy(this);
    runJobs(this);
    settleEconomy(this);
    this.nav.refresh();
    marchTogether(this);
    updateMovement(this);
    updateCombat(this);
    updateProjectiles(this);
    updateSpots(this);
    if (this.tickNo % INTEL_EVERY === 0) this.intel.update();
    this.diplomacy.tick();
    this.sweep();
    this.runControllers();
    this.sweep();
  }

  /** Living units in the order they act. It flips every tick, so nobody gains from having been created first. */
  inTurn() {
    return this.tickNo % 2 ? this.list : this.list.slice().reverse();
  }

  /** Copies the current pose into the previous one, which the view blends from. Angles are folded here, both at once, so a blend never spins. */
  remember() {
    for (const u of this.list) {
      if (Math.abs(u.h) > Math.PI * 2) u.h = wrap(u.h);
      u.px = u.x; u.py = u.y; u.pz = u.z; u.ph = u.h;
      for (let i = 0; i < u.aim.length; i++) {
        const a = u.aim[i], p = u.paim[i];
        if (Math.abs(a.yaw) > Math.PI) a.yaw = wrap(a.yaw);
        p.yaw = a.yaw; p.pitch = a.pitch; p.recoil = a.recoil;
      }
    }
  }

  /** AI and mission. A fault in one of them is reported once and must not stop the world. */
  runControllers() {
    for (const c of [...this.controllers]) {
      try { c.tick(this); } catch (err) {
        if (!c.faulty) { try { c.faulty = true; } catch { /* a frozen controller: nothing to mark */ } console.error('A controller failed:', err); }
      }
    }
  }

  sweep() {
    if (!this.gone) return;
    this.gone = false;
    this.list = this.list.filter(u => !u.dead);
  }

  // ------------------------------------------------------------ reading the world

  newId() { return ++this.lastId; }
  unit(id) { return this.units.get(id); }

  /** A player's living units. The array is replaced, never changed, so it is safe to keep looping over. */
  unitsOf(i) {
    if (!this.owned[i]) this.owned[i] = this.list.filter(u => !u.dead && u.owner === i);
    return this.owned[i];
  }

  /** Units whose body reaches into the circle. */
  query(x, z, r, fn) {
    const out = [];
    if (!isNum(x) || !isNum(z) || !(r >= 0)) return out;
    this.spatial.near(x, z, r, u => {
      if (Math.hypot(u.x - x, u.z - z) <= r + u.def.radius && (!fn || fn(u))) out.push(u);
    });
    return out;
  }

  visibility(i, unit) { return unit ? this.intel.level(i, unit) : 0; }
  canPlace(owner, defId, x, z, except = 0) { return canPlace(this, owner, defId, x, z, false, except); }
  issue(cmd) { dress(this); return issue(this, cmd); }
  emit(event) { this.events.push(event); }
  drain() { return this.events.splice(0); }

  // ------------------------------------------------------------ units come

  /**
   * Puts a unit into the world. Structures snap to the grid and to their seam; walkers dropped onto something solid
   * land on the nearest open ground. `landed` aircraft start on the floor and lift off.
   */
  spawn(defId, owner, x, z, h = 0, { built = 1, landed = false } = {}) {
    const def = DEFS[defId];
    if (!def || !this.players[owner] || !isNum(x) || !isNum(z)) {
      console.warn('Cannot spawn', defId, 'for player', owner, 'at', x, z);
      return null;
    }
    const MAP_SIZE = this.map.size;
    x = clamp(x, 6, MAP_SIZE - 6); z = clamp(z, 6, MAP_SIZE - 6);
    this.nav.refresh();
    let seam = -1;
    const pad = def.domain === 'structure' || built < 1 ? padCells(def) : 0;
    if (pad) ({ x, z, seam } = this.settle(def, pad, x, z));
    else if (!isAir({ def })) ({ x, z } = this.nav.nearestFree(x, z));

    const ground = this.map.heightAt(x, z), alt = isAir({ def }) && !landed ? def.altitude : 0, y = ground + alt;
    const u = {
      id: this.newId(), def, owner, dead: false,
      x, y, z, h, px: x, py: y, pz: z, ph: h, speed: 0, alt,
      hp: 0, maxHp: 0, shield: 0, maxShield: 0, shieldUp: false,
      built: clamp(built, 0, 1), state: 'idle', orders: [], aim: [], paim: [], target: 0, work: null,
      queue: [], repeat: false, producing: null, rally: null, upgrading: null,
      kills: 0, vet: 0, stance: 'fire', seam, cooldown: { breach: 0 }, paused: false, eff: 1, grip: null, spare: null,
      // from here on: private to the simulation
      mv: newMotion(x, z), air: { cx: x, cz: z, away: 0, awayH: 0, miss: Infinity, throttle: 1, side: 1, slide: 0, vx: 0, vz: 0 },
      wp: [], cells: null, bonus: { buildPowerCost: 0, upkeep: 0, extract: 0, powerGen: 0 },
      home: { x, z }, engage: 0, returning: false, backAt: 0, waitFrom: -1, wary: false, content: 0, strike: null, cmd: 0, cmdGround: null, chore: null, shun: null, still: 0, rest: 0,
      xp: 0, known: 0, lastHit: -99, touched: this.time, picked: 0, scrapped: 0, shieldWait: 0, shieldHitAt: -99,
      blinkWait: 0, brood: [], spawnWait: def.special?.type === 'spawner' ? 4 : 0,
    };
    this.setDef(u, def);
    u.hp = u.maxHp * (u.built < 1 ? 0.05 + 0.95 * u.built : 1);
    if (pad) {
      u.cells = this.nav.footprintCells(x, z, pad);
      this.nav.occupy(u.cells, u.id);
      if (seam >= 0) this.seamUnit[seam] = u.id;
      this.adjacencyDirty = true;
    }
    this.units.set(u.id, u);
    this.list.push(u);
    this.owned[owner] = null;
    this.spatial.add(u);
    this.emit({ t: 'spawn', id: u.id });
    return u;
  }

  /** Grid and seam snapping. If another structure already stands there, the closest free pad is used. */
  settle(def, pad, x, z) {
    x = Math.round(x / CELL) * CELL; z = Math.round(z / CELL) * CELL;
    if (def.onSeam) {
      const seam = seamNear(this, x, z);
      if (seam >= 0 && !this.units.has(this.seamUnit[seam])) return { x: this.map.seams[seam].x, z: this.map.seams[seam].z, seam };
    }
    const free = (cx, cz) => this.nav.footprintCells(cx, cz, pad).every(k => !this.nav.occ[k] && this.map.pass[k]);
    if (free(x, z)) return { x, z, seam: -1 };
    for (let r = 1; r < 16; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i += Math.abs(j) === r ? 1 : 2 * r) {
      const cx = x + i * CELL, cz = z + j * CELL;
      if (cx > pad * 2 + 8 && cz > pad * 2 + 8 && cx < this.map.size - pad * 2 - 8 && cz < this.map.size - pad * 2 - 8 && free(cx, cz)) return { x: cx, z: cz, seam: -1 };
    }
    return { x, z, seam: -1 };
  }

  /** Gives a unit its body: used at birth and when a structure is upgraded where it stands. */
  setDef(u, def) {
    u.def = def;
    u.maxHp = Math.round(def.hp * (1 + RULES.veteran * u.vet));
    u.aim = def.weapons.map(() => ({ yaw: 0, pitch: 0, recoil: 0 }));
    u.paim = def.weapons.map(() => ({ yaw: 0, pitch: 0, recoil: 0 }));
    u.wp = def.weapons.map(() => ({ cool: 0, salvo: 0, gap: 0, target: 0, clear: true, lit: false }));
    u.maxShield = def.shield ? def.shield.hp : 0;
    u.shield = u.built >= 1 ? u.maxShield : 0;
    u.shieldUp = u.built >= 1 && !!def.shield;
  }

  /** The last rivet: a site becomes a working unit. */
  finish(u, builder) {
    u.built = 1;
    if (u.def.domain !== 'structure') {
      this.nav.release(u.cells, u.id);          // a mobile giant steps off its pad
      u.cells = null;
      u.home.x = u.x; u.home.z = u.z;
    }
    if (u.def.shield) { u.shield = u.maxShield * 0.5; u.shieldUp = true; }
    this.adjacencyDirty = true;
    clearLoose(this, u.owner, u.def.id, u.x, u.z);
    this.players[u.owner].stats.built++;
    this.emit({ t: 'built', id: u.id, by: builder ? builder.id : 0 });
  }

  // ------------------------------------------------------------ and go

  damage(unit, amount, attacker = null, attackerOwner = attacker ? attacker.owner : -1, impartial = false) {
    if (!unit || unit.dead || !(amount > 0)) return;
    if (this.players[unit.owner].cheats.safe) { this.noticeHit(unit); return; }
    const dealt = Math.min(amount, unit.hp);
    unit.hp -= amount;
    if (!impartial && this.players[attackerOwner]) this.diplomacy.onDamage(unit.owner, attackerOwner, dealt, attacker);
    this.noticeHit(unit);
    if (unit.hp <= 0) this.kill(unit, attackerOwner, attacker);
  }

  /** Wakes the unit up and raises the owner's alarm, but not at every bullet. */
  noticeHit(u) {
    u.lastHit = this.time;
    const alarm = this.players[u.owner].alarm;
    if (this.time - alarm.time < HIT_EVERY && Math.hypot(u.x - alarm.x, u.z - alarm.z) < HIT_FAR) return;
    alarm.time = this.time; alarm.x = u.x; alarm.z = u.z;
    this.emit({ t: 'hit', owner: u.owner, id: u.id, x: u.x, z: u.z });
  }

  kill(unit, byOwner = -1, attacker = null) {
    if (!unit || unit.dead) return;
    const { def, owner } = unit, p = this.players[owner];
    unit.hp = 0;
    this.takeOut(unit);
    const plan = leavePlan(this, unit);
    p.stats.lost++;
    if (this.players[byOwner] && byOwner !== owner) this.players[byOwner].stats.killed++;
    if (attacker && !attacker.dead && attacker.owner !== owner) this.reward(attacker, unit);
    const big = def.experimental || !!def.deathBlast || def.radius >= 6;
    this.emit({ t: 'death', id: unit.id, defId: def.id, owner, by: byOwner, x: unit.x, y: unit.y, z: unit.z, h: unit.h, big, ...(plan && { plan }) });
    this.leaveWreck(unit);
    if (def.deathBlast && unit.built >= 1) this.blasts.push({ x: unit.x, y: unit.y, z: unit.z, radius: def.deathBlast.radius, damage: def.deathBlast.damage, owner });
    if (hasTag(def, 'command') && !this.setup.skirmish && !this.unitsOf(owner).some(u => hasTag(u.def, 'command'))) p.defeated = true;        // sim/skirmish.js has its own rule for who is out
  }

  /** Takes a unit out of the world without a sound: reclaimed, or a site that crumbled. */
  remove(unit) {
    if (!unit || unit.dead) return;
    this.takeOut(unit);
    const plan = leavePlan(this, unit);
    if (plan) this.emit({ t: 'planLeft', owner: unit.owner, defId: unit.def.id, plan });
  }

  takeOut(u) {
    u.dead = true;
    this.units.delete(u.id);
    this.owned[u.owner] = null;
    this.gone = true;
    if (u.cells) { this.nav.release(u.cells, u.id); this.adjacencyDirty = true; }
    if (u.seam >= 0 && this.seamUnit[u.seam] === u.id) this.seamUnit[u.seam] = 0;
  }

  leaveWreck(u) {
    const alloy = Math.round(u.def.cost.alloy * RULES.wreck * u.built * (1 - u.scrapped) * (isAir(u) ? 0.5 : 1));
    if (alloy < 3) return;
    // aircraft come down a little further along
    const fall = isAir(u) ? Math.min(1.2, u.alt / 20) : 0;
    const MAP_SIZE = this.map.size, x = clamp(u.x + (u.x - u.px) / DT * fall, 6, MAP_SIZE - 6), z = clamp(u.z + (u.z - u.pz) / DT * fall, 6, MAP_SIZE - 6);
    this.layWreck({ defId: u.def.id, owner: u.owner, x, y: this.map.heightAt(x, z), z, h: u.h, alloy, maxAlloy: Math.round(u.def.cost.alloy * RULES.wreck * (isAir(u) ? 0.5 : 1)), structure: u.def.domain === 'structure' });
  }
  layWreck(what) {
    const w = { ...what, id: this.newId() };
    this.wrecks.set(w.id, w);
    this.emit({ t: 'wreck', id: w.id });
    if (this.wrecks.size > MAX_WRECKS) this.removeWreck(this.wrecks.keys().next().value);
  }

  removeWreck(id) {
    if (this.wrecks.delete(id)) this.emit({ t: 'wreckGone', id });
  }

  /** Each time a unit has destroyed its own worth in enemies it gains a level: more health, faster mending. */
  reward(u, victim) {
    u.kills++;
    u.xp += worth(victim.def) * Math.max(0.1, victim.built);
    const level = Math.min(VET_LEVELS, Math.floor(u.xp / worth(u.def)));
    if (level <= u.vet) return;
    const before = u.maxHp;
    u.vet = level;
    u.maxHp = Math.round(u.def.hp * (1 + RULES.veteran * level));
    u.hp = Math.min(u.maxHp, u.hp + u.maxHp - before);
  }

  /** Two banners stopped being at war: guns that were told to fire on each other are called off. */
  onPeace(a, b) {
    const ours = this.players.filter(p => p.faction === a || p.faction === b).map(p => p.index);
    for (const u of this.list) {
      if (u.dead || !ours.includes(u.owner)) continue;
      u.engage = 0;
      u.orders = u.orders.filter(o => {
        const t = (o.type === 'attack' || o.type === 'ability') && o.target ? this.units.get(o.target) : null;
        return !t || t.owner === u.owner || !ours.includes(t.owner);
      });
    }
  }

  /** A fingerprint of everything that matters, for checking that two runs are the same. */
  hash() {
    let h = 2166136261;
    const view = new DataView(new ArrayBuffer(8));
    const mix = v => {
      view.setFloat64(0, v);
      h = Math.imul(h ^ view.getUint32(0), 16777619); h = Math.imul(h ^ view.getUint32(4), 16777619);
    };
    mix(this.tickNo);
    for (const p of this.players) { mix(p.alloy); mix(p.power); }
    for (const u of this.list) { mix(u.id); mix(u.owner); mix(u.x); mix(u.y); mix(u.z); mix(u.h); mix(u.hp); mix(u.shield); mix(u.built); mix(u.orders.length); for (const a of u.aim) mix(a.yaw); if (u.grip) mix(u.grip.share); }
    for (const s of this.projectiles) { mix(s.x); mix(s.y); mix(s.z); }
    for (const w of this.wrecks.values()) { mix(w.id); mix(w.alloy); }
    for (const key of Object.keys(this.diplomacy.values)) mix(this.diplomacy.values[key]);
    for (const s of this.spots) { mix(s.owner); mix(s.hold); }
    return (h >>> 0).toString(16).padStart(8, '0');
  }
}
