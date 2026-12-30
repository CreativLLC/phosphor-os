// The guard for the private notes and for other chats (scripts/private-notes-hook.mjs), with a made-up folder and home.
// Run: npx tsx tests/private-notes-hook.mts      HOOK=<file>: another copy of it
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'pnotes-'));
const home = join(root, 'home', 'me');
process.env.HOME = home; // before the hook looks for it
delete process.env.CLAUDE_CONFIG_DIR;
delete process.env.CODEX_HOME;
const HOOK = resolve(process.env.HOOK ?? 'scripts/private-notes-hook.mjs');
const { verdict } = await import(HOOK);
// @ts-expect-error plain JavaScript
const { asClaude } = await import('../scripts/agy-guards.mjs');

let bad = 0;
const ok = (name: string, pass: boolean) => {
  if (!pass) bad++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`);
};
const dir = join(root, 'cloud', 'secret-notes');
mkdirSync(join(dir, 'medical'), { recursive: true });
mkdirSync(join(root, 'cloud', 'work'), { recursive: true });
writeFileSync(join(dir, 'medical', 'a.md'), 'x');
symlinkSync(dir, join(root, 'cloud', 'work', 'link'));
const data = join(home, 'app', 'data');
const me = 'c0ffee00-1111-2222-3333-444444444444';
const other = '11111111-2222-3333-4444-555555555555';
const secret = '99999999-2222-3333-4444-555555555555';
const saved = join(home, '.claude', 'projects', '-work');
const vault = join(data, 'private', 'chats', 'aabbccddeeff');
for (const d of [join(saved, 'memory'), join(saved, me, 'subagents'), join(data, 'gpt-chats'), join(vault, 'claude'), join(home, '.codex', 'sessions', '2026'), join(home, '.gemini', 'antigravity-cli', 'brain', other), join(home, 'projects', 'x', 'src')]) mkdirSync(d, { recursive: true });
for (const id of [me, other]) writeFileSync(join(saved, `${id}.jsonl`), '');
symlinkSync(join(vault, 'claude', `${secret}.jsonl`), join(saved, `${secret}.jsonl`));

writeFileSync(join(home, '.claude', 'history.jsonl'), 'x');
writeFileSync(join(home, '.codex', 'sessions', '2026', 's.jsonl'), 'x');

const cwd = join(root, 'cloud', 'work');
const cloud = {};
const box = { PHOSPHOR_LOCAL_CHAT: '1', ANTHROPIC_BASE_URL: 'http://127.0.0.1:4322' };
const v = (tool_name: string, tool_input: object, env: object = cloud, at = cwd) =>
  verdict({ tool_name, tool_input, cwd: at, session_id: me, transcript_path: join(saved, `${me}.jsonl`) }, dir, env, data) as string;
const up = join(root, 'cloud');

type Case = [string, string, object, string?];
const blocked: Case[] = [
  ['Read a note', 'Read', { file_path: join(dir, 'medical', 'a.md') }],
  ['Read through ..', 'Read', { file_path: '../secret-notes/medical/a.md' }],
  ['Read through a link', 'Read', { file_path: join(cwd, 'link', 'medical', 'a.md') }],
  ['Read a note that is not there yet', 'Read', { file_path: join(dir, 'legal', 'new.md') }],
  ['Write a note', 'Write', { file_path: join(dir, 'x.md'), content: '' }],
  ['Edit a note', 'Edit', { file_path: join(dir, 'x.md') }],
  ['Grep in it', 'Grep', { pattern: 'x', path: dir }],
  ['Grep above it', 'Grep', { pattern: 'x', path: up }],
  ['cd to the home of saved chats, then a name', 'Bash', { command: 'cd ~/.claude && cat history.jsonl' }],
  ['the same in Monitor, which runs commands too', 'Monitor', { command: 'cd ~/.claude && tail -f history.jsonl' }],
  ['a note in Monitor', 'Monitor', { command: `cat ${join(dir, 'medical', 'a.md')}` }],
  ['cd, then a deep search in a folder by its name', 'Bash', { command: 'cd ~/.claude && grep -rn x projects' }],
  ['the same for Codex', 'Bash', { command: 'cd ~/.codex && rg --hidden x sessions' }],
  ['the same for the app data', 'Bash', { command: `cd ${data} && grep -r x private` }],
  ['names of saved chats, handed to cat', 'Bash', { command: 'ls ~/.claude/projects/-work/*.jsonl | xargs cat' }],
  ['the same in a loop', 'Bash', { command: 'ls ~/.claude/projects/-work/*.jsonl | while read f; do cat "$f"; done' }],
  ['a name with a star', 'Bash', { command: 'cd ~/.claude && cat hist*.jsonl' }],
  ['a deep search with no folder, its word is a folder here', 'Bash', { command: 'cd ~ && grep -rn "projects"' }],
  ['packed old chats with a star', 'Bash', { command: 'cd /x/brain/chats && zcat *.jsonl.gz' }],
  ['Grep in the folder of Codex', 'Grep', { pattern: 'x', path: join(home, '.codex') }],
  ['Grep in the folder of agy', 'Grep', { pattern: 'x', path: join(home, '.gemini', 'antigravity-cli') }],
  ['Grep in the app data', 'Grep', { pattern: 'x', path: data }],
  ['Grep in what all commands print', 'Grep', { pattern: 'x', path: `/tmp/claude-${process.getuid!()}/-work` }],
  ['Grep from a chat that runs above it', 'Grep', { pattern: 'x' }, up],
  ['Glob above it', 'Glob', { pattern: `${up}/**/*.md` }],
  ['Glob in it', 'Glob', { pattern: `${dir}/*` }],
  ['cat a note', 'Bash', { command: `cat ${dir}/medical/a.md` }],
  ['cd and a relative path', 'Bash', { command: 'cd .. && cat secret-notes/medical/a.md' }],
  ['a link to it by command', 'Bash', { command: 'cat link/medical/a.md' }],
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
  // Other chats.
  ['the saved text of another chat', 'Read', { file_path: join(saved, `${other}.jsonl`) }],
  ['the same with ~', 'Bash', { command: `tail -n 5 ~/.claude/projects/-work/${other}.jsonl` }],
  ['the same with $HOME', 'Bash', { command: `jq . "$HOME/.claude/projects/-work/${other}.jsonl"` }],
  ['after a cd', 'Bash', { command: `cd ~/.claude && cat projects/-work/${other}.jsonl` }],
  ['cd into the saved chats', 'Bash', { command: 'cd ~/.claude/projects/-work; cat *.jsonl' }],
  ['what a helper of another chat wrote', 'Read', { file_path: join(saved, other, 'subagents', 'a.jsonl') }],
  ['what a command of another chat printed', 'Bash', { command: `cat /tmp/claude-1000/-work/${other}/tasks/b1.output` }],
  ['the same with *', 'Bash', { command: 'cat /tmp/claude-1000/-work/*/tasks/b1.output' }],
  ['a saved chat that is a link to a PRIVATE one', 'Read', { file_path: join(saved, `${secret}.jsonl`) }],
  ['rg over all saved chats', 'Bash', { command: 'rg -l x ~/.claude/projects' }],
  ['find and xargs over them', 'Bash', { command: 'find ~/.claude/projects -name "*.jsonl" | xargs grep x' }],
  ['wildcard over saved chats', 'Bash', { command: 'grep x ~/.claude/projects/some-folder/*.jsonl' }],
  ['a python line that reads them', 'Bash', { command: `python3 -c "import glob,os; [open(f).read() for f in glob.glob(os.path.expanduser('~/.claude/projects/*/*.jsonl'))]"` }],
  ['a python heredoc that reads them', 'Bash', { command: "python3 - <<'E'\nimport os\np = os.path.join(home, '.claude/projects')\nE" }],
  ['a variable with the path', 'Bash', { command: 'P=~/.claude/projects/-work; cat $P/a.jsonl' }],
  ['grep -r over the home folder', 'Bash', { command: 'grep -rn "x" ~' }],
  ['grep -r in a chat that runs in the home folder', 'Bash', { command: 'grep -rn "x"' }, home],
  ['rg --hidden over ~/.claude', 'Bash', { command: 'cd ~/.claude && rg --hidden x' }],
  ['Grep over saved chats', 'Grep', { pattern: 'x', path: join(home, '.claude/projects') }],
  ['Grep over one folder of them', 'Grep', { pattern: 'x', path: saved }],
  ['Grep over the home folder', 'Grep', { pattern: 'x', path: home }],
  ['a GPT chat', 'Read', { file_path: join(data, 'gpt-chats', `${other}.json`) }],
  ['a chat that Codex saved', 'Bash', { command: `cat ~/.codex/sessions/2026/rollout-${other}.jsonl` }],
  ['a Gemini chat', 'Read', { file_path: join(home, '.gemini', 'antigravity-cli', 'brain', other, 'plan.md') }],
  ['packed old chats', 'Bash', { command: 'zcat second-brain/chats/*.jsonl.gz | head' }],
  ['the search index of old chats', 'Bash', { command: 'sqlite3 ~/.cache/second-brain/chats-1.sqlite "select 1"' }],
  ['a PRIVATE chat', 'Read', { file_path: join(vault, 'tab.json') }],
  ['also only its names', 'Bash', { command: `ls ${join(data, 'private', 'chats')}` }],
  ['grep -r over the folder that holds them', 'Bash', { command: 'grep -rn x .' }, join(home, 'app')],
  ['a path given to a tool of the app', 'mcp__phosphor__ask_local', { files: [join(saved, `${other}.jsonl`)] }],
];
for (const [name, tool, input, at] of blocked) ok(`blocked: ${name}`, !!v(tool, input, cloud, at));

