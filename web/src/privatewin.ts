import type { FoldersResponse, ModelChoice } from '../../shared/protocol.ts';
import { waitingAttachments } from './attach.ts';
import { setPrivateDialog } from './cleanup.ts';
import { firstMessage, type FirstMessage } from './firstmsg.ts';
import { newReq, send } from './net.ts';
import { store } from './store.ts';
import './privatewin.css';
import { button, confirmBox, el, elc, elsay, toast } from './ui.ts';

// PRIVATE chats on the page (server/privatechat.ts, docs/PRIVATE-NOTES.md): the window for a new one, and MAKE PRIVATE.
// The model and INTERNET of the last one are kept in this browser, for the next.

type Prefs = { model?: string; web: boolean };
const KEY = 'phosphor.private';
function prefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    return { ...(typeof p.model === 'string' ? { model: p.model } : {}), web: p.web !== false };
  } catch {
    return { web: true };
  }
}
function keep(p: Partial<Prefs>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...prefs(), ...p }));
  } catch {
    /* no storage: the same start each time */
  }
}

const WEB_ON = 'Search words leave this PC';
const WEB_OFF = 'Nothing leaves this PC';

function webSwitch(): HTMLElement {
  const row = el('div', 'pw-field');
  const seg = el('div', 'seg');
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', 'Internet');
  const note = el('div', 'clean-help');
  const buttons = [true, false].map((on) => button(on ? 'ON' : 'OFF', () => (keep({ web: on }), show())));
  const show = () => {
    const { web } = prefs();
    buttons.forEach((b, i) => {
      const on = web === (i === 0);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    note.textContent = web ? WEB_ON : WEB_OFF;
  };
  seg.append(...buttons);
  row.append(elc('div', 'set-label', 'INTERNET'), seg, note);
  show();
  return row;
}

// models: the local ones.
function modelPick(models: ModelChoice[]): HTMLElement {
  const row = el('label', 'pw-field');
  const sel = el('select');
  sel.append(...models.map((m) => new Option(m.label, m.value)));
  const was = prefs().model;
  if (models.some((m) => m.value === was)) sel.value = was!;
  sel.onchange = () => keep({ model: sel.value });
  row.append(elc('span', 'set-label', 'MODEL'), sel);
  return row;
}

// NEW PRIVATE CHAT: like NEW CHAT, a click on a folder starts it.
export async function newPrivate(dialog: HTMLDialogElement, from: FirstMessage, models: ModelChoice[]): Promise<void> {
  setPrivateDialog(true);
  dialog.addEventListener('close', () => setPrivateDialog(false), { once: true });
  const first = firstMessage(dialog, 'PRIVATE chat', from);
  const start = async (cwd?: string) => {
    const then = await first.take();
    if (then === null) return;
    // The words go only into a chat that is PRIVATE: an older server would open a normal one.
    const safe = then && ((tab: string) => (store.tabs.get(tab)?.meta.private ? then(tab) : toast('This is not a PRIVATE chat: the server is older than this page. Your first message was not put in.')));
    const p = prefs();
    const model = models.find((m) => m.value === p.model) ?? models[0];
    send({ t: 'new_tab', private: true, ...(cwd ? { cwd } : {}), ...(model ? { model: model.value } : {}), web: p.web, req: newReq(safe) });
    dialog.close();
  };
  const own = button('Its own private folder', () => void start(), 'folder');
  own.title = 'No other chat can read the files in it';
  const list = el('div', 'folder-list pw-folders');
  list.append(own);
  const setup = el('div', 'pw-setup');
  setup.append(modelPick(models), webSwitch());
  const buttons = el('div', 'buttons');
  buttons.append(button('CANCEL', () => dialog.close()));
  const help = elsay('p', 'project-help', 'Only a model on this PC reads this chat. It can open your private notes. It stays PRIVATE for good.');
  const where = elc('div', 'set-label pw-where', 'PICK A FOLDER TO START');
  dialog.replaceChildren(elc('h2', '', 'NEW PRIVATE CHAT'), help, first.block, setup, where, list, buttons);
  first.box.focus();
  try {
    const data = (await (await fetch('/api/folders')).json()) as FoldersResponse;
    for (const f of data.folders) {
      if (f.notPrivate) continue;
      const b = button(f.path === data.root ? `${f.name} (whole workspace)` : f.name, () => void start(f.path), 'folder');
      b.title = `${f.path}\nOther chats can read the files in here. The chat itself stays private.`;
      list.append(b);
    }
  } catch {
    /* no list: its own folder is there */
  }
}

// MAKE PRIVATE, for a chat that is there already. It keeps its folder. done: the picker shows the chat's model again.
export async function makePrivate(tab: string, done = () => {}): Promise<void> {
  const files = waitingAttachments(tab);
  if (files) {
    const { web, model } = prefs();
    const text = `Only a model on this PC reads it then, and it may open your private notes. It keeps its folder. INTERNET is ${web ? 'on: its search words leave this PC' : 'off'} (right-click the tab to change that). A chat stays PRIVATE for good.`;
    if (await confirmBox('MAKE THIS CHAT PRIVATE?', text, 'MAKE PRIVATE', 'Make this chat private?')) send({ t: 'make_private', tab, attachments: files, web, ...(model ? { model } : {}) });
  }
  done();
}
