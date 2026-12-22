// Everything the player hears. The game talks to this class only:
//
//   const audio = new Audio(settings)      settings.volume and settings.music, 0..1
//   audio.unlock()                         on the first click or key (it also listens for one itself)
//   audio.ui('click')                      interface sounds; ui('comms', factionOrSpeakerId) or ui('comms_varn') picks the caller's tones
//   audio.handle(events, listener, sim)    once per frame: listener { x, z, dist } is where the camera looks and from how far;
//                                          an optional yaw keeps left and right correct when the view is turned
//   audio.music('calm')                    menu calm tension battle dread stand victory defeat, null for none ('menu' also clears the field),
//                                          or 'auto' to follow the fighting and the mission by itself
//   audio.setVolume(v) audio.setMusic(v) audio.setPaused(on) audio.dispose()
//
// The world goes quiet by itself when the simulation stops ticking, and all of it sleeps while the tab is hidden.
import { clamp } from './synth.js';
import { SOUNDS, LOOPS } from './sounds.js';
import { UI_SOUNDS, BANNER_NOTES } from './uisounds.js';
import { Bank } from './bank.js';
import { Mixer, Fader } from './mixer.js';
import { Score, MOOD_NAMES } from './music.js';
import { DEFS } from '../data/units.js';
import { SPEAKERS } from '../data/story.js';
import { cellOf } from '../sim/map.js';

const ME = 0;                                   // the viewer is always player 0
const TIMER_MS = 120;
const STALL = 0.45;                             // no tick for this long means the game is paused
const BUILDING = new Set(['build', 'assist', 'repair', 'reclaim', 'upgrade']);
const BANNER_PITCH = { solmark: 1, varn: 0.93, tidewright: 1.06, forsworn: 0.98 };

// What an impact sounds like when it meets armour. Ground, shield and water have their own.
const IMPACTS = {
  mg: 'hit_tick', shell: 'hit_plate', heavyshell: 'hit_heavy', cannon: 'hit_heavy', arty: 'boom_small', missile: 'boom_small',
  bomb: 'bomb_blast', flak: 'burst_flak', aamissile: 'burst_flak', needle: 'hit_shard', lance: 'hit_shard', breach: 'boom_medium',
};
const EXPLODES = new Set(['arty', 'missile', 'bomb', 'breach']); // these sound like themselves on the ground too

// Slider position to gain. bend: ears are not linear, but music that vanishes at half way is no use either.
const settingToGain = (v, bend) => {
  const n = Number(v);
  return Number.isFinite(n) ? clamp(n, 0, 1) ** bend : null;
};
const VOLUME_BEND = 1.5, MUSIC_BEND = 1.1;
const rand = (a, b) => a + Math.random() * (b - a);

// Allows so many things a second on average, with a little saved up for a quiet start. The wait before the next one is
// uneven on purpose: evenly spaced hits sound like a machine, not like a battle.
class Allowance {
  constructor(rate, most) { this.rate = rate; this.most = this.left = most; this.need = 1; this.at = 0; }
  refill(now) { this.left = Math.min(this.most, this.left + Math.max(0, now - this.at) * this.rate); this.at = now; }
  take() {
    if (this.left < this.need) return false;
    this.left--;
    this.need = rand(-0.2, this.most * 0.85);
    return true;
  }
}

