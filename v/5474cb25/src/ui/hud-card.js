// Bottom left: who is selected. One unit gets a full card, many get a grid of types.
import { DEFS, ABILITIES, dps } from '../data/units.js';
import { FACTIONS } from '../data/factions.js';
import { h, button, kbd, plate, setText, setClass, setFill, setHidden, num, plain } from './hud-dom.js';
import { ICON } from './hud-icons.js';
import { doing, gripLine, roleLine, standing, bonusShort, flagWith } from './hud-commands.js';
import { keyOf } from './keys.js';
import { byFinger, say } from './device.js';
import { isSkirmish, colorOf, calledIn, paintOf } from '../render/sides.js';

const bar = cls => { const fill = h('div', { class: 'bar-fill' }); return { node: h('div', { class: `bar ${cls}` }, fill), fill }; };
const MAX_TYPES = 12;

export class Card {
  constructor(hud, host) {
    this.hud = hud;
    this.root = plate('card', this.single = this.makeSingle(), this.many = this.makeMany())[0];
    this.root.setAttribute('data-tip-anchor', '');
    host.append(this.root);
    this.tiles = new Map();
  }

  makeSingle() {
    const { hud } = this;
    this.pic = h('button', { class: 'u-pic', type: 'button', 'aria-label': 'Go to this unit' });
    this.pic.addEventListener('mousedown', e => e.preventDefault());
    this.pic.addEventListener('click', () => { const u = this.unit; if (u && !u.dead) { hud.game.input.lookAt(u.x, u.z, { dist: Math.min(hud.game.rig.dist, 110), tall: this.known ? u.def.height : 0 }); hud.click(); } });
    hud.tips.add(this.pic, () => ({ title: 'Go there', text: 'Moves the view to this unit.' }));
    this.face = hud.thumbs.show(''); this.pic.append(this.face);
    this.name = h('b', { class: 'u-name' }); this.role = h('span', { class: 'u-role' });
    this.rank = h('span', { class: 'u-rank' }, [1, 2, 3, 4, 5].map(() => h('i')));
    this.hp = bar('hp'); this.hpText = h('span'); this.shield = bar('sh'); this.shieldText = h('span');
    this.hpRow = h('div', { class: 'u-bar' }, this.hp.node, this.hpText);
    this.shieldRow = h('div', { class: 'u-bar' }, this.shield.node, this.shieldText);
    this.job = h('div', { class: 'u-job' }); this.jobBar = bar('job');
    this.stats = h('dl', { class: 'u-stats' });
    this.breach = button({ cls: 'u-breach', svg: ICON.breach, label: 'Breach shot', onClick: () => hud.game.input?.armBreach() });
    this.breach.append(
      h('span', { class: 'b-name' }, ABILITIES.breach.name), this.breachText = h('span', { class: 'b-state' }),
      kbd('breach'), this.breachFill = h('div', { class: 'b-fill' }));
    hud.tips.add(this.breach, () => breachTip(hud, this.unit));
    this.kills = h('span', { class: 'u-kills' });
    hud.tips.add(this.rank, () => {
      const u = this.unit;
      return u && { title: u.vet ? `Rank ${u.vet}` : 'No rank yet', text: 'Kills raise a crew\'s rank, up to five. Higher ranks are tougher.', rows: [['Kills', String(u.kills)]] };
    });
    return h('div', { class: 'u-one' }, this.pic,
      h('div', { class: 'u-id' }, h('div', { class: 'u-top' }, this.name, this.rank), h('div', { class: 'u-sub' }, this.role, this.kills), this.hpRow, this.shieldRow),
      h('div', { class: 'u-work' }, this.job, this.jobBar.node), this.stats, this.breach);
  }

  makeMany() {
    this.manyHead = h('span'); this.manyHp = h('span', { class: 'm-hp' }); this.grid = h('div', { class: 'm-grid' });
    return h('div', { class: 'u-many' }, h('div', { class: 'm-head' }, this.manyHead, this.manyHp), this.grid);
  }

  /** The selection changed. */
  sync(all) {
    this.all = all; this.unit = all.length === 1 ? all[0] : null;
    setHidden(this.root, !all.length); setHidden(this.single, !this.unit); setHidden(this.many, all.length < 2);
    if (this.unit) this.fillSingle(this.unit); else if (all.length) this.fillMany();
    this.tick();
  }

