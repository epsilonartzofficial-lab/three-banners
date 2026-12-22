// Bakes every recipe into buffers once, off the main thread, most urgent first. After that a sound costs one buffer source.
import { bake, canBake } from './synth.js';
import { SOUNDS, LOOPS } from './sounds.js';
import { UI_SOUNDS } from './uisounds.js';
import { INSTRUMENTS } from './instruments.js';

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
  }

  // Safe to call often; the work happens once.
  start() {
    if (!this.promise) this.promise = canBake() ? this.run() : Promise.resolve();
    return this.promise;
  }

  cancel() { this.cancelled = true; }

  async run() {
    await this.takes(UI_SOUNDS, this.ui);
    await this.instruments();
    this.musicReady = true;
    // Two lanes: one take of everything first so nothing is ever silent, then the variations.
    await this.takes(SOUNDS, this.sounds, 1);
    for (const [name, s] of Object.entries(LOOPS)) {
      const buffer = await this.one(name, 0, s, { loop: true });
      if (buffer) this.loops.set(name, buffer);
    }
    await this.takes(SOUNDS, this.sounds);
    this.done = !this.cancelled;
  }

  async takes(table, into, most = Infinity) {
    for (const [name, s] of Object.entries(table)) {
      const list = into.get(name) || [];
      for (let i = list.length; i < Math.min(s.n, most); i++) {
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
    try {
      return await bake(s.make, { seconds: s.sec, level: s.level, rate: s.rate || 32000, seed: seedOf(name, i), ...extra });
    } catch (e) {
      this.failed.push(`${name}: ${e && e.message}`); // one bad recipe must not silence the rest
      return null;
    }
  }
}
