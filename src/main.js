// Boot, game loop, and the glue between simulation, view, interface and sound.
import { createGame } from './sim/create.js';
import { World, weakGpu } from './render/world.js';
import { BattleView } from './render/battle.js';
import { Hud } from './ui/hud.js';
import { Input } from './ui/input.js';
import { Front } from './ui/front.js';
import { Audio } from './audio/audio.js';
import { Signals } from './render/signals.js';
import { BRIEFING } from './data/story.js';

const $ = id => document.getElementById(id);
const TICK = 0.1, MAX_STEPS = 8;
const DEFAULTS = { quality: 'high', volume: 0.8, music: 0.5, edgePan: true, shake: true };
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('threebanners.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('threebanners.' + k, JSON.stringify(v)); } catch { /* storage is optional */ } },
};

const settings = { ...DEFAULTS, ...store.get('settings', {}) };
if (!store.get('settings', {}).quality && weakGpu()) settings.quality = 'low';      // sharper and smoother there than high
const audio = new Audio(settings);
let game = null, loading = false, last = 0, difficulty = 'marshal';

const front = new Front($('front'), {
  settings, audio,
  onStart: d => start(d),
  onResume: () => game?.setPaused(game.held),
  onRestart: () => start(difficulty),
  onQuit: () => { stop(); front.showMenu(); audio.music('menu'); },
  onSettings: s => applySettings(s),
});

function applySettings(s) {
  Object.assign(settings, s); store.set('settings', settings);
  audio.setVolume(settings.volume); audio.setMusic(settings.music);
  game?.world.setQuality(settings.quality);
}

const nextFrame = () => new Promise(r => { const t = setTimeout(r, 60); requestAnimationFrame(() => { clearTimeout(t); r(); }); });

async function start(id) {
  difficulty = id || difficulty;
  stop(); loading = true;
  const g = {};
  try { await launch(g); } catch (e) { console.error(e); stop(g); front.showFailed(); }
  loading = false;
  pauseIfAway();
}
async function launch(g) {
  const step = async (p, text) => { front.showLoading(p, text); await nextFrame(); await nextFrame(); };
  await step(0.05, 'Surveying the basin');
  const sim = createGame({ difficulty });
  const canvas = $('view'), hudRoot = $('hud');
  await step(0.3, 'Laying out salt and stone');
  const world = new World(canvas, sim, { quality: settings.quality });
  Object.assign(g, {
    sim, me: 0, world, rig: world.rig, audio, front, settings, difficulty, speed: 1, paused: false, held: false, ended: false,
    ui: { selection: new Set(), hover: 0, mode: null, ghosts: [], drag: null, groups: Array.from({ length: 10 }, () => []), showRanges: false, alt: false },
    issue: c => sim.issue(c),
    setSpeed(n) { g.speed = Math.min(4, Math.max(0.5, n)); },
    setPaused(b) { g.paused = !!b; },
    /** held: the player had stopped the clock before, so closing the menu leaves it stopped. */
    openMenu() {
      if (g.ended) return;
      g.held = g.battle?.dark ? g.battle.wasPaused : g.paused;       // a lost picture stops the clock too, but the player never asked for that
      g.setPaused(true); front.showPause();
    },
    select(ids, add = false) {
      const s = g.ui.selection; if (!add) s.clear();
      for (const u of ids) if (sim.unit(u)) s.add(u);
    },
  });
  await step(0.55, 'Mustering three armies');
  g.battle = new BattleView(world, sim, g);
  hudRoot.hidden = false;
  await step(0.8, 'Winding the instruments');
  g.hud = new Hud(hudRoot, g);
  g.input = new Input(canvas, g);
  game = globalThis.threeBanners = g;
  resize();
  // the driver works on every shader at once while the bar still moves; one that never answers may not hold up the war
  await Promise.race([g.battle.ready, new Promise(r => setTimeout(r, 6000))]);
  // draw a few frames behind the loading screen so shaders compile before the player sees anything
  for (let i = 0; i < 3; i++) { frameOnce(1 / 60); await step(0.88 + i * 0.05, 'Winding the instruments'); }
  front.hide(); audio.unlock(); audio.music('calm'); mood = 'calm'; moodAt = heat = acc = 0;
  last = performance.now();
  playIntro(g);
}

function stop(g = game) {
  if (!g) return;
  game = null; globalThis.threeBanners = null;
  for (const part of [g.input, g.hud, g.battle, g.world]) try { part?.dispose?.(); } catch (e) { console.warn('dispose', e); }
  g.signals?.dispose();
  $('hud').replaceChildren(); $('hud').hidden = true; letterbox(false); caption(null);
}

