import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { accessSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, delimiter, join, resolve, sep } from 'node:path';
import { brainDir, privateDir } from './brain.ts';
import { DATA_DIR } from './config.ts';

// THE COVER: what every chat that is not PRIVATE runs under (docs/PRIVATE-NOTES.md). Bubblewrap shows the program this PC
// as it is, but some folders are empty in there: the private notes, everything of PRIVATE chats, the packed old chats,
// and the chats of the other makers. So also a script or a program a chat starts cannot read them, which the hook
// (scripts/private-notes-hook.mjs, words and paths only) cannot promise. All else works as before: git, gh, ssh, npm,
// docker, the browser, the desktop.
//
// Two ways out are known and stay open: `systemd-run --user` and `docker run -v` start things outside. Closing them
// would break docker, sign-ins and notifications. This guards against accidents, not against a program that wants out.
// No bubblewrap: chats run without it, with the hook only (coverMissing says so).

export type Maker = 'claude' | 'gpt' | 'gemini' | 'hermes';
export const PRIVATE_DATA = join(DATA_DIR, 'private'); // server/privatechat.ts

const home = homedir();
const claudeHome = process.env.CLAUDE_CONFIG_DIR || join(home, '.claude');
const claudeProjects = join(claudeHome, 'projects');
const codex = process.env.CODEX_HOME || join(home, '.codex');
const agy = join(home, '.gemini', 'antigravity-cli');
// This app's own copies of the chats: only the server reads them, so no program sees them.
const OWN = ['gpt-chats', 'gemini-chats', 'hermes-chats'].map((d) => join(DATA_DIR, d));
// What each maker's program keeps of its chats: that program itself needs it. Its databases (codex thread_history,
// agy conversation_summaries) are not here: an empty one would break `codex exec` and `agy` in a chat. The hook knows them.
const CHATS: Record<Maker, string[]> = {
  claude: [claudeProjects, join(claudeHome, 'file-history'), join(claudeHome, 'history.jsonl')],
  gpt: [join(codex, 'sessions'), join(codex, 'archived_sessions')],
  gemini: ['conversations', 'brain', 'implicit'].map((d) => join(agy, d)),
  hermes: [],
};

const real = (p: string): string | undefined => {
  try {
    return p ? realpathSync(p) : undefined;
  } catch {
    return undefined;
  }
};
const list = (dir: string): string[] => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

// Bubblewrap is there and works (unprivileged namespaces may be off). bin: for tests.
export const cover = { bin: '/usr/bin/bwrap' };
let checked: [string, boolean] | undefined;
export function coverReady(): boolean {
  if (checked?.[0] !== cover.bin) checked = [cover.bin, !!cover.bin && existsSync(cover.bin) && spawnSync(cover.bin, ['--dev-bind', '/', '/', '--tmpfs', '/tmp', 'true']).status === 0];
  return checked[1];
}
export const coverMissing = 'Bubblewrap (bwrap) does not work on this PC, so the private notes are guarded by the hook only, and PRIVATE chats are off.';

// ssh refuses the system's own settings in here: root's files seem to belong to nobody. A copy that is ours passes.
let sshCopy: string | undefined;
function ssh(): string[] {
  const from = '/etc/ssh/ssh_config.d';
  if (sshCopy === undefined || (sshCopy && !existsSync(sshCopy))) {
    sshCopy = '';
    const files = list(from).filter((f) => f.endsWith('.conf'));
    if (files.length) {
      try {
        // The same folder each time, only ours: /run/user/<id>, gone with the login.
        const run = process.env.XDG_RUNTIME_DIR;
        const dir = run && existsSync(run) ? join(run, 'phosphor-ssh') : mkdtempSync(join(tmpdir(), 'phosphor-ssh-'));
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        for (const f of files) copyFileSync(join(from, f), join(dir, f));
        sshCopy = dir;
      } catch (e) {
        console.warn('THE COVER: no copy of the ssh settings:', e instanceof Error ? e.message : e);
      }
    }
  }
  return sshCopy ? ['--ro-bind', sshCopy, from] : [];
}

// Folders that are empty and files that are blank in there. Only what exists: bubblewrap would make the rest for real.
export function hidden(maker: Maker): { dirs: string[]; files: string[]; back: string[] } {
  const all = [privateDir, PRIVATE_DATA, brainDir && join(brainDir, 'chats'), ...OWN];
  for (const [who, of] of Object.entries(CHATS)) if (who !== maker) all.push(...of);
  const cache = join(home, '.cache', 'second-brain');
  all.push(...list(cache).filter((f) => f.startsWith('chats-')).map((f) => join(cache, f))); // the search index of old chats
  const found = [...new Set(all.map(real).filter((p): p is string => !!p))];
  // Claude's chats, for the other makers. The memory folders in there stay: `brain search` reads them.
  const back = maker === 'claude' ? [] : list(claudeProjects).map((d) => real(join(claudeProjects, d, 'memory'))).filter((p): p is string => !!p);
  return { dirs: found.filter((p) => statSync(p).isDirectory()), files: found.filter((p) => statSync(p).isFile()), back };
}

