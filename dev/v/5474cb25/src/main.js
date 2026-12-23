// Boot, game loop, and the glue between simulation, view, interface and sound.
import { createGame } from './sim/create.js';
import { World, weakGpu } from './render/world.js';
import { BattleView } from './render/battle.js';
import { screenClock } from './render/screen-clock.js';
import { Hud } from './ui/hud.js';
import { Input } from './ui/input.js';
import { Front } from './ui/front.js';
import { groundNow } from './ui/front-maps.js';
import { battleOf, inWords } from './ui/front-skirmish.js';
import { Audio } from './audio/audio.js';
import { Signals } from './render/signals.js';
import { BRIEFING } from './data/story.js';
import { readSettings, graphicsOf } from './ui/settings.js';
import { setGuide } from './ui/device.js';
import { setKeys } from './ui/keys.js';
import { channel, on, onSwitch, watchSwitches } from './features.js';
import { cheats } from './ui/cheats.js';
import { toolkit } from './ui/toolkit.js';

const $ = id => document.getElementById(id);
const TICK = 0.1, MAX_STEPS = 8;
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('threebanners.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('threebanners.' + k, JSON.stringify(v)); } catch { /* storage is optional */ } },
};

const switched = watchSwitches();                  // the menu does not wait for the answer, a battle does. It is there within a second
const settings = readSettings(store.get('settings', {}), weakGpu());                // a weak chip is sharper and smoother on low than on high
const audio = new Audio(settings);
let game = null, loading = false, last = 0, difficulty = 'marshal', turns = settings.turn, smoothView = null;
let battle = null;                                 // the skirmish on the field, see ui/front-skirmish.js, or null for the mission

const front = new Front($('front'), {
  settings, audio,
  onStart: (d, skirmish) => start(d, null, skirmish),
  onResume: () => game?.setPaused(game.held),
  onRestart: () => { if (!carry?.move(difficulty, battle)) start(difficulty, null, battle); },
  onQuit: () => { carry?.keep(); stop(); play(null); audio.music('menu'); if (!carry?.move()) front.showMenu(); },
  onSettings: s => applySettings(s),
});

function applySettings(s) {
  Object.assign(settings, s); store.set('settings', settings);
  setGuide(settings.guide); setKeys(settings.keys); audio.setLevels(settings); showRate(settings.showFps);
  const north = turns && !settings.turn; turns = settings.turn;
  if (!game) return;
  if (north) game.input?.northUp();                       // whoever may not turn the view could not turn it back either
  const g = graphicsOf(settings); game.world.setGraphics(g); game.battle.setGraphics(g); game.hud.applySettings(settings);
}

const nextFrame = () => new Promise(r => { const t = setTimeout(r, 60); requestAnimationFrame(() => { clearTimeout(t); r(); }); });

