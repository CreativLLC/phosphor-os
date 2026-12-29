// NAUTILUS: a deep-sea diver at a brass console, sea animals as helpers, and a hull with portholes where fish swim by.

import { anim, frame, part, runs, type Anim, type Layer, type Part } from '../engine.ts';
import { armsIn, STAND_X, STAND_Y, type Kit, type Stage } from '../mascot.ts';
import { cached, FLOOR_Y, paper, ROOM_H } from '../room.ts';
import type { Troupe } from '../troupe.ts';
import { faces } from './face.ts';

// ---------- The diver ----------

// A round brass helmet with a window; behind the glass an old captain with a white beard.
const HELMET = part`
.......kkkk.......
.......k98k.......
.....kkkkkkkk.....
...kk99999988kk...
..kw999999998887k.
.k99kkkkkkkkkk88k.
kk9kw333333322k8kk
k98k3333333322k87k
k98k3333333221k87k
kk9kww333322wwk7kk
.k9k9wwwwwwww9k7k.
.k98kkkkkkkkkk77k.
..k988888877777k..
.kkkkkkkkkkkkkkkk.
.k9y99y99y88y87yk.
..kkkkkkkkkkkkkk..`;
const ALARM_HELMET = part`
.......kkkk.......
.......krrk.......
.....kkkkkkkk.....
...kkyyyyyy99kk...
..kwyyyyyyyy9887k.
.k99kkkkkkkkkk88k.
kk9kwyyyyyyyyyk8kk
k98kyyyyyyyyyyk87k
k98kyyyyyyyyyyk87k
kk9kwwyyyyyywwk7kk
.k9k9wwwwwwww9k7k.
.k98kkkkkkkkkk77k.
..k988888877777k..
.kkkkkkkkkkkkkkkk.
.k9y99y99y88y87yk.
..kkkkkkkkkkkkkk..`;
const FACE = faces('k', 'w', 'k');
// Canvas in signal red, a lead weight on the chest, boots of lead and brass.
const SUIT = part`
....kkkkkkkkkk....
..kk6666665555kk..
..k666kkkkkk554k..
..k665k9998k544k..
..k665k9y88k544k..
..k665kk88kk544k..
..knnnnkkkknnnnk..`;
const BOOTS = part`
...k6665555544k...
...k666kkkk554k...
...k665k..k554k...
...k665k..k554k...
...k655k..k544k...
..k9998k..k9887k..
.k99998k..k98877k.
.kkkkkkk..kkkkkkk.`;