// Is this file the saved text of a chat, or in a private place? For what the server reads for a chat (ask_local). A memory
// folder holds notes.
export function savedChat(path: string): boolean {
  const p = real(path) ?? path;
  const under = (d: string) => p === d || p.startsWith(d + sep);
  const at = real(claudeProjects);
  if (at && under(at) && p.slice(at.length + 1).split(sep)[1] === 'memory') return false;
  return [privateDir, PRIVATE_DATA, brainDir && join(brainDir, 'chats'), ...OWN, ...Object.values(CHATS).flat()].map(real).some((d) => !!d && under(d));
}

// The arguments of bubblewrap up to the program, or null when it does not work here. readOnly: folders the program may not
// change (Gemini in ASK FIRST and PLAN ONLY); writable: folders in those that it may.
export function coverArgs(maker: Maker, o: { cwd: string; readOnly?: string[]; writable?: string[] }): string[] | null {
  if (!coverReady()) return null;
  const packed = brainDir && existsSync(join(brainDir, 'tools', 'capture')) ? [join(brainDir, 'chats')] : [];
  for (const d of [PRIVATE_DATA, ...OWN, ...packed]) mkdirSync(d, { recursive: true, mode: 0o700 }); // made later, they would show in chats that run already
  const h = hidden(maker);
  return [
    ...['--dev-bind', '/', '/'],
    ...(o.readOnly ?? []).flatMap((d) => ['--ro-bind', d, d]),
    ...(o.writable ?? []).flatMap((d) => ['--bind-try', d, d]),
    ...h.dirs.flatMap((d) => ['--tmpfs', d]),
    ...h.back.flatMap((d) => ['--bind', d, d]),
    ...h.files.flatMap((f) => ['--ro-bind', '/dev/null', f]),
    ...ssh(),
    ...['--setenv', 'PHOSPHOR_COVER', '1'], // tools that must not run in here say so (tools/capture/private.py)
    ...['--chdir', o.cwd, '--die-with-parent', '--'],
  ];
}

const runs = (file: string): boolean => {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
};

// Can this program be started? path: the PATH it will be looked for in.
export const programThere = (cmd: string, cwd: string, path = process.env.PATH ?? ''): boolean => (cmd.includes(sep) ? runs(resolve(cwd, cmd)) : path.split(delimiter).some((d) => runs(resolve(cwd, d, cmd))));

// A command line under the cover; without bubblewrap the command as it is. A program that is not there too: the error is
// then the plain "not found", which the chat explains.
export function covered(maker: Maker, cmd: string, args: string[], o: Parameters<typeof coverArgs>[1] & { path?: string }): [string, string[]] {
  const c = programThere(cmd, o.cwd, o.path) ? coverArgs(maker, o) : null;
  return c ? [cover.bin, [...c, cmd, ...args]] : [cmd, args];
}

// The program inside bubblewrap: the first child of the process we started. In a box with its own process numbers
// (PRIVATE chats) a second bubblewrap stands between; the system keeps normal signals away from that one.
function insidePid(pid: number): number | undefined {
  try {
    const kid = Number(readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8').trim().split(' ')[0]);
    if (!kid) return undefined;
    return readFileSync(`/proc/${kid}/comm`, 'utf8').trim() === 'bwrap' ? insidePid(kid) : kid;
  } catch {
    return undefined;
  }
}

// A signal for bubblewrap itself would end the program at once (--die-with-parent), before it has saved its chat. So the
// signal goes to the program; bubblewrap ends with it. SIGKILL ends both. A program without bubblewrap gets its signals itself.
export function passSignals(p: ChildProcess): ChildProcess {
  if (basename(p.spawnfile) !== 'bwrap') return p;
  const kill = p.kill.bind(p);
  p.kill = (signal?: NodeJS.Signals | number) => {
    const inner = signal !== 'SIGKILL' && signal !== 9 && p.pid ? insidePid(p.pid) : undefined;
    if (!inner) return kill(signal);
    try {
      return process.kill(inner, signal ?? 'SIGTERM');
    } catch {
      return kill(signal);
    }
  };
  return p;
}

// For the Agent SDK's spawnClaudeCodeProcess: Claude Code under the cover. seen: gets the process (to wait for its end).
export function coverSpawn(seen?: (p: ChildProcess) => void): NonNullable<Options['spawnClaudeCodeProcess']> {
  return (s) => {
    const [cmd, args] = covered('claude', s.command, s.args, { cwd: s.cwd ?? process.cwd(), path: s.env.PATH });
    const p = passSignals(spawn(cmd, args, { cwd: s.cwd, env: s.env as NodeJS.ProcessEnv, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }));
    const stop = () => void p.kill('SIGTERM');
    if (s.signal.aborted) stop();
    s.signal.addEventListener('abort', stop, { once: true });
    p.once('exit', () => s.signal.removeEventListener('abort', stop));
    p.stderr!.resume(); // nobody reads it: a full pipe would stop the program
    seen?.(p);
    return p as ChildProcess & { stdin: NonNullable<ChildProcess['stdin']>; stdout: NonNullable<ChildProcess['stdout']> };
  };
}