  fillSingle(u) {
    const { game } = this.hud, d = u.def, mark = u.owner !== game.me && game.sim.visibility(game.me, u) === 1;
    this.known = !mark;
    this.hud.thumbs.show(mark ? '' : d.id, this.face, mark ? '' : paintOf(game.sim, u));
    setText(this.name, mark ? 'Radar contact' : d.name);
    const own = standing(game, u.owner) === 'own', ours = d.faction === game.sim.players[u.owner].faction;      // whose work it is, when that is not ours
    const who = own ? FACTIONS[d.faction].short : calledIn(game.sim, u.owner), what = roleLine(d).toLowerCase();
    setText(this.role, mark ? 'Too far to see' : own && ours ? roleLine(d) : `${who}, ${/\d$/.test(who) ? what.replace(/^tier \d /, '') : what}`);        // the number of a second Tidewright leaves no room for the tier
    this.root.style.setProperty('--side', mark ? 'var(--ink-3)' : colorOf(game.sim, u.owner));
    setHidden(this.stats, mark); setHidden(this.hpRow, mark);
    setHidden(this.breach, !own || !d.abilities.includes('breach'));
    if (mark) return;
    const more = game.sim.map.seams[u.seam]?.rich;                       // a drill on a rich seam says what it really brings
    this.stats.replaceChildren(...statsOf(more ? { ...d, econ: { ...d.econ, alloy: d.econ.alloy * more } } : d).slice(0, 4).map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v))));
  }

  fillMany() {
    const { hud } = this, groups = new Map();
    for (const u of this.all) { if (!groups.has(u.def.id)) groups.set(u.def.id, []); groups.get(u.def.id).push(u); }
    const order = [...groups.values()].sort((a, b) => weight(b[0].def) - weight(a[0].def));
    this.tiles = new Map();
    const shown = order.length > MAX_TYPES ? order.slice(0, MAX_TYPES - 1) : order;
    const nodes = shown.map(list => {
      const def = list[0].def, count = h('b'), hp = bar('hp');
      const node = h('button', { class: 'm-tile', type: 'button', 'aria-label': `${def.name}, ${list.length}` }, hud.thumbs.show(def.id), count, hp.node);
      node.addEventListener('mousedown', e => e.preventDefault());
      const pick = drop => { const u = hud.game.ui.selection; hud.game.select([...u].filter(id => (hud.game.sim.unit(id)?.def === def) !== drop)); hud.click(); };
      node.addEventListener('click', e => pick(e.shiftKey));
      node.addEventListener('contextmenu', e => { e.preventDefault(); if (!byFinger()) pick(true); });
      hud.tips.add(node, () => {
        const t = this.tiles.get(def.id);
        return t && {
          title: def.name, text: roleLine(def), foot: say('Tap to keep only these.', 'Click to keep only these. Shift-click to leave them out.'),
          rows: [['Selected', String(t.list.length)], ['Average health', `${Math.round(t.share * 100)}%`]]
        };
      });
      this.tiles.set(def.id, { list, count, hp, share: 1 });
      return node;
    });
    if (shown.length < order.length) nodes.push(h('div', { class: 'm-more' }, `+${order.length - shown.length}`));
    this.grid.replaceChildren(...nodes);
  }

  tick() {
    if (!this.all?.length) return;
    if (!this.unit) { this.tickMany(); return; }
    const u = this.unit, { game } = this.hud;
    // a contact that comes into sight turns into a real unit, and the other way round
    if (u.owner !== game.me && (game.sim.visibility(game.me, u) !== 1) !== this.known) this.fillSingle(u);
    if (!this.known) {
      setText(this.job, 'Something is moving there. Send a scout.'); setText(this.kills, '');
      setHidden(this.jobBar.node, true); setHidden(this.shieldRow, true); setHidden(this.rank, true);
      return;
    }
    const share = u.hp / Math.max(1, u.maxHp), own = u.owner === game.me;
    setFill(this.hp.fill, share); setText(this.hpText, `${num(Math.max(1, u.hp))} / ${num(u.maxHp)}`);
    setClass(this.hp.node, 'mid', share < 0.6 && share >= 0.3); setClass(this.hp.node, 'low', share < 0.3);
    setHidden(this.shieldRow, !u.maxShield);
    if (u.maxShield) {
      setFill(this.shield.fill, u.shield / u.maxShield); setClass(this.shield.node, 'off', !u.shieldUp);
      setText(this.shieldText, u.shieldUp ? `${num(u.shield)} / ${num(u.maxShield)}` : 'Shield down');
    }
    setHidden(this.rank, !u.def.weapons.length || !own);
    [...this.rank.children].forEach((n, i) => setClass(n, 'on', i < u.vet));
    const gain = own && u.def.domain === 'structure' && u.built >= 1 ? bonusShort(u.def, u.bonus) : '';
    setText(this.kills, u.kills ? `${u.kills} ${u.kills === 1 ? 'kill' : 'kills'}` : gain || '');
    if (own && u.def.factory) { const army = flagWith(game, u.rally); setText(this.role, army ? `New units join ${army}` : roleLine(u.def)); }
    const job = own ? doing(game.sim, u) : u.grip ? gripLine(u) : { text: relationLine(game, u), progress: null };
    setText(this.job, job.text + (own && job.progress != null && u.eff < 0.985 && !u.paused ? ` at ${Math.round(u.eff * 100)}% speed` : ''));
    setHidden(this.jobBar.node, job.progress == null); if (job.progress != null) setFill(this.jobBar.fill, job.progress);
    if (!this.breach.hidden) {
      const wait = u.cooldown?.breach || 0, need = ABILITIES.breach.power, have = game.sim.players[game.me].power;
      setText(this.breachText, wait > 0 ? `${Math.ceil(wait)} s` : have < need ? `Needs ${num(need)} power` : 'Ready');
      setFill(this.breachFill, 1 - wait / ABILITIES.breach.cooldown);
      setClass(this.breach, 'ready', wait <= 0 && have >= need); setClass(this.breach, 'on', game.ui.mode?.kind === 'ability');
    }
  }

  /** For the bar of a phone: the type that leads the crowd, and the crowd in words. */
  lead() { return this.tiles.keys().next().value; }
  kinds() { const all = [...this.tiles], rest = all.slice(2).reduce((n, [, t]) => n + t.list.length, 0); return all.slice(0, 2).map(([id, t]) => `${t.list.length} ${DEFS[id].name}`).join(', ') + (rest ? ` and ${rest} more` : ''); }

  tickMany() {
    let hp = 0, max = 0;
    for (const t of this.tiles.values()) {
      let a = 0, b = 0, n = 0; for (const u of t.list) if (!u.dead) { a += u.hp; b += u.maxHp; n++; }
      t.share = b ? a / b : 0; hp += a; max += b;
      setText(t.count, n); setFill(t.hp.fill, t.share); setClass(t.hp.node, 'mid', t.share < 0.6 && t.share >= 0.3); setClass(t.hp.node, 'low', t.share < 0.3);
    }
    setText(this.manyHead, `${this.all.length} selected`); setText(this.manyHp, max ? `${Math.round(hp / max * 100)}% health` : '');
  }
}

