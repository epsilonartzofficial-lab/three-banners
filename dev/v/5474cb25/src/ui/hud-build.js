// Bottom centre: what the selection can make. Builders get structures in tabs, factories get units and a live queue.
import { DEFS, buildList, dps } from '../data/units.js';
import { FACTIONS } from '../data/factions.js';
import { RULES } from '../data/rules.js';
import { h, button, plate, setText, setClass, setFill, setHidden, setAttr, num, plain, span } from './hud-dom.js';
import { ICON } from './hud-icons.js';
import { isFactory, canBuild, ids, roleLine } from './hud-commands.js';
import { costBit } from './hud-tip.js';
import { statsOf } from './hud-card.js';
import { upgradeTip } from './hud-orders.js';
import { keyOf } from './keys.js';
import { isTouch, say } from './device.js';
import { planOf, turnOf, same } from './plan.js';
import { on } from '../features.js';

// Letters in the same places as the tiles: two rows of six.
const PLACES = ['Q', 'W', 'E', 'R', 'T', 'Y', 'A', 'S', 'D', 'F', 'G', 'H'];
/** The build key turns the page here. If the player gave it one of these letters, that tile takes B instead. */
const letters = () => PLACES.map(l => (l === keyOf('build') ? 'B' : l));
const CHIP = 38, CHIP_PHONE = 46, FIRST = 14, REST = 34;      // a chip with its gap at its narrowest, what the first one is wider by, and the count at the end
const TABS = [{ id: 't1', name: 'Tier 1' }, { id: 't2', name: 'Tier 2' }, { id: 'special', name: 'Special' },
  ...Object.entries(FACTIONS).map(([id, f]) => ({ id, name: f.short }))];      // what builders taken from another people know, beside our own

export class BuildPanel {
  constructor(hud, host) {
    this.hud = hud; this.kind = null; this.tab = 't1'; this.armed = false; this.items = []; this.tiles = []; this.sign = ''; this.chips = [];
    this.tabs = TABS.map(t => {
      const node = button({ cls: 'tab', text: t.name, label: t.name, onClick: () => { this.setTab(t.id); hud.click(); } });
      node.setAttribute('role', 'tab'); return { ...t, node };
    });
    // the letters on the tiles only work after B, so they are only drawn then
    const lead = () => hud.tips.add(button({ cls: 'b-key', act: 'build', label: 'Pick with the keyboard', onClick: () => hud.toggleBuild() }), () => ({ title: 'Pick with the keyboard', key: keyOf('build'), text: `Press ${keyOf('build')}, then the letter that appears on the tile.` }));
    this.crew = h('span', { class: 'b-crew' });
    // the plan stands where a factory has its queue. The tabs leave that room empty, so nothing moves when it comes or goes
    this.planChips = []; this.sites = []; this.over = null; this.rest = h('span', { class: 'b-rest', hidden: true });
    this.plan = h('div', { class: 'b-queue b-plan', role: 'group', 'aria-label': 'Building plan', hidden: true }, this.rest);
    hud.tips.add(this.rest, () => ({ title: 'Later in the plan', rows: this.later() }));
    this.tabRow = h('div', { class: 'b-tabs', role: 'tablist' }, lead(), this.tabs.map(t => t.node), this.plan, this.crew);

    this.queue = h('div', { class: 'b-queue', role: 'group', 'aria-label': 'Production queue' });
    this.empty = h('span', { class: 'b-empty' }, 'Queue is empty');
    this.repeat = button({ cls: 'b-act', svg: ICON.repeat, text: 'Repeat', act: 'repeat', label: 'Repeat queue', onClick: () => { hud.game.input?.toggleRepeat(); hud.click(); } });
    this.upgrade = button({ cls: 'b-act b-up', svg: ICON.upgrade, text: 'Upgrade', act: 'upgrade', label: 'Upgrade factory', onClick: () => { hud.game.input?.toggleUpgrade(); hud.click(); } });
    this.upgrade.append(this.upFill = h('span', { class: 'ob-fill' }));
    hud.tips.add(this.repeat, () => ({ title: 'Repeat queue', key: keyOf('repeat'), text: 'Finished units go back to the end of the line, so the queue never runs out.' }));
    hud.tips.add(this.upgrade, () => upgradeTip(this.makers));
    this.queueRow = h('div', { class: 'b-line' }, lead(), this.queue, h('div', { class: 'b-acts' }, this.repeat, this.upgrade));

    this.grid = h('div', { class: 'b-grid' });
    this.root = plate('build', this.tabRow, this.queueRow, this.grid)[0];
    this.root.setAttribute('data-tip-anchor', '');
    host.append(this.root);
  }

