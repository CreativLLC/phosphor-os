import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { netEnv, type JobNet } from './jobnet.ts';

// The box a scheduled job runs in (server/jobs.ts). A job works with nobody watching and reads web pages that may try
// to steer it, so the limits are the kernel's (bubblewrap), not words in a prompt or patterns on commands:
// - The home folder, /mnt, /media, /srv and /run are empty inside. The job sees its own folder, the folders named when
//   it was planned (to read, or to change), the system's programs and the public web. Nothing else.
// - So no keys, logins, .env files, browser profiles, private notes or other chats; no Docker or systemd socket (both
//   would be a way out); no other processes; no sudo. It cannot push, publish or send mail: it has no login for that.
// - The network is the public web only (server/jobnet.ts): not this PC's own services, not the home network.
// - Named folders: .env files are blanked, and .git/hooks and .git/config stay read-only (they run outside the box later),
//   three levels down too.
// - Memory is capped, so a job cannot take the server down.
// One thing it does hold: the short-lived Claude sign-in of its own run (no refresh token), as the program needs it.
// Claude Code keeps it out of the commands it runs (seen in a real run). Do not set CLAUDE_CODE_SUBPROCESS_ENV_SCRUB:
// it turns bypass mode off, and an unattended job then stops at the first question.

export type BoxFolders = { read: string[]; write: string[] };

export const BWRAP = '/usr/bin/bwrap';
const DOOR = fileURLToPath(new URL('jobdoor.mjs', import.meta.url));
export const boxReady = (): boolean => existsSync(BWRAP);

const under = (p: string, dir: string) => p === dir || p.startsWith(dir.endsWith(sep) ? dir : dir + sep);
const real = (p: string): string => {
  try {
    return realpathSync(p);
  } catch {
    return resolve(p);
  }
};

// Why a job may not get this folder, or '' when it may. never: folders no job sees (private notes,
// this app's data: keys and logins). readOnly: folders a
// job may read, not change (this app: its code runs outside the box; the shared notes: every model trusts them).
export function folderRefused(path: string, write: boolean, never: string[], readOnly: string[], home = real(homedir())): string {
  const p = real(path.replace(/^~(?=\/|$)/, homedir()));
  if (!path.trim() || !existsSync(p) || !statSync(p).isDirectory()) return `there is no folder ${path}`;
  const place = under(p, home) ? home : ['/mnt', '/media', '/srv'].find((d) => under(p, d));
  if (!place) return `${path} belongs to the system`;
  const parts = p.slice(place.length).split(sep).filter(Boolean);
  if (parts.length < 2) return `${path} is too wide: name a folder deeper inside`;
  if (parts.some((x) => x.startsWith('.'))) return `${path} is a hidden settings folder`;
  if (never.some((d) => d && (under(p, real(d)) || under(real(d), p)))) return `${path} holds private notes or this app's keys: name another folder`;
  if (write && readOnly.some((d) => d && (under(p, real(d)) || under(real(d), p)))) return `${path} can only be read by a job`;
  return '';
}

// In a named folder and up to three levels down: the .env files, and what git runs or obeys.
function careful(dir: string, deep = 3): { env: string[]; git: string[] } {
  const out = { env: [] as string[], git: [] as string[] };
  let all;
  try {
    all = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of all) {
    const p = join(dir, e.name);
    if (e.isDirectory() && e.name === '.git') out.git.push(...['hooks', 'config'].map((g) => join(p, g)).filter((g) => existsSync(g)));
    else if (e.isDirectory() && deep && !e.name.startsWith('.') && e.name !== 'node_modules') {
      const more = careful(p, deep - 1);
      out.env.push(...more.env);
      out.git.push(...more.git);
    }
    // A link cannot be covered; where it points to is outside the box or covered itself.
    else if (e.isFile() && /^\.env(\.|rc$|$)/.test(e.name) && !/\.(example|sample|template)$/.test(e.name)) out.env.push(p);
  }
  return out;
}

// bubblewrap's arguments for one named folder.
export function folderArgs(dir: string, write: boolean): string[] {
  const at = real(dir);
  const { env, git } = careful(at);
  return [write ? '--bind' : '--ro-bind', at, at, ...(write ? git : []).flatMap((g) => ['--ro-bind', g, g]), ...env.flatMap((f) => ['--ro-bind', '/dev/null', f])];
}

