// Waypoints under the hand: the points on the ground that units were sent to, and the rally flags of factories. Take one and drag
// it, and everybody who still has it ahead goes to the new place; who has arrived stays (the simulation's 'reroute').
// The routes of the selection are the ones that can be taken. With nothing selected, Shift shows every route there is.
// With a mouse a point is simply dragged. On glass it is held until it lifts, because a quick pull moves the view.
//
//   .at(sx, sy)  .grab(press, point)  .carry(press) while it moves  .release(press)      .closes(sx, sy) the first point of a patrol being drawn
//   ui.way = { lit, held: { way, x, z } | null, all }  is what the ground shows (render/overlays.js)
import { on } from '../features.js';
import { WATER } from '../sim/map.js';
import { ownSelected, isMobile } from './hud-commands.js';

const REACH = 13, FINGER = 24, TALL = 4.4, CLOTH = 1.2;         // pixels a hand may miss by; and the flag in overlays.js: how high it is, and how far out the middle of its cloth

/** [{ way, x, z, flag, type }]: every waypoint these units have ahead of them, once, and the flags of the factories among them. */
export function pointsOf(units) {
  const out = new Map();
  for (const u of units) {
    for (const o of u.orders) if (o.way && !out.has(o.way)) out.set(o.way, { way: o.way, x: o.gx, z: o.gz, flag: false, type: o.type });
    if (u.rally?.way) out.set(u.rally.way, { way: u.rally.way, x: u.rally.x, z: u.rally.z, flag: true, type: 'rally' });
  }
  return [...out.values()];
}
/** Where the patrol of these units begins, or null: the oldest of its points. They may be anywhere on the round by now. alone: there is no second one yet. since: only points younger than this one count. */
export function patrolStart(units, since = 0) {
  let first = null; const all = new Set();
  for (const u of units) for (const o of u.orders) if (o.type === 'patrol' && o.way > since && !o.back) { all.add(o.way); if (!first || o.way < first.way) first = o; }
  return first && { way: first.way, x: first.gx, z: first.gz, flag: false, type: 'patrol', alone: all.size < 2 };
}

export class WayEdit {
  constructor(input) {
    this.input = input; this.game = input.game; this.hover = null;          // the point under the mouse
    this.since = 0;                                                         // the newest waypoint there was when the present mode began
    this.game.ui.way = { lit: 0, held: null, all: false };
  }
  get on() { return on('waypoints'); }
  /** Shift with empty hands: every route of ours. */
  get all() { return this.on && this.input.live && this.input.shift && !this.game.ui.mode && !ownSelected(this.game).length; }
  shown() { if (!this.on) return []; const own = ownSelected(this.game); return own.length ? own : this.all ? this.game.sim.unitsOf(this.game.me) : []; }
  /** The point with this number as it is now, whoever has it, or null when nobody is on the way to it any more. */
  now(way) { const { sim, me } = this.game; return pointsOf(sim.unitsOf(me)).find(p => p.way === way) || null; }

