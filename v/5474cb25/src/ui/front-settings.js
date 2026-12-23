// The settings screen. It draws GROUPS from settings.js and nothing else: a row added there appears here.
//   settingsScreen(front, data) -> element      data.tab: which section is open
import { el } from './relations.js';
import { ICON } from './hud-icons.js';
import { DEFAULTS, GROUPS, change, isFirst, reset, rowsHere } from './settings.js';
import { ACTIONS, allKeys, rebind } from './keys.js';
import { isTouch } from './device.js';
import { isFull, canFull, setFull } from './screen.js';
import { bandOf } from '../data/factions.js';
import { cheats, CHEAT_GROUP, relationSlider } from './cheats.js';
import { on as switched, onSwitch } from '../features.js';

const icon = d => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square">${d}</svg>`;
const SIGNS = {
  graphics: icon('<path d="M3 5h18v14H3zM3.500 17l5-5.500 4 4 3-3 5 4.500"/><circle cx="16" cy="9" r="1.400"/>'),
  audio: icon('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.500 4.500 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>'),
  controls: icon('<path d="M9.500 3h5v6.500H21v5h-6.500V21h-5v-6.500H3v-5h6.500z"/>'),
  game: ICON.banner, cheats: ICON.breach,
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const words = t => (typeof t === 'function' ? t() : t);
/** Three Banners, version 1a2b3c4d, 22 Dec 2026 */
export const versionLine = (name = 'Three Banners') => { const m = document.querySelector('meta[name=version]'); return [name, m?.content === 'dev' ? 'unpublished version' : `version ${m?.content || '?'}`, m?.dataset.day].filter(Boolean).join(', '); };

export function settingsScreen(front, data) {
  const s = front.settings, { audio } = front, touch = isTouch();
  const valueOf = key => s[key] ?? DEFAULTS[key];
  const groups = cheats.ready ? [...GROUPS, CHEAT_GROUP] : GROUPS;
  let group = groups.find(g => g.id === (data.tab || front.section)) || groups[0], painters = [], undo = null;

  const apply = () => { front.on.settings?.(s); front.setMotion(s.motion); painters.forEach(paint => paint()); };
  const set = (key, value) => {
    undo = null; change(s, key, value); apply();
    if (key === 'guide' && isTouch() !== touch) front.refresh();                    // other hands, other rows
  };

  // ---------------------------------------------------------------- the kinds of row
  function slider(row, id) {
    const end = Math.min(row.max, row.room?.() ?? row.max), at = v => (Math.min(v, end) - row.min) / (end - row.min), hear = () => { if (group.id === 'audio' && row.key !== 'music') audio?.sample?.(row.key); };      // the music is playing anyway
    const input = el('input', { id, type: 'range', min: row.min, max: end, step: row.step, style: { '--d': at(DEFAULTS[row.key]) }, on: { input: () => set(row.key, Number(input.value)), change: hear } });
    const out = el('output', { for: id }), box = el('div', { class: 'fr-slide' }, input, out);
    painters.push(() => { const v = Math.min(end, valueOf(row.key)); if (Number(input.value) !== v) input.value = v; input.style.setProperty('--v', at(v)); out.textContent = row.show(v); });
    // A finger may take the slider anywhere, not only by its small handle, and may still scroll the page across it.
    // With a mouse too, when the player asked for the touch look: there the slider itself takes no presses.
    let hold = null;
    const follow = x => { const r = input.getBoundingClientRect(), grip = 24, v = row.min + clamp((x - r.left - grip / 2) / (r.width - grip), 0, 1) * (end - row.min), n = Number((Math.round(v / row.step) * row.step).toFixed(3)); if (n !== valueOf(row.key)) set(row.key, clamp(n, row.min, end)); };
    box.addEventListener('pointerdown', e => {
      const finger = e.pointerType === 'touch'; if (!finger && !(isTouch() && e.button === 0)) return;
      hold = { id: e.pointerId, x: e.clientX, y: e.clientY, live: !finger, was: { [row.key]: valueOf(row.key), preset: s.preset, mine: s.mine } }; if (!finger) box.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', e => { if (hold?.id !== e.pointerId) return; const dx = Math.abs(e.clientX - hold.x); if (dx > 5 && dx > Math.abs(e.clientY - hold.y)) hold.live = true; if (hold.live) follow(e.clientX); });
    box.addEventListener('pointerup', e => { if (hold?.id !== e.pointerId) return; hold = null; follow(e.clientX); hear(); });
    box.addEventListener('pointercancel', () => { if (hold?.live) { Object.assign(s, hold.was); apply(); } hold = null; });        // the page scrolls after all
    return box;
  }
  function flip(id, get, put) {
    const b = el('button', { id, type: 'button', role: 'switch', class: 'fr-switch', on: { click: () => { put(!get()); front.click(); } } }, el('i'), el('span'));
    painters.push(() => { b.setAttribute('aria-checked', String(!!get())); b.lastChild.textContent = get() ? 'On' : 'Off'; }); return b;
  }
  function choice(row, id) {
    const all = row.options.map(([v, text]) => [v, seg(v, text)]), box = el('div', { class: 'fr-segs', id, role: 'radiogroup', 'aria-label': row.name }, all.map(x => x[1]));
    function seg(v, text) { return el('button', { type: 'button', role: 'radio', class: 'fr-seg', on: { click: () => { set(row.key, v); front.click(); } } }, el('span', { text })); }
    if (row.key === 'preset') { const mine = ['custom', seg('custom', 'Custom')]; all.push(mine); box.append(mine[1]); painters.push(() => { mine[1].hidden = !s.mine; }); }      // there once the player has mixed one
    painters.push(() => { for (const [v, b] of all) { const on = valueOf(row.key) === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); } }); return box;
  }
  function full(row, id) {
    if (!canFull()) return null;
    const b = flip(id, isFull, setFull), paint = () => { if (!b.isConnected) document.removeEventListener('fullscreenchange', paint); else painters.forEach(p => p()); };
    document.addEventListener('fullscreenchange', paint); return b;
  }
  // the cheats answer for themselves: nothing of theirs is in the settings
  const cheat = (row, id) => flip(id, () => cheats.is(row.id), v => { cheats.set(row.id, v); painters.forEach(p => p()); });
  function press(row, id) {
    const b = el('button', { id, type: 'button', class: 'fr-btn', on: { click: () => { row.act(); front.click(); painters.forEach(p => p()); } } }, el('span', { text: row.id === 'repair' ? 'Repair' : 'All off' }));
    painters.push(() => { b.disabled = !!row.quiet?.(); }); return b;
  }
  function relation(row, id) {
    const out = el('output', { for: id }), s = relationSlider(row.to, 'fr-slide', v => { const b = bandOf(v); out.textContent = `${b.label} ${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`; out.style.color = b.color; }, id);
    s.node.append(out); painters.push(s.paint); return s.node;
  }
  /** The orders and their letters. Choose one, press a letter; whoever had that letter takes the old one. */
  function keys() {
    let wait = null;
    const note = el('p', { class: 'fr-keynote', 'aria-live': 'polite' }), rest = 'Any letter from A to Z. If another order has it, the two change places.';
    const called = a => (front.battle && a.free) || a.name, nameOf = id => called(ACTIONS.find(a => a.id === id)), now = () => allKeys(valueOf('keys'));
    const caps = ACTIONS.filter(a => (!a.when || switched(a.when)) && front.fits(a)).map(a => { const b = el('button', { type: 'button', class: 'fr-key', on: { click: () => { front.click(); if (wait === a.id) stop(rest); else ask(a.id); } } }, el('span', { text: called(a) }), el('kbd')); return [a.id, b]; });
    const ask = id => { wait = id; front.catching = got; note.textContent = `Press the new letter for ${nameOf(id)}. Esc leaves it as it is.`; paint(); };
    const stop = text => { wait = null; front.catching = null; note.textContent = text; paint(); };
    const got = e => {
      if (e.key === 'Escape') { stop('Nothing changed.'); return; }
      if (['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock'].includes(e.key)) return;
      const letter = /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : /^Key[A-Z]$/.test(e.code) ? e.code[3] : '';      // the key cap also when another alphabet is active
      if (!letter) { note.textContent = `Only the letters A to Z can give orders. Press one for ${nameOf(wait)}, or Esc.`; audio?.ui?.('deny'); return; }
      const id = wait, was = now(), had = was[id], other = Object.keys(was).find(k => was[k] === letter && k !== id);
      if (had === letter) { stop(`${letter} already is ${nameOf(id)}.`); return; }
      set('keys', rebind(was, id, letter)); audio?.ui?.('bound');
      stop(here.includes(other) ? `${letter} is now ${nameOf(id)}, and ${had} is ${nameOf(other)}.` : `${letter} is now ${nameOf(id)}.`);
    };
    const paint = () => { const map = now(); for (const [id, b] of caps) { b.classList.toggle('on', wait === id); b.classList.toggle('mine', map[id] !== ACTIONS.find(a => a.id === id).key); b.lastChild.textContent = wait === id ? '?' : map[id]; } };
    note.textContent = rest; painters.push(paint);
    return el('div', { class: 'fr-keys' }, el('div', { class: 'fr-keycaps' }, caps.map(c => c[1])), note);
  }

  const draw = row => {
    if (row.type === 'head') return el('h3', { class: 'fr-sethead', text: row.name });
    const id = `set-${row.key || row.id}`, control = { cheat, press, relation, slider, switch: () => flip(id, () => !!valueOf(row.key), v => set(row.key, v)), choice, full, keys }[row.type](row, id); if (!control) return null;
    return el('div', { class: `fr-set is-${row.type}${row.part ? ' part' : ''}` },
      el('label', { for: row.type === 'choice' || row.type === 'keys' ? null : id }, el('b', { text: row.name }), row.later ? el('i', { text: 'from the next battle' }) : null, el('small', { text: words(row.note) })), control);
  };

  // ---------------------------------------------------------------- the page
  const list = el('div', { class: 'in' });
  const again = el('button', { type: 'button', class: 'fr-btn quiet fr-reset', on: { click: () => {
    front.click(); const rows = rowsHere(group, touch);
    if (undo) { Object.assign(s, undo); undo = null; } else undo = reset(s, rows);
    apply(); if (isTouch() !== touch) front.refresh();
  } } }, el('span'));
  const tabs = groups.map(g => el('button', { type: 'button', role: 'tab', class: 'fr-stab', 'data-id': g.id, on: { click: () => { if (g === group) return; front.click(); show(g); } } }, el('i', { html: SIGNS[g.id] }), el('span', { text: g.name })));
  const show = g => {
    group = g; undo = null; painters = []; front.catching = null; data.tab = front.section = front.el.dataset.tab = g.id;
    tabs.forEach((t, i) => { t.classList.toggle('on', groups[i] === g); t.setAttribute('aria-selected', String(groups[i] === g)); });
    const rows = rowsHere(g, touch); list.replaceChildren(...rows.map(draw).filter(Boolean)); front.stage.scrollTop = 0;
    painters.push(() => { const clean = isFirst(s, rows); again.disabled = clean && !undo; again.firstChild.textContent = undo ? 'Undo the reset' : 'Reset this section'; });
    painters.forEach(paint => paint());
  };
  const page = el('main', { class: 'fr-page fr-settings' },
    el('div', { class: 'fr-setbar' }, front.head('Settings'), el('div', { class: 'fr-stabs', role: 'tablist', 'aria-label': 'Settings' }, tabs)),
    el('div', { class: 'plate fr-setlist', role: 'tabpanel' }, list),
    el('footer', { class: 'fr-setfoot' }, again, el('p', { text: versionLine() })));
  // the section comes and goes with its switch. The new page listens for itself, so this one leaves first and draws later
  const stop = onSwitch(f => { if (page.isConnected && f.id !== 'cheats' && f.id !== 'shellPlace') return; stop(); setTimeout(() => { if (page.isConnected) front.refresh(); }); });
  show(group); return page;
}
