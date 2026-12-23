// The toolkit in the battle: a panel in the place of the cheats, never beside them, with four pages: the numbers of a machine, the general ones,
// putting units on the ground, and the list of what differs. On a phone it is one of the sheets. What it does: toolkit-desk.js. The looks: css/toolkit.css.
import { DEFS, ROLE_LIST } from '../data/units.js';
import { FACTIONS, FACTION_ORDER } from '../data/factions.js';
import { BATTLE, knobsOf, kin, stepOf, figure, nameOf } from '../data/knobs.js';
import { NOT_BY_HAND } from '../data/wire.js';
import { bannerSVG } from './banners.js';
import { CheatPanel } from './hud-cheats.js';
import { say } from './device.js';
import { h, button, plate, setText, setClass, setHidden, setAttr, setVar, clamp } from './hud-dom.js';
import { plainest } from './hud-commands.js';
import { calledIn } from '../render/sides.js';
import { ICON } from './hud-icons.js';

const PAGES = [['machine', 'Machines'], ['battle', 'Battle'], ['put', 'Put down'], ['list', 'Changed']], COUNTS = [1, 2, 3, 5, 10, 20, 40], AGAIN = 420, FAST = 90;
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square"><path d="M9 5 4.5 9.5 9 14M5 9.5h9a5 5 0 0 1 0 10h-4"/></svg>';
const flag = (faction, size) => bannerSVG(faction, { w: size, h: size, plain: true }), short = f => FACTIONS[f].short;
const visible = n => n.getClientRects().length > 0 && getComputedStyle(n).visibility === 'visible';
/** Units before buildings, in the order of units.js, and what only one people has at the end. */
const rank = d => { const i = ROLE_LIST.indexOf(d.role); return i < 0 ? 99 : i; }, typesOf = (faction, skip = []) => Object.values(DEFS).filter(d => d.faction === faction && !skip.includes(d.role)).sort((a, b) => rank(a) - rank(b));

// ------------------------------------------------------------------ one number: its name, a slider with the usual value marked, and a way back
/** The usual value sits in the middle of the slider, or at the end when it cannot go lower. Every step to the side counts by a share, so 9.6 and 46,000 feel alike. */
const homeOf = (k, usual) => (usual <= k.min ? 0 : usual >= k.max ? 1 : 0.5);
function toPos(k, usual, v) {
  const d = homeOf(k, usual); if (v === usual) return d;
  if (v > usual) return d + (1 - d) * (usual > 0 ? Math.log(v / usual) / Math.log(k.max / usual) : Math.sqrt(v / k.max));
  return d * (k.min > 0 ? Math.log(v / k.min) / Math.log(usual / k.min) : v / usual);
}
function fromPos(k, usual, p) {
  const d = homeOf(k, usual); if (Math.abs(p - d) < 0.015) return usual;
  const q = p > d ? (p - d) / (1 - d) : p / d, raw = p > d ? (usual > 0 ? usual * (k.max / usual) ** q : k.max * q * q) : k.min > 0 ? k.min * (usual / k.min) ** q : usual * q;
  return near(k, raw);
}
/** Round figures only, and never past an end. */
function near(k, v) { const step = stepOf(k, v); return k.fit(clamp(Number((Math.round(v / step) * step).toFixed(k.digits)), k.min, k.max)) ?? k.usual; }

