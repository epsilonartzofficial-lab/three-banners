// Five busts in one cut-paper style: few flat planes, one hard light from the viewer's right.
//
// A face is built from a shared set of planes (so all five belong to one hand) that each person bends
// through a small set of measurements, then hair, clothing and marks are drawn for that person alone.
// portraitSVG(id) returns an SVG string that scales to its box. Unknown ids get the "no callsign" picture.
import { SPEAKERS } from '../data/story.js';

let serial = 0;
const VIEW = '0 0 240 280';

const path = (pts, fill, extra = '') => `<path d="${pts}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
const stroke = (d, color, width, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${extra ? ' ' + extra : ''}/>`;

/**
 * The shared head, turned slightly toward the light.
 * m.wide  stretches the face from its axis, m.jaw widens the jaw only, m.long lowers the chin,
 * m.hollow pulls the cheeks in, m.lid 0..1 closes the eyes, m.nose widens the nose, m.brow lowers the brow.
 */
function head(m, c) {
  const AX = 126;
  const x = (v, y = 0) => { // horizontal bend: overall width, plus jaw below the cheekbones
    const j = y > 134 ? m.jaw * Math.min(1, (y - 134) / 34) * (v < AX ? -1 : 1) * Math.min(1, Math.abs(v - AX) / 20) : 0;
    return +(AX + (v - AX) * m.wide + j).toFixed(1);
  };
  const y = v => +(v > 126 ? 126 + (v - 126) * m.long : v).toFixed(1);
  const P = (...p) => { let s = ''; for (let i = 0; i < p.length; i += 2) s += `${i ? 'L' : 'M'}${x(p[i], p[i + 1])} ${y(p[i + 1])}`; return s + 'Z'; };
  const O = (...p) => P(...p).slice(0, -1); // open line
  const h = m.hollow;
  let s = '';

  // whole face in full light, then darker planes are laid over it
  s += path(P(90, 74, 106, 56, 142, 53, 162, 70, 169, 94, 169, 106, 165, 114, 170, 128, 166 - h, 146, 160 - h * 0.6, 166, 146, 187, 134, 193, 118, 191, 95, 172, 86, 148, 83, 110), c.lit);
  // half-lit front plane, left of the nose
  s += path(P(106, 56, 128, 54, 130, 100, 134, 116, 128, 146, 124, 158, 126, 192, 118, 191, 108, 178, 107, 152, 98, 130, 97, 112, 102, 96), c.mid);
  // side of the head, turned away
  s += path(P(90, 74, 108, 55, 103, 84, 103, 97, 97, 112, 99, 130, 108 + h * 0.6, 150, 109, 170, 118, 191, 95, 172, 86, 148, 83, 110), c.dark);
  // the small triangle of light on the far cheek that makes a face sit in space
  s += path(P(103, 127, 122, 131, 112, 148), c.warm);
  // cheekbone, forehead and chin catch the light
  s += path(P(150, 125, 169, 125, 163 - h * 0.7, 142, 152, 137), c.high);
  s += path(P(134, 58, 150, 59, 161, 74, 165, 93, 140, 95), c.high, 'opacity=".55"');
  s += path(P(130, 180, 146, 178, 141, 188, 131, 190), c.high, 'opacity=".7"');
  if (h > 3) s += path(P(150, 142, 164 - h, 144, 158 - h * 0.6, 166, 147, 160), c.mid);

  // eye sockets
  const b = m.brow;
  s += path(P(99, 103 + b, 126, 106 + b, 131, 113, 125, 125, 106, 126, 98, 118), c.dark);
  s += path(P(139, 106 + b, 165, 102 + b, 166, 113, 160, 122, 144, 123, 138, 114), c.mid);
  // eyes: an almond cut by a heavy upper lid
  const eye = (cx, w, lit) => {
    const open = 5.6 * (1 - m.lid), ey = 116, L = cx - w, R = cx + w;
    let e = path(`M${x(L)} ${ey + 1}Q${x(cx - 1)} ${ey - open - 2} ${x(R)} ${ey}Q${x(cx)} ${ey + open} ${x(L)} ${ey + 1}Z`, lit ? c.white : c.whiteDim);
    e += `<circle cx="${x(cx + 1.4)}" cy="${ey - 0.4}" r="${3.7}" fill="${c.iris}"/><circle cx="${x(cx + 1.4)}" cy="${ey - 0.4}" r="1.7" fill="#0c0908"/><circle cx="${x(cx + 3)}" cy="${ey - 1.9}" r="1.1" fill="#fff" opacity="${lit ? 0.95 : 0.6}"/>`;
    // lid covers the top of the iris
    e += path(`M${x(L - 1.5)} ${ey + 0.6}Q${x(cx - 1)} ${ey - open - 7.5} ${x(R + 2)} ${ey - 1}Q${x(cx)} ${ey - open - 0.4} ${x(L - 1.5)} ${ey + 0.6}Z`, lit ? c.mid : c.dark);
    e += stroke(`M${x(L - 1.5)} ${ey + 0.8}Q${x(cx - 1)} ${ey - open - 1.8} ${x(R + 2)} ${ey - 0.6}`, c.line, 2.1);
    if (m.tired) e += stroke(`M${x(L + 2)} ${ey + 7}Q${x(cx + 1)} ${ey + 10.5} ${x(R)} ${ey + 5.5}`, lit ? c.dark : c.line, 1.5, 'opacity=".75"');
    return e;
  };
  if (!m.noEyes) s += eye(114, 9.4, false) + eye(151.5, 8.4, true);
  // brows
  if (c.brow) {
    s += path(P(97, 104 + b, 108, 98 + b, 128, 103 + b, 128, 107 + b, 108, 103.5 + b), c.brow);
    s += path(P(138, 103 + b, 150, 97 + b, 167, 100 + b, 151, 102.5 + b, 139, 107 + b), c.brow);
  }

  // nose: lit ridge, dark flank, dark underside
  const n = m.nose;
  s += path(P(130, 107 + b * 0.5, 135, 109, 137, 138, 124 - n, 147, 122 - n, 143, 128, 130), c.dark);
  s += path(P(135, 107, 141, 107, 149 + n * 0.6, 139, 144, 144, 136, 142), c.high);
  s += path(P(123 - n, 147, 136, 142, 149 + n * 0.7, 143, 146 + n * 0.5, 149, 137, 151.5, 127, 151), c.line, 'opacity=".72"');
  s += path(P(146 + n * 0.4, 134, 152 + n, 141, 148 + n * 0.7, 145, 143, 142), c.lit);

  // mouth
  if (!m.noMouth) {
    const u = m.smile || 0;
    s += path(P(113, 167 - u, 130, 162, 136, 163.5, 142, 161.5, 156, 165.5 - u, 137, 169), c.lipDark);
    s += path(P(118, 169 - u * 0.5, 137, 169, 153, 167.5 - u * 0.5, 145, 175, 127, 176), c.lip);
    s += stroke(O(112, 167.6 - u, 124, 167.6, 137, 168.8, 148, 167.4, 156.5, 165.6 - u), c.line, 1.9);
    s += path(P(125, 178, 146, 177, 141, 181, 129, 181.5), c.dark, 'opacity=".75"');
  }
  // folds from the nose to the corners of the mouth
  if (m.lines) {
    s += stroke(O(121 - n, 149, 113, 158, 109, 167), c.line, 1.6, `opacity="${m.lines}"`);
    s += stroke(O(151 + n, 147, 157, 155, 159, 164), c.dark, 1.7, `opacity="${m.lines}"`);
    s += stroke(O(112, 80, 132, 77, 157, 79), c.mid, 1.8, `opacity="${m.lines}"`);
    s += stroke(O(116, 88, 134, 86, 158, 88), c.mid, 1.8, `opacity="${m.lines}"`);
  }
  return { svg: s, x, y, P, O };
}