  // ---------------------------------------------------------------- what can be made
  sync() {
    const { own, game } = this.hud, builders = own.filter(canBuild), factories = own.filter(isFactory), was = this.kind;
    this.kind = builders.length ? 'builder' : factories.length ? 'factory' : null;
    this.makers = this.kind === 'builder' ? builders : factories;
    this.power = this.makers.reduce((s, u) => s + (u.def.build?.power || 0), 0);
    // makers of several peoples: ours come first, else those of the first one
    const mine = game.sim.players[game.me].faction; this.home = this.makers.some(u => u.def.faction === mine) ? mine : this.makers[0]?.def.faction;
    this.mixed = this.makers.some(u => u.def.faction !== this.home);
    setHidden(this.root, !this.kind);
    if (!this.kind || was !== this.kind) this.arm(false);
    if (!this.kind) { this.sign = ''; return; }
    setHidden(this.tabRow, this.kind !== 'builder'); setHidden(this.queueRow, this.kind !== 'factory');
    this.unlocked = game.sim.players[game.me].unlocked;
    this.list = this.kind === 'builder' ? this.structures() : this.units();
    if (this.kind === 'builder') {
      for (const t of this.tabs) setHidden(t.node, !this.list.some(i => i.tab === t.id));
      if (!this.list.some(i => i.tab === this.tab)) this.tab = this.list[0].tab;
      setText(this.crew, this.makers.length > 1 ? `${this.makers.length} builders, power ${this.power}` : `Build power ${this.power}`);
    }
    this.fill(); this.tick();
  }

  /** Builders: what this crew can raise and nothing else. What takes another builder shows on that builder. */
  structures() {
    const can = new Set(this.makers.flatMap(u => buildList(u.def, this.unlocked)));
    return this.ours([...can]).map(id => ({ id, def: DEFS[id], tab: this.foreign(DEFS[id]) ? DEFS[id].faction : DEFS[id].experimental ? 'special' : DEFS[id].tier > 1 ? 't2' : 't1', why: '' }));
  }
  foreign(d) { return this.mixed && d.faction !== this.home && !d.experimental; }
  /** One people after the other, ours first, so that no two things of the same use stand mixed up. */
  ours(list) { return this.mixed ? [...list.filter(id => !this.foreign(DEFS[id])), ...list.filter(id => this.foreign(DEFS[id])).sort((a, b) => (DEFS[a].faction < DEFS[b].faction ? -1 : DEFS[a].faction > DEFS[b].faction ? 1 : 0))] : list; }
  /** Factories: units of this tier, then greyed out what this same factory makes once it is upgraded. */
  units() {
    const can = new Set(this.makers.flatMap(u => buildList(u.def, this.unlocked))), better = this.makers.map(u => DEFS[u.def.upgradeTo]).filter(Boolean);
    const all = this.ours([...new Set([...can, ...(this.mixed ? [] : better.flatMap(d => buildList(d)))])]);      // of two peoples there is enough without the plans for later
    return all.map(id => ({ id, def: DEFS[id], tab: 'all', why: can.has(id) ? '' : `Needs a ${better[0].name}. Upgrade this factory${say('', ` (${keyOf('upgrade')})`)}.` }));
  }

  setTab(id) { if (!this.list?.some(i => i.tab === id)) return; this.tab = id; this.fill(); this.tick(); }

