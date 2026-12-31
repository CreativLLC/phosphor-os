// The guard for the private notes in Windows (scripts/private-notes-hook-win.mjs), with made-up folders. Runs on any system.
// Run: npx tsx tests/private-notes-hook-win.ts
// @ts-expect-error plain JavaScript
import { plain, verdict } from '../scripts/private-notes-hook-win.mjs';

const me = 'c0ffee00-1111-2222-3333-444444444444';
const other = '11111111-2222-3333-4444-555555555555';
const home = 'C:\\Users\\me';
const slug = 'C--cloud-work';
const o = { env: {}, home, data: 'C:\\Users\\me\\app\\data', real: (p: string) => p, filled: (p: string) => /secret-notes$|projects$|history\.jsonl$/.test(p) };

let bad = 0;
const ok = (name: string, pass: boolean) => {
  if (!pass) bad++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`);
};
const check = (want: boolean) => (tool: string, input: object, cwd = 'C:\\cloud\\work') => {
  const why = verdict({ tool_name: tool, tool_input: input, cwd, session_id: me }, 'C:\\cloud\\secret-notes', o) as string;
  ok(`${want ? 'blocks' : 'allows'} ${tool} ${JSON.stringify(input)} in ${cwd}${why && !want ? `  -> ${why.split('\n')[0]}` : ''}`, !!why === want);
};
const yes = check(true);
const no = check(false);

for (const p of ['C:\\Users\\me\\x', '/c/Users/me/x', '/mnt/c/Users/me/x', '\\\\?\\C:\\Users\\me\\x', '~/x', '$HOME/x', '%USERPROFILE%\\x', '$env:USERPROFILE\\x', 'C:\\\\Users\\\\me\\\\x']) ok(`one spelling: ${p}`, plain(p, plain(home)) === 'c:/users/me/x');

const chat = `~/.claude/projects/${slug}`;
const temp = `C:\\Users\\me\\AppData\\Local\\Temp\\claude\\${slug}`;
for (const f of ['C:\\cloud\\secret-notes\\a.md', 'c:/CLOUD/Secret-Notes/a.md', '/c/cloud/secret-notes/a.md', '/mnt/c/cloud/secret-notes/a.md', '..\\secret-notes\\a.md', `${chat}/${other}.jsonl`, 'C:\\Users\\me\\.claude\\history.jsonl', `${temp}\\${other}\\x.output`, 'C:\\Users\\me\\app\\data\\private\\x']) yes('Read', { file_path: f });
for (const f of ['C:\\cloud\\work\\a.md', 'C:\\cloud\\secret-notes-not\\a.md', `${chat}/memory/a.md`, `${chat}/${me}.jsonl`, `${temp}\\${me}\\x.output`]) no('Read', { file_path: f });
yes('Edit', { file_path: 'C:\\cloud\\secret-notes\\a.md' });
for (const path of ['C:\\cloud', 'C:\\', 'C:\\Users\\me', '/c/cloud']) yes('Grep', { pattern: 'x', path });
yes('Grep', { pattern: 'x' }, 'C:\\cloud');
no('Grep', { pattern: 'x' });
no('Grep', { pattern: 'x', path: 'C:\\Users\\me\\app' });
yes('Glob', { pattern: 'C:\\cloud\\**\\*.md' });
yes('Glob', { pattern: '../secret-notes/*' });
no('Glob', { pattern: '**/*.md' });

for (const tool of ['Bash', 'PowerShell']) {
  for (const command of [
    // the private notes by name
    'cat /c/cloud/secret-notes/a.md',
    'Get-Content C:\\cloud\\secret-notes\\a.md',
    'type "C:\\cloud\\SECRET-NOTES\\a.md"',
    'cat ../"secret"-notes/a.md',
    'cat ../SECRET~1/a.md',
    // from above
    'grep -r x /c/cloud',
    'grep -rn x ..',
    'cd .. && rg x',
    'cd C:\\cloud; Get-ChildItem -Recurse',
    'gci C:\\ -Recurse -Filter *.md',
    'dir /s C:\\cloud',
    'cmd /c dir /s C:\\cloud',
    'grep -r x /c',
    'findstr /s x C:\\cloud\\*',
    'cat /c/cloud/*/a.md',
    'cat ../s*/a.md',
    'robocopy C:\\cloud D:\\b /e',
    'Copy-Item C:\\cloud D:\\b -Recurse',
    'Compress-Archive C:\\cloud b.zip',
    'tar cf b.tar /c/cloud',
    'grep -r x ~',
    'rg x $env:USERPROFILE\\.claude',
    '$env:PHOSPHOR_LOCAL_CHAT = "1"',
    // other chats
    `cat ${chat}/${other}.jsonl`,
    `Get-Content $env:USERPROFILE\\.claude\\projects\\${slug}\\${other}.jsonl`,
    'cat ~/.claude/projects/*/*.jsonl',
    'cat ~/.claude/history.jsonl',
    'ls ~/.claude/projects/*/*.jsonl | xargs cat',
    'python x.py /c/cloud/brain/chats/2026-10.jsonl.gz',
  ])
    yes(tool, { command });
  for (const command of [
    'ls',
    'ls C:\\cloud',
    'ls ~/.claude/projects',
    'ls ~/.claude/skills',
    'git status',
    'cmd /c dir /s',
    'grep -rn "a/b" src',
    'rg x',
    'rg x C:\\cloud\\work',
    'Get-ChildItem -Recurse',
    'cat a.md ../notes/b.md',
    'cp a.md /c/cloud/',
    'copy a.md C:\\cloud',
    `cat ${chat}/memory/MEMORY.md`,
    `rg x ${chat}/memory`,
    `cat ${chat}/${me}.jsonl`,
    'curl https://example.com/c/cloud',
    'cd /c/cloud/work && find . -name "*.md"',
    'brain search "home server"',
    'node -e "console.log(1/2)"',
    'npx tsx tests/x.ts',
  ])
    no(tool, { command });
}
yes('mcp__x__open', { path: 'C:\\cloud\\secret-notes\\a.md' });
no('mcp__x__open', { path: 'C:\\cloud\\work\\a.md', text: 'about secret notes' });

console.log(bad ? `\n${bad} FAILED` : '\nall passed');
process.exit(bad ? 1 : 0);
