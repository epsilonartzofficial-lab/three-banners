// Mission 1 set-up: who stands where at the first tick, and the numbers the script uses.
// rot is a heading in radians: 0 faces +z (south), PI/2 faces +x (east).
const V = 'varn_', T = 'tidewright_', S = 'solmark_';
export const MISSION1 = {
  id: 'm1', seed: 41318,
  players: [
    { faction: 'solmark', human: true, start: { x: 96, z: 416 } },
    { faction: 'varn', ai: 'column', start: { x: 416, z: 96 } },
    { faction: 'tidewright', ai: 'keeper', start: { x: 112, z: 108 } },
    { faction: 'forsworn', ai: 'script', start: { x: 256, z: 256 } },
  ],
  // [defId, x, z, rot]
  spawn: {
    0: [[S + 'marshal', 96, 416, 2.36]],
    1: [
      [V + 'marshal', 416, 92, -0.78], [V + 'extractor1', 440, 112, 0], [V + 'extractor1', 436, 72, 0], [V + 'extractor1', 400, 64, 0], [V + 'extractor1', 388, 108, 0],
      [V + 'power1', 452, 88, 0], [V + 'power1', 452, 96, 0], [V + 'power1', 444, 88, 0], [V + 'power1', 444, 96, 0], [V + 'landfac1', 408, 120, 0], [V + 'radar', 424, 60, 0], [V + 'aa1', 412, 76, 0],
      [V + 'engineer', 404, 88, 0], [V + 'engineer', 424, 104, 0], [V + 'tank', 392, 128, -0.78], [V + 'tank', 384, 120, -0.78],
      // the picket at Gravel Gate
      [V + 'pd1', 328, 208, 0], [V + 'pd1', 332, 228, 0], [V + 'pd1', 344, 200, 0], [V + 'radar', 348, 216, 0], [V + 'storeA', 340, 212, 0], [V + 'aa1', 352, 224, 0], [V + 'tank', 322, 216, -0.78], [V + 'tank', 326, 222, -0.78], [V + 'arty', 340, 222, -0.78], [V + 'raider', 320, 206, -0.78],
    ],
    2: [
      [T + 'relay', 112, 104, 0], [T + 'pd1', 128, 120, 0], [T + 'pd1', 96, 124, 0], [T + 'aa1', 124, 92, 0], [T + 'power1', 92, 92, 0], [T + 'power1', 92, 100, 0], [T + 'extractor1', 136, 80, 0], [T + 'extractor1', 136, 136, 0],
      [T + 'engineer', 104, 116, 0], [T + 'tank', 120, 128, 0.8], [T + 'tank', 112, 130, 0.8], [T + 'aa', 104, 124, 0.8],
    ],
    3: [],
  },
  picketIds: { zone: 'picket' },
  difficulty: {
    // income: multiplier on Varn income. wave: attack size. hier: Hierarch health. pace: seconds between Varn attacks. first: first raid
    // strike: the Furrows and Flails that Lunn wants before anybody goes to Gravel Gate
    // relief: seconds the Gate or an outpost must hold before Harrow's army sets out to help it
    // alone: how many times longer the Hierarch stands and listens if the truce was refused. He enjoys watching the two of them
    // fury: how strongly he evens the scales with soldiers from the sky, 1 if not said. A ground may change any of these for itself, see sim/maps/wide.js
    recruit: { label: 'Recruit', detail: 'Room to learn. Varn attacks are small and late.', income: 0.7, wave: 0.6, hier: 0.7, pace: 210, first: 300, strike: [18, 8], relief: Infinity, alone: 3 },
    marshal: { label: 'Marshal', detail: 'The intended fight.', income: 1, wave: 1, hier: 1, pace: 160, first: 225, strike: [30, 12], relief: 15, alone: 2.5 },
    warlord: { label: 'Warlord', detail: 'Harrow knows you are coming and has had breakfast.', income: 1.45, wave: 1.45, hier: 1.35, pace: 120, first: 170, strike: [45, 18], relief: 0, alone: 1.5 },
  },
  relayAttackAt: 420,          // seconds; or when the factory objective has been done for 90 s, whichever is later
  humAt: 660, bombersAt: 780,
  // The Forsworn arrive when the Varn Frame drops below this share of health, or half of the Anvil's factories are gone, or at the time limit.
  arrival: { oskHp: 0.55, latest: 1440, drop: { x: 268, z: 244 }, retinue: [['forsworn_penitent', 6], ['forsworn_revenant', 2]], spires: [{ x: 216, z: 236 }, { x: 292, z: 300 }], spireEvery: 95 },
  gift: { alloy: 1500, power: 9000 },
  // Lines for turns the battle need not take, id -> [speaker, text]. Everything everybody hears is in story.js.
  // Where a hand is needed the text has two wordings, and whoever shows it picks one with device.js here().
  radio: {
    scout: ['lunn', { touch: 'Varn sends scouts to look around before it sends anything else. Do not give them long. Send your Frame at one.', computer: 'Varn sends scouts to look around before it sends anything else. Do not give them long. Right-click one with your Frame.' }],
    force: ['lunn', 'Six is a patrol, Marshal. The Gate has a crew behind it and Harrow has more behind them. The number on your list is what I would take up that road.'],
    gateWiped: ['lunn', 'That was most of the column. Do not feed him the rest. Pull back, keep the drills turning, and go again with more Flails.'],
    rockets: ['lunn', 'Those Slits only hit what comes close. A Hailseed throws twice as far. We need a Foundry Works to build them.'],
    south: ['lunn', 'There is another way up that hill. The road from the Long Flats comes out behind the Gate, right by his forges.'],
    shafts: ['lunn', 'Harrow pays for that wall out of his drills. Burn the ones outside his shelf and it stops growing.'],
    counting: ['lunn', 'That carrier wave is still counting down. If it gets to the end while Harrow sits safe behind his wall, I do not think we will like what comes.'],
    ripe: ['lunn', 'It counted all the way down, and nobody disturbed it. He is twice what the first readings said. Marshal, use everything.'],
    relayHeld: ['suri', 'They have gone home. We held it ourselves, Solmark, eleven people and a kettle. I will remember that too.'],
    hum: ['lunn', 'The glass in the pan just changed pitch. Quill Point would know why, and Quill Point is not talking to us.'],
    plates: ['lunn', 'Harrow just sent plate drawings. The aiming tables I had to guess. Put it all behind our lens and we get something nobody has built before. I am calling it Daybreaker. It is in your build list.'],
    suriNeutral: ['suri', 'You never asked us for anything, Solmark, and we never offered. My wing stays over the relay today. Good luck. I mean it.'],
    quillSilent: ['lunn', 'I called Quill Point for aircraft. There is nobody left there to pick up. We do this with what is on the field.'],
    alone: ['lunn', 'He is down. He is down, and nobody helped us. The other nets are silent. I think they are checking that we are real.'],
    signals: ['lunn', 'Do not cheer yet. When he fell the counting stopped, and then nine hundred other signals started.'],
    aloneCorvin: ['corvin', 'You did that alone. Think what you could have been. We will be there soon, and there are more of us than all of you.'],
    pairDown: ['lunn', 'He is down. He is down. Harrow has his whole net on our channel, and they are cheering. I keep listening for Quill Point.'],
    wingDown: ['lunn', 'He is down. He is down. Quill Point flew for us, and I can hear them shouting. Harrow has gone very quiet.'],
    wingCorvin: ['corvin', 'One teacher, and two banners to bury him. Look how much you had to spend. We will be there soon, and there are more of us than all of you.'],
    // said while the Hierarch still stands and nobody has spoken for a while
    standFocus: ['lunn', 'He does not mend himself. Every hit stays, so keep everything you have on him and rebuild behind it.'],
    standSpires: ['lunn', 'Every spire you leave standing puts six more soldiers in the field. Send a few Flails round the side.'],
    standOsk: ['osk', 'Not one of my gunners has fired at you since the truce. I had to give the order twice. It may hold until supper.'],
    standNames: ['suri', 'I found him in the old rolls. He taught arithmetic in a town that is not there any more. He would have been fifty-eight this spring.'],
    aloneLure: ['lunn', 'Harrow hates him as much as he hates you. If the two of them should happen to meet, be somewhere else.'],
    aloneBuild: ['lunn', 'Long Acres outrange him, and so do Hailseeds. If nobody stands with us, let the guns do it.'],
    aloneOsk: ['osk', 'I offered you my hand, Solmark, and you won without it. I will forget neither. There is a hall with four poles. Bring your banner, if you dare.'],
  },
};