  fill() {
    this.items = this.kind === 'builder' ? this.list.filter(i => i.tab === this.tab) : this.list;
    for (const t of this.tabs) { setClass(t.node, 'on', t.id === this.tab); setAttr(t.node, 'aria-selected', String(t.id === this.tab)); }
    const all = letters(), sign = keyOf('build') + this.kind + (this.mixed ? this.home : '') + this.items.map(i => i.id + (i.why ? '-' : '+')).join();
    if (sign === this.sign) return;
    this.sign = sign; this.grid.scrollTop = this.grid.scrollLeft = 0;
    this.tiles = this.items.map((item, n) => this.makeTile(item, all[n]));
    this.grid.replaceChildren(...this.tiles.map(t => t.node));
  }

  makeTile(item, letter) {
    const { hud } = this, d = item.def, badge = h('span', { class: 't-count', hidden: true });
    const node = button({ cls: 'tile', label: d.name, onClick: e => this.choose(item, e.shiftKey ? 5 : 1), onAlt: e => this.choose(item, e.shiftKey ? -5 : -1) });
    node.append(hud.thumbs.show(d.id), h('span', { class: 't-name' }, d.name), h('span', { class: 't-cost' }, costBit('alloy', d.cost.alloy), costBit('power', d.cost.power)), badge);
    if (letter) node.append(h('kbd', null, letter));
    if (this.mixed && this.kind === 'factory') { setClass(node, 'of', true); node.style.setProperty('--of', FACTIONS[d.faction].color); }      // a stripe says whose work it is
    setAttr(node, 'aria-disabled', item.why ? 'true' : 'false'); setClass(node, 'off', !!item.why);
    // a disabled tile still answers: it says why
    if (item.why) node.addEventListener('click', () => this.refuse(item));
    hud.tips.add(node, () => this.describe(item, letter));
    return { item, node, badge };
  }

  refuse(item) { const { step } = this.hud; this.hud.notify(step.soon(this.makers) || item.why, 'warn'); step.point(this.upgrade, this.makers); }

  describe({ def: d, why }, letter) {
    const crew = this.mixed ? this.makers.filter(u => buildList(u.def, this.unlocked).includes(d.id)) : this.makers, power = this.mixed ? crew.reduce((s, u) => s + (u.def.build?.power || 0), 0) : this.power;
    const time = d.cost.time / Math.max(1, power * RULES.build), count = crew.length, per = v => plain(v / time);
    return {
      title: d.name, key: letter && !why ? `${keyOf('build')}, then ${letter}` : null, text: `${this.mixed ? `${FACTIONS[d.faction].short}, ${roleLine(d).toLowerCase()}` : roleLine(d)}. ${d.desc}`,
      cost: { alloy: d.cost.alloy, power: d.cost.power, time: span(time) },
      rows: [
        ['Health', num(d.hp)], ...statsOf(d).filter(([k]) => k !== 'Sight').slice(0, 4), d.shield && ['Shield', num(d.shield.hp)],
        ['Draws while building', `${per(d.cost.alloy)} alloy, ${per(d.cost.power)} power a second`, 'wide']],
      warn: (why && this.hud.step.soon(this.makers)) || why || null,
      foot: why ? null
        : this.kind === 'factory' ? say('Tap adds one. Tap it in the queue to take one away.', 'Click adds one, Shift-click five. Right-click takes one away.')
          : count > 1 ? `Time is for all ${count} builders together.${say('', ' Drag to place a row.')}`
            : d.onSeam ? `Goes on an alloy seam.${say('', ' Drag across several to queue them.')}` : say('Tap the ground where it should stand.', 'Drag to place a row. Hold Shift to keep placing.'),
    };
  }

  choose(item, count) {
    const { hud } = this, { game } = hud;
    if (item.why) return;
    if (this.kind === 'factory') {
      const ok = game.issue({ type: 'produce', units: ids(this.makers), def: item.id, count });
      game.audio?.ui?.(ok ? 'queue' : 'deny'); hud.step.used(item.id); this.tick(); return;
    }
    if (count < 0) return;
    hud.step.used(item.id);
    const m = game.ui.mode, same = m?.kind === 'build' && m.def === item.id;
    game.input?.setMode(same ? null : { kind: 'build', def: item.id, rot: game.input.rot });
    if (on('turnBuilding') && count === 1) this.arm(false);                 // a click ends the letters as a key does: one of them turns what was picked
    hud.setSheet(''); hud.click(); this.tick();
  }

