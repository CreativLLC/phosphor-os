// A whole copy of the app for tests: its own folder, home, notes and data, and a made-up local model that does what the
// message says. Nothing of the live app is touched, no model runs, nothing is sent out.
//   "DO Bash {"command":"ls"}"  the model uses that tool; its next answer is GOT<<what came back>>
//   "SLEEP 3"                   it answers after 3 seconds
//   anything else               it answers "ok"
import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import WebSocket from 'ws';
import type { ClientEvent, Item, ServerEvent, TabState } from '../../shared/protocol.ts';

const REPO = resolve(import.meta.dirname, '..', '..');
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until<T>(what: string, look: () => T | undefined | false | null, ms = 30_000): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end; await wait(50)) {
    const got = look();
    if (got) return got;
  }
  throw new Error(`waited too long: ${what}`);
}

// ---------------------------------------------------------------- the made-up model

export type Asked = { model: string; system: string; tools: string[]; messages: number; last: string };
export type Fake = { url: string; port: number; asked: Asked[]; close: () => void };

export async function fakeModel(): Promise<Fake> {
  const asked: Asked[] = [];
  const text = (c: unknown): string => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((b) => (b.type === 'text' ? b.text : b.type === 'tool_result' ? '' : `[${b.type}]`)).join('\n') : '');
  const server: Server = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', async () => {
      const path = (req.url ?? '').split('?')[0];
      const json = (o: unknown, code = 200) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(o));
      if (path.endsWith('/count_tokens')) return json({ input_tokens: 10 });
      if (path !== '/v1/messages') return json({ error: 'not here' }, 404);
      const j = JSON.parse(raw);
      // All that came since its last answer: Claude Code sends its reminders as messages of their own.
      const since = j.messages.slice(j.messages.findLastIndex((m: { role: string }) => m.role === 'assistant') + 1).flatMap((m: { content: unknown }) => (Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }]));
      const results = since.filter((b: { type: string }) => b.type === 'tool_result');
      const said = text(since);
      const tools: string[] = (j.tools ?? []).map((t: { name: string }) => t.name);
      if (tools.length && !said.includes('ONLY the suggestion')) asked.push({ model: j.model, system: text(j.system), tools, messages: j.messages.length, last: said });
      const act = /DO (\S+) (\{.*\})/.exec(said);
      const nap = /SLEEP (\d+)/.exec(said);
      if (nap && !results.length) await wait(Number(nap[1]) * 1000);
      const content = results.length
        ? [{ type: 'text', text: `GOT<<${results.map((r: { content: unknown }) => text(r.content)).join('\n')}>>` }]
        : act && tools.includes(act[1])
          ? [{ type: 'tool_use', id: `toolu_${Date.now()}`, name: act[1], input: JSON.parse(act[2]) }]
          : [{ type: 'text', text: act && tools.length ? `NO TOOL ${act[1]}` : 'ok' }];
      const msg = { id: `msg_${Date.now()}`, type: 'message', role: 'assistant', model: j.model, content, stop_reason: content[0].type === 'tool_use' ? 'tool_use' : 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } };
      if (!j.stream) return json(msg);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (type: string, o: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...o })}\n\n`);
      send('message_start', { message: { ...msg, content: [], stop_reason: null } });
      const b = content[0] as { type: string; text?: string; input?: object };
      send('content_block_start', { index: 0, content_block: b.type === 'text' ? { type: 'text', text: '' } : { ...b, input: {} } });
      send('content_block_delta', { index: 0, delta: b.type === 'text' ? { type: 'text_delta', text: b.text } : { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
      send('content_block_stop', { index: 0 });
      send('message_delta', { delta: { stop_reason: msg.stop_reason, stop_sequence: null }, usage: { output_tokens: 5 } });
      send('message_stop', {});
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, port, asked, close: () => (server.closeAllConnections(), server.close()) };
}

// ---------------------------------------------------------------- the app

export class TestApp {
  root = mkdtempSync('/tmp/phosphor-test-');
  dir = join(this.root, 'app');
  data = join(this.dir, 'data');
  home = join(this.root, 'home');
  work = join(this.root, 'work');
  notes = join(this.root, 'notes');
  secret = join(this.root, 'vault-notes');
  tabs = new Map<string, TabState>();
  toasts: string[] = [];
  events: ServerEvent[] = [];
  log = '';
  cookie = '';
  extra: Record<string, string> = {}; // more for its environment
  private child?: ChildProcess;
  private ws?: WebSocket;

  constructor(private fake: Fake, readonly port = 20_000 + Math.floor(Math.random() * 20_000) * 2) {
    for (const d of [this.dir, join(this.home, '.claude'), this.work, join(this.notes, 'tools', 'search'), join(this.notes, 'chats'), join(this.notes, '.git'), join(this.secret, 'medical'), join(this.secret, 'chats')]) mkdirSync(d, { recursive: true });
    for (const d of ['server', 'shared', 'scripts', 'shell', 'package.json']) cpSync(join(REPO, d), join(this.dir, d), { recursive: true, filter: (f) => !/\/(node_modules|dist|out|release)(\/|$)/.test(f) });
    cpSync(join(REPO, 'web', 'dist'), join(this.dir, 'web', 'dist'), { recursive: true });
    symlinkSync(join(REPO, 'node_modules'), join(this.dir, 'node_modules'));
    // The notes tool says how it was called.
    writeFileSync(join(this.notes, 'tools', 'search', 'brain.py'), 'import sys, os, json\nprint("[]" if sys.argv[1] in ("hint", "health") else json.dumps({"args": sys.argv[1:], "flag": os.environ.get("PHOSPHOR_LOCAL_CHAT")}))\n');
    writeFileSync(join(this.notes, 'page.md'), 'SHARED-PAGE');
    writeFileSync(join(this.notes, 'chats', 'old.jsonl'), 'OLD-CHAT');
    writeFileSync(join(this.notes, '.git', 'x'), 'OLD-VERSION');
    writeFileSync(join(this.secret, 'medical', 'knee.md'), 'PLUM-7731');
    writeFileSync(join(this.secret, 'chats', 'old.jsonl'), 'PLUM-OLD');
    writeFileSync(join(this.home, 'key.txt'), 'HOME-KEY');
  }

  async start(models = 'fake=Fake One,other=Fake Two'): Promise<this> {
    this.tabs.clear();
    const env = {
      PATH: process.env.PATH, LANG: 'C.UTF-8', HOME: this.home,
      PHOSPHOR_PORT: String(this.port), PHOSPHOR_PASSWORD: 'test-password', PHOSPHOR_CWD: this.work,
      PHOSPHOR_BRAIN: this.notes, PHOSPHOR_PRIVATE_NOTES: this.secret, PHOSPHOR_AGY: '/nonexistent/agy',
      ...(models ? { PHOSPHOR_LOCAL_URL: this.fake.url, PHOSPHOR_LOCAL_MODELS: models } : {}),
      ...this.extra,
    };
    const c = (this.child = spawn(process.execPath, [join(REPO, 'node_modules', 'tsx', 'dist', 'cli.mjs'), join(this.dir, 'server', 'index.ts')], { cwd: this.dir, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true }));
    for (const s of [c.stdout!, c.stderr!]) s.on('data', (d) => (this.log += d));
    const at = `http://localhost:${this.port}`;
    await until('the app to start', () => /Open:/.test(this.log.slice(-3000)) || (c.exitCode !== null && Promise.reject(new Error(this.log.slice(-2000)))), 60_000);
    const r = await fetch(`${at}/login`, { method: 'POST', body: new URLSearchParams({ password: 'test-password' }), redirect: 'manual' });
    this.cookie = r.headers.get('set-cookie')!.split(';')[0];
    const ws = (this.ws = new WebSocket(`ws://localhost:${this.port}/ws`, { headers: { cookie: this.cookie, origin: at } }));
    ws.on('message', (d) => this.take(JSON.parse(String(d)) as ServerEvent));
    await until('the chats', () => this.events.some((e) => e.t === 'hello'));
    return this;
  }

  async stop(): Promise<void> {
    this.ws?.close();
    const c = this.child;
    if (c && c.exitCode === null) {
      const gone = new Promise((r) => c.once('exit', r));
      process.kill(-c.pid!, 'SIGTERM'); // like the service: the whole group
      await gone;
    }
    this.events = [];
    this.log = '';
  }

  // Stop, and take the folders away.
  async end(): Promise<void> {
    await this.stop();
    rmSync(this.root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); // a tool may still write its last file
  }

  private take(ev: ServerEvent): void {
    this.events.push(ev);
    if (ev.t === 'hello') for (const t of ev.tabs) this.tabs.set(t.meta.id, t);
    if (ev.t === 'tab') this.tabs.set(ev.tab.meta.id, ev.tab);
    if (ev.t === 'tab_closed') this.tabs.delete(ev.tab);
    if (ev.t === 'toast') this.toasts.push(ev.text);
    const tab = 'tab' in ev && typeof ev.tab === 'string' ? this.tabs.get(ev.tab) : undefined;
    if (!tab) return;
    if (ev.t === 'patch') (tab as Record<string, unknown>)[ev.key] = ev.value;
    if (ev.t === 'item') tab.items.push(ev.item);
    if (ev.t === 'update') tab.items = tab.items.map((i) => (i.id === ev.item.id ? ev.item : i));
    if (ev.t === 'delta') for (const i of tab.items) if (i.id === ev.id && 'text' in i) i.text += ev.text;
  }

  send(ev: ClientEvent): void {
    this.ws!.send(JSON.stringify(ev));
  }
  api(path: string, init: RequestInit = {}): Promise<Response> {
    return fetch(`http://localhost:${this.port}${path}`, { ...init, headers: { cookie: this.cookie, origin: `http://localhost:${this.port}`, ...(init.headers ?? {}) } });
  }
  tab(id: string): TabState {
    return this.tabs.get(id)!;
  }

  // Open a chat; gives its id.
  async open(ev: Extract<ClientEvent, { req?: string }>): Promise<string> {
    const req = Math.random().toString(36).slice(2);
    this.send({ ...ev, req } as ClientEvent);
    const got = await until(`${ev.t} to open`, () => this.events.find((e) => e.t === 'tab' && e.req === req) as Extract<ServerEvent, { t: 'tab' }> | undefined);
    return got.tab.meta.id;
  }

  // A normal chat on the made-up model, no questions asked.
  async local(): Promise<string> {
    const id = await this.open({ t: 'new_tab', cwd: this.work });
    this.send({ t: 'model', tab: id, model: 'local:fake' });
    this.send({ t: 'mode', tab: id, mode: 'bypassPermissions' });
    await until('the model', () => this.tab(id).info.model.startsWith('local') && !this.tab(id).info.auto);
    return id;
  }

  // Send, wait for the end, give what the model said last (or the app's note).
  async say(id: string, text: string, attachments?: string[]): Promise<string> {
    const n = this.tab(id).items.length;
    this.send({ t: 'send', tab: id, text, ...(attachments ? { attachments } : {}), hints: false });
    const fresh = () => this.tab(id).items.slice(n);
    await until(`an answer to: ${text.slice(0, 60)}`, () => !this.tab(id).meta.busy && fresh().some((i) => i.kind === 'claude' || (i.kind === 'note' && /Not sent|error|ended/i.test(i.text))), 60_000);
    const last = fresh().filter((i): i is Extract<Item, { kind: 'claude' | 'note' }> => i.kind === 'claude' || i.kind === 'note').at(-1)!;
    return last.text;
  }
  run(id: string, command: string): Promise<string> {
    return this.say(id, `DO Bash ${JSON.stringify({ command, description: 'test' })}`);
  }
  lastNote(id: string): string {
    return this.tab(id).items.findLast((i) => i.kind === 'note' && 'text' in i)?.['text' as never] ?? '';
  }
}
