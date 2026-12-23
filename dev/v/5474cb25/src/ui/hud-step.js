// The step to tier 2, as the interface tells it (switch `tier2`, sim.tier2). The way there: the upgrade button of a factory says
// what it costs and how long it takes, on a phone too. The moment: one line with the names of what can be built now. After it:
// those tiles are marked, once each, until they were looked at. Without the switch nothing of this shows. The look is in css/tier2.css.
import { DEFS, buildList } from '../data/units.js';
import { h, setClass, setHidden, span } from './hud-dom.js';
import { costBit } from './hud-tip.js';

const names = ids => ids.map(id => DEFS[id].name).join(', ');
/** What one press on the button costs: it goes to every works that is selected and still small. They grow side by side. */
export function bill(list) {
  const sum = { alloy: 0, power: 0, time: 0 };
  for (const u of list) { const { cost } = DEFS[u.def.upgradeTo]; sum.alloy += cost.alloy; sum.power += cost.power; sum.time = Math.max(sum.time, cost.time / (u.def.build?.power || 9)); }
  return sum;
}
/** Fighters first, builders last: nobody waits for the engineer. */
const fighting = (a, b) => (DEFS[b].weapons.length ? 1 : 0) - (DEFS[a].weapons.length ? 1 : 0);

export class StepUp {
  constructor(hud) {
    this.hud = hud; this.on = !!hud.game.sim.tier2; this.known = new Set(); this.fresh = new Set(); this.seen = new Set();
    this.cost = h('span', { class: 'b-price', hidden: true }); this.said = '';
    setClass(hud.root, 'step-up', this.on);
  }

  /** A building of ours has become a bigger one. True if that got the big line, so that nobody says it twice. */
  opened(u) {
    const before = this.on && u.def.factory && Object.values(DEFS).find(d => d.upgradeTo === u.def.id);
    return !!before && this.tell(`${u.def.name} is open. New to build:`, buildList(u.def).filter(id => !buildList(before).includes(id)));
  }
  /** Somebody rolled out. The first big engineer brings buildings nobody else can raise. */
  arrived(u, first) {
    if (!this.on) return;
    if (u.def.role === 'engineer2') this.tell(`Your first ${u.def.name}. New to build:`, buildList(u.def).filter(id => DEFS[id].tier === 2));
    else if (first) this.hud.side.alert(`${u.def.name} is ready`, 'good', u);
  }
  tell(title, ids) {
    const news = ids.filter(id => !this.known.has(id)).sort(fighting); if (!news.length) return false;
    for (const id of news) { this.known.add(id); this.fresh.add(id); }
    this.hud.notices.toast(title, names(news), 'new', this.hud.time, 9);
    return true;
  }

  // ---------------------------------------------------------------- the build list
  /** Every frame that the build panel is up to date. */
  tick(panel) {
    if (!this.on) return;
    const { hud } = this, open = !!panel.kind && (!hud.phone || hud.sheet === 'build'), marked = [];
    for (const t of panel.tiles) { const is = this.fresh.has(t.item.id) && !t.item.why; setClass(t.node, 'fresh', is); setClass(t.node, 'big', t.item.def.tier === 2); if (is) marked.push(t); }
    for (const t of panel.tabs) setClass(t.node, 'fresh', panel.kind === 'builder' && t.id !== panel.tab && panel.list.some(i => i.tab === t.id && this.fresh.has(i.id)));
    const now = open ? marked.map(t => t.item.id).join() : '';
    if (now === this.shown) return;
    // looked at and left: they are no news any more
    if (now && !this.shown && hud.phone) panel.grid.scrollLeft = marked[0].node.offsetLeft - 10;
    const ids = new Set(now ? now.split(',') : []); for (const id of this.seen) if (!ids.has(id)) this.fresh.delete(id);
    this.seen = ids; this.shown = now;
  }
  used(id) { this.fresh.delete(id); }
  /** What cannot be built yet, and why: the works for it is on its way, or null where somebody has to press the button first. */
  soon(makers) {
    const u = this.on && makers.every(q => q.upgrading != null) && makers[0]; if (!u) return null;
    return `The ${DEFS[u.def.upgradeTo].name} opens first, ${Math.round(u.upgrading * 100)}% done.`;
  }
  /** Somebody pressed one of those: the button that leads there answers. Not while it is on its way: pressed then, it stops the work. */
  point(node, makers) { if (this.on && !node.hidden && !this.soon(makers)) node.animate([{ background: '#c07a2c' }, { background: '#4a3516' }], { duration: 450, iterations: 3 }); }

  /** What the way there costs, on the button itself. */
  price(node, can, busy) {
    if (!this.on) return;
    if (!this.cost.parentNode) node.querySelector('.txt').after(this.cost);
    const ready = can.length > 0 && !busy.length; setHidden(this.cost, !ready); setClass(node, 'offer', ready); if (!ready) return;
    const { alloy, power, time } = bill(can), said = `${alloy} ${power} ${time}`; if (said === this.said) return;
    this.said = said; this.cost.replaceChildren(costBit('alloy', alloy), costBit('power', power), h('span', { class: 'c-time' }, span(time)));
  }
}
