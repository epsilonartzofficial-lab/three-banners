// The cheats as the player sees them, one source for both places: the panel in the battle (hud-cheats.js) and the section in
// the settings (front-settings.js). The rules are in sim/cheats.js. What is on is kept, and the next battle starts with it.
// Everything hangs on the switch 'cheats' in features.js: without it there is no key, no section and no command.
import { on, onSwitch } from '../features.js';
import { CHEATS } from '../sim/cheats.js';
import { FACTIONS, START_RELATIONS, relKey } from '../data/factions.js';
import { el } from './relations.js';
import { isSkirmish } from '../render/sides.js';

export const LIST = [
  { id: 'alloy', name: 'Infinite alloy', note: 'The store is always full.' },
  { id: 'power', name: 'Infinite power', note: 'The store is always full and work never slows down.' },
  { id: 'safe', name: 'No destruction', note: 'Nothing of yours takes damage. You can still take it apart yourself.' },
  { id: 'build', name: 'Instant building', note: 'Buildings, units and upgrades are done in a moment.' },
  { id: 'reach', name: 'Build anywhere', note: 'Builders stay where they are and build, repair and reclaim at any distance.' },
  { id: 'map', name: 'Whole map', note: 'No fog. You see everything and everyone.' },
  { id: 'tech', name: 'Everything unlocked', get note() { return isSkirmish(sim) ? 'Every builder and factory can make all that their people know.' : 'Every builder and factory can make tier 2 and the Daybreaker.'; } },
  { id: 'breach', name: 'Ready breach shot', note: 'No wait between two shots. Each one still takes power.' },
];
export const REPAIR = { name: 'Repair everything', note: 'Once: all your units, buildings and shields as good as new.' };
/** The two peoples whose feelings for Solmark can be set. In a skirmish nobody has any, see cheats.peoples. */
const PEOPLES = [1, 2];

const ME = 0, KEY = 'threebanners.cheats';
let sim = null, kept = {};
try { const saved = JSON.parse(localStorage.getItem(KEY)); for (const id of CHEATS) if (saved?.[id] === true) kept[id] = true; } catch { /* no storage, or nothing saved */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* until the page closes */ } };
const ask = cmd => !!sim?.issue({ type: 'cheat', owner: ME, ...cmd });
const start = () => { for (const id of CHEATS) if (kept[id]) ask({ id, on: true }); };

export const cheats = {
  panel: null,                                   // the one in the battle, so that the pause menu can open it
  /** Is there anything to show? A battle that was begun without them never gets them. */
  get ready() { return on('cheats') && (!sim || !!sim.cheats); },
  get battle() { return !!sim; },
  /** May the battle that is about to begin have them? */
  get wanted() { return on('cheats'); },
  /** Did this battle ever use one? For the result screen. */
  get used() { return !!sim?.cheats?.used; },
  begin(battle) { sim = battle; start(); },
  /** A battle that was put away and goes on: what was on in it is on, and nothing else. */
  adopt(battle) { sim = battle; cheats.heed(); },
  end() { sim = null; },
  is: id => (sim ? !!sim.players[ME].cheats[id] : !!kept[id]),
  get count() { return CHEATS.filter(cheats.is).length; },
  set(id, value) { if (value) kept[id] = true; else delete kept[id]; keep(); ask({ id, on: !!value }); },
  clear() { kept = {}; keep(); ask({ id: 'all', on: false }); },
  repair: () => ask({ id: 'repair' }),
  get peoples() { return sim && !isSkirmish(sim) ? PEOPLES : []; },
  relation: to => (sim ? sim.diplomacy.value(sim.players[ME].faction, sim.players[to].faction) : 0),
  relate: (to, value) => ask({ id: 'relation', to, value }),
  factionOf: to => sim?.players[to].faction,
  /** The switch in features.js was turned in the middle of a battle. The panel asks all the time, so nobody has to pass the news on. */
  heed() { const yes = on('cheats'); if (!sim?.cheats || yes !== sim.cheats.locked) return; ask({ id: 'lock', on: !yes }); if (yes) start(); },
};
onSwitch(f => { if (f.id === 'cheats') cheats.heed(); });

/** The section in the settings. In a battle it changes this one, before it the next one. */
export const CHEAT_GROUP = {
  id: 'cheats', name: 'Cheats',
  get rows() {
    return [
      { type: 'head', name: cheats.battle ? 'This battle, and the next ones' : 'The next battle starts with' }, ...LIST.map(c => ({ ...c, type: 'cheat' })),
      ...(cheats.battle ? [...(cheats.peoples.length ? [{ type: 'head', name: 'Relations' }] : []), ...cheats.peoples.map(to => ({ type: 'relation', id: `relation-${to}`, to, name: `Solmark and ${FACTIONS[cheats.factionOf(to)].short}`, note: 'Below −49 they are at war, above +19 friends.' })),
        { type: 'head', name: 'Once' }, { type: 'press', id: 'repair', ...REPAIR, act: cheats.repair }] : [{ type: 'head', name: 'All of them' }]),
      { type: 'press', id: 'none', name: 'Turn all cheats off', note: cheats.peoples.length ? 'Relations stay as they are.' : '', act: cheats.clear, quiet: () => !cheats.count },
    ];
  },
};

/**
 * One meter from war to alliance. It speaks when it is let go, so no war starts and stops on the way there.
 * show(value) writes the number. Returns { node, paint }. A finger may take it anywhere, not only by its small handle.
 */
export function relationSlider(to, cls, show, id) {
  const faction = cheats.factionOf(to), at = v => (v + 100) / 200; let held = false, finger = null;
  const draw = v => { input.style.setProperty('--v', at(v)); show(v); };
  const move = v => { held = true; input.value = v; draw(Number(input.value)); };
  const send = () => { held = false; cheats.relate(to, Number(input.value)); paint(); };
  const input = el('input', { id: id || null, type: 'range', min: -100, max: 100, step: 5, 'aria-label': `Relation with ${FACTIONS[faction].short}`, style: { '--d': at(START_RELATIONS[relKey('solmark', faction)]) }, on: { input: () => move(input.value), change: send } });
  const node = el('div', { class: cls }, input), paint = () => { if (held) return; const v = cheats.relation(to); input.value = v; draw(v); };
  const follow = x => { const r = input.getBoundingClientRect(), grip = 24; move(-100 + 200 * Math.min(1, Math.max(0, (x - r.left - grip / 2) / (r.width - grip)))); };
  node.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') { finger = { id: e.pointerId, x: e.clientX, wide: innerWidth, live: false }; return; }
    addEventListener('pointerup', () => setTimeout(() => { if (held) { held = false; paint(); } }), { once: true });       // a mouse that came back to where it began changes nothing, and nobody says so
  });
  node.addEventListener('pointermove', e => { if (finger?.id !== e.pointerId) return; if (Math.abs(e.clientX - finger.x) > 5) finger.live = true; if (finger.live) follow(e.clientX); });
  // a tap sets it there and then. A drag has said all it had to, and a phone turned under the finger may not start a war
  node.addEventListener('pointerup', e => { if (finger?.id !== e.pointerId) return; if (!finger.live && finger.wide === innerWidth) follow(e.clientX); finger = null; if (held) send(); });
  node.addEventListener('pointercancel', () => { finger = null; held = false; paint(); });
  return { node, paint };
}
