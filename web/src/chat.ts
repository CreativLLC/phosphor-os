import { IMAGE_MODEL, type ThinkingItem, VIDEO_MODEL, isImageModel, LEAD_PREFIX, MODES, REPORT_PREFIX, type Attachment, type ImageItem, type Item, type Mode } from '../../shared/protocol.ts';
import { takeAttachments } from './attach.ts';
import { runAppCommand } from './slash.ts';
import { forkAtWork, forkChat, forkFrom, waitFor } from './fork.ts';
import { askSide, canAsk, openSide } from './sidequestion.ts';
import { askUndo } from './undo.ts';
import { isDictating, stopDictation } from './voice.ts';
import { setMarkdown } from './md.ts';
import { send } from './net.ts';
import { signinFirst } from './pickers.ts';
import { store, watchActive } from './store.ts';
import { getSettings } from './settings.ts';
import { shellApi } from './shellapi.ts';
import { clock, thinkGist } from './thinkgist.ts';
import { button, caps, el, elc, elsay, toast } from './ui.ts';
import { whenFull, whenText } from './when.ts';

export const MODE_LABELS: Record<string, string> = {
  default: 'ASK FIRST',
  acceptEdits: 'AUTO-EDIT',
  plan: 'PLAN ONLY',
  auto: 'AUTO',
  bypassPermissions: 'BYPASS',
};
// BYPASS = no permission prompts at all (hooks such as the prod-write block still run).
const PICKER_MODES = [...new Set<string>([...MODES, 'bypassPermissions'])];
const MODE_HELP = 'Permission mode: when Claude must ask you first. BYPASS never asks.';
// A Gemini chat (server/geminitab.ts, agyArgs) cannot stop to ask: each mode says what Gemini may do on its own.
const GEMINI_MODE_HELP = "Gemini cannot stop to ask. ASK FIRST: it reads and answers; this folder is read-only for it. PLAN ONLY: it writes a plan, and changes nothing here. AUTO-EDIT: it may change files in this folder. AUTO: also runs commands, inside agy's sandbox (no network). BYPASS: runs anything without asking. AUTO and BYPASS run commands only when Claude Code's command hooks (such as the prod-write block) are set up for Gemini too (docs/GEMINI-GUARDS.md); until then they act like AUTO-EDIT.";
// A Hermes chat (server/hermestab.ts) asks in the chat; Claude Code's command hooks guard it in every mode.
const HERMES_MODE_HELP = "Hermes asks here when it must. ASK FIRST: it asks before each command, file change or browser step. PLAN ONLY: it writes a plan; tools that change things are blocked. AUTO-EDIT and AUTO: file changes go through; commands Hermes flags as risky still ask. BYPASS: never asks. Claude Code's command hooks (such as the prod-write block) apply in every mode (docs/HERMES.md).";
// A GPT chat (server/gpttab.ts, codexPolicy) asks in the chat too; Claude Code's command hooks guard every step.
const GPT_MODE_HELP = "GPT asks here when it must. ASK FIRST: it asks before each command that is not read-only and before file changes. PLAN ONLY: it writes a plan; this folder is read-only for it. AUTO-EDIT: file changes in this folder go through; commands ask. AUTO: commands also run without asking, inside Codex's sandbox (no network, writes only in this folder); it asks to leave the sandbox. BYPASS: never asks, no sandbox; offered only when Claude Code's command hooks (such as the prod-write block) are set up, which apply in every mode.";

let log: HTMLElement;
let input: HTMLTextAreaElement;
const drafts = new Map<string, string>(); // unsent text per tab

// The log follows new content while you are at the bottom ("pinned"). Scrolling up to read unpins it
// and shows a jump button; reaching the bottom again, sending, or switching tabs pins it again.
let pinned = true;
let lastTop = 0;
let jump: HTMLButtonElement;

// Add to a tab's unsent text while another tab is shown (voice.ts: a dictation that ended after its chat was left).
export function addToDraft(tab: string, text: string): void {
  const old = drafts.get(tab)?.trimEnd() ?? '';
  drafts.set(tab, old ? `${old} ${text}` : text);
}

// The text of a tab's message box, shown now or later (fork.ts: the message a copy starts from).
export function putDraft(tab: string, text: string): void {
  drafts.set(tab, text);
  if (store.active !== tab) return;
  input.value = text;
  autoGrow();
}

