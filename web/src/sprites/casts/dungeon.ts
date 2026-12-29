// DUNGEON: a wizard at a stone altar, and a party of adventurers in a hall lit by torches.

import { anim, frame, part, runs, type Anim, type Layer } from '../engine.ts';
import { armsIn, STAND_X, STAND_Y, type Kit, type Stage } from '../mascot.ts';
import { cached, FLOOR_Y, paper, ROOM_H } from '../room.ts';
import type { Troupe } from '../troupe.ts';
import { faces } from './face.ts';

// ---------- The wizard ----------

const HAT = part`
..........kkk.......
.........kbbbkk.....
........kbBbbbbk....
.......kbBbbkkk.....
.......kbBbyk.......
......kbBbbbbk......
.....kbBBbbybbk.....
.....kyyryyryyk.....
.kkkkbbBBbbbbbbkkkk.
kbBBBBBBBbbbbbbbbbbk
.kkkkkkkkkkkkkkkkkk.`;
const BEARD = part`
.k333333322222k.
kw333333322222wk
kw333333322222wk
kwww33332222wwwk
kwwwwwkkkwwww99k
.kwwwwwwwwww99k.
.kwwwwwwwww999k.
..kwwwwwww999k..
..kwwwwwww99k...
...kwwwww99k....
....kwwww9k.....
.....kww9k......
......kkk.......`;
const FACE = faces('k', 'w', '.');
const ROBE = part`
....kkbbbbbbkk....
..kkBBbbbbbbbbkk..
..kBBbbbbbbbbbbk..
..kBBbbbbbbbbbbk..
..kBBbbbbbbbbbbk..
..kBbbbbbbbbbbbk..
..kyyyyyrryyyyyk..`;
const SKIRT = part`
..kBBbbbbbbbbbbk..
..kBBbbbbbbbbbbk..
..kBBbbBbbbbbbbk..
.kBBbbbBbbbbbbbbk.
.kBBbbbBbbbbybbbk.
.kBBbbbbbbbbbbbbk.
.kyyyyyyyyyyyyyyk.
.kkknnkkkkknnkkkk.`;

// A stone altar, its runes, a skull and a candle.
const ALTAR = runs`
..k{36}..
.k9{20}8{15}7k.
k9{37}8k
k8{37}7k
.k{38}.
..k9{5}8{3}k9{7}8{4}k9{7}8{5}7k..
..k8{8}k8{11}k8{12}7k..
..k8{7}7k8{10}7k8{11}77k..
..k{36}..
.k9{12}8k9{9}8k8{9}77k.
.k8{12}7k8{9}7k7{10}-k.
.k{38}.`;
const RUNES = [part`
y.....r.....y
.y...rrr...y.`, part`
r.....y.....r
.r...yyy...r.`, part`
y.....y.....r
.r...ryr...y.`];
const DARK_RUNES = part`
7.....7.....7
.7...777...7.`;
const SKULL = part`
.kkkk.
kwwwwk
kkwkwk
kwwwwk
.kwkk.`;
const TOME = part`
.kkkkkkkkkkkkkkkk.
kwww8wwwwkwww8ww9k
krrrrrrrrkrrrrrrrk
.kkkkkkkkkkkkkkkk.`;
const TOME_FLASH = [part`..y`, part`....r`, part`.y`, part`.....y`];
const SPARKS = part`
.y...B...
yyy.BBB.r
.y...B...`;
const POTION = part`
..kk..
..nn..
.kGgk.
kGwGgk
.kkkk.`;
const FIZZ = [part`
..
.G
G.
..`, part`
G.
..
.G
..`];
const OPEN_BOOK = part`
..kkkkkkkkkkkkk..
.kwrrwwwkw99ww9k.
.kw8w88wkw8w89wk.
kww88w8wkw88w8w9k
krrrrrrrkrrrrrrrk
.kkkkkkkkkkkkkkk.`;
const LEAF = [part`
.kk
kwk
kwk
kwk`, part`
kkk.
kwwk
.kwk`] as const;

