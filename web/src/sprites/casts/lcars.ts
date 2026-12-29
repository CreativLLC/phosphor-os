// LCARS: a three-eyed officer at the console of a ship, a crew from many worlds, and the stars that fly past.

import { anim, frame, part, runs, type Anim, type Layer, type Part } from '../engine.ts';
import { armsIn, STAND_X, STAND_Y, type Face, type Kit, type Stage } from '../mascot.ts';
import { cached, FLOOR_Y, paper, ROOM_H } from '../room.ts';
import type { Troupe } from '../troupe.ts';

// ---------- The officer ----------

const HEAD = part`
.kk..............kk.
kGGk....kkkk....kGgk
kGgk.kkkGGGgkkk.kGgk
.kkkkGGGGGGGgggkkkk.
...kGGGGGGGGGgggk...
..kGGGGGGGGGGGgggk..
..kGGGGGGGGGGGgggk..
..kGGGGGGGGGGGgggk..
..kGGGGGGGGGGGgggk..
..kGGGGGGGGGGGgggk..
...kGGGGGGGGGgggk...
....kGGGGGGGgggk....
.....kkGGGgggkk.....
.......kGGggk.......`;
// Three eyes in a row, 14 x 7: the middle one is larger.
const EYES: Record<Face, Part> = {
  open: part`
.....wwww.....
.www.wkkw.www.
.wkw.wkkw.wkw.
.www.wwww.www.
..............
......kkk.....`,
  blink: part`
..............
..............
.kkk.kkkk.kkk.
..............
..............
......kkk.....`,
  down: part`
.....wwww.....
.www.wwww.www.
.www.wkkw.www.
.wkw.wkkw.wkw.
..............
......kk......`,
  up: part`
.....wkkw.....
.wkw.wkkw.wkw.
.www.wwww.www.
.www.wwww.www.
..............
.......kk.....`,
  right: part`
.....wwww.....
.www.wwkk.www.
.wwk.wwkk.wwk.
.www.wwww.www.
..............
.......kkk....`,
  happy: part`
..............
..k...kk...k..
.k.k.k..k.k.k.
..............
....k....k....
.....kkkk.....`,
  alert: part`
.www.wwww.www.
.wkw.wkkw.wkw.
.wkw.wkkw.wkw.
.www.wwww.www.
......kk......
......kk......`,
  x: part`
..............
.k.k.k..k.k.k.
..k...kk...k..
.k.k.k..k.k.k.
..............
.....kkkk.....`,
  focus: part`
..............
.kkk.kkkk.kkk.
.wkw.wkkw.wkw.
.....wwww.....
..............
.....kkkk.....`,
  squint: part`
..............
.kk........kk.
...k.kkkk.k...
..............
..............
......kk......`,
};
const UNIFORM = part`
....kk666655kk....
..kk6666y6555kkk..
..k66666665555kk..
..kkk--------kkk..
..k---99------kk..
..k-----------kk..
..k-----------kk..`;
const SUIT = part`
...k----------k...
...k----kk----k...
...k---k..k---k...
...k---k..k---k...
...k---k..k---k...
..k7777k..k7777k..
.k77777k..k77777k.
.kkkkkkk..kkkkkkk.`;

