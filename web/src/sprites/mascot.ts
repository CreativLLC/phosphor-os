// The operator in the scene (web/src/scene.ts), 48 x 36, in the shaded scene style (ramps in engine.ts).
// Owner: art team. The same character as operator.ts (a monitor-headed operator with rabbit-ear antennas and
// a high-collar flight jacket), redrawn with outlines and shading, light from the top left. One animation per
// activity (sceneplan.ts says which): seated at the console for desk work, standing for the rest.
// The poses and the timing are shared by every theme; who acts them out is a Kit (his own head, clothes, desk and
// things). The kit in this file is the monitor-headed operator of AMBER and GREEN; the others live in casts/.

import { anim, frame, part, type Anim, type Grid, type Layer, type Part } from './engine.ts';
import type { Activity } from '../sceneplan.ts';

export const MASCOT_W = 48;
export const MASCOT_H = 36;

// ---------- Head: antennas and the monitor, 16 x 15 ----------

const ANTENNA = part`
.kk..........kk.
k@wk........kw@k
.kk9........9kk.
....9k8778k9....`;

const MONITOR = part`
.kkkkkkkkkkkkkk.
k99999999999998k
k98888888888887k
k98oooooooooo87k
k98oooooooooo87k
k98oooooooooo87k
k98oooooooooo87k
k98oooooooooo87k
k98888888888877k
k87777777y7r777k
.kkkkkkkkkkkkkk.`;

// Faces: 10 x 5 on the screen at (3, 3) of the monitor. 'c' glows in the accent color.
export type Face = 'open' | 'blink' | 'down' | 'up' | 'right' | 'happy' | 'alert' | 'x' | 'focus' | 'squint';
export const FACE: Record<Face, Part> = {
  open: part`
C.........
..wc..wc..
..cc..cc..
..c....c..
...cccc...`,
  blink: part`
C.........
..........
.ccc..ccc.
..c....c..
...cccc...`,
  down: part`
C.........
..........
..wc..wc..
..cc..cc..
....cc....`,
  up: part`
C..wc..wc.
...cc..cc.
..........
......cc..
..........`,
  right: part`
C.........
....wc.wc.
....cc.cc.
..........
......cc..`,
  happy: part`
C.........
..c....c..
.c.c..c.c.
...cccc...
....cc....`,
  alert: part`
.ccc..ccc.
.cwc..cwc.
.ccc..ccc.
..........
....cc....`,
  x: part`
.c.c..c.c.
..c....c..
.c.c..c.c.
..........
..c.cc.c..`,
  focus: part`
C.........
..........
.ccc..ccc.
..........
...ccc....`,
  squint: part`
C.........
..........
.cc....cc.
...c..c...
..........`,
};
// The screen flashes bright (needs you): the face cut out of the glow.
export const flashFace = (p: Part): Part => p.map((r) => [...r].map((ch) => (ch === 'c' || ch === 'w' ? 'o' : 'c')).join(''));

// ---------- Body, 18 wide: collar, jacket, belt, legs ----------

const TORSO = part`
.....k6k99k4k.....
...kk66k99k44kk...
..k66665w955544k..
..k66655k955444k..
..k66555k855444k..
..k65555k854444k..
..knnnnnyynnnnnk..`;

const LEGS = part`
...k8888777777k...
...k8887kk7777k...
...k887k..k877k...
...k887k..k877k...
...k887k..k777k...
..k8777k..k8777k..
.k87777k..k77778k.
.kkkkkkk..kkkkkkk.`;

const SHADOW = part`
..kkkkkkkkkkkkkk..
kkkkkkkkkkkkkkkkkk
..kkkkkkkkkkkkkk..`;

// Arms, 4 wide on the torso's outline. Down: hanging at the sides. Up: raised (wave, cheer, hold).
const ARM_L = part`
.kk.
k66k
k65k
k65k
k65k
kwwk
kw9k
.kk.`;
const ARM_R = part`
.kk.
k54k
k54k
k54k
k44k
k99k
k98k
.kk.`;
const UP_L = part`
.kk.
kwwk
kw9k
k66k
k65k
k65k
k65k
k65k
.kk.`;
const UP_R = part`
.kk.
k99k
k98k
k54k
k54k
k54k
k44k
k44k
.kk.`;
// Raised and tilted out (the other wave frame, the cheer).
const OUT_L = part`
.kk...
kwwk..
kw9k..
.k66k.
.k65k.
..k65k
..k65k
..k65k
...kk.`;
const OUT_R = part`
...kk.
..k99k
..k98k
.k54k.
.k54k.
k54k..
k44k..
k44k..
.kk...`;
type Arms = { l?: Layer | null; r?: Layer | null };
export type ArmSet = { l: Part; r: Part; upL: Part; upR: Part; outL: Part; outR: Part; hold: Part; down: Part };