  // ---------------------------------------------------------------- keyboard: B, then a letter
  arm(on) { this.armed = !!on && !!this.kind; setClass(this.root, 'armed', this.armed); }
  press(letter, shift) {
    if (!this.armed || !this.kind) return false;
    if (letter === keyOf('build')) { if (this.kind === 'builder') this.nextTab(); else this.arm(false); return true; }
    const n = letters().indexOf(letter), item = this.items[n];
    if (!item) return false;
    if (item.why) { this.refuse(item); return true; }
    this.choose(item, shift ? 5 : 1);
    if (this.kind === 'builder' && !shift) this.arm(false);
    return true;
  }
  nextTab() {
    const open = this.tabs.filter(t => !t.node.hidden), i = open.findIndex(t => t.id === this.tab);
    if (i + 1 < open.length) this.setTab(open[i + 1].id); else { this.setTab(open[0].id); this.arm(false); }
  }

  // ---------------------------------------------------------------- live state
  tick() {
    this.hud.step.tick(this);
    if (!this.kind) return;
    const m = this.hud.game.ui.mode;
    if (this.kind === 'builder') { for (const t of this.tiles) setClass(t.node, 'on', m?.kind === 'build' && m.def === t.item.id && !m.moving); this.drawPlan(); return; }
    const total = new Map(); let lead = null;
    for (const u of this.makers) {
      for (const q of u.queue) total.set(q.def, (total.get(q.def) || 0) + q.count);
      if (u.producing && (!lead || u.producing.progress > lead.producing.progress)) lead = u;
    }
    // the unit on the line is part of the count even if the simulation has already taken it out of the queue
    if (lead && !total.has(lead.producing.def)) total.set(lead.producing.def, 1);
    for (const t of this.tiles) { const n = total.get(t.item.id) || 0; setHidden(t.badge, !n); if (n) setText(t.badge, n); }
    // one factory shows its line in order, several show what they have between them
    this.drawQueue(this.makers.length === 1 && this.makers[0].queue.length ? this.makers[0].queue.map(q => [q.def, q.count]) : [...total], lead);
    setClass(this.repeat, 'on', this.makers.length > 0 && this.makers.every(u => u.repeat));
    const can = this.makers.filter(u => u.def.upgradeTo), busy = can.filter(u => u.upgrading != null);
    setHidden(this.upgrade, !can.length); setClass(this.upgrade, 'on', busy.length > 0);
    setFill(this.upFill, busy.length ? busy[0].upgrading : 0);
    setText(this.upgrade.querySelector('.txt'), busy.length ? `${Math.round(busy[0].upgrading * 100)}%` : 'Upgrade');
    this.hud.step.price(this.upgrade, can, busy);
  }

