// The hands on a builder's plan: which site is under the pointer, taking one out, carrying one to another place. Input asks here
// first when no order mode is on. With a mouse a site is grabbed and dragged, on glass it is chosen and then has two buttons,
// Move and Remove, in the line at the bottom (hud.js tickMode).
//
//   .at(sx, sy)  .strike(sx, sy) right click  .tap(sx, sy) one finger  .carry(press) .release(press) dragging  .drop(press) the new place on glass
//   .choose(site, look)  .move()  .remove(site)      .chosen .lifted      ui.site = { lit, lifted, exit, batch } is what the ground shows
//   .take(sx, sy) the plan of a lost builder goes to the selected ones      .waits the one under the mouse
//   .turn(press, step) a quarter turn of the site that is carried or chosen
import { DEFS } from '../data/units.js';
import { on } from '../features.js';
import { ownSelected, canBuild, isMobile, ids, buildersFor } from './hud-commands.js';
import { say } from './device.js';
import { planOf, looseOf, ghostOf, siteHit, boxHit, same } from './plan.js';
import { turned, exitOf } from './facing.js';

const FINGER = 13, FAR = 11;         // pixels a fingertip may miss by, and how far it goes before it drags instead of taps
const GLOW = 3000;                   // ms a waiting plan stays lit after a tap that could not take it over
const TWICE = 500, NEAR = 12;        // a second right click this soon, in ms, and this near, in pixels, still belongs to the one that took a plan over

export class PlanEdit {
  constructor(input) {
    this.input = input; this.game = input.game;
    this.chosen = null; this.hover = null;            // the site with the two buttons, and the one under the mouse
    this.waits = null; this.glow = null; this.kept = false; this.took = null;            // the waiting plan under the mouse, the one a finger asked about, whether any order was given to stay, and the click that took one over
    this.game.ui.site = { lit: null, lifted: null, batch: 0 };
  }
  get on() { return on('planEdit'); }
  sites() { return this.on ? planOf(this.game.sim, ownSelected(this.game)) : []; }
  /** The same site as it is now, in the plan of any builder of ours, or null once it is finished or gone. */
  now(site) { const { sim, me } = this.game; return planOf(sim, sim.unitsOf(me)).find(s => same(s, site)) || null; }
  onlyBuilders() { const own = ownSelected(this.game); return own.length > 0 && own.every(canBuild); }

  /** The planned site of a selected builder under a screen point, or null. Whoever walks there comes first, and so does a building that stands in front. */
  at(sx, sy, id) { return this.under(this.sites(), sx, sy, id); }
  under(sites, sx, sy, id = (sites.length && this.game.battle?.pick(sx, sy, this.input.pointer.touch)) || 0) {
    if (!sites.length) return null;
    const { sim, battle, world: { rig } } = this.game, { touch } = this.input.pointer, u = id && sim.unit(id);
    const ray = rig.ray(sx, sy), slack = touch && battle ? FINGER * battle.pxAt1 * rig.dist : 0; let best = null, near = Infinity;
    if (u && isMobile(u) && (!touch || boxHit(ray, u.x, u.y, u.z, u.def.radius, u.def.height) < Infinity)) return null;
    for (const s of sites) { if (u && s.frame === u) return s; const t = siteHit(ray, sim.map, DEFS[s.def], s.x, s.z, slack); if (t < near) { near = t; best = s; } }
    return best && u && !isMobile(u) && siteHit(ray, sim.map, u.def, u.x, u.z) < near ? null : best;
  }

