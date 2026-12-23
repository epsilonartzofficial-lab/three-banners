// Strategic symbols: our own shape language, drawn once as vector paths and used two ways.
//   drawIcon()    paints a symbol on any 2D canvas (minimap, HUD, build buttons)
//   SymbolLayer   paints thousands of them on the battlefield at a constant pixel size from one GPU atlas
//
// The outline says what kind of thing it is, the glyph says what it does, the ticks below say its tier:
//   land = shield pentagon    air = swept chevron    structure = square    factory = square with a gate
//   defence = octagon         command = banner on a pole    objective = diamond ring
//   soldier = tall kite       experimental = sunburst
import * as THREE from 'three';
import { DEFS } from '../data/units.js';

const TAU = Math.PI * 2;
const INK = '#0b1211', BONE = '#fff6dc';

// ------------------------------------------------------------------ vector drawings, in a -1..1 box, y down

const poly = pts => p => { pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); };
const ngon = (n, r, turn) => poly(Array.from({ length: n }, (_, i) => [Math.cos(turn + (i * TAU) / n) * r, Math.sin(turn + (i * TAU) / n) * r]));
const burst = (n, out, inn) => poly(Array.from({ length: n * 2 }, (_, i) => {
  const r = i % 2 ? inn : out, a = -Math.PI / 2 + (i * Math.PI) / n; return [Math.cos(a) * r, Math.sin(a) * r];
}));

// path: the outline. gx, gy, gs: where the glyph sits and how big it is. grow: size relative to a plain unit.
const SHAPES = {
  land: { path: poly([[-0.8, -0.74], [0.8, -0.74], [0.8, 0.2], [0, 0.88], [-0.8, 0.2]]), gx: 0, gy: -0.13, gs: 0.62, grow: 1 },
  air: { path: poly([[0, -0.95], [0.98, 0.34], [0.98, 0.82], [0, 0.46], [-0.98, 0.82], [-0.98, 0.34]]), gx: 0, gy: -0.1, gs: 0.5, grow: 1.05 },
  structure: { path: poly([[-0.76, -0.76], [0.76, -0.76], [0.76, 0.76], [-0.76, 0.76]]), gx: 0, gy: 0, gs: 0.66, grow: 0.92 },
  factory: { path: poly([[-0.88, -0.8], [0.88, -0.8], [0.88, 0.8], [0.4, 0.8], [0.4, 0.42], [-0.4, 0.42], [-0.4, 0.8], [-0.88, 0.8]]),
    gx: 0, gy: -0.2, gs: 0.6, grow: 1.12 },
  defence: { path: ngon(8, 0.88, Math.PI / 8), gx: 0, gy: 0, gs: 0.66, grow: 0.98 },
  command: { path: p => {
    poly([[-0.62, -0.92], [0.98, -0.92], [0.62, -0.3], [0.98, 0.32], [-0.62, 0.32]])(p);
    poly([[-0.86, -0.98], [-0.62, -0.98], [-0.62, 0.98], [-0.86, 0.98]])(p);
  }, gx: 0.06, gy: -0.3, gs: 0.56, grow: 1.45 },
  objective: { path: p => {
    poly([[0, -1], [1, 0], [0, 1], [-1, 0]])(p); poly([[0, -0.66], [-0.66, 0], [0, 0.66], [0.66, 0]])(p);
  }, gx: 0, gy: 0, gs: 0.44, grow: 1.3, open: true },
  soldier: { path: poly([[0, -1], [0.62, -0.18], [0, 1], [-0.62, -0.18]]), gx: 0, gy: -0.12, gs: 0.46, grow: 1.08 },
  experimental: { path: burst(12, 1, 0.74), gx: 0, gy: 0, gs: 0.6, grow: 1.75 },
};

