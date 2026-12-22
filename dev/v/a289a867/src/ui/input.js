// The hands: mouse, trackpad, touch and keyboard on the battlefield. Turns gestures into selection, camera moves and
// commands. HUD panels take their own events; everything that starts on the canvas belongs to this class.
//
// Public: .update(dt)  .enabled  .dispose()
// For the HUD: .setMode(mode)  .usedMode(queue)  .chain (touch stand-in for Shift)  .order(name)  .stopSelected() and friends
import { DEFS, ABILITIES, ADJACENCY } from '../data/units.js';
import { touching } from '../sim/economy.js';
import { ruinAt, ruinShare } from '../sim/build.js';
import { actionOf } from './keys.js';
import { say } from './device.js';
import { on, onSwitch } from '../features.js';
import { h, clamp, setText, setClass, setHidden, setAttr } from './hud-dom.js';
import { CURSOR } from './hud-cursors.js';
import { PlanEdit } from './plan-edit.js';
import { WayEdit } from './ways.js';
import { fallOf, bystander } from './guns.js';
import { canShell } from '../sim/orders.js';
import { FaceHand } from './face-hand.js';
import { siteInWay } from './plan.js';
import { targetAt, ring, brings, ringText } from './ring.js';
import { same } from './plan.js';
import { takeSpeed, takeTime, whyNotTake } from '../sim/capture.js';
import { turned, exitOf } from './facing.js';
import {
  ownSelected, capabilities, modeFits, contextVerb, targetOf, issueContext, issueMode, issueReclaimArea,
  standing, takes, shellWhy, gains, bonusText, buildersFor, padSize, isIdleEngineer, isFactory, isMarshal, isMobile, ids, flagTarget
} from './hud-commands.js';

const DRAG = 6, TOUCH_DRAG = 11;     // pixels of travel before a press becomes a drag
const STILL = 5;                     // pixels a finger may shake and still be at rest: a slow pull that moves the view never is
const REST = 340;                    // ms after a box could have begun in which a finger that never moved still meant a tap
const DOUBLE = 330;                  // ms between two clicks, or two presses of a group key
const SAME_SPOT = 28;                // pixels two taps of a finger may lie apart and still mean one place; for a mouse it is DRAG
const EDGE = 5;                      // pixels from the window edge that pan the view
const TURN = 1.7;                    // radians per second for , and .
const HOVER_EVERY = 0.05;            // seconds between hover picks
const SPEEDS = [0.5, 1, 2, 3, 4];
const ROW_LIMIT = 24;                // structures in one drag
const NORTH = 0.16;                  // radians: a view let go this close to north goes the rest of the way
const RINGS_AFTER = 250;             // ms Alt is down before it shows the ranges, because it may be on its way to a turn of the view
const PEEK = 1500;                   // ms a building shows itself on the field when it was turned with a finger, which is not there to hold it
const TWIST = 0.21;                  // radians two fingers turn before the view turns with them, so a pinch never does it by accident

const now = () => performance.now(), fighter = u => !!u && u.def.weapons.length > 0 && !u.def.build;
const WAITS = done => say(`A plan waits here. Tap ${done}, then tap the plan`, 'A plan waits here. Right-click takes it over');

export class Input {
  constructor(canvas, game) {
    this.canvas = canvas; this.game = game;
    this.on = true;
    this.pointer = { x: 0, y: 0, inside: false, over: false, touch: false };
    this.press = null;             // the button press in progress, see startPress
    this.touches = new Map();      // active fingers, id -> { x, y }
    this.pinch = null;
    this.held = new Set();         // camera keys that are down
    this.shift = false; this.chain = false;
    this.alt = false; this.altAt = 0; this.altSpent = false;        // Alt is down, since when, and whether it has turned the view: then it no longer means the ranges
    this.modeUsed = false;         // true once a mode has been used with Shift, so letting go of Shift ends it
    this.lastClick = { t: 0, id: 0 }; this.sent = null;             // the last plain move, see hurries()
    this.lastGroup = { t: 0, n: -1 }; this.lastMarshal = 0; this.lastDestruct = 0;
    this.idleTurn = 0; this.factoryTurn = 0;
    this.hoverWait = 0; this.ghostWait = 0; this.ghostKey = '';
    this.quarter = 0; this.peek = 0;              // how the last building was turned, kept for the rest of the battle, and until when it shows itself without a finger
    this.plan = new PlanEdit(this); this.ways = new WayEdit(this); this.facing = new FaceHand(this);
    this.makeOverlay();
    this.listen();
    this.off.push(onSwitch((f, now) => { if (!now) this.undo(f.id); }));
  }

  // ---------------------------------------------------------------- on and off
  get enabled() { return this.on; }
  set enabled(b) {
    this.on = !!b;
    if (!this.on) { this.letGo(); this.setMode(null); }
  }
  /** False while the front end (pause menu, result) covers the game, or a film is running. */
  get live() { return this.on && !this.frontOpen(); }
  frontOpen() { return document.documentElement.classList.contains('front-open'); }   // set by Front while a screen of its own is up
  letGo() {
    this.endTurn(); this.alt = false;
    this.held.clear(); this.press = null; this.touches.clear(); this.pinch = null; this.shift = false;
    clearTimeout(this.holdTimer);
    this.game.ui.drag = null; this.game.ui.alt = false; this.game.ui.plans = false;
  }

