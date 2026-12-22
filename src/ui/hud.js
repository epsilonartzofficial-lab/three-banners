// The instrument panel. This file lays the panels out, decides when each one refreshes, and turns simulation events into
// alerts, notices, pings and radio traffic. The panels themselves live in hud-*.js, the map in minimap.js.
//
// Hud makes and feeds the radio (Comms) and the relations strip (RelationsPanel). main.js must not make its own.
// Public: .update(dt)  .handle(events)  .setVisible(b)  .dispose()
// For Input: .buildKey(letter, shift)  .toggleBuild()  .toggleRelations()  .jumpToAlert()  .escape()  .middle()  .notify(text, kind)
import { DEFS, isStructure } from '../data/units.js';
import { Comms } from './comms.js';
import { RelationsPanel } from './relations.js';
import { Minimap } from './minimap.js';
import { h, button, plate, setText, setClass, setHidden } from './hud-dom.js';
import { ICON } from './hud-icons.js';
import { Tips } from './hud-tip.js';
import { Thumbs } from './hud-thumbs.js';
import { Gauges, ClockBar, Objectives } from './hud-top.js';
import { Card } from './hud-card.js';
import { OrderPanel } from './hud-orders.js';
import { BuildPanel } from './hud-build.js';
import { SidePanel } from './hud-side.js';
import { BossBar, ChoiceDialog, Notices } from './hud-dialogs.js';
import { capabilities, isFactory, isMarshal } from './hud-commands.js';

const FULL = 1180, PHONE = 600, LOW = 480;      // layout breakpoints in CSS pixels

const MODE_TEXT = {
  move: ['Move', 'Click where to go'], attackMove: ['Attack-move', 'Click the ground, or a target'], patrol: ['Patrol', 'Click the far end of the route'],
  guard: ['Guard', 'Click what to protect or help'], repair: ['Repair', 'Click something damaged or unfinished'], reclaim: ['Reclaim', 'Click a wreck, or drag a circle'],
  rally: ['Rally point', 'Click where new units should gather'], breach: ['Breach shot', 'Click a target within range'],
};

export class Hud {
  constructor(root, game) {
    this.host = root; this.game = game;
    this.time = 0; this.beat = 0; this.wait = 0; this.sign = NaN; this.own = []; this.caps = capabilities([]);
    this.lastAlert = null; this.hinted = new Set(); this.everSelected = false;
    this.root = h('div', { class: 'hud-root' });
    this.tips = new Tips(this.root); this.thumbs = new Thumbs();
    this.layout();
    root.append(this.root);

    this.onResize = () => this.fit();
    addEventListener('resize', this.onResize);
    this.onTouch = e => { if (e.pointerType === 'touch') this.setTouch(true); };
    addEventListener('pointerdown', this.onTouch, true);
    this.onMenu = e => e.preventDefault();
    root.addEventListener('contextmenu', this.onMenu);
    this.setTouch(matchMedia('(pointer: coarse)').matches);
    this.fit();

    const mine = game.sim.players[game.me].faction;
    this.thumbs.want(Object.keys(DEFS).filter(id => DEFS[id].faction === mine));
    this.syncSelection();
    for (const part of [this.gauges, this.clock, this.objectives, this.boss, this.choice]) part.tick();
    this.side.tick(0);
  }

  layout() {
    const div = cls => h('div', { class: cls });
    this.left = div('h-left'); this.mid = div('h-mid'); this.right = div('h-right');
    this.dock = div('dock'); this.center = div('h-center');
    const map = h('div', { class: 'mm-frame' }), relations = div('rel-slot'); this.commsSlot = div('comms-slot');
    const mapPlate = plate('minimap', map)[0]; this.mapHolder = h('div', { class: 'mm-holder' }, mapPlate);
    this.left.append(this.mapHolder, this.commsSlot);

    const gauges = div('gauges'); this.mid.append(gauges);
    this.gauges = new Gauges(this, gauges); this.boss = new BossBar(this, this.mid); this.notices = new Notices(this, this.center);
    this.clock = new ClockBar(this, this.right); this.right.append(relations); this.objectives = new Objectives(this, this.right);
    this.minimap = new Minimap(map, this.game, { tips: this.tips, onResize: big => setClass(this.root, 'map-big', big) });

    this.modeName = h('b'); this.modeText = h('span');
    this.modeBar = h('div', { class: 'modebar', hidden: true }, this.modeName, this.modeText, button({
      cls: 'mode-x', svg: ICON.cross, label: 'Cancel', onClick: () => { this.game.input?.setMode(null); this.build.arm(false); this.click(); }
    }));
    this.panels = div('dock-row');
    this.card = new Card(this, this.panels); this.orders = new OrderPanel(this, this.panels); this.build = new BuildPanel(this, this.panels);
    this.sheetTabs = ['orders', 'build'].map(id => button({ cls: 'sheet-tab', text: id === 'orders' ? 'Orders' : 'Build', label: id, onClick: () => { this.setSheet(id); this.click(); } }));
    this.sheetBar = h('div', { class: 'sheet-bar' }, this.sheetTabs, button({
      cls: 'sheet-x', svg: ICON.cross, label: 'Clear selection', onClick: () => { this.game.select([]); this.click(); }
    }));
    this.hint = h('div', { class: 'first-hint', hidden: true });
    this.dock.append(this.modeBar, this.hint, this.sheetBar, this.panels);
    this.bottom = div('h-bottom'); this.bottom.append(this.dock);
    this.side = new SidePanel(this, this.bottom);
    this.choice = new ChoiceDialog(this, this.root);
    this.skip = button({ cls: 'skip', text: 'Skip', key: 'Space', label: 'Skip this scene', onClick: () => this.game.input?.skipFilm() }); this.skip.hidden = true;

    this.root.prepend(div('h-top'));
    this.root.firstChild.append(this.left, this.mid, this.right, this.notices.toasts);
    this.root.append(this.center, this.bottom, this.skip);
    this.relations = new RelationsPanel(relations, this.game);
    this.comms = new Comms(this.commsSlot, this.game.audio);
    this.setSheet('orders');
  }

