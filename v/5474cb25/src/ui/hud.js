// The instrument panel. This file lays the panels out, decides when each one refreshes, and turns simulation events into
// alerts, notices, pings and radio traffic. The panels themselves live in hud-*.js, the map in minimap.js.
//
// Hud makes and feeds the radio (Comms) and the relations strip (RelationsPanel). main.js must not make its own.
// Public: .update(dt)  .handle(events)  .setVisible(b)  .applySettings(s)  .dispose()
// For Input: .buildKey(letter, shift)  .toggleBuild()  .toggleRelations()  .toggleMap()  .shutMap()  .jumpToAlert()  .escape()  .middle()  .notify(text, kind)
//            .tapAway()  .keepsBuilding  .toggleCheats()  .toggleToolkit()
// On a phone (.phone) one thing is open at a time: .setSheet('' | 'build' | 'more' | 'cheats' | 'toolkit') for the sheet over the bar, .solo(name) for the rest.
import { DEFS, buildList, isStructure } from '../data/units.js';
import { FACTIONS } from '../data/factions.js';
import { SPOTS, RICH } from '../data/spots.js';
import { Comms } from './comms.js';
import { RelationsPanel, noRelations } from './relations.js';
import { Minimap } from './minimap.js';
import { h, button, plate, fillKeys, setText, setClass, setHidden } from './hud-dom.js';
import { ICON } from './hud-icons.js';
import { Tips } from './hud-tip.js';
import { Thumbs } from './hud-thumbs.js';
import { Gauges, ClockBar, Objectives } from './hud-top.js';
import { Card } from './hud-card.js';
import { OrderPanel } from './hud-orders.js';
import { BuildPanel } from './hud-build.js';
import { StepUp } from './hud-step.js';
import { SidePanel } from './hud-side.js';
import { PhoneBar } from './hud-phone.js';
import { BossBar, ChoiceDialog, Notices } from './hud-dialogs.js';
import { CheatPanel } from './hud-cheats.js';
import { cheats } from './cheats.js';
import { Lookout, edgeOf } from './lookout.js';
import { toolkit } from './toolkit.js';
import { capabilities, isFactory, isMarshal, takeIn, frameWord, plainest } from './hud-commands.js';
import { isSkirmish, dressOf, calledIn, placeName, isOut } from '../render/sides.js';
import { isSmall, isTouch, onDevice, say } from './device.js';
import { keyOf } from './keys.js';
import { same, turnOf } from './plan.js';
import { Quits } from './quits.js';
import { on, onSwitch } from '../features.js';
import { uiRoom } from './settings.js';
import { isBlind } from './guns.js';

const FULL = 1180;      // layout breakpoint in CSS pixels, below it is compact. What is a phone: device.js
const SETTLE = 300;     // ms a sheet is open before it takes a tap

// what a mode is called, and what follows "Click" or "Tap"
const MODE_TEXT = {
  move: ['Move', 'where to go'], attackMove: ['Attack-move', 'the ground, or a target'], shell: ['Shell a place', 'where the shells should fall'], patrol: ['Patrol', 'a point of the route'],
  guard: ['Guard', 'what to protect or help'], repair: ['Repair', 'something damaged or unfinished'], reclaim: ['Reclaim', 'a wreck, or drag a circle'],
  capture: ['Take over', 'an enemy building or machine'],
  rally: ['Rally point', 'where new units should gather'], breach: ['Breach shot', 'a target within range'],
};

// what a building is laid round, see ring.js
const RINGS = { power1: 'a factory', power2: 'a factory', storeA: 'a drill', storeP: 'a power plant' };

