import type { ServerEvent, TabState } from '../../shared/protocol.ts';
import { newReq, send } from './net.ts';
import { store, watchActive, working } from './store.ts';
import { button, el, elsay, shortPath, toast } from './ui.ts';

// FORK: a copy of a chat in a new tab, to try another idea (server/tabs.ts, server/forks.ts). FORK FROM HERE on a
// message you sent copies what came before it and puts its text in the new chat's box; /fork and the tab menu copy
// the whole chat. The copies share the folder, but each has its own version of the files Claude edits: a chat that
// goes on gets its own files back first. A line above the message box says when the files on disk are another copy's.

type UndoResult = Extract<ServerEvent, { t: 'undo_result' }>;

let dialog: HTMLDialogElement;
let waiting: { tab: string; id: string; label: string; text: string; timer: number } | undefined;
let setDraft: (tab: string, text: string) => void;

// Another copy of this chat that works on the files now: a message has to wait (server/tabs.ts checks the same).
export function forkAtWork(tab: TabState): TabState | undefined {
  const fork = tab.meta.fork;
  return fork && [...store.tabs.values()].find((t) => t !== tab && t.meta.fork?.family === fork.family && (t.meta.busy || (fork.other > 0 && working(t))));
}

export const waitFor = (other: TabState): string => `The copy "${other.meta.title}" is still working on the same files. Wait until it is done, or press STOP there.`;

export function mountFork(d: HTMLDialogElement, composer: HTMLElement, draft: typeof setDraft): void {
  dialog = d;
  setDraft = draft;
  store.on((c) => {
    if (c.kind === 'undo') onPreview(c.result);
  });
  const bar = el('div', 'fork-bar');
  bar.hidden = true;
  const text = el('span', 'fork-bar-text');
  const use = button("USE THIS CHAT'S FILES", () => {
    const tab = store.current();
    if (!tab) return;
    const other = forkAtWork(tab);
    if (other) return toast(waitFor(other), 6000);
    send({ t: 'fork_files', tab: tab.meta.id });
  });
  use.title = "Put this chat's version of the files back now. The other copy's version is saved.";
  bar.append(text, use);
  composer.before(bar);
  watchActive(['meta'], (tab) => {
    const n = tab?.meta.fork?.other ?? 0;
    bar.hidden = !n || !!tab?.meta.busy;
    text.textContent = `${n} file${n === 1 ? ' is' : 's are'} in another copy's version now. This chat's own version comes back when you send.`;
  });
}

function copy(tab: string, id?: string, back = false, text = ''): void {
  send({ t: 'fork', tab, ...(id ? { id, back } : {}), req: newReq(() => {
    if (text && store.active) setDraft(store.active, text);
  }) });
}

function ready(tab: string): boolean {
  if (store.demo) toast('Demo mode: FORK needs the real server.');
  else if (store.tabs.get(tab)?.info.agent) toast('FORK works only in chats with Claude.');
  else if (store.tabs.get(tab)?.meta.busy) toast('Claude is still working. Wait until it is done, or press STOP.');
  else return true;
  return false;
}

export function forkChat(tab: string | null): void {
  if (tab && ready(tab)) copy(tab);
}

// Ask the server first which files Claude changed since that message (an UNDO preview: it changes nothing).
export function forkFrom(tab: string, id: string, label: string, text: string): void {
  if (!ready(tab)) return;
  clearTimeout(waiting?.timer);
  const timer = window.setTimeout(() => {
    waiting = undefined;
    toast('No answer from the server. If it just updated, reload the page.');
  }, 15000);
  waiting = { tab, id, label, text, timer };
  send({ t: 'undo', tab, id, dryRun: true });
}

function onPreview(r: UndoResult): void {
  const w = waiting;
  if (!w || w.id !== r.id || !r.dryRun) return;
  clearTimeout(w.timer);
  waiting = undefined;
  // No checkpoint (an old message) or nothing changed: no choice to make.
  // A PRIVATE chat: the copy has a folder of its own, and its files stay as they are now.
  if (!r.ok || !r.files.length || store.tabs.get(w.tab)?.meta.private) return copy(w.tab, w.id, false, w.text);
  const list = el('ul', 'undo-files');
  for (const f of r.files) list.append(el('li', '', shortPath(f, store.tabs.get(w.tab)?.info.cwd ?? '')));
  const pick = (label: string, back: boolean, cls = '') =>
    button(label, () => {
      dialog.close();
      copy(w.tab, w.id, back, w.text);
    }, cls);
  const row = el('div', 'buttons');
  row.append(pick('OLD FILES', true, 'primary'), pick('FILES AS NOW', false), button('CANCEL', () => dialog.close()));
  dialog.replaceChildren(
    el('h2', '', 'FORK: WHICH FILES?'),
    el('p', 'undo-what', `The copy starts before your message "${w.label}". Claude changed these files after it:`),
    list,
    elsay('p', 'undo-what', 'OLD FILES: the copy starts with the files as they were then. FILES AS NOW: it starts with the files of today.'),
    el('p', 'undo-stats', 'This chat keeps its own version either way. It comes back when you go on here.'),
    row,
  );
  dialog.showModal();
}