  listen() {
    const off = this.off = [], c = this.canvas;
    const on = (target, type, fn, opts) => { const f = e => fn.call(this, e); target.addEventListener(type, f, opts); off.push(() => target.removeEventListener(type, f, opts)); };
    on(c, 'pointerdown', this.pointerDown);
    on(c, 'pointermove', this.pointerMove);
    on(c, 'pointerup', this.pointerUp);
    on(c, 'pointercancel', this.pointerCancel);
    on(c, 'lostpointercapture', e => { if (this.press?.id === e.pointerId && e.pointerType !== 'touch') this.pointerCancel(e); });
    on(c, 'wheel', this.wheel, { passive: false });
    on(c, 'contextmenu', e => e.preventDefault());
    on(c, 'mousedown', e => { if (e.button === 1) e.preventDefault(); }); // no autoscroll
    on(c, 'auxclick', e => e.preventDefault());
    on(c, 'dragstart', e => e.preventDefault());
    // where the pointer is over the page, panels included, for edge panning
    on(window, 'pointermove', e => { const p = this.pointer; p.x = e.clientX; p.y = e.clientY; p.inside = true; p.over = e.target === c; p.touch = e.pointerType === 'touch'; });
    on(document.documentElement, 'pointerleave', () => { this.pointer.inside = false; this.pointer.over = false; });
    on(window, 'blur', () => { this.pointer.inside = false; this.letGo(); });
    // A phone takes fingers away without a word: a swipe from the edge, a call, another app. Whatever it forgets to report
    // must not stay on the list, or every later finger counts as the second one of a pinch.
    for (const type of ['focus', 'pagehide', 'pageshow', 'orientationchange']) on(window, type, this.letGo);
    on(document, 'visibilitychange', this.letGo);
    for (const type of ['pointerup', 'pointercancel']) on(window, type, e => { if (this.touches.has(e.pointerId)) this.touchUp(e, type === 'pointercancel'); });
    for (const type of ['touchstart', 'touchend', 'touchcancel']) on(window, type, this.countFingers, { passive: true });
    for (const type of ['gesturestart', 'gesturechange']) on(document, type, e => e.preventDefault());        // Safari would zoom the page itself
    // ctrl + wheel would zoom the whole page
    on(window, 'wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
    // inside a frame the keys go elsewhere until something in here has the focus, and the panels refuse it on purpose
    on(window, 'pointerdown', () => { if (!document.hasFocus()) { window.focus(); c.focus?.({ preventScroll: true }); } }, true);
    on(window, 'keydown', this.keyDown);
    on(window, 'keyup', this.keyUp);
  }

  makeOverlay() {
    this.box = h('div', { class: 'in-box', hidden: true });
    this.ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.ring.setAttribute('class', 'in-ring');
    this.ringPath = document.createElementNS('http://www.w3.org/2000/svg', 'path'); this.ring.append(this.ringPath);
    this.note = h('div', { class: 'in-note', hidden: true }, this.noteMain = h('b'), this.noteSub = h('span'));
    this.overlay = h('div', { class: 'in-overlay', 'aria-hidden': 'true' }, this.box, this.ring, this.note);
    this.canvas.after(this.overlay);
  }

  // ---------------------------------------------------------------- picking
  /** Unit under a screen point, else a wreck close to the ground point under it. */
  pick(sx, sy) {
    const { battle, world, sim } = this.game;
    const id = battle?.pick(sx, sy, this.pointer.touch) || 0;
    if (id) return id;
    const g = world.groundAt(sx, sy); if (!g) return 0;
    let best = 0, near = 3.4;
    for (const w of sim.wrecks.values()) { const d = Math.hypot(w.x - g.x, w.z - g.z) - (w.structure ? 3 : 0); if (d < near && this.knows(w.x, w.z)) { near = d; best = w.id; } }
    return best;
  }
  knows(x, z) { const { intel } = this.game.sim; return !intel || intel.vis[this.game.me][clamp((z / 4) | 0, 0, 127) * 128 + clamp((x / 4) | 0, 0, 127)] > 0; }

  get queueing() { return this.shift || this.chain; }

  // ---------------------------------------------------------------- pointer
  pointerDown(e) {
    this.clock = e.timeStamp || now();
    if (e.pointerType === 'touch') return this.touchDown(e);
    e.preventDefault();
    this.shift = e.shiftKey;
    if (!this.live || this.press) return;
    this.canvas.focus?.({ preventScroll: true });
    this.capture(e);
    const { ui } = this.game, press = this.press = { id: e.pointerId, button: e.button, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false, kind: 'none' };
    if (e.button === 1) { press.kind = 'pan'; this.turns(e); }
    else if (e.button === 2) { press.kind = 'spent'; if (ui.mode) { if (ui.mode.kind === 'build' && !ui.mode.moving) this.plan.take(e.clientX, e.clientY); this.setMode(null); } else if (!this.plan.strike(e.clientX, e.clientY)) { const had = this.game.sim.ways; this.facing.begin(press, this.contextAt(e.clientX, e.clientY), had); } }
    else if (e.button === 0) this.startLeft(press);
  }

  /** The left button (or a finger in a mode) went down. */
  startLeft(press) {
    if (this.hurries(press.x0, press.y0, 'left')) { press.kind = 'spent'; return; }
    const { ui, world } = this.game, mode = ui.mode;
    press.ground = world.groundAt(press.x0, press.y0);
    const way = mode ? null : this.ways.at(press.x0, press.y0);
    if (way) this.ways.grab(press, way);
    else if (!mode) {
      press.site = this.shift ? null : this.plan.at(press.x0, press.y0); press.kind = press.site ? 'site' : 'select';
      if (press.site) press.hold = this.plan.hold(press.site, press.ground);
    }
    else if (mode.kind === 'build') press.kind = 'row';
    else if (mode.kind === 'order' && mode.order === 'reclaim') press.kind = 'area';
    else { const had = this.game.sim.ways; press.kind = 'spent'; this.runMode(press.x0, press.y0); this.facing.begin(press, '', had); }
  }

  pointerMove(e) {
    if (e.pointerType === 'touch') return this.touchMove(e);
    this.shift = e.shiftKey;
    const p = this.press; if (!p || p.id !== e.pointerId) return;
    if ((p.kind === 'site' || p.kind === 'way') && e.buttons & 2) { this.press = null; return; }      // the right button puts it back
    if (p.kind === 'face' && e.buttons & (p.button === 2 ? 1 : 2)) { this.press = null; return; }          // and the other button lets the direction go: the order stands
    if (p.turning && !this.live) return this.pointerCancel(e);                  // a menu came up in the middle: the turn is over, and does not go on as a pan
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (!p.moved && Math.hypot(p.x - p.x0, p.y - p.y0) > DRAG) p.moved = true;
    if (p.kind === 'pan') { if (this.turns(e)) this.turnBy(dx); else this.game.rig.panPixels(dx, dy); }
    else if (p.kind === 'select' && p.moved) this.game.ui.drag = { x0: p.x0, y0: p.y0, x1: p.x, y1: p.y };
  }

  pointerUp(e) {
    if (e.pointerType === 'touch') return this.touchUp(e);
    this.shift = e.shiftKey;
    const p = this.press; if (!p || p.id !== e.pointerId || p.button !== e.button) return;
    p.x = e.clientX; p.y = e.clientY;
    this.finishPress(p);
  }

  finishPress(p) {
    const { ui } = this.game;
    this.endTurn();
    if (p.kind === 'row') this.placeGhosts(p);          // needs the drag it came from
    this.press = null;
    if (p.kind === 'select') { if (ui.drag) this.finishBox(); else if (!this.game.hud?.tapAway?.()) this.click(p.x, p.y); ui.drag = null; }
    else if (p.kind === 'area') this.finishArea(p);
    else if (p.kind === 'face') this.facing.release(p);
    else if (p.kind === 'site') this.plan.release(p);
    else if (p.kind === 'way') { if (!p.moved && this.pick(p.x, p.y)) this.click(p.x, p.y); else this.ways.release(p); }        // a click still means whoever stands there
  }

  pointerCancel(e) {
    if (e.pointerType === 'touch') return this.touchUp(e, true);
    if (this.press?.id === e.pointerId) { this.endTurn(); this.press = null; this.game.ui.drag = null; }
  }

  // ---------------------------------------------------------------- turning the view with the mouse
  /** Is this drag of the wheel a turn of the view? It is while Alt is down, and may change its mind in the middle. */
  turns(e) {
    const p = this.press, yes = e.altKey && this.live && on('mouseTurn');
    if (yes) { p.turning = true; this.altSpent = true; this.game.ui.alt = false; } else if (p.turning) this.endTurn();
    return yes;
  }
  /** The near ground goes along with the hand. From one side of the screen to the other is once around. */
  turnBy(dx) { const { rig } = this.game; rig.rotate(-dx / rig.width * Math.PI * 2); }
  endTurn() { if (this.press?.turning) { this.press.turning = false; this.toNorth(); } }
  toNorth() { const { rig } = this.game, yaw = Math.atan2(Math.sin(rig.goal?.yaw || 0), Math.cos(rig.goal?.yaw || 0)); if (yaw && Math.abs(yaw) < NORTH) rig.rotate(-yaw); }

  capture(e) { try { this.canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } }

  // ---------------------------------------------------------------- selection
  click(sx, sy) {
    const { game } = this, id = this.pick(sx, sy), unit = id && game.sim.unit(id), t = now();
    const add = this.shift;
    if (!unit) { if (!add) { if (game.ui.selection.size) this.sound('deselect'); game.select([]); } this.lastClick = { t: 0, id: 0 }; return; }
    const own = unit.owner === game.me, twice = own && t - this.lastClick.t < DOUBLE && game.sim.unit(this.lastClick.id)?.def === unit.def;
    this.lastClick = { t, id };
    if (twice) { this.selectType(unit.def, add); return; }
    if (!own) { game.select([id]); this.sound('inspect'); return; }                    // someone else's: look, do not touch
    if (add) {
      const left = ownSelected(game).map(u => u.id);            // adding to a look at a stranger starts afresh
      game.select(left.includes(id) ? left.filter(n => n !== id) : [...left, id]);
    } else game.select([id]);
    this.sound('select');
  }

  finishBox() {
    const { game } = this, d = game.ui.drag, x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1);
    let found = game.battle?.pickRect(x0, y0, x1, y1) || [];
    // a box over an army means the army: the Marshal and the engineers are only taken when no fighters are
    const def = id => game.sim.unit(id).def;
    if (found.some(id => isMobile(game.sim.unit(id)) && def(id).weapons.length && !def(id).build)) found = found.filter(id => !def(id).build);
    if (found.length) { game.select(this.shift ? [...ownSelected(game).map(u => u.id), ...found] : found); this.sound('select'); }
    else if (!this.shift) game.select([]);
  }

  /** Every unit of one type that is on the screen. */
  selectType(def, add) {
    const { game } = this, found = [];
    for (const u of game.sim.unitsOf(game.me)) {
      if (u.def !== def) continue;
      const p = game.world.project(u.x, u.y, u.z);
      if (!p.behind && p.x >= 0 && p.y >= 0 && p.x <= innerWidth && p.y <= innerHeight) found.push(u.id);
    }
    game.select(add ? [...game.ui.selection, ...found] : found);
    this.sound('select');
  }