export class Audio {
  constructor(settings = {}) {
    const s = settings || {};
    this.volumeGain = settingToGain(s.volume ?? 0.8, VOLUME_BEND) ?? 0.7;
    this.musicGain = settingToGain(s.music ?? 0.5, MUSIC_BEND) ?? 0.45;
    this.ctx = null;
    this.mixer = null;
    this.score = null;
    this.broken = false;
    this.disposed = false;
    this.paused = false;
    this.frozen = false;                        // the battlefield is muted, by a pause or by a stopped clock
    this.mood = null;                           // what the game asked for
    this.auto = { heat: 0, name: 'calm', until: 0, phase: '', over: null };
    this.listener = { x: 256, z: 256, dist: 90, far: 0, reach: 80, cos: 1, sin: 0, level: 1 };
    this.spot = { gain: 0, pan: 0, cut: 0, off: 0 };
    this.queues = new Map();                    // sound name -> what this frame wants of it
    this.dirty = [];
    this.voice = { name: '', buffer: null, gain: 1, pan: 0, cut: 18000, wet: 0, rate: 1, delay: 0, weight: 1, limit: 0, big: false, loop: false, attack: 0, damp: 0 };
    // In a crowd only a few hits a second come to the front; the rest fall back into a duller, quieter layer and
    // past that are not played at all. That is what keeps a big fight a series of blows and not a roar.
    this.front = new Allowance(5.5, 3);
    this.back = new Allowance(12, 4);
    this.beams = new Map();
    this.hum = null;
    this.wind = null;
    this.humAt = 0;
    this.uiLast = new Map();
    this.simTime = -1;
    this.tickSeen = 0;
    this.heldUntil = 0;                         // a cinematic may stop the clock without being a pause
    this.landed = -100;
    this.hitAt = -100;
    this.falling = false;                       // a cinematic announced something coming down this frame
    this.unlockedAt = -1e9;
    for (const name in SOUNDS) {
      const slot = () => ({ n: 0, gain: 0, pan: 0, cut: 0, rate: 1, wet: 0 });
      this.queues.set(name, { name, spec: SOUNDS[name], used: 0, slots: [slot(), slot()], last: -10, take: -1 });
    }

    this.bank = s.bank || new Bank();
    this.offline = !!s.context;                 // the test page renders the whole engine into an OfflineAudioContext
    if (this.offline) { this.build(s.context); return; }

    this.warm = setTimeout(() => this.bank.start().then(() => this.beat()), 30);
    this.onGesture = () => this.unlock();
    this.onVisible = () => this.sleep(document.hidden);
    if (typeof window !== 'undefined') {
      for (const e of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(e, this.onGesture, { passive: true, capture: true });
      document.addEventListener('visibilitychange', this.onVisible);
    }
  }

  // ---------------------------------------------------------------- life cycle

  build(context) {
    try {
      const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!context && !Ctx) { this.broken = true; return; }
      this.ctx = context || new Ctx({ latencyHint: 'interactive' });
      this.mixer = new Mixer(this.ctx);
      this.mixer.out.gain.value = this.volumeGain;
      this.mixer.music.gain.value = this.musicGain;
      this.score = new Score(this.ctx, this.mixer.music, this.bank);
      this.score.wanted = this.mood === 'auto' ? null : this.mood; // asked for before there was a context
      if (this.offline) {
        this.mixer.openSpace();
        this.score.openSpace();
        return;
      }
      this.timer = setInterval(() => this.beat(), TIMER_MS);
      setTimeout(() => { if (!this.disposed) this.score.openSpace(); }, 60); // apart, so neither is felt
      setTimeout(() => { if (!this.disposed) this.mixer.openSpace(); }, 140);
    } catch (e) {
      this.broken = true;                       // no sound device, or none allowed: the game plays on in silence
      this.ctx = this.mixer = this.score = null;
      console.info('Sound is off:', e && e.message);
    }
  }

  unlock() {
    if (this.disposed || this.broken || this.offline) return;
    if (!this.ctx) this.build();
    if (!this.ctx || this.ctx.state === 'running') return;
    this.unlockedAt = performance.now();
    if (typeof document !== 'undefined' && document.hidden) return;
    const p = this.ctx.resume();
    if (p && p.catch) p.then(() => this.beat(), () => {});
  }

  get live() {
    if (!this.ctx || this.disposed) return false;
    return this.offline || this.ctx.state === 'running' || performance.now() - this.unlockedAt < 400;
  }

  sleep(hidden) {
    if (!this.ctx || this.disposed) return;
    const p = hidden ? this.ctx.suspend() : this.ctx.resume();
    if (p && p.catch) p.catch(() => {});
  }

