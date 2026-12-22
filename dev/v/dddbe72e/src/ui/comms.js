// The radio. One transmission at a time: portrait, name, banner tint, text that types on, a queue behind it.
//
//   new Comms(root, audio)   .push(lineId | { speaker, text } | { line })  .clear()  .setCompact(b)  .setStrip(b)  .dispose()
//   .pace: how long a message stays, 1 is normal.  .rush: how much sooner it goes, while the battle runs fast.  .hold(b): out of sight, and the clock stands still.
//
// As a strip (on a phone) it shows two lines at a time and turns the page by itself. A tap opens the whole message, or
// sends a short one away.
//
// Its clock is requestAnimationFrame time, and it stands still while the front end (pause menu) is open,
// so no line is spoken behind a menu.
import { SPEAKERS, LINES } from '../data/story.js';
import { FACTIONS } from '../data/factions.js';
import { portraitSVG } from './portraits.js';
import { el, reducedMotion } from './relations.js';
import { here, say } from './device.js';

const PER_CHAR = 0.055, BASE = 1.6, MIN = 3.5, GAP = 0.28, KEEP = 24, SPEED = 48; // seconds, seconds, seconds, seconds, lines, letters per second
const NOISE = '/\\|-_=+:.\'';

/** Accepts every shape the game sends. Returns { speaker, text } or null. */
function resolve(m) {
  if (typeof m === 'string') { const l = LINES[m]; return l ? { speaker: l[0], text: here(l[1]) } : null; }
  if (m && typeof m === 'object') { if (m.line) return resolve(m.line); if (m.text) return { speaker: SPEAKERS[m.speaker] ? m.speaker : 'unknown', text: String(here(m.text)) }; }
  return null;
}

export class Comms {
  constructor(root, audio) {
    this.audio = audio; this.queue = []; this.history = []; this.current = null; this.t = 0; this.wait = 0; this.raf = 0; this.logOpen = false; this.held = false; this.pace = this.rush = 1; this.pages = 1;
    this.face = el('div', { class: 'cm-face' }); this.name = el('b', { class: 'cm-name' }); this.role = el('span', { class: 'cm-role' });
    this.said = el('span'); this.edge = el('span', { class: 'cm-edge', 'aria-hidden': 'true' }); this.rest = el('span', { class: 'cm-rest', 'aria-hidden': 'true' });
    this.bar = el('i', { class: 'cm-bar' }); this.more = el('span', { class: 'cm-more' });
    this.box = el('button', { class: 'cm-box', type: 'button', hidden: true, on: { click: () => this.skip() } },
      el('span', { class: 'cm-frame' }), this.face,
      this.body = el('span', { class: 'cm-body' }, el('span', { class: 'cm-head' }, this.name, this.role), el('span', { class: 'cm-text' }, this.said, this.edge, this.rest)), this.bar);
    this.live = el('div', { class: 'cm-live', 'aria-live': 'polite' }); // the whole line at once for screen readers
    this.logButton = el('button', { class: 'cm-log-btn', type: 'button', hidden: true, 'aria-expanded': 'false', on: { click: () => this.toggleLog() } }, el('span', { text: 'Radio log' }), this.more);
    this.list = el('ol', { class: 'cm-log', hidden: true, tabindex: '0', 'aria-label': 'Earlier messages' });
    this.el = el('section', { class: 'cm', 'aria-label': 'Radio' }, this.box, this.logButton, this.list, this.live);
    root.append(this.el);
    this.loop = this.loop.bind(this);
  }

