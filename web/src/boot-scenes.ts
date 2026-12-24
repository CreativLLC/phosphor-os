import './boot-scenes.css';
import { bootChecks, onBootCheck, type CheckLine } from './bootchecks.ts';
import { bootBox, part, playBoot } from './bootbox.ts';
import type { CrewKind } from './sprites/crew.ts';
import { Sprite } from './sprites/engine.ts';
import { troupeAnim } from './sprites/troupe.ts';

// Boot screens of the two picture themes (boot.ts hands over by the theme's `boot`). Both stand on the theme's own
// picture (--art) and show the real start checks as they arrive. Looks and timing: boot-scenes.css.

const said = (l: CheckLine) => (l.state === 'wait' ? '...' : l.detail || l.state.toUpperCase());

// The start checks as rows that fill in.
function checks(cls: string, from: number, step: number): HTMLDivElement {
  const box = part(cls);
  const draw = () => {
    box.replaceChildren(
      ...bootChecks().map((l, i) => {
        const r = part('bs-row', undefined, from + i * step);
        r.dataset.state = l.state;
        r.append(part('bs-label', l.label), part('bs-val', said(l)));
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
