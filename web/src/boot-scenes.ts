import './boot-scenes.css';
import { bootChecks, onBootCheck, type CheckLine } from './bootchecks.ts';
import { bootBox, part, playBoot } from './bootbox.ts';
import type { CrewKind } from './sprites/crew.ts';
import { Sprite } from './sprites/engine.ts';
import { troupeAnim } from './sprites/troupe.ts';
import { caps, soft } from './ui.ts';

// Boot screens of the picture themes (boot.ts hands over by the theme's `boot`). They stand on the theme's own
// picture (--art) and show the real start checks as they arrive. Looks and timing: boot-scenes.css.

const said = (l: CheckLine) => (l.state === 'wait' ? '...' : l.detail || l.state.toUpperCase());

// The start checks as rows that fill in.
function checks(cls: string, from: number, step: number, say = said): HTMLDivElement {
  const box = part(cls);
  const draw = () => {
    box.replaceChildren(
      ...bootChecks().map((l, i) => {
        const r = part('bs-row', undefined, from + i * step);
        r.dataset.state = l.state;
        r.append(caps(part('bs-label'), l.label), part('bs-val', say(l)));
        return r;
      }),
    );
  };
  draw();
  onBootCheck(() => box.isConnected && draw());
  return box;
}

// 16-BIT: a title screen. The picture comes in from big blocks to sharp, the crew walks through it, and the window of a
// saved game holds the checks.
export function startQuestBoot(html: HTMLElement): void {
  const party: CrewKind[] = ['engineer', 'scout', 'librarian', 'architect'];
  const walkers = party.map((kind, i) => {
    const s = new Sprite('sprite qb-walker');
    s.play(troupeAnim(kind, i, 'walk', true));
    s.canvas.style.setProperty('--i', String(i));
    return s;
  });
  const walk = part('qb-walk');
  walk.append(...walkers.map((s) => s.canvas));
  const slot = part('qb-window', undefined, 500);
  const head = part('qb-head');
  head.append(part('qb-name', 'CLAUDE'), part('qb-lv', 'LV 6000'));
  slot.append(head, checks('qb-checks', 0, 0), part('qb-go', 'Continue'));
  playBoot(html, bootBox('qb', part('qb-art'), walk, part('qb-title', 'PHOSPHOR-OS', 250), slot), 2100, () => walkers.forEach((s) => s.dispose()));
}

// CYBER: the city in the dark, and a neon sign that catches.
export function startCityBoot(html: HTMLElement): void {
  const sign = part('cb-sign');
  sign.append(part('cb-title', 'PHOSPHOR-OS', 200), part('cb-sub', 'CLAUDE 6000 ONLINE', 700));
  playBoot(html, bootBox('cb', part('cb-art'), sign, checks('cb-checks', 350, 110)), 1900);
}

// PARCHMENT: the title page of a book. The knight is drawn in ink from left to right, then the title and the contents.
export function startBookBoot(html: HTMLElement): void {
  const page = part('pb-page');
  page.append(
    part('pb-knight', undefined, 250),
    part('pb-title', 'PHOSPHOR-OS', 650),
    part('pb-sub', 'The Book of Claude 6000', 850),
    checks('pb-checks', 950, 60),
  );
  playBoot(html, bootBox('pb', part('pb-art'), page), 2300);
}

// DUNGEON: an iron gate between two columns. It opens on the painting, the name and the checks.
export function startGateBoot(html: HTMLElement): void {
  const hall = part('db-hall');
  hall.append(part('db-title', 'PHOSPHOR-OS', 750), part('db-sub', 'Claude 6000 awakes', 950), checks('db-checks', 1000, 60));
  const gate = (side: string) => {
    const leaf = part(`db-leaf ${side}`, undefined, 420);
    leaf.append(part('db-lion'));
    return leaf;
  };
  playBoot(html, bootBox('db', part('db-art'), hall, gate('left'), gate('right'), part('db-beam'), part('db-column left'), part('db-column right')), 2500);
}

// PLAIN: a dot draws one line across an empty page; the name stands up on it and the checks hang under it.
export function startLineBoot(html: HTMLElement): void {
  const stage = part('lb-stage');
  const run = part('lb-run');
  run.append(part('lb-dot'));
  stage.append(part('lb-name', 'Phosphor-OS', 60), part('lb-line'), run, calmChecks('lb-checks', 380, 70));
  playBoot(html, bootBox('lb', stage), 1750);
}

// HALO: a dark room. The ring of light closes, then it lights the room.
export function startRingBoot(html: HTMLElement): void {
  const room = part('hb-room');
  const ring = part('hb-ring');
  ring.append(part('hb-glow'), part('hb-light'));
  room.append(ring, part('hb-name', 'Phosphor-OS', 620), calmChecks('hb-checks', 760, 60));
  playBoot(html, bootBox('hb', room), 1950);
}

// The same rows, in the normal case of these two looks.
function calmChecks(cls: string, from: number, step: number): HTMLDivElement {
  return checks(cls, from, step, (l) => (l.state === 'wait' ? '' : soft(l.detail || l.state.toUpperCase())));
}