// A command runs: lightning from the staff into the cauldron.
const CAULDRON = part`
.kkkkkkkkkkkkk.
k9GGGgGGGGgGG7k
.kkkkkkkkkkkkk.
.k88877777777k.
k9887777777777k
k9877777777777k
k8877777777777k
.k87777777777k.
..kk7777777kk..
..k.kkkkkkk.k..`;
const FIRE = [part`
..r.r..r...
.ryr.ryr.r.
ryyyryyyryr`, part`
.r...r..r..
ryr.ryr.yr.
yyyryyyyryr`];
const FOAM = [part`
...G.....g...
.g....G......
...G....GG...`, part`
.....g......G
..G.....G....
....GG....g..`];
const STAFF = part`
.kkk.
kBwBk
kBBbk
.kkk.
.knk.
.kNk.
.kNk.
.kNk.
.kNk.
.kNk.
.kNk.
.kNk.
.kNk.
.kNk.
.kNk.
.kNk.
.knk.
..k..`;
const BOLT = [part`
w......
ww.....
.yw....
..ww...
.ww....
..yw...
...ww..
....w..`, part`
.w.....
.ww....
..y....
.ww....
..ww...
...yw..
..ww...
...w...`];
const FLARE = part`
..w..
.wyw.
wyyyw
.wyw.
..w..`;

function brew(s: Stage): Anim {
  const pose = (zap: number, i: number) =>
    s.stand(zap ? 'squint' : 'focus', {
      arms: (a) => ({ r: [zap ? a.outR : a.upR, 16, 9] }),
      over: [[STAFF, STAND_X + (zap ? 19 : 17), STAND_Y + (zap ? 0 : 1)], zap > 0 && [BOLT[zap - 1], STAND_X + 23, STAND_Y + 3], zap > 0 && [FLARE, STAND_X + 19, STAND_Y - 1], [FOAM[i], 32, zap ? 16 : 18]],
      under: [[CAULDRON, 31, 21], [FIRE[i], 33, 31]],
    });
  return anim([pose(0, 0), pose(0, 1), pose(1, 0), pose(2, 1)], [2, 2, 1, 1]);
}

// The web: far places in a crystal ball.
const ORB = part`
....kkkkk....
..kkBBBBBkk..
.kBwwBBBBBbk.
.kBwBBBBBBbk.
kBwBBBBBBBbbk
kBBBBBBBBBbbk
kBBBBBBBBbbbk
.kBBBBBBbbbk.
.kbBBBBbbbbk.
..kkbbbbbkk..
.kyykkkkkyyk.
.kyyyrryyyyk.
..kkkkkkkkk..
....k98k.....
....k98k.....
....k98k.....
...k9887k....
..k998877k...
..kkkkkkkk...`;
const VISION = [part`
...w...
.w...y.
...y...
y....w.`, part`
.w...y.
...y...
y....w.
...w...`, part`
...y..w
w....y.
..w....
....y..`];
const REACH = part`
.kkkkk...
kbbb33kk.
kbbbb332k
.kkkkkkk.`;

function scry(s: Stage): Anim {
  const look = (i: number, dy: number) =>
    s.stand(i === 3 ? 'squint' : 'right', {
      arms: () => ({ r: [REACH, 15, 13 - dy] }),
      over: [[VISION[i % 3], 32, 15]],
      under: [[ORB, 29, 13]],
      dy,
      x: 5,
    });
  return anim([look(0, 0), look(1, 0), look(2, 1), look(3, 1), look(1, 0)], [3, 3, 3, 1, 3]);
}

export const WIZARD: Kit = {
  head: (f) => [[BEARD, 2, 8], [HAT, 0, -2], [FACE[f], 5, 8]],
  torso: ROBE,
  legs: SKIRT,
  arms: armsIn({ '6': 'B', '5': 'b', '4': 'b', w: '3', '9': '2', '8': '1' }),
  desk: ALTAR,
  panel: (mode, i) => [
    [mode === 'off' ? DARK_RUNES : RUNES[mode === 'alarm' ? 1 : i % 3], 13, 6],
    [SKULL, 1, -3],
  ],
  keys: [TOME, 15, 23],
  keyFlash: TOME_FLASH,
  glyphs: SPARKS,
  cup: [POTION, 36, 20],
  steam: FIZZ,
  book: OPEN_BOOK,
  page: LEAF,
  shell: brew,
  web: scry,
};

// ---------- The party ----------

