// PARCHMENT: an old owl at a writing desk, and the animals of the wood that help in the library.

import { anim, frame, part, runs, type Anim, type Layer, type Part } from '../engine.ts';
import { armsIn, STAND_X, STAND_Y, type Face, type Kit, type Stage } from '../mascot.ts';
import { cached, FLOOR_Y, paper, ROOM_H } from '../room.ts';
import type { Troupe } from '../troupe.ts';

// ---------- The owl ----------

const HEAD = part`
kk................kk
kNkk............kknk
kNNNkk..kkkk..kknnnk
.kNNNNkkNNnnkknnnnk.
..kNNNNNNNNnnnnnnk..
.kNNNNNNNNNnnnnnnnk.
.kNwwwwwNNnwwwwwnnk.
.kwwwwwwwNwwwwwwwnk.
.kwwwwwwwNwwwwwwwnk.
.kwwwwwwwNwwwwwwwnk.
.kwwwwwwwyrwwwwwwnk.
.kNwwwwwyyrrwwwwnnk.
.kNNNNNNyyrrnnnnnnk.
..kNNNNNNyrnnnnnnk..
...kkNNNNNnnnnnkk...`;
// Two round eyes behind spectacles, 16 x 4.
const pair = (...rows: string[]): Part => part(rows.map((r) => r.padEnd(8, '.') + r.padEnd(8, '.')).join('\n'));
const EYES: Record<Face, Part> = {
  open: pair('', '..kk', '..kk', ''),
  blink: pair('', '', '.kkkk', ''),
  down: pair('', '', '..kk', '..kk'),
  up: pair('..kk', '..kk', '', ''),
  right: pair('', '...kk', '...kk', ''),
  happy: pair('', '..kk', '.k..k', ''),
  alert: pair('.kkkk', '.kwwk', '.kwwk', '.kkkk'),
  x: pair('.k..k', '..kk', '..kk', '.k..k'),
  focus: pair('', '.kkkk', '..kk', ''),
  squint: pair('', '', '.kkk', ''),
};
const GLASSES = part`
..77777...77777..
.7.....777.....7.
.7.....7.7.....7.
.7.....7.7.....7.
.7.....7.7.....7.
..77777...77777..`;
const VEST = part`
...kNNNNNnnnnnk...
..k66kNwwwwnk55k..
..k666kwNwnk555k..
..k6666kwwk5555k..
..k6666ykky5555k..
..k66666k555554k..
..k66666k555554k..`;
const FEET = part`
..k6666yk555544k..
..kkkkkkkkkkkkkk..
...kNNNNNNnnnnk...
...kNNwNNnnwnnk...
....kNNNNnnnnk....
....kkkkkkkkkk....
...kyyyk..kyyrk...
...kkkkkk.kkkkkk..`;
const TAIL = part`
kNnk.
kNnk.
kNnnk
.kNnk
.kkk.`;

// A writing desk with drawers and turned legs.
const DESK = runs`
.k{38}.
kN{37}nk
kN{9}nN{15}nN{11}nk
k{40}
.kN{10}nkn{12}kN{10}nk.
.kNNNNkkNNNNnk............kNNNNkkNNNNnk.
.kNNNNyrNNNNnk............kNNNNyrNNNNnk.
.kn{11}k............kn{11}k.
.k{13}............k{13}.
..kNnk....kNnk............kNnk....kNnk..
..kNnk....kNnk............kNnk....kNnk..
..kkkk....kkkk............kkkk....kkkk..`;
const SCROLL = part`
kkkkkkkkkkkkkkkkkk
kwkww8w88w8wwwwkwk
k9kw88w8w8w88wwk9k
kkkkkkkkkkkkkkkkkk`;
const WET_INK = [part`k`, part`...k`, part`.......k`, part`.....k`];
const QUILL = [part`
....kk
...kwk
..kw9k
..k9k.
.kkk..
.k....`, part`
.....kk
....kwk
...kw9k
..kk9k.
..kk...
..k....`];
const LETTERS = part`
.k..kkk.k
k.k.k.kk.
kkk.kkk.k`;
const INKWELL = part`
..w...
.w9...
.wkkk.
kwBBbk
kbbbbk
.kkkk.`;
const SHINE = [part`
..`, part`
.w`];
const BOOK = part`
..kkkkkkkkkkkkk..
.kw66wwwkw8w88wk.
.kw66w8wkw88w8wk.
kww8w8wwkw8w8ww9k
k5555555k4444444k
.kkkkkkkkkkkkkkk.`;
const LEAF = [part`
.kk
kwk
kwk
kwk`, part`
kkk.
kwwk
.kwk`] as const;