// Put text into the message box (used by the file explorer's "insert path" button).
export function insertIntoChat(text: string): void {
  const before = input.value && !input.value.endsWith(' ') ? input.value + ' ' : input.value;
  input.value = before + text + ' ';
  input.focus();
  autoGrow();
}

export function mountChat(logEl: HTMLElement, composer: HTMLElement): void {
  log = logEl;
  input = composer.querySelector('#input') as HTMLTextAreaElement;
  // The '>' prompt mark (theme.css) follows the message box down when the attachment tray or the live dictation
  // line appears above it.
  const markTop = () => composer.style.setProperty('--input-top', `${input.offsetTop}px`);
  new ResizeObserver(markTop).observe(composer);
  markTop();
  const sendBtn = composer.querySelector('#send') as HTMLButtonElement;
  const stopBtn = composer.querySelector('#stop') as HTMLButtonElement;
  const askBtn = composer.querySelector('#ask') as HTMLButtonElement;
  const mode = composer.querySelector('#mode') as HTMLSelectElement;

  for (const m of PICKER_MODES) {
    const label = MODE_LABELS[m] ?? m;
    mode.append(new Option(label[0].toUpperCase() + label.slice(1).toLowerCase(), m)); // capitals: theme.css
  }
  mode.onchange = () => {
    mode.classList.toggle('bypass', mode.value === 'bypassPermissions');
    if (store.active) send({ t: 'mode', tab: store.active, mode: mode.value as Mode });
  };

  const submit = async (side = false) => {
    if (!store.active) return;
    // Sending ends dictation; its last words go into this message.
    if (isDictating()) {
      const tab = store.active;
      sendBtn.disabled = true;
      await stopDictation();
      sendBtn.disabled = false;
      if (store.active !== tab) return; // another chat is shown now: the box holds its text, not this message
    }
    const text = input.value.trim();
    const clearBox = () => {
      input.value = '';
      drafts.delete(store.active!);
      autoGrow();
    };
    if (runAppCommand(text)) return clearBox();
    // Ours, in chats with Claude: a side question, and a copy of the chat (the terminal's /btw and /fork).
    const own = text.match(/^\/(btw|fork)(?:\s+([\s\S]*))?$/);
    if ((own || side) && !store.current()?.info.agent) {
      const question = own ? (own[1] === 'btw' ? own[2]?.trim() : undefined) : text;
      if (own?.[1] === 'fork') forkChat(store.active);
      else if (!question) openSide(store.active);
      else if (!askSide(store.active, question)) return;
      return clearBox();
    }
    if (!store.demo && signinFirst(store.current())) return; // its maker is not connected yet: the sign-in window, and the message stays in the box
    // Another copy of this chat works on the same files: the message stays in the box.
    const other = store.current() && !store.demo ? forkAtWork(store.current()!) : undefined;
    if (other) return toast(waitFor(other), 6000);
    const ids = takeAttachments(store.active);
    if (ids === null || (!text && !ids.length)) return;
    send({ t: 'send', tab: store.active, text, ...(ids.length ? { attachments: ids } : {}), ...(getSettings().hints ? {} : { hints: false }) });
    input.value = '';
    drafts.delete(store.active);
    autoGrow();
    pinned = true;
    stick();
  };
  sendBtn.onclick = () => void submit();
  askBtn.onclick = () => void submit(true);
  stopBtn.onclick = () => store.active && send({ t: 'stop', tab: store.active });
  input.addEventListener('keydown', (e) => {
    // Tab in the empty box: the model's guess at the next message (shown grey as the placeholder) goes in.
    const guess = store.active ? store.tabs.get(store.active)?.meta.suggestion : undefined;
    if (e.key === 'Tab' && !e.shiftKey && !input.value && guess && !e.isComposing) {
      e.preventDefault();
      input.value = guess;
      if (store.active) drafts.set(store.active, input.value);
      autoGrow();
      return;
    }
    // On a phone keyboard, Enter makes a new line; the SEND button sends.
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) {
      e.preventDefault();
      void submit();
    }
  });
  input.addEventListener('input', () => {
    if (store.active) drafts.set(store.active, input.value);
    autoGrow();
  });

  let shownTab: string | null = null;
  watchActive(['meta', 'info'], (tab) => {
    stopBtn.hidden = !tab?.meta.busy;
    askBtn.hidden = !tab?.meta.busy || !canAsk(tab);
    composer.classList.toggle('can-ask', !askBtn.hidden);
    composer.classList.toggle('busy', !!tab?.meta.busy);
    mode.value = PICKER_MODES.includes(tab?.info.permissionMode ?? '') ? tab!.info.permissionMode : 'auto';
    const model = tab?.info.auto ? '' : tab?.info.model;
    const agent = tab?.info.agent;
    // The model's guess at the next message (Claude and local chats): Tab puts it in. Not on a phone (no Tab key).
    const guess = !tab?.meta.busy && matchMedia('(pointer: fine)').matches ? tab?.meta.suggestion : undefined;
    input.classList.toggle('has-guess', !!guess);
    if (guess) input.placeholder = `${guess}   [Tab]`;
    else input.placeholder = model === VIDEO_MODEL ? 'Describe a clip, or attach a photo or clip… (--long --hd --best --seed N)' : model === IMAGE_MODEL ? 'Describe a picture… (--wide --tall --best --seed N)' : isImageModel(model) ? 'Describe a picture, or attach one to change… (--wide --tall)' : agent === 'gemini' ? 'Message Gemini…' : agent === 'hermes' ? 'Message Hermes…' : agent === 'gpt' ? 'Message GPT…' : tab?.info.private ? 'Message the model on this PC… (PRIVATE)' : /^local(:|$)/.test(model ?? '') ? 'Message the model on this PC…' : 'Message Claude…';
    mode.title = agent === 'gemini' ? GEMINI_MODE_HELP : agent === 'hermes' ? HERMES_MODE_HELP : agent === 'gpt' ? GPT_MODE_HELP : MODE_HELP;
    mode.classList.toggle('bypass', mode.value === 'bypassPermissions');
    if (tab?.meta.id !== shownTab) {
      shownTab = tab?.meta.id ?? null;
      input.value = (shownTab && drafts.get(shownTab)) || '';
      autoGrow();
    }
  });

  jump = button('▼ LATEST', () => {
    pinned = true;
    stick();
  }, 'jump-latest');
  jump.hidden = true;
  const jumpRow = el('div', 'jump-row');
  jumpRow.append(jump);
  log.after(jumpRow);
  log.addEventListener(
    'scroll',
    () => {
      const gap = log.scrollHeight - log.scrollTop - log.clientHeight;
      if (gap < 40) pinned = true;
      else if (log.scrollTop < lastTop - 4) pinned = false; // moved up: the reader is in charge
      lastTop = log.scrollTop;
      jump.hidden = pinned;
    },
    { passive: true },
  );
  // The log gets shorter or taller (message box grows, progress bar changes, window resizes).
  new ResizeObserver(() => stick()).observe(log);
  // Thumbnails load after they are placed and push the content down.
  log.addEventListener('load', () => stick(), true);

  watchActive([], renderAll);
  store.on((c) => {
    if (c.kind === 'item' && c.tab === store.active) {
      const node = render(c.item);
      const old = document.getElementById(domId(c.item.id));
      if (c.op === 'update' && old) {
        old.replaceWith(node);
        const g = node.closest<HTMLElement>('.tool-group');
        if (g) updateGroup(g);
      } else if (c.item.kind === 'tool') {
        let g = log.lastElementChild as HTMLElement | null;
        if (!g?.classList.contains('tool-group')) {
          g = makeGroup(c.item.id);
          log.append(g);
        }
        groupList(g).append(node);
        updateGroup(g);
      } else {
        log.append(node);
      }
      stick();
    } else if (c.kind === 'delta' && c.tab === store.active) {
      scheduleMarkdown(c.id);
    }
  });
}

