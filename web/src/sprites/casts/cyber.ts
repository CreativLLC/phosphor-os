// CYBER: a netrunner behind a dark visor, high above a city of neon and rain, with a crew from the street.

import { anim, frame, part, runs, type Anim, type Layer, type Part } from '../engine.ts';
import { armsIn, FACE, flashFace, STAND_X, STAND_Y, type Kit, type Stage } from '../mascot.ts';
import { cached, FLOOR_Y, paper, ROOM_H } from '../room.ts';
import type { Troupe } from '../troupe.ts';

// ---------- The netrunner ----------

const MOHAWK = part`
.......kk.kk....
......kcckcck...
....kkccccccck..
...kcccccccccck.
...kccCcccCccck.
....kCCCCCCCck..`;
const HELMET = part`
..kkkkkkkkkkkk..
.k999998888887k.
k99999888888877k
kBBBBBBBBBBBBBBk
kBooooooooooooBk
kBooooooooooooBk
kBooooooooooooBk
kBooooooooooooBk
kBooooooooooooBk
kbbbbbbbbbbbbbbk
.kk333332222kk..
...kkkkkkkkkk...`;
const PHONES = part`
.kk................kk
kcck..............kck
kcCk..............kCk
kcCk..............kCk
.kk................kk`;
const JACKET = part`
....kk7oo7kkkk....
..kkc7ooooo7ckkk..
..kc77oBBo777ck...
..kc77oBBo7777ck..
..kc777oo77777ck..
..kc777oo7----ck..
..kcccckkccccckk..`;
const TIGHTS = part`
...k777777----k...
...k777-kk7---k...
...k77-k..k7--k...
...k77-k..k7--k...
...kcckk..kcckk...
..k7777k..k777-k..
.kBBBBBk..kBBBBBk.
.kkkkkkk..kkkkkkk.`;

const HOLO_DESK = runs`
..k{36}..
.k7{35}-k.
k9{38}k
kB{38}k
k{40}
..k7{33}-k..
..k7{33}-k..
...k7{31}-k...
....k7{7}k{15}7{7}-k....
....k7{5}-k...............k7{6}-k....
....k7{5}-k...............k7{6}-k....
....kkkkkkkk...............kkkkkkkkk....`;
const STRIPS = [part`c.B.c.B.c.B.c.`, part`B.c.B.c.B.c.B.`, part`c.c.B.B.c.c.B.`];
const STRIPS_OFF = part`b.b.b.b.b.b.b.`;
const STRIPS_ERR = part`r.r.r.r.r.r.r.`;
// A screen of light over the desk's left end.
const SCREEN = [part`
BBBBBBBBBB
Bbbbbbbb.B
B.G......B
B.GG..G..B
BGGGGGGG.B
BBBBBBBBBB`, part`
BBBBBBBBBB
Bbbbbb...B
B....G...B
BG..GG.G.B
BGGGGGGGGB
BBBBBBBBBB`, part`
BBBBBBBBBB
Bbbbbbbb.B
B..G....GB
B.GGG..GGB
BGGGGGGGGB
BBBBBBBBBB`];
const SCREEN_ERR = part`
rrrrrrrrrr
r........r
r..r..r..r
r...rr...r
r..r..r..r
rrrrrrrrrr`;
const LIGHT_KEYS = part`
.BBBBBBBBBBBBBBBB.
BbBbBbBbBbBbBbBbBB
B.B.B.B.B.B.B.B.BB
.BBBBBBBBBBBBBBBB.`;
const TAPS = [part`c.w`, part`....c.w`, part`..w.....c`, part`......w`];
const BITS = part`
B..BB.c.B
.B.B..c..
B..BB..cB`;
const NOODLES = part`
...n.n
..n.n.
kkwwkk
kccccC
kcwwcC
.kkkk.`;
const STEAM = [part`
.9
9.
.9
..`, part`
9.
.9
9.
..`];
const SLATE = part`
.kkkkkkkkkkkkkkk.
kBBBBBBBBBBBBBBBk
kBoGGGoooooBBooBk
kBoooooGGooBBooBk
kBBBBBBBBBBBBBBBk
.kkkkkkkkkkkkkkk.`;
const SWIPE = [part`
.BB
B..
B..
.BB`, part`
BB..
..B.
BB..`] as const;

