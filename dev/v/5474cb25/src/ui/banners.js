// The four heraldic banners, drawn as SVG strings.
//
//   bannerSVG('solmark', { w: 300, h: 400 })          cloth on the wind: folds, hem, stitching, worn edge
//   bannerSVG('solmark', { w: 24, h: 24, plain: true }) flat field and a simplified emblem, readable from 20 px
//   bannerSVG('solmark', { w: 512, h: 640, flat: true }) the cloth laid flat, for use as a texture (key art)
//   dye: '#ffb4a2'   another colour for the cloth, for the second who flies this banner in a skirmish, see render/sides.js
//
// Every emblem is a list of polygons in a unit square (-1..1). The cloth version pushes each point through
// the same fold function that shades the cloth, so the emblem really lies on the fabric.
import { FACTIONS } from '../data/factions.js';
import { contrast, mix } from '../render/sides.js';

const TAU = Math.PI * 2;
let serial = 0; // gradients and clip paths need ids that are unique in the whole document

/** Small seeded generator: the same banner always has the same frays. */
function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}
const n1 = v => Math.round(v * 10) / 10;

// ---------------------------------------------------------------- emblem geometry

const arc = (cx, cy, r, a0, a1, steps = 24) => Array.from({ length: steps + 1 }, (_, i) => {
  const a = a0 + (a1 - a0) * i / steps;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});

/** A band between two curves y = f(x), used for furrows and waves. */
function ribbon(x0, x1, top, bottom, steps = 36) {
  const up = [], down = [];
  for (let i = 0; i <= steps; i++) {
    const x = x0 + (x1 - x0) * i / steps;
    up.push([x, top(x)]);
    down.unshift([x, bottom(x)]);
  }
  return [...up, ...down];
}

/** Half sun of seven rays over three furrows. */
function emblemSolmark(small) {
  const polys = [];
  const horizon = 0.12, r = small ? 0.42 : 0.37;
  polys.push([...arc(0, horizon, r, Math.PI, TAU, 30)]);
  for (let i = 0; i < 7; i++) {
    const a = Math.PI + (i + 0.5) * Math.PI / 7;
    const long = i % 2 === 1 ? 0.9 : 1; // the outer and middle rays reach further
    const r0 = r + (small ? 0.12 : 0.1), r1 = (small ? 1.02 : 1) * long;
    const w0 = small ? 0.1 : 0.068, w1 = small ? 0.15 : 0.118;
    const at = (rad, side, w) => [Math.cos(a) * rad - Math.sin(a) * side * w, horizon + Math.sin(a) * rad + Math.cos(a) * side * w];
    polys.push([at(r0, -1, w0), at(r1, -1, w1), at(r1 + 0.06, 0, 0), at(r1, 1, w1), at(r0, 1, w0)]);
  }
  // furrows widen toward the viewer, like a field seen from its gate
  const rows = small ? [[0.27, 0.15, 0.72], [0.53, 0.16, 0.88], [0.8, 0.18, 1.02]] : [[0.24, 0.1, 0.62], [0.44, 0.135, 0.8], [0.69, 0.175, 0.98]];
  for (const [y, t, half] of rows) {
    const bow = x => 0.07 * (1 - (x / half) ** 2);
    polys.push(ribbon(-half, half, x => y + bow(x), x => y + bow(x) + t * (1 - 0.35 * Math.abs(x / half) ** 3)));
  }
  return polys;
}

/** Stepped mountain with a hammer cut out of its heart. */
function emblemVarn(small) {
  const steps = small
    ? [[-1, 0.86], [-1, 0.42], [-0.66, 0.42], [-0.66, -0.04], [-0.36, -0.04], [-0.36, -0.86], [0.36, -0.86], [0.36, -0.04], [0.66, -0.04], [0.66, 0.42], [1, 0.42], [1, 0.86]]
    : [[-1, 0.86], [-1, 0.56], [-0.82, 0.5], [-0.82, 0.24], [-0.62, 0.18], [-0.62, -0.12], [-0.43, -0.18], [-0.43, -0.54], [-0.22, -0.6], [-0.22, -0.9],
      [0.2, -0.9], [0.2, -0.7], [0.4, -0.64], [0.4, -0.3], [0.6, -0.24], [0.6, 0.06], [0.8, 0.12], [0.8, 0.42], [1, 0.48], [1, 0.86]];
  // hammer: a heavy head with one bevelled face, on a straight handle that runs out through the base
  const h = small ? 0.11 : 0.075;
  const hammer = small
    ? [[-0.36, 0.08], [-0.36, 0.38], [-h, 0.38], [-h, 0.861], [h, 0.861], [h, 0.38], [0.36, 0.38], [0.36, 0.08]]
    : [[-0.3, -0.14], [-0.3, 0.12], [-0.25, 0.16], [-h, 0.16], [-h, 0.861], [h, 0.861], [h, 0.16], [0.2, 0.16], [0.36, 0.04], [0.36, -0.06], [0.2, -0.14]];
  return [[steps, hammer]]; // second ring is a hole
}

