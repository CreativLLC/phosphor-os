import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import type { NoteHint } from '../shared/protocol.ts';
import { DATA_DIR } from './config.ts';

// SECOND BRAIN: the user's own notes, for every model. PHOSPHOR_BRAIN in .env names a folder that has
// tools/search/brain.py (word search over markdown pages; PLAN.md, SECOND BRAIN). Off when unset.
//
// - Hints: the pages that clearly fit a message go along with it (hintFor, hintBlock), for Claude, GPT, Gemini and
//   local models alike, so the user need not explain what the notes already say. No good match: nothing is added.
// - search_notes and read_note: tools in Claude and local chats. GPT and Gemini use the `brain` command.
//
// PRIVATE NOTES: PHOSPHOR_PRIVATE_NOTES names a folder (medical, health, legal, family) that only chats on a local
// model may read. Here: which chats are private, and what such a chat may still do (privateDeny). Claude, GPT and Gemini
// are kept out by a PreToolUse hook (docs/PRIVATE-NOTES.md). All programs run as one user: a seat belt, not a wall.

const dir = process.env.PHOSPHOR_BRAIN ? resolve(process.env.PHOSPHOR_BRAIN) : '';
const tool = dir ? join(dir, 'tools', 'search', 'brain.py') : '';
export const brainDir = tool && existsSync(tool) ? dir : '';
export const privateDir = process.env.PHOSPHOR_PRIVATE_NOTES ? resolve(process.env.PHOSPHOR_PRIVATE_NOTES) : '';
if (privateDir) process.env.PHOSPHOR_PRIVATE_NOTES = privateDir;

// The mark of a chat on a local model, for the hook and for brain.py. Never in the environment of anything else.
export const LOCAL_FLAG = 'PHOSPHOR_LOCAL_CHAT';
delete process.env[LOCAL_FLAG];

export type Run = (args: string[], stdin: string, localUrl?: string) => Promise<string>;
export const runTool: Run = (args, stdin, localUrl) =>
  new Promise((done, fail) => {
    const env = { ...process.env, ...(localUrl ? { [LOCAL_FLAG]: '1', ANTHROPIC_BASE_URL: localUrl } : {}) };
    const child = execFile('python3', ['-I', tool, ...args], { env, timeout: args[0] === 'health' ? 60_000 : 4000, maxBuffer: 4 * 1024 * 1024 }, (e, out, err) => (e ? fail(new Error(err.trim() || e.message)) : done(out)));
    child.stdin?.on('error', () => {});
    child.stdin?.end(stdin);
  });

// ---------------------------------------------------------------- hints

const OPEN = '<second-brain>';
const CLOSE = '</second-brain>';

// The pages that fit a message, best first, without the ones this chat was already told about. Never an error: a
// hint is an extra, the message goes out without it.
export async function hintFor(message: string, seen: string[] = [], run: Run = runTool): Promise<NoteHint[]> {
  if (!brainDir || !message.trim() || message.trim().startsWith('/')) return [];
  try {
    const rows = JSON.parse(await run(['hint', '--json', '--skip', seen.join('\n')], message)) as { title?: unknown; descr?: unknown; path?: unknown }[];
    return rows.filter((r) => typeof r.path === 'string' && typeof r.title === 'string').slice(0, 3).map((r) => ({ title: String(r.title), path: String(r.path), ...(r.descr ? { about: String(r.descr).slice(0, 220) } : {}) }));
  } catch (e) {
    console.warn('SECOND BRAIN: no hint:', e instanceof Error ? e.message.split('\n')[0] : e);
    return [];
  }
}

const oneLine = (s: string) => s.replace(/[\r\n<>]+/g, ' ').trim();
export function hintBlock(hints: NoteHint[]): string {
  if (!hints.length) return '';
  const list = hints.map((h) => `- ${oneLine(h.title)}${h.about ? `: ${oneLine(h.about)}` : ''}\n  ${oneLine(h.path)}`).join('\n');
  return `${OPEN}\nAdded by the app, not typed by the user: pages of the user's own notes that may fit this message. Read one when it helps; a page can be out of date.\n${list}\n${CLOSE}`;
}