/** A browser decides about edge smoothing when a canvas is first used, so a new wish needs a new canvas. */
function freshView() {
  const old = $('view'); if (smoothView === null || smoothView === settings.smooth) { smoothView = settings.smooth; return old; }
  smoothView = settings.smooth; const canvas = old.cloneNode(); old.replaceWith(canvas);
  old.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); return canvas;        // hands its memory back now, not some day
}
/** What is being played. The menus go by it too: their words, the flags of the loading page. */
function play(skirmish) { battle = front.battle = skirmish || null; }
/** kept: a battle that was put away and goes on, see ui/carry.js. skirmish: who plays and where, or nothing for the mission. */
async function start(id, kept = null, skirmish = null) {
  difficulty = id || difficulty;
  stop(); play(kept ? battleOf(kept.sim) : skirmish); loading = true; if (!kept) carry?.over();
  const g = {};
  try { await launch(g, kept); } catch (e) { console.error(e); stop(g); if (kept) kept.failed(e); else front.showFailed(); }
  loading = false;
  pauseIfAway();
}
async function launch(g, kept) {
  const step = async (p, text) => { front.showLoading(p, text); await nextFrame(); await nextFrame(); };
  await step(0.05, battle ? 'Surveying the ground' : 'Surveying the basin'); await switched; await toolkit.load();
  const sim = kept ? kept.sim
    : battle ? createGame({ map: battle.map, skirmish: { ...battle, seed: seed() }, cheats: cheats.wanted, tuning: toolkit.book, dodge: on('realShots'), tier2: on('tier2') })
    : createGame({ difficulty, map: groundNow(), cheats: cheats.wanted, tuning: toolkit.book, dodge: on('realShots'), tier2: on('tier2'), chapters: on('chapters') });
  play(battleOf(sim)); if (kept) cheats.adopt(sim); else cheats.begin(sim); toolkit.begin(sim);
  const canvas = freshView(), hudRoot = $('hud');
  await step(0.3, 'Laying out salt and stone');
  const world = new World(canvas, sim, { graphics: graphicsOf(settings) });
  Object.assign(g, {
    sim, me: 0, world, rig: world.rig, audio, front, settings, difficulty, speed: settings.pace || 1, paused: !!kept, held: false, ended: false,
    ui: { selection: new Set(), hover: 0, mode: null, ghosts: [], drag: null, groups: Array.from({ length: 10 }, () => []), showRanges: false, alt: false, plans: false },
    issue: c => sim.issue(c),
    setSpeed(n) { g.speed = Math.min(4, Math.max(0.5, n)); },
    setPaused(b) { g.paused = !!b; },
    /** held: the player had stopped the clock before, so closing the menu leaves it stopped. */
    openMenu() {
      if (g.ended) return;
      g.held = g.battle?.dark ? g.battle.wasPaused : g.paused;       // a lost picture stops the clock too, but the player never asked for that
      g.setPaused(true); g.hud?.minimap.setBig(false); markEye(g); front.showPause();
    },
    select(ids, add = false) {
      const s = g.ui.selection; if (!add) s.clear();
      for (const u of ids) if (sim.unit(u)) s.add(u);
    },
  });
  await step(0.55, `Mustering ${inWords(battle ? battle.players.length : 3)} armies`);
  g.battle = new BattleView(world, sim, g);
  hudRoot.hidden = false;
  await step(0.8, 'Winding the instruments');
  g.hud = new Hud(hudRoot, g); g.hud.applySettings(settings);
  g.input = new Input(canvas, g);
  game = globalThis.threeBanners = g;
  resize(); kept?.view(g);
  // the driver works on every shader at once while the bar still moves; one that never answers may not hold up the war
  await Promise.race([g.battle.ready, new Promise(r => setTimeout(r, 6000))]);
  // draw a few frames behind the loading screen so shaders compile before the player sees anything
  for (let i = 0; i < 3; i++) { frameOnce(1 / 60); await step(0.88 + i * 0.05, 'Winding the instruments'); }
  front.hide(); audio.unlock(); audio.music('calm'); mood = 'calm'; moodAt = heat = acc = 0;
  last = performance.now();
  if (kept) kept.ready(g); else if (battle) lookOut(g); else playIntro(g);
}

function stop(g = game) {
  if (!g) return;
  game = null; globalThis.threeBanners = null; news.clear(); cheats.end(); toolkit.end();
  for (const part of [g.input, g.hud, g.battle, g.world]) try { part?.dispose?.(); } catch (e) { console.warn('dispose', e); }
  g.signals?.dispose();
  $('hud').replaceChildren(); $('hud').hidden = true; letterbox(false); caption(null);
}

const frameOf = g => g.sim.unitsOf(g.me).find(u => u.def.tags.includes('command'));
const seed = () => (Math.random() * 0xffffffff >>> 0) || 1;             // another one for every skirmish: the same players, another battle
/** Settings on a phone show only a strip of the battle. What the player was looking at belongs in the middle of it, see front.css. */
function markEye(g) {
  const u = g.sim.unit([...g.ui.selection][0]) || frameOf(g), p = u && g.world.project(u.x, u.y + u.def.height * 0.4, u.z);
  const on = p && !p.behind && p.x > innerWidth * 0.1 && p.x < innerWidth * 0.9 && p.y > innerHeight * 0.12 && p.y < innerHeight * 0.88, { style } = document.documentElement;
  style.setProperty('--eye-x', `${Math.round(on ? p.x : innerWidth / 2)}px`); style.setProperty('--eye-y', `${Math.round(on ? p.y : innerHeight / 2)}px`);
}