// ------------------------------------------------------------------ cinematics
function letterbox(on) { document.body.classList.toggle('cine', on); }
/** Words over a film: a title and a line under it, or null to take them away. */
function caption(title, text = '') {
  const c = $('caption'); c.classList.toggle('on', !!title); if (!title) return;
  if (c.firstElementChild.textContent !== title) c.firstElementChild.textContent = title;
  if (c.lastElementChild.textContent !== text) c.lastElementChild.textContent = text;
}
function playShots(g, shots, onDone) {
  letterbox(true); g.input.enabled = false;
  g.endFilm = () => {
    letterbox(false); caption(null); g.world.fog.reveal = false;
    if (game !== g) return;
    if (onDone) onDone(); else g.input.enabled = true;
  };
  g.rig.play(shots, g.endFilm);
}
function playIntro(g) {
  const m = g.sim.unitsOf(0)[0], x = m?.x ?? 96, z = m?.z ?? 416;
  g.world.fog.reveal = true; g.world.fog.update(0, true);
  g.rig.jumpTo(256, 256, 420, 0);
  playShots(g, [
    { x: 330, z: 190, dist: 250, yaw: 0.5, pitch: 0.62, ms: 0 },
    { x: 262, z: 262, dist: 120, yaw: 0.12, pitch: 0.5, ms: 5200, ease: 'inout' },
    { x, z: z + 8, dist: 72, yaw: 0, pitch: 0.8, ms: 3800, ease: 'inout' },      // a little above the middle, clear of the panels
  ]);
  g.film = { name: 'intro', t: 0 };
  caption(BRIEFING.title, BRIEFING.place);
}
/** The Hierarch comes down (after 2.7 s), gets up, and is looked in the face while Corvin Ash says who he was. */
const LANDED = 4.5, ARRIVAL = 24;
const ON_LANDING = { dist: 100, yaw: 0.25, pitch: 0.24, lift: 12 };
function playArrival(g, { x, z }) {
  g.setSpeed(1);
  g.world.fog.reveal = true;
  playShots(g, [
    { x, z, dist: 190, yaw: 0.6, pitch: 0.6, ms: 900, ease: 'out' },
    { x, z, ...ON_LANDING, ms: 3600, ease: 'inout' },
    { ms: (ARRIVAL - LANDED) * 1000 },
  ], () => {
    const b = g.sim.mission.boss; g.input.enabled = true;
    g.rig.rotate(-g.rig.yaw); if (b) g.rig.jumpTo(b.x, b.z, 150, 900);
  });
  g.film = { name: 'arrival', t: 0 };
}
/** He does not stand still for his portrait, so the last shot is laid anew every frame: from the landing round to his face. */
function followBoss(g, t, dt) {
  const b = g.sim.mission.boss, { rig } = g; if (!b) return;
  const k = Math.min(1, t / 6), come = k * k * (3 - 2 * k), near = Math.min(1, dt * 3), mix = (a, c) => a + (c - a) * come;
  const turn = Math.atan2(Math.sin(b.h - rig.yaw), Math.cos(b.h - rig.yaw));
  const shot = { x: rig.x + (b.x - rig.x) * near, z: rig.z + (b.z - rig.z) * near, yaw: rig.yaw + turn * Math.min(1, dt * 1.2) * come, dist: mix(ON_LANDING.dist, 58 - t), pitch: mix(ON_LANDING.pitch, 0.1), lift: mix(ON_LANDING.lift, 26) };
  rig.play([{ ...shot, ms: 0 }, { ms: (ARRIVAL - LANDED - t) * 1000 }], g.endFilm);
}
/** The Hierarch is down. Stay with him, then rise until the whole basin is in view and the other signals start. */
function playEnding(g, e) {
  const { x, z } = e;
  g.setSpeed(1); g.select([]); g.ui.mode = null;
  playShots(g, [
    { x, z, dist: 96, yaw: 0.5, pitch: 0.6, ms: 1100, ease: 'out' },
    { x, z, dist: 62, yaw: 0.05, pitch: 0.42, ms: 7400, ease: 'inout' },
    { x: 256, z: 256, dist: 720, yaw: 0, pitch: 1.5, ms: 5200, ease: 'inout' },
    { x: 256, z: 256, dist: 690, yaw: 0.05, pitch: 1.5, ms: 21000, ease: 'linear' },
  ], () => finish(g, 'victory'));
  g.film = { name: 'ending', t: 0 };
}
function runFilm(g, dt) {
  const f = g.film; if (!f) return;
  if (!g.rig.playing) { g.film = null; return; }
  f.t += dt;
  if (f.name === 'intro' && f.t > 5) { g.world.fog.reveal = false; if (f.t > 5.6) caption(null); }
  if (f.name === 'arrival' && f.t > LANDED && f.t < ARRIVAL) followBoss(g, f.t - LANDED, dt);
  if (f.name !== 'ending') return;
  // the basin shows itself once, then goes dark under what is coming
  g.world.fog.reveal = f.t > 6.5 && f.t < 11.5;
  if (f.t > 10.6) {
    if (!g.signals) { g.signals = new Signals(g.world.scene, g.sim.map); audio.music('dread'); }
    g.signals.update(dt, g.world.renderer.getPixelRatio());
    caption(String(g.signals.count), g.signals.count === 1 ? 'signal' : 'signals');
  }
}

