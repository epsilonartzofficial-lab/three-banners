// Keeps the battle over a reload. Development only: main.js loads this file nowhere else, and everything hangs on the switch
// 'carryOver' in features.js, asked at the moment it acts.
//
//   A new version on the site     a quiet line in the battle. "Take it now": the battle is put away, the page loads the new
//                                 version and goes on where it was. "Later": at the end of the battle, or from the pause menu
//   Every 20 seconds              the battle is kept, also when the page is left. The title page offers "Continue the battle"
//
// No reload without a click, and never two for one click. The page that is left gives up nothing: the battle is only gone from
// it once it lies in the drawer (carry-store.js) and the new page can really be had. The new page first plays a moment of the
// kept battle on the side (rehearse in sim/snapshot.js). If that breaks, it says so and offers a new one.
//
// The page: main.js hands over { front, start(level, kept, skirmish), game(), busy(), switched, prepare }. What a kept battle consists of
// beside the simulation is in carry-view.js. prepare(own) is called with the plain fields of the kept simulation before anything
// is unfolded: whoever writes into the data for one battle (other numbers for a machine) does it there, so that they are the
// numbers the battle finds. Otherwise its machines would take on those of the data, as they do in a newer version.
import { snapshot, restore, rehearse, FORM } from '../sim/snapshot.js';
import { MISSION1 } from '../data/mission1.js';
import { on, onSwitch } from '../features.js';
import { store } from './carry-store.js';
import { battleOf, inShort } from './front-skirmish.js';
import { viewOf, showView } from './carry-view.js';
import { el } from './relations.js';
import { say } from './device.js';

const EVERY = 20, SOON = 5;                              // seconds between two records, and until the first one
const LOOK = 30000, SULK = 60000, STANDS = 40;                                   // between two looks for a new version, how long one that could not be had is not offered again, and how many seconds the line stands there
const TICKET = 'tb.carry', FRESH = 5 * 60000;            // what the old page tells the new one, and for how long it counts
const PATIENCE = 12000;                                  // with a site that does not answer
const VERSION = /^[\w.-]{1,40}$/, WORDS = 160;

const site = () => document.querySelector('meta[name=version]')?.content || 'dev';
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const words = t => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, WORDS) : '');
const session = {
  take(k) { try { const v = JSON.parse(sessionStorage.getItem(k)); sessionStorage.removeItem(k); return v; } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, v); return true; } catch { return false; } },
};

