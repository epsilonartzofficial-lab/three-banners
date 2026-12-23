// What the player had in front of him, beside the battle itself: camera, selection, number groups, speed, the radio, and the
// burnt ground. The fog needs no word here, it belongs to the simulation. Smoke, fire and falling plates are gone for good.
import { SPEAKERS } from '../data/story.js';

const RADIO = 24;                                        // lines of the log
const num = v => (Number.isFinite(v) ? v : 0), ids = list => (Array.isArray(list) ? list.filter(Number.isInteger) : []);

export function viewOf(g) {
  const { rig, ui, hud } = g, { comms } = hud;
  return {
    eye: rig.playing ? null : { ...rig.goal }, speed: g.speed, ranges: !!ui.showRanges,
    selection: [...ui.selection], groups: ui.groups.map(list => [...list]),
    radio: { now: comms.current && plain(comms.current), next: comms.queue.map(plain), log: comms.history.slice(0, comms.current ? -1 : undefined).map(({ who, text }) => ({ speaker: who.id, text })) },
    hints: { known: [...hud.hinted], chosen: !!hud.everSelected }, scars: scarsOf(g.battle.fx),
  };
}
const plain = m => ({ speaker: m.speaker, text: m.text });

/** Puts it all back. Whoever has died meanwhile, or never was, is not asked for. A part that does not fit is left out. */
export function showView(g, v = {}) {
  const { rig, ui, hud, sim } = g, attempt = f => { try { f(); } catch (e) { console.warn('A part of the view was not kept:', e); } };
  attempt(() => {
    if (v.eye) { rig.goal.yaw = num(v.eye.yaw); rig.jumpTo(num(v.eye.x), num(v.eye.z), num(v.eye.dist), 0); return; }
    // it was put away in the middle of a film: to where he comes down, to him, or home
    const { boss, phase, arrival } = sim.mission || {}, m = boss && !boss.dead ? boss : (phase === 'arrival' && arrival?.drop) || sim.unitsOf(g.me).find(u => u.def.tags.includes('command'));
    if (m) rig.jumpTo(m.x, m.z + 8, 120, 0);
  });
  attempt(() => { g.setSpeed(num(v.speed) || 1); ui.showRanges = !!v.ranges; ui.groups.forEach((list, i) => list.splice(0, list.length, ...ids(v.groups?.[i]).filter(id => sim.unit(id)))); g.select(ids(v.selection)); });
  attempt(() => {
    const { comms } = hud, line = m => m && typeof m.text === 'string' && { speaker: String(m.speaker), text: m.text };
    comms.history = (v.radio?.log || []).map(line).filter(Boolean).slice(-RADIO).map(({ speaker, text }) => ({ who: SPEAKERS[speaker] || SPEAKERS.unknown, text }));
    for (const m of [v.radio?.now, ...(v.radio?.next || [])].map(line)) if (m) comms.push(m);
    comms.showCount();
  });
  attempt(() => { for (const h of v.hints?.known || []) hud.hinted.add(String(h)); hud.everSelected = !!v.hints?.chosen; });
  attempt(() => burn(g.battle.fx, v.scars));
}

/** Every burnt patch, the oldest first, with its age instead of the hour of its birth: the clock of the effects starts anew. */
function scarsOf(fx) {
  const { scars: L, time } = fx, list = [];
  for (let n = 0; n < L.n; n++) { const i = (L.n < L.limit ? n : (L.head + n) % L.limit) * 4, take = a => Array.from(a.subarray(i, i + 4)), t = take(L.at.aT); t[0] -= time; if (-t[0] < t[1]) list.push([...take(L.at.aP), ...t, ...take(L.at.aC)]); }
  return Float32Array.from(list.flat());
}
function burn(fx, scars) {
  if (!(scars instanceof Float32Array)) return;
  const { scars: L, time } = fx;
  for (let k = Math.max(0, scars.length / 12 - L.limit); k + 1 <= scars.length / 12; k++) { const from = scars.subarray(k * 12, k * 12 + 12), i = L.ring() * 4; if (!from.every(Number.isFinite)) continue; L.at.aP.set(from.subarray(0, 4), i); L.at.aT.set(from.subarray(4, 8), i); L.at.aT[i] += time; L.at.aC.set(from.subarray(8, 12), i); }
}
