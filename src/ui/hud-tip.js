// One tooltip card for the whole HUD. A control registers a function that describes it; the card is rebuilt only when the
// description changes. On touch a long press shows it and swallows the tap that follows.
//
// Description: { title, key?, text?, cost?: {alloy, power}, rows?: [[label, value, tone?]], warn?, foot? } or null for nothing.
import { h, num, clamp } from './hud-dom.js';
import { ICON } from './hud-icons.js';

const DELAY = 220, SLOW_DELAY = 700, WARM = 350, HOLD = 420, REFRESH = 0.25, GAP = 10;

export class Tips {
  constructor(root) {
    this.card = h('div', { class: 'hud-tip', role: 'tooltip', hidden: true });
    root.append(this.card);
    this.sources = new WeakMap(); this.node = null; this.shown = ''; this.wait = 0; this.closedAt = -1e9;
  }

  /** opts.slow: wait longer, for big surfaces like the map. */
  add(node, describe, opts = {}) {
    this.sources.set(node, describe);
    node.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') this.plan(node, opts.slow ? SLOW_DELAY : performance.now() - this.closedAt < WARM ? 0 : DELAY); });
    node.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') this.close(node); });   // a lifted finger always leaves
    node.addEventListener('focus', () => { if (node.matches(':focus-visible')) this.plan(node, DELAY); });
    node.addEventListener('blur', () => this.close(node));
    node.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      this.close();
      this.timer = setTimeout(() => { this.swallow = node; this.open(node); }, HOLD);
    });
    const lift = e => { if (e.pointerType === 'touch') { clearTimeout(this.timer); if (this.node === node) this.timer = setTimeout(() => this.close(node), 1600); } };
    node.addEventListener('pointerup', lift); node.addEventListener('pointercancel', lift);
    node.addEventListener('click', e => { if (this.swallow === node) { this.swallow = null; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    return node;
  }

  plan(node, ms) { clearTimeout(this.timer); this.timer = setTimeout(() => this.open(node), ms); }
  open(node) {
    if (!node.isConnected) return;
    this.node = node; this.shown = ''; this.render();
  }
  close(node) {
    if (node && this.node && this.node !== node) return;
    clearTimeout(this.timer);
    if (this.node) this.closedAt = performance.now();
    this.node = null; this.swallow = null; this.card.hidden = true;
  }

  update(dt) {
    if (!this.node) return;
    if (!this.node.isConnected || !this.node.getClientRects().length) { this.close(); return; }
    this.wait -= dt; if (this.wait > 0) return;
    this.wait = REFRESH; this.render();
  }

  render() {
    let d = null;
    try { d = this.sources.get(this.node)?.(); } catch (e) { console.warn('tooltip', e); }
    if (!d) { this.card.hidden = true; return; }
    const sign = JSON.stringify(d);
    if (sign !== this.shown) {
      this.shown = sign;
      const kids = [h('header', null, h('b', null, d.title), d.key && h('kbd', null, d.key))];
      if (d.text) kids.push(h('p', null, d.text));
      if (d.cost) kids.push(h('div', { class: 'tip-cost' }, costBit('alloy', d.cost.alloy), costBit('power', d.cost.power), d.cost.time && h('span', { class: 'c-time' }, d.cost.time)));
      if (d.rows?.length) kids.push(h('dl', null, d.rows.filter(Boolean).map(([k, v, tone]) => h('div', { class: tone || null }, h('dt', null, k), h('dd', null, v)))));
      if (d.warn) kids.push(h('p', { class: 'warn' }, d.warn));
      if (d.foot) kids.push(h('p', { class: 'foot' }, d.foot));
      this.card.replaceChildren(...kids);
    }
    this.card.hidden = false;
    this.place();
  }

  place() {
    const r = this.node.getBoundingClientRect(), a = (this.node.closest('[data-tip-anchor]') || this.node).getBoundingClientRect();
    const w = this.card.offsetWidth, hgt = this.card.offsetHeight, low = r.top + r.height / 2 > innerHeight / 2;
    let x = r.left + r.width / 2 - w / 2, y = low ? a.top - hgt - GAP : a.bottom + GAP;
    // no room above or below: sit beside it
    if (y < 6 || y + hgt > innerHeight - 6) { y = clamp(r.top + r.height / 2 - hgt / 2, 6, innerHeight - hgt - 6); x = r.left > innerWidth / 2 ? a.left - w - GAP : a.right + GAP; }
    x = clamp(x, 6, innerWidth - w - 6); y = clamp(y, 6, innerHeight - hgt - 6);
    this.card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
}

/** An amount with its resource mark. */
export function costBit(kind, amount, cls = '') {
  return h('span', { class: `c-${kind} ${cls}` }, h('span', { class: 'ico', svg: ICON[kind] }), h('span', null, num(amount)));
}
