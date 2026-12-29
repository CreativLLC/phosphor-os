// 16-BIT: a young hero at the table of an inn, a party of friends, and the wide country behind them.

import { anim, frame, part, runs, type Anim, type Layer } from '../engine.ts';
import { armsIn, STAND_X, STAND_Y, type Kit, type Stage } from '../mascot.ts';
import { cached, FLOOR_Y, paper, ROOM_H } from '../room.ts';
import type { Troupe } from '../troupe.ts';
import { faces } from './face.ts';

// ---------- The hero ----------

const SPIKES = part`
......kk...kk.......
..kk.kyyk.kyyk.kk...
..kyykyyykyyykkyk...
...kyyyyyyyyyyyyk.k.
.kkkyyyyyyyyyyyyykyk
kyyyyyyyyyyyyyyyyyk.
.kkyyyyyyyyyyyyyyk..
..kyyyyyyyyyyyyyyyk.
.kyyyykyyykyyykyyyk.
.kkyyk3kykkkyk2kykk.`;
const BAND = part`
.k6w6666666655k.kk..
.k666666655555kk66k.
..kkkkkkkkkkkkk65k..`;
const HEAD = part`
.k333333333332k.
k33333333333322k
k33333333333322k
k33333333333322k
k33333333333222k
.k333333333222k.
..kk333322222kk.
....kkkkkkkkk...`;
const FACE = faces();
const TUNIC = part`
....kk3332kkkk....
..kk99kBBbk998kk..
..k9998BBbk8887k..
..kkkBBBBbbbbkkk..
..kBBBBBbbbbbbbk..
..kBBBBBbbbbbbbk..
..kNNNNyyNnnnnnk..`;
const TROUSERS = part`
..kBBBBBbbbbbbbk..
..kkwwwwkkw99kkk..
...kwww9kkw99k....
...kwww9kkw99k....
...kNNNkkkNnnk....
..kNNNnk.kNnnnk...
.kNNNnnk.kNnnnnk..
.kkkkkkk.kkkkkkk..`;
const CAPE = part`
..kkkkkkkkkkkkkk..
.k66666655555555k.
.k66666655555555k.
k6666666555555555k
k6666666555555555k
k6666666555555554k
k6666665555555544k
k6666655555555444k
k6666655555554444k
.kkkkkkkkkkkkkkkk.`;

const TABLE = runs`
.k{38}.
kN{36}nnk
kN{12}nnN{14}nN{7}nnk
kn{38}k
k{40}
..kNNnkkkkkkkkkkkkkkkkkkkkkkkkkkkkNNnk..
..kNNnk..........................kNNnk..
..kNNnk..........................kNNnk..
..kNNnk..........................kNNnk..
..kNNnk..........................kNNnk..
..kNNnk..........................kNNnk..
..kkkkk..........................kkkkk..`;
const CLOTH = part`
kkkkkkkkkkkkkkkkkkkk
k666y6666yy6666y655k
k66yyy66yyyy66yyy55k
k666y6666yy6666y655k
.k6666666666666555k.
..kkyykkyykkyykkkk..`;
const GEMS = [part`y....B....G`, part`G....y....B`, part`B....G....y`, part`k....k....k`, part`r....r....r`];
const CHART = part`
.kkkkkkkkkkkkkkkk.
k33GG3BB33N33GG32k
k3GGG3BBB3NN3GG32k
.kkkkkkkkkkkkkkkk.`;
const FLASH = [part`w`, part`...w`, part`......w`, part`.....w`];
const NOTES = part`
.yy...ww.
.y.y..w.w
yy...ww..`;
const TONIC = part`
..kk..
.knnk.
.krrk.
krwrrk
.kkkk.`;
const FIZZ = [part`
.w
..
w.
..`, part`
..
w.
.w
..`];
const STORY = part`
..kkkkkkkkkkkkk..
.kw66w8wkw8BBw9k.
.kw66wwwkwwBBwwk.
kww8w8wwkw8w8ww9k
k5555555k5555555k
.kkkkkkkkkkkkkkk.`;
const LEAF = [part`
.kk
kwk
kwk
kwk`, part`
kkk.
kwwk
.kwk`] as const;