const stroke = (c, w, draw) => { c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); draw(c); c.stroke(); };
const fill = (c, draw) => { c.beginPath(); draw(c); c.fill(); };
const line = (c, w, ...pts) => stroke(c, w, () => pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))));
const disc = (c, x, y, r) => fill(c, () => c.arc(x, y, r, 0, TAU));

const GLYPHS = {
  wrench: c => { line(c, 0.32, [-0.62, 0.7], [0.2, -0.16]); stroke(c, 0.3, () => c.arc(0.42, -0.42, 0.36, -0.15, TAU - 1.45)); },
  eye: c => {
    stroke(c, 0.22, () => { c.moveTo(-0.95, 0); c.quadraticCurveTo(0, -1.05, 0.95, 0); c.quadraticCurveTo(0, 1.05, -0.95, 0); });
    disc(c, 0, 0, 0.27);
  },
  slash: c => { line(c, 0.32, [-0.62, 0.66], [0.16, -0.66]); line(c, 0.32, [-0.02, 0.66], [0.72, -0.62]); },
  bar: c => { line(c, 0.44, [-0.72, 0.3], [0.72, 0.3]); line(c, 0.3, [0, 0.2], [0, -0.74]); },
  arc: c => { stroke(c, 0.28, () => { c.moveTo(-0.86, 0.62); c.quadraticCurveTo(-0.1, -1.5, 0.62, 0.2); }); disc(c, 0.7, 0.52, 0.27); },
  up: c => { fill(c, () => poly([[0, -0.86], [0.78, 0.14], [-0.78, 0.14]])(c)); line(c, 0.34, [0, 0.1], [0, 0.72]); },
  dome: c => { fill(c, () => { c.arc(0, 0.3, 0.82, Math.PI, 0); c.closePath(); }); line(c, 0.22, [-0.92, 0.66], [0.92, 0.66]); },
  bomb: c => { fill(c, () => { c.ellipse(0, 0.2, 0.42, 0.62, 0, 0, TAU); }); line(c, 0.24, [-0.4, -0.8], [0, -0.4], [0.4, -0.8]); },
  seam: c => {
    fill(c, () => poly([[-0.8, -0.72], [0.8, -0.72], [0.56, -0.28], [-0.56, -0.28]])(c));
    fill(c, () => poly([[-0.48, -0.1], [0.48, -0.1], [0, 0.88]])(c));
  },
  bolt: c => fill(c, () => poly([[0.28, -0.98], [-0.6, 0.16], [-0.06, 0.16], [-0.28, 0.98], [0.62, -0.24], [0.06, -0.24]])(c)),
  box: c => { stroke(c, 0.24, () => c.rect(-0.7, -0.62, 1.4, 1.24)); line(c, 0.22, [-0.7, -0.06], [0.7, -0.06]); },
  cell: c => {
    stroke(c, 0.22, () => c.rect(-0.78, -0.48, 1.36, 0.96)); line(c, 0.26, [0.84, -0.16], [0.84, 0.16]);
    line(c, 0.24, [-0.4, -0.16], [-0.4, 0.16]); line(c, 0.24, [0.02, -0.16], [0.02, 0.16]);
  },
  wave: c => { disc(c, 0, 0.6, 0.24); for (const r of [0.62, 1.14]) stroke(c, 0.24, () => c.arc(0, 0.6, r, -Math.PI * 0.8, -Math.PI * 0.2)); },
  star: c => fill(c, () => poly([[0, -1], [0.24, -0.24], [1, 0], [0.24, 0.24], [0, 1], [-0.24, 0.24], [-1, 0], [-0.24, -0.24]])(c)),
  sun: c => {
    disc(c, 0, 0, 0.42);
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8; line(c, 0.2, [Math.cos(a) * 0.66, Math.sin(a) * 0.66], [Math.cos(a) * 0.96, Math.sin(a) * 0.96]);
    }
  },
};

