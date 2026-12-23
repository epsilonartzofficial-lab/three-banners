// The voices on the radio. Nobody recorded anything, so nobody is understood: a set tuned a hair off the station lets
// through who is speaking, how fast and in what mood, and the words are on the screen. One syllable is one short
// buffer; a line is laid out from its own text, stress, commas and all.
//
//   radio.hear(events)            keeps the lines the mission sends, to know the words when their turn comes
//   radio.open(faction, line)     the caller's tones, then the voice. line { who, text, time } is what the screen shows and for how long; without
//                                 it the voice takes the oldest line hear() still has of that banner
//   radio.hush(now)               the player skipped it, or a menu is in front of it. .shop: this one belongs to the menu
import { UI_SOUNDS, BANNER_NOTES } from './uisounds.js';
import { Fader } from './mixer.js';
import { SPEAKERS, LINES } from '../data/story.js';
import { here } from '../ui/device.js';

const TAKES = 6, LONGEST = 6.5, PACE = 0.158;       // syllables baked per voice, seconds one line may take, seconds a syllable
const rand = (a, b) => a + Math.random() * (b - a);

// f: pitch. mouth: the two lowest resonances of a few vowels. air: how much of it is breath. pace: slower above 1.
const VOICES = {
  lunn: { f: 196, vowels: [[640, 1720], [430, 2050], [540, 1250], [360, 2300], [700, 1450], [470, 1050]], air: 0.12, pace: 0.98, fall: 0.16 },
  osk: { f: 92, vowels: [[520, 1150], [380, 1650], [600, 1050], [330, 900], [480, 1350], [420, 780]], air: 0.22, pace: 1.18, fall: 0.2, grit: 1.9 },
  suri: { f: 224, vowels: [[700, 1850], [390, 2350], [560, 1400], [450, 2100], [620, 1200], [340, 2500]], air: 0.16, pace: 0.88, fall: 0.1 },
  corvin: { f: 118, vowels: [[500, 1300], [360, 1800], [560, 1000], [420, 1500], [340, 850], [460, 1150]], air: 0.34, pace: 1.22, fall: 0.07, twin: 1.059 },
  unknown: { f: 104, vowels: [[440, 900], [330, 1500], [520, 1100], [380, 700], [470, 1700], [300, 1050]], air: 0.9, pace: 1.35, fall: 0.03, twin: 1.5 },
};

for (const [who, v] of Object.entries(VOICES)) {
  let turn = 0;
  UI_SOUNDS[`talk_${who}`] = { sec: 0.34, n: TAKES, level: -33, gap: 0, family: '', rate: 22050, make: k => {
    const [low, high] = v.vowels[turn++ % v.vowels.length], len = v.pace * 0.105, set = k.group({ hp: 360, lp: 3000, drive: v.grit || 1.3, gain: 0.6 });
    const mouth = set.formants([[low, 6, 1.5], [high, 9, 0.8], [2650, 8, 0.22]]);
    for (const [ratio, g] of [[1, 0.5], ...(v.twin ? [[v.twin, 0.34]] : [])]) mouth.tone({ wave: 'sawtooth', f0: v.f * ratio * 0.95, f1: v.f * ratio * 1.05, fd: len * 0.7, f2: v.f * ratio * 0.93, fd2: len, a: 0.016, hold: len, d: 0.09, g: g * (1 - v.air * 0.6) });
    mouth.noise({ color: 'pink', type: 'bandpass', f0: high, q: 0.7, a: 0.012, hold: len, d: 0.08, g: 0.5 + v.air * 2.4 });
    if (turn % 2) set.noise({ type: 'bandpass', f0: 2700, q: 1, a: 0.002, d: 0.028, g: 0.12 });                 // a consonant in front of every other one
  } };
}

