// The three banners, and the fourth nobody will name.
export const FACTIONS = {
  solmark: {
    id: 'solmark', name: 'Solmark Republic', short: 'Solmark', people: 'Solmarkers',
    color: '#f2a31b', dark: '#5a3608', pale: '#ffe2a6', hull: '#4b4a44', hull2: '#6d695e',
    motto: 'We plant, we hold.',
    doctrine: 'Mass and daylight. Cheap columns, strong power grids, engineers everywhere.',
    history: 'Farm towns that armed themselves when the Accord failed to. Their officers are elected, their tanks are built in seed sheds, and nobody there has ever forgotten a harvest that burned.',
    leader: { id: 'lunn', name: 'Teodra Lunn', role: 'Solmark field adjutant' },
    strengths: ['Units cost 8% less', 'Power plants give 20% more'], weakness: 'Armour is 5% thinner',
    mods: { cost: 0.92, power: 1.2, hp: 0.95, speed: 1, range: 1, damage: 1, shield: 1, radar: 1 },
  },
  varn: {
    id: 'varn', name: 'Varn Hegemony', short: 'Varn', people: 'the Varn',
    color: '#d8402f', dark: '#4d120c', pale: '#ffb9a8', hull: '#3a3634', hull2: '#595250',
    motto: 'The mountain does not move.',
    doctrine: 'Weight. Thick plate, long guns, and no plan that needs a retreat.',
    history: 'Miners who dug fortresses and then ran out of ore. The Hegemony has marched downhill every year since, because the mountain is safe and the mountain is empty.',
    leader: { id: 'osk', name: 'Osk Harrow', role: 'Warden of the Varn Third Column' },
    strengths: ['Armour is 18% thicker', 'Guns hit 6% harder'], weakness: 'Units are 12% slower and cost 8% more',
    mods: { cost: 1.08, power: 1, hp: 1.18, speed: 0.88, range: 1, damage: 1.06, shield: 1, radar: 1 },
  },
  tidewright: {
    id: 'tidewright', name: 'Tidewright League', short: 'Tidewright', people: 'the Tidewrights',
    color: '#2f8fe0', dark: '#0c2f52', pale: '#b5dcff', hull: '#46525a', hull2: '#6b7a83',
    motto: 'Every shore is a road.',
    doctrine: 'See first, shoot first, leave first. Fast hulls, long radar, strong shields.',
    history: 'Shipbuilders and signal keepers. When the seas drew back they put wheels under their ships and went on trading. They sell to both sides and listen to everyone.',
    leader: { id: 'suri', name: 'Suri Vane', role: 'Harbourmaster at Quill Point' },
    strengths: ['Units are 15% faster', 'Range +8%, radar +25%, shields +20%'], weakness: 'Armour is 10% thinner',
    mods: { cost: 1, power: 1, hp: 0.9, speed: 1.15, range: 1.08, damage: 1, shield: 1.2, radar: 1.25 },
  },
  forsworn: {
    id: 'forsworn', name: 'The Forsworn', short: 'Forsworn', people: 'the Forsworn', hidden: true,
    color: '#b45cff', dark: '#1d0b2b', pale: '#ecd2ff', hull: '#d9d2c4', hull2: '#2a2230',
    motto: 'We asked, and were answered.',
    doctrine: 'They field no tanks. They field soldiers, remade until a soldier is enough.',
    history: 'The fourth seat of the Accord. Thirty-one years ago they were caught trading their own people to the Byonders for the secret of remaking. The three banners burned their name off the hall and drove them into the dark. They did not stop. They grew.',
    leader: { id: 'corvin', name: 'Corvin Ash', role: 'First Voice of the Forsworn' },
    strengths: ['Experimental soldiers', 'Outnumber the three banners together'], weakness: 'Nobody has found one yet',
    mods: { cost: 1, power: 1, hp: 1, speed: 1, range: 1, damage: 1, shield: 1, radar: 1 },
  },
};
export const FACTION_ORDER = ['solmark', 'varn', 'tidewright', 'forsworn'];

// Relations run from -100 to +100. Lower band edge is inclusive.
export const RELATION_BANDS = [
  { min: 60, id: 'allied', label: 'Allied', color: '#7fd6a2', effect: 'Sends all it has when it matters' },
  { min: 20, id: 'friendly', label: 'Friendly', color: '#a9d98c', effect: 'Shares radar' },
  { min: -19, id: 'wary', label: 'Wary', color: '#d9cf9a', effect: 'Keeps to itself' },
  { min: -49, id: 'hostile', label: 'Hostile', color: '#e59a55', effect: 'Fires if you trespass' },
  { min: -100, id: 'war', label: 'At war', color: '#e2553d', effect: 'Attacks on sight' },
];
export const bandOf = v => RELATION_BANDS.find(b => v >= b.min) || RELATION_BANDS[RELATION_BANDS.length - 1];
export const relKey = (a, b) => (FACTION_ORDER.indexOf(a) < FACTION_ORDER.indexOf(b) ? `${a}|${b}` : `${b}|${a}`);
export const START_RELATIONS = {
  'solmark|varn': -64, 'solmark|tidewright': -8, 'varn|tidewright': -34,
  'solmark|forsworn': -100, 'varn|forsworn': -100, 'tidewright|forsworn': -100,
};
export const RELATION_HISTORY = {
  'solmark|varn': 'Eleven years of raids over the seam country.',
  'solmark|tidewright': 'Two years of radar, not paid for. Nobody has fired yet.',
  'varn|tidewright': 'The League sold Solmark the radar that found the Second Column.',
};
