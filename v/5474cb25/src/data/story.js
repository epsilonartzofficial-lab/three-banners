// All written words of the campaign live here. Voice: people on a radio, tired, specific, never explaining the plot to each other.
export const WORLD = {
  title: 'Three Banners',
  tagline: 'The Accord Hall has four poles. One has been empty for thirty-one years.',
  // what everybody in the basin knows. The first paragraph is the whole truth, and is only told after the first victory
  sealed: 'Orrin was settled by four peoples under one Accord. The fourth struck a bargain that the other three will not write down, and its name was burned off the hall.',
  premise: [
    'Orrin was settled by four peoples under one Accord. The fourth, whose name was burned off the hall, made a secret bargain with the Byonders: their own sons and daughters, handed over to be remade into something stronger.',
    'The other three drove them off the world together. It was the last thing they ever did together.',
    'Since then they have quarrelled over the alloy seams, and for eleven years Solmark and Varn have fought over them. Nobody has looked up.',
  ],
  byonders: 'No one alive has seen a Byonder. The word is what the first prisoners said when asked who had done this to them: "the ones beyond". It stuck, spelled the way a frightened clerk wrote it down.',
};

export const SPEAKERS = {
  lunn: { id: 'lunn', name: 'Teodra Lunn', role: 'Field adjutant', faction: 'solmark' },
  osk: { id: 'osk', name: 'Osk Harrow', role: 'Warden, Third Column', faction: 'varn' },
  suri: { id: 'suri', name: 'Suri Vane', role: 'Harbourmaster, Quill Point', faction: 'tidewright' },
  corvin: { id: 'corvin', name: 'Corvin Ash', role: 'First Voice', faction: 'forsworn' },
  unknown: { id: 'unknown', name: 'No callsign', role: 'Signal source not on any chart', faction: 'forsworn' },
};

export const CAMPAIGN = [
  { id: 'm1', n: 1, title: 'First Light at Saltglass', place: 'Saltglass Basin', open: true, line: 'Take the basin from the Varn Third Column.' },
  { id: 'm2', n: 2, title: 'The Hall With Four Poles', place: 'Accord Hall', open: false, line: 'Three marshals in one room, and only one night to agree.' },
  { id: 'm3', n: 3, title: 'What the Radar Heard', place: 'Quill Deep', open: false, line: 'The Tidewrights have been counting signals. They stopped at nine hundred.' },
  { id: 'm4', n: 4, title: 'The Mountain Moves', place: 'Varn Gate', open: false, line: 'The Hegemony opens its doors for the first time. It is not an invasion.' },
  { id: 'm5', n: 5, title: 'Beyond', place: 'Unknown', open: false, line: 'Someone has to go and see who made the bargain.' },
];

export const BRIEFING = {
  title: 'First Light at Saltglass',
  place: 'Saltglass Basin, Orrin. Dawn, day 4,018 of the seam war.',
  pages: [
    { speaker: 'lunn', title: 'The basin', focus: 'basin', text: 'Twenty-four seams of alloy under a dead sea. Whoever holds Saltglass builds the next year of tanks. Right now that is the Varn.' },
    { speaker: 'lunn', title: 'The Third Column', focus: 'varn', text: 'Osk Harrow has dug in on the north-east shelf, with a picket at Gravel Gate watching the pan. He is slow, he is patient, and he has never lost ground he had time to fortify. So do not give him time.' },
    { speaker: 'lunn', title: 'Our neighbours', focus: 'tidewright', text: 'The Tidewrights keep a relay at Quill Point. We owe them for two years of radar and they are not pleased with us. Help them and they may listen. Shoot at them and we will have two wars.' },
    { speaker: 'lunn', title: 'One more thing', focus: 'centre', text: 'There is glass standing in the middle of the pan that is not on last year\'s survey. Quill Point says it hums. I would like you to not go near it, and I know you will have to.' },
  ],
  objectives: ['Land your Frame and start an economy', 'Break the Varn picket at Gravel Gate', 'Take the Anvil Shelf from Osk Harrow'],
};