const shapeOf = icon => SHAPES[icon?.shape] || SHAPES.structure;
/** On the battlefield a chevron also makes it larger, so that from far away the big ones are the big ones. */
export const iconScale = icon => shapeOf(icon).grow * (icon?.chevron ? 1.28 : 1);
// Health in the symbol: the colour sinks from the top of the shape to its foot, y up. The ticks of the tier hang below it and stay lit, and so does the foot of a banner's pole.
const SPAN = { land: [0.74, -0.88], air: [0.95, -0.82], structure: [0.76, -0.76], factory: [0.8, -0.8], defence: [0.81, -0.81], command: [0.92, -0.32], objective: [1, -1], soldier: [1, -1], experimental: [1, -1] };
export const FULL = 9;                   // a line far above every shape: nothing is missing
/** How high the colour of a symbol stands at this share of health. From 95% on it is full. */
export function iconLevel(icon, share) {
  if (!(share < 0.95)) return FULL;
  const [top, foot] = SPAN[icon?.shape] || SPAN.structure; return foot + (top - foot) * Math.max(0, share);
}

function pipRects(icon, open) {
  const n = Math.max(0, Math.min(4, icon?.pips | 0)), out = [], w = 0.34, gap = 0.16, y = open ? 1.14 : 1.08;
  for (let i = 0; i < n; i++) out.push([(i - (n - 1) / 2) * (w + gap) - w / 2, y, w, 0.24]);
  return out;
}
// Tier 2 with the switch `tier2`: a broad chevron over the symbol, which can still be told from a tick when it is five pixels high.
const RANK = [[-0.98, -0.86], [0, -1.24], [0.98, -0.86], [0.98, -1.16], [0, -1.54], [-0.98, -1.16]];
/** Where the symbol sits when it wears one: a little lower and smaller, so both fit the same square. */
const seat = icon => (icon?.chevron ? { y: 0.3, k: 0.86 } : { y: 0, k: 1 });
const tracePips = (c, icon) => { if (icon?.chevron) poly(RANK)(c); else for (const r of pipRects(icon)) c.rect(...r); };
function paintGlyph(c, icon, s) {
  const g = GLYPHS[icon?.glyph];
  if (!g) return;
  c.save(); c.translate(s.gx, s.gy); c.scale(s.gs, s.gs); g(c); c.restore();
}

/**
 * Paint a symbol centred on (x, y). `size` is the height of a plain unit symbol in canvas pixels;
 * commands and experimentals come out larger on their own.
 */
export function drawIcon(ctx, icon, x, y, size, color = '#c8c8c0', { selected = false, dim = false } = {}) {
  if (!ctx || !(size > 0)) return;
  const s = shapeOf(icon), k = (size / 2) * s.grow;
  ctx.save();
  const at = seat(icon);
  ctx.translate(x, y + at.y * k * at.k); ctx.scale(k * at.k, k * at.k);
  ctx.globalAlpha *= dim ? 0.45 : 1;
  ctx.lineJoin = 'round';
  const outline = () => { ctx.beginPath(); s.path(ctx); tracePips(ctx, icon); };
  if (selected) { outline(); ctx.strokeStyle = BONE; ctx.lineWidth = 0.78; ctx.stroke(); }
  outline(); ctx.strokeStyle = INK; ctx.lineWidth = 0.4; ctx.stroke();
  if (s.open) { ctx.fillStyle = INK; fill(ctx, () => poly([[0, -0.9], [0.9, 0], [0, 0.9], [-0.9, 0]])(ctx)); }
  outline(); ctx.fillStyle = color; ctx.fill();
  ctx.fillStyle = ctx.strokeStyle = s.open ? color : INK;
  paintGlyph(ctx, icon, s);
  ctx.restore();
}

// ------------------------------------------------------------------ atlas: four masks packed in one RGBA texture

const CELL = 128, COLS = 8, REACH = 1.5; // each cell shows -REACH..REACH
const keyOf = icon => `${icon?.shape}|${icon?.glyph}|${icon?.chevron ? 'chevron' : icon?.pips | 0}`;
let atlas = null;