// ------------------------------------------------------------------ music follows the war
let mood = 'menu', moodAt = 0, heat = 0;
function setMood(m, now, force) { if (m === mood || (!force && now - moodAt < 9)) return; mood = m; moodAt = now; audio.music(m); }
function updateMood(g, events, dt) {
  heat = Math.max(0, heat - dt * 2.2);
  for (const e of events) {
    if (e.t === 'hit' && e.owner === g.me) heat = Math.min(60, heat + 5);
    else if (e.t === 'death' && (e.owner === g.me || e.by === g.me)) heat = Math.min(60, heat + 6);
  }
  const p = g.sim.mission.phase, now = g.sim.time;
  if (g.ended) return;
  if (p === 'arrival') setMood('dread', now, true);
  else if (p === 'stand') setMood('stand', now, true);
  else if (p !== 'done') setMood(heat > 26 ? 'battle' : heat > 7 || p === 'anvil' ? 'tension' : 'calm', now);
}

// ------------------------------------------------------------------ loop
let acc = 0;
function frameOnce(dt) {
  const g = game; if (!g || (g.ended && front.open)) return;         // the result screen covers everything
  const { sim } = g;
  if (!g.paused && !g.ended) {
    acc = Math.min(acc + dt * g.speed, TICK * MAX_STEPS);
    while (acc >= TICK) { sim.tick(); acc -= TICK; }
  }
  const events = sim.drain();
  g.input.update(dt);
  if (!g.paused) runFilm(g, dt);
  g.world.update(g.paused && g.rig.playing ? 0 : dt);
  g.battle.handle(events); g.battle.update(g.paused ? 1 : acc / TICK, g.paused ? 0 : dt * g.speed);
  g.hud.handle(events); g.hud.update(dt);
  audio.handle(events, { x: g.rig.x, z: g.rig.z, dist: g.rig.dist, yaw: g.rig.yaw }, sim);
  updateMood(g, events, dt);
  for (const e of events) {
    if (e.t === 'cine' && e.name === 'arrival') playArrival(g, e);
    if (e.t === 'choice') g.setSpeed(1);             // the time to answer is counted on the battle clock
    if (e.t === 'cine' && e.name === 'ending') playEnding(g, e);
    if (e.t === 'cine' && e.name === 'defeat') g.setSpeed(1);                  // the last words are spoken at their own pace
    if (e.t === 'over') finish(g, e.result);
  }
  g.world.render();
}
function finish(g, result) {
  if (g.ended) return; g.ended = true; g.input.enabled = false; letterbox(false); caption(null);
  if (result === 'victory') { const w = store.get('progress', {}); w.m1 = Math.max(w.m1 || 0, { recruit: 1, marshal: 2, warlord: 3 }[g.difficulty] || 1); store.set('progress', w); }
  audio.music(result);
  setTimeout(() => { if (game === g) { $('hud').hidden = true; front.showResult(result, g.sim.mission.stats(), g.sim.diplomacy.list()); } }, result === 'victory' && g.signals ? 250 : 1200);
}
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
  try { frameOnce(dt); } catch (e) { report(e); }
}
let reported = 0;
function report(e) { if (reported++ < 5) console.error(e); }

function resize() {
  if (!game) return;
  game.rig.coverBelow = Math.min(0.42, 216 / innerHeight);        // the command panels, so the whole basin can be seen above them
  game.world.resize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
/** Nobody is watching: stop the clock. While loading there is no battle to pause yet, so start() asks again at the end. */
function pauseIfAway() { if (document.hidden && game && !loading && !game.paused && !game.ended && !globalThis.__tb) game.openMenu(); }
document.addEventListener('visibilitychange', pauseIfAway);
/** A battle is not saved, so the browser asks before a closed tab or a stray Back throws it away. */
addEventListener('beforeunload', e => { if ((game || loading) && !game?.ended) { e.preventDefault(); e.returnValue = ''; } });
addEventListener('pointerdown', () => audio.unlock(), { once: true });

front.showMenu(); audio.music('menu');
$('boot').classList.add('gone'); setTimeout(() => $('boot').remove(), 600);
requestAnimationFrame(t => { last = t; loop(t); });