class Row {
  constructor(panel, k) {
    this.panel = panel; this.k = k; this.held = false; const { hud, desk } = panel, wide = () => panel.all && kin(k).length > 1;
    this.set = v => { desk.set(k, v, wide()); this.paint(); };
    this.num = h('b'); this.input = h('input', { type: 'range', min: 0, max: 1000, step: 1, 'aria-label': nameOf(k) });
    const step = by => () => { const v = desk.value(k); this.set(near(k, v + by * stepOf(k, by < 0 ? v * 0.999 : v))); };
    this.less = this.presser('−', `Less: ${k.name}`, step(-1)); this.more = this.presser('+', `More: ${k.name}`, step(1));
    this.undo = button({ cls: 'tk-undo', svg: BACK, text: '', label: 'Back to the usual value', onClick: () => { desk.putBack(k, wide()); this.paint(); hud.click(); } });
    const slide = h('div', { class: 'tk-slide' }, this.input); this.fingers(slide);
    this.input.addEventListener('input', () => { this.held = true; this.set(fromPos(k, desk.usual(k), this.input.value / 1000)); });
    this.input.addEventListener('change', () => { this.held = false; this.paint(); this.input.blur(); });                // the keys belong to the battle
    // a mouse that let go where it began has changed nothing, and nobody says so
    this.input.addEventListener('pointerdown', () => addEventListener('pointerup', () => setTimeout(() => { this.held = false; this.paint(); this.input.blur(); }), { once: true }));
    this.node = h('div', { class: 'tk-row' }, h('span', { class: 'tk-name' }, k.name, k.note && h('i', null, k.note)), h('span', { class: 'tk-val' }, this.num, h('i', null, k.unit)), this.less, slide, this.more, this.undo);
    this.paint();
  }
  /** Held down it goes on by itself, as long as it can be seen: a film or the end of the battle takes it from under the finger. */
  presser(text, label, act) {
    const node = button({ cls: 'tk-step', text, label }); let timer = 0;
    const stop = () => { clearTimeout(timer); timer = 0; }, again = () => { if (!visible(node)) return stop(); act(); timer = setTimeout(again, FAST); };
    node.addEventListener('pointerdown', e => { if (e.button) return; stop(); act(); this.panel.hud.click(); timer = setTimeout(again, AGAIN); });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) node.addEventListener(type, stop);
    node.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') act(); });
    this.stops = [...(this.stops || []), stop]; return node;
  }
  /** A finger takes the slider anywhere, once it moves sideways. Up and down it scrolls the page. */
  fingers(slide) {
    let f = null; const follow = x => { const r = this.input.getBoundingClientRect(), grip = 22; this.held = true; this.set(fromPos(this.k, this.panel.desk.usual(this.k), clamp((x - r.left - grip / 2) / (r.width - grip), 0, 1))); };
    slide.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') f = { id: e.pointerId, x: e.clientX, live: false }; });
    slide.addEventListener('pointermove', e => { if (f?.id !== e.pointerId) return; if (Math.abs(e.clientX - f.x) > 6) { if (!f.live) try { slide.setPointerCapture(e.pointerId); } catch { /* gone */ } f.live = true; } if (f.live) follow(e.clientX); });
    for (const type of ['pointerup', 'pointercancel']) slide.addEventListener(type, e => { if (f?.id !== e.pointerId) return; f = null; this.held = false; this.paint(); });
  }
  paint() {
    const { k } = this, { desk } = this.panel, v = desk.value(k), usual = desk.usual(k), p = toPos(k, usual, v), off = v !== usual;
    setText(this.num, figure(v)); setClass(this.node, 'off', off); setText(this.undo.lastChild, figure(usual)); setAttr(this.undo, 'aria-label', `Back to the usual ${figure(usual)}`); setAttr(this.undo, 'aria-disabled', off ? null : 'true');
    setVar(this.input, '--v', p.toFixed(4)); setVar(this.input, '--d', homeOf(k, usual)); if (!this.held) this.input.value = Math.round(p * 1000); setAttr(this.input, 'aria-valuetext', `${figure(v)} ${k.unit}`);
  }
  leave() { for (const stop of this.stops) stop(); }
}

