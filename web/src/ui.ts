// Small DOM helpers shared by all components.

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

// Labels in capitals. Most looks want them so; a look that writes in normal case cannot get there with CSS alone (CPU would
// be "Cpu", 47 C "47 c"). So caps() puts normal case in the page, with such words kept, and the class .caps (theme.css)
// shows it in capitals. Text that is only partly in capitals keeps the rest as it is.
const KEEP: Record<string, string> = Object.fromEntries('OK AMD NVIDIA RTX GTX RX XT GPT GLM YT CPU RAM GPU VRAM UPS VM VMs API SMART MCP SSD NVMe LLM AI PC PDF KB MB GB TB HTML CSS JSON SVG PNG ZIP SRT VTT URL LAN SSH USB TV UTF LF CRLF AM PM Claude Google Gemini YouTube Unraid Docker Nextcloud Strata Pacific'.split(' ').map((w) => [w.toLowerCase(), w]));
const isCaps = (t: string) => t === t.toUpperCase() && /[A-Z]{2}/.test(t);
export function soft(text: string, first = true): string {
  if (!isCaps(text)) return text;
  const t = text
    .toLowerCase()
    .replace(/[a-z]+/g, (w) => KEEP[w] ?? w)
    .replace(/(\d) ?([kmgt]?b)(\/s)?\b/g, (m, _d, unit) => m.replace(unit, unit.toUpperCase()))
    .replace(/Claude\.AI/g, 'Claude.ai')
    .replace(/(\d) c\b/g, '$1 C')
    .replace(/\b(mon|tue|wed|thu|fri|sat|sun)(?=,)|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(?= \d)/g, (w) => w[0].toUpperCase() + w.slice(1))
    .replace(/([.?!] )([a-z])/g, (_m, a, b) => a + b.toUpperCase());
  return first ? t.replace(/^([^a-z0-9]*)([a-z])/i, (_m, a, b) => a + b.toUpperCase()) : t;
}
// `nice` gives the normal case in full, for a label with a name in it (OPEN HOME ASSISTANT).
export function caps<T extends HTMLElement>(e: T, text: string, nice?: string): T {
  const all = isCaps(text);
  e.classList.toggle('caps', all);
  if (all && nice) e.textContent = nice;
  else if (all || !/[A-Z]{2}/.test(text)) e.textContent = soft(text);
  else {
    const bit = (t: string, i: number) => el('span', 'caps', soft(t, !i));
    e.replaceChildren(
      ...text.split(' · ').flatMap((t, i) => {
        const sep = i ? [' · '] : [];
        if (isCaps(t)) return [...sep, bit(t, i)];
        const lead = /^[A-Z]{2,}(?: [A-Z]{2,})*(?=[ :])/.exec(t)?.[0];
        return lead ? [...sep, bit(lead, i), t.slice(lead.length)] : [...sep, t];
      }),
    );
  }
  return e;
}

// el() for such a label. For the app's own words only: a name or a text of the user must stay as it is, so use el().
export const elc = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text: string): HTMLElementTagNameMap[K] => caps(el(tag, cls), text);

