// Bakes every recipe into buffers once, off the main thread, most urgent first. After that a sound costs one buffer source.
import { bake, canBake } from './synth.js';
import { SOUNDS, LOOPS } from './sounds.js';
import { UI_SOUNDS, UI_FIRST, BANNER_NOTES, notesOf } from './uisounds.js';
import { INSTRUMENTS } from './instruments.js';

const SLOW = 4000;            // milliseconds for the instruments. A desktop needs about 1200
const seedOf = (name, i) => { let h = 17 + i * 7919; for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

export class Bank {
  constructor() {
    this.ui = new Map();      // name -> AudioBuffer[]
    this.sounds = new Map();  // name -> AudioBuffer[]
    this.loops = new Map();   // name -> AudioBuffer
    this.notes = new Map();   // instrument -> [{ midi, buffer }]
    this.musicReady = false;
    this.done = false;
    this.failed = [];
    this.cancelled = false;
    this.promise = null;
    this.baked = 0;           // how many buffers, and how long the machine needed for them: Audio.report() tells
    this.took = 0;
    this.few = false;         // a phone or a slow machine gets two takes of everything instead of three or four
  }

  // Safe to call often; the work happens once.
  start() {
    if (!this.promise) this.promise = canBake() ? this.run() : Promise.resolve();
    return this.promise;
  }

  cancel() { this.cancelled = true; }

  /** The answers of another banner than Solmark, after everything else. Until they are there the usual ones speak. */
  async wear(faction) {
    if (!BANNER_NOTES[faction] || !canBake()) return;
    await this.start(); await this.takes(notesOf(faction), this.ui, this.few ? 2 : Infinity);
  }

  async run() {
    const t0 = performance.now(), first = Object.fromEntries(UI_FIRST.map(n => [n, UI_SOUNDS[n]]));
    await this.takes(first, this.ui);
    await this.instruments();
    this.musicReady = true;
    this.few ||= performance.now() - t0 > SLOW;
    await this.takes(UI_SOUNDS, this.ui, 1);
    // Two lanes: one take of everything first so nothing is ever silent, then the variations.
    await this.takes(SOUNDS, this.sounds, 1);
    for (const [name, s] of Object.entries(LOOPS)) {
      const buffer = await this.one(name, 0, s, { loop: true });
      if (buffer) this.loops.set(name, buffer);
    }
    await this.takes(UI_SOUNDS, this.ui, this.few ? 2 : Infinity, /^talk_/);
    await this.takes(SOUNDS, this.sounds, this.few ? 2 : Infinity);
    this.took = performance.now() - t0;
    this.done = !this.cancelled;
  }

  // whole: names that need all their takes on any machine, because they are played one after the other.
  async takes(table, into, most = Infinity, whole = null) {
    for (const [name, s] of Object.entries(table)) {
      const list = into.get(name) || [], n = whole?.test(name) ? s.n : Math.min(s.n, most);
      for (let i = list.length; i < n; i++) {
        const buffer = await this.one(name, i, s);
        if (buffer) { list.push(buffer); into.set(name, list); }
      }
    }
  }

  async instruments() {
    for (const [name, ins] of Object.entries(INSTRUMENTS)) {
      const list = [];
      for (const midi of ins.roots) {
        const buffer = await this.one(name + midi, 0, { ...ins, make: k => ins.make(k, midi) }, { loop: !!ins.loop, channels: ins.channels || 1 });
        if (buffer) list.push({ midi, buffer });
      }
      if (list.length) this.notes.set(name, list);
    }
  }

  async one(name, i, s, extra = {}) {
    if (this.cancelled) return null;
    this.baked++;
    try {
      return await bake(s.make, { seconds: s.sec, level: s.level, rate: s.rate || 32000, seed: seedOf(name, i), ...extra });
    } catch (e) {
      this.failed.push(`${name}: ${e && e.message}`); // one bad recipe must not silence the rest
      return null;
    }
  }
}
