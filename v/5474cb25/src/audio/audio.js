// Everything the player hears. The game talks to this class only:
//
//   const audio = new Audio(settings)      see SLIDERS for the six levels, 0..1; night and silentMode are on or off
//   audio.setLevels(settings)              any time, also before there is any sound; setVolume(v) and setMusic(v) for one of them
//   audio.unlock()                         on the first click or key (it also listens for every one itself)
//   audio.ui('click')                      interface sounds. click, order, attack, build and queue are general: they wait a frame, and
//                                          give way to the sound of what really happened (ears.js for the page, watch.js for the game)
//   audio.ui('comms_varn')                 the radio: the caller's tones and then a voice (radio.js); ui('comms', { who, text, time }) says
//                                          whose words they are and for how many seconds they are shown; ui('comms', factionOrSpeakerId) works too
//   audio.handle(events, listener, sim)    once per frame: listener { x, z, dist } is where the camera looks and from how far;
//                                          an optional yaw keeps left and right correct when the view is turned
//   audio.step(unit, side)                 a heavy foot came down (without it the distance walked is counted here)
//   audio.music('calm')                    menu calm tension battle dread stand victory defeat, null for none ('menu' also clears the field),
//                                          or 'auto' to follow the fighting and the mission by itself
//   audio.sample('radio')                  what one of the sliders moves, played now
//   audio.report()                         voices, load times and the state of the sound device
//   audio.setPaused(on) audio.dispose()
//
// The world goes quiet by itself when the simulation stops ticking, and all of it sleeps while the tab is hidden.
import { clamp } from './synth.js';
import { SOUNDS, LOOPS } from './sounds.js';
import { UI_SOUNDS, BANNER_NOTES } from './uisounds.js';
import { kindOf, motorOf, strideOf } from './classes.js';
import { Bank } from './bank.js';
import { Mixer, Fader, MAX_VOICES, PHONE_VOICES } from './mixer.js';
import { Radio } from './radio.js';
import { Ears, frontOpen } from './ears.js';
import { Watch, leadOf, queueOf } from './watch.js';
import { Score, MOOD_NAMES } from './music.js';
import { DEFS } from '../data/units.js';
import { SPEAKERS } from '../data/story.js';
import { on } from '../features.js';
import { isSkirmish, isOut } from '../render/sides.js';

const ME = 0;                                   // the viewer is always player 0
const TIMER_MS = 120;
const STALL = 0.45;                             // no tick for this long means the game is paused
const HANDS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']; // an iPhone counts only some of these as a gesture, and not always the same ones
const GENERAL = new Set(['click', 'order', 'attack', 'build', 'queue', 'select']);
const BUILDING = new Set(['build', 'assist', 'repair', 'upgrade', 'capture']);
const BIG_GUNS = new Set(['heavy', 'arty', 'arty2', 'pd2', 'marshal']);
const RISES = 3;                                // seconds after he lands on one knee
const BANNER_PITCH = { solmark: 1, varn: 0.93, tidewright: 1.06, forsworn: 0.98 };

// What an impact sounds like when it meets armour. Ground, shield and water have their own.
const IMPACTS = {
  mg: 'hit_tick', shell: 'hit_plate', heavyshell: 'hit_heavy', cannon: 'hit_heavy', arty: 'boom_small', missile: 'boom_small',
  bomb: 'bomb_blast', flak: 'burst_flak', aamissile: 'burst_flak', needle: 'hit_shard', lance: 'hit_shard', breach: 'boom_medium',
};
const EXPLODES = new Set(['arty', 'missile', 'bomb', 'breach']); // these sound like themselves on the ground too