// id -> [speaker, text]. The mission script plays these by id. Where a hand is needed the text is { touch, computer }, see device.js here().
export const LINES = {
  land1: ['lunn', 'Frame is down and your heart rate is terrible. Good morning, Marshal. Four seams on this shelf. Put drills on two of them.'],
  power1: ['lunn', 'Drills are turning. They eat power, so lay out a couple of Sun Tables before the lights go.'],
  factory1: ['lunn', 'Now somewhere to build an army. Field Works, anywhere flat. Put it against the Sun Tables and it runs cheaper.'],
  column1: ['lunn', {
    touch: 'There she is. I want six Furrows and a Tiller. That is our engineer: once it rolls out, send it to the factory and the work goes faster.',
    computer: 'There she is. I want six Furrows and a Tiller. That is our engineer: once it rolls out, select it and right-click the factory to speed it up.' }],
  raid1: ['lunn', 'Movement on the central approach. Light walkers, fast ones. They want your drills, not you.'],
  raid1done: ['lunn', 'That was Harrow knocking to see if anyone was home. Their wrecks are good alloy. Send a Tiller to pick them up.'],
  relayCall: ['suri', 'Solmark column, this is Quill Point. There is a Varn column on my doorstep and I have eleven people inside this relay. I am not asking for a favour. I am telling you what your radar owes me.'],
  relayLunn: ['lunn', 'Your call, Marshal. If Quill Point stands, we see half the basin. If it falls, she will remember who watched.'],
  relaySaved: ['suri', 'They are pulling back. I have eleven people drinking terrible coffee and complaining, which is how I like them. The relay is yours to listen on.'],
  relayLost: ['suri', 'Quill Point is gone. I will write the letters. Do not call this frequency again today.'],
  relayBetrayed: ['suri', 'You fired on us. You fired on us. Fine. Every gun I have left is looking at you.'],
  picket1: ['lunn', 'Gravel Gate next. Three Firing Slits and a patient crew. Flails outrange them, so let the artillery talk first.'],
  picketDone: ['osk', 'You took the Gate. My sister built that wall. Come up the hill, then, and I will show you what the rest of the family builds.'],
  tier2: ['lunn', 'We have the income for better machines. Select the Field Works and upgrade it. Ploughshares will make that hill shorter.'],
  bombers: ['lunn', 'Varn aircraft on the scope. Weathervanes on the drills, Scarecrows with the column.'],
  hum1: ['suri', 'All stations, Quill Point. The glass in the pan just changed pitch. That is all I know. I do not like that that is all I know.'],
  hum2: ['lunn', 'I am getting a carrier wave with nobody on it. It has been counting. Down.'],
  anvil1: ['lunn', 'This is the hill, Marshal. Break his forges and his Frame, and the basin is ours by lunch.'],
  oskHurt: ['osk', 'You fight like someone who has never been hungry. No. Wait. What is that? Who is on this channel?'],
  arrival1: ['unknown', 'Three banners on one field. We had hoped you would still be fighting.'],
  arrival2: ['lunn', 'Something came through the sky over the pan. It is standing up. Marshal, it is standing up. That is a person.'],
  arrival3: ['corvin', 'I am Corvin Ash, and I speak for the Forsworn. You burned our name off a wall. We went to the Byonders, we asked, and we were answered. This is one Hierarch. He was a schoolteacher.'],
  arrival4: ['osk', 'My flank is gone. Two hundred crew, gone, in a breath. Solmark, I will say this once. Stop shooting at me and shoot at that.'],
  truceYes: ['osk', 'Then it is done. The mountain moves. Third Column, new target, and may the ancestors look away.'],
  truceNo: ['osk', 'Then we will all die in the order you choose. Remember that you chose it.'],
  suriJoins: ['suri', 'Quill Point has a wing in the air and it is coming to you. Thirty-one years ago my mother flew this same line for the same reason.'],
  suriStays: ['suri', 'I have nothing to send you, Solmark. You made sure of that. Good luck. I mean it.'],
  daybreaker: ['lunn', 'Harrow just sent plate drawings and Quill Point sent aiming tables. Put them behind our lens and we get something nobody has built before. I am calling it Daybreaker. It is in your build list.'],
  hierHalf: ['corvin', 'He is hurt. Good. He asked to feel it, at the end.'],
  spire: ['lunn', 'Spires coming down, and they are opening. Break the spires or the soldiers will not stop.'],
  victory1: ['lunn', 'He is down. He is down. All three nets are cheering on the same channel. I have never heard that before.'],
  victory2: ['suri', 'Do not cheer yet. When he fell the counting stopped, and then nine hundred other signals started.'],
  victory3: ['corvin', 'You killed one teacher together. Look how much you had to spend. We will be there soon, and there are more of us than all of you.'],
  victory4: ['osk', 'There is a hall with four poles. I have not stood in it since I was a boy. Marshal, bring your banner.'],
  defeat: ['lunn', 'The Frame is gone. All units, scatter, get to the south road. I will stay on the channel as long as I can.'],
  defeatHier: ['corvin', 'This is how it was always going to go. You were three. You should have been one.'],
  marshalLow: ['lunn', 'Marshal, your hull is open to the sky. Get back behind something.'],
  noPower: ['lunn', 'We are out of power. Drills, factories, everything is crawling. More Sun Tables, now.'],
  noAlloy: ['lunn', 'Alloy is dry. Take another seam or stop one of the lines.'],
  spill: ['lunn', 'We are spilling alloy. More drills are no use until you spend it: a second Field Works, or an Alloy Silo to hold it.'],
  gift: ['suri', 'Your shipment is on our scales. It is a start on what you owe.'],
};