  setVolume(v) {
    const g = settingToGain(v, VOLUME_BEND);
    if (g === null) return;
    this.volumeGain = g;
    if (this.mixer) this.mixer.out.gain.setTargetAtTime(g, this.ctx.currentTime, 0.03);
  }

  setMusic(v) {
    const g = settingToGain(v, MUSIC_BEND);
    if (g === null) return;
    this.musicGain = g;
    if (this.mixer) this.mixer.music.gain.setTargetAtTime(g, this.ctx.currentTime, 0.08);
  }

  setPaused(on) {
    this.paused = !!on;
    if (this.mixer) this.freeze(this.paused, this.ctx.currentTime);
  }

  // Silences the battlefield, keeps the interface, and steps the music back behind the menu.
  freeze(on, now) {
    if (on === this.frozen) return;
    this.frozen = on;
    this.mixer.worldFade.go(on ? 0 : 1, on ? 0.25 : 0.12, now);
    this.mixer.musicRest = on ? 0.6 : 1;
    this.mixer.duck.go(this.mixer.musicRest, 0.5, now);
    if (on) this.endHeld(now);
  }

  // Back to the title: the battle is gone, not paused, so the music comes forward again.
  leaveField(now) {
    this.freeze(true, now);
    this.mixer.musicRest = 1;
    this.mixer.duck.go(1, 1, now);
    this.simTime = -1;
    this.paused = false;
    this.auto.over = null;
    this.auto.heat = 0;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearInterval(this.timer);
    clearTimeout(this.warm);
    this.bank.cancel();
    if (typeof window !== 'undefined' && this.onGesture) {
      for (const e of ['pointerdown', 'keydown', 'touchend']) window.removeEventListener(e, this.onGesture, { capture: true });
      document.removeEventListener('visibilitychange', this.onVisible);
    }
    const { ctx } = this;
    if (!ctx || this.offline) return;
    const now = ctx.currentTime;
    this.mixer.out.gain.cancelScheduledValues(now);
    this.mixer.out.gain.setTargetAtTime(0, now, 0.03);
    this.score.stop(0.1, now);
    setTimeout(() => { if (ctx.state !== 'closed') ctx.close().catch(() => {}); }, 200);
  }

  // The slow clock: music, dips, and noticing that the game has stopped.
  beat() {
    if (!this.live) return;
    const now = this.ctx.currentTime;
    if (this.mood === 'auto') this.score.wanted = this.follow(now);
    this.score.pump(now);
    this.mixer.settle(now);
    if (this.simTime < 0) return;               // no battle has been shown yet
    const stopped = !this.auto.over && now > this.heldUntil && now - this.tickSeen > STALL;
    this.freeze(this.paused || stopped, now);
    if (this.auto.over && now - this.tickSeen > STALL) this.endHeld(now);
  }

  // ---------------------------------------------------------------- music

  music(mood) {
    this.mood = mood === 'auto' || MOOD_NAMES.includes(mood) ? mood : null;
    if (!this.score) return;                    // remembered until the first gesture
    if (mood === 'menu' && this.simTime >= 0) this.leaveField(this.ctx.currentTime);
    if (this.mood !== 'auto') this.score.wanted = this.mood;
    this.beat();
  }

  // Picks a mood from the mission and from how much shooting there has been. Slow to change its mind.
  follow(now) {
    const a = this.auto;
    if (a.over) return a.over === 'victory' ? 'victory' : 'defeat';
    if (a.phase === 'arrival') return 'dread';
    if (a.phase === 'stand' || a.phase === 'done') return 'stand';
    const want = a.heat > 1.1 ? 'battle' : a.heat > 0.3 ? 'tension' : 'calm';
    const rank = { calm: 0, tension: 1, battle: 2 };
    if (rank[want] > rank[a.name] || (want !== a.name && now > a.until)) a.name = want;
    if (want === a.name && want !== 'calm') a.until = now + (want === 'battle' ? 14 : 18);
    return a.name;
  }

  // ---------------------------------------------------------------- interface

  ui(name, who) { this.say(name, 0, who); }