  // ---------------------------------------------------------------- shape
  fit() {
    const w = innerWidth, hgt = innerHeight, size = w < PHONE || hgt < LOW ? 'phone' : w < FULL ? 'compact' : 'full';
    this.root.dataset.short = hgt < 780 ? 'yes' : 'no'; this.root.dataset.lying = size === 'phone' && w > hgt * 1.3 && w >= 560 ? 'yes' : 'no';      // a phone on its side
    if (size === this.size) return;
    this.size = size; this.root.dataset.size = size;
    this.comms.setCompact?.(size !== 'full');
    this.objectives.setOpen(size !== 'phone');
  }
  setTouch(on) { if (this.touch !== on) { this.touch = on; this.root.dataset.touch = on ? 'yes' : 'no'; } }
  setSheet(id) { this.sheet = id; this.dock.dataset.sheet = id; this.sheetTabs.forEach((b, i) => setClass(b, 'on', (i ? 'build' : 'orders') === id)); }
  setVisible(b) { this.root.hidden = !b; }

  // ---------------------------------------------------------------- each frame
  update(dt) {
    dt = dt > 0 ? Math.min(dt, 0.25) : 0;             // the first frame after loading can run backwards
    this.time += dt;
    const { game } = this, film = !!game.rig?.playing;
    setClass(this.root, 'film', film); setHidden(this.skip, !film);
    if (this.selectionChanged()) this.syncSelection();
    this.minimap.update(dt); this.tips.update(dt);
    // the rest takes turns, so no single frame pays for all of it
    this.wait -= dt; if (this.wait > 0 && dt > 0) return;
    this.wait = 0.05; this.beat = (this.beat + 1) % 8;
    if (this.beat % 2 === 0) { this.card.tick(); this.orders.tick(); this.build.tick(); this.tickMode(); this.choice.tick(); this.notices.tick(this.time); }
    if (this.beat % 4 === 1) { this.gauges.tick(); this.clock.tick(); this.boss.tick(); }
    if (this.beat === 3) this.side.tick(this.time);
    if (this.beat === 7) { this.objectives.tick(); this.relations.update?.(); }
    this.makeRoom();
  }

  /** A number that changes whenever the panels need rebuilding: ids, finished buildings, upgrades, unlocked plans. */
  selectionChanged() {
    const { sim, ui, me } = this.game; let n = ui.selection.size * 7919 + (sim.players[me].unlocked?.size || 0) * 104729;
    for (const id of ui.selection) {                      // the dead leave it, and strangers nobody can see any more
      const u = sim.unit(id); if (!u || u.dead || (u.owner !== me && !sim.visibility(me, u))) { ui.selection.delete(id); n = NaN; continue; }
      n = (Math.imul(n | 0, 31) + id * 8 + (u.built >= 1 ? 1 : 0) + u.def.tier * 2) | 0;
    }
    if (n === this.sign) return false;
    this.sign = n; return true;
  }
  syncSelection() {
    const { sim, ui, me } = this.game, all = [];
    for (const id of ui.selection) { const u = sim.unit(id); if (u) all.push(u); }
    this.own = all.filter(u => u.owner === me); this.caps = capabilities(this.own);
    if (this.own.length) this.everSelected = true;
    this.card.sync(all); this.orders.sync(); this.build.sync();
    const both = this.caps.count > 0 && !!this.build.kind;
    setClass(this.dock, 'has-build', both); setClass(this.dock, 'empty', !all.length); setClass(this.dock, 'foreign', all.length > 0 && !this.own.length);
    if (!both) this.setSheet('orders'); else if (!this.caps.mobile) this.setSheet('build');
    this.tickMode();
  }

