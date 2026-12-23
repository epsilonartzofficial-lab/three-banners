// What the grounds are drawn with: one smooth noise and a few shapes. Pure arithmetic, so a ground comes out the same on every machine.
export const WATER = 3;          // the height of the brine, on every ground
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
function hash(ix, iz, s) { let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, z, s) { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz); return lerp(lerp(hash(ix, iz, s), hash(ix + 1, iz, s), ux), lerp(hash(ix, iz + 1, s), hash(ix + 1, iz + 1, s), ux), uz) * 2 - 1; }
export const fbm = (x, z, s = 1, o = 4) => { let a = 0.5, v = 0, f = 1; for (let i = 0; i < o; i++) { v += a * vnoise(x * f, z * f, s + i * 17); a *= 0.5; f *= 2.03; } return v; };
/** How far out a point lies in a turned ellipse { x, z, rx, rz, a }: 0 in its middle, 1 on its edge. */
export const ell = (m, x, z) => { const dx = x - m.x, dz = z - m.z, c = Math.cos(m.a), s = Math.sin(m.a), px = (dx * c + dz * s) / m.rx, pz = (-dx * s + dz * c) / m.rz; return Math.hypot(px, pz); };

// ---- curves, for grounds that are not made of circles. All of these give a distance in units: less than 0 is inside.
/** One distance out of two, and the corner between them is filled in, k units deep: a shape made of several flows together. */
export const melt = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };
/** To a shape made of circles [x, z, r]. */
export const blob = (list, x, z, k = 18) => { let d = 1e9; for (let i = 0; i < list.length; i++) { const c = list[i], dx = x - c[0], dz = z - c[1]; d = melt(d, Math.sqrt(dx * dx + dz * dz) - c[2], k); } return d; };
/** To a shape made of turned ellipses { x, z, rx, rz, a }. */
export const pool = (list, x, z, k = 16) => { let d = 1e9; for (const l of list) d = melt(d, (ell(l, x, z) - 1) * Math.min(l.rx, l.rz), k); return d; };
/** A smooth line through the points [x, z, half width]. closed: it comes back to its beginning. */
export function curve(points, closed = false, steps = 7) {
  const n = points.length, at = i => (closed ? points[(i + n) % n] : points[Math.min(n - 1, Math.max(0, i))]), out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let s = 0; s < steps; s++) {
    const t = s / steps, a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    out.push([0, 1, 2].map(q => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t) || 0));
  }
  out.push(closed ? out[0] : [...at(n - 1), 0].slice(0, 3));
  // the box around it, its width included: most of a ground is far away from most lines
  const lo = q => Math.min(...out.map(p => p[q] - p[2])), hi = q => Math.max(...out.map(p => p[q] + p[2]));
  out.box = [lo(0), lo(1), hi(0), hi(1)];
  return out;
}
/** To a line made by curve(), as wide as it says there. More than 40 away it is only known to be at least that far. A ground asks this
 * some hundred thousand times, so points are read by number here. */
export function strand(line, x, z) {
  let best = 1e9; const b = line.box; if (b) { const far = Math.max(b[0] - x, x - b[2], b[1] - z, z - b[3]); if (far > 40) return far; }
  for (let i = 1; i < line.length; i++) {
    const p = line[i - 1], q = line[i], ax = p[0], az = p[1], aw = p[2], ex = q[0] - ax, ez = q[1] - az, t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    const dx = x - ax - ex * t, dz = z - az - ez * t; best = Math.min(best, Math.sqrt(dx * dx + dz * dz) - aw - (q[2] - aw) * t);
  }
  return best;
}
/** To the inside of a closed line made by curve(). */
export function within(line, x, z) {
  let best = 1e18, odd = false;
  for (let i = 1; i < line.length; i++) {
    const p = line[i - 1], q = line[i], ax = p[0], az = p[1], bz = q[1], ex = q[0] - ax, ez = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))), dx = x - ax - ex * t, dz = z - az - ez * t;
    best = Math.min(best, dx * dx + dz * dz);
    if ((az > z) !== (bz > z) && x < ax + (z - az) / ez * ex) odd = !odd;
  }
  return odd ? -Math.sqrt(best) : Math.sqrt(best);
}
/** within() for one line that is asked for all over a ground of this size: the same numbers, but every square of 32 only looks at the
 * pieces that can be the nearest somewhere in it, and at those a ray to the side may cross. */
export function fence(line, size, step = 32) {
  const wide = Math.ceil(size / step) + 1, near = [], rows = [], far = step * 0.75, whole = (x, z) => within(line, x, z);
  const square = (i, j) => {
    const k = j * wide + i; if (near[k]) return near[k];
    const x = (i + 0.5) * step, z = (j + 0.5) * step, most = Math.abs(whole(x, z)) + far * 2, out = [];       // half the diagonal there and half back
    for (let n = 1; n < line.length; n++) if (Math.abs(within([line[n - 1], line[n]], x, z)) <= most) out.push(n);
    return (near[k] = out);
  };
  const row = j => rows[j] ||= line.map((q, n) => n).filter(n => n && Math.max(line[n - 1][1], line[n][1]) >= j * step && Math.min(line[n - 1][1], line[n][1]) <= (j + 1) * step);
  return (x, z) => {
    if (!(x >= 0 && z >= 0 && x <= size && z <= size)) return whole(x, z);
    const i = Math.floor(x / step), j = Math.floor(z / step); let best = 1e18, odd = false;
    for (const n of square(i, j)) {
      const p = line[n - 1], q = line[n], ax = p[0], az = p[1], ex = q[0] - ax, ez = q[1] - az, t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))), dx = x - ax - ex * t, dz = z - az - ez * t;
      best = Math.min(best, dx * dx + dz * dz);
    }
    for (const n of row(j)) { const p = line[n - 1], q = line[n], ax = p[0], az = p[1], bz = q[1]; if ((az > z) !== (bz > z) && x < ax + (z - az) / (bz - az) * (q[0] - ax)) odd = !odd; }
    return odd ? -Math.sqrt(best) : Math.sqrt(best);
  };
}