  // apart: do not speak if anything of the same family spoke this many seconds ago.
  say(name, apart, who) {
    if (!this.live) return;
    if (name === 'comms') name = `comms_${this.caller(who)}`;
    const spec = UI_SOUNDS[name], takes = this.bank.ui.get(name);
    if (!spec || !takes) return;
    const now = this.ctx.currentTime, family = spec.family || name;
    if (now - (this.uiLast.get(family) ?? -100) < Math.max(spec.gap, apart)) return;
    this.uiLast.set(family, now);
    const src = this.ctx.createBufferSource();
    src.buffer = takes[(Math.random() * takes.length) | 0];
    if (spec.n > 1) src.playbackRate.value = rand(0.985, 1.015);
    src.connect(this.mixer.ui);
    src.start(now + 0.002);
  }

  caller(who) {
    if (BANNER_NOTES[who]) return who;
    return (SPEAKERS[who] && SPEAKERS[who].faction) || 'solmark';
  }

  // ---------------------------------------------------------------- where things are

  hear(from) {
    const l = this.listener, { x, z, dist, yaw } = from || NOTHING;
    if (Number.isFinite(x)) l.x = x;
    if (Number.isFinite(z)) l.z = z;
    if (Number.isFinite(dist)) l.dist = Math.max(10, dist);
    l.cos = Number.isFinite(yaw) ? Math.cos(yaw) : 1;
    l.sin = Number.isFinite(yaw) ? Math.sin(yaw) : 0;
    l.far = clamp(Math.log(l.dist / 48) / Math.log(600 / 48), 0, 1); // 0 on the ground, 1 when the basin is a map
    l.reach = 26 + l.dist * 0.62;                                    // about half the width of the view
    l.level = 10 ** (-15 * l.far ** 0.8 / 20);
    l.open = 17000 * 0.026 ** (l.far ** 1.25);                       // 17 kHz down to about 440 Hz
  }

  // Fills this.spot for a point on the ground.
  place(x, z) {
    const l = this.listener, dx = x - l.x, dz = z - l.z, off = Math.hypot(dx, dz) / l.reach, p = this.spot;
    p.off = off;
    p.gain = l.level / (1 + (off * 0.85) ** 2.4);
    p.pan = clamp((dx * l.cos - dz * l.sin) / l.reach, -1.4, 1.4) * 0.6;
    p.cut = l.open / (1 + off * off * 0.45);
    return p;
  }

  seen(sim, x, z) {
    const vis = sim && sim.intel && sim.intel.vis && sim.intel.vis[ME];
    return !vis || vis[cellOf(x, z)] === 2;
  }

  // ---------------------------------------------------------------- the battlefield, one frame at a time

  // Ask for a sound at a point. Equal sounds from about the same direction in one frame become one bigger one.
  offer(name, x, z, { gain = 1, rate = 1, seen = true, own = false } = NOTHING) {
    const q = this.queues.get(name);
    if (!q || !Number.isFinite(x) || !Number.isFinite(z)) return;
    const { spec } = q, p = this.place(x, z);
    let level = gain * p.gain, { cut } = p;
    if (!seen && !own) {
      if (!spec.loud) return;                    // out of sight and not loud enough to give itself away
      level *= 0.4;
      cut = Math.min(cut, 750);
    }
    if (spec.pri < 4) level *= 1 - this.listener.far * 0.7; // small arms do not carry up to the map view
    if (own && spec.floor && level < spec.floor) { level = spec.floor; cut = Math.max(cut, 2600); }
    if (level < 0.012) return;

    if (!q.used) this.dirty.push(q);
    let slot = null;
    for (let i = 0; i < q.used; i++) if (Math.abs(q.slots[i].pan - p.pan) < 0.35) { slot = q.slots[i]; break; }
    if (!slot && q.used < q.slots.length) {
      slot = q.slots[q.used++];
      slot.n = 0;
      slot.gain = 0;
    }
    if (!slot) slot = q.slots[0];
    slot.n++;
    if (level > slot.gain) { slot.gain = level; slot.pan = p.pan; slot.cut = cut; slot.rate = rate; }
  }

