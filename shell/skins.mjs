// Skins: the Retro look on the owner's self-hosted web apps when they show in the app's site panes (shell/web.mjs).
// The page (web/src/station.ts) says which addresses get which app's skin (STATION > SKIN per service) and the
// app's theme; this file builds the CSS and puts it into those pages with webContents.insertCSS on every new
// page, and swaps it when the theme changes. Nothing else on the page is touched (no scripts).
//
// CSS: shell/skins/<file>.css per app, written against the --rc-* variables below, so one file serves all
// themes. base.css (frame, scrollbars, selection) goes on every skinned page. Readability first: where an app's
// own colors could not be made readable, its file leaves them alone and only base.css applies (generic.css).
// Fonts are embedded as data: URLs (VT323 from node_modules, Antonio from the LCARS theme's folder when present):
// a page's own Content-Security-Policy usually allows data: fonts and never our server.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');

// App kind (shared/station.ts) -> CSS file in shell/skins/. Others: generic.
export const SKIN_FILES = {
  nextcloud: 'nextcloud',
  'nextcloud-aio': 'nextcloud',
  immich: 'immich',
  plex: 'plex',
  sonarr: 'arr',
  radarr: 'arr',
  prowlarr: 'arr',
  lidarr: 'arr',
  readarr: 'arr',
  unraid: 'unraid',
};
// Skins that recolor the whole page dark; only these get the faint scanlines (on a light page they cost readability).
const DARK_PAGES = new Set(['nextcloud', 'immich', 'plex', 'arr']);

const MONO = "'Cascadia Mono', 'JetBrains Mono', 'JetBrainsMono Nerd Font', Consolas, 'DejaVu Sans Mono', ui-monospace, monospace";

