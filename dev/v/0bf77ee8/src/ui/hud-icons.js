// Order and control symbols for the HUD, drawn for this game on a 24 x 24 grid with square ends to match the cut-corner panels.
const s = (d, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter"><path d="${d}"/>${extra}</svg>`;
const solid = d => `<path d="${d}" fill="currentColor" stroke="none"/>`;

export const ICON = {
  // orders
  move: s('M5 19 12 6l7 13-7-4z'),
  attackMove: s('M5 21l7-5 7 5M12 2v3M12 11v2M6.5 7.5H9M15 7.5h2.5', '<circle cx="12" cy="7.5" r="3.4"/>'),
  attack: s('M12 2v5M12 17v5M2 12h5M17 12h5', '<circle cx="12" cy="12" r="5"/>'),
  shell: s('M3 14.5C4.500 7 10.500 4 15 10M15.5 5.500V10.500H10.500', '<ellipse cx="15.500" cy="17.500" rx="6" ry="2.800"/>'),
  patrol: s('M4 9h13M14 5l4 4-4 4M20 16H7M10 12.5 6.5 16l3.5 3.5'),
  guard: s('M12 3l7 2.6V12c0 4-3 7-7 9-4-2-7-5-7-9V5.6z'),
  reclaim: s('M4 14v6h16v-6M7 4l4 1 1-2 5 3-2 3 2 3-5 3-2-2-3 1-1-4z'),
  repair: s('M20 7.5 16.8 9.6 14.4 7.2 16.5 4a5 5 0 0 0-6.2 6.4L4 16.8V20h3.2l6.4-6.3A5 5 0 0 0 20 7.5z'),
  capture: s('M4 20.5h16M6.5 20.5V15h11v5.5M12 15V3.5l6.5 2.4L12 8.5'),
  stop: s('M8.5 4h7L20 8.5v7L15.5 20h-7L4 15.5v-7z', solid('M9 9h6v6H9z')),
  breach: s('M3 12h7M13 4l1.4 5.2L20 7l-3 4.6 4.5 2.8-5.4.6.4 5-3.5-4-2 2.5'),
  upgrade: s('M5 12l7-7 7 7M5 19l7-7 7 7'),
  repeat: s('M5 13V8h12M14 4.5 17.5 8 14 11.5M19 11v5H7M10 12.5 6.5 16l3.5 3.5'),
  pause: s('M8.5 5v14M15.5 5v14'),
  turn: s('M19.5 12a7.5 7.5 0 1 1-3-6M17.5 2v4.5H13', solid('M9 9h6v6H9z')),
  play: s('M8 5l10 7-10 7z'),
  destruct: s('M9 4.5a8 8 0 1 0 6 0M12 2v6l-2.5 3 5 2L12 16v2'),
  rally: s('M6 21V4l12 4-12 4.5'),
  build: s('M4 20h16M6.5 20v-9L12 6.5l5.5 4.5v9M12 12v4.5M9.8 14.2h4.4'),
  // stance
  fire: s('M4 12h5M12 4v5M18 6l-3.5 3.5M12 20v-5M18 18l-3.5-3.5', solid('M15 10.5h6v3h-6z')),
  return: s('M20 6v6H7M10.5 8 6.5 12l4 4'),
  hold: s('M6 6l12 12', '<circle cx="12" cy="12" r="8"/>'),
  stand: s('M12 3v7M8.5 6.500h7M5 21v-6h14v6M3 21h18', solid('M9.500 10h5v5h-5z')),
  // instruments
  menu: s('M4 7h16M4 12h16M4 17h10'),
  slower: s('M17 6l-6 6 6 6M10 6l-6 6 6 6'),
  faster: s('M7 6l6 6-6 6M14 6l6 6-6 6'),
  look: s('M2.5 12C5 7.5 8.2 5.5 12 5.5s7 2 9.5 6.5c-2.5 4.5-5.7 6.5-9.5 6.5S5 16.5 2.5 12z', '<circle cx="12" cy="12" r="2.6"/>'),
  map: s('M3.5 6.5l5.5-2 6 2.5 5.5-2v13l-5.5 2-6-2.5-5.5 2zM9 4.5v13M15 7v13'),
  down: s('M6 9.5l6 6 6-6'),
  check: s('M5 12.5l4.5 4.5L19 7'),
  cross: s('M6 6l12 12M18 6L6 18'),
  more: s('', solid('M3.5 10h4v4h-4zM10 10h4v4h-4zM16.5 10h4v4h-4z')),
  open: s('M12 5l7 7-7 7-7-7z'),
  banner: s('M6 21V3h12v12l-6-3.5L6 15'),
  tiller: s('M4 20h8M8 20v-6l4-3 6 3M12 11V7l5-3', solid('M15.5 13h5v4h-5z')),
  chain: s('M4 12h16', solid('M3 9.5h5v5H3zM16 9.5h5v5h-5z')),
  // resources
  alloy: s('M12 3l8 5v8l-8 5-8-5V8zM12 12l8-4M12 12v9M12 12L4 8'),
  power: s('M13.5 2.5 5.5 13.5H12l-1.5 8 8-11H12z'),
  heart: s('M4 12h4l2-5 4 10 2-5h4'),
};
