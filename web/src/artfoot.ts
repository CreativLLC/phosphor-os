import { PRINTS, type Art } from './artlist.ts';
import { el } from './ui.ts';

// The foot of the left panel (art.css): one very small line with the title and the artist of the picture behind the windows
// (themeart.ts). DUNGEON and NAUTILUS also have a framed picture (PRINTS in artlist.ts) that changes by itself; a click shows the
// next one.

const TURN = 3 * 60_000; // how long one framed picture stays
type Which = 'print' | 'back';

let frame: HTMLButtonElement | undefined;
let lines: Record<Which, HTMLAnchorElement> | undefined;
let step = 0; // how often the next one was asked for
let timer: ReturnType<typeof setTimeout> | undefined;
let shown = '';

export function credit(which: Which, a: Art | undefined): void {
  const line = lines?.[which];
  if (!line) return;
  line.hidden = !a;
  if (!a) return;
  line.href = a.page;
  line.textContent = `${which === 'back' ? 'Background: ' : ''}${a.label}, by ${a.by}`;
}

function show(): void {
  clearTimeout(timer);
  if (!frame) return;
  const set = PRINTS[document.documentElement.dataset.theme ?? ''];
  frame.hidden = !set;
  if (!set) return credit('print', undefined);
  timer = setTimeout(show, TURN - (Date.now() % TURN) + 100);
  const a = set[(Math.floor(Date.now() / TURN) + step) % set.length];
  if (shown === a.id) return credit('print', a);
  shown = a.id;
  const box = frame;
  const img = new Image();
  img.alt = a.label;
  img.draggable = false;
  img.style.objectPosition = a.at ?? '';
  img.onload = () => {
    if (shown !== a.id) return; // a newer one was asked for
    credit('print', a);
    box.append(img); // it fades in over the old one (art.css)
    setTimeout(() => {
      while (img.isConnected && box.firstChild !== img) box.firstChild?.remove();
    }, 1500);
  };
  img.onerror = () => {
    if (shown === a.id) shown = ''; // the next turn tries again
  };
  img.src = a.url;
}

export function mountArtFoot(): void {
  const foot = el('div');
  foot.id = 'art-foot';
  frame = el('button', 'art-print');
  frame.type = 'button';
  frame.title = 'Show the next picture';
  frame.onclick = () => {
    step++;
    show();
  };
  lines = { print: el('a', 'art-credit'), back: el('a', 'art-credit') };
  for (const line of Object.values(lines)) {
    line.target = '_blank';
    line.rel = 'noopener noreferrer';
    line.title = 'Where this picture is from';
    line.hidden = true;
  }
  foot.append(frame, lines.print, lines.back);
  document.getElementById('left')?.append(foot);
  window.addEventListener('themechange', show);
  show();
}
