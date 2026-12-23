// The top edge: two resource gauges, the mission clock with speed control, and the list of objectives.
import { h, button, plate, setText, setClass, setFill, setHidden, setAttr, num, plain, signed, clock } from './hud-dom.js';
import { ICON } from './hud-icons.js';

// ------------------------------------------------------------------ resources
const RES = [
  { id: 'alloy', name: 'Alloy', cap: 'capAlloy', income: 'inAlloy', use: 'useAlloy', want: 'wantAlloy', eff: 'effAlloy', help: 'Pulled from seams and picked out of wrecks. Everything is built from it.', cure: 'Take another seam, reclaim wrecks, or pause a line.' },
  { id: 'power', name: 'Power', cap: 'capPower', income: 'inPower', use: 'usePower', want: 'wantPower', eff: 'effPower', help: 'Made by plants. Building, drills, radar and shields all draw on it.', cure: 'Build more plants, or pause something that draws power.' },
];

export class Gauges {
  constructor(hud, host) {
    this.hud = hud; this.fullSince = 0;
    this.list = RES.map(res => {
      const store = h('span', { class: 'g-store' }, h('b'), h('i')), fill = h('div', { class: 'g-fill' });
      const net = h('div', { class: 'g-net' }), inc = h('span', { class: 'g-in' }), out = h('span', { class: 'g-out' });
      const [outer] = plate(`gauge ${res.id}`,
        h('div', { class: 'g-head' }, h('span', { class: 'ico', svg: ICON[res.id] }), h('span', { class: 'g-name' }, res.name), store),
        h('div', { class: 'g-bar' }, fill),
        h('div', { class: 'g-flow' }, net, h('div', { class: 'g-io' }, inc, out)));
      outer.tabIndex = -1;
      host.append(outer);
      hud.tips.add(outer, () => this.describe(res));
      outer.addEventListener('click', () => { if (hud.phone) hud.tips.tap(outer); });
      return { res, outer, have: store.firstChild, cap: store.lastChild, fill, net, inc, out };
    });
  }
  player() { return this.hud.game.sim.players[this.hud.game.me]; }
  short(p, res) { return p[res.eff] < 0.985; }
  describe(res) {
    const p = this.player(), short = this.short(p, res), net = p[res.income] - p[res.use];
    const left = net < -0.05 ? p[res.id] / -net : 0, free = !!p.cheats?.[res.id];
    return {
      title: res.name, text: res.help,
      warn: short ? `Wanting ${plain(p[res.want])}, earning ${plain(p[res.income])}. Work that needs ${res.name.toLowerCase()} runs at ${Math.round(p[res.eff] * 100)}%. ${res.cure}` : null,
      rows: [
        ['Stored', `${num(p[res.id])} of ${num(p[res.cap])}`], ['Earning', `${plain(p[res.income])} a second`], ['Spending', `${plain(p[res.use])} a second`],
        free && ['Cheat', 'never runs out', 'soft'],
        !free && !short && left > 0 && left < 600 && ['Empty in', clock(left), 'soft'],
        !free && !short && p[res.id] >= p[res.cap] * 0.985 && net > 0 && ['Store is full', 'the rest is lost', 'soft'],
      ],
    };
  }
  tick() {
    const p = this.player(); if (!p) return;
    for (const g of this.list) {
      const { res } = g, net = p[res.income] - p[res.use], short = this.short(p, res), free = !!p.cheats?.[res.id], lost = !free && !short && net > 0.05 && p[res.id] >= p[res.cap] * 0.985;
      setText(g.have, num(p[res.id])); setText(g.cap, ' / ' + num(p[res.cap]));
      setFill(g.fill, p[res.id] / Math.max(1, p[res.cap]));
      setText(g.net, lost || (free && this.hud.phone) ? 'Full' : free ? 'Infinite' : this.hud.phone ? brief(net) : signed(net)); setText(g.inc, '+' + plain(p[res.income])); setText(g.out, '-' + plain(p[res.use]));
      setClass(g.net, 'neg', !free && net < -0.05); setClass(g.outer, 'short', short);
      setClass(g.outer, 'full', lost);
      if (res.id !== 'alloy') continue;
      const { time } = this.hud.game.sim; if (!lost) this.fullSince = time;
      if (time - this.fullSince > 20) this.hud.onSpill();
    }
  }
}