export class Hud {
  constructor(root, game) {
    this.host = root; this.game = game; this.skirmish = isSkirmish(game.sim); dress(dressOf(game.sim, game.me)); this.settings = game.settings || {}; this.k = 1; this.shown = []; this.who = []; this.sheetAt = -1e9;
    this.time = 0; this.beat = 0; this.wait = 0; this.sign = NaN; this.own = []; this.caps = capabilities([]);
    this.lastAlert = null; this.hinted = new Set(); this.everSelected = false; this.quits = new Quits(game, (x, z) => placeName(game.sim, x, z));
    this.root = h('div', { class: 'hud-root' });
    this.tips = new Tips(this.root, () => ({ k: this.k, box: this.center.getBoundingClientRect() })); this.thumbs = new Thumbs();
    this.layout();
    root.append(this.root);

    this.onResize = () => this.fit();
    addEventListener('resize', this.onResize);
    this.offDevice = onDevice(() => this.words());
    this.offSwitch = onSwitch(() => { this.sign = NaN; });                // an order may have come or gone with it
    this.onMenu = e => e.preventDefault();
    root.addEventListener('contextmenu', this.onMenu);
    this.words(); this.fit();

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
    this.minimap = new Minimap(map, this.game, { tips: this.tips, onToggle: on => this.toggleMap(on), onResize: big => {
      setClass(this.root, 'map-big', big); this.under = [this.game.ui.mode, this.build.armed];
      if (big) { this.solo('map'); if (this.size !== 'full') this.relations.setOpen(false); }
    } });
    this.mapHolder.append(this.minimap.opener, this.minimap.shut);

    this.modeName = h('b'); this.modeText = h('span');
    this.modeBar = h('div', { class: 'modebar', hidden: true }, this.modeName, this.modeText, button({
      cls: 'mode-x', svg: ICON.cross, label: 'Cancel', text: 'Cancel', onClick: () => { this.game.input?.setMode(null); this.build.arm(false); this.tickMode(); this.click(); }
    }));
    this.modeEnd = this.modeBar.lastChild.querySelector('.txt');
    // on glass a planned site that was tapped has these two
    const act = (text, label, run) => button({ cls: `mode-act ma-${text.toLowerCase()}`, text, label, onClick: () => run(this.game.input.plan) });
    this.siteActs = h('div', { class: 'mode-acts', hidden: true }, act('Move', 'Move this building', p => p.move()), act('Remove', 'Take this building out of the plan', p => { p.remove(p.chosen); this.tickMode(); }));
    this.siteActs.prepend(this.turnAct = button({ cls: 'mode-act ma-turn', svg: ICON.turn, label: 'Turn this building', text: 'Turn', hidden: true, onClick: () => { this.game.input.turnHand(1); this.tickMode(); } }));        // and so has a building in hand
    this.modeBar.lastChild.before(this.siteActs);
    this.panels = div('dock-row'); this.step = new StepUp(this);
    this.card = new Card(this, this.panels); this.orders = new OrderPanel(this, this.panels); this.build = new BuildPanel(this, this.panels);
    this.panels.append(button({ cls: 'sheet-x', svg: ICON.cross, label: 'Close', onClick: () => { this.setSheet(''); this.click(); } }));
    // a sheet opens under the finger that opened it: the second half of a double tap is not meant for it
    this.panels.addEventListener('click', e => { if (performance.now() - this.sheetAt < SETTLE) { e.stopPropagation(); e.preventDefault(); } }, true);
    this.hint = h('div', { class: 'first-hint', hidden: true });
    this.dock.append(this.modeBar, this.hint, this.panels);
    this.bar = new PhoneBar(this, this.dock);
    this.bottom = div('h-bottom'); this.bottom.append(this.dock);
    this.side = new SidePanel(this, this.bottom);
    this.choice = new ChoiceDialog(this, this.root);
    this.skip = button({ cls: 'skip', text: 'Skip', key: 'Space', label: 'Skip this scene', onClick: () => this.game.input?.skipFilm() }); this.skip.hidden = true;

    this.root.prepend(div('h-top'));
    this.root.firstChild.append(this.left, this.mid, this.right, this.notices.toasts);
    this.root.append(this.center, this.bottom, this.skip);
    this.cheats = new CheatPanel(this); this.clock.root.after(this.cheats.mark);
    relations.hidden = this.skirmish; this.relations = this.skirmish ? noRelations() : new RelationsPanel(relations, this.game);
    this.comms = new Comms(this.commsSlot, this.game.audio);
    this.setSheet('');
  }