function renderAll(): void {
  const tab = store.current();
  if (!tab) {
    log.replaceChildren(el('div', 'empty', 'No chat open. Press + to start one.'));
    return;
  }
  // Runs of tool lines go into one folded group.
  const nodes: HTMLElement[] = [];
  let group: HTMLElement | null = null;
  for (const item of tab.items) {
    if (item.kind !== 'tool') {
      group = null;
      nodes.push(render(item));
      continue;
    }
    if (!group) {
      group = makeGroup(item.id);
      nodes.push(group);
    }
    groupList(group).append(render(item));
  }
  for (const n of nodes) if (n.classList.contains('tool-group')) updateGroup(n);
  log.replaceChildren(...nodes);
  if (tab.items.length === 0) log.append(elsay('div', 'empty', tab.info.private ? 'READY.' : `READY. Working in ${tab.info.cwd}`));
  pinned = true;
  stick();
}

// ---- Tool groups: one quiet line ("3 STEPS: READ x2 · BASH ...  last detail"); tap to see each step. ----

const openGroups = new Set<string>(); // keyed by the group's first tool id, so a redraw keeps it open

function makeGroup(key: string): HTMLElement {
  const g = el('div', 'tool-group');
  const sum = el('button', 'tg-sum');
  sum.type = 'button';
  sum.onclick = () => {
    if (g.classList.toggle('open')) openGroups.add(key);
    else openGroups.delete(key);
  };
  g.classList.toggle('open', openGroups.has(key));
  g.append(sum, el('div', 'tg-list'));
  return g;
}

