// Relations between the banners: the triangle with a meter on each side, and the in-game panel around it.
//
//   new RelationsPanel(root, game)   .update() .handle(events) .toggle(on?) .setOpen(b) .open .dispose()
//   new RelationsTriangle()          .el  .set(valueOf, { revealed, animate, focus })     also used by the Banners and result screens
//
// Every meter reads from -100 on its left end to +100 on its right end, whichever side of the triangle it is on.
import { FACTIONS, FACTION_ORDER, RELATION_BANDS, bandOf, relKey } from '../data/factions.js';
import { bannerSVG } from './banners.js';
import { keyOf } from './keys.js';
import { say } from './device.js';
import { ICON } from './hud-icons.js';

/** Small DOM builder shared by this folder's front-end files: el('div', { class, text, html, on: {click} }, ...children). */
export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v; // only ever our own generated SVG
    else if (k === 'on') for (const [e, f] of Object.entries(v)) n.addEventListener(e, f);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) n.style.setProperty(p, x);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}

/** -64 as "−64", 22 as "+22": a real minus sign keeps the figures the same width. */
export const signed = v => { const r = Math.round(Number(v) || 0); return r > 0 ? `+${r}` : r < 0 ? `\u2212${-r}` : '0'; };
/** Should pictures hold still? The player's choice in Settings wins (html[data-motion]), otherwise the system's. */
export const reducedMotion = () => {
  const want = document.documentElement.dataset.motion;
  return want === 'still' || (want !== 'full' && typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
};

const THREE = FACTION_ORDER.slice(0, 3), HIDDEN = 'forsworn';
const VB = { w: 400, h: 330 };
// Tidewrights north-west, Varn north-east, Solmark south: as they stand on the map.
const CORNER = { tidewright: [58, 84], varn: [342, 84], solmark: [200, 286] }, HEART = [200, 158];
// [left end, right end] of each side, and where its figures sit (percent of the box, and which way the text runs)
const SIDES = [
  { a: 'tidewright', b: 'varn', at: [50, 11], align: 'mid' },
  { a: 'tidewright', b: 'solmark', at: [27, 66], align: 'end' },
  { a: 'solmark', b: 'varn', at: [73, 66], align: 'start' },
];
const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };

export class RelationsTriangle {
  constructor({ badge = 50 } = {}) {
    this.shown = {}; this.targets = {}; this.sides = {}; this.raf = 0;
    const svg = svgEl('svg', { viewBox: `0 0 ${VB.w} ${VB.h}`, class: 'rl-svg', 'aria-hidden': 'true' });
    this.el = el('div', { class: 'rl-tri' });
    // threads from the fourth banner, drawn under everything
    this.threads = svgEl('g', { class: 'rl-threads' });
    for (const f of THREE) { const [x, y] = CORNER[f]; this.threads.append(svgEl('line', { x1: HEART[0], y1: HEART[1], x2: x, y2: y })); }
    svg.append(this.threads);
    for (const s of SIDES) this.buildSide(svg, s);
    this.el.append(svg);
    for (const f of THREE) this.el.append(this.badge(f, CORNER[f], badge));
    this.fourth = this.badge(HIDDEN, HEART, badge * 1.12); this.fourth.classList.add('rl-fourth'); this.fourth.hidden = true; this.threads.style.display = 'none';
    this.el.append(this.fourth);
    for (const s of SIDES) {
      const key = relKey(s.a, s.b), num = el('b', { class: 'rl-num', text: '0' }), band = el('span', { class: 'rl-band' });
      const box = el('div', { class: `rl-label rl-${s.align}`, style: { left: `${s.at[0]}%`, top: `${s.at[1]}%` } }, num, band);
      Object.assign(this.sides[key], { num, band, box }); this.el.append(box);
    }
  }
  badge(f, [x, y], size) {
    return el('div', { class: 'rl-badge', 'data-f': f, title: FACTIONS[f].name, style: { left: `${x / VB.w * 100}%`, top: `${y / VB.h * 100}%`, '--s': `${size}px` }, html: bannerSVG(f, { w: 48, h: 48, plain: true }) });
  }
  buildSide(svg, s) {
    const A = CORNER[s.a], B = CORNER[s.b], len = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / len, uy = (B[1] - A[1]) / len, gap = 44;
    const p0 = [A[0] + ux * gap, A[1] + uy * gap], p1 = [B[0] - ux * gap, B[1] - uy * gap];
    const at = v => { const t = (v + 100) / 200; return [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]; };
    const g = svgEl('g', { class: 'rl-side' }), bands = {};
    g.append(svgEl('line', { x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1], class: 'rl-bed' }));
    RELATION_BANDS.forEach((b, i) => { // bands are listed from the top down
      const hi = i ? RELATION_BANDS[i - 1].min - 1 : 100, [x0, y0] = at(b.min + (b.min > -100 ? 0.6 : 0)), [x1, y1] = at(hi + (hi < 100 ? 0.4 : 0));
      const l = svgEl('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: b.color, class: 'rl-seg' }); bands[b.id] = l; g.append(l);
    });
    const [zx, zy] = at(0), nx = -uy, ny = ux;
    g.append(svgEl('line', { x1: zx - nx * 8, y1: zy - ny * 8, x2: zx + nx * 8, y2: zy + ny * 8, class: 'rl-zero' }));
    // minus and plus at the ends, so the direction needs no explaining
    const side = s.align === 'mid' ? 14 : s.align === 'end' ? -14 : 14;
    for (const [v, plus] of [[-95, false], [95, true]]) { const [x, y] = at(v), cx = x - nx * side, cy = y - ny * side; g.append(svgEl('path', { d: `M${cx - 4} ${cy}h8${plus ? `M${cx} ${cy - 4}v8` : ''}`, class: 'rl-sign' })); }
    const mark = svgEl('g', { class: 'rl-mark' }); mark.append(svgEl('path', { d: 'M0-11L8 0L0 11L-8 0Z', transform: `rotate(${Math.atan2(uy, ux) * 180 / Math.PI})` }));
    g.append(mark); svg.append(g);
    this.sides[relKey(s.a, s.b)] = { g, bands, mark, at, pair: [s.a, s.b] };
  }