// ------------------------------------------------------------------ switches, see features.js
/** What went on or off, id -> words. Twice is as before. Only development hears of it, once no menu and no film is in the way. */
const news = new Map();
onSwitch((f, now) => {
  if (f.id === 'films' && !now && game?.rig.playing && game.film?.name !== 'ending') game.rig.skip();
  if (game && channel() !== 'production' && !news.delete(f.id)) news.set(f.id, `${f.name} ${now ? 'on' : 'off'}`);
});
function tellNews(g) {
  if (!news.size || front.open || g.rig.playing) return;
  g.hud.notices.toast('Workshop', news.size > 3 ? `${news.size} switches changed` : [...news.values()].join(', '), 'new', g.hud.time); news.clear();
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
/** A skirmish has no film. The view stands over his own Frame and the seams around it, as close as all of them can be seen between the panels, and never so far that the Frame turns into a symbol. */
function lookOut(g) {
  const m = frameOf(g) || g.sim.unitsOf(g.me)[0]; if (!m) return;
  const { map } = g.sim, { rig } = g, seen = [m, ...map.seams.filter(s => Math.hypot(s.x - m.x, s.z - m.z) < 56)], mid = k => (Math.min(...seen.map(p => p[k])) + Math.max(...seen.map(p => p[k]))) / 2;
  const top = innerHeight * (rig.coverAbove ?? 0.12), foot = innerHeight * (1 - Math.max(0.1, rig.coverBelow)), fits = p => { const q = g.world.project(p.x, map.heightAt(p.x, p.z), p.z); return !q.behind && q.x > innerWidth * 0.08 && q.x < innerWidth * 0.92 && q.y > top && q.y < foot; };
  for (let dist = 76; ; dist += 6) { rig.jumpTo(mid('x'), mid('z'), dist, 0); if (dist > 150 || seen.every(fits)) return; }
}
function playIntro(g) {
  const m = g.sim.unitsOf(0)[0], x = m?.x ?? 96, z = m?.z ?? 416, tall = innerWidth < innerHeight * 0.75;
  // a little above the middle, clear of the panels. Upright, a step further back: the four seams of the first task lie left and right of him
  const home = { x: tall ? x + 2 : x, z: z + 8, dist: tall ? 86 : 72, yaw: 0, pitch: 0.8, ms: 3800, ease: 'inout' };
  if (!on('films')) {                                      // the last picture of the film and all that its end sets free, and the lens is back in its usual angle before anyone looks
    playShots(g, [home]); g.rig.skip(); for (let i = 0; i < 4; i++) g.rig.update(0.25); return;
  }
  g.world.fog.reveal = true; g.world.fog.update(0, true);
  const { over, gate, glass } = g.sim.map.places.film;
  g.rig.jumpTo(over.x, over.z, over.dist, 0);
  playShots(g, [
    { ...gate, dist: 250, yaw: 0.5, pitch: 0.62, ms: 0 },
    { ...glass, dist: 120, yaw: 0.12, pitch: 0.5, ms: 5200, ease: 'inout' },
    home,
  ]);
  g.film = { name: 'intro', t: 0 };
  caption(BRIEFING.title, BRIEFING.place);
}
/** The Hierarch comes down (after 2.7 s), gets up, and is looked in the face while Corvin Ash says who he was. */
const LANDED = 4.5, ARRIVAL = 24;
const ON_LANDING = { dist: 100, yaw: 0.25, pitch: 0.24, lift: 12 };
function playArrival(g, { x, z }) {
  if (!on('films')) { g.setSpeed(Math.min(1, g.speed)); return; }             // he is still heard at his own pace
  const slow = g.speed < 1 && g.speed; g.setSpeed(1);
  g.world.fog.reveal = true;
  playShots(g, [
    { x, z, dist: 190, yaw: 0.6, pitch: 0.6, ms: 900, ease: 'out' },
    { x, z, ...ON_LANDING, ms: 3600, ease: 'inout' },
    { ms: (ARRIVAL - LANDED) * 1000 },
  ], () => {
    const b = g.sim.mission.boss; g.input.enabled = true; if (slow) g.setSpeed(slow);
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
  const { x, z } = e, { all } = g.sim.map.places.film, far = g.sim.map.size / 512;        // a wider basin is looked at from higher up
  g.setSpeed(1); g.select([]); g.ui.mode = null;
  playShots(g, [
    { x, z, dist: 96, yaw: 0.5, pitch: 0.6, ms: 1100, ease: 'out' },
    { x, z, dist: 62, yaw: 0.05, pitch: 0.42, ms: 7400, ease: 'inout' },
    { ...all, dist: 720 * far, yaw: 0, pitch: 1.5, ms: 5200, ease: 'inout' },
    { ...all, dist: 690 * far, yaw: 0.05, pitch: 1.5, ms: 21000, ease: 'linear' },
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
  else if (p !== 'done') setMood(heat > 26 ? 'battle' : heat > 7 || p === 'anvil' || p === 'second' ? 'tension' : 'calm', now);
}

// ------------------------------------------------------------------ loop
let acc = 0, advised = false;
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
  if (g.world.heavy && !advised && settings.preset !== 'low' && !g.rig.playing) { advised = true; g.hud.notices.toast('Running slowly?', 'Settings, Graphics, Low', '', g.hud.time, 10); }
  audio.handle(events, { x: g.rig.x, z: g.rig.z, dist: g.rig.dist, yaw: g.rig.yaw }, sim);
  updateMood(g, events, dt); tellNews(g);
  for (const e of events) {
    if (e.t === 'cine' && e.name === 'arrival') playArrival(g, e);
    if (e.t === 'choice') g.setSpeed(Math.min(1, g.speed));             // the time to answer is counted on the battle clock
    if (e.t === 'cine' && e.name === 'ending') playEnding(g, e);
    if (e.t === 'cine' && e.name === 'defeat') g.setSpeed(1);                  // the last words are spoken at their own pace
    if (e.t === 'over') finish(g, e.result);
  }
  g.world.render();
}
function finish(g, result) {
  if (g.ended) return; g.ended = true; carry?.over(); g.input.enabled = false; letterbox(false); caption(null);
  if (result === 'victory' && !battle) { const w = store.get('progress', {}); w.m1 = Math.max(w.m1 || 0, { recruit: 1, marshal: 2, warlord: 3 }[g.difficulty] || 1); store.set('progress', w); }
  audio.music(result);
  setTimeout(() => { if (game === g) { $('hud').hidden = true; const { mission } = g.sim; front.showResult(result, { ...mission.stats(), ...(battle && { out: [...mission.out] }) }, g.sim.diplomacy.list()); } }, result === 'victory' && g.signals ? 250 : 1200);
}
let rate = null, drawn = 0, since = 0;
/** The small number near the clock, for whoever asked for it. On ground no panel uses: under the gauges, or on a phone under the clock. */
function placeRate() {
  const c = document.querySelector('.clockbar')?.getBoundingClientRect(), g = document.querySelector('.gauges')?.getBoundingClientRect(); if (!c || !g) return;
  const wall = document.querySelector('.cheats-open:not(.film) .cheats, .toolkit-open:not(.film) .toolkit')?.getBoundingClientRect().left ?? c.left;       // an open panel beside the clock
  const [right, top] = game?.hud?.phone ? [innerWidth - c.right, c.bottom + 52] : [innerWidth - wall + 8, g.bottom + 6];
  rate.style.right = `${Math.round(right)}px`; rate.style.top = `${Math.round(top)}px`;
}
function showRate(on) {
  if (on && !rate) { rate = document.createElement('div'); rate.id = 'rate'; $('hud').before(rate); }        // under the panels: it never covers one
  else if (!on && rate) { rate.remove(); rate = null; }
}
function loop(now) {
  requestAnimationFrame(loop);
  if (!screenClock.frame(now, settings.fps)) return;                      // the player asked for fewer frames
  if (rate) { drawn++; if (now - since > 500) { rate.textContent = game ? Math.round(drawn * 1000 / (now - since)) : ''; if (game) placeRate(); since = now; drawn = 0; } }
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
  try { frameOnce(dt); } catch (e) { report(e); }
}
let reported = 0;
function report(e) { if (reported++ < 5) console.error(e); }

function resize() {
  if (!game) return;
  // the panels above and below, so the whole basin can be seen between them. A phone has far less of both
  game.hud?.fit(); const phone = game.hud?.phone, tall = innerHeight > innerWidth;
  game.rig.coverBelow = phone ? (tall ? 110 : 24) / innerHeight : Math.min(0.42, 216 / innerHeight);
  game.rig.coverAbove = phone ? (tall ? 190 : 44) / innerHeight : null;
  game.world.resize(innerWidth, innerHeight);
  if (front.over) markEye(game);
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => { for (const ms of [80, 350, 900]) setTimeout(() => dispatchEvent(new Event('resize')), ms); });   // an iPhone turns first and measures later
/** Nobody is watching: stop the clock. While loading there is no battle to pause yet, so start() asks again at the end. */
function pauseIfAway() { if (document.hidden && settings.awayPause && game && !loading && !game.paused && !game.ended && !globalThis.__tb) game.openMenu(); }
document.addEventListener('visibilitychange', pauseIfAway);
/** A battle is not saved, so the browser asks before a closed tab or a stray Back throws it away. */
addEventListener('beforeunload', e => { if (!carry?.leaving && (game || loading) && !game?.ended) { e.preventDefault(); e.returnValue = ''; } });
addEventListener('pointerdown', () => audio.unlock(), { once: true });

applySettings(settings);
/** Keeps a battle over a reload and over a new version. The live game neither has it nor loads it. */
let carry = null;
if (channel() !== 'production') import('./ui/carry.js').then(m => { carry = m.carry({ front, start, switched, game: () => game, busy: () => loading, prepare: async own => { await toolkit.load(); toolkit.prepare(own); } }); }).catch(report);
front.showMenu(); audio.music('menu');
globalThis.dressed.then(() => { $('boot').classList.add('gone'); setTimeout(() => $('boot').remove(), 600); });         // the letters have arrived, see index.html
requestAnimationFrame(t => { last = t; loop(t); });
