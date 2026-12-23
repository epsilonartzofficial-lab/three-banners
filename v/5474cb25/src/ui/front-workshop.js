// The Workshop: one switch for every idea in features.js. Development only. A switch works at once, also in a running battle.
import { el } from './relations.js';
import { versionLine } from './front-settings.js';
import { list, setSwitch, onSwitch } from '../features.js';

const STAGE = { trial: 'being tried', live: 'in the live game' };
export function workshopScreen(front) {
  const rows = list().map(f => {
    const id = `sw-${f.id}`, b = el('button', { id, type: 'button', role: 'switch', class: 'fr-switch', on: { click: () => { setSwitch(f.id, b.getAttribute('aria-checked') !== 'true'); front.click(); paint(); } } }, el('i'), el('span'));
    return { f, b, node: el('div', { class: 'fr-set is-switch' }, el('label', { for: id }, el('b', { text: f.name }), el('i', { text: STAGE[f.stage] }), el('small', { text: f.note })), b) };
  });
  const again = el('button', { type: 'button', class: 'fr-btn quiet fr-reset', on: { click: () => { front.click(); for (const { f } of rows) setSwitch(f.id, null); paint(); } } }, el('span', { text: 'Put all back' }));
  const paint = () => {
    const now = list(); rows.forEach(({ b }, i) => { b.setAttribute('aria-checked', String(now[i].on)); b.lastChild.textContent = now[i].on ? 'On' : 'Off'; });
    again.disabled = !now.some(f => f.mine);
  };
  const stop = onSwitch(() => { if (page.isConnected) paint(); else stop(); });
  const page = el('main', { class: 'fr-page fr-workshop' }, front.head('Workshop'),
    el('p', { class: 'fr-tag', text: 'Every idea has a switch. It works at once, also in the middle of a battle. The live game has no such page.' }),
    el('div', { class: 'plate fr-setlist' }, el('div', { class: 'in' }, rows.length ? rows.map(r => r.node) : el('p', { class: 'fr-sub', text: 'Nothing is being tried right now.' }))),
    el('footer', { class: 'fr-setfoot' }, again, el('p', { text: versionLine() })));
  paint(); return page;
}