/** A phone has room for the figure only: +3, -0.5, +34. */
const brief = n => { const s = Math.abs(n) < 9.95 ? plain(Math.abs(n)) : num(Math.abs(n)); return s === '0' ? s : (n < 0 ? '-' : '+') + s; };

// ------------------------------------------------------------------ clock and speed
const SPEEDS = [0.5, 1, 2, 3, 4];

export class ClockBar {
  constructor(hud, host) {
    this.hud = hud; const { game } = hud;
    this.time = h('time', { class: 'k-time' }, '0:00');
    this.pause = button({ cls: 'k-btn k-pause', svg: ICON.pause, label: 'Pause', onClick: () => { game.setPaused(!game.paused); hud.click(); } });
    this.steps = SPEEDS.map(n => {
      const b = button({ cls: 'k-btn k-step', text: n === 0.5 ? '1/2x' : `${n}x`, label: `Speed ${n}`, onClick: () => { game.setSpeed(n); game.setPaused(false); hud.click(); } });
      hud.tips.add(b, () => ({ title: n === 1 ? 'Normal speed' : `${n === 0.5 ? 'Half' : n + ' times'} speed`, key: '+ and -' }));
      return b;
    });
    // small screens: one button that walks through the speeds
    this.cycle = button({
      cls: 'k-btn k-cycle', text: '1x', label: 'Speed',
      onClick: () => { const i = SPEEDS.indexOf(game.speed); game.setSpeed(SPEEDS[(i + 1) % SPEEDS.length]); game.setPaused(false); hud.click(); }
    });
    this.menu = button({ cls: 'k-btn k-menu', svg: ICON.menu, label: 'Menu', onClick: () => { hud.click(); game.openMenu(); } });
    hud.tips.add(this.pause, () => ({ title: game.paused ? 'Resume' : 'Pause', text: 'You can still look around and give orders while the clock is stopped.' }));
    hud.tips.add(this.cycle, () => ({ title: 'Game speed', key: '+ and -' }));
    hud.tips.add(this.menu, () => ({ title: 'Menu', key: 'Esc', text: `Settings, restart, or leave the ${hud.skirmish ? 'battle' : 'mission'}.` }));
    host.append(plate('clockbar', this.time, h('div', { class: 'k-speeds' }, this.pause, this.steps), this.cycle, this.menu)[0]);
    this.root = host.lastChild;
  }
  tick() {
    const { game } = this.hud;
    setText(this.time, clock(game.sim.time)); setClass(this.root, 'stopped', game.paused);
    if (this.wasPaused !== game.paused) {
      this.wasPaused = game.paused;
      this.pause.querySelector('.ico').innerHTML = game.paused ? ICON.play : ICON.pause;
      this.pause.setAttribute('aria-label', game.paused ? 'Resume' : 'Pause');
    }
    setClass(this.pause, 'on', game.paused);
    this.steps.forEach((b, i) => { setClass(b, 'on', !game.paused && game.speed === SPEEDS[i]); });
    setText(this.cycle.querySelector('.txt'), game.speed === 0.5 ? '1/2x' : `${game.speed}x`);
  }
}

// ------------------------------------------------------------------ objectives
const MARK = { active: ICON.open, done: ICON.check, failed: ICON.cross };