// A saved message's text -> what the user typed, and the hints that went with it.
export function splitHints(text: string): { text: string; hints: NoteHint[] } {
  const at = text.lastIndexOf(`\n${OPEN}\n`);
  const end = text.indexOf(CLOSE, at);
  if (at < 0 || end < 0) return { text, hints: [] };
  const hints = [...text.slice(at, end).matchAll(/^- (.+)\n {2}(\/.+)$/gm)].map((m) => {
    const cut = m[1].indexOf(': ');
    return { title: cut > 0 ? m[1].slice(0, cut) : m[1], path: m[2] };
  });
  return { text: (text.slice(0, at) + text.slice(end + CLOSE.length)).trim(), hints };
}

// ---------------------------------------------------------------- the tools

export const NOTE_TOOLS = ['search_notes', 'read_note'].map((n) => `mcp__phosphor__${n}`);

export async function searchNotes(query: string, localUrl?: string, run: Run = runTool): Promise<string> {
  return (await run(['search', '-n', '8', '--', query.slice(0, 500)], '', localUrl)).slice(0, 12_000);
}

export async function readNote(page: string, from = 1, localUrl?: string, run: Run = runTool): Promise<string> {
  return (await run(['read', '--from', String(from), '--', page.slice(0, 500)], '', localUrl)).slice(0, 60_000);
}

export function brainHelp(local: boolean): string {
  if (!brainDir) return '';
  const all = `\n\n# The user's second brain\n\nThe user keeps notes on their projects, decisions and the reasons, devices, setup, people and preferences. search_notes finds pages by words, read_note opens one. Look there before you ask the user for background, and before you say you do not know something about them or their work; they should not have to explain what is written there. If the first words find nothing, try others (names, places, products). Under the pages it lists old chats (chat:...): what was said then, for what no page holds; read_note opens those too. A ${OPEN} block in a message lists pages that may fit it. Notes can be out of date: check facts that matter against the real files.`;
  if (!privateDir) return all;
  return local
    ? `${all}\n\nYou run on a local model, so you may also read the user's PRIVATE notes (medical, health, legal, family): search_notes includes them, and ${join(privateDir, 'INDEX.md')} lists them. Look there when the user asks about such a thing. "The private list" is something else: old shared notes that look private and wait for the user's OK. \`brain private list\` in Bash prints it (read all of it, also when the output is cut); show it in small groups by topic with the numbers. Only when the user says so: \`brain private keep 3 4\` leaves those shared, then \`brain private move all\` (or numbers) moves the rest. After you open one, web and outside tools stop in this chat. Old chats with private words are apart: \`brain chats "words" --private\` in Bash finds them, with the same effect. Do not copy private content into other files, memory or the shared notes. You need not save what the user tells you: private things from this chat are put in the private notes by themselves.`
    : `${all}\n\nThe user's medical, health, legal and family notes are private: only a chat on their local model can read them. Do not try to open ${privateDir}. When they ask about such a thing and you lack the facts, say that it is in their private notes and that a chat on the local model can answer it.`;
}

// ---------------------------------------------------------------- private chats

// Session id -> 'local' (ran on a local model) or 'private' (also opened a private note). HISTORY opens both on the
// local model again, never on AUTO; the hook keeps cloud models away from the saved text of the private ones.
export class ChatMarks {
  private marks: Record<string, 'local' | 'private'> = {};
  constructor(private file = join(DATA_DIR, 'local-chats.json')) {
    try {
      this.marks = JSON.parse(readFileSync(file, 'utf8')) as typeof this.marks;
    } catch {
      /* first run */
    }
  }
  get(sid?: string): 'local' | 'private' | undefined {
    return sid ? this.marks[sid] : undefined;
  }
  set(sid: string | undefined, mark: 'local' | 'private'): void {
    if (!sid || this.marks[sid] === mark || this.marks[sid] === 'private') return;
    this.marks[sid] = mark;
    this.write();
  }
  // The user moved a chat from the local model to another one by hand. A private chat cannot be moved.
  moved(sid: string | undefined): void {
    if (!sid || this.marks[sid] !== 'local') return;
    delete this.marks[sid];
    this.write();
  }
  private write(): void {
    mkdirSync(join(this.file, '..'), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.marks, null, 1));
    renameSync(`${this.file}.tmp`, this.file);
  }
}