  tickMode() {
    const { mode, ghosts } = this.game.ui; let name = '', text = '';
    if (mode?.kind === 'build') {
      const d = DEFS[mode.def]; name = d?.name || '';
      text = ghosts.length && !ghosts.some(g => g.ok) ? ghosts[0].reason : d?.onSeam ? 'Click an alloy seam' : 'Click to place, drag for a row';
    }
    else if (mode) [name, text] = MODE_TEXT[mode.order || mode.ability] || ['', ''];
    else if (this.build.armed) { name = 'Build'; text = this.build.items.length && this.build.items.every(i => i.why) ? this.build.items[0].why : this.build.kind === 'builder' ? 'Press a letter to pick, B for the next tab' : 'Press a letter to queue one, with Shift for five'; }
    if (this.touch) text = text.replace('Click', 'Tap').replace(', drag for a row', '').replace('click', 'tap');
    else if (mode && text) text += mode.kind === 'build' || mode.order !== 'rally' ? '. Shift keeps going' : '';
    setClass(this.root, 'aiming', !!mode); setHidden(this.modeBar, !name); if (name) { setText(this.modeName, name); setText(this.modeText, text); }
    const lost = !this.everSelected && this.time > 5 && !this.game.rig?.playing && !this.touch && this.game.sim.unitsOf(this.game.me).some(isMarshal);
    setHidden(this.hint, !lost); if (lost) setText(this.hint, 'Press C to select the Marshal, or click it');
  }

  // ---------------------------------------------------------------- events
  handle(events) {
    if (!events.length) return;
    for (const e of events) { try { this.one(e); } catch (err) { if (!this.hinted.has(e.t)) { this.hinted.add(e.t); console.warn('hud event', e.t, err); } } }
    this.relations.handle?.(events);
  }
  one(e) {
    const { game } = this, { sim, me } = game, mine = e.owner === me;
    switch (e.t) {
      case 'comms': {
        // at high speed the war outruns the radio: what has waited too long is no longer news
        const { queue } = this.comms, now = sim.time;
        for (let i = queue.length - 1; i >= 0; i--) if (now - (queue[i].at ?? now) > 28) queue.splice(i, 1);
        this.comms.push(e.line ? e.line : { speaker: e.speaker, text: e.text }); if (queue.length) queue[queue.length - 1].at ??= now;
        break;
      }
      case 'hit': if (mine) this.onHit(e); break;
      case 'death': if (mine) this.onLoss(e); break;
      case 'built': {
        const u = sim.unit(e.id); if (u?.owner !== me) break;
        if (isStructure(u.def) && (u.def.factory || u.def.tier > 1 || u.def.radar)) this.side.alert(`${u.def.name} finished`, 'good', u);
        else if (u.def.experimental) this.side.alert(`${u.def.name} is ready`, 'good', u);
        break;
      }
      case 'upgraded': { const u = sim.unit(e.id); if (u?.owner === me) this.side.alert(`${u.def.name} is running`, 'good', u); break; }
      case 'producedUnit': {
        const f = sim.unit(e.by);
        if (f?.owner === me && f.def.factory && !f.queue.length && !f.repeat) this.side.alert(`${f.def.name} has nothing to build`, 'info', f);
        break;
      }
      case 'shieldDown': { const u = sim.unit(e.id); if (u?.owner === me) this.side.alert(`${u.def.name}: shield is down`, 'bad', u); break; }
      case 'stall': if (mine && e.on) this.onStall(e.res); break;
      case 'objective': this.onObjective(e); break;
      case 'choice': this.choice.tick(); break;
      case 'cine': this.comms.clear(); break;     // nothing older matters now
      case 'dropImpact': this.minimap.ping(e.x, e.z, 'attack'); this.lastAlert = { x: e.x, z: e.z }; break;
    }
  }
  onHit(e) {
    const u = this.game.sim.unit(e.id), x = e.x ?? u?.x, z = e.z ?? u?.z; this.minimap.ping(x, z, 'attack'); this.lastAlert = { x, z };
    const at = placeName(this.game.sim, x, z);
    const text = u?.def.role === 'marshal' ? 'The Marshal is under fire' : u && isStructure(u.def) ? `${u.def.name} under attack` : at ? `Fighting at ${at}` : 'Units under fire';
    this.side.alert(text, 'bad', { x, z });
  }
  onLoss(e) {
    const def = DEFS[e.defId]; if (!def) return;
    if (isStructure(def) || def.experimental) { this.lastAlert = { x: e.x, z: e.z }; this.minimap.ping(e.x, e.z, 'attack'); }
    this.side.alert(`Lost: ${def.name}`, 'bad', { x: e.x, z: e.z });
  }
  onStall(res) {
    const plant = DEFS[`${this.game.sim.players[this.game.me].faction}_power1`]?.name || 'power plants', power = res === 'power';
    this.side.alert(power ? 'Power is short, work slows' : 'Alloy is short, work slows', 'bad');
    if (this.hinted.has('stall')) return;
    this.hinted.add('stall');
    const cure = power ? `Add a ${plant}` : 'Take another seam';
    this.notices.toast(power ? 'Power is short' : 'Alloy is short',
      `You spend more than you earn, so all work slows by the same share. ${cure}, or pause something with X.`, 'warn', this.time, 11);
  }
  /** Alloy has run over the edge of the store for a while. Before the first factory there is nothing to spend it on. */
  onSpill() {
    if (this.hinted.has('spill') || !this.game.sim.unitsOf(this.game.me).some(isFactory)) return;
    this.hinted.add('spill'); this.comms.push('spill');
  }
  onObjective(e) {
    const o = this.game.sim.mission?.objectives.find(q => q.id === e.id); this.objectives.tick(); if (!o) return;
    const state = e.state || o.state;
    if (state === 'done') this.notices.toast('Objective complete', o.title, 'good', this.time);
    else if (state === 'failed') this.notices.toast('Objective failed', o.title, 'bad', this.time);
    else { this.notices.toast(o.primary ? 'New objective' : 'New optional objective', o.title, 'new', this.time); if (o.marker) this.minimap.ping(o.marker.x, o.marker.z, 'objective'); }
  }