const groupList = (g: HTMLElement) => g.querySelector(':scope > .tg-list') as HTMLElement;

function updateGroup(g: HTMLElement): void {
  const tools = [...groupList(g).children] as HTMLElement[];
  const counts = new Map<string, number>();
  for (const t of tools) {
    const raw = t.querySelector('.name')?.textContent ?? '?';
    const name = raw.includes('__') ? raw.slice(raw.lastIndexOf('__') + 2) : raw; // mcp__server__tool -> tool
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const names = [...counts].map(([n, k]) => (k > 1 ? `${n} x${k}` : n)).join(' · ');
  const failed = tools.filter((t) => t.classList.contains('error')).length;
  const last = tools.at(-1)?.querySelector('.detail')?.textContent?.trim() ?? '';
  const sum = g.querySelector('.tg-sum') as HTMLElement;
  sum.textContent = `${tools.length} ${tools.length === 1 ? 'STEP' : 'STEPS'}: ${names.toUpperCase()}${failed ? ` · ${failed} FAILED` : ''}${last ? `   ${last}` : ''}`;
  sum.title = 'Show each step';
}

// Re-render streaming markdown about 12 times a second. Every frame was too slow on long replies:
// the whole reply is parsed and sanitized each time.
const STREAM_MS = 80;
const pending = new Set<string>();
function scheduleMarkdown(id: string): void {
  if (pending.has(id)) return;
  pending.add(id);
  setTimeout(() => {
    pending.delete(id);
    const item = store.current()?.items.find((i) => i.id === id);
    const body = document.getElementById(domId(id))?.querySelector('.body');
    if (item?.kind === 'claude' && body) setMarkdown(body as HTMLElement, item.text);
    const box = document.getElementById(domId(id));
    if (item?.kind === 'thinking' && box) fillThinking(box, item);
    stick();
  }, STREAM_MS);
}

// Keep the newest line in view while pinned. Off-screen items get their real height only once drawn
// (content-visibility), so settle again over the next two frames.
function stick(): void {
  if (!pinned) {
    if (jump) jump.hidden = false;
    return;
  }
  const go = () => {
    if (!pinned) return;
    log.scrollTop = log.scrollHeight;
    lastTop = log.scrollTop;
  };
  go();
  requestAnimationFrame(() => {
    go();
    requestAnimationFrame(go);
  });
}

function autoGrow(): void {
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight + 2, window.innerHeight * 0.4)}px`;
}

const domId = (id: string) => `item-${id}`;

// ---- Thinking: one quiet line plus its gist. Live: "THINKING... 0:42 · ~2.1K TOK" and, under it, the sentence that
// says what the model is working on now (web/src/thinkgist.ts), changed at most every GIST_MS so it can be read. Tap
// the line to read all of it; tap again to close. ----

const openThinks = new Set<string>(); // ids of open thinking lines, so a redraw keeps them open
const GIST_MS = 2500;
const gists = new Map<string, { text: string; at: number }>(); // the gist shown per thinking line, and when it changed
const kTok = (chars: number) => {
  const t = Math.round(chars / 4); // about 4 characters a token
  return t >= 1000 ? `${(t / 1000).toFixed(1)}K` : String(t);
};

function thinkMeta(item: ThinkingItem): string {
  const time = item.done ? (item.ms !== undefined ? clock(item.ms) : '') : item.at ? clock(Date.now() - item.at) : '';
  return [time, `~${kTok(item.total)} TOK`].filter(Boolean).join(' · ');
}

// One timer for every live line: the clock keeps running while the model thinks without sending words.
let thinkTicker: ReturnType<typeof setInterval> | undefined;
function tickThinking(): void {
  const live = log.querySelectorAll<HTMLElement>('.item.thinking.live');
  if (!live.length) {
    clearInterval(thinkTicker);
    thinkTicker = undefined;
    return;
  }
  for (const box of live) {
    const item = store.current()?.items.find((i) => domId(i.id) === box.id);
    const meta = box.querySelector('.meta');
    if (item?.kind === 'thinking' && meta) meta.textContent = thinkMeta(item);
  }
}

function fillThinking(box: HTMLElement, item: ThinkingItem): void {
  const open = openThinks.has(item.id);
  box.classList.toggle('live', !item.done);
  box.classList.toggle('open', open);
  const line = box.querySelector(':scope > .line') as HTMLElement;
  line.setAttribute('aria-expanded', String(open));
  (line.querySelector('.tw') as HTMLElement).textContent = open ? '-' : '+';
  (line.querySelector('.label') as HTMLElement).textContent = item.done ? 'THOUGHT' : 'THINKING';
  (line.querySelector('.meta') as HTMLElement).textContent = thinkMeta(item);
  if (!item.done && !thinkTicker) thinkTicker = setInterval(tickThinking, 1000);

  // The gist: changes at most every GIST_MS while live; the final one at the end.
  const shown = gists.get(item.id);
  const next = thinkGist(item.text);
  if (next && next !== shown?.text && (item.done || !shown || Date.now() - shown.at >= GIST_MS)) gists.set(item.id, { text: next, at: Date.now() });
  const gist = box.querySelector(':scope > .gist') as HTMLElement;
  const text = gists.get(item.id)?.text ?? '';
  if (gist.dataset.text !== text) {
    gist.dataset.text = text;
    gist.textContent = text;
    gist.classList.remove('fresh');
    void gist.offsetWidth; // restart the fade
    if (text && !item.done) gist.classList.add('fresh');
  }
  gist.hidden = open || !text;

  let pre = box.querySelector(':scope > pre') as HTMLElement | null;
  if (!open) return void pre?.remove();
  if (!pre) {
    pre = el('pre', 'think');
    box.append(pre);
  }
  const atEnd = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 30;
  pre.textContent = item.text.trim();
  if (atEnd) pre.scrollTop = pre.scrollHeight;
}

// "> CLAUDE", "! PERMISSION": the sign before the name is a part of its own, a theme may draw its own mark instead.
function whoLine(text: string): HTMLElement {
  const who = el('div', 'who');
  const name = el('span');
  name.append(el('span', 'who-p', text.slice(0, 2)), text.slice(2));
  who.append(name);
  return who;
}

function render(item: Item): HTMLElement {
  const box = el('div', `item ${item.kind}`);
  box.id = domId(item.id);
  const tab = store.active!;
  switch (item.kind) {
    case 'user': {
      // Project messages: from the lead to a thread, or a thread's report to the lead (server/tab.ts).
      const from = item.text.startsWith(LEAD_PREFIX) ? '> PROJECT LEAD' : item.text.startsWith(REPORT_PREFIX) ? '> THREAD REPORT' : '';
      const who = whoLine(item.auto ? '> AUTO-CONTINUE' : from || '> YOU');
      if (from) box.classList.add('project-msg');
      if (item.auto) box.classList.add('auto');
      const label = item.text.split('\n')[0].slice(0, 40) || item.attachments?.[0]?.name || 'attachment';
      if (!item.paint && !store.tabs.get(tab)?.info.agent) {
        const undo = button('UNDO FROM HERE', () => askUndo(tab, item.id, label), 'undo-btn');
        undo.title = "Put back every file Claude changed after this message";
        const fork = button('FORK FROM HERE', () => forkFrom(tab, item.id, label, item.text), 'undo-btn');
        fork.title = 'Try another idea: a copy of this chat in a new tab, from just before this message. This chat stays as it is.';
        const btns = el('span', 'who-btns');
        btns.append(fork, undo);
        who.append(btns);
      }
      box.append(who);
      if (item.attachments?.length) box.append(attachRow(item.attachments));
      if (item.text) box.append(el('div', 'body', from ? item.text.replace(LEAD_PREFIX, '').replace(REPORT_PREFIX, '') : item.text));
      if (item.hints?.length) {
        const line = el('div', 'route hints', `NOTES → ${item.hints.map((h) => h.title).join(' · ')}`);
        line.title = `Pages of your notes that went along with this message:\n${item.hints.map((h) => h.path).join('\n')}`;
        box.append(line);
      }
      if (item.route) box.append(el('div', 'route', `AUTO → ${item.route.model.toUpperCase()}${item.route.effort ? ` · ${item.route.effort.toUpperCase()}` : ''} — ${item.route.reason}`));
      break;
    }
    case 'claude': {
      const body = el('div', 'body md');
      setMarkdown(body, item.text);
      const who = whoLine(`> ${item.who?.toUpperCase() ?? 'CLAUDE'}`);
      if (item.who) box.classList.add('named'); // another AI: looks that hide CLAUDE still show this name
      if (item.at) {
        const when = el('span', 'when', whenText(item.at));
        when.dataset.at = String(item.at);
        when.title = whenFull(item.at);
        who.append(when);
      }
      box.append(who, body);
      break;
    }
    case 'thinking': {
      const line = el('button', 'line');
      line.type = 'button';
      line.title = 'Show what the model thought';
      const dots = el('span', 'dots');
      dots.append(el('i', '', '.'), el('i', '', '.'), el('i', '', '.'));
      line.append(el('span', 'tw', '+'), el('span', 'label', 'THINKING'), dots, el('span', 'meta', ''));
      line.onclick = () => {
        if (openThinks.has(item.id)) openThinks.delete(item.id);
        else openThinks.add(item.id);
        const now = store.current()?.items.find((i) => i.id === item.id);
        if (now?.kind === 'thinking') fillThinking(box, now);
      };
      box.append(line, el('div', 'gist'));
      fillThinking(box, item);
      break;
    }
    case 'tool': {
      if (item.error) box.classList.add('error');
      const line = el('div', 'line');
      line.append(el('span', 'name', item.name), el('span', 'detail', ` ${item.detail}`));
      box.append(line);
      if (item.body) {
        box.classList.add('expandable');
        line.onclick = () => {
          const open = box.querySelector('pre');
          if (open) open.remove();
          else box.append(diffBlock(item.body!));
        };
      }
      break;
    }
    case 'note':
      box.append(el('div', 'body', item.text));
      break;
    case 'perm':
      box.append(whoLine('! PERMISSION'), el('div', 'title', item.title));
      if (item.status !== 'pending') box.dataset.end = item.status === 'cancelled' ? 'NOT ANSWERED' : item.status.toUpperCase();
      if (item.tool === 'ExitPlanMode') {
        const plan = el('div', 'body md plan');
        setMarkdown(plan, planText(item.detail));
        box.append(plan);
      } else box.append(diffBlock(item.detail));
      if (item.why) box.append(el('div', 'why', item.why));
      if (item.status === 'pending') {
        const row = el('div', 'buttons');
        row.append(button('ALLOW', () => send({ t: 'perm', tab, id: item.id, allow: true }), 'primary'), button('DENY', () => send({ t: 'perm', tab, id: item.id, allow: false })));
        box.append(row);
      } else {
        box.append(el('div', 'status', `[${item.status.toUpperCase()}]`));
      }
      break;
    case 'ask':
      renderAsk(box, item, tab);
      break;
    case 'image':
      renderImage(box, item);
      break;
  }
  return box;
}

const secs = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.floor(ms / 60_000)}m ${String(Math.round((ms % 60_000) / 1000)).padStart(2, '0')}s`);

