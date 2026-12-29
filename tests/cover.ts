// THE COVER (server/cover.ts): what programs under it see, with made-up folders. How it works in chats: tests/privatechat.ts.
// Run: npx tsx tests/cover.ts
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'cover-'));
const home = join(root, 'home');
const secret = join(root, 'cloud', 'vault-notes');
const notes = join(root, 'notes');
process.env.HOME = home;
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME']) delete process.env[k];
const put = (path: string, text: string) => (mkdirSync(join(path, '..'), { recursive: true }), writeFileSync(path, text));
put(join(secret, 'a.md'), 'PLUM');
put(join(notes, 'tools', 'search', 'brain.py'), '');
put(join(notes, 'page.md'), 'PAGE');
put(join(notes, 'chats', 'x.jsonl.gz'), 'PACKED');
put(join(home, '.claude', 'projects', '-w', 'c.jsonl'), 'CLAUDE-CHAT');
put(join(home, '.claude', 'projects', '-w', 'memory', 'm.md'), 'MEMORY');
put(join(home, '.codex', 'sessions', 's.jsonl'), 'CODEX-CHAT');
put(join(home, '.codex', 'archived_sessions', 'a.jsonl'), 'CODEX-CHAT');
put(join(home, '.claude', 'history.jsonl'), 'CLAUDE-CHAT');
put(join(home, '.claude', 'file-history', 's', 'f@v1'), 'CLAUDE-CHAT');
put(join(home, '.gemini', 'antigravity-cli', 'implicit', 'i.pb'), 'GEMINI-CHAT');
put(join(home, '.gemini', 'antigravity-cli', 'brain', 'b', 'p.md'), 'GEMINI-CHAT');
put(join(home, '.cache', 'second-brain', 'chats-1.sqlite'), 'INDEX');
symlinkSync(join(root, 'cloud'), join(root, 'link')); // the private folder through a link
process.env.PHOSPHOR_BRAIN = notes;
process.env.PHOSPHOR_PRIVATE_NOTES = join(root, 'link', 'vault-notes');
const { cover, coverArgs, coverReady, covered, passSignals, savedChat } = await import('../server/cover.ts');
type Maker = Parameters<typeof coverArgs>[0];