/** R fill, G glyph, B dark outline, A selection halo. Built on first use and shared. */
export function getIconAtlas() {
  if (atlas) return atlas;
  const icons = new Map();
  const want = icon => { const k = keyOf(icon); if (!icons.has(k)) icons.set(k, icon); };
  for (const shape in SHAPES) want({ shape, glyph: null, pips: 0 }); // bare shapes: radar marks
  // both signs of tier 2: the atlas is made once, and the next battle may use the other one
  for (const id in DEFS) if (DEFS[id].icon) { want({ ...DEFS[id].icon, chevron: false }); if (DEFS[id].tier === 2) want({ ...DEFS[id].icon, chevron: true }); }
  const rows = Math.ceil(icons.size / COLS), W = COLS * CELL, H = rows * CELL;
  const data = new Uint8Array(W * H * 4), cells = new Map();
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  const masks = [
    (icon, s) => { c.beginPath(); s.path(c); tracePips(c, icon); c.fill(); if (s.open) paintGlyph(c, icon, s); },
    (icon, s) => { if (!s.open) paintGlyph(c, icon, s); },
    (icon, s) => {
      c.beginPath(); s.path(c); tracePips(c, icon); c.lineWidth = 0.42; c.stroke(); c.fill('nonzero');
      if (s.open) fill(c, () => poly([[0, -0.9], [0.9, 0], [0, 0.9], [-0.9, 0]])(c));
    },
    (icon, s) => { c.beginPath(); s.path(c); tracePips(c, icon); c.lineWidth = 0.86; c.stroke(); c.fill('nonzero'); },
  ];
  masks.forEach((paint, channel) => {
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    let i = 0;
    for (const [key, icon] of icons) {
      const col = i % COLS, row = (i / COLS) | 0; i++;
      cells.set(key, row * COLS + col);
      const u = CELL / (2 * REACH), at = seat(icon);
      c.setTransform(u * at.k, 0, 0, u * at.k, (col + 0.5) * CELL, (row + 0.5) * CELL + at.y * at.k * u);
      c.fillStyle = c.strokeStyle = '#fff'; c.lineJoin = 'round';
      paint(icon, shapeOf(icon));
    }
    const px = c.getImageData(0, 0, W, H).data;
    for (let k = 0; k < W * H; k++) data[k * 4 + channel] = px[k * 4];
  });
  const texture = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  atlas = { texture, cells, cols: COLS, rows, cellOf: icon => cells.get(keyOf(icon)) ?? cells.get(keyOf({ shape: icon?.shape, glyph: null,
    pips: 0 })) ?? 0 };
  return atlas;
}

// ------------------------------------------------------------------ the battlefield layer

const PRIORITIES = 6, GONE = 0.24;       // the part of a symbol that is lost keeps this much of the light of its banner
/** Which symbols win when they overlap: buildings at the back, commands and giants in front, the selection on top. */
export function iconPriority(icon) {
  const s = icon?.shape;
  return s === 'command' || s === 'experimental' ? 4 : s === 'objective' ? 3 : s === 'air' ? 2 : s === 'land' || s === 'soldier' ? 1 : 0;
}