// The console: brass on top, enamel in front, two gauges and a strip between them.
const CONSOLE = runs`
..k{36}..
.k9{24}8{11}7k.
k9{37}8k
k{40}
k8b{36}7k
k8b{36}7k
k8b{36}7k
k8b{36}7k
k8b{36}7k
k8b{36}7k
k87{37}k
.k{38}.`;
const DIAL = [part`
.kkkkk.
kwwwwwk
kwkwwwk
kwwkwwk
kwwwwwk
.kkkkk.`, part`
.kkkkk.
kwwkwwk
kwwkwwk
kwwkwwk
kwwwwwk
.kkkkk.`, part`
.kkkkk.
kwwwwwk
kwwwkwk
kwwkwwk
kwwwwwk
.kkkkk.`];
const DIAL_HIGH = part`
.kkkkk.
kwwwrrk
kwwwrrk
kwwkkwk
kwwwwwk
.kkkkk.`;
const DIAL_OFF = part`
.kkkkk.
k88888k
k88888k
k88k88k
k8k888k
.kkkkk.`;
const LAMPS = [part`y..G..r..B`, part`k..G..k..B`, part`y..k..r..k`, part`y..G..k..B`];
const LAMPS_OFF = part`k..k..k..k`;
const LAMPS_HIGH = [part`r..r..r..r`, part`k..k..k..k`];
// The paper strip of the depth finder fills line by line.
const STRIP = [part`
wwwwwwwwww
wkkkwwwwww
wwwwwwwwww
wwwwwwwwww`, part`
wwwwwwwwww
wkkkkkkkww
wwwwwwwwww
wkkkwwwwww`, part`
wwwwwwwwww
wkkkkkkkkw
wwwwwwwwww
wkkkkkkwww`];
const KEYS = part`
.kkkkkkkkkkkkkkkk.
k9w9y9w9w9r9w9w98k
k8787878787878787k
.kkkkkkkkkkkkkkkk.`;
const KEY_FLASH = [part`y`, part`..y`, part`.....y`, part`...y`];
const BUBBLES = part`
.B.....w.
BwB..B...
.B..B.B..`;
const MUG = part`
kkkkk..
k666kk.
k655k.k
k654kk.
kkkkk..`;
const STEAM = [part`
.w.
..w
.w.`, part`
..w
.w.
..w`];
const LOG_BOOK = part`
..kkkkkkkkkkkkk..
.kwBBwwwkww88w9k.
.kwB8wwwkw8w8w9k.
kwwwBBwwkww88ww9k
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

// A command runs: he turns the big valve and the steam comes.
const PIPE = part`
.kkkkkk.
k999887k
.kkkkkk.
.k9887k.
.k9887k.
.k9887k.
.k9887k.
.k9887k.
.k9887k.
.k9887k.
.k9887k.
.k9887k.`;
const VALVE = [part`
...kkkkk...
.kk9999kkk.
.k9kk9kk8k.
k9k.k9k.k8k
k9kkk9kkk8k
k9999r9998k
k9kkk9kkk8k
k9k.k8k.k8k
.k9kk8kk8k.
.kk98888kk.
...kkkkk...`, part`
...kkkkk...
.kk99998kk.
.k99k.k88k.
k9k9k.k8k8k
k9.k9k8k.8k
k9..krk..8k
k9.k8k8k.8k
k9k8k.k8k8k
.k98k.k88k.
.kk98888kk.
...kkkkk...`];
const JET = [part`
..ww....
.wwww.w.
wwwww9..
.www99..
..99....`, part`
.w..ww..
w.wwwww.
.wwwww99
..www99.
...9.9..`];

function turn(s: Stage): Anim {
  const pose = (hand: number, wheel: number, jet: number) =>
    s.stand(jet ? 'squint' : 'focus', {
      arms: (a) => ({ r: [hand ? a.outR : a.upR, 16, 9] }),
      over: [[VALVE[wheel], 28, 9], jet > 0 && [JET[jet - 1], 27, 1]],
      under: [[PIPE, 34, 0], [PIPE, 34, 11], [PIPE, 34, 22]],
    });
  return anim([pose(0, 0, 0), pose(1, 1, 0), pose(0, 0, 1), pose(1, 1, 2)], 2);
}

// The web: he looks for far places through the periscope.
const PERISCOPE = part`
....k988k....
....k988k....
....k988k....
....k988k....
...kkkkkkkk..
..k99999988k.
kkk9kkkkk87k.
k9B9kyyyk87k.
k9B9kyyyk87k.
kkk9kkkkk87k.
..k98888877k.
...kkkkkkkk..
....kNk.kNk..
....kNk.kNk..
....kkk.kkk..`;
const TUBE = part`
.kkkkkk.
k999887k
.k9887k.
.k9887k.
.k9887k.
.k9887k.
.k9887k.`;
const REACH = part`
.kkkkk...
k6665Nkk.
k65554Nnk
.kkkkkkk.`;
const FAR = [part`
kkkkkkk
kBBBBBk
kBwwBBk
kbbbbbk
kkkkkkk`, part`
kkkkkkk
kBBBGBk
kBBGGGk
kbyyyyk
kkkkkkk`, part`
kkkkkkk
kBBBwBk
kBNwwBk
kbNNNbk
kkkkkkk`];

function lookOut(s: Stage): Anim {
  const look = (i: number, dy: number) =>
    s.stand(i === 3 ? 'squint' : 'right', {
      arms: () => ({ r: [REACH, 15, 13 - dy] }),
      over: [[FAR[i % 3], 40, 1]],
      under: [[TUBE, 28, -2 - dy], [PERISCOPE, 26, 5 - dy]],
      dy,
      x: 5,
    });
  return anim([look(0, 0), look(1, 0), look(2, 1), look(3, 1), look(1, 0)], [3, 3, 3, 1, 3]);
}

export const DIVER: Kit = {
  head: (f, flash) => [[flash ? ALARM_HELMET : HELMET, 1, -1], [FACE[f], 5, 5]],
  torso: SUIT,
  legs: BOOTS,
  arms: armsIn({ w: 'N', '9': 'n', '8': 'n' }),
  desk: CONSOLE,
  panel: (mode, i) => {
    const dial = (n: number): Part => (mode === 'off' ? DIAL_OFF : mode === 'alarm' ? DIAL_HIGH : DIAL[mode === 'on' ? (n >> 1) % 3 : n % 3]);
    return [
      [dial(i), 4, 4],
      [dial(i + 1), 29, 4],
      mode === 'text' ? [STRIP[i % 3], 15, 5] : [mode === 'off' ? LAMPS_OFF : mode === 'alarm' ? LAMPS_HIGH[i % 2] : LAMPS[mode === 'busy' ? i % 4 : 0], 15, 7],
    ];
  },
  keys: [KEYS, 15, 23],
  keyFlash: KEY_FLASH,
  glyphs: BUBBLES,
  cup: [MUG, 36, 20],
  steam: STEAM,
  book: LOG_BOOK,
  page: LEAF,
  shell: turn,
  web: lookOut,
};

// ---------- The crew: animals of the sea ----------

// Scout: an anglerfish, he brings his own lamp.
const ANGLER = part`
..kkkkkk..
.kBBBBBbk.
kBBBBBBbbk
kBBBBBBbbk
kBBBBBBbbk
kkwkwkwkwk
kkkwkwkwkk
.kkkkkkkk.`;
const LURE = part`
.yy.kk..
ywykk.k.
.yy...kk`;
const TAIL_FIN = part`
kk.
kBk
kbk
kk.`;
const GLASS = [part`
.kkkkk.
k9BBw9k
k9bBB9k
.kkkkk.
....knk
.....kk`, part`
.kkkkk.
k9BB99k
k9bBB9k
.kkkkk.
....knk
.....kk`] as const;

// Architect: an octopus with a sea chart.
const DOME = part`
...kkkkkk...
..k666665kk.
.k66y66655k.
.k6666y655k.
.k66666555k.
.k6y666555k.
.k66666y55k.`;
const ARMS_8 = part`
...kkkkkk...
..k666655k..
.k6k6655k5k.
k6kk6655kk5k
k6k.k65k.k5k
.k.k6kk5k.k.
..k6k..k5k..
.k6k.kk.k5k.
.kk..kk..kk.`;
const ARMS_FRONT = part`
...kkkkkk...
..k666655k..
.k66666555k.
.k6k6655k5k.
..k6k55k5k..
..kk6655kk..`;
const ARMS_STEP = [part`
..k6k..k5k..
.k6k.kk.k5k.
.kk..kk..kk.`, part`
...k6kk5k...
..k6k.k5kk..
..kk...kk...`] as const;
const CHART = [part`
kkkkkkkkkk
kBBBwBBGGk
kBwwBBwGGk
kBBBBwBBGk
kGBrwBBBBk
kGGBBBwwBk
kkkkkkkkkk`, part`
kkkkkkkkkk
kBBBwBBGGk
kBwwBBrGGk
kBBBBwBBGk
kGBwwBBBBk
kGGBBBwwBk
kkkkkkkkkk`] as const;

// Engineer: a crab with a hard hat.
const CLAW_L = part`
kk.kk
krkrk
krrrk
.krk.
..kk.`;
const CLAW_R = part`
kk.kk
krk5k
krr5k
.k5k.
.kk..`;
const HARD_HAT = part`
...kkkk...
.kkwyyykk.
kyyyyyyyyk
kkkkkkkkkk`;
const SPANNER = [part`
kk.kk
k9k9k
k998k
.k8k.
.k8k.
.k7k.
.kkk.`, part`
.kk.kk
k9kk9k
.k998k
.k88k.
k88k..
k7k...
kk....`] as const;

// Librarian: a sea turtle who reads the log.
const CARAPACE = part`
...kkkkkkkk...
..kNNnnNNnnk..
.kNNknnkNnnnk.
.kNnnkknnnnnk.
kNNknnnnknnnnk
kNnnkknnkknnnk
kNnnnnkknnnnnk
.knnnnnnnnnnk.
..kkkkkkkkkk..`;
const SPECTACLES = part`
.kkk..kkk.
.kwk..kwk.
.kkkkkkkk.`;
const LOG = part`
kkkkkkkkkk
kwrwwkwwwk
kw88wkw88k
kww8wkw8wk
kBBBBkBBBk
kkkkkkkkkk`;

// The rest of the crew: a penguin, a pufferfish and an otter.
const PENGUIN = part`
..kkkkkk..
.kbbbbbbk.
kbbwbbwbbk
kbwwwwwwbk
kbwwwwwwbk
kbwwyywwbk
.kbwyywbk.
..kkkkkk..`;
const PENGUIN_BODY = part`
...kkkkkk...
..kbwwwwbk..
.kbbwwwwbbk.
.kbkwwwwkbk.
kbbkwwwwkbbk
.kkkwwwwkkk.
...kwwwwk...
..kyykkyyk..
..kkkkkkkk..`;
const PENGUIN_FRONT = part`
...kkkkkk...
..kbwwwwbk..
.kbbwwwwbbk.
.kbbwwwwbbk.
..kbkwwkbk..
..kkwwwwkk..`;
const PENGUIN_STEP = [part`
...kwwwwk...
..kyykkyyk..
..kkkkkkkk..`, part`
...kwwwwk...
...kyyyyk...
...kkkkkk...`] as const;
const SCARF = part`
k66666655k
.kkkk665k.
....k65k..
.....kk...`;
const FISH = [part`
...kkkk..k
.kk9998kkk
k9k99988k.
.kk8888kkk
...kkkk..k`, part`
...kkkk.k.
.kk9998kkk
k9k99988k.
.kk8888kkk
...kkkk.k.`] as const;
const SPIKES = part`
..k...kk...k..
.kyk.kyyk.kyk.
..k.kk..kk.k..`;
const FIN_L = part`
kk.
kyk
kyk
kk.`;
const FIN_R = part`
.kk
krk
krk
.kk`;
const SPYGLASS = [part`
......kkk
.kkkkk98k
kyk99k98k
.kkkkk98k
......kkk`, part`
......kkk
.kkkkk98k
kwk99k98k
.kkkkk98k
......kkk`] as const;
const SAILOR = part`
..kkkkkk..
.kwwwwwwk.
kBBBBBBBBk
.kkkkkkkk.`;
const EARS = part`
kk........kk
kNk......knk
kk........kk`;
const MUZZLE = part`
.kk.
yyyy
.yy.`;
const CLAM = [part`
..kkkkk..
.k66655k.
k6k6k5k5k
kkkkkkkkk
.k66555k.
..kkkkk..`, part`
..kkkkk..
.k66655k.
kkkkkkkkk
k.wwyw..k
.kkwwkkk.
..k665k..`] as const;

export const SHIPMATES: Troupe = {
  looks: {
    scout: { A: 'y', D: 'r', P: 'n', skin: { '3': 'B', '2': 'B', '1': 'b' }, head: ANGLER, eyes: { '1': '.' }, hair: [[LURE, 1, 2]], back: [[TAIL_FIN, 13, 14]], job: { hold: GLASS, at: [7, 14], sway: 2 } },
    architect: { A: '6', D: '5', P: '5', skin: { '3': '6', '2': '6', '1': '4' }, hair: [[DOME, 2, 1]], body: ARMS_8, front: ARMS_FRONT, legs: ARMS_STEP, job: { hold: CHART, at: [3, 15] } },
    engineer: { A: 'B', D: 'b', P: 'b', skin: { '3': 'r', '2': 'r', '1': '5' }, hair: [[HARD_HAT, 3, 3], [CLAW_L, 0, 5], [CLAW_R, 11, 5]], job: { tool: SPANNER, at: [11, 0], sway: 1 } },
    librarian: { A: 'y', D: 'N', P: 'g', skin: { '3': 'G', '2': 'G', '1': 'g' }, hair: [[SPECTACLES, 3, 7]], back: [[CARAPACE, 1, 11]], job: { hold: [LOG, LOG], at: [3, 16] } },
  },
  crew: [
    { A: 'b', D: 'b', P: 'y', skin: { '3': 'b', '2': 'b', '1': 'b' }, head: PENGUIN, eyes: { '1': '.' }, hair: [[SCARF, 3, 12]], body: PENGUIN_BODY, front: PENGUIN_FRONT, legs: PENGUIN_STEP, job: { hold: FISH, at: [3, 15] } },
    { A: 'B', D: 'b', P: 'n', skin: { '3': 'y', '2': 'y', '1': 'r' }, hair: [[SPIKES, 1, 3], [FIN_L, 0, 8], [FIN_R, 13, 8]], job: { hold: SPYGLASS, at: [3, 15] } },
    { A: 'w', D: 'B', P: 'b', skin: { '3': 'N', '2': 'N', '1': 'n' }, hair: [[EARS, 2, 6], [SAILOR, 3, 3], [MUZZLE, 6, 9]], job: { hold: CLAM, at: [3, 15] } },
  ],
};

// ---------- The hull ----------

// Fish in the open sea, each with its size, height and place in the round of the picture.
const CORAL_FISH = part`
..666...
.66k6655
6666655.
.6665655
..655...`;
const GOLD_FISH = part`
.yy..
ywyyr
.yy..`;
const RAY = part`
....BBBB....
..BBBBBBBB..
BBBwBBwBBBBB
..BBBBBBBB.B
.....BB....B`;
const TURNS = 40; // pictures in one round
const HOLE = 9; // the radius of a porthole
const HOLE_Y = 13;
const SWIMMERS: readonly (readonly [Part, number, number])[] = [
  [CORAL_FISH, 11, 0],
  [GOLD_FISH, 7, 22],
  [GOLD_FISH, 17, 28],
  [RAY, 9, 12],
];

// What is outside at (x, y) of a porthole's middle: a fish, weed, a bubble or water.
function sea(dx: number, dy: number, hole: number, i: number): string {
  const y = dy + HOLE_Y;
  for (const [n, [fish, top, from]] of SWIMMERS.entries()) {
    if ((n + hole) % 2) continue;
    const left = 12 - ((i + from + hole * 9) % TURNS); // to the left, like the helpers who come in
    const c = fish[y - top]?.[dx - left];
    if (c && c !== '.') return c;
  }
  if (dy > 3 && (dx + hole * 3 + 20) % 5 < 1 + Math.round(Math.sin(dy + i / 3 + hole) * 0.5 + 0.5)) return dy % 2 ? 'g' : 'G';
  if ((dx === -4 || dx === 5) && (y + i + (dx > 0 ? 6 : 0)) % 13 === 0) return 'w';
  if (dy < -5 || (dy < -2 && (dx + dy) % 2 === 0)) return 'B';
  return 'b';
}

// The water in porthole n, 17 x 17, every picture of its round. Drawn once, for every width of the room.
const IN = HOLE - 1; // the glass, from its middle
const waters = new Map<number, Part[]>();
function water(n: number): Part[] {
  let all = waters.get(n);
  if (!all) {
    const cells = Array.from({ length: 2 * IN + 1 }, (_, i) => i - IN);
    const cell = (dx: number, dy: number, i: number): string => {
      const r = Math.hypot(dx, dy);
      if (r >= HOLE - 1.4) return '.';
      return dx < -2 && dy < -2 && Math.abs(r - 6) < 0.6 ? 'w' : sea(dx, dy, n, i); // the light on the glass
    };
    all = Array.from({ length: TURNS }, (_, i) => cells.map((dy) => cells.map((dx) => cell(dx, dy, i)).join('')));
    waters.set(n, all);
  }
  return all;
}

export const hull = cached((w) => {
  const holes = [70, 112, 154, 196, 238].filter((x) => x < w - 13);
  const wall = paper(w, (x, y) => {
    if (y === 0 || y === 3 || y === FLOOR_Y - 1) return 'k';
    if (y < 3) return x % 34 < 3 ? (x % 34 === 1 ? '9' : 'k') : y === 1 ? '9' : '8'; // a pipe under the ceiling, with sleeves
    if (y < FLOOR_Y) {
      const n = holes.findIndex((h) => Math.abs(x - h) < 13);
      if (n >= 0) {
        const [dx, dy] = [x - holes[n], y - HOLE_Y];
        const r = Math.hypot(dx, dy);
        if (r < HOLE - 0.4) return 'k';
        if (r < HOLE + 1.6) return Math.round(Math.atan2(dy, dx) * 10) % 8 === 0 ? 'y' : dx + dy < -4 ? '9' : dx + dy < 6 ? '8' : '7';
      }
      // Plates of the hull, with a rib and bolts between two of them, halfway between two portholes.
      const c = (x + 37) % 42;
      if (c === 0 || c === 4) return 'k';
      if (c < 4) return y % 5 === 1 && c === 2 ? 'y' : c === 1 ? '9' : c === 2 ? '8' : '7';
      return y === 4 ? 'z' : y === 14 && (n < 0 || Math.abs(x - holes[n]) > 11) ? '-' : 'Z';
    }
    // A floor of iron grating.
    const d = y - FLOOR_Y;
    const lean = Math.round(((x - w / 2) * (d + 6)) / 24);
    return d % 4 === 3 || (x - Math.round(w / 2) - lean + 1200) % 10 === 0 ? 'z' : 'Z';
  });
  return anim(
    Array.from({ length: TURNS }, (_, i) => frame(w, ROOM_H, [[wall, 0, 0], ...holes.map((x, n): Layer => [water(n)[i], x - IN, HOLE_Y - IN])])),
    2,
  );
});
