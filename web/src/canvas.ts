import type { CanvasItem, CanvasKind, Mission, TabState } from '../../shared/protocol.ts';
import { dockDocs, isDocsOpen, onDocsToggle, openDocs, recheckDocs, undockDocs } from './docs.ts';
import { setMarkdown } from './md.ts';
import type { ModelView } from './model3d.ts';
import { send } from './net.ts';
import { mdFile } from './pathlinks.ts';
import { store, working } from './store.ts';
import { button, el, elsay, toast } from './ui.ts';
import './canvas.css';

// CANVAS (owner's ask 2026-12-19): a pane beside the chat that shows what an agent made (shared/protocol.ts Canvas;
// server/canvas.ts). Wide screens: the chat moves left (drag the line between them; the width is kept per browser),
// the side panels fold into thin icon rails whose buttons fly the panel out over the canvas (crew on the left;
// MISSION, FILES, SYS on the right). FULL gives the canvas the whole app (Esc or EXIT FULL to come back). Phones and
// the folded layout: the canvas covers the chat; CHAT goes back, the CANVAS button returns.
// Viewers: a web page in a locked frame (no login, no API, like LAB), pictures, video, audio, PDF, Markdown in the
// DOCS editor (docs.ts dockDocs: edited and saved in place), text, and 3D models (model3d.ts, loaded on first use).
// Something new from the agent always opens at once; a change on disk reloads what is shown (rev).

const CHAT_KEY = 'phosphor.canvas.chat'; // chat column width, as a share of the app's width
const CHAT_DEFAULT = 0.34;
const CHAT_MIN_PX = 400; // the message box needs about this much (its phone layout)
const CANVAS_MIN_PX = 360;
const SANDBOX = 'allow-scripts allow-forms allow-pointer-lock'; // same as the server's CSP (no allow-modals)
const NARROW = '(max-width: 820px), (pointer: coarse) and (max-width: 1150px)';
const TAG: Record<CanvasKind, string> = { site: 'PAGE', image: 'PICTURE', video: 'VIDEO', audio: 'AUDIO', pdf: 'PDF', md: 'DOC', text: 'TEXT', model: '3D' };

type Viewer = { reload(item: CanvasItem): void; destroy(): void };
type Shown = { tab: string; id: string; doc?: string; rev: number; viewer: Viewer };

let app: HTMLElement;
let pane: HTMLElement;
let tagEl: HTMLElement;
let titleEl: HTMLElement;
let listSel: HTMLSelectElement;
let fullBtn: HTMLButtonElement;
let openBtn: HTMLButtonElement;
let chatBtn: HTMLButtonElement;
let body: HTMLElement;
let peekBtn: HTMLButtonElement;
let missionBtn: HTMLButtonElement;
let crewBtn: HTMLButtonElement;
let shown: Shown | null = null;
let seenAt = new Map<string, number>(); // per tab: the newest item time the page has opened the canvas for
let full = false;

const narrow = () => matchMedia(NARROW).matches;

// The CANVAS button in the top bar (and Ctrl+;): open and close this chat's canvas. Shown once the chat has a canvas.
let toggleBtn: HTMLButtonElement;

export function toggleCanvas(): void {
  const tab = store.active;
  const c = store.current()?.canvas;
  if (!tab || !c?.current) return toast('This chat has no canvas yet. Ask for something to look at, or use the canvas button on a file link.');
  if (c.open && document.body.classList.contains('canvas-peek')) return setPeek(false); // phone: behind the chat
  document.body.classList.remove('canvas-peek');
  send({ t: 'canvas', tab, action: c.open ? 'close' : 'open' });
}

export const canvasCommands = [{ id: 'canvas', label: 'CANVAS', hint: "Open or close this chat's canvas (Ctrl+;)", keywords: ['canvas', 'preview', 'show', 'pane'], run: toggleCanvas }];

function syncToggle(): void {
  const c = store.current()?.canvas;
  const on = !!c?.open && !document.body.classList.contains('canvas-peek');
  toggleBtn.hidden = !c?.current;
  toggleBtn.setAttribute('aria-pressed', String(on));
  toggleBtn.title = `${on ? 'Close' : 'Open'} this chat's canvas (Ctrl+;)`;
}

