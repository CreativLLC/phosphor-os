// DICTATE in any app: the rules the Linux take (os/omarchy/clock/phosphor-dictate-live.mjs, which loads this file
// from the app's folder), the desktop app's settings bridge (shell/dictate.mjs) and the tests share. Plain JavaScript
// with no imports. The take is a copy in ~/.config that only desktop.sh updates, while this file is read live from the
// app's folder: what the take calls here keeps its name and arguments.

// The setting, kept by SETTINGS > VOICE and read by the take at each stop:
// ~/.config/phosphor-os/dictate.json = { cleanup } (default off). Anything else in the file (the floating mic kept
// its spot and more there until 2026-10-26), or a broken file, is ignored.
export function settingsFile(home) {
  return `${home}/.config/phosphor-os/dictate.json`;
}

export function readSettings(text) {
  let s = {};
  try {
    s = JSON.parse(text);
  } catch {
    /* none yet, or broken: the default */
  }
  return { cleanup: s?.cleanup === true };
}

// Terminal emulators, by window class. Omarchy also tags its terminals "terminal" (default/hypr/apps/terminals.lua).
const TERMINALS =
  /^(?:alacritty|kitty|foot(?:client)?|org\.codeberg\.dnkl\.foot(?:client)?|com\.mitchellh\.ghostty|(?:org\.wezfurlong\.)?wezterm(?:-gui)?|(?:org\.kde\.)?konsole|org\.gnome\.(?:terminal|console|ptyxis)|gnome-terminal(?:-server)?|kgx|ptyxis|xterm|uxterm|urxvt|st(?:-256color)?|terminator|(?:com\.gexperts\.)?tilix|xfce4-terminal|lxterminal|qterminal|sakura|termite|rio|contour|(?:dev\.warp\.)?warp|org\.omarchy\..+|tui\..+)$/i;

// win: the focused window as `hyprctl activewindow -j` gives it ({ class, initialClass, tags }).
export function isTerminal(win) {
  if (!win || typeof win !== 'object') return false;
  if (Array.isArray(win.tags) && win.tags.some((t) => String(t).replace(/\*$/, '') === 'terminal')) return true;
  return [win.class, win.initialClass].some((c) => typeof c === 'string' && TERMINALS.test(c));
}

// The paste shortcut the focused program takes, with Hyprland's modifier names. Terminals on Linux paste with
// Ctrl+Shift+V (Ctrl+V is a control character there).
export function pasteKeys(platform, win) {
  if (platform === 'linux' && isTerminal(win)) return { mods: 'CTRL SHIFT', key: 'v' };
  return { mods: 'CTRL', key: 'v' };
}

// The words as the focused program gets them: a terminal gets one line, since a line break there runs the line before
// it as a command wherever the shell does not guard pastes (CLEAN UP may answer in paragraphs).
export function pasteWords(platform, win, text) {
  const t = String(text ?? '');
  return platform === 'linux' && isTerminal(win) ? t.replace(/\s*[\x00-\x1f\x7f-\x9f]+\s*/g, ' ') : t;
}

