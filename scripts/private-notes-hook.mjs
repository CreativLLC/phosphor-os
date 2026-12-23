#!/usr/bin/env node
// PreToolUse guard for the private notes (docs/PRIVATE-NOTES.md): only chats on a local model may open that folder.
//
//   node private-notes-hook.mjs <private folder> [<local-chats.json>]      stdin: a PreToolUse call
//   exit 0: no objection. Exit 2 and the reason on stderr: blocked.
//
// Claude Code runs it for every chat and terminal session (~/.claude/settings.json); GPT chats through
// scripts/hook-bridge.mjs and Gemini chats through scripts/agy-guards.mjs run the same entry. Phosphor-OS starts a
// chat on a local model with PHOSPHOR_LOCAL_CHAT=1 and the model's address on this PC: only that passes.
// <local-chats.json> (server/brain.ts, ChatMarks) lists the saved chats that opened a private note: their saved text
// is private too.
//
// A seat belt, not a wall: all programs run as the same user, so a script file that reads the folder is not seen.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const REASON =
  "BLOCKED: this touches the user's private notes (medical, health, legal, family). Only a chat on the user's local model may read them.\n" +
  'Do not look for another way in. Tell the user: this is in your private notes, ask it in a chat on the local model.';
const NARROW = (dir) => `BLOCKED: this search would also read the user's private notes in ${dir}. Search a narrower folder (for example the project's own folder).`;

const isLocal = (env) => env.PHOSPHOR_LOCAL_CHAT === '1' && /^http:\/\/(127\.0\.0\.1|localhost):/.test(env.ANTHROPIC_BASE_URL ?? '');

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

// Commands that read a whole folder tree, or its names.
const TREE = /(^|[\s;|&(`])(rg|ugrep|ag|ack|find|fd|fdfind|tree|tar|zip|rsync|rclone|cp|scp|7z)(\s|$)|\bgrep\b[^|;&]*\s(-[a-zA-Z]*[rR]|--recursive)|\bls\b[^|;&]*\s-[a-zA-Z]*R|\*\*|\bos\.walk\b|\brglob\b|\bglob\b/;

export function verdict(call, folder, env = process.env, marksFile = '') {
  if (!folder || isLocal(env)) return '';
  const dir = real(folder);
  const name = basename(resolve(folder));
  const tool = String(call.tool_name ?? '');
  const input = call.tool_input ?? {};
  const cwd = typeof call.cwd === 'string' && call.cwd ? call.cwd : process.cwd();
  const path = (p) => real(resolve(cwd, String(p).replace(/^~(?=\/|$)/, homedir())));

  let sealed = []; // session ids of private chats
  try {
    if (marksFile && existsSync(marksFile)) sealed = Object.entries(JSON.parse(readFileSync(marksFile, 'utf8'))).filter(([, v]) => v === 'private').map(([k]) => k);
  } catch {
    /* unreadable: the folder itself is still guarded */
  }
  const isSealed = (text) => sealed.some((id) => text.includes(id));
  const chats = real(join(homedir(), '.claude', 'projects'));
  // A search over all saved chats would read the private ones too.
  const wide = (start) => under(dir, start) || (sealed.length > 0 && (under(chats, start) || dirname(start) === chats));

  if (/^(Read|Write|Edit|MultiEdit|NotebookEdit)$/.test(tool)) {
    const p = path(input.file_path ?? input.notebook_path ?? '');
    return under(p, dir) || isSealed(p) ? REASON : '';
  }
  if (tool === 'Grep' || tool === 'Glob') {
    const p = path(input.path || cwd);
    const words = `${input.pattern ?? ''} ${input.glob ?? ''}`;
    if (under(p, dir) || isSealed(p) || (tool === 'Glob' && words.includes(name))) return REASON;
    // An absolute pattern in Glob starts its own search.
    const start = tool === 'Glob' && String(input.pattern ?? '').startsWith('/') ? path(String(input.pattern).split(/[*?[{]/)[0].replace(/[^/]*$/, '') || '/') : p;
    if (wide(start)) return NARROW(start);
    return '';
  }
  if (tool === 'Bash' || tool === 'PowerShell') {
    const text = strings(input).join('\n');
    if (new RegExp(`${esc(name)}(?![\\w-])|PHOSPHOR_LOCAL_CHAT['"\\]]*\\s*[=:,]`, 'i').test(text) || isSealed(text)) return REASON;
    // The folders above it: in one command that walks a tree, or as the folder the command line moves to first.
    const walks = TREE.test(text);
    const stars = /(^|\s)\.?\/?[*?[]/.test(text);
    const cmds = text.split(/[\n;|&]+/);
    for (let up = dirname(dir); ; up = dirname(up)) {
      const at = up === sep ? '/' : esc(up);
      const end = `${up === sep ? '' : '/?'}(?=$|[\\s"')])`;
      const named = new RegExp(`(^|[\\s"'=(])${at}${end}`);
      const walked = (c) => {
        const cmd = c.search(TREE); // the command comes first, then the folder: words in a text do not count
        return cmd >= 0 && named.test(c.slice(cmd));
      };
      if (up !== sep && new RegExp(`${at}/[^\\s/"';|&)]*[*?[]`).test(text)) return NARROW(up);
      if (cmds.some((c) => walked(c) || (named.test(c) && /^\s*(cd|pushd)\s/.test(c) && (walks || stars)))) return NARROW(up);
      if (up === sep) break;
    }
    if (sealed.length && (walks || /\*/.test(text)) && /\.claude(\/projects(\/[^/\s"']*)?)?\/?([^\s"'/]*\*\S*)?(?=$|[\s"';|&)])/.test(text)) return NARROW(chats);
    // No folder named: the command works where the chat runs.
    if (walks && wide(real(cwd)) && !/\s["']?[/~]/.test(text)) return NARROW(cwd);
    return '';
  }
  if (tool === 'apply_patch') return strings(input).join('\n').split('\n').some((l) => /^\*\*\* (Add|Update|Delete|Move)/.test(l) && (l.includes(name) || under(path(l.replace(/^\*\*\*[^:]*:\s*/, '')), dir))) ? REASON : '';
  // Connectors and web tools: any text that names the folder's path.
  return strings(input).some((s) => s.includes(folder) || s.includes(dir) || isSealed(s)) ? REASON : '';
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  let raw = '';
  for await (const c of process.stdin) raw += c;
  let why;
  try {
    why = verdict(JSON.parse(raw), process.argv[2] ?? '', process.env, process.argv[3] ?? join(homedir(), 'phosphor-os', 'data', 'local-chats.json'));
  } catch (e) {
    // A guard that cannot read the call blocks only what names the folder.
    why = process.argv[2] && raw.includes(basename(process.argv[2])) ? REASON : '';
  }
  if (why) {
    process.stderr.write(why + '\n');
    process.exitCode = 2;
  }
}
