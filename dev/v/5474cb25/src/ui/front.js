// Everything before, between and after the battle: title menu, dossiers, campaign, briefing, pause, loading, result.
//
//   new Front(root, { settings, audio, onStart(difficultyId, battle), onResume(), onRestart(), onQuit(), onSettings(settings) })
//   .showMenu() .showBriefing() .showPause() .showResult(result, stats, relations) .showLoading(p, text) .showFailed() .hide()   .open -> bool
//   .battle   the skirmish that is fought or loading, see front-skirmish.js, or null for the mission. main.js keeps it up to date
//
// While any screen is open the HUD behind it is inert and no key press reaches the game.
import { FACTIONS, FACTION_ORDER, RELATION_BANDS, RELATION_HISTORY, START_RELATIONS, bandOf, relKey } from '../data/factions.js';
import { WORLD, SPEAKERS, CAMPAIGN, BRIEFING, RESULT, TIPS, IDEAS, HOWTO, plain } from '../data/story.js';
import { MISSION1 } from '../data/mission1.js';
import { groundOf } from '../sim/map.js';
import { surveyOf, groundRow, groundNow, seamsIn } from './front-maps.js';
import { skirmishPage, skirmishResult } from './front-skirmish.js';
import { spotGlyph, RICH_COLOR } from './spot-glyph.js';
import { bannerSVG } from './banners.js';
import { dyeOf } from '../render/sides.js';
import { portraitSVG } from './portraits.js';
import { KeyArt } from './keyart.js';
import { RelationsTriangle, el, signed, reducedMotion } from './relations.js';
import { settingsScreen, versionLine } from './front-settings.js';
import { workshopScreen } from './front-workshop.js';
import { channel } from '../features.js';
import { here, isApplePhone, isInstalled, isTouch, onDevice } from './device.js';
import { keyOf } from './keys.js';
import { ICON } from './hud-icons.js';
import { cheats } from './cheats.js';
import { toolkit } from './toolkit.js';
import { on } from '../features.js';

const THREE = FACTION_ORDER.slice(0, 3), LEVELS = Object.keys(MISSION1.difficulty);
const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(`threebanners.${key}`)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(`threebanners.${key}`, JSON.stringify(value)); } catch { /* storage is optional */ } },
};
const ARROW = '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M12.5 4L6.5 10L12.5 16" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
/** The square with the arrow that every iPhone shows. */
const SHARE = '<svg viewBox="0 0 20 20" width="17" height="17" role="img" aria-label="the square with an arrow"><path d="M10 12.500V2.500M6.500 5.500L10 2L13.500 5.500M7 8H4.500V17.500H15.500V8H13" fill="none" stroke="currentColor" stroke-width="1.700"/></svg>';
/** A flag tied to its pole: what a locked mission looks like. */
const FURLED = '<svg viewBox="0 0 20 66" width="20" height="66" aria-hidden="true"><path d="M0 2C8 1 14 5 13.5 14C13 19 10.500 20 10.500 22C15 27 15 37 10 43C11 50 7 60 0 65Z" fill="#56756b"/><path d="M0 2C4 3 7 7 6.500 14C6 19 5.500 20 5.500 22C8 28 8 37 5 43C5.500 51 4 58 0 65Z" fill="#304a43"/><path d="M9 5C10.500 9 10.500 14 8.500 19M9.500 26C11.500 31 11 37 8.500 41M8 46C8 51 6 56 3 60" fill="none" stroke="#8fada3" stroke-width="1.300"/><path d="M0 21.500H11.500M0 43.500H11" stroke="#d9a673" stroke-width="3"/></svg>';

// ---------------------------------------------------------------- words that belong to the screens themselves
/** Fingers on glass, for the page that explains them. The other pictures there are the ones on the real buttons. */
const hand = d => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8">${d}</svg>`;
const FINGERS = {
  tap: hand('<circle cx="12" cy="12" r="3.600" fill="currentColor"/><circle cx="12" cy="12" r="8.500"/>'),
  twice: hand('<circle cx="12" cy="12" r="2.600" fill="currentColor"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="9.600"/>'),
  hold: hand('<circle cx="12" cy="12" r="3.600" fill="currentColor"/><path d="M12 3.500a8.500 8.500 0 1 1-8.500 8.500"/>'),
  drag: hand('<circle cx="6" cy="18" r="3.600" fill="currentColor"/><path d="M10 14L19 5M12.500 5H19v6.500"/>'),
  pinch: hand('<circle cx="8.500" cy="15.500" r="2.800" fill="currentColor"/><circle cx="15.500" cy="8.500" r="2.800" fill="currentColor"/><path d="M5.500 18.500L2.500 21.500M2.500 17v4.500H7M18.500 5.500L21.500 2.500M17 2.500h4.500V7"/>'),
  box: hand('<path d="M7 5h14v14H7z" stroke-dasharray="3 2.500"/><circle cx="7" cy="5" r="3.600" fill="currentColor"/>'),
};
const cap = k => (k[0] === '@' ? keyOf(k.slice(1)) : k);
// What the archive forgot to burn. [text, redacted?] pieces.
const LEAKS = [
  [['Seat four of the Accord. Vacated by order of the other three, thirty-one years ago.']],
  [['Charge read in the hall: trading '], ['their own children', true], [' to the '], ['Byonders', true], ['.']],
  [['Sentence: exile. The name was burned off the wall before the ink was dry.']],
  [['Last headcount: '], ['four hundred thousand', true], ['. Current headcount: nobody has asked.']],
];