export const TRUCE_CHOICE = {
  id: 'truce', speaker: 'osk', title: 'Osk Harrow is asking for a truce',
  text: 'The Hierarch is between you. The Third Column will hold fire and turn its guns if you do the same.',
  options: [
    { id: 'accept', label: 'Accept the truce', detail: 'Varn becomes Friendly: shares radar and fights beside you. You get the Daybreaker plans.' },
    { id: 'refuse', label: 'Refuse it', detail: 'You face both at once, with no Daybreaker. The Hierarch will take his time and watch you bleed each other. This is the hard way.' },
  ],
};
export const RESULT = {
  victory: { title: 'Saltglass holds', text: 'One Hierarch lies in the pan. It took everything three armies had. Behind the sky, nine hundred more have started to count.' },
  pair: { title: 'Saltglass holds', text: 'One Hierarch lies in the pan. It took everything two armies had, and Quill Point does not answer. Behind the sky, nine hundred more have started to count.' },
  wing: { title: 'Saltglass holds', text: 'One Hierarch lies in the pan. Quill Point flew with you. The Third Column did not. Behind the sky, nine hundred more have started to count.' },
  alone: { title: 'Saltglass holds, alone', text: 'One Hierarch lies in the pan, and one banner stands over him. Behind the sky, nine hundred more have started to count.' },
  defeat: { title: 'The basin is lost', text: 'The salt keeps what falls on it. Somewhere above Orrin the counting goes on.' },
};
/** Shown while a battle loads. Where a hand is needed there are two wordings, and device.js here() picks the one for the device. */
export const TIPS = [
  { touch: 'Pinch until the whole basin becomes a map of symbols. Spread two fingers over a spot to dive back to it.', computer: 'Roll the wheel out far enough and the whole basin becomes a map of icons. Roll in over a spot to dive back to it.' },
  { touch: 'Chain, under More, makes every order wait behind the last one. March around the Gate instead of into it.', tablet: 'Chain makes every order wait behind the last one. March around the Gate instead of into it.', computer: 'Hold Shift to queue orders. Build a drill, a plant and a tower in one breath.' },
  'Income is a river, not a purse. If you spend faster than you earn, everything slows down together.',
  { touch: 'Select an engineer and tap a factory. It helps the factory build.', computer: 'Right-click a factory with an engineer to help it build.' },
  'Wrecks are alloy. The side that holds the field after the battle gets paid for it.',
  'Artillery needs eyes. Send a scout, or build a Watchmast.',
  { touch: 'Tap the small map to open it large. One more tap takes you to the place you touched.', computer: 'The large map takes orders too. Right-click on it and the selection goes there.' },
  'Give the Marshal several buildings at once. They become a plan, and it works through them one by one.',
  { need: 'planEdit', touch: 'One tile off? Tap the planned building, then Move. The rest of the plan stays as it is.', computer: 'One tile off? Drag the planned building over. The rest of the plan stays as it is.' },
  { need: 'capture', touch: 'A builder beside an enemy factory makes it yours, and then it builds their machines for you. Keep the guns busy while he works.', computer: 'A builder beside an enemy factory makes it yours, and then it builds their machines for you. Keep the guns busy while he works.' },
  { touch: 'Hold a button to read what it does before you use it.', computer: 'Every letter can be changed in Settings, under Controls.' },
];

/** In a skirmish these texts are read by whoever flies any banner: machines are called by what they do, and nothing of the story is left. [story, skirmish], the longer ones first. */
const PLAIN = [[' March around the Gate instead of into it.', ''], ['If it falls, the mission is over, so keep it', 'Keep it'], ['Marshal Frame', 'Frame'], ['Marshal', 'Frame'], ['Tiller', 'builder'], ['Sun Table', 'power plant'], ['Watchmast', 'radar tower'],
  ['whole basin', 'whole ground'], ['@ranges  @relations', '@ranges'], [', relations panel', '']];
export const plain = text => PLAIN.reduce((t, [a, b]) => t.replaceAll(a, b), text);