// ------------------------------------------------------------------ the panel
export class ToolkitPanel {
  constructor(hud, desk) {
    this.hud = hud; this.desk = desk; this.shown = this.back = false; this.mode = 0; this.page = 'machine'; this.all = false; this.rows = []; this.picking = false; this.dirty = false;
    const { sim, me } = hud.game, { players } = sim;
    /** Who has a flag on the shelves: the four peoples of the story, or everybody who plays in a skirmish, where two may fly the same one. */
    this.sides = hud.skirmish ? players.map((p, i) => ({ faction: p.faction, owner: i, name: calledIn(sim, i) })) : FACTION_ORDER.map(f => ({ faction: f, owner: players.findIndex(p => p.faction === f), name: short(f) }));
    this.me = players[me].faction; this.at = (DEFS[`${this.me}_tank`] || plainest(this.me, d => d.weapons.length > 0) || Object.values(DEFS)[0]).id; this.side = this.sides.find(s => s.owner === me); this.count = 1; this.followed = '';
    const press = (cls, text, act) => button({ cls, text, label: text, onClick: () => { act(); hud.click(); this.tick(); } });
    this.tabs = PAGES.map(([id, name]) => ({ id, name, node: press('tk-tab', name, () => this.go(id)) }));
    this.body = h('div', { class: 'tk-body' });
    this.root = plate('toolkit', h('header', { class: 'ct-head' }, h('b', null, 'Toolkit'), button({ cls: 'ct-x', svg: ICON.cross, label: 'Close', onClick: () => { this.setOpen(false); hud.click(); } })), h('nav', { class: 'tk-tabs' }, this.tabs.map(t => t.node)), this.body)[0];
    this.root.setAttribute('data-tip-anchor', ''); this.root.setAttribute('aria-label', 'Toolkit');
    this.mark = button({ cls: 'ct-mark tk-mark', text: '', label: 'Numbers are changed. Show them', onClick: () => { if (this.open && this.page === 'list') this.setOpen(false); else { this.go('list'); this.setOpen(true); } hud.click(); } }); this.mark.hidden = true;
    this.press = press; this.go('machine'); hud.cheats.mark.after(this.mark); this.settle();
  }

  // ---------------------------------------------------------------- open and shut, and where. As the cheats do it
  get open() { return this.hud.phone ? this.hud.sheet === 'toolkit' : this.shown; }
  get ready() { return this.desk.ready; }
  setOpen(on) {
    const { hud } = this; on = on && this.ready; this.back = false; if (on && !this.open) { this.follow(true); if (!hud.phone) hud.cheats.setOpen(false); }
    if (on && !hud.phone) hud.minimap.setBig(false);                                                 // the large map hides it, see toolkit.css
    if (hud.phone) { if (on || this.open) hud.setSheet(on ? 'toolkit' : ''); } else this.shown = on;
    if (!on && this.mode === hud.game.ui.mode && !hud.phone) hud.game.input?.setMode(null);          // on a phone the sheet makes way for the ground
    if (!on) for (const r of this.rows) r.leave();
    this.tick();
  }
  toggle(on = !this.open || (!this.hud.phone && this.hud.minimap.big)) { this.setOpen(on); }
  settle() { const home = this.hud.phone ? this.hud.panels : this.hud.root; if (this.root.parentNode !== home) { this.shown = false; home.append(this.root); } this.tick(); }
  place() { CheatPanel.prototype.place.call(this); }

  /** Some number was changed, by whomever: what the other panels have written down once is written again. */
  stir() { this.dirty = true; for (const r of this.rows) r.paint(); }

  go(page) { this.page = page; this.picking = false; this.build(); }

  /** What he has selected is what the page is about, as soon as he selects something else. */
  follow(force) {
    const { hud } = this, u = hud.shown.find(q => !q.dead), id = u ? (hud.shown.length > 1 ? hud.card.lead?.() || u.def.id : u.def.id) : ''; if (id === this.followed && !force) return;
    this.followed = id; if (!id || id === this.at) return;
    this.at = id; this.picking = false; if (this.page === 'machine') this.build();
  }

  tick() {
    const { hud, desk } = this; desk.heed();
    if (!this.ready && this.mode && this.mode === hud.game.ui.mode) { this.back = false; hud.game.input?.setMode(null); }          // switched off with a unit in the hand
    if (this.back && hud.game.ui.mode !== this.mode) { this.back = false; if (hud.phone && !hud.game.ui.mode) this.setOpen(true); }          // Done: he may want the next one
    const n = desk.count, open = this.open;
    if (this.dirty) { this.dirty = false; hud.sign = NaN; hud.build.sign = ''; if (this.page === 'list') this.build(); }
    if (open && !this.ready) { this.setOpen(false); return; }
    setHidden(this.mark, !n); setText(this.mark.lastChild, hud.phone ? `${n} changed` : n === 1 ? 'One number changed' : `${n} numbers changed`);
    setHidden(this.root, !open); setClass(hud.root, 'toolkit-open', open && !hud.phone); if (!open) return;
    this.follow();
    for (const t of this.tabs) { setAttr(t.node, 'aria-pressed', String(t.id === this.page)); if (t.id === 'list') setText(t.node.lastChild, n ? `Changed ${n}` : 'Changed'); }
    for (const r of this.rows) if (!r.held) r.paint();
    if (this.page === 'put') this.tickPut();
    this.place();
  }

