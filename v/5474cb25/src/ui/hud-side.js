// Bottom right: the things a commander keeps losing track of. The Marshal, idle engineers, factories, control groups, and
// a short feed of what just happened.
import { DEFS, isBuilder } from '../data/units.js';
import { h, button, kbd, setText, setClass, setFill, setHidden, setAttr, num } from './hud-dom.js';
import { isIdleEngineer, isFactory, isMarshal, frameWord, plainest } from './hud-commands.js';
import { keyOf } from './keys.js';
import { say } from './device.js';

const TWICE = 450, MAX_FACTORIES = 8, ALERT_LIFE = 14, MAX_ALERTS = 4;

export class SidePanel {
  constructor(hud, host) {
    this.hud = hud; const input = () => hud.game.input, frame = frameWord(hud.game), { setup } = hud.game.sim;
    /** What it means to lose it. Where everything has to be broken, the battle goes on without it. */
    const fate = !hud.skirmish ? ' If it falls, the mission is lost.' : setup.rule === 'frame' ? ' If it falls, the battle is lost.' : '';
    this.marshal = button({ cls: 'sd sd-marshal', label: `Select the ${frame}`, onClick: e => input()?.selectMarshal(e.detail > 1) });
    this.marshal.append(
      this.marshalPic = hud.thumbs.show(''), h('span', { class: 'sd-text' }, h('b', null, frame), this.marshalHp = h('span')),
      kbd('marshal'), h('span', { class: 'sd-bar' }, this.marshalFill = h('i')));
    hud.tips.add(this.marshal, () => {
      const u = this.frame;
      return u && { title: u.def.name, key: keyOf('marshal'), text: `${say('Tap', 'Press')} twice to jump to it.${fate}`, rows: [['Health', `${num(u.hp)} of ${num(u.maxHp)}`]] };
    });

    this.idle = button({ cls: 'sd sd-idle', label: 'Next idle engineer', onClick: () => input()?.nextIdle(1) });
    this.idle.append(this.idlePic = hud.thumbs.show(''), h('span', { class: 'sd-text' }, h('b', null, 'Idle'), this.idleCount = h('span')), h('kbd', null, 'Tab'));
    hud.tips.add(this.idle, () => ({ title: 'Idle engineers', key: 'Tab', text: this.idleN ? 'Selects the next engineer without orders.' : 'Every engineer has something to do.' }));

    this.facs = h('div', { class: 'sd-facs', role: 'group', 'aria-label': 'Factories' }); this.facTiles = []; this.lastFac = { id: 0, t: 0 };
    this.groups = h('div', { class: 'sd-groups', role: 'group', 'aria-label': 'Control groups' });
    this.groupTiles = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => {
      const count = h('span'), node = button({ cls: 'grp', label: `Group ${n}`, onClick: e => input()?.recallGroup(n, e.detail > 1) });
      node.append(h('b', null, String(n)), count); node.hidden = true;
      hud.tips.add(node, () => ({ title: `Group ${n}`, key: String(n), text: `${say('Tap', 'Press')} twice to jump there.`, rows: groupRows(hud.game, n), foot: say(null, `Ctrl+${n} or Shift+${n} puts the selection in this group.`) }));
      this.groups.append(node); return { n, node, count };
    });
    // a phone shows one round button for all factories, and it goes through them
    this.fac = button({ cls: 'sd sd-fac', label: 'Next factory', onClick: () => input()?.nextFactory() });
    this.fac.append(this.facPic = hud.thumbs.show(''), h('span', { class: 'sd-text' }, this.facCount = h('span')));
    hud.tips.add(this.fac, () => ({ title: 'Factories', key: keyOf('factory'), text: this.facN > 1 ? 'Goes to the next one each time.' : 'Selects your factory.' }));
    this.alerts = h('ol', { class: 'alerts', 'aria-live': 'polite' }); this.feed = [];
    this.root = h('div', { class: 'side' }, this.alerts, this.groups, this.facs, h('div', { class: 'sd-pair' }, this.fac, this.idle, this.marshal));
    host.append(this.root);
  }

  tick(now) {
    const { game } = this.hud, own = game.sim.unitsOf(game.me);
    this.tickPair(own); this.tickFactories(own.filter(isFactory)); this.tickGroups(); this.tickAlerts(now);
  }

  tickPair(own) {
    const u = this.frame = own.find(isMarshal);
    setHidden(this.marshal, !u);
    if (u) {
      const share = u.hp / u.maxHp; this.hud.thumbs.show(u.def.id, this.marshalPic);
      setText(this.marshalHp, `${Math.max(1, Math.round(share * 100))}%`); setFill(this.marshalFill, share); setFill(this.marshal, share); setClass(this.marshal, 'low', share < 0.35); setClass(this.marshal, 'mid', share < 0.65 && share >= 0.35);
    }
    const idle = own.filter(isIdleEngineer); this.idleN = idle.length;
    this.hud.thumbs.show(idle[0]?.def.id || (this.worker ||= plainest(factionOf(this.hud.game), isBuilder)?.id || ''), this.idlePic);
    setText(this.idleCount, idle.length ? `${idle.length}` : 'None'); setClass(this.idle, 'none', !idle.length);
    setAttr(this.idle, 'aria-label', `${idle.length} idle engineers`);
  }

  tickFactories(list) {
    const shown = list.slice(0, MAX_FACTORIES), { hud } = this, lead = list.reduce((a, u) => (far(u) > far(a) ? u : a), list[0]);
    this.facN = list.length; setHidden(this.fac, !lead);
    if (lead) {
      const idle = list.filter(u => !u.producing && u.upgrading == null).length;
      hud.thumbs.show(lead.producing?.def || lead.def.id, this.facPic); setFill(this.fac, Math.max(0, far(lead))); setText(this.facCount, list.length); setClass(this.fac, 'none', idle > 0);
    }
    while (this.facTiles.length < shown.length) {
      const t = { id: 0, pic: hud.thumbs.show(''), fill: h('i'), state: h('span', { class: 'fac-idle' }) };
      t.node = button({
        cls: 'fac', label: 'Factory',
        onClick: e => {
          const u = hud.game.sim.unit(t.id); if (!u) return;
          hud.game.select([u.id], e.shiftKey); hud.game.input?.setMode(null); hud.click();
          const t0 = performance.now(), twice = e.detail > 1 || (this.lastFac.id === u.id && t0 - this.lastFac.t < TWICE); this.lastFac = { id: u.id, t: t0 };      // an iPad counts every tap as the first
          if (twice) hud.game.input?.lookAt(u.x, u.z);
        }
      });
      t.node.append(t.pic, h('span', { class: 'sd-bar' }, t.fill), t.state);
      hud.tips.add(t.node, () => { const u = hud.game.sim.unit(t.id); return u && { title: u.def.name, key: keyOf('factory'), text: factoryLine(u), rows: queueRows(u), foot: say('Tap twice to jump there.', 'Double-click to jump there.') }; });
      this.facs.append(t.node); this.facTiles.push(t);
    }
    this.facTiles.forEach((t, i) => {
      const u = shown[i]; setHidden(t.node, !u); if (!u) { t.id = 0; return; }
      t.id = u.id; const busy = u.producing; hud.thumbs.show(busy ? busy.def : u.def.id, t.pic);
      setFill(t.fill, u.upgrading ?? busy?.progress ?? 0); setClass(t.node, 'up', u.upgrading != null);
      const idle = !busy && u.upgrading == null; setClass(t.node, 'idle', idle); setText(t.state, idle ? 'Idle' : u.paused ? 'Paused' : ''); setClass(t.node, 'on', hud.game.ui.selection.has(u.id));
    });
  }

  tickGroups() {
    const { game } = this.hud, { groups, selection } = game.ui;
    for (const g of this.groupTiles) {
      const alive = (groups[g.n] || []).filter(id => game.sim.unit(id)?.owner === game.me); setHidden(g.node, !alive.length); if (!alive.length) continue;
      setText(g.count, alive.length); setClass(g.node, 'on', selection.size === alive.length && alive.every(id => selection.has(id)));
    }
  }

  // ---------------------------------------------------------------- alerts
  /** kind: 'bad' | 'warn' | 'good' | 'info'. A repeat of the same text within its life only refreshes the line. */
  alert(text, kind = 'info', at = null, now = this.hud.time) {
    const same = this.feed.find(a => a.text === text);
    if (same) { same.born = now; same.at = at || same.at; same.n++; setText(same.count, same.n > 1 ? `x${same.n}` : ''); return; }
    const a = { text, at, born: now, n: 1, count: h('i') };
    a.node = h('li', null, h('button', { class: `al ${kind}`, type: 'button' }, h('span', null, text), a.count));
    const b = a.node.firstChild; b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', () => { if (a.at) { this.hud.game.input?.lookAt(a.at.x, a.at.z); this.hud.click(); } });
    if (at) this.hud.tips.add(b, () => ({ title: 'Go there', key: 'Space', text: say('Moves the view to where it happened.', 'Space jumps to the newest alert.') }));
    this.feed.push(a); this.alerts.append(a.node);
    while (this.feed.length > MAX_ALERTS) this.feed.shift().node.remove();
    this.tickAlerts(now);
  }
  tickAlerts(now) {
    while (this.feed.length && now - this.feed[0].born > ALERT_LIFE) this.feed.shift().node.remove();
    for (const a of this.feed) setClass(a.node, 'old', now - a.born > ALERT_LIFE - 3);
    // a phone shows one at a time: the last bad news or warning of the past few seconds, else the last of any kind
    const top = this.feed.findLast(a => /bad|warn/.test(a.node.firstChild.className) && now - a.born < 8) || this.feed.at(-1);
    for (const a of this.feed) setClass(a.node, 'top', a === top);
  }
}

/** How far a factory has come with what it is making; -1 when it stands still. */
const far = u => u.upgrading ?? u.producing?.progress ?? -1;
const factionOf = game => game.sim.players[game.me].faction;
const factoryLine = u => (u.upgrading != null ? `Upgrading, ${Math.round(u.upgrading * 100)}%` : u.producing ? `Building ${DEFS[u.producing.def]?.name}, ${Math.round(u.producing.progress * 100)}%` : u.paused ? 'Paused' : 'Nothing in the queue.');
const queueRows = u => u.queue.slice(0, 5).map(q => [DEFS[q.def]?.name || q.def, String(q.count)]);
function groupRows(game, n) {
  const count = new Map(); for (const id of game.ui.groups[n] || []) { const u = game.sim.unit(id); if (u?.owner === game.me) count.set(u.def.name, (count.get(u.def.name) || 0) + 1); }
  return [...count].slice(0, 6).map(([name, c]) => [name, String(c)]);
}
