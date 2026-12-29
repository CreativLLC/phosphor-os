import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EFFORTS, isGptModel, type Effort, type Item, type ModelChoice, type PatchKey, type TabState } from '../shared/protocol.ts';
import { clampEffort } from '../shared/router.ts';
import { DATA_DIR, findTool } from './config.ts';
import { covered, passSignals } from './cover.ts';
import { Acp } from './hermestab.ts';
import { codexHooks, ownerHooks, type HookGroup } from './labrun.ts';
import type { StoredUpload } from './uploads.ts';

// GPT chats (owner's ask 2026-12-12: "chat with GPT-6.3 Astra from the model menu, with my ChatGPT account"). A tab
// whose model is "gpt:<slug>" talks to GPT through OpenAI's Codex CLI, signed in with ChatGPT: no API key.
// Why `codex app-server` and not `codex exec --json` (which Model Lab uses): the app-server speaks JSON-RPC over
// stdin/stdout like Hermes's ACP (the same Acp class), streams the reply and the reasoning word by word, stops a turn
// cleanly (turn/interrupt), and asks before a command or a file change, so ASK FIRST shows the same OK cards as
// Claude's. `codex exec` only gives a finished reply per step and cannot ask: it would need Gemini's headless mode
// mapping. One app-server process per open chat, one Codex thread per chat (thread/resume after a restart); Codex
// keeps the conversation (~/.codex/sessions), the app keeps the chat as shown in data/gpt-chats/<thread>.json.
// Every tool step first runs past Claude Code's PreToolUse hooks (such as the prod-write block) through
// scripts/hook-bridge.mjs, the same bridge as LAB's Codex runs. BYPASS only when there are such hooks.
// Checked with Codex CLI 0.177.3 (2026-12-12). Docs: PLAN.md "GPT chat".

const TIMEOUT_S = 1800; // one message at most 30 minutes
const KILL_MS = 10_000; // STOP: the turn is interrupted; still running this long after, the process ends
const ATTACHED = 'Attached files (saved on this PC; open them with your file tools):';
const DESCRIPTION = "Chat with GPT (your ChatGPT sign-in, through Codex). Works in this chat's folder.";
const THREAD = /^[\w-]{8,64}$/; // a Codex thread id (a UUID): also a file name in data/gpt-chats
const BRIDGE = fileURLToPath(new URL('../scripts/hook-bridge.mjs', import.meta.url));
const firstLine = (e: unknown) => (e instanceof Error ? e.message : String(e)).split('\n')[0];
const PLAN = '[Note from the Phosphor-OS app: this chat is in PLAN ONLY mode. Do not change anything: this folder is read-only for you and commands cannot write. Reply with a plan the user can approve.]';
export const GPT_MCP = "This chat is with GPT: its connectors (MCP servers) are Codex's own. `codex mcp list` in a terminal shows them.";
export const noGptBypass = (why: string) => `BYPASS is not offered for this GPT chat: ${why} This chat uses AUTO until then.`;

// ------------------------------------------------------------ models and modes

type CacheModel = { slug?: string; display_name?: string; visibility?: string; upgrade?: unknown; supported_reasoning_levels?: (string | { effort?: string })[] };

// "GPT-6.3-Astra" -> "GPT-6.3 Astra": a dash before a word becomes a space, version dashes stay.
const nice = (name: string) => name.replace(/-(?=[A-Za-z][a-z])/g, ' ');

// The picker entries: the wanted slugs (PHOSPHOR_GPT_MODELS), each only if Codex's model list has it (when there is
// one). Codex's levels above max (ultra, persistent) are left out: Phosphor's thinking levels end at max.
export function gptChoices(wanted: string[], cache: CacheModel[] | null): ModelChoice[] {
  return wanted.flatMap((slug) => {
    const m = cache?.find((c) => c.slug === slug);
    if (cache?.length && !m) return [];
    const levels = (m?.supported_reasoning_levels ?? []).map((l) => (typeof l === 'string' ? l : l?.effort));
    return [{ value: `gpt:${slug}`, label: nice(m?.display_name || slug.toUpperCase()), description: DESCRIPTION, efforts: levels.length ? EFFORTS.filter((e) => levels.includes(e)) : ['low', 'medium', 'high'] }];
  });
}