export function mountCanvas(appEl: HTMLElement, toggle: HTMLButtonElement): void {
  app = appEl;
  toggleBtn = toggle;
  toggleBtn.onclick = toggleCanvas;
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Semicolon' || !e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.isComposing || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    toggleCanvas();
  });
  pane = el('section', 'cv');
  pane.id = 'canvas';
  pane.setAttribute('aria-label', 'Canvas');
  const bar = el('div', 'cv-bar');
  tagEl = el('span', 'cv-tag');
  titleEl = el('span', 'cv-title');
  listSel = el('select', 'cv-list');
  listSel.title = 'Everything this chat has shown';
  listSel.onchange = () => {
    const tab = store.active;
    if (tab && listSel.value) send({ t: 'canvas', tab, action: 'pick', item: listSel.value });
  };
  const reloadBtn = button('RELOAD', () => reloadNow(), 'cv-btn');
  reloadBtn.title = 'Load it again';
  fullBtn = button('FULL', () => setFull(!full), 'cv-btn cv-full-btn');
  fullBtn.title = 'Canvas only (Esc comes back)';
  openBtn = button('OPEN', () => openOut(), 'cv-btn');
  chatBtn = button('CHAT', () => setPeek(true), 'cv-btn cv-chat-btn');
  chatBtn.title = 'Back to the chat (the canvas stays)';
  const closeBtn = button('CLOSE', () => {
    const tab = store.active;
    if (tab) send({ t: 'canvas', tab, action: 'close' });
  }, 'cv-btn cv-close');
  closeBtn.title = 'Close the canvas. The CANVAS button in the top bar opens it again.';
  const tools = el('div', 'cv-tools');
  tools.append(reloadBtn, fullBtn, openBtn, chatBtn, closeBtn);
  const head = el('div', 'cv-head');
  head.append(tagEl, titleEl);
  bar.append(head, listSel, tools);
  body = el('div', 'cv-body');
  pane.append(bar, body);

  const split = el('div', 'cv-split');
  split.setAttribute('role', 'separator');
  split.setAttribute('aria-orientation', 'vertical');
  split.title = 'Drag to change the widths. Double-click: back to normal.';
  dragSplit(split);

  const railL = el('nav', 'cv-rail cv-rail-l');
  railL.setAttribute('aria-label', 'Left panel');
  crewBtn = railButton('CREW', ICON.crew, 'Operator, helpers, today and ideas', () => flyLeft());
  railL.append(crewBtn);
  const railR = el('nav', 'cv-rail cv-rail-r');
  railR.setAttribute('aria-label', 'Right panel');
  missionBtn = railButton('MISSION', ICON.mission, 'What Claude is doing', () => flyRight('mission'));
  railR.append(missionBtn, railButton('FILES', ICON.files, "This chat's folder", () => flyRight('files')), railButton('SYS', ICON.sys, 'This PC', () => flyRight('system')));

  peekBtn = button('CANVAS', () => setPeek(false), 'cv-peek');
  peekBtn.title = 'Back to the canvas';
  app.append(railL, split, pane, railR, peekBtn);
  applyWidth(readWidth());

  store.on((c) => {
    if (c.kind === 'active' || (c.kind === 'reset' && c.tab === store.active) || (c.kind === 'patch' && c.tab === store.active && c.key === 'canvas')) render();
    if (c.kind === 'active' || (c.kind === 'patch' && c.tab === store.active && (c.key === 'mission' || c.key === 'agents' || c.key === 'meta')) || c.kind === 'tabs') rails();
  });
  onDocsToggle(() => {
    // DOCS took the document view, or gave it back.
    if (shown && current()?.kind === 'md') {
      shown.viewer.destroy();
      shown = null;
    }
    render();
  });
  // Esc: a flown-out panel closes first, then FULL ends.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !document.body.classList.contains('canvas-on') || document.querySelector('dialog[open]')) return;
    if (document.body.classList.contains('show-left') || document.body.classList.contains('show-right')) {
      document.body.classList.remove('show-left', 'show-right');
      rails();
    } else if (full) setFull(false);
    else return;
    e.preventDefault();
  });
  matchMedia(NARROW).addEventListener('change', () => render());
  addEventListener('popstate', onBack);
  render();
}

// ---------------------------------------------------------------- state

function current(): CanvasItem | undefined {
  const c = store.current()?.canvas;
  return c?.open ? c.items.find((i) => i.id === c.current) : undefined;
}

function render(): void {
  draw();
  syncToggle();
  syncBack();
}

// Phones: the canvas covers the chat, so the Back button goes back to the chat, like DOCS and LAB (docs.ts).
let covering = false;
let pendingBack = 0;
const isBackState = () => (history.state as { phosphorCanvas?: boolean } | null)?.phosphorCanvas === true;

function syncBack(): void {
  const covers = narrow() && document.body.classList.contains('canvas-on') && !document.body.classList.contains('canvas-peek');
  if (covers === covering) return;
  covering = covers;
  try {
    if (covers && !isBackState()) history.pushState({ phosphorCanvas: true }, '');
    else if (!covers && isBackState()) {
      pendingBack++;
      history.back();
    }
  } catch {
    /* fine without the back button */
  }
}