export function carry({ front, start, game, busy, switched, prepare }) {
  let next = null;                                       // { v, news }: a newer version than this page
  let answer = '';                                       // 'later' if he said so, 'silent' if he let the line go by: then only the menus have it
  let kept = null;                                       // the label of the battle in the drawer, if it can go on here
  let works = true, saved = 0, tick = -1, line = null, sulk = 0, stood = 0, moving = false, opening = false;

  const me = {
    /** The page is on its way to the new version and need not ask whether to leave. */
    leaving: false,
    /** The battle on the field is over, or he has begun another one: what lies in the drawer is worth nothing now. */
    over() { kept = null; tick = -1; saved = performance.now() - (EVERY - SOON) * 1000; store.clear(); },
    /** Puts the battle away at this very moment. */
    keep(trip = false) { const g = game(); return g && !busy() && !g.ended && !g.sim.over && on('carryOver') ? put(g, trip) : Promise.resolve(false); },
    /** The battle is behind him: the time for the new version he wanted later. True when the page is leaving. */
    move(level = '', skirmish = null) { if (!next || answer !== 'later' || moving || performance.now() < sulk || !on('carryOver')) return false; leave({ start: level, skirmish }); return true; },
  };

  // ------------------------------------------------------------ into the drawer
  async function put(g, trip) {
    const head = { form: FORM, site: site(), level: g.difficulty, skirmish: battleOf(g.sim), time: g.sim.time, tick: g.sim.tickNo, at: Date.now() };
    saved = performance.now(); tick = g.sim.tickNo; let body;
    try { body = { tick, snap: snapshot(g.sim), view: viewOf(g) }; } catch (e) { if (works) console.warn('This battle cannot be kept:', e); works = false; return false; }
    kept = head; works = await store.put({ head, body }, trip); if (!works && kept === head) kept = null; menuAgain(); return works;
  }

  // ------------------------------------------------------------ and out of it
  /** Goes on with the battle in the drawer. `news`: a word about the version that brought it here. `at`: the label of the one that was sent here, `sent`: who plays in it, if it is a skirmish. */
  async function goOn(news = '', at = 0, sent = null) {
    if (opening || busy() || game()) return; opening = true; front.battle = kept?.skirmish || sent || null; front.showLoading(0.02, 'Unfolding the battle');       // at once: a second click finds nothing to press
    const box = (at && await store.arrive(at)) || await store.read(), level = box?.head.level, skirmish = box?.head.skirmish;
    const lost = why => { console.warn('The kept battle cannot go on:', why); opening = false; kept = front.battle = null; if (box) store.mark({ ...box.head, failed: site() }); front.reveal(); front.backdrop('title'); front.go('lost', { level, skirmish }, true); };
    if (!box) { lost('nothing there'); return; }
    let sim, left; await new Promise(r => setTimeout(r, 60));
    try { await prepare?.(box.body.snap?.sim?.own || {}); rehearse(box.body.snap); ({ sim, left } = restore(box.body.snap)); } catch (e) { lost(e); return; }
    tick = sim.tickNo; saved = performance.now(); opening = false;
    start(level, {
      sim, view: g => showView(g, box.body.view), failed: lost,
      ready(g) { front.reveal(); front.backdrop(null); front.go('carried', { news, left, level, skirmish, time: sim.time, go: () => go(g) }, true); },
    });
  }
  /** On with it. The menu lets go of the battle, and a question that waits there takes no answer from the second half of a double click. */
  const go = g => { front.stage.onclick = null; front.click('close'); front.hide(); g.hud.choice.wakeAt = performance.now() + 600; g.setPaused(false); };
  /** What a battle is called: the mission by its level, a skirmish by who fights whom. The label may come from another version. */
  const nameOf = ({ level, skirmish }) => { try { if (skirmish) return inShort(skirmish); } catch { /* it is still a battle */ } return MISSION1.difficulty[level]?.label || ''; };
  const what = news => (news ? el('p', { class: 'fr-news' }, el('b', { text: 'New' }), el('span', { text: news })) : null);
  front.view_carried = ({ news, left, level, skirmish, time, go }) => {
    front.stage.onclick = e => { if (front.el.dataset.screen === 'carried' && !e.target.closest('button')) go(); };       // anywhere will do
    return el('main', { class: 'fr-menu fr-pause fr-carried' },
      el('header', {}, el('h2', { text: 'The battle goes on' }), el('p', { class: 'fr-tag', text: `${nameOf({ level, skirmish })}, ${clock(time)}. Everything stands where you left it.` }),
        left ? el('p', { class: 'fr-tag', text: `${left === 1 ? 'One machine is' : `${left} machines are`} gone: this version no longer has them.` }) : null,
        what(news)),
      front.pole([{ label: say('Tap to go on', 'Click to go on'), main: true, onClick: go }]));
  };
  /** He wanted the new version later and has begun another battle now. It waits for him, because a page without a click has no sound. */
  front.view_fresh = ({ news, level, skirmish }) => el('main', { class: 'fr-menu fr-pause' },
    el('header', {}, el('h2', { text: 'The new version is here' }), what(news)),
    front.pole([{ label: 'Start the battle', note: nameOf({ level, skirmish }), main: true, onClick: () => start(level, null, skirmish) }, { label: 'Back to title', onClick: () => front.showMenu() }]));
  front.view_lost = ({ level, skirmish }) => el('main', { class: 'fr-menu fr-pause' },
    el('header', {}, el('h2', { text: 'This battle cannot go on' }), el('p', { class: 'fr-tag', text: 'This version is too different from the one it began in, or the record of it is damaged. Everything else is as it was.' })),
    front.pole([{ label: 'Start a new battle', note: nameOf({ level, skirmish }), main: true, onClick: () => { me.over(); start(MISSION1.difficulty[level] ? level : front.level, null, skirmish); } }, { label: 'Back to title', onClick: () => front.showMenu() }]));

  // ------------------------------------------------------------ a newer version
  async function look() {
    const mine = site(); if (mine === 'dev' || document.hidden || moving || !on('carryOver')) return;       // on the workbench there is no such file
    try {
      const r = await fetch('version.json?' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
      const { v, news } = await r.json(); if (typeof v !== 'string' || !VERSION.test(v)) return;
      if (v === mine) next = null; else if (v !== next?.v) { next = { v, news: words(news) }; answer = ''; sulk = stood = 0; } else return;
      paint(); menuAgain();
    } catch { /* offline: next time */ }
  }
  /** To the new version. With the battle, or with the wish for a new one, or only to the title. */
  async function leave(wish) {
    const { v, news } = next, g = game(), was = g && (front.open ? g.held : g.paused); moving = true; paint();
    front.showLoading(0.02, 'Fetching the new version'); if (g) g.setPaused(true);
    const stay = why => {                                                                              // nothing was given up yet
      moving = false; sulk = performance.now() + SULK; if (!wish.battle) { if (wish.start) start(wish.start, null, wish.skirmish); else front.showMenu(); return; }
      front.hide(); g.setPaused(was); g.hud.notices.toast('Not yet', why, 'warn', g.hud.time, 9); paint();
    };
    const page = await fetch('./?v=' + v, { cache: 'reload', signal: AbortSignal.timeout?.(PATIENCE) }).then(r => (r.ok ? r.text() : '')).catch(() => '');           // is it really there already?
    if (!page.includes(`content="${v}"`)) return stay('It is still on its way to you. Try again in a minute.');
    const mine = !wish.battle || await me.keep(true), sent = wish.battle && kept?.at, there = await store.read();       // read back, whatever it is: then it is really written
    if (wish.battle && !(mine && there)) return stay('This browser cannot keep a battle. The new version waits until this one is over.');
    session.set('tb.try', v);                                                                         // index.html looks once more by itself: not for this one
    session.set(TICKET, JSON.stringify({ v, news, at: Date.now(), sent, ...(sent && { skirmish: kept.skirmish }), ...wish }));
    me.leaving = true; location.replace('./?v=' + v);
    setTimeout(() => { me.leaving = false; stay('The page did not change. Try again in a minute.'); }, 15000);
  }
  const take = () => { if (next && !moving) leave(game() && !game().ended ? { battle: true } : {}); };

  /** The quiet line. It stands where the news of the battle stands, so it covers nothing of its own and goes away with a film, or by itself after a while. */
  function paint() {
    const g = game(), want = g && !busy() && !moving && !g.ended && next && !answer && performance.now() > sulk && on('carryOver') && !g.sim.mission?.choice && !g.sim.mission?.ending;
    if (want && !front.open && line?.offsetParent && ++stood > STANDS) { answer = 'silent'; line.remove(); line = null; return; }
    if (!want) { line?.remove(); line = null; return; }
    if (!line) {
      const press = (text, cls, act) => el('button', { type: 'button', class: cls, text, on: { click: () => { front.click(); act(); } } });
      line = el('div', { class: 'carry-line', role: 'status' }, el('b', { text: 'A new version is ready' }), el('small', { text: 'The battle goes on where it is' }),
        el('span', {}, press('Take it now', 'main', take), press('Later', '', () => { answer = 'later'; paint(); })));
    }
    const host = g.hud.notices.toasts; if (line.parentNode !== host) host.prepend(line);
  }
  /** What the menus show of all this, see `more` in front.js. */
  front.more = where => {
    if (!on('carryOver')) return [];
    const fresh = next && (where === 'pause' ? { label: 'Take the new version', note: 'The battle goes on where it is.', onClick: take } : { label: 'New version', note: 'Ready to take', onClick: take });
    return where === 'pause' ? [fresh] : [kept && { label: 'Continue the battle', note: `${nameOf(kept)}, ${clock(kept.time)}`, main: true, onClick: () => goOn() }, fresh].filter(Boolean);
  };
  front.keeps = () => works && on('carryOver');
  function menuAgain() { if (front.open && front.stack[front.stack.length - 1]?.name === 'menu') { front.render(); front.stage.firstChild.style.animation = 'none'; } }

  // ------------------------------------------------------------ by itself
  setInterval(() => { paint(); const g = game(); if (g && !document.hidden && g.sim.tickNo !== tick && performance.now() - saved > (works ? EVERY : 6 * EVERY) * 1000) me.keep(); }, 1000);
  setInterval(look, LOOK);
  const away = () => { const g = game(); if (g && g.sim.tickNo !== tick) me.keep(); };
  addEventListener('pagehide', away); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); else look(); });
  onSwitch(f => { if (f.id === 'carryOver') { paint(); menuAgain(); look(); } });
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('../../css/carry.css', import.meta.url).href }));

  (async () => {
    const ticket = session.take(TICKET); await switched; look(); if (!on('carryOver')) return;
    const good = ticket && Math.abs(Date.now() - ticket.at) < FRESH; if (good && ticket.v !== site()) sulk = performance.now() + SULK;
    if (good && ticket.battle) { goOn(words(ticket.news), ticket.sent, ticket.skirmish); return; }
    if (good && MISSION1.difficulty[ticket.start]) { if (!busy() && !game()) front.go('fresh', { news: words(ticket.news), level: ticket.start, skirmish: ticket.skirmish }, true); return; }
    const box = await store.read(); if (!box || game() || busy()) return;
    try { if (box.head.form !== FORM || box.head.failed === site() || !MISSION1.difficulty[box.head.level]) return; rehearse(box.body.snap, 10); kept = box.head; menuAgain(); } catch { /* a broken record is no news: there is just no offer */ }
  })();
  return me;
}
