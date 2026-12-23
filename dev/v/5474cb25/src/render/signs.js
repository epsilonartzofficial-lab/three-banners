// Words on the field: the names of the places in the far view, and a caption under the mark wherever an objective points.
import * as THREE from 'three';
import { Layer, gridGeometry, lin } from './overlays.js';
import { SPOTS, RICH } from '../data/spots.js';
import { placesOf } from './sides.js';

const ROW = 26, WIDE = 320, ROWS = 16;      // CSS pixels: one line of text in the texture, and how many lines there are
const CLOSE = 21, EDGE = 6;                 // names keep this far from each other, and on a phone from the edge of the glass
const NAME = lin('#ece7d6'), MAIN = lin('#f2a31b');
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const VERT = /* glsl */`
  uniform vec2 uView;
  attribute vec4 iPos; attribute vec4 iBox; attribute vec3 iCol;    // iPos: anchor, alpha. iBox: row, width px, offset px
  varying vec2 vUv; flat varying vec4 vCol;
  void main() {
    vec4 c = projectionMatrix * viewMatrix * vec4(iPos.xyz, 1.0);
    vec2 size = vec2(iBox.y, ${ROW.toFixed(1)}), at = floor((c.xy / c.w * 0.5 + 0.5) * uView - size * 0.5) + iBox.zw, q = position.xy * 0.5 + 0.5;
    vUv = vec2(q.x * iBox.y / ${WIDE.toFixed(1)}, 1.0 - (iBox.x + 1.0 - q.y) / ${ROWS.toFixed(1)}); vCol = vec4(iCol, iPos.w);
    gl_Position = c.w > 0.0 ? vec4((at + q * size) / uView * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const FRAG = /* glsl */`
  uniform sampler2D uText; varying vec2 vUv; flat varying vec4 vCol;
  void main() {
    vec4 t = texture2D(uText, vUv); if (t.a * vCol.a < 0.01) discard;
    gl_FragColor = vec4(mix(vec3(0.003, 0.006, 0.006), vCol.rgb, t.r), t.a * vCol.a);
    #include <colorspace_fragment>
  }`;

export class Signs {
  constructor(ctx) {
    this.ctx = ctx; this.lines = [];        // what is written in the texture, one entry a row: { text, wide }
    this.canvas = document.createElement('canvas'); this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.generateMipmaps = false; this.texture.minFilter = THREE.LinearFilter;
    this.uniforms = { uView: { value: new THREE.Vector2(1, 1) }, uText: { value: this.texture } };
    const material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.layer = new Layer(ctx.world.scene, gridGeometry(1), material, 32, { iPos: 4, iBox: 4, iCol: 3 }, 52, 'signs');
    document.fonts?.ready.then(() => { this.ratio = 0; });              // write it all again once the lettering is here
  }

  _write() {
    const { canvas, lines, ratio } = this, g = canvas.getContext('2d');
    if (canvas.width !== WIDE * ratio) { this.texture.dispose(); canvas.width = WIDE * ratio; canvas.height = ROW * ROWS * ratio; }
    g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, WIDE, ROW * ROWS);
    g.font = `600 ${this.small ? 14 : 16}px 'Saira Condensed', 'Saira', sans-serif`; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4;
    g.strokeStyle = 'rgba(0, 0, 0, .8)'; g.fillStyle = '#fff';
    lines.forEach((l, i) => { l.wide = Math.min(WIDE, Math.ceil(g.measureText(l.text).width) + 8); g.strokeText(l.text, 4, (i + 0.5) * ROW); g.fillText(l.text, 4, (i + 0.5) * ROW); });
    this.texture.needsUpdate = true;
  }
  _say(text, x, z, dy, c, alpha) {
    let row = this.lines.findIndex(l => l.text === text);
    if (row < 0) { if (this.lines.length === ROWS) this.lines.length = 0; row = this.lines.push({ text, wide: 0 }) - 1; this._write(); }
    const { ctx, placed, layer } = this, y = ctx.sim.map.heightAt(x, z), { wide } = this.lines[row]; let dx = 0;
    if (ctx._project(x, y, z)) {
      const at = ctx._p, px = at.x, py = at.y, w = wide / 2;
      for (const q of placed) if (Math.abs(px - q.x) < w + q.w && Math.abs(py - dy - q.y) < CLOSE) dy = py - q.y + (py - dy < q.y ? CLOSE : -CLOSE);
      if (this.small && px > -w * 1.5 && px < ctx.viewW + w * 1.5) dx = clamp(px, Math.min(w + EDGE, ctx.viewW / 2), Math.max(ctx.viewW - w - EDGE, ctx.viewW / 2)) - px;
      placed.push({ x: px + dx, y: py - dy, w });
    }
    const i = layer.slot(); if (i < 0) return; const { iPos: P, iBox: B, iCol: C } = layer.at;
    P.set([x, y, z, alpha], i * 4); B.set([row, wide, Math.round(dx), Math.round(dy)], i * 4); C.set(c, i * 3);
  }

  update() {
    const { ctx, layer } = this, { sim, overlays, world: { rig } } = ctx, ratio = clamp(Math.ceil(globalThis.devicePixelRatio || 1), 1, 2), small = Math.min(ctx.viewW, ctx.viewH) < 600;
    if (ratio !== this.ratio || small !== this.small) { this.ratio = ratio; this.small = small; this._write(); }
    this.placed = [];
    this.uniforms.uView.value.set(ctx.viewW, ctx.viewH); layer.begin();
    if (!rig.playing) {
      const m = ctx.camera.matrixWorld.elements, l = Math.hypot(m[4], m[6]) || 1, far = clamp((rig.far - 0.7) / 0.3, 0, 1);
      const ux = m[4] / l, uz = m[6] / l;                              // which way is up the screen, laid on the ground
      if (far > 0) for (const p of placesOf(sim)) this._say(p.name, p.x + ux * p.r, p.z + uz * p.r, 0, NAME, far * 0.9);
      // what a mast, a workshop or golden ore is good for: always written while it is not yours, then only from far away
      const { map } = sim, word = (text, p, r, mine) => { const a = mine ? far : 0.7 + far * 0.2; if (a > 0) this._say(text, p.x - ux * r, p.z - uz * r, -12, NAME, a); };
      (sim.spots || []).forEach((s, i) => word(SPOTS[map.spots[i].kind].name, map.spots[i], map.spots[i].r, s.owner === ctx.me));
      for (const s of map.seams) if (s.rich) word(RICH.name, s, 9, sim.units.get(sim.seamUnit?.[s.id])?.owner === ctx.me);
      for (const g of overlays.goals) this._say(g.o.title, g.x - ux * g.r, g.z - uz * g.r, -16, g.o.primary ? MAIN : NAME, 1);
    }
    layer.end();
  }
  dispose() { this.layer.dispose(); this.texture.dispose(); }
}
