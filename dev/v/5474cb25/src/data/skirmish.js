// What can be chosen before a skirmish. The rules are in sim/skirmish.js, the page in ui/front-skirmish.js.

/** The banners that can be played. */
export const BANNERS = ['solmark', 'varn', 'tidewright'];
/** income: share of what a person would earn from the same drills. think: how long he takes over everything. nerve: how much stronger he wants to be before he attacks.
    first: seconds until his first attack. orders: how many he gives in a second at most, as a hand would. wits: 0..1, how well he handles a fight: focused fire,
    retreats, ways around strong points. late: his better drills and factories come this many times later. reach: how far he spreads, 1 is his half. drills, works,
    most: how many drills and factories he runs and what his army may be worth in alloy, [at the start, more every minute], or null for no limit.
    Characters (data/minds.js) bend first, nerve, late, reach and works a little; what an army may be worth holds for all of them. */
export const LEVELS = {
  recruit: { label: 'Recruit', detail: 'Slow, careful, and short of alloy.', income: 0.75, think: 2, nerve: 1.5, first: 330, orders: 0.8, wits: 0.2, late: 2.4, reach: 0.75, drills: [4, 0.6], works: [1, 0.2], most: [260, 95] },
  marshal: { label: 'Marshal', detail: 'Plays by your rules and knows what he is doing.', income: 1, think: 1, nerve: 1.2, first: 210, orders: 2.2, wits: 0.7, late: 1.4, reach: 1, drills: [5, 1], works: [1.7, 0.42], most: null },
  warlord: { label: 'Warlord', detail: 'Quick, bold, and earns a third more than you do.', income: 1.33, think: 0.7, nerve: 1, first: 150, orders: 4, wits: 1, late: 0.9, reach: 1.1, drills: null, works: null, most: null },
};
export const RULE = {
  frame: { label: 'Break the Frame', detail: 'Whoever loses the Frame is out.', goal: { title: 'Break the enemy Frame', detail: 'It builds, it repairs, and it carries a big gun. Without it he is out.' } },
  all: { label: 'Break everything', detail: 'Whoever cannot build any more is out.', goal: { title: 'Leave them nothing to build with', detail: 'Every Frame, builder and factory.' } },
};