  // ---------------------------------------------------------------- shape
  fit() {
    const phone = isSmall(), want = Math.min(this.settings.uiScale || 1, phone ? 2 : uiRoom());
    // the interface is laid out on a screen k times smaller and drawn k times larger. A phone shrinks half as far, for fingers
    // and eyes, and a small one cannot grow all the way
    const k = this.k = phone ? Math.min(want < 1 ? (1 + want) / 2 : want, Math.max(1, Math.min(innerWidth, innerHeight) / 340)) : want, { style, dataset } = this.root;
    if (k === 1) style.removeProperty('--ui'); else style.setProperty('--ui', k);
    this.root.classList.toggle('scaled', k !== 1);
    const w = innerWidth / k, hgt = innerHeight / k, size = phone ? 'phone' : w < FULL ? 'compact' : 'full';
    dataset.short = hgt < 780 ? 'yes' : 'no'; dataset.wide = w >= 1500 ? 'yes' : 'no'; dataset.narrow = w <= 899 ? 'yes' : 'no';
    dataset.tiny = phone && Math.min(w, hgt) <= 385 ? 'yes' : 'no';
    dataset.lying = phone && innerWidth > innerHeight * 1.3 && innerWidth >= 560 ? 'yes' : 'no';      // a phone on its side
    this.comms.measure();
    if (size === this.size) return;
    this.size = size; this.phone = phone; dataset.size = size;
    this.comms.setCompact(size === 'compact'); this.comms.setStrip(phone);
    this.objectives.setOpen(!phone); this.setSheet(''); this.cheats.settle(); this.tools?.settle();
  }
  /** Everything that names a key or a gesture and is not written anew each time it is shown. */
  words() {
    this.touch = isTouch(); this.root.dataset.touch = this.touch ? 'yes' : 'no';
    fillKeys(this.root); this.relations.words(); this.tips.shown = ''; this.sign = NaN;
  }
  applySettings(s) {
    this.settings = s; this.root.dataset.lefty = s.lefty ? 'yes' : 'no'; this.comms.pace = s.radioTime || 1;
    const { dataset } = document.documentElement; if (s.motion === 'full' || s.motion === 'still') dataset.motion = s.motion; else delete dataset.motion;
    this.words(); this.fit(); this.minimap.fit();
  }

  // ---------------------------------------------------------------- on a phone: one thing open at a time
  setSheet(id) {
    if (id && !this.phone) id = '';
    if (id === 'build' && !this.build.kind) id = '';
    this.sheet = id; this.dock.dataset.sheet = id; setClass(this.root, 'sheet-up', !!id); if (id) { this.sheetAt = performance.now(); this.solo('sheet'); }
    this.cheats.tick(); this.tools?.tick();
  }
  solo(what) {
    if (!this.phone) return;
    if (what !== 'sheet' && this.sheet) this.setSheet('');
    if (what !== 'objectives' && this.objectives.open) this.objectives.setOpen(false);
    if (what !== 'relations' && this.relations.open) this.relations.setOpen(false);
    if (what !== 'map' && this.minimap.big) this.minimap.setBig(false);
    if (what !== 'log' && this.comms.logOpen) this.comms.toggleLog(false);
    if (what !== 'tip') this.tips.close();
  }
  /** A tap on the field puts away what is open, and does nothing else then. True when something was. */
  tapAway() {
    if (!this.phone) return false;
    const open = this.sheet || this.objectives.open || this.relations.open || this.minimap.big || this.comms.logOpen || this.tips.stays;
    if (open) this.solo(''); else this.tips.close();
    return !!open;
  }
  /** Site after site until Done: with fingers nobody holds Shift. */
  get keepsBuilding() { return this.touch; }
  /** Buildings the selected builders still have to raise. */
  planned() { return this.own.reduce((n, u) => Math.max(n, u.orders.filter(o => o.type === 'build').length), 0); }
  setVisible(b) { this.root.hidden = !b; }

  // ---------------------------------------------------------------- each frame
  update(dt) {
    dt = dt > 0 ? Math.min(dt, 0.25) : 0;             // the first frame after loading can run backwards
    this.time += dt;
    const { game } = this, film = !!game.rig?.playing;
    setClass(this.root, 'film', film); setHidden(this.skip, !film);
    if (this.selectionChanged()) this.syncSelection();
    this.minimap.update(dt); this.tips.update(dt);
    this.comms.rush = this.phone && game.speed > 1 ? Math.min(1.5, Math.sqrt(game.speed)) : 1;       // on a phone the radio lies over the battle
    // the rest takes turns, so no single frame pays for all of it
    this.wait -= dt; if (this.wait > 0 && dt > 0) return;
    this.wait = 0.05; this.beat = (this.beat + 1) % 8;
    if (this.beat % 2 === 0) { this.card.tick(); this.orders.tick(); this.build.tick(); if (this.phone) this.bar.tick(); this.tickMode(); this.choice.tick(); this.notices.tick(this.time); }
    if (this.beat % 4 === 1) { this.gauges.tick(); this.clock.tick(); this.boss.tick(); }
    this.lookOut(film);                               // it looks by battle time, a few times a second, also when the picture is slow
    if (this.beat === 3) this.side.tick(this.time);
    if (this.beat === 1) for (const { text, x, z } of this.quits.due(this.time)) { this.lastAlert = { x, z }; this.side.alert(text, 'bad', { x, z }); }
    if (this.beat === 5) { this.cheats.tick(); this.tools ||= toolkit.panel(this); this.tools?.tick(); }
    if (this.beat === 7) { this.objectives.tick(); this.relations.update?.(); }
    this.makeRoom();
  }

