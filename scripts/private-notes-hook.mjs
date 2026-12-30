#!/usr/bin/env node
// PreToolUse guard (docs/PRIVATE-NOTES.md). Two rules:
// 1. Only a PRIVATE chat opens the private notes and what PRIVATE chats keep (data/private).
// 2. A chat reads its own saved text only, not that of another chat.
//
//   node private-notes-hook.mjs [<private folder>]      stdin: a PreToolUse call
//   exit 0: no objection. Exit 2 and the reason on stderr: blocked.
//
// Claude Code runs it for every chat and terminal session (~/.claude/settings.json); GPT chats through
// scripts/hook-bridge.mjs and Gemini chats through scripts/agy-guards.mjs run the same entry. No private folder: rule 2
// works alone.
//
// This is the second layer, and it looks at paths and words only: a script file that reads the folder is not seen. The
// first layer is the cover (server/cover.ts), where the private places are empty. It also makes the answer clear: a
// chat that finds an empty folder would tell the user that there are no notes.
import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const REASON =
  "BLOCKED: this touches the user's private notes (medical, health, legal, family) or a PRIVATE chat. Only a PRIVATE chat, on a model on this PC, may read them.\n" +
  'Do not look for another way in. Tell the user: this is in your private notes, ask it in a PRIVATE chat (press +, then PRIVATE CHAT).';
const OTHER =
  'BLOCKED: this is the saved text of another chat. A chat reads only its own.\n' +
  'What came out of other chats is in the user\'s notes: brain search "words". If the user wants something from another chat, ask them to paste it here.';
const NARROW = (dir) => `BLOCKED: this search would also read private notes or other chats in ${dir}. Search a narrower folder (for example the project's own folder).`;

const isPrivateChat = (env) => env.PHOSPHOR_LOCAL_CHAT === '1' && /^http:\/\/(127\.0\.0\.1|localhost):/.test(env.ANTHROPIC_BASE_URL ?? '');

// The real path, also of a file that does not exist yet (its nearest folder that does).
export function real(p) {
  let at = resolve(p);
  let rest = '';
  for (;;) {
    try {
      return realpathSync(at) + rest;
    } catch {
      const up = dirname(at);
      if (up === at) return resolve(p);
      rest = sep + basename(at) + rest;
      at = up;
    }
  }
}
const under = (p, dir) => p === dir || p.startsWith(dir.endsWith(sep) ? dir : dir + sep);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
// Is there something in this folder (or file)? Under the cover the closed places are empty.
const filled = (p) => {
  try {
    const s = statSync(p);
    return s.isDirectory() ? readdirSync(p).length > 0 : s.size > 0;
  } catch {
    return false;
  }
};