const ear = (c, y0 = 0) => path(`M88 ${108 + y0}Q74 ${102 + y0} 74 ${118 + y0}Q75 ${134 + y0} 84 ${142 + y0}L91 ${140 + y0}Z`, c.dark) + stroke(`M85 ${113 + y0}Q79 ${113 + y0} 80 ${122 + y0}Q82 ${130 + y0} 86 ${133 + y0}`, c.line, 1.8, 'opacity=".7"');
/** Neck with the shadow the jaw throws across it. */
const neck = (c, l = 98, r = 152) => path(`M${l} 156L${l - 4} 232L${r + 8} 232L${r} 160Z`, c.mid) + path(`M${l} 156L${l - 4} 232L${l + 26} 232L${l + 30} 200L${r - 4} 186L${r} 160Z`, c.dark) + path(`M${r - 8} 196L${r + 1} 188L${r + 6} 226L${r - 4} 226Z`, c.lit, 'opacity=".7"');

// ---------------------------------------------------------------- people

function lunn() {
  const c = { lit: '#d89a6c', mid: '#a9683f', dark: '#5b3120', warm: '#c28355', high: '#f3c194', line: '#2a120b', white: '#efe0cb', whiteDim: '#a98f78', iris: '#5b3a1c', lip: '#a95a45', lipDark: '#7c3b2d', brow: '#2e1812' };
  const f = head({ wide: 0.95, jaw: -2, long: 0.97, hollow: 2, lid: 0.34, nose: 0, brow: 1, tired: true, lines: 0.42 }, c);
  const hair = '#38201a', hairLit = '#7e4a2f', grey = '#a68f7d';
  return {
    bg: ['#4a2f0f', '#1b120a'], glow: '#d98d1f',
    svg:
      // hair tied back behind the head
      path('M82 128Q64 100 74 72Q86 40 126 38Q164 38 174 72Q178 92 172 112L160 78L98 82L90 130L84 150Q76 146 78 134Z', hair)
      + path('M76 140Q66 150 70 176Q74 190 84 196L92 168L86 138Z', hair)
      // work coat: canvas shoulders, turned-up corduroy collar
      + path('M22 280Q26 236 66 222L98 208L156 208L186 220Q220 234 224 280Z', '#6d6a4f')
      + path('M22 280Q26 236 66 222L98 208L112 280Z', '#3c3b2c')
      + path('M186 220Q220 234 224 280L178 280Z', '#8d8a68')
      + neck(c)
      + path('M108 222L128 250L150 222L156 232L130 280L104 280L98 232Z', '#d9cba8') + path('M108 222L128 250L118 280L104 280L98 232Z', '#8b7f63')
      + path('M96 200L80 212L74 238L112 270L124 250L104 226Z', '#4d331d') + path('M154 198L172 208L182 236L146 270L132 250L150 226Z', '#a8743c')
      + [0, 1, 2, 3, 4].map(i => stroke(`M${157 + i * 4.4} ${205 + i * 5}L${139 + i * 6} ${245 + i * 4.5}`, '#6d4520', 1.6)).join('')
      + [0, 1, 2, 3].map(i => stroke(`M${93 - i * 3.6} ${206 + i * 6}L${115 - i * 5} ${244 + i * 5}`, '#2c1b0e', 1.6)).join('')
      // seams and the elected officer's pin: a half sun
      + stroke('M186 222Q176 250 178 280', '#54523c', 2) + path('M190 252a9 9 0 0 1 18 0Z', '#f2a31b') + stroke('M187 256H211M190 260H208', '#f2a31b', 2)
      + ear(c) + f.svg
      // hairline swept back, one grey streak, loose strands
      + path('M86 116Q82 74 104 56Q122 44 146 50Q168 58 172 92L166 100Q164 78 148 68Q128 62 112 70Q98 80 97 104L90 118Z', hair)
      + path('M112 52Q140 42 160 60Q170 70 172 92L168 96Q164 76 148 66Q132 58 112 62Z', hairLit)
      + path('M126 48Q146 46 158 60L162 70Q148 56 124 55Z', grey)
      + stroke('M100 72Q92 88 96 112Q98 122 94 130', hair, 3) + stroke('M168 88Q174 102 171 118', hairLit, 2.2)
      // headset: band over the crown, cup on the near ear, boom to the mouth
      + stroke('M80 106Q78 40 130 34Q156 34 168 54', '#191c1a', 8) + stroke('M100 50Q116 37 138 36Q156 38 166 52', '#79817a', 2.4)
      + path('M66 104Q64 98 72 97L88 98Q94 99 94 106L93 138Q92 145 85 145L72 144Q66 142 66 136Z', '#1d211f') + path('M84 99L89 99Q94 100 94 106L93 138Q92 145 85 145L82 145Z', '#59615b') + path('M71 110h9v21h-9Z', '#0d0f0e')
      + stroke('M82 142Q88 170 118 175', '#191c1a', 4) + stroke('M90 158Q98 171 116 174', '#6c756e', 1.4) + path('M112 169L126 170Q130 174 126 179L112 180Q108 175 112 169Z', '#191c1a') + path('M120 170L126 170Q130 174 126 179L121 179Z', '#4c544f'),
  };
}