  /** A number that changes whenever the panels need rebuilding: ids, owners, finished buildings, upgrades, unlocked plans. */
  selectionChanged() {
    const { sim, ui, me } = this.game; let n = ui.selection.size * 7919 + (sim.players[me].unlocked?.size || 0) * 104729;
    for (const id of ui.selection) {                      // the dead leave it, and strangers nobody can see any more
      const u = sim.unit(id); if (!u || u.dead || (u.owner !== me && !sim.visibility(me, u))) { ui.selection.delete(id); n = NaN; continue; }
      n = (Math.imul(n | 0, 31) + id * 8 + (u.built >= 1 ? 1 : 0) + u.def.tier * 2 + u.owner * 524287) | 0;
    }
    if (n === this.sign) return false;
    this.sign = n; return true;
  }
  syncSelection() {
    const { sim, ui, me } = this.game, all = [];
    for (const id of ui.selection) { const u = sim.unit(id); if (u) all.push(u); }
    this.shown = all; this.own = all.filter(u => u.owner === me); this.caps = capabilities(this.own);
    if (this.own.length) this.everSelected = true;
    this.card.sync(all); this.orders.sync(); this.build.sync();
    const both = this.caps.count > 0 && !!this.build.kind;
    setClass(this.dock, 'has-build', both); setClass(this.dock, 'empty', !all.length); setClass(this.dock, 'foreign', all.length > 0 && !this.own.length);
    // another choice closes the sheet. A loss is no choice: whoever is left keeps it open under the finger
    const who = all.map(u => u.id), left = this.who.filter(id => sim.unit(id)); this.who = who;
    if (this.sheet && !['cheats', 'toolkit'].includes(this.sheet) && (!who.length || who.join() !== left.join() || (this.sheet === 'build' && !this.build.kind))) this.setSheet('');
    this.bar.sync(); this.tickMode();
  }

