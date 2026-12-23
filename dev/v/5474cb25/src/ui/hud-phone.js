// The bar at the bottom of a phone: who is selected, how he is, and the orders he needs most, the first one under the thumb.
// Everything else is one tap away under More. Computers and tablets never see it. The rules for its place are in css/phone.css.
import { ABILITIES } from '../data/units.js';
import { h, button, setText, setClass, setFill, setHidden, setAttr, num } from './hud-dom.js';
import { ICON } from './hud-icons.js';
import { ORDERS } from './hud-orders.js';
import { say } from './device.js';
import { flagWith } from './hud-commands.js';
import { on } from '../features.js';
import { paintOf } from '../render/sides.js';

const order = id => ORDERS.find(o => o.id === id);
/** Buttons that are not plain orders. */
const OWN = {
  build: { name: 'Build', run: hud => hud.setSheet('build'), tip: () => ({ title: 'Build', text: 'Opens what this one can make.' }) },
  repeat: { name: 'Repeat', run: hud => hud.game.input?.toggleRepeat(), lit: hud => hud.build.makers.length > 0 && hud.build.makers.every(u => u.repeat), tip: () => ({ title: 'Repeat queue', text: 'Finished units go back to the end of the line, so the queue never runs out.' }) },
  more: { name: 'More', run: hud => hud.setSheet('more'), tip: () => ({ title: 'More', text: 'All orders, how they fire, and the numbers.' }) },
};
const PACE = / at \d+% speed/, short = s => s.replace(PACE, '').replace(/^Building /, '');      // the bar has room for one short line
/** Four orders at most for this selection, and More. */
function choose(hud) {
  const c = hud.caps, can = id => (id === 'build' ? !!hud.build.kind : id === 'repeat' ? c.factories > 0 : id === 'upgrade' ? c.upgradable + c.upgrading > 0 : order(id).show(c));
  const want = !c.count ? []
    : c.builders ? (c.breach ? ['build', 'attackMove', 'stop', 'breach'] : c.armed ? ['build', 'attackMove', 'move', 'stop'] : ['build', 'repair', on('tendingRound') ? 'patrol' : 'reclaim', 'stop'])       // a tap on a wreck reclaims it anyway
      : c.mobile ? (c.armed ? (c.guns === c.mobile && can('shell') ? ['attackMove', 'shell', 'move', 'stop'] : ['attackMove', 'move', 'patrol', 'stop']) : ['move', 'patrol', 'guard', 'stop'])
        : c.factories ? ['build', 'rally', 'repeat', 'upgrade'] : ['upgrade', 'attackMove', 'shell', 'stop', 'pause'];
  return [...want.filter(can).slice(0, 4), 'more'];
}

export class PhoneBar {
  constructor(hud, host) {
    this.hud = hud; this.nodes = new Map(); this.sign = '';
    this.pic = hud.thumbs.show(''); this.hp = h('i');
    this.face = button({ cls: 'pb-face', label: 'Go to this unit', onClick: () => {
      const u = hud.shown[0]; if (!u) return;
      hud.game.input?.lookAt(u.x, u.z, { dist: Math.min(hud.game.rig.dist, 110), tall: hud.card.known === false ? 0 : u.def.height }); hud.click();
    } });
    this.face.append(this.pic, h('span', { class: 'pb-hp' }, this.hp));
    this.name = h('b', { class: 'pb-name' }); this.job = h('span', { class: 'pb-job' });
    this.chain = button({ cls: 'pb-chain', svg: ICON.chain, text: 'Chain is on', label: 'Turn chain off', onClick: () => { const i = hud.game.input; if (i) { i.chain = false; if (i.modeUsed) i.setMode(null); } hud.click(); this.tick(); } });
    this.off = button({ cls: 'pb-x', svg: ICON.cross, label: 'Clear selection', onClick: () => { hud.game.input?.setMode(null); hud.game.select([]); hud.click(); } });
    this.acts = h('div', { class: 'pb-acts' });
    this.root = h('div', { class: 'p-bar', role: 'group', 'aria-label': 'Selection' }, this.face, h('div', { class: 'pb-head' }, this.name, this.job, this.chain, this.off), this.acts);
    host.append(this.root);
  }

  action(id) {
    if (this.nodes.has(id)) return this.nodes.get(id);
    const { hud } = this, own = OWN[id], o = own || order(id);
    const node = button({ cls: `pa pa-${id}`, svg: ICON[id], label: o.name, onClick: () => { if (own) own.run(hud); else if (hud.game.input) o.run(hud.game.input); hud.click(); this.tick(); } });
    const text = h('span', { class: 'pa-name' }, o.name), fill = h('span', { class: 'ob-fill' });
    node.append(text, fill); hud.tips.add(node, () => (own ? own.tip() : hud.orders.describe(o)));
    const made = { id, o, own, node, text, fill }; this.nodes.set(id, made); return made;
  }

  sync() {
    const { hud } = this, list = choose(hud), sign = list.join();
    setHidden(this.root, !hud.shown.length);
    if (sign !== this.sign) { this.sign = sign; this.list = list.map(id => this.action(id)); this.acts.replaceChildren(...this.list.map(a => a.node)); }
    const more = this.nodes.get('more'); if (more) setText(more.text, hud.caps.count ? 'More' : 'Details');
    this.tick();
  }

  tick() {
    const { hud } = this, { game, card, shown } = hud, c = hud.caps; if (!shown.length || !this.list) return;
    const many = shown.length > 1, u = shown[0], first = many ? card.lead() : u.def.id, unknown = !many && card.known === false;
    hud.thumbs.show(unknown ? '' : first, this.pic, unknown || many ? '' : paintOf(game.sim, u));
    let hp = 0, max = 0; for (const q of shown) if (!q.dead) { hp += q.hp; max += q.maxHp; }
    const share = max ? hp / max : 0; setFill(this.hp, unknown ? 0 : share); setClass(this.face, 'mid', share < 0.6 && share >= 0.3); setClass(this.face, 'low', share < 0.3);
    const plan = hud.planned();
    setText(this.name, many ? `${shown.length} selected` : card.name.textContent);
    const army = !many && u.owner === game.me && flagWith(game, u.rally);
    setText(this.job, army ? `${short(card.job.textContent)}. Flag on ${army}` : many ? card.kinds() : plan > 1 ? `${short(card.job.textContent)}, then ${plan - 1} more` : card.job.textContent.replace(PACE, ''));
    const chained = !!game.input?.chain && c.mobile > 0; setHidden(this.chain, !chained); setHidden(this.job, chained);
    const m = game.ui.mode;
    for (const a of this.list) {
      const lit = !!(a.own ? a.own.lit?.(hud) : a.o.lit(m, c, hud.own)); setClass(a.node, 'on', lit); setAttr(a.node, 'aria-pressed', String(lit));
      if (a.id === 'breach') { const wait = c.breach?.cooldown?.breach || 0, poor = game.sim.players[game.me].power < ABILITIES.breach.power; setFill(a.fill, wait > 0 ? 1 - wait / ABILITIES.breach.cooldown : 0); setClass(a.node, 'wait', wait > 0 || poor); setText(a.text, wait > 0 ? `${Math.ceil(wait)} s` : 'Breach shot'); }
      if (a.id === 'upgrade') { const q = hud.own.find(v => v.upgrading != null); setFill(a.fill, q ? q.upgrading : 0); setText(a.text, q ? `${Math.round(q.upgrading * 100)}%` : 'Upgrade'); }
      if (a.id === 'pause') setText(a.text, lit ? 'Resume' : 'Pause work');
    }
  }
}