function onBack(): void {
  if (pendingBack > 0) {
    pendingBack--;
    return;
  }
  if (!covering || isBackState()) return;
  covering = false; // the entry is gone already
  setPeek(true);
}

function draw(): void {
  const tab = store.current();
  const item = current();
  document.body.classList.toggle('canvas-on', !!item);
  if (!item || !tab) {
    teardown();
    setFull(false);
    document.body.classList.remove('canvas-peek');
    return;
  }
  // Something new was shown (by the agent or a file link): the canvas comes to the front.
  const newest = Math.max(...tab.canvas!.items.map((i) => i.at));
  if (newest > (seenAt.get(tab.meta.id) ?? 0)) {
    seenAt.set(tab.meta.id, newest);
    document.body.classList.remove('canvas-peek');
  }
  tagEl.textContent = TAG[item.kind];
  titleEl.textContent = item.title;
  titleEl.title = item.path || item.src;
  const items = [...tab.canvas!.items].reverse();
  // The list reads "LIST · 5"; picking an item shows it (the title is already in the bar).
  listSel.hidden = items.length < 2;
  const head = new Option(`List · ${items.length}`, '');
  head.disabled = true;
  listSel.replaceChildren(head, ...items.map((i) => new Option(`${i.id === item.id ? '> ' : ''}${TAG[i.kind]} · ${i.title}`, i.id)));
  listSel.value = '';
  openBtn.textContent = item.kind === 'md' && item.doc ? 'DOCS' : 'OPEN';
  openBtn.title = item.kind === 'md' && item.doc ? 'Open it in DOCS' : 'Open it in a new browser tab';
  if (shown && shown.tab === tab.meta.id && shown.id === item.id && shown.doc === item.doc) {
    if (shown.rev !== item.rev) {
      shown.rev = item.rev;
      shown.viewer.reload(item);
      flash();
    }
    return;
  }
  teardown();
  shown = { tab: tab.meta.id, id: item.id, doc: item.doc, rev: item.rev, viewer: view(item) };
}

function teardown(): void {
  shown?.viewer.destroy();
  shown = null;
  body.replaceChildren();
}

function reloadNow(): void {
  const item = current();
  if (item && shown) shown.viewer.reload(item);
}

function flash(): void {
  pane.classList.remove('cv-updated');
  void pane.offsetWidth;
  pane.classList.add('cv-updated');
}

function setFull(on: boolean): void {
  full = on && !!current();
  document.body.classList.toggle('canvas-full', full);
  fullBtn.textContent = full ? 'EXIT FULL' : 'FULL';
}

function setPeek(on: boolean): void {
  document.body.classList.toggle('canvas-peek', on);
  syncToggle();
  syncBack();
}

function openOut(): void {
  const item = current();
  if (!item) return;
  if (item.kind === 'md' && item.doc) return openDocs(item.doc);
  const url = item.kind === 'model' ? `/viewer.html?src=${encodeURIComponent(item.src)}&name=${encodeURIComponent(item.title)}` : item.src;
  if (!window.open(url, '_blank', 'noopener')) toast("Couldn't open a new tab.");
}

// ---------------------------------------------------------------- viewers

const withRev = (src: string, rev: number) => (rev ? `${src}${src.includes('?') ? '&' : '?'}r=${rev}` : src);
const sameOrigin = (src: string) => new URL(src, location.href).origin === location.origin;

function view(item: CanvasItem): Viewer {
  switch (item.kind) {
    case 'site':
      return frameView(item);
    case 'pdf':
      return pdfView(item);
    case 'image':
      return imageView(item);
    case 'video':
    case 'audio':
      return mediaView(item);
    case 'md':
      return mdView(item);
    case 'model':
      return modelView(item);
    default:
      return textView(item);
  }
}

function frameView(item: CanvasItem): Viewer {
  const f = el('iframe', 'cv-frame');
  // This app's own address: no allow-same-origin, ever (the page would get the login). Another site keeps its own.
  f.setAttribute('sandbox', sameOrigin(item.src) ? SANDBOX : `${SANDBOX} allow-same-origin allow-popups`);
  f.setAttribute('allow', 'fullscreen; autoplay; gamepad');
  f.title = item.title;
  f.src = item.src;
  body.append(f);
  const host = (() => {
    try {
      return new URL(item.src).hostname;
    } catch {
      return '';
    }
  })();
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname))
    body.append(el('div', 'cv-note', 'This address is on the PC. It shows only in the app on the PC itself.'));
  return {
    reload: (i) => (f.src = sameOrigin(i.src) ? withRev(i.src, i.rev || Date.now() % 1e6) : i.src),
    destroy: () => f.remove(),
  };
}

