// Switches for ideas. Every new gameplay or interface idea gets a line here and asks `on('id')` at the moment it acts, so it
// can go off and on in the middle of a battle without taking its code out.
//
//   stage 'trial'  being tried: on in development, off in the live game      stage 'live'  approved: on everywhere
//
// Who decides, the later one wins: the stage; then switches.json beside the page, which the owner can change without a new
// version (npm run feature) and which running games notice within half a minute; then, in development only, the player's own
// choice on the Workshop page.
export const FEATURES = [
  { id: 'buildPlan', stage: 'live', name: 'Build plan', note: 'A new site waits its turn while the builder is still on the way to the last one. Off: it replaces that one until the work has begun.' },
  { id: 'films', stage: 'live', name: 'Films', note: 'The camera flies over the basin at the start and watches the landing. Off: the view stays in your hands.' },
  { id: 'planEdit', stage: 'live', name: 'Edit the plan', note: 'A builder shows what it still has to build as a row of pictures. Any one of them can be taken out, or moved to another place, and the rest goes on. Off: only Stop changes a plan, and it clears all of it.' },
  { id: 'waypoints', stage: 'live', name: 'Move waypoints', note: 'Any point on a route, and the rally flag of a factory, can be dragged to another place. Everybody still on the way goes there, who has arrived stays. With nothing selected, Shift shows every route.' },
  { id: 'answers', stage: 'live', name: 'Unit answers', note: 'Every kind of unit and building answers with a sound of its own when you choose it or give it an order.' },
  { id: 'cheats', stage: 'live', name: 'Cheats', note: 'A menu of cheats, with the key left of 1 or from the pause menu, and a section in the settings. Off: a running battle loses them at once.' },
  { id: 'mouseTurn', stage: 'live', name: 'Turn with the mouse', note: 'Hold Alt and drag with the wheel pressed: the view turns all the way round. Without Alt the same drag moves it. Off: only the keys , and . turn it.' },
  { id: 'allPlans', stage: 'live', name: 'See every plan', note: 'With a building in hand, or with Shift held, the ground shows what all your builders still have to build. Off: only the plan of whoever is selected.' },
  { id: 'planStays', stage: 'live', name: 'Plans stay', note: 'When a builder is lost, what it still had to build stays on the ground, and another builder can go on with it. Off: the plan is lost with the builder.' },
  { id: 'ringIt', stage: 'live', name: 'Ring a building', note: 'With a building in hand that helps its neighbours, point at the one it should help: the places round it fill up, and one click plans them all. Off: one place at a time.' },
  { id: 'together', stage: 'live', name: 'March together', note: 'A group that is sent a long way keeps together and arrives together. Under fire everybody runs. A quick second click or tap sends everybody at full speed. Off: the fast ones arrive first.' },
  { id: 'flagOnArmy', stage: 'live', name: 'Flag on an army', note: 'The rally flag of a factory can be put on your units. It goes where they go, and new units join them. Off: a flag stands on the ground.' },
  { id: 'standFast', stage: 'live', name: 'Stand fast', note: 'One more stance: shoot at whatever comes into range, and do not move a step. Off: three stances.' },
  { id: 'symbolHealth', stage: 'live', name: 'Health in the symbols', note: 'Seen from far away, the symbol of a hurt unit is only partly filled, and lights up when it is hit. Off: symbols show kind, tier and owner.' },
  { id: 'radarWarning', stage: 'live', name: 'Radar warning', note: 'A report when radar or eyes find an enemy group on its way to your buildings: what, about how many, from where and about when. Off: a report only once somebody is hit.' },
  { id: 'shellPlace', stage: 'live', name: 'Shell a place', note: 'Artillery and fixed guns can be told to shell a place on the ground until they are stopped. Off: artillery only fires at a unit or a building.' },
  { id: 'tendingRound', stage: 'live', name: 'Builders on patrol work', note: 'A builder on patrol mends, finishes and collects what it finds beside its round. Off: it only walks.' },
  { id: 'onRuins', stage: 'live', name: 'Build on ruins', note: 'A building that is placed on its own ruins starts partly built, a drill at half, a mast at less. Off: the ruins are melted down first and the building starts from nothing.' },
  { id: 'capture', stage: 'live', name: 'Take over', note: 'Builders can take over enemy buildings and machines by standing beside them for a while. They are yours then, with everything they can build. Not people, not Marshals, not giants. Off: they can only be destroyed.' },
  { id: 'turnBuilding', stage: 'live', name: 'Turn buildings', note: 'A building in hand can be turned a quarter at a time before it is placed. An arrow shows where a factory lets its units out. Off: every building faces the same way.' },
  { id: 'turnFormation', stage: 'live', name: 'Turn formations', note: 'Hold a move order where it lands and drag: the group lines up facing that way. Off: a group always faces the way it came.' },
  { id: 'toolkit', stage: 'trial', name: 'Toolkit', note: 'A panel for trying things out: change any number of a unit or building, put units on the ground, and see it at once. Changes sent from outside arrive in the running battle too. Off: the numbers are the usual ones.' },
  { id: 'carryOver', stage: 'trial', name: 'Keep the battle over an update', note: 'When a new version comes out, the battle you are in goes on in it. Off: a new version starts with a new battle.' },
  { id: 'realShots', stage: 'live', name: 'Shots you can dodge', note: 'Shells fly slower on a real arc, and a gun aims at where its target was heading when it fired. A click within the range of a tank gun moves a group as it stands: machines back up, walkers step aside. Click to one side and back, one click every 1 to 1.5 seconds, at about three quarters of your range, and a third of the shells miss. Big guns are hard to dodge. Groups stand a little looser. Counts from the next battle. Off: hardly any shell misses.' },
  { id: 'tier2', stage: 'live', name: 'Tier 2 is a real step', note: 'Tier 2 is clearly stronger for its price, looks like more, and reaching it is a moment of its own. Counts from the next battle. Off: tier 2 as it was.' },
  { id: 'maps', stage: 'live', name: 'Choose the map', note: 'The level screen lets you choose the ground: the first version of the basin, the improved one, or the wide one. Counts from the next battle. Off: always the first version.' },
  { id: 'skirmish', stage: 'trial', name: 'Skirmish', note: 'A battle without a story: choose your banner, the enemy, the map and how good he is. Everybody starts from nothing. Off: only the mission.' },
  { id: 'chapters', stage: 'live', name: 'Every chapter happens', note: 'Nothing of the mission is skipped any more: Quill Point is always fought, Harrow falls back once and returns stronger, and the next step is named in time. Counts from the next battle. Off: the mission as it was.' },
];
const meta = name => globalThis.document?.querySelector?.(`meta[name=${name}]`)?.content || '';
export const channel = () => (meta('channel') === 'production' ? 'production' : 'development');
const KEY = 'threebanners.switches', EVERY = 30000, heard = new Set();
let far = {}, own = {}, last = null;
try { own = clean(JSON.parse(localStorage.getItem(KEY))); } catch { /* no storage, or nothing saved */ }