let known: ModelChoice[] = [];

// Without PHOSPHOR_GPT_MODELS the picker follows OpenAI's own list: the newest of each kind (Astra, Sol, ...), so a new
// model takes the place of the one before it, and a new kind shows up, by themselves. Hidden and replaced models stay out.
const FIRST = 'gpt-6.3-astra'; // no list from Codex yet
export function newestGpt(cache: CacheModel[] | null): string[] {
  const best = new Map<string, { slug: string; ver: number[] }>();
  for (const m of cache ?? []) {
    const p = /^gpt-(\d+(?:\.\d+)*)(?:-(.+))?$/.exec(m.slug ?? '');
    if (!p || m.upgrade || (m.visibility && m.visibility !== 'list')) continue;
    const ver = p[1].split('.').map(Number);
    const had = best.get(p[2] ?? '');
    const newer = !had || (ver[0] - had.ver[0] || (ver[1] ?? 0) - (had.ver[1] ?? 0)) > 0;
    if (newer) best.set(p[2] ?? '', { slug: m.slug!, ver });
  }
  const slugs = [...best.values()].map((b) => b.slug);
  return slugs.length ? slugs : [FIRST];
}

// Codex's own list, asked from Codex itself (no message is sent, no plan use). Null: no answer.
async function askCodex(): Promise<CacheModel[] | null> {
  const child = spawn(...covered('gpt', GptChat.bin, ['app-server'], { cwd: homedir() }), { cwd: homedir(), stdio: ['pipe', 'pipe', 'pipe'] });
  const rpc = new Acp(child, () => {}, () => Promise.reject(new Error('not here')), 'Codex');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error('no answer')), 15_000)));
    const ask = (async () => {
      await rpc.call('initialize', { clientInfo: { name: 'phosphor-os', title: 'Phosphor-OS', version: '1' } });
      rpc.notify('initialized', {});
      return (await rpc.call('model/list', {})) as { data?: { model?: string; displayName?: string; hidden?: boolean; upgrade?: string | null; supportedReasoningEfforts?: { reasoningEffort?: string }[] }[] };
    })();
    const r = await Promise.race([ask, late]);
    const list = (r.data ?? []).map((m) => ({ slug: m.model, display_name: m.displayName, visibility: m.hidden ? 'hide' : 'list', upgrade: m.upgrade, supported_reasoning_levels: (m.supportedReasoningEfforts ?? []).map((e) => ({ effort: e.reasoningEffort })) }));
    return list.length ? list : null;
  } catch (e) {
    console.warn(`GPT chat: Codex did not list its models: ${firstLine(e)}`);
    return null;
  } finally {
    clearTimeout(timer);
    child.kill();
  }
}