// Does this text (a tool's input or its answer) name the private folder?
export const namesPrivate = (value: unknown): boolean => {
  if (!privateDir) return false;
  const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? '');
  return text.includes(privateDir) || text.includes(privateDir.slice(privateDir.lastIndexOf(sep) + 1));
};

// What a private chat may not do any more: anything that leaves this PC, and writes to places cloud models read.
const NETWORK = /(^|[\s;|&(`'"=/])(curl|wget|nc|ncat|netcat|socat|ssh|scp|sftp|rsync|rclone|ftp|telnet|gh|glab|railway|vercel|wrangler|npx|claude|codex|agy|gemini|mail|sendmail|xdg-open|chromium|google-chrome|firefox)(\s|$)|\bgit\s+(\S+\s+)*(push|fetch|pull|clone)\b|\b(https?|ftp|wss?):\/\/(?!127\.0\.0\.1|localhost)|\/dev\/(tcp|udp)\/|\b(requests|urllib|httpx|aiohttp|socket)\b/i;
const OWN = new Set(['update_mission', 'show_canvas', 'search_notes', 'read_note'].map((n) => `mcp__phosphor__${n}`));
const WRITES = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const real = (p: string): string => {
  for (let at = p, rest = ''; ; ) {
    try {
      return realpathSync(at) + rest;
    } catch {
      const up = resolve(at, '..');
      if (up === at) return p;
      rest = at.slice(up === sep ? 0 : up.length) + rest;
      at = up;
    }
  }
};

export function privateDeny(name: string, input: Record<string, unknown>, cwd: string): string {
  const why = 'This chat has opened a private note, so ';
  if (name === 'WebFetch' || name === 'WebSearch') return `${why}web tools are off in it. Answer from what is on this PC; for the web, the user can open a new chat.`;
  if (name.startsWith('mcp__') && !OWN.has(name)) return `${why}outside tools and project reports are off in it.`;
  if (name === 'Bash' && NETWORK.test(String(input.command ?? ''))) return `${why}commands that use the network are off in it.`;
  if (WRITES.has(name)) {
    const p = real(resolve(cwd, String(input.file_path ?? input.notebook_path ?? '')));
    const shared = [brainDir, join(homedir(), '.claude'), join(DATA_DIR, 'projects')].filter(Boolean).map(real);
    if (shared.some((s) => p === s || p.startsWith(s + sep))) return `${why}it may not write to shared notes, memory or project files: cloud models read those. Private things from this chat are saved to the private notes by themselves.`;
  }
  return '';
}

// ---------------------------------------------------------------- health

// Once an hour: is the note saver running, does search still find the right pages (`brain.py health`)? A new problem
// goes to the phone and the desktop once; one that stays comes back after three days.
type Problem = { id: string; title: string; text: string };
const AGAIN_MS = 3 * 24 * 3600_000;
export function newProblems(found: Problem[], told: Record<string, number>, now = Date.now()): { tell: Problem[]; told: Record<string, number> } {
  const tell = found.filter((p) => !told[p.id] || now - told[p.id] > AGAIN_MS);
  return { tell, told: Object.fromEntries(found.map((p) => [p.id, tell.includes(p) ? now : told[p.id]])) };
}

export function startBrainHealth(alert: (title: string, body: string) => void, file = join(DATA_DIR, 'brain-health.json'), run: Run = runTool): void {
  if (!brainDir) return;
  const look = async () => {
    try {
      const found = JSON.parse(await run(['health', '--json'], '')) as Problem[];
      let told: Record<string, number> = {};
      try {
        told = JSON.parse(readFileSync(file, 'utf8')) as Record<string, number>;
      } catch {
        /* nothing told yet */
      }
      const next = newProblems(found, told);
      for (const p of next.tell) alert(p.title, p.text);
      writeFileSync(file, JSON.stringify(next.told));
    } catch (e) {
      console.warn('SECOND BRAIN: no health check:', e instanceof Error ? e.message.split('\n')[0] : e);
    }
  };
  setTimeout(() => void look(), 60_000).unref();
  setInterval(() => void look(), 3600_000).unref();
}
