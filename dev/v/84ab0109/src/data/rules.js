// The general numbers of a battle: those that belong to no single machine. They stand together here so that the toolkit
// (sim/tuning.js) can reach them while a battle runs. In the live game nobody ever writes to them.
export const RULES = {
  wreck: 0.65,        // a wreck is worth this share of the alloy its machine cost
  repair: 0.3,        // repairing costs this share of the build cost per hit point
  build: 1,           // how fast builders and factories work, 1 is as written in units.js
  rot: 60,            // seconds without a builder before a site starts to rot
  veteran: 0.08,      // more health for every level a unit has earned
  hurt: 30,           // damage that costs a point of goodwill
  gift: 30,           // alloy that buys one
};

// Shells that can be dodged, see sim/shots.js. How long a round is on its way to the very end of its gun's range, in seconds, and how hard it is pulled down.
// That time is all a driver has, so it is the character of the weapon. Kinds not listed fly as they always did.
// A gun that is free to move opens fire at nine tenths of its range (fight in orders.js): judge a change there and in whole duels, not at the last step.
export const FLIGHT = {
  mg: { time: 0.26, pull: 0 },              // a stream of rounds: seen, hardly ever dodged
  shell: { time: 0.75, pull: 60 },         // the tank gun: a scout walks out from under it, a tank has to try
  heavyshell: { time: 0.75, pull: 60 },    // heavies, dug-in guns, the sides of a Daybreaker
  cannon: { time: 0.65, pull: 45 },         // the Marshal
};
