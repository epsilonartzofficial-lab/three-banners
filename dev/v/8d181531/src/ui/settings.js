// Everything the player can set: the first values, what the settings screen shows, and what a picture preset stands for.
// Saved under `threebanners.settings`. main.js hands changes to whoever they concern; nobody else reads localStorage.
import { isApplePhone, isSmall, say } from './device.js';

// Low draws at most 1.25 dots per CSS pixel: sharp on an ordinary screen, half the work on a phone. No preset is softer than the one below it.
const LOW_RES = Math.round(Math.min(1, 1.25 / Math.min(globalThis.devicePixelRatio || 1, 2)) * 20) / 20;
export const PRESETS = {
  low: { res: LOW_RES, shadows: 'off', ground: 'low', effects: 'low' },
  medium: { res: Math.max(0.85, LOW_RES), shadows: 'low', ground: 'high', effects: 'medium' },
  high: { res: 1, shadows: 'high', ground: 'high', effects: 'high' },
};
export const DEFAULTS = {
  // graphics. mine: the player's own mix of the four preset parts, so "Custom" can be chosen again
  preset: 'high', ...PRESETS.high, mine: null, smooth: true, bright: 1, fps: 0, adapt: true, showFps: false,
  // sound, all 0..1
  volume: 0.8, music: 0.5, sfx: 1, radio: 1, uiSound: 0.8, ambience: 0.8, night: false, silentMode: false,
  // controls
  guide: 'auto', edgePan: true, panSpeed: 1, zoomSpeed: 1, zoomToPointer: true, keys: {},
  dragSpeed: 1, turn: true, hold: 360, buzz: true, lefty: false,
  // game and interface
  uiScale: 1, bars: 'hurt', motion: 'auto', shake: true, hints: true, radioTime: 1, pace: 1, awayPause: true,
};
const pct = v => `${Math.round(v * 100)}%`;
const head = name => ({ type: 'head', name });
const slide = (key, name, note, min, max, step, more) => ({ key, name, note, type: 'slider', min, max, step, show: pct, ...more });
const flip = (key, name, note, more) => ({ key, name, note, type: 'switch', ...more });
const pick = (key, name, note, options, more) => ({ key, name, note, type: 'choice', options, ...more });
/** How large the interface may get in this window. Beyond it the full panels would have to make way for the compact ones, and larger would mean less. */
export const uiRoom = () => (innerWidth >= 1180 ? Math.min(1.25, Math.floor(innerWidth / 1180 * 20 + 0.001) / 20) : 1.25);
const canBuzz = () => typeof navigator.vibrate === 'function' && !isApplePhone();

/**
 * for: 'touch' or 'computer' shows the row only there. when(): is it possible here at all. later: takes effect with the next battle.
 * part: belongs to the row "Quality". room(): the end of a slider here, when that is less than max. note: words, or a function when they depend on the hands. A row of type head is a title.
 */
