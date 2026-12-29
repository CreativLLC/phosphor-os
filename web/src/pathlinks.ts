// Clickable paths in replies: file and folder paths in a message become links when they exist on this PC. Which
// words count as paths and the open rule are in shared/pathlinks.mjs; one call per message asks which exist.
// - Desktop app: a click opens a folder in the file manager and a file in its default app (a file that could run
//   code is only shown in its folder); a small folder icon next to a file shows it in its folder (shell/pathlinks.mjs).
// - Browser or phone (2026-11-30): the server answers (server/localfiles.ts). Only files it may send become links:
//   pictures, video, audio, PDFs and text, not secrets, inside the home folder or a mounted drive. A tap shows the
//   file over the chat (video and audio play with seeking; text as plain text); a PDF opens in a new tab.

import { MAX_CANDIDATES, inlineCodePath, linkTargetPath, scanPaths } from '../../shared/pathlinks.mjs';
import { setMarkdown } from './md.ts';
import { send } from './net.ts';
import { shellApi } from './shellapi.ts';
import { store } from './store.ts';
import { button, caps, el, toast } from './ui.ts';

type DeskHit = { path: string; kind: 'file' | 'dir' };
type WebHit = { path: string; name: string; size: number; type: 'image' | 'video' | 'audio' | 'pdf' | 'text' };
type Hit = DeskHit | WebHit;
type Found = { raw: string; line: number; col: number };

const TAG = '#phosphor-path:';

const desktop = (): boolean => !!(shellApi?.statPaths && shellApi.openPath && shellApi.platform);
// The PC's platform for the page outside the desktop app: asked once when the page loads, and kept for the next
// load (the first replies are drawn before the answer comes).
const PLATFORM_KEY = 'phosphor.pc-platform';
let webPlatform: string | null = null;
try {
  webPlatform = localStorage.getItem(PLATFORM_KEY);
} catch {}
const webReady: Promise<void> | null = desktop()
  ? null
  : fetch('/api/localfile/platform')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { platform?: string } | null) => {
        webPlatform = d?.platform ?? null;
        try {
          if (webPlatform) localStorage.setItem(PLATFORM_KEY, webPlatform);
          else localStorage.removeItem(PLATFORM_KEY);
        } catch {}
      })
      .catch(() => {});
const platformNow = (): string | null => (desktop() ? shellApi!.platform! : webPlatform);

export const pathLinksOn = (): boolean => !!platformNow();

