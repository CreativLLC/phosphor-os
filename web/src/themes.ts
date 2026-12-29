// Theme registry: the THEME choice in SETTINGS (settings.ts) and what each theme turns on.
//
// The page shows the theme id on <html data-theme="...">; amber and green also keep data-phosphor (their palettes
// live in theme.css, which every theme builds on). The inline script in index.html and login.html sets data-theme
// before first paint from the saved id, so it needs no edit for a new theme.
//
// Adding a theme:
//   1. One CSS file: themes/<id>.css. Every rule scoped under html[data-theme='<id>'] (tokens on
//      :root[data-theme='<id>'] so they beat the accent palettes). It loads by itself (the glob below), also on the
//      login page. Set the TOKEN CONTRACT tokens from theme.css (--ph, --bg, --font, ...) and most screens follow;
//      --sprite-dim / --sprite / --sprite-bright / --sprite-face recolor the pixel crew (sprites/engine.ts); the
//      scene's shading ramps (--sprite-skin-1 ...) go in sprites/palette.css.
//   2. One entry in THEMES below.
// One more color for MODERN: see the top of themes/modern.colors.css.
// The desktop app shows parts that a browser does not: the program bar (#programs: CHAT, DOCS, LAB, KEYS, saved sites) and
// the site view (.web-bar). Look at them in every theme, with a made-up window.phosphorShell (shellapi.ts).
// A flat theme (crt: false) should also switch off the CRT look in its CSS (see the top of themes/lcars.css),
// because the saved CRT level still applies for a moment before settings.ts runs.

import.meta.glob('./themes/*.css', { eager: true });

export type Theme = {
  id: string;
  label: string; // SETTINGS button
  family?: string; // looks that are one theme in several colors: one THEME button with this name, and a COLOR row
  color?: string; // its name in the COLOR row
  swatch?: readonly [ground: string, ...light: string[]]; // the dot on that button
  title: string; // SETTINGS button tooltip
  screen: string; // browser bar color (meta theme-color): the theme's --bg
  phosphor: boolean; // an amber/green style screen: sets data-phosphor too
  crt: boolean; // CRT effects (scanlines, glow, curve, flicker) apply; false = flat panel, the CRT setting waits
  accent: boolean; // the ACCENT COLOR setting applies; false = the theme sets --accent itself
  sounds: 'blip' | 'chirp' | 'console' | 'synth' | 'lute' | 'hall' | 'sonar' | 'glass'; // sound set in sound.ts
  boot: 'terminal' | 'lcars' | 'city' | 'quest' | 'book' | 'gate' | 'dive' | 'ring'; // boot screen in boot.ts
};

// MODERN in one more color (themes/modern.colors.css, where its colors are).
const modern = <I extends string, C extends string>(id: I, color: C, title: string, screen: string, swatch: [string, ...string[]]) =>
  ({ id: `modern-${id}` as const, family: 'MODERN', color, swatch, label: `MODERN ${color}` as const, title: `Modern and quiet: ${title}`, screen, phosphor: false, crt: false, accent: false, sounds: 'glass', boot: 'ring' }) as const satisfies Theme;

