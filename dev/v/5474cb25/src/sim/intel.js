// What each player knows. Sight and radar are circles stamped on the nav grid five times a second.
import { CELL } from './map.js';
import { isAir } from './util.js';

const SITE_SIGHT = 8;            // a construction site sees only its own doorstep
const RADAR_MIN_POWER = 0.3;     // radar dies when the grid gives it less than this

export class Intel {
  constructor(sim) {
    this.sim = sim;
    const N = sim.map.gn * sim.map.gn;
    this.vis = sim.players.map(() => new Uint8Array(N));     // 0 never seen, 1 seen before, 2 visible now
    this.radar = sim.players.map(() => new Uint8Array(N));
    this.version = 0;
    this.truth = [];             // per player: what his eyes really saw, while a cheat shows him the whole basin
    this.lights = [];            // places shown to a player for a while: { owner, x, z, r, until }
    this.discs = new Map();      // radius in cells -> half width of each row
  }

  disc(radius) {
    const r = Math.round(radius / CELL * 2) / 2;
    let rows = this.discs.get(r);
    if (!rows) {
      const c = Math.floor(r);
      rows = new Int16Array(c * 2 + 1);
      for (let j = -c; j <= c; j++) rows[j + c] = Math.floor(Math.sqrt(r * r - j * j));
      this.discs.set(r, rows);
    }
    return rows;
  }

  stamp(grid, x, z, radius, value) {
    if (radius <= 0) return;
    const GN = this.sim.map.gn, rows = this.disc(radius), c = (rows.length - 1) / 2, ci = (x / CELL) | 0, cj = (z / CELL) | 0;
    for (let j = Math.max(0, cj - c); j <= Math.min(GN - 1, cj + c); j++) {
      const half = rows[j - cj + c], a = Math.max(0, ci - half), b = Math.min(GN - 1, ci + half);
      if (a <= b) grid.fill(value, j * GN + a, j * GN + b + 1);
    }
  }

  update() {
    const { sim, vis, radar } = this, players = sim.players, dip = sim.diplomacy;
    this.truth.forEach((t, i) => t && vis[i].set(t));
    for (let i = 0; i < players.length; i++) {
      const v = vis[i];
      for (let k = 0; k < v.length; k++) if (v[k] === 2) v[k] = 1;
      radar[i].fill(0);
    }
    for (const u of sim.list) {
      if (u.dead) continue;
      const done = u.built >= 1, sight = done ? u.def.vision : SITE_SIGHT;
      const sweep = done && !u.paused && (!u.def.upkeep || players[u.owner].effPower >= RADAR_MIN_POWER) ? u.def.radar : 0;
      const isStructure = u.def.domain === 'structure';
      for (let i = 0; i < players.length; i++) {
        // friends share what their structures see; allies share everything
        if (i !== u.owner && !(dip.friend[i][u.owner] && (isStructure || dip.ally[i][u.owner]))) continue;
        this.stamp(vis[i], u.x, u.z, sight, 2);
        this.stamp(radar[i], u.x, u.z, sweep, 1);
      }
    }
    sim.spots.forEach((s, k) => {                             // a lookout works for whoever holds it, and for his friends
      const { x, z, see = 0 } = sim.map.spots[k]; if (s.owner < 0 || !see) return;
      for (let i = 0; i < players.length; i++) if (i === s.owner || dip.friend[i][s.owner]) this.stamp(vis[i], x, z, see, 2);
    });
    if (this.lights.length) {                      // places the mission shows somebody for a while, without a machine of his standing there
      this.lights = this.lights.filter(l => l.until > sim.time);
      for (const l of this.lights) this.stamp(vis[l.owner], l.x, l.z, l.r, 2);
    }
    for (const u of sim.list) {
      if (u.dead || u.def.domain !== 'structure') continue;
      for (let i = 0; i < players.length; i++) if (this.sees(i, u)) u.known |= 1 << i;
    }
    this.truth.forEach((t, i) => { if (t) { t.set(vis[i]); vis[i].fill(2); } });
    this.version++;
  }

  /** The whole basin in plain view for one player, or back to what he found himself. Works at once, also while the clock stands. */
  reveal(i, on) {
    if (on === !!this.truth[i]) return;
    if (on) { this.truth[i] = this.vis[i].slice(); this.vis[i].fill(2); } else { this.vis[i].set(this.truth[i]); this.truth[i] = null; }
    this.version++;
  }

  /** Do eyes of his own see it? Plain sight without the cheat above: the story waits for this. */
  found(i, u) { return this.sees(i, u, this.truth[i] || this.vis[i]); }

  /** Is any part of the unit on a cell the player sees right now? */
  sees(i, u, v = this.vis[i]) {
    const { cellOf } = this.sim.map;
    if (v[cellOf(u.x, u.z)] === 2) return true;
    const r = u.def.radius;
    if (r < 3 || isAir(u)) return false;
    return v[cellOf(u.x - r, u.z)] === 2 || v[cellOf(u.x + r, u.z)] === 2 || v[cellOf(u.x, u.z - r)] === 2 || v[cellOf(u.x, u.z + r)] === 2;
  }

  /** What the player's eyes and radar say this moment, memory aside: 0 nothing, 1 radar, 3 sight. Guns go by this. */
  contact(i, u) {
    if (u.owner === i || this.sees(i, u)) return 3;
    return this.radar[i][this.sim.map.cellOf(u.x, u.z)] ? 1 : 0;
  }

  /** 0 hidden, 1 radar mark, 2 remembered structure, 3 seen. */
  level(i, u) {
    if (u.owner === i) return 3;
    if (!this.vis[i]) return 0;
    if (this.sees(i, u)) return 3;
    if (u.known & (1 << i)) return 2;
    return this.radar[i][this.sim.map.cellOf(u.x, u.z)] ? 1 : 0;
  }
}