  // ---------------------------------------------------------------- orders
  contextAt(sx, sy) {
    const g = this.game.world.groundAt(sx, sy), by = this.pointer.touch ? 'tap' : 'right'; if (!g) return null;
    if (this.hurries(sx, sy, by)) return 'move';
    const verb = issueContext(this.game, g.x, g.z, this.pick(sx, sy), this.queueing); this.went(verb, sx, sy, by);
    if (verb) { this.sound(verb === 'attack' ? 'attack' : 'order'); if (this.pointer.touch) this.buzz(); this.sayWhyNot(verb, sx, sy); }
    else if (contextVerb(this.game, ownSelected(this.game), targetOf(this.game, this.pick(sx, sy))) === 'attack') this.report({ ok: false, why: 'None of these guns can reach that' });
    return verb;
  }

  /** Builders sent at an enemy they cannot take over walk there, as ever. Say why it stays at that. */
  sayWhyNot(verb, sx, sy) {
    const { game } = this, t = verb === 'move' && on('capture') && game.sim.unit(this.pick(sx, sy)), mine = ownSelected(game);
    if (t && standing(game, t.owner) === 'enemy' && mine.every(takes)) game.hud?.notify(whyNotTake(game.sim, game.me, t), 'warn');
  }
  /** A plain move was given with this hand at this place on the screen. Anything else ends the wait for a second click. */
  went(verb, x, y, by) { this.sent = verb === 'move' ? { x, y, by, t: this.clock, ran: false } : null; }
  /** Is this the second quick click of the same hand on the same spot? Then nobody waits for anybody: all at full speed. More quick clicks change nothing.
   *  The clock is that of the hand, not of the frame that hears about it: a big order on a slow phone takes a while.
   *  An enemy under the second click is meant himself: the first one just missed him. */
  hurries(x, y, by) {
    const s = this.sent; if (!s || s.by !== by || this.clock - s.t > DOUBLE || Math.hypot(x - s.x, y - s.y) > (by === 'tap' ? SAME_SPOT : DRAG)) return false;
    if ((by === 'tap' || by === 'right') && contextVerb(this.game, ownSelected(this.game), targetOf(this.game, this.pick(x, y))) === 'attack') return false;
    if (!s.ran && !(on('together') && this.game.issue({ type: 'hurry', units: ids(ownSelected(this.game)) }))) return false;
    s.ran = true; s.t = this.clock; this.sound('order'); if (by === 'tap') this.buzz(); return true;
  }
  /** A switch goes off in the middle of a battle: what it has brought about goes back to what there was without it. */
  undo(id) {
    const { game } = this, own = game.sim?.unitsOf(game.me) || [], fast = own.filter(u => u.stance === 'stand'); this.sent = null;
    if (id === 'together') game.issue({ type: 'hurry', units: ids(own), quiet: true });
    if (id === 'standFast' && fast.length) game.issue({ type: 'stance', units: ids(fast), stance: 'fire' });
    if (id === 'flagOnArmy') for (const f of [...game.sim.flags.values()]) if (f.owner === game.me) game.issue({ type: 'reroute', way: f.way, x: f.x, z: f.z });
  }

  /** Carry out the active order mode at a screen point. */
  runMode(sx, sy) {
    const { game } = this, mode = game.ui.mode, g = game.world.groundAt(sx, sy);
    if (!mode || !g) return;
    const first = this.ways.closes(sx, sy); if (first?.alone) return;          // the second half of a double click
    if (first) { this.sound('order'); if (this.pointer.touch) this.buzz(); this.setMode(null); game.hud?.notify('The round is closed'); return; }
    const done = issueMode(game, mode, g.x, g.z, this.pick(sx, sy), this.queueing); this.went(done.ok && mode.order, sx, sy, this.pointer.touch ? 'tap' : 'left');
    this.report(done, mode.order === 'attackMove' || mode.order === 'shell' || mode.kind === 'ability' ? 'attack' : 'order');
  }

  finishArea(p) {
    const { game } = this, r = this.areaRadius(p);
    if (!p.ground) return;
    if (r < 3) this.runMode(p.x0, p.y0);
    else this.report(issueReclaimArea(game, p.ground.x, p.ground.z, r, this.queueing), 'order');
  }
  areaRadius(p) {
    if (!p.ground || !p.moved) return 0;
    const g = this.game.world.groundAt(p.x, p.y);
    return g ? clamp(Math.hypot(g.x - p.ground.x, g.z - p.ground.z), 0, 90) : 0;
  }

  report({ ok, why }, sound) {
    if (ok) { this.sound(sound); if (this.pointer.touch) this.buzz(); this.usedMode(this.queueing); }
    else { this.sound('deny'); this.game.hud?.notify(why, 'warn'); }
  }

  /** mode: null | {kind:'order',order} | {kind:'build',def,rot} | {kind:'ability',ability} | {kind:'put',def,run} from the toolkit */
  setMode(mode) {
    const { ui } = this.game; this.peek = 0;
    if (mode && !modeFits(capabilities(ownSelected(this.game)), mode)) mode = null;
    ui.mode = mode || null; this.ways.since = this.game.sim?.ways || 0; this.modeUsed = false; this.ghostKey = ''; if (!mode?.moving) this.plan.chosen = null;
    if (mode && (this.press?.kind === 'site' || this.press?.kind === 'way')) this.press.kind = 'spent';
    if (!mode || mode.kind !== 'build') { if (ui.ghosts.length) ui.ghosts = []; if (this.press?.kind === 'row') this.press.kind = 'spent'; }
    if (this.press?.kind === 'area') this.press.kind = 'spent';
  }
  /** After an order: Shift keeps the mode for the next one. Under fingers a building stays in hand until Done. */
  usedMode(queue) { if (this.game.ui.mode?.kind === 'put') return; if (queue || (this.game.ui.mode?.kind === 'build' && this.game.hud?.keepsBuilding)) this.modeUsed = true; else this.setMode(null); }

  order(order) { const m = this.game.ui.mode; this.setMode(m?.kind === 'order' && m.order === order ? null : { kind: 'order', order }); }

  issueAll(type, rest, test = () => true) {
    const who = ids(ownSelected(this.game).filter(test));
    if (!who.length) return false;
    const ok = this.game.issue({ type, units: who, ...rest });
    this.sound(ok ? type + (rest?.on === false ? '_off' : '') : 'deny');           // stop, stance, pause, repeat, upgrade: each has its own
    return ok;
  }
  stopSelected() { this.setMode(null); return this.issueAll('stop', {}, u => isMobile(u) || u.def.weapons.length); }
  togglePause() { const units = ownSelected(this.game).filter(u => u.def.build || u.def.upkeep); return units.length > 0 && this.issueAll('pause', { on: !units.every(u => u.paused) }, u => units.includes(u)); }
  toggleRepeat() { const units = ownSelected(this.game).filter(isFactory); return units.length > 0 && this.issueAll('repeat', { on: !units.every(u => u.repeat) }, isFactory); }
  setStance(stance) { return this.issueAll('stance', { stance }); }
  toggleUpgrade() {
    const units = ownSelected(this.game).filter(u => u.def.upgradeTo && u.built >= 1), idle = units.filter(u => u.upgrading == null);
    if (!units.length) return false;
    if (idle.length) return this.issueAll('upgrade', {}, u => idle.includes(u));
    const me = this.game.sim.players[this.game.me], had = me.alloy, ok = this.issueAll('cancelUpgrade', {}, u => units.includes(u)), back = Math.round(me.alloy - had);
    if (ok) this.game.hud?.notify(`Upgrade stopped, ${back ? `${back} alloy back in the store` : 'and the store is too full to take its alloy back'}`);
    return ok;
  }
  /** Asks for a second press within three seconds. */
  selfDestruct() {
    const { game } = this; if (!ownSelected(game).length) return;
    if (now() - this.lastDestruct < 3000) { this.lastDestruct = 0; this.issueAll('selfDestruct'); }
    else { this.lastDestruct = now(); this.sound('destruct_arm'); }
  }
  get destructArmed() { return now() - this.lastDestruct < 3000; }