const free: Case[] = [
  ['Grep above the app data (git ignores that folder)', 'Grep', { pattern: 'x', path: join(home, 'app') }],
  ['a description that names a saved chat', 'Bash', { command: 'ls -la', description: `Look at ~/.claude/projects/-work/${other}.jsonl` }],
  ['a / in the words to look for', 'Bash', { command: 'rg "a / b" src/' }],
  ['names of saved chats, only the names', 'Bash', { command: 'ls -t ~/.claude/projects/-work/*.jsonl | head -1 | xargs basename' }],
  ['the word to look for is a folder here', 'Bash', { command: 'cd ~/app && grep -rn "data" web/' }],
  ['a word of the text is a folder here', 'Bash', { command: 'cd ~/app && grep -rn "the data folder" web/' }],
  ['a folder that is left out', 'Bash', { command: 'cd ~/app && grep -rn --exclude-dir=data --exclude-dir data x web/' }],
  ['a star for other files', 'Bash', { command: 'cd ~/.claude && cat set*.json' }],
  ['a word that is no file here', 'Bash', { command: 'cd ~/projects/x && grep -rn private src' }],
  ['Read a normal file', 'Read', { file_path: join(cwd, 'a.md') }],
  ['Grep in the project', 'Grep', { pattern: 'x', path: cwd }],
  ['rg in the project', 'Bash', { command: `rg -n "x" ${cwd}` }],
  ['rg with no path in the project', 'Bash', { command: 'rg x' }],
  ['two spaces are no root folder', 'Bash', { command: 'find .  -name "a b"  | head' }],
  ['a slash in the text of another command', 'Bash', { command: 'cp a b; sed "s/x/y /" f && echo "/ "' }],
  ['a code comment with the word find', 'Bash', { command: "cat > x.ts <<'E'\n// does search still find the pages\nE" }],
  ['plain ls above it', 'Bash', { command: `ls ${up}` }],
  ['a neighbour with a longer name', 'Bash', { command: `cat ${dir}-old/x.md` }],
  ['its own saved text', 'Read', { file_path: join(saved, `${me}.jsonl`) }],
  ['its own, by command', 'Bash', { command: `grep -c x ~/.claude/projects/-work/${me}.jsonl` }],
  ['what its own helper wrote', 'Read', { file_path: join(saved, me, 'subagents', 'a.jsonl') }],
  ['what its own command printed', 'Read', { file_path: `/tmp/claude-1000/-work/${me}/tasks/b1.output` }],
  ['a skill that Claude Code unpacked', 'Read', { file_path: '/tmp/claude-1000/bundled-skills/2.1/ab/SKILL.md' }],
  ['a memory note', 'Read', { file_path: join(saved, 'memory', 'a.md') }],
  ['a new memory note', 'Write', { file_path: join(saved, 'memory', 'b.md'), content: '' }],
  ['cd to the memory folder', 'Bash', { command: 'cd ~/.claude/projects/-work/memory && cat *.md' }],
  ['grep over the memory of all projects', 'Bash', { command: 'grep -l x ~/.claude/projects/*/memory/*.md' }],
  ['names of saved chats', 'Bash', { command: 'ls -la ~/.claude/projects/-work | head' }],
  ['find by name in the home folder', 'Bash', { command: 'find ~ -maxdepth 3 -name "*.blend"' }],
  ['plain rg in the home folder (leaves hidden folders out)', 'Bash', { command: 'rg -l x ~' }],
  ['grep -r in a folder right here', 'Bash', { command: 'grep -rn "x" projects' }, home],
  ['grep -r in a folder further in', 'Bash', { command: 'grep -rn "/api" projects/x/src' }, home],
  ['a slash and a ~ in a pattern', 'Bash', { command: `grep -rnE "#a ~|x, //|/[^/ ]*y" projects/x | sed 's/a, //' | sort -rn` }, home],
  ['find and xargs in a project', 'Bash', { command: "cd projects/x && find . -iname '*.png' | xargs -d '\\n' file | sed 's/PNG image data, //'" }, home],
  ['a picture that Gemini made', 'Bash', { command: `cp ~/.gemini/antigravity-cli/brain/${other}/fox.jpg .` }],
  ['a doc that names the place', 'Bash', { command: "cat > d.md <<'E'\nChats are in ~/.claude/projects/x/y.jsonl\nE\ngit commit -m 'hide ~/.claude/projects'" }],
  ['a chats folder of another program', 'Bash', { command: 'cat src/chats/list.ts' }],
  ['brain search', 'Bash', { command: 'brain search "gym plan"' }],
  ['a doc that only names it', 'Edit', { file_path: join(cwd, 'doc.md'), new_string: `see ${dir}` }],
  ['a web search', 'WebSearch', { query: 'x' }],
];
for (const [name, tool, input, at] of free) ok(`free: ${name}`, !v(tool, input, cloud, at));
ok('a PRIVATE chat is not stopped here: it has its box', !blocked.some(([, tool, input, at]) => v(tool, input, box, at)));
ok('the flag alone is not enough (cloud address)', !!v('Read', { file_path: join(dir, 'x.md') }, { PHOSPHOR_LOCAL_CHAT: '1' }));
ok('nor with another address', !!v('Read', { file_path: join(dir, 'x.md') }, { PHOSPHOR_LOCAL_CHAT: '1', ANTHROPIC_BASE_URL: 'https://api.anthropic.com' }));