// The app's themes (web/src/theme.css amber and green; the others in web/src/themes/). rgb: "r, g, b" for rgba();
// tri: "r g b" for apps that use rgb(var(--x) / alpha); logo: a filter that turns a white logo into the theme color.
export const PALETTES = {
  amber: {
    bgRgb: '11, 7, 0', tri: { bg: '11 7 0', fg: '255 176 0', gray: '21 14 3', primary: '255 176 0', dim: '176 124 8', alert: '255 106 77', ok: '255 214 138' },
    bg: '#0b0700', raise: '#150e03', deep: '#070400', hover: '#231707', text: '#ffb000', bright: '#ffd68a', dim: '#bb8509', rgb: '255, 176, 0',
    head: '#ffd68a', primary: '#ffb000', onPrimary: '#0b0700', second: '#bb8509', onSecond: '#0b0700', alert: '#ff6a4d', ok: '#ffd68a',
    font: MONO, display: "'RC VT323', " + MONO, radius: '0px', pill: '0px', frame: '#ffb000', frameW: '2px', frameTop: '2px', frameSide: '2px', frameR: '0px',
    glow: '0 0 6px rgba(255, 176, 0, 0.35)', logo: 'sepia(1) brightness(0.62) saturate(56.5) hue-rotate(-17deg)',
  },
  green: {
    bgRgb: '1, 10, 3', tri: { bg: '1 10 3', fg: '51 255 102', gray: '4 20 10', primary: '51 255 102', dim: '35 168 69', alert: '255 106 77', ok: '182 255 201' },
    bg: '#010a03', raise: '#04140a', deep: '#000501', hover: '#082012', text: '#33ff66', bright: '#b6ffc9', dim: '#23a845', rgb: '51, 255, 102',
    head: '#b6ffc9', primary: '#33ff66', onPrimary: '#010a03', second: '#23a845', onSecond: '#010a03', alert: '#ff6a4d', ok: '#b6ffc9',
    font: MONO, display: "'RC VT323', " + MONO, radius: '0px', pill: '0px', frame: '#33ff66', frameW: '2px', frameTop: '2px', frameSide: '2px', frameR: '0px',
    glow: '0 0 6px rgba(51, 255, 102, 0.35)', logo: 'sepia(1) brightness(0.88) saturate(16) hue-rotate(59deg)',
  },
  lcars: {
    bgRgb: '0, 0, 0', tri: { bg: '0 0 0', fg: '255 204 153', gray: '17 15 26', primary: '255 153 0', dim: '170 165 216', alert: '255 85 68', ok: '255 204 102' },
    bg: '#000000', raise: '#110f1a', deep: '#000000', hover: '#1d1a2c', text: '#ffcc99', bright: '#ffe7cf', dim: '#aaa5d8', rgb: '163, 160, 232',
    head: '#ff9900', primary: '#ff9900', onPrimary: '#000000', second: '#cc99cc', onSecond: '#000000', alert: '#ff5544', ok: '#ffcc66',
    font: "system-ui, 'Segoe UI', Roboto, 'Noto Sans', sans-serif", display: "'Antonio', 'Bahnschrift', 'Roboto Condensed', 'Arial Narrow', sans-serif",
    radius: '14px', pill: '999px', frame: '#ff9900', frameW: '10px', frameTop: '5px', frameSide: '0px', frameR: '26px',
    glow: 'none', logo: 'sepia(1) brightness(0.66) saturate(20) hue-rotate(-23deg)',
  },
  cyber: {
    bgRgb: '5, 8, 15', tri: { bg: '5 8 15', fg: '211 232 242', gray: '10 18 32', primary: '53 228 255', dim: '134 166 184', alert: '255 77 94', ok: '53 228 255' },
    bg: '#05080f', raise: '#0a1220', deep: '#02050b', hover: '#12203a', text: '#d3e8f2', bright: '#ffffff', dim: '#86a6b8', rgb: '53, 228, 255',
    head: '#35e4ff', primary: '#35e4ff', onPrimary: '#04070d', second: '#ff2f92', onSecond: '#04070d', alert: '#ff4d5e', ok: '#35e4ff',
    font: "'Chakra Petch', 'Segoe UI', system-ui, sans-serif", display: "'Chakra Petch', 'Segoe UI', system-ui, sans-serif",
    radius: '0px', pill: '0px', frame: '#ff2f92', frameW: '2px', frameTop: '2px', frameSide: '0px', frameR: '0px', glow: 'none', logo: 'none',
  },
  quest: {
    bgRgb: '10, 11, 72', tri: { bg: '10 11 72', fg: '246 248 255', gray: '20 22 107', primary: '63 230 224', dim: '166 171 208', alert: '255 148 132', ok: '126 240 122' },
    bg: '#0a0b48', raise: '#14166b', deep: '#06073e', hover: '#2a2c8c', text: '#f6f8ff', bright: '#ffe66a', dim: '#a6abd0', rgb: '166, 171, 208',
    head: '#3fe6e0', primary: '#3fe6e0', onPrimary: '#05061c', second: '#a6abd0', onSecond: '#05061c', alert: '#ff9484', ok: '#7ef07a',
    font: MONO, display: "'Pixel Operator', " + MONO, radius: '4px', pill: '4px', frame: '#c8cce0', frameW: '3px', frameTop: '3px', frameSide: '3px', frameR: '6px',
    glow: 'none', logo: 'none',
  },
  parchment: {
    bgRgb: '239, 226, 197', tri: { bg: '239 226 197', fg: '56 39 26', gray: '228 209 168', primary: '147 48 29', dim: '107 78 52', alert: '147 48 29', ok: '74 100 38' },
    bg: '#efe2c5', raise: '#f8efd9', deep: '#e4d1a8', hover: '#ecd9ae', text: '#38271a', bright: '#1f120c', dim: '#6b4e34', rgb: '92, 58, 28',
    head: '#93301d', primary: '#93301d', onPrimary: '#fdf3e0', second: '#4a301c', onSecond: '#f8efd9', alert: '#93301d', ok: '#4a6426',
    font: "'Alegreya', 'Palatino Linotype', Palatino, Georgia, serif", display: "'IM Fell English SC', 'Alegreya', Georgia, serif",
    radius: '3px', pill: '3px', frame: '#5c3a1c', frameW: '1px', frameTop: '1px', frameSide: '1px', frameR: '2px', glow: 'none', logo: 'none',
  },
  dungeon: {
    bgRgb: '23, 18, 14', tri: { bg: '23 18 14', fg: '234 223 200', gray: '42 34 27', primary: '224 173 76', dim: '179 162 133', alert: '255 122 94', ok: '165 194 104' },
    bg: '#17120e', raise: '#241c16', deep: '#0b0806', hover: '#33271d', text: '#eadfc8', bright: '#fff6e2', dim: '#b3a285', rgb: '224, 173, 76',
    head: '#e0ad4c', primary: '#8f1811', onPrimary: '#fff1d6', second: '#e0ad4c', onSecond: '#17120e', alert: '#ff7a5e', ok: '#a5c268',
    font: "'Vollkorn', 'Palatino Linotype', Palatino, Georgia, serif", display: "'Pirata One', 'Vollkorn', Georgia, serif",
    radius: '2px', pill: '2px', frame: '#a87a2a', frameW: '2px', frameTop: '2px', frameSide: '2px', frameR: '0px', glow: 'none', logo: 'none',
  },
  nautilus: {
    bgRgb: '4, 32, 42', tri: { bg: '4 32 42', fg: '227 243 236', gray: '15 60 71', primary: '236 194 116', dim: '147 185 182', alert: '255 154 133', ok: '163 224 143' },
    bg: '#04202a', raise: '#0a2c36', deep: '#021119', hover: '#11434f', text: '#e3f3ec', bright: '#f6fffb', dim: '#93b9b6', rgb: '236, 194, 116',
    head: '#ecc274', primary: '#c2412e', onPrimary: '#ffffff', second: '#f6c35c', onSecond: '#2a1700', alert: '#ff9a85', ok: '#a3e08f',
    font: "'Alegreya Sans', 'Gill Sans', 'Trebuchet MS', sans-serif", display: "'Amarante', 'Alegreya Sans', Georgia, serif",
    radius: '10px', pill: '10px', frame: '#a37a35', frameW: '2px', frameTop: '2px', frameSide: '2px', frameR: '10px', glow: 'none', logo: 'none',
  },
};

