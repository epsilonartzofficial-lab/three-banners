// Things that happen without an event: the clock stopping, an order picked up and put down, the store running over,
// the Marshal in trouble. Compares this frame with the last one and says so once.
import { DEFS } from '../data/units.js';
import { frontOpen } from './ears.js';

const ME = 0, LOW = 0.35, WELL = 0.55;                  // share of the Marshal's health that sets the warning off, and that arms it again
const modeOf = m => (m ? `${m.kind}.${m.order || m.def || m.ability}` : '');
export const queueOf = sim => { let n = 0; for (const u of sim.units.values()) if (u.owner === ME && u.queue) for (const q of u.queue) n += q.count; return n; };

export class Watch {
  constructor(audio) { this.audio = audio; this.sim = null; }

  /** A new battle: what is true now is not news. */
  begin(g, sim) {
    const { mission } = sim, { rig, ui } = g || {};
    Object.assign(this, {
      sim, paused: !!g?.paused, speed: g?.speed, mode: modeOf(ui?.mode), x: rig?.goal?.x, z: rig?.goal?.z, jumpAt: -9, slowAt: 0, picked: ui?.selection?.size || 0, sheet: g?.hud?.sheet || '',
      full: true, weak: false, marshal: null, charged: true, vet: Infinity, queued: 0, truce: mission?.truce || null, second: -1, boss: null, quarter: 4,
    });
  }

  look(g, sim, now) {
    if (sim !== this.sim) this.begin(g, sim);
    const { audio } = this, hand = audio.ears?.recent(500);
    if (g) this.desk(g, now, hand);
    const m = sim.mission, truce = m?.truce || null;
    if (truce !== this.truce) { this.truce = truce; if (truce) audio.say(truce === 'accept' ? 'pact' : 'refused', 0); }
    if (m?.choice && !g?.paused) {
      const left = Math.ceil(m.choiceUntil - sim.time);
      if (left <= 10 && left > 0 && left !== this.second) audio.say('countdown', 0, { rate: left <= 3 ? 1.335 : 1 });
      this.second = left;
    }
    const boss = m?.boss || null;
    if (boss && !boss.dead) {
      if (this.boss !== boss) { this.boss = boss; this.quarter = 4; }
      const q = Math.ceil(boss.hp / boss.maxHp * 4);
      if (q < this.quarter && q > 0) { this.quarter = q; audio.offer('boss_wound', boss.x, boss.z, { own: true, rate: 0.94 + q * 0.03 }); }
    }
    if (now < this.slowAt) return;
    this.slowAt = now + 0.25;
    this.stock(sim);
  }

  // The player's own hands on the clock, the orders and the view. What the mission does to them stays silent.
  desk(g, now, hand) {
    const { audio } = this, paused = !!g.paused, mode = modeOf(g.ui?.mode), goal = g.rig?.goal, menu = frontOpen();
    if (paused !== this.paused) {
      if (paused && menu) audio.say('open', 0);
      else if (hand && !audio.spoke('close', 0.3)) audio.say(paused ? 'pause_clock' : 'resume_clock', 0);
    } else if (g.speed !== this.speed && hand) audio.say(g.speed > this.speed ? 'faster' : 'slower', 0);
    this.paused = paused; this.speed = g.speed;
    if (mode !== this.mode) {
      if (hand && !audio.news) audio.say(mode ? 'arm' : 'disarm', 0);
      this.mode = mode;
    }
    const picked = g.ui?.selection?.size || 0, sheet = g.hud?.sheet || '';
    if (!picked && this.picked && hand && !audio.news) audio.say('deselect', 0);
    this.picked = picked;
    // a drawer on the phone, whether it was a button or a swipe. One that shuts because something was chosen in it is not news
    if (sheet !== this.sheet) { if (hand && !audio.news) audio.say(sheet ? 'open' : 'close', 0); this.sheet = sheet; }
    if (goal) {
      const jump = Math.hypot(goal.x - this.x, goal.z - this.z) > Math.max(40, goal.dist * 0.3);
      if (jump && hand && !g.rig.playing) { if (now - this.jumpAt > 0.5) audio.say('look', 0); this.jumpAt = now; }
      this.x = goal.x; this.z = goal.z;
    }
  }

  stock(sim) {
    const { audio } = this, p = sim.players[ME], fill = p.capAlloy > 0 ? p.alloy / p.capAlloy : 0;
    if (fill < 0.9) this.full = false;
    else if (fill > 0.995 && !this.full) { this.full = true; audio.say('store_full', 0); }
    let vet = 0;
    if (!this.marshal || this.marshal.dead) this.marshal = null;
    for (const u of sim.units.values()) {
      if (u.owner !== ME) continue;
      vet += u.vet || 0;
      if (!this.marshal && u.def.tags.includes('command') && !u.dead) this.marshal = u;
    }
    if (vet > this.vet) audio.say('promoted', 0);
    this.vet = vet;
    const m = this.marshal; if (!m) return;
    const hp = m.hp / m.maxHp;
    if (hp > WELL) this.weak = false; else if (hp < LOW && !this.weak) { this.weak = true; audio.say('marshal_low', 0); }
    const charged = !(m.cooldown?.breach > 0);
    if (charged && !this.charged) audio.say('ready', 0);
    this.charged = charged;
  }
}

/** The kind that speaks for a mixed group: whatever most of its worth is in. */
export function leadOf(g, sim) {
  const worth = new Map(); let best = null;
  for (const id of g?.ui?.selection || []) {
    const u = sim.unit(id); if (!u || u.owner !== ME || !DEFS[u.def.id]) continue;
    const w = (worth.get(u.def) || 0) + (u.def.cost?.alloy || u.def.hp * 0.12);
    worth.set(u.def, w); if (!best || w > worth.get(best)) best = u.def;
  }
  return best;
}