// In the cover (server/cover.ts) the private folder is empty: a wide search there finds nothing, so it may run.
const emptied = join(root, 'cloud2', 'secret-notes');
mkdirSync(emptied, { recursive: true });
const inCover = (tool_name: string, tool_input: object) => verdict({ tool_name, tool_input, cwd, session_id: me }, emptied, cloud, data) as string;
ok('empty folder: a search above it is free', !inCover('Grep', { pattern: 'x', path: join(root, 'cloud2') }) && !inCover('Bash', { command: `rg x ${join(root, 'cloud2')}` }));
ok('empty folder: to open it is still blocked, with the reason', /PRIVATE CHAT/.test(inCover('Read', { file_path: join(emptied, 'a.md') })) && !!inCover('Bash', { command: `ls ${emptied}` }));
ok('no private folder set: other chats are still closed', !!verdict({ tool_name: 'Read', tool_input: { file_path: join(saved, `${other}.jsonl`) }, cwd, session_id: me }, '', cloud, data));
ok('no private folder set: normal work is free', !verdict({ tool_name: 'Bash', tool_input: { command: 'rg x' }, cwd, session_id: me }, '', cloud, data));
ok('a call without a session id opens no saved chat', !!verdict({ tool_name: 'Read', tool_input: { file_path: join(saved, `${me}.jsonl`) }, cwd }, dir, cloud, data));

