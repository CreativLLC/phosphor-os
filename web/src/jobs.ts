import './jobs.css';
import { scheduleWords, type Job, type JobCard, type JobsResponse, type Run } from '../../shared/jobs.ts';
import { demoJob, demoJobs } from './jobsdemo.ts';
import { addLauncherCommands } from './launcher.ts';
import { setMarkdown } from './md.ts';
import { newReq, send } from './net.ts';
import { showChat } from './programs.ts';
import { store } from './store.ts';
import { button, caps, el, elc, sign, toast } from './ui.ts';

// JOBS: the scheduled jobs (server/jobs.ts), planned by a chat; this screen only shows them, with a few buttons.
// A drawer like HISTORY. It asks the server every POLL_MS, and only while it is open.

const POLL_MS = 5000;
const SURE_MS = 4000; // DELETE: the second tap counts this long

let drawer: HTMLElement;
let summary: HTMLElement;
let list: HTMLElement;
let data: JobsResponse | null = null;
let error = '';
let timer: ReturnType<typeof setTimeout> | undefined;
let drawn = '';
const opened = new Set<string>(); // cards
const openRuns = new Set<string>(); // "<job>:<run time>"
const details = new Map<string, { key: string; job: Job }>();
const sure = new Map<string, number>(); // job id -> DELETE armed until

const isDemo = () => store.demo || new URLSearchParams(location.search).has('demo');

export function mountJobs(drawerEl: HTMLElement, btn: HTMLElement): void {
  drawer = drawerEl;
  drawer.classList.add('jb');
  drawer.tabIndex = -1;
  const head = el('div', 'drawer-head');
  head.append(elc('h2', '', 'JOBS'), button('CLOSE', closeJobs));
  summary = el('p', 'jb-sum');
  list = el('div', 'jb-list');
  drawer.replaceChildren(head, summary, list);

  btn.onclick = () => (drawer.hidden ? openJobs() : closeJobs());
  // Other screens hide this drawer too: the button and the polling follow it.
  new MutationObserver(() => {
    btn.classList.toggle('on', !drawer.hidden);
    if (drawer.hidden) clearTimeout(timer);
  }).observe(drawer, { attributes: true, attributeFilter: ['hidden'] });
  // One drawer at a time.
  for (const id of ['btn-history', 'btn-mcp', 'btn-station', 'btn-projects']) document.getElementById(id)?.addEventListener('click', closeJobs);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !drawer.hidden && !document.querySelector('dialog[open]')) closeJobs();
  });
  document.addEventListener('visibilitychange', () => {
    if (!drawer.hidden && !document.hidden) void load();
  });
  addEventListener('phosphor-open-jobs', openJobs); // a tap on a JOBS alert (alerts.ts)
  addLauncherCommands([{ id: 'jobs', label: 'JOBS', hint: 'WORK THAT RUNS LATER OR AGAIN', keywords: ['schedule', 'scheduled', 'cron', 'every', 'reminder', 'tasks'], run: openJobs }]);
  if (new URLSearchParams(location.search).has('jobs')) setTimeout(openJobs, 0); // main.ts decides demo mode after mounting
}

export function openJobs(): void {
  for (const d of document.querySelectorAll<HTMLElement>('.drawer')) if (d !== drawer) d.hidden = true;
  document.body.classList.remove('show-left', 'show-right'); // phones: the slide-over panel it came from
  drawer.hidden = false;
  drawer.focus();
  drawn = '';
  render();
  void load();
}

function closeJobs(): void {
  if (drawer.hidden) return;
  drawer.hidden = true;
}

// ---------------------------------------------------------------- server

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, { cache: 'no-store', ...init });
  const body = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(body.error || String(r.status));
  return body;
}

// What the open card's detail depends on: it is read again when this changes.
const detailKey = (j: JobCard) => JSON.stringify([j, data?.running?.id === j.id]);

async function load(): Promise<void> {
  clearTimeout(timer);
  try {
    data = isDemo() ? (data ?? demoJobs()) : await request<JobsResponse>('/api/jobs');
    for (const j of data.jobs) {
      if (!opened.has(j.id) || details.get(j.id)?.key === detailKey(j)) continue;
      const job = isDemo() ? demoJob(j.id) : await request<Job>(`/api/jobs/${j.id}`);
      details.set(j.id, { key: detailKey(j), job });
    }
    error = '';
  } catch {
    error = 'No answer from the PC.';
  }
  render();
  clearTimeout(timer);
  if (!drawer.hidden && !document.hidden) timer = setTimeout(() => void load(), POLL_MS);
}

