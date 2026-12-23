// The hands on the direction of a march. The order itself is given the moment the button goes down, as ever; whoever keeps the
// button down and pulls says as well which way they are to stand when they are there. On glass the finger rests a moment on the
// place before it pulls, because a quick pull moves the view, and the order goes out when it lifts.
//
//   .begin(press, verb, had) an order was given with this press   .grab(press) the finger pulls   .update() each frame   .release(press)
//   ui.face = { x, z, face, len, type, spots } | null  is what the ground shows (render/facing-marks.js). x, z is where the hand pressed, and the arrow grows out of it
import { on } from '../features.js';
import { formation } from '../sim/formation.js';
import { sentTo, lineUp } from '../sim/facing.js';
import { WATER } from '../sim/map.js';
import { ownSelected, isMobile, ids } from './hud-commands.js';

const PULL = 20, FINGER = 30;        // pixels from the place before the pull means a direction. Back inside them it means none again
const FLICK = 140;                   // ms: a click made while the mouse flies on to the next thing is a click
const REST = 170;                    // ms a finger rests before its pull means a direction. Shorter than the hold that begins a box
const STEP = 0.02, AGAIN = 250;      // radians the direction changes before the places are worked out again, and ms after which they are anyway: the units walk on
const SHARE = 7;                     // working them out may take this part of the time: hundreds of units on a slow phone, and the marks follow the arrow a little later
const now = () => performance.now(), stands = u => u.def.domain !== 'air' || !!u.def.hover;        // an aeroplane has no way to stand and look

export class FaceHand {
  constructor(input) { this.input = input; this.game = input.game; this.game.ui.face = null; }
  get on() { return on('turnFormation'); }
  movers() { return ownSelected(this.game).filter(u => isMobile(u) && u.built >= 1); }

  /** `verb`: what a right click came to, or '' for a mode in the hand. `had`: the newest waypoint before it. Pressed on the group itself, a pull turns the group where it is. */
  begin(p, verb, had) {
    if (!this.on) return; const { sim } = this.game, who = this.movers(); if (!who.some(stands)) return;
    const way = Math.max(0, ...who.map(u => u.orders.at(-1)).filter(o => o && (o.type === 'move' || o.type === 'attackMove')).map(o => o.way || 0));
    const to = (verb ? verb === 'move' : way > had) ? sentTo(sim, this.game.me, way) : null;          // on an enemy or a wreck some only come along with the others: that is no march
    if (to) { this.start(p, to); p.way = way; return; }
    const id = (verb === 'guard' || verb === 'repair') && !this.input.queueing && this.input.pick(p.x0, p.y0); if (!id || who.length < 2 || !who.some(u => u.id === id)) return;
    const mid = k => who.reduce((s, u) => s + u[k], 0) / who.length; this.start(p, { x: mid('x'), z: mid('z'), type: 'move' }, this.game.world.groundAt(p.x0, p.y0)); p.turns = ids(who);
  }
  /** `from`: where the hand pressed. A group that turns where it is has its middle somewhere else, and which way the hand pulls has nothing to do with that. */
  start(p, { x, z, type }, from) { p.kind = 'face'; p.to = { x, z, type }; p.from = from || p.to; p.t0 ??= now(); }

  /** May this finger pull a direction out of the place it rests on? Only with Move or Attack-move in hand. */
  rests(p) {
    const { mode } = this.game.ui; if (!this.on || mode?.kind !== 'order' || (mode.order !== 'move' && mode.order !== 'attackMove') || (p.stir ?? now()) - p.t0 < REST || !p.ground || !this.movers().some(stands)) return false;
    const u = mode.order === 'attackMove' && this.game.sim.unit(this.input.pick(p.x0, p.y0)); return !u || u.owner === this.game.me;        // on somebody else it is an attack
  }
  grab(p) { this.start(p, { x: p.ground.x, z: p.ground.z, type: this.game.ui.mode.order }); this.input.buzz(); }

  // ---------------------------------------------------------------- while it is held
  /** Which way the hand has pulled from where it pressed, or null for none. On the level of that place, so that a hill behind it does not matter. */
  heading(p) {
    const { rig, world, sim } = this.game, { x, z } = p.from, y = Math.max(WATER, sim.map.heightAt(x, z)), a = world.project(x, y, z), far = a.behind ? Infinity : Math.hypot(p.x - a.x, p.y - a.y);
    if (!this.on || !p.moved || far < (this.input.pointer.touch ? FINGER : PULL) || now() - p.t0 < FLICK) return null;
    const { o, d } = rig.ray(p.x, p.y), t = d.y < -1e-3 ? (y - o.y) / d.y : 2000, dx = o.x + d.x * t - x, dz = o.z + d.z * t - z;
    return { face: Math.atan2(dx, dz), len: Math.hypot(dx, dz) };
  }
  spots(p, face) {
    const { sim, me } = this.game, { x, z } = p.to;
    if (p.way) { const to = sentTo(sim, me, p.way); return to && [...lineUp(sim, to, face)]; }
    const who = p.turns ? p.turns.map(id => sim.unit(id)).filter(u => u && !u.dead) : this.movers(), later = !p.turns && this.input.queueing;
    return who.length ? [...formation(sim, who, x, z, face, u => (later && u.orders.at(-1)) || u)] : null;
  }
  update() {
    const { ui } = this.game, p = this.input.press; if (p?.kind !== 'face') { ui.face = null; return; }
    const h = this.heading(p); if (!h) { ui.face = null; return; }
    const wait = now() - p.laid; if (!ui.face || wait > AGAIN || (wait > p.cost * SHARE && Math.abs(Math.atan2(Math.sin(h.face - ui.face.laid), Math.cos(h.face - ui.face.laid))) > STEP)) {
      const t = now(), spots = this.spots(p, h.face); if (!spots) { this.input.press = null; ui.face = null; return; }        // everybody it was meant for is gone, or on to something else
      p.laid = now(); p.cost = p.laid - t; ui.face = { x: p.from.x, z: p.from.z, type: p.to.type, laid: h.face, spots: spots.map(([u, s]) => ({ x: s.x, z: s.z, r: u.def.radius })) };
    }
    ui.face.face = h.face; ui.face.len = h.len;
  }
  release(p) {
    const { game, input } = this, h = this.heading(p); game.ui.face = null;
    if (p.way) { if (h && game.issue({ type: 'face', way: p.way, face: h.face })) input.sound('click'); return; }
    if (p.turns) { if (h && game.issue({ type: 'move', units: p.turns, x: p.to.x, z: p.to.z, face: h.face })) input.sound('order'); return; }
    // the finger lifts: now the order goes out, and the direction right behind it
    const had = game.sim.ways; input.runMode(p.x0, p.y0); if (h && game.sim.ways > had) game.issue({ type: 'face', way: game.sim.ways, face: h.face });
  }
}