const NEIGHBOURS = ['Neighbours remember', 'Every banner has a meter for you, from −100 to +100. Help, gifts and shots move it. It decides who shares radar, who shoots, and who comes when you need them.'];
/** How to play. Left column of the page, on every device. story: not in a skirmish. */
export const IDEAS = [
  ['Income is a river', 'Alloy and power arrive every second and are spent every second. If you ask for more than flows in, all work slows down together. Add drills and Sun Tables before you add factories.'],
  ['You are on the field', 'The Marshal Frame is you. It builds, repairs and carries the breach shot. If it falls, the mission is over, so keep it behind the line.'],
  { touch: ['Pinch', 'One zoom goes from a single tank to the whole basin. Far out, every unit is a symbol. Spread two fingers over a spot to land there.'], computer: ['Roll the wheel', 'One zoom goes from a single tank to the whole basin. Far out, every unit is a symbol. Point at a spot and roll in to land there.'] },
  ['Wrecks are pay', 'Destroyed machines stay where they fell and are worth alloy. Whoever holds the ground afterwards sends Tillers to collect.'],
  { story: true, touch: NEIGHBOURS, computer: NEIGHBOURS },
];
/** Computer: [caps, text]. Two spaces part the caps; @guard is the letter that order has now. Touch: [picture, name, text], or { touch, tablet } where a tablet has other buttons (null: none). */
// A row about an idea that is still a switch ends with the name of that switch, and is only shown while it is on.
export const HOWTO = {
  computer: [
    ['Mouse', [['Left click', 'Select. Drag a box for the army, double-click for all of a kind'], ['Right click', 'Do the sensible thing: move, attack, repair, reclaim, help'], ['Shift', 'Queue the order behind the last one'], ['Wheel', 'Zoom to the pointer'], ['Far out', 'Units are symbols. The less colour one has, the more it is hurt', 'symbolHealth'], ['Middle drag', 'Move the view'], ['Alt  Middle drag', 'Turn the view', 'mouseTurn']]],
    ['Finding things', [['@marshal', 'Select the Marshal. Press twice to jump there'], ['@factory  Tab', 'Next factory, next idle engineer'], ['1 to 9', 'Recall a group. Hold Ctrl or Shift to set it'], ['Space', 'Jump to the last alert'], ['Yellow alert', 'An enemy group is on its way. Space or a click shows where it is', 'radarWarning'], ['@map', 'Open the large map, and close it. It takes orders too'], ['@ranges  @relations', 'Range rings, relations panel'], [',  .  Home', 'Turn the view, reset it']]],
    ['Building', [['@build', 'Build list. Then press the letter on a tile'], ['Click', 'Place it. Each one joins the builder\'s plan'], ['Shift', 'Keep it in hand and place more'], ['@repair', 'Turn what is in hand. Shift: the other way', 'turnBuilding'], ['Hold Shift', 'See what all your builders still have to build', 'allPlans'], ['Drag', 'Move a planned building. Esc puts it back', 'planEdit'], ['Right click', 'Take a planned building out. A click on its picture in the build panel does the same', 'planEdit'], ['Right click', 'On a pale plan: the selected builders take it over', 'planStays'], ['Point at a drill', 'With a silo in hand: fills the places round it. A factory and Sun Tables do the same', 'ringIt'], ['On ruins', 'On its own ruins it starts partly built', 'onRuins'], ['@stop', 'Clear the plan']]],
    ['Time', [['+  −', 'Faster, slower'], ['F10 or Esc', 'Menu and pause'], ['`', 'Cheats, the key left of 1', 'cheats'], ['Shift  `', 'Toolkit: change the numbers', 'toolkit']]],
    ['Orders', [['@attackMove  @move  @patrol', 'Attack-move, move, patrol. Shift makes a patrol a round'], ['@patrol', 'Builders on patrol repair, finish buildings and clear wrecks beside their round', 'tendingRound'], ['Right click twice', 'Quickly: everybody at full speed. One click keeps a group together', 'together'], ['Right drag', 'They line up facing that way. On one of them: the group turns where it is', 'turnFormation'], ['Drag', 'Move a point of a route, or a rally flag. Whoever is on the way follows', 'waypoints'], ['Shift', 'Nothing selected: every route', 'waypoints'], ['@guard  @repair  @reclaim', 'Guard or help, repair, reclaim'], ['@capture', 'Take over an enemy building or machine', 'capture'], ['@shell', 'Artillery fires at one spot until told otherwise. Drag the spot to move it', 'shellPlace'], ['Stand fast', 'A button: they shoot and do not move a step', 'standFast'], ['@stop  @pause  @destruct', 'Stop, pause work, self-destruct (twice)'], ['@breach', 'Breach shot from the Marshal'], ['@upgrade  @repeat', 'Upgrade, repeat the queue'], ['Right click', 'Your units, factory selected: its flag goes with them', 'flagOnArmy']]],
  ],
  touch: [
    ['Fingers', [['tap', 'Tap', 'Select one. Tap the ground to send it there, an enemy to attack, a friend to help or repair.'], ['twice', 'Tap twice', 'Select all of that kind on the screen.'], ['drag', 'Drag', 'Move the view.'], ['pinch', 'Two fingers', 'Spread to come closer, pinch to see more, twist to turn.'], { touch: ['map', 'Small map', 'Tap it to open the large map. There, tap the place you want to see, or X to close it. Drag on the small one to move the view.'], tablet: ['map', 'Map', 'The button under the small map opens the large one. There, tap the place you want to see. Press Map or Close to put it away.'] }, ['box', 'Hold, then drag', 'Draw a box around an army.'], ['move', 'Hold a flag', 'Or a point of a route. When it lifts, drag it. Whoever is on the way follows.', 'waypoints'], ['move', 'Tap the ground twice', 'Quickly: everybody goes at full speed. One tap keeps a group together on a long way.', 'together'], ['move', 'Hold and pull', 'With Move or Attack-move chosen: rest a finger on the place, then pull. They line up facing that way.', 'turnFormation'], ['pinch', 'Far out', 'Units are symbols. The less colour one has, the more it is hurt.', 'symbolHealth'], ['tap', 'A yellow alert', 'An enemy group is on its way to your buildings. Tap it to see where it is.', 'radarWarning']]],
    ['Building', [{ touch: ['build', 'Build', 'Select the Marshal or a Tiller, tap Build, choose a building, then tap the ground.'], tablet: ['build', 'Build', 'Select the Marshal or a Tiller, choose a building, then tap the ground.'] }, ['check', 'Done', 'Every further tap adds one more building to the plan, until you tap Done.'], ['move', 'Change the plan', 'Tap a planned building, or its picture above the build list. Then Move it or Remove it.', 'planEdit'], ['turn', 'Turn', 'Turns the building a quarter before you place it. A planned one has the same button.', 'turnBuilding'], ['repair', 'Take over a plan', 'A pale plan has lost its builder. Select another builder, then tap the plan.', 'planStays'], ['build', 'Ring a building', 'With a silo in hand, tap a drill. With a Sun Table, tap a factory. The places round it fill up.', 'ringIt'], ['reclaim', 'On ruins', 'The same building on its own ruins starts partly built.', 'onRuins'], ['stop', 'Stop', 'Clears the plan, and any other order.'], { touch: ['repeat', 'Factories', 'Select one and tap Build. Each tap on a machine adds one to its queue.'], tablet: ['repeat', 'Factories', 'Select one. Each tap on a machine adds one to its queue.'] }, ['guard', 'Flag on an army', 'With a factory selected, tap your fighters. Its flag goes with them, and new units join them.', 'flagOnArmy']]],
    ['Buttons', [['attackMove', 'Attack-move', 'Tap it, then the ground. They fight whatever they meet on the way.'], ['breach', 'Breach shot', 'The Marshal fires one heavy shell at what you tap.'], ['capture', 'Take over', 'Select only builders and tap an enemy building or machine. After a while it is yours.', 'capture'], ['shell', 'Shell a place', 'Tap it, then the ground. Artillery fires at that spot until told otherwise.', 'shellPlace'], ['patrol', 'Patrol', 'Builders on patrol repair, finish buildings and clear wrecks beside their round.', 'tendingRound'], ['hold', 'Stand fast', 'They shoot at what comes into range and do not move a step.', 'standFast'], { touch: ['more', 'More', 'All other orders: patrol, guard, repair, reclaim, and how they fire.'], tablet: null }, { touch: ['chain', 'Chain', 'Under More. While it is on, new orders wait behind the old ones.'], tablet: ['chain', 'Chain', 'While it is on, new orders wait behind the old ones.'] }, { touch: ['look', 'Round buttons', 'The Marshal, engineers with nothing to do, and your factories. Tap to select, tap the Marshal twice to go there.'], tablet: ['look', 'Bottom right', 'The Marshal, engineers with nothing to do, and your factories. Tap to select, tap the Marshal or a factory twice to go there.'] }, ['hold', 'Any button', 'Hold it to read what it does.']]],
  ],
};
