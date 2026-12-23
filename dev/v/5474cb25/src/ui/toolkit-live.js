// What the assistant sends while the game is being played: live.json beside the page. What may stand in it: data/wire.js.
//
// The page looks for it every ten seconds while it is in view, and at once when it comes back into view. The website keeps
// what it was asked for in a cache for ten minutes. Like switches.json, each look asks for another address (the time behind a
// question mark), so it gets past that. It is a few hundred bytes, it is fetched beside the game and not by it, and a hidden
// page does not ask, so nobody feels it. On the workbench there is no such file, unless the page is opened with ?live.
import { on } from '../features.js';
import { parse, inWords } from '../data/knobs.js';
import { readWire, DEEDS } from '../data/wire.js';

const EVERY = 10000, PATIENCE = 8000, STALE = 10 * 60000, KEY = 'threebanners.live', BIG = 200000;
const meta = name => document.querySelector(`meta[name=${name}]`)?.content || '';
/** What the file said the last time, and the number of the last thing that was done. Kept, so that nothing is done twice. */
let seen = { set: {}, n: 0 }, desk = null, busy = false; const news = [];
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && typeof s.set === 'object' && Number.isSafeInteger(s.n)) seen = { set: s.set || {}, n: s.n }; } catch { /* no storage, or the first time */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* until the page closes */ } };

export const live = {
  every: EVERY, patience: PATIENCE,
  watch(to) {
    if (desk) return; desk = to; const home = meta('version') && meta('version') !== 'dev', asked = new URLSearchParams(location.search).has('live'); if (!home && !asked) return;
    setInterval(live.look, EVERY); document.addEventListener('visibilitychange', live.look); live.look();
  },
  async look() {
    if (busy || document.hidden || !on('toolkit')) return; busy = true;
    try { const r = await fetch('live.json?' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout?.(live.patience) }); if (r.ok) { const text = await r.text(); if (text.length < BIG) live.take(JSON.parse(text)); } } catch { /* offline, half a file, or no answer in time: the next look will do */ } finally { busy = false; }
  },
  /** Takes in what is new. Only the difference to the last look counts, so what he has moved himself since then stays his. */
  take(file, now = Date.now()) {
    if (!file || typeof file !== 'object' || Array.isArray(file)) return;            // not a file of ours
    const { set, deeds } = readWire(file);
    for (const address of new Set([...set.keys(), ...Object.keys(seen.set)])) {
      const k = parse(address), v = set.get(address), old = seen.set[address]; if (!k || v === old) continue;
      const from = desk.value(k); if (v !== undefined) desk.set(k, v); else if (from === old) desk.putBack(k);
      const to = desk.value(k); if (to !== from) news.push({ title: 'Changed', text: inWords(k, from, to) });
    }
    seen.set = Object.fromEntries(set);
    for (const d of deeds) {
      if (d.n <= seen.n) continue;
      if (now - d.n > STALE) { seen.n = d.n; continue; }              // meant for a battle that is long over
      if (!playing()) break;                                          // it waits for him, but not longer than that
      seen.n = d.n; keep(); const word = act(d); if (word) news.push(word);
    }
    keep(); tell();
  },
};
/** A battle he can see: no menu, no film, not over. */
const playing = () => { const g = desk.game; return !!g && !g.ended && !g.rig?.playing && !g.front?.open; };

function act(d) {
  const { game } = desk, { sim } = game, side = f => sim.players.findIndex(p => p.faction === f), to = side(d.side), them = d.def ? sim.unitsOf(to).filter(u => u.def.id === d.def) : to >= 0 ? sim.unitsOf(to) : [], ids = them.map(u => u.id);
  const near = { marshal: () => sim.unitsOf(game.me).find(u => u.def.tags.includes('command')), hierarch: () => sim.mission?.boss, view: () => game.rig }[d.near], at = near ? near() : d; let done = false;
  switch (d.do) {
    case 'give': done = desk.give(to, d.alloy, d.power); break;
    case 'put': done = !!at && desk.put(d.def, to, d.count, at.x, at.z); break;
    case 'remove': done = ids.length > 0 && desk.remove(ids); break;
    case 'repair': done = ids.length > 0 && desk.mend(ids); break;
    case 'relation': done = desk.relate(side(d.a), side(d.b), d.value); break;
    case 'cheat': done = desk.cheat(d.id, d.on); break;
    case 'speed': game.setSpeed(d.value); done = true; break;
    case 'look': done = !!at; if (at) game.input?.lookAt(at.x, at.z, { ms: 700 }); break;
    case 'say': return { title: 'Claude', text: d.text, long: true };
  }
  return { title: done ? 'Sent to you' : 'Could not be done', text: DEEDS[d.do].told(d) };
}
/** One quiet note for all that came, as soon as nothing is in the way. */
export function tell() {
  if (!news.length || !desk?.game || !playing()) return;
  const { hud } = desk.game, said = news.splice(0), words = said.filter(w => w.long), rest = said.filter(w => !w.long);
  if (rest.length) hud.notices.toast(rest.every(w => w.title === rest[0].title) ? rest[0].title : 'From outside', rest.slice(0, 2).map(w => w.text).join(', ') + (rest.length > 2 ? `, and ${rest.length - 2} more` : ''), 'new', hud.time, 7);
  for (const w of words) hud.notices.toast(w.title, w.text, 'new', hud.time, Math.min(20, 7 + w.text.length / 14));
}