// A picture from the local image model: its progress while it is made, then the picture (tap = full size, over the
// chat: an outside browser is not logged in, and an older desktop app has no way to open the file),
// SAVE (download) and, in the desktop app, SHOW IN FOLDER.
// A picture full size over the chat. A click, Esc or CLOSE closes it. In the desktop app OPEN IN VIEWER hands the
// file to the system image viewer (there Left/Right go through its folder).
function showPicture(url: string, alt: string, path?: string): void {
  const dlg = el('dialog', 'img-view');
  const img = el('img');
  img.src = url;
  img.alt = alt;
  const close = () => dlg.close();
  img.onclick = close;
  dlg.onclick = (e) => e.target === dlg && close(); // the dark area around it
  dlg.onclose = () => dlg.remove();
  const row = el('div', 'img-row');
  if (path && shellApi?.openImage) {
    row.append(caps(button('', () => void shellApi!.openImage!(path).then((ok) => (ok ? close() : toast("Couldn't open the picture."))), 'img-btn'), 'OPEN IN VIEWER'));
  }
  row.append(caps(button('', close, 'img-btn'), 'CLOSE'));
  dlg.append(img, row);
  document.body.append(dlg);
  dlg.showModal();
}

// Reply times ("5 MIN AGO") move on once a minute.
setInterval(() => {
  for (const t of document.querySelectorAll<HTMLElement>('.when[data-at]')) t.textContent = whenText(Number(t.dataset.at));
}, 30_000);