function pdfView(item: CanvasItem): Viewer {
  const f = el('iframe', 'cv-frame cv-pdf');
  f.title = item.title;
  f.src = item.src;
  body.append(f);
  return { reload: (i) => (f.src = withRev(i.src, i.rev || Date.now() % 1e6)), destroy: () => f.remove() };
}

function imageView(item: CanvasItem): Viewer {
  const box = el('div', 'cv-img');
  const img = el('img');
  img.alt = item.title;
  img.src = item.src;
  img.title = 'Click: actual size / fit';
  img.onclick = () => box.classList.toggle('cv-actual');
  box.append(img);
  body.append(box);
  return { reload: (i) => (img.src = withRev(i.src, i.rev || Date.now() % 1e6)), destroy: () => box.remove() };
}

function mediaView(item: CanvasItem): Viewer {
  const box = el('div', 'cv-media');
  const m = el(item.kind === 'audio' ? 'audio' : 'video');
  m.controls = true;
  m.preload = 'metadata';
  m.src = item.src;
  if (m instanceof HTMLVideoElement) m.playsInline = true;
  m.onerror = () => toast("This browser can't play that file type.");
  box.append(m);
  body.append(box);
  return {
    reload: (i) => {
      const t = m.currentTime;
      m.src = withRev(i.src, i.rev || Date.now() % 1e6);
      m.currentTime = t;
    },
    destroy: () => {
      m.pause();
      box.remove();
    },
  };
}

async function fetchText(src: string): Promise<string> {
  const r = await fetch(src, { cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  return r.text();
}

function textView(item: CanvasItem): Viewer {
  const pre = el('pre', 'cv-text', 'Loading…');
  body.append(pre);
  const load = (i: CanvasItem) =>
    fetchText(i.src).then(
      (t) => (pre.textContent = t),
      () => (pre.textContent = "Couldn't load the file. It may have moved."),
    );
  void load(item);
  return { reload: (i) => void load(i), destroy: () => pre.remove() };
}

// Markdown: the DOCS editor, docked here (edited and saved in place). DOCS open over the app has the view; a file
// DOCS could not take shows formatted, read-only.
function mdView(item: CanvasItem): Viewer {
  const host = el('div', 'cv-doc');
  body.append(host);
  if (item.doc && dockDocs(host, item.doc)) {
    return {
      reload: () => recheckDocs(),
      destroy: () => {
        undockDocs();
        host.remove();
      },
    };
  }
  if (item.doc && isDocsOpen()) {
    host.append(elsay('div', 'cv-msg', 'This document is open in DOCS. Close DOCS to edit it here.'));
    return { reload: () => {}, destroy: () => host.remove() };
  }
  const md = el('div', 'cv-md md');
  host.append(md);
  const load = (i: CanvasItem) =>
    fetchText(i.src).then(
      (t) => setMarkdown(md, mdFile(t)),
      () => (md.textContent = "Couldn't load the file. It may have moved."),
    );
  void load(item);
  return { reload: (i) => void load(i), destroy: () => host.remove() };
}

function modelView(item: CanvasItem): Viewer {
  const host = el('div', 'cv-3d');
  body.append(host);
  let v: ModelView | null = null;
  let gone = false;
  host.append(el('div', 'cv-msg', 'Loading the 3D viewer…'));
  import('./model3d.ts').then(
    ({ mountModel }) => {
      if (gone) return;
      host.replaceChildren();
      v = mountModel(host, item.src, item.path || item.title);
    },
    () => !gone && host.replaceChildren(el('div', 'cv-msg', "Couldn't load the 3D viewer. Reload the page.")),
  );
  return {
    reload: (i) => v?.reload(withRev(i.src, i.rev || Date.now() % 1e6)),
    destroy: () => {
      gone = true;
      v?.destroy();
      host.remove();
    },
  };
}

// ---------------------------------------------------------------- layout: width, rails

function readWidth(): number {
  try {
    const v = Number(localStorage.getItem(CHAT_KEY));
    if (v > 0.1 && v < 0.9) return v;
  } catch {
    /* storage blocked */
  }
  return CHAT_DEFAULT;
}

function applyWidth(share: number): void {
  app.style.setProperty('--cv-chat', `${(share * 100).toFixed(2)}%`);
}

function dragSplit(split: HTMLElement): void {
  let share = readWidth();
  split.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    split.setPointerCapture(e.pointerId);
    document.body.classList.add('cv-dragging');
    const r = app.getBoundingClientRect();
    // A rail hidden by FOCUS counts as 0.
    const rails = [...app.querySelectorAll<HTMLElement>('.cv-rail')].reduce((n, x) => n + x.offsetWidth, split.offsetWidth);
    const move = (ev: PointerEvent) => {
      const left = app.querySelector<HTMLElement>('.cv-rail-l')?.offsetWidth ?? 0;
      const px = Math.min(Math.max(ev.clientX - r.left - left, CHAT_MIN_PX), r.width - rails - CANVAS_MIN_PX);
      share = px / r.width;
      applyWidth(share);
    };
    const up = () => {
      split.removeEventListener('pointermove', move);
      split.removeEventListener('pointerup', up);
      split.removeEventListener('pointercancel', up);
      document.body.classList.remove('cv-dragging');
      try {
        localStorage.setItem(CHAT_KEY, share.toFixed(4));
      } catch {
        /* not remembered */
      }
    };
    split.addEventListener('pointermove', move);
    split.addEventListener('pointerup', up);
    split.addEventListener('pointercancel', up);
  });
  split.addEventListener('dblclick', () => {
    share = CHAT_DEFAULT;
    applyWidth(share);
    try {
      localStorage.removeItem(CHAT_KEY);
    } catch {
      /* fine */
    }
  });
}