const HOOD = part`
.....kkk....
...kkGGGk...
..kGGGGggk..
.kGGkkkkggk.
.kGk....kgk.
.kGk....kgk.
.kGk....kgk.
.kGGk..kggk.
.kGGGkkgggk.
..kkkkkkkk..`;
const LANTERN = [part`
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
const LONG_HAIR = part`
..kkkkkk..
.kyyyyyyk.
kyyyyyyryk
kyykkkkryk
kyk....krk
kyk....krk
kyk....krk
kyk....krk
kyyk..krrk
.kk....kk.`;
const MAP = [part`
kkkkkkkkkk
k3w3w3w32k
kwwNwwgw3k
k3wwNwww2k
kwrwwNgw3k
k23232322k
kkkkkkkkkk`, part`
kkkkkkkkkk
k3w3w3w32k
kwwNwwgw3k
k3wwNwww2k
kwwwwNrw3k
k23232322k
kkkkkkkkkk`] as const;
const HORNS = part`
kk..........kk
kwk.kkkkkk.kwk
kw9k999988k9wk
.kkk999888kkk.
..k99998888k..
..kkkkkkkkkk..`;
const RED_BEARD = part`
kr......rk
krrrkkrrrk
krrrrrrrrk
.krrrrrrk.
..krrrrk..
...kkkk...`;
const HAMMER = [part`
kkkkkk
k9998k
k9887k
kkNkkk
.kNk..
.kNk..
.kkk..`, part`
kkkkk..
k998k..
k9887k.
.k87Nk.
..kkkNk
....kkk`] as const;
const TONSURE = part`
...kkkk...
.kk3333kk.
kNN3333nnk
kNkkkkkknk
kk......kk`;
const HOLY_BOOK = part`
kkkkkkkkkk
kwrwwkwwwk
kw88wkw88k
kww8wkw8wk
krrrrkrrrk
kkkkkkkkkk`;
const GOBLIN_EARS = part`
kk..........kk
kGkk......kkgk
.kGGk....kggk.
..kkk....kkk..`;
const GOBLIN_NOSE = part`
kGk
kgk
.k.`;
const DAGGER = [part`
...kk
..k9k
.k9k.
k8k..
kNkk.
.kk..`, part`
....k
...kk
..k9k
kk9k.
kNk..
.kk..`] as const;
const SKULL_HEAD = part`
..kkkkkk..
.kwwwwwwk.
kwwwwwww9k
kwkkwwkk9k
kwkkwwkk9k
kwwwkkw99k
.kwkwkw9k.
..kkkkkk..`;
const RIBS = part`
...kkkkkk...
..kwwwwwwk..
.kwkkwwkkwk.
.kwkwwwwkwk.
.kwkkwwkkwk.
..kkkwwkkk..
...kwkkwk...
...kwk.kwk..
...kkk.kkk..`;
const BONE_LEGS = [part`
...kwkkkwk..
..kwk..kwk..
..kkk...kkk.`, part`
....kwkwk...
....kwkwk...
....kkkkk...`] as const;
const BONE = [part`
.kk..kk.
kwwkkwwk
.kwwwwk.
kwwkkwwk
.kk..kk.`, part`
.kk.kk..
kwwkwwk.
kwwwwwwk
.kwwkwwk
..kk.kk.`] as const;
const HELM = part`
....krrk..
...krrrrk.
..kkkrrkk.
.k999988k.
k99999988k
k99999988k
kkkkkkkkkk
k9k8k8k87k
k99999887k
.k999887k.
..kkkkkk..`;
const SHIELD = [part`
kkkkkkkk
krrryrrk
krryyyrk
krrryrrk
krrryrrk
.krrrrk.
..kkkk..`, part`
kkkkkkkk
krwryrrk
krryyyrk
krrryrrk
krrryrrk
.krrrrk.
..kkkk..`] as const;
const CLOAK = part`
..kkkkkkkk..
.kggggggggk.
.kggggggggk.
.kggggggggk.
kggggggggggk
kggggggggggk
.kkkkkkkkkk.`;
const GREEN = { '3': 'G', '2': 'G', '1': 'g' };

export const PARTY: Troupe = {
  looks: {
    scout: { A: 'G', D: 'g', P: 'n', hair: [[HOOD, 2, 1]], back: [[CLOAK, 2, 13]], job: { hold: LANTERN, at: [9, 13], sway: 2 } },
    architect: { A: 'B', D: 'b', P: 'n', hair: [[LONG_HAIR, 3, 3]], job: { hold: MAP, at: [3, 15] } },
    engineer: { A: '6', D: '5', P: 'n', hair: [[HORNS, 1, 1], [RED_BEARD, 3, 10]], job: { tool: HAMMER, at: [11, 2], sway: 1 } },
    librarian: { A: 'N', D: 'n', P: 'n', hair: [[TONSURE, 3, 3]], job: { hold: [HOLY_BOOK, HOLY_BOOK], at: [3, 16] } },
  },
  crew: [
    { A: '6', D: '5', P: 'n', skin: GREEN, eyes: { k: 'r' }, hair: [[GOBLIN_EARS, 1, 5], [GOBLIN_NOSE, 6, 10]], job: { hold: DAGGER, at: [9, 12], sway: 3 } },
    { A: 'w', D: '9', P: 'w', skin: { '3': 'w', '2': 'w', '1': '9' }, head: SKULL_HEAD, noFace: true, hair: [], body: RIBS, legs: BONE_LEGS, job: { hold: BONE, at: [5, 15] } },
    { A: '9', D: '8', P: '7', skin: { '3': '9', '2': '8', '1': '7' }, hair: [[HELM, 3, 2]], noFace: true, job: { hold: SHIELD, at: [2, 14] } },
  ],
};

// ---------- The hall ----------

const FLAME = [part`
..r..
.ryr.
.ryyr
ryywr
.ryr.`, part`
...r.
.rr..
.ryr.
rywyr
.ryr.`, part`
.r...
..r..
ryyr.
rywyr
.ryr.`];
const SCONCE = part`
kkkkk
kN8nk
.kNk.
.kNk.
..k..`;
const GLOW = part`
....-----....
..---------..
.-----------.
-------------
-------------
-------------
.-----------.
..---------..
....-----....`;
const BANNER = part`
kkkkkkkkkkk
k6666y5555k
k666yyy555k
k66yyyyy55k
k666yyy555k
k6666y5555k
k6666y5555k
k66kk55k55k
k6k..kk.k5k
kk.......kk`;
const BARS = part`
...kkkkkk...
.kk888888kk.
k88bbbbbb77k
k8bbbkbbbb7k
k8bbbkbwwb7k
k8bbbkwwwb7k
k8kkkkkkkk7k
k8bwbkbbbb7k
k8bbbkbbbb7k
k8bbbkbbbb7k
kkkkkkkkkkkk`;

export const hall = cached((w) => {
  const base = paper(w, (x, y) => {
    if (y === 0 || y === 3 || y === FLOOR_Y - 1) return 'k';
    if (y < 3) return x % 16 === 0 ? 'k' : 'Z';
    if (y < FLOOR_Y - 1) {
      // Blocks of stone, 14 x 5, every second row moved by half a block; a lit upper edge.
      const r = Math.floor((y - 4) / 5);
      const col = (x + (r % 2) * 7) % 14;
      if ((y - 4) % 5 === 4 || col === 13) return 'k';
      return (y - 4) % 5 === 0 ? '-' : (x * 7 + r * 5) % 41 === 0 ? 'z' : 'Z';
    }
    const d = y - FLOOR_Y;
    const lean = Math.round(((x - w / 2) * (d + 6)) / 24);
    return d % 4 === 3 || (x - Math.round(w / 2) - lean + 1200) % 14 === 0 ? 'k' : (x * 3 + d * 11) % 37 === 0 ? '-' : 'Z';
  });
  const torches = [54, 98, 142, 186].filter((x) => x < w - 8);
  const flags = [68, 156].filter((x) => x < w - 14);
  const bars = [116].filter((x) => x < w - 14);
  return anim(
    [0, 1, 2, 1].map((i, n) =>
      frame(w, ROOM_H, [
        [base, 0, 0],
        ...bars.map((x): Layer => [BARS, x, 5]),
        ...flags.map((x): Layer => [BANNER, x, 5]),
        ...torches.flatMap((x): Layer[] => [n % 2 ? null : [GLOW, x - 4, 2], [SCONCE, x, 9], [FLAME[i], x, 4]]),
      ]),
    ),
    2,
  );
});
