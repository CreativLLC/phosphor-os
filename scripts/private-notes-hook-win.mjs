#!/usr/bin/env node
// The guard of scripts/private-notes-hook.mjs for Windows (docs/WINDOWS.md): the same two rules.
// 1. No chat opens the private notes. (PRIVATE chats need Linux, so here nobody does.)
// 2. A chat reads its own saved text only, not that of another chat.
//
//   node private-notes-hook-win.mjs [<private folder>]      stdin: a PreToolUse call
//   exit 0: no objection. Exit 2 and the reason on stderr: blocked.
//
// On Linux the cover (server/cover.ts) makes those places empty and the hook is the second layer. Windows has no cover: this
// is the only layer, so it is stricter, and simpler. It still looks at paths and words only: a script file that reads the
// folder is not seen. It guards against accidents, not against a program that wants in.
import { readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { win32 } from 'node:path';
import { fileURLToPath } from 'node:url';

const REASON =
  "BLOCKED: this touches the user's private notes (medical, health, legal, family). Only a PRIVATE chat, on a model on this PC, may read them, and those run in Linux only.\n" +
  'Do not look for another way in. Tell the user: this is in your private notes, ask it in a PRIVATE chat in Linux.';
const OTHER =
  'BLOCKED: this is the saved text of another chat. A chat reads only its own.\n' +
  'What came out of other chats is in the user\'s notes: brain search "words". If the user wants something from another chat, ask them to paste it here.';
const NARROW = (dir) => `BLOCKED: this search would also read private notes or other chats in ${dir}. Search a narrower folder (for example the project's own folder).`;

// One spelling for every path in a text: c:/users/me for C:\Users\me, /c/Users/me (Git Bash), /mnt/c/Users/me, \\?\C:\...,
// ~, $HOME, %USERPROFILE% and $env:USERPROFILE. home: already in that spelling.
export function plain(text, home = '') {
  let t = String(text).replace(/\\\\[?.]\\/g, '').replace(/\\+/g, '/').toLowerCase();
  if (home)
    t = t
      .replace(/%userprofile%|\$\{?env:userprofile\}?|\$\{?userprofile\}?|\$\{?home\}?(?!\w)|%homedrive%%homepath%|\$env:homedrive\$env:homepath/g, () => home)
      .replace(/(^|[\s"'`=(,;|&<>])~(?=[/\s"'`),;|&<>]|$)/g, (_, a) => a + home);
  // A lone /c is the drive, but not in `cmd /c`; other lone letters are options (dir /s).
  return t.replace(/(^|[\s"'`=(,;|&<>])\/(?:mnt\/|cygdrive\/)?(?:([a-z])(?=\/)|(?<!cmd(?:\.exe)? \/)(c)(?=[\s"'`),;|&<>]|$))/g, '$1$2$3:/').replace(/\/{2,}/g, '/');
}
const under = (p, dir) => p === dir || p.startsWith(dir.endsWith('/') ? dir : `${dir}/`);
const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const PACKED = /(^|\/)chats\/[^/]*\.jsonl\.gz|\.cache\/second-brain\/chats-/; // old chats of the second brain, and their index

// Commands that go through a whole folder tree, of Git Bash, PowerShell and cmd.
const TREE = new RegExp(
  [
    '(^|[\\s;|&(`])(rg|ugrep|ag|ack|find|fd|tree|tar|zip|rsync|rclone|scp|7z|robocopy|xcopy|compress-archive|forfiles|findstr)(\\.exe)?(\\s|$)',
    '\\bgrep\\b[^|;&]*\\s(-[a-z]*r|--recursive)',
    '\\b(cp|copy|copy-item|cpi)\\b[^|;&]*\\s-[a-z]*[ra][a-z]*\\b',
    '\\b(ls|dir|gci|get-childitem)\\b[^|;&]*\\s(-[a-z]*r[a-z]*|-depth|/s)\\b',
    '\\bwhere(\\.exe)?\\s+/r\\b|\\*\\*|\\bos\\.walk\\b|\\br?glob\\b|enumeratefiles|getfiles|readdir',
  ].join('|'),
);
// Commands that show names only.
const NAMES = /^\s*(ls|dir|gci|get-childitem|stat|du|test|test-path|resolve-path|get-item|echo|write-output|mkdir)(\s|$)/;

// The real path of a file, also when it does not exist yet (its nearest folder that does): through links and short names.
function realNative(p) {
  for (let at = p, rest = ''; ; ) {
    try {
      return realpathSync.native(at) + rest;
    } catch {
      const up = win32.dirname(at);
      if (up === at) return p;
      rest = `\\${win32.basename(at)}${rest}`;
      at = up;
    }
  }
}
// Is there something in this folder (or file)? One that cannot be read counts as full.
function filledDisk(p) {
  try {
    const s = statSync(p);
    return s.isDirectory() ? readdirSync(p).length > 0 : s.size > 0;
  } catch (e) {
    return e?.code !== 'ENOENT';
  }
}

// o: for tests (env, home, data, real, filled).
export function verdict(call, folder = '', o = {}) {
  const env = o.env ?? process.env;
  const homeDir = o.home ?? homedir();
  const dataDir = o.data ?? win32.join(win32.dirname(fileURLToPath(import.meta.url)), '..', 'data');
  const real = o.real ?? realNative;
  const filled = o.filled ?? filledDisk;
  const home = plain(homeDir);
  const text = (s) => plain(s, home);

  const claude = env.CLAUDE_CONFIG_DIR || win32.join(homeDir, '.claude');
  const codex = env.CODEX_HOME || win32.join(homeDir, '.codex');
  const agy = win32.join(homeDir, '.gemini', 'antigravity-cli');
  const chatsDir = win32.join(claude, 'projects');
  const secretDirs = [folder, win32.join(dataDir, 'private')].filter(Boolean);
  const otherDirs = [
    ...['file-history', 'history.jsonl'].map((f) => win32.join(claude, f)),
    ...['gpt-chats', 'gemini-chats', 'hermes-chats'].map((f) => win32.join(dataDir, f)),
    ...['sessions', 'archived_sessions'].map((f) => win32.join(codex, f)),
    ...['conversations', 'brain', 'implicit'].map((f) => win32.join(agy, f)),
  ];
  const chats = plain(chatsDir);
  const secrets = secretDirs.map((p) => plain(p));
  const others = otherDirs.map((p) => plain(p));
  // The closed places with something in them: a search from above would read them.
  const full = [...secretDirs, chatsDir, ...otherDirs].filter((p) => filled(p)).map((p) => plain(p));
  const fullSecrets = full.filter((d) => secrets.includes(d));
  const wide = (p) => full.some((d) => under(d, p));

  const name = folder ? win32.basename(folder).toLowerCase() : '';
  const own = [call.session_id, win32.basename(String(call.transcript_path ?? ''), '.jsonl')].filter((s) => typeof s === 'string' && s.length > 7).map((s) => s.toLowerCase());
  const tool = String(call.tool_name ?? '');
  const input = call.tool_input ?? {};
  const cwd = typeof call.cwd === 'string' && call.cwd ? call.cwd : process.cwd();
  const at = (p, dir = plain(cwd)) => plain(win32.resolve(dir, text(p))).replace(/(?<=...)\/$/, '');

  // '' or why this path is closed.
  const closed = (p) => {
    if (secrets.some((d) => under(p, d))) return REASON;
    const mine = own.some((id) => p.includes(id));
    if (under(p, chats)) return p === chats || mine || p.slice(chats.length + 1).split('/')[1] === 'memory' ? '' : OTHER; // memory: notes, not a chat
    if (others.some((d) => under(p, d)) || PACKED.test(p)) return mine ? '' : OTHER;
    return new RegExp(`/temp/claude/[^/]+/${ID}(/|$)`).test(p) && !mine ? OTHER : ''; // what a chat's commands print
  };
  const shut = (p) => closed(at(p)) || closed(plain(real(win32.resolve(at(p)))));

  if (/^(Read|Write|Edit|MultiEdit|NotebookEdit)$/.test(tool)) return shut(String(input.file_path ?? input.notebook_path ?? ''));
  if (tool === 'Grep' || tool === 'Glob') {
    const pattern = String(input.pattern ?? '');
    if (tool === 'Glob' && name && `${pattern} ${input.glob ?? ''}`.toLowerCase().includes(name)) return REASON;
    const start = tool === 'Glob' && /^([/~]|[a-zA-Z]:)/.test(pattern) ? pattern.split(/[*?[{]/)[0].replace(/[^/\\]*$/, '') || '/' : String(input.path || cwd);
    return shut(start) || (wide(at(start)) ? NARROW(start) : '');
  }
  if (tool === 'Bash' || tool === 'PowerShell' || tool === 'Monitor') return command(typeof input.command === 'string' ? input.command : strings(input).join('\n'));
  // Connectors, the app's tools and patches: any text that holds a closed path.
  for (const s of strings(input)) {
    const t = text(s);
    if (secrets.some((d) => t.includes(d))) return REASON;
    const why = /^([a-z]:)?\/\S*$/.test(t) ? closed(at(s)) : '';
    if (why) return why;
  }
  return '';

  function command(raw) {
    if (/PHOSPHOR_LOCAL_CHAT['"\]}]*\s*[=:,]/i.test(raw)) return REASON;
    const t = text(raw);
    const bare = t.replace(/["'`^]/g, ''); // a name in pieces: "priv"ate, pri^vate
    if (name && new RegExp(`${esc(name)}(?![\\w-])`).test(bare)) return REASON;
    if (name.length > 8 && bare.includes(`${name.replace(/[ .]/g, '').slice(0, 6)}~`)) return REASON; // its short name, PRIVAT~1
    if (PACKED.test(bare)) return OTHER;
    let dir = plain(cwd);
    for (const line of t.split(/\n|;|&&?|\|\|/)) {
      const names = NAMES.test(line) && !line.includes('|');
      const walks = TREE.test(line);
      let named = false;
      for (const m of line.matchAll(/"([^"]*)"|'([^']*)'|([^\s"'`()<>=,|]+)/g)) {
        const w = m[1] ?? m[2] ?? m[3];
        const quoted = m[3] === undefined;
        if (!/[/~]|^[a-z]:$|^\.\.?$/.test(w) || /^-|^\/[a-z]$|^https?:/.test(w)) continue; // no path: a word, an option, a web address
        if (quoted && (w === '/' || (/\s/.test(w.trim()) && !/^[a-z]:\//.test(w)))) continue; // a text with a slash in it
        const star = w.search(/[*?[{]/);
        const p = at(star < 0 ? w : w.slice(0, star).replace(/[^/]*$/, '') || '.', dir);
        const why = closed(p) || (star < 0 ? '' : closed(at(w.replace(/[*?[{].*$/, 'x'), dir)));
        if (why && !(names && why === OTHER)) return why;
        if (star >= 0) {
          // Does the star stand for a folder on the way to a closed place?
          const part = w.slice(w.slice(0, star).lastIndexOf('/') + 1).split('/')[0];
          const like = new RegExp(`^${part.split(/([*?]|\[[^\]]*\]|\{[^}]*\})/).map((x, i) => (i % 2 ? (x === '?' ? '.' : '.*') : esc(x))).join('')}$`);
          const hit = (d) => d !== p && under(d, p) && like.test(d.slice(p.length).replace(/^\//, '').split('/')[0]);
          if ((names && !walks ? fullSecrets : full).some(hit)) return NARROW(p);
          if (p === chats && !names) return OTHER;
        }
        if (walks) {
          named = true;
          if (wide(p)) return NARROW(p);
        }
      }
      if (walks && !named && wide(dir)) return NARROW(dir);
      const cd = /^\s*(?:cd|pushd|sl|chdir|set-location|push-location)\s+(?:\/d\s+|-(?:literal)?path\s+)?(?:"([^"]+)"|'([^']+)'|(\S+))/.exec(line);
      if (cd) dir = at(cd[1] ?? cd[2] ?? cd[3], dir);
    }
    return '';
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  let raw = '';
  for await (const c of process.stdin) raw += c;
  const folder = process.argv[2] ?? '';
  let why;
  try {
    why = verdict(JSON.parse(raw), folder);
  } catch {
    // A guard that cannot read the call blocks what names one of the places.
    const low = raw.toLowerCase().replace(/\\+/g, '/');
    why = [folder && win32.basename(folder).toLowerCase(), 'data/private', '.claude/projects', 'file-history', 'history.jsonl', '.codex/', 'antigravity-cli', '-chats/', '.jsonl.gz'].some((n) => n && low.includes(n)) ? REASON : '';
  }
  if (why) {
    process.stderr.write(`${why}\n`);
    process.exitCode = 2;
  }
}