// Same shapes, other cloth and hands.
export const recolor = (p: Part, map: Record<string, string>): Part => p.map((r) => [...r].map((ch) => map[ch] ?? ch).join(''));
export const armsIn = (map: Record<string, string>): ArmSet => Object.fromEntries(Object.entries(ARMS).map(([k, p]) => [k, recolor(p, map)])) as ArmSet;

// What the desk front shows: on (quiet), off, busy, text (writing), alarm.
export type PanelMode = 'on' | 'off' | 'busy' | 'text' | 'alarm';

export type Kit = {
  head: (face: Face, flash: boolean) => Layer[]; // from the figure's corner; the head stands on y 14, hats may go above 0
  torso: Part; // 18 x 7 at (1, 15)
  legs: Part; // 18 x 8 at (1, 22)
  over?: Layer[]; // on top of the body: a beard, a chain
  back?: Layer[]; // behind the body: a cape, a tail
  arms: ArmSet;
  desk: Part; // 40 x 12
  panel: (mode: PanelMode, i: number) => Layer[]; // from the desk's corner
  keys: Layer; // what the hands work on, from the frame's corner (15, 23)
  keyFlash: readonly Part[]; // at (18, 24)
  glyphs: Part; // rise off the desk while editing
  cup: Layer;
  steam: readonly Part[]; // above the cup, at (1, -4) of it
  book: Part; // 17 x 6, reading
  page: readonly [Part, Part];
  bang?: Part;
  shell?: (s: Stage) => Anim;
  web?: (s: Stage) => Anim;
};

// Standing figure, 20 x 30, top-left at (x, y). Arms are placed relative to the figure.
function figure(k: Kit, x: number, y: number, face: Face, arms: Arms = {}, flash = false): Layer[] {
  const at = (l: Layer | null | undefined): Layer | null => (l ? [l[0], l[1] + x, l[2] + y] : null);
  return [
    ...(k.back ?? []).map(at),
    [k.legs, x + 1, y + 22],
    [k.torso, x + 1, y + 15],
    ...k.head(face, flash).map(at),
    ...(k.over ?? []).map(at),
    arms.l === undefined ? [k.arms.l, x, y + 17] : at(arms.l),
    arms.r === undefined ? [k.arms.r, x + 16, y + 17] : at(arms.r),
  ];
}

// ---------- Props ----------

const DESK = part`
..kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk..
.k888888888888888888888888888888888887k.
k99999999999999999999999999999999999998k
kwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww9k
kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk
k8777777777777777777777777777777777777-k
k87kkkkkkkk77777777777777777-7-7-7-777-k
k87kooooook77777777777777777-7-7-7-777-k
k87kooooook77777777777777777-7-7-7-777-k
k87kkkkkkkk77777777777777777-7-7-7-777-k
k8------------------------------------7k
.kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk.`;

// Status lights on the desk front, at (14, 7) of the desk.
const LIGHTS = [part`r..y..G..B`, part`k..y..k..B`, part`r..k..G..k`, part`k..k..k..k`];
const ALARM = [part`r..r..r..r`, part`k..k..k..k`];
// The little scope on the desk front, at (4, 7) of the desk.
const SCOPE = [
  part`
G...G.
.GGG.G`,
  part`
.G...G
G.GGG.`,
  part`
GG...G
..GGG.`,
];
const SCOPE_FLAT = part`
......
GGGGGG`;
const SCOPE_TEXT = [
  part`
GG....
......`,
  part`
GGGG..
GG....`,
  part`
GGGGG.
GGGG..`,
];
const SCOPE_ERR = part`
r.r.r.
.r.r.r`;

const KEYBOARD = part`
.kkkkkkkkkkkkkkkk.
k9w9w9w9w9w9w9w98k
k8787878787878787k
.kkkkkkkkkkkkkkkk.`;
const KEY_FLASH = [part`y`, part`..y`, part`.....y`, part`...y`];
// Code glyphs rising off the keyboard while editing: < / >
const GLYPHS = part`
.G...G.G.
G...G...G
.G.G...G.`;