// A sentence of the app that names its buttons in capitals ("Press REFRESH."): only those words are labels.
const NAMED = /(?<![\w./"'-])((?:\+ )?[A-Z]{2,}(?: [A-Z]{2,})*)(?![\w/_-]|\.\w)/;
export function say<T extends HTMLElement>(e: T, text: string): T {
  const known = (t: string) => t.split(' ').every((w) => KEEP[w.toLowerCase()] === w);
  if (isCaps(text)) return caps(e, text);
  e.replaceChildren(...text.split(NAMED).map((t, i) => (i % 2 && !known(t) ? el('span', 'caps', soft(t)) : t)));
  return e;
}
export const elsay = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text: string): HTMLElementTagNameMap[K] => say(el(tag, cls), text);

// A sign made of characters ([+], [x], -). A look can draw its own sign in its place through data-g.
const SIGNS: Record<string, string> = { '[-]': 'open', '-': 'open', '[+]': 'shut', '+': 'shut', '[x]': 'done', '[>]': 'now', '>': 'line', '<': 'back', '\u25b8': 'shut', '\u25be': 'open', '[ ]': 'todo', '*': 'mark', '\u00b7': 'file', '[DIR]': 'dir' };
export function sign(cls: string, text: string): HTMLSpanElement {
  const e = el('span', cls, text);
  const g = SIGNS[text.trim()];
  if (g) e.dataset.g = g;
  return e;
}

// The label of a button that opens a part under it: the words, then an arrow.
export function foldLabel(b: HTMLElement, label: string, open: boolean): void {
  b.replaceChildren(elc('span', '', label), sign('fold-sign', open ? ' \u25be' : ' \u25b8'));
}

export function button(label: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', cls, label);
  b.type = 'button';
  b.onclick = onClick;
  return b;
}

// Swap an element for a text field in place: Enter or clicking away saves, Escape cancels.
export function editInline(target: HTMLElement, value: string, save: (v: string) => void, done?: () => void): void {
  const input = el('input', 'inline-edit');
  input.value = value;
  input.maxLength = 60;
  let finished = false;
  const finish = (keep: boolean) => {
    if (finished) return;
    finished = true;
    const v = input.value.trim();
    input.replaceWith(target);
    if (keep && v && v !== value) save(v);
    done?.();
  };
  input.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true);
    else if (e.key === 'Escape') finish(false);
  };
  input.onblur = () => finish(true);
  target.replaceWith(input);
  input.focus();
  input.select();
}

export function toast(text: string, ms = 4000): void {
  const box = document.getElementById('toasts');
  if (!box) return;
  const t = say(el('div', 'toast'), text);
  box.append(t);
  setTimeout(() => t.remove(), ms);
}

export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

export function timeAgo(ms: number): string {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(ms).toLocaleDateString();
}

// Show a path relative to the tab's folder when it is inside it.
export function shortPath(path: string, cwd: string): string {
  const norm = (p: string) => p.replaceAll('\\', '/').replace(/\/$/, '');
  const p = norm(path);
  const c = norm(cwd);
  return p.toLowerCase().startsWith(c.toLowerCase() + '/') ? p.slice(c.length + 1) : p;
}

export function folderName(path: string): string {
  return path.replaceAll('\\', '/').replace(/\/$/, '').split('/').pop() || path;
}

// Themed yes/no box. Resolves true for OK, false for CANCEL / Escape.
// `text` can be a made paragraph (elsay) when it names buttons. `nice`: the title in normal case, when a name is in it.
export function confirmBox(title: string, text: string | HTMLElement, okLabel = 'OK', nice?: string): Promise<boolean> {
  return new Promise((resolve) => {
    const d = el('dialog', 'confirm-box');
    const done = (v: boolean) => {
      d.close();
      d.remove();
      resolve(v);
    };
    const row = el('div', 'buttons');
    row.append(button(okLabel, () => done(true), 'primary'), button('CANCEL', () => done(false)));
    d.append(caps(el('h2'), title, nice), typeof text === 'string' ? el('p', '', text) : text, row);
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      done(false);
    });
    document.body.append(d);
    d.showModal();
  });
}

// Themed menu box: a title and one button per choice, one under another. Resolves the chosen value, or null for
// CANCEL / Escape. A choice with `head` is a plain heading line between the buttons. `nice`: normal case, for a text with
// a name in it (see caps).
export function pickBox<T>(title: string, choices: ({ label: string; value: T; nice?: string } | { head: string })[], nice?: string): Promise<T | null> {
  return new Promise((resolve) => {
    const d = el('dialog', 'confirm-box pick-box');
    const done = (v: T | null) => {
      d.close();
      d.remove();
      resolve(v);
    };
    const list = el('div', 'pick-list');
    for (const c of choices) {
      if ('head' in c) list.append(isCaps(c.head) ? elc('div', 'pick-head', c.head) : el('div', 'pick-head', c.head));
      else {
        const b = button(c.label, () => done(c.value));
        list.append(isCaps(c.label) ? caps(b, c.label, c.nice) : b);
      }
    }
    const row = el('div', 'buttons');
    row.append(button('CANCEL', () => done(null)));
    d.append(caps(el('h2'), title, nice), list, row);
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      done(null);
    });
    document.body.append(d);
    d.showModal();
  });
}
