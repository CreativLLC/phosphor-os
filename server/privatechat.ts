import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { brainDir, privateDir, runTool } from './brain.ts';
import { localModel } from './config.ts';
import { coverReady, passSignals, PRIVATE_DATA } from './cover.ts';
import { boxArgs, boxEnv, BWRAP } from './jobbox.ts';
import { openNet, type JobNet } from './jobnet.ts';
import { LOCAL_RELAY_PORT } from './localrelay.ts';
import { projectsDir, transcriptPaths } from './transcripts.ts';
import { UPLOADS_DIR, type StoredUpload } from './uploads.ts';

// PRIVATE CHATS (docs/PRIVATE-NOTES.md): the only chats that may open the private notes. The owner makes one with a
// button, and it stays private for good. It runs on a local model, in the closed box of the scheduled jobs
// (server/jobbox.ts) without a network: its only door is the one to the local model. So nothing it reads can leave.
//
// All of one chat is in one folder, data/private/chats/<key>/, which no other chat sees (server/cover.ts):
//   desk/     its working folder       claude/   its transcript (Claude Code's own files)
//   uploads/  what the owner attached  history/  Claude Code's copies of changed files, for UNDO
//   tab.json  its title and settings (data/tabs.json has only the key)
// In ~/.claude/projects there are links to the transcript, so that the SDK finds it (HISTORY, FORK, titles).

export type Place = { key: string; dir: string; desk: string; claude: string; uploads: string; history: string };
const CHATS = join(PRIVATE_DATA, 'chats');
const KEY = /^[0-9a-f]{12}$/;
const SID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function placeOf(key: string): Place {
  if (!KEY.test(key)) throw new Error('not a private chat');
  const dir = join(CHATS, key);
  return { key, dir, desk: join(dir, 'desk'), claude: join(dir, 'claude'), uploads: join(dir, 'uploads'), history: join(dir, 'history') };
}

const make = (p: Place): Place => {
  for (const d of [p.desk, p.claude, p.uploads, p.history]) mkdirSync(d, { recursive: true, mode: 0o700 });
  return p;
};
export const newPlace = (): Place => make(placeOf(randomBytes(6).toString('hex')));

const list = (dir: string): string[] => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};
export const places = (): Place[] => list(CHATS).filter((k) => KEY.test(k)).map(placeOf);

// A move of a saved chat into its place that has begun and not ended.
const moving = (p: Place, sid: string): string => join(p.dir, `${sid}.moving`);

export const halfMoved = (p: Place, sid: string): boolean => existsSync(moving(p, sid));

// Which private chat a session belongs to, from the files alone.
export const placeOfSession = (sid: string | undefined): Place | undefined => (sid && SID.test(sid) ? places().find((p) => existsSync(join(p.claude, `${sid}.jsonl`)) || existsSync(moving(p, sid))) : undefined);

// Why this PC cannot run a PRIVATE chat, or ''.
export function privateRefused(): string {
  if (!localModel) return 'No local model is set up, and a PRIVATE chat runs on a local model only.';
  if (!coverReady()) return 'Bubblewrap (bwrap) does not work on this PC. A PRIVATE chat needs it for its closed box.';
  return '';
}

// "PRIVATE Dec 28, 17:05": never the first words, because names stand in lists and alerts.
export const privateTitle = (at = new Date()): string => `PRIVATE ${at.toLocaleString('en-US', { month: 'short', day: 'numeric' })}, ${at.toTimeString().slice(0, 5)}`;

// ---------------------------------------------------------------- its files

const slugDir = (p: Place): string => join(projectsDir(), realpathSync(p.desk).replace(/[^a-zA-Z0-9]/g, '-'));
export const isLink = (path: string): boolean => {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
};

// Links in ~/.claude/projects to the transcript. sid: a new session whose file Claude Code is about to write.
export function linkTranscripts(p: Place, sid?: string): void {
  const at = slugDir(p);
  mkdirSync(at, { recursive: true });
  for (const f of new Set([...list(p.claude).filter((x) => x.endsWith('.jsonl') || SID.test(x)), ...(sid ? [`${sid}.jsonl`] : [])])) {
    if (!isLink(join(at, f)) && !existsSync(join(at, f))) symlinkSync(join(p.claude, f), join(at, f));
  }
}

function move(from: string, to: string): void {
  if (!existsSync(from) || isLink(from)) return;
  mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
  if (existsSync(to) && statSync(from).isDirectory()) {
    for (const f of list(from)) move(join(from, f), join(to, f)); // an earlier move stopped half-way
    rmSync(from, { recursive: true });
    return;
  }
  try {
    renameSync(from, to);
  } catch {
    cpSync(from, to, { recursive: true, preserveTimestamps: true }); // another drive
    rmSync(from, { recursive: true });
  }
}