// A command runs: the sword comes down on a slime.
const SLIME = [part`
.....kkkkk.....
...kkGGGGGkk...
..kGwGGGGGGgk..
.kGwGGGGGGGGgk.
.kGGkkGGkkGGgk.
kGGGkkGGkkGGggk
kGGGGGGGGGGGggk
kGGGGkkkkGGgggk
.kkkkkkkkkkkkk.`, part`
...............
...............
....kkkkkkk....
.kkkGGGGGGGkkk.
kGwGGkGkGkGGGgk
kGGGGGkGGkGGGgk
kGGGGkGkGkGGggk
kGGGGGGkkGGGggk
.kkkkkkkkkkkkk.`];
const SWORD_UP = part`
...kk
..kwk
.kw9k
.kw9k
.kw9k
.kw9k
.kw9k
.kw9k
.kw9k
kyyyk
.knk.
.knk.`;
const SWORD_DOWN = part`
.kk...............
k66k..............
.k66kk.k..........
..k53kkykkkkkkkkk.
...k33nynwwwwwwwwk
....kkkyk999999kk.
.......k.kkkkkk...`;
const SLASH = part`
.....www..
...wwBB.w.
..wBB.....
.wB.......
.w........`;
const HIT = part`
y..w..y
.y.w.y.
..www..
ww...ww
..www..
.y.w.y.`;

function fight(s: Stage): Anim {
  const pose = (down: boolean, i: number) =>
    s.stand(down ? 'squint' : 'focus', {
      arms: (a) => ({ r: down ? [SWORD_DOWN, 15, 15] : [a.outR, 16, 9] }),
      over: [down ? [HIT, 32, 14] : [SWORD_UP, STAND_X + 18, STAND_Y - 3], down && i === 0 && [SLASH, 24, 10]],
      under: [[SLIME[down ? 1 : 0], 32, down ? 25 : 24 - (i % 2)]],
    });
  return anim([pose(false, 0), pose(false, 1), pose(true, 0), pose(true, 1)], [3, 2, 1, 2]);
}

// The web: a crystal that turns and shows far towns.
const CRYSTAL = [part`
.....w.....
....kBk....
...kwBbk...
..kwBBbbk..
.kwBBBbbbk.
kwBBBBbbbbk
kBBBBBbbbbk
.kBBBBbbbk.
..kBBBbbk..
...kBBbk...
....kBk....
.....k.....`, part`
.....w.....
....kkk....
....kBk....
...kwBbk...
...kwBbk...
..kwBBbbk..
..kBBBbbk..
...kBBbk...
...kBBbk...
....kBk....
....kkk....
.....k.....`];
const RINGS = [part`
.w...........w.
w....BBBBB....w
.BBBB.....BBBB.`, part`
...w.......w...
.B...........B.
..BBBBwwwBBBB..`];
const PLINTH = part`
..kkkkkkkkkkk..
.k99999998887k.
..kkkkkkkkkkk..
..k9998888777k.`;

function warp(s: Stage): Anim {
  const pose = (i: number, face: 'right' | 'happy', dy: number) =>
    s.stand(face, {
      arms: (a) => ({ r: [a.hold, 16, 12] }),
      over: [[CRYSTAL[i % 2], 31, 11 - dy], [RINGS[i % 2], 29, 25], i === 2 && [HIT, 38, 6]],
      under: [[PLINTH, 29, 29]],
      x: 5,
    });
  return anim([pose(0, 'right', 0), pose(1, 'right', 1), pose(2, 'right', 1), pose(1, 'right', 0)], 2);
}