// The console: a black board with panels of color, on a curved foot.
const CONSOLE = runs`
..k{36}..
.k9{35}8k.
ko{38}k
ko55555o666666666oBBBBBBo999999o66666ook
ko{38}k
.k55o6666o999o{18}BBBo55ok.
.k55o6666o999o{18}BBBo55ok.
.k55oooooo999o{18}BBBooook.
..k5ooooooooo{19}ooooook..
...k5555555555556666666666666666666k....
....k{31}.....
.....k7{28}k.....`;
const SCREEN = [part`
.B...G....G....B
BBB.GGG.GGGG.BBB`, part`
B...G....G....B.
BB.GGG.GGGG.BBBB`, part`
...G....G....B..
B.GGG.GGGG.BBBBB`];
const SCREEN_OFF = part`
................
bbbbbbbbbbbbbbbb`;
const SCREEN_ERR = [part`
r.r.r.r.r.r.r.r.
.r.r.r.r.r.r.r.r`, part`
.r.r.r.r.r.r.r.r
r.r.r.r.r.r.r.r.`];
const TOUCH = part`
kkkkkkkkkkkkkkkkkk
k666o55oBBBo99o66k
kBBo999o55o666oBBk
kkkkkkkkkkkkkkkkkk`;
const TAPS = [part`ww`, part`.....ww`, part`.........ww`, part`......w`];
const BARS = part`
666.BB...
.55555.99
BB..666..`;
const TEA = part`
kkkk..
kBBkk.
kB9k9k
kB9kk.
kkkk..`;
const STEAM = [part`
.9
9.
.9
..`, part`
9.
.9
9.
..`];
const TABLET = part`
.kkkkkkkkkkkkkkk.
k666o5555ooBBB66k
k6oooooooooooo66k
k6o999oBBBBooo55k
k6oooooooooooo55k
.kkkkkkkkkkkkkkk.`;
const FLICK = [part`
.66
6..
6..
.66`, part`
BB..
..B.
BB..`] as const;

// A command runs: the core of the engine gets a tune-up.
const CORE = (i: number): Part => {
  const row = (y: number) => ((y + i) % 4 < 2 ? 'kbBwwwBbk' : 'kkbBBBbkk');
  return [
    '.kkkkkkkkkkk.',
    'k99999888877k',
    '.kkkkkkkkkkk.',
    ...Array.from({ length: 17 }, (_, y) => (y === 8 ? 'k99888888887k'.slice(0, 13) : `..${row(y < 8 ? y : 20 - y)}..`)),
    '.kkkkkkkkkkk.',
    'k99999888877k',
    'kkkkkkkkkkkkk',
  ];
};
const PROBE = part`
.kkkk....
kwBBkkk..
kbBBk88kk
.kkkkk88k`;
const RAYS = [part`
w.w
.c.
w.w`, part`
.w.
wcw
.w.`];

function tune(s: Stage): Anim {
  const pose = (i: number, dy = 0) =>
    s.stand(i % 4 === 3 ? 'squint' : 'focus', { arms: (a) => ({ r: [a.hold, 16, 12 - dy] }), over: [[PROBE.map((r) => [...r].reverse().join('')), STAND_X + 18, STAND_Y + 9 - dy], [RAYS[i % 2], 32, STAND_Y + 9 - dy]], under: [[CORE(i), 33, 11]], dy });
  return anim([pose(0), pose(1), pose(2, 1), pose(3, 1)], 1);
}

// The web: a world of light over a plate.
const WORLD = [part`
...BBBBBB...
..BGGBBbbB..
.BGGGGBBbbB.
BBGGGBBBBbbB
BBBGGBBBGGbB
BBBBGBBGGGbB
BBBBBBBGGbbB
.BBBBBBBGbB.
..BBGBBBbB..
...BBBBBB...`, part`
...BBBBBB...
..BBBGGBbB..
.BBBGGGGbbB.
BGBBGGGBBbbB
BGGBBGGBBBbB
BGGGBBGBBBbB
BGGBBBBBBbbB
.BGBBBBBBbB.
..BBBBGBbB..
...BBBBBB...`, part`
...BBBBBB...
..BBBBBGbB..
.BBBBBGGGbB.
BBGGBBGGGbbB
BGGGGBBGGBbB
BGGGGGBBGBbB
BBGGGBBBBbbB
.BBGBBBBBbB.
..BBBBBBbB..
...BBBBBB...`];
const PLATE = part`
.B..........B.
..B..B..B..B..
...B.B..B.B...
.kkkkkkkkkkkk.
k999999888887k
kkkkkkkkkkkkkk
..k98888887k..
..k98888887k..
.k9988888877k.
.kkkkkkkkkkkk.`;

function scan(s: Stage): Anim {
  const pose = (i: number, dy = 0) => s.stand('right', { arms: (a) => ({ r: [a.hold, 16, 12 - dy] }), over: [[WORLD[i], 30, 9]], under: [[PLATE, 29, 22]], dy, x: 5 });
  return anim([pose(0), pose(1), pose(2, 1), pose(0, 1), pose(1), pose(2)], 3);
}

