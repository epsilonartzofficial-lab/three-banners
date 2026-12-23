// The way into a battle without a story, and out of it: the page where it is set up, and the page after it.
//
//   wish     what the player has chosen: { banner, map, place, rule, seats }, kept in localStorage 'threebanners.skirmish'. A seat for every
//            start of a ground, { on, banner, mind, level, team }: he sits on seats[place] himself, a computer on every other one that is on
//   battle   what is really fought: { map, rule, players: [{ faction, start, team, level?, mind? }] }, with every "any" thrown. createGame
//            takes it as it is, with a seed. battleOf(sim) reads it from a battle, so one that was kept over an update still knows who plays
//
// The rules are in sim/skirmish.js, the words for levels and rules in data/skirmish.js, the characters in data/minds.js. How many may play
// is up to the ground: one for each of its starts.
import { FACTIONS } from '../data/factions.js';
import { BANNERS, LEVELS, RULE } from '../data/skirmish.js';
import { MINDS } from '../data/minds.js';
import { MAPS } from '../sim/map.js';
import { startsOf } from '../sim/skirmish.js';
import { on } from '../features.js';
import { NEW, picture, sheetOf } from './front-maps.js';
import { bannerSVG } from './banners.js';
import { calledOf, dyeOf } from '../render/sides.js';
import { say } from './device.js';
import { ICON } from './hud-icons.js';
import { el } from './relations.js';

export const ANY = 'any', SEATS = 8;                     // a kept choice remembers this many seats, whatever the ground of the day has
const KEY = 'threebanners.skirmish', MINE = 1;           // the player's own team, always
const minds = Object.values(MINDS);

// ------------------------------------------------------------------ what was chosen
const has = (list, id) => (Array.isArray(list) ? list.includes(id) : typeof id === 'string' && Object.hasOwn(list, id)), grounds = () => (on('maps') ? Object.keys(MAPS) : ['first']);
const seat = (s, i) => ({ on: typeof s?.on === 'boolean' ? s.on : i === 1, banner: s?.banner === ANY || has(BANNERS, s?.banner) ? s.banner : i === 1 ? 'varn' : ANY, mind: typeof s?.mind === 'string' ? s.mind : ANY, level: has(LEVELS, s?.level) ? s.level : 'marshal', team: Number.isInteger(s?.team) && s.team > 0 && s.team <= SEATS ? s.team : i + 1 });
export const startCount = map => startsOf(MAPS[map]).length;
/** The banners of everybody who is there, in the order of the battle: his own, then by start. turn(i): where the one on seat i stands in it. */
const cloths = w => [w.banner, ...others(w).filter(({ s }) => s.on).map(({ s }) => s.banner)], turn = (w, i) => (i === w.place ? 0 : 1 + others(w).filter(({ s }) => s.on).findIndex(o => o.i === i));
/** Everybody but him, with the number of his start. */
export const others = w => w.seats.slice(0, startCount(w.map)).map((s, i) => ({ s, i })).filter(({ i }) => i !== w.place);

/** Makes a wish out of anything, also of one from another version: what is no longer there goes back to the first choice. */
export function fit(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}, ids = grounds();
  const w = { banner: has(BANNERS, r.banner) ? r.banner : BANNERS[0], map: ids.includes(r.map) ? r.map : ids.includes(NEW) ? NEW : ids[0], place: Number.isInteger(r.place) && r.place >= 0 && r.place < SEATS ? r.place : 0, rule: has(RULE, r.rule) ? r.rule : 'frame', seats: Array.from({ length: SEATS }, (_, i) => seat(r.seats?.[i], i)) };
  return seatAll(w);
}
/** After another ground was chosen: he has a start that exists, somebody is there to fight, and nobody is in a team the ground has no room for. */
function seatAll(w) {
  const n = startCount(w.map); if (w.place >= n) sitDown(w, 0);
  const all = others(w); if (!all.some(({ s }) => s.on)) all[0].s.on = true;
  for (const { s } of all) if (s.team > n) s.team = Array.from({ length: n }, (_, i) => i + 1).find(t => t !== MINE && !all.some(o => o.s.on && o.s.team === t)) || n;
  return w;
}
/** He takes another start. Whoever stood there moves to the one he leaves. */
export function sitDown(w, place) { const { seats } = w; [seats[w.place], seats[place]] = [seats[place], seats[w.place]]; w.place = place; return w; }
/** Are there two sides? On a ground for two there always are. */
export const isBattle = w => startCount(w.map) < 3 || others(w).some(({ s }) => s.on && s.team !== MINE);