  /** valueOf(a, b) -> number. focus: faction id whose two sides are lit, or null for all. */
  set(valueOf, { revealed = false, animate = true, focus = null } = {}) {
    for (const key in this.sides) {
      const s = this.sides[key], v = Number(valueOf(...s.pair)) || 0;
      this.targets[key] = v; if (this.shown[key] === undefined || !animate || reducedMotion()) { this.shown[key] = v; this.paint(key); }
      s.g.classList.toggle('rl-dim', !!focus && focus !== HIDDEN && !s.pair.includes(focus)); s.box.classList.toggle('rl-dim', !!focus && focus !== HIDDEN && !s.pair.includes(focus));
    }
    for (const b of this.el.querySelectorAll('.rl-badge')) b.classList.toggle('on', b.dataset.f === focus);
    if (revealed !== !this.fourth.hidden) {
      this.fourth.hidden = !revealed; this.threads.style.display = revealed ? '' : 'none';
      if (revealed && animate) { this.el.classList.add('rl-slam'); setTimeout(() => this.el.classList.remove('rl-slam'), 1500); }
    }
    this.el.setAttribute('role', 'img');
    this.el.setAttribute('aria-label', SIDES.map(s => { const v = this.targets[relKey(s.a, s.b)]; return `${FACTIONS[s.a].short} and ${FACTIONS[s.b].short}: ${signed(v)}, ${bandOf(v).label}`; }).join('. '));
    if (!this.raf && Object.keys(this.sides).some(k => this.shown[k] !== this.targets[k])) { this.last = performance.now(); this.raf = requestAnimationFrame(t => this.glide(t)); }
  }
  glide(now) {
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; let busy = false;
    for (const k in this.sides) {
      const d = this.targets[k] - this.shown[k]; if (!d) continue;
      this.shown[k] = Math.abs(d) < 0.25 ? this.targets[k] : this.shown[k] + d * (1 - Math.exp(-dt * 3.2)); this.paint(k); busy = true;
    }
    this.raf = busy ? requestAnimationFrame(t => this.glide(t)) : 0;
  }
  paint(key) {
    const s = this.sides[key], v = this.shown[key], [x, y] = s.at(Math.max(-100, Math.min(100, v))), band = bandOf(Math.round(v));
    s.mark.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    if (s.num.textContent !== signed(v)) s.num.textContent = signed(v);
    if (s.now !== band.id) { s.now = band.id; s.band.textContent = band.label; s.box.style.setProperty('--band', band.color); for (const id in s.bands) s.bands[id].classList.toggle('on', id === band.id); }
  }
  /** Flash one side after a change. */
  pulse(a, b, good) {
    const s = this.sides[relKey(a, b)]; if (!s) return;
    for (const n of [s.g, s.box]) { n.classList.remove('rl-up', 'rl-down'); void n.getBoundingClientRect(); n.classList.add(good ? 'rl-up' : 'rl-down'); }
  }
}