const MUG = part`
kkkkk..
kwwwkk.
k998k.k
k987kk.
kkkkk..`;
const STEAM = [
  part`
.9.
..9
.9.`,
  part`
..9
.9.
..9`,
];

const THINK = part`
....kkkkkkk....
..kkwwwwwwwkk..
.kwwwwwwwwwwwk.
kwwwwwwwwwwwwwk
kwwwwwwwwwwwwwk
.kwwwwwwwwwwwk.
..kkkwwwwwkkk..
.....kkkkk.....
...kk..........
..kwwk.........
...kk..........
.kk............
kwk............
.k.............`;
const THINK_DOTS = [part`k`, part`k..k`, part`k..k..k`];

// Speech bubble (writing a reply): lines fill in.
const SAY = part`
.kkkkkkkkkkkk.
kwwwwwwwwwwwwk
kwwwwwwwwwwwwk
kwwwwwwwwwwwwk
kwwwwwwwwwwwwk
.kkkwwkkkkkkk.
...kwk........
..kk..........`;
const SAY_LINES = [
  part`
888.....`,
  part`
8888888.
888.....`,
  part`
88888888
8888888.
8888....`,
];

const BOOK = part`
..kkkkkkkkkkkkk..
.kw88w8wk977979k.
.kw8w88wk979779k.
kww8w8wwk9799799k
kbbbbbbbkbbbbbbbk
.kkkkkkkkkkkkkkk.`;
// A page turning over the spine.
const PAGE = [
  part`
.kk
kwk
kwk
kwk`,
  part`
kkk.
kwwk
.kwk`,
];

const ANVIL = part`
....kkkkkkkkkk.
.kkk9999999998k
k9999999999987k
.kk8888888877k.
.....k8877k....
.....k8777k....
...kk888777kk..
..k988887777k..
..kkkkkkkkkkk..`;
const HOT = [part`
kkkkk
kyyrk
kkkkk`, part`
kkkkk
kyyyk
kkkkk`];
// Hammer up (above the raised right hand) and down (on the anvil).
const HAMMER_UP = part`
.kkkkkkk.
k9999998k
k8888877k
.kkkNkkk.
...kNk...
...knk...
...kNk...
...knk...
...kNk...`;
const SWING_DOWN = part`
.kk.........kkkk.
k54k.......k9998k
.k544k.....k9887k
..k5kwwkkkkk9887k
...kw99NnNnk8877k
....kkkkkkkk8877k
...........k8777k
...........kkkkk.`;
const SPARKS = [
  part`
w.....y
..y.w..
.r...r.`,
  part`
..y.y..
y.....w
...r...`,
];

// A brass telescope on a tripod, aimed up and out (web search), and the arm that steadies it, 4 x 7.
const SCOPE_TUBE = part`
..............kkk.
............kkyBk.
..........kkyyyBBk
........kkyyyyrkk.
......kkyyyyrrk...
....kkyyyyrrk.....
..kkyyyyrrk.......
.kyyyyrrk.........
k7yyrrkk..........
k77kk.............
.kk...............`;
const TRIPOD = part`
....kkkkk....
....knNnk....
....kknkk....
.....nNn.....
.....nNn.....
....n.N.n....
....n.N.n....
....n.N.n....
....n.N.n....
...n..N..n...
...n..N..n...
...n..N..n...
...n..N..n...
..n...N...n..
..n...N...n..
..n...N...n..
..n...N...n..
.n....N....n.
.n....N....n.
.n....N....n.
.n....N....n.
n.....N.....n
n.....n.....n`;
const LENS_GLINT = part`w`;
const HOLD_R = part`
k99k
k98k
k54k
k54k
k54k
k44k
.kk.`;

const BANG = part`
.kkkkkk.
kwwwwwwk
kwwrrwwk
kwwrrwwk
kwwrrwwk
kwwwwwwk
kwwrrwwk
.kkkkkk.
.kk.....
k.......`;

const SPARKLE = [
  part`
..y..
..y..
yywyy
..y..
..y..`,
  part`
.....
..y..
.ywy.
..y..
.....`,
  part`
.....
.....
..w..
.....
.....`,
];