  // Turn this frame's wishes into voices.
  flush(now) {
    if (!this.dirty.length) return;
    const { mixer, voice: v, front, back } = this, { far } = this.listener;
    front.refill(now);
    back.refill(now);
    if (this.dirty.length > 1) this.dirty.sort(byWeight);
    const crowd = clamp((mixer.active - 5) / 13, 0, 1);  // 0 a skirmish, 1 as busy as it gets
    for (const q of this.dirty) {
      const { spec } = q, takes = this.bank.sounds.get(q.name);
      for (let i = 0; i < q.used; i++) {
        const s = q.slots[i];
        if (!takes || now - q.last < spec.gap) continue;
        const lead = spec.pri >= 7 || front.take();
        if (!lead && !back.take()) continue;
        q.last = now;
        q.take = takes.length > 1 ? (q.take + 1 + ((Math.random() * (takes.length - 1)) | 0)) % takes.length : 0;
        v.name = q.name;
        v.buffer = takes[q.take];
        v.gain = s.gain * Math.min(1.8, 1 + 0.27 * Math.log2(s.n)) * rand(0.88, 1.1) * (lead ? 1 : 0.26);
        v.pan = s.pan;
        v.cut = lead ? s.cut : Math.min(s.cut, 1900);
        v.wet = spec.wet * (1 + far * 1.3) * (1 - crowd * 0.7);
        v.rate = s.rate * rand(0.955, 1.045);
        v.delay = spec.late + rand(0, spec.spread * (1 + far * 3)) * Math.min(1, mixer.active / 5);
        v.weight = spec.pri * (0.35 + 0.65 * Math.min(1, s.gain)) * (lead ? 1 : 0.5);
        v.limit = spec.limit;
        // tails overlap into noise when there are many: cut them shorter the busier it is
        v.damp = crowd > 0 && spec.pri < 9 ? v.buffer.duration * (0.42 - 0.31 * crowd) * (spec.big ? 1.6 : 1) : 0;
        v.big = spec.big;
        v.loop = false;
        v.attack = 0;
        if (mixer.start(v, now) && spec.big && s.gain > 0.2) {
          const k = Math.min(1, s.gain);
          mixer.dip(now, 1 - 0.6 * k, 1 - 0.45 * k, 0.8 + v.buffer.duration * 0.3);
        }
      }
      q.used = 0;
    }
    this.dirty.length = 0;
  }

  // One sound at one place, now. For the test page and anything that is not an event.
  play(name, x = this.listener.x, z = this.listener.z, options) {
    if (!this.live) return;
    const now = this.ctx.currentTime;
    this.mixer.sweep(now);
    this.offer(name, x, z, options);
    this.flush(now);
  }

  handle(events, listener, sim) {
    if (!this.live) { this.follower(events, sim, 0); return; }
    const now = this.ctx.currentTime;
    this.hear(listener);
    if (sim && sim.time !== this.simTime) {
      this.simTime = sim.time;
      this.tickSeen = now;
      if (this.frozen && !this.paused) this.freeze(false, now);
    }
    this.falling = false;
    this.mixer.sweep(now);
    if (events) for (const e of events) if (e) this.event(e, sim, now);
    if (this.falling) this.offer('skyfall', this.listener.x, this.listener.z, { own: true });
    this.follower(events, sim, now);
    this.flush(now);
    const running = !this.frozen && now - this.tickSeen < 0.45;
    this.holdBeams(running && sim ? sim.beams : null, sim, now);
    if (now >= this.humAt) { this.humAt = now + 0.25; this.holdHum(running ? sim : null, now); this.holdWind(now); }
    if (this.offline) this.beat();              // no timers there
  }