// For the picker: none when Codex is not installed or not signed in, or PHOSPHOR_GPT_MODELS is "off". This one reads the
// list Codex keeps on disk; gptList() asks Codex.
const gptOn = () => process.env.PHOSPHOR_GPT_MODELS !== 'off' && existsSync(GptChat.bin) && existsSync(join(GptChat.home, 'auth.json'));
export function gptModels(asked?: CacheModel[] | null): ModelChoice[] {
  if (!gptOn()) return (known = []);
  let cache = asked ?? null;
  try {
    cache ??= (JSON.parse(readFileSync(join(GptChat.home, 'models_cache.json'), 'utf8')) as { models?: CacheModel[] }).models ?? null;
  } catch {
    /* no list yet: Codex writes it on its first run */
  }
  const own = (process.env.PHOSPHOR_GPT_MODELS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return (known = gptChoices(own.length ? own : newestGpt(cache), cache));
}
export const gptList = async (): Promise<ModelChoice[]> => (gptOn() ? gptModels(await askCodex()) : gptModels());

// The tab's thinking level, held to the levels the model has ('' or none = Codex's default for it).
const choices = () => (known.length ? known : gptModels()); // the picker may not have asked yet (a chat from before a restart)
export function fitGptEffort(model: string, effort?: string): Effort | undefined {
  const levels = choices().find((m) => m.value === model)?.efforts ?? ['low', 'medium', 'high'];
  return (clampEffort(effort ?? '', levels) || undefined) as Effort | undefined;
}

const labelOf = (model?: string) => choices().find((m) => m.value === model)?.label ?? (model ? nice(model.slice('gpt:'.length).toUpperCase()) : 'GPT');

// The mode picker, as Codex's approval policy and sandbox for each turn (both can change between turns):
// - ASK FIRST: "untrusted": Codex asks before every command it does not know to be read-only, and before file changes.
// - PLAN ONLY: a read-only sandbox, never asks (what would write fails), and GPT is told to plan only.
// - AUTO-EDIT: as ASK FIRST, but the app says yes to file changes in this folder by itself (GptChat.request);
//   commands still ask.
// - AUTO: "on-request": commands run without asking inside Codex's sandbox (no network, writes only in this folder);
//   GPT asks when a step must leave it.
// - BYPASS: no sandbox, never asks. Only with the guards (gptGuards); without them it is AUTO.
type Sandbox = { type: 'readOnly'; networkAccess: boolean } | { type: 'workspaceWrite'; writableRoots: string[]; networkAccess: boolean; excludeTmpdirEnvVar: boolean; excludeSlashTmp: boolean } | { type: 'dangerFullAccess' };
export function codexPolicy(mode: string): { approvalPolicy: 'untrusted' | 'on-request' | 'never'; sandboxPolicy: Sandbox } {
  const write: Sandbox = { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false };
  if (mode === 'plan') return { approvalPolicy: 'never', sandboxPolicy: { type: 'readOnly', networkAccess: false } };
  if (mode === 'auto') return { approvalPolicy: 'on-request', sandboxPolicy: write };
  if (mode === 'bypassPermissions') return { approvalPolicy: 'never', sandboxPolicy: { type: 'dangerFullAccess' } };
  return { approvalPolicy: 'untrusted', sandboxPolicy: write };
}

// The guards: Claude Code's PreToolUse hooks, copied to GptChat.hooks for the bridge, which reads that copy at every
// tool step (so the copy is fresh at every message, and a hook added since needs no restart). '' = there are hooks,
// else why BYPASS is not offered.
export function gptGuards(): string {
  const groups: HookGroup[] = ownerHooks();
  try {
    mkdirSync(join(GptChat.hooks, '..'), { recursive: true });
    writeFileSync(`${GptChat.hooks}.tmp`, JSON.stringify({ hooks: { PreToolUse: groups } }));
    renameSync(`${GptChat.hooks}.tmp`, GptChat.hooks);
  } catch (e) {
    return `the command guards could not be written (${firstLine(e)}).`;
  }
  return groups.length ? '' : 'Claude Code has no PreToolUse hooks for commands (Bash) to apply to GPT.';
}

// The bridge as Codex's PreToolUse hook for every tool. A bridge that cannot start blocks too (`|| exit 2`).
const sh = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
export function hookFlags(): string[] {
  const timeout = Math.max(30, ...ownerHooks().flatMap((g) => g.hooks ?? []).map((h) => Number(h.timeout) || 0)) + 30;
  const hook: HookGroup = { matcher: '*', hooks: [{ type: 'command', command: `${sh(process.execPath)} ${sh(BRIDGE)} ${sh(GptChat.hooks)} || exit 2`, timeout }] };
  return ['-c', 'features.hooks=true', '-c', `hooks.PreToolUse=${codexHooks(hook)}`];
}

// An error from Codex, in plain words.
export function problem(text: string): string {
  const line = (text.split('\n').find((l) => l.trim()) ?? text).trim();
  if (/ENOENT/.test(text)) return `The Codex CLI is not installed at ${GptChat.bin}. Install it, run \`codex login\` once in a terminal, then send again.`;
  if (/not (signed|logged) in|login required|unauthorized|401|auth/i.test(text)) return 'Codex is not signed in: run `codex login` once in a terminal (or `codex login --device-auth` from a phone), then send again.';
  if (/usage limit|rate limit|quota/i.test(text)) return `GPT hit a usage limit of your ChatGPT plan: ${line.slice(0, 300)}`;
  if (/timeout|timed out/i.test(text)) return `GPT took longer than ${TIMEOUT_S / 60} minutes and was stopped.`;
  return `GPT stopped with an error: ${line.slice(0, 300)}`;
}

// A tool step's line: its name and one-line detail. Codex runs commands as `bash -lc '<command>'`; its own parse
// (commandActions) has the command as written.
type CodexItem = Record<string, any> & { type?: string; id?: string };
const short = (s: string) => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > 160 ? t.slice(0, 159) + '…' : t;
};
const commandOf = (i: CodexItem): string => (Array.isArray(i.commandActions) && i.commandActions.length ? i.commandActions.map((a: { command?: string }) => a.command ?? '').filter(Boolean).join(' && ') : '') || String(i.command ?? '');
export function toolLine(i: CodexItem): { name: string; detail: string } | null {
  switch (i.type) {
    case 'commandExecution':
      return { name: 'Run', detail: short(commandOf(i)) };
    case 'fileChange': {
      const changes: { path?: string; kind?: { type?: string } }[] = i.changes ?? [];
      return { name: changes.length && changes.every((c) => c.kind?.type === 'add') ? 'Write' : 'Edit', detail: short(changes.map((c) => c.path).join(', ')) };
    }
    case 'mcpToolCall':
      return { name: `${i.server}.${i.tool}`, detail: short(JSON.stringify(i.arguments ?? {})) };
    case 'dynamicToolCall':
      return { name: String(i.tool ?? 'tool'), detail: short(JSON.stringify(i.arguments ?? {})) };
    case 'webSearch':
      return { name: 'WebSearch', detail: short(String(i.query || i.action?.url || i.action?.query || '')) };
    case 'collabAgentToolCall':
      return { name: 'Agent', detail: short(String(i.prompt ?? i.tool ?? '')) };
    case 'imageView':
      return { name: 'Look', detail: short(String(i.path ?? '')) };
    case 'imageGeneration':
      return { name: 'Picture', detail: '' };
    default:
      return null; // messages, reasoning, plans and the like are not tool steps
  }
}