// ---------------------------------------------------------------- in-game panel
const GIFT = 400;
const GIFT_TO = 2; // the Tidewrights are the ones we owe

/** Stands where the panel stands in a battle without a story: nobody to talk to, so nothing shows and nothing opens. */
export const noRelations = () => ({ open: false, body: el('div'), words() {}, setOpen() {}, update() {}, handle() {}, dispose() {} });

export class RelationsPanel {
  constructor(root, game) {
    this.game = game; this.open = false; this.sign = ''; this.deltas = new Map(); this.me = FACTION_ORDER[game.me || 0];
    this.others = THREE.filter(f => f !== this.me);

    // the strip: always on screen, one chip per neighbour
    this.chips = {};
    const chips = [...this.others, HIDDEN].map(f => {
      const num = el('b', { class: 'rl-chip-num', text: '0' }), delta = el('span', { class: 'rl-delta', 'aria-hidden': 'true' });
      const chip = el('span', { class: 'rl-chip', 'data-f': f, hidden: f === HIDDEN }, el('i', { class: 'rl-flag', html: bannerSVG(f, { w: 26, h: 26, plain: true }) }), num, delta);
      this.chips[f] = { chip, num, delta }; return chip;
    });
    this.strip = el('button', { class: 'rl-strip', type: 'button', 'aria-expanded': 'false', on: { click: () => { this.toggle(); game.audio?.ui?.('click'); } } },
      el('span', { class: 'rl-title', text: 'Relations' }), ...chips, el('span', { class: 'rl-arrow', 'aria-hidden': 'true' }));

    this.triangle = new RelationsTriangle({ badge: 38 });
    this.effects = el('ul', { class: 'rl-effects' });
    this.logTitle = el('h4', { text: 'Recent changes' }); this.log = el('ol', { class: 'rl-log' });
    this.gift = el('button', { class: 'rl-gift', type: 'button', on: { click: () => this.sendGift() } }, el('span', { text: `Send ${GIFT} alloy to the Tidewrights` }));
    this.giftNote = el('p', { class: 'rl-note', id: `rl-note-${Math.random().toString(36).slice(2, 7)}` }); this.gift.setAttribute('aria-describedby', this.giftNote.id);
    const shut = el('button', { class: 'rl-x', type: 'button', 'aria-label': 'Close', html: ICON.cross, on: { click: () => { this.setOpen(false); game.audio?.ui?.('click'); } } });      // seen on a phone, where the panel leaves little field to tap
    this.body = el('div', { class: 'rl-body', hidden: true }, shut, this.triangle.el, this.effects, this.gift, this.giftNote, this.logTitle, this.log);
    this.el = el('section', { class: 'rl-panel', 'aria-label': 'Relations between the banners' }, this.strip, this.body);
    root.append(this.el);
    this.words(); this.update();
  }
  /** The letter in the title, after the player chose other keys or put his hand on the glass. */
  words() { this.strip.title = say('Relations', `Relations (${keyOf('relations')})`); }

  setOpen(b) {
    b = !!b; if (b === this.open) return;
    this.open = b; this.body.hidden = !b; this.el.classList.toggle('open', b); this.strip.setAttribute('aria-expanded', String(b)); this.sign = ''; this.update();
  }
  toggle(on) { this.setOpen(on === undefined ? !this.open : on); }

  /** What a neighbour does for or against you. A truce outweighs a middling figure on the meter. */
  effect(f) {
    const v = Math.round(this.value(this.me, f));
    return f === 'varn' && v > -20 && this.game.sim.mission?.truce === 'accept' ? 'Truce: fights the Forsworn with you' : bandOf(v).effect;
  }
  value(a, b) { try { return this.game.sim.diplomacy.value(a, b) ?? 0; } catch { return 0; } }