  // ---------------------------------------------------------------- building
  /** Recompute the ghosts under the pointer. A drag lays a straight row, or picks up every seam along the line. */
  updateGhosts() {
    const { ui } = this.game, p = this.press?.kind === 'row' ? this.press : null;
    if (!p && (this.pointer.touch || !this.pointer.over)) { if (this.peek > now()) return; if (ui.ghosts.length) ui.ghosts = []; this.ghostKey = ''; return; }
    this.layGhosts(p, p ? p.x : this.pointer.x, p ? p.y : this.pointer.y);
  }
  layGhosts(p, sx, sy) {
    const { game } = this, { ui, sim, world } = game, mode = ui.mode, def = mode && DEFS[mode.def]; if (mode?.moving) { this.plan.aim(p, sx, sy); return; }
    const g = def && world.groundAt(sx, sy); if (!g) return;
    const from = p?.moved && p.ground ? p.ground : g;
    const key = `${mode.def}|${Math.round(g.x)}|${Math.round(g.z)}|${Math.round(from.x)}|${Math.round(from.z)}`;
    if (key === this.ghostKey && this.ghostWait > 0) return;
    this.ghostKey = key; this.ghostWait = 0.2; this.round = null;
    if (this.layRing(def, p, sx, sy, g)) return;
    const ghosts = [], points = this.rowPoints(def, from, g), ruins = on('onRuins');
    // one building near its own ruins stands on them, wherever on them the pointer is
    if (ruins && points.length === 1) { const w = ruinAt(sim, mode.def, g.x, g.z, padSize(def) / 2 + 2); if (w && this.knows(w.x, w.z)) points[0] = { x: w.x, z: w.z }; }
    for (const s of points) {
      const r = sim.canPlace(game.me, mode.def, s.x, s.z) || { ok: false, reason: 'Ground is blocked', x: s.x, z: s.z };
      if (ghosts.some(o => o.x === r.x && o.z === r.z)) continue;
      const way = r.ok ? siteInWay(sim, game.me, mode.def, r.x, r.z, { crew: ui.selection }) : null;        // whoever's plan it is in
      ghosts.push({ def: mode.def, x: r.x, z: r.z, rot: on('turnBuilding') ? mode.rot || 0 : 0, ok: r.ok && !way, reason: way ? (way.batch ? WAITS(this.game.hud?.planned() ? 'Done' : 'Cancel') : 'Already in the plan') : r.reason || '', way, ruins: ruins && r.ok ? this.ruinsAt(mode.def, r) : 0 });
    }
    ui.ghosts = ghosts; this.doors(ghosts);
  }
  /** A factory in the hand shows where its units come out, and whether they can. */
  doors(ghosts, site = null) { if (on('turnBuilding')) for (const g of ghosts) if (DEFS[g.def]?.factory) g.exit = exitOf(this.game.sim, this.game.me, g, { row: ghosts, site }); }

  /** The way the next building looks. */
  get rot() { return on('turnBuilding') ? this.quarter : 0; }
  /** A quarter to the right, or with -1 to the left, for the building in hand, a site that is being carried, or on glass the chosen one. False when there is none. */
  turnHand(step) {
    if (!on('turnBuilding')) return false;
    const { ui, hud } = this.game, { mode } = ui, touch = this.pointer.touch || !!hud?.touch;
    if (mode?.kind === 'build') {
      mode.rot = turned(mode.rot, step); if (!mode.moving) this.quarter = mode.rot;
      this.ghostKey = ''; if (touch && !this.press) this.show();
    } else if (!this.plan.turn(this.press, step)) return false;
    this.sound('click'); if (touch) this.buzz(); return true;
  }
  /** No finger holds the building: it shows itself for a moment, in the middle of the free field and where it fits, or where its site is. */
  show() {
    const { world, hud, ui } = this.game, { mode } = ui, x = world.rig.width / 2, y = hud?.middle?.() ?? world.rig.height / 2; this.peek = now() + PEEK;
    if (mode.moving) { this.plan.stand(mode.moving, mode.rot); return; }
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { this.ghostKey = ''; this.layGhosts(null, x + dx * 70, y + dy * 70); if (ui.ghosts[0]?.ok) return; }
  }
  /** How much of this building already stands there, in ruins the player knows of. */
  ruinsAt(def, { x, z }) { const w = ruinAt(this.game.sim, def, x, z); return w && this.knows(x, z) ? ruinShare(def, w) : 0; }
  /** A building in hand that helps its neighbours, held on one it helps: ghosts on all the sides that bring it its full bonus. True when it was held on one. */
  layRing(def, p, sx, sy, g) {
    const { sim, me, ui, world } = this.game, { mode } = ui; if (!def.adj || !on('ringIt')) return false;
    const under = (x, y, ground) => targetAt(sim, me, def, world.rig?.ray(x, y), ground), t = under(sx, sy, g); if (!t) return false;
    if (p?.moved && !this.pointer?.touch) { const a = under(p.x0, p.y0, p.ground); if (a?.x !== t.x || a.z !== t.z) return false; }        // a row that is dragged over it. On the same building the hand has only slipped
    const [who] = buildersFor(this.game, def.id), last = who?.orders.findLast(o => o.type === 'build'), r = ring(sim, me, def, t, last || who || t), ghost = { def: def.id, rot: on('turnBuilding') ? mode.rot || 0 : 0 };
    ui.ghosts = r.sites.length ? r.sites.map(s => ({ ...ghost, ...s, ok: true, reason: '', way: null })) : [{ ...ghost, x: t.x, z: t.z, ok: false, reason: r.why, way: null }];
    this.round = r.sites.length ? { ...r, t } : null; return true;
  }
  rowPoints(def, a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    if (def.onSeam && len > 6) {
      // seams within reach of the drawn line, in the order the line meets them
      return this.game.sim.map.seams.map(s => {
        const t = clamp(((s.x - a.x) * dx + (s.z - a.z) * dz) / (len * len), 0, 1);
        return { x: s.x, z: s.z, t, d: Math.hypot(a.x + dx * t - s.x, a.z + dz * t - s.z) };
      }).filter(s => s.d < 12).sort((p, q) => p.t - q.t).slice(0, ROW_LIMIT);
    }
    const step = padSize(def), alongX = Math.abs(dx) >= Math.abs(dz), n = Math.min(ROW_LIMIT, 1 + Math.floor(Math.max(Math.abs(dx), Math.abs(dz)) / step));
    const out = [];
    for (let i = 0; i < n; i++) out.push(alongX ? { x: a.x + Math.sign(dx) * i * step, z: a.z } : { x: a.x, z: a.z + Math.sign(dz) * i * step });
    return out;
  }
  /** The button came up: order every good site, in the order it was drawn. */
  placeGhosts(p) {
    const { game } = this, { ui } = game, mode = ui.mode; if (mode?.kind !== 'build') return;
    if (mode.moving) { this.plan.drop(p); return; }
    this.ghostKey = ''; this.layGhosts(p, p.x, p.y);
    const who = ids(buildersFor(game, mode.def)); let good = ui.ghosts.filter(g => g.ok);
    // clicking the same type on its own unfinished site means "help with that one": let the simulation judge
    if (!good.length && ui.ghosts.length === 1 && this.unfinished(ui.ghosts[0])) good = ui.ghosts;
    if (!good.length || !who.length) { this.sound('deny'); game.hud?.notify(ui.ghosts[0]?.reason || 'Nobody selected can build that', 'warn'); return; }
    // a builder with something still to build, begun or not, adds this to its plan. Stop, or any other order, clears the plan.
    // Without that switch he only finishes the site he has begun; one he is still walking to is replaced
    const plans = id => { const { orders } = game.sim.unit(id); return on('buildPlan') ? orders.some(o => o.type === 'build') : orders[0]?.type === 'build' && game.sim.unit(orders[0].site)?.built < 1; };
    const busy = this.queueing ? [] : who.filter(plans), free = who.filter(id => !busy.includes(id)), stays = on('planStays'); let any = false; if (stays && this.plan) this.plan.kept = true;
    for (const [units, later] of [[free, this.queueing], [busy, true]]) {
      let queue = later;
      if (units.length) for (const g of good) if (game.issue({ type: 'build', units, def: g.def, x: g.x, z: g.z, rot: g.rot, queue, ...(on('onRuins') && { ruins: true }), ...(stays && { keep: true }) })) { any = true; queue = true; }
    }
    this.ghostKey = '';
    if (any) { this.sound('build'); if (this.pointer.touch) this.buzz(); this.usedMode(this.queueing); if (busy.length && !free.length && !game.hud?.keepsBuilding) { const n = game.sim.unit(busy[0]).orders.filter(o => o.type === 'build').length; game.hud?.notify(`Added to the plan: ${n} to build`); } } else { this.sound('deny'); game.hud?.notify('That site was refused', 'warn'); }
  }