export const GROUPS = [
  { id: 'graphics', name: 'Graphics', rows: [
    head('Picture'),
    pick('preset', 'Quality', 'Sets the four rows below in one go.', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]),
    slide('res', 'Sharpness', 'How many dots are drawn. The strongest cure for a slow battle.', 0.5, 1, 0.05, { part: true }),
    pick('shadows', 'Shadows', () => say('Off is the lightest on the battery.', 'Off is the fastest.'), [['off', 'Off'], ['low', 'Soft'], ['high', 'Sharp']], { part: true }),
    pick('ground', 'Ground detail', 'Loose rock, worn edges and fine salt.', [['low', 'Plain'], ['high', 'Rich']], { part: true }),
    pick('effects', 'Effects', 'Smoke, sparks, scorch marks and the light of explosions.', [['low', 'Few'], ['medium', 'Some'], ['high', 'All']], { part: true }),
    flip('smooth', 'Smooth edges', 'Softens jagged outlines.', { later: true }),
    head('Screen'),
    { key: 'full', type: 'full', name: 'Full screen', note: () => say('The whole screen for the battle.', 'The whole screen for the battle. Hold Esc to leave it.') },
    slide('bright', 'Brightness', 'Of the battlefield. Turn it up in sunlight.', 0.7, 1.4, 0.05),
    head('Speed'),
    pick('fps', 'Frame limit', () => say('Fewer frames keep the phone cool and save its battery.', 'Fewer frames keep a laptop cool and quiet.'), [[30, '30'], [60, '60'], [0, 'None']]),
    flip('adapt', 'Steady frame rate', 'Gives up a little sharpness by itself when the battle gets heavy.'),
    flip('showFps', 'Show frame rate', 'A small number near the clock.'),
  ] },
  { id: 'audio', name: 'Audio', rows: [
    head('Volume'),
    slide('volume', 'Everything', 'The main volume.', 0, 1, 0.05), slide('music', 'Music', 'Follows the battle.', 0, 1, 0.05),
    slide('sfx', 'Battle', 'Guns, engines, explosions and building.', 0, 1, 0.05), slide('radio', 'Radio', 'Voices on the radio.', 0, 1, 0.05),
    slide('ambience', 'Surroundings', 'Wind over the salt, and the hum of the base.', 0, 1, 0.05), slide('uiSound', 'Buttons and alerts', 'Clicks, orders and warnings.', 0, 1, 0.05),
    head('Listening'),
    flip('night', 'Night sound', 'Loud things softer, quiet things clearer. Good late in the evening, and on small speakers.'),
    flip('silentMode', 'Play in silent mode', 'Sound stays on when the phone is set to silent.', { when: () => isApplePhone() && 'audioSession' in navigator }),
  ] },
  { id: 'controls', name: 'Controls', rows: [
    pick('guide', 'Playing with', 'Decides which instructions you see. Automatic follows what you use.', [['auto', 'Automatic'], ['phone', 'Touch'], ['computer', 'Mouse']]),
    head('View'),
    slide('dragSpeed', 'Drag speed', 'How far the view moves with your finger.', 0.5, 2, 0.1, { for: 'touch' }),
    slide('panSpeed', 'Scroll speed', 'Arrow keys and the sides of the screen.', 0.5, 2, 0.1, { for: 'computer' }),
    flip('edgePan', 'Edge scroll', 'Push the pointer against the side of the screen to move the view.', { for: 'computer' }),
    slide('zoomSpeed', 'Zoom speed', () => say('How fast two fingers zoom.', 'How far one turn of the wheel goes.'), 0.5, 2, 0.1),
    flip('zoomToPointer', 'Zoom to the pointer', 'Off zooms on the middle of the screen.', { for: 'computer' }),
    flip('turn', 'Turn with two fingers', 'Twist them to look from another side. Off keeps north up.', { for: 'touch' }),
    head('Hand'),
    pick('hold', 'Hold to box select', 'How long a finger rests before it draws a box.', [[240, 'Short'], [360, 'Normal'], [540, 'Long']], { for: 'touch' }),
    flip('lefty', 'Left-handed', 'Puts the buttons under your left thumb.', { for: 'touch', when: isSmall }),
    flip('buzz', 'Vibration', 'A short tick when a box starts and an order lands.', { for: 'touch', when: canBuzz }),
    head('Keys'),
    { key: 'keys', type: 'keys', name: 'Orders', note: 'Choose an order, then press its new letter.', for: 'computer' },
  ] },
  { id: 'game', name: 'Game', rows: [
    head('Interface'),
    slide('uiScale', 'Interface size', 'Panels, buttons and text in the battle.', 0.8, 1.25, 0.05, { room: uiRoom }),
    pick('bars', 'Health bars', 'Which units show one.', [['selected', 'Selected'], ['hurt', 'Damaged'], ['always', 'All']]),
    pick('radioTime', 'Radio messages', 'How long one stays before the next.', [[0.75, 'Short'], [1, 'Normal'], [1.6, 'Long']]),
    flip('hints', 'Hints', 'Short explanations the first time something new happens.'),
    head('Clock'),
    pick('pace', 'Battle speed', 'How fast the clock runs when a battle begins.', [[0.5, 'Slow'], [1, 'Normal'], [2, 'Fast']], { later: true }),
    flip('awayPause', 'Pause when I leave', () => `Opens the menu when you switch to another ${say('app', 'tab')}, so nothing moves until you are ready.`),
    head('Movement'),
    pick('motion', 'Motion', () => `Waving banners, moving pictures, typing on the radio. System follows your ${say('phone', 'computer')}.`, [['auto', 'System'], ['full', 'Full'], ['still', 'Still']]),
    flip('shake', 'Camera shake', 'Heavy shells and falling things rattle the view.'),
  ] },
];