// One more phrase onto the text so far, as the app's DICTATE joins them: a capital at a sentence start, one space
// between. joinPrev: the speech engine heard no sentence end at the last pause, so that period goes.
export function joinPhrase(text, raw, joinPrev = false) {
  let t = String(raw ?? '').trim();
  if (!t) return text;
  if (joinPrev) text = text.replace(/([^.])\.\s*$/, '$1');
  if (!text.trim() || /[.!?]["')\]]?\s*$/.test(text)) t = t.charAt(0).toUpperCase() + t.slice(1);
  return text ? `${text.replace(/\s*$/, '')} ${t}` : t;
}

// The finished words as they go into the other program: spoken lists laid out, and a space after a sentence end, so the
// next take does not run into this one.
export function finalText(text) {
  const t = layOut(String(text ?? '').trim());
  return /[.!?]["')\]]?$/.test(t) ? `${t} ` : t;
}

// ---- Spoken lists ----

const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
// Where a point may start: the start of the text or after a sentence, comma or colon, with "and" or "then" before it. So
// "for number two, yes" is no list.
const LEAD = String.raw`(?:^|(?<=[.!?,;:]\s*))(?:and\s+|then\s+|and\s+then\s+)?`;
const NUMBERED = new RegExp(`${LEAD}number\\s+(${NUMBERS.join('|')}|10|[1-9])\\b(?!\\s+(?:is|was|on|in|of|and|or)\\b)[\\s,.:]*`, 'gi');
const ORDERED = new RegExp(`${LEAD}(${ORDINALS.join('|')})(?:ly)?(?:\\s+of\\s+all)?[,:]\\s*`, 'gi');
const BULLET = /[\s,.:;]*\b(?:and\s+)?(?:next\s+)?bullet(?:\s+point)?\b(?!\s+(?:list|points?|is|was|in|on|for|that|here|there)\b)[\s,.:]*/gi;
const NEW_LINE = /(^|[.!?,])\s*new (line|paragraph)(?:[.!?,]\s*|$)/gi;

const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// "Number one, X. Number two, Y." and "First, X. Second, Y." become a numbered list, "bullet point X, bullet point Y" a
// list with dashes, and "new line" or "new paragraph" said on its own a line break. No model: only a list that is counted
// off in order, from one, with at least two points. Anything else comes back as it was.
export function layOut(text) {
  const breaks = String(text ?? '').replace(NEW_LINE, (_, end, what) => `${end === ',' ? '.' : end}${what.toLowerCase() === 'line' ? '\n' : '\n\n'}`);
  const t = breaks === text ? text : breaks.trim().replace(/\n[a-z]/g, (m) => m.toUpperCase());
  const place = (names) => (m) => names.indexOf(m[1].toLowerCase()) + 1 || Number(m[1]);
  return listOf(t, NUMBERED, place(NUMBERS)) ?? listOf(t, ORDERED, place(ORDINALS)) ?? listOf(t, BULLET, null) ?? t;
}

function listOf(text, marker, place) {
  const marks = [];
  for (const m of text.matchAll(marker)) if (!place || place(m) === marks.length + 1) marks.push(m);
  if (marks.length < 2) return null;
  const points = marks.map((m, i) => text.slice(m.index + m[0].length, marks[i + 1]?.index).trim());
  if (points.some((p) => !/[\p{L}\p{N}]/u.test(p))) return null;
  // One sentence a point: what comes after the last point's first sentence is not part of the list.
  let after = '';
  const end = points.at(-1).search(/[.!?]\s+\S/);
  if (end >= 0 && points.slice(0, -1).every((p) => !/[.!?]\s+\S/.test(p))) {
    after = points.at(-1).slice(end + 1).trim();
    points[points.length - 1] = points.at(-1).slice(0, end + 1);
  }
  if (!points.slice(0, -1).some((p) => /[.!?]$/.test(p))) points[points.length - 1] = points.at(-1).replace(/\.$/, ''); // "eggs, milk, bread."
  const before = text.slice(0, marks[0].index).trim().replace(/,?$/, (end, at, all) => (/[.!?:;]$/.test(all) ? end : ':')).replace(/^:$/, '');
  const lines = points.map((p, i) => `${place ? `${i + 1}.` : '-'} ${capital(p.replace(/,$/, ''))}`);
  return [before, lines.join('\n'), after].filter(Boolean).join('\n\n');
}

export const CLEANUP_TIMEOUT_MS = 15_000;

// CLEAN UP (optional): the server tidies the words (POST /api/voice/cleanup, style "plain"). Whatever goes wrong
// (no such endpoint yet: 404, an error, no answer, too slow, an empty answer), the words go in as they were.
// Returns { text, cleaned, by, error }. fetchImpl and headers: the take script sends its login cookie; tests fake it.
export async function cleanUp(text, { url = '', headers = {}, fetchImpl = fetch, timeoutMs = CLEANUP_TIMEOUT_MS } = {}) {
  const raw = String(text ?? '').trim();
  if (!raw) return { text: raw, cleaned: false, by: '', error: '' };
  try {
    const res = await fetchImpl(`${url}/api/voice/cleanup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ text: raw, style: 'plain' }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && typeof data?.text === 'string' && data.text.trim()) {
      return { text: data.text.trim(), cleaned: true, by: typeof data.by === 'string' ? data.by : '', error: '' };
    }
    const why = res.status === 404 ? 'not on this server yet' : typeof data?.error === 'string' && data.error ? data.error : `error ${res.status}`;
    return { text: raw, cleaned: false, by: '', error: why };
  } catch (e) {
    return { text: raw, cleaned: false, by: '', error: e?.name === 'TimeoutError' ? 'took too long' : 'no answer' };
  }
}