// A command runs: a hot blade of light opens a drone.
const DRONE = part`
kkkk.......kkkk
.99.kkkkkkk.99.
..kk9998887kk..
...k9kkkkk7k...
...k9kcwck7k...
...k9kkkkk7k...
...k8888777k...
....kkkkkkk....
...k..k.k..k...
..k...k.k...k..`;
const STOOL = runs`
k{15}
k9{12}8k
k{15}
.k77k...k77k...
.k77k...k77k...`;
const TORCH_UP = part`
..k..
.kwk.
.kBk.
.kBk.
.kBk.
.kBk.
.k8k.
.k8k.`;
const TORCH_DOWN = part`
.kk...........
k77k..........
.k77kk........
..k733k.......
...k338kBBBBBw
....kkkkkkkkk.`;
const ARC = [part`
y...c.y
.ycwy..
c.www.y
..ywc..
.y..y.c`, part`
.y.c...
c..y.y.
.ywwwc.
y.cwy..
...y..y`];

function weld(s: Stage): Anim {
  const pose = (on: boolean, i: number) =>
    s.stand(on ? 'squint' : 'focus', {
      arms: (a) => ({ r: on ? [TORCH_DOWN, 15, 15] : [a.outR, 16, 9] }),
      over: [on ? [ARC[i], 32, 16] : [TORCH_UP, STAND_X + 18, STAND_Y + 1]],
      under: [[STOOL, 31, 29], [DRONE, 31, 19 - (on ? 0 : i)]],
    });
  return anim([pose(false, 0), pose(false, 1), pose(true, 0), pose(true, 1), pose(true, 0), pose(true, 1)], [2, 2, 1, 1, 1, 1]);
}

// The web: a dish on a mast, and its waves.
const DISH = part`
..............
kk............
k9kk......kk..
k99Bkk...kcck.
.k99BBkkk8kk..
.k999BB88k....
..k9998Bk.....
...k9888Bk....
....kk88BBk...
......kkkBBk..
....k98k.kkk..
....k98k......
....k98k......
....k98k......
....k98k......
....k98k......
....k98k......
...k9987k.....
..k998877k....
.kkkkkkkkkk...`;
const WAVES = [part`
......
......
...c..
......`, part`
..c...
...c..
...c..
..c...`, part`
cc....
..cc..
....c.
....c.`];

function dial(s: Stage): Anim {
  const pose = (i: number, dy = 0) =>
    s.stand(i === 3 ? 'squint' : 'right', { arms: (a) => ({ r: [a.hold, 16, 12 - dy] }), over: [[WAVES[i % 3], 42, 10]], under: [[DISH, 28, 13]], dy, x: 5 });
  return anim([pose(0), pose(1), pose(2, 1), pose(3, 1), pose(1)], [2, 2, 3, 1, 2]);
}

const face = (f: keyof typeof FACE, flash: boolean): Part => (flash ? flashFace(FACE[f]) : FACE[f]);

export const NETRUNNER: Kit = {
  head: (f, flash) => [[MOHAWK, 2, -2], [HELMET, 2, 4], [face(f, flash), 5, 8], [PHONES, -1, 8]],
  torso: JACKET,
  legs: TIGHTS,
  arms: armsIn({ '6': '7', '5': '7', '4': '-', w: 'c', '9': 'C', '8': 'C' }),
  desk: HOLO_DESK,
  panel: (mode, i) => [
    [mode === 'alarm' ? STRIPS_ERR : mode === 'off' ? STRIPS_OFF : STRIPS[i % 3], 13, 6],
    [mode === 'alarm' ? SCREEN_ERR : SCREEN[mode === 'busy' || mode === 'text' ? i % 3 : 0], 0, -10],
  ],
  keys: [LIGHT_KEYS, 15, 23],
  keyFlash: TAPS,
  glyphs: BITS,
  cup: [NOODLES, 36, 18],
  steam: STEAM,
  book: SLATE,
  page: SWIPE,
  shell: weld,
  web: dial,
};

// ---------- The street crew ----------