  // Keeps count of the fighting for 'auto' music, and notices the end.
  follower(events, sim, now) {
    const a = this.auto;
    if (sim) {
      a.phase = (sim.mission && sim.mission.phase) || '';
      a.over = sim.over || null;
    }
    if (!now) return;
    a.heat *= Math.exp(-clamp(now - (a.at || now), 0, 1) / 7);
    a.at = now;
    if (events) for (const e of events) {
      if (!e) continue;
      if (e.t === 'hit' && e.owner === ME) a.heat += 0.45;
      else if (e.t === 'fire' && this.seen(sim, e.x, e.z)) a.heat += 0.035;
    }
    a.heat = Math.min(a.heat, 3);
  }

  event(e, sim, now) {
    const unit = id => (sim && sim.unit ? sim.unit(id) : undefined);
    switch (e.t) {
      case 'fire': return this.fire(e, unit(e.unit), sim);
      case 'impact': return this.impact(e, sim);
      case 'death': return this.death(e, sim);
      case 'blast': return this.offer(e.radius >= 24 ? 'blast_commander' : 'boom_large', e.x, e.z, { seen: this.seen(sim, e.x, e.z) });
      case 'wreck': {
        const w = sim && sim.wrecks && sim.wrecks.get(e.id);
        if (!w) return;
        const size = (DEFS[w.defId] || NOTHING).radius || 2;
        return this.offer('wreck', w.x, w.z, { seen: this.seen(sim, w.x, w.z), gain: clamp(0.5 + size * 0.12, 0.6, 1.5), rate: clamp(1.2 - size * 0.06, 0.6, 1.1) });
      }
      case 'shieldDown': case 'shieldUp': {
        const u = unit(e.id);
        if (!u) return;
        const dome = clamp((u.maxShield || 1200) / 6000, 0.15, 1);
        return this.offer(e.t === 'shieldDown' ? 'shield_down' : 'shield_up', u.x, u.z, { seen: u.owner === ME || this.seen(sim, u.x, u.z), gain: 0.65 + dome * 0.4, rate: 1.22 - dome * 0.28 });
      }
      case 'blink': return this.offer('blink', e.x1, e.z1, { seen: this.seen(sim, e.x1, e.z1) || this.seen(sim, e.x0, e.z0) });
      case 'dropImpact': {
        const big = (DEFS[e.defId] || NOTHING).experimental; // the Hierarch; spires and soldiers land lighter
        this.falling = false;                   // it is down already
        this.landed = now;
        this.mixer.hush('skyfall', now);
        return this.offer('drop', e.x, e.z, { own: true, gain: big ? 1 : 0.55, rate: big ? 0.92 : 1.25 });
      }
      case 'built': {
        const u = unit(e.id);
        if (u && u.owner === ME && u.def.domain === 'structure') this.offer('build_done', u.x, u.z, { own: true, rate: u.def.footprint > 2 ? 0.88 : 1 });
        return;
      }
      case 'upgraded': {
        const u = unit(e.id);
        if (u && u.owner === ME) this.offer('build_done', u.x, u.z, { own: true, rate: 0.82, gain: 1.2 });
        return;
      }
      case 'producedUnit': {
        const u = unit(e.by) || unit(e.id);
        if (u && u.owner === ME) this.offer('factory_done', u.x, u.z, { own: true });
        return;
      }
      case 'placed': {
        const u = unit(e.id);
        if (u && u.owner === ME) this.offer('placed', u.x, u.z, { own: true });
        return;
      }
      case 'order':
        if (e.owner === undefined || e.owner === ME) this.say(ORDER_SOUND[e.kind] || 'order', 0.35);
        return;
      case 'hit': return this.alarm(e, now);
      case 'stall': if (e.owner === ME && e.on) this.say('stall', 0); return;
      case 'reclaimed': if (e.owner === ME) this.say('reclaimed', 0); return;
      case 'relation':
        if ((e.a === 'solmark' || e.b === 'solmark') && Math.abs(e.delta) >= 2) this.say(e.delta > 0 ? 'relation_up' : 'relation_down', Math.abs(e.delta) < 6 ? 5 : 0);
        return;
      case 'objective':
        if (e.state === 'done') this.say('objective', 0);
        else if (e.state === 'failed') this.say('objective_failed', 0);
        return;
      case 'choice': this.say('choice', 0); return;
      case 'cine':
        this.heldUntil = now + 12;
        if (/arriv|drop|sky|fall/i.test(e.name || '') && now - this.landed > 0.5) this.falling = true;
        return;
      case 'over': this.say(e.result === 'victory' ? 'victory' : 'defeat', 0); return;
      default:
    }
  }