const mmss = s => { s = Math.max(0, Math.round(Number(s) || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const whole = n => Math.round(Number(n) || 0).toLocaleString('en-US');

export class Front {
  constructor(root, { settings = {}, audio = null, onStart, onResume, onRestart, onQuit, onSettings } = {}) {
    this.root = root; this.audio = audio; this.settings = settings;
    this.on = { start: onStart, resume: onResume, restart: onRestart, quit: onQuit, settings: onSettings };
    this.more = this.keeps = null;                          // set by ui/carry.js: what a kept battle and a new version add to the menus, and whether battles are kept at all
    this.stack = []; this.keyed = false; this.art = null; this.map = null; this.battle = null;
    this.pop = null;                                        // { el, close() }: a list that stands over the page. Esc closes it first, the arrow keys stay in it
    const saved = store.get('level', 'marshal'); this.level = LEVELS.includes(saved) ? saved : LEVELS[1] || LEVELS[0];
    this.setMotion(settings.motion);
    this.artHost = el('div', { class: 'fr-art' }); this.stage = el('div', { class: 'fr-stage' });
    this.el = el('div', { class: 'fr', hidden: true }, this.artHost, el('div', { class: 'fr-shade' }), this.stage);
    root.append(this.el); this.trying = channel() !== 'production'; if (this.trying) this.el.append(el('p', { class: 'fr-mark', text: versionLine('development') }));
    this.onKey = e => this.key(e);
    addEventListener('keydown', this.onKey, true); // capture, and registered before the game's own listener
    addEventListener('pointerdown', () => { this.keyed = false; }, true);
    onDevice(() => { clearTimeout(this.turning); this.turning = setTimeout(() => this.refresh(), 350); });       // after the tap that told us, or its click would find nothing
    this.el.addEventListener('pointerover', e => { const b = e.target.closest?.('button'); if (b && b !== this.hovered && !b.disabled && e.pointerType === 'mouse') this.audio?.ui?.('hover'); this.hovered = b; });
  }
  get open() { return !this.el.hidden; }
  /** Is there a battle behind this screen? */
  get over() { return this.el.classList.contains('fr-over'); }

  // ---------------------------------------------------------------- contract
  showMenu() { this.reveal(); this.backdrop('title'); this.go('menu', null, true); }
  showBriefing() { this.reveal(); if (!this.art) this.backdrop('title'); this.go('briefing', null, !this.stack.length); }
  showPause() { this.reveal(); this.backdrop(null); this.go('pause', null, true); }
  showResult(result, stats, relations) {
    const won = result === 'victory', now = this.readRelations(relations);
    if (stats?.skirmish) { this.reveal(); this.backdrop(won ? 'victory' : 'defeat'); this.go('result', { won, stats, cheated: cheats.used, tuned: toolkit.words }, true); return; }       // no part of the campaign
    if (won) { const p = store.get('progress', {}); if (!p.m1) { p.m1 = LEVELS.indexOf(this.level) + 1; store.set('progress', p); } }
    store.set('relations', now);
    this.reveal(); this.backdrop(won ? 'victory' : 'defeat'); this.go('result', { won, stats: stats || {}, relations: now, cheated: cheats.used, tuned: toolkit.words }, true);
  }
  showLoading(p, text) {
    if (!this.open || this.stack[this.stack.length - 1]?.name !== 'loading') { this.reveal(); this.art?.stop(); this.go('loading', null, true); }
    this.loader.set(Math.min(1, Math.max(0, Number(p) || 0)), text || '');
  }
  showFailed() { this.reveal(); this.backdrop(null); this.go('failed', null, true); }
  hide() {
    this.el.hidden = true; this.stack.length = 0; this.leave(); this.stage.replaceChildren();
    this.art?.dispose(); this.art = null; this.artHost.classList.remove('ready'); // hands the GPU back to the battle
    this.shield(false);
  }

  // ---------------------------------------------------------------- plumbing
  reveal() { this.el.hidden = false; this.shield(true); }
  shield(on) {
    document.documentElement.classList.toggle('front-open', on);
    for (const id of ['hud', 'view']) { const n = document.getElementById(id); if (n) n.inert = on; }
  }
  /** mood: 'title' | 'victory' | 'defeat', or null for no picture (the paused battle shows through). */
  backdrop(mood) {
    this.el.classList.toggle('fr-over', !mood);
    if (!mood) { this.art?.dispose(); this.art = null; return; }
    const lead = (mood !== 'title' && this.battle?.players[0].faction) || 'solmark';                       // after a skirmish his own flag
    if (!this.art || this.art.lost || this.art.lead !== lead) { this.art?.dispose(); this.artHost.classList.remove('ready'); this.art = new KeyArt(this.artHost, lead); }
    this.art.setMood(mood); this.art.start();
  }
  /** Opens a screen on top of the current one, or in place of everything when fresh. */
  go(name, data = null, fresh = false) {
    if (fresh) this.stack.length = 0;
    const from = this.stack[this.stack.length - 1]; if (from) from.at = [...this.stage.querySelectorAll('button, input')].indexOf(document.activeElement); // so Back can return there
    this.stack.push({ name, data }); this.render();
  }
  back() { if (this.stack.length < 2) return false; this.stack.pop(); this.audio?.ui?.('close'); this.render(); return true; }
  leave() { this.map?.stop(); this.pop = null; this.loader = null; this.catching = null; clearInterval(this.tipTimer); }
  /** The same screen again for other hands. Words and rows differ between a phone and a computer. */
  refresh() {
    const top = this.stack[this.stack.length - 1]; if (!this.open || !['howto', 'settings', 'skirmish'].includes(top?.name)) return;
    const at = this.stage.scrollTop; this.render(); this.stage.firstChild.style.animation = 'none'; this.stage.scrollTop = at;
  }
  render() {
    const top = this.stack[this.stack.length - 1], { name, at = -1 } = top; this.leave();
    const view = this[`view_${name}`](top.data || (top.data = {})); view.classList.add('fr-view'); view.tabIndex = -1;
    this.el.dataset.screen = name; this.stage.replaceChildren(view); this.stage.scrollTop = 0;
    if (this.art) { if (['menu', 'level', 'result'].includes(name)) this.art.start(); else this.art.stop(); } // no cloth physics behind a full page
    const first = this.keyed ? view.querySelectorAll('button, input')[at] || view.querySelector('[data-first]') || view.querySelector('button') : null; (first || view).focus({ preventScroll: true });
  }
  click(name = 'click') { this.audio?.ui?.(name); }

  key(e) {
    if (!this.open) return;
    e.stopImmediatePropagation(); this.audio?.unlock?.();
    if (this.catching) { e.preventDefault(); if (!e.repeat) this.catching(e); return; }                  // settings wait for a letter
    const at = document.activeElement, name = this.stack[this.stack.length - 1]?.name, k = e.key;
    if (k === 'Tab') { this.keyed = true; return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'Escape' || (k === 'F10' && name === 'pause')) {
      e.preventDefault(); if (e.repeat || name === 'loading') return;
      if (this.pop) { this.click('close'); this.pop.close(); return; }
      if (!this.back() && name === 'pause') this.resume(); return;
    }
    if (k === 'F10') { e.preventDefault(); return; }
    if (k === 'Enter' && (at === document.body || at?.classList.contains('fr-view'))) { e.preventDefault(); this.keyed = true; this.stage.querySelector('[data-first]')?.click(); return; }
    const dir = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[k]; if (!dir) return;
    if (at?.type === 'range' && (k === 'ArrowLeft' || k === 'ArrowRight')) return;
    if (at?.classList.contains('fr-scroll')) return;
    e.preventDefault(); this.keyed = true;
    const list = [...(this.pop?.el || this.stage).querySelectorAll('button, input')].filter(n => !n.disabled && n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden'), i = list.indexOf(at);
    list[i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length]?.focus();
  }

  // ---------------------------------------------------------------- shared pieces
  /** The menu is a flagpole: each choice is a pennant that flies when you point at it. */
  pole(items) {
    return el('nav', { class: 'fr-pole' }, items.filter(Boolean).map(({ label, note, main, onClick }) => el('button', { type: 'button', class: `fr-pennant${main ? ' main' : ''}${note ? ' tall' : ''}`, 'data-first': main, on: { click: () => { this.click(); onClick(); } } }, el('span', { class: 'fr-cloth' }), el('b', { text: label }), note ? el('small', { text: note }) : null)));
  }
  head(title, extra) {
    return el('header', { class: 'fr-head' }, el('button', { type: 'button', class: 'fr-back', on: { click: () => this.back() } }, el('i', { html: ARROW }), el('span', { text: 'Back' })), el('h2', { text: title }), extra || null);
  }
  button(label, onClick, { main = false, quiet = false } = {}) { return el('button', { type: 'button', class: `fr-btn${main ? ' main' : ''}${quiet ? ' quiet' : ''}`, 'data-first': main, on: { click: () => { this.click(); onClick(); } } }, el('span', { text: label })); }
  plate(cls, ...kids) { return el('div', { class: `plate ${cls}` }, el('div', { class: 'in' }, ...kids)); }
  /** One pair as a row: names, a straight meter, the figure and the band. */
  relationRow(a, b, value, { note, was } = {}) {
    const band = bandOf(Math.round(value));
    return el('div', { class: 'fr-rel', style: { '--band': band.color } },
      el('span', { class: 'fr-rel-who' }, el('i', { html: bannerSVG(a, { w: 20, h: 20, plain: true }) }), el('i', { html: bannerSVG(b, { w: 20, h: 20, plain: true }) }), el('span', { text: `${FACTIONS[a].short} and ${FACTIONS[b].short}` })),
      el('span', { class: 'fr-rel-num' }, el('b', { text: signed(value) }), el('span', { text: band.label })),
      el('span', { class: 'fr-meter', 'aria-hidden': 'true' }, RELATION_BANDS.slice().reverse().map((q, i, all) => el('i', { class: q.id === band.id ? 'on' : '', style: { flex: `${(all[i + 1]?.min ?? 101) - q.min}`, background: q.color } })), was !== undefined && Math.round(was) !== Math.round(value) ? el('em', { class: 'was', style: { left: `${(was + 100) / 2}%` } }) : null, el('em', { style: { left: `${(value + 100) / 2}%` } })),
      note ? el('span', { class: 'fr-rel-note', text: note }) : null);
  }
  /** Accepts diplomacy.list(), a map of 'a|b' -> number, or nothing. */
  readRelations(r) {
    const out = { ...START_RELATIONS };
    if (Array.isArray(r)) for (const x of r) { if (x && FACTIONS[x.a] && FACTIONS[x.b]) out[relKey(x.a, x.b)] = Math.round(Number(x.value) || 0); }
    else if (r && typeof r === 'object') for (const k in r) if (k in out && Number.isFinite(r[k])) out[k] = r[k];
    return out;
  }
  setMotion(m) { if (m === 'full' || m === 'still') document.documentElement.dataset.motion = m; else delete document.documentElement.dataset.motion; }
  get won() { return (store.get('progress', {})?.m1 || 0) > 0; }
  resume() { this.click('close'); this.hide(); this.on.resume?.(); }

  // ---------------------------------------------------------------- title
  view_menu() {
    const words = WORLD.title.split(' '), more = this.more?.('menu') || [], kept = more.some(m => m.main);
    return el('main', { class: 'fr-menu' },
      el('header', {}, el('h1', { 'aria-label': WORLD.title }, words.map(w => el('span', { text: w }))), el('p', { class: 'fr-tag', text: WORLD.tagline })),
      this.pole([
        ...more,
        { label: 'Play', note: kept && 'Ends the one above', main: !kept, onClick: () => this.go('level') },
        on('skirmish') && { label: 'Skirmish', onClick: () => this.go('skirmish') },
        { label: 'Banners', onClick: () => this.go('banners') },
        { label: 'Campaign', onClick: () => this.go('campaign') },
        { label: 'How to play', onClick: () => this.go('howto') },
        { label: 'Settings', onClick: () => this.go('settings') },
        this.workshop(),
      ]), this.homeTip());
  }
  /** Safari on an iPhone keeps a third of the glass for itself. Said once, until it is put away. */
  homeTip() {
    if (!isApplePhone() || isInstalled() || store.get('hometip', false)) return null;
    const note = el('p', { class: 'fr-home' }, el('span', {}, 'For the whole screen: tap Share ', el('i', { html: SHARE }), ', then Add to Home Screen.'), el('button', { type: 'button', 'aria-label': 'Close', html: ICON.cross, on: { click: () => { this.click('close'); store.set('hometip', true); note.remove(); } } }));
    return note;
  }
  view_level() {
    setTimeout(() => this.warmMap(), 60); // the briefing map takes a moment to survey: start while the player reads
    const time = el('p', { class: 'fr-tag' }), say = (long = 'About twenty minutes.') => { time.textContent = `${CAMPAIGN[0].title}. ${long}`; }; say();
    return el('main', { class: 'fr-menu fr-level' },
      el('header', {}, el('h2', { text: 'How hard should the Varn push?' }), time),
      this.pole(LEVELS.map(id => ({ label: MISSION1.difficulty[id].label, note: MISSION1.difficulty[id].detail, main: id === this.level, onClick: () => { this.setLevel(id); this.go('briefing'); } }))),
      on('maps') ? groundRow(this, say) : null,
      this.button('Back', () => this.back(), { quiet: true }));
  }
  setLevel(id) { this.level = id; store.set('level', id); }
  /** A battle without the story, see front-skirmish.js. */
  view_skirmish() { return skirmishPage(this); }

  // ---------------------------------------------------------------- banners
  view_banners({ pick = 'solmark', relations } = {}) {
    const saved = store.get('relations', null), rel = this.readRelations(relations || saved), after = !!(relations || saved), open = this.won;
    const tri = new RelationsTriangle({ badge: 52 }), body = el('div', { class: 'fr-dossier' }), rows = el('div', { class: 'fr-rels' });
    const tabs = FACTION_ORDER.map(f => { const lit = f !== 'forsworn' || open; return el('button', { type: 'button', role: 'tab', class: `fr-tab${lit ? '' : ' unlit'}`, 'data-f': f, on: { click: () => { this.click(); show(f); } } }, el('i', { html: bannerSVG(f, { w: 40, h: 52, plain: true }) }), el('span', { text: lit ? FACTIONS[f].name : 'Name burned off' })); });
    const show = f => {
      pick = f; tabs.forEach((t, i) => { const on = FACTION_ORDER[i] === f; t.classList.toggle('on', on); t.setAttribute('aria-selected', String(on)); });
      body.replaceChildren(f === 'forsworn' && !open ? this.burnedRecord() : this.record(f)); body.scrollTop = 0;
      tri.set((a, b) => rel[relKey(a, b)], { revealed: open, animate: false, focus: f });
      const pairs = [['solmark', 'varn'], ['solmark', 'tidewright'], ['varn', 'tidewright']];
      rows.replaceChildren(...pairs.map(([a, b]) => { const r = this.relationRow(a, b, rel[relKey(a, b)], { note: RELATION_HISTORY[relKey(a, b)] }); r.classList.toggle('faded', THREE.includes(f) && a !== f && b !== f); return r; }));
      this.stack[this.stack.length - 1].data = { pick, relations };
    };
    show(pick);
    return el('main', { class: 'fr-page fr-banners' }, this.head('Banners'),
      el('div', { class: 'fr-tabs', role: 'tablist', 'aria-label': 'Banners' }, tabs), body,
      this.plate('fr-relations', el('h3', { text: 'Who hates whom' }), el('p', { class: 'fr-sub', text: after ? 'As the last battle left it.' : 'At first light on day 4,018.' }), tri.el, rows));
  }
  record(f) {
    const F = FACTIONS[f], who = SPEAKERS[F.leader.id];
    return el('article', { class: 'fr-record', style: { '--tint': F.color, '--pale': F.pale } },
      el('div', { class: 'fr-flag', html: bannerSVG(f, { w: 270, h: 360 }) }),
      el('div', { class: 'fr-story' }, el('h3', { text: F.name }), el('p', { class: 'fr-motto', text: F.motto }), el('p', { class: 'fr-doctrine', text: F.doctrine }), el('p', { text: F.history }), f === 'forsworn' ? el('p', { text: WORLD.byonders }) : null),
      el('figure', { class: 'fr-leader' }, el('div', { class: 'fr-photo', html: portraitSVG(F.leader.id) }), el('figcaption', {}, el('b', { text: F.leader.name }), el('span', { text: F.leader.role || who?.role || '' }))),
      el('ul', { class: 'fr-traits' }, F.strengths.map(s => el('li', { class: 'good', text: s })), el('li', { class: 'bad', text: F.weakness })));
  }
  burnedRecord() {
    return el('article', { class: 'fr-record burned' },
      el('div', { class: 'fr-flag', html: bannerSVG('forsworn', { w: 270, h: 360 }) }),
      el('div', { class: 'fr-story' }, el('h3', { text: 'Name burned off the record' }),
        LEAKS.map(line => el('p', { class: 'fr-leak' }, line.map(([text, gone]) => gone ? el('s', { 'aria-label': 'redacted' }, el('span', { 'aria-hidden': 'true', text })) : text)))),
      el('figure', { class: 'fr-leader' }, el('div', { class: 'fr-photo', html: portraitSVG('unknown') }), el('figcaption', {}, el('b', { text: 'No photograph' }), el('span', { text: 'The plate was scratched out by hand' }))),
      el('p', { class: 'fr-locknote', text: 'This record opens when Saltglass holds.' }));
  }

  // ---------------------------------------------------------------- campaign
  view_campaign() {
    const best = store.get('progress', {})?.m1 || 0;
    return el('main', { class: 'fr-page fr-campaign' }, this.head('Campaign'),
      el('section', { class: 'fr-premise' }, el('h3', { text: 'How it came to this' }), WORLD.premise.map((t, i) => el('p', { text: i || this.won ? t : WORLD.sealed }))),
      el('ol', { class: 'fr-missions' }, CAMPAIGN.map(m => el('li', { class: m.open ? 'open' : 'shut' },
        el('i', { class: 'fr-knot', html: m.open ? bannerSVG('solmark', { w: 44, h: 58 }) : FURLED }),
        el('div', {}, el('h3', { text: `${m.n}. ${m.title}` }), el('span', { class: 'fr-place', text: m.place }), el('p', { text: m.line }), m.open && best ? el('span', { class: 'fr-won', text: `Won on ${MISSION1.difficulty[LEVELS[best - 1]]?.label || 'Marshal'}` }) : null),
        m.open ? this.button('Go to briefing', () => this.go('briefing'), { main: true }) : el('span', { class: 'fr-locked', text: 'Locked' })))));
  }

  // ---------------------------------------------------------------- briefing
  warmMap() { const map = this.table(); map.survey(); return map; }
  /** The briefing map, showing the ground that is chosen. */
  table() { const map = this.map || (this.map = new BriefingMap()); map.use(groundNow()); return map; }
  view_briefing() {
    const pages = BRIEFING.pages; let at = 0;
    const map = this.table(), who = SPEAKERS[pages[0].speaker] || SPEAKERS.lunn;
    // every page is laid out in the same cell, so turning them never moves the buttons
    const sheets = pages.map(p => el('div', { class: 'fr-sheet' }, el('h3', { text: p.title }), el('p', { text: seamsIn(p.text) })));
    const dots = pages.map((p, i) => el('button', { type: 'button', class: 'fr-dot', title: p.title, 'aria-label': p.title, on: { click: () => { this.click('page'); turn(i); } } }));
    const next = el('button', { type: 'button', class: 'fr-turn', on: { click: () => { this.click('page'); turn((at + 1) % pages.length); } } }, el('span', { text: 'Next' }), el('i', { html: ARROW }));
    const turn = i => { at = i; sheets.forEach((s, n) => { s.classList.toggle('on', n === i); s.setAttribute('aria-hidden', String(n !== i)); }); dots.forEach((d, n) => { d.classList.toggle('on', n === i); d.setAttribute('aria-current', String(n === i)); }); map.focus(pages[i].focus); next.firstChild.textContent = i === pages.length - 1 ? 'From the top' : 'Next'; };
    const levels = LEVELS.map(id => el('button', { type: 'button', role: 'radio', class: 'fr-seg', on: { click: () => { this.click(); choose(id); } } }, el('span', { text: MISSION1.difficulty[id].label }))), detail = el('p', { class: 'fr-sub fr-two' });
    const choose = id => { this.setLevel(id); levels.forEach((b, i) => { b.classList.toggle('on', LEVELS[i] === id); b.setAttribute('aria-checked', String(LEVELS[i] === id)); }); detail.textContent = MISSION1.difficulty[id].detail; };
    const holder = el('div', { class: 'fr-map' }, map.canvas);
    const view = el('main', { class: 'fr-page fr-brief' }, this.head(BRIEFING.title, el('p', { class: 'fr-where', text: BRIEFING.place })),
      this.plate('fr-mapplate', holder),
      el('section', { class: 'fr-talk' }, el('figure', { class: 'fr-leader' }, el('div', { class: 'fr-photo', html: portraitSVG(who.id) }), el('figcaption', {}, el('b', { text: who.name }), el('span', { text: who.role }))),
        el('div', { class: 'fr-sheets', 'aria-live': 'polite' }, sheets), el('div', { class: 'fr-pager' }, dots, next)),
      el('section', { class: 'fr-orders' }, el('h3', { text: 'Objectives' }), el('ol', { class: 'fr-goals' }, BRIEFING.objectives.map(t => el('li', { text: t })))),
      el('section', { class: 'fr-launch' }, el('div', { class: 'fr-segs', role: 'radiogroup', 'aria-label': 'Difficulty' }, levels), detail, this.button('Launch', () => { this.click('launch'); this.audio?.unlock?.(); this.on.start?.(this.level); }, { main: true })));
    turn(0); choose(this.level); map.start(holder); return view;
  }

  // ---------------------------------------------------------------- how to play, settings
  /** Words about the story have no business in a battle without one. fits: may this stand there at all? word: how it is said there. */
  fits(words) { return !(words.story && this.battle); }
  word(text) { return this.battle ? plain(text) : text; }
  view_howto() {
    const w = text => this.word(text), ideas = el('section', { class: 'fr-ideas' }, IDEAS.filter(t => this.fits(t)).map(here).map(([t, d]) => el('div', {}, el('h3', { text: t }), el('p', { text: w(d) }))));
    if (isTouch()) return el('main', { class: 'fr-page fr-howto' }, this.head('How to play'),
      HOWTO.touch.map(([group, rows]) => el('section', { class: 'fr-moves' }, el('h3', { text: group }), el('ul', {}, rows.map(here).filter(r => r && (!r[3] || on(r[3]))).map(([pic, name, d]) => el('li', {}, el('i', { html: FINGERS[pic] || ICON[pic] }), el('div', {}, el('b', { text: name }), el('p', { text: w(d) }))))))), ideas);
    return el('main', { class: 'fr-page fr-howto fr-byhand' }, this.head('How to play'), ideas,
      this.plate('fr-controls', ...HOWTO.computer.map(([group, rows]) => el('section', {}, el('h3', { text: group }), el('dl', {}, rows.filter(r => !r[2] || on(r[2])).map(([k, d]) => [el('dt', {}, w(k).split('  ').map(x => el('kbd', { text: cap(x) }))), el('dd', { text: w(d) })]))))));
  }
  view_settings(data) { return settingsScreen(this, data); }
  /** The switches of features.js, in development only. */
  workshop() { return this.trying && { label: 'Workshop', onClick: () => this.go('workshop') }; }
  view_workshop() { return workshopScreen(this); }

  // ---------------------------------------------------------------- pause
  view_pause() {
    this.stage.onclick = e => { if (this.el.dataset.screen === 'pause' && e.target === this.stage) this.resume(); }; // the battle beside the menu
    return el('main', { class: 'fr-menu fr-pause' }, el('header', {}, el('h2', { text: 'Paused' }), el('p', { class: 'fr-tag', text: 'The salt is patient. Take your time.' })),
      this.pole([
        { label: 'Resume', main: true, onClick: () => this.resume() },
        ...(this.more?.('pause') || []),
        { label: 'How to play', onClick: () => this.go('howto') },
        { label: 'Settings', onClick: () => this.go('settings') },
        cheats.ready && { label: 'Cheats', onClick: () => { this.resume(); cheats.panel?.setOpen(true); } },
        toolkit.ready && { label: 'Toolkit', onClick: () => { this.resume(); toolkit.show(); } },
        this.workshop(),
        { label: this.battle ? 'Restart battle' : 'Restart mission', onClick: () => this.go('confirm', { title: this.battle ? 'Start this battle again?' : 'Start the mission again?', text: 'This battle will be lost.', yes: 'Restart', act: () => this.on.restart?.() }) },
        { label: 'Quit to title', onClick: () => this.go('confirm', { title: this.battle ? 'Leave this battle?' : 'Leave Saltglass?', text: this.keeps?.() ? 'The battle is kept. You can go on with it from the title page.' : `This battle will be lost. Nothing is saved ${this.battle ? 'on the way' : 'mid-mission'}.`, yes: 'Quit', act: () => this.on.quit?.() }) },
      ]));
  }
  view_confirm({ title, text, yes, act }) {
    return el('main', { class: 'fr-menu fr-pause' }, el('header', {}, el('h2', { text: title }), el('p', { class: 'fr-tag', text })),
      this.pole([{ label: 'Keep playing', main: true, onClick: () => this.back() }, { label: yes, onClick: act }]));
  }

  // ---------------------------------------------------------------- loading
  /** One flag for everybody who plays. The fourth pole stays bare only in the story. */
  view_loading() {
    const armies = this.battle ? this.battle.players.map(p => p.faction) : THREE;
    const flags = armies.map((f, i) => el('div', { class: 'fr-mast' }, el('div', { class: 'fr-hoist', html: bannerSVG(f, { w: 84, h: 110, dye: dyeOf(armies, i) }) }))), text = el('p', { class: 'fr-loadtext', text: ' ' }), fill = el('i'), tip = el('p', { class: 'fr-tip' });
    const bar = el('div', { class: 'fr-bar', role: 'progressbar', 'aria-label': 'Loading', 'aria-valuemin': '0', 'aria-valuemax': '100' }, fill);
    const tips = TIPS.filter(t => (!t.need || on(t.need)) && this.fits(t));
    let n = (Math.random() * tips.length) | 0; const say = () => { tip.textContent = this.word(here(tips[n])); }; say();
    this.tipTimer = setInterval(() => { n = (n + 1) % tips.length; say(); }, 6000);
    this.loader = { set: (p, t) => { text.textContent = t || ' '; fill.style.transform = `scaleX(${p})`; bar.setAttribute('aria-valuenow', String(Math.round(p * 100))); flags.forEach((m, i) => m.firstChild.style.setProperty('--up', Math.min(1, Math.max(0, p * armies.length - i)).toFixed(3))); } };
    return el('main', { class: 'fr-loading' }, el('div', { class: 'fr-masts', 'aria-hidden': 'true' }, flags, this.battle ? null : el('div', { class: 'fr-mast bare' })), text, bar, tip);
  }

  view_failed() {
    return el('main', { class: 'fr-menu fr-pause' }, el('header', {}, el('h2', { text: 'The battle could not start' }), el('p', { class: 'fr-tag', text: 'This browser could not open 3D graphics. Turn on hardware acceleration in its settings, or try another browser.' })),
      this.pole([{ label: 'Back to title', main: true, onClick: () => this.on.quit?.() }]));
  }

  // ---------------------------------------------------------------- result
  view_result(data) {
    if (data.stats.skirmish) return skirmishResult(this, data);
    const { won, stats, relations, cheated, tuned } = data;
    const R = RESULT[won ? stats.words || 'victory' : 'defeat'], next = CAMPAIGN[1];
    const facts = [['Time', mmss(stats.time)], ['Built', whole(stats.built)], ['Destroyed', whole(stats.killed)], ['Lost', whole(stats.lost)], ['Alloy drawn', whole(stats.alloy)], ['Reclaimed', whole(stats.reclaimed)]];
    const pairs = [['solmark', 'varn'], ['solmark', 'tidewright'], ['varn', 'tidewright']];
    return el('main', { class: `fr-result ${won ? 'won' : 'lost'}` },
      el('header', {}, el('h1', { text: R.title }), el('p', { class: 'fr-tag', text: R.text })),
      el('dl', { class: 'fr-facts' }, facts.map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v })))),
      cheated ? el('p', { class: 'fr-cheated', text: 'Cheats were used in this battle.' }) : null,
      tuned ? el('p', { class: 'fr-cheated', text: tuned }) : null,
      el('section', { class: 'fr-after' }, el('h3', { text: 'Where the banners stand now' }), pairs.map(([a, b]) => this.relationRow(a, b, relations[relKey(a, b)], { was: START_RELATIONS[relKey(a, b)] }))),
      won ? el('section', { class: 'fr-next' }, el('h3', { text: `Next: ${next.title}` }), el('p', { text: next.line })) : null,
      el('div', { class: 'fr-acts' },
        won ? this.button('Read the fourth record', () => this.go('banners', { pick: 'forsworn', relations }), { main: true }) : this.button('Try again', () => this.on.restart?.(), { main: true }),
        won ? this.button('Play again', () => this.on.restart?.()) : this.button('Change difficulty', () => this.go('briefing')),
        this.button('Quit to title', () => this.on.quit?.(), { quiet: true })));
  }
}