  unfinished(g) { return this.game.sim.unitsOf(this.game.me).some(u => u.built < 1 && u.def.id === g.def && Math.hypot(u.x - g.x, u.z - g.z) < padSize(u.def) / 2); }

  // ---------------------------------------------------------------- wheel and trackpad
  wheel(e) {
    e.preventDefault();
    if (!this.live || this.game.rig?.playing) return;
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1, dx = e.deltaX * unit, dy = e.deltaY * unit, { rig } = this.game;
    const { zoomSpeed = 1, zoomToPointer = true } = this.game.settings || {}, zx = zoomToPointer ? e.clientX : rig.width / 2, zy = zoomToPointer ? e.clientY : rig.height / 2, zoom = v => rig.zoomAt(v * zoomSpeed, zx, zy);
    if (e.ctrlKey) zoom(clamp(dy * 6, -160, 160));                                           // pinch on a trackpad arrives as ctrl + small steps
    else if (Math.abs(dx) > Math.abs(dy) * 1.2) rig.panPixels(-dx, 0);                       // two fingers sideways
    else { zoom(clamp(dy, -240, 240)); if (dx && !e.shiftKey) rig.panPixels(-dx * 0.5, 0); }
  }

  // ---------------------------------------------------------------- touch
  touchDown(e) {
    e.preventDefault();
    if (!this.live) return;
    if (e.isPrimary && this.touches.size) this.letGo();        // the first finger on the glass: any other on the list is a ghost
    this.capture(e); this.pointer.touch = true;
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    clearTimeout(this.holdTimer);
    if (this.touches.size === 2) { this.press = null; this.game.ui.drag = null; this.pinch = this.pinchState(); return; }
    if (this.touches.size > 2) return;
    this.oneFinger(e);
  }
  oneFinger(e) {
    this.peek = 0; const p = this.press = { id: e.pointerId, button: 0, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false, kind: 'finger', t0: now() };
    if (this.game.ui.mode) { p.ground = this.game.world.groundAt(p.x, p.y); const m = this.game.ui.mode; p.kind = m.kind === 'build' ? 'row' : m.order === 'reclaim' ? 'area' : 'finger'; if (m.moving && same(this.plan.at(p.x, p.y), m.moving)) { p.aiming = true; p.hold = this.plan.hold(m.moving, p.ground); return; } }      // the finger is on the site itself: it comes along
    if (p.kind === 'area' || (this.game.ui.mode && p.kind !== 'row')) return;
    this.holdTimer = setTimeout(() => {
      if (this.press !== p || p.moved || !this.live) return;
      if (p.kind === 'row') { p.aiming = true; this.buzz(); return; }        // now the site follows the finger; until then a drag moves the view
      const way = this.ways.at(p.x0, p.y0); p.held = now(); if (way) { this.ways.grab(p, way); this.buzz(); this.sound('click'); return; }      // the same for a waypoint
      p.kind = 'select'; this.game.ui.drag = { x0: p.x0, y0: p.y0, x1: p.x, y1: p.y };
      this.buzz(); this.sound('box');
    }, this.game.settings?.hold || 360);
  }
  buzz() { if (this.game.settings?.buzz !== false) try { navigator.vibrate?.(12); } catch { /* not allowed */ } }
  /** The phone's own list of fingers is the truth. When ours is longer, some were taken away in silence. */
  countFingers(e) {
    const real = [...e.touches].filter(t => t.target === this.canvas); if (this.touches.size <= real.length) return;
    const ghosts = [...this.touches].map(([id, f]) => ({ id, d: Math.min(...real.map(t => Math.hypot(t.clientX - f.x, t.clientY - f.y))) })).sort((a, b) => b.d - a.d).slice(0, this.touches.size - real.length);
    for (const g of ghosts) this.touches.delete(g.id);
    this.pinch = this.touches.size >= 2 ? this.pinchState() : null;
    if (this.press && !this.touches.has(this.press.id)) { clearTimeout(this.holdTimer); this.press = null; this.game.ui.drag = null; }
    const [id, f] = [...this.touches][0] || [];
    if (this.touches.size === 1 && !this.press) this.oneFinger({ pointerId: id, clientX: f.x, clientY: f.y });
  }
  touchMove(e) {
    const f = this.touches.get(e.pointerId); if (!f) return;
    f.x = e.clientX; f.y = e.clientY;
    if (this.touches.size >= 2) { this.movePinch(); return; }
    const p = this.press; if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y, far = Math.hypot(e.clientX - p.x0, e.clientY - p.y0); if (far > STILL) p.stir ??= now();
    if (!p.moved && far > TOUCH_DRAG) { p.moved = true; if (p.kind === 'finger' && this.facing.rests(p)) this.facing.grab(p); else if (p.kind === 'finger' || (p.kind === 'row' && !p.aiming)) { p.kind = 'pan'; clearTimeout(this.holdTimer); } }
    p.x = e.clientX; p.y = e.clientY;
    const pull = this.game.settings?.dragSpeed || 1;
    if (p.kind === 'pan') this.game.rig.panPixels(dx * pull, dy * pull);
    else if (p.kind === 'select') this.game.ui.drag = { x0: p.x0, y0: p.y0, x1: p.x, y1: p.y };
    else if (p.kind === 'row') p.ground = this.game.world.groundAt(p.x, p.y);    // on touch the ghost follows the finger, no rows
  }
  touchUp(e, cancelled) {
    this.clock = e.timeStamp || now();
    clearTimeout(this.holdTimer);
    const known = this.touches.delete(e.pointerId);
    if (this.pinch) {
      this.squareUp();
      this.pinch = this.touches.size >= 2 ? this.pinchState() : null;
      if (this.touches.size === 1) { const [id, f] = [...this.touches][0]; this.press = { id, button: 0, x0: f.x, y0: f.y, x: f.x, y: f.y, moved: true, kind: 'pan' }; }   // the finger that stays goes on dragging
      return;
    }
    const p = this.press; if (!known || !p || p.id !== e.pointerId) return;
    if (cancelled || !this.live) { this.press = null; this.game.ui.drag = null; return; }
    if (p.kind === 'finger') { this.press = null; this.tap(p.x, p.y); }
    // held long enough for a box, but never drew one: a slow tap. A thumb that rested longer than that meant nothing
    else if ((p.kind === 'select' || p.kind === 'way') && !p.moved) { this.press = null; this.game.ui.drag = null; if (now() - p.held < REST) this.tap(p.x, p.y); }
    else if (p.kind === 'row') { p.moved = false; this.finishPress(p); if (this.game.ui.ghosts.length) this.game.ui.ghosts = []; }
    else this.finishPress(p);
  }
  pinchState() { const [a, b] = [...this.touches.values()]; return { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, a: Math.atan2(b.y - a.y, b.x - a.x), twist: 0, turning: false }; }
  movePinch() {
    const was = this.pinch, is = this.pinchState(), { rig } = this.game; if (!was) { this.pinch = is; return; }
    rig.panPixels(is.x - was.x, is.y - was.y);
    if (this.game.settings?.turn !== false) {                    // before the zoom, whose hold on the ground under the fingers a turn would end
      const turn = Math.atan2(Math.sin(is.a - was.a), Math.cos(is.a - was.a)); is.twist = was.twist + turn; is.turning = was.turning || Math.abs(is.twist) > TWIST;
      if (was.turning) rig.rotate(turn);
    }
    const step = Math.log(was.d / is.d) * PINCH_GAIN;
    if (Math.abs(step) > 0.4) rig.zoomAt(step * (this.game.settings?.zoomSpeed || 1), is.x, is.y);
    this.pinch = is;
  }
  /** Nearly north when the fingers leave means north. */
  squareUp() { if (this.pinch.turning) this.toNorth(); }
  /** One finger, no travel: run the mode, select what is yours, or give the sensible order. */
  tap(sx, sy) {
    const { game } = this;
    if (game.hud?.tapAway?.()) return;                         // something was open over the field: this tap closed it
    if (this.hurries(sx, sy, 'tap')) return;
    if (game.ui.mode) { this.runMode(sx, sy); return; }
    if (this.plan.tap(sx, sy)) return;
    const id = this.pick(sx, sy), unit = id && game.sim.unit(id), mine = ownSelected(game);
    const verb = mine.length ? contextVerb(game, mine, targetOf(game, id)) : null;
    const helps = unit && unit.owner === game.me && (verb === 'repair' || (verb === 'guard' && isFactory(unit) && mine.every(u => u.def.build)));
    // with a factory selected a tap on fighters sends its new units to them. The flag is there already: then the tap selects, as ever
    const joins = verb === 'rally' && fighter(flagTarget(game, id)) && !mine.some(f => f.rally?.on?.includes(id));
    if (mine.length && verb && (!unit || unit.owner !== game.me || helps || joins) && !(unit && verb === 'move' && unit.owner !== game.me)) { this.contextAt(sx, sy); return; }
    this.click(sx, sy);
  }

