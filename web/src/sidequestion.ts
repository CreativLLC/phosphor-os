import './side.css';
import { LOCAL_MODEL, type SideAnswer, type TabState } from '../../shared/protocol.ts';
import { setMarkdown } from './md.ts';
import { send } from './net.ts';
import { store, watchActive } from './store.ts';
import { button, el, toast } from './ui.ts';

// SIDE QUESTION: ask something quick while Claude works. Claude answers from what the chat knows (no tools), its work
// goes on, and nothing of it lands in the chat (server/tab.ts, sideAsk). ASK beside STOP, or "/btw <question>" at any
// time. The card above the message box holds this tab's questions until you close it.

type Entry = { id: string; question: string; response?: string; error?: string };

const cards = new Map<string, Entry[]>(); // open cards, by tab
let card: HTMLElement;
let list: HTMLElement;
let box: HTMLTextAreaElement;

export const canAsk = (tab: TabState | undefined): boolean => !!tab && !tab.info.agent && tab.info.model !== LOCAL_MODEL && !tab.info.model.startsWith(`${LOCAL_MODEL}:`);

export function mountSide(composer: HTMLElement): void {
  card = el('section', 'side-card');
  card.hidden = true;
  card.setAttribute('aria-label', 'Side question');
  const head = el('div', 'side-head');
  const close = button('×', closeCard, 'side-close');
  close.title = 'Close (Esc). The questions are gone then; the chat never had them.';
  close.setAttribute('aria-label', 'Close the side question');
  head.append(el('span', 'side-title', 'SIDE QUESTION'), el('span', 'side-sub', 'Not part of the chat'), close);
  list = el('div', 'side-list');
  list.setAttribute('aria-live', 'polite');
  const row = el('div', 'side-ask');
  box = el('textarea', 'side-input');
  box.rows = 1;
  box.placeholder = 'Ask something quick…';
  box.enterKeyHint = 'send';
  const go = () => {
    const q = box.value.trim();
    if (q && store.active && askSide(store.active, q)) box.value = '';
    box.focus();
  };
  box.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape') closeCard();
    else if (e.key === 'Enter' && !e.shiftKey) go();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  row.append(box, button('ASK', go));
  card.append(head, list, row);
  composer.before(card);
  watchActive([], render);
  store.on((c) => {
    if (c.kind === 'side') {
      const e = cards.get(c.answer.tab)?.find((x) => x.id === c.answer.id);
      if (!e) return; // asked on another device, or closed since
      e.response = c.answer.text;
      e.error = c.answer.error;
      if (c.answer.tab === store.active) render();
    } else if (c.kind === 'tabs') {
      for (const id of cards.keys()) if (!store.tabs.has(id)) cards.delete(id);
    }
  });
}

// ASK with an empty message box: the card opens and waits for the question.
export function openSide(tab: string): void {
  if (!cards.has(tab)) cards.set(tab, []);
  render();
  box.focus();
}

// Ask. false: not possible here (the text stays where it was typed).
export function askSide(tab: string, question: string): boolean {
  if (!canAsk(store.tabs.get(tab))) {
    toast('Side questions work only in chats with Claude.');
    return false;
  }
  const entries = cards.get(tab) ?? [];
  if (entries.some((e) => e.response === undefined && !e.error)) {
    toast('Wait for the last answer first.');
    return false;
  }
  const history: SideAnswer[] = entries.flatMap((e) => (e.response ? [{ question: e.question, response: e.response }] : [])).slice(-10);
  const id = Math.random().toString(36).slice(2);
  cards.set(tab, [...entries, { id, question }]);
  send({ t: 'side_ask', tab, id, question, history });
  render();
  return true;
}

function closeCard(): void {
  if (store.active) cards.delete(store.active);
  box.value = '';
  render();
}

function render(): void {
  const entries = store.active ? cards.get(store.active) : undefined;
  card.hidden = !entries;
  if (!entries) return;
  list.replaceChildren(
    ...entries.map((e) => {
      const item = el('div', 'side-entry');
      item.append(el('div', 'side-q', e.question));
      if (e.response) {
        const a = el('div', 'side-a md');
        setMarkdown(a, e.response);
        item.append(a);
      } else item.append(el('div', e.error ? 'side-a side-error' : 'side-a side-wait', e.error ?? 'Thinking…'));
      return item;
    }),
  );
  list.hidden = !entries.length;
  list.lastElementChild?.scrollIntoView({ block: 'nearest' });
}
