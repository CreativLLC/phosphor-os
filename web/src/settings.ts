import './settings.css';
import { alertsSection } from './alerts.ts';
import { cleanupSection } from './cleanup.ts';
import { funSection } from './funsection.ts';
import { newChatsSection } from './newchats.ts';
import { securitySection } from './security.ts';
import { artChoices, nextArt, onArt, refreshArt, setArtChoice, setOf } from './themeart.ts';
import { THEMES, familyOf, savedTheme, themeOf, type Theme, type ThemeId } from './themes.ts';
import { button, el, elc } from './ui.ts';
import { voiceSection } from './voicesettings.ts';

// Display and sound settings, kept in this browser (localStorage).
// The inline script in index.html / login.html applies theme, crt and size before first paint;
// keep its key and values in step with this file.
// Fires 'themechange' on window when colors or glow change, so canvas sprites can repaint.

export type Settings = {
  theme: ThemeId; // themes.ts. Saved as 'phosphor' (amber | green) before there were other themes.
  colors: Record<string, ThemeId>; // the color last picked in a theme with a COLOR row, by its family name (MODERN)
  crt: 'off' | 'low' | 'high';
  sound: boolean;
  size: 's' | 'm' | 'l';
  accent: 'cyan' | 'pink' | 'off';
  hints: boolean; // NOTE HINTS: pages of your notes that fit go along with a message (server/brain.ts)
};

const KEY = 'phosphor.settings';

let current: Settings = load();
const listeners = new Set<(s: Settings, changed: keyof Settings) => void>();

export function getSettings(): Settings {
  return current;
}

export function onSettings(fn: (s: Settings, changed: keyof Settings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  if (current[key] === value) return;
  const before = current.theme;
  current = { ...current, [key]: value };
  for (const id of key === 'theme' ? [before, current.theme] : []) {
    const { family } = themeOf(id);
    if (family) current.colors = { ...current.colors, [family]: id };
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage blocked: the setting still works until reload */
  }
  apply();
  if (key === 'theme' || key === 'crt' || key === 'accent') window.dispatchEvent(new Event('themechange'));
  for (const fn of listeners) fn(current, key);
}

function load(): Settings {
  let saved: Partial<Settings> & { phosphor?: unknown } = {};
  try {
    saved = (JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Settings>) ?? {};
  } catch {
    /* blocked or bad JSON: defaults */
  }
  return {
    theme: savedTheme(saved.theme) ?? (saved.phosphor === 'green' ? 'green' : 'amber'),
    colors: Object.fromEntries(Object.entries(saved.colors ?? {}).flatMap(([k, v]) => (savedTheme(v) ? [[k, savedTheme(v)!]] : []))),
    crt: saved.crt === 'off' || saved.crt === 'low' ? saved.crt : 'high',
    sound: saved.sound !== false,
    size: saved.size === 's' || saved.size === 'l' ? saved.size : 'm',
    accent: saved.accent === 'pink' || saved.accent === 'off' ? saved.accent : 'cyan',
    hints: saved.hints !== false,
  };
}

function apply(): void {
  const d = document.documentElement;
  const t = themeOf(current.theme);
  d.dataset.theme = t.id;
  if (t.phosphor) d.dataset.phosphor = t.id;
  else delete d.dataset.phosphor;
  // A flat theme shows no CRT effects; the saved level stays for the other themes.
  d.dataset.crt = t.crt ? current.crt : 'off';
  d.dataset.size = current.size;
  d.dataset.accent = current.accent;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.screen);
}

// Scanlines look even only when their period is a whole number of device pixels (Windows 125% scaling, phones).
function snapScanlines(): void {
  const dpr = window.devicePixelRatio || 1;
  const px = Math.max(2, Math.round(3 * dpr)) / dpr;
  document.documentElement.style.setProperty('--scan-h', `${px.toFixed(4)}px`);
}

type Choice<K extends keyof Settings> = { label: string; value: Settings[K]; title?: string };