export const OFFICER: Kit = {
  head: (f) => [[HEAD, 0, 1], [EYES[f], 3, 6]],
  torso: UNIFORM,
  legs: SUIT,
  arms: armsIn({ '6': '6', '5': '-', '4': '-', w: 'G', '9': 'g', '8': 'g' }),
  desk: CONSOLE,
  panel: (mode, i) => [[mode === 'alarm' ? SCREEN_ERR[i % 2] : mode === 'off' ? SCREEN_OFF : SCREEN[i % 3], 14, 5]],
  keys: [TOUCH, 15, 23],
  keyFlash: TAPS,
  glyphs: BARS,
  cup: [TEA, 36, 19],
  steam: STEAM,
  book: TABLET,
  page: FLICK,
  shell: tune,
  web: scan,
};

// ---------- The crew of many worlds ----------

const FEELERS = part`
.kk....kk.
kBBk..kBbk
.kbk..kbk.
..kk..kk..`;
const WHITE_HAIR = part`
.kwwwww9k.
kwwwwww99k
kwk....k9k`;
const TRICORDER = [part`
kkkkkk
k6666k
kGooGk
koGGok
k8888k
kkkkkk`, part`
kkkkkk
k6666k
koGGok
kGooGk
k8888k
kkkkkk`] as const;
const ROCK = part`
.kkkkkkkk.
kNNNNNNnnk
kNnNNNnNnk
kNNNNNNNnk
kNNNNNNNnk
kNNNNnNnnk
kNnNNNnnnk
.kkkkkkkk.`;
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
const EARS = part`
kk........kk
k3k......k2k
.kk......kk.`;
const BOWL_CUT = part`
..kkkkkk..
.k------k.
k--------k
k--------k
kkkkkkkkkk`;
const PAD = [part`
kkkkkkkk
k66oBBok
koooooGk
k99o55ok
kkkkkkkk`, part`
kkkkkkkk
k66oBBok
kGoooook
k99o55ok
kkkkkkkk`] as const;
const PETALS = part`
...kk..kk...
..kccckcck..
.kcckcckCck.
.kkcccccCkk.
kcckkkkkkCck
kcck....kCck
.kk......kk.
kcck....kCck
.kkkk..kkkk.`;
const FLASK = [part`
.kkkk.
..kk..
..99..
.k..k.
kGGGGk
kGGwGk
.kkkk.`, part`
.kkkk.
..kk..
..99..
.kw.k.
kGGGGk
kGwGGk
.kkkk.`] as const;
const TIN = part`
.kkkkkkkk.
kyyyyyyrrk
kyyyyyyrrk
kyyyyyyrrk
kyyyyyyrrk
kyyyyyyrrk
kykykykrrk
.kkkkkkkk.`;
const BULB = part`
..kk..
.kBwk.
.kBBk.
..kk..`;
const JELLY = part`
..kkkkkk..
.kcccccck.
kcwccccCck
kccccccCCk
kccccccCCk
kccccccCCk
kCkCkCkCkk
.k.k.k.kk.`;
const FIN = part`
....kk....
...kBBk...
..kBBBBk..
.kBBBBbbk.`;
const SPYGLASS = [part`
kkkk...
k99Bkk.
k988BBk
k99Bkk.
kkkk...`, part`
.kkkk..
.k99Bkk
.k988Bk
.k99Bkk
.kkkk..`] as const;
const BLUE = { '3': 'B', '2': 'B', '1': 'b' };