/** The rows that make sense here and now, without titles that have nothing under them. */
export function rowsHere(group, touch) {
  const fits = group.rows.filter(r => r.type === 'head' || ((!r.for || (r.for === 'touch') === touch) && (!r.when || r.when())));
  return fits.filter((r, i) => r.type !== 'head' || (fits[i + 1] && fits[i + 1].type !== 'head'));
}

let first = DEFAULTS;                // what "reset" goes back to: a weak machine starts lower
/** Saved settings from any older version, made whole. */
export function readSettings(saved = {}, weak = false) {
  if (weak) first = { ...DEFAULTS, preset: 'low', ...PRESETS.low, smooth: false };
  const s = { ...DEFAULTS }, old = !(saved?.preset === 'custom' || PRESETS[saved?.preset]);
  for (const k in DEFAULTS) if (fits(k, saved?.[k])) s[k] = saved[k];
  if (old) { s.preset = (saved?.quality || first.preset) === 'low' ? 'low' : 'high'; if (s.preset === 'low' && !fits('smooth', saved?.smooth)) s.smooth = false; }        // low never had smooth edges
  Object.assign(s, PRESETS[s.preset]); return s;                                    // a preset means what it means today, on this screen
}
const ROWS = Object.fromEntries(GROUPS.flatMap(g => g.rows).filter(r => r.key).map(r => [r.key, r]));
/** Could the screen have made this value? Anything else in the store is damage, and the first value stands. */
function fits(key, v) {
  const r = ROWS[key];
  if (key === 'preset') return v === 'custom' || !!PRESETS[v];
  if (key === 'mine') return v === null || (!!v && PARTS.every(k => fits(k, v[k])));
  if (r?.type === 'slider') return Number.isFinite(v) && v >= r.min && v <= r.max;
  if (r?.type === 'choice') return r.options.some(o => o[0] === v);
  return r?.type === 'keys' ? !!v && typeof v === 'object' : typeof v === 'boolean';
}
const PARTS = Object.keys(PRESETS.high), partsOf = s => Object.fromEntries(PARTS.map(k => [k, s[k]]));
/** One change. Choosing a preset sets its parts; touching a part makes the preset "custom" unless it matches one. */
export function change(s, key, value) {
  s[key] = value;
  if (key === 'preset') Object.assign(s, PRESETS[value] || s.mine);
  else if (PARTS.includes(key)) {
    s.preset = Object.keys(PRESETS).find(p => PARTS.every(k => PRESETS[p][k] === s[k])) || 'custom';
    if (s.preset === 'custom') s.mine = partsOf(s);
  }
  return s;
}
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const keysOf = rows => rows.filter(r => r.key && r.key !== 'full').map(r => r.key);
export const isFirst = (s, rows) => keysOf(rows).every(k => same(s[k], first[k]));
/** Puts these rows back to the first values. Returns what they were, for "Undo" (Object.assign). */
export function reset(s, rows) {
  const was = {}; for (const k of keysOf(rows)) { was[k] = s[k]; s[k] = first[k]; }
  return was;
}
/** What the picture needs to know: World and BattleView take this and nothing else. */
export const graphicsOf = s => ({ res: s.res, shadows: s.shadows, ground: s.ground, effects: s.effects, smooth: s.smooth, bright: s.bright, fps: s.fps, adapt: s.adapt });