/** Three waves under a four-point star. */
function emblemTidewright(small) {
  const polys = [];
  // star with drawn-in sides
  const cy = small ? -0.52 : -0.5, R = small ? 0.5 : 0.48, q = small ? 0.15 : 0.1;
  const star = [];
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 2, b = a + Math.PI / 4;
    const reach = i % 2 ? R * 0.78 : R;
    star.push([Math.cos(a) * reach, cy + Math.sin(a) * reach]);
    star.push([Math.cos(b) * q, cy + Math.sin(b) * q]);
  }
  polys.push(star);
  // waves with cusped crests that lean to the lee side, like cut paper
  const crest = (x, k, p) => { const t = (((x * k + p) % 1) + 1) % 1; return Math.sin(Math.PI * Math.pow(t, 0.72)); };
  const rows = small ? [[0.12, 0.17, 0.84, 0.5], [0.47, 0.17, 1, 0], [0.82, 0.17, 0.84, 0.5]] : [[0.12, 0.155, 0.74, 0.5], [0.42, 0.165, 0.9, 0], [0.74, 0.175, 1, 0.5]];
  const k = small ? 1.25 : 1.6, tall = small ? 0.19 : 0.17;
  for (const [y, t, half, p] of rows) {
    const tip = x => Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(x) / half, 5))); // each wave runs out to a point
    polys.push(ribbon(-half, half, x => y + crest(x, k, p) * tall, x => y + crest(x, k, p) * tall * 0.8 + t * tip(x), 80));
  }
  return polys;
}

/** A ring broken in three places, and the slit that looks through it. */
function emblemForsworn(small) {
  const polys = [];
  const R = 0.9, t = small ? 0.24 : 0.155;
  const pieces = small
    ? [[-1.32, 0.95, 0], [1.3, 2.95, 0], [3.2, 4.6, 0]]
    : [[-1.28, 0.72, 0.03], [0.9, 2.62, -0.02], [2.82, 3.5, 0.075], [3.66, 4.72, 0]];
  for (const [a0, a1, shift] of pieces) {
    const cut = small ? 0 : 0.07; // broken ends are slanted, not sawn
    const mid = (a0 + a1) / 2, ox = Math.cos(mid) * shift, oy = Math.sin(mid) * shift;
    polys.push([...arc(ox, oy, R, a0, a1, 26), ...arc(ox, oy, R - t, a1 - cut, a0 + cut, 26)]);
  }
  // the slit: two shallow arcs meeting in points
  const half = small ? 0.17 : 0.115, tall = 0.62, slit = [];
  for (let i = 0; i <= 20; i++) { const k = -1 + i / 10; slit.push([half * (1 - Math.abs(k) ** 1.7), k * tall]); }
  for (let i = 20; i >= 0; i--) { const k = -1 + i / 10; slit.push([-half * (1 - Math.abs(k) ** 1.7), k * tall]); }
  polys.push(slit);
  return polys;
}

const ART = {
  solmark: { emblem: emblemSolmark, field: '#e8981a', deep: '#a65f0a', lift: '#ffd07a', ink: '#33200a', trim: '#7a4408', seed: 11, phase: 0.4 },
  varn: { emblem: emblemVarn, field: '#cb3a2a', deep: '#741a12', lift: '#ff9179', ink: '#f7e3d2', trim: '#5c130d', seed: 29, phase: 1.5 },
  tidewright: { emblem: emblemTidewright, field: '#2a7fcb', deep: '#0f3f73', lift: '#93cbff', ink: '#f3f7f6', trim: '#0d3560', seed: 47, phase: 2.7 },
  forsworn: { emblem: emblemForsworn, field: '#1f1230', deep: '#0a0511', lift: '#7c4bb0', ink: '#d9d2c4', trim: '#0b0612', seed: 83, phase: 0.9 },
};