  // ---------------------------------------------------------------- the plan of a builder who is lost
  /** The waiting plan under a screen point, or null. */
  looseAt(sx, sy, id) { const all = looseOf(this.game.sim, this.game.me), s = all.length ? this.under(all.flatMap(b => b.sites), sx, sy, id) : null; return s && all.find(b => b.id === s.batch); }
  /** Can a click on a waiting plan mean it at all? Not with an army in hand, which is sent there instead. */
  get mayTake() { return !this.game.ui.selection.size || this.onlyBuilders(); }
  /** All of the waiting plan under a screen point goes to the selected builders, behind what they have already. True when there was one. */
  take(sx, sy) {
    const b = this.looseAt(sx, sy); if (!b) return false;
    const { game, input } = this, who = ownSelected(game).filter(canBuild), n = b.sites.length, full = sites => sites.some(s => buildersFor(game, s.def).length);        // somebody here could, but has as many orders as one can have
    if (!who.length) { this.glow = { id: b.id, until: performance.now() + GLOW }; input.sound('inspect'); game.hud?.notify(`${n > 1 ? `A plan of ${n} waits here` : `The plan for ${/^[AEIOU]/.test(DEFS[b.sites[0].def].name) ? 'an' : 'a'} ${DEFS[b.sites[0].def].name} waits here`}. ${say('Select a builder, then tap it again', 'Select a builder, then right-click it')}`); return true; }
    if (!game.issue({ type: 'adopt', units: ids(who), batch: b.id, queue: input.queueing })) { input.sound('deny'); game.hud?.notify(full(b.sites) ? 'The list of orders is full. Let it get shorter first' : 'Nobody selected can build that', 'warn'); return true; }
    this.kept = true; this.waits = null; this.took = { x: sx, y: sy, at: performance.now() }; const { taken, gone, left } = game.sim.events.at(-1), out = `${gone} ${gone === 1 ? 'has' : 'have'} no room any more`;
    if (!taken) { input.sound('deny'); game.hud?.notify(`Nothing taken over: ${out}`, 'warn'); return true; }
    input.sound('build'); if (input.pointer.touch) input.buzz();
    game.hud?.notify([`Plan taken over: ${taken} to build`, ...(gone ? [out] : []), ...(left ? [`${left} still ${left === 1 ? 'waits' : 'wait'}, ${full(looseOf(game.sim, game.me).find(q => q.id === b.id)?.sites || []) ? 'the list of orders is full' : `nobody here can build ${left === 1 ? 'it' : 'them'}`}`] : [])].join('. ')); return true;
  }

  // ---------------------------------------------------------------- the two things that can be done
  remove(site) {
    const { sim } = this.game, had = this.alloy; if (same(site, this.chosen)) this.chosen = null;
    if (!this.game.issue({ type: 'unplan', def: site.def, x: site.x, z: site.z })) return false;
    this.tell(site, 'taken out of the plan', had); return true;
  }
  /** False when the player has to look for a better place. */
  place(site, g) {
    const turns = g.rot !== site.rot; if (g.still && !turns) return true;
    if (!g.ok) { this.game.hud?.notify(g.reason, 'warn'); return false; }
    const had = this.alloy; if (!this.game.issue({ type: 'replan', def: site.def, x: site.x, z: site.z, toX: g.x, toZ: g.z, ...(turns && { rot: g.rot }) })) { this.game.hud?.notify('That place was refused', 'warn'); return false; }
    this.tell(site, g.still ? 'turned' : 'moved', had); return true;
  }
  get alloy() { const { sim, me } = this.game; return sim.players[me].alloy; }
  /** A frame that comes down pays back what it cost, as far as the store has room for it. */
  tell(site, what, had) {
    const back = Math.round(this.alloy - had), worth = this.game.sim.events.at(-1)?.alloy || 0;
    this.game.hud?.notify(`${DEFS[site.def].name} ${what}${back > 0 ? `, ${back} alloy back in the store` : worth > 0 ? '. The store is too full to take its alloy back' : ''}`);
  }

  // ---------------------------------------------------------------- mouse
  /** Right click: true when it took a site out, or took a waiting plan over. A site that has been begun is left to the usual meaning, help with it. */
  strike(sx, sy) {
    if (this.again(sx, sy)) return true;
    if (!this.onlyBuilders()) return false; const s = this.at(sx, sy); return s ? !s.frame && this.remove(s) : this.take(sx, sy);
  }
  /** The second half of a double click on a waiting plan. Left to itself it would take the site out of the plan again, or give the whole plan away for its frame. */
  again(sx, sy) { const { took } = this; return !!took && performance.now() - took.at < TWICE && Math.hypot(sx - took.x, sy - took.y) < NEAR; }
  /** Where the hand took hold of it, so that a pull of one tile moves it by one tile. */
  hold(site, ground) { return ground ? { x: site.x - ground.x, z: site.z - ground.z } : null; }
  lay(site, sx, sy, hold, rot = site.rot) {
    const { ui, world } = this.game, g = world.groundAt(sx, sy);
    if (!g) ui.ghosts = []; else this.stand(site, rot, g.x + (hold?.x || 0), g.z + (hold?.z || 0));
    return ui.ghosts[0];
  }
  stand(site, rot, x = site.x, z = site.z) { const { ui, sim, me } = this.game; ui.ghosts = [ghostOf(sim, me, on('turnBuilding') ? { ...site, rot } : site, x, z)]; this.input.doors(ui.ghosts, site); return ui.ghosts[0]; }
  carry(p) {
    const site = this.now(p.site); if (site) return this.lay(site, p.x, p.y, p.hold, p.rot);
    this.input.press = null; this.game.ui.ghosts = [];            // finished, lost or cancelled while it was in the hand
    return null;
  }
  release(p) {
    const { hud, ui } = this.game;
    if (!p.moved) { hud?.notify(p.site.frame ? 'Drag it to move it. Click its picture in the build panel to take it out' : 'Drag it to move it. Right-click takes it out of the plan'); return; }
    const g = this.carry(p), field = document.elementFromPoint(p.x, p.y) === this.input.canvas; ui.ghosts = [];
    if (g && field) this.place(this.now(p.site), g);              // let go over a panel: it stays where it was
  }

