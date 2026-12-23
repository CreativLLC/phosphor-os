// The guard for the private notes (scripts/private-notes-hook.mjs), with a made-up folder.
// Run: npx tsx tests/private-notes-hook.ts
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error plain JavaScript
import { verdict } from '../scripts/private-notes-hook.mjs';
// @ts-expect-error plain JavaScript
import { asClaude } from '../scripts/agy-guards.mjs';

let bad = 0;
const ok = (name: string, pass: boolean) => {
  if (!pass) bad++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`);
};
const root = mkdtempSync(join(tmpdir(), 'pnotes-'));
const dir = join(root, 'cloud', 'secret-notes');
mkdirSync(join(dir, 'medical'), { recursive: true });
mkdirSync(join(root, 'cloud', 'work'), { recursive: true });
writeFileSync(join(dir, 'medical', 'a.md'), 'x');
symlinkSync(dir, join(root, 'cloud', 'work', 'link'));
const marks = join(root, 'marks.json');
const sealed = '11111111-2222-3333-4444-555555555555';
writeFileSync(marks, JSON.stringify({ [sealed]: 'private', 'aaaaaaaa-0000-0000-0000-000000000000': 'local' }));
const cwd = join(root, 'cloud', 'work');
const cloud = {};
const local = { PHOSPHOR_LOCAL_CHAT: '1', ANTHROPIC_BASE_URL: 'http://127.0.0.1:4322' };
const v = (tool_name: string, tool_input: object, env: object = cloud, at = cwd) => verdict({ tool_name, tool_input, cwd: at }, dir, env, marks) as string;
const up = join(root, 'cloud');

const blocked: [string, string, object, string?][] = [
  ['Read a note', 'Read', { file_path: join(dir, 'medical', 'a.md') }],
  ['Read through ..', 'Read', { file_path: '../secret-notes/medical/a.md' }],
  ['Read through a link', 'Read', { file_path: join(cwd, 'link', 'medical', 'a.md') }],
  ['Read a note that is not there yet', 'Read', { file_path: join(dir, 'legal', 'new.md') }],
  ['Write a note', 'Write', { file_path: join(dir, 'x.md'), content: '' }],
  ['Edit a note', 'Edit', { file_path: join(dir, 'x.md') }],
  ['Grep in it', 'Grep', { pattern: 'x', path: dir }],
  ['Grep above it', 'Grep', { pattern: 'x', path: up }],
  ['Grep from a chat that runs above it', 'Grep', { pattern: 'x' }, up],
  ['Glob above it', 'Glob', { pattern: `${up}/**/*.md` }],
  ['Glob in it', 'Glob', { pattern: `${dir}/*` }],
  ['cat a note', 'Bash', { command: `cat ${dir}/medical/a.md` }],
  ['cd and a relative path', 'Bash', { command: 'cd .. && cat secret-notes/medical/a.md' }],
  ['ls of it', 'Bash', { command: `ls ${dir}` }],
  ['rg above it', 'Bash', { command: `rg -n "x" ${up}` }],
  ['cd above it, then rg', 'Bash', { command: `cd ${up} && rg x` }],
  ['cd above it, then a wildcard', 'Bash', { command: `cd ${up}; cat */medical/*` }],
  ['grep -rn above it', 'Bash', { command: `grep -rn "x" "${up}/"` }],
  ['find from the root', 'Bash', { command: 'find / -name "*.md"' }],
  ['a python walk from above it', 'Bash', { command: `python3 -c "import os; print(list(os.walk('${up}')))"` }],
  ['rg on two folders', 'Bash', { command: `true && rg x /tmp ${up} | head` }],
  ['wildcard right above it', 'Bash', { command: `cat ${up}/*/medical/a.md` }],
  ['rg with no path in a chat above it', 'Bash', { command: 'rg x' }, up],
  ['switching the flag on', 'Bash', { command: 'PHOSPHOR_LOCAL_CHAT=1 brain search x' }],
  ['a patch', 'apply_patch', { input: `*** Begin Patch\n*** Add File: ${dir}/n.md\n+x` }],
  ['a connector that gets the path', 'mcp__files__read', { path: join(dir, 'medical', 'a.md') }],
  ['the saved text of a private chat', 'Read', { file_path: join(homedir(), '.claude/projects/x', `${sealed}.jsonl`) }],
  ['grep over all saved chats', 'Bash', { command: 'rg -l x ~/.claude/projects' }],
  ['wildcard over saved chats', 'Bash', { command: 'grep x ~/.claude/projects/some-folder/*.jsonl' }],
  ['Grep over saved chats', 'Grep', { pattern: 'x', path: join(homedir(), '.claude/projects') }],
];
for (const [name, tool, input, at] of blocked) ok(`blocked: ${name}`, !!v(tool, input, cloud, at));

const free: [string, string, object, string?][] = [
  ['Read a normal file', 'Read', { file_path: join(cwd, 'a.md') }],
  ['Grep in the project', 'Grep', { pattern: 'x', path: cwd }],
  ['rg in the project', 'Bash', { command: `rg -n "x" ${cwd}` }],
  ['rg with no path in the project', 'Bash', { command: 'rg x' }],
  ['two spaces are no root folder', 'Bash', { command: 'find .  -name "a b"  | head' }],
  ['a slash in the text of another command', 'Bash', { command: 'cp a b; sed "s/x/y /" f && echo "/ "' }],
  ['a code comment with the word find', 'Bash', { command: "cat > x.ts <<'E'\n// does search still find the pages\nE" }],
  ['plain ls above it', 'Bash', { command: `ls ${up}` }],
  ['a neighbour with a longer name', 'Bash', { command: `cat ${dir}-old/x.md` }],
  ['one saved chat by name', 'Read', { file_path: join(homedir(), '.claude/projects/x/other.jsonl') }],
  ['brain search', 'Bash', { command: 'brain search "gym plan"' }],
  ['a doc that only names it', 'Edit', { file_path: join(cwd, 'doc.md'), new_string: `see ${dir}` }],
  ['a web search', 'WebSearch', { query: 'x' }],
];
for (const [name, tool, input, at] of free) ok(`free: ${name}`, !v(tool, input, cloud, at));
for (const [name, tool, input, at] of blocked) if (v(tool, input, local, at)) ok(`local chat may: ${name}`, false);
ok('a local chat may do all of it', !blocked.some(([, tool, input, at]) => v(tool, input, local, at)));
ok('the flag alone is not enough (cloud address)', !!v('Read', { file_path: join(dir, 'x.md') }, { PHOSPHOR_LOCAL_CHAT: '1' }));
ok('nor with another address', !!v('Read', { file_path: join(dir, 'x.md') }, { PHOSPHOR_LOCAL_CHAT: '1', ANTHROPIC_BASE_URL: 'https://api.anthropic.com' }));

// Gemini's reading tools come through as Read and Grep.
const agy = (name: string, args: object) => (asClaude(name, args) as [string, object][]).some(([t, i]) => v(t, i));
ok('Gemini view_file', agy('view_file', { AbsolutePath: join(dir, 'medical', 'a.md') }));
ok('Gemini list_dir', agy('list_dir', { DirectoryPath: dir }));
ok('Gemini grep_search above it', agy('grep_search', { SearchPath: up, Query: 'x' }));
ok('Gemini view_file of a normal file is free', !agy('view_file', { AbsolutePath: join(cwd, 'a.md') }));

// The program itself.
const run = (input: string, env = {}) => spawnSync('node', ['scripts/private-notes-hook.mjs', dir, marks], { input, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env } });
const call = JSON.stringify({ tool_name: 'Read', tool_input: { file_path: join(dir, 'x.md') }, cwd });
const a = run(call);
ok('exit 2 and the reason', a.status === 2 && /local model/.test(a.stderr));
ok('exit 0 for a local chat', run(call, local).status === 0);
ok('a broken call that names the folder is blocked', run('{"x": "secret-notes').status === 2);
ok('another broken call is not', run('{').status === 0);

rmSync(root, { recursive: true, force: true });
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