// A command runs: the big screw press comes down on a page.
const PRESS = (down: number): Part => {
  const screw = ['.....kN88nk.....', '.....kN9nnk.....'];
  return [
    'kkkkkkkkkkkkkkkk',
    'kNNNNNNNNNNNnnnk',
    'kkkkkkkkkkkkkkkk',
    ...Array.from({ length: 4 + down * 2 }, (_, i) => `kNk${screw[i % 2].slice(3, 13)}knk`),
    'kNkkkkkkkkkkkknk',
    'kNkNNNNNNNNnnknk',
    'kNkkkkkkkkkkkknk',
    ...Array.from({ length: 4 - down * 2 }, () => 'kNk..........knk'),
    down ? 'kNkkkkkkkkkkkknk' : 'kNk.wwwwwwww.knk',
    'kkkkkkkkkkkkkkkk',
    'kNNNNNNNNNNNnnnk',
    'kNNkkkkkkkkkknnk',
    'kNNk........knnk',
    'kkkk........kkkk',
  ];
};
const BAR = part`
kkkkkkkk
kNNNNNNk
kkkkkkkk`;
const THUMP = part`
y......y
.y....y.`;

function print(s: Stage): Anim {
  const pose = (down: number, i: number) =>
    s.stand(down ? 'squint' : 'focus', {
      arms: (a) => ({ r: down ? [a.hold, 16, 11] : [a.outR, 16, 9] }),
      over: [[BAR, 26, down ? 17 : 14], down > 0 && i === 0 && [THUMP, 33, 27]],
      under: [[PRESS(down), 30, 13]],
    });
  return anim([pose(0, 0), pose(1, 0), pose(1, 1), pose(0, 1)], [3, 1, 3, 1]);
}

export const OWL: Kit = {
  head: (f) => [[HEAD, 0, 0], [EYES[f], 3, 6], [GLASSES, 1, 5]],
  torso: VEST,
  legs: FEET,
  back: [[TAIL, 0, 22]],
  arms: armsIn({ '6': 'N', '5': 'N', '4': 'n', w: 'N', '9': 'n', '8': 'n' }),
  desk: DESK,
  panel: (mode, i) => (mode === 'busy' || mode === 'text' ? [[QUILL[i % 2], 26 - (i % 3), -7]] : []),
  keys: [SCROLL, 15, 23],
  keyFlash: WET_INK,
  glyphs: LETTERS,
  cup: [INKWELL, 36, 18],
  steam: SHINE,
  book: BOOK,
  page: LEAF,
  shell: print,
};

// ---------- The animals of the wood ----------