  // ---------------------------------------------------------------- a quarter turn
  /** The site under the held button turns in the hand; the one that was tapped turns where it stands, unless it has been begun. */
  turn(p, step) {
    if (p?.kind === 'site') { p.rot = turned(p.rot ?? p.site.rot, step); p.moved = true; return true; }
    const s = !p && this.chosen; if (!s || s.frame) return false;
    this.game.issue({ type: 'replan', def: s.def, x: s.x, z: s.z, toX: s.x, toZ: s.z, rot: turned(s.rot, step) }); this.chosen = this.now(s); return true;
  }

  // ---------------------------------------------------------------- fingers
  /** True when this tap was about the plan: a site was chosen, a waiting plan taken over, or the two buttons were put away. */
  tap(sx, sy) {
    const s = this.onlyBuilders() ? this.at(sx, sy) : null; if (!s && this.mayTake && this.take(sx, sy)) { if (this.chosen) this.choose(null); return true; }
    if (!s && !this.chosen) return false;
    if (s) this.input.buzz(); this.choose(s); return true;
  }
  choose(site, look) {
    const { hud } = this.game, { input } = this; this.chosen = site || null; input.sound('click');
    if (site && look) { hud?.setSheet(''); input.lookAt(site.x, site.z, { dist: Math.min(this.game.rig.dist, 110), tall: DEFS[site.def].height }); }
    hud?.tickMode();
  }
  /** The next tap, or a pull on the site itself, says where. It is the ordinary building mode with one site in hand. */
  move() { const s = this.chosen; if (s) { this.input.setMode({ kind: 'build', def: s.def, rot: s.rot, moving: s }); this.chosen = s; this.game.hud?.tickMode(); } }
  aim(p, sx, sy) {
    const { moving } = this.game.ui.mode, site = this.now(moving); if (!site) { this.input.setMode(null); return null; }
    if (p && Math.hypot(p.x - p.x0, p.y - p.y0) > FAR) p.far = true;
    return this.lay(site, sx, sy, p?.far ? p.hold : null, this.game.ui.mode.rot);
  }
  drop(p) {
    const { moving } = this.game.ui.mode, g = this.aim(p, p.x, p.y); if (!g || !this.place(moving, g)) return;
    this.input.setMode(null); if (this.input.pointer.touch) { this.input.buzz(); this.chosen = { ...moving, x: g.x, z: g.z }; }
    this.game.hud?.tickMode();
  }

  // ---------------------------------------------------------------- each frame
  /** The site in the hand, or null. */
  get lifted() { const { press } = this.input, { mode, ghosts } = this.game.ui; return press?.kind === 'site' && press.moved ? press.site : mode?.moving && ghosts.length ? mode.moving : null; }
  update() {
    const { ui, hud } = this.game;
    if (this.chosen) this.chosen = this.sites().find(s => same(s, this.chosen)) || null;
    if (ui.mode?.moving && !this.chosen) this.input.setMode(null);
    if (this.kept && !on('planStays')) { this.kept = false; this.game.issue({ type: 'forgetPlans' }); }        // switched off in the middle: a plan goes with its builder again
    if (this.glow?.until < performance.now()) this.glow = null; ui.site.batch = this.waits?.id || this.glow?.id || 0;
    ui.site.lifted = this.lifted; ui.site.lit = ui.site.lifted ? null : hud?.build.pointed || this.chosen || this.hover;
    const c = !ui.mode && this.chosen; ui.site.exit = c && !c.frame && on('turnBuilding') && DEFS[c.def].factory ? { ...c, exit: exitOf(this.game.sim, this.game.me, c) } : null;
  }
}
