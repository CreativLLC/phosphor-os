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
// A flat theme (crt: false) should also switch off the CRT look in its CSS (see the top of themes/lcars.css),
// because the saved CRT level still applies for a moment before settings.ts runs.

import.meta.glob('./themes/*.css', { eager: true });

export type Theme = {
  id: string;
  label: string; // SETTINGS button
  title: string; // SETTINGS button tooltip
  screen: string; // browser bar color (meta theme-color): the theme's --bg
  phosphor: boolean; // an amber/green style screen: sets data-phosphor too
  crt: boolean; // CRT effects (scanlines, glow, curve, flicker) apply; false = flat panel, the CRT setting waits
  accent: boolean; // the ACCENT COLOR setting applies; false = the theme sets --accent itself
  sounds: 'blip' | 'chirp' | 'console' | 'synth' | 'lute' | 'hall' | 'tap' | 'glass'; // sound set in sound.ts
  boot: 'terminal' | 'lcars' | 'city' | 'quest' | 'book' | 'gate' | 'line' | 'ring'; // boot screen in boot.ts
};

export const THEMES = [
  { id: 'amber', label: 'AMBER', title: 'Amber phosphor screen', screen: '#0b0700', phosphor: true, crt: true, accent: true, sounds: 'blip', boot: 'terminal' },
  { id: 'green', label: 'GREEN', title: 'Green phosphor screen', screen: '#010a03', phosphor: true, crt: true, accent: true, sounds: 'blip', boot: 'terminal' },
  { id: 'lcars', label: 'LCARS', title: 'Flat panels, rounded frames, color-coded blocks', screen: '#000000', phosphor: false, crt: false, accent: false, sounds: 'chirp', boot: 'lcars' },
  { id: 'cyber', label: 'CYBER', title: 'Neon city: smoked glass, magenta and cyan light, rain on the window', screen: '#05080f', phosphor: false, crt: false, accent: false, sounds: 'synth', boot: 'city' },
  { id: 'quest', label: '16-BIT', title: '16-bit role-playing game: blue windows, pixel type, a pixel world behind', screen: '#0a0b48', phosphor: false, crt: false, accent: false, sounds: 'console', boot: 'quest' },
  { id: 'parchment', label: 'PARCHMENT', title: 'An old book on a map table: warm paper, brown ink, red titles (light)', screen: '#cdb07a', phosphor: false, crt: false, accent: false, sounds: 'lute', boot: 'book' },
  { id: 'dungeon', label: 'DUNGEON', title: 'Old school high fantasy: black leather, iron and gold, blood red, gothic titles', screen: '#17120e', phosphor: false, crt: false, accent: false, sounds: 'hall', boot: 'gate' },
  { id: 'plain', label: 'PLAIN', title: 'Modern and quiet: a white sheet, black type, one line (light)', screen: '#f1f1ef', phosphor: false, crt: false, accent: false, sounds: 'tap', boot: 'line' },
  { id: 'halo', label: 'HALO', title: 'Modern and dark: one ring of light that shows what the AI does', screen: '#08080a', phosphor: false, crt: false, accent: false, sounds: 'glass', boot: 'ring' },
] as const satisfies readonly Theme[];

export type ThemeId = (typeof THEMES)[number]['id'];

export function isThemeId(v: unknown): v is ThemeId {
  return THEMES.some((t) => t.id === v);
}

// Unknown ids (a removed theme, a typo) get the first theme.
export function themeOf(id: string | undefined): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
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
