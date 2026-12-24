import { store } from './store.ts';

// The picture behind the windows: built-in ones plus the owner's own (server/art.ts, docs/ART.md).
// Sets --art and data-art="pixel|smooth" on <html>; the theme's CSS shows it.

type Built = { id: string; label: string; by: string; url: string };

// Built-in pictures per theme. `by` is the artist ('' = none to name).
const BUILT: Record<string, Built[]> = {
  // CraftPix.net, "Pixel Art Fantasy Game Battlegrounds" (OGA-BY 3.0, opengameart.org), made 4 times smaller (its real pixels).
  quest: [
    { id: 'ruins', label: 'Ruins', by: 'CraftPix', url: new URL('./themes/art/ruins.png', import.meta.url).href },
    { id: 'hall', label: 'Hall', by: 'CraftPix', url: new URL('./themes/art/hall.png', import.meta.url).href },
    { id: 'old-tree', label: 'Old tree', by: 'CraftPix', url: new URL('./themes/art/old-tree.png', import.meta.url).href },
  ],
  // Luis Zuno (ansimuz), "Warped City" and "Warped City 2" (CC0, opengameart.org); the first put together from its layers.
  cyber: [
    { id: 'city', label: 'City', by: 'ansimuz', url: new URL('./themes/art/city.png', import.meta.url).href },
    { id: 'rooftops', label: 'Rooftops', by: 'ansimuz', url: new URL('./themes/art/rooftops.png', import.meta.url).href },
  ],
  // Public domain, scans from commons.wikimedia.org. Shown faint, in the paper's own color.
  parchment: [
    { id: 'islandia', label: 'Islandia, 1590', by: 'Abraham Ortelius', url: new URL('./themes/art/islandia.webp', import.meta.url).href },
    { id: 'carta-marina', label: 'Carta marina, 1539', by: 'Olaus Magnus', url: new URL('./themes/art/carta-marina.webp', import.meta.url).href },
    { id: 'knights', label: 'Knights, 1877', by: 'Gustave Dor\u00e9', url: new URL('./themes/art/knights.webp', import.meta.url).href },
  ],
  // Public domain, photos of the paintings from commons.wikimedia.org.
  dungeon: [
    { id: 'pandemonium', label: 'Pandemonium, 1841', by: 'John Martin', url: new URL('./themes/art/pandemonium.webp', import.meta.url).href },
    { id: 'wrath', label: 'The Great Day of His Wrath, 1853', by: 'John Martin', url: new URL('./themes/art/wrath.webp', import.meta.url).href },
    { id: 'sadak', label: 'Sadak, 1812', by: 'John Martin', url: new URL('./themes/art/sadak.webp', import.meta.url).href },
  ],
};

const KEY = 'phosphor.art'; // { [theme]: 'auto' | 'own:<file>' | 'built:<id>' }, kept per device
const LAST = 'phosphor.art-last'; // [theme, choice, pixel or smooth, --art]
export const TURN = 5 * 60_000; // how long one picture stays on 'auto'

let own: Record<string, string[]> = {};
let shown = { theme: '', value: '' };
let wanted = ''; // newest picture asked for: a slower, older one must not win
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners: (() => void)[] = [];

// Which picture to show ('own:<file>', 'built:<id>' or '' for none). A saved choice that is gone counts as 'auto'.
export function pickArt(saved: string | undefined, files: string[], built: { id: string }[], now: number): string {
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
    ...(own[theme] ?? []).map((f) => ({ value: `own:${f}`, label: f.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ') })),
    ...(BUILT[theme] ?? []).map((b) => ({ value: `built:${b.id}`, label: b.by ? `${b.label}, by ${b.by}` : b.label })),
  ];
  const choice = saved()[theme] ?? 'auto';
  return { list, choice: list.some((c) => c.value === choice) ? choice : 'auto' };
}

export function setArtChoice(theme: string, value: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...saved(), [theme]: value }));
  } catch {
    /* storage blocked: the choice cannot be kept */
  }
  show();
  for (const fn of listeners) fn();
}

export function nextArt(theme: string): void {
  const { list } = artChoices(theme);
  const now = pickArt(saved()[theme], own[theme] ?? [], BUILT[theme] ?? [], Date.now());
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

function show(): void {
  const theme = document.documentElement.dataset.theme ?? '';
  const choice = saved()[theme];
  const value = pickArt(choice, own[theme] ?? [], BUILT[theme] ?? [], Date.now());
  clearTimeout(timer);
  if (artChoices(theme).choice === 'auto' && value) timer = setTimeout(show, TURN - (Date.now() % TURN) + 100);
  wanted = `${theme}/${value}`;
  if (shown.theme === theme && shown.value === value) return;
  if (shown.theme !== theme || !value) clear(); // never another theme's picture
  if (!value) return;

  const name = value.slice(value.indexOf(':') + 1);
  const url = value.startsWith('own:')
    ? new URL(`/art/${theme}/${encodeURIComponent(name)}`, location.href).href
    : BUILT[theme].find((b) => b.id === name)!.url;
  const asked = wanted;
  const img = new Image();
  img.onload = () => {
    if (asked !== wanted) return;
    const d = document.documentElement;
    d.style.setProperty('--art', `url("${url.replace(/["\\]/g, '\\$&')}")`);
    d.dataset.art = img.naturalWidth <= 1000 ? 'pixel' : 'smooth';
    shown = { theme, value };
    try {
      localStorage.setItem(LAST, JSON.stringify([theme, value, d.dataset.art, d.style.getPropertyValue('--art')]));
    } catch {
      /* storage blocked: the next start shows the built-in one for a moment */
    }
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
    if (!art || theme !== d.dataset.theme) return;
    d.style.setProperty('--art', art);
    d.dataset.art = fit;
    shown = { theme, value: '' }; // still loaded again below: a built-in picture's address can be gone after an update
  } catch {
    /* blocked or bad: the list decides */
  }
}

export function startThemeArt(): void {
  showLast();
  window.addEventListener('themechange', show);
  void refreshArt();
}
