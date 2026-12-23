// Order buttons beside the unit card. Only the orders the selection can carry out exist; the active one is lit.
import { DEFS } from '../data/units.js';
import { h, button, plate, setClass, setFill, setHidden, setText, setAttr, num, span } from './hud-dom.js';
import { ICON } from './hud-icons.js';
import { keyOf } from './keys.js';
import { on } from '../features.js';
import { say } from './device.js';
import { breachTip } from './hud-card.js';
import { frameWord } from './hud-commands.js';

const mode = order => m => m?.kind === 'order' && m.order === order;

/** act: whose letter it has, when that is not its own.  text(c, hud): what it does.  show(c): does the button exist.  lit(m, c, units): is it on.  run(input). */
export const ORDERS = [
  { id: 'move', name: 'Move', text: () => `Go there without stopping to fight.${on('together') ? ` A group keeps together on a long way. ${say('Tap', 'Click')} twice, quickly, and everybody goes at full speed.` : ''}`, show: c => c.mobile, lit: mode('move'), run: i => i.order('move') },
  { id: 'attackMove', name: 'Attack-move', text: (c, hud) => `Advance and fight whatever turns up. ${say('Tap', 'Click')} a unit to attack it${hud.skirmish ? '' : ', even a neutral one'}.`, show: c => c.armed, lit: mode('attackMove'), run: i => i.order('attackMove') },
  { id: 'shell', name: 'Shell a place', text: () => `Artillery goes into range and shells one spot until it is told otherwise. Where nobody of yours can see, the shells scatter.${on('waypoints') ? say(' Hold the spot, then drag it, to move it.', ' Drag the spot to move it.') : ''}`, show: c => c.guns && on('shellPlace'), lit: mode('shell'), run: i => i.order('shell') },
  { id: 'patrol', name: 'Patrol', text: c => `Walk there and back. ${say('Turn on Chain', 'Hold Shift')} to give several points, and they go round them without end.${c?.builders && on('tendingRound') ? ' Builders work along the way: they repair, finish buildings and clear wrecks.' : ''}`, show: c => c.mobile, lit: mode('patrol'), run: i => i.order('patrol') },
  { id: 'guard', name: 'Guard', text: () => 'Stay with something. Fighters defend it, engineers help it build.', show: c => c.mobile, lit: mode('guard'), run: i => i.order('guard') },
  { id: 'repair', name: 'Repair', text: () => 'Mend something damaged, or finish what was started.', show: c => c.builders, lit: mode('repair'), run: i => i.order('repair') },
  { id: 'reclaim', name: 'Reclaim', text: () => 'Take the alloy out of a wreck. Drag a circle to clear an area.', show: c => c.reclaimers, lit: mode('reclaim'), run: i => i.order('reclaim') },
  { id: 'capture', name: 'Take over', text: (c, hud) => `Walk up to an enemy building or machine and make it yours. ${hud.skirmish ? 'Frames' : 'People, Marshals'} and giants never change sides.`, show: c => on('capture') && c.takers, lit: mode('capture'), run: i => i.order('capture') },
  { id: 'rally', act: 'move', name: 'Rally point', text: () => `Where new units gather. ${say('Tapping', 'Right-clicking')} the ground does the same.${on('waypoints') ? say(' Hold the flag, then drag it, to move it.', ' Drag the flag to move it.') : ''}${on('flagOnArmy') ? say(' Tap fighters of yours, and new units follow them.', ' Right-click units of yours, and new ones follow them.') : ''}`, show: c => c.factories && !c.mobile, lit: mode('rally'), run: i => i.order('rally') },
  { id: 'breach', name: 'Breach shot', show: c => c.breach, lit: m => m?.kind === 'ability', run: i => i.armBreach() },
  { id: 'upgrade', name: 'Upgrade', show: c => (c.upgradable || c.upgrading) && !c.factories, lit: (m, c) => c.upgrading && !c.upgradable, run: i => i.toggleUpgrade() },
  { id: 'stop', name: 'Stop', text: () => 'Drop every order.', show: c => c.mobile || c.armed, lit: () => false, run: i => i.stopSelected() },
  { id: 'pause', name: 'Pause work', text: () => `Stop spending on this. ${say('Tap', 'Press')} again to go on.`, show: c => c.workers,
    lit: (m, c, units) => { const w = units.filter(u => u.def.build || u.def.upkeep); return w.length > 0 && w.every(u => u.paused); },
    run: i => i.togglePause() },
  { id: 'destruct', name: 'Self-destruct', text: () => `${say('Tap', 'Press')} twice. There is no undo.`, show: c => c.count, lit: () => false, run: i => i.selfDestruct() },
];
const keyFor = o => keyOf(o.act || o.id);
const STANCES = [
  { id: 'fire', name: 'Free fire', text: 'Shoot anything hostile in range, and step after it.' },
  { id: 'return', name: 'Return fire', text: 'Shoot only at what shoots first.' },
  { id: 'hold', name: 'Hold fire', text: 'Do not shoot at all.' },
  { id: 'stand', name: 'Stand fast', text: 'Shoot at whatever comes into range, and do not move a step for it. Hold fire does not shoot at all.', feature: 'standFast' },
];