export const THEMES = [
  { id: 'amber', label: 'AMBER', title: 'Amber phosphor screen', screen: '#0b0700', phosphor: true, crt: true, accent: true, sounds: 'blip', boot: 'terminal' },
  { id: 'green', label: 'GREEN', title: 'Green phosphor screen', screen: '#010a03', phosphor: true, crt: true, accent: true, sounds: 'blip', boot: 'terminal' },
  { id: 'lcars', label: 'LCARS', title: 'Flat panels, rounded frames, color-coded blocks', screen: '#000000', phosphor: false, crt: false, accent: false, sounds: 'chirp', boot: 'lcars' },
  { id: 'cyber', label: 'CYBER', title: 'Neon city: smoked glass, magenta and cyan light, rain on the window', screen: '#05080f', phosphor: false, crt: false, accent: false, sounds: 'synth', boot: 'city' },
  { id: 'quest', label: '16-BIT', title: '16-bit role-playing game: blue windows, pixel type, a pixel world behind', screen: '#0a0b48', phosphor: false, crt: false, accent: false, sounds: 'console', boot: 'quest' },
  { id: 'parchment', label: 'PARCHMENT', title: 'An old book on a map table: warm paper, brown ink, red titles (light)', screen: '#cdb07a', phosphor: false, crt: false, accent: false, sounds: 'lute', boot: 'book' },
  { id: 'dungeon', label: 'DUNGEON', title: 'Old school high fantasy: black leather, iron and gold, blood red, gothic titles', screen: '#17120e', phosphor: false, crt: false, accent: false, sounds: 'hall', boot: 'gate' },
  { id: 'nautilus', label: 'NAUTILUS', title: 'A brass submarine in the deep sea: portholes, pipes, jellyfish and an octopus', screen: '#04202a', phosphor: false, crt: false, accent: false, sounds: 'sonar', boot: 'dive' },
  modern('white', 'WHITE', 'white paper and black ink (light)', '#f1f1ef', ['#ffffff', '#111110', '#9b9b94', '#45453f']),
  modern('sand', 'SAND', 'warm paper, coffee ink, a sea-green glow (light)', '#ede4d4', ['#fcf8f0', '#0e7c78', '#57b8a5', '#d8a24a']),
  modern('sage', 'SAGE', 'pale sage, forest ink, a leaf-green glow (light)', '#dfe8dd', ['#f8fbf6', '#2a7d4f', '#86c79a', '#3f93a8']),
  modern('mist', 'MIST', 'soft blue-grey paper, slate ink (light)', '#dde3ea', ['#f7f9fb', '#6f97bd', '#b3cde0', '#93a6cf']),
  modern('blush', 'BLUSH', 'soft dusty rose, wine ink (light)', '#f0e4e0', ['#fdf8f6', '#cf8f93', '#edc6bb', '#bd92b0']),
  modern('lilac', 'LILAC', 'soft lavender, violet ink (light)', '#e4e0ee', ['#faf9fd', '#9a8bcb', '#cdc2ea', '#dbacc9']),
  modern('clay', 'CLAY', 'warm taupe with espresso ink (middle)', '#b09c8d', ['#c4b2a4', '#fff4e6', '#f6c79c', '#fadfd6']),
  modern('tide', 'TIDE', 'grey-teal with deep sea ink (middle)', '#8aa3a4', ['#a3b8b8', '#f1fcf7', '#a6ebe2', '#d6e9ff']),
  modern('dusk', 'DUSK', 'violet-blue after sunset, light ink (middle)', '#474962', ['#474962', '#a9a6f2', '#f2c4d8', '#94bdf0']),
  modern('black', 'BLACK', 'black with a cool light of three colors (dark)', '#08080a', ['#08080a', '#6d5cff', '#27b8ff', '#ff5fa8']),
  modern('night', 'NIGHT', 'deep blue with an ice-blue light (dark)', '#080d1a', ['#080d1a', '#2f74ff', '#4be3ff', '#7d6bff']),
  modern('red', 'RED', 'black with one red light. It looks back at you (dark)', '#0a0606', ['#0a0606', '#ff2418', '#ff6a48', '#b80a10']),
  modern('slate', 'SLATE', 'soft grey-blue with a pale blue light (dark)', '#1c2027', ['#1c2027', '#7fa5cb', '#b0cddd', '#9a9fcd']),
  modern('pine', 'PINE', 'soft dark green with a pale green light (dark)', '#1a2320', ['#1a2320', '#72b193', '#b2d6b5', '#78adb0']),
  modern('plum', 'PLUM', 'soft dark violet with a pale pink light (dark)', '#231d27', ['#231d27', '#b78fc6', '#e0b2c6', '#9797d6']),
] as const satisfies readonly Theme[];

export type ThemeId = (typeof THEMES)[number]['id'];

// Ids that had another name (the inline script in index.html and login.html knows them too).
const RENAMED: Record<string, ThemeId> = { plain: 'modern-white', halo: 'modern-black' };

// A saved id, or undefined when there is no such theme.
export function savedTheme(v: unknown): ThemeId | undefined {
  const id = typeof v === 'string' ? (RENAMED[v] ?? v) : v;
  return isThemeId(id) ? id : undefined;
}

export function isThemeId(v: unknown): v is ThemeId {
  return THEMES.some((t) => t.id === v);
}

// Unknown ids (a removed theme, a typo) get the first theme.
export function themeOf(id: string | undefined): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}

// The looks that are one theme in several colors, in the order of the COLOR row.
export function familyOf(family: string): { id: ThemeId; theme: Theme }[] {
  return THEMES.map((t) => ({ id: t.id, theme: t as Theme })).filter((x) => x.theme.family === family);
}

// The theme on screen right now (data-theme, set by the inline script and settings.ts).
export function currentTheme(): Theme {
  return themeOf(document.documentElement.dataset.theme);
}

// Screen dots per CSS pixel as --dpr on <html>, for looks that draw in whole pixels (16-BIT). Follows zoom and moves to
// another screen.
function watchDpr(): void {
  document.documentElement.style.setProperty('--dpr', String(devicePixelRatio));
  matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', watchDpr, { once: true });
}
watchDpr();