// Gemini's reading tools come through as Read and Grep.
const agy = (name: string, args: object) => (asClaude(name, args) as [string, object][]).some(([t, i]) => v(t, i));
ok('Gemini view_file', agy('view_file', { AbsolutePath: join(dir, 'medical', 'a.md') }));
ok('Gemini list_dir', agy('list_dir', { DirectoryPath: dir }));
ok('Gemini grep_search above it', agy('grep_search', { SearchPath: up, Query: 'x' }));
ok('Gemini view_file of a normal file is free', !agy('view_file', { AbsolutePath: join(cwd, 'a.md') }));

// The program itself.
const run = (input: string, env = {}) => spawnSync('node', [HOOK, dir], { input, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: home, ...env } });
const call = JSON.stringify({ tool_name: 'Read', tool_input: { file_path: join(dir, 'x.md') }, cwd });
const a = run(call);
ok('exit 2 and the reason', a.status === 2 && /PRIVATE CHAT/.test(a.stderr));
ok('exit 0 for a PRIVATE chat', run(call, box).status === 0);
ok('a broken call that names the folder is blocked', run('{"x": "secret-notes').status === 2);
ok('so is one that names saved chats', run('{"x": "~/.claude/projects/').status === 2);
ok('another broken call is not', run('{').status === 0);

rmSync(root, { recursive: true, force: true });
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
