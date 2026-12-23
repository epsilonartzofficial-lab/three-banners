// The survey table: the whole basin from above, painted from the same height field as the world.
// Layers, bottom to top: terrain (once), fog (when intel changes), seams, marks, objective pins, camera footprint, pings.
import { HCELL, WATER } from '../sim/map.js';
import { FACTIONS } from '../data/factions.js';
import { h, button, clamp, setClass, setText, setAttr } from './hud-dom.js';
import { ICON } from './hud-icons.js';
import { say } from './device.js';
import { spotGlyph, RICH_COLOR } from './spot-glyph.js';
import { keyOf } from './keys.js';
import { issueContext, issueMode, ownSelected } from './hud-commands.js';

const REDRAW = 0.1;       // seconds between redraws
const FOG_EVERY = 0.25;   // seconds between fog uploads
const PING_LIFE = 2.6;    // seconds
const PING_COLOR = { attack: '#ff7355', warn: '#ffd45e', objective: '#f2a31b', look: '#ece7d6', order: '#8fdc9a' }, PING_LONG = { warn: 6 };

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ramp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
const PAINT = {
  deep: [22, 74, 78], shallow: [58, 140, 134], shore: [142, 146, 122], salt: [222, 212, 186],
  low: [104, 122, 104], shelf: [138, 137, 110], rock: [58, 58, 62], top: [98, 93, 87],
};

