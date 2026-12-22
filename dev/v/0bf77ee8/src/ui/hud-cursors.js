// Pointer shapes, drawn for this game: a bone blade with a dark edge, and one mark per kind of order.
const uri = (w, body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${w}' viewBox='0 0 ${w} ${w}' fill='none' stroke-linejoin='miter' stroke-linecap='square'>${body}</svg>`)}")`;
// Each stroke is laid down twice: a dark wide pass for contrast on salt, then the colour.
const line = (d, c, w = 2) => `<path d='${d}' stroke='#0b1312' stroke-width='${w + 2.4}'/><path d='${d}' stroke='${c}' stroke-width='${w}'/>`;
const at = (body, x, y, fallback, w = 32) => `${uri(w, body)} ${x} ${y}, ${fallback}`;

const BONE = '#ece7d6', RED = '#ff7355', GREEN = '#8fdc9a', AMBER = '#f2a31b', MINT = '#a8dcca', GREY = '#9aa8a0';
const blade = c => `<path d='M4 3l17 8.5-7.5 1.8L10 20.5z' fill='${c}' stroke='#0b1312' stroke-width='1.6'/>`;
const corners = c => line('M5 10V5h5M22 5h5v5M27 22v5h-5M10 27H5v-5', c);

export const CURSOR = {
  none: at(blade(BONE), 4, 3, 'default'),
  select: at(corners(BONE), 16, 16, 'pointer'),
  grab: at(corners(AMBER) + line('M16 10v12M10 16h12', AMBER) + line('M14 11l2-2 2 2M14 21l2 2 2-2M11 14l-2 2 2 2M21 14l2 2-2 2', AMBER, 1.4), 16, 16, 'grab'),
  move: at(line('M16 5v7M16 20v7M5 16h7M20 16h7', GREEN) + line('M12 9l4-4 4 4M12 23l4 4 4-4', GREEN), 16, 16, 'crosshair'),
  attack: at(line('M16 3v8M16 21v8M3 16h8M21 16h8', RED) + `<circle cx='16' cy='16' r='8' stroke='#0b1312' stroke-width='4.4'/><circle cx='16' cy='16' r='8' stroke='${RED}' stroke-width='2'/>`, 16, 16, 'crosshair'),
  attackMove: at(line('M16 3v7M16 22v7M3 16h7M22 16h7', AMBER) + line('M11 19l5-5 5 5', AMBER), 16, 16, 'crosshair'),
  shell: at(`<ellipse cx='16' cy='21' rx='11' ry='6' stroke='#0b1312' stroke-width='4.4'/><ellipse cx='16' cy='21' rx='11' ry='6' stroke='${RED}' stroke-width='2'/>` + line('M16 3v16M11.5 14.5l4.500 4.500 4.500-4.500', RED), 16, 21, 'crosshair'),
  patrol: at(line('M5 12h20M21 8l4 4-4 4M27 21H7M11 17l-4 4 4 4', GREEN), 16, 16, 'crosshair'),
  guard: at(line('M16 4l10 4v8c0 6-4 9-10 12C10 25 6 22 6 16V8z', MINT), 16, 16, 'crosshair'),
  repair: at(line('M16 6v20M6 16h20', MINT, 4), 16, 16, 'crosshair'),
  reclaim: at(line('M5 19v8h22v-8M16 4v14M10 13l6 6 6-6', MINT), 16, 16, 'crosshair'),
  capture: at(corners(MINT) + line('M13 23V9l8 3-8 3', MINT), 16, 16, 'crosshair'),
  rally: at(line('M9 28V4l16 6-16 6', AMBER), 9, 28, 'crosshair'),
  build: at(line('M16 4v24M4 16h24', AMBER, 1.6), 16, 16, 'crosshair'),
  blocked: at(`<circle cx='16' cy='16' r='10' stroke='#0b1312' stroke-width='4.4'/><circle cx='16' cy='16' r='10' stroke='${GREY}' stroke-width='2'/>` + line('M9.5 9.5l13 13', GREY), 16, 16, 'not-allowed'),
  ability: at(line('M16 2v9M16 21v9M2 16h9M21 16h9M7 7l5 5M20 20l5 5M25 7l-5 5M12 20l-5 5', AMBER), 16, 16, 'crosshair'),
  pan: at(line('M16 4v24M4 16h24', BONE) + line('M12 8l4-4 4 4M12 24l4 4 4-4M8 12l-4 4 4 4M24 12l4 4-4 4', BONE), 16, 16, 'grabbing'),
  turn: at(line('M5 19c0-5 5-9 11-9s11 4 11 9M16 15v9', BONE) + line('M3 14.5l2.5 5 5-3M29 14.5l-2.5 5-5-3', BONE), 16, 16, 'grabbing'),
};