/** The same banner on cloth of another colour. The emblem turns dark or light where it would no longer show. */
function artOf(id, dye) {
  const art = ART[id]; if (!dye) return art;
  const ink = [art.ink, '#1c120b', '#fbf4ea'].find((c, i) => contrast(c, dye) > (i ? 1 : 4)) || art.ink;
  return { ...art, field: dye, deep: mix(dye, '#000000', 0.5), lift: mix(dye, '#ffffff', 0.45), trim: mix(dye, '#000000', 0.6), ink };
}

// ---------------------------------------------------------------- helpers for paths

/** Adds points along long edges so that straight sides bend with the cloth. */
function subdivide(ring, step = 0.07) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) out.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  return out;
}
const toPath = pts => 'M' + pts.map(p => `${n1(p[0])} ${n1(p[1])}`).join('L') + 'Z';
const ringsOf = poly => (typeof poly[0][0] === 'number' ? [poly] : poly); // a polygon, or [outline, hole]

// ---------------------------------------------------------------- plain

function plainSVG(id, w, h, dye) {
  const art = artOf(id, dye), name = FACTIONS[id].name;
  const r = Math.min(w, h) * 0.4, cx = w / 2, cy = h / 2;
  const d = art.emblem(true).map(p => ringsOf(p).map(ring => 'M' + ring.map(([x, y]) => `${(cx + x * r).toFixed(2)} ${(cy + y * r).toFixed(2)}`).join('L') + 'Z').join('')).join('');
  const field = id === 'forsworn' ? '#24143a' : art.field;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${name} emblem">`
    + `<rect width="${w}" height="${h}" fill="${field}"/>`
    + `<path d="${d}" fill="${art.ink}" fill-rule="evenodd"/></svg>`;
}

// ---------------------------------------------------------------- cloth