// A saved chat in pieces: one with many pictures can be larger than a string may be. The pieces overlap a little.
function* pieces(path: string, size = 16 << 20, overlap = 400): Generator<string> {
  const fd = openSync(path, 'r');
  try {
    const buf = Buffer.alloc(size);
    for (let at = 0; ; at += size - overlap) {
      const n = readSync(fd, buf, 0, size, at);
      if (n > 0) yield buf.toString('latin1', 0, n);
      if (n < size) return;
    }
  } finally {
    closeSync(fd);
  }
}

const UPLOAD = /[\\/]uploads[\\/]([0-9a-f-]{36})[\\/]/g;

// Did only models on this PC answer in this chat?
export function onlyLocal(sid: string): boolean {
  const at = transcriptPaths().get(sid);
  if (!at || !existsSync(at)) return true;
  for (const t of pieces(at)) if (/"model":\s*"claude/.test(t)) return false;
  return true;
}

// Take a saved chat into the private place: attachments, file copies, helpers' files, and the transcript last. It can
// stop anywhere and run again (tidyPrivate): a mark says where it goes. Claude Code must not be running on this chat.
export function moveIn(p: Place, sid: string): void {
  make(p);
  writeFileSync(moving(p, sid), '');
  const now = join(p.claude, `${sid}.jsonl`);
  const old = transcriptPaths().get(sid);
  const from = old && !isLink(old) ? old : undefined;
  const files = new Set<string>();
  if (existsSync(from ?? now)) for (const t of pieces(from ?? now)) for (const m of t.matchAll(UPLOAD)) files.add(m[1]);
  for (const id of files) move(join(UPLOADS_DIR, id), join(p.uploads, id));
  move(join(homedir(), '.claude', 'file-history', sid), join(p.history, sid));
  if (from) {
    move(from.slice(0, -'.jsonl'.length), join(p.claude, sid));
    move(from, now);
  }
  linkTranscripts(p);
  rmSync(moving(p, sid), { force: true });
}

// At boot: a stop in the middle of a move or a FORK leaves a transcript outside. sids: the chats marked private. mark: a
// copy that was not marked yet.
export function tidyPrivate(sids: string[], mark: (sid: string) => void): void {
  const each = (what: () => void) => {
    try {
      what();
    } catch (e) {
      console.warn('PRIVATE: could not move a chat:', e instanceof Error ? e.message : e);
    }
  };
  for (const p of places()) each(() => list(make(p).dir).forEach((f) => f.endsWith('.moving') && moveIn(p, f.slice(0, -7))));
  // Where a real file lies in a private chat's folder of links: that chat's own if it has no text yet. Else it is a copy
  // made by FORK, and a chat of its own.
  const home = (path: string) => places().find((p) => dirname(path) === slugDir(p) && !list(p.claude).some((x) => x.endsWith('.jsonl')));
  const at = transcriptPaths();
  const strays = places().flatMap((p) => list(slugDir(p)).filter((x) => x.endsWith('.jsonl') && SID.test(x.slice(0, -6)) && !isLink(join(slugDir(p), x))).map((x) => x.slice(0, -6)));
  for (const sid of strays) if (!sids.includes(sid)) mark(sid);
  for (const sid of new Set([...sids, ...strays])) each(() => at.has(sid) && !isLink(at.get(sid)!) && moveIn(placeOfSession(sid) ?? home(at.get(sid)!) ?? newPlace(), sid));
  for (const p of places()) each(() => linkTranscripts(p));
}

// FORK: the copy's transcript gets a place of its own at once, then copies of the desk and the attachments.
export function copyPlace(from: Place, child: string): Place {
  const p = newPlace();
  moveIn(p, child);
  for (const k of ['desk', 'uploads'] as const) if (existsSync(from[k])) cpSync(from[k], p[k], { recursive: true, preserveTimestamps: true });
  return p;
}

// A file attached to a private chat goes into its place. For the chat its path stays data/uploads/<id>/<name>: the box
// shows it there.
export function takeUpload(p: Place, f: StoredUpload): StoredUpload {
  move(join(UPLOADS_DIR, f.id), join(p.uploads, f.id));
  return { ...f, path: join(p.uploads, f.id, f.name) };
}

export function saveTab(p: Place, init: unknown): void {
  mkdirSync(p.dir, { recursive: true, mode: 0o700 });
  writeFileSync(join(p.dir, 'tab.json.tmp'), JSON.stringify(init, null, 1), { mode: 0o600 });
  renameSync(join(p.dir, 'tab.json.tmp'), join(p.dir, 'tab.json'));
}
export function loadTab<T extends object>(p: Place): Partial<T> {
  try {
    return JSON.parse(readFileSync(join(p.dir, 'tab.json'), 'utf8')) as Partial<T>;
  } catch {
    return {};
  }
}

// HISTORY: the saved private chats, the newest file of each.
export function savedPrivateChats(): { sessionId: string; title: string; cwd: string; updatedAt: number; path: string }[] {
  return places().flatMap((p) => {
    const files = list(p.claude).filter((f) => f.endsWith('.jsonl')).map((f) => ({ f, at: statSync(join(p.claude, f)).mtimeMs })).sort((a, b) => b.at - a.at);
    if (!files.length) return [];
    const title = loadTab<{ title: string }>(p).title || privateTitle(new Date(files[0].at));
    return [{ sessionId: basename(files[0].f, '.jsonl'), title, cwd: p.desk, updatedAt: files[0].at, path: join(p.claude, files[0].f) }];
  });
}

// ---------------------------------------------------------------- its box

// The one door, to the local relay: opened when the server starts, the same for all private chats. Its folder names the
// server that made it, so the next one can take away those of servers that are gone.
let net: JobNet | undefined;
export async function openDoor(port = LOCAL_RELAY_PORT): Promise<void> {
  if (net || privateRefused()) return;
  for (const f of list(tmpdir())) {
    const pid = Number(/^phosphor-door-(\d+)-/.exec(f)?.[1]);
    if (pid && pid !== process.pid && !existsSync(`/proc/${pid}`)) rmSync(join(tmpdir(), f), { recursive: true, force: true });
  }
  net = await openNet(port, false, `phosphor-door-${process.pid}-`);
}
export const doorOpen = (): boolean => !!net;
export function closeDoor(): void {
  net?.close();
  net = undefined;
}

// What a private chat may see besides its own folder.
export const privateFolders = (): string[] => [UPLOADS_DIR, privateDir, brainDir].filter((d) => d && existsSync(d));

export function privateBox(p: Place, program: string, doors: JobNet['doors']): string[] {
  const more = ['--bind', p.history, join(homedir(), '.claude', 'file-history'), '--ro-bind', p.uploads, UPLOADS_DIR];
  if (brainDir) {
    more.push('--ro-bind', realpathSync(brainDir), brainDir);
    for (const d of ['chats', '.git']) if (existsSync(join(brainDir, d))) more.push('--tmpfs', join(brainDir, d)); // old chats, old versions
  }
  // After the shared notes: the private folder may lie in there.
  if (privateDir && existsSync(privateDir)) {
    more.push('--bind', realpathSync(privateDir), privateDir);
    if (existsSync(join(privateDir, 'chats'))) more.push('--tmpfs', join(privateDir, 'chats')); // the words of other private chats
  }
  return boxArgs({ dir: p.desk, program, chats: p.claude, chatsAt: slugDir(p), rules: join(homedir(), '.claude', 'CLAUDE.md'), folders: { read: [], write: [] }, doors, more });
}

// Claude Code's environment in the box. env: the address and name of the local model. No memory folder: a fact kept there
// would be lost to other PRIVATE chats; what matters goes in the private notes.
export const privateEnv = (env: Record<string, string>): Record<string, string> => boxEnv({ ...env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' }, homedir(), false);

// For the Agent SDK's spawnClaudeCodeProcess. seen: gets the process (to wait for its end).
export function privateSpawn(p: Place, seen?: (c: ChildProcess) => void): NonNullable<Options['spawnClaudeCodeProcess']> {
  return (s) => {
    if (!net) throw new Error('The door to the local model is not open yet.');
    linkTranscripts(make(p));
    const program = realpathSync(s.command);
    const args = [...privateBox(p, program, net.doors), '--', realpathSync(process.execPath), '/run/door/door.mjs', ...net.doors.map((d) => `${d.port}=/run/door/${d.port}`), '--', program, ...s.args];
    const c = passSignals(spawn(BWRAP, args, { cwd: p.desk, env: s.env as Record<string, string>, stdio: ['pipe', 'pipe', 'pipe'] }));
    const stop = () => void c.kill('SIGTERM');
    if (s.signal.aborted) stop();
    s.signal.addEventListener('abort', stop, { once: true });
    c.once('exit', () => s.signal.removeEventListener('abort', stop));
    c.stderr!.resume(); // read and not logged: it can hold words of the chat
    seen?.(c);
    return c as ChildProcess & { stdin: NonNullable<ChildProcess['stdin']>; stdout: NonNullable<ChildProcess['stdout']> };
  };
}

// The tool old_private_notes: old shared notes that look private (tools/capture/old_private.py). It runs outside the box,
// because the shared notes cannot be changed from inside.
export function oldPrivateNotes(action: string, which: string): Promise<string> {
  if (!['list', 'move', 'keep'].includes(action) || !/^[a-z0-9 ,]{0,200}$/i.test(which)) return Promise.reject(new Error('action is list, move or keep; which is numbers, or "all", or "all except 3 5".'));
  return runTool(['private', action, ...which.split(/[\s,]+/).filter(Boolean)], '', `http://127.0.0.1:${LOCAL_RELAY_PORT}`).then((t) => t.slice(0, 60_000));
}
