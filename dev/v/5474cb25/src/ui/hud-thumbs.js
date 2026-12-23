// Little portraits of units. A 3D thumbnail when the renderer has one, the strategic symbol until then (or for good, if it fails).
import { DEFS } from '../data/units.js';
import { FACTIONS } from '../data/factions.js';
import { drawIcon } from '../render/icons.js';
import { renderThumbs } from '../render/models/thumbs.js';
import { h } from './hud-dom.js';

const SIZE = 128;
const urls = new Map();          // key -> data URL. Kept between missions: models do not change.
/** The key of a picture is the id of the machine, or 'id|#rrggbb' for one in another paint than its banner's. */
const defOf = key => DEFS[String(key || '').split('|')[0]];

export class Thumbs {
  constructor() { this.queue = new Set(); this.waiting = new Map(); this.busy = false; this.gone = false; }

  /** A picture element for a unit type. Call again with the same element to change what it shows. paint: see paintOf in render/sides.js. */
  show(id, node = h('span', { class: 'pic' }), paint = '') {
    const defId = id && paint ? `${id}|${paint}` : id; if (node.dataset.def === defId) return node;
    const old = this.waiting.get(node.dataset.def); old?.delete(node);
    node.dataset.def = defId || '';
    if (!defOf(defId)) { node.replaceChildren(); return node; }
    if (urls.has(defId)) { this.fill(node, defId); return node; }
    node.replaceChildren(symbol(id, 64, paint));
    if (!this.waiting.has(defId)) this.waiting.set(defId, new Set());
    this.waiting.get(defId).add(node);
    this.want([defId]);
    return node;
  }
  fill(node, defId) { node.replaceChildren(h('img', { src: urls.get(defId), alt: '', draggable: 'false' })); }

  /** Ask for pictures ahead of time. */
  want(ids) {
    for (const id of ids) if (defOf(id) && !urls.has(id)) this.queue.add(id);
    if (!this.busy && this.queue.size) { this.busy = true; setTimeout(() => this.work(), 30); }
  }
  async work() {
    while (this.queue.size && !this.gone) {
      const batch = [...this.queue].slice(0, 6); for (const id of batch) this.queue.delete(id);
      let made = null;
      try { made = await renderThumbs(batch, SIZE); } catch (e) { console.warn('thumbnails', e); }
      for (const id of batch) {
        const url = made?.get(id); if (!url) continue;
        urls.set(id, url);
        for (const node of this.waiting.get(id) || []) if (node.dataset.def === id) this.fill(node, id);
        this.waiting.delete(id);
      }
      await new Promise(r => setTimeout(r, 16));      // let the battle draw a frame between batches
    }
    this.busy = false;
  }
  dispose() { this.gone = true; this.queue.clear(); this.waiting.clear(); }
}

/** The strategic symbol of a type on its own small canvas. */
export function symbol(defId, size = 48, color) {
  const def = DEFS[defId], canvas = h('canvas', { width: size, height: size, 'aria-hidden': 'true' });
  if (def) drawIcon(canvas.getContext('2d'), def.icon, size / 2, size * 0.47, size * 0.58, color || FACTIONS[def.faction].color, {});
  return canvas;
}