  /** Cheap when nothing moved: compares a short signature and leaves the DOM alone. */
  update() {
    const { sim } = this.game, d = sim?.diplomacy; if (!d) return;
    const me = sim.players[this.game.me || 0], revealed = !!d.revealed, rich = me.alloy >= GIFT, value = Math.round(this.value(this.me, FACTION_ORDER[GIFT_TO]));
    const vals = SIDES.map(s => Math.round(this.value(s.a, s.b))), war = bandOf(value).id === 'war', gone = !!sim.players[GIFT_TO]?.defeated, log = d.log || [];
    const sign = `${vals}|${sim.mission?.truce}|${revealed}|${rich}|${gone}|${log.length}|${log[log.length - 1]?.delta}|${this.open}|${this.open && !rich ? Math.floor(me.alloy / 10) : ''}`;
    if (sign === this.sign) return; this.sign = sign;

    for (const f of this.others) { const v = Math.round(this.value(this.me, f)), c = this.chips[f], band = bandOf(v); c.num.textContent = signed(v); c.chip.style.setProperty('--band', band.color); c.chip.title = `${FACTIONS[f].short}: ${band.label}. ${this.effect(f)}.`; }
    const last = this.chips[HIDDEN];
    if (revealed && last.chip.hidden) { last.chip.hidden = false; last.num.textContent = signed(this.value(this.me, HIDDEN)); last.chip.style.setProperty('--band', '#d49bff'); last.chip.title = 'Forsworn: at war with everyone.'; this.el.classList.add('rl-shock'); setTimeout(() => this.el.classList.remove('rl-shock'), 1600); }
    this.triangle.set((a, b) => this.value(a, b), { revealed, animate: true });
    if (!this.open) return;

    this.effects.replaceChildren(...[...this.others, ...(revealed ? [HIDDEN] : [])].map(f => { const b = bandOf(Math.round(this.value(this.me, f))); return el('li', { style: { '--band': f === HIDDEN ? '#d49bff' : b.color } }, el('b', { text: FACTIONS[f].short }), el('span', { text: this.effect(f) })); }));
    this.gift.disabled = war || gone || !rich;
    this.giftNote.textContent = gone ? 'Nobody is left at Quill Point to take it.' : war ? 'They will not take gifts while you are at war.' : !rich ? `You hold ${Math.floor(me.alloy)} alloy.` : 'Pays down the radar debt and warms relations.';
    const rows = this.recent(log, revealed); this.logTitle.hidden = !rows.length;
    this.log.replaceChildren(...rows.map(r => el('li', { class: r.delta > 0 ? 'up' : 'down' }, el('b', { text: signed(r.delta) }), el('span', { text: `${r.who}. ${r.reason || 'No reason given'}` }))));
  }
  /** Last few changes, newest first, with repeats of the same reason added together. */
  recent(log, revealed) {
    const out = [];
    for (let i = log.length - 1; i >= 0 && i > log.length - 60 && out.length < 5; i--) {
      const e = log[i]; if (!e || (!revealed && (e.a === HIDDEN || e.b === HIDDEN))) continue;
      const who = [e.a, e.b].filter(f => f !== this.me).map(f => FACTIONS[f]?.short || f).join(' and '), last = out[out.length - 1];
      if (last && last.who === who && last.reason === e.reason) last.delta += e.delta; else out.push({ who, reason: e.reason, delta: e.delta });
    }
    return out.filter(r => Math.abs(r.delta) >= 0.5).slice(0, 4);
  }

  handle(events) {
    let any = false;
    for (const e of events) {
      if (e?.t !== 'relation') continue; any = true;
      const good = e.delta > 0; if (Math.abs(e.delta) >= 0.5) this.triangle.pulse(e.a, e.b, good);
      const other = e.a === this.me ? e.b : e.b === this.me ? e.a : null, c = other && this.chips[other]; if (!c || c.chip.hidden) continue;
      // add up quick repeats into one floating figure
      const now = performance.now(), d = this.deltas.get(other) || { sum: 0, at: -1e9 }; d.sum = now - d.at < 1400 ? d.sum + e.delta : e.delta; d.at = now; this.deltas.set(other, d);
      if (Math.abs(d.sum) >= 0.5) { c.delta.textContent = signed(d.sum); c.delta.className = 'rl-delta'; void c.delta.offsetWidth; c.delta.classList.add(d.sum > 0 ? 'up' : 'down'); clearTimeout(d.timer); d.timer = setTimeout(() => { c.delta.className = 'rl-delta'; }, 2000); }
    }
    if (any) this.update();
  }

  sendGift() {
    if (this.gift.disabled) return;
    const ok = this.game.issue({ type: 'gift', to: GIFT_TO, alloy: GIFT }); this.game.audio?.ui?.(ok === false ? 'deny' : 'order');
    this.sign = ''; this.update();
    if (ok === false) this.giftNote.textContent = 'The shipment was turned back.';
  }
  dispose() { cancelAnimationFrame(this.triangle.raf); this.el.remove(); }
}