// What the player can set: [first value, bend, value that means "as mixed"]. bend: ears are not linear, but music that
// vanishes at half way is no use either.
const SLIDERS = { volume: [0.8, 1.5, 1], music: [0.5, 1.1, 1], sfx: [1, 1.5, 1], radio: [1, 1.5, 1], ambience: [0.8, 1.5, 0.8], uiSound: [0.8, 1.5, 0.8] };
const gainOf = (key, v) => {
  const n = Number(v ?? SLIDERS[key][0]);
  return Number.isFinite(n) ? (clamp(n, 0, 1) / SLIDERS[key][2]) ** SLIDERS[key][1] : null;
};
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
    this.levels = {};
    for (const key in SLIDERS) this.levels[key] = gainOf(key, s[key]) ?? gainOf(key);
    this.night = !!s.night;
    this.ctx = this.mixer = this.score = this.radio = null;
    this.broken = false;
    this.disposed = false;
    this.paused = false;
    this.frozen = false;                        // the battlefield is muted, by a pause or by a stopped clock
    this.mood = null;                           // what the game asked for
    this.auto = { heat: 0, name: 'calm', until: 0, phase: '', over: null };
    this.listener = { x: 256, z: 256, dist: 90, far: 0, reach: 80, cos: 1, sin: 0, level: 1 };
    this.spot = { gain: 0, pan: 0, cut: 0, off: 0 };
    this.hear(this.listener);
    this.queues = new Map();                    // sound name -> what this frame wants of it
    this.dirty = [];
    this.voice = { name: '', buffer: null, gain: 1, pan: 0, cut: 18000, wet: 0, rate: 1, delay: 0, weight: 1, limit: 0, big: false, loop: false, attack: 0, damp: 0 };
    // In a crowd only a few hits a second come to the front; the rest fall back into a duller, quieter layer and
    // past that are not played at all. That is what keeps a big fight a series of blows and not a roar.
    this.front = new Allowance(5.5, 3);
    this.back = new Allowance(12, 4);
    this.beams = new Map();
    this.held = new Map();                      // loops shared by everybody who makes that noise: name -> strip
    this.airs = new Map();                      // the surroundings: name -> { src, fade }
    this.striders = new Map();                  // heavy walkers in earshot: unit id -> how far since the last foot
    this.aims = new Map();                      // big guns: unit id -> { yaw, still }
    this.uiLast = new Map();
    this.want = null;                           // a general interface sound waiting for something better
    this.shown = 0;                             // how many interface sounds were asked for, to tell whether anybody spoke
    this.saidAt = this.frameAt = -1e9;
    this.watch = new Watch(this);
    this.game = null;
    this.badge = '';                            // whose two notes answer a click and an order, when it is not Solmark
    this.clocks();
    this.simTime = -1;
    this.falling = false;                       // a cinematic announced something coming down this frame
    for (const name in SOUNDS) {
      const slot = () => ({ n: 0, gain: 0, pan: 0, cut: 0, rate: 1, wet: 0 });
      this.queues.set(name, { name, spec: SOUNDS[name], used: 0, slots: [slot(), slot()], last: -10, take: -1 });
    }

    this.bank = s.bank || new Bank();
    this.offline = !!s.context;                 // the test page renders the whole engine into an OfflineAudioContext
    this.small = s.small ?? (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
    if (this.small) this.bank.few = true;
    this.wake = { asked: 0, tries: 0, fails: 0, at: -1e9, seen: 0, seenAt: 0, stuck: false, early: false, rebuilt: 0, builtIn: 0 };
    if (this.offline) { this.build(s.context); return; }

    this.warm = setTimeout(() => this.bank.start().then(() => this.beat()), 30);
    if (typeof window === 'undefined') return;
    this.early = setTimeout(() => { if (!this.ctx && !this.disposed && !document.hidden) this.build(); }, 600);     // opening the device takes a moment: not on the first touch
    this.ears = new Ears(this);
    this.onHand = () => this.unlock();
    this.onSight = () => this.sleep(document.hidden);
    for (const e of HANDS) window.addEventListener(e, this.onHand, { passive: true, capture: true });
    for (const e of ['focus', 'pageshow']) window.addEventListener(e, this.onSight);
    document.addEventListener('visibilitychange', this.onSight);
    this.session(s.silentMode);
  }

  // Everything measured on the clock of the sound device, which starts again at zero with a new one.
  clocks() {
    this.tickSeen = this.heldUntil = this.slowAt = this.motorAt = this.gustAt = this.saltAt = 0;     // heldUntil: a cinematic may stop the clock without being a pause
    this.landed = this.hitAt = this.steppedAt = -100;
    this.riseAt = 0;                            // on the battle's clock: when the Hierarch gets up
    this.uiLast.clear(); this.beams.clear(); this.held.clear(); this.airs.clear();
    this.auto.at = this.auto.until = 0;
    for (const a of [this.front, this.back]) { a.at = 0; a.left = a.most; }
    for (const q of this.queues.values()) q.last = -10;
  }

  // ---------------------------------------------------------------- life cycle
  // A phone takes the sound away whenever it likes: a call, another app, the lock. The device is then "suspended",
  // "interrupted" or closed, it often comes back only from inside a touch, and sometimes it says it runs and does not.
  // So every touch asks again, and a device that keeps refusing is thrown away and made anew; the finished sounds are kept.

  build(context) {
    const t0 = performance.now();
    try {
      const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!context && !Ctx) { this.broken = true; return; }
      const ctx = this.ctx = context || new Ctx({ latencyHint: 'interactive' });
      this.mixer = new Mixer(ctx, { voices: this.small ? PHONE_VOICES : MAX_VOICES, levels: this.levels });
      this.mixer.setNight(this.night);
      this.radio = new Radio(this.mixer, this.bank);
      this.score = new Score(ctx, this.mixer.music, this.bank);
      this.frozen = false;
      if (this.offline) {
        this.mixer.openSpace(false, true);
        this.score.openSpace(false, true);
        return;
      }
      ctx.onstatechange = () => { if (ctx === this.ctx) this.stateChanged(); };
      this.wake.seen = 0; this.wake.seenAt = performance.now(); this.wake.stuck = false;
      clearInterval(this.timer);
      this.timer = setInterval(() => this.beat(), TIMER_MS);
      const { score, mixer } = this;
      setTimeout(() => { if (ctx === this.ctx) score.openSpace(this.small); }, 60); // apart, so neither is felt
      setTimeout(() => { if (ctx === this.ctx) mixer.openSpace(this.small); }, 260);
      this.wake.builtIn = performance.now() - t0;
    } catch (e) {
      this.broken = true;                       // no sound device, or none allowed: the game plays on in silence
      this.ctx = this.mixer = this.score = this.radio = null;
      console.info('Sound is off:', e && e.message);
    }
  }

  // Called from every touch and key. Costs nothing while all is well.
  unlock() {
    if (this.disposed || this.broken || this.offline) return;
    const w = this.wake;
    if (this.ctx && this.ctx.state === 'running' && !w.stuck) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const t = performance.now();
    if (!w.asked) { w.asked = t; w.tries = 0; }
    if (this.ctx && (w.stuck || this.ctx.state === 'closed' || (w.tries >= 2 && t - w.asked > 1500 * 2 ** Math.min(w.fails, 4)))) this.renew();    // ever more patient: a phone call can be long
    else if (!this.ctx) this.build();
    if (!this.ctx) return;
    w.tries++; w.at = t;
    this.resume();
  }

  resume() {
    const p = this.ctx.resume();
    if (p && p.catch) p.catch(() => {});
  }

  // The device is gone for good: a new one, with the same buffers.
  renew() {
    const old = this.ctx;
    this.ctx = null;
    old.onstatechange = null;
    if (old.state !== 'closed') try { old.close().catch(() => {}); } catch { /* it is past caring */ }
    this.clocks();
    this.wake.asked = performance.now(); this.wake.tries = 0; this.wake.rebuilt++; this.wake.fails++;
    this.build();
  }

  stateChanged() {
    const w = this.wake;
    const { state } = this.ctx, away = typeof document !== 'undefined' && document.hidden;
    if (state !== 'running') {
      if (state === 'closed') w.stuck = true; else if (state === 'suspended' && !away) this.resume();       // not our doing: a call that ended, a headset pulled out
      return;
    }
    w.asked = 0; w.tries = 0; w.fails = 0; w.stuck = false; w.early = false; w.seenAt = performance.now();
    if (away) return;
    this.mixer.door.go(1, 0.25, this.ctx.currentTime);
    this.beat();
  }

  get awake() { return !!this.ctx && !this.disposed && (this.offline || (this.ctx.state === 'running' && !this.wake.stuck)); }
  // Also for the moment after a touch: the sound of the very press that wakes the device may wait for it. The battle may not, or it would all come at once.
  get live() { return this.awake || (!!this.ctx && !this.disposed && performance.now() - this.wake.at < 400); }

  sleep(hidden) {
    if (!this.ctx || this.disposed || this.ctx.state === 'closed') return;
    clearTimeout(this.nap);
    const now = this.ctx.currentTime;
    if (hidden) {
      // nothing that was in the air now may be heard on the way back
      this.want = null;
      this.endHeld(now); this.radio.hush(now); this.mixer.cut(now);
      this.mixer.door.go(0, 0.05, now);
      this.nap = setTimeout(() => { if (document.hidden && this.ctx) { const p = this.ctx.suspend(); if (p && p.catch) p.catch(() => {}); } }, 80);
      return;
    }
    if (this.ctx.state === 'running') { this.mixer.door.go(1, 0.25, now); return; }
    this.resume();                              // enough on a computer; a phone may want a touch first, and unlock() is waiting for one
    this.nap = setTimeout(() => { if (!document.hidden && this.ctx && this.ctx.state !== 'running') this.resume(); }, 300);
  }

  // It says it is running. Is its clock?
  pulse() {
    const w = this.wake, { ctx } = this, t = performance.now();
    if (this.offline || ctx.state !== 'running' || document.hidden || ctx.currentTime !== w.seen) { w.seen = ctx.currentTime; w.seenAt = t; w.stuck = ctx.state === 'closed'; return; }
    if (t - w.seenAt > 1500) w.stuck = true;    // the next touch gets a new one
  }

  // Decides whether the silent switch of a phone silences the game too.
  session(loud) {
    try { if ('audioSession' in navigator) navigator.audioSession.type = loud ? 'playback' : 'ambient'; } catch { /* an older system */ }
  }

  setLevels(s = {}) {
    for (const key in SLIDERS) if (s[key] !== undefined) this.setLevel(key, s[key]);
    if (s.night !== undefined && !!s.night !== this.night) { this.night = !!s.night; if (this.mixer) this.mixer.setNight(this.night); }
    if (s.silentMode !== undefined) this.session(s.silentMode);
  }
  setLevel(key, v) {
    const g = gainOf(key, v);
    if (g === null || g === this.levels[key]) return;
    this.levels[key] = g;
    if (this.mixer) this.mixer.level(key, g, this.ctx.currentTime);
  }
  setVolume(v) { this.setLevel('volume', v); }
  setMusic(v) { this.setLevel('music', v); }

  // What a slider moves, so it can be judged by ear while the battle stands still.
  sample(key) {
    if (!this.awake || !this.levels[key] || !this.levels.volume) return;
    const now = this.ctx.currentTime, { mixer, bank } = this;
    if (now - (this.uiLast.get('sample') ?? -9) < 0.12) return;
    this.uiLast.set('sample', now); this.shown++; this.saidAt = performance.now();
    if (key === 'uiSound') { this.say('select', 0); this.say('order', 0, { delay: 0.22 }); this.say('alert', 0, { delay: 0.62, gain: 0.7 }); }
    else if (key === 'radio') { this.radio.open('solmark', { who: 'lunn', text: 'Quill Station to all banners. We hear you.' }, now); this.radio.shop = true; }
    else if (key === 'ambience') for (const name of ['wind', 'base']) this.shop(bank.loops.get(name), mixer.sliders.ambience.node, now, 1, 2.6);
    else if (key === 'sfx' || key === 'volume') {
      const to = key === 'sfx' ? mixer.sliders.sfx.node : mixer.sum, one = (name, at, g) => this.shop(bank.sounds.get(name)?.[0], to, now + at, g);
      one('fire_cannon', 0, 0.8); one('hit_heavy', 0.34, 0.8); one('boom_small', 0.42, 0.7);
    }
  }
  shop(buffer, to, at, g, seconds = 0) {
    if (!buffer) return;
    const src = this.ctx.createBufferSource(), amp = this.ctx.createGain();
    src.buffer = buffer; src.connect(amp).connect(to); amp.gain.value = g;
    if (seconds) {
      amp.gain.setValueAtTime(0, at); amp.gain.linearRampToValueAtTime(g, at + 0.3);
      amp.gain.setValueAtTime(g, at + seconds - 0.8); amp.gain.linearRampToValueAtTime(0, at + seconds); src.loop = true;
    }
    src.start(at); if (seconds) src.stop(at + seconds);
    src.onended = () => amp.disconnect();
  }

  report() {
    const { ctx, mixer, bank, wake } = this;
    return { state: ctx ? ctx.state : this.broken ? 'none' : 'waiting', stuck: wake.stuck, rebuilt: wake.rebuilt, deskMs: Math.round(wake.builtIn), voices: mixer?.active || 0, peak: mixer?.peakVoices || 0, most: mixer?.voices || 0,
      held: [...this.held.keys()], airs: [...this.airs.keys()], baked: bank.baked, bakeMs: Math.round(bank.took), few: bank.few, failed: bank.failed };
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
    this.mixer.airFade.go(on ? 0.35 : 1, on ? 0.5 : 0.3, now);  // the wind does not stop because somebody is thinking
    this.mixer.musicRest = on ? 0.6 : 1;
    this.mixer.duck.go(this.mixer.musicRest, 0.5, now);
    if (on) this.endHeld(now);
  }

  // Back to the title: the battle is gone, not paused, so the music comes forward again.
  leaveField(now) {
    this.freeze(true, now);
    this.endAir(now); this.radio.hush(now);
    this.game = this.want = null; this.riseAt = 0; this.striders.clear(); this.aims.clear();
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
    for (const t of [this.warm, this.early, this.nap, this.wantTimer]) clearTimeout(t);
    this.bank.cancel();
    if (this.ears) {
      this.ears.dispose();
      for (const e of HANDS) window.removeEventListener(e, this.onHand, { capture: true });
      for (const e of ['focus', 'pageshow']) window.removeEventListener(e, this.onSight);
      document.removeEventListener('visibilitychange', this.onSight);
    }
    const { ctx } = this;
    if (!ctx || this.offline) return;
    ctx.onstatechange = null;
    this.mixer.door.go(0, 0.1, ctx.currentTime);
    this.score.stop(0.1, ctx.currentTime);
    setTimeout(() => { if (ctx.state !== 'closed') ctx.close().catch(() => {}); }, 200);
  }

  // The slow clock: music, dips, and noticing that the game has stopped.
  beat() {
    if (this.ctx) this.pulse();
    if (!this.awake) return;
    const now = this.ctx.currentTime, mute = !this.levels.music || !this.levels.volume;
    this.score.wanted = mute ? null : this.mood === 'auto' ? this.follow(now) : this.mood;      // nobody plays for an empty hall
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
    this.beat();
  }

  // Picks a mood from the mission and from how much shooting there has been. Slow to change its mind.
  follow(now) {
    const a = this.auto;
    if (a.over) return a.over === 'victory' ? 'victory' : 'defeat';
    if (a.phase === 'arrival') return 'dread';
    if (a.phase === 'stand' || (a.phase === 'done' && !a.free)) return 'stand';
    const want = a.heat > 1.1 ? 'battle' : a.heat > 0.3 ? 'tension' : 'calm';
    const rank = { calm: 0, tension: 1, battle: 2 };
    if (rank[want] > rank[a.name] || (want !== a.name && now > a.until)) a.name = want;
    if (want === a.name && want !== 'calm') a.until = now + (want === 'battle' ? 14 : 18);
    return a.name;
  }

  // ---------------------------------------------------------------- interface

  ui(name, who) {
    if (this.ears) this.ears.spoken = true;
    if (name === 'none') return;
    if (name === 'comms_end') { if (this.awake) this.radio.close(this.ctx.currentTime); return; }
    if (name.startsWith('comms')) {
      this.shown++; this.saidAt = performance.now();
      if (this.awake) this.radio.open(this.caller(name === 'comms' ? who?.who || who : name.slice(6)), who?.text ? who : null, this.ctx.currentTime);
      return;
    }
    if (!GENERAL.has(name) || this.offline) { this.say(name, 0); return; }
    if (name === 'click' && (this.want || performance.now() - this.saidAt < 60)) return;        // somebody already said what this press did
    this.want = { name, node: this.ears?.node, heard: this.shown };
    clearTimeout(this.wantTimer);
    this.wantTimer = setTimeout(() => this.settle(), performance.now() - this.frameAt < 100 ? 70 : 0);  // handle() comes first while a battle runs
  }

  // The general sound, unless the last frame knew better.
  settle() {
    const w = this.want;
    if (!w) return;
    this.want = null; clearTimeout(this.wantTimer);
    let { name } = w;
    if (name === 'select') { this.say('select', 0, { gain: this.answer(1) ? 0.7 : 1 }); return; }
    if (w.heard !== this.shown) return;
    if (name === 'click') name = this.ears ? this.ears.nameOf(w.node) : name;
    else if (name === 'queue' && this.game?.sim && queueOf(this.game.sim) < this.watch.queued) name = 'unqueue';
    if (name !== 'none') this.say(name, 0);
  }

  // Whoever was picked, or sent, says so in the voice of its kind.
  answer(gain, { def = this.game?.sim && leadOf(this.game, this.game.sim), rate = 1, delay = 0.03, apart = 0 } = {}) {
    if (!on('answers')) return false;
    const kind = def && kindOf(def);
    return !!kind && this.say(`is_${kind}`, apart, { gain, delay, rate: rate * (BANNER_PITCH[def.faction] || 1) * (def.tier > 1 && kind !== 'daybreaker' ? 0.92 : 1) });
  }

  /** Did this one speak in the last so many seconds? */
  spoke(name, seconds) { return !!this.ctx && this.ctx.currentTime - (this.uiLast.get(UI_SOUNDS[name]?.family || name) ?? -100) < seconds; }

  // apart: do not speak if anything of the same family spoke this many seconds ago.
  say(name, apart, { gain = 1, rate = 1, delay = 0 } = NOTHING) {
    const spec = UI_SOUNDS[name];
    if (!spec) return false;
    if (name !== 'hover' && name !== 'slide') { this.shown++; this.saidAt = performance.now(); }
    const takes = (this.badge && this.bank.ui.get(`${name}_${this.badge}`)) || this.bank.ui.get(name);
    if (!takes || !this.live || !this.levels.uiSound) return false;
    const now = this.ctx.currentTime, family = spec.family || name;
    if (now - (this.uiLast.get(family) ?? -100) < Math.max(spec.gap, apart)) return false;
    if (!this.offline && this.ctx.state !== 'running') {        // still waking up: the one that woke it, not a pile of them
      if (this.wake.early) return false;
      this.wake.early = true;
    }
    this.uiLast.set(family, now);
    const src = this.ctx.createBufferSource();
    src.buffer = takes[(Math.random() * takes.length) | 0];
    src.playbackRate.value = rate * (spec.n > 1 ? rand(0.985, 1.015) : 1);
    if (gain === 1) src.connect(this.mixer.ui);
    else { const amp = this.ctx.createGain(); amp.gain.value = gain; src.connect(amp).connect(this.mixer.ui); src.onended = () => amp.disconnect(); }
    src.start(now + 0.002 + delay);
    return true;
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
    return !vis || vis[sim.map.cellOf(x, z)] === 2;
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
        const lead = spec.pri >= 7 || spec.floor || front.take();         // a floor marks news from the player's own yard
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
          const k = Math.min(1, s.gain) * Math.min(1, this.levels.sfx);      // no room for what nobody hears
          if (k > 0) mixer.dip(now, 1 - 0.6 * k, 1 - 0.45 * k, 0.8 + v.buffer.duration * 0.3);
        }
      }
      q.used = 0;
    }
    this.dirty.length = 0;
  }

  // One sound at one place, now. For the test page and anything that is not an event.
  play(name, x = this.listener.x, z = this.listener.z, options) {
    if (!this.awake) return;
    const now = this.ctx.currentTime;
    this.mixer.sweep(now);
    this.offer(name, x, z, options);
    this.flush(now);
  }

  handle(events, listener, sim, game = globalThis.threeBanners) {
    this.frameAt = performance.now(); this.game = game && game.sim === sim ? game : null;
    if (this.radio && events) this.radio.hear(events);
    if (!this.awake) { this.follower(events, sim, 0); this.want = null; if (sim) this.watch.begin(this.game, sim); return; }
    const now = this.ctx.currentTime, flies = sim?.players?.[ME]?.faction;
    if (flies && (flies === 'solmark' ? '' : flies) !== this.badge) { this.badge = flies === 'solmark' ? '' : flies; if (this.badge) this.bank.wear(this.badge); }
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
    if (sim && sim.units) { this.watch.look(this.game, sim, now); if (!this.frozen) this.walk(sim, now); }
    this.settle();
    this.mark = this.shown;
    if (sim && sim.units) this.watch.queued = queueOf(sim);
    if (this.radio.said.length && frontOpen() && !this.radio.shop) this.radio.hush(now);
    this.flush(now);
    const running = !this.frozen && now - this.tickSeen < 0.45;
    this.holdBeams(running && sim ? sim.beams : null, sim, now);
    if (now >= this.slowAt) { this.slowAt = now + 0.22; this.holdLoops(running ? sim : null, now); this.surround(sim, now); }
    if (this.offline) this.beat();              // no timers there
  }

  /** Something was said since the last frame, or is about to be: a mode that ends now ended for a reason. */
  get news() { return this.shown !== this.mark || (!!this.want && this.want.name !== 'click'); }

  // Keeps count of the fighting for 'auto' music, and notices the end.
  follower(events, sim, now) {
    const a = this.auto;
    if (sim) {
      a.phase = (sim.mission && sim.mission.phase) || ''; a.free = isSkirmish(sim);          // without a story there is no last stand to play for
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
        if (big && sim) this.riseAt = sim.time + RISES;
        return this.offer('drop', e.x, e.z, { own: true, gain: big ? 1 : 0.55, rate: big ? 0.92 : 1.25 });
      }
      case 'built': {
        const u = unit(e.id);
        if (!u || u.owner !== ME) return;
        if (u.def.experimental) this.offer('giant_done', u.x, u.z, { own: true });
        else if (u.def.domain === 'structure') this.offer('build_done', u.x, u.z, { own: true, rate: u.def.footprint > 2 ? 0.88 : 1 });
        return;
      }
      case 'upgraded': {
        const u = unit(e.id);
        if (u && u.owner === ME) this.offer('upgrade_done', u.x, u.z, { own: true });
        if (u && u.owner === ME && u.def.factory && sim.tier2) this.say('tier2', 0);
        return;
      }
      case 'captured':
        if (e.to === ME) { this.offer('upgrade_done', e.x, e.z, { own: true }); this.say('ready', 0, { delay: 0.25 }); }
        else if (e.from === ME) this.say('lost', 0);
        return;
      case 'producedUnit': {
        const u = unit(e.id), by = unit(e.by) || u;
        if (!by) return;
        if (by.def.role === 'votive') return this.offer('emerge', by.x, by.z, { seen: this.seen(sim, by.x, by.z) });
        if (by.owner !== ME) return;
        this.offer('factory_done', by.x, by.z, { own: true });
        if (u) this.answer(0.6, { def: u.def, delay: 0.4, apart: 2.5 });       // you hear what rolled out without looking
        if (by.def.factory && !by.repeat && !by.queue?.length && !e.first) this.say('factory_idle', 0, { delay: 0.9 });
        return;
      }
      case 'placed': {
        const u = unit(e.id);
        if (u && u.owner === ME) this.offer('placed', u.x, u.z, { own: true });
        return;
      }
      case 'order':
        if (e.owner !== undefined && e.owner !== ME) return;
        if (this.say(ORDER_SOUND[e.kind] || 'order', 0.2) && e.kind !== 'build' && e.kind !== 'rally') this.answer(0.55, { rate: 1.07, delay: 0.1, apart: 1.8 });
        return;
      case 'unplanned': case 'replanned':
        if (e.owner !== ME) return;
        this.say(e.t === 'unplanned' ? 'unqueue' : 'replan', 0);
        if (e.alloy > 0) this.say('reclaimed', 0, { delay: 0.12 });            // the frame came down
        return;
      case 'hit': return this.alarm(e, now);
      case 'stall':
        if (e.owner !== ME) return;
        if (e.on) this.say(e.res === 'alloy' ? 'stall_alloy' : 'stall', 0);
        else this.say('stall_over', 0);
        return;
      case 'reclaimed': if (e.owner === ME) this.say('reclaimed', 0); return;
      case 'relation':
        if (isSkirmish(sim) || (e.a !== 'solmark' && e.b !== 'solmark')) return;
        if (e.value <= WAR && e.value - e.delta > WAR) this.say('betrayal', 0);
        else if (Math.abs(e.delta) >= 2) this.say(e.delta > 0 ? 'relation_up' : 'relation_down', Math.abs(e.delta) < 6 ? 5 : 0);
        return;
      case 'objective':
        if (e.state === 'active') { if (!isSkirmish(sim)) this.say('objective_new', 0, { delay: 0.25 }); }        // in a skirmish: one more is out, and 'beaten' has said so
        else if (e.state === 'done') this.say('objective', 0);
        else if (e.state === 'failed') this.say('objective_failed', 0);
        return;
      case 'beaten':                                                           // the same two as for the goal, which may be decided by it in this very moment: only one is heard
        this.say(e.owner === ME || sim?.diplomacy.allied(ME, e.owner) ? 'objective_failed' : 'objective', 0);
        return;
      case 'spot':                                                             // a lookout or a yard has changed hands
        if (e.owner === ME) this.say('objective_new', 0); else if (e.was === ME) this.say('objective_failed', 0);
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
    if (!quiet && !away) return;
    if (e.id !== undefined && e.id === this.watch.marshal?.id) this.say('alert_marshal', 14);
    else this.say('alert', 10);
  }

  fire(e, u, sim) {
    if (e.kind === 'beam') return;              // held voices look after beams
    const def = u && u.def, own = !!u && u.owner === ME;
    let rate = (def && BANNER_PITCH[def.faction]) || 1, gain = 1;
    if (def && def.domain === 'structure') { rate *= 0.95; gain = 1.1; }
    if (e.kind === 'arty' && def && def.tier > 1) { rate *= 0.76; gain = 1.6; } // the long guns
    if (e.kind === 'heavyshell' && def?.look) { rate *= 0.78; gain = 1.45; }    // a bigger gun than usual, see data/tier2.js
    if (def && def.domain === 'air' && e.kind !== 'bomb') { rate *= 1.22; gain = 0.8; } // light barrels, and nothing under them to ring
    else if (def && def.role === 'scout') rate *= 1.14;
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
    const d = DEFS[e.defId] || NOTHING, seen = e.owner === ME || this.seen(sim, e.x, e.z), at = (name, o) => this.offer(name, e.x, e.z, { seen, ...o });
    if (e.owner === ME && (d.domain === 'structure' || d.experimental) && !isOut(sim, ME)) this.say('lost', 0);       // beaten: all that is left goes dark, one after the other
    if (d.faction === 'forsworn' && d.domain !== 'structure') at('unmake', d.experimental ? { rate: 0.6, gain: 1.8 } : { rate: d.role === 'revenant' ? 0.9 : 1 });
    if (d.deathBlast) return;                   // its own blast event is on the way
    if (d.faction === 'forsworn' && d.domain !== 'structure') return;
    if (d.domain === 'structure') at('collapse', { rate: clamp(1.25 - (d.footprint || 2) * 0.1, 0.75, 1.15) });
    else if (d.domain === 'air') at('fall_air', { rate: clamp(1.3 - (d.radius || 2) * 0.12, 0.75, 1.2) });
    if (e.big || d.experimental || d.footprint > 2) at('boom_large');
    else if (d.domain === 'structure' || d.tier > 1) at('boom_medium');
    else at('boom_small', { rate: clamp(1.25 - (d.radius || 2) * 0.12, 0.8, 1.2) });
  }

  // ---------------------------------------------------------------- held voices

  // A big foot comes down. side: 0 or 1. From the walking legs themselves if somebody calls it, else from the distance covered.
  step(u, side = 0) {
    if (!this.awake || this.frozen || !u || !strideOf(u.def)) return;
    this.steppedAt = this.ctx.currentTime; this.foot(u, side);
  }
  foot(u, side) {
    const giant = u.def.experimental, boss = u.def.role === 'hierarch';
    this.offer(giant ? 'step_giant' : 'step_frame', u.x, u.z, { seen: true, gain: giant ? 1 : 0.9, rate: (boss ? 0.82 : giant ? 1.08 : BANNER_PITCH[u.def.faction] || 1) * (side ? 0.96 : 1.02) });
  }
  walk(sim, now) {
    if (this.riseAt && sim.time >= this.riseAt) {
      const boss = sim.mission?.boss; this.riseAt = 0;
      if (boss && !boss.dead) this.offer('boss_rise', boss.x, boss.z, { own: true });
    }
    if (now - this.steppedAt < 4) return;       // the legs are reporting by themselves
    for (const [id, w] of this.striders) {
      const u = sim.unit(id); if (!u || u.dead) { this.striders.delete(id); continue; }
      const d = Math.hypot(u.x - w.x, u.z - w.z); w.x = u.x; w.z = u.z;
      if (d > 8) continue;                      // it was put somewhere, it did not walk
      w.far += d;
      const stride = strideOf(u.def); if (w.far < stride) continue;
      w.far %= stride; w.side ^= 1;
      if (u.owner === ME || this.seen(sim, u.x, u.z)) this.foot(u, w.side);
    }
  }

  hold(name, gain, pan, cut, weight, now, rate = 1) {
    const buffer = this.bank.loops.get(name);
    if (!buffer) return null;
    const v = this.voice;
    v.name = name; v.buffer = buffer; v.gain = gain; v.pan = pan; v.cut = cut; v.weight = weight;
    v.wet = LOOPS[name].wet; v.rate = rate; v.delay = 0; v.limit = 0; v.big = false; v.loop = true; v.attack = 0.12; v.damp = 0;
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

  // Builders, factories and motors. Everybody near the view who makes the same noise shares one voice, placed where most of
  // it comes from. What stands still is silent: thirty idling engines would be a carpet, and the carpet would hide the news.
  holdLoops(sim, now) {
    const mix = this.mix ||= new Map(), l = this.listener;
    for (const m of mix.values()) m.sum = m.pan = m.cut = m.rate = 0;
    const add = (name, u, share, rate) => {
      const p = this.place(u.x, u.z); if (p.off > 1.6) return;
      let m = mix.get(name); if (!m) mix.set(name, m = { name, sum: 0, pan: 0, cut: 0, rate: 0 });
      const g = p.gain * share; m.sum += g; m.pan += p.pan * g; m.rate += rate * g; m.cut = Math.max(m.cut, p.cut);
    };
    if (sim && sim.units) for (const u of sim.units.values()) {
      const { def } = u, own = u.owner === ME;
      if (!own && !this.seen(sim, u.x, u.z)) continue;
      if (own && u.work && !u.paused) {
        const share = u.eff === undefined ? 1 : 0.4 + 0.6 * u.eff;
        if (u.state === 'reclaim') add('salvage', u, share, 1); else if (BUILDING.has(u.state)) add('weld', u, share, 1);
      }
      if (own && u.state === 'produce' && !u.paused) add('works', u, 0.35 + 0.65 * (u.eff ?? 1), def.tier > 1 ? 0.88 : 1);
      if (strideOf(def) && !this.striders.has(u.id)) this.striders.set(u.id, { x: u.x, z: u.z, far: 0, side: 0 });
      if (def.role === 'hierarch') add('presence', u, 1, 1);
      if (BIG_GUNS.has(def.role) && u.built >= 1) this.traverse(u);
      const motor = def.speed ? motorOf(def) : null;
      if (motor && (def.domain === 'air' ? u.alt > 1 : u.speed > def.speed * 0.15)) add(motor[0], u, motor[2], motor[1] * (0.86 + 0.18 * Math.min(1, u.speed / def.speed)));
    }
    this.flush(now);
    const busy = this.mixer.active / this.mixer.voices, most = busy > 0.75 ? 1 : this.small ? 3 : 5;      // a battle needs the voices more than its motors do
    const wanted = [...mix.values()].filter(m => m.sum > (this.held.has(m.name) ? 0.025 : 0.05)).sort((a, b) => (LOUD[b.name] || 1) * b.sum - (LOUD[a.name] || 1) * a.sum).slice(0, most);
    for (const [name, strip] of this.held) if (!wanted.some(m => m.name === name)) { this.mixer.drop(strip, now, 0.4); this.held.delete(name); }
    for (const m of wanted) {
      const at = { gain: Math.min(1.7, 0.75 * m.sum ** 0.45) * (1 - l.far * (m.name === 'weld' || m.name === 'salvage' ? 0.6 : 0.75)), pan: m.pan / m.sum, cut: m.cut, rate: m.rate / m.sum };
      const strip = this.held.get(m.name);
      if (strip) this.mixer.steer(strip, at, now, 0.12);
      else { const fresh = this.hold(m.name, at.gain, at.pan, at.cut, 3, now, at.rate); if (fresh) this.held.set(m.name, fresh); }
    }
  }

  // A heavy gun that starts to turn after a rest.
  traverse(u) {
    const yaw = u.aim?.[0]?.yaw; if (yaw === undefined) return;
    const a = this.aims.get(u.id); if (!a) { this.aims.set(u.id, { yaw, still: 0 }); return; }
    const d = Math.abs(Math.atan2(Math.sin(yaw - a.yaw), Math.cos(yaw - a.yaw))); a.yaw = yaw;
    if (d < 0.03) { a.still++; return; }
    if (d > 0.1 && a.still > 5) { a.still = 0; this.offer('turret', u.x, u.z, { rate: u.def.radius > 3.4 ? 0.85 : 1.1 }); }
  }

  // The basin around the view: wind that picks up with height, brine near the lakes, the hum of the base where there is one,
  // and once in a while a gust or the crust of the pan cracking. None of it is a voice: it never competes for one.
  surround(sim, now) {
    if (!this.levels.ambience || !sim) { this.endAir(now); return; }
    const l = this.listener, near = 1 - l.far;
    let wet = 0, base = 0;
    if (sim.map?.water) for (let i = 0; i < 9; i++) {
      const a = i * 0.785, r = i ? l.reach * 0.6 : 0, x = l.x + Math.cos(a) * r, z = l.z + Math.sin(a) * r;
      if (x > 0 && z > 0 && x < sim.map.size && z < sim.map.size) wet += sim.map.water[sim.map.cellOf(x, z)] ? 1 / 9 : 0;
    }
    if (sim.units) for (const u of sim.units.values()) {
      if (u.owner !== ME || u.def.domain !== 'structure' || u.built < 1) continue;
      const d = Math.hypot(u.x - l.x, u.z - l.z) / (l.reach + 14); if (d < 1.4) base += (1 - d / 1.4) * (u.def.footprint || 2) * 0.09;
    }
    this.air('wind', 0.6 + l.far, now); this.air('shore', Math.min(1, wet * 2.2) * near, now); this.air('base', Math.min(1.2, base ** 0.7) * (0.35 + 0.65 * near), now);
    if (!this.gustAt) { this.gustAt = now + rand(9, 20); this.saltAt = now + rand(6, 14); }
    if (now > this.gustAt) { this.gustAt = now + rand(16, 38); this.puff('gust', 0.7 + l.far * 0.4, now); }
    if (now > this.saltAt) { this.saltAt = now + rand(11, 30); if (l.far < 0.6) this.puff('salt', near, now); }
  }
  air(name, level, now) {
    let a = this.airs.get(name); level = Math.round(level * 20) / 20;
    if (!a) {
      const buffer = this.bank.loops.get(name); if (!buffer || !level) return;
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain(); src.buffer = buffer; src.loop = true;
      src.connect(gain).connect(this.mixer.air); src.start(now, Math.random() * buffer.duration);
      src.onended = () => gain.disconnect();
      this.airs.set(name, a = { src, fade: new Fader(gain.gain, 0) });
    }
    if (level !== a.fade.to) a.fade.go(level, 1.2, now);
  }
  puff(name, level, now) {
    const takes = this.bank.sounds.get(name); if (!takes) return;
    const src = this.ctx.createBufferSource(), amp = this.ctx.createGain(), pan = this.ctx.createStereoPanner?.();
    src.buffer = takes[(Math.random() * takes.length) | 0]; src.playbackRate.value = rand(0.85, 1.15); amp.gain.value = level;
    if (pan) { pan.pan.value = rand(-0.7, 0.7); src.connect(amp).connect(pan).connect(this.mixer.air); } else src.connect(amp).connect(this.mixer.air);
    src.onended = () => (pan || amp).disconnect(); src.start(now);
  }
  endAir(now) {
    for (const { src, fade } of this.airs.values()) { fade.go(0, 0.8, now); try { src.stop(now + 0.9); } catch { /* never started */ } }
    this.airs.clear();
  }

  endHeld(now) {
    for (const h of this.beams.values()) this.mixer.drop(h.strip, now, 0.16);
    for (const strip of this.held.values()) this.mixer.drop(strip, now, 0.2);
    this.beams.clear(); this.held.clear();
  }
}

const NOTHING = Object.freeze({});
const byWeight = (a, b) => b.spec.pri * b.slots[0].gain - a.spec.pri * a.slots[0].gain;
const ORDER_SOUND = { attack: 'attack', attackMove: 'attack', ability: 'breach', build: 'build', reclaim: 'reclaim', reclaimArea: 'reclaim', repair: 'repair', capture: 'repair', guard: 'guard', patrol: 'patrol', rally: 'rally' };
const LOUD = { presence: 6, weld: 1.6, salvage: 1.6, works: 1.2 };  // who keeps a voice when there are not enough
const WAR = -50;                                // relations at or below this are war

export { MOOD_NAMES };