export class SymbolLayer {
  constructor(scene, capacity = 1536) {
    const a = getIconAtlas(), g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.cap = capacity; this.n = 0;
    const at = (name, size) => {
      const b = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
      b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b);
      return b;
    };
    this.pos = at('iPos', 4); this.col = at('iCol', 4); this.par = at('iPar', 3);
    // staging copy, so that end() can write the instances back to front by priority
    this.sPos = new Float32Array(capacity * 4); this.sCol = new Float32Array(capacity * 4); this.sPar = new Float32Array(capacity * 3);
    this.prio = new Uint8Array(capacity);
    this.uniforms = { uAtlas: { value: a.texture }, uView: { value: new THREE.Vector2(1, 1) },
      uGrid: { value: new THREE.Vector2(a.cols, a.rows) }, uTime: { value: 0 } };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: /* glsl */`
        attribute vec4 iPos; attribute vec4 iCol; attribute vec3 iPar;   // iPar: height in pixels, selected, how high the colour stands
        uniform vec2 uView; uniform vec2 uGrid;
        varying vec2 vUv; varying vec4 vCol; varying float vSel; varying float vY; varying float vLevel;
        void main() {
          vec4 clip = projectionMatrix * viewMatrix * vec4(iPos.xyz, 1.0);
          float size = iPar.x * ${REACH.toFixed(2)};
          clip.xy += position.xy * size / uView * clip.w;      // constant size in pixels
          float cell = iPos.w, col = mod(cell, uGrid.x), row = floor(cell / uGrid.x);
          vUv = (vec2(col, row) + vec2(position.x, -position.y) * 0.5 + 0.5) / uGrid;
          vCol = iCol; vSel = iPar.y; vY = position.y; vLevel = iPar.z;
          gl_Position = clip;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D uAtlas; uniform float uTime;
        varying vec2 vUv; varying vec4 vCol; varying float vSel; varying float vY; varying float vLevel;
        void main() {
          vec4 m = texture2D(uAtlas, vUv, -0.6);
          vec3 ink = vec3(0.004, 0.007, 0.0065);
          vec3 halo = vec3(1.0, 0.92, 0.7) * (0.92 + 0.08 * sin(uTime * 5.0));
          float a = m.a * vSel;
          vec3 c = halo;
          c = mix(c, ink, m.b);  a = max(a, m.b * 0.92);
          float up = vY * ${REACH.toFixed(2)}, gone = smoothstep(-0.5, 0.5, (up - vLevel) / fwidth(up));      // above the level the health is gone
          c = mix(c, vCol.rgb * (1.0 + 0.28 * vY) * mix(1.0, ${GONE.toFixed(2)}, gone), m.r);  a = max(a, m.r);
          c = mix(c, ink, m.g * 0.94);
          a *= vCol.a;
          if (a < 0.01) discard;
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 60; this.mesh.name = 'symbols';
    scene.add(this.mesh); this.scene = scene;
  }
  begin() { this.n = 0; }
  /** Colours are linear 0..1. `px` is the on-screen height of the symbol. `level` is how high its colour stands, see iconLevel. */
  add(x, y, z, cell, r, g, b, alpha, px, selected, priority, level = FULL) {
    if (this.n >= this.cap) return;
    const i = this.n++, p = this.sPos, c = this.sCol;
    p[i * 4] = x; p[i * 4 + 1] = y; p[i * 4 + 2] = z; p[i * 4 + 3] = cell;
    c[i * 4] = r; c[i * 4 + 1] = g; c[i * 4 + 2] = b; c[i * 4 + 3] = alpha;
    this.sPar[i * 3] = px; this.sPar[i * 3 + 1] = selected ? 1 : 0; this.sPar[i * 3 + 2] = level;
    this.prio[i] = selected ? PRIORITIES - 1 : priority;
  }
  end(viewW, viewH, time) {
    const n = this.n;
    this.mesh.visible = n > 0;
    if (!n) return;
    let o = 0;
    for (let p = 0; p < PRIORITIES; p++) for (let i = 0; i < n; i++) {
      if (this.prio[i] !== p) continue;
      for (let k = 0; k < 4; k++) { this.pos.array[o * 4 + k] = this.sPos[i * 4 + k]; this.col.array[o * 4 + k] = this.sCol[i * 4 + k]; }
      for (let k = 0; k < 3; k++) this.par.array[o * 3 + k] = this.sPar[i * 3 + k];
      o++;
    }
    for (const a of [this.pos, this.col, this.par]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    this.mesh.geometry.instanceCount = n;
    this.uniforms.uView.value.set(viewW, viewH); this.uniforms.uTime.value = time;
  }
  dispose() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.material.dispose(); }
}