export class OrderPanel {
  constructor(hud, host) {
    this.hud = hud; const input = () => hud.game.input;
    this.buttons = ORDERS.map(o => {
      const node = button({ cls: `ob ob-${o.id}`, svg: ICON[o.id], label: o.name, act: o.act || o.id, onClick: () => { const i = input(); if (i) { o.run(i); if (o.id !== 'destruct') { hud.click(); hud.setSheet(''); } this.tick(); } } });
      node.append(h('span', { class: 'ob-name' }, o.name), h('span', { class: 'ob-fill' }));
      hud.tips.add(node, () => this.describe(o));
      return { o, node, fill: node.lastChild };
    });
    this.stances = STANCES.map(s => {
      const node = button({ cls: 'st', svg: ICON[s.id], text: s.name, label: s.name, onClick: () => { input()?.setStance(s.id); if (s.id === 'stand' && hud.touch) hud.notify('Stand fast: they shoot, and do not move a step'); hud.click(); hud.setSheet(''); this.tick(); } });
      hud.tips.add(node, () => ({ title: s.name, text: s.text }));
      return { s, node };
    });
    // touch only: stands in for the Shift key
    this.chain = button({
      cls: 'ob ob-chain', svg: ICON.chain, label: 'Chain orders',
      onClick: () => {
        const i = input(); if (!i) return;
        i.chain = !i.chain; if (!i.chain && i.modeUsed) i.setMode(null);
        this.tick(); hud.click(); hud.setSheet('');
      }
    });
    this.chain.append(h('span', { class: 'ob-name' }, 'Chain'));
    hud.tips.add(this.chain, () => ({ title: 'Chain orders', text: say('New orders are added after the old ones.', 'New orders are added after the old ones, like holding Shift.') }));
    this.grid = h('div', { class: 'ob-grid' }, this.chain, this.buttons.map(b => b.node));
    this.stanceRow = h('div', { class: 'st-row', role: 'group', 'aria-label': 'Stance' }, this.stances.map(s => s.node));
    this.root = plate('orders', this.grid, this.stanceRow)[0];
    this.root.setAttribute('data-tip-anchor', '');
    host.append(this.root);
  }

  describe(o) {
    const { hud } = this, units = hud.own, c = hud.caps;
    if (o.id === 'breach') return breachTip(hud, c.breach);
    if (o.id === 'upgrade') return upgradeTip(units);
    if (o.id === 'pause' && o.lit(null, c, units)) return { title: 'Resume work', key: keyFor(o), text: `Work is paused. ${say('Tap', 'Press')} to go on.` };
    if (o.id === 'destruct') return { title: o.name, key: keyFor(o), text: hud.game.input?.destructArmed ? `${say('Tap', 'Press')} again to confirm.` : o.text(), warn: c.breach ? `This includes the ${frameWord(hud.game)}.${!hud.skirmish ? ' Losing it loses the mission.' : hud.game.sim.setup.rule === 'frame' ? ' Losing it loses the battle.' : ''}` : null };
    return { title: o.name, key: keyFor(o), text: o.text(c, hud) };
  }

  sync() {
    const c = this.hud.caps;
    setHidden(this.root, !c.count);
    for (const { o, node } of this.buttons) setHidden(node, !o.show(c));
    setHidden(this.stanceRow, !c.armed); setHidden(this.chain, !c.mobile); this.offer();
    this.tick();
  }

  /** A stance that is only being tried is there while its switch is on. */
  offer() { let n = 0; for (const { s, node } of this.stances) { const yes = !s.feature || on(s.feature); setHidden(node, !yes); n += yes; } setClass(this.stanceRow, 'four', n > 3); }

  tick() {
    const { hud } = this, { game } = hud, units = hud.own, c = hud.caps, m = game.ui.mode;
    if (!c.count) return;
    this.offer();
    for (const { o, node, fill } of this.buttons) {
      if (node.hidden) continue;
      const lit = !!o.lit(m, c, units); setClass(node, 'on', lit); setAttr(node, 'aria-pressed', String(lit));
      if (o.id === 'breach') { const wait = c.breach?.cooldown?.breach || 0; setFill(fill, wait > 0 ? 1 - wait / 12 : 0); setClass(node, 'wait', wait > 0); }
      if (o.id === 'upgrade') { const u = units.find(q => q.upgrading != null); setFill(fill, u ? u.upgrading : 0); }
      if (o.id === 'destruct') setClass(node, 'armed', !!game.input?.destructArmed);
    }
    setClass(this.chain, 'on', !!game.input?.chain);
    const armed = units.filter(u => u.def.weapons.length);
    for (const { s, node } of this.stances) setClass(node, 'on', armed.length > 0 && armed.every(u => u.stance === s.id));
  }
}

/** What an in-place upgrade costs, or how far it has come. */
export function upgradeTip(units) {
  const list = units.filter(u => u.def.upgradeTo), u = list[0]; if (!u) return null;
  const to = DEFS[u.def.upgradeTo], busy = list.filter(q => q.upgrading != null);
  if (busy.length === list.length) return { title: `Upgrading to ${to.name}`, key: keyOf('upgrade'), text: `${Math.round(busy[0].upgrading * 100)}% done. ${say('Tap', 'Press')} to cancel.` };
  return {
    title: `Upgrade to ${to.name}`, key: keyOf('upgrade'), text: to.desc,
    cost: { ...to.cost, time: u.def.build ? span(to.cost.time / u.def.build.power) : null },
    rows: [['Health', `${num(u.def.hp)} to ${num(to.hp)}`], to.econ.alloy > 0 && ['Alloy', `+${u.def.econ.alloy} to +${to.econ.alloy}/s`]],
    foot: list.length > 1 ? `Applies to all ${list.length} selected${to.factory && to.icon.chevron ? ', each at this price' : ''}.` : null
  };
}