/** One picture of the ground, a dot for every sample of its height, lit from the low eastern sun. */
export function paintTerrain(map) {
  const HN = map.hn, canvas = document.createElement('canvas'); canvas.width = canvas.height = HN;
  const ctx = canvas.getContext('2d'), img = ctx.createImageData(HN, HN), H = map.height;
  const at = (i, j) => H[clamp(j, 0, HN - 1) * HN + clamp(i, 0, HN - 1)];
  const pan = map.zones.centre;
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
    const y = at(i, j), dx = (at(i + 1, j) - at(i - 1, j)) / (2 * HCELL), dz = (at(i, j + 1) - at(i, j - 1)) / (2 * HCELL);
    const steep = Math.hypot(dx, dz), x = i * HCELL, z = j * HCELL;
    let c;
    if (y < WATER) c = mix(PAINT.shallow, PAINT.deep, ramp(WATER, WATER - 3.5, y));
    else {
      c = mix(PAINT.shore, PAINT.low, ramp(WATER, WATER + 1.6, y));
      c = mix(c, PAINT.shelf, ramp(12, 17, y));
      c = mix(c, PAINT.top, ramp(21, 27, y));
      c = mix(c, PAINT.salt, ramp(7.6, 5.9, y) * ramp(pan.r + 22, pan.r - 2, Math.hypot(x - pan.x, z - pan.z)));
      c = mix(c, PAINT.rock, ramp(0.42, 0.95, steep));
    }
    const light = clamp(1 + (dx * -0.62 + dz * 0.34) * 0.62, 0.5, 1.5), k = (j * HN + i) * 4;
    img.data[k] = clamp(c[0] * light, 0, 255); img.data[k + 1] = clamp(c[1] * light, 0, 255); img.data[k + 2] = clamp(c[2] * light, 0, 255); img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export class Minimap {
  /** `tips` is the HUD tooltip layer, onToggle(on) is what a press on "Map" asks for. .opener and .shut are the two buttons, for whoever lays out the panel. */
  constructor(host, game, { tips, onResize, onToggle = on => this.setBig(on) } = {}) {
    this.host = host; this.game = game; this.onResize = onResize;
    this.big = false; this.pings = []; this.t = 0; this.wait = 0; this.fogWait = 0; this.fogVersion = -1;
    this.canvas = h('canvas', { class: 'mm-canvas', role: 'img', 'aria-label': 'Map of the basin' });
    this.ctx = this.canvas.getContext('2d');
    host.append(this.canvas); this.toggle = onToggle;
    this.opener = button({ cls: 'mm-open', text: 'Map', act: 'map', onClick: () => onToggle(!this.big) }); this.opener.setAttribute('aria-expanded', 'false');
    this.shut = button({ cls: 'mm-x', svg: ICON.cross, text: 'Close', key: 'Esc', label: 'Close the map', onClick: () => onToggle(false) }); this.shut.hidden = true;
    tips?.add(this.opener, () => ({ title: this.big ? 'Close the map' : 'Large map', key: keyOf('map'), text: this.big ? 'Puts it back in its corner.' : 'Opens the whole basin, wide enough to give orders on.' }));
    tips?.add(this.canvas, () => (this.big ? null : { title: 'Map', text: game.hud?.phone ? 'Tap to open the large map. Drag to move the view.' : say('Tap or drag to move the view.', 'Click or drag to move the view. Right-click sends the selection there. Shift queues.') }), { slow: true });

    const GN = game.sim.map.gn; this.span = game.sim.map.size;      // how wide the ground is
    this.terrain = paintTerrain(game.sim.map);
    this.fog = document.createElement('canvas'); this.fog.width = this.fog.height = GN;
    this.fogCtx = this.fog.getContext('2d'); this.fogImage = this.fogCtx.createImageData(GN, GN);
    for (let k = 0; k < GN * GN; k++) { this.fogImage.data[k * 4] = 8; this.fogImage.data[k * 4 + 1] = 15; this.fogImage.data[k * 4 + 2] = 16; }

    this.listen();
    this.watch = new ResizeObserver(() => this.fit());
    this.watch.observe(this.canvas);
    this.fit();
  }

  fit() {
    const w = this.canvas.clientWidth || 200, d = Math.min(2, (globalThis.devicePixelRatio || 1) * (this.game.hud?.k || 1));
    if (w === this.size && d === this.dpr) return;
    this.size = w; this.dpr = d; this.canvas.width = this.canvas.height = Math.round(w * d); this.wait = 0;
  }

  setBig(on) {
    on = !!on; if (on === this.big) return;
    this.big = on; this.shut.hidden = !on;
    setClass(this.opener, 'on', on); setText(this.opener.firstChild, on ? 'Close map' : 'Map'); setAttr(this.opener, 'aria-expanded', String(on));
    this.onResize?.(on);
    this.fit(); this.wait = 0;
  }

  /** kind: 'attack' | 'warn' | 'objective' | 'look' | 'order' */
  ping(x, z, kind = 'attack') {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    if (this.pings.some(p => p.kind === kind && this.t - p.t < 1 && Math.hypot(p.x - x, p.z - z) < 12)) return;
    this.pings.push({ x, z, kind, t: this.t });
    if (this.pings.length > 16) this.pings.shift();
  }

  // ---------------------------------------------------------------- pointer
  world(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width, 0.004, 0.996) * this.span, z: clamp((e.clientY - r.top) / r.height, 0.004, 0.996) * this.span };
  }

  listen() {
    const c = this.canvas, { game } = this;
    // on a phone the small map is for looking and dragging: a tap opens it, and a tap on the open one goes there and closes it
    const phone = () => game.hud?.phone;
    const look = (e, ms) => { const p = this.world(e); game.rig?.jumpTo(p.x, p.z, game.rig.dist, ms); };
    c.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (game.input && !game.input.enabled) return;
      const p = this.world(e), queue = e.shiftKey || !!game.input?.chain;
      if (e.button === 2) { if (game.ui.mode) game.input?.setMode(null); else { const i = game.input; if (i) i.clock = e.timeStamp || performance.now(); if (!i?.hurries(e.clientX, e.clientY, 'map')) i?.went(this.order(p, queue), e.clientX, e.clientY, 'map'); } return; }
      if (e.button !== 0) return;
      this.tapAt = phone() ? { x: e.clientX, y: e.clientY } : null;
      if (this.tapAt && !this.big) { this.dragging = e.pointerId; c.setPointerCapture(e.pointerId); return; }
      const mode = game.ui.mode;
      if (mode && !['build', 'put'].includes(mode.kind) && ownSelected(game).length) {
        const r = issueMode(game, mode, p.x, p.z, this.unitAt(p), queue);
        if (r.ok) { this.ping(p.x, p.z, 'order'); game.input?.usedMode(queue); if (phone()) this.setBig(false); } else game.hud?.notify(r.why, 'warn');
        return;
      }
      c.setPointerCapture(e.pointerId); this.dragging = e.pointerId; look(e, 160);
    });
    c.addEventListener('pointermove', e => {
      if (this.dragging !== e.pointerId || (this.tapAt && Math.hypot(e.clientX - this.tapAt.x, e.clientY - this.tapAt.y) < 7)) return;
      this.tapAt = null; look(e, 0);
    });
    const end = e => { if (this.dragging !== e.pointerId) return; this.dragging = null; if (this.tapAt && e.type === 'pointerup') this.toggle(!this.big); this.tapAt = null; };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('wheel', e => { e.preventDefault(); if (game.input?.enabled !== false) game.rig?.zoomAt(clamp(e.deltaY, -160, 160), innerWidth / 2, innerHeight / 2); }, { passive: false });
  }

  order(p, queue) {
    const verb = issueContext(this.game, p.x, p.z, this.unitAt(p), queue);
    if (verb) { this.ping(p.x, p.z, verb === 'attack' ? 'attack' : 'order'); this.game.audio?.ui?.('order'); }
    return verb;
  }

  /** The nearest thing the player can see within a few pixels of the point. Wrecks are too small to aim at from here. */
  unitAt(p) {
    const { sim, me } = this.game, reach = clamp(7 * this.span / this.size, 4, 16);
    let best = 0, near = reach;
    for (const u of sim.query(p.x, p.z, reach)) {
      if (u.dead || u.owner === me || !sim.visibility(me, u)) continue;
      const d = Math.hypot(u.x - p.x, u.z - p.z) - u.def.radius;
      if (d < near) { near = d; best = u.id; }
    }
    return best;
  }

  // ---------------------------------------------------------------- drawing
  update(dt) {
    this.t += dt; this.wait -= dt; this.fogWait -= dt;
    if (this.wait > 0) return;
    this.wait = REDRAW;
    this.draw();
  }

  updateFog() {
    const { intel } = this.game.sim;
    if (!intel || this.fogWait > 0 || intel.version === this.fogVersion) return;
    this.fogVersion = intel.version; this.fogWait = FOG_EVERY;
    const vis = intel.vis[this.game.me], radar = intel.radar[this.game.me], px = this.fogImage.data;
    for (let k = 0, a = 3; k < vis.length; k++, a += 4) px[a] = vis[k] === 2 ? 0 : (vis[k] === 1 ? 88 : 138) - (radar[k] ? 30 : 0);
    this.fogCtx.putImageData(this.fogImage, 0, 0);
  }

  draw() {
    this.updateFog();
    const { game, ctx, big } = this, { sim, ui, me } = game, S = this.canvas.width, k = S / this.span, dpr = this.dpr, unit = dpr * (big ? 1.7 : 1);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.terrain, 0, 0, S, S);
    ctx.drawImage(this.fog, 0, 0, S, S);
    if (big) this.drawNames(ctx, k, dpr);
    this.drawSeams(ctx, k, unit); this.drawSpots(ctx, k, unit);

    // marks: structures first so that armies stay readable on top of bases
    const own = [], soft = [];
    for (const u of sim.units.values()) {
      if (u.dead) continue;
      const see = u.owner === me ? 3 : sim.visibility(me, u);
      if (!see) continue;
      if (see === 1) { ctx.fillStyle = '#aab6b0'; const r = 1.6 * unit; ctx.fillRect(u.x * k - r / 2, u.z * k - r / 2, r, r); continue; }
      if (u.def.domain === 'structure') this.drawStructure(ctx, u, k, unit, see === 2); else (u.owner === me ? own : soft).push(u);
    }
    for (const u of soft) this.drawUnit(ctx, u, k, unit, false);
    for (const u of own) this.drawUnit(ctx, u, k, unit, ui.selection.has(u.id));

    this.drawPins(ctx, k, unit);
    this.drawFootprint(ctx, k, dpr);
    this.drawPings(ctx, k, unit);
  }

  colorOf(u) { return FACTIONS[this.game.sim.players[u.owner].faction].color; }

  drawSeams(ctx, k, unit) {
    const taken = new Set();
    for (const u of this.game.sim.units.values()) if (u.seam >= 0) taken.add(u.seam);
    ctx.fillStyle = '#a8dcca'; ctx.strokeStyle = '#0b1312'; ctx.lineWidth = 0.8 * unit;
    for (const s of this.game.sim.map.seams) {
      if (taken.has(s.id)) continue;
      const x = s.x * k, z = s.z * k, r = (s.rich ? 3.9 : 2.3) * unit; ctx.fillStyle = s.rich ? RICH_COLOR : '#a8dcca';
      ctx.beginPath(); ctx.moveTo(x, z - r); ctx.lineTo(x + r, z); ctx.lineTo(x, z + r); ctx.lineTo(x - r, z); ctx.closePath(); ctx.stroke(); ctx.fill();
    }
  }

  /** Whoever holds them is known to everybody. */
  drawSpots(ctx, k, unit) {
    const { sim } = this.game;
    sim.spots?.forEach((s, i) => { const at = sim.map.spots[i]; spotGlyph(ctx, at.kind, at.x * k, at.z * k, 5.2 * unit, s.owner < 0 ? '#aab6b0' : FACTIONS[sim.players[s.owner].faction].color); });
  }

  drawStructure(ctx, u, k, unit, remembered) {
    const r = (u.def.footprint >= 4 ? 4.6 : 3) * unit, x = u.x * k - r / 2, z = u.z * k - r / 2;
    ctx.globalAlpha = remembered ? 0.6 : 1;
    ctx.fillStyle = '#0b1312'; ctx.fillRect(x - 0.7 * unit, z - 0.7 * unit, r + 1.4 * unit, r + 1.4 * unit);
    ctx.fillStyle = this.colorOf(u); ctx.fillRect(x, z, r, r);
    ctx.globalAlpha = 1;
  }

  drawUnit(ctx, u, k, unit, selected) {
    const x = u.x * k, z = u.z * k, command = u.def.role === 'marshal', giant = u.def.experimental;
    const r = (giant ? 5 : command ? 4 : 1.9) * unit;
    ctx.fillStyle = selected ? '#fff6e0' : this.colorOf(u);
    ctx.beginPath();
    if (command || giant) { ctx.moveTo(x, z - r); ctx.lineTo(x + r, z); ctx.lineTo(x, z + r); ctx.lineTo(x - r, z); ctx.closePath(); ctx.strokeStyle = '#0b1312'; ctx.lineWidth = 1.6 * unit; ctx.stroke(); }
    else ctx.arc(x, z, r, 0, 6.2832);
    ctx.fill();
  }

  drawNames(ctx, k, dpr) {
    ctx.font = `600 ${13 * dpr}px 'Saira Condensed', 'Saira', sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(8,15,16,.75)'; ctx.fillStyle = '#ece7d6';
    const taken = [];
    for (const key in this.game.sim.map.zones) {
      const z = this.game.sim.map.zones[key]; if (!z.name) continue;
      // lift the name until no seam mark sits in it, nor another name on a small map
      const half = ctx.measureText(z.name).width / 2 + 4 * dpr, x = z.x * k; let y = (z.z - z.r * 0.62) * k;
      const met = (px, pz, w, h) => Math.abs(px - x) < w && Math.abs(pz - y) < h;
      for (let i = 0; i < 8 && (this.game.sim.map.seams.some(s => met(s.x * k, s.z * k, half, 12 * dpr)) || taken.some(t => met(t.x, t.y, half + t.half - 4 * dpr, 14 * dpr))); i++) y -= 6 * dpr;
      taken.push({ x, y, half });
      ctx.strokeText(z.name, x, y); ctx.fillText(z.name, x, y);
    }
  }

  drawPins(ctx, k, unit) {
    const list = this.game.sim.mission?.objectives || [];
    const beat = 0.5 + 0.5 * Math.sin(this.t * 4);
    for (const o of list) {
      if (o.state !== 'active' || !o.marker) continue;
      const x = o.marker.x * k, z = o.marker.z * k, r = (5.2 + beat * 1.6) * unit;
      ctx.strokeStyle = o.primary ? '#f2a31b' : '#ece7d6'; ctx.lineWidth = 1.5 * unit;
      ctx.beginPath(); // four corner brackets
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.moveTo(x + a * r, z + b * r * 0.35); ctx.lineTo(x + a * r, z + b * r); ctx.lineTo(x + a * r * 0.35, z + b * r); }
      ctx.stroke();
    }
  }

  drawFootprint(ctx, k, dpr) {
    let pts; try { pts = this.game.rig?.footprint(); } catch { pts = null; }
    if (!pts || pts.length < 4 || pts.some(p => !p || !Number.isFinite(p.x))) return;
    ctx.beginPath(); pts.forEach((p, i) => { const x = clamp(p.x, -400, this.span + 400) * k, z = clamp(p.z, -400, this.span + 400) * k; if (i) ctx.lineTo(x, z); else ctx.moveTo(x, z); }); ctx.closePath();
    ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(8,15,16,.55)'; ctx.stroke();
    ctx.lineWidth = 1.2 * dpr; ctx.strokeStyle = '#f7f1df'; ctx.stroke();
  }

  drawPings(ctx, k, unit) {
    this.pings = this.pings.filter(p => this.t - p.t < (PING_LONG[p.kind] || PING_LIFE));
    for (const p of this.pings) {
      const life = PING_LONG[p.kind] || PING_LIFE, a = (this.t - p.t) / life, wave = (a * 3 * life / PING_LIFE) % 1;
      ctx.globalAlpha = 1 - a; ctx.strokeStyle = PING_COLOR[p.kind] || PING_COLOR.look; ctx.lineWidth = 1.8 * unit;
      ctx.beginPath(); ctx.arc(p.x * k, p.z * k, (3 + wave * 13) * unit, 0, 6.2832); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  dispose() { this.watch.disconnect(); this.host.replaceChildren(); }
}