const SMOKE = [
  part`
.....88.
....8998
.88.8987
8998.88.
8987....
.88.....`,
  part`
....88..
...8998.
.88.887.
8998....
.887.88.
.....87.`,
];
const ZAP = part`
.y.
yw.
.y.`;

// The arms, by name (armsIn() paints them for another kit).
const ARMS: ArmSet = { l: ARM_L, r: ARM_R, upL: UP_L, upR: UP_R, outL: OUT_L, outR: OUT_R, hold: HOLD_R, down: SWING_DOWN };

export const OPERATOR: Kit = {
  head: (f, flash) => [
    [ANTENNA, 2, 0],
    [MONITOR, 2, 4],
    [flash ? flashFace(FACE[f]) : FACE[f], 5, 7],
  ],
  torso: TORSO,
  legs: LEGS,
  arms: ARMS,
  desk: DESK,
  panel: (mode, i) => [
    [mode === 'alarm' ? ALARM[i % 2] : mode === 'off' ? LIGHTS[3] : LIGHTS[mode === 'on' ? 0 : i % 3], 14, 7],
    [mode === 'alarm' ? SCOPE_ERR : mode === 'busy' ? SCOPE[i % 3] : mode === 'text' ? SCOPE_TEXT[Math.min(2, i >> 1)] : SCOPE_FLAT, 4, 7],
  ],
  keys: [KEYBOARD, 15, 23],
  keyFlash: KEY_FLASH,
  glyphs: GLYPHS,
  cup: [MUG, 36, 19],
  steam: STEAM,
  book: BOOK,
  page: PAGE as [Part, Part],
};

// ---------- Frames ----------

const SEAT_X = 14;
const SEAT_Y = 2;
const DESK_X = 4;
const DESK_Y = 24;
export const STAND_X = 6;
export const STAND_Y = 4;

type Desk = { panel?: Layer[]; keys?: Part | null; extra?: Layer[]; top?: Layer[] };
type StandArgs = { arms?: (a: ArmSet) => Arms; over?: Layer[]; under?: Layer[]; dy?: number; flash?: boolean; x?: number };
// What a kit's own acts (shell, web) draw with. `over` and `under` count from the frame's corner.
export type Stage = { arms: ArmSet; stand: (face: Face, a?: StandArgs) => Grid };

const TOOLS = { ANVIL, HOT, HAMMER_UP, SPARKS, SCOPE_TUBE, TRIPOD, LENS_GLINT };

// Hammer and anvil (a command runs), when the kit has no act of its own.
function forge(s: Stage): Anim {
  const hit = (up: boolean, i: number) =>
    s.stand(up ? 'focus' : 'squint', {
      arms: (a) => ({ r: up ? [a.outR, 16, 9] : [a.down, 16, 15] }),
      over: [up ? [TOOLS.HAMMER_UP, STAND_X + 15, STAND_Y + 1] : null, !up ? [TOOLS.SPARKS[i % 2], 31, 18] : null],
      under: [[TOOLS.ANVIL, 27, 26], [TOOLS.HOT[up ? 0 : 1], 33, 25]],
    });
  return anim([hit(true, 0), hit(true, 0), hit(false, 0), hit(false, 1)], [3, 1, 1, 2]);
}

// The telescope (the web), when the kit has no act of its own.
function spyglass(s: Stage): Anim {
  const spy = (face: Face, glint: boolean, dy = 0) =>
    s.stand(face, {
      arms: (a) => ({ r: [a.hold, 16, 11 - dy] }),
      over: [[TOOLS.SCOPE_TUBE, 22, 5], glint && [TOOLS.LENS_GLINT, 37, 6]],
      under: [[TOOLS.TRIPOD, 25, 10], [SHADOW, 22, 31]],
      dy,
      x: 4,
    });
  return anim([spy('right', true), spy('right', false), spy('right', false, 1), spy('right', false), spy('squint', false), spy('right', true)], [3, 3, 2, 3, 1, 3]);
}