const FOX = part`
..kkkkkk..
.k666665k.
k66666655k
k66666655k
k66666655k
kww6665wwk
.kwwkkwwk.
..kkkkkk..`;
const FOX_EARS = part`
.kk....kk.
k6wk..kw5k
k66kkkk55k`;
const BRUSH = part`
..kk
.k66
k666
k66k
kww.
.kk.`;
const LENS = [part`
.kkkk..
kBwBBk.
kwBBBk.
kBBBbk.
.kkkkk.
....kNk
.....kk`, part`
.kkkk..
kBBwBk.
kBwBBk.
kBBBbk.
.kkkkk.
....kNk
.....kk`] as const;
const BEAVER = part`
..kkkkkk..
.kNNNNNnk.
kNNNNNNNnk
kNNNNNNNnk
kNNNNNNNnk
kN22kk22nk
.k2kwwk2k.
..kkwwkk..`;
const ROUND_EARS = part`
kkk....kkk
kNnk..kNnk
.kkkkkkkk.`;
const FLAT_TAIL = part`
.kkk
k--k
k--k
k--k
.kk.`;
const PLAN = [part`
kkkkkkkkkk
kwwwwwwwwk
kw8888wwwk
kw8ww8w8wk
kw8888888k
kwwwwwwwwk
kkkkkkkkkk`, part`
kkkkkkkkkk
kwwwwwww6k
kw8888w6wk
kw8ww86wwk
kw8888888k
kwwwwwwwwk
kkkkkkkkkk`] as const;
const BADGER = part`
..kkkkkk..
.kwk--kwk.
kwk-ww-kwk
kwk-ww-kwk
kwk-ww-kwk
kwwwwwwwwk
.kwwkkwwk.
..kkkkkk..`;
const APRON = part`
...kkkkkk...
..k8NNNN7k..
.k8kNNNNk7k.
.k8kNNNNk7k.
.kwkNNNNkwk.
..kkNNNNkk..
...kNNNNk...
...k77k77k..
...kkk.kkk..`;
const HAMMER = [part`
kkkkkk
k9988k
k9887k
kkNkkk
.kNk..
.kNk..
.kkk..`, part`
.kkkkk
.k998k
k9887k
.kNkk.
kNk...
kNk...
kkk...`] as const;
const MOUSE = part`
..kkkkkk..
.k999988k.
k99999988k
k99999988k
k99999988k
k99966988k
.k99kk88k.
..kkkkkk..`;
const BIG_EARS = part`
.kkk....kkk.
k999k..k988k
k966k..k668k
k999kkkk888k
.kk......kk.`;
const FOLIO = part`
kkkkkkkkkk
kw88wkw8wk
kwww8k88wk
kw8wwkw8wk
kBBBBkbbbk
kkkkkkkkkk`;
const SPINES = part`
..k.k.k.k.k.
.kNkNkNkNknk
kNNNNNNNNnnk
.kNNNNNNnnk.
kNNkkkkkknnk
.kNk....knk.
kNk......knk`;
const LAMP = [part`
..kk..
.k..k.
kkkkkk
kryyrk
kyywyk
kkkkkk`, part`
..kk..
.k..k.
kkkkkk
kyrryk
krwyyk
kkkkkk`] as const;
const LONG_EARS = part`
.kk....kk.
k33k..k32k
k36k..k62k
k36k..k62k
k33kkkk22k`;
const CARROT = [part`
.G.G.
kGGGk
krrrk
krrk.
.krk.
.kk..`, part`
..G.G
.kGGG
.krrr
.krrk
krrk.
.kk..`] as const;
const FROG = part`
.kkkkkkkk.
kGGGGGGGgk
kGGGGGGGgk
kGGGGGGGgk
kGGGGGGGgk
kGkkkkkkgk
.kyyyyyyk.
..kkkkkk..`;
const POP_EYES = part`
.kkk..kkk.
kwwwkkwwwk
kwkwGGwkwk
kwwwGGwwwk`;
const NET = [part`
kkkkk
kw9wk
k9w9k
.kkk.
..kNk
..kNk
...kk`, part`
.kkkkk
.kw9wk
.k9w9k
..kkk.
.kNk..
.kNk..
.kk...`] as const;

export const WOOD: Troupe = {
  looks: {
    scout: { A: 'G', D: 'g', P: 'n', head: FOX, skin: { '3': '6', '2': '6', '1': '5' }, hair: [[FOX_EARS, 3, 3]], back: [[BRUSH, 12, 13]], job: { hold: LENS, at: [6, 13], sway: 2 } },
    architect: { A: 'B', D: 'b', P: 'n', head: BEAVER, skin: { '3': 'N', '2': 'N', '1': 'n' }, hair: [[ROUND_EARS, 3, 3]], back: [[FLAT_TAIL, 12, 15]], job: { hold: PLAN, at: [3, 15] } },
    engineer: { A: '8', D: '7', P: '7', head: BADGER, eyes: { k: 'w' }, skin: { '3': 'w', '2': '9', '1': '8' }, hair: [[ROUND_EARS, 3, 3]], body: APRON, job: { tool: HAMMER, at: [10, 2], sway: 0 } },
    librarian: { A: '6', D: '5', P: '5', head: MOUSE, skin: { '3': '9', '2': '9', '1': '8' }, hair: [[BIG_EARS, 2, 2]], job: { hold: [FOLIO, FOLIO], at: [3, 16] } },
  },
  crew: [
    { A: 'N', D: 'n', P: 'n', hair: [[SPINES, 2, 2]], job: { hold: LAMP, at: [8, 13], sway: 2 } },
    { A: 'B', D: 'b', P: 'b', hair: [[LONG_EARS, 3, 1]], job: { hold: CARROT, at: [7, 13] } },
    { A: '6', D: '5', P: 'g', head: FROG, noFace: true, skin: { '3': 'G', '2': 'G', '1': 'g' }, hair: [[POP_EYES, 3, 3]], job: { tool: NET, at: [10, 1], sway: 0 } },
  ],
};