export const HERO: Kit = {
  head: (f) => [[HEAD, 2, 7], [SPIKES, 0, -2], [BAND, 1, 6], [FACE[f], 5, 9]],
  torso: TUNIC,
  legs: TROUSERS,
  back: [[CAPE, 1, 16]],
  arms: armsIn({ '6': 'B', '5': 'B', '4': 'b', w: '3', '9': '2', '8': '1' }),
  desk: TABLE,
  panel: (mode, i) => [[CLOTH, 10, 4], [GEMS[mode === 'alarm' ? (i % 2 ? 3 : 4) : mode === 'off' ? 3 : i % 3], 14, 9]],
  keys: [CHART, 15, 23],
  keyFlash: FLASH,
  glyphs: NOTES,
  cup: [TONIC, 36, 20],
  steam: FIZZ,
  book: STORY,
  page: LEAF,
  shell: fight,
  web: warp,
};

// ---------- The friends ----------

const BANDANA = part`
...kkkkkk...
..k666666kk.
.k66666555k.
.kkkkkkkkkkk
..........6k
.........kk.`;
const FRINGE = part`
.NNkNkkNN.
.N......n.`;
const BOOMERANG = [part`
.kkkkk.
kNNNNnk
kNnkkk.
kNk....
kNk....
.k.....`, part`
.k.....
kNk....
kNk....
kNnkkk.
kNNNNnk
.kkkkk.`] as const;
const WITCH_HAT = part`
.......kkk....
.....kkCcck...
....kCcckkk...
....kCCck.....
...kCCCCck....
..kkyyyyykk...
kkCCCCCCCCCkk.
.kkkkkkkkkkk..`;
const WAND = [part`
.kkk.
kywyk
kyyyk
.kNk.
..kNk
..kNk
...k.`, part`
..w..
.kkk.
kwyyk
.kNk.
..kNk
..kNk
...k.`] as const;
const GOGGLES = part`
..kkkkkk..
.kNNNNNnk.
kNNNNNNnnk
kk9kkkk9kk
k9B9kk9B9k
.k9k..k9k.`;
const BIG_MOUSTACHE = part`
.kNNkkNnk.
kNNNNnnnnk
.kk....kk.`;
const SPANNER = [part`
kk.kk
k9k9k
k999k
.k9k.
.k8k.
.k8k.
.kkk.`, part`
.kk.k
k9kk9
.k999
.k99k
k98k.
k8k..
.k...`] as const;
const HEALER = part`
....kkkk....
..kkwwwwkk..
.kwwwwwww9k.
kwwkkkkkk9k.
kwk6....k9k.
kwk.....k9k.
kwwk....k9k.
kw6wk..kw69k
.kwwwkkww9k.
..kkkkkkkk..`;
const HEART = [part`
.kk.kk.
k66k66k
k6w666k
.k666k.
..k6k..
...k...`, part`
.......
.kk.kk.
k6w666k
.k666k.
..k6k..
...k...`] as const;
const NINJA = part`
..kkkkkk..
.kbbbbbbk.
kbbbbbbbbk
kk333322kk
kk333322kk
kbbbbbbbbk
.kbbbbbbk.
..kkkkkk..`;
const KNOT = part`
kk..
kbk.
.kbk
kbk.`;
const STAR_BLADE = [part`
...k...
..k9k..
kk999kk
k99k98k
kk988kk
..k8k..
...k...`, part`
kk...kk
k9k.k9k
.k999k.
..k8k..
.k888k.
k8k.k8k
kk...kk`] as const;
const FEATHER = part`
.........kk.
...kkkkkkwk.
..kGGGGGwwk.
.kGGGGGwwk..
kGGGGGGkkkk.
kggggggggggk
.kkkkkkkkkk.`;
const LUTE = [part`
......kkk
.....kNk.
..kkkNk..
.kNNNk...
kNNoNNk..
kNNNNNk..
.kNNnk...
..kkk....`, part`
.w....kkk
.....kNk.
..kkkNk.w
.kNNNk...
kNNoNNk..
kNNNNNk..
.kNNnk...
..kkk....`] as const;
const PIG = part`
..kkkkkk..
.k333333k.
k33333332k
k33333332k
k33333332k
k33666632k
.k36k6k2k.
..kkkkkk..`;
const PIG_EARS = part`
.kk....kk.
k36k..k36k
k33kkkk33k`;

