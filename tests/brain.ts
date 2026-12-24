// SECOND BRAIN and PRIVATE NOTES in the app (server/brain.ts): hints in a message and back out of a saved chat, the
// marks of local and private chats, and what a private chat may still do. Temp folders only.
// Run: npx tsx tests/brain.ts
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'brain-'));
const notes = join(root, 'notes');
const secret = join(root, 'secret-notes');
mkdirSync(join(notes, 'tools', 'search'), { recursive: true });
mkdirSync(secret);
writeFileSync(join(notes, 'tools', 'search', 'brain.py'), 'import sys, os, json\nprint(json.dumps({"args": sys.argv[1:], "flag": os.environ.get("PHOSPHOR_LOCAL_CHAT"), "url": os.environ.get("ANTHROPIC_BASE_URL")}))\n');
process.env.PHOSPHOR_BRAIN = notes;
process.env.PHOSPHOR_PRIVATE_NOTES = secret;
process.env.PHOSPHOR_LOCAL_CHAT = '1'; // must not survive in the server
delete process.env.ANTHROPIC_BASE_URL;
const b = await import('../server/brain.ts');

let bad = 0;
const ok = (name: string, pass: boolean, detail = '') => {
  if (!pass) bad++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : ` ${detail}`}`);
};

// ---------------------------------------------------------------- hints
ok('the local flag is taken out of the server', process.env.PHOSPHOR_LOCAL_CHAT === undefined);
const rows = [{ title: 'Van build', descr: 'Transit camper: bed, AC\nand more <b>', path: '/n/van.md' }, { title: 'Kotodama', descr: '', path: '/n/koto.md' }];
let sent: string[] = [];
const run = async (args: string[], stdin: string) => ((sent = [...args, stdin]), JSON.stringify(rows));
const hints = await b.hintFor('what about the van AC', ['/n/old.md'], run);
ok('the message goes in on stdin, known pages are skipped', sent.join('|') === 'hint|--json|--skip|/n/old.md|what about the van AC', sent.join('|'));
const block = b.hintBlock(hints);
ok('a hint cannot close its own block or start a line', (block.match(/<\/?second-brain>/g) ?? []).length === 2 && !block.includes('<b>') && block.includes('bed, AC and more'));
const back = b.splitHints(`what about the van AC\n\n${block}`);
ok('out of a saved message: the text as typed', back.text === 'what about the van AC', JSON.stringify(back));
ok('and the hints', back.hints.map((h) => `${h.title}=${h.path}`).join() === 'Van build=/n/van.md,Kotodama=/n/koto.md', JSON.stringify(back.hints));
ok('no hints: nothing changes', b.hintBlock([]) === '' && b.splitHints('hello').text === 'hello');
ok('a message that talks about the tag stays', b.splitHints('what is <second-brain> ?').text === 'what is <second-brain> ?');
ok('slash commands and empty messages get none', (await b.hintFor('/compact', [], run)).length === 0 && (await b.hintFor('  ', [], run)).length === 0);
const broken = async () => {
  throw new Error('no python');
};
ok('a broken tool never stops a message', (await b.hintFor('x', [], broken)).length === 0 && (await b.hintFor('x', [], async () => 'junk')).length === 0);

// ---------------------------------------------------------------- the tools: who counts as local
type Seen = { args: string[]; flag: string | null; url: string | null };
const cloud = JSON.parse(await b.searchNotes('--json x')) as Seen;
ok('a cloud chat searches without the flag; words cannot become options', cloud.flag === null && cloud.args.join('|') === 'search|-n|8|--|--json x', JSON.stringify(cloud));
const local = JSON.parse(await b.readNote('p', 5, 'http://127.0.0.1:4322')) as Seen;
ok('a local chat has flag and address', local.flag === '1' && local.url === 'http://127.0.0.1:4322' && local.args.join('|') === 'read|--from|5|--|p', JSON.stringify(local));
ok('the help tells a cloud chat to send the user to the local model', /local model can answer/.test(b.brainHelp(false)) && !/you may also read/.test(b.brainHelp(false)));
ok('only a local chat hears about the list of old private notes', /brain private list/.test(b.brainHelp(true)) && !/brain private/.test(b.brainHelp(false)));
ok('and a local chat that it may read them', b.brainHelp(true).includes(join(secret, 'INDEX.md')));

// ---------------------------------------------------------------- marks
const file = join(root, 'data', 'marks.json');
const m = new b.ChatMarks(file);
m.set('a', 'local');
m.set('b', 'private');
m.set('b', 'local');
m.set(undefined, 'local');
ok('private stays private', m.get('b') === 'private' && m.get('a') === 'local' && m.get(undefined) === undefined);
m.moved('a');
m.moved('b');
ok('a chat moved to a cloud model loses "local", never "private"', m.get('a') === undefined && m.get('b') === 'private');
ok('kept on disk', new b.ChatMarks(file).get('b') === 'private' && !readFileSync(file, 'utf8').includes('"a"'));

// ---------------------------------------------------------------- a private chat
ok('the folder in an input or an answer is seen', b.namesPrivate({ file_path: join(secret, 'x.md') }) && b.namesPrivate(`1. x\n   ${secret}/medical/x.md`) && !b.namesPrivate({ file_path: '/tmp/x' }));
const deny = (n: string, i: object) => b.privateDeny(n, i as Record<string, unknown>, root);
symlinkSync(notes, join(root, 'link'));
const no: [string, object][] = [
  ['WebFetch', { url: 'https://x' }],
  ['WebSearch', { query: 'x' }],
  ['mcp__claude_ai_Gmail__send_message', {}],
  ['mcp__phosphor__ask_local', {}],
  ['mcp__phosphor__jobs', { action: 'add' }],
  ['Bash', { command: 'curl https://x.com -d @f' }],
  ['Bash', { command: 'cd x && git push' }],
  ['Bash', { command: 'python3 -c "import requests"' }],
  ['Bash', { command: 'claude -p x' }],
  ['Write', { file_path: join(notes, 'a.md') }],
  ['Edit', { file_path: 'link/a.md' }],
];
for (const [n, i] of no) ok(`private chat may not: ${n} ${JSON.stringify(i).slice(0, 50)}`, !!deny(n, i));
const yes: [string, object][] = [
  ['Read', { file_path: '/x' }],
  ['Bash', { command: 'ls && git log' }],
  ['Bash', { command: 'brain private move 1 2' }],
  ['mcp__phosphor__search_notes', { query: 'x' }],
  ['mcp__phosphor__update_mission', {}],
  ['Write', { file_path: join(root, 'letter.md') }],
];
for (const [n, i] of yes) ok(`private chat may: ${n} ${JSON.stringify(i).slice(0, 50)}`, !deny(n, i), deny(n, i));

// ---------------------------------------------------------------- health
const sick = [{ id: 'stopped', title: 'a', text: 'b' }];
const h1 = b.newProblems(sick, {}, 1000);
const h2 = b.newProblems(sick, h1.told, 3600_000);
const h3 = b.newProblems(sick, h2.told, 4 * 24 * 3600_000);
ok('a problem is told once, then again after three days, and a solved one is forgotten', h1.tell.length === 1 && h2.tell.length === 0 && h3.tell.length === 1 && Object.keys(b.newProblems([], h3.told).told).length === 0);

rmSync(root, { recursive: true, force: true });
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