export class Objectives {
  constructor(hud, host) {
    this.hud = hud; this.rows = new Map(); this.open = true; this.sign = '';
    this.count = h('span', { class: 'o-count' }); this.lead = h('span', { class: 'o-lead' });
    this.toggle = h('button', { class: 'o-head', type: 'button', 'aria-expanded': 'true' }, h('span', { class: 'o-title' }, 'Objectives'), this.lead, this.count, h('span', { class: 'ico', svg: ICON.down }));
    this.toggle.addEventListener('mousedown', e => e.preventDefault());
    this.toggle.addEventListener('click', () => { this.setOpen(!this.open); if (this.open) hud.solo('objectives'); hud.click(); });
    this.list = h('ul', { class: 'o-list' });
    // a phone has no room for the radio log beside the battle, so the way to it is in here
    this.logRow = h('li', { class: 'o-log' }, button({ cls: 'o-radio', text: 'Radio log', label: 'Radio log', onClick: () => { this.setOpen(false); hud.solo('log'); hud.comms.toggleLog(true); } }));
    this.root = plate('objectives', this.toggle, this.list)[0];
    host.append(this.root);
  }
  setOpen(on) { this.open = on; setClass(this.root, 'shut', !on); setClass(this.hud.root, 'obj-open', on && this.hud.phone); setAttr(this.toggle, 'aria-expanded', String(on)); }

  tick() {
    const { game } = this.hud, all = game.sim.mission?.objectives || [], me = this;
    setHidden(this.root, !all.length);
    if (!all.length) return;
    // open ones first, main before optional; then the three most recent results
    const rank = o => (o.state === 'active' ? (o.primary ? 0 : 1) : 2);
    const open = all.filter(o => o.state === 'active').sort((a, b) => rank(a) - rank(b)), shut = all.filter(o => o.state !== 'active').slice(-3).reverse(), show = [...open, ...shut];
    setText(this.count, `${all.filter(o => o.state === 'done').length}/${all.length}`);
    const first = open[0]; setText(this.lead, first ? first.title + (first.need > 1 ? ` ${Math.min(first.have, first.need)}/${first.need}` : '') : this.hud.skirmish && all.some(o => o.state === 'failed') ? 'Battle lost' : 'All done');
    const sign = show.map(o => o.id + o.state + (o.marker ? 1 : 0)).join('|');
    if (sign !== this.sign) {
      this.sign = sign;
      for (const id of this.rows.keys()) if (!show.some(o => o.id === id)) this.rows.delete(id);
      this.list.replaceChildren(...show.map(o => {
        const row = me.makeRow(o); me.rows.set(o.id, row); return row.node;
      }), ...(this.hud.skirmish ? [] : [this.logRow]));                      // nobody is on the radio in a skirmish
    }
    for (const o of show) {
      const row = this.rows.get(o.id); if (!row) continue;
      setText(row.title, o.title); setText(row.detail, o.detail || '');
      const steps = o.state === 'active' && o.need > 1;
      setHidden(row.meter, !steps); setText(row.steps, steps ? `${Math.min(Math.floor(o.have), o.need)}/${o.need}` : '');
      if (steps) setFill(row.fill, o.have / o.need);
    }
  }
  makeRow(o) {
    const { hud } = this, title = h('b'), detail = h('span', { class: 'o-detail' }), steps = h('span', { class: 'o-steps' }), fill = h('div', { class: 'o-fill' }), meter = h('div', { class: 'o-meter' }, fill);
    const node = h('li', { class: `o-row ${o.state} ${o.primary ? '' : 'extra'}` }, h('span', { class: 'ico o-mark', svg: MARK[o.state] || MARK.active }),
      h('div', { class: 'o-text' }, h('div', { class: 'o-line' }, title, !o.primary && h('em', null, 'Optional'), steps), o.state === 'active' && detail, meter));
    if (o.marker && o.state === 'active') {
      const id = o.id, look = button({ cls: 'o-look', svg: ICON.look, label: `Show ${o.title} on the map`, onClick: () => {
        const at = hud.game.sim.mission?.objectives.find(q => q.id === id)?.marker; if (!at) return;
        hud.game.input.lookAt(at.x, at.z, { dist: Math.min(hud.game.rig.dist, 170), ms: 420 }); hud.minimap.ping(at.x, at.z, 'objective'); hud.click(); if (hud.phone) this.setOpen(false);
      } });
      hud.tips.add(look, () => ({ title: 'Show me', text: 'Moves the view to the place and marks it on the map.' }));
      node.append(look);
    }
    return { node, title, detail, steps, fill, meter };
  }
}