export function buildMascot(k: Kit): Record<Activity, Anim> {
  // Seated at the desk: hands on the keys (lifted 1px when typing).
  const seated = (face: Face, d: Desk = {}, hands: [number, number] = [0, 0], dx = 0): Grid => {
    const x = SEAT_X + dx;
    return frame(MASCOT_W, MASCOT_H, [
      ...figure(k, x, SEAT_Y, face, { l: null, r: null }),
      [k.desk, DESK_X, DESK_Y],
      ...(d.panel ?? k.panel('on', 0)).map((l): Layer => l && [l[0], l[1] + DESK_X, l[2] + DESK_Y]),
      d.keys !== null && k.keys,
      d.keys && [d.keys, 18, 24],
      d.keys !== null && [k.arms.l, x, SEAT_Y + 17 - hands[0]],
      d.keys !== null && [k.arms.r, x + 16, SEAT_Y + 17 - hands[1]],
      ...(d.extra ?? []),
      ...(d.top ?? []),
    ]);
  };
  const stand = (face: Face, { arms, over = [], under = [], dy = 0, flash = false, x = STAND_X }: StandArgs = {}): Grid =>
    frame(MASCOT_W, MASCOT_H, [[SHADOW, x + 1, STAND_Y + 28], ...under, ...figure(k, x, STAND_Y - dy, face, arms?.(k.arms), flash), ...over]);
  const stage: Stage = { arms: k.arms, stand };

  const cup = (i: number): Layer[] => (k.cup ? [k.cup, [k.steam[i % k.steam.length], k.cup[1] + 1, k.cup[2] - 4]] : []);
  const typing = (face: Face, n: number, fast: boolean, mode: PanelMode, top: (i: number) => Layer[] = () => []) =>
    Array.from({ length: n }, (_, i) =>
      seated(face, { panel: k.panel(mode, i), keys: fast ? k.keyFlash[i % k.keyFlash.length] : undefined, top: top(i) }, fast ? [i % 2, (i + 1) % 2] : [i % 4 === 0 ? 1 : 0, i % 4 === 2 ? 1 : 0]),
    );
  const off = k.panel('off', 0);
  const bang = k.bang ?? BANG;
  const waving = (up: boolean, sign = true, flash = false) =>
    stand('alert', { arms: (a) => ({ l: up ? [a.upL, 0, 9] : [a.outL, -2, 9] }), over: sign ? [[bang, 27, 1]] : [], flash });

  return {
    idle: anim([seated('open', { extra: cup(0) }), seated('open', { extra: cup(1), panel: off }), seated('blink', { extra: cup(1), panel: off }), seated('open', { extra: cup(0) })], [6, 6, 1, 5]),
    think: anim(
      [0, 1, 2, 2].map((i) => seated('up', { panel: off, top: [[THINK, 33, 0], [THINK_DOTS[i], 37, 3]] })),
      [3, 3, 3, 3],
    ),
    write: anim(typing('down', 6, false, 'text', (i) => [[SAY, 34, 0], [SAY_LINES[Math.min(2, i >> 1)], 37, 2]]), 2),
    read: anim(
      [0, 0, 1, 0].map((_, i) =>
        seated('down', {
          panel: off,
          keys: null,
          extra: [[k.book, 15, 22], i === 1 && [k.page[0], 22, 19], i === 2 && [k.page[1], 22, 20], [k.arms.l, SEAT_X, SEAT_Y + 17], [k.arms.r, SEAT_X + 16, SEAT_Y + 17 - (i === 1 || i === 2 ? 1 : 0)]],
        }),
      ),
      [8, 2, 2, 8],
    ),
    edit: anim(typing('focus', 8, true, 'busy', (i) => [[k.glyphs, 35, 15 - (i % 4) * 2]]), 1),
    work: anim(typing('down', 8, false, 'busy'), 1),
    shell: (k.shell ?? forge)(stage),
    web: (k.web ?? spyglass)(stage),
    wait: anim([waving(true), waving(false), waving(true, false, true), waving(false)], 2, 0),
    done: anim(
      [0, 1, 2, 1].map((i) =>
        stand('happy', { arms: (a) => ({ l: [a.outL, -2, 9], r: [a.outR, 16, 9] }), over: [[SPARKLE[i], 2, 4], [SPARKLE[(i + 1) % 3], 32, 2], [SPARKLE[(i + 2) % 3], 36, 14]], dy: i === 1 ? 1 : 0 }),
      ),
      2,
    ),
    error: anim(
      [0, 1, 0, 1].map((i, n) => seated('x', { panel: k.panel('alarm', i), top: [[SMOKE[i % 2], 28, 0], i === 0 && [ZAP, 31, 3]] }, [0, 0], n === 2 ? 1 : 0)),
      [2, 2, 1, 3],
    ),
  };
}