  tickMode() {
    const { mode, ghosts } = this.game.ui, hit = say('Tap', 'Click'), plan = this.game.input?.plan, held = plan?.lifted, way = this.game.input?.ways?.lifted, site = !mode && !way && plan?.chosen; let name = '', text = '', end = 'Cancel';
    if (mode?.kind === 'build') {
      const d = DEFS[mode.def]; name = d?.name || '';
      text = ghosts.length && !ghosts.some(g => g.ok) ? ghosts[0].reason : mode.moving ? say(d.onSeam ? 'Tap another seam, or drag it there' : 'Tap its new place, or drag it there', 'Click its new place') : d?.onSeam ? `${hit} an alloy seam` : d?.adj && RINGS[d.role] && on('ringIt') ? say(`Tap to place, or tap ${RINGS[d.role]}`, `Click to place, drag for a row, or point at ${RINGS[d.role]} to ring it`) : say('Tap to place', 'Click to place, drag for a row');
      const n = this.keepsBuilding && !mode.moving ? this.planned() : 0; if (n) { text = `${n} planned. ${text}`; end = 'Done'; }
    }
    else if (mode?.kind === 'put') { name = mode.name; text = mode.text; end = 'Done'; }
    else if (mode) { [name, text] = MODE_TEXT[mode.order || mode.ability] || ['', '']; if (text) text = `${hit} ${text}`; if (mode.order === 'rally' && on('flagOnArmy')) text += ', or units of yours'; if (mode.order === 'shell') text = this.aimText(text); if (on('turnFormation') && (mode.order === 'move' || mode.order === 'attackMove')) text += say('. Hold and pull turns them', '. Drag turns them'); }
    else if (held) { name = DEFS[held.def].name; text = ghosts.length && !ghosts[0].ok ? ghosts[0].reason : 'Let go where it should stand. Esc puts it back'; }
    else if (way?.way.type === 'attack') { name = 'Shelled place'; text = say('Let go where the shells should fall', 'Let go where the shells should fall. Esc puts it back'); }
    else if (way) { name = way.way.flag ? 'Rally point' : 'Waypoint'; const army = way.way.flag && on('flagOnArmy') ? ', or on units of yours' : ''; text = say(`Let go where they should go${army}`, `Let go where they should go${army}. Esc puts it back`); }
    else if (site) { const sites = plan.sites(), i = sites.findIndex(s => same(s, site)); name = DEFS[site.def].name; text = i < 0 ? '' : turnOf(sites, i); }
    else if (this.build.armed) { name = 'Build'; text = this.build.items.length && this.build.items.every(i => i.why) ? this.build.items[0].why : this.build.kind === 'builder' ? `Press a letter to pick, ${keyOf('build')} for the next tab` : 'Press a letter to queue one, with Shift for five'; }
    if (!this.touch && mode && mode.kind !== 'put' && !mode.moving && text && !this.game.ui.aim?.why) text += mode.order === 'patrol' ? '. Hold Shift for a round of several' : mode.kind === 'build' || mode.order !== 'rally' ? '. Shift keeps going' : '';
    // with a mouse it is a key, which the line names. Nobody can lay a finger on a key, so on glass it is a button
    const turns = on('turnBuilding') && (mode?.kind === 'build' || (held && !mode) || (site && !site.frame));
    if (turns && !this.touch && !site && !this.build.armed) text += `. ${keyOf('repair')} turns it`;        // while the tiles show their letters, that one is theirs
    for (const b of this.siteActs.children) setHidden(b, b === this.turnAct ? !turns || !this.touch : !site);
    setHidden(this.siteActs, !site && !(turns && this.touch)); setClass(this.modeBar, 'site', !!site);
    setClass(this.root, 'aiming', !!mode || !!site || (this.touch && !!way)); setHidden(this.modeBar, !name); if (name) { setText(this.modeName, name); setText(this.modeText, text); setText(this.modeEnd, end); }
    const lost = this.settings.hints !== false && !this.everSelected && this.time > 5 && !this.game.rig?.playing && this.game.sim.unitsOf(this.game.me).some(isMarshal);
    if (lost && this.hint.hidden) this.game.audio?.ui?.('hint');
    setHidden(this.hint, !lost); if (lost) setText(this.hint, say(`Tap the ${frameWord(this.game)} to select it`, `Press ${keyOf('marshal')} to select the ${frameWord(this.game)}, or click it`));
  }

