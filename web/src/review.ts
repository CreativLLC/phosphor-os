import './review.css';
import { openCards, type ReviewAnswer, type ReviewResponse, type RuleCard } from '../../shared/review.ts';
import { demoReview } from './demo.ts';
import { addLauncherCommands } from './launcher.ts';
import { store } from './store.ts';
import { button, caps, el, elc, elsay, toast } from './ui.ts';

// RULES TO CHECK (server/review.ts): once a week a short list of what the user had to correct, as rules. A quiet button
// in the left column says how many wait (hidden when none do); it opens a box with one card per rule: YES, NO, CHANGE. Nothing is
// a rule before a YES. An answered card stays until the box closes, with UNDO.

const EVERY_MS = 10 * 60_000;

let root: HTMLElement;
let data: ReviewResponse | undefined;
let box: HTMLDialogElement | undefined;
const shown = new Set<number>(); // cards in the open box
const texts = new Map<number, string>(); // rules being changed
let busy = 0; // the card that waits for the server

export function mountReview(el_: HTMLElement): void {
  root = el_;
  root.classList.add('rv-wait');
  root.hidden = true;
  const load = async () => {
    if (document.hidden) return;
    try {
      if (store.demo) data ??= demoReview();
      else {
        const r = await fetch('/api/review', { cache: 'no-store' });
        if (r.ok && !busy) data = (await r.json()) as ReviewResponse;
      }
    } catch {
      /* server not reachable: keep what is on screen */
    }
    render();
  };
  document.addEventListener('visibilitychange', () => void load());
  setInterval(() => void load(), EVERY_MS);
  addEventListener('phosphor-open-review', () => void load().then(openReview)); // a tap on its alert (alerts.ts)
  addLauncherCommands([{ id: 'review', label: 'RULES TO CHECK', hint: 'WHAT YOU HAD TO CORRECT: YES OR NO', keywords: ['review', 'corrections', 'friday', 'feedback', 'memory'], run: openReview }]);
  setTimeout(() => void load().then(() => new URLSearchParams(location.search).has('review') && openReview()), 0); // main.ts decides demo mode after mounting
}

function render(): void {
  const n = openCards(data).length;
  root.hidden = !n;
  if (n) {
    const b = caps(button('', openReview, 'rv-open'), `${n} ${n === 1 ? 'RULE' : 'RULES'} FOR CLAUDE: YES OR NO?`, `${n} ${n === 1 ? 'rule' : 'rules'} for Claude: yes or no?`);
    b.title = 'What you had to correct lately, as rules for Claude. Claude uses a rule only after your yes.';
    root.replaceChildren(b);
  }
  if (box) draw();
}

export function openReview(): void {
  if (box) return;
  document.body.classList.remove('show-left', 'show-right'); // phones: the slide-over panel it came from
  shown.clear();
  for (const c of openCards(data)) shown.add(c.id);
  const d = (box = el('dialog', 'rv'));
  d.tabIndex = -1;
  d.addEventListener('close', () => {
    d.remove();
    box = undefined;
    texts.clear();
  });
  document.body.append(d);
  draw();
  d.showModal();
  d.focus();
}

function draw(): void {
  if (!box) return;
  const cards = (data?.cards ?? []).filter((c) => shown.has(c.id));
  const at = box.querySelector('.rv-list')?.scrollTop ?? 0;
  const list = el('div', 'rv-list');
  list.append(...cards.map(card));
  if (!cards.length) list.append(el('p', 'rv-none', data?.on === false ? 'The weekly check is not set up on this PC.' : 'Nothing to check. The next list comes on Friday.'));
  const row = el('div', 'buttons');
  row.append(button('CLOSE', () => box?.close()));
  box.replaceChildren(elc('h2', '', 'RULES TO CHECK'), ...(cards.length ? [elsay('p', 'rv-intro', 'You had to correct these. YES makes it a rule for every chat. NO drops it for good.')] : []), list, row);
  list.scrollTop = at;
}

const day = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

function card(c: RuleCard): HTMLElement {
  const e = el('article', `rv-card rv-${c.state}`);
  if (c.state !== 'open') {
    const line = el('p', 'rv-done');
    line.append(elc('span', 'rv-tag', c.state === 'yes' ? 'ON' : 'DROPPED'), ` ${c.rule}`);
    if (c.where) line.title = c.where;
    const undo = button('UNDO', () => void answer({ id: c.id, say: 'undo' }), 'rv-undo');
    undo.disabled = busy > 0;
    e.append(line, undo);
    return e;
  }
  const editing = texts.has(c.id);
  let text: HTMLElement;
  if (editing) {
    const t = el('textarea', 'rv-edit');
    t.value = texts.get(c.id)!;
    t.maxLength = 600;
    t.rows = 4;
    t.setAttribute('aria-label', 'The rule in your words');
    t.oninput = () => texts.set(c.id, t.value);
    text = t;
  } else text = el('p', 'rv-rule', c.rule);
  const said = el('ul', 'rv-said');
  for (const s of c.said.slice(0, 3)) {
    const li = el('li', '', `"${s.quote}" `);
    li.append(el('span', 'rv-when', [day(s.at), s.title].filter(Boolean).join(', ')));
    said.append(li);
  }
  const row = el('div', 'rv-row');
  const yes = button('YES', () => void answer({ id: c.id, say: 'yes', ...(editing ? { text: texts.get(c.id)!.trim() } : {}) }), 'primary');
  const no = button('NO', () => void answer({ id: c.id, say: 'no' }));
  const change = button(editing ? 'BACK' : 'CHANGE', () => {
    if (editing) texts.delete(c.id);
    else texts.set(c.id, c.rule);
    draw();
    if (!editing) box?.querySelector<HTMLTextAreaElement>(`[data-id="${c.id}"] textarea`)?.focus();
  });
  change.title = editing ? 'Back to the rule as it was' : 'Write it in your own words first';
  for (const b of [yes, no, change]) b.disabled = busy > 0;
  row.append(yes, no, change);
  e.dataset.id = String(c.id);
  e.append(text, ...(c.old ? [el('p', 'rv-old', 'This is a rule already, and you had to say it again. Yes moves it up to the main rules.')] : []), el('div', 'rv-h', c.said.length > 1 ? `You said, ${c.said.length} times:` : 'You said:'), said, row);
  return e;
}

async function answer(a: ReviewAnswer): Promise<void> {
  if (busy || !data) return;
  busy = a.id;
  draw();
  try {
    if (store.demo) data = { ...data, cards: data.cards.map((c) => (c.id === a.id ? { ...c, state: a.say === 'undo' ? 'open' : a.say, rule: (a.say === 'yes' && a.text) || c.rule } : c)) };
    else {
      const r = await fetch('/api/review/answer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a) });
      const got = (await r.json()) as ReviewResponse & { error?: string };
      if (!r.ok) throw new Error(got.error || String(r.status));
      data = got;
    }
    texts.delete(a.id);
  } catch (e) {
    toast(e instanceof Error && e.message ? e.message : 'No answer from the PC.');
  }
  busy = 0;
  render();
}
