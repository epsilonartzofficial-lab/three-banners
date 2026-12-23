// The characters of the computer in a skirmish. All of them play by the same rules with the same head (src/sim/rival.js); what differs is
// what they like, in the numbers below. setup.players[i].mind names one, or the battle draws one.
//
//   name, detail   for the page
//   open           what he raises first, in this order. Trades, not names, see rival-book.js: a banner without one skips it
//   first          when he attacks for the first time, times the level's own number
//   nerve          how much stronger he wants to be before a big attack, times the level's own number. stay: below these odds he turns back
//   least          alloy a big attack has to be worth, and how much that grows a minute
//   raids, party   how many small groups are out at once, and the alloy each is worth
//   flow           goes with whatever is ready, all the time
//   hands          builders: this many times the usual number.       reach: how far beyond the middle he takes seams, 1 is the middle
//   works          factories: 1 uses up what comes in, more is faster and hungrier
//   army           share of the income that goes into soldiers in the beginning, and once he has grown up (from minute `grown`)
//   deep, tier2    minutes: better drills, better factories.          heavy: share of his factories that get better
//   guns           share of all alloy he earns that goes into guns in the ground.   domes, long: the same for shields and long guns
//   air            share of his factories that build aircraft
//   giant          alloy a second from which he thinks of a giant, 0 never
//   reads          0..1 how much he lets what he has seen decide what he builds
//   taste          how much he likes a trade, 1 is usual
const usual = { line: 1, runner: 0.6, lobber: 0.95, flak: 1, cover: 1, hunter: 1, bomber: 0.8, gunship: 0.9, giant: 1 };

export const MINDS = {
  general: {
    id: 'general', name: 'General', detail: 'A bit of everything. Looks at what you build and answers it.',
    open: ['drill', 'drill', 'power', 'works', 'power', 'drill', 'drill', 'power'], first: 1.35, nerve: 1, stay: 0.62, least: [520, 80], raids: 1, party: 190, flow: false,
    hands: 1.2, reach: 1.05, works: 1, army: [0.7, 0.95], grown: 9, deep: 4, tier2: 6.8, heavy: 0.75, guns: 0.06, domes: 0.03, long: 0.02, air: 0.22, giant: 75, reads: 1, taste: usual,
  },
  raider: {
    id: 'raider', name: 'Raider', detail: 'Early and everywhere. His fast machines go for your drills.',
    open: ['drill', 'drill', 'power', 'works', 'drill', 'power', 'drill'], first: 0.75, nerve: 1.15, stay: 0.85, least: [800, 100], raids: 4, party: 250, flow: false,
    hands: 1.2, reach: 1.2, works: 1.1, army: [0.75, 1], grown: 6, deep: 4.4, tier2: 8, heavy: 0.6, guns: 0.02, domes: 0, long: 0, air: 0.2, giant: 110, reads: 0.5,
    taste: { ...usual, runner: 1.8, line: 1, lobber: 0.7, bomber: 1.3 },
  },
  bastion: {
    id: 'bastion', name: 'Bastion', detail: 'Guns and domes first, long guns next, then one heavy march.',
    open: ['drill', 'drill', 'power', 'works', 'power', 'drill', 'drill', 'gun', 'power'], first: 2, nerve: 1.2, stay: 0.5, least: [1300, 110], raids: 0, party: 200, flow: false,
    hands: 1.1, reach: 0.95, works: 0.85, army: [0.6, 0.9], grown: 13, deep: 5.5, tier2: 7, heavy: 0.8, guns: 0.12, domes: 0.06, long: 0.09, air: 0.1, giant: 70, reads: 0.6,
    taste: { ...usual, runner: 0.15, line: 1.1, lobber: 1.45, cover: 1.6, bomber: 0.4, gunship: 0.5 },
  },
  wing: {
    id: 'wing', name: 'Wing', detail: 'Aircraft first, and many of them. Have flak ready.',
    open: ['drill', 'drill', 'power', 'works', 'power', 'drill', 'drill', 'airworks', 'power'], first: 1.3, nerve: 1.1, stay: 0.7, least: [600, 80], raids: 1, party: 150, flow: false,
    hands: 1.15, reach: 1, works: 1, army: [0.75, 1], grown: 8, deep: 4.6, tier2: 7.2, heavy: 0.6, guns: 0.06, domes: 0.02, long: 0, air: 0.44, giant: 110, reads: 0.7,
    taste: { ...usual, hunter: 1.1, bomber: 2.6, gunship: 1 },
  },
  broker: {
    id: 'broker', name: 'Broker', detail: 'Lives for alloy. Quiet for a long time, then very big.',
    open: ['drill', 'drill', 'power', 'works', 'drill', 'drill', 'power', 'power'], first: 2.1, nerve: 1.1, stay: 0.6, least: [1100, 120], raids: 0, party: 200, flow: false,
    hands: 1.2, reach: 1.2, works: 0.85, army: [0.45, 0.95], grown: 11, deep: 4.3, tier2: 7, heavy: 1, guns: 0.09, domes: 0.04, long: 0.02, air: 0.25, giant: 70, reads: 0.8,
    taste: { ...usual, runner: 0.2, giant: 2 },
  },
  swarm: {
    id: 'swarm', name: 'Swarm', detail: 'Cheap machines without end. He never waits.',
    open: ['drill', 'drill', 'power', 'works', 'power', 'drill', 'drill', 'works', 'power'], first: 0.85, nerve: 1.1, stay: 0.55, least: [550, 80], raids: 1, party: 150, flow: true,
    hands: 1.35, reach: 1.2, works: 1.6, army: [0.8, 1], grown: 6, deep: 4.2, tier2: 8, heavy: 0.5, guns: 0.015, domes: 0, long: 0, air: 0.1, giant: 0, reads: 0.5,
    taste: { ...usual, runner: 1, line: 1.25, lobber: 1.5, cover: 0.3, bomber: 0.5 },
  },
};
export const MIND_IDS = Object.keys(MINDS);