  /** Aiming at a place: what is worth knowing before the first shell. */
  aimText(text) {
    const { ui, sim, me } = this.game, at = ui.aim; if (!at) return text;
    if (at.why) return at.why;
    if (at.who) return `${at.who} units stand there, and you are not at war with them`;
    return isBlind(sim, me, at.x, at.z) ? `${text}. Nobody of yours sees it, so they will scatter` : text;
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
        this.comms.push(e.line ? e.line : { speaker: e.speaker, text: e.text }); this.lookout?.radio(e.line); if (queue.length) queue[queue.length - 1].at ??= now;
        break;
      }
      case 'hit': if (mine) this.onHit(e); break;
      case 'death': if (mine) this.onLoss(e); break;
      case 'capturing': if (mine) this.side.alert(`${DEFS[e.defId].name} is being taken over`, 'bad', { x: e.x, z: e.z }); break;
      case 'captured': this.onTaken(e); break;
      case 'gotAway': if (e.by === me) this.side.alert(`The ${DEFS[e.defId].name} got away`, 'info', { x: e.x, z: e.z }); break;
      case 'planLeft': if (mine) this.onLoss(e, 'Taken apart'); break;
      case 'gaveUp': if (mine) this.quits.add(e); break;
      case 'built': {
        const u = sim.unit(e.id); if (u?.owner !== me) break;
        if (sim.map.seams[u.seam]?.rich) { this.gain('rich', RICH.name, RICH.got, u); break; }
        if (isStructure(u.def) && (u.def.factory || u.def.tier > 1 || u.def.radar)) this.side.alert(`${u.def.name} finished`, 'good', u);
        else if (u.def.experimental) this.side.alert(`${u.def.name} is ready`, 'good', u);
        break;
      }
      case 'upgraded': { const u = sim.unit(e.id); if (u?.owner === me && !this.step.opened(u)) this.side.alert(`${u.def.name} is running`, 'good', u); break; }
      case 'producedUnit': {
        const f = sim.unit(e.by), u = sim.unit(e.id); if (u?.owner === me) this.step.arrived(u, e.first);
        if (f?.owner === me && f.def.factory && !f.queue.length && !f.repeat && !e.first) this.side.alert(`${f.def.name} has nothing to build`, 'info', f);
        break;
      }
      case 'joined': if (mine) takeIn(game, e); break;
      case 'flagLost': if (mine) this.side.alert('Rally flag: its army is gone', 'bad', { x: e.x, z: e.z }); break;
      case 'shieldDown': { const u = sim.unit(e.id); if (u?.owner === me) this.side.alert(`${u.def.name}: shield is down`, 'bad', u); break; }
      case 'stall': if (mine && e.on) this.onStall(e.res); break;
      case 'spot': this.onSpot(e); break;
      case 'objective': this.onObjective(e); break;
      case 'beaten': this.onBeaten(e.owner); break;
      case 'reward': this.notices.toast(e.title, e.text, 'good', this.time, 9); break;        // what a finished step pays
      case 'choice': this.minimap.setBig(false); this.choice.tick(); break;
      case 'cine': this.comms.clear(); this.minimap.setBig(false); break;     // nothing older matters now
      case 'dropImpact': this.minimap.ping(e.x, e.z, 'attack'); this.lastAlert = { x: e.x, z: e.z }; break;
    }
  }
  onHit(e) {
    const u = this.game.sim.unit(e.id), x = e.x ?? u?.x, z = e.z ?? u?.z; this.minimap.ping(x, z, 'attack'); this.lastAlert = { x, z }; this.lookout?.struck(x, z);
    if (u?.grip?.hands) return;                       // the line that says it is being taken over stands there already
    const at = placeName(this.game.sim, x, z);
    const text = u && isMarshal(u) ? `The ${frameWord(this.game)} is under fire` : u && isStructure(u.def) ? `${u.def.name} under attack` : at ? `Fighting at ${at}` : 'Units under fire';
    this.side.alert(text, 'bad', { x, z });
  }
  /** Somebody is on his way to our buildings: said once, with an arrow where he will come in. The alert goes on pointing at the group while it moves. */
  lookOut(film) {
    const { game } = this, { sim, me, ui } = game;
    if (!on('radarWarning')) { this.lookout = null; if (ui.coming) ui.coming.length = 0; return; }
    this.lookout ||= new Lookout(sim, me, placeName);
    for (const r of this.lookout.look(film)) {
      const at = r.group || { x: r.x, z: r.z }; this.side.alert(r.text, 'warn', at); this.lastAlert = at; this.minimap.ping(at.x, at.z, 'warn'); game.audio?.ui?.('contact');
      if (r.group) (ui.coming ||= []).push({ ...edgeOf(sim.unitsOf(me).filter(u => isStructure(u.def)), r), t: 0 });
      else if (this.settings.hints !== false) this.notices.toast('Hostile airfield', `Aircraft are fast: a warning gives you seconds. Put up a ${plainest(sim.players[me].faction, d => isStructure(d) && d.tags.includes('antiair'))?.name || 'gun against aircraft'} or two before they come.`, 'warn', this.time, 11);
    }
  }
  onLoss(e, what = 'Lost') {
    const def = DEFS[e.defId], plan = on('planStays') && e.plan; if (!def || isOut(this.game.sim, this.game.me)) return;           // beaten: all that is left goes dark, and nobody reads that out one by one
    if (plan) {
      const { sites, left, x, z } = plan; this.lastAlert = { x, z };        // whoever took it over has it now, what nobody took waits there
      this.side.alert(`${what}: ${def.name}. ${!left ? 'Its helper goes on with the plan' : left < sites ? `${left} of its plan ${left === 1 ? 'waits' : 'wait'} on the ground` : left > 1 ? `Its plan of ${left} waits on the ground` : 'Its plan waits on the ground'}`, 'bad', { x, z });
      return;
    }
    if (isStructure(def) || def.experimental) { this.lastAlert = { x: e.x, z: e.z }; this.minimap.ping(e.x, e.z, 'attack'); }
    this.side.alert(`Lost: ${def.name}`, 'bad', { x: e.x, z: e.z });
  }
  /** Something changed hands. What a taken factory or builder can make gets its pictures now, before anybody looks for them. */
  onTaken(e) {
    const def = DEFS[e.defId], { me } = this.game, at = { x: e.x, z: e.z }; if (e.to !== me && e.from !== me) return;
    this.lastAlert = at; this.minimap.ping(e.x, e.z, e.to === me ? 'objective' : 'attack');
    this.side.alert(e.to === me ? `Taken over: ${FACTIONS[def.faction].short} ${def.name}` : `Taken from us: ${def.name}`, e.to === me ? 'good' : 'bad', at);
    if (e.to === me) this.thumbs.want([def.id, ...buildList(def)]);
  }
  onSpot(e) {
    const { name, got } = SPOTS[e.kind];
    if (e.owner === this.game.me) this.gain(e.kind, name, got, e); else if (e.was === this.game.me) { this.side.alert(`${name} lost`, 'bad', { x: e.x, z: e.z }); this.lastAlert = { x: e.x, z: e.z }; }
  }
  /** The first time it says what it is good for, afterwards only that you have it. */
  gain(kind, name, got, at) {
    if (this.hinted.has(kind) || this.settings.hints === false) { this.side.alert(`${name} taken`, 'good', { x: at.x, z: at.z }); return; }
    this.hinted.add(kind); this.notices.toast(`${name} taken`, got, 'good', this.time, 9);
  }
  onStall(res) {
    const plant = plainest(this.game.sim.players[this.game.me].faction, d => isStructure(d) && d.econ.power > 0)?.name || 'power plant', power = res === 'power';
    this.side.alert(power ? 'Power is short, work slows' : 'Alloy is short, work slows', 'bad');
    if (this.hinted.has('stall') || this.settings.hints === false) return;
    this.hinted.add('stall');
    const cure = power ? `Add a ${plant}` : 'Take another seam';
    this.notices.toast(power ? 'Power is short' : 'Alloy is short',
      `You spend more than you earn, so all work slows by the same share. ${cure}, or pause something${say(this.phone ? ' under More' : '', ` with ${keyOf('pause')}`)}.`, 'warn', this.time, 11);
  }
  /** Alloy has run over the edge of the store for a while. Before the first factory there is nothing to spend it on. */
  onSpill() {
    if (this.hinted.has('spill') || this.settings.hints === false || !this.game.sim.unitsOf(this.game.me).some(isFactory)) return;
    this.hinted.add('spill');
    // in the mission somebody calls about it. In a skirmish there is nobody on the radio
    if (this.skirmish) this.notices.toast('The alloy store is full', 'All that comes in now is lost. Spend it, a second factory helps, or build a store to hold more.', 'warn', this.time, 11);
    else this.comms.push('spill');
  }
  onObjective(e) {
    const o = this.game.sim.mission?.objectives.find(q => q.id === e.id); this.objectives.tick(); if (!o) return;
    const state = e.state || o.state; if (this.skirmish && state === 'active') return;      // one more of them is out, which 'beaten' has said already
    if (state === 'done') this.notices.toast('Objective complete', o.title, 'good', this.time);
    else if (state === 'failed') this.notices.toast('Objective failed', o.title, 'bad', this.time);
    else { this.notices.toast(o.primary ? 'New objective' : 'New optional objective', o.title, 'new', this.time); if (o.marker) this.minimap.ping(o.marker.x, o.marker.z, 'objective'); }
  }

  /** Somebody is out of a skirmish. Whoever has won or lost by it hears so from the goal, in the same moment. */
  onBeaten(owner) {
    const { sim, me } = this.game, frame = sim.setup.rule === 'frame', name = calledIn(sim, owner), says = (title, text, kind) => this.notices.toast(title, text, kind, this.time, 8);
    if (owner === me) says('You are beaten', frame ? 'Your Frame is gone' : 'Nothing is left to build with', 'bad');
    else if (sim.diplomacy.allied(me, owner)) says('An ally is beaten', `${name} is out`, 'bad');
    else { const left = sim.players.filter((p, i) => sim.diplomacy.hostile(me, i) && !isOut(sim, i)).length; says('Enemy beaten', `${name} is out${left > 1 ? `. ${left} enemies are left` : left ? '. One enemy is left' : ''}`, 'good'); }
  }

  // ---------------------------------------------------------------- used by Input
  click() { this.game.audio?.ui?.('click'); }
  notify(text, kind) { if (kind === 'warn') this.game.audio?.ui?.('deny'); this.notices.say(text, kind, this.time); }
  buildKey(letter, shift) { return this.build.press(letter, shift); }
  toggleBuild() {
    if (!this.build.kind) { this.notify('Select a builder or a factory first', 'warn'); return; }
    this.build.arm(!this.build.armed); if (this.phone) this.setSheet('build'); this.tickMode(); this.click();
  }
  /** The open relations panel needs the height of the right column, so the objectives fold to their title meanwhile. */
  makeRoom() {
    const open = !!this.relations.open, { body } = this.relations;
    if (this.phone) {
      // on a phone every open list may use the glass down to the bar
      const box = this.center.getBoundingClientRect(), dock = this.dock.getBoundingClientRect(), end = dock.height ? Math.min(box.bottom, dock.top) : box.bottom;
      for (const [on, node] of [[open, body], [this.objectives.open, this.objectives.list], [this.comms.logOpen, this.comms.list]]) node.style.maxHeight = on ? `${Math.max(120, Math.floor((end - node.getBoundingClientRect().top - 8) / this.k))}px` : '';
    } else if (open) {
      // it ends above the lower panels and scrolls. On small screens the row of side buttons makes way for it
      const low = [this.dock, ...(this.size === 'full' ? [this.side.root] : [])].map(n => n.getBoundingClientRect()).filter(r => r.height);
      const room = Math.min(innerHeight, ...low.map(r => r.top)) - body.getBoundingClientRect().top - (this.objectives.root.offsetHeight + 16) * this.k;
      body.style.maxHeight = `${Math.max(120, Math.round(room / this.k))}px`;
    } else body.style.maxHeight = '';
    if (open === this.relOpen) return;
    this.relOpen = open; setClass(this.root, 'rel-open', open); if (open) this.solo('relations');
    if (open && this.root.dataset.size !== 'full' && this.minimap.big) this.minimap.setBig(false);
  }
  /** Height on the screen of the middle of the battlefield that is not covered. */
  middle() {
    if (this.selectionChanged()) this.syncSelection();                 // a jump often comes with a new selection
    const dock = this.dock.getBoundingClientRect();
    if (this.phone) return this.root.dataset.lying === 'yes' ? innerHeight * 0.47 : (this.mapHolder.getBoundingClientRect().bottom + Math.min(innerHeight, dock.height ? dock.top : innerHeight)) / 2;
    return dock.height ? (this.mid.getBoundingClientRect().bottom + dock.top) / 2 : innerHeight / 2;
  }
  /** The large map, from its key, its button or a tap on the small one. */
  toggleMap(on = !this.minimap.big) {
    if (on === this.minimap.big) return;
    if (on && this.choice.shown) { this.notify('Answer the question first', 'warn'); return; }
    this.minimap.setBig(on); this.game.audio?.ui?.(on ? 'open' : 'close');
  }
  /** Esc: whatever was begun last goes first. The map waits for an order begun while it was open, not for an older one. */
  shutMap() {
    if (!this.minimap.big || this.under[0] !== this.game.ui.mode || this.under[1] !== this.build.armed) return false;
    this.toggleMap(false); return true;
  }
  toggleRelations(on) { const r = this.relations; if (this.skirmish) { this.notify('Nobody negotiates in a skirmish'); return; } if (r.toggle) r.toggle(on); else if (r.setOpen) r.setOpen(on ?? !r.open); this.click(); }
  toggleCheats() { if (!cheats.ready) return false; this.cheats.toggle(); this.click(); return true; }
  toggleToolkit() { if (!this.tools?.ready) return false; this.tools.toggle(); this.click(); return true; }
  jumpToAlert() { const a = this.lastAlert; if (a) this.game.input?.lookAt(a.x, a.z); else this.notify('Nothing to report'); }
  /** Close the topmost open thing. False when nothing was open. */
  escape() {
    if (this.build.armed) { this.build.arm(false); this.tickMode(); this.setSheet(''); return true; }
    if (this.tapAway()) return true;
    if (this.cheats.open) { this.cheats.setOpen(false); return true; }
    if (this.tools?.open) { this.tools.setOpen(false); return true; }
    if (this.minimap.big) { this.toggleMap(false); return true; }
    if (this.relations.open) { this.toggleRelations(false); return true; }
    return false;
  }

  dispose() {
    removeEventListener('resize', this.onResize); this.offDevice(); this.offSwitch(); this.host.removeEventListener('contextmenu', this.onMenu);
    dress(null); this.tips.close(); this.minimap.dispose(); this.thumbs.dispose(); this.comms.dispose?.(); this.relations.dispose?.();
    this.root.remove();
  }
}

/** The page wears the colours of the player as long as his battle lasts. The whole page, because the box round a selection lies outside the panels. */
function dress(look) {
  const { style } = document.documentElement;
  for (const k of ['--me', '--me-ink', '--me-on', '--me-deep', '--me-lit', '--me-glow']) if (look) style.setProperty(k, look[k]); else style.removeProperty(k);
}
