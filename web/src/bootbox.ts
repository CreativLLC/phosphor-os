// What every boot screen with its own drawing shares (boot-lcars.ts, boot-scenes.ts): it stands over the hidden app,
// ends by itself or at any tap or key, and fades out. The timing of its parts is CSS: --d = delay in ms.

import { caps } from './ui.ts';

const FADE_MS = 200;

export function part(cls: string, text?: string, delay?: number): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  if (text) d.textContent = text;
  if (delay !== undefined) d.style.setProperty('--d', String(delay));
  return d;
}

export function bootBox(cls: string, ...parts: HTMLElement[]): HTMLDivElement {
  const box = part(cls);
  box.id = 'boot';
  box.setAttribute('aria-hidden', 'true');
  box.append(...parts, caps(part('boot-skip'), 'TAP OR PRESS ANY KEY TO SKIP'));
  return box;
}

export function playBoot(html: HTMLElement, box: HTMLElement, totalMs: number, onEnd?: () => void): void {
  document.body.append(box);
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    window.removeEventListener('pointerdown', skip, true);
    window.removeEventListener('keydown', skip, true);
    html.classList.remove('booting');
    box.classList.add('out');
    setTimeout(() => {
      box.remove();
      onEnd?.();
    }, FADE_MS + 50);
  };
  const skip = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    end();
  };
  const timer = setTimeout(end, totalMs);
  window.addEventListener('pointerdown', skip, true);
  window.addEventListener('keydown', skip, true);
}
