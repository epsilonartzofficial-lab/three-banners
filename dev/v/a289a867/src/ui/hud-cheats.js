// The cheats in the battle: a small panel that may stay open while the war goes on, and two quiet words near the clock while
// any of them is on. On a phone the panel is one of the sheets. What is on and what it does: cheats.js. The looks: css/cheats.css.
import { FACTIONS, bandOf } from '../data/factions.js';
import { bannerSVG } from './banners.js';
import { cheats, LIST, PEOPLES, REPAIR, relationSlider } from './cheats.js';
import { h, button, plate, setText, setClass, setHidden, setAttr } from './hud-dom.js';
import { ICON } from './hud-icons.js';

const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v), GAP = 8;

export class CheatPanel {
  constructor(hud) {
    this.hud = hud; this.shown = false; cheats.panel = this;
    this.count = h('span', { class: 'ct-count' });
    const press = (cls, text, act) => button({ cls, text, label: text, onClick: () => { act(); hud.click(); this.tick(); } });
    this.rows = LIST.map(c => {
      const node = press('ct-row', c.name, () => cheats.set(c.id, !cheats.is(c.id)));
      node.setAttribute('role', 'switch'); node.append(h('i', { class: 'ct-knob' })); hud.tips.add(node, () => ({ title: c.name, text: c.note }));
      return { id: c.id, node };
    });
    this.relations = (cheats.ready ? PEOPLES : []).map(to => {
      const faction = cheats.factionOf(to), band = h('span', { class: 'ct-band' }), num = h('b', { class: 'ct-num' });
      const show = v => { const b = bandOf(v); setText(band, b.label); setText(num, sign(v)); num.style.color = b.color; };
      const slider = relationSlider(to, 'ct-slide', show);
      slider.node.addEventListener('change', e => e.target.blur()); slider.node.addEventListener('pointerup', e => e.target.blur?.());      // the keys belong to the battle
      return { slider, node: h('div', { class: 'ct-rel' }, h('i', { class: 'ct-flag', svg: bannerSVG(faction, { w: 20, h: 20, plain: true }) }), h('span', { class: 'ct-who' }, FACTIONS[faction].short), band, num, slider.node) };
    });
    this.none = press('ct-none', 'All off', cheats.clear); this.repair = press('ct-act', REPAIR.name, cheats.repair); hud.tips.add(this.repair, () => ({ title: REPAIR.name, text: REPAIR.note }));
    this.root = plate('cheats',
      h('header', { class: 'ct-head' }, h('b', null, 'Cheats'), this.count, this.none, button({ cls: 'ct-x', svg: ICON.cross, label: 'Close', onClick: () => { this.setOpen(false); hud.click(); } })),
      h('div', { class: 'ct-body' }, h('div', { class: 'ct-list' }, this.rows.map(r => r.node)),
        this.relations.length > 0 && h('div', { class: 'ct-rels' }, h('h3', null, 'Relations with Solmark'), this.relations.map(r => r.node)), this.repair))[0];
    this.root.setAttribute('data-tip-anchor', ''); this.root.setAttribute('aria-label', 'Cheats');
    this.mark = button({ cls: 'ct-mark', text: 'Cheats on', label: 'Cheats are on. Show them', onClick: () => { this.toggle(); hud.click(); } }); this.mark.hidden = true;
  }

  get open() { return this.hud.phone ? this.hud.sheet === 'cheats' : this.shown; }
  setOpen(on) {
    const { hud } = this; on = on && cheats.ready; if (on) hud.tools?.setOpen(false);        // the two never lie beside each other
    if (hud.phone) { if (on || this.open) hud.setSheet(on ? 'cheats' : ''); } else this.shown = on;
    this.tick();
  }
  toggle(on = !this.open) { this.setOpen(on); }

  /** On a phone it lives among the sheets, elsewhere over the battle. */
  settle() { const home = this.hud.phone ? this.hud.panels : this.hud.root; if (this.root.parentNode !== home) { this.shown = false; home.append(this.root); } this.tick(); }

  tick() {
    cheats.heed();
    const { hud } = this, n = cheats.ready ? cheats.count : 0, open = this.open;
    if (open && !cheats.ready) { this.setOpen(false); return; }
    setHidden(this.mark, !n); setHidden(this.root, !open); setClass(hud.root, 'cheats-open', open && !hud.phone); if (!open) return;
    setText(this.count, n ? `${n} on` : 'None on'); setClass(this.count, 'some', n > 0);
    for (const r of this.rows) setAttr(r.node, 'aria-checked', String(cheats.is(r.id)));
    for (const r of this.relations) r.slider.paint();
    setHidden(this.none, !n);
    this.place();
  }

  /** On a computer: beside the clock where there is room, else under the gauges, and never down into the lower panels. */
  place() {
    const { hud, root } = this, { k } = hud;
    if (hud.phone) { root.style.top = root.style.right = root.style.maxHeight = ''; return; }
    if (!root.offsetWidth) return;                       // a film is on: it comes back where it was
    const box = n => n.getBoundingClientRect(), rail = box(hud.right), gauges = box(hud.gauges.list[hud.gauges.list.length - 1].outer), middle = box(hud.mid), boss = !!hud.boss.root?.getClientRects().length;
    const beside = !boss && rail.left - gauges.right >= (root.offsetWidth + 2 * GAP) * k, top = beside ? rail.top : middle.bottom + GAP * k;
    const right = rail.left - GAP * k, low = [hud.dock, ...hud.side.root.children].map(box).filter(r => r.height && r.left < right && r.right > right - root.offsetWidth * k).map(r => r.top);
    root.style.top = `${Math.round(top / k)}px`; root.style.right = `${Math.round((innerWidth - rail.left) / k + GAP)}px`;
    root.style.maxHeight = `${Math.max(150, Math.round((Math.min(innerHeight, ...low) - top) / k - GAP))}px`;
  }
}