function clean(map) { const out = {}; for (const f of FEATURES) if (typeof map?.[f.id] === 'boolean') out[f.id] = map[f.id]; return out; }
/** Pure, so that the tests can ask it anything. */
export function decide(id, where, remote = {}, mine = {}) {
  const f = FEATURES.find(q => q.id === id); if (!f) return false;
  if (where !== 'production' && id in mine) return mine[id];
  return id in remote ? remote[id] : where !== 'production' || f.stage === 'live';
}
export const on = id => decide(id, channel(), far, own);
export const list = () => FEATURES.map(f => ({ ...f, on: on(f.id), mine: f.id in own }));
export function onSwitch(fn) { heard.add(fn); return () => heard.delete(fn); }
/** The player's own choice, development only. null goes back to what everybody gets. */
export function setSwitch(id, value) {
  if (value === null) delete own[id]; else own = clean({ ...own, [id]: value });
  try { localStorage.setItem(KEY, JSON.stringify(own)); } catch { /* kept until the page closes */ }
  tell();
}
function tell() {
  const now = Object.fromEntries(FEATURES.map(f => [f.id, on(f.id)])), was = last; last = now; if (!was) return;
  for (const f of FEATURES) if (was[f.id] !== now[f.id]) for (const fn of heard) { try { fn(f, now[f.id]); } catch (e) { console.error(e); } }
}
async function look() {
  try { const r = await fetch('switches.json?' + Date.now(), { cache: 'no-store' }); if (r.ok) { far = clean(await r.json()); tell(); } } catch { /* offline: keep what we know */ }
}
/** Call once. Resolves after the first look, or after a second without an answer. */
export function watchSwitches() {
  tell(); if (!meta('version') || meta('version') === 'dev') return Promise.resolve();       // on the workbench there is no such file
  setInterval(() => { if (!document.hidden) look(); }, EVERY);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
  return Promise.race([look(), new Promise(r => setTimeout(r, 1000))]);
}
