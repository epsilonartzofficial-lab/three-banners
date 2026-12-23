// Who is who on the screen: the colour, the name and the places of a battle. The field, the small map and the panels all ask here,
// so nobody has two colours. No page and no three.js in here, so it runs in Node.
//
// In the mission four peoples fly four banners, and all of this gives back what the banners say. In a skirmish two players may fly
// the same one: the first keeps its colour and its name, the next ones get another shade and a number.
import { FACTIONS } from '../data/factions.js';

/** For the second, third and fourth of one banner. Told apart from each other, from the other banners and from the grey of nobody. */
const SHADES = { solmark: ['#f0f07a', '#a8763a', '#86a03a'], varn: ['#ffb4a2', '#e0489e', '#a34a5a'], tidewright: ['#36d3ea', '#5a6be0', '#b9b4ff'] };
/** Places that belong to somebody in the story. Where he does not live there, the name would only mislead. */
const HOMES = new Set(['playerBase', 'varnBase', 'relay']);
const PANEL = '#0f1b19', DARK = '#1b1206';

export const isSkirmish = sim => !!sim?.setup?.skirmish;

/** How many before him fly the same banner. */
const nth = (factions, i) => { let n = 0; for (let k = 0; k < i; k++) if (factions[k] === factions[i]) n++; return n; };
/** Colour and name for a page that has only a list of banners and no battle yet. */
export const shadeOf = (factions, i) => { const f = factions[i], n = nth(factions, i); return (n && SHADES[f]?.[n - 1]) || FACTIONS[f]?.color; };
/** The shade alone: '' where the banner's own colour does. */
export const dyeOf = (factions, i) => (nth(factions, i) && SHADES[factions[i]] ? shadeOf(factions, i) : '');
export const calledOf = (factions, i) => { const n = nth(factions, i); return FACTIONS[factions[i]].short + (n ? ` ${n + 1}` : ''); };

const banners = sim => sim.players.map(p => p.faction);
/** The colour of a player, as '#rrggbb'. */
export const colorOf = (sim, owner) => shadeOf(banners(sim), owner);
/** What a player is called in a sentence: Varn, or Varn 2 when another Varn stands before him in the list. */
export const calledIn = (sim, owner) => calledOf(banners(sim), owner);

const part = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
export const mix = (a, b, t) => '#' + [0, 1, 2].map(i => Math.round(part(a, i) + (part(b, i) - part(a, i)) * t).toString(16).padStart(2, '0')).join('');
const light = hex => [0.2126, 0.7152, 0.0722].reduce((sum, w, i) => { const v = part(hex, i) / 255; return sum + w * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
export const contrast = (a, b) => { const [p, q] = [light(a), light(b)].sort((x, y) => y - x); return (p + 0.05) / (q + 0.05); };
/** What the panels wear for this player, as CSS properties, or null where it is the usual gold of the styles.
 *  me: his colour. ink: the same for letters on dark ground. on: letters on his colour. deep: behind something that is lit. lit: the same under the mouse. glow: over a panel or the field. */
export function dressOf(sim, me) {
  const color = colorOf(sim, me), { color: own, pale } = FACTIONS[sim.players[me].faction]; if (color === FACTIONS.solmark.color) return null;
  return { '--me': color, '--me-ink': color === own ? pale : mix(color, '#ffffff', 0.35), '--me-on': contrast(color, '#ffffff') > contrast(color, DARK) ? '#ffffff' : DARK, '--me-deep': mix(PANEL, color, 0.3), '--me-lit': mix(PANEL, color, 0.42), '--me-glow': color + '26' };
}
/** The paint for a picture of this unit, or '' where the banner's own does: its maker's, or that of the first who flies it. */
export function paintOf(sim, u) { const { faction } = sim.players[u.owner], c = colorOf(sim, u.owner); return u.def.faction === faction && c !== FACTIONS[faction].color ? c : ''; }

/** Beaten in a skirmish. Not the flag of the player: that one falls with the last Frame, also where the battle goes on without it. */
export const isOut = (sim, i) => isSkirmish(sim) && !!sim.mission?.out?.[i];

/** The named places that mean something in this battle: { x, z, r, name }. */
export const placesOf = sim => Object.entries(sim.map.zones || {}).filter(([key, z]) => z.name && !(isSkirmish(sim) && HOMES.has(key))).map(([, z]) => z);
/** The named place a point lies in, or ''. */
export const placeName = (sim, x, z) => placesOf(sim).find(p => Math.hypot(p.x - x, p.z - z) < p.r * 1.15)?.name || '';
/** Where a player begins: what the view looks at before anybody has moved it. */
export const homeOf = (sim, me = 0) => (isSkirmish(sim) && sim.setup.players[me]?.start) || sim.map.zones.playerBase;