function railButton(label: string, icon: string, title: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', 'cv-rb');
  b.type = 'button';
  b.title = `${label}: ${title}`;
  b.setAttribute('aria-label', label);
  b.innerHTML = icon;
  b.append(el('span', 'cv-rb-label', label), el('span', 'cv-rb-badge'));
  b.onclick = (e) => {
    e.stopPropagation();
    onClick();
  };
  return b;
}

function flyLeft(): void {
  document.body.classList.remove('show-right');
  document.body.classList.toggle('show-left');
  rails();
}

function flyRight(view: string): void {
  const sw = document.querySelector<HTMLButtonElement>(`.panel-switch button[data-view="${view}"]`);
  const already = document.body.classList.contains('show-right') && sw?.classList.contains('on');
  document.body.classList.remove('show-left');
  if (already) document.body.classList.remove('show-right');
  else {
    sw?.click();
    document.body.classList.add('show-right');
  }
  rails();
}

// The rails' lit button and badges: mission progress, helpers at work.
function rails(): void {
  const t: TabState | undefined = store.current();
  const m: Mission | null | undefined = t?.mission;
  const done = m?.steps.filter((s) => s.status === 'completed').length ?? 0;
  setBadge(missionBtn, m?.steps.length ? `${done}/${m.steps.length}` : '');
  missionBtn.classList.toggle('busy', !!t && working(t));
  const helpers = t?.agents.filter((a) => a.status === 'running').length ?? 0;
  setBadge(crewBtn, helpers ? String(helpers) : '');
  crewBtn.classList.toggle('busy', !!t?.meta.busy);
  const right = document.body.classList.contains('show-right');
  const view = document.querySelector<HTMLButtonElement>('.panel-switch button.on')?.dataset.view;
  for (const b of app.querySelectorAll<HTMLButtonElement>('.cv-rail-r .cv-rb')) b.classList.toggle('on', right && b.getAttribute('aria-label') === { mission: 'MISSION', files: 'FILES', system: 'SYS' }[view ?? '']);
  crewBtn.classList.toggle('on', document.body.classList.contains('show-left'));
}

function setBadge(b: HTMLButtonElement, text: string): void {
  const badge = b.querySelector('.cv-rb-badge')!;
  if (badge.textContent !== text) badge.textContent = text;
}

// Called when the fly-out panels open or close some other way (a click outside them).
export function canvasRails(): void {
  if (missionBtn) rails();
}

// Pixel icons (16 x 16, currentColor), in the style of the logo.
const svg = (d: string) => `<svg class="cv-rb-icon" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
const ICON = {
  crew: svg('M6 1h4v1h1v4h-1v1H6V6H5V2h1zM7 3v2h2V3zM3 9h10v1h1v5h-2v-4h-1v4H5v-4H4v4H2v-5h1z'),
  mission: svg('M2 2h12v12H2zM3 3v10h10V3zM5 5h1v1H5zM7 5h5v1H7zM5 8h1v1H5zM7 8h5v1H7zM5 11h1v1H5zM7 11h5v1H7z'),
  files: svg('M1 3h5l1 1h8v10H1zM2 5v8h12V5z'),
  sys: svg('M1 2h14v9H1zM2 3v7h12V3zM5 12h6v1h2v1H3v-1h2z'),
};
