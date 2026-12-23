// A battle in which every chapter happens (switch `chapters`, createGame({ chapters: true })): its numbers and its words.
// The rules are in sim/chapters.js and sim/second-line.js. No place is written down here: Harrow falls back to the place
// `fallback` of the battle's own map (map.zones.fallback), and his machines march in from the spot `from` that it names.
export const CHAPTERS = {
  gateWait: 35,                 // seconds from the fall of the Gate to the march on Quill Point, unless its hour has come before
  // The hill: he leaves when his Frame is hurt as much as ever (arrival.oskHp of the set-up), but the longer it goes on after the
  // Gate the sooner he has had enough: from second `after` on, within `over` seconds, up to `by` more of his health. In the end
  // that is more than all of it: then he goes without a scratch, and nobody lies in front of one hill for half the battle
  tired: { after: 130, over: 220, by: 0.46 },
  tierBy: 780,                  // from this second on nobody waits for a Foundry any more
  refused: 0.9,                 // the truce refused: this share of the soldiers he calls otherwise
  ally: 0.5,                    // the truce accepted: this share of Harrow's machines counts when he calls soldiers
  comes: 45, watches: 270,      // the truce refused: the Hierarch walks so many seconds after nothing is left of Harrow, or after he has watched for so long
  // The Frame on its way out: a dome of its own, longer steps, and his men stand in the way for so many seconds. As long as
  // his line stands he cannot fall below `broken` of his health: there he gives up, and somebody else opens the sky
  flight: { speed: 1.55, dome: { hp: 9000, radius: 8, regen: 0, recharge: 999 }, cover: 14, broken: 0.42 },
  // What the player keeps when a step is done. alloy and power: a second, for good. Units: [role, how many]
  reward: { gate: { alloy: 6, power: 40 }, quill: [['gunship', 2]] },
  // The second line, by level.
  //   frame    health of his Frame next to the one on the hill          stock   alloy and power on the wagons that come when the Gate falls
  //   forge    alloy that the forge there can put into machines before the plate runs out: whoever keeps at him gets through
  //   supply   what the road brings him every second once he is there   crew    how many Foremen dig, and who guards them while they do
  //   build    what they raise, in this order: [role, ahead, aside] from the middle of the place, seen towards the Solmark shelf
  //   marches  seconds after he left the hill: then a column comes over the edge of the map on foot. It brings his men there up to
  //            `match` times the fighting worth of Solmark's army, but never fewer than least and never more than most machines
  //   giant    how much of a Daybreaker is reckoned with when a column is filled, when the Hierarch calls soldiers and when he takes his measure
  //   par      the worth of an army for which these numbers are meant: a weaker one meets clearly less than that, a stronger one clearly more
  //   army     alloy worth of soldiers his forge keeps standing         strike  alloy worth of his attacks, one after the other
  //   pace     seconds between them                                     guard   what always stays at home
  //   clock    a net: so many seconds after he fell back the sky opens whatever happens
  //   tough    the Hierarch takes the measure of whoever stands against him. An army worth `meets` finds him as he always was, a
  //            bigger one meets more of him, up to so many times his health: the last fight is a fight for a quick player too
  level: {
    recruit: { frame: 1.7, clock: 400, stock: { alloy: 1600, power: 14000 }, forge: 3000, supply: { alloy: 9, power: 260 }, crew: [['engineer2', 2], ['heavy', 1], ['tank', 3]],
      marches: [2, 60, 120, 180], match: 1.5, least: 2, most: 38, army: 3600, pace: 120, strike: [260, 420, 520], guard: 450, giant: 0.2, par: 5300, meets: 2600, tough: 5,
      build: [['pd2', 24, -10], ['landfac1', -4, 0], ['aa1', 6, 22]] },
    marshal: { frame: 1.35, clock: 540, stock: { alloy: 2600, power: 22000 }, forge: 4000, supply: { alloy: 13, power: 480 }, crew: [['engineer2', 3], ['heavy', 2], ['tank', 3]],
      marches: [2, 70, 140, 210], match: 1.8, least: 4, most: 42, army: 7500, pace: 100, strike: [700, 1000, 1300], guard: 700, giant: 0.5, par: 10000, meets: 7500, tough: 2.4,
      build: [['pd2', 24, -12], ['landfac1', -4, 0], ['aa1', 2, -22], ['pd2', 14, 24], ['shield2', 6, 6], ['aa1', 4, 22]] },
    warlord: { frame: 1.5, clock: 540, stock: { alloy: 3400, power: 30000 }, forge: 4000, supply: { alloy: 17, power: 360 }, crew: [['engineer2', 4], ['heavy', 3], ['rocket', 1], ['tank', 3]],
      marches: [2, 65, 130], match: 1.25, least: 5, most: 42, army: 5200, pace: 90, strike: [900, 1300, 1700], guard: 900, giant: 0.8, par: 11200, meets: 10300, tough: 1.7,
      build: [['pd2', 24, -12], ['landfac1', -4, 0], ['pd2', 14, 24], ['aa1', 2, -22], ['shield2', 6, 6], ['pd2', 30, 8], ['aa1', 4, 22]] },
  },
  // The same in a battle where tier 2 is a real step (createGame({ tier2: true })): his heavy machines are worth more there, so fewer come, and
  // the Hierarch has more health of his own there. `floor`: he comes with at least so many times his health, however small the army is
  tier2: { recruit: { strike: [160, 260, 320], pace: 160, floor: 0.75, meets: 4400, tough: 2 }, marshal: { match: 1.45, army: 5250 }, warlord: { match: 0.8, army: 3000, floor: 1.25, meets: 11500, tough: 1.4 } },
  // Growth, one optional task at a time. grace: seconds in which it can be thought of without being told. patience: after so long it leaves the list by itself
  growth: { grace: 40, patience: 240, apart: 12 },
  // After `silence` seconds without a word somebody has an idea, from second `from` on. sky: so long before the clock runs out Lunn says so.
  // gate: said when the usual ideas about the Gate have run out. again: whoever is still stuck there hears the old ones once more, this slowly.
  // worn: she says that he will not hold the hill much longer when he is this tired of it
  hints: { from: 420, silence: 75, again: 140, sky: 100, worn: 0.3, hill: ['hillForges', 'south', 'shafts', 'mend', 'ships', 'drain', 'tillers', 'breach'], gate: ['drain', 'tillers', 'breach'], line: ['mend', 'build', 'bring', 'reach'] },
  objectives: {
    osk: { title: 'Take the Anvil Shelf', detail: 'Break his Warden Frame or half of his forges.', need: 1 },
    line: { title: 'Break the second line', detail: 'Harrow has dug in again and gets heavy machines. Beat his Frame or his forge there.', need: 1 },
    deep: { title: 'Upgrade two Seam Drills', detail: 'A Deep Drill pulls nearly three times the alloy from the same seam.', need: 2, primary: false },
    helio: { title: 'Raise a Helio Tower', detail: 'A Mason from the Foundry Works builds it. It gives the power of seven Sun Tables.', need: 1, primary: false },
  },
  /** Said on the screen the moment it is given: [title, text]. */
  gifts: {
    gate: ['The road is yours', '+6 alloy and +40 power every second'],
    quill: ['Quill Point says thanks', 'Two gunships fly for you'],
    hill: ['The hill is yours', 'Plans of the Daybreaker, free seams and a lot of scrap'],
  },
  radio: {
    fallBack: ['osk', 'Keep the hill, then. I am not done with you.'],
    secondLine: ['lunn', 'He got away, and he had a second line ready. Heavy machines are marching in to him. The place is marked on your map.'],
    column2: ['lunn', 'A second column is coming over the edge to him. It can be caught on the road.'],
    column3: ['lunn', 'A third column is on the road to him.'],
    column4: ['lunn', 'That is his last column. There is nobody behind it.'],
    strikeOne: ['lunn', 'He is coming from his new line, with heavy plate in front.'],
    beaten: ['lunn', 'He has stopped shooting. Use the quiet and upgrade a Field Works. Something in the pan is getting louder.'],
    foundPlans: ['lunn', 'He left his plate drawings behind. Put them behind our lens and we get something nobody has built before. I am calling it Daybreaker. It is in your build list.'],
    deep: ['lunn', 'All seams on this shelf are taken. Upgrade a drill or two and they give nearly three times as much.'],
    helio: ['lunn', 'The Foundry eats power. Have it make a Mason, and the Mason can raise a Helio Tower.'],
    wiped: ['lunn', 'That was most of the army. Pull back and go again with more. He lost plenty too.'],
    // ideas for whoever has heard nothing new for a while, each of them once and only while it helps
    hillForges: ['lunn', 'You do not have to catch his Frame. Burn half of his forges and the hill is ours.'],
    ships: ['lunn', 'Those gunships can go round his guns. His builders and his drills stand behind them.'],
    worn: ['lunn', 'He is running out of everything up there. He will not hold that hill much longer.'],
    mend: ['lunn', 'His builders mend that Frame faster than we hurt it. Shoot the builders first.'],
    reach: ['lunn', 'His Keeps are strong, but they do not reach far. Hailseeds do.'],
    build: ['lunn', 'That camp would not stand up to a Daybreaker. Put every builder on it.'],
    bring: ['lunn', 'The Daybreaker is ready. Take it along.'],
    drain: ['lunn', 'He attacks in waves. Break one at our turrets, then go right behind it while he has little left.'],
    tillers: ['lunn', 'Let a Tiller follow the army. It mends whatever comes back from the front.'],
    breach: ['lunn', 'If heavy plate gets through to the shelf, use the breach shot of the Marshal. One shell cripples a Buttress.'],
    seenEnough: ['lunn', 'The Hierarch has seen enough of us and Harrow. Get ready, he will come.'],
    sky: ['lunn', 'The counting in the pan is nearly at its end. Finish him before it gets there.'],
    shipment: ['lunn', 'Harrow keeps his word: alloy and power, sent over just now. Spend it on whatever hits hardest.'],
  },
  truce: {
    accept: 'Varn becomes Friendly: shares radar and fights beside you. Alloy and power come at once.',
    refuse: 'You face both at once, and nobody sends anything. The Hierarch will take his time and watch you bleed each other. This is the hard way.',
  },
};