  push(message) {
    const m = resolve(message); if (!m) return;
    const last = this.queue[this.queue.length - 1] || this.current;
    if (last && last.text === m.text) return; // the same line twice in a row is an echo
    this.queue.push(m); this.showCount();
    if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.loop); }
  }
  /** Cuts the channel. What was still waiting can be read in the log. */
  clear() {
    for (const m of this.queue) this.remember(SPEAKERS[m.speaker] || SPEAKERS.unknown, m);
    this.queue.length = 0; this.current = null; this.box.hidden = true; this.live.textContent = ''; cancelAnimationFrame(this.raf); this.raf = 0; this.showCount();
  }
  hold(b) { if (this.held === !!b) return; this.held = !!b; this.el.classList.toggle('held', this.held); }
  setCompact(b) { this.el.classList.toggle('compact', !!b); }
  setStrip(b) { this.strip = !!b; this.el.classList.toggle('strip', this.strip); this.measure(); }
  dispose() { this.clear(); this.el.remove(); }

  /** First click finishes the typing, the next one moves on. */
  skip() {
    if (!this.current) return;
    if (this.strip) {
      if (this.pages < 2) { this.next(); return; }
      this.box.classList.add('whole'); this.t = Math.max(this.t, this.current.text.length / SPEED); this.type(); this.current.time = Math.max(this.current.time, this.t + this.current.text.length * PER_CHAR); this.measure(); return;
    }
    if (this.typed < this.current.text.length) { this.t = Math.max(this.t, this.current.text.length / SPEED); this.type(); } else this.next();
  }

  // ---------------------------------------------------------------- clock
  loop(now) {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.25, (now - this.last) / 1000); this.last = now;
    if (this.held || document.documentElement.classList.contains('front-open')) return;
    if (!this.current) {
      this.wait -= dt; if (this.wait > 0) return;
      if (this.queue.length) this.show(this.queue.shift()); else { cancelAnimationFrame(this.raf); this.raf = 0; }
      return;
    }
    this.t += dt; this.type();
    const left = 1 - this.t / this.current.time; this.bar.style.transform = `scaleX(${Math.max(0, left).toFixed(3)})`;
    if (this.pages > 1) { const at = Math.min(this.pages - 1, Math.floor(this.t / this.current.time * this.pages)); if (at !== this.page) { this.page = at; this.body.scrollTop = at * this.body.clientHeight; } }
    if (left <= 0) this.next();
  }
  /** How many times two lines this message is. One, wherever it is shown whole. */
  measure() { this.page = -1; this.body.scrollTop = 0; this.pages = this.strip && this.current ? Math.max(1, Math.ceil(this.body.scrollHeight / Math.max(1, this.body.clientHeight) - 0.1)) : 1; }
  next() { this.box.classList.add('out'); this.current = null; this.wait = GAP; this.box.hidden = !this.queue.length; }

  show(m) {
    const who = SPEAKERS[m.speaker] || SPEAKERS.unknown, f = FACTIONS[who.faction], dark = who.faction === 'forsworn';
    this.current = { ...m, time: Math.max(MIN, m.text.length * PER_CHAR + BASE) * this.pace / this.rush }; this.t = 0; this.typed = -1;
    this.box.title = say('', 'Click to skip'); this.name.textContent = who.name; this.role.textContent = who.role;
    this.face.innerHTML = portraitSVG(who.id, { face: true });
    this.box.style.setProperty('--tint', f.color); this.box.style.setProperty('--pale', f.pale); this.box.style.setProperty('--dark', f.dark);
    this.box.classList.remove('out', 'in', 'whole'); this.box.classList.toggle('forsworn', dark); this.box.hidden = false; void this.box.offsetWidth; this.box.classList.add('in');
    this.live.textContent = `${who.name}: ${m.text}`;
    this.audio?.ui?.('comms', { who: who.id, text: m.text, time: this.current.time });
    this.remember(who, m); this.type(); this.showCount(); this.measure();
  }
  /** Text is laid out in full from the start (the unspoken part is invisible), so the box never changes size. */
  type() {
    const { text } = this.current, n = reducedMotion() ? text.length : Math.min(text.length, Math.floor(this.t * SPEED));
    if (n === this.typed) return; this.typed = n;
    const noisy = n < text.length && text[n] !== ' ';
    this.said.textContent = text.slice(0, n); this.edge.textContent = noisy ? NOISE[(Math.random() * NOISE.length) | 0] : ''; this.rest.textContent = text.slice(n + (noisy ? 1 : 0));
    this.box.classList.toggle('typing', n < text.length);
  }

  // ---------------------------------------------------------------- history
  showCount() { this.more.textContent = this.queue.length ? `${this.queue.length} waiting` : ''; this.logButton.hidden = !this.history.length; }
  remember(who, m) {
    this.history.push({ who, text: m.text }); if (this.history.length > KEEP) this.history.shift();
    if (this.logOpen) this.renderLog();
  }
  renderLog() {
    this.list.replaceChildren(...this.history.slice(-10).reverse().map(({ who, text }) => el('li', { style: { '--tint': FACTIONS[who.faction].color } }, el('b', { text: who.name }), el('span', { text }))));
  }
  toggleLog(on = !this.logOpen) {
    this.logOpen = on; this.list.hidden = !on; this.logButton.setAttribute('aria-expanded', String(on)); this.audio?.ui?.('click');
    if (on) this.renderLog();
  }
}