export function mountSettings(root: HTMLElement): void {
  const before = document.documentElement.dataset.theme;
  apply();
  if (before !== current.theme) window.dispatchEvent(new Event('themechange'));
  snapScanlines();
  window.addEventListener('resize', snapScanlines);

  const open = button('SETTINGS', () => toggle(), 'settings-btn');
  open.setAttribute('aria-haspopup', 'true');
  open.setAttribute('aria-expanded', 'false');
  open.title = 'Display and sound settings';

  const pop = el('div', 'settings-pop');
  pop.hidden = true;
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Settings');

  const rows: (() => void)[] = [];
  // usedBy: rows that only some themes use (CRT, accent) go dim with a note under the others; the choice is kept.
  const row = <K extends keyof Settings>(label: string, key: K, choices: Choice<K>[], usedBy?: keyof Pick<Theme, 'crt' | 'accent'>) => {
    const r = el('div', 'set-row');
    const seg = el('div', choices.length > 4 ? 'seg seg-many' : 'seg');
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', label);
    const btns = choices.map((c) => {
      const b = button(c.label, () => setSetting(key, c.value));
      if (c.title) b.title = c.title;
      b.dataset.v = String(c.value);
      return b;
    });
    seg.append(...btns);
    const note = el('div', 'set-note');
    note.hidden = true;
    const sync = () => {
      const t = themeOf(current.theme);
      const used = !usedBy || t[usedBy];
      btns.forEach((b, i) => {
        const on = current[key] === choices[i].value;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
        b.disabled = !used;
      });
      r.classList.toggle('set-unused', !used);
      note.hidden = used;
      note.textContent = used ? '' : `Not used by ${t.family ?? t.label}. Kept for the other themes.`;
    };
    rows.push(sync);
    r.append(el('div', 'set-label', label), seg, note);
    return r;
  };

  // THEME: one button per look. A look that comes in several colors has one button (it comes back in the color last
  // picked) and shows its colors in the COLOR row under it.
  const looks = [...new Set(THEMES.map((t) => (t as Theme).family ?? t.id))];
  const themeRow = () => {
    const r = el('div', 'set-row');
    const seg = el('div', 'seg seg-many');
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'THEME');
    const btns = looks.map((look) => {
      const colors = familyOf(look);
      const one = THEMES.find((t) => t.id === look);
      const b = button(one?.label ?? look, () => setSetting('theme', one?.id ?? current.colors[look] ?? colors[0].id));
      b.title = one?.title ?? `Modern and quiet: one ring of light that shows what the AI does, in ${colors.length} colors`;
      b.dataset.v = look;
      return b;
    });
    seg.append(...btns);
    rows.push(() => {
      const t = themeOf(current.theme);
      for (const b of btns) {
        const on = b.dataset.v === (t.family ?? t.id);
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      }
    });
    r.append(el('div', 'set-label', 'THEME'), seg);
    return r;
  };

  const colorRow = () => {
    const r = el('div', 'set-row set-colors');
    const seg = el('div', 'seg seg-many');
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'COLOR');
    let shown = '';
    rows.push(() => {
      const { family = '' } = themeOf(current.theme);
      r.hidden = !family;
      if (family !== shown) {
        shown = family;
        seg.replaceChildren(
          ...familyOf(family).map(({ id, theme }) => {
            const b = button('', () => setSetting('theme', id));
            const dot = el('i', 'set-dot');
            const [ground, ...light] = theme.swatch ?? ['transparent'];
            dot.style.setProperty('--dot', ground);
            dot.style.setProperty('--dot-light', [...light, light[0]].join(', '));
            b.append(dot, elc('span', '', theme.color ?? theme.label));
            b.title = theme.title;
            b.dataset.v = id;
            return b;
          }),
        );
      }
      for (const b of seg.querySelectorAll('button')) {
        const on = b.dataset.v === current.theme;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      }
    });
    r.append(el('div', 'set-label', 'COLOR'), seg);
    return r;
  };

  // PICTURE: what the current theme shows behind the windows (themeart.ts). Hidden when it has none.
  const pictureRow = () => {
    const r = el('div', 'set-row');
    const pick = el('select');
    pick.setAttribute('aria-label', 'Picture');
    pick.onchange = () => setArtChoice(current.theme, pick.value);
    const next = button('NEXT', () => nextArt(current.theme));
    next.title = 'Show the next picture';
    const line = el('div', 'set-picture');
    line.append(pick, next);
    const note = el('div', 'set-note');
    const sync = () => {
      const { list, choice } = artChoices(current.theme);
      r.hidden = !list.length;
      pick.replaceChildren(...[{ value: 'auto', label: 'New every 5 min' }, { value: 'none', label: 'None' }, ...list].map((c) => new Option(c.label, c.value)));
      pick.value = choice;
      note.textContent = `Your own pictures: put them in data/art/${setOf(current.theme)} on the PC.`;
    };
    rows.push(sync);
    onArt(sync);
    r.append(el('div', 'set-label', 'PICTURE'), line, note);
    return r;
  };

  const newChats = newChatsSection();
  pop.append(
    el('div', 'set-head', 'SETTINGS'),
    themeRow(),
    colorRow(),
    pictureRow(),
    row(
      'CRT EFFECTS',
      'crt',
      [
        { label: 'OFF', value: 'off', title: 'Flat screen, no glow' },
        { label: 'LOW', value: 'low', title: 'Soft scanlines and glow' },
        { label: 'HIGH', value: 'high', title: 'Scanlines, glow, curve and flicker' },
      ],
      'crt',
    ),
    row(
      'ACCENT COLOR',
      'accent',
      [
        { label: 'CYAN', value: 'cyan' },
        { label: 'PINK', value: 'pink' },
        { label: 'OFF', value: 'off', title: 'Phosphor only' },
      ],
      'accent',
    ),
    row('SOUND', 'sound', [
      { label: 'ON', value: true },
      { label: 'OFF', value: false },
    ]),
    row('TEXT SIZE', 'size', [
      { label: 'S', value: 's', title: 'Small text' },
      { label: 'M', value: 'm', title: 'Medium text' },
      { label: 'L', value: 'l', title: 'Large text' },
    ]),
    row('NOTE HINTS', 'hints', [
      { label: 'ON', value: true, title: 'Pages of your second brain that fit your message go along with it' },
      { label: 'OFF', value: false, title: 'Messages go out as typed. The AI can still search your notes itself' },
    ]),
    newChats.box,
    funSection(),
    cleanupSection(),
    securitySection(),
    alertsSection(),
    voiceSection(),
    el('div', 'set-foot', 'Display settings are saved in this browser.'),
  );
  const syncAll = () => rows.forEach((f) => f());
  syncAll();
  onSettings(syncAll);

  const onOutside = (e: PointerEvent) => {
    if (!root.contains(e.target as Node)) toggle(false);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      toggle(false);
      open.focus();
    }
  };
  function toggle(show = pop.hidden === true): void {
    pop.hidden = !show;
    open.classList.toggle('on', show);
    open.setAttribute('aria-expanded', String(show));
    if (show) {
      void refreshArt(); // pictures added on the PC show up without a reload
      void newChats.refresh();
      document.addEventListener('pointerdown', onOutside, true);
      document.addEventListener('keydown', onKey);
    } else {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('keydown', onKey);
    }
  }

  root.replaceChildren(open, pop);
}