const mindOf = s => minds.find(m => m.id === s.mind);
/** Throws the dice for every "any". What comes out is the battle, also when it is played again. */
export function cast(wish, dice = Math.random) {
  const w = fit(wish), any = list => list[Math.min(list.length - 1, Math.floor(dice() * list.length))], duel = startCount(w.map) < 3;
  const players = others(w).filter(({ s }) => s.on).map(({ s, i }) => {
    return { faction: s.banner === ANY ? any(BANNERS) : s.banner, start: i, team: duel ? MINE + 1 : s.team, level: s.level, mind: (mindOf(s) || any(minds)).id };
  });
  return { map: w.map, rule: w.rule, players: [{ faction: w.banner, start: w.place, team: MINE }, ...players] };
}
/** Who plays in this battle, or null for the mission. The character comes from the head of the computer itself, so it is the one that is really there. */
export function battleOf(sim) {
  const { skirmish, rule, players } = sim.setup; if (!skirmish) return null;
  const headOf = i => sim.controllers.find(c => c.index === i)?.mind;
  return { map: sim.map.id, rule, players: players.map(({ faction, place, team, level }, i) => ({ faction, start: place, team, ...(level && { level, mind: headOf(i) }) })) };
}

let last = null;                                         // for a browser that keeps nothing: it holds until the page closes
export function recall() { let raw = last; try { raw = JSON.parse(localStorage.getItem(KEY)) ?? last; } catch { /* storage is optional */ } return fit(raw); }
function keep(w) { last = structuredClone(w); try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* storage is optional */ } }