// A markdown link whose target is a path (or file:// address) gets a marker address, so it survives the sanitizer
// (which drops file: addresses); linkPaths then makes it a path link, or plain text when nothing is there.
export function markPathHref(href: string): string | null {
  // Not known yet on a first load: guess from the link; linkPaths checks it with the PC later.
  const platform = platformNow() ?? (!desktop() && webReady ? (/^(file:\/*)?[a-z]:[\\/]/i.test(href) ? 'win32' : 'linux') : null);
  const found = platform ? linkTargetPath(href, platform) : null;
  return found ? TAG + encodeURIComponent(JSON.stringify(found)) : null;
}

// What the desktop app said lately, so a message that is drawn again (while it streams in) links at once.
const cache = new Map<string, { at: number; hit: Hit | null }>();
const HIT_MS = 30_000;
const MISS_MS = 4_000;
const fresh = (cwd: string, raw: string): Hit | null | undefined => {
  const c = cache.get(`${cwd}\0${raw}`);
  return c && Date.now() - c.at < (c.hit ? HIT_MS : MISS_MS) ? c.hit : undefined;
};

const draw = new WeakMap<HTMLElement, number>(); // a newer draw of the same body wins

type Job =
  | { kind: 'a'; el: HTMLAnchorElement; found: Found }
  | { kind: 'code'; el: HTMLElement; found: Found }
  | { kind: 'text'; node: Text; found: (Found & { start: number; end: number })[] };

async function webStat(cwd: string, raws: string[]): Promise<(WebHit | null)[]> {
  const r = await fetch('/api/localfile/stat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cwd, raws }) });
  if (!r.ok) throw new Error(String(r.status));
  return ((await r.json()) as { hits: (WebHit | null)[] }).hits;
}

export function linkPaths(body: HTMLElement): void {
  const platform = platformNow();
  if (!platform) {
    // The page's first replies can be drawn before the platform is known: link them once it is.
    if (webReady && !desktop())
      void webReady.then(() => {
        if (!body.isConnected) return;
        if (webPlatform) linkPaths(body);
        else body.querySelectorAll<HTMLAnchorElement>(`a[href^="${TAG}"]`).forEach(unwrap); // an older server: plain text
      });
    return;
  }
  const statFn: (cwd: string, raws: string[]) => Promise<(Hit | null)[] | null | undefined> = desktop() ? (cwd, raws) => shellApi!.statPaths!(cwd, raws) : webStat;
  const jobs: Job[] = [];
  for (const a of body.querySelectorAll<HTMLAnchorElement>(`a[href^="${TAG}"]`)) {
    let found: Found | null = null;
    try {
      found = JSON.parse(decodeURIComponent(a.getAttribute('href')!.slice(TAG.length)));
    } catch {}
    if (found?.raw) jobs.push({ kind: 'a', el: a, found });
    else unwrap(a);
  }
  for (const c of body.querySelectorAll<HTMLElement>('code')) {
    if (c.closest('pre, a')) continue;
    const found = inlineCodePath(c.textContent ?? '', platform);
    if (found) jobs.push({ kind: 'code', el: c, found });
  }
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if ((n.parentElement as Element).closest('pre, code, a, button')) continue;
    const found = scanPaths(n.nodeValue ?? '', platform);
    if (found.length) jobs.push({ kind: 'text', node: n as Text, found });
  }
  if (!jobs.length) return;

  const all = jobs.flatMap((j) => (j.kind === 'text' ? j.found.map((f) => f.raw) : [j.found.raw]));
  const raws = [...new Set(all)].slice(0, MAX_CANDIDATES);
  const cwd = store.current()?.info.cwd ?? '';
  const mine = (draw.get(body) ?? 0) + 1;
  draw.set(body, mine);
  const done = (got: Map<string, Hit | null>) => {
    if (draw.get(body) === mine) apply(jobs, got);
  };

  const known = new Map<string, Hit | null>();
  const need: string[] = [];
  for (const r of raws) {
    const c = fresh(cwd, r);
    if (c === undefined) need.push(r);
    else known.set(r, c);
  }
  if (!need.length) return done(known);
  statFn(cwd, need).then(
    (res) => {
      need.forEach((r, i) => {
        const hit = res?.[i] ?? null;
        cache.set(`${cwd}\0${r}`, { at: Date.now(), hit });
        known.set(r, hit);
      });
      done(known);
    },
    () => done(known), // no answer: no links, and no marked links left behind
  );
}

function apply(jobs: Job[], got: Map<string, Hit | null>): void {
  for (const j of jobs) {
    if (j.kind === 'a') {
      const hit = got.get(j.found.raw);
      if (hit) {
        j.el.removeAttribute('href');
        j.el.removeAttribute('target');
        j.el.removeAttribute('rel');
        makeLink(j.el, hit, j.found.line);
      } else unwrap(j.el);
    } else if (j.kind === 'code') {
      const hit = got.get(j.found.raw);
      if (hit) makeLink(j.el, hit, j.found.line);
    } else {
      // From the end, so the earlier positions still fit.
      for (const f of [...j.found].reverse()) {
        const hit = got.get(f.raw);
        if (!hit) continue;
        j.node.splitText(f.end);
        const mid = j.node.splitText(f.start);
        const span = document.createElement('span');
        span.textContent = mid.nodeValue;
        mid.replaceWith(span);
        makeLink(span, hit, f.line);
      }
    }
  }
}

function unwrap(a: HTMLElement): void {
  a.replaceWith(...a.childNodes);
}

const svg = (d: string) =>
  `<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" shape-rendering="crispEdges" aria-hidden="true">${d}</svg>`;
const FOLDER_ICON = svg('<path d="M1.5 3.5H6.5L8 5.5H14.5V12.5H1.5Z"/>');
const CANVAS_ICON = svg('<path d="M1.5 2.5H14.5V13.5H1.5ZM6.5 2.5V13.5"/>');
// Files the CANVAS shows (server/canvas.ts canvasTarget): a small button after the link puts one there.
const CANVAS_EXT = /\.(html?|md|markdown|png|jpe?g|gif|webp|avif|bmp|svg|mp4|m4v|webm|mov|ogv|mp3|wav|ogg|oga|opus|m4a|aac|flac|pdf|glb|gltf|stl|obj|txt|json|jsonl|csv|tsv|log|ya?ml|toml|ini|xml|css|m?js|cjs|tsx?|jsx|py|sh|lua|gd|go|rs|c|h|cpp|java|sql)$/i;

function canvasButton(after: HTMLElement, path: string): void {
  if (!CANVAS_EXT.test(path) || store.current()?.info.private) return; // a PRIVATE chat has no canvas
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'path-dir path-canvas';
  btn.innerHTML = CANVAS_ICON;
  btn.title = 'Show in the canvas';
  btn.setAttribute('aria-label', 'Show in the canvas');
  btn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const tab = store.active;
    if (tab) send({ t: 'canvas_show', tab, path });
  };
  after.after(btn);
}

function makeLink(el: HTMLElement, hit: Hit, line: number): void {
  if ('type' in hit) return makeWebLink(el, hit);
  const api = shellApi!;
  const name = hit.path.split(/[\\/]/).filter(Boolean).pop() ?? hit.path;
  el.classList.add('path-link');
  el.dataset.kind = hit.kind;
  el.setAttribute('role', 'link');
  el.tabIndex = 0;
  el.title = `Open ${name}${line ? ` (line ${line})` : ''}`;
  const go = () => void open(hit.path);
  el.onclick = (e) => {
    e.preventDefault();
    go();
  };
  el.onkeydown = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    go();
  };
  if (hit.kind === 'file' && api.showInFolder) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'path-dir';
    btn.innerHTML = FOLDER_ICON;
    btn.title = 'Show in folder';
    btn.setAttribute('aria-label', 'Show in folder');
    btn.onclick = () => void api.showInFolder!(hit.path).then((ok) => ok || toast("Couldn't open the file manager."));
    el.after(btn);
  }
  if (hit.kind === 'file') canvasButton(el, hit.path);
}

async function open(path: string): Promise<void> {
  let res: 'opened' | 'shown' | false = false;
  try {
    res = (await shellApi?.openPath?.(path)) ?? false;
  } catch {}
  if (res === 'shown') toast('Not opened: this kind of file can run code. Shown in its folder.');
  else if (!res) toast("Couldn't open it. It may have moved.");
}

// Browser or phone: a tap shows the file, sent by the server.
const sizeText = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

function makeWebLink(node: HTMLElement, hit: WebHit): void {
  node.classList.add('path-link');
  node.dataset.kind = 'file';
  node.setAttribute('role', 'link');
  node.tabIndex = 0;
  node.title = `Show ${hit.name} (${sizeText(hit.size)}, from the PC)`;
  const go = () => void showOnPhone(hit);
  node.onclick = (e) => {
    e.preventDefault();
    go();
  };
  node.onkeydown = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    go();
  };
  canvasButton(node, hit.path);
}

export async function showOnPhone(hit: WebHit): Promise<void> {
  const url = `/api/localfile/raw?path=${encodeURIComponent(hit.path)}`;
  if (hit.type === 'pdf') {
    if (!window.open(url, '_blank', 'noopener')) toast("Couldn't open a new tab for the PDF.");
    return;
  }
  const dlg = el('dialog', 'img-view lf-view');
  const close = () => dlg.close();
  dlg.onclick = (e) => e.target === dlg && close(); // the dark area around it
  dlg.onclose = () => dlg.remove(); // also stops a playing video
  let media: HTMLElement;
  if (hit.type === 'image') {
    const img = el('img');
    img.src = url;
    img.alt = hit.name;
    img.onclick = close;
    media = img;
  } else if (hit.type === 'video' || hit.type === 'audio') {
    const m = el(hit.type);
    m.src = url;
    m.controls = true;
    m.autoplay = true;
    m.preload = 'metadata';
    if (m instanceof HTMLVideoElement) m.playsInline = true;
    m.onerror = () => toast("This phone can't play that file type.");
    media = m;
  } else {
    // A markdown file shows formatted, like a reply (2026-12-16: on the Mac it showed as raw text); others as text.
    const md = /\.(md|markdown)$/i.test(hit.name);
    const box = el(md ? 'div' : 'pre', md ? 'lf-text lf-md md' : 'lf-text', 'Loading…');
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then(
        (t) => (md ? setMarkdown(box, mdFile(t)) : (box.textContent = t)),
        () => (box.textContent = "Couldn't load the file. It may have moved."),
      );
    media = box;
  }
  const row = el('div', 'img-row');
  row.append(el('span', 'lf-name', `${hit.name} · ${sizeText(hit.size)}`), caps(button('', close, 'img-btn'), 'CLOSE'));
  dlg.append(media, row);
  document.body.append(dlg);
  dlg.showModal();
}

// A markdown file's front matter (--- lines at the top) as a code block; marked would draw it as a rule and a heading.
export function mdFile(text: string): string {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  return m ? `\`\`\`yaml\n${m[1]}\n\`\`\`\n\n${text.slice(m[0].length)}` : text;
}