// Commands that read a whole folder tree, or its names.
const TREE = /(^|[\s;|&(`])(rg|ugrep|ag|ack|find|fd|fdfind|tree|tar|zip|rsync|rclone|cp|scp|7z)(\s|$)|\bgrep\b[^|;&]*\s(-[a-zA-Z]*[rR]|--recursive)|\bls\b[^|;&]*\s-[a-zA-Z]*R|\*\*|\bos\.walk\b|\brglob\b|\bglob\b/;
// Commands that read the text of all files in a tree, hidden folders too (plain rg leaves those out).
const DEEP = /\bz?grep\b.*\s(-[a-zA-Z]*[rR]|--recursive)|\b(rg|ag)\b.*\s(--hidden|--no-ignore|-\.|-[a-zA-Z]*u)|\bugrep\b|\bfind\b.*(-exec|xargs)/;
// Commands that show or change names only. git and echo: a path in a text.
const NAMES = new Set(['ls', 'du', 'df', 'stat', 'rm', 'rmdir', 'mkdir', 'test', '[', 'realpath', 'readlink', 'git', 'echo', 'printf', '#']);
const PACKED = /(^|\/)chats\/[^/]*\.jsonl\.gz$|\.cache\/second-brain\/chats-/; // old chats of the second brain, and their index
const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';

// Where chats are saved. data: this app's data folder.
function savedChats(env, data) {
  const home = homedir();
  const claude = env.CLAUDE_CONFIG_DIR || join(home, '.claude');
  const codex = env.CODEX_HOME || join(home, '.codex');
  return {
    claude: real(join(claude, 'projects')),
    others: [join(home, '.hermes', 'state.db'), join(data, 'gpt-chats'), join(data, 'gemini-chats'), join(data, 'hermes-chats'), join(claude, 'file-history'), join(claude, 'history.jsonl'), ...['sessions', 'archived_sessions', 'thread_history_1.sqlite'].map((x) => join(codex, x)), ...['conversations', 'brain', 'implicit', 'conversation_summaries.db'].map((x) => join(home, '.gemini', 'antigravity-cli', x))].map(real),
  };
}

export function verdict(call, folder = '', env = process.env, data = join(dirname(fileURLToPath(import.meta.url)), '..', 'data')) {
  if (isPrivateChat(env)) return ''; // it runs in a closed box (server/privatechat.ts)
  const dir = folder ? real(folder) : '';
  const name = folder ? basename(resolve(folder)) : '';
  const vault = real(join(data, 'private'));
  const { claude, others } = savedChats(env, data);
  const own = [call.session_id, basename(String(call.transcript_path ?? ''), '.jsonl')].filter((s) => typeof s === 'string' && s.length > 7);

  const tool = String(call.tool_name ?? '');
  const input = call.tool_input ?? {};
  const cwd = typeof call.cwd === 'string' && call.cwd ? call.cwd : process.cwd();
  const home = homedir();
  const path = (p, at = cwd) => real(resolve(at, String(p).replace(/^~(?=\/|$)/, home)));

  // '' or why this path is closed.
  const closed = (p) => {
    if ((dir && under(p, dir)) || under(p, vault)) return REASON;
    const mine = own.some((id) => p.includes(id));
    if (under(p, claude)) return mine || p.slice(claude.length + 1).split(sep)[1] === 'memory' ? '' : OTHER; // memory: notes, not a chat
    if (others.some((d) => under(p, d))) return mine || /\.(png|jpe?g|webp|gif)$/i.test(p) ? '' : OTHER; // a picture Gemini made is no chat
    if (new RegExp(`^/tmp/claude-\\d+/-[^/]*/${ID}(/|$)`).test(p)) return mine ? '' : OTHER; // what a chat's commands and helpers print
    return PACKED.test(p) ? OTHER : '';
  };
  // A search from here down would read closed text. In the cover the private places are empty: nothing to read.
  const outputs = (p) => /^\/tmp(\/claude-\d+(\/-[^/]*)?)?$/.test(p) && (p !== '/tmp' || filled(`/tmp/claude-${process.getuid?.()}`)); // what the commands of all chats print
  const wide = (p) => (dir && under(dir, p) && filled(dir)) || under(claude, p) || outputs(p) || [vault, ...others].some((d) => under(d, p) && filled(d));

  if (/^(Read|Write|Edit|MultiEdit|NotebookEdit)$/.test(tool)) return closed(path(input.file_path ?? input.notebook_path ?? ''));
  if (tool === 'Grep' || tool === 'Glob') {
    const p = path(input.path || cwd);
    const pattern = String(input.pattern ?? '');
    if (tool === 'Glob' && name && `${pattern} ${input.glob ?? ''}`.includes(name)) return REASON;
    // An absolute pattern in Glob starts its own search.
    const start = tool === 'Glob' && /^[/~]/.test(pattern) ? path(pattern.split(/[*?[{]/)[0].replace(/[^/]*$/, '') || '/') : p;
    const why = closed(p) || closed(start);
    if (why) return why;
    if (tool === 'Glob') return dir && under(dir, start) && filled(dir) ? NARROW(start) : ''; // names only: those of chats say nothing
    // Above the app's data folder: this tool leaves out what git ignores, and git ignores that folder.
    const app = dirname(vault);
    const above = under(app, start) && start !== app && ![dir, claude, ...others].some((d) => d && under(d, start) && !under(d, app) && filled(d));
    return wide(start) && !above ? NARROW(start) : '';
  }
  if (tool === 'Bash' || tool === 'PowerShell' || tool === 'Monitor') {
    const text = typeof input.command === 'string' ? input.command : strings(input).join('\n'); // not its description
    if (/PHOSPHOR_LOCAL_CHAT['"\]]*\s*[=:,]/i.test(text)) return REASON;
    if (name && new RegExp(`${esc(name)}(?![\\w-])`, 'i').test(text)) return REASON;
    return (dir && filled(dir) ? above(text) : '') || chatsIn(text);
  }
  if (tool === 'apply_patch') {
    for (const l of strings(input).join('\n').split('\n')) {
      if (!/^\*\*\* (Add|Update|Delete|Move)/.test(l)) continue;
      if (name && l.includes(name)) return REASON;
      const why = closed(path(l.replace(/^\*\*\*[^:]*:\s*/, '')));
      if (why) return why;
    }
    return '';
  }
  // Connectors and the app's tools: any text that names the private folder, or a text that is a closed path.
  for (const s of strings(input)) {
    if (dir && (s.includes(folder) || s.includes(dir))) return REASON;
    const why = /^(\/|~\/)\S*$/.test(s) ? closed(path(s)) : '';
    if (why) return why;
  }
  return '';

  // The folders above the private one: in one command that walks a tree, or as the folder the command line moves to first.
  function above(text) {
    const walks = TREE.test(text);
    const stars = /(^|\s)\.?\/?[*?[]/.test(text);
    const cmds = text.split(/[\n;|&]+/);
    for (let up = dirname(dir); ; up = dirname(up)) {
      const at = up === sep ? '/' : esc(up);
      const end = `${up === sep ? '' : '/?'}(?=$|[\\s"')])`;
      const named = new RegExp(`(^|[\\s"'=(])${at}${end}`);
      const walked = (all) => {
        // A / inside the words to look for is no folder.
        const c = up === sep && /(^|\s)(rg|ugrep|ag|ack|z?grep)\s/.test(all) ? all.replace(/"[^"\n]{2,}"|'[^'\n]{2,}'/g, ' x ') : all;
        const cmd = c.search(TREE); // the command comes first, then the folder: words in a text do not count
        return cmd >= 0 && named.test(c.slice(cmd));
      };
      if (up !== sep && new RegExp(`${at}/[^\\s/"';|&)]*[*?[]`).test(text)) return NARROW(up);
      if (cmds.some((c) => walked(c) || (named.test(c) && /^\s*(cd|pushd)\s/.test(c) && (walks || stars)))) return NARROW(up);
      if (up === sep) break;
    }
    // No folder named: the command works where the chat runs.
    return walks && under(dir, real(cwd)) && !/\s["']?[/~]/.test(text) ? NARROW(cwd) : '';
  }

  // The arguments of a command that may be files right here: whole words, no options, not the words to look for.
  function args(c) {
    const all = (c.match(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g) ?? []).map((t) => t.replace(/["']/g, ''));
    const search = all.findIndex((t) => /^(z?grep|rg|ugrep|ag|ack)$/.test(basename(t)));
    let words = search >= 0 && !all.some((t) => /^(-e|-f|--regexp|--file)(=|$)/.test(t)); // the first one is what it looks for
    return all.filter((t, i) => {
      if (i <= Math.max(search, 0) || t.startsWith('-') || (search >= 0 && /^(--(exclude|include|exclude-dir|glob|iglob|type|regexp|max-count)|-[gtTABCmef])$/.test(all[i - 1]))) return false; // tail -f <file>: a file
      if (!words) return true;
      words = false;
      return false;
    });
  }

  // Every path in the command line, seen from the folder it has moved to by then.
  function chatsIn(all) {
    // The text of a file that is being written (cat > x <<'E') is no command.
    const text = all.replace(/^([^\n]*\bcat\b[^\n]*<<-?\s*['"]?(\w+)['"]?[^\n]*)\n[\s\S]*?\n[ \t]*\2[ \t]*$/gm, (m, line) => (/>/.test(line.replace(/<<.*$/, (r) => r.slice(2))) ? line : m)).replace(/\$\{?HOME\}?(?=\/|["'\s]|$)/g, home)
      .replace(/"(?:[^"\\\n]|\\.)*"|'[^'\n]*'/g, (q) => q.replace(/[|;&]/g, ' ')); // inside quotes these do not end a command
    let at = cwd;
    for (const cmd of text.split(/\n|;|&&?|\|\|/)) {
      const parts = cmd.split('|');
      const handed = /\|\s*(while\b|(xargs|parallel)\s+(?!(-\S+\s+)*(basename|dirname|ls|du|stat|rm|echo)\b))/.test(cmd); // the names go to a command that opens the files
      let bare = false; // a deep search that names no folder
      for (const c of parts) {
        const deep = DEEP.test(c) || (/\bfind\b/.test(c) && DEEP.test(cmd)); // find ... | xargs ...
        let named = false;
        const words = c.split(/[\s"'`()<>=,]+/).filter(Boolean);
        if ((words[0] === 'cd' || words[0] === 'pushd') && words[1]) at = resolve(at, words[1].replace(/^~(?=\/|$)/, home));
        const pathLike = (w) => /[/~]/.test(w) || w === '.' || w === '..';
        for (const w of [...words.filter(pathLike), ...args(c).filter((w) => !pathLike(w))]) {
          // A word without a slash counts when it is a file or folder right here.
          if (!pathLike(w) && /[*?[{]/.test(w)) {
            const like = new RegExp(`^${w.split(/([*?]|\\[[^\\]]*\\]|\\{[^}]*\\})/).map((x, i) => (i % 2 ? (x === '?' ? '.' : '.*') : esc(x))).join('')}$`);
            const hit = PACKED.test(resolve(at, w)) || others.some((d) => dirname(d) === real(at) && like.test(basename(d)));
            if (hit && (handed || !NAMES.has(words[0]))) return OTHER;
            continue;
          }
          if (!pathLike(w) && !existsSync(resolve(at, w))) continue;
          const saved = /(?:^|\/)\.claude\/projects(\/.*)?$/.exec(w); // also as a piece of a path: join(home, '.claude/projects')
          const whole = saved ? claude + (saved[1] ?? '') : w;
          const p = path(whole.split(/[*?[{]/)[0] || '.', at);
          const star = /[*?[{]/.test(whole);
          const tmp = star && /^\/tmp\/claude-\d+(\/-[^/]*)?$/.test(p); // the folders of all chats
          const notes = star && /\/projects\/[^/]*\/memory(\/|$)/.test(whole); // the memory folders of all projects
          const why = (!notes && closed(p)) || (PACKED.test(whole) || tmp ? OTHER : '');
          if (why && (why === REASON || handed || !(NAMES.has(words[0]) || (words[0] === 'find' && !deep)))) return why;
          // A lone / or ~ further in is a piece of a pattern, not a folder.
          const piece = [sep, home].includes(p) && !(/^(\/|~\/?|\/\*|~\/\*|\.)$/.test(w) || w === home) ? true : /^[/~]$/.test(w) && w !== words[1] && w !== words.at(-1);
          if (deep && !w.startsWith('-') && !piece) {
            named = true;
            if (wide(p)) return NARROW(p);
          }
        }
        if (deep && !named) bare = true;
      }
      if (bare && wide(real(at))) return NARROW(at);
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
    const names = [folder && basename(folder), 'data/private', '.claude/projects', 'file-history', 'history.jsonl', '.codex/', '.hermes/', 'antigravity-cli', '-chats/', '.jsonl.gz', 'second-brain/chats-'].filter(Boolean);
    why = names.some((n) => raw.includes(n)) ? REASON : '';
  }
  if (why) {
    process.stderr.write(why + '\n');
    process.exitCode = 2;
  }
}