// MODERN: one shape, fifteen colors (web/src/themes/modern.colors.css). Colors as [r, g, b].
const MODERN = {
  //      page             raised           ground           hover            text             ink              dim              red              green
  white: [[255, 255, 255], [245, 245, 243], [241, 241, 239], [233, 233, 230], [58, 58, 54], [17, 17, 16], [98, 98, 91], [171, 31, 22], [31, 107, 56]],
  sand: [[252, 248, 240], [244, 239, 231], [237, 228, 212], [230, 220, 203], [74, 60, 46], [43, 32, 22], [107, 91, 72], [171, 31, 22], [31, 107, 56]],
  sage: [[248, 251, 246], [239, 242, 237], [223, 232, 221], [214, 224, 212], [51, 72, 59], [18, 36, 26], [75, 96, 82], [171, 31, 22], [31, 107, 56]],
  mist: [[247, 249, 251], [236, 240, 244], [221, 227, 234], [211, 218, 226], [70, 84, 103], [46, 60, 78], [80, 93, 111], [156, 52, 43], [41, 97, 65]],
  blush: [[253, 248, 246], [246, 236, 233], [240, 228, 224], [232, 217, 213], [107, 74, 78], [86, 50, 56], [116, 87, 89], [156, 52, 43], [41, 97, 65]],
  lilac: [[250, 249, 253], [240, 237, 246], [228, 224, 238], [218, 213, 231], [87, 78, 113], [64, 54, 96], [96, 87, 118], [156, 52, 43], [41, 97, 65]],
  clay: [[196, 178, 164], [211, 198, 188], [176, 156, 141], [184, 165, 151], [47, 33, 24], [30, 19, 12], [57, 42, 32], [107, 16, 10], [13, 59, 32]],
  tide: [[163, 184, 184], [187, 202, 202], [138, 163, 164], [150, 172, 173], [18, 41, 45], [8, 28, 32], [23, 46, 50], [107, 16, 10], [13, 59, 32]],
  dusk: [[74, 76, 102], [82, 83, 114], [71, 73, 98], [96, 97, 130], [238, 237, 248], [255, 255, 255], [223, 222, 238], [255, 201, 193], [196, 240, 210]],
  black: [[12, 12, 15], [21, 21, 26], [8, 8, 10], [36, 36, 43], [198, 199, 209], [245, 245, 249], [144, 145, 160], [255, 122, 112], [116, 219, 160]],
  night: [[11, 18, 33], [19, 28, 49], [8, 13, 26], [33, 45, 74], [185, 199, 226], [238, 244, 255], [134, 150, 182], [255, 122, 112], [116, 219, 160]],
  red: [[15, 9, 9], [25, 16, 16], [10, 6, 6], [43, 29, 28], [210, 193, 189], [251, 242, 239], [160, 140, 136], [255, 122, 112], [116, 219, 160]],
  slate: [[31, 36, 43], [40, 46, 56], [28, 32, 39], [56, 64, 78], [185, 194, 207], [228, 233, 240], [159, 171, 186], [243, 154, 144], [154, 211, 176]],
  pine: [[29, 39, 35], [37, 50, 45], [26, 35, 32], [51, 68, 61], [181, 198, 188], [227, 237, 230], [157, 177, 165], [243, 154, 144], [154, 211, 176]],
  plum: [[39, 32, 43], [50, 42, 56], [35, 29, 39], [70, 59, 78], [201, 188, 204], [238, 230, 239], [180, 165, 184], [243, 154, 144], [154, 211, 176]],
};
for (const [name, [page, raise, ground, hover, text, ink, dim, alert, ok]] of Object.entries(MODERN)) {
  const hex = (c) => `#${c.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  const tri = (c) => c.join(' ');
  const font = "'Geist', 'Segoe UI', system-ui, sans-serif";
  PALETTES[`modern-${name}`] = {
    bgRgb: page.join(', '), tri: { bg: tri(page), fg: tri(text), gray: tri(raise), primary: tri(ink), dim: tri(dim), alert: tri(alert), ok: tri(ok) },
    bg: hex(page), raise: hex(raise), deep: hex(ground), hover: hex(hover), text: hex(text), bright: hex(ink), dim: hex(dim), rgb: ink.join(', '),
    head: hex(ink), primary: hex(ink), onPrimary: hex(page), second: hex(hover), onSecond: hex(ink), alert: hex(alert), ok: hex(ok), font, display: font,
    radius: '8px', pill: '8px', frame: hex(hover), frameW: '1px', frameTop: '1px', frameSide: '1px', frameR: '12px', glow: 'none', logo: 'none',
  };
}

const files = new Map();
function read(name) {
  if (!files.has(name)) {
    let css = '';
    try {
      css = readFileSync(join(HERE, 'skins', `${name}.css`), 'utf8');
    } catch {
      /* missing file: no skin rules */
    }
    files.set(name, css);
  }
  return files.get(name);
}

// A font file as a data: URL @font-face, or '' when the file is not there.
const faces = new Map();
function face(family, rel, weight = 400) {
  const key = `${family}|${rel}|${weight}`;
  if (!faces.has(key)) {
    const file = join(ROOT, rel);
    faces.set(key, existsSync(file) ? `@font-face { font-family: ${family}; font-weight: ${weight}; font-display: block; src: url(data:font/woff2;base64,${readFileSync(file).toString('base64')}) format('woff2'); }` : '');
  }
  return faces.get(key);
}

function fonts(theme) {
  if (theme === 'lcars') return [face("'Antonio'", 'web/src/fonts/antonio/antonio-latin-400-normal.woff2'), face("'Antonio'", 'web/src/fonts/antonio/antonio-latin-700-normal.woff2', 700)].join('\n');
  if (theme === 'cyber') return [400, 600].map((w) => face("'Chakra Petch'", `web/src/fonts/chakra-petch/chakra-petch-latin-${w}-normal.woff2`, w)).join('\n');
  if (theme === 'quest') return face("'Pixel Operator'", 'web/src/fonts/pixel-operator/pixel-operator-bold.woff2');
  if (theme === 'parchment')
    return [
      ...[400, 700].map((w) => face("'Alegreya'", `web/src/fonts/alegreya/alegreya-latin-${w}-normal.woff2`, w)),
      face("'IM Fell English SC'", 'web/src/fonts/im-fell-english-sc/im-fell-english-sc-latin-400-normal.woff2'),
    ].join('\n');
  if (theme === 'dungeon')
    return [...[400, 700].map((w) => face("'Vollkorn'", `web/src/fonts/vollkorn/vollkorn-latin-${w}-normal.woff2`, w)), face("'Pirata One'", 'web/src/fonts/pirata-one/pirata-one-latin-400-normal.woff2')].join('\n');
  if (theme === 'nautilus')
    return [
      ...[400, 700].map((w) => face("'Alegreya Sans'", `web/src/fonts/alegreya-sans/alegreya-sans-latin-${w}-normal.woff2`, w)),
      face("'Amarante'", 'web/src/fonts/amarante/amarante-latin-400-normal.woff2'),
    ].join('\n');
  if (theme.startsWith('modern-')) return face("'Geist'", 'web/src/fonts/geist/geist-latin-wght-normal.woff2', '100 900');
  return face("'RC VT323'", 'node_modules/@fontsource/vt323/files/vt323-latin-400-normal.woff2');
}

function vars(p) {
  return `:root, :root body, [data-themes] {
  --rc-bg: ${p.bg}; --rc-raise: ${p.raise}; --rc-deep: ${p.deep}; --rc-hover: ${p.hover};
  --rc-text: ${p.text}; --rc-bright: ${p.bright}; --rc-dim: ${p.dim}; --rc-rgb: ${p.rgb};
  --rc-line: rgba(${p.rgb}, 0.32); --rc-faint: rgba(${p.rgb}, 0.12);
  --rc-head: ${p.head}; --rc-primary: ${p.primary}; --rc-on-primary: ${p.onPrimary}; --rc-second: ${p.second}; --rc-on-second: ${p.onSecond};
  --rc-alert: ${p.alert}; --rc-ok: ${p.ok};
  --rc-font: ${p.font}; --rc-display: ${p.display};
  --rc-radius: ${p.radius}; --rc-pill: ${p.pill};
  --rc-frame: ${p.frame}; --rc-frame-w: ${p.frameW}; --rc-frame-top: ${p.frameTop}; --rc-frame-side: ${p.frameSide}; --rc-frame-r: ${p.frameR};
  --rc-glow: ${p.glow}; --rc-logo-filter: ${p.logo}; --rc-bg-rgb: ${p.bgRgb}; --rc-alert-rgb: ${p.tri.alert.replaceAll(' ', ', ')};
  --rc-t-bg: ${p.tri.bg}; --rc-t-fg: ${p.tri.fg}; --rc-t-gray: ${p.tri.gray}; --rc-t-primary: ${p.tri.primary};
  --rc-t-dim: ${p.tri.dim}; --rc-t-alert: ${p.tri.alert}; --rc-t-ok: ${p.tri.ok};
}`;
}

// Faint scanlines, only when the app's CRT effect is on (amber and green only; the others are flat). Static: no animation.
function scanlines(crt) {
  const a = crt === 'high' ? 0.12 : 0.07;
  return `html::before { content: ''; position: fixed; inset: 0; z-index: 2147483646; pointer-events: none;
  background: repeating-linear-gradient(to bottom, transparent 0, rgba(0, 0, 0, ${a}) 1px, transparent 3px); }`;
}

export const isSkinTheme = (t) => Object.hasOwn(PALETTES, t);

// The whole CSS for one app kind in one theme.
export function skinCss(kind, theme = 'amber', crt = 'off') {
  const t = isSkinTheme(theme) ? theme : 'amber';
  const file = SKIN_FILES[kind] ?? 'generic';
  const parts = [fonts(t), vars(PALETTES[t]), read('base'), read(file)];
  if ((t === 'amber' || t === 'green') && DARK_PAGES.has(file) && (crt === 'low' || crt === 'high')) parts.push(scanlines(crt));
  return parts.filter(Boolean).join('\n');
}

// From the page: { theme, crt, sites: [{ origin, kind }] }. Anything odd is dropped.
function clean(cfg) {
  const out = { theme: 'amber', crt: 'off', sites: [] };
  if (!cfg || typeof cfg !== 'object') return out;
  if (isSkinTheme(cfg.theme)) out.theme = cfg.theme;
  if (['off', 'low', 'high'].includes(cfg.crt)) out.crt = cfg.crt;
  if (Array.isArray(cfg.sites)) {
    for (const s of cfg.sites.slice(0, 100)) {
      if (typeof s?.origin !== 'string' || typeof s.kind !== 'string' || !/^[a-z-]{1,32}$/.test(s.kind)) continue;
      try {
        const u = new URL(s.origin);
        if (/^https?:$/.test(u.protocol) && !out.sites.some((x) => x.origin === u.origin)) out.sites.push({ origin: u.origin, kind: s.kind });
      } catch {
        /* not an address */
      }
    }
  }
  return out;
}

// One per desktop app window. attach(wc) for every site pane; set(cfg) when the page sends the list or theme.
export function skinner() {
  let cfg = clean(null);
  const panes = new Map(); // webContents -> { key, ids }: the CSS in its current page

  const wanted = (wc) => {
    let origin = '';
    try {
      origin = new URL(wc.getURL()).origin;
    } catch {
      return null;
    }
    const site = cfg.sites.find((s) => s.origin === origin);
    return site ? { kind: site.kind, key: `${site.kind}|${cfg.theme}|${cfg.crt}` } : null;
  };

  async function apply(wc) {
    const st = panes.get(wc);
    if (!st || wc.isDestroyed()) return;
    const want = wanted(wc);
    const key = want?.key ?? '';
    if (key === st.key) return;
    st.key = key;
    const old = st.ids;
    st.ids = [];
    for (const id of old) await wc.removeInsertedCSS(id).catch(() => {});
    if (!want || wc.isDestroyed()) return;
    const id = await wc.insertCSS(skinCss(want.kind, cfg.theme, cfg.crt), { cssOrigin: 'author' }).catch(() => null);
    // The page changed while the CSS went in: the next event puts it in again.
    if (id && panes.get(wc) === st && st.key === key) st.ids.push(id);
  }

  return {
    set(next) {
      cfg = clean(next);
      for (const wc of panes.keys()) void apply(wc);
    },
    attach(wc) {
      if (panes.has(wc)) return;
      const st = { key: '', ids: [] };
      panes.set(wc, st);
      // A new page has none of the old page's CSS: start over. dom-ready covers a page that was still loading.
      wc.on('did-navigate', () => {
        st.key = '';
        st.ids = [];
        void apply(wc);
      });
      wc.on('dom-ready', () => void apply(wc));
      wc.once('destroyed', () => panes.delete(wc));
    },
    config: () => cfg,
  };
}