// ---------- The library ----------

const WINDOW = (i: number): Part =>
  [
    '.....kkkkkk.....',
    '...kkBBBBBBkk...',
    '..kBBBwwBkBBBk..',
    '.kBBBwwwwkBBBBk.',
    '.kkkkkkkkkkkkkk.',
    'kBBBBBBBBkBBBBBk',
    'kBBBBBBBBkByyBBk',
    'kBBBBBBBBkByyBBk',
    'kkkkkkkkkkkkkkkk',
    'kBBBBBBBBkBBBBBk',
    'kBBGGGBBBkBGGGBk',
    'kGGGGGGGGkGGGGGk',
    'kkkkkkkkkkkkkkkk',
  ].map((r, y) => {
    // A bird crosses the panes.
    const bx = i * 2 - 2;
    const wing = i % 2 ? ['k.k', '.k.'] : ['...', 'kkk'];
    return y === 5 || y === 6 ? [...r].map((c, x) => (x - bx >= 0 && x - bx < 3 && wing[y - 5][x - bx] === 'k' && c === 'B' ? 'k' : c)).join('') : r;
  });
const CANDLE = [part`
..y..
.yry.
..w..
.kwk.
.kwk.
kkkkk`, part`
.y...
.ryy.
..w..
.kwk.
.kwk.
kkkkk`];

export const library = cached((w) => {
  const books = ['6', '5', 'B', 'b', 'G', 'g', 'N', '4', 'y', '8'];
  const noise = (n: number) => Math.abs((Math.sin(n * 57.3) * 7919.7) % 1);
  const cases: [number, number][] = [];
  for (let x = 72; x + 30 <= w; x += 56) cases.push([x, 32]);
  const base = paper(w, (x, y) => {
    if (y >= FLOOR_Y) {
      const d = y - FLOOR_Y;
      const lean = Math.round(((x - w / 2) * (d + 6)) / 24);
      return d === 0 ? 'n' : (x - Math.round(w / 2) - lean + 1200) % 11 === 0 ? 'n' : d % 6 === 5 && (x + d * 13) % 22 < 11 ? 'n' : '-';
    }
    const c = cases.find(([a, b]) => x >= a && x < a + b);
    if (c && y >= 2) {
      const dx = x - c[0];
      if (dx === 0 || dx === c[1] - 1 || y === 2) return 'k';
      if (dx === 1 || dx === c[1] - 2) return 'N';
      const shelf = (y - 3) % 7;
      if (shelf === 6) return 'N';
      if (shelf === 5) return 'k';
      const n = noise(Math.floor(dx / 2) * 3 + Math.floor((y - 3) / 7) * 40 + c[0]);
      if (n > 0.93 || (shelf === 0 && n < 0.45)) return 'n';
      return dx % 2 && shelf === 2 ? 'y' : books[Math.floor(n * 97) % books.length];
    }
    if (y >= FLOOR_Y - 2) return y === FLOOR_Y - 1 ? 'k' : 'N';
    return y < 2 ? 'N' : y === 2 ? 'n' : (x + y * 4) % 16 === 0 || (x - y * 4 + 400) % 16 === 0 ? 'Z' : 'z';
  });
  const windows = [52, 108, 164].filter((x) => x < w - 14);
  return anim(
    Array.from({ length: 10 }, (_, i) =>
      frame(w, ROOM_H, [[base, 0, 0], ...windows.map((x, n): Layer => [WINDOW(n ? -9 : i), x - (n ? 3 : 0), 5]), [CANDLE[i % 2], 4, 17]]),
    ),
    3,
  );
});
