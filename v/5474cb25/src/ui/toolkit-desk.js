// The toolkit as the player has it: what he changed, kept in the browser for the next battle, and the one place through which
// the panel (hud-toolkit.js) and the file from outside (toolkit-live.js) change anything. The rules are in sim/tuning.js, the
// list of numbers in data/knobs.js. toolkit.js fetches this file, in development only.
import { on, onSwitch } from '../features.js';
import { DEFS } from '../data/units.js';
import { FACTIONS } from '../data/factions.js';
import { BATTLE, parse, addressOf, follow, kin, inWords, figure } from '../data/knobs.js';
import { LEVELS } from '../data/skirmish.js';
import { openBook, adopt, usualOf, valueOf } from '../sim/tuning.js';
import { isSkirmish, calledIn } from '../render/sides.js';
import { cheats } from './cheats.js';
import { clock } from './hud-dom.js';
import { ToolkitPanel } from './hud-toolkit.js';
import { live } from './toolkit-live.js';

const ME = 0, KEY = 'threebanners.toolkit';
let sim = null, panel = null, kept = {};
/** What was saved may be from another version of the game: whatever is no number of this one any more is forgotten. */
function clean(map) { const out = {}; for (const [address, v] of Object.entries(map && typeof map === 'object' ? map : {})) { const k = parse(address), n = k?.fit(v) ?? null; if (n !== null && (k.sim || n !== k.usual)) out[address] = n; } return out; }
try { kept = clean(JSON.parse(localStorage.getItem(KEY))?.set); } catch { /* no storage, or nothing saved */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ set: kept })); } catch { /* until the page closes */ } };
const ask = cmd => !!sim?.issue({ type: 'tune', owner: ME, ...cmd });
/** He turned the switch on: whatever he changed before counts again, also in a battle that began without the toolkit. */
const start = () => { sim.tuning ||= openBook(); for (const [address, value] of Object.entries(kept)) { const k = parse(address); ask({ do: 'set', at: k.at, key: k.key, value }); } };
/** 'a skirmish of Solmark against Varn (Marshal) and Varn 2 (Warlord)' */
function whoFights() {
  const { players } = sim.setup, names = list => list.map(i => calledIn(sim, i) + (LEVELS[players[i].level] ? ` (${LEVELS[players[i].level].label})` : '')).join(' and '), all = players.map((p, i) => i), mine = i => players[i].team === players[ME].team;
  return `a skirmish of ${names(all.filter(mine))} against ${names(all.filter(i => !mine(i)))}`;
}

export const desk = {
  get ready() { return on('toolkit') && !!sim?.tuning; },
  get book() { return on('toolkit') ? openBook : null; },
  get game() { return panel?.hud.game || null; },
  open() {
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('../../css/toolkit.css', import.meta.url).href }));
    live.watch(desk);
  },
  /** A battle that was carried over brings its own numbers, a new one gets what he has kept. */
  begin(battle) { sim = battle; if (Object.keys(sim.tuning?.set || {}).length) adopt(sim); else if (on('toolkit')) start(); },
  prepare(own) { if (own.tuning) adopt({ tuning: own.tuning, tier2: !!own.tier2, list: [] }); },
  /** The battle is over: the numbers belong to nobody, so they go back until the next one begins. */
  end() { sim = null; panel = null; openBook(); },
  panelFor(hud) { return desk.ready ? (panel = new ToolkitPanel(hud, desk)) : null; },
  show() { panel?.setOpen(true); },

  // ---------------------------------------------------------------- one number
  usual: k => usualOf(sim, k),
  value: k => (sim ? valueOf(sim, k) : kept[addressOf(k.at, k.key)] ?? k.usual),
  changed: k => desk.value(k) !== desk.usual(k),
  /** Numbers of the story mean nothing in a skirmish. */
  fits: k => !(k.story && isSkirmish(sim)),
  /** With `all`, the other sides follow by the same share. Kept for the next battle too. */
  set(k, value, all = false) {
    for (const c of all ? follow(k, value) : [{ k, value }]) {
      const v = c.k.fit(c.value), address = addressOf(c.k.at, c.k.key); if (v === null) continue;
      if (v === desk.usual(c.k)) delete kept[address]; else kept[address] = v;
      ask({ do: 'set', at: c.k.at, key: c.k.key, value: v });
    }
    keep(); panel?.stir();
  },
  putBack(k, all = false) { for (const q of all ? kin(k) : [k]) { delete kept[addressOf(q.at, q.key)]; ask({ do: 'set', at: q.at, key: q.key, value: null }); } keep(); panel?.stir(); },
  clear() { kept = {}; keep(); ask({ do: 'back' }); panel?.stir(); },
  /** Everything that differs, in the order it was changed: [{ k, from, to }]. */
  changes() { return Object.entries(sim ? sim.tuning?.set || {} : kept).map(([address, to]) => { const k = parse(address); return { k, from: desk.usual(k), to }; }).filter(c => desk.fits(c.k)); },
  /** The same, one line for a number however many sides it was changed for. */
  lines() {
    const lines = new Map();
    for (const c of desk.changes()) { const id = c.k.at === BATTLE ? c.k.key : `${DEFS[c.k.at].role}.${c.k.key}`; if (!lines.has(id)) lines.set(id, []); lines.get(id).push(c); }
    return [...lines.values()];
  },
  get count() { return desk.ready ? desk.lines().length : 0; },

  // ---------------------------------------------------------------- the hand on the map
  put: (def, to, count, x, z) => ask({ do: 'put', def, to, count, x, z }),
  mend: units => ask({ do: 'mend', units }), remove: units => ask({ do: 'remove', units }),
  give: (to, alloy, power) => ask({ do: 'give', to, alloy, power }), relate: (a, b, value) => !isSkirmish(sim) && ask({ do: 'relation', a, b, value }),

  // ---------------------------------------------------------------- in words
  /** For the clipboard: readable for a person, and exact enough for whoever writes the numbers into the game. */
  text() {
    const list = desk.changes(), line = ({ k, from, to }) => `- ${inWords(k, from, to)}${k.at === BATTLE ? '' : ` (${FACTIONS[DEFS[k.at].faction].short})`}`;
    const when = sim ? `, ${isSkirmish(sim) ? whoFights() : `${sim.setup.difficulty?.[sim.difficulty]?.label || ''} level`}, ${clock(sim.time)} into the battle` : '', hand = sim?.tuning?.hand ? ['Units were also put down or taken away by hand.'] : [];
    return [`Three Banners, what I changed${when}:`, ...(list.length ? list.map(line) : ['Every number is the usual one.']), ...hand].join('\n');
  },
  get words() {
    const book = sim?.tuning; if (!book?.used) return ''; const n = desk.lines().length;
    return `The toolkit was used in this battle${n ? `: ${n === 1 ? 'one number was' : `${figure(n)} numbers were`} not the usual ${n === 1 ? 'one' : 'ones'}` : ''}.`;
  },
  /** The switch went off or on in the middle of a battle. The panel asks all the time, so nobody has to pass the news on. */
  heed() { const yes = on('toolkit'); if (!sim || yes === (!!sim.tuning && !sim.tuning.locked)) return; if (sim.tuning) ask({ do: 'lock', on: !yes }); if (yes) start(); panel?.stir(); },
  cheat(id, yes) { if (!cheats.ready) return false; cheats.set(id, yes); return true; },
};
onSwitch(f => { if (f.id === 'toolkit') desk.heed(); });
