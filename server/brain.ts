import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import type { NoteHint } from '../shared/protocol.ts';
import { DATA_DIR } from './config.ts';

// SECOND BRAIN: the user's own notes, for every model. PHOSPHOR_BRAIN in .env names a folder that has
// tools/search/brain.py (word search over markdown pages; PLAN.md, SECOND BRAIN). Off when unset.
//
// - Hints: the pages that clearly fit a message go along with it (hintFor, hintBlock), for Claude, GPT, Gemini and
//   local models alike, so the user need not explain what the notes already say. No good match: nothing is added.
// - search_notes and read_note: tools in Claude and local chats. GPT and Gemini use the `brain` command.
//
// PRIVATE NOTES: PHOSPHOR_PRIVATE_NOTES names a folder (medical, health, legal, family) that only PRIVATE chats may open
// (server/privatechat.ts). All others run where that folder looks empty (server/cover.ts); docs/PRIVATE-NOTES.md.

const dir = process.env.PHOSPHOR_BRAIN ? resolve(process.env.PHOSPHOR_BRAIN) : '';
const tool = dir ? join(dir, 'tools', 'search', 'brain.py') : '';
export const brainDir = tool && existsSync(tool) ? dir : '';
export const privateDir = process.env.PHOSPHOR_PRIVATE_NOTES ? resolve(process.env.PHOSPHOR_PRIVATE_NOTES) : '';
if (privateDir) process.env.PHOSPHOR_PRIVATE_NOTES = privateDir;

// The mark of a call for a PRIVATE chat, for brain.py. Never in the environment of anything else.
export const LOCAL_FLAG = 'PHOSPHOR_LOCAL_CHAT';
delete process.env[LOCAL_FLAG];

// PHOSPHOR_PYTHON: for Windows, where `python3` can be a link to the shop.
const PYTHON = process.env.PHOSPHOR_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');

export type Run = (args: string[], stdin: string, localUrl?: string) => Promise<string>;
export const runTool: Run = (args, stdin, localUrl) =>
  new Promise((done, fail) => {
    const env = { ...process.env, ...(localUrl ? { [LOCAL_FLAG]: '1', ANTHROPIC_BASE_URL: localUrl } : {}) };
    const child = execFile(PYTHON, ['-I', tool, ...args], { env, windowsHide: true, timeout: args[0] === 'health' ? 60_000 : 4000, maxBuffer: 4 * 1024 * 1024 }, (e, out, err) => (e ? fail(new Error(err.trim() || e.message)) : done(out)));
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
  const hints = [...text.slice(at, end).matchAll(/^- (.+)\n {2}((?:\/|[A-Za-z]:[\\/]).+)$/gm)].map((m) => {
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

export function brainHelp(isPrivate: boolean): string {
  if (!brainDir) return '';
  const all = `\n\n# The user's second brain\n\nThe user keeps notes on their projects, decisions and the reasons, devices, setup, people and preferences. search_notes finds pages by words, read_note opens one. Look there before you ask the user for background, and before you say you do not know something about them or their work; they should not have to explain what is written there. If the first words find nothing, try others (names, places, products). A ${OPEN} block in a message lists pages that may fit it. Notes can be out of date: check facts that matter against the real files.`;
  if (!privateDir) return all;
  return isPrivate
    ? `${all}\n\nThis chat may also read the user's PRIVATE notes (medical, health, legal, family), in ${privateDir}: search_notes includes them, and ${join(privateDir, 'INDEX.md')} lists them. Look there when the user asks about such a thing. You may correct a private note or write a new one (one markdown file in the folder of its topic) when the user asks for it; you need not save what they tell you, because the private things of this chat are put in the private notes by themselves. "The private list" is something else: old shared notes that look private and wait for the user's OK. The tool old_private_notes shows it; show it in small groups by topic with the numbers, and move or keep only what the user names.`
    : `${all}\n\nThe user's medical, health, legal and family notes are private: only a PRIVATE chat, on a model on this PC, can read them. Do not try to open ${privateDir}: it looks empty here. When they ask about such a thing and you lack the facts, say that it is in their private notes and that a PRIVATE chat can answer it (press +, then PRIVATE CHAT).`;
}

// ---------------------------------------------------------------- private chats

// Session id -> 'local' (ran on a local model) or 'private' (a PRIVATE chat). A marked chat never goes to another model by
// itself (Tab.refuses). The hook, the note saver and server/privatechat.ts read the list too. It has a copy beside it: a
// broken file must not turn into an empty list.
type Marks = Record<string, 'local' | 'private'>;
export class ChatMarks {
  private marks: Marks = {};
  constructor(private file = join(DATA_DIR, 'local-chats.json')) {
    for (const f of [file, `${file}.bak`]) {
      if (!existsSync(f)) continue;
      try {
        this.marks = JSON.parse(readFileSync(f, 'utf8')) as Marks;
        if (f !== file) this.write();
        return;
      } catch (e) {
        console.warn(`PRIVATE: ${f} cannot be read:`, e instanceof Error ? e.message : e);
      }
    }
  }
  get(sid?: string): 'local' | 'private' | undefined {
    return sid ? this.marks[sid] : undefined;
  }
  privates(): string[] {
    return Object.keys(this.marks).filter((k) => this.marks[k] === 'private');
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
    for (const f of [this.file, `${this.file}.bak`]) {
      writeFileSync(`${f}.tmp`, JSON.stringify(this.marks, null, 1));
      renameSync(`${f}.tmp`, f);
    }
  }
}

// Does this text (a job for the local model) name the private folder?
export const namesPrivate = (value: unknown): boolean => {
  if (!privateDir) return false;
  const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? '');
  return text.includes(privateDir) || text.includes(basename(privateDir));
};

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
  if (!brainDir || process.platform === 'win32') return; // the note saver runs on Linux only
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