function osk() {
  const c = { lit: '#dba284', mid: '#a9674d', dark: '#57291f', warm: '#bf7a5d', high: '#f4c7ab', line: '#260e0a', white: '#e9dccb', whiteDim: '#9d8574', iris: '#6f8790', lip: '#9a5747', lipDark: '#6d352b', brow: '#8f8a84' };
  const f = head({ wide: 1.14, jaw: 8, long: 1.02, hollow: 0, lid: 0.26, nose: 3.4, brow: 3, tired: true, lines: 0.55 }, c);
  const g = { d: '#4f4a49', m: '#8a8581', l: '#c9c4bb', h: '#eae5da' }, iron = { d: '#1f1a1a', m: '#453b3a', l: '#7f6f6b', h: '#b7a39c' };
  // one braid as a chain of crossing lobes
  const braid = (x0, y0, dx, n, w, dark) => { let s = ''; for (let i = 0; i < n; i++) { const yy = y0 + i * 12, xx = x0 + dx * i, k = w * (1 - i * 0.07); s += path(`M${xx - k} ${yy}Q${xx - k * 0.2} ${yy + 3} ${xx + k * 0.9} ${yy + 12}Q${xx - k * 0.4} ${yy + 16} ${xx - k} ${yy + 8}Z`, dark ? g.d : g.m) + path(`M${xx + k} ${yy}Q${xx + k * 0.3} ${yy + 3} ${xx - k * 0.7} ${yy + 13}Q${xx + k * 0.8} ${yy + 15} ${xx + k} ${yy + 7}Z`, dark ? g.m : g.l); } return s; };
  const ring = (x0, y0, w) => path(`M${x0 - w} ${y0}h${w * 2}v7h${-w * 2}Z`, '#8a5330') + path(`M${x0} ${y0}h${w}v7h${-w}Z`, '#d79a63');
  return {
    bg: ['#4b130d', '#170807'], glow: '#c4351f',
    svg:
      path('M70 128Q58 92 74 66Q92 40 128 38Q170 38 184 70Q194 98 182 130L172 90L82 92Z', g.d)
      // plate: broad pauldrons and a standing gorget
      + path('M6 280Q8 230 54 214L92 204L164 204L198 212Q236 226 238 280Z', iron.m) + path('M6 280Q8 230 54 214L92 204L104 280Z', iron.d) + path('M198 212Q236 226 238 280L206 280Q208 240 186 218Z', iron.l)
      + stroke('M20 268Q26 236 62 224', iron.l, 2) + stroke('M186 220Q214 236 218 278', iron.h, 2.2)
      + [[34, 246], [28, 264], [52, 230]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="3" fill="${iron.l}"/>`).join('') + [[208, 232], [220, 248], [226, 266]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="3.2" fill="${iron.h}"/>`).join('')
      + neck(c, 88, 164)
      + path('M70 184L60 240L104 266L100 206Z', iron.d) + path('M184 180L198 236L152 266L160 204Z', iron.l) + path('M184 180L198 236L186 243L174 186Z', iron.h) + stroke('M70 184L61 238', iron.l, 2.4)
      + path('M100 226L128 240L160 226L158 280L98 280Z', '#5d1a12') + path('M128 240L160 226L158 280L130 280Z', '#a93324')
      + ear(c, 2).replace(/M88/, 'M80') + f.svg
      // hair combed straight back from a high forehead
      + path('M76 118Q66 78 90 56Q112 40 142 42Q172 46 182 74Q188 96 180 116L174 96Q172 76 156 66Q130 56 104 66Q90 76 88 98Z', g.m)
      + path('M118 44Q156 40 174 62Q188 82 181 114L175 96Q174 74 156 64Q138 56 116 58Z', g.l) + path('M140 46Q164 52 172 70L166 72Q156 58 138 54Z', g.h)
      + stroke('M92 62Q82 78 82 100M104 54Q92 64 90 74', g.d, 2) + stroke('M150 50Q168 62 174 84', g.m, 1.6)
      // an old scar over the lit brow
      + stroke('M160 82L154 100M152 128L148 138', '#f7d8c4', 2.6) + stroke('M161.4 83L155.6 100', c.dark, 1)
      // beard: moustache over a wide mass, three braids with copper rings
      + path('M80 146Q80 176 90 196Q104 220 132 222Q160 220 172 194Q180 172 178 142Q170 156 160 158L148 152L137 156L124 153L110 160Q92 160 80 146Z', g.m)
      + path('M80 146Q80 176 90 196Q104 220 130 222L124 180L110 160Q92 160 80 146Z', g.d) + path('M178 142Q180 172 172 194Q164 212 146 219L150 184L160 158Q170 156 178 142Z', g.l)
      + path('M118 172Q134 178 154 171L148 178Q134 182 122 178Z', '#3a1a14')
      + path('M137 153Q124 150 112 162Q104 172 96 174Q110 180 124 172Q132 168 137 160Z', g.m) + path('M137 153Q150 149 160 160Q168 170 176 171Q162 178 150 171Q141 167 137 160Z', g.h)
      + stroke('M98 184Q104 204 116 214M112 184Q118 204 126 214', g.m, 1.6) + stroke('M164 178Q162 200 152 212M154 180Q152 200 144 214', g.h, 1.6)
      + braid(108, 206, -0.8, 4, 10, true) + braid(134, 212, 0, 5, 11, false) + braid(160, 204, 0.8, 4, 9, false)
      + ring(105, 252, 8) + ring(134, 268, 9) + ring(163, 250, 7),
  };
}