export const WORLDS: Troupe = {
  looks: {
    scout: { A: 'B', D: 'b', P: '-', skin: BLUE, hair: [[FEELERS, 3, 1], [WHITE_HAIR, 3, 4]], job: { hold: TRICORDER, at: [5, 14] } },
    architect: { A: '6', D: '5', P: '-', hair: [[EARS, 2, 7], [BOWL_CUT, 3, 3]], job: { hold: PAD, at: [4, 15] } },
    engineer: { A: '5', D: '4', P: '-', head: ROCK, skin: { '3': 'N', '2': 'n', '1': 'n' }, hair: [], job: { tool: HAMMER, at: [10, 2], sway: 0 } },
    librarian: { A: 'G', D: 'g', P: 'g', skin: { '3': 'G', '2': 'G', '1': 'g' }, hair: [[PETALS, 2, 2]], job: { hold: FLASK, at: [5, 13] } },
  },
  crew: [
    { A: '9', D: '8', P: '7', head: TIN, skin: { '3': 'y', '2': 'y', '1': 'r' }, hair: [[BULB, 5, 2]], job: { hold: PAD, at: [4, 15] } },
    { A: '6', D: '5', P: '-', head: JELLY, eyes: {}, hair: [], skin: { '3': 'c', '2': 'c', '1': 'C' }, job: { hold: TRICORDER, at: [5, 14] } },
    { A: '-', D: '-', P: '-', skin: { '3': '9', '2': '8', '1': '8' }, hair: [[FIN, 3, 2]], job: { hold: SPYGLASS, at: [8, 13], sway: 2 } },
  ],
};

// ---------- The bridge ----------

export const bridge = cached((w) => {
  const x0 = 52;
  const x1 = Math.max(x0 + 30, w - 10);
  const noise = (n: number) => Math.abs((Math.sin(n * 91.7) * 9973.13) % 1);
  const cx = Math.round((x0 + x1) / 2);
  const cy = 12;
  // Stars as streaks that run away from the middle of the window.
  const stars = Array.from({ length: 90 }, (_, i) => ({ a: noise(i) * Math.PI * 2, r: noise(i + 60) * 60, v: 1.6 + noise(i + 120) * 2 }));
  const room = (t: number): Part => {
    const g = Array.from({ length: ROOM_H }, (_, y) =>
      Array.from({ length: w }, (_, x) => {
        if (y >= FLOOR_Y) {
          const d = y - FLOOR_Y;
          return d === 0 ? 'k' : d === 1 ? '7' : (x + d * 2) % 26 === 0 ? 'k' : d > 7 ? 'z' : 'Z';
        }
        const inside = x >= x0 && x < x1 && y >= 4 && y < 21;
        if (inside) return 'o';
        if (x >= x0 - 1 && x <= x1 && y >= 3 && y < 22) return 'k';
        // Bars of color with a black joint, like the panels of the app.
        if (y === 22) return x % 40 === 0 ? 'k' : x % 80 < 40 ? '5' : '8';
        if (y === 23) return 'k';
        if (y < 3) return x % 34 === 0 ? 'k' : ['5', '6', '8', 'b'][Math.floor(x / 34) % 4];
        return x < x0 ? (y % 6 === 3 ? 'k' : x % 24 < 1 ? 'k' : 'Z') : 'z';
      }),
    );
    for (const s of stars) {
      const r = (s.r + t * s.v * 2) % 60;
      const len = 1 + Math.floor(r / 12);
      for (let k = 0; k < len; k++) {
        const x = Math.round(cx + Math.cos(s.a) * (r + k) * 1.4);
        const y = Math.round(cy + Math.sin(s.a) * (r + k) * 0.5);
        if (r > 3 && x >= x0 && x < x1 && y >= 4 && y < 21) g[y][x] = k === len - 1 ? 'w' : r > 25 ? 'B' : 'b';
      }
    }
    return g.map((r) => r.join(''));
  };
  return anim(Array.from({ length: 24 }, (_, i) => frame(w, ROOM_H, [[room(i), 0, 0], [LAMPS[Math.floor(i / 6) % 2], 6, 8] as Layer])), 1);
});
const LAMPS = [part`
kkkkkkkkkkkkk
k6666o55oBB9k
kooooooooooBk
k99oBBBBo66Bk
kkkkkkkkkkkkk`, part`
kkkkkkkkkkkkk
k6666o55oBB9k
kooooooooooBk
k66o9999oBB6k
kkkkkkkkkkkkk`];