export const FRIENDS: Troupe = {
  looks: {
    scout: { A: 'G', D: 'g', P: 'N', hair: [[BANDANA, 2, 3], [FRINGE, 3, 7]], job: { hold: BOOMERANG, at: [8, 12], sway: 3 } },
    architect: { A: 'c', D: 'C', P: 'C', hair: [[WITCH_HAT, 1, 0]], job: { tool: WAND, at: [11, 2], sway: 1 } },
    engineer: { A: 'y', D: 'r', P: 'n', hair: [[GOGGLES, 3, 3], [BIG_MOUSTACHE, 3, 10]], job: { tool: SPANNER, at: [12, 2], sway: 1 } },
    librarian: { A: 'w', D: '9', P: '6', hair: [[HEALER, 2, 2]], job: { hold: HEART, at: [5, 15] } },
  },
  crew: [
    { A: 'b', D: 'b', P: 'b', head: NINJA, hair: [[KNOT, 12, 6]], job: { hold: STAR_BLADE, at: [7, 13], sway: 2 } },
    { A: '6', D: '5', P: 'G', hair: [[FEATHER, 2, 1]], job: { hold: LUTE, at: [4, 12] } },
    { A: 'B', D: 'b', P: 'b', head: PIG, skin: { '1': '2' }, hair: [[PIG_EARS, 3, 3]], job: { tool: [SWORD_UP.slice(3), SWORD_UP.slice(4)], at: [11, 1], sway: 0 } },
  ],
};

// ---------- The country ----------

const CLOUD = part`
......wwww.........
...wwwwwwwww.www...
..wwwwwwwwwwwwwww..
.wwwwwwwwwwwwwwwww.
999999999999999999.`;
const PUFF = part`
...www....
.wwwwwww..
wwwwwwwww.
.99999999.`;
const CASTLE = part`
......k........
......66.......
......k........
.k...k8k...k...
k8k.k888k.k8k..
k8kkk8k8kkk8k..
k8888888888-k..
k8k888kk88k-k..
k8888kkkk88-k..
k8888kkkk88-k..`;
const TREE = part`
...gGGg...
..gGGGGGg.
.gGGGgGGGg
.gGGGGGgGg
gGGgGGGGGg
.gggGGggg.
....Nn....
....Nn....
....Nn....`;

export const country = cached((w) => {
  const hill = (x: number, a: number, b: number) => Math.round(Math.sin(x / a) * b + Math.sin(x / (a * 0.37)) * b * 0.4);
  const base = paper(w, (x, y) => {
    if (y >= FLOOR_Y) {
      const d = y - FLOOR_Y;
      if (d === 0) return (x * 5) % 7 < 3 ? 'G' : 'g';
      return (x * 13 + d * 29) % 47 === 0 ? 'y' : (x * 7 + d * 17) % 23 < 2 ? 'g' : 'G';
    }
    if (y > 19 - hill(x + 40, 17, 2)) return (x + y * 3) % 11 === 0 ? 'G' : 'g'; // near hills
    if (y > 14 - hill(x, 11, 4)) return y < 13 - hill(x, 11, 4) + 3 && y < 11 ? 'w' : (x + y) % 5 === 0 ? '8' : '7'; // mountains with snow
    return y < 4 ? 'b' : y === 4 ? (x % 2 ? 'b' : 'B') : 'B';
  });
  const span = w + 40;
  const drift = (x: number, i: number): number => ((x + i) % span) - 20;
  return anim(
    Array.from({ length: 60 }, (_, i) =>
      frame(w, ROOM_H, [
        [base, 0, 0],
        [PUFF, drift(150, i * Math.round(span / 60)), 2],
        [CLOUD, drift(60, i * Math.round(span / 60)), 4],
        [CLOUD, drift(130, i * Math.round(span / 60)), 7],
        w > 90 ? ([CASTLE, 62, 12] as Layer) : null,
        ...[88, 150, 176].filter((x) => x < w - 6).map((x): Layer => [TREE, x, 15]),
      ]),
    ),
    6,
  );
});
