// Things that step in front of the battle: the Hierarch's health, the truce question, and short notices.
import { SPEAKERS } from '../data/story.js';
import { h, plate, setText, setClass, setFill, setHidden, setAttr, num, clock } from './hud-dom.js';
import { portraitSVG } from './portraits.js';
import { say } from './device.js';

// ------------------------------------------------------------------ boss bar
export class BossBar {
  constructor(hud, host) {
    this.hud = hud;
    this.name = h('b'); this.line = h('span', { class: 'boss-line' }); this.hp = h('span', { class: 'boss-hp' }); this.fill = h('div', { class: 'boss-fill' }); this.ghost = h('div', { class: 'boss-ghost' });
    const go = h('button', { class: 'boss-in', type: 'button', 'aria-label': 'Go to the Hierarch' }, h('div', { class: 'boss-top' }, this.name, this.line, this.hp), h('div', { class: 'boss-bar' }, this.ghost, this.fill));
    go.addEventListener('mousedown', e => e.preventDefault());
    go.addEventListener('click', () => { const u = this.unit; if (u) { hud.game.input.lookAt(u.x, u.z, { dist: Math.min(hud.game.rig.dist, 170), ms: 420, tall: u.def.height }); hud.click(); } });
    this.root = plate('boss', go)[0]; this.root.hidden = true;
    hud.tips.add(go, () => ({ title: 'Hierarch', text: `An experimental soldier. ${say('Tap', 'Click')} to look at it.` }));
    host.append(this.root);
  }
  tick() {
    const u = this.unit = this.hud.game.sim.mission?.boss || null, live = !!u && !u.dead && u.hp > 0;
    setHidden(this.root, !live); if (!live) return;
    const share = u.hp / u.maxHp; setText(this.name, u.def.name); setText(this.line, share > 0.5 ? 'One person, remade' : 'He is hurt');
    setText(this.hp, `${num(u.hp)} / ${num(u.maxHp)}`); setFill(this.fill, share); setFill(this.ghost, share); setClass(this.root, 'hurt', share < 0.5);
  }
}

// ------------------------------------------------------------------ the choice
/** Seconds the mission will still wait, or null when it did not say. */
export function choiceLeft(mission, now) {
  if (!mission) return null;
  if (Number.isFinite(mission.choiceLeft)) return mission.choiceLeft;
  const end = mission.choiceUntil ?? mission.choiceEnds ?? mission.choiceDeadline ?? mission.choice?.until ?? mission.choice?.deadline;
  return Number.isFinite(end) ? Math.max(0, end - now) : null;
}

const WAKE = 600;      // ms before the answers can be pressed: whoever was tapping at the battle must not have answered
export class ChoiceDialog {
  constructor(hud, host) { this.hud = hud; this.host = host; this.shown = null; this.answered = null; }
  tick() {
    const { game } = this.hud, { mission } = game.sim, c = mission?.choice || null;
    if (!c) { if (this.shown) this.close(); this.answered = null; return; }
    if (this.answered === c.id) return;               // sent, waiting for the mission to take it
    if (this.shown !== c.id) this.show(c);
    this.makeWay();
    if (performance.now() >= this.wakeAt) for (const b of this.cards) setAttr(b, 'aria-disabled', null);
    const left = choiceLeft(mission, game.sim.time);
    setHidden(this.time, left == null);
    if (left != null) { this.span = Math.max(this.span, left); setText(this.timeText, clock(Math.ceil(left))); setFill(this.timeFill, left / Math.max(1, this.span)); setClass(this.time, 'late', left < 10); }
  }
  show(c) {
    const { hud } = this, who = SPEAKERS[c.speaker]; this.shown = c.id; this.span = 0;
    this.timeText = h('b'); this.timeFill = h('i'); this.time = h('div', { class: 'ch-time' }, h('span', { class: 'ch-track' }, this.timeFill), h('span', null, 'Time to answer '), this.timeText, h('p', null, 'No answer counts as yes.'));
    this.wakeAt = performance.now() + WAKE;
    const cards = this.cards = c.options.map((o, i) => {
      const b = h('button', { class: `ch-card opt-${o.id}`, type: 'button' }, h('b', null, o.label), h('span', null, o.detail));
      b.addEventListener('click', () => { if (performance.now() >= this.wakeAt) this.answer(c, o); }); b.dataset.n = i; setAttr(b, 'aria-disabled', 'true'); return b;
    });
    const face = h('div', { class: 'ch-face' }); face.innerHTML = portraitSVG(c.speaker, { face: true });
    this.node = h('div', { class: 'hud-choice', role: 'dialog', 'aria-label': c.title },
      plate('hot', h('header', null, face, h('div', null, who && h('span', { class: 'ch-who' }, `${who.name}, ${who.role}`), h('h2', null, c.title), h('p', null, c.text))), h('div', { class: 'ch-cards' }, cards), this.time)[0]);
    hud.solo(''); setClass(hud.root, 'asking', true); this.host.append(this.node); hud.tips.close();
  }
  answer(c, option) {
    if (!this.hud.game.issue({ type: 'choice', id: c.id, option: option.id })) { this.hud.notify('The channel did not carry. Try again.', 'warn'); return; }
    this.answered = c.id; this.hud.game.audio?.ui?.('order'); this.close();
  }
  close() { this.node?.remove(); this.node = null; this.shown = null; setClass(this.hud.root, 'asking', false); this.hud.comms.hold(false); }
  /** On a small phone the question lies over the radio. Whoever speaks there then waits for the answer. */
  makeWay() {
    const { hud } = this, a = this.node.getBoundingClientRect(), b = hud.commsSlot.getBoundingClientRect();
    hud.comms.hold(hud.phone && b.top + 54 > a.top && b.right > a.left);
  }
}

// ------------------------------------------------------------------ notices
/** Big ones for objectives (the Hud places them in the top row), small ones for "that cannot be done". Both leave by themselves. */
export class Notices {
  constructor(hud, host) {
    this.toasts = h('div', { class: 'toasts', 'aria-live': 'polite' }); this.line = h('div', { class: 'notice', role: 'status', hidden: true });
    host.append(this.line); this.list = []; this.until = 0;
  }
  toast(title, text, kind, now, life = 6) {
    const node = h('div', { class: `toast ${kind || ''}` }, h('span', null, title), h('b', null, text));
    this.toasts.append(node); this.list.push({ node, end: now + life });
    while (this.list.length > 2) this.list.shift().node.remove();
  }
  say(text, kind, now) { if (!text) return; setText(this.line, text); setClass(this.line, 'warn', kind === 'warn'); setHidden(this.line, false); this.until = now + 2.6; }
  tick(now) {
    if (!this.line.hidden && now > this.until) setHidden(this.line, true);
    for (const t of this.list) setClass(t.node, 'leaving', now > t.end - 0.4);
    while (this.list.length && now > this.list[0].end) this.list.shift().node.remove();
  }
}