// ------------------------------------------------------------------ in words
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
export const inWords = n => NUMBERS[n] || String(n);
/** What the i-th of these banners is called, as in the battle: the second Varn is Varn 2. */
const called = (list, i) => (list[i] === ANY ? 'any banner' : FACTIONS[list[i]] ? calledOf(list, i) : 'somebody'), levelName = id => LEVELS[id]?.label || '', capital = t => t[0].toUpperCase() + t.slice(1);
const listed = names => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
/** The players side by side, his own first: [[player, ...], ...] */
export const sidesOf = players => { const sides = new Map(); for (const p of players) sides.set(p.team, [...(sides.get(p.team) || []), p]); return [...sides.values()]; };
const versus = (players, more = () => '') => { const list = players.map(p => p.faction); return capital(sidesOf(players).map(side => listed(side.map(p => called(list, players.indexOf(p)) + more(p)))).join(' against ')); };
/** Who fights whom, short: for a button, or for the question what was kept. */
export const inShort = battle => versus(battle.players);
/** The whole battle in a line, or what is wrong with it. */
export function sumUp(w) {
  if (!isBattle(w)) return 'Everybody is on your side. Put somebody on another team.';
  const duel = startCount(w.map) < 3, { label, seams } = MAPS[w.map];
  const players = [{ faction: w.banner, team: MINE }, ...others(w).filter(({ s }) => s.on).map(({ s }) => ({ faction: s.banner, team: duel ? MINE + 1 : s.team, level: s.level }))];
  return `${versus(players, p => (p.level ? ` (${levelName(p.level)})` : ''))}. ${label}, ${seams.length} seams. ${RULE[w.rule].detail}`;
}
/** Where a start lies: "South west". Two in the same corner get a number. */
export function placeNames(map) {
  const { size } = MAPS[map], part = (v, low, high) => (v < size * 0.4 ? low : v > size * 0.6 ? high : '');
  const names = startsOf(MAPS[map]).map(({ x, z }) => capital([part(z, 'north', 'south'), part(x, 'west', 'east')].filter(Boolean).join(' ') || 'middle'));
  return names.map((t, i) => (names.indexOf(t) === names.lastIndexOf(t) ? t : `${t} ${names.slice(0, i + 1).filter(q => q === t).length}`));
}
const clock = s => { s = Math.max(0, Math.round(Number(s) || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const outcome = (won, rule) => (won ? (rule === 'all' ? 'Nobody else can build any more. The ground is yours.' : 'The last enemy Frame is broken. The ground is yours.')
  : rule === 'all' ? 'You have nothing left to build with. The ground is theirs.' : 'Your Frame is broken. The ground is theirs.');

// ------------------------------------------------------------------ pieces
/** A flag of all three colours for whoever may be anybody. */
const flagOf = (f, w, h, dye = '') => (f !== ANY ? bannerSVG(f, { w, h, plain: true, dye }) : `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${BANNERS.map((b, i) => `<rect x="${i * w / BANNERS.length}" width="${w / BANNERS.length + 0.5}" height="${h}" fill="${FACTIONS[b].color}"/>`).join('')}</svg>`);
const DOWN = '<svg viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1 1.500L6 6.500L11 1.500" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const at = (map, s) => ({ '--x': `${(s.x / MAPS[map].size * 100).toFixed(2)}%`, '--z': `${(s.z / MAPS[map].size * 100).toFixed(2)}%` });
/** A row of buttons of which one holds. show() paints which. */
function choice(front, { list, cls, now, pick }) {
  const nodes = list.map(({ id, name, title, kids }) => el('button', { type: 'button', role: 'radio', class: cls, title, 'aria-label': kids ? name : null, on: { click: () => { front.click(); pick(id); } } }, kids || el('span', { text: name })));
  return { nodes, show: () => nodes.forEach((n, i) => { const yes = list[i].id === now(); n.classList.toggle('on', yes); n.setAttribute('aria-checked', String(yes)); }) };
}
const group = (cls, label, { nodes }) => el('div', { class: cls, role: 'radiogroup', 'aria-label': label }, nodes);

// ------------------------------------------------------------------ the page before the battle
export function skirmishPage(front) {
  const w = recall(), fixed = []; let rows = [], shut = () => false;
  const show = () => { for (const f of [...fixed, ...rows]) f(); }, changed = () => { keep(w); show(); }, use = c => { fixed.push(c.show); return c; };

  // ---- his own banner
  const own = use(choice(front, { cls: 'sk-banner', now: () => w.banner, pick: id => { w.banner = id; changed(); }, list: BANNERS.map(f => {
    const { name, strengths, weakness } = FACTIONS[f];
    return { id: f, name: `${name}. ${[...strengths, weakness].join('. ')}.`, kids: [el('i', { html: flagOf(f, 34, 44) }), el('div', {}, el('b', { text: name }), el('p', {}, strengths.map(t => el('span', { class: 'good', text: t })), el('span', { class: 'bad', text: weakness })))] };
  }) }));

  // ---- everybody else
  const seats = el('ul', { class: 'sk-seats' });
  const flags = () => [{ id: ANY, name: 'Any banner' }, ...BANNERS.map(f => ({ id: f, name: FACTIONS[f].name }))].map(q => ({ ...q, title: q.name, kids: el('i', { html: flagOf(q.id, 30, 38) }) }));
  const levels = Object.entries(LEVELS).map(([id, l]) => ({ id, name: l.label, title: l.detail }));
  /** Somebody comes or goes: the row is another one then, and whoever steers by keys stands at its beginning. */
  const turnRow = (s, i, yes) => { s.on = yes; keep(w); lay(); if (front.keyed) seats.children[others(w).findIndex(o => o.i === i)]?.querySelector('button')?.focus(); };
  function row({ s, i }, where, n, crowd) {
    if (!s.on) return el('li', { class: 'sk-seat empty' }, el('span', { class: 'sk-who' }, el('b', { text: 'Nobody' }), el('small', { text: where })), front.button('Add an opponent', () => turnRow(s, i, true), { quiet: true }));
    const flag = choice(front, { list: flags(), cls: 'sk-flag', now: () => s.banner, pick: id => { s.banner = id; changed(); } }), level = choice(front, { list: levels, cls: 'fr-seg', now: () => s.level, pick: id => { s.level = id; changed(); } });
    const team = n > 2 && choice(front, { list: Array.from({ length: n }, (_, t) => ({ id: t + 1, name: String(t + 1), title: t + 1 === MINE ? 'With you' : `Team ${t + 1}` })), cls: 'fr-seg', now: () => s.team, pick: t => { s.team = t; changed(); } });
    const name = el('b'), who = el('b'), note = el('p', { class: 'sk-note' }), mind = el('button', { type: 'button', class: 'sk-mind', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', on: { click: () => { ask(mind, s); front.click(); } } }, who, el('i', { html: DOWN }));
    rows.push(flag.show, level.show, () => {
      team?.show?.(); name.textContent = capital(called(cloths(w), turn(w, i))); who.textContent = mindOf(s)?.name || 'Any character';
      note.textContent = [mindOf(s)?.detail, LEVELS[s.level].detail].filter(Boolean).join(' ');
    });
    return el('li', { class: `sk-seat${n > 2 ? ' of-many' : ''}`, role: 'group', 'aria-label': `Opponent, ${where}` },
      group('sk-flags', 'Banner', flag), el('span', { class: 'sk-who' }, name, el('small', { text: where })),
      team ? el('div', { class: 'sk-team' }, el('span', { text: 'Team' }), group('fr-segs', 'Team', team)) : null,
      crowd ? el('button', { type: 'button', class: 'sk-out', title: 'Leave this place empty', 'aria-label': `Nobody in the ${where.toLowerCase()}`, html: ICON.cross, on: { click: () => { front.click('close'); turnRow(s, i, false); } } }) : null,
      mind, group('fr-segs sk-levels', 'Level', level), note);
  }

  // ---- the list of characters: beside its button on a computer, along the bottom of a phone
  function ask(button, s) {
    if (shut()) return;
    const pick = id => { s.mind = id; shut(); changed(); }, list = [{ id: ANY, name: 'Any character', detail: 'You find out who he is in the battle.' }, ...minds], chosen = mindOf(s)?.id || ANY;
    const box = el('div', { class: 'sk-list', role: 'listbox', 'aria-label': 'Character' }, list.map(m => el('button', { type: 'button', role: 'option', 'aria-selected': String(m.id === chosen), class: m.id === chosen ? 'on' : '', on: { click: () => { front.click(); pick(m.id); } } }, el('b', { text: m.name }), el('small', { text: m.detail || '' }))));
    const veil = el('div', { class: 'sk-veil', on: { click: e => { if (e.target === veil) { front.click('close'); shut(); } } } }, box);
    view.append(veil); button.setAttribute('aria-expanded', 'true');
    const b = button.getBoundingClientRect(), put = (k, v) => box.style.setProperty(k, `${Math.round(v)}px`);
    put('--x', b.left); put('--w', b.width); put('--y', Math.max(8, Math.min(b.bottom + 4, innerHeight - box.offsetHeight - 10)));       // the width first: the height hangs on it
    if (front.keyed) box.querySelector('.on')?.focus();
    shut = () => { veil.remove(); button.setAttribute('aria-expanded', 'false'); if (front.keyed) button.focus(); shut = () => false; front.pop = null; return true; };
    front.pop = { el: box, close: () => shut() };
  }

  // ---- the ground, with a flag where everybody starts. Whoever wants another place clicks on it
  const cards = use(choice(front, { cls: 'fr-ground sk-ground', now: () => w.map, pick: id => { w.map = id; seatAll(w); keep(w); lay(); }, list: grounds().map(id => {
    const { label, line, seams } = MAPS[id], starts = startsOf(MAPS[id]), pic = el('i', { 'aria-hidden': 'true' }, starts.map(s => el('u', { style: at(id, s) }))); pic.style.backgroundImage = `url(${picture(id, true)})`;
    return { id, name: `${label}. ${starts.length} starts, ${seams.length} seams. ${line}`, kids: [pic, el('span', {}, el('b', { text: label }), el('small', { text: `${starts.length}\u00a0starts, ${seams.length}\u00a0seams` }))] };
  }) }));
  const paper = el('div', { class: 'sk-paper', 'aria-hidden': 'true' }), poles = el('div', { class: 'sk-poles', role: 'radiogroup', 'aria-label': 'Your place' }), about = el('p', { class: 'fr-sub' }), place = el('p', { class: 'sk-place' });
  function pole(s, i, where) {
    const cloth = el('i'), tag = el('span'), node = el('button', { type: 'button', role: 'radio', class: 'sk-pole', style: at(w.map, s), on: { click: () => { front.click(); if (i !== w.place) { sitDown(w, i); seatAll(w); keep(w); lay(); } } } }, cloth, tag); let flown;
    rows.push(() => {
      const mine = i === w.place, there = mine || w.seats[i].on, list = cloths(w), k = turn(w, i), f = there ? list[k] : '', dye = there ? dyeOf(list, k) : '';
      node.classList.toggle('on', mine); node.classList.toggle('bare', !f); node.setAttribute('aria-checked', String(mine)); tag.textContent = mine ? 'You' : '';
      node.setAttribute('aria-label', `${where}: ${mine ? 'you' : f ? called(list, k) : 'nobody'}`); node.title = mine ? 'You start here' : 'Start here';
      if (flown !== f + dye) { flown = f + dye; cloth.innerHTML = f ? flagOf(f, 34, 28, dye) : ''; }
    });
    return node;
  }

  // ---- how it is won, and off
  const rule = use(choice(front, { cls: 'fr-seg', now: () => w.rule, pick: id => { w.rule = id; changed(); }, list: Object.entries(RULE).map(([id, r]) => ({ id, name: r.label })) })), ruling = el('p', { class: 'fr-sub' });
  const sum = el('p', { class: 'sk-sum', 'aria-live': 'polite' }), start = front.button('Start', () => { front.click('launch'); front.audio?.unlock?.(); front.on.start?.(front.level, cast(w)); }, { main: true });
  const kept = front.more?.('menu')?.some(m => m.main);
  fixed.push(() => { ruling.textContent = RULE[w.rule].detail; sum.textContent = sumUp(w) + (kept && isBattle(w) ? ' The battle that is kept ends.' : ''); start.disabled = !isBattle(w); });

  /** Everything that hangs on the ground and on who sits where. The rest only changes its paint. */
  let drawn = '';
  function lay() {
    const { map } = w, names = placeNames(map), all = others(w), n = names.length, crowd = all.filter(({ s }) => s.on).length > 1, held = [seats, poles].map(q => [...q.querySelectorAll('button')].indexOf(document.activeElement)); rows = [];
    seats.replaceChildren(...all.map(o => row(o, names[o.i], n, crowd)));
    poles.replaceChildren(...startsOf(MAPS[map]).map((s, i) => pole(s, i, names[i])));
    view.dataset.starts = n; about.textContent = MAPS[map].line; team.textContent = n > 2 ? `You are team ${MINE}` : '';
    place.replaceChildren(el('b', { text: 'Your place' }), ` ${names[w.place]}. ${say('Tap', 'Click')} another place on the map to start there.`);
    if (drawn !== map) {                                 // the small picture at once, the real survey as soon as the page has shown itself
      drawn = map; paper.replaceChildren(); paper.style.backgroundImage = `url(${picture(map, true)})`;
      setTimeout(() => { if (w.map === map && view.isConnected) paper.replaceChildren(sheetOf(map)); }, 60);
    }
    show();
    if (front.keyed) [seats, poles].forEach((q, k) => { if (held[k] >= 0) q.querySelectorAll('button')[held[k]]?.focus(); });       // whoever steers by keys stays where he was
  }
  const team = el('span', { class: 'fr-sub' });
  const view = el('main', { class: 'fr-page fr-skirmish' }, front.head('Skirmish'),
    el('div', { class: 'sk-side' },
      el('section', {}, el('div', { class: 'sk-title' }, el('h3', { text: 'Your banner' }), team), group('sk-banners', 'Your banner', own)),
      el('section', {}, el('h3', { text: 'Opponents' }), seats)),
    el('div', { class: 'sk-side' },
      el('section', { class: 'sk-field' }, el('h3', { text: 'Map' }), el('div', { class: 'sk-sheet' }, paper, poles), group('sk-grounds', 'Map', cards), el('div', { class: 'sk-about' }, about, place)),
      el('section', { class: 'sk-rule' }, el('h3', { text: 'How to win' }), group('fr-segs', 'How to win', rule), ruling)),
    el('footer', { class: 'sk-go' }, sum, start));
  lay();
  return view;
}

// ------------------------------------------------------------------ the page after the battle
export function skirmishResult(front, { won, stats, cheated, tuned }) {
  const { rule, players } = front.battle, whole = n => Math.round(Number(n) || 0).toLocaleString('en-US'), facts = [['Time', clock(stats.time)], ['Built', whole(stats.built)], ['Lost', whole(stats.lost)], ['Destroyed', whole(stats.killed)]];
  const list = players.map(p => p.faction), fate = i => (stats.out?.[i] ? `Out at ${clock(stats.out[i])}` : 'Still standing');
  const line = p => { const i = players.indexOf(p), mind = mindOf(p)?.name; return el('li', {}, el('i', { html: flagOf(p.faction, 26, 34, dyeOf(list, i)) }), el('div', {}, el('b', { text: called(list, i) }), el('small', { text: i ? [levelName(p.level), mind].filter(Boolean).join(', ') : 'You' })), el('span', { text: fate(i) })); };
  return el('main', { class: `fr-result ${won ? 'won' : 'lost'}` },
    el('header', {}, el('h1', { text: won ? 'Victory' : 'Defeat' }), el('p', { class: 'fr-tag', text: outcome(won, rule) })),
    el('dl', { class: 'fr-facts four' }, facts.map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v })))),
    cheated ? el('p', { class: 'fr-cheated', text: 'Cheats were used in this battle.' }) : null, tuned ? el('p', { class: 'fr-cheated', text: tuned }) : null,
    el('section', { class: 'fr-after sk-played' }, el('h3', { text: 'Who played whom' }), sidesOf(players).map((side, i) => [i ? el('p', { class: 'fr-sub', text: 'against' }) : null, el('ul', {}, side.map(line))])),
    el('div', { class: 'fr-acts' }, front.button('Again', () => front.on.restart?.(), { main: true }), front.button('Change', () => front.go('skirmish')), front.button('Menu', () => front.on.quit?.(), { quiet: true })));
}