// What a finished tool step shows when its line is opened, and whether it failed.
function toolEnd(i: CodexItem): { body: string; error: boolean } {
  const failed = i.status === 'failed' || i.status === 'declined' || (typeof i.exitCode === 'number' && i.exitCode !== 0);
  if (i.type === 'commandExecution') return { body: [commandOf(i), i.aggregatedOutput ?? ''].filter(Boolean).join('\n\n').slice(0, 40000), error: failed };
  if (i.type === 'fileChange') return { body: (i.changes ?? []).map((c: { path?: string; diff?: string }) => `${c.path}\n\n${c.diff ?? ''}`).join('\n\n').slice(0, 40000), error: failed };
  if (i.type === 'mcpToolCall') return { body: JSON.stringify(i.error ?? i.result ?? '', null, 1).slice(0, 40000), error: failed || !!i.error };
  return { body: '', error: failed };
}

// ------------------------------------------------------------ the chat

// What a GPT chat needs from its tab (server/tab.ts keeps the tab's state and sends its events).
export type GptHost = {
  state: TabState;
  settings(): { model?: string; mode: string; effort?: string };
  add(item: Item): void;
  update(id: string, fields: Record<string, unknown>): void;
  delta(id: string, text: string): void; // more text for a reply or a thinking line
  busy(on: boolean): void;
  activity(text: string): void;
  patch(key: PatchKey): void;
  persist(): void; // the thread id changed: save the tab
  ask(tool: string, title: string, detail: string, signal: AbortSignal): Promise<boolean>; // an OK card in the chat
};

export type SavedGptChat = { thread: string; title: string; cwd: string; model?: string; createdAt: number; updatedAt: number; files: string[]; items: Item[] };

