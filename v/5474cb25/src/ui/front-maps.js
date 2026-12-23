// The ground on paper: the survey that lies on the briefing table and on the skirmish page, and the small pictures of all grounds
// to choose from on both. Which grounds there are: sim/maps/index.js.
import { FACTIONS } from '../data/factions.js';
import { MAPS, groundOf } from '../sim/map.js';
import { on } from '../features.js';
import { el } from './relations.js';
import { PICTURES } from './ground-pics.js';
import { RICH_COLOR, spotGlyph } from './spot-glyph.js';

const KEY = 'threebanners.map';
export const NEW = MAPS.basin ? 'basin' : 'first';          // NEW: for whoever has not chosen yet
let picked = null;
/** The ground the next battle is fought on. Without the switch it is always the first one. */
export function groundNow() {
  if (!on('maps')) return 'first';
  let id = null; try { id = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage is optional */ }
  return MAPS[id] ? id : MAPS[picked] ? picked : NEW;
}
function pick(id) { picked = id; try { localStorage.setItem(KEY, JSON.stringify(id)); } catch { /* it holds until the page closes */ } }

/** A field survey of a ground from its real heights: hill shading, brine and, on a big sheet, contour lines. S dots a side. */
export function surveyOf(map, S = 1024) {
  const m = map.size / S, big = S >= 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S), d = img.data, H = new Float32Array((S + 1) * (S + 1)), steep = 0.5 / m / 5, rim = 46 * S / 1024;
  for (let y = 0; y <= S; y++) for (let x = 0; x <= S; x++) H[y * (S + 1) + x] = map.heightAt(x * m, y * m);
  // height -> ink, from the brine up to the rim
  const RAMP = [[-6, 16, 52, 56], [2.9, 38, 96, 98], [3.1, 128, 128, 108], [5.4, 158, 153, 130], [8, 92, 100, 86], [12, 78, 90, 79], [17, 116, 112, 90], [20, 120, 112, 88], [25, 72, 70, 61], [40, 54, 55, 50], [60, 44, 47, 44]];
  const ink = h => { let i = 1; while (i < RAMP.length - 1 && h > RAMP[i][0]) i++; const a = RAMP[i - 1], b = RAMP[i], t = Math.min(1, Math.max(0, (h - a[0]) / (b[0] - a[0]))); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = y * (S + 1) + x, h = H[k], x0 = Math.max(0, x - 2), x1 = Math.min(S, x + 3), y0 = Math.max(0, y - 2), y1 = Math.min(S, y + 3), dx = (H[y * (S + 1) + x1] - H[y * (S + 1) + x0]) * steep, dy = (H[y1 * (S + 1) + x] - H[y0 * (S + 1) + x]) * steep, [r, q, b] = ink(h), wet = h < 3;
    const light = wet ? 0.9 : Math.min(1.55, Math.max(0.28, (1 + (dx + dy) * 0.95) / Math.sqrt(1 + (dx * dx + dy * dy) * 2.2))); // light from the north-west
    const line = big && !wet && (Math.floor(h / 3) !== Math.floor(H[k + 1] / 3) || Math.floor(h / 3) !== Math.floor(H[k + S + 1] / 3)) ? 1 : 0;
    const shore = wet !== (H[k + 1] < 3) || wet !== (H[k + S + 1] < 3) ? 1 : 0, o = (y * S + x) * 4, edge = Math.min(x, y, S - x, S - y), fade = Math.min(1, edge / rim);
    const mix = (v, to, a) => v * (1 - a) + to * a, a = line * 0.2 + shore * 0.5;
    d[o] = mix(11, mix(r * light, 236, a), fade); d[o + 1] = mix(19, mix(q * light, 231, a), fade); d[o + 2] = mix(18, mix(b * light, 214, a), fade); d[o + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c;
}

/** The small picture: the survey, and where the two of them stand. open: without them, for the skirmish page, which puts its own marks on every start. */
export function drawPicture(id, open = false) {
  const map = groundOf(id), S = 176, c = surveyOf(map, S), g = c.getContext('2d'), k = S / map.size;
  const dot = (x, z, r, color) => { g.beginPath(); g.arc(x * k, z * k, r, 0, 7); g.fillStyle = color; g.strokeStyle = '#0b1312'; g.lineWidth = 3; g.stroke(); g.fill(); };
  for (const s of map.seams) dot(s.x, s.z, s.rich ? 4 : 2.2, s.rich ? '#f4d58a' : '#a8dcca');
  if (!open) { dot(map.zones.playerBase.x, map.zones.playerBase.z, 9, FACTIONS.solmark.color); dot(map.zones.varnBase.x, map.zones.varnBase.z, 9, FACTIONS.varn.color); }
  return c.toDataURL('image/webp', 0.86);
}
/** Making a ground only to draw it small would hold the page up for a moment, so the pictures lie ready (tools/groundpics.mjs). */
export const picture = (id, open = false) => (open && MAPS[id].starts ? PICTURES[id]?.open || drawPicture(id, true) : PICTURES[id]?.url || drawPicture(id));        // without starts of its own the marks lie on the two bases anyway

/** The survey for a battle without a story: seams and spots on it, and nobody's base. Kept, so going back and forth between grounds costs nothing. */
const sheets = new Map();
export function sheetOf(id, S = 720) {
  if (sheets.has(id)) return sheets.get(id);
  const map = groundOf(id), c = surveyOf(map, S), g = c.getContext('2d'), k = S / map.size;
  for (const s of map.seams) { const r = s.rich ? 9.5 : 6.5; g.save(); g.translate(s.x * k, s.z * k); g.rotate(Math.PI / 4); g.fillStyle = '#0b1312'; g.fillRect(-r - 2.5, -r - 2.5, r * 2 + 5, r * 2 + 5); g.fillStyle = s.rich ? RICH_COLOR : '#a8dcca'; g.fillRect(-r, -r, r * 2, r * 2); g.restore(); }
  for (const s of map.spots) spotGlyph(g, s.kind, s.x * k, s.z * k, 17, '#ece7d6');
  sheets.set(id, c); return c;
}

/** A page about the basin counts its seams for the first ground: the others have their own number. */
export function seamsIn(text) {
  const n = groundOf(groundNow()).seams.length; return text.replace('Twenty-four', ['', '', 'Twenty', 'Thirty', 'Forty'][n / 10 | 0] + ['', '-one', '-two', '-three', '-four', '-five', '-six', '-seven', '-eight', '-nine'][n % 10]);
}

/** One quiet row on the level screen: every ground with its picture, its name and a line about it. say(time) is told how long a battle there takes. */
export function groundRow(front, say = () => {}) {
  const ids = Object.keys(MAPS), line = el('p', { class: 'fr-groundline' });
  const cards = ids.map(id => el('button', { type: 'button', role: 'radio', class: 'fr-ground', 'data-ground': id, 'aria-label': `${MAPS[id].label}. ${MAPS[id].line}`, on: { click: () => { front.click(); choose(id); setTimeout(() => front.warmMap(), 60); } } }, el('i', { 'aria-hidden': 'true' }), el('b', { text: MAPS[id].label })));
  const show = id => { cards.forEach((c, i) => { c.classList.toggle('on', ids[i] === id); c.setAttribute('aria-checked', String(ids[i] === id)); }); line.textContent = MAPS[id].line; say(MAPS[id].time); };
  const choose = id => { pick(id); show(id); };
  show(groundNow());
  cards.forEach((c, i) => { c.firstChild.style.backgroundImage = `url(${picture(ids[i])})`; });
  return el('section', { class: 'fr-grounds' }, el('div', { class: 'fr-groundrow', role: 'radiogroup', 'aria-label': 'Ground' }, cards), line);
}