  // The horn is for news: first blood after a quiet spell, or trouble somewhere the player is not looking.
  alarm(e, now) {
    if (e.owner !== ME) return;
    const quiet = now - this.hitAt > 12, away = Number.isFinite(e.x) && this.place(e.x, e.z).off > 1.15;
    this.hitAt = now;
    if (quiet || away) this.say('alert', 10);
  }

  fire(e, u, sim) {
    if (e.kind === 'beam') return;              // held voices look after beams
    const def = u && u.def, own = !!u && u.owner === ME;
    let rate = (def && BANNER_PITCH[def.faction]) || 1, gain = 1;
    if (def && def.domain === 'structure') { rate *= 0.95; gain = 1.1; }
    if (e.kind === 'arty' && def && def.tier > 1) { rate *= 0.76; gain = 1.6; } // the long guns
    const breach = e.kind === 'breach' || e.weapon === 'breach' || e.ability === 'breach';
    this.offer(breach ? 'fire_breach' : `fire_${e.kind}`, e.x, e.z, { gain, rate, seen: own || this.seen(sim, e.x, e.z) });
  }

  impact(e, sim) {
    const { hit, x, z } = e, splash = e.splash || 0, kind = e.kind === 'cannon' && splash >= 5 ? 'breach' : e.kind;
    if (kind === 'beam' || kind === 'stomp') return;
    const seen = this.seen(sim, x, z);
    let name = IMPACTS[kind] || 'hit_plate', gain = 1;
    if (hit === 'shield') { name = 'hit_shield'; gain = kind === 'mg' ? 0.35 : 1; }
    else if (hit === 'water') name = 'hit_water';
    else if (hit === 'ground' && !EXPLODES.has(kind) && kind !== 'flak' && kind !== 'aamissile') { name = 'hit_dirt'; gain = kind === 'mg' ? 0.3 : 1; }
    this.offer(name, x, z, { gain, seen });
    if (kind === 'arty' && splash >= 9) this.offer('boom_medium', x, z, { gain: 0.8, seen });
    else if (EXPLODES.has(kind) && hit !== 'unit' && hit !== 'ground') this.offer(IMPACTS[kind], x, z, { gain: 0.6, seen });
  }

  death(e, sim) {
    const d = DEFS[e.defId] || NOTHING, seen = this.seen(sim, e.x, e.z), at = (name, o) => this.offer(name, e.x, e.z, { seen, ...o });
    if (d.faction === 'forsworn' && d.domain !== 'structure') at('unmake', d.experimental ? { rate: 0.6, gain: 1.8 } : { rate: d.role === 'revenant' ? 0.9 : 1 });
    if (d.deathBlast) return;                   // its own blast event is on the way
    if (d.faction === 'forsworn' && d.domain !== 'structure') return;
    if (e.big || d.experimental || d.footprint > 2) at('boom_large');
    else if (d.domain === 'structure' || d.tier > 1) at('boom_medium');
    else at('boom_small', { rate: clamp(1.25 - (d.radius || 2) * 0.12, 0.8, 1.2) });
  }

  // ---------------------------------------------------------------- held voices

  hold(name, gain, pan, cut, weight, now) {
    const buffer = this.bank.loops.get(name);
    if (!buffer) return null;
    const v = this.voice;
    v.name = name; v.buffer = buffer; v.gain = gain; v.pan = pan; v.cut = cut; v.weight = weight;
    v.wet = LOOPS[name].wet; v.rate = 1; v.delay = 0; v.limit = 0; v.big = false; v.loop = true; v.attack = 0.12; v.damp = 0;
    return this.mixer.start(v, now);
  }