async function act(j: JobCard, what: 'run' | 'stop' | 'pause' | 'resume' | 'delete'): Promise<void> {
  if (isDemo()) {
    demoAct(j.id, what);
    return render();
  }
  try {
    data = await request<JobsResponse>(what === 'delete' ? `/api/jobs/${j.id}` : `/api/jobs/${j.id}/${what}`, what === 'delete' ? { method: 'DELETE' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e));
  }
  void load();
}

function demoAct(id: string, what: string): void {
  if (!data) return;
  const j = data.jobs.find((x) => x.id === id)!;
  if (what === 'run') data.running ??= { id, at: Date.now() };
  if (what === 'stop') data.running = null;
  if (what === 'pause') Object.assign(j, { paused: true, nextAt: null });
  if (what === 'resume') Object.assign(j, { paused: false, nextAt: Date.now() + 3600_000 });
  if (what === 'delete') data.jobs = data.jobs.filter((x) => x !== j);
}

// ---------------------------------------------------------------- words

function until(at: number): string {
  const min = Math.round((at - Date.now()) / 60_000);
  if (min < 1) return 'now';
  if (min < 60) return `in ${min} min`;
  if (min < 48 * 60) return `in ${Math.round(min / 60)} h`;
  return `in ${Math.round(min / 1440)} days`;
}
const when = (at: number) => new Date(at).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const money = (usd: number) => `$${usd.toFixed(2)}`;
const STATE: Record<Run['state'], string> = { ok: 'OK', nothing: 'NOTHING NEW', failed: 'FAILED', stopped: 'STOPPED', skipped: 'SKIPPED' };

// The lamp: its word and its look.
function lamp(j: JobCard): [string, string] {
  if (data?.running?.id === j.id) return ['RUNNING', 'run'];
  if (data?.queued.includes(j.id)) return ['IN LINE', 'run'];
  if (j.paused) return ['PAUSED', 'off'];
  const last = j.last?.state;
  if (last === 'failed') return ['FAILED', 'bad'];
  if (j.nextAt === null) return ['DONE', 'off'];
  return last ? [STATE[last], last === 'ok' ? 'ok' : 'off'] : ['NEW', 'off'];
}

const modelName = (m: string) => (m === 'local' || m.startsWith('local:') ? 'local model' : m);

// ---------------------------------------------------------------- draw

function render(): void {
  if (drawer.hidden) return;
  const now = data?.jobs.map((j) => (j.nextAt ? until(j.nextAt) : '')); // the "in 3 h" words
  const next = JSON.stringify([data, error, [...opened], [...openRuns], now, [...sure], [...details.values()].map((d) => d.key)]);
  if (next === drawn) return;
  drawn = next;
  if (!data) {
    summary.textContent = error || 'Loading…';
    list.replaceChildren();
    return;
  }
  const soon = data.jobs.filter((j) => j.nextAt).sort((a, b) => a.nextAt! - b.nextAt!)[0];
  summary.replaceChildren(
    ...[
      error,
      data.off,
      `${data.jobs.length} ${data.jobs.length === 1 ? 'job' : 'jobs'}${soon ? `, next: ${soon.title} ${until(soon.nextAt!)}` : ''}`,
      `Today ${money(data.spentUsd)} of ${money(data.capUsd)}`,
    ]
      .filter(Boolean)
      .map((t, i) => el('span', i === 0 && (error || data!.off) ? 'jb-warn' : '', t)),
  );
  const scroll = list.scrollTop;
  list.replaceChildren(...(data.jobs.length ? data.jobs.map(cardEl) : [el('p', 'jb-empty', 'No jobs yet. Ask a chat, e.g. "Every Monday at 8, check ...".')]));
  list.scrollTop = scroll;
}