/** Where each syllable goes: [seconds, pitch, loudness]. No word begins after so many seconds. */
export function layLine(text, voice, most = LONGEST) {
  const out = [], step = PACE * voice.pace, parts = String(text).split(/(?<=[.!?])\s+/);
  let t = 0;
  for (const part of parts) {
    if (t > most * 0.72 && out.length) break;            // whole sentences only, nobody is cut off
    const words = part.split(/\s+/).filter(Boolean), asks = /\?$/.test(part);
    words.forEach((w, i) => {
      if (t > most) return;
      const n = Math.min(4, Math.max(1, (w.match(/[aeiouy]+/gi) || []).length)), at = i / Math.max(1, words.length - 1);
      for (let s = 0; s < n && !(t > most + 0.25); s++) {         // a long word that began at the last moment does not outlast the message
        const lift = asks && at > 0.8 ? 0.16 : -voice.fall * at;
        out.push([t, 1 + lift + (s ? -0.03 : 0.05) + rand(-0.035, 0.035), (s ? 0.7 : 1) * rand(0.85, 1.1)]);
        t += step * (s === n - 1 ? 1.14 : 0.94) * rand(0.92, 1.08);
      }
      t += /[,;:]$/.test(w) ? 0.17 : 0.022;
    });
    t += 0.3;
  }
  return out;
}

export class Radio {
  constructor(mixer, bank) {
    this.mixer = mixer; this.bank = bank; this.ctx = mixer.ctx; this.lines = []; this.said = []; this.until = 0;
    this.gate = this.ctx.createGain(); this.fade = new Fader(this.gate.gain, 1); this.gate.connect(mixer.radio);
  }

  hear(events) {
    for (const e of events) {
      if (e.t === 'cine') { this.lines.length = 0; this.hush(this.ctx.currentTime); }       // the channel is cleared for a film
      if (e.t !== 'comms') continue;
      const [who, text] = e.line ? LINES[e.line] || [] : [e.speaker, e.text];
      if (text) this.lines.push({ who: SPEAKERS[who] ? who : 'unknown', text: here(text) });
      if (this.lines.length > 24) this.lines.shift();
    }
  }

  open(faction, line, now) {
    this.hush(now, 0.03);
    const i = this.lines.findIndex(l => (line?.text ? l.text === line.text : SPEAKERS[l.who].faction === faction));
    const known = i >= 0 ? this.lines.splice(0, i + 1)[i] : null;                           // whatever was in front of it was dropped by the radio
    const { who, text } = line?.text ? line : known || {};
    const tones = this.bank.ui.get(`comms_${BANNER_NOTES[faction] ? faction : 'solmark'}`);
    this.fade.go(1, 0.005, now + 0.035);
    if (tones) this.put(tones[0], now + 0.04, 1, 1);
    this.until = now + 0.6;
    const takes = this.bank.ui.get(`talk_${who}`); if (!takes || takes.length < 2) return;
    let last = -1;
    for (const [t, pitch, g] of layLine(text, VOICES[who], Math.min(LONGEST, (line?.time ?? 99) - 1.3))) {      // the tones come first, and the set clicks off before the message goes
      last = (last + 1 + ((Math.random() * (takes.length - 1)) | 0)) % takes.length;
      this.put(takes[last], now + 0.52 + t, pitch, g); this.until = now + 0.52 + t + 0.3;
    }
    const off = this.bank.ui.get('comms_end'); if (off) this.put(off[0], this.until, 1, 1);
    this.mixer.lean(now, 1 - 0.26 * Math.min(1, this.mixer.sliders.radio.to), this.until);        // the music leans back while somebody talks
  }

  put(buffer, at, rate, g) {
    const src = this.ctx.createBufferSource(), amp = this.ctx.createGain();
    src.buffer = buffer; src.playbackRate.value = rate; amp.gain.value = g;
    src.connect(amp).connect(this.gate); src.start(at); this.said.push(src);
    src.onended = () => { amp.disconnect(); const i = this.said.indexOf(src); if (i >= 0) this.said.splice(i, 1); };
  }

  /** Somebody was sent away in the middle of a word: the set clicks off. */
  close(now) {
    if (!this.said.length) return;
    this.hush(now);
    const off = this.bank.ui.get('comms_end'); if (!off) return;
    this.fade.go(1, 0.005, now + 0.06); this.put(off[0], now + 0.07, 1, 1);
  }

  hush(now, fade = 0.05) {
    this.shop = false;                                       // true while a line is only a sample for the settings, which a menu does not silence
    if (!this.said.length) return;
    this.fade.go(0, fade, now);
    for (const src of this.said) try { src.stop(now + fade); } catch { /* it had already finished */ }
    this.said = []; this.until = 0;
    this.mixer.lean(now, 1, now);
  }
}
