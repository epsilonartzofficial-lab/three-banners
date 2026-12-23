// What tier 2 is worth while the switch `tier2` is on: only the numbers that differ from data/units.js, written the same way, per
// role and before the banner's own mods. sim/tier2.js puts them on for a battle and takes them off again. Prices stay as they are.
//
// look: how much bigger it is built. Its size on the ground (radius, height) grows with it, so what you see is what you bump into.
// Besides, the symbol of everything of tier 2 that the three banners build wears a chevron instead of ticks (render/icons.js).
/** Whoever keeps something about the usual numbers hears here, with the ids, that they were written anew: the toolkit's list, and the shot speeds of shots.js. */
export const onWear = [];
export const STEP = {
  // One shell, and a tank is half gone, with the ones beside it. Counters: aircraft, guns that stand in the
  // ground, and the same tank under a dome
  heavy: { look: 1.3, hp: 2100, vision: 48, gun: { damage: 125, splash: 3.6, reload: 2.2, range: 42 },
    desc: 'The biggest gun on tracks. For its price it beats any crowd of tier 1. Fears aircraft and dug-in guns.' },
  // Reaches further than any gun that stands in the ground, except the long one
  rocket: { look: 1.18, gun: { damage: 54, splash: 6, reload: 6.6, salvo: 6, salvoGap: 0.2, range: 100, minRange: 24 },
    desc: 'Six rockets, and they fly further than it sees: send a scout ahead. Breaks defences and parked armies. Helpless up close.' },
  // A dome that holds for a whole fight and has room for ten machines
  warden: { look: 1.2, hp: 620, shield: { hp: 2600, radius: 20, regen: 45, recharge: 12 },
    desc: 'Carries a shield for ten machines. Shells break on it while everybody below keeps shooting.' },
  // One of them is worth three of the small ones, and not only two
  engineer2: { look: 1.2, hp: 620, reclaim: 45, build: { power: 18, range: 22 },
    desc: 'Builds tier 2 structures, works as fast as three small ones, and clears a field of wrecks.' },
  gunship: { look: 1.15 },
  // Much more from the same alloy than small plants give, and in less than half the ground
  power2: { power: 300, desc: 'Ten small plants in one, for less alloy than eight. Explodes badly.' },
  landfac2: { desc: 'Builds tier 2, and everything more than twice as fast. The first big one is ready when it opens.' },
  airfac2: { desc: 'Builds tier 2 aircraft, and everything more than twice as fast. The first big one is ready when it opens.' },
  // The Forsworn build no machines, and their soldiers keep step with everybody else's
  penitent: { hp: 700, gun: { damage: 50 } },
  revenant: { hp: 1450, gun: { damage: 30 } },
  hierarch: { hp: 60000, gun: { damage: 800 } },
};