  // ---------------------------------------------------------------- keyboard
  /** The Latin letter on the key cap, or the physical key when another alphabet is active. */
  letter(e) {
    if (/^[a-z]$/i.test(e.key)) return e.key.toUpperCase();
    return /^Key[A-Z]$/.test(e.code) ? e.code[3] : '';
  }

  keyDown(e) {
    const { game } = this, { ui, hud, rig } = game;
    if (e.key === 'Shift') this.shift = true;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return;
    if (rig?.playing) {
      if (e.key === ' ' || e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); this.skipFilm(); }
      if (e.key === 'F10') { e.preventDefault(); game.openMenu(); }
      return;
    }
    if (!this.live) return;
    // let the truce dialog keep Tab and Enter for people who play from the keyboard
    if (e.target?.closest?.('.hud-choice') && ['Tab', 'Enter', ' '].includes(e.key)) return;

    // and the first Tab leads into it
    const answer = e.key === 'Tab' && document.querySelector('.hud-choice .ch-card');
    if (answer) { e.preventDefault(); answer.focus(); return; }

    const key = e.key, code = e.code, digit = /^(Digit|Numpad)([0-9])$/.exec(code), letter = this.letter(e);
    const take = () => { e.preventDefault(); return true; };
    if (key === 'Alt') { if (!this.alt) { this.alt = true; this.altAt = now(); this.altSpent = this.press?.kind === 'pan' && on('mouseTurn'); } take(); return; }
    if (key.startsWith('Arrow')) { this.held.add(key); take(); return; }
    if (key === 'Escape') { take(); if (!e.repeat && !this.escape()) game.openMenu(); return; }
    if (key === 'F10') { take(); if (!e.repeat) game.openMenu(); return; }
    if (digit && digit[1] === 'Digit' && digit[2] !== '0') {
      if ((e.ctrlKey || e.metaKey || e.shiftKey) && !e.altKey) this.setGroup(+digit[2]); else this.recallGroup(+digit[2]);
      take(); return;
    }
    if (e.ctrlKey || e.metaKey) return;                                       // leave the browser its shortcuts
    if (key === ',' || (code === 'Comma' && !letter)) { this.held.add('turnLeft'); take(); return; }
    if (key === '.' || (code === 'Period' && !letter)) { this.held.add('turnRight'); take(); return; }
    if (e.repeat) { if ([' ', 'Tab'].includes(key)) take(); return; }
    if (key === '+' || key === '=' || code === 'NumpadAdd') { this.stepSpeed(1); take(); return; }
    if (key === '-' || key === '_' || code === 'NumpadSubtract') { this.stepSpeed(-1); take(); return; }
    if (key === 'Home') { this.resetView(); take(); return; }
    if (key === 'Tab') { this.nextIdle(e.shiftKey ? -1 : 1); take(); return; }
    if (key === ' ') { take(); hud?.jumpToAlert(); return; }
    if (code === 'Backquote' && ((e.shiftKey && hud?.toggleToolkit()) || hud?.toggleCheats())) { take(); return; }        // the key left of 1, whatever is printed on it
    if (!letter) return;
    if (hud?.buildKey(letter, e.shiftKey)) { take(); return; }                  // the build list is open and owns the letters
    if (actionOf(letter) === 'repair' && this.turnHand(e.shiftKey ? -1 : 1)) { take(); return; }        // nothing can be repaired with a building in the hand, so its letter turns it
    if (this.command(actionOf(letter))) take();
  }

  command(action) {
    const { game } = this, { ui, hud } = game, c = capabilities(ownSelected(game));
    switch (action) {
      case 'attackMove': if (c.armed) this.order('attackMove'); return c.armed > 0;
      case 'shell': {
        if (!on('shellPlace')) return false;
        if (c.guns) this.order('shell'); else if (c.count) { this.sound('deny'); hud?.notify(shellWhy([]), 'warn'); }
        return true;
      }
      case 'move': if (c.mobile) this.order('move'); else if (c.factories) this.order('rally'); return true;
      case 'patrol': if (c.mobile) this.order('patrol'); return true;
      case 'guard': if (c.mobile) this.order('guard'); return true;
      case 'reclaim': if (c.reclaimers) this.order('reclaim'); return true;
      case 'repair': if (c.builders) this.order('repair'); return true;
      case 'capture': if (!on('capture')) return false; if (c.takers) this.order('capture'); return true;
      case 'stop': this.stopSelected(); return true;
      case 'breach': this.armBreach(); return true;
      case 'upgrade': this.toggleUpgrade(); return true;
      case 'repeat': this.toggleRepeat(); return true;
      case 'pause': this.togglePause(); return true;
      case 'destruct': this.selfDestruct(); return true;
      case 'build': hud?.toggleBuild(); return true;
      case 'marshal': this.selectMarshal(); return true;
      case 'factory': this.nextFactory(); return true;
      case 'ranges': ui.showRanges = !ui.showRanges; hud?.notify(ui.showRanges ? 'Range rings on' : 'Range rings off'); return true;
      case 'relations': hud?.toggleRelations(); return true;
      case 'map': hud?.toggleMap(); return true;
    }
    return false;
  }

  keyUp(e) {
    if (e.key === 'Shift') { this.shift = false; if (this.modeUsed && !this.chain) this.setMode(null); }
    if (e.key === 'Alt') { this.alt = false; this.game.ui.alt = false; this.endTurn(); e.preventDefault(); }
    if (e.key?.startsWith('Arrow')) this.held.delete(e.key);
    if (e.key === ',' || e.code === 'Comma') this.held.delete('turnLeft');
    if (e.key === '.' || e.code === 'Period') this.held.delete('turnRight');
  }

  /** Esc peels one layer at a time. True when there was something to close. */
  escape() {
    const { ui, hud } = this.game;
    if (this.press) { this.endTurn(); this.press = null; ui.drag = null; if (ui.mode) this.setMode(null); return true; }
    if (hud?.shutMap()) return true;
    if (ui.mode) { this.setMode(null); return true; }
    if (this.plan.chosen) { this.plan.choose(null); return true; }
    return !!hud?.escape();
  }

  armBreach() {
    const { game } = this, u = capabilities(ownSelected(game)).breach;
    if (!u) return;
    const left = u.cooldown?.breach || 0;
    if (left > 0) { this.sound('deny'); game.hud?.notify(`Breach shot is charging: ${Math.ceil(left)} s`, 'warn'); return; }
    const need = ABILITIES.breach.power;
    if (game.sim.players[game.me].power < need) { this.sound('deny'); game.hud?.notify(`The breach shot needs ${need.toLocaleString('en')} power in store`, 'warn'); return; }
    this.setMode(game.ui.mode?.kind === 'ability' ? null : { kind: 'ability', ability: 'breach' });
  }

  setGroup(n) {
    const { game } = this, who = ownSelected(game).map(u => u.id); if (!who.length) return;
    game.ui.groups[n] = who; game.hud?.notify(`Group ${n} set: ${who.length} ${who.length === 1 ? 'unit' : 'units'}`); this.sound('group_set');
  }
  recallGroup(n, jump = false) {
    const { game } = this, who = (game.ui.groups[n] || []).filter(id => game.sim.unit(id)?.owner === game.me); game.ui.groups[n] = who;
    if (!who.length) { game.hud?.notify(say(`Group ${n} is empty`, `Group ${n} is empty. Ctrl+${n} sets it`)); this.sound('empty'); return; }
    const twice = jump || (this.lastGroup.n === n && now() - this.lastGroup.t < DOUBLE + 120); this.lastGroup = { n, t: now() };
    game.select(who); this.setMode(null); this.sound('select');
    if (twice) this.jumpToUnits(who.map(id => game.sim.unit(id)));
  }
  jumpToUnits(units) {
    if (!units.length) return;
    const x = units.reduce((s, u) => s + u.x, 0) / units.length, z = units.reduce((s, u) => s + u.z, 0) / units.length;
    // a scattered group: go to the unit nearest its middle rather than to empty ground
    const u = units.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a));
    this.lookAt(u.x, u.z);
  }
  /**
   * Glide to a spot, and put it in the middle of the ground the panels leave free rather than behind them.
   * tall: the height of what stands there. A giant is seen from far enough back to show his head.
   */
  lookAt(x, z, { dist = Math.min(this.game.rig.dist, 130), ms = 260, tall = 0 } = {}) {
    const { rig, hud, sim } = this.game; dist = Math.max(dist, tall * 3);
    const { o, d } = rig.restingRay(rig.width / 2, hud.middle() + tall / dist * rig.height / 2), t = (sim.map.heightAt(rig.x, rig.z) - o.y) / d.y;
    const down = ((o.x + d.x * t - rig.x) * Math.sin(rig.yaw) + (o.z + d.z * t - rig.z) * Math.cos(rig.yaw)) * dist / rig.dist;
    rig.jumpTo(x - Math.sin(rig.goal.yaw) * down, z - Math.cos(rig.goal.yaw) * down, dist, ms);
  }

  selectMarshal(jump = false) {
    const { game } = this, u = game.sim.unitsOf(game.me).find(isMarshal); if (!u) return;
    const twice = jump || now() - this.lastMarshal < DOUBLE + 120; this.lastMarshal = now();
    game.select([u.id]); this.setMode(null); this.sound('select');
    if (twice) this.lookAt(u.x, u.z);
  }
  nextIdle(step = 1) {
    const { game } = this, list = game.sim.unitsOf(game.me).filter(isIdleEngineer);
    if (!list.length) { game.hud?.notify('No idle engineers'); this.sound('empty'); return; }
    this.idleTurn = (this.idleTurn + step + list.length * 2) % list.length; const u = list[this.idleTurn];
    game.select([u.id]); this.setMode(null); this.lookAt(u.x, u.z); this.sound('select');
  }
  nextFactory() {
    const { game } = this, list = game.sim.unitsOf(game.me).filter(isFactory);
    if (!list.length) { game.hud?.notify('No factories yet'); this.sound('empty'); return; }
    this.factoryTurn = (this.factoryTurn + 1) % list.length; const u = list[this.factoryTurn];
    game.select([u.id]); this.setMode(null); this.lookAt(u.x, u.z); this.sound('select');
  }
  stepSpeed(d) {
    const { game } = this;
    if (game.paused) { if (d > 0) game.setPaused(false); return; }
    let i = SPEEDS.indexOf(game.speed); if (i < 0) i = 1;
    game.setSpeed(SPEEDS[clamp(i + d, 0, SPEEDS.length - 1)]);
  }
  northUp() { const { rig } = this.game, yaw = rig.goal.yaw; rig.rotate(Math.atan2(Math.sin(-yaw), Math.cos(-yaw))); }
  resetView() {
    const { game } = this, { rig } = game, u = ownSelected(game)[0] || game.sim.unitsOf(game.me).find(isMarshal);
    this.northUp();                                            // the short way, however many times it went round
    if (u) this.lookAt(u.x, u.z, { dist: 90, ms: 320 });
  }
  /** A film breaks in on a battle: what was pressed in its first moments was still meant for the battle. */
  skipFilm() { const { film, rig } = this.game; if (film && film.name !== 'intro' && film.t < 1.5) return; rig?.skip?.(); }
  sound(name) { this.game.audio?.ui?.(name); }

  // ---------------------------------------------------------------- each frame
  update(dt) {
    if (!(dt >= 0)) dt = 0;
    const { game } = this, { ui, rig } = game;
    ui.alt = this.alt && !this.altSpent && (!on('mouseTurn') || now() - this.altAt > RINGS_AFTER);
    ui.plans = on('allPlans') && this.live && !rig?.playing && (this.shift || ui.mode?.kind === 'build' || !!this.plan.lifted);
    if (!this.live || rig?.playing) { if (ui.hover) ui.hover = 0; this.taking = null; ui.aim = null; this.ways.hover = null; if (this.press?.kind === 'way' || this.press?.kind === 'face') this.press = null; this.ways.update(); this.facing.update(); this.drawOverlay(); return; }
    this.moveCamera(dt);
    if (ui.mode && !modeFits(capabilities(ownSelected(game)), ui.mode)) this.setMode(null);
    this.ghostWait -= dt; this.hoverWait -= dt;
    if (ui.mode?.kind === 'build') this.updateGhosts(); else if (this.press?.kind === 'site' && this.press.moved) this.plan.carry(this.press); else if (ui.ghosts.length) ui.ghosts = [];
    if (this.press?.kind === 'way' && this.press.moved) this.ways.carry(this.press);
    if (this.hoverWait <= 0) { this.hoverWait = HOVER_EVERY; this.updateHover(); }
    this.plan.update(); this.ways.update(); this.facing.update(); this.takeAim(); this.drawOverlay();
  }
  /** Where the shells would fall if the player clicked now, for the ground to show it (render/overlays.js). A finger covers the place, so there it shows once the order is given. */
  takeAim() {
    const { ui, world, sim, me } = this.game, p = this.pointer; ui.aim = null; if (ui.mode?.order !== 'shell' || !p.over || !p.inside || p.touch) return;
    const at = targetOf(this.game, ui.hover), g = at?.unit || at?.wreck || world.groundAt(p.x, p.y), guns = ownSelected(this.game).filter(canShell); if (!g) return;
    const r = fallOf(sim, me, guns, g.x, g.z); ui.aim = { x: g.x, z: g.z, r, why: shellWhy(guns, g.x, g.z), who: bystander(sim, me, g.x, g.z, r) };
  }

  moveCamera(dt) {
    const { rig, settings } = this.game, k = this.held, p = this.pointer;
    let x = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0), z = (k.has('ArrowDown') ? 1 : 0) - (k.has('ArrowUp') ? 1 : 0);
    const free = p.inside && p.over && !p.touch && this.press?.kind !== 'pan' && this.press?.kind !== 'face';
    if (settings?.edgePan !== false && free) {
      if (p.x <= EDGE) x -= 1; else if (p.x >= innerWidth - 1 - EDGE) x += 1;
      if (p.y <= EDGE) z -= 1; else if (p.y >= innerHeight - 1 - EDGE) z += 1;
    }
    if (x || z) rig.pan(clamp(x, -1, 1), clamp(z, -1, 1), dt * (settings?.panSpeed || 1));
    const turn = (k.has('turnLeft') ? 1 : 0) - (k.has('turnRight') ? 1 : 0);
    if (turn) rig.rotate(turn * TURN * dt);
  }

  updateHover() {
    const { game } = this, { ui } = game, p = this.pointer;
    const free = p.over && p.inside && !p.touch && !this.press, id = free ? this.pick(p.x, p.y) : 0;
    ui.hover = id; this.ways.hover = !free ? null : ui.mode ? this.ways.closes(p.x, p.y) : this.ways.at(p.x, p.y);
    this.plan.hover = free && !ui.mode && !this.ways.hover ? this.plan.at(p.x, p.y, id) : null;
    this.plan.waits = free && !ui.mode && !this.ways.hover && !this.plan.hover ? this.plan.looseAt(p.x, p.y, id) : null;
    this.setCursor(this.cursorFor(id)); this.taking = on('capture') ? this.takeNote(id) : null;
  }
  cursorFor(id) {
    const { game } = this, mode = game.ui.mode, target = targetOf(game, id);
    if (this.press?.kind === 'pan') return this.press.turning ? 'turn' : 'pan';
    if (this.press?.kind === 'way' || (this.ways.hover && !mode && !id) || this.plan.hover || (this.press?.kind === 'site' && !this.press.moved)) return 'grab';
    if (mode?.kind === 'build' || this.plan.lifted) return game.ui.ghosts.some(g => g.ok) ? 'build' : 'blocked';
    if (this.plan.waits && this.plan.onlyBuilders()) return 'build';
    if (mode?.kind === 'ability') return 'ability';
    if (mode?.kind === 'put') return 'build';
    if (mode) {
      if (mode.order === 'attackMove' && target?.kind === 'unit' && target.unit.owner !== game.me) return 'attack';
      if ((mode.order === 'guard' || mode.order === 'repair') && target?.kind !== 'unit' || (mode.order === 'shell' && game.ui.aim?.why)) return 'blocked';
      if (mode.order === 'capture') return target?.kind === 'unit' && !whyNotTake(game.sim, game.me, target.unit) ? 'capture' : 'blocked';
      return mode.order;
    }
    if (!target) return 'none';
    const verb = contextVerb(game, ownSelected(game), target);
    if (verb && verb !== 'move' && (verb !== 'rally' || flagTarget(game, id))) return verb;
    return target.kind === 'unit' ? 'select' : 'none';
  }
  /** Beside the pointer: what a click would take over and how long that takes, or why not when that is what was asked for. */
  takeNote(id) {
    const { game } = this, t = id && game.sim.unit(id), asked = game.ui.mode?.order === 'capture', mine = t ? ownSelected(game) : [];
    if (!t || !(asked || (!game.ui.mode && contextVerb(game, mine, { kind: 'unit', unit: t, id }) === 'capture'))) return null;
    const why = whyNotTake(game.sim, game.me, t), crew = mine.filter(takes);
    return why || !crew.length ? { main: why, sub: '', bad: true } : { main: `Take over ${t.def.name}`, sub: `About ${Math.round(takeTime(t.def) / takeSpeed(crew))} s of work`, bad: false };
  }
  setCursor(name) { if (this.cursor !== name) { this.cursor = name; this.canvas.style.cursor = CURSOR[name] || 'default'; } }

  /** The selection box, the reclaim circle and the line of text beside the pointer. */
  drawOverlay() {
    const { game } = this, { ui, world } = game, d = ui.drag, p = this.press;
    setHidden(this.box, !d);
    if (d) {
      const b = this.box.style;
      b.transform = `translate(${Math.min(d.x0, d.x1)}px, ${Math.min(d.y0, d.y1)}px)`; b.width = Math.abs(d.x1 - d.x0) + 'px'; b.height = Math.abs(d.y1 - d.y0) + 'px';
    }
    const r = p?.kind === 'area' ? this.areaRadius(p) : 0;
    if (r > 0) {
      let path = '';
      for (let i = 0; i <= 40; i++) {
        const a = i / 40 * Math.PI * 2, x = p.ground.x + Math.cos(a) * r, z = p.ground.z + Math.sin(a) * r, q = world.project(x, game.sim.map.heightAt(x, z) + 0.4, z);
        if (!q.behind) path += `${path ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
      }
      this.ringPath.setAttribute('d', path); this.ringOn = true;
    } else if (this.ringOn) { this.ringPath.setAttribute('d', ''); this.ringOn = false; }
    this.drawNote(r);
  }

  drawNote(radius) {
    const { ui, sim } = this.game, mode = ui.mode, hand = mode?.kind === 'build' ? mode.def : this.plan.lifted?.def, p = this.press && this.press.kind !== 'pan' ? this.press : this.pointer;
    let main = '', sub = '', bad = false;
    if (radius > 0) {
      let alloy = 0, n = 0; const g = this.press.ground;
      for (const w of sim.wrecks.values()) if (Math.hypot(w.x - g.x, w.z - g.z) <= radius && this.knows(w.x, w.z)) { alloy += w.alloy; n++; }
      main = n ? `${n} ${n === 1 ? 'wreck' : 'wrecks'}, ${Math.round(alloy)} alloy` : 'No wrecks here'; bad = !n;
    } else if (hand && ui.ghosts.length) {
      const good = ui.ghosts.filter(g => g.ok).length, name = DEFS[hand]?.name || '';
      const round = mode && !mode.moving && this.round; main = round ? ringText(DEFS[hand], round) : ui.ghosts.length > 1 ? `${name} x ${good}` : name;
      bad = !good; sub = bad ? ui.ghosts[0].reason : [ruinsNote(ui.ghosts.filter(g => g.ok)), this.neighbourNote(DEFS[hand], ui.ghosts)].filter(Boolean).join('. ');
    } else if (this.plan.waits && this.plan.mayTake) {
      const { sites } = this.plan.waits; main = sites.length > 1 ? `Plan of ${sites.length}` : `Plan: ${DEFS[sites[0].def].name}`;
      sub = this.plan.onlyBuilders() ? 'Its builder is lost. Right-click takes it over' : 'Its builder is lost. Right-click it with another one';
    }
    else if (this.taking && !this.pointer.touch && (mode?.order === 'capture' || !mode)) ({ main, sub, bad } = this.taking);
    const shut = bad || !hand ? 0 : ui.ghosts.filter(g => g.ok && g.exit === 'blocked').length; if (shut) sub = [ui.ghosts.length > 1 ? `${shut} of the exits ${shut > 1 ? 'are' : 'is'} blocked` : 'Its exit is blocked', sub].filter(Boolean).join('. ');
    if (this.peek > now()) main = '';
    const phone = !!this.game.hud?.phone; if (phone && radius <= 0 && !sub) main = '';      // there the line at the bottom has the name
    setHidden(this.note, !main);
    if (!main) return;
    setText(this.noteMain, main); setText(this.noteSub, sub); setHidden(this.noteSub, !sub); setClass(this.note, 'bad', bad);
    const wide = on('ringIt') || on('planStays') ? Math.max(main.length * 7.6, sub.length * 7) + 24 : 0;              // about, which is enough to keep their long lines on the screen
    if (phone) { setAttr(this.note, 'data-flip', null); this.note.style.transform = `translate(${Math.round(clamp(p.x, Math.min(innerWidth / 2, Math.max(100, wide / 2)), Math.max(innerWidth / 2, innerWidth - Math.max(100, wide / 2))))}px, ${Math.round(Math.max(p.y - 58, 150))}px) translate(-50%, -100%)`; return; }      // over the finger, not under it
    const long = wide > 190 && p.x > innerWidth - wide - 24, flip = long || p.x > innerWidth - 220;
    setAttr(this.note, 'data-flip', long ? 'long' : flip ? 'left' : null);
    this.note.style.transform = `translate(${Math.round(p.x + (flip ? -18 : 20))}px, ${Math.round(Math.min(p.y + 16, innerHeight - 60))}px)${long ? ' translateX(-100%)' : ''}`;
  }

  /** What the building in hand would gain from the ones it touches, or they from it. */
  neighbourNote(def, ghosts) {
    if (on('ringIt')) {          // what is planned counts too, and several in hand count together. Asked five times a second, not every frame
      const key = `${def.id}|${ghosts.map(g => (g.ok ? `${g.x},${g.z}` : '')).join('|')}`, w = this.worth; if (w?.key === key && now() - w.at < 200) return w.text;
      const t = this.game.ui.mode && !this.game.ui.mode.moving ? this.round?.t : null, text = [t ? `Round the ${t.def.name}` : '', brings(this.game.sim, this.game.me, def, ghosts.filter(g => g.ok), { t, but: this.plan.lifted })].filter(Boolean).join('. ');
      this.worth = { key, at: now(), text }; return text;
    }
    if (ghosts.length !== 1 || !def?.footprint) return '';
    const me = { x: ghosts[0].x, z: ghosts[0].z, def }, { sim } = this.game, got = {}, given = new Set();
    for (const v of sim.unitsOf(this.game.me)) {
      if (!v.def.footprint || v.def.domain !== 'structure' || !touching(me, v)) continue;
      const to = v.def.adj && ADJACENCY[v.def.role], from = def.adj && ADJACENCY[def.role];
      if (to) for (const key in to) if (key !== 'max' && gains(def, key)) got[key] = Math.min(to.max, (got[key] || 0) + to[key]);
      if (from) for (const key in from) if (key !== 'max' && gains(v.def, key)) given.add(v.def.name);
    }
    return [...bonusText(def, got), ...(given.size ? [`Helps the ${[...given].join(' and the ')}`] : [])].join('. ');
  }

  dispose() {
    for (const f of this.off) f(); this.off = [];
    clearTimeout(this.holdTimer);
    this.overlay.remove(); this.canvas.style.cursor = '';
  }
}

/** A building that goes up on its own ruins. In a row: how many of them do. */
function ruinsNote(ghosts) {
  const old = ghosts.filter(g => g.ruins >= 0.01); if (!old.length) return '';
  return ghosts.length > 1 ? `${old.length} on old ruins` : `On its ruins, starts at ${Math.round(old[0].ruins * 100)}%`;
}

// How many wheel units one e-fold of finger spread is worth. CameraRig zooms by exp(0.0016 * delta).
const PINCH_GAIN = 625;