let bad = 0;
const ok = (name: string, pass: boolean, detail: unknown = '') => {
  if (!pass) bad++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `   ${String(detail).slice(0, 400)}`}`);
};

if (!coverReady()) console.log('SKIP: bubblewrap does not work here');
else {
  const all = `cat $(find ${root} -type f) 2>/dev/null; echo; echo END`;
  const see = (maker: Maker, cmd = all, o = {}) => {
    const [bin, args] = covered(maker, 'bash', ['-c', cmd], { cwd: root, ...o });
    return spawnSync(bin, args, { encoding: 'utf8' }).stdout;
  };
  const claude = see('claude');
  ok('nobody sees the private notes, packed chats or their index', (['claude', 'gpt', 'gemini', 'hermes'] as const).every((m) => /END/.test(see(m)) && !/PLUM|PACKED|INDEX/.test(see(m))), claude);
  ok('the shared notes are there for all', (['claude', 'gpt', 'gemini', 'hermes'] as const).every((m) => see(m).includes('PAGE')));
  ok('Claude: its own chats, not those of GPT and Gemini', claude.includes('CLAUDE-CHAT') && !/CODEX-CHAT|GEMINI-CHAT/.test(claude), claude);
  ok('GPT: its own chats, and the memory notes of Claude but not its chats', /CODEX-CHAT/.test(see('gpt')) && /MEMORY/.test(see('gpt')) && !/CLAUDE-CHAT|GEMINI-CHAT/.test(see('gpt')), see('gpt'));
  ok('Gemini: the same for its own', /GEMINI-CHAT/.test(see('gemini')) && !/CLAUDE-CHAT|CODEX-CHAT/.test(see('gemini')), see('gemini'));
  ok('the path through a link is empty too', see('claude', `ls -A ${root}/link/vault-notes | wc -l; ls -A ${secret} | wc -l`).trim() === '0\n0');
  see('claude', `echo x > ${secret}/b.md; echo y > ${root}/out.txt; echo z > ${home}/.claude/projects/-w/memory/n.md`);
  ok('a write in the private folder goes nowhere, any other write counts', !existsSync(join(secret, 'b.md')) && existsSync(join(root, 'out.txt')));
  see('gpt', `echo z > ${home}/.claude/projects/-w/memory/g.md`);
  ok('memory notes can be written by all', existsSync(join(home, '.claude', 'projects', '-w', 'memory', 'g.md')));
  mkdirSync(join(root, 'ro'));
  const ro = { readOnly: [join(root, 'ro')] };
  see('gemini', `echo x > ${root}/ro/x; echo y > ${root}/rw.txt`, ro);
  ok('read-only folders for ASK FIRST', !existsSync(join(root, 'ro', 'x')) && existsSync(join(root, 'rw.txt')));
  const inRo = coverArgs('gemini', { cwd: root, readOnly: [root] })!;
  const hiddenStill = spawnSync(cover.bin, [...inRo, 'bash', '-c', all], { encoding: 'utf8' }).stdout;
  ok('a read-only folder above the private one does not bring it back', !/PLUM/.test(hiddenStill), hiddenStill);
  ok('it says that it is there', see('claude', 'echo $PHOSPHOR_COVER').trim() === '1');

  // A stop reaches the program itself, so it can save its chat first.
  const saved = join(root, 'saved.txt');
  const [bin, args] = covered('claude', 'bash', ['-c', `trap 'echo saved > ${saved}; exit 0' TERM; echo ready; while :; do sleep 0.05; done`], { cwd: root });
  const p = passSignals(spawn(bin, args, { stdio: ['ignore', 'pipe', 'ignore'] }));
  await new Promise((r) => p.stdout!.once('data', r));
  p.kill('SIGTERM');
  const code = await new Promise((r) => p.once('exit', r));
  ok('SIGTERM goes to the program, which ends in its own way', code === 0 && existsSync(saved) && readFileSync(saved, 'utf8') === 'saved\n', code);
  const [b2, a2] = covered('claude', 'bash', ['-c', 'trap "" TERM; echo ready; sleep 30'], { cwd: root });
  const q = passSignals(spawn(b2, a2, { stdio: ['ignore', 'pipe', 'ignore'] }));
  await new Promise((r) => q.stdout!.once('data', r));
  q.kill('SIGKILL');
  await new Promise((r) => q.once('exit', r));
  ok('SIGKILL ends both', true);
  // A box with process numbers of its own (PRIVATE chats): the program is one step further in.
  const deep = passSignals(spawn(cover.bin, ['--dev-bind', '/', '/', '--proc', '/proc', '--die-with-parent', '--unshare-pid', '--', 'bash', '-c', 'trap "exit 7" TERM; echo ready; while :; do sleep 0.05; done'], { stdio: ['ignore', 'pipe', 'ignore'] }));
  await new Promise((r) => deep.stdout!.once('data', r));
  deep.kill('SIGTERM');
  const late = setTimeout(() => deep.kill('SIGKILL'), 4000);
  ok('SIGTERM reaches the program in a closed box too', (await new Promise((r) => deep.once('exit', r))) === 7);
  clearTimeout(late);
  const none = spawn(...covered('gpt', join(home, 'no-such-program'), [], { cwd: root }));
  put(join(root, 'bin', 'tool'), '#!/bin/sh\necho $PHOSPHOR_COVER');
  chmodSync(join(root, 'bin', 'tool'), 0o755);
  ok('a program by a relative path, or in another PATH, has the cover too', covered('claude', './bin/tool', [], { cwd: root })[0] === cover.bin && covered('claude', 'tool', [], { cwd: root, path: join(root, 'bin') })[0] === cover.bin && covered('claude', join(root, 'bin'), [], { cwd: root })[0] !== cover.bin);
  ok('a program that is not there: the plain error', (await new Promise<NodeJS.ErrnoException>((r) => none.once('error', r))).code === 'ENOENT');
}

// Without bubblewrap a program gets its signals itself, not its first child.
const plain = passSignals(spawn('bash', ['-c', 'sleep 30 & trap "kill %1; exit 5" TERM; echo ready; wait'], { stdio: ['ignore', 'pipe', 'ignore'] }));
await new Promise((r) => plain.stdout!.once('data', r));
plain.kill('SIGTERM');
ok('no bubblewrap: the signal goes to the program', (await new Promise((r) => plain.once('exit', r))) === 5);
ok('what the server reads for a chat: no saved chats and nothing private', [join(home, '.claude', 'projects', '-w', 'c.jsonl'), join(home, '.codex', 'sessions', 's.jsonl'), join(secret, 'a.md'), join(root, 'link', 'vault-notes', 'a.md'), join(notes, 'chats', 'x.jsonl.gz')].every(savedChat) && ![join(home, '.claude', 'projects', '-w', 'memory', 'm.md'), join(notes, 'page.md'), join(root, 'x')].some(savedChat));

cover.bin = '/nonexistent/bwrap';
ok('no bubblewrap: the command as it is', !coverReady() && coverArgs('claude', { cwd: root }) === null && covered('gpt', 'codex', ['x'], { cwd: root }).flat().join() === 'codex,x');

rmSync(root, { recursive: true, force: true });
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exitCode = bad ? 1 : 0;