function cardEl(j: JobCard): HTMLElement {
  const [word, look] = lamp(j);
  const card = el('article', `jb-card jb-is-${look}`);
  const open = opened.has(j.id);
  const head = button('', () => {
    if (!opened.delete(j.id)) opened.add(j.id);
    render();
    void load();
  }, 'jb-head');
  head.setAttribute('aria-expanded', String(open));
  const top = el('span', 'jb-top');
  top.append(caps(el('span', `jb-lamp jb-${look}`), word), el('span', 'jb-title', j.title), sign('jb-arrow', open ? '-' : '+'));
  const cost = j.last?.costUsd;
  head.append(
    top,
    el('span', 'jb-when', scheduleWords(j.schedule)),
    el('span', 'jb-meta', j.nextAt ? `Next ${until(j.nextAt)} · ${when(j.nextAt)}` : j.paused ? 'No next run while paused' : 'No next run'),
    el('span', 'jb-meta', `${modelName(j.model)}${cost !== undefined ? ` · last run ${money(cost)}` : ''}`),
  );
  const line = j.last && j.last.state !== 'nothing' && (j.last.line || j.last.error); // its tag says NOTHING NEW already
  if (line) head.append(el('span', 'jb-line', line));
  card.append(head);

  const tools = el('div', 'jb-tools');
  const busy = data!.running?.id === j.id || data!.queued.includes(j.id);
  const run = button(busy ? 'STOP' : 'RUN NOW', () => void act(j, busy ? 'stop' : 'run'));
  run.disabled = !busy && !!data!.off;
  const armed = (sure.get(j.id) ?? 0) > Date.now();
  const del = button(armed ? 'TAP AGAIN TO DELETE' : 'DELETE', () => {
    if ((sure.get(j.id) ?? 0) > Date.now()) {
      sure.delete(j.id);
      return void act(j, 'delete');
    }
    sure.set(j.id, Date.now() + SURE_MS);
    render();
    setTimeout(() => {
      if ((sure.get(j.id) ?? 0) <= Date.now() && sure.delete(j.id)) render();
    }, SURE_MS + 50);
  }, armed ? 'jb-sure' : '');
  tools.append(run, button(j.paused ? 'RESUME' : 'PAUSE', () => void act(j, j.paused ? 'resume' : 'pause')), del);
  card.append(tools);
  if (open) card.append(detailEl(j));
  return card;
}

function detailEl(j: JobCard): HTMLElement {
  const box = el('div', 'jb-detail');
  const job = details.get(j.id)?.job;
  if (!job) {
    box.append(el('p', 'jb-meta', 'Loading…'));
    return box;
  }
  const { read, write } = job.folders;
  box.append(
    elc('h3', '', 'THE JOB'),
    el('p', 'jb-prompt', job.prompt),
    elc('h3', '', 'LIMITS'),
    el('p', 'jb-meta', `${job.maxMinutes} min and ${money(job.maxUsd)} a run. Alerts: ${job.notify === 'always' ? 'every run' : job.notify === 'news' ? 'when there is news' : 'only problems'}.`),
    el('p', 'jb-meta', `Reads: ${read.join(', ') || 'no folders of yours'}`),
    el('p', 'jb-meta', `Changes: ${write.join(', ') || 'nothing of yours'}`),
    elc('h3', '', 'RUNS'),
  );
  if (!job.runs.length) box.append(el('p', 'jb-meta', 'Not run yet.'));
  for (const r of job.runs) box.append(runEl(job, r));
  return box;
}

function runEl(job: Job, r: Run): HTMLElement {
  const key = `${job.id}:${r.at}`;
  const open = openRuns.has(key);
  const box = el('div', 'jb-past');
  const head = button('', () => {
    if (!openRuns.delete(key)) openRuns.add(key);
    render();
  }, 'jb-past-head');
  head.setAttribute('aria-expanded', String(open));
  head.append(el('span', 'jb-past-when', when(r.at)), elc('span', r.state === 'failed' ? 'jb-warn' : '', STATE[r.state]), sign('jb-arrow', open ? '-' : '+'));
  box.append(head);
  if (!open) return box;
  const facts = [r.ms ? `${Math.max(1, Math.round(r.ms / 1000))} s` : '', r.costUsd !== undefined ? money(r.costUsd) : ''].filter(Boolean).join(' · ');
  if (facts) box.append(el('p', 'jb-meta', facts));
  if (r.error) box.append(el('p', 'jb-warn', r.error));
  if (r.text) {
    const body = el('div', 'md jb-text');
    setMarkdown(body, r.text);
    box.append(body);
  }
  if (r.sessionId) box.append(button('OPEN CHAT', () => openChat(r.sessionId!, job.title)));
  return box;
}

// The run's own chat, like a tap in HISTORY (the server picks the folder).
function openChat(sessionId: string, title: string): void {
  closeJobs();
  showChat();
  const tab = [...store.tabs.values()].find((t) => t.meta.sessionId === sessionId);
  if (tab) store.setActive(tab.meta.id);
  else send({ t: 'open_session', sessionId, cwd: '', title, req: newReq() });
}