  // ---------------------------------------------------------------- the pages
  build() {
    for (const r of this.rows) r.leave(); this.rows = []; const { body } = this, was = body.scrollTop, same = this.built === this.page + this.at + this.picking; this.built = this.page + this.at + this.picking;
    body.replaceChildren(...{ machine: () => (this.picking ? this.picker() : this.machine()), battle: () => this.groups(knobsOf(BATTLE).filter(this.desk.fits)), put: () => this.putPage(), list: () => this.list() }[this.page]()); body.scrollTop = same ? was : 0;
  }
  groups(list) {
    const names = [...new Set(list.map(k => k.group))]; this.rows = list.map(k => new Row(this, k));
    return names.map(g => h('section', { class: 'tk-group' }, h('h3', null, g), this.rows.filter(r => r.k.group === g).map(r => r.node)));
  }

  machine() {
    const d = DEFS[this.at], { hud } = this, list = knobsOf(this.at), others = new Set(kin(list[0]).map(k => k.at)).size > 1, own = d.faction === this.me && this.sides.filter(s => s.faction === this.me).length < 2;        // two of one banner share the numbers of a machine, so they are not only his
    const who = h('div', { class: 'tk-who' }, hud.thumbs.show(d.id), h('div', null, h('b', null, d.name), h('span', null, h('i', { class: 'tk-flag', svg: flag(d.faction, 15) }), short(d.faction))), this.press('tk-other', 'Choose another', () => { this.pickSide = d.faction; this.picking = true; this.build(); }));
    const choose = (all, text) => { const b = this.press('tk-seg', text, () => { this.all = all; paint(); }); return { all, b }; }, segs = [choose(false, own ? 'Only mine' : `Only ${short(d.faction)}`), choose(true, 'All sides')];
    const paint = () => { for (const s of segs) setAttr(s.b, 'aria-pressed', String(s.all === this.all)); setHidden(hint, !this.all); }, hint = h('p', { class: 'tk-hint' }, 'The other sides change by the same share, so what sets them apart stays.'); paint();
    return [who, ...(others ? [h('div', { class: 'tk-segs' }, segs.map(s => s.b)), hint] : []), ...this.groups(list)];
  }

  /** A row of flags, and under it what stands below the one that is picked. */
  shelf(list, side, onSide, onPick, skip, lit) {
    const sides = list.map(s => { const b = button({ cls: 'tk-side', svg: flag(s.faction, 20), text: s.name, label: s.name, onClick: () => { onSide(s); this.hud.click(); this.build(); } }); setAttr(b, 'aria-pressed', String(s === side)); return b; });
    const tiles = typesOf(side.faction, skip).map(d => { const b = button({ cls: 'tk-tile', label: d.name, onClick: () => { onPick(d); this.hud.click(); this.tick(); } }); b.append(this.hud.thumbs.show(d.id), h('span', null, d.name)); setAttr(b, 'aria-pressed', String(d.id === lit)); return { id: d.id, b }; });
    this.tiles = tiles; return [h('div', { class: 'tk-sides' }, sides), h('div', { class: 'tk-shelf' }, tiles.map(t => t.b))];
  }
  /** Machines belong to a banner and not to a player, so here every flag stands once. */
  picker() { const list = this.sides.filter((s, i, all) => all.findIndex(q => q.faction === s.faction) === i); return this.shelf(list, list.find(s => s.faction === this.pickSide) || list[0], s => { this.pickSide = s.faction; }, d => { this.at = d.id; this.picking = false; this.build(); }, [], this.at); }

