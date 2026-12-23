// Small DOM helpers for the HUD. Every setter remembers what it last wrote, so it can be called each tick and still
// touch the page only when something changed.
import { keyOf } from './keys.js';
import { byFinger } from './device.js';

const written = new WeakMap();
const memo = node => { let m = written.get(node); if (!m) written.set(node, m = Object.create(null)); return m; };

/** Build an element. `svg` takes literal markup from hud-icons.js only; everything else goes in as text or attributes. */
export function h(tag, props, ...kids) {
  const node = document.createElement(tag);
  for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'svg') node.innerHTML = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) node.append(kid);
  return node;
}

export function setText(node, value) {
  const m = memo(node), v = String(value);
  if (m.text !== v) { m.text = v; node.textContent = v; }
}
export function setClass(node, name, on) {
  const m = memo(node), k = '.' + name, v = !!on;
  if (m[k] !== v) { m[k] = v; node.classList.toggle(name, v); }
}
export function setVar(node, name, value) {
  const m = memo(node), v = String(value);
  if (m[name] !== v) { m[name] = v; node.style.setProperty(name, v); }
}
/** Bars are scaled, not resized: no layout work. */
export function setFill(node, share) {
  const v = Math.round(Math.min(1, Math.max(0, share || 0)) * 250) / 250;
  setVar(node, '--fill', v);
}
export function setHidden(node, hidden) {
  const m = memo(node), v = !!hidden;
  if (m.hidden !== v) { m.hidden = v; node.hidden = v; }
}
export function setAttr(node, name, value) {
  const m = memo(node), k = '@' + name;
  if (m[k] === value) return;
  m[k] = value;
  if (value == null || value === false) node.removeAttribute(name); else node.setAttribute(name, value === true ? '' : value);
}

/** 420, 2,600, 12.4k */
export function num(n) {
  n = Math.round(n || 0);
  const a = Math.abs(n);
  if (a >= 100000) return Math.round(n / 1000) + 'k';
  if (a >= 10000) return (n / 1000).toFixed(1) + 'k';
  if (a >= 1000) return (n < 0 ? '-' : '') + ((a / 1000) | 0) + ',' + String(a % 1000).padStart(3, '0');
  return String(n);
}
/** One decimal while small, none when the number is big enough to not need it. */
export const plain = n => (Math.abs(n) < 100 ? (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '') : num(n));
export const signed = n => { const s = Math.abs(n) < 100 ? Math.abs(n).toFixed(1) : num(Math.abs(n)); return Number(s) === 0 ? '0' : (n < 0 ? '-' : '+') + s; };
export const clock = s => { s = Math.max(0, Math.floor(s || 0)); return `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`; };
export const span = s => (s < 90 ? `${Math.max(1, Math.round(s))} s` : clock(s));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * A HUD button. Mouse presses never move keyboard focus to it, otherwise Space (jump to alert) would press it again.
 * onAlt runs on right click, never on a long press. act: an order from keys.js, whose letter is shown; key: a key that never changes.
 */
export function button({ cls = '', svg, label, text, key, act, onClick, onAlt }) {
  const node = h('button', { class: cls, type: 'button', 'aria-label': label });
  if (svg) node.append(h('span', { class: 'ico', svg }));
  if (text != null) node.append(h('span', { class: 'txt' }, text));
  if (act) node.append(kbd(act)); else if (key) node.append(h('kbd', null, key));
  node.addEventListener('mousedown', e => e.preventDefault());
  if (onClick) node.addEventListener('click', e => { if (node.getAttribute('aria-disabled') !== 'true' || onClick.whenOff) onClick(e); });
  node.addEventListener('contextmenu', e => { e.preventDefault(); if (!byFinger()) onAlt?.(e); });
  return node;
}

/** The letter of an order. fillKeys() rewrites them all after the player has chosen others. */
export const kbd = act => h('kbd', { 'data-act': act }, keyOf(act));
export const fillKeys = root => { for (const k of root.querySelectorAll('kbd[data-act]')) k.textContent = keyOf(k.dataset.act); };

/** A plate with a copper hairline and cut corners. Returns [outer, inner]. */
export function plate(cls, ...kids) {
  const inner = h('div', { class: 'in' }, ...kids);
  return [h('section', { class: 'plate ' + cls }, inner), inner];
}