function clothSVG(id, w, h, flat, dye) {
  const art = artOf(id, dye), burnt = id === 'forsworn', rnd = seeded(art.seed), uid = `bn${++serial}`;
  const H = 400, W = H * w / h;                      // drawing units: height is always 400
  const pad = flat ? 0 : 1;
  const X0 = pad * 6, Y0 = pad * 15, CW = W - pad * 14, CH = H - pad * 30;
  const amp = flat ? 0 : 8.5, folds = 1.7, slant = 0.42;
  const phase = (u, v) => TAU * (folds * u + slant * v) + art.phase;
  /** Cloth coordinates (u from the pole, v from the top) to drawing units. */
  const at = (u, v) => {
    if (flat) return [X0 + u * CW, Y0 + v * CH];
    const grip = 0.12 + 0.88 * Math.min(1, u * 1.25), p = phase(u, v);
    return [X0 + u * CW - 4.5 * grip * Math.cos(p) * u, Y0 + v * CH + amp * grip * Math.sin(p) + 5 * u * u * (1 - v) - 2 * u];
  };

  // --- outline: hem, top, frayed fly edge, tattered bottom
  const outline = [], threads = [];
  const bite = burnt ? 0.075 : 0.02, steps = burnt ? 40 : 58;
  const wander = seeded(art.seed * 7 + 3);
  let drift = 0;
  const nibble = big => { // a random walk with a few deep nicks: looks torn, not sawn
    drift = Math.max(0, Math.min(bite, drift + (wander() - 0.5) * bite * 1.1));
    return drift + (wander() < 0.09 ? bite * big * wander() : 0);
  };
  for (let i = 0; i <= 26; i++) { const u = i / 26; outline.push(at(u, burnt ? nibble(0.7) * u * 0.5 : 0)); }
  for (let i = 0; i <= steps; i++) {
    const v = i / steps, cut = nibble(1.6) * (0.5 + Math.min(v, (1 - v) * 6)), p = at(1 - cut, v);
    outline.push(p);
    if (!burnt && i % 3 === 1 && rnd() < 0.62) { // loose threads
      const len = 5 + rnd() * 10, dy = 2 + rnd() * 9;
      threads.push(`M${n1(p[0] - 3)} ${n1(p[1])}q${n1(len * 0.5)} ${n1(dy * 0.1)} ${n1(len)} ${n1(dy)}`);
    }
  }
  for (let i = steps; i >= 0; i--) { const u = i / steps; const near = Math.min(1, (1 - u) * 7); outline.push(at(u * 0.985, 1 - nibble(1.4) * near * (burnt ? 0.6 + u * 1.3 : Math.max(0, u - 0.35) * 1.5))); }
  const edge = toPath(outline);

  // --- emblem, bent with the folds
  const uc = 0.525, vc = 0.475, R = Math.min(CW * 0.385, CH * 0.36);
  const place = ([x, y]) => at(uc + x * R / CW, vc + y * R / CH);
  const mark = art.emblem(false).map(p => ringsOf(p).map(ring => toPath(subdivide(ring).map(place))).join('')).join('');

  // --- fold shading: two horizontal gradients leaning with the folds
  const lean = -(W * slant) / (folds * H) * 180 / Math.PI;
  const stops = (fn) => {
    let s = '';
    for (let i = 0; i <= 44; i++) { const k = i / 44, u = k * 1.6 - 0.1; s += `<stop offset="${(k * 100).toFixed(1)}%" stop-opacity="${fn(u).toFixed(3)}"/>`; }
    return s;
  };
  const grip = u => 0.35 + 0.65 * Math.min(1, Math.max(0, u * 1.25));
  const ph = u => TAU * folds * u + art.phase;
  const dark = u => Math.max(0, Math.cos(ph(u) + 0.35)) ** 1.5 * 0.5 * grip(u) + Math.max(0, Math.cos(2 * ph(u) + 1.1)) ** 4 * 0.13 * grip(u);
  const light = u => Math.max(0, -Math.cos(ph(u) + 0.1)) ** 2.4 * 0.36 * grip(u) + Math.max(0, -Math.cos(2 * ph(u) + 0.4)) ** 7 * 0.14 * grip(u);
  const gradBox = `gradientUnits="userSpaceOnUse" x1="${n1(X0 - 0.1 * CW)}" x2="${n1(X0 + 1.5 * CW)}" y1="0" y2="0" gradientTransform="translate(0 ${Y0}) skewX(${lean.toFixed(2)})"`;

  const line = (u0, v0, u1, v1, n = 34) => 'M' + Array.from({ length: n + 1 }, (_, i) => at(u0 + (u1 - u0) * i / n, v0 + (v1 - v0) * i / n).map(n1).join(' ')).join('L');
  const hem = toPath([...Array.from({ length: 21 }, (_, i) => at(0, i / 20)), ...Array.from({ length: 21 }, (_, i) => at(0.062, 1 - i / 20))]);
  const border = burnt ? '' : `${line(0.09, 0.034, 0.955, 0.034)}${line(0.09, 0.966, 0.93, 0.966)}`;
  const ties = [0.03, 0.27, 0.5, 0.73, 0.97].map(v => at(0.03, v));

  let defs = `<clipPath id="${uid}c"><path d="${edge}"/></clipPath>`
    + `<linearGradient id="${uid}f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${art.lift}" stop-opacity="${burnt ? 0.14 : 0.3}"/><stop offset=".45" stop-color="${art.field}" stop-opacity="0"/><stop offset="1" stop-color="${art.deep}" stop-opacity=".62"/></linearGradient>`
    + `<pattern id="${uid}w" width="3" height="3" patternUnits="userSpaceOnUse"${flat ? '' : ' patternTransform="skewY(2)"'}><path d="M0 .5H3M0 2H1.5" stroke="#000" stroke-opacity=".17" stroke-width=".6"/><path d="M.5 0V3M2 1.5V3" stroke="#fff" stroke-opacity=".12" stroke-width=".5"/></pattern>`;
  if (burnt) defs += `<filter id="${uid}s" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="5"/></filter>`;
  if (!flat) {
    defs += `<linearGradient id="${uid}d" ${gradBox}>${stops(dark)}</linearGradient>`
      + `<linearGradient id="${uid}l" ${gradBox}>${stops(light).replace(/<stop /g, `<stop stop-color="${art.lift}" `)}</linearGradient>`;
  }

  let g = `<path d="${edge}" fill="${art.field}"/><path d="${edge}" fill="url(#${uid}f)"/>`;
  // old stains and one honest repair
  if (!burnt) {
    const [px, py] = at(0.8, 0.83), [qx, qy] = at(0.2, 0.86);
    g += `<ellipse cx="${n1(qx)}" cy="${n1(qy)}" rx="${n1(W * 0.17)}" ry="22" fill="${art.deep}" opacity=".18"/>`
      + `<g transform="translate(${n1(px)} ${n1(py)}) rotate(-7)"><path d="M-14 -11L13 -12L14 11L-13 12Z" fill="${art.deep}" opacity=".34"/><path d="M-14 -11L13 -12L14 11L-13 12Z" fill="none" stroke="${art.lift}" stroke-opacity=".5" stroke-width="1" stroke-dasharray="3.4 2.6"/></g>`;
  }
  // appliqued emblem: a soft drop, the shape, then the stitch line
  g += `<path d="${mark}" fill="#000" fill-rule="evenodd" opacity=".26" transform="translate(-2 3)"/>`
    + `<path d="${mark}" fill="${art.ink}" fill-rule="evenodd"/>`
    + `<path d="${mark}" fill="none" stroke="${burnt ? art.deep : art.field}" stroke-opacity=".5" stroke-width="1.1" stroke-dasharray="4 3"/>`;
  g += `<path d="${edge}" fill="url(#${uid}w)"/>`;
  if (border) g += `<path d="${border}" fill="none" stroke="${art.trim}" stroke-opacity=".6" stroke-width="3"/>`;
  // hem on the pole side with its double seam
  g += `<path d="${hem}" fill="${art.trim}" opacity=".78"/><path d="${line(0.05, 0.01, 0.05, 0.99)}${line(0.072, 0.01, 0.072, 0.99)}" fill="none" stroke="${art.lift}" stroke-opacity=".55" stroke-width="1.2" stroke-dasharray="5 3.4"/>`;
  if (!flat) g += `<path d="${edge}" fill="url(#${uid}d)"/><path d="${edge}" fill="url(#${uid}l)"/>`;
  if (burnt) {
    // scorch: wide soot, a tight char line, then a last thread of violet ember
    g += `<g filter="url(#${uid}s)" fill="none" stroke="#050208"><path d="${edge}" stroke-width="58" stroke-opacity=".4"/><path d="${edge}" stroke-width="28" stroke-opacity=".6"/></g>`
      + `<path d="${edge}" fill="none" stroke="#030104" stroke-width="13" stroke-opacity=".85"/><path d="${edge}" fill="none" stroke="#c07bff" stroke-width="2.6" stroke-opacity=".85" stroke-dasharray="17 6 4 9 31 14 7 22"/>`;
    for (const [u, v, r] of [[0.84, 0.17, 9], [0.9, 0.62, 6], [0.24, 0.9, 7]]) { // holes burned right through
      const [x, y] = at(u, v), hole = toPath(Array.from({ length: 11 }, (_, i) => { const a = i / 11 * TAU, q = r * (0.65 + rnd() * 0.6); return [x + Math.cos(a) * q, y + Math.sin(a) * q * 1.3]; }));
      g += `<path d="${hole}" fill="#030104" stroke="#050208" stroke-width="9" stroke-opacity=".55"/><path d="${hole}" fill="#030104" stroke="#a566e6" stroke-opacity=".6" stroke-width="1.2" stroke-dasharray="6 5"/>`;
    }
  } else {
    g += `<path d="${edge}" fill="none" stroke="${art.lift}" stroke-opacity=".3" stroke-width="5"/><path d="${edge}" fill="none" stroke="${art.deep}" stroke-opacity=".7" stroke-width="1.6"/>`;
  }
  let over = threads.length ? `<path d="${threads.join('')}" fill="none" stroke="${art.field}" stroke-width="1" stroke-opacity=".85" stroke-linecap="round"/>` : '';
  if (!flat) over += ties.map(([x, y]) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="3.6" fill="#1a120c"/><circle cx="${n1(x)}" cy="${n1(y)}" r="3.6" fill="none" stroke="#c08a5a" stroke-width="1.5"/>`).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n1(W)} ${H}" width="${w}" height="${h}" role="img" aria-label="${FACTIONS[id].name} banner">`
    + `<defs>${defs}</defs><g clip-path="url(#${uid}c)">${g}</g>${over}</svg>`;
}

/**
 * @param {string} factionId 'solmark' | 'varn' | 'tidewright' | 'forsworn'
 * @param {{w?:number, h?:number, plain?:boolean, flat?:boolean, dye?:string}} [opts]
 * @returns {string} SVG markup. An unknown faction gives an empty grey field, never an exception.
 */
export function bannerSVG(factionId, { w = 120, h = 160, plain = false, flat = false, dye = '' } = {}) {
  w = Math.max(1, Number(w) || 120); h = Math.max(1, Number(h) || 160);
  if (!ART[factionId]) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><rect width="${w}" height="${h}" fill="#3b4744"/></svg>`;
  return plain ? plainSVG(factionId, w, h, dye) : clothSVG(factionId, w, h, flat, dye);
}