const weight = d => (d.role === 'marshal' ? 1000 : d.experimental ? 900 : 0) + d.tier * 100 + (d.domain === 'structure' ? 0 : d.domain === 'air' ? 20 : 40) + Math.min(19, d.cost.alloy / 100);

function relationLine(game, u) {
  if (isSkirmish(game.sim)) return standing(game, u.owner) === 'ally' ? 'On your side.' : 'Your enemy.';
  const { sim, me } = game, band = sim.diplomacy.band(sim.players[me].faction, sim.players[u.owner].faction);
  return band ? `${band.label}. ${band.effect}.` : '';
}

/** The four numbers worth reading for a type. */
export function statsOf(d) {
  const out = [], gun = d.weapons[0], shoots = d.weapons.filter(w => w.targets !== 'air' || d.weapons.length === 1);
  if (gun) {
    out.push(['Damage', `${num(dps({ weapons: shoots }))}/s`]);
    out.push(['Range', gun.minRange ? `${Math.round(gun.minRange)} to ${Math.round(gun.range)}` : String(Math.round(Math.max(...shoots.map(w => w.range))))]);
  }
  if (d.build) out.push(['Build', String(d.build.power)]);
  if (d.econ.alloy) out.push(['Alloy', `+${plain(d.econ.alloy)}/s`]);
  if (d.econ.power) out.push(['Power', `+${plain(d.econ.power)}/s`]);
  if (d.econ.storeAlloy && d.role !== 'marshal') out.push(['Holds', num(d.econ.storeAlloy)]);
  if (d.econ.storePower && d.role !== 'marshal') out.push(['Holds', num(d.econ.storePower)]);
  if (d.shield) out.push(['Dome', String(d.shield.radius)]);
  if (d.radar) out.push(['Radar', String(d.radar)]);
  if (d.speed) out.push(['Speed', plain(d.speed)]);
  if (d.upkeep) out.push(['Upkeep', `-${d.upkeep}/s`]);
  out.push(['Sight', String(d.vision)]);
  return out;
}

export function breachTip(hud, u) {
  const a = ABILITIES.breach, wait = u?.cooldown?.breach || 0, have = hud.game.sim.players[hud.game.me].power;
  return { title: a.name, key: keyOf('breach'), text: a.desc, rows: [['Damage', num(a.damage)], ['Range', String(a.range)], ['Uses', `${num(a.power)} power`], ['Recharge', `${a.cooldown} s`]],
    warn: wait > 0 ? `Charging, ${Math.ceil(wait)} s left.` : have < a.power ? `Only ${num(have)} power in store.` : null };
}