// The time on pictures being painted moves every second, between the server's updates.
setInterval(() => {
  for (const t of document.querySelectorAll<HTMLElement>('.img-time')) t.textContent = ` · ${secs(Date.now() - Number(t.dataset.started))}`;
}, 1000);

function renderImage(box: HTMLElement, item: ImageItem): void {
  box.append(whoLine(`> ${item.model.replace(/\s*\(local\)\s*$/i, '').toUpperCase()}`));
  // A cloud picture (Gemini) has no seed or steps (0).
  const facts = [`${item.width}x${item.height}`, item.video ? `${(item.video.frames / item.video.fps).toFixed(1)} s` : '', item.seed ? `seed ${item.seed}` : '', item.steps ? `${item.steps} steps${item.fast ? '' : ' (best)'}` : '', item.edit ? 'edit' : ''];
  if (item.status === 'done' && item.file) {
    const url = `/api/images/${encodeURIComponent(item.file)}`;
    // A clip plays in place, on a loop; SAVE downloads it.
    const media = item.video ? el('video', 'img-full') : null;
    if (media) {
      media.src = url;
      media.controls = media.loop = media.muted = media.playsInline = true;
      media.preload = 'metadata';
      media.width = item.width;
      media.height = item.height;
      media.style.setProperty('--ar', String(item.width / item.height));
    }
    const link = el('a', 'img-full');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener';
    link.title = 'Open full size';
    link.style.setProperty('--ar', String(item.width / item.height));
    link.onclick = (e) => {
      e.preventDefault();
      showPicture(url, item.prompt, item.path);
    };
    const img = el('img');
    img.src = url;
    img.alt = item.prompt;
    img.width = item.width;
    img.height = item.height;
    link.append(img);
    const row = el('div', 'img-row');
    const save = elc('a', 'img-btn', 'SAVE');
    save.href = url;
    save.download = item.file;
    save.title = item.video ? 'Download the clip' : 'Download the PNG';
    row.append(save);
    const path = item.path;
    if (path && shellApi?.showInFolder) {
      row.append(caps(button('', () => void shellApi!.showInFolder!(path).then((ok) => ok || toast("Couldn't open the file manager.")), 'img-btn'), 'SHOW IN FOLDER'));
    }
    row.append(el('span', 'img-facts', [...facts, item.ms ? secs(item.ms) : ''].filter(Boolean).join(' · ')));
    row.title = path ?? '';
    box.append(media ?? link, row);
    return;
  }
  const state =
    item.status === 'queued' ? `QUEUED · ${(item.phase ?? 'waiting for the GPU').toUpperCase()}`
    : item.status === 'painting' ? `${(item.phase ?? 'Painting').toUpperCase()}${item.phase === 'Painting' && item.step ? ` ${item.step}/${item.steps}` : ''}`
    : item.status === 'cancelled' ? 'STOPPED BEFORE IT STARTED'
    : `FAILED: ${item.error ?? 'unknown error'}`;
  const line = el('div', `img-state ${item.status}`, state);
  if (item.status === 'painting' && item.startedAt) {
    const t = el('span', 'img-time', ` · ${secs(Date.now() - item.startedAt)}`);
    t.dataset.started = String(item.startedAt);
    line.append(t);
  }
  box.append(line);
  if (item.status === 'painting' && item.step) {
    const bar = el('div', 'img-bar');
    bar.style.setProperty('--pct', `${Math.round((100 * item.step) / item.steps)}%`);
    box.append(bar);
  }
  box.append(el('div', 'img-facts', facts.filter(Boolean).join(' · ')));
}