  // ---------------------------------------------------------------- units on the ground
  putPage() {
    const { hud } = this, step = by => () => { this.count = COUNTS[clamp(COUNTS.indexOf(this.count) + by, 0, COUNTS.length - 1)]; };
    this.howMany = h('b'); this.line = h('p', { class: 'tk-hint' }); this.chosen = h('span');
    const ids = () => hud.shown.filter(u => !u.dead).map(u => u.id), done = (yes, text) => hud.notify(yes ? text : 'That one stays', yes ? '' : 'warn');
    this.tools = h('div', { class: 'tk-tools' }, this.chosen, this.press('tk-act', 'As good as new', () => done(this.desk.mend(ids()), 'As good as new')), this.press('tk-act', 'Take away', () => done(this.desk.remove(ids()), 'Taken away')));
    return [h('div', { class: 'tk-many' }, h('span', null, 'How many at once'), this.press('tk-step', '−', step(-1)), this.howMany, this.press('tk-step', '+', step(1))), this.line,
      ...this.shelf(this.sides, this.side, s => { this.side = s; if (this.mode && this.mode === hud.game.ui.mode) hud.game.input.setMode(null); }, d => this.arm(d), NOT_BY_HAND, ''), this.tools];
  }
  /** The next click on the ground puts them there, and the one after that too, until Esc, the right button or Done. */
  arm(d) {
    const { hud, desk } = this, { game } = hud, { owner: to, name: whom } = this.side; if (game.ui.mode && this.mode === game.ui.mode && this.mode.def === d.id) { game.input.setMode(null); return; }
    const mode = { kind: 'put', def: d.id, get name() { return d.name; }, get text() { return say('Tap the ground', 'Click the ground'); }, run: (x, z) => {
      const had = game.sim.tuning.hand, ok = desk.put(d.id, to, this.count, x, z), n = game.sim.tuning.hand - had; if (ok) hud.notify(n < this.count ? `Room for ${n} only` : `${n} ${d.name} for ${whom}`);
      return { ok, why: ok ? '' : d.onSeam ? 'No free seam near there' : 'No room there' };
    } };
    game.input.setMode(mode); this.mode = game.ui.mode; if (hud.phone) { hud.setSheet(''); this.back = true; } hud.tickMode();
  }
  tickPut() {
    const { hud } = this, { mode } = hud.game.ui, armed = mode && mode === this.mode ? mode.def : '', them = hud.shown.filter(u => !u.dead);
    setText(this.howMany, this.count); setText(this.line, armed ? `${say('Tap', 'Click')} the ground where ${this.count > 1 ? 'they' : 'it'} should stand.` : `Choose one, then ${say('tap', 'click')} the ground.`); setClass(this.line, 'on', !!armed);
    for (const t of this.tiles) setAttr(t.b, 'aria-pressed', String(t.id === armed)); setHidden(this.tools, !them.length);
    if (them.length) setText(this.chosen, them.length > 1 ? `${them.length} selected` : `Selected: ${them[0].def.name}`);
  }

  // ---------------------------------------------------------------- what differs
  list() {
    const { desk, hud } = this, lines = desk.lines();
    if (!lines.length) return [h('p', { class: 'tk-none' }, 'Nothing is changed. Every number is the usual one.')];
    const rows = lines.map(all => {
      const lead = all.find(c => c.k.at.startsWith(this.me)) || all[0], { k } = lead, open = () => { if (k.at === BATTLE) this.go('battle'); else { this.at = k.at; this.go('machine'); } hud.click(); this.tick(); };
      const what = h('button', { class: 'tk-what', type: 'button', onclick: open }, k.at === BATTLE ? h('b', null, nameOf(k)) : h('b', null, all.map(c => h('i', { class: 'tk-flag', svg: flag(DEFS[c.k.at].faction, 14) })), nameOf(k)), h('span', null, `${figure(lead.from)} to `, h('em', null, figure(lead.to)), ` ${k.unit}`));
      what.addEventListener('mousedown', e => e.preventDefault());
      return h('li', null, what, button({ cls: 'tk-undo', svg: BACK, text: figure(lead.from), label: `Back to the usual ${figure(lead.from)}`, onClick: () => { for (const c of all) desk.putBack(c.k); hud.click(); this.tick(); } }));
    });
    return [h('ul', { class: 'tk-list' }, rows), h('p', { class: 'tk-hint' }, 'The next battle starts with these too.'), h('div', { class: 'tk-acts' }, this.press('tk-act', 'Copy changes', () => this.copy()), this.press('tk-act', 'Put all back', () => desk.clear()))];
  }
  async copy() {
    const text = this.desk.text(); let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const box = h('textarea', { class: 'tk-copy' }); box.value = text; document.body.append(box); box.select(); try { ok = document.execCommand('copy'); } catch { /* neither way is allowed */ } box.remove();
    }
    this.hud.notify(ok ? 'Copied. Paste it to Claude' : 'This browser did not let me copy', ok ? '' : 'warn');
  }
}