  // ---------------------------------------------------------------- used by Input
  click() { this.game.audio?.ui?.('click'); }
  notify(text, kind) { this.notices.say(text, kind, this.time); }
  buildKey(letter, shift) { return this.build.press(letter, shift); }
  toggleBuild() {
    if (!this.build.kind) { this.notify('Select a builder or a factory first', 'warn'); return; }
    this.build.arm(!this.build.armed); if (this.size === 'phone') this.setSheet('build'); this.tickMode(); this.click();
  }
  /** The open relations panel needs the height of the right column, so the objectives fold to their title meanwhile. */
  makeRoom() {
    const open = !!this.relations.open, { body } = this.relations;
    if (open && this.size !== 'phone') {
      // it ends above the lower panels and scrolls. On small screens the row of side buttons makes way for it
      const low = [this.dock, ...(this.size === 'full' ? [this.side.root] : [])].map(n => n.getBoundingClientRect()).filter(r => r.height);
      const room = Math.min(innerHeight, ...low.map(r => r.top)) - body.getBoundingClientRect().top - this.objectives.root.offsetHeight - 16;
      body.style.maxHeight = `${Math.max(120, Math.round(room))}px`;
    } else body.style.maxHeight = '';
    if (open === this.relOpen) return;
    this.relOpen = open; setClass(this.root, 'rel-open', open);
    if (open && this.root.dataset.size !== 'full' && this.minimap.big) this.minimap.setBig(false);
  }
  /** Height on the screen of the middle of the battlefield that is not covered. */
  middle() {
    if (this.selectionChanged()) this.syncSelection();                 // a jump often comes with a new selection
    const dock = this.dock.getBoundingClientRect();
    return dock.height ? (this.mid.getBoundingClientRect().bottom + dock.top) / 2 : innerHeight / 2;
  }
  toggleRelations(on) { const r = this.relations; if (r.toggle) r.toggle(on); else if (r.setOpen) r.setOpen(on ?? !r.open); this.click(); }
  jumpToAlert() { const a = this.lastAlert; if (a) this.game.input?.lookAt(a.x, a.z); else this.notify('Nothing to report'); }
  /** Close the topmost open thing. False when nothing was open. */
  escape() {
    if (this.build.armed) { this.build.arm(false); this.tickMode(); return true; }
    if (this.minimap.big) { this.minimap.setBig(false); return true; }
    if (this.relations.open) { this.toggleRelations(false); return true; }
    return false;
  }

  dispose() {
    removeEventListener('resize', this.onResize); removeEventListener('pointerdown', this.onTouch, true); this.host.removeEventListener('contextmenu', this.onMenu);
    this.tips.close(); this.minimap.dispose(); this.thumbs.dispose(); this.comms.dispose?.(); this.relations.dispose?.();
    this.root.remove();
  }
}

/** The named place a point lies in, or ''. */
function placeName(sim, x, z) {
  for (const k in sim.map.zones) { const p = sim.map.zones[k]; if (p.name && Math.hypot(p.x - x, p.z - z) < p.r * 1.15) return p.name; }
  return '';
}