  // ---------------------------------------------------------------- on the screen
  spot({ x, z }, up = 0) { const { world, sim } = this.game; return world.project(x, Math.max(WATER, sim.map.heightAt(x, z)) + up, z); }
  /** Pixels from a screen point to a waypoint. A flag can be taken by its pole and its cloth as well. */
  far(p, sx, sy) {
    const a = this.spot(p); if (a.behind) return Infinity;
    if (!p.flag) return Math.hypot(a.x - sx, a.y - sy);
    const b = this.spot(p, TALL * this.big), dx = b.x - a.x, dy = b.y - a.y, t = Math.min(1, Math.max(0, ((sx - a.x) * dx + (sy - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.min(Math.hypot(a.x + dx * t - sx, a.y + dy * t - sy), this.cloth(p, sx, sy));
  }
  /** Pixels to the cloth of a flag, 0 on it. */
  cloth(p, sx, sy) {
    const k = this.big, b = this.spot(p, TALL * k), c = this.spot({ x: p.x + CLOTH * k, z: p.z }, 3.6 * k);
    return Math.max(0, Math.hypot(c.x - sx, c.y - sy) - Math.abs(c.x - b.x));
  }
  /** How many metres a pixel covers, and how much bigger than life a flag is drawn, as overlays.js does it. */
  get metre() { const { battle, rig } = this.game; return rig.dist * (battle?.pxAt1 || 0); }
  get big() { return Math.max(1, this.metre * 7); }
  near(points, sx, sy) {
    const slack = this.input.pointer.touch ? FINGER : REACH, m = this.metre, wide = m ? Math.max(slack, 0.45 * Math.max(1.5, 7 * m) / m) : slack;        // close to the ground a point is drawn bigger than the hand's reach
    let best = null, least = Infinity;
    for (const p of points) { const d = this.far(p, sx, sy); if (d < (p.flag ? slack : wide) && d < least) { least = d; best = p; } }
    return best;
  }
  at(sx, sy) { const p = this.near(pointsOf(this.shown()), sx, sy); return p && this.under(p, sx, sy) ? null : p; }
  /** With a mouse a unit of ours that stands on the point comes first, so that it can be chosen, or a box begun on it. The cloth of a flag hangs above the crowd. */
  under(p, sx, sy) {
    const { sim, battle, me } = this.game; if (this.input.pointer.touch || (p.flag && !this.cloth(p, sx, sy))) return false;
    const u = sim.unit(battle?.pick(sx, sy, false) || 0); return !!u && u.owner === me && isMobile(u);
  }
  /** Drawing a patrol point by point, and back at the first one: the round is complete. */
  closes(sx, sy) {
    const { ui } = this.game; if (ui.mode?.order !== 'patrol' || !this.input.queueing) return null;
    return this.near(ownSelected(this.game).flatMap(u => [patrolStart([u]), patrolStart([u], this.since)]).filter(Boolean), sx, sy);        // some may have had a round before: where that one began counts, and where these points began
  }

  // ---------------------------------------------------------------- in the hand
  grab(p, point) { const a = this.spot(point); p.kind = 'way'; p.way = point; p.to = null; p.off = { x: a.x - p.x0, y: a.y - p.y0 }; }
  carry(p) {
    const { world, hud } = this.game;
    if (!this.now(p.way.way)) { this.input.press = null; hud?.notify('Nobody is on the way there any more'); return null; }
    const g = world.groundAt(p.x + p.off.x, p.y + p.off.y); if (g) p.to = { x: g.x, z: g.z };
    return p.to;
  }
  release(p) {
    const { game, input } = this, { hud } = game;
    if (!p.moved) { hud?.notify(p.way.flag ? 'Drag the flag to move it' : 'Drag the point to move it'); return; }
    const to = this.carry(p); if (!to || document.elementFromPoint(p.x, p.y) !== input.canvas) return;           // let go over a panel: it stays where it was
    const ok = game.issue({ type: 'reroute', way: p.way.way, x: to.x, z: to.z }); input.sound(ok ? 'order' : 'deny'); if (ok && input.pointer.touch) input.buzz();
  }

  // ---------------------------------------------------------------- each frame
  /** The point in the hand, or null. */
  get lifted() { const { press } = this.input; return press?.kind === 'way' && press.moved && press.to ? press : null; }
  update() {
    const { ui } = this.game, { press } = this.input, held = this.lifted;
    ui.way.held = held ? { way: held.way.way, x: held.to.x, z: held.to.z } : null;
    ui.way.lit = press?.kind === 'way' ? press.way.way : this.hover?.way || 0;
    ui.way.all = this.all || (press?.kind === 'way' && !pointsOf(ownSelected(this.game)).some(p => p.way === press.way.way));        // a point in the hand stays in sight, also when Shift is let go or somebody else is selected meanwhile
  }
}
