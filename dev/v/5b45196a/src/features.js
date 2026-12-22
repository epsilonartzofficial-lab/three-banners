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
  { id: 'planEdit', stage: 'trial', name: 'Edit the plan', note: 'A builder shows what it still has to build as a row of pictures. Any one of them can be taken out, or moved to another place, and the rest goes on. Off: only Stop changes a plan, and it clears all of it.' },
  { id: 'waypoints', stage: 'trial', name: 'Move waypoints', note: 'Any point on a route, and the rally flag of a factory, can be dragged to another place. Everybody still on the way goes there, who has arrived stays. With nothing selected, Shift shows every route.' },
  { id: 'answers', stage: 'trial', name: 'Unit answers', note: 'Every kind of unit and building answers with a sound of its own when you choose it or give it an order.' },
  { id: 'cheats', stage: 'trial', name: 'Cheats', note: 'A menu of cheats, with the key left of 1 or from the pause menu, and a section in the settings. Off: a running battle loses them at once.' },
  { id: 'mouseTurn', stage: 'trial', name: 'Turn with the mouse', note: 'Hold Alt and drag with the wheel pressed: the view turns all the way round. Without Alt the same drag moves it. Off: only the keys , and . turn it.' },
  { id: 'allPlans', stage: 'trial', name: 'See every plan', note: 'With a building in hand, or with Shift held, the ground shows what all your builders still have to build. Off: only the plan of whoever is selected.' },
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