// dir: the job's own folder (its working folder). program: the Claude Code binary. chats: where its transcript goes
// (chatsAt: the path it has inside). more: further folders, and cwd: a working folder that is one of those, for PRIVATE
// chats (server/privatechat.ts).
export function boxArgs(o: { dir: string; cwd?: string; program: string; chats: string; chatsAt?: string; rules?: string; folders: BoxFolders; doors: JobNet['doors']; more?: string[]; home?: string }): string[] {
  const home = o.home ?? real(homedir());
  const a: string[] = ['--die-with-parent', '--new-session', '--unshare-user', '--unshare-pid', '--unshare-ipc', '--unshare-uts', '--unshare-net', '--unshare-cgroup-try', '--cap-drop', 'ALL'];
  const ro = (p: string, to = p) => a.push('--ro-bind', p, to);
  ro('/usr');
  ro('/etc');
  for (const l of ['bin', 'sbin', 'lib', 'lib64']) a.push('--symlink', l === 'lib64' ? 'usr/lib' : l.endsWith('bin') ? 'usr/bin' : 'usr/lib', `/${l}`);
  a.push('--proc', '/proc', '--dev', '/dev');
  for (const d of ['/tmp', '/run', '/var', '/mnt', '/media', '/srv', home]) a.push('--tmpfs', d);
  for (const d of o.doors) a.push('--bind', d.socket, `/run/door/${d.port}`);
  ro(DOOR, '/run/door/door.mjs');
  ro(dirname(o.program));
  // The server's own Node, when it is not the system's (a version manager keeps it in the home folder).
  const node = dirname(dirname(real(process.execPath)));
  if (!under(node, '/usr')) ro(node);
  if (o.rules && existsSync(o.rules)) ro(o.rules, join(home, '.claude', 'CLAUDE.md'));
  a.push('--bind', o.chats, o.chatsAt ?? o.chats, ...(o.more ?? []));
  for (const d of o.folders.read) a.push(...folderArgs(d, false));
  for (const d of o.folders.write) a.push(...folderArgs(d, true));
  a.push('--bind', o.dir, o.dir, '--chdir', o.cwd ?? o.dir);
  return a;
}

// A clean environment: the server's own holds the app password and other keys from .env.
export function boxEnv(extra: Record<string, string>, home = homedir(), web = true): Record<string, string> {
  const node = dirname(real(process.execPath));
  return {
    ...(web ? netEnv() : {}),
    HOME: home,
    USER: basename(home),
    LANG: process.env.LANG ?? 'C.UTF-8',
    ...(process.env.TZ ? { TZ: process.env.TZ } : {}),
    TERM: 'dumb',
    PATH: `${node}:/usr/local/bin:/usr/bin`,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_AUTOUPDATER: '1',
    ...extra,
  };
}

// For the Agent SDK's spawnClaudeCodeProcess: the same program, inside the box, with a memory cap.
export function boxSpawn(o: Omit<Parameters<typeof boxArgs>[0], 'program'>, memory = '4G'): NonNullable<Options['spawnClaudeCodeProcess']> {
  return (s) => {
    mkdirSync(o.dir, { recursive: true });
    mkdirSync(o.chats, { recursive: true });
    const program = real(s.command);
    const cap = existsSync('/usr/bin/systemd-run') ? ['/usr/bin/systemd-run', '--user', '--scope', '--quiet', '--collect', '-p', `MemoryMax=${memory}`, '-p', 'MemorySwapMax=0', '-p', 'CPUWeight=40', '--'] : [];
    // Settings go in by the environment, never on the command line: every process can read that. systemd-run needs the
    // user's bus; bwrap takes those two names away again before the job starts.
    const names = ['XDG_RUNTIME_DIR', 'DBUS_SESSION_BUS_ADDRESS'];
    const bus = Object.fromEntries(names.flatMap((k) => (process.env[k] ? [[k, process.env[k]!]] : [])));
    const cmd = [...cap, BWRAP, ...boxArgs({ ...o, program }), ...names.flatMap((k) => ['--unsetenv', k]), '--', real(process.execPath), '/run/door/door.mjs', ...o.doors.map((d) => `${d.port}=/run/door/${d.port}`), '--', program, ...s.args];
    return spawn(cmd[0], cmd.slice(1), { cwd: o.dir, env: { ...(s.env as Record<string, string>), ...bus }, stdio: ['pipe', 'pipe', 'pipe'], signal: s.signal });
  };
}