const CAMERA_HEAD = part`
.kkkkkkkk.
k99999887k
k9kkkkkk7k
k9kccwck7k
k9kcCcck7k
k9kkkkkk7k
.k888777k.
..kkkkkk..`;
const PROPS = part`
kkkk....kkkk
.99......99.
..kk.kk.kk..
...kkkkkk...`;
const HOVER = part`
...kkkkkk...
..k988887k..
..k9BBBB7k..
...k8887k...
....kkkk....
....BBBB....
.....BB.....
............
............`;
const NO_LEGS = [part`
....b..b....
.....bb.....
............`, part`
.....bb.....
....bbbb....
............`] as const;
const BEAM = [part`
...GG
..GGG
.GGGG
.GGGG`, part`
....G
...GG
..GGG
..GGG`] as const;
const HOODIE = part`
..kkkkkkkk..
.kccccccCCk.
kcccccccCCCk
kcckkkkkkCCk
kck......kCk
kck......kCk
kck......kCk
kcckk..kkCCk
.kcccccCCCk.
..kkkkkkkk..`;
const EYE_LINE = part`
kkkkkkkk
kBBBBBBk
kkkkkkkk`;
const HOLO_PLAN = [part`
BBBBBBBBBB
B..BB....B
B.B..B.c.B
B.B..BBBBB
B..BB....B
BBBBBBBBBB`, part`
BBBBBBBBBB
B..BB..c.B
B.B..B...B
B.B..BBBBB
B..BB.c..B
BBBBBBBBBB`] as const;
const CHROME = part`
..kkkkkk..
.kw99988k.
kw9999988k
k9BB99BB8k
k9BB99BB8k
k99988887k
.k9k8k87k.
..kkkkkk..`;
const PLUG = part`
.kk.
kcck
.kk.`;
const ZAPPER = [part`
.k.k.
k9k8k
k999k
.k8k.
.k8k.
.kck.
.kkk.`, part`
.w.w.
kykyk
k999k
.k8k.
.k8k.
.kck.
.kkk.`] as const;
const GHOST_HEAD = part`
..BBBBBB..
.BwwwwBBB.
BwwBBBBBbB
BwBBBBBBbB
BBBBBBBBbB
BBBBBBBbbB
.BBBBBbbB.
..BBBBBB..`;
const GHOST_BODY = part`
...BBBBBB...
..BbbbbbbB..
.BbBbbbbBbB.
.BbBbbbbBbB.
..BBbbbbBB..
...BbbbbB...
...B.bb.B...
....B..B....
............`;
const PAGES = [part`
GGGG....
G..GwwwG
GGGGwwwG
....wwwG
GGGGGGGG`, part`
....GGGG
GwwwG..G
GwwwGGGG
Gwww....
GGGGGGGG`] as const;
const BEAR = part`
.kk......kk.
kNNkkkkkkNnk
kNNNNNNNNnnk
.kNNNNNNnnk.
.kNkkkkkknk.
.kNk....knk.
.kNk....knk.`;
const CLAWS = [part`
.w.w.w
kwkwkw
k99999
.kkkkk`, part`
w.w.w.
wkwkwk
99999k
kkkkk.`] as const;
const SPIKED = part`
..k..k..k.
.kGkkGkkGk
.kGGkGGkGk
kGGGGGGGgk
kGkkkkkkgk`;
const SPRAY = [part`
.kk....
k99k...
krrk.c.
krrkc.c
krrk...
.kk....`, part`
.kk..c.
k99kc.c
krrk.cc
krrkc.c
krrk..c
.kk....`] as const;
const RAIN_HAT = part`
.....kk.....
...kkyykk...
.kkyyyyrrkk.
kyyyyyyrrrrk
kkkkkkkkkkkk`;
const VISOR = part`
kccccccccck
kkkkkkkkkkk`;
const UMBRELLA = [part`
kkkkk
kcwck
kcwck
.kck.
.knk.
.knk.
.knk.
..kk.`, part`
.kkk.
kcwck
kcwck
.kck.
.knk.
.knk.
.knk.
..kk.`] as const;

