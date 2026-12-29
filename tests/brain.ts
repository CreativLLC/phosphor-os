// SECOND BRAIN and PRIVATE NOTES in the app (server/brain.ts): hints in a message and back out of a saved chat, the
// marks of local and PRIVATE chats. Temp folders only. (What a PRIVATE chat can reach: tests/privatechat.ts.)
// Run: npx tsx tests/brain.ts
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

// ---------------------------------------------------------------- the tools: who counts as PRIVATE
type Seen = { args: string[]; flag: string | null; url: string | null };
const cloud = JSON.parse(await b.searchNotes('--json x')) as Seen;
ok('a cloud chat searches without the flag; words cannot become options', cloud.flag === null && cloud.args.join('|') === 'search|-n|8|--|--json x', JSON.stringify(cloud));
const local = JSON.parse(await b.readNote('p', 5, 'http://127.0.0.1:4322')) as Seen;
ok('a PRIVATE chat has flag and address', local.flag === '1' && local.url === 'http://127.0.0.1:4322' && local.args.join('|') === 'read|--from|5|--|p', JSON.stringify(local));
ok('the help tells a normal chat to send the user to a PRIVATE chat', /only a PRIVATE chat/.test(b.brainHelp(false)) && !/may also read/.test(b.brainHelp(false)));
ok('only a PRIVATE chat hears about the list of old private notes', /old_private_notes/.test(b.brainHelp(true)) && !/old_private_notes/.test(b.brainHelp(false)));
ok('and that it may read them', b.brainHelp(true).includes(join(secret, 'INDEX.md')));
ok('nobody is told about old chats', !/chat:/.test(b.brainHelp(true) + b.brainHelp(false)));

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
ok('the private ones by name', new b.ChatMarks(file).privates().join() === 'b');
writeFileSync(file, '{ broken');
ok('a broken file: the copy beside it counts, and mends it', new b.ChatMarks(file).get('b') === 'private' && JSON.parse(readFileSync(file, 'utf8')).b === 'private');
rmSync(file);
ok('a lost file: the same', new b.ChatMarks(file).get('b') === 'private');
ok('the folder in the job of a helper is seen', b.namesPrivate({ file_path: join(secret, 'x.md') }) && b.namesPrivate(`1. x\n   ${secret}/medical/x.md`) && !b.namesPrivate({ file_path: '/tmp/x' }));

// ---------------------------------------------------------------- health
const sick = [{ id: 'stopped', title: 'a', text: 'b' }];
const h1 = b.newProblems(sick, {}, 1000);
const h2 = b.newProblems(sick, h1.told, 3600_000);
const h3 = b.newProblems(sick, h2.told, 4 * 24 * 3600_000);
ok('a problem is told once, then again after three days, and a solved one is forgotten', h1.tell.length === 1 && h2.tell.length === 0 && h3.tell.length === 1 && Object.keys(b.newProblems([], h3.told).told).length === 0);

rmSync(root, { recursive: true, force: true });
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