  holdBeams(beams, sim, now) {
    if (beams) for (const b of beams) {
      const key = b.unit * 8 + (b.weapon || 0);
      let h = this.beams.get(key);
      if (h && now < h.next) { h.seen = now; continue; }
      const u = sim.unit && sim.unit(b.unit);
      // heard from the nearer end
      const l = this.listener, near = Math.hypot(b.x0 - l.x, b.z0 - l.z) < Math.hypot(b.x1 - l.x, b.z1 - l.z);
      const x = near ? b.x0 : b.x1, z = near ? b.z0 : b.z1;
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const p = this.place(x, z), dim = this.seen(sim, b.x0, b.z0) || this.seen(sim, b.x1, b.z1) ? 1 : 0.4;
      if (!h) {
        if (this.beams.size >= 3 || p.gain * dim < 0.012) continue;
        const dark = !!u && u.def.faction === 'forsworn';
        const strip = this.hold(dark ? 'beam_gaze' : 'beam_sun', p.gain * dim, p.pan, p.cut, 8, now);
        if (!strip) continue;
        h = { strip, next: 0, seen: 0, x, z, dark };
        this.beams.set(key, h);
        this.offer('beam_start', x, z, { seen: dim === 1, rate: dark ? 0.72 : 1 });
        this.flush(now);
      } else {
        this.mixer.steer(h.strip, { gain: p.gain * dim, pan: p.pan, cut: p.cut }, now);
      }
      h.x = x; h.z = z;
      h.seen = now;
      h.next = now + 0.08;
    }
    for (const [key, h] of this.beams) {
      if (now - h.seen < 0.16) continue;
      this.mixer.drop(h.strip, now, 0.16);
      this.beams.delete(key);
      this.offer('beam_stop', h.x, h.z, { rate: h.dark ? 0.72 : 1 });
      this.flush(now);
    }
  }

  // All of the player's builders near the view share one hum.
  holdHum(sim, now) {
    let sum = 0, pan = 0, cut = 0;
    if (sim && sim.units) for (const u of sim.units.values()) {
      if (u.owner !== ME || !u.work || !BUILDING.has(u.state)) continue;
      const p = this.place(u.x, u.z);
      if (p.off > 1.6) continue;
      const g = p.gain * (u.eff === undefined ? 1 : 0.4 + 0.6 * u.eff);
      sum += g;
      pan += p.pan * g;
      cut = Math.max(cut, p.cut);
    }
    if (sum < 0.03) {
      if (this.hum) { this.mixer.drop(this.hum, now, 0.35); this.hum = null; }
      return;
    }
    const gain = Math.min(1.7, 0.75 * sum ** 0.45) * (1 - this.listener.far * 0.6);
    if (this.hum) this.mixer.steer(this.hum, { gain, pan: pan / sum, cut }, now);
    else this.hum = this.hold('weld', gain, pan / sum, cut, 3, now);
  }

  // Dry wind over the salt, a little more of it the higher you go. Not a voice: it never competes for one.
  holdWind(now) {
    const buffer = this.bank.loops.get('wind');
    if (!buffer) return;
    if (!this.wind) {
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      src.buffer = buffer;
      src.loop = true;
      src.connect(gain).connect(this.mixer.world);
      src.start(now);
      this.wind = { src, fade: new Fader(gain.gain, 0) };
    }
    const level = Math.round((0.6 + this.listener.far) * 10) / 10;
    if (level !== this.wind.fade.to) this.wind.fade.go(level, 1.5, now);
  }

  endHeld(now) {
    for (const h of this.beams.values()) this.mixer.drop(h.strip, now, 0.16);
    this.beams.clear();
    if (this.hum) { this.mixer.drop(this.hum, now, 0.2); this.hum = null; }
  }
}

const NOTHING = Object.freeze({});
const byWeight = (a, b) => b.spec.pri * b.slots[0].gain - a.spec.pri * a.slots[0].gain;
const ORDER_SOUND = { attack: 'attack', attackMove: 'attack', ability: 'attack', build: 'build', reclaim: 'build', reclaimArea: 'build', repair: 'build' };

export { MOOD_NAMES };