function suri() {
  const c = { lit: '#94603f', mid: '#683d29', dark: '#331b15', warm: '#7b4a31', high: '#c48d62', line: '#170a08', white: '#ece2d2', whiteDim: '#8f8276', iris: '#2c1a10', lip: '#8d4a40', lipDark: '#5a2b26', brow: '#cfcac0' };
  const f = head({ wide: 0.96, jaw: -2.5, long: 0.98, hollow: 4, lid: 0.2, nose: 2.2, brow: 0, tired: false, lines: 0.6, smile: 1.6 }, c);
  return {
    bg: ['#0f3557', '#081521'], glow: '#2f86d4',
    svg:
      // oilskin coat
      path('M24 280Q28 238 70 224L100 214L156 212L186 222Q218 234 222 280Z', '#37505c') + path('M24 280Q28 238 70 224L100 214L108 280Z', '#1a2a33') + path('M186 222Q218 234 222 280L190 280Q194 248 176 226Z', '#6d8a96')
      + stroke('M194 240Q200 258 200 280', '#a9c0c8', 2)
      + neck(c) + ear(c) + f.svg
      // cropped silver hair, close to the skull
      + path('M84 116Q76 74 102 54Q122 42 146 48Q170 58 172 92L167 104L164 84Q156 66 138 62Q116 60 104 74L99 92L95 112Z', '#77787a')
      + path('M120 47Q150 44 164 66Q172 80 172 96L167 104L164 84Q156 66 138 62Q126 60 116 63Z', '#d6d5cf')
      + [[108, 58, 104, 66], [116, 53, 113, 61], [99, 68, 97, 77], [92, 84, 92, 94], [90, 98, 90, 108]].map(([a, b, d, e]) => stroke(`M${a} ${b}L${d} ${e}`, '#3f4244', 2)).join('')
      + [[132, 48, 134, 57], [142, 49, 146, 58], [152, 54, 156, 64], [161, 64, 163, 74]].map(([a, b, d, e]) => stroke(`M${a} ${b}L${d} ${e}`, '#9fa2a2', 2)).join('')
      // weather: crow's feet, a freckled cheek
      + stroke('M161.5 119L166.4 121.6M159.6 121.6L164 125.4', c.dark, 1.4) + stroke('M99 115L93.6 112.4M99 118.4L93 119.4', c.line, 1.4, 'opacity=".7"')
      + [[155, 131], [159, 135], [152, 137], [161, 129]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="1.1" fill="${c.mid}"/>`).join('')
      + `<circle cx="83" cy="146" r="4" fill="none" stroke="#c08a5a" stroke-width="2.2"/>`
      // signal scarf: two wraps in code flags, one end thrown back over the shoulder
      + path('M76 188Q96 214 130 212Q160 210 172 184L182 200Q184 224 160 238Q128 252 94 238Q70 226 70 204Z', '#e6e3d6')
      + path('M76 188Q96 214 130 212L122 246Q106 244 94 238Q70 226 70 204Z', '#8d99a0')
      + path('M84 197L78 228L94 238L102 208Z', '#123f6e') + path('M122 212L118 245L138 246L142 210Z', '#2f8fe0') + path('M156 204L160 238L176 226L172 186Z', '#f2efe4')
      + path('M160 200L168 192L176 226L166 234Z', '#2f8fe0')
      + path('M80 216Q104 240 134 236Q164 232 184 208L188 226Q176 250 140 258Q100 260 78 240Z', '#c9ccc4') + path('M80 216Q104 240 134 236L130 259Q100 258 78 240Z', '#66747d')
      + path('M100 231L98 254L114 258L116 236Z', '#0f3157') + path('M148 234L150 256L166 250L164 226Z', '#2f8fe0') + path('M176 216L180 240L188 226L184 208Z', '#6db4f2')
      + path('M160 246L186 236L206 280L172 280Z', '#eceade') + path('M170 258L193 250L200 266L176 273Z', '#2f8fe0') + stroke('M160 246L172 280', '#9fa8a6', 1.8),
  };
}

function corvin() {
  const c = { lit: '#cfc3bb', mid: '#8b7d83', dark: '#3a2d3b', warm: '#a39498', high: '#efe7dc', line: '#150c1a', white: '#dcd6d2', whiteDim: '#a79db0', iris: '#8d3be0', lip: '#8a7178', lipDark: '#5d4954', brow: '#4b3d4b' };
  const f = head({ wide: 0.92, jaw: -4, long: 1.07, hollow: 10, lid: 0.24, nose: -1, brow: 1.5, tired: false, lines: 0.35 }, c);
  const b = { d: '#6d6358', m: '#a99d8a', l: '#ded5c2', h: '#fbf6e8' };
  return {
    bg: ['#28123e', '#0a0510'], glow: '#7a35c4',
    svg:
      // high folded collar of a vestment, clasped with bone
      path('M34 280Q38 244 72 230L98 206L152 206L180 230Q210 244 214 280Z', '#1d1427') + path('M180 230Q210 244 214 280L186 280Q186 252 168 236Z', '#4a3560')
      + neck(c, 101, 147)
      + path('M96 168Q82 196 78 232L122 280L132 250L104 218Z', '#120b19') + path('M150 166Q168 194 174 230L136 280L132 250L146 216Z', '#3b2a4d') + path('M150 166Q168 194 174 230L168 238Q162 204 146 178Z', '#735391')
      + path('M126 252L132 246L138 252L135 268L129 268Z', b.l) + path('M132 246L138 252L135 268L132 268Z', b.h)
      + ear(c) + f.svg
      // long pale hair, straight back
      + path('M86 118Q78 72 104 50Q126 38 150 46Q172 58 172 90L166 92Q160 68 140 62Q114 60 104 78L98 104L92 134Q94 158 88 176Q74 158 80 134Z', '#4d4355')
      + path('M108 52Q124 42 144 46L150 56Q126 50 110 62Z', '#8d8198') + stroke('M104 60Q92 78 90 110M112 56Q100 70 97 96', '#2a2131', 1.8)
      // the plate: bone grown over the lit half, seamed, closing round the second eye
      + path('M136 44Q160 42 174 66Q184 92 180 122Q180 146 166 170Q156 188 142 196L138 184L146 166L142 150L150 136L138 126L134 104L140 86L132 66Z', b.l)
      + path('M136 44L132 66L140 86L134 104L138 126L150 136L142 150L146 166L138 184L142 196L134 186L141 166L136 150L143 138L131 126L128 104L134 88L126 66Z', b.d)
      + path('M156 48Q174 60 180 92Q182 108 180 122L168 116L166 90L154 68Z', b.h) + path('M180 122Q180 146 166 170L156 160L164 142L168 124Z', b.h, 'opacity=".85"')
      + path('M139 110L156 103L172 107L166 120L150 124Z', '#160a22') + path('M143 112L157 106.6L168 109.6L162 117L151 119.4Z', '#6e22bd') + path('M150 113.4L158 109.6L164 112L158 116.2Z', '#c98aff') + `<circle cx="158" cy="112.6" r="2" fill="#fff"/>`
      + stroke('M140 86L154 80L166 90M154 68L154 80M150 136L164 142M146 166L156 160M168 116L168 124', b.d, 1.8)
      + stroke('M144 58Q152 52 160 56', b.h, 2) + path('M128 74L118 70L129 82ZM132 120L120 122L133 128ZM138 154L129 158L140 161Z', b.m)
      + [[147, 74], [161, 78], [158, 148], [152, 178]].map(([a, d]) => `<circle cx="${a}" cy="${d}" r="1.7" fill="${b.d}"/>`).join(''),
  };
}

/** Nobody: a shape behind static, with one upright line of light where a face should be. */
function unknown() {
  let s = 90210, rows = '';
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const shape = 'M34 280Q40 232 84 218Q100 210 98 190Q76 168 76 120Q78 58 122 52Q168 56 168 120Q168 168 146 190Q144 210 160 218Q204 232 210 280Z';
  for (let y = 4; y < 280; y += 4) { // torn scan lines, denser round the figure
    const n = 1 + (rnd() * 4 | 0);
    for (let i = 0; i < n; i++) { const x = rnd() * 230, w = 4 + rnd() * rnd() * 70; rows += `<rect x="${x.toFixed(0)}" y="${y}" width="${w.toFixed(0)}" height="${rnd() < 0.25 ? 2.4 : 1.2}" fill="${rnd() < 0.3 ? '#e9d6ff' : '#9a5fe0'}" opacity="${(0.12 + rnd() * 0.45).toFixed(2)}"/>`; }
  }
  // the figure is cut in bands and the bands do not line up
  const uid = `un${++serial}`, bands = [[0, 88, 0], [88, 14, 13], [102, 40, -3], [142, 9, -17], [151, 60, 2], [211, 12, 15], [223, 57, 0]];
  const clips = bands.map(([y, h], i) => `<clipPath id="${uid}${i}"><rect x="0" y="${y}" width="240" height="${h + 0.4}"/></clipPath>`).join('');
  const figure = bands.map(([, , dx], i) => `<g transform="translate(${dx} 0)"><path d="${shape}" fill="#0a0512" fill-opacity=".94" clip-path="url(#${uid}${i})"/></g>`).join('');
  return {
    bg: ['#2a1642', '#0b0614'], glow: '#6a2fb0',
    svg: `<defs>${clips}</defs>` + rows + figure
      + stroke('M80 118Q80 62 122 55', '#8f55d8', 1.6, 'opacity=".55"') + stroke('M166 104Q162 64 128 55', '#cba2ff', 2.4, 'opacity=".85"') + stroke('M161 219Q202 232 209 278', '#cba2ff', 2.2, 'opacity=".7"')
      + path('M122 88Q129 120 122 154Q115 120 122 88Z', '#f3e6ff') + path('M122 78Q137 120 122 164Q107 120 122 78Z', '#b45cff', 'opacity=".45"')
      + `<rect x="0" y="96" width="240" height="3" fill="#e9d6ff" opacity=".5"/><rect x="0" y="146" width="240" height="6" fill="#b45cff" opacity=".28"/>`,
  };
}

const PEOPLE = { lunn, osk, suri, corvin, unknown };

// where to look when the picture is small: [x, y, size] of a square around the face
const FACE = { lunn: [56, 40, 156], osk: [50, 30, 176], suri: [54, 36, 164], corvin: [56, 40, 156], unknown: [40, 30, 164] };

/**
 * @param {string} speakerId key of SPEAKERS
 * @param {{face?:boolean}} [opts] face: crop to the face, for boxes under about 100 px
 * @returns {string} SVG markup filling its container
 */
export function portraitSVG(speakerId, { face = false } = {}) {
  const id = PEOPLE[speakerId] ? speakerId : 'unknown', p = PEOPLE[id](), uid = `pt${++serial}`;
  const who = SPEAKERS[id];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${face ? `${FACE[id][0]} ${FACE[id][1]} ${FACE[id][2]} ${FACE[id][2]}` : VIEW}" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${who ? who.name : 'Unknown'}">`
    + `<defs><radialGradient id="${uid}" cx=".78" cy=".3" r=".95"><stop offset="0" stop-color="${p.glow}"/><stop offset=".42" stop-color="${p.bg[0]}"/><stop offset="1" stop-color="${p.bg[1]}"/></radialGradient></defs>`
    + `<rect width="240" height="280" fill="url(#${uid})"/>${p.svg}</svg>`;
}