// ---------------------------------------------------------------- the briefing map
// A field survey drawn from the real height data: hill shading, contour lines, seams, the ground each banner claims.
class BriefingMap {
  constructor() {
    this.canvas = document.createElement('canvas'); this.canvas.setAttribute('role', 'img'); this.canvas.setAttribute('aria-label', 'Survey map of Saltglass Basin');
    this.k = 1; this.name = 'basin'; this.t = 0; this.raf = 0; this.use(groundNow());
    this.flags = {};
    for (const f of THREE) { const i = new Image(); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(bannerSVG(f, { w: 64, h: 64, plain: true })); this.flags[f] = i; }
  }
  /** Lays another ground on the table. */
  use(id) { const map = groundOf(id); if (map === this.map) return; this.map = map; this.ground = null; this.view = [...map.places.table.views.basin]; this.from = this.to = this.view; }
  /** Paints the ground once. */
  survey() { this.ground ||= surveyOf(this.map); }
  focus(name) {
    const { views } = this.map.places.table, to = views[name] || views.basin; this.name = views[name] ? name : 'basin'; this.from = [...this.view]; this.to = to; this.k = reducedMotion() ? 1 : 0; this.t = this.k;
    if (this.k === 1) this.view = [...to]; if (this.holder) this.draw();
  }
  start(holder) {
    this.holder = holder; this.last = 0;
    this.sizer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { this.fit(); this.draw(); }) : null; this.sizer?.observe(holder);
    setTimeout(() => { if (this.holder !== holder) return; this.survey(); this.fit(); this.draw(); }, 30); // let the page appear first
    if (!reducedMotion()) { const loop = now => { this.raf = requestAnimationFrame(loop); if (now - this.last < 31) return; const dt = Math.min(0.1, (now - (this.last || now)) / 1000); this.last = now; this.t += dt; if (this.k < 1) { this.k = Math.min(1, this.k + dt / 1.1); const e = this.k < 0.5 ? 4 * this.k ** 3 : 1 - (-2 * this.k + 2) ** 3 / 2; this.view = this.from.map((v, i) => v + (this.to[i] - v) * e); } this.draw(); }; this.raf = requestAnimationFrame(loop); }
    document.fonts?.ready?.then(() => this.draw());
  }
  stop() { cancelAnimationFrame(this.raf); this.sizer?.disconnect(); this.holder = null; }
  fit() {
    if (!this.holder) return; const r = this.holder.getBoundingClientRect(), q = Math.min(2, devicePixelRatio || 1), w = Math.max(40, Math.round(r.width * q)), h = Math.max(40, Math.round(r.height * q)); this.q = q;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
  }

  draw() {
    if (!this.holder || !this.ground) return;
    const { size, zones, seams, places: { table } } = this.map;
    const c = this.canvas, g = c.getContext('2d'), q = this.q || 1, W = c.width / q, H = c.height / q, [cx, cz, zoom] = this.view, k = Math.min(W, H) / size * zoom, t = this.t;
    // keep the sheet inside the frame when zoomed in
    const hw = W / 2 / k, hh = H / 2 / k, mid = (v, half) => half >= size / 2 ? size / 2 : Math.min(size - half, Math.max(half, v)), ox = mid(cx, hw), oz = mid(cz, hh);
    const X = x => W / 2 + (x - ox) * k, Y = z => H / 2 + (z - oz) * k, on = n => this.name === n, show = Math.min(1, t * 1.6);
    g.setTransform(q, 0, 0, q, 0, 0); g.fillStyle = '#0b1312'; g.fillRect(0, 0, W, H);
    g.imageSmoothingQuality = 'high'; g.drawImage(this.ground, X(0), Y(0), size * k, size * k);
    g.strokeStyle = 'rgba(236,231,214,.07)'; g.lineWidth = 1; g.beginPath(); for (let i = 64; i < size; i += 64) { g.moveTo(X(i), Y(0)); g.lineTo(X(i), Y(size)); g.moveTo(X(0), Y(i)); g.lineTo(X(size), Y(i)); } g.stroke();

    this.zone(g, X, Y, k, zones.playerBase, FACTIONS.solmark.color, on('basin')); this.zone(g, X, Y, k, zones.varnBase, FACTIONS.varn.color, on('varn') || on('basin'));
    this.zone(g, X, Y, k, zones.picket, FACTIONS.varn.color, on('varn')); this.zone(g, X, Y, k, zones.relay, FACTIONS.tidewright.color, on('tidewright') || on('basin'));
    // seams: a drill mark in pale mint, rippling across the basin on the first page
    seams.forEach((s, i) => { const x = X(s.x), y = Y(s.z), wave = on('basin') ? Math.max(0, Math.sin(t * 2.2 - (s.x + s.z) / 90)) ** 6 : 0, r = (s.rich ? 6 : 4.2) + wave * 2.2; g.save(); g.translate(x, y); g.rotate(Math.PI / 4); g.fillStyle = '#0b1312'; g.fillRect(-r - 1.6, -r - 1.6, r * 2 + 3.2, r * 2 + 3.2); g.fillStyle = s.rich ? RICH_COLOR : '#a8dcca'; g.fillRect(-r, -r, r * 2, r * 2); g.fillStyle = '#0b1312'; g.fillRect(-1.3, -1.3, 2.6, 2.6); g.restore(); });
    for (const s of this.map.spots) spotGlyph(g, s.kind, X(s.x), Y(s.z), 10, FACTIONS.varn.color);

    if (on('basin')) this.route(g, X, Y, table.attack, FACTIONS.solmark.color, show, 0.55);
    if (on('varn')) { this.route(g, X, Y, table.attack, FACTIONS.solmark.color, show); this.route(g, X, Y, table.climb, FACTIONS.solmark.color, Math.max(0, show * 2 - 1)); this.route(g, X, Y, table.raid, FACTIONS.varn.color, show, 0.7); }
    if (on('tidewright')) { this.route(g, X, Y, table.help, FACTIONS.solmark.color, show); this.route(g, X, Y, table.shelling, FACTIONS.varn.color, show, 0.7); }
    this.glass(g, X(zones.centre.x), Y(zones.centre.z), k, on('centre'));

    const label = (z, name, dy, color = '#ece7d6', big = false) => this.label(g, X(z.x), Y(z.z) + dy, name, color, W, H, big);
    label(zones.playerBase, zones.playerBase.name, 30, FACTIONS.solmark.pale, true); label(zones.varnBase, zones.varnBase.name, 30, FACTIONS.varn.pale, true); label(zones.relay, zones.relay.name, 30, FACTIONS.tidewright.pale, true);
    label(zones.picket, zones.picket.name, on('varn') ? 30 : 22, FACTIONS.varn.pale); label(zones.centre, zones.centre.name, on('centre') ? 62 : 34); if (W > 420) label(zones.southFlats, zones.southFlats.name, 0);
    for (const [f, z] of [['solmark', zones.playerBase], ['varn', zones.varnBase], ['tidewright', zones.relay]]) this.flag(g, X(z.x), Y(z.z), this.flags[f], 30);
    if (on('varn')) this.flag(g, X(zones.picket.x), Y(zones.picket.z), this.flags.varn, 22);
  }
  zone(g, X, Y, k, z, color, lit) { g.beginPath(); g.arc(X(z.x), Y(z.z), z.r * k, 0, 7); g.globalAlpha = lit ? 0.17 : 0.07; g.fillStyle = color; g.fill(); g.globalAlpha = lit ? 0.95 : 0.5; g.strokeStyle = color; g.lineWidth = lit ? 2 : 1.4; g.setLineDash([7, 5]); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
  flag(g, x, y, img, s) { g.strokeStyle = '#0b1312'; g.lineWidth = 5; g.beginPath(); g.moveTo(x, y + 8); g.lineTo(x, y - s); g.stroke(); g.strokeStyle = '#c08a5a'; g.lineWidth = 2.4; g.stroke(); g.fillStyle = '#0b1312'; g.fillRect(x - 1, y - s - 2, s + 4, s * 0.86 + 4); if (img?.complete && img.naturalWidth) g.drawImage(img, 0, 5, 64, 54, x + 1, y - s, s, s * 0.86); }
  label(g, x, y, text, color, W, H, big) {
    g.font = `600 ${big ? 17 : 15}px "Saira Condensed", "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(text).width / 2 + 6; if (x < -w || x > W + w || y < -10 || y > H + 10) return; x = Math.min(W - w - 4, Math.max(w + 4, x)); y = Math.min(H - 14, y);
    g.lineJoin = 'round'; g.strokeStyle = 'rgba(8,14,13,.86)'; g.lineWidth = 5; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y);
  }
  /** An order arrow: smooth line that grows to `amount`, with dashes moving toward the head. */
  route(g, X, Y, pts, color, amount, alpha = 1) {
    if (amount <= 0) return; const P = [], n = pts.length;
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < 14; s++) { const u = s / 14, a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)], f = j => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u); P.push([X(f(0)), Y(f(1))]); }
    P.push([X(pts[n - 1][0]), Y(pts[n - 1][1])]); const m = Math.max(2, Math.ceil(P.length * amount)), Q = P.slice(0, m), [hx, hy] = Q[m - 1], [bx, by] = Q[Math.max(0, m - 5)], a = Math.atan2(hy - by, hx - bx);
    const line = () => { g.beginPath(); Q.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.stroke(); };
    g.globalAlpha = alpha; g.lineCap = 'butt'; g.strokeStyle = 'rgba(8,14,13,.7)'; g.lineWidth = 7; line(); g.strokeStyle = color; g.lineWidth = 3.4; g.setLineDash([11, 6]); g.lineDashOffset = -this.t * 16; line(); g.setLineDash([]);
    g.save(); g.translate(hx, hy); g.rotate(a); g.beginPath(); g.moveTo(13, 0); g.lineTo(-7, -9); g.lineTo(-3, 0); g.lineTo(-7, 9); g.closePath(); g.lineWidth = 4; g.strokeStyle = 'rgba(8,14,13,.8)'; g.stroke(); g.fillStyle = color; g.fill(); g.restore(); g.globalAlpha = 1;
  }
  /** The thing that is not on last year's survey. */
  glass(g, x, y, k, lit) {
    const s = lit ? 1.75 : 0.8;
    if (lit) for (let i = 0; i < 4; i++) { const u = ((this.t * 0.22 + i / 4) % 1), r = 16 + u * 62 * k; g.strokeStyle = `rgba(226,214,255,${0.5 * (1 - u)})`; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); }
    for (const [dx, h, w, lean] of [[-9, 17, 5, -3], [8, 14, 5, 4], [-1, 27, 7, 1]]) { const X = x + dx * s, b = y + 6 * s; g.beginPath(); g.moveTo(X - w * s / 2, b); g.lineTo(X + lean * s, b - h * s); g.lineTo(X + w * s / 2, b); g.closePath(); g.fillStyle = '#e8f3ee'; g.strokeStyle = 'rgba(8,14,13,.85)'; g.lineWidth = 3; g.stroke(); g.fill(); g.beginPath(); g.moveTo(X, b); g.lineTo(X + lean * s, b - h * s); g.lineTo(X + w * s / 2, b); g.closePath(); g.fillStyle = '#8fb4b0'; g.fill(); }
  }
}
