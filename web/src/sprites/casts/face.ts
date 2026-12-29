// Faces for heads of skin, fur or feathers, 10 x 5 like the operator's screen faces (mascot.ts): E eye, W white, M mouth.

import { part, type Part } from '../engine.ts';
import { recolor, type Face } from '../mascot.ts';

const FACES: Record<Face, Part> = {
  open: part`
..........
..WE..WE..
..EE..EE..
..........
....MM....`,
  blink: part`
..........
..........
..EE..EE..
..........
....MM....`,
  down: part`
..........
..........
..WE..WE..
..EE..EE..
....MM....`,
  up: part`
..WE..WE..
..EE..EE..
..........
.....MM...
..........`,
  right: part`
..........
...WE..WE.
...EE..EE.
..........
.....MM...`,
  happy: part`
..........
..E....E..
.E.E..E.E.
..........
...MMMM...`,
  alert: part`
.WWW..WWW.
.WEW..WEW.
.WWW..WWW.
..........
....MM....`,
  x: part`
.E.E..E.E.
..E....E..
.E.E..E.E.
..........
...MMMM...`,
  focus: part`
..........
.EEE..EEE.
..WE..WE..
..........
...MMM....`,
  squint: part`
..........
.EE....EE.
...E..E...
..........
....MM....`,
};

// '.' leaves a thing out: a beard needs no mouth.
export function faces(eye = 'k', white = 'w', mouth = 'k'): Record<Face, Part> {
  return Object.fromEntries(Object.entries(FACES).map(([k, p]) => [k, recolor(p, { E: eye, W: white, M: mouth })])) as Record<Face, Part>;
}