// Images as thumbnails (tap for full size); other files as chips. id '' = no saved copy.
function attachRow(list: Attachment[]): HTMLElement {
  const row = el('div', 'att-row');
  for (const a of list) {
    if (a.kind === 'image' && a.id) {
      const link = el('a', 'att-thumb');
      link.href = `/api/upload/${a.id}`;
      link.target = '_blank';
      link.rel = 'noopener';
      link.title = a.name;
      // Full size over the chat, not a new tab: in the desktop app a new tab opens the outside browser, which is not
      // logged in and showed {"error":"login needed"} (2026-11-17).
      link.onclick = (e) => {
        e.preventDefault();
        showPicture(link.href, a.name);
      };
      const img = el('img');
      img.src = link.href;
      img.alt = a.name;
      img.loading = 'lazy';
      link.append(img);
      row.append(link);
    } else {
      row.append(el('span', 'att-chip-sm', `[${a.kind === 'image' ? 'IMAGE' : 'FILE'}] ${a.name}`));
    }
  }
  return row;
}

// Lines starting "+ " / "- " get classes so the theme can show a diff.
// A plan comes as markdown. Older chats saved the tool input as JSON instead, sometimes cut short.
function planText(detail: string): string {
  if (!detail.startsWith('{"plan":"')) return detail;
  try {
    return String(JSON.parse(detail).plan);
  } catch {
    return detail.slice(9).replace(/\\n/g, '\n').replace(/\\"/g, '"');
  }
}

function diffBlock(text: string): HTMLPreElement {
  const pre = el('pre', 'code');
  for (const line of text.split('\n')) {
    const cls = line.startsWith('+ ') ? 'add' : line.startsWith('- ') ? 'del' : '';
    pre.append(el('span', cls, line + '\n'));
  }
  return pre;
}

function renderAsk(box: HTMLElement, item: Extract<Item, { kind: 'ask' }>, tab: string): void {
  box.append(whoLine('? QUESTION'));
  if (item.status !== 'pending') {
    for (const q of item.questions) box.append(el('div', 'title', q.question), el('div', 'status', `[${item.answers?.[q.question] ?? item.status.toUpperCase()}]`));
    return;
  }
  const picked = new Map<string, Set<string>>();
  const typed = new Map<string, HTMLInputElement>();
  for (const q of item.questions) {
    const chosen = new Set<string>();
    picked.set(q.question, chosen);
    const row = el('div', 'options');
    for (const opt of q.options) {
      const b = button(
        opt.label,
        () => {
          if (!q.multiSelect) {
            chosen.clear();
            row.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
          }
          if (chosen.has(opt.label)) chosen.delete(opt.label);
          else chosen.add(opt.label);
          b.classList.toggle('on', chosen.has(opt.label));
        },
        'option',
      );
      if (opt.description) b.title = opt.description;
      row.append(b);
    }
    const other = el('input', 'other');
    other.placeholder = 'Or type your own answer';
    typed.set(q.question, other);
    box.append(el('div', 'title', q.question), row, other);
  }
  const actions = el('div', 'buttons');
  actions.append(
    button(
      'ANSWER',
      () => {
        const answers: Record<string, string> = {};
        for (const q of item.questions) answers[q.question] = [...picked.get(q.question)!, typed.get(q.question)!.value.trim()].filter(Boolean).join(', ');
        send({ t: 'ask', tab, id: item.id, answers });
      },
      'primary',
    ),
    button('SKIP', () => send({ t: 'ask', tab, id: item.id, answers: null })),
  );
  box.append(actions);
}