export const STREET: Troupe = {
  looks: {
    scout: { A: '9', D: '8', P: '7', head: CAMERA_HEAD, noFace: true, hair: [[PROPS, 2, 2]], body: HOVER, front: HOVER, legs: NO_LEGS, job: { hold: BEAM, at: [2, 16] } },
    architect: { A: 'c', D: 'C', P: '7', hair: [[HOODIE, 2, 3], [EYE_LINE, 4, 8]], noFace: true, job: { hold: HOLO_PLAN, at: [3, 15] } },
    engineer: { A: '7', D: '-', P: '7', head: CHROME, skin: { '3': '9', '2': '9', '1': '8' }, noFace: true, hair: [[PLUG, 1, 9]], job: { tool: ZAPPER, at: [11, 2], sway: 0 } },
    librarian: { A: 'B', D: 'b', P: 'b', head: GHOST_HEAD, eyes: { k: 'o', '1': 'b' }, skin: { '3': 'B', '2': 'B', '1': 'b' }, hair: [], body: GHOST_BODY, front: GHOST_BODY, legs: NO_LEGS, job: { hold: PAGES, at: [4, 15] } },
  },
  crew: [
    { A: 'N', D: 'n', P: '7', hair: [[BEAR, 2, 2]], job: { hold: CLAWS, at: [8, 14], sway: 3 } },
    { A: 'G', D: 'g', P: '7', skin: { '3': '2', '2': '1', '1': 'n' }, hair: [[SPIKED, 3, 2]], job: { hold: SPRAY, at: [7, 13] } },
    { A: 'y', D: 'r', P: 'n', hair: [[RAIN_HAT, 2, 2], [VISOR, 2, 8]], noFace: true, job: { tool: UMBRELLA, at: [11, 1], sway: 1 } },
  ],
};

// ---------- The room above the city ----------

export const loft = cached((w) => {
  const top = 4;
  const sill = FLOOR_Y - 3;
  // Roofs of the skyline: far (dark) and near (black), from one fixed noise.
  const noise = (n: number) => (Math.sin(n * 127.1) * 43758.5453) % 1;
  const roof = (x: number, step: number, low: number, high: number, seed: number) => low + Math.round(Math.abs(noise(Math.floor(x / step) + seed)) * (high - low));
  const room = (lit: number) =>
    paper(w, (x, y) => {
      if (y < top || (y >= sill && y < FLOOR_Y)) return y === top - 1 || y === sill || y === FLOOR_Y - 1 ? 'k' : y === sill + 1 ? 'c' : 'Z';
      if (y >= FLOOR_Y) {
        const d = y - FLOOR_Y;
        const lean = Math.round(((x - w / 2) * (d + 6)) / 24);
        return d % 5 === 4 || (x - Math.round(w / 2) - lean + 1200) % 16 === 0 ? 'k' : (x + d * 3) % 29 < 3 && d < 6 ? 'C' : 'z';
      }
      if (x % 44 === 0 || x % 44 === 1) return x % 44 ? 'Z' : 'k'; // window posts
      const near = roof(x, 9, 11, 19, 3);
      const far = roof(x, 6, 7, 15, 40);
      const lamp = (k: number) => Math.abs(noise(x * 3 + y * 17 + k)) > 0.55;
      if (y >= near) return x % 9 === 8 ? 'k' : (x % 9) % 2 === 1 && (y - near) % 2 === 1 && lamp(1) ? (Math.abs(noise(x + y * 7 + lit)) > 0.1 ? 'y' : 'k') : 'k';
      if (y >= far) return x % 6 === 5 ? '-' : x % 2 === 0 && (y - far) % 2 === 1 && lamp(5) ? 'B' : '-';
      return y < 7 ? 'z' : y > 13 ? 'C' : (x + y) % 2 && y > 10 ? 'C' : 'z';
    });
  const drops = (i: number): Part => paper(w, (x, y) => (y >= top && y < sill && x % 44 > 1 && (x * 7 + (y - i * 2 + 60) * 5) % 53 === 0 ? 'b' : '.'));
  const sign = (on: boolean): Part => (on ? NEON : recolored);
  return anim(
    [0, 1, 2, 3, 4, 5].map((i) =>
      frame(w, ROOM_H, [[room(i > 3 ? 1 : 0), 0, 0], [drops(i), 0, 0], ...[70, 158].filter((x) => x < w - 14).map((x): Layer => [sign(i !== 4), x, 6])]),
    ),
    1,
  );
});
const NEON = part`
kkkkkkkkkkkk
kccckwkBBBBk
kckkkwkBkkBk
kccckwkBBBBk
kkkckwkBkkkk
kccckwkBkkkk
kkkkkkkkkkkk`;
const recolored = NEON.map((r) => r.replaceAll('c', 'C').replaceAll('w', 'C').replaceAll('B', 'b'));