  drawQueue(entries, lead) {
    const first = lead?.producing.def;
    if (first && this.makers.length > 1) entries.sort((a, b) => (b[0] === first) - (a[0] === first));
    while (this.chips.length < entries.length) this.chips.push(this.makeChip());
    this.chips.forEach((c, i) => {
      const e = entries[i]; setHidden(c.node, !e); if (!e) { c.def = null; return; }
      c.def = e[0]; this.hud.thumbs.show(e[0], c.pic); setText(c.count, e[1]);
      const now = i === 0 && e[0] === first; setClass(c.node, 'now', now); setFill(c.fill, now ? lead.producing.progress : 0);
      setAttr(c.node, 'aria-label', `${DEFS[e[0]]?.name}, ${e[1]} in the queue`);
    });
    if (this.chips.length && !this.chips[0].node.parentNode) this.queue.replaceChildren(this.empty, ...this.chips.map(c => c.node));
    for (const c of this.chips) if (!c.node.parentNode) this.queue.append(c.node);
    if (!this.empty.parentNode) this.queue.prepend(this.empty);
    setHidden(this.empty, entries.length > 0);
  }
  /** What the builders still have to raise, one chip a site, in the order of the work. What does not fit is counted at the end. */
  drawPlan() {
    const { hud } = this, { game } = hud, sites = this.sites = game.input?.plan.on ? planOf(game.sim, this.makers) : [], n = sites.length; setHidden(this.plan, !n);
    const step = hud.phone ? CHIP_PHONE : CHIP, fit = n ? (this.plan.clientWidth + 4 - FIRST) / step : 0, shown = n <= fit ? n : Math.max(1, Math.floor(fit - REST / step));
    while (this.planChips.length < shown) { const c = this.makeSite(); this.planChips.push(c); this.rest.before(c.node); }
    this.planChips.forEach((c, i) => {
      const s = c.site = i < shown ? sites[i] : null; setHidden(c.node, !s); if (!s) return;
      hud.thumbs.show(s.def, c.pic); setClass(c.node, 'now', i === 0); setFill(c.fill, s.frame ? s.frame.built : 0); setClass(c.node, 'hot', same(s, game.ui.site.lit));
      setAttr(c.node, 'aria-label', `${DEFS[s.def].name}, ${turnOf(sites, i)}`);
    });
    setHidden(this.rest, shown >= n); setText(this.rest, `+${n - shown}`);
  }
  /** The site whose chip is under the mouse. */
  get pointed() { return (this.kind === 'builder' && this.over?.site) || null; }
  later() {
    const count = new Map(); for (const s of this.sites.slice(this.planChips.filter(c => c.site).length)) count.set(s.def, (count.get(s.def) || 0) + 1);
    return [...count].map(([id, c]) => [DEFS[id].name, String(c)]);
  }
  makeSite() {
    const { hud } = this, chip = { site: null, pic: hud.thumbs.show(''), fill: h('span', { class: 'q-fill' }) }, edit = () => hud.game.input.plan;
    const drop = () => { if (chip.site && !isTouch()) { edit().remove(chip.site); this.drawPlan(); } };
    // under a finger nothing goes by a stray tap: it shows the site, and the two buttons are there
    chip.node = button({ cls: 'chip', label: 'Planned building', onClick: () => { if (isTouch()) { if (chip.site) edit().choose(chip.site, true); } else drop(); }, onAlt: drop });
    chip.node.append(chip.pic, chip.fill);
    chip.node.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') this.over = chip; });
    chip.node.addEventListener('pointerleave', () => { if (this.over === chip) this.over = null; });
    hud.tips.add(chip.node, () => {
      const i = this.sites.indexOf(chip.site);
      return i >= 0 && { title: DEFS[chip.site.def].name, text: `${turnOf(this.sites, i)}.`, foot: say('Tap shows it, with Move and Remove.', 'Click takes it out of the plan. Drag it on the ground to move it.') };
    });
    return chip;
  }
  makeChip() {
    const { hud } = this, chip = { def: null, pic: hud.thumbs.show(''), count: h('b'), fill: h('span', { class: 'q-fill' }) };
    const drop = e => {
      if (!chip.def) return;
      const n = e.shiftKey ? 99 : 1, ok = hud.game.issue({ type: 'produce', units: ids(this.makers), def: chip.def, count: -n });
      hud.game.audio?.ui?.(ok ? 'queue' : 'deny'); this.tick();
    };
    chip.node = button({ cls: 'chip', label: 'Queued unit', onClick: drop, onAlt: drop });
    chip.node.append(chip.pic, chip.count, chip.fill);
    hud.tips.add(chip.node, () => {
      const lead = this.makers.find(u => u.producing?.def === chip.def), d = DEFS[chip.def];
      return d && {
        title: d.name, foot: say('Tap takes one away.', 'Click takes one away, Shift-click all of them.'),
        text: lead ? `On the line, ${Math.round(lead.producing.progress * 100)}% done${lead.eff < 0.985 ? `, at ${Math.round(lead.eff * 100)}% speed` : ''}.` : 'Waiting its turn.'
      };
    });
    return chip;
  }
}
