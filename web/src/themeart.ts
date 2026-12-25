import { credit, mountArtFoot } from './artfoot.ts';
import { BACK, type Art } from './artlist.ts';
import { store } from './store.ts';

// The picture behind the windows: built-in ones (artlist.ts) plus the owner's own (server/art.ts, docs/ART.md).
// Sets --art and data-art="pixel|smooth" on <html>; the theme's CSS shows it. The foot of the left panel names the artist
// (artfoot.ts).

const KEY = 'phosphor.art'; // { [set]: 'auto' | 'none' | 'own:<file>' | 'built:<id>' }, kept per device
const LAST = 'phosphor.art-last'; // [set, choice, pixel or smooth, --art]
export const TURN = 5 * 60_000; // how long one picture stays on 'auto'

// The set of pictures of a theme, and the name of its folder in data/art: all MODERN colors share one.
export const setOf = (theme: string): string => (theme.startsWith('modern-') ? 'modern' : theme);
const builtOf = (theme: string): Art[] => BACK[setOf(theme)] ?? [];

let own: Record<string, string[]> = {};
let shown = { theme: '', value: '' };
let wanted = ''; // newest picture asked for: a slower, older one must not win
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners: (() => void)[] = [];

// Which picture to show ('own:<file>', 'built:<id>', 'none', or '' when there is none). A saved choice that is gone counts as 'auto'.
export function pickArt(saved: string | undefined, files: string[], built: { id: string }[], now: number): string {
  if (saved === 'none') return saved;
  const mine = files.map((f) => `own:${f}`);
  const theirs = built.map((b) => `built:${b.id}`);
  if (saved && (mine.includes(saved) || theirs.includes(saved))) return saved;
  const pool = mine.length ? mine : theirs;
  return pool[Math.floor(now / TURN) % pool.length] ?? '';
}

function saved(): Record<string, string> {
  try {
    return (JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, string>) ?? {};
  } catch {
    return {};
  }
}

// For SETTINGS: the pictures of a theme in list order, and the choice that counts.
export function artChoices(theme: string): { list: { value: string; label: string }[]; choice: string } {
  const list = [
    ...(own[setOf(theme)] ?? []).map((f) => ({ value: `own:${f}`, label: f.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') })),
    ...builtOf(theme).map((b) => ({ value: `built:${b.id}`, label: b.by ? `${b.label}, by ${b.by}` : b.label })),
  ];
  const choice = saved()[setOf(theme)] ?? 'auto';
  return { list, choice: choice === 'none' || list.some((c) => c.value === choice) ? choice : 'auto' };
}

export function setArtChoice(theme: string, value: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...saved(), [setOf(theme)]: value }));
  } catch {
    /* storage blocked: the choice cannot be kept */
  }
  show();
  for (const fn of listeners) fn();
}

export function nextArt(theme: string): void {
  const { list } = artChoices(theme);
  const now = pickArt(saved()[setOf(theme)], own[setOf(theme)] ?? [], builtOf(theme), Date.now());
  const next = list[(list.findIndex((c) => c.value === now) + 1) % list.length];
  if (next) setArtChoice(theme, next.value);
}

export function onArt(fn: () => void): void {
  listeners.push(fn);
}

function clear(): void {
  const d = document.documentElement;
  d.style.removeProperty('--art');
  delete d.dataset.art;
  shown = { theme: '', value: '' };
}

function remember(): void {
  const d = document.documentElement;
  try {
    localStorage.setItem(LAST, JSON.stringify([shown.theme, shown.value, d.dataset.art, d.style.getPropertyValue('--art')]));
  } catch {
    /* storage blocked: the next start shows the built-in one for a moment */
  }
}

function show(): void {
  const theme = setOf(document.documentElement.dataset.theme ?? '');
  const value = pickArt(saved()[theme], own[theme] ?? [], builtOf(theme), Date.now());
  clearTimeout(timer);
  if (artChoices(theme).choice === 'auto' && value) timer = setTimeout(show, TURN - (Date.now() % TURN) + 100);
  wanted = `${theme}/${value}`;
  if (shown.theme === theme && shown.value === value) return;
  if (shown.theme !== theme || !value) clear(); // never another theme's picture
  credit('back', value.startsWith('built:') ? builtOf(theme).find((b) => `built:${b.id}` === value) : undefined);
  if (!value) return;
  if (value === 'none') {
    document.documentElement.style.setProperty('--art', 'none'); // not the picture that the theme's CSS starts with
    shown = { theme, value };
    remember();
    return;
  }

  const name = value.slice(value.indexOf(':') + 1);
  const url = value.startsWith('own:')
    ? new URL(`/art/${theme}/${encodeURIComponent(name)}`, location.href).href
    : builtOf(theme).find((b) => b.id === name)!.url;
  const asked = wanted;
  const img = new Image();
  img.onload = () => {
    if (asked !== wanted) return;
    const d = document.documentElement;
    d.style.setProperty('--art', `url("${url.replace(/["\\]/g, '\\$&')}")`);
    d.dataset.art = img.naturalWidth <= 1000 ? 'pixel' : 'smooth';
    shown = { theme, value };
    remember();
  };
  img.onerror = () => {
    if (asked === wanted) clear();
  };
  img.src = url;
}

// Reads the list of the owner's pictures again, then shows the right one.
export async function refreshArt(): Promise<void> {
  if (!(store.demo || new URLSearchParams(location.search).has('demo'))) {
    try {
      const r = await fetch('/api/art');
      if (r.ok) own = (await r.json()) as Record<string, string[]>;
      else own = {};
    } catch {
      own = {}; // no server: built-ins only
    }
  }
  show();
  for (const fn of listeners) fn();
}

// The last picture at once, before the list is here: no jump from a built-in one to the owner's at each start.
function showLast(): void {
  try {
    const [theme, , fit, art] = JSON.parse(localStorage.getItem(LAST) || '[]') as string[];
    const d = document.documentElement;
    if (!art || theme !== setOf(d.dataset.theme ?? '')) return;
    d.style.setProperty('--art', art);
    if (fit) d.dataset.art = fit;
    shown = { theme, value: '' }; // still loaded again below: a built-in picture's address can be gone after an update
  } catch {
    /* blocked or bad: the list decides */
  }
}

export function startThemeArt(): void {
  mountArtFoot();
  showLast();
  window.addEventListener('themechange', show);
  void refreshArt();
}