export function savedGptChats(): SavedGptChat[] {
  let names: string[] = [];
  try {
    names = readdirSync(GptChat.dir).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  return names.flatMap((f) => {
    try {
      return [JSON.parse(readFileSync(join(GptChat.dir, f), 'utf8')) as SavedGptChat];
    } catch {
      return [];
    }
  });
}

export const gptText = (c: SavedGptChat): string => c.items.map((i) => (i.kind === 'user' || i.kind === 'claude' ? i.text : '')).filter(Boolean).join('\n');

type Job = { text: string; files: StoredUpload[]; hint?: Promise<string> }; // hint: pages of the user's notes (server/brain.ts)
type Run = {
  started: number;
  who: string;
  mode: string; // as run: BYPASS without the guards runs as AUTO
  turn?: string; // Codex's turn id, once turn/start answered
  replies: Map<string, string>; // Codex message item -> chat reply id
  thoughts: Map<string, string>; // Codex reasoning item -> thinking line id
  tools: Map<string, { id: string; paths: string[] }>; // Codex tool item -> tool line id (and a file change's paths)
  asks: AbortController;
  stopped: boolean;
  timedOut: boolean;
  end: (turn: { status?: string; error?: { message?: string } | null } | Error) => void; // turn/completed, or the process ended
  timer: ReturnType<typeof setTimeout>;
};

export class GptChat {
  // Codex (PHOSPHOR_CODEX, default ~/.local/bin/codex), its home (sign-in, model list), where chats and the hooks copy
  // are kept. Tests point them elsewhere.
  static bin = findTool('codex', process.env.PHOSPHOR_CODEX);
  static home = process.env.CODEX_HOME || join(homedir(), '.codex');
  static dir = join(DATA_DIR, 'gpt-chats');
  static hooks = join(DATA_DIR, 'phosphor-hooks-gpt.json'); // the name is one the bridge keeps the chat's own steps away from

  conversation?: string; // the Codex thread id
  model?: string; // the last picker value it ran on (saved with the chat)
  private items: Item[] = [];
  private queue: Job[] = [];
  private rpc?: Acp;
  private ready?: Promise<string>;
  private run?: Run;
  private working = false;
  private gone = false;

  constructor(
    private host: GptHost,
    conversation?: string,
  ) {
    this.conversation = conversation && THREAD.test(conversation) ? conversation : undefined;
  }

  send(text: string, files: StoredUpload[], hint?: Promise<string>): string {
    const attachments = files.map(({ path: _p, ...a }) => a);
    const id = randomUUID();
    this.push({ id, kind: 'user', text, ...(attachments.length ? { attachments } : {}) });
    this.queue.push({ text, files, ...(hint ? { hint } : {}) });
    this.host.busy(true);
    if (!this.working) void this.next();
    return id;
  }

  // STOP: waiting messages are dropped, open OK cards withdrawn, the turn interrupted; a process that does not end
  // the turn soon is ended (by its PID).
  stop(): void {
    const dropped = this.queue.splice(0).length;
    if (dropped && !this.gone) this.note(dropped === 1 ? 'Stopped before it was sent.' : `Stopped: ${dropped} messages were not sent.`);
    const run = this.run;
    if (!run || run.stopped) return;
    run.stopped = true;
    run.asks.abort();
    this.interrupt(run);
    const rpc = this.rpc;
    setTimeout(() => {
      if (this.run === run && rpc?.child.exitCode === null) rpc.child.kill('SIGTERM');
    }, KILL_MS).unref();
  }

  private interrupt(run: Run): void {
    if (run.turn && this.conversation) this.rpc?.call('turn/interrupt', { threadId: this.conversation, turnId: run.turn }).catch(() => {});
  }

  // The tab closed: the chat is saved, the process ends.
  close(): void {
    this.save();
    this.gone = true;
    this.stop();
    const child = this.rpc?.child;
    if (child && child.exitCode === null) child.kill('SIGTERM');
    this.rpc = undefined;
  }

  load(): Item[] {
    if (!this.conversation) return [];
    try {
      const saved = JSON.parse(readFileSync(join(GptChat.dir, `${this.conversation}.json`), 'utf8')) as SavedGptChat;
      this.items = saved.items;
      this.model = saved.model;
      const s = this.host.state.stats;
      s.turns = saved.items.filter((i) => i.kind === 'user').length;
      s.toolCalls = saved.items.filter((i) => i.kind === 'tool').length;
      s.filesChanged = [...saved.files];
      return [...this.items];
    } catch {
      return [];
    }
  }

  private save(): void {
    if (!this.conversation || this.gone) return;
    const s = this.host.state;
    const file = join(GptChat.dir, `${this.conversation}.json`);
    const data: SavedGptChat = { thread: this.conversation, title: s.meta.title, cwd: s.info.cwd, model: this.model, createdAt: s.meta.createdAt, updatedAt: Date.now(), files: s.stats.filesChanged, items: this.items };
    try {
      mkdirSync(GptChat.dir, { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify(data));
      renameSync(`${file}.tmp`, file);
    } catch (e) {
      console.warn(`GPT chat: could not save ${file}: ${firstLine(e)}`);
    }
  }

  private push(item: Item): void {
    this.items.push(item);
    this.host.add(item);
  }

  private note(text: string): void {
    this.push({ id: randomUUID(), kind: 'note', text });
  }

  // The process and its thread: started on the first message, again after it ended. A chat from before resumes its
  // thread; one Codex cannot find starts a new thread, and the chat says so.
  private session(model?: string): Promise<string> {
    if (this.ready && this.rpc && !this.rpc.exited) return this.ready;
    const cwd = this.host.state.info.cwd;
    const child = passSignals(spawn(...covered('gpt', GptChat.bin, ['app-server', ...hookFlags()], { cwd }), { cwd, stdio: ['pipe', 'pipe', 'pipe'] })); // server/cover.ts
    const rpc = (this.rpc = new Acp(child, (m, p) => this.update(rpc, m, p), (m, p) => this.request(m, p), 'Codex'));
    child.once('close', () => this.run?.end(new Error(rpc.lastError() || 'Codex ended')));
    // Hooks given on the command line are not "trusted" by Codex; this thread runs them anyway (they are the app's own).
    const thread = { cwd, model: model ?? null, config: { bypass_hook_trust: true } };
    this.ready = (async () => {
      await rpc.call('initialize', { clientInfo: { name: 'phosphor-os', title: 'Phosphor-OS', version: '1' }, capabilities: { experimentalApi: true, requestAttestation: false } });
      rpc.notify('initialized', {});
      if (this.conversation) {
        try {
          await rpc.call('thread/resume', { threadId: this.conversation, ...thread, excludeTurns: true });
          return this.conversation;
        } catch {
          this.note('Codex could not find the earlier conversation, so this message starts a new one: GPT does not remember the messages above.');
        }
      }
      const r = await rpc.call('thread/start', thread);
      const id = r?.thread?.id;
      if (typeof id !== 'string' || !THREAD.test(id)) throw new Error('Codex gave no thread id');
      this.conversation = id;
      this.host.persist();
      return id;
    })();
    this.ready.catch(() => (this.ready = undefined));
    return this.ready;
  }

  private async next(): Promise<void> {
    const job = this.queue.shift();
    if (!job || this.gone) {
      this.working = false;
      return this.host.busy(false);
    }
    this.working = true;
    const { model, mode: picked, effort } = this.host.settings();
    if (isGptModel(model)) this.model = model;
    const slug = this.model?.slice('gpt:'.length);
    let end!: Run['end'];
    const ended = new Promise<Parameters<Run['end']>[0]>((r) => (end = r));
    const run: Run = (this.run = { started: Date.now(), who: labelOf(this.model), mode: picked, replies: new Map(), thoughts: new Map(), tools: new Map(), asks: new AbortController(), stopped: false, timedOut: false, end, timer: setTimeout(() => ((run.timedOut = true), this.stop()), TIMEOUT_S * 1000) });
    try {
      this.host.activity('Checking the command guards');
      const guards = gptGuards();
      if (picked === 'bypassPermissions' && guards) run.mode = 'auto';
      this.host.activity('Starting Codex');
      const thread = await this.session(slug);
      if (run.stopped || this.gone) throw new Error('interrupted');
      const level = this.model ? fitGptEffort(this.model, effort) : undefined;
      const text = [run.mode === 'plan' ? PLAN : '', job.text, (await job.hint) ?? '', job.files.length ? `${ATTACHED}\n${job.files.map((f) => `- ${f.path}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
      const images = job.files.filter((f) => f.kind === 'image').map((f) => ({ type: 'localImage', path: f.path }));
      this.host.activity('Thinking');
      const r = await this.rpc!.call('turn/start', { threadId: thread, input: [{ type: 'text', text, text_elements: [] }, ...images], cwd: this.host.state.info.cwd, ...codexPolicy(run.mode), ...(slug ? { model: slug } : {}), ...(level ? { effort: level } : {}), summary: 'auto' });
      run.turn = typeof r?.turn?.id === 'string' ? r.turn.id : undefined;
      if (run.stopped) this.interrupt(run); // STOP came while the turn was starting
      const done = await ended;
      if (done instanceof Error) throw done;
      if (run.timedOut) this.note(problem('timeout'));
      else if (run.stopped || done.status === 'interrupted') this.note('Stopped.');
      else if (done.status === 'failed') this.note(problem(done.error?.message || 'the turn failed'));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!this.gone) this.note(run.timedOut ? problem('timeout') : run.stopped || msg === 'interrupted' ? 'Stopped.' : problem(msg));
    } finally {
      clearTimeout(run.timer);
      run.asks.abort(); // a card still open: withdrawn
      for (const id of run.thoughts.values()) this.host.update(id, { done: true });
      this.run = undefined;
    }
    if (this.gone) return;
    const s = this.host.state.stats;
    s.turns++;
    s.lastTurnMs = Date.now() - run.started;
    this.host.patch('stats');
    this.save();
    void this.next();
  }

  // Codex's notifications for this chat's turn: replies, thinking, tool lines, the end of the turn.
  private update(rpc: Acp, method: string, p: Record<string, any>): void {
    const run = this.run;
    if (!run || rpc !== this.rpc || this.gone) return;
    if (p.turnId && run.turn && p.turnId !== run.turn) return; // not this turn
    switch (method) {
      case 'item/agentMessage/delta':
        return this.reply(run, String(p.itemId ?? ''), String(p.delta ?? ''));
      case 'item/reasoning/summaryTextDelta':
      case 'item/reasoning/textDelta':
        return this.think(run, String(p.itemId ?? ''), String(p.delta ?? ''));
      case 'item/started':
        return this.toolStart(run, p.item ?? {});
      case 'item/completed': {
        const i: CodexItem = p.item ?? {};
        if (i.type === 'agentMessage' && !run.replies.has(String(i.id)) && typeof i.text === 'string') this.reply(run, String(i.id), i.text); // nothing streamed
        else if (i.type === 'reasoning' && run.thoughts.has(String(i.id))) this.host.update(run.thoughts.get(String(i.id))!, { done: true });
        else this.toolEnd(run, i);
        return;
      }
      case 'error':
        if (p.willRetry) this.host.activity(`Retrying: ${firstLine(p.error?.message ?? '')}`.slice(0, 120));
        return;
      case 'turn/completed':
        if (!run.turn || p.turn?.id === run.turn) run.end(p.turn ?? {});
        return;
    }
  }

  private reply(run: Run, item: string, text: string): void {
    let id = run.replies.get(item);
    if (!id) {
      if (!text.trim()) return; // a reply starts with its first words
      id = randomUUID();
      run.replies.set(item, id);
      this.push({ id, kind: 'claude', text: '', at: Date.now(), who: run.who });
      this.host.activity('Writing a reply');
    }
    this.host.delta(id, text);
  }

  private think(run: Run, item: string, text: string): void {
    if (!text) return;
    let id = run.thoughts.get(item);
    if (!id) {
      id = randomUUID();
      run.thoughts.set(item, id);
      this.push({ id, kind: 'thinking', text: '', total: 0, who: run.who, at: Date.now() });
      this.host.activity('Thinking');
    }
    this.host.delta(id, text);
  }

  private toolStart(run: Run, i: CodexItem): void {
    const line = toolLine(i);
    if (!line || !i.id || run.tools.has(i.id)) return;
    const id = randomUUID();
    run.tools.set(i.id, { id, paths: i.type === 'fileChange' ? (i.changes ?? []).map((c: { path?: string }) => c.path).filter(Boolean) : [] });
    this.host.state.stats.toolCalls++;
    this.push({ id, kind: 'tool', name: line.name, detail: line.detail });
    this.host.patch('stats');
    this.host.activity(`${line.name}: ${line.detail.slice(0, 80)}`);
  }

  private toolEnd(run: Run, i: CodexItem): void {
    if (!i.id) return;
    if (!run.tools.has(i.id)) this.toolStart(run, i); // a step seen only at its end
    const t = run.tools.get(i.id);
    if (!t) return;
    const { body, error } = toolEnd(i);
    this.host.update(t.id, { ...(error ? { error: true } : {}), ...(body ? { body } : {}) });
    if (i.type === 'fileChange' && i.status === 'completed') {
      const files = this.host.state.stats.filesChanged;
      for (const path of (i.changes ?? []).map((c: { path?: string }) => c.path).filter(Boolean)) if (!files.includes(path)) files.push(path);
      this.host.patch('stats');
    }
    this.host.activity('Thinking');
  }

  // Requests from Codex: OK cards for a command, a file change or more access. AUTO-EDIT says yes by itself to file
  // changes in this folder, BYPASS to all (Codex should not ask there). The guards have already run by then.
  private async request(method: string, p: Record<string, any>): Promise<unknown> {
    const run = this.run;
    const live = !!run && !run.stopped && !this.gone;
    const mode = run?.mode ?? '';
    if (method === 'item/commandExecution/requestApproval') {
      if (!live) return { decision: 'cancel' };
      if (mode === 'bypassPermissions') return { decision: 'accept' };
      const command = (Array.isArray(p.commandActions) && p.commandActions.map((a: { command?: string }) => a.command).filter(Boolean).join(' && ')) || String(p.command ?? 'a command');
      const ok = await this.host.ask('GPT', `GPT wants to run: ${short(command)}`, [command, p.reason ?? ''].filter(Boolean).join('\n\n'), run!.asks.signal);
      return { decision: ok ? 'accept' : 'decline' };
    }
    if (method === 'item/fileChange/requestApproval') {
      if (!live) return { decision: 'cancel' };
      const paths = run!.tools.get(String(p.itemId))?.paths ?? [];
      const cwd = this.host.state.info.cwd.replace(/\/$/, '');
      if (mode === 'bypassPermissions' || (mode === 'acceptEdits' && paths.length && paths.every((f) => f.startsWith(`${cwd}/`)))) return { decision: 'accept' };
      const ok = await this.host.ask('GPT', `GPT wants to change ${paths.length ? short(paths.join(', ')) : 'files'}`, [p.reason ?? '', ...paths].filter(Boolean).join('\n'), run!.asks.signal);
      return { decision: ok ? 'accept' : 'decline' };
    }
    if (method === 'item/permissions/requestApproval') {
      const ok = live && (mode === 'bypassPermissions' || (await this.host.ask('GPT', `GPT wants more access${p.reason ? `: ${short(String(p.reason))}` : ''}`, JSON.stringify(p.permissions ?? {}, null, 1), run!.asks.signal)));
      return { permissions: ok ? (p.permissions ?? {}) : {}, scope: 'turn' };
    }
    if (method === 'item/tool/requestUserInput') return { answers: {} };
    if (method === 'mcpServer/elicitation/request') return { action: 'decline', content: null, _meta: null };
    throw new Error(`${method} is not offered`);
  }
}
