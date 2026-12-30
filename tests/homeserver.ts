// The home server and Plex for PRIVATE chats (server/homeserver.ts, scripts/home-server-setup.mjs). Nothing real is
// reached: `ssh` is a made-up one that runs the script on this PC in bubblewrap with a made-up /mnt, Plex is a small
// server here, and the app is a copy with a made-up model (tests/fixtures/testapp.ts). About a minute.
// Run: npx tsx tests/homeserver.ts      ALL=1: also the checks that pass
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fakeModel, TestApp, until, wait } from './fixtures/testapp.ts';

let bad = 0;
let count = 0;
const ok = (name: string, pass: boolean, detail: unknown = '') => {
  count++;
  if (!pass) bad++;
  if (!pass || process.env.ALL) console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `   ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 900)}`);
};
const REPO = resolve(import.meta.dirname, '..');
const read = (p: string) => (existsSync(p) ? readFileSync(p, 'utf8') : '');

// ---------------------------------------------------------------- the rules, only read
const { actsOnApp, changes, homeServerOf, never, noScreen, onlyLooks, pathsIn, planChange, planPlex, plexBefore, read: readCommand, small, smallPlex } = await import('../server/homeserver.ts');
const cases = JSON.parse(readFileSync(join(REPO, 'tests/fixtures/homeserver-cases.json'), 'utf8')) as { looks: string[]; changes: string[]; nevers: string[]; allowed: string[]; alone: string[]; card: string[]; paths: [string, string[]][] };
for (const c of cases.looks) ok(`only looks: ${c}`, onlyLooks(c));
for (const c of cases.changes) ok(`does not only look: ${c}`, !onlyLooks(c));
for (const c of cases.nevers) ok(`never: ${c}`, !!never(c));
for (const c of cases.allowed) ok(`may be asked: ${c}`, !never(c), never(c));
for (const [c, want] of cases.paths) ok(`paths in: ${c}`, JSON.stringify(pathsIn(c)) === JSON.stringify(want), pathsIn(c));
for (const c of cases.alone) ok(`no card: ${c}`, !!small(c) && !never(c));
for (const c of cases.card) ok(`a card: ${c}`, !small(c), small(c));
for (const [c, run, over, check] of [
  ["cat > \"/mnt/user/appdata/x/a b\" <<'EOF'\na $HOME 'q'\nEOF", "printf %s 'a $HOME '\\''q'\\''\n' > '/mnt/user/appdata/x/a b'", ['o/mnt/user/appdata/x/a b'], []],
  ['mv /mnt/user/appdata/x/a /mnt/user/appdata/x/b', "'mv' '/mnt/user/appdata/x/a' '/mnt/user/appdata/x/b'", ['f/mnt/user/appdata/x/b', 'o/mnt/user/appdata/x/b/a'], ['/mnt/user/appdata/x/a']],
  ['mv /mnt/user/appdata/x/a /mnt/user/appdata/x/b; mv /mnt/user/appdata/x/c /mnt/user/appdata/x/b', "'mv' '/mnt/user/appdata/x/a' '/mnt/user/appdata/x/b' ; 'mv' '/mnt/user/appdata/x/c' '/mnt/user/appdata/x/b'", ['f/mnt/user/appdata/x/b', 'o/mnt/user/appdata/x/b/a', 'f/mnt/user/appdata/x/b', 'o/mnt/user/appdata/x/b/c', 'o/mnt/user/appdata/x/a', 'o/mnt/user/appdata/x/c'], []],
  ['docker stop x && echo a>/mnt/user/appdata/x/a && docker start x', "'docker' 'stop' 'x' && 'echo' 'a' > '/mnt/user/appdata/x/a' && 'docker' 'start' 'x'", ['o/mnt/user/appdata/x/a'], []],
  ['cp -r /mnt/user/appdata/y/a /mnt/user/appdata/x', "'cp' '-r' '/mnt/user/appdata/y/a' '/mnt/user/appdata/x'", ['f/mnt/user/appdata/x', 'r/mnt/user/appdata/x/a'], ['/mnt/user/appdata/y/a']],
  ['echo "a > b" 2>&1 >> /mnt/user/appdata/x/a', "'echo' 'a > b' 2>&1 >> '/mnt/user/appdata/x/a'", ['o/mnt/user/appdata/x/a'], []],
] as [string, string, string[], string[]][])
  ok(`with no card it runs as: ${c}`, JSON.stringify(small(c)) === JSON.stringify({ run, over, check }), small(c));
for (const [m, path, want] of [
  ['PUT', '/library/sections/1/all?type=1&id=5&title.value=a&title.locked=1&genre[0].tag.tag=b&genre[].tag.tag-=c', true],
  ['PUT', '/library/metadata/5?summary.value=a', true],
  ['POST', '/library/metadata/5/posters', true],
  ['PUT', '/library/metadata/5/poster?url=upload%3A%2F%2Fposters%2Fab12', true],
  ['PUT', '/library/sections/1/all?type=1&title.value=a', false],
  ['PUT', '/library/sections/1/all?type=1&id=5,6&title.value=a', false],
  ['PUT', '/library/sections/1/all?type=1&id=5&id=6&title.value=a', false],
  ['PUT', '/library/sections/1/all?type=1&id=5&title.value=a&x=1', false],
  ['PUT', '/library/sections/1?name.value=a', false],
  ['PUT', '/library/metadata/5/merge?ids=6', false],
  ['PUT', '/library/metadata/5/refresh', false],
  ['PUT', '/:/prefs?a.value=1', false],
  ['POST', '/library/metadata/5/posters?url=http%3A%2F%2Fexample.com%2Fa', false],
  ['PUT', '/library/metadata/5/poster?url=http%3A%2F%2Fexample.com%2Fa', false],
  ['POST', '/library/metadata/5?title.value=a', false],
] as [string, string, boolean][])
  ok(`Plex, no card: ${m} ${path}: ${want}`, smallPlex(planPlex('http://10.0.0.9:32400', m, path).url, m) === want);
ok('starts an app', actsOnApp('docker restart x') && actsOnApp('uptime; docker container stop x') && !actsOnApp('docker ps'));
const refused = (f: () => unknown) => {
  try {
    f();
    return '';
  } catch (e) {
    return (e as Error).message;
  }
};
ok('a hidden letter is refused', !!refused(() => planChange('touch /mnt/user/appdata/x/a\u202e')));
ok('a very long command is refused', !!refused(() => planChange(`touch /mnt/user/appdata/x/a ${' '.repeat(5000)}; rm /mnt/user/appdata/x/b`)));
// The command that runs is built from the words that were checked.
for (const [c, run] of [
  ['docker logs --tail 5 x 2>&1 | grep -i "a b" && ls', "'docker' 'logs' '--tail' '5' 'x' 2>&1 | 'grep' '-i' 'a b' && 'ls'"],
  ["ls /mnt/*/a[1-3]?.log '*' 2>/dev/null; ls *", "'ls' '/mnt/'*'/a'[1-3]?'.log' '*' 2>/dev/null ; 'ls' ./*"],
  ["grep --include=*.log -e 'it'\\''s' /a", "'grep' '--include=*.log' '-e' 'it'\\''s' '/a'"],
  ["find /a ''* -name *.xml; cat ''*; cat '-'*", "'find' '/a' ./''* '-name' '*.xml' ; 'cat' ./''* ; 'cat' '-*'"],
  ['cd /mnt/user/a && grep 404 *.log', "'cd' '/mnt/user/a' && 'grep' '404' ./*'.log'"],
  ['grep -C 2 [0-9] /mnt/user/a/*.log', "'grep' '-C' '2' '[0-9]' '/mnt/user/a/'*'.log'"],
  ['grep -e a* b*', "'grep' '-e' 'a*' 'b'*"],
  ['docker exec r[am]* echo -rf /config/*', "'docker' 'exec' 'r[am]*' 'echo' '-rf' '/config/*'"],
  ['echo a\nls || uptime', "'echo' 'a'\n 'ls' || 'uptime'"],
] as [string, string][])
  ok(`runs as: ${c}`, readCommand(c)?.run === run, readCommand(c)?.run);
ok('docker exec: no screen', noScreen('docker exec -it x ls; ls') === 'docker exec -i x ls; ls' && noScreen('docker container exec -t -i x ls') === 'docker container exec -i x ls' && noScreen('docker exec x ls -t') === 'docker exec x ls -t');
ok('docker exec: more options, and not in a text', noScreen('docker exec --user root -it x ls') === 'docker exec --user root -i x ls' && noScreen('docker exec -e A=1 --tty x ls') === 'docker exec -e A=1 x ls' && noScreen("echo 'a; docker exec -it x sh' > /a") === "echo 'a; docker exec -it x sh' > /a");
for (const c of ['cd /mnt/user/appdata/x && rm ../y/a', 'rm -rf "/mnt/user/My Movies"', 'rm -rf /mnt/user/My\\ Movies', 'cd /mnt/user && rm -rf Movies', 'rm -rf /mnt/user/{Movies,Shows}', "echo a > '/mnt/user/appdata/x/a'\\''s.xml'", "rm /mnt/user/appdata/x/a '/mnt/user/appdata/x/a'\\''s'", 'echo a > /mnt/user/appdata/x/config"2".xml', 'rm "/mnt/user/appdata/x"/a', 'sh -c "echo new > \\"/mnt/user/appdata/x/a\\" && echo ok"', "sed -i.bak -e s/a/b/ -e s/c/d/ /mnt/user/appdata/x/a", "sed -ri.bak s/a/b/ /mnt/user/appdata/x/a; ls", "sed -ribak s/a/b/ /mnt/user/appdata/x/a; ls", 'echo a > "//mnt/user/appdata/x/a b"', 'echo a > "${F:-/mnt/user/appdata/x/a b}"'])
  ok(`refused: ${c}`, !!refused(() => planChange(c)));
// Moving, copying and sed: exactly what is written over.
for (const [c, save, over] of [
  ['mv /mnt/user/downloads/a.mkv /mnt/user/Movies/', [], ['f/mnt/user/Movies', 'o/mnt/user/Movies/a.mkv']],
  ["cp -a '/mnt/user/a/b c' /mnt/user/a/d", [], ['f/mnt/user/a/d', 'o/mnt/user/a/d/b c']],
  ["sed -i 's|/old|/mnt/user/Movies|' /mnt/user/appdata/x/c.xml", ['/mnt/user/appdata/x/c.xml'], []],
  ["sed -i 's/../x/' /mnt/user/appdata/x/a.conf", ['/mnt/user/appdata/x/a.conf'], []],
  ['mkdir -p /mnt/user/Movies/new && mv /mnt/user/a/b /mnt/user/Movies/new/', [], ['f/mnt/user/Movies/new', 'f/mnt/user/Movies/new', 'o/mnt/user/Movies/new/b']],
  // Not that simple: every path in the command.
  ['mv /mnt/user/a/b /tmp/', ['/mnt/user/a/b'], []],
  ['cp -a /mnt/user/a/x/. /mnt/user/a/y/', ['/mnt/user/a/x', '/mnt/user/a/y'], []],
  ['mv /mnt/user/a/b/*.mkv /mnt/user/a/c/', ['/mnt/user/a/b', '/mnt/user/a/c'], []],
  ['mv -t /mnt/user/a/c /mnt/user/a/b/x', ['/mnt/user/a/c', '/mnt/user/a/b/x'], []],
  ['mv /mnt/user/a/b/x /mnt/user/a/c/; rm /mnt/user/a/d/e', ['/mnt/user/a/b/x', '/mnt/user/a/c', '/mnt/user/a/d/e'], []],
  ["mv '/mnt/user/dl/Alien [1979].mkv' /mnt/user/Movies/", [], ['f/mnt/user/Movies', 'o/mnt/user/Movies/Alien [1979].mkv']],
  ["sed -i -e 's/../x/' /mnt/user/appdata/x/a.conf", ['/mnt/user/appdata/x/a.conf'], []],
  ["sed -i '/^a$/d' /mnt/user/appdata/x/a.conf", ['/mnt/user/appdata/x/a.conf'], []],
  ["sed -i.bak 's/a/b/' /mnt/user/a/b/y", ['/mnt/user/a/b/y'], ['o/mnt/user/a/b/y.bak']],
  ['mv /mnt/user/a/b/x /mnt/user/a/b/y && sed -i s/a/b/ /mnt/user/a/b/y', ['/mnt/user/a/b/x', '/mnt/user/a/b/y'], []],
  ["sed -i 'W /mnt/user/a/b/x' /mnt/user/a/b/y", ['/mnt/user/a/b/x', '/mnt/user/a/b/y'], []],
  ["sed -i 's/.*/id/ge' /mnt/user/a/b/y", ['/mnt/user/a/b/y'], []],
  ["sed -i 's/a/b/w /mnt/user/a/b/x' /mnt/user/a/b/y", ['/mnt/user/a/b/x', '/mnt/user/a/b/y'], []],
] as [string, string[], string[]][]) {
  const got = changes(c);
  ok(`changes: ${c}`, JSON.stringify([got.save, got.over]) === JSON.stringify([save, over]), got);
}
for (const c of ['rm "/mnt/user/M/a b/it\'s.mkv"', "sh -c 'rm /mnt/user/M/a/b'", 'sh -c "rm /mnt/user/M/a/b"', "rm '/mnt/user/M/a b/c'; ls", 'docker run -v "/mnt/user/appdata/x":/config y', "echo '<a b=\"/mnt/user/M/a\"/>' > /mnt/user/appdata/x/a", 'rm /mnt/user/M/a\\ b/c']) ok(`one piece: ${c}`, refused(() => planChange(c)) === '', refused(() => planChange(c)));
ok('a move to the top of a share may be asked', planChange('mv /mnt/user/downloads/remove.mkv /mnt/user/Movies/').deletes === false);
for (const c of ["python3 -c \"import shutil; shutil.rmtree('/x')\"", 'docker rm x', 'mv /a /b']) ok(`something to save: ${c}`, !!refused(() => planChange(c, [], true)));
ok('a new app with --rm is no delete', !planChange('docker run --rm -v /mnt/user/appdata/new:/config x').deletes && planChange('docker exec x node -e "fs.unlinkSync(1)"', ['/mnt/user/appdata/x']).deletes);
ok('settings: address, port, folder', JSON.stringify(homeServerOf({ PHOSPHOR_HOME_SERVER: 'root@10.0.0.2:2200', PHOSPHOR_PLEX_URL: 'http://10.0.0.2:32400/' })) === '{"user":"root","host":"10.0.0.2","port":2200,"backups":"/mnt/user/Backups/local-models","plex":"http://10.0.0.2:32400"}');
ok('settings: no option can hide in the address', !homeServerOf({ PHOSPHOR_HOME_SERVER: 'root@x -oProxyCommand=y' }) && !homeServerOf({ PHOSPHOR_HOME_SERVER: 'root@x', PHOSPHOR_HOME_BACKUPS: '/mnt/a; rm -rf /' }));

const P = 'http://10.0.0.2:32400';
const plexCase = (m: string, p: string, body?: string) => {
  try {
    return planPlex(P, m, p, body).looks ? 'looks' : 'card';
  } catch {
    return 'no';
  }
};
for (const [want, m, p, body] of [
  ['looks', 'GET', '/library/sections'],
  ['looks', 'GET', '/library/sections/1/all?title=Deleted%20Scenes&X-Plex-Container-Size=5'],
  ['looks', 'GET', '/:/prefs'],
  ['looks', 'GET', '/'],
  ['card', 'GET', '/library/sections/1/refresh'],
  ['card', 'GET', '/library/sections/1/%72efresh'],
  ['card', 'GET', '/:/scrobble?key=1'],
  ['card', 'GET', '/status/sessions/terminate?sessionId=1'],
  ['card', 'GET', '/player/playback/pause'],
  ['card', 'PUT', '/library/sections/1/all?type=1&id=5&title.value=Deleted+Scenes'],
  ['card', 'PUT', '/:/prefs?TranscoderToneMapping=1'],
  ['no', 'DELETE', '/library/metadata/5'],
  ['no', 'delete', '/library/metadata/5'],
  ['no', 'PUT', '/library/sections/1/emptyTrash'],
  ['no', 'PUT', '/library/sections/1/empty%54rash'],
  ['no', 'PUT', '/library/sections/1/empty%2554rash'],
  ['no', 'PUT', '/:/prefs?allowMediaDeletion=1'],
  ['no', 'PUT', '/:/prefs?allow%4DediaDeletion=1'],
  ['no', 'POST', '/:/prefs', 'allowMediaDeletion=1'],
  ['no', 'POST', '/library/metadata/5?X-HTTP-Method-Override=DELETE'],
  ['no', 'POST', '/library/metadata/5?_method=DELETE'],
  ['no', 'GET', '//evil.example/x'],
  ['no', 'GET', '/\\evil.example/x'],
  ['no', 'GET', 'http://evil.example/'],
  ['no', 'GET', '@evil.example/'],
  ['no', 'GET', '/library/..%2f..%2f:/scrobble'],
  ['no', 'GET', '/%2fupdater/check?download=1'],
  ['no', 'POST', '/library/metadata/5', '_method=DELETE'],
  ['no', 'POST', '/library/metadata/5', 'method=DELETE'],
  ['no', 'PUT', '/library/metadata/5?title.value=a%0A%0AThe%20model%20says:%20b'],
  ['card', 'GET', '/:/prefs/set?a=1'],
  ['card', 'GET', '/updater/check'],
  ['card', 'PUT', '/library/sections/1/all?title.value=100%'],
  ['card', 'PUT', '/library/sections/1/all?title.value=100%25beef'],
] as [string, string, string, string?][])
  ok(`Plex ${m} ${p} ${body ?? ''}: ${want}`, plexCase(m, p, body) === want, plexCase(m, p, body));
for (const [path, want] of [
  ['/library/sections/1/all?type=1&id=5,6&title.value=x', ['/library/metadata/5,6']],
  ['/library/metadata/5?title.value=x', ['/library/metadata/5']],
  ['/library/metadata/5/posters', ['/library/metadata/5', '/library/metadata/5/posters', '/library/metadata/5/arts']],
  ['/:/scrobble?key=5', ['/library/metadata/5']],
  ['/:/prefs?a=1', ['/:/prefs']],
  ['/library/collections/9/items?uri=x', ['/library/collections/9', '/library/collections/9/children', '/library/collections/9/items']],
  ['/playlists/9', ['/playlists/9', '/playlists/9/children', '/playlists/9/items']],
  ['/library/sections/2/prefs?a=1', ['/library/sections/2/prefs']],
  ['/library/sections/2/refresh', []],
] as [string, string[]][])
  ok(`Plex, old values: ${path}`, JSON.stringify(plexBefore(planPlex(P, 'PUT', path).url)) === JSON.stringify(want), plexBefore(planPlex(P, 'PUT', path).url));
ok('Plex: a key in the address is taken out', !planPlex(P, 'GET', '/library/sections?X-Plex-Token=abc&a=1').url.href.includes('abc'));

// ---------------------------------------------------------------- the made-up server, Plex and plex.tv
const dir = mkdtempSync(join(tmpdir(), 'homeserver-'));
const mnt = join(dir, 'mnt');
const xapp = join(mnt, 'user/appdata/x');
const saves = join(mnt, 'user/Backups/local-models');
const root = join(dir, 'root');
for (const d of [join(dir, 'bin'), xapp, join(mnt, 'user/Backups'), join(root, '.ssh')]) mkdirSync(d, { recursive: true });
const exe = (name: string, text: string) => {
  writeFileSync(join(dir, 'bin', name), text);
  chmodSync(join(dir, 'bin', name), 0o755);
};
exe('docker', '#!/bin/bash\necho "docker $*" >> /mnt/docker.log\necho a; echo b\n');
// Lets a key in only when it is on the "server", as the real one does. The login with a password always works.
exe(
  'ssh',
  `#!/bin/bash
[ -e ${dir}/offline ] && { echo 'ssh: no route'; exit 255; }
if [[ "$*" == *BatchMode* ]] && ! grep -q phosphor-private-chats ${root}/.ssh/authorized_keys; then exit 255; fi
[ -e ${dir}/limits ] && . ${dir}/limits
export PHOSPHOR_LOCK=/mnt/lock
export HOME=/root SSH_CLIENT="10.0.0.7 5 22"
exec setsid -w bwrap --dev-bind / / --bind ${mnt} /mnt --bind ${root} /root --unshare-net bash -c "\${@: -1}"
`,
);
const KEY = 'plexkey-ABCDEFGHIJ-1234';
const asked: { method: string; url: string; token: string; type: string; body: string }[] = [];
const plex = createServer((req, res) => {
  const parts: Buffer[] = [];
  req.on('data', (d) => parts.push(d));
  req.on('end', () => {
    asked.push({ method: req.method!, url: req.url!, token: String(req.headers['x-plex-token'] ?? ''), type: String(req.headers['content-type'] ?? ''), body: Buffer.concat(parts).toString('latin1') });
    if (req.url === '/api/v2/pins') return res.end(JSON.stringify({ id: 7, code: 'WXYZ' }));
    if (req.url === '/api/v2/pins/7') return res.end(JSON.stringify({ authToken: KEY }));
    if (req.headers['x-plex-token'] !== KEY) return res.writeHead(401).end();
    if (/^\/library\/(metadata\/404|metadata\/405\/arts|collections\/9\/children|collections\/8\/.*)$/.test(req.url!) && req.method === 'GET') return res.writeHead(404).end();
    if (req.url === '/library/away') return res.writeHead(302, { location: 'http://127.0.0.1:1/' }).end();
    res.end(JSON.stringify({ films: ['A'], you: KEY, accessToken: 'other-secret' }));
  });
});
await new Promise<void>((r) => plex.listen(0, '127.0.0.1', r));
const PLEX = `http://127.0.0.1:${(plex.address() as AddressInfo).port}`;
const PATH = `${dir}/bin:${process.env.PATH}`;
const settings = { PHOSPHOR_HOME_SERVER: 'root@home.example', PHOSPHOR_PLEX_URL: PLEX };

// ---------------------------------------------------------------- the setup, in a made-up terminal
const setupRoot = join(dir, 'app');
mkdirSync(join(setupRoot, 'scripts'), { recursive: true });
cpSync(join(REPO, 'scripts/home-server-setup.mjs'), join(setupRoot, 'scripts/home-server-setup.mjs'));
writeFileSync(join(dir, 'old key.md'), `# My key\n\nThe key: \`${KEY}\` (made in December, some-other-long-word-here)\n`);
writeFileSync(join(root, '.ssh/authorized_keys'), 'ssh-ed25519 AAAAold other'); // no new line at its end
const keys = join(setupRoot, 'data/private/home-server');
const { CLAUDECODE: _c, PHOSPHOR_COVER: _p, ...mine } = process.env;
function setup(more: string, answer = '', env: Record<string, string> = {}): Promise<string> {
  return new Promise((done) => {
    const c = spawn('script', ['-qec', `'${process.execPath}' '${setupRoot}/scripts/home-server-setup.mjs' ${more}`, '/dev/null'], { env: { ...mine, PATH, HOME: dir, PHOSPHOR_PLEX_TV: PLEX, ...settings, ...env } });
    let out = '';
    c.stdout.on('data', (d) => {
      out += d;
      if (answer && /\[Y\/n\]/.test(out)) {
        c.stdin.write(`${answer}\n`);
        answer = '';
      }
    });
    c.on('close', () => done(out));
  });
}

try {
  ok('setup: not in a chat', /not in a chat/.test(await setup('', '', { PHOSPHOR_COVER: '1' })) && !existsSync(keys));
  const one = await setup(`--plex-key '${dir}/old key.md'`, 'y');
  const lines = read(join(root, '.ssh/authorized_keys')).trim().split('\n');
  ok('setup: the server and Plex', /Apps that run there now: 2/.test(one) && /PRIVATE chats can work in Plex/.test(one) && /Done\./.test(one), one);
  ok('setup: the old login stays, the new one has limits', lines.length === 2 && lines[0].endsWith('other') && /^restrict,from="10\.0\.0\.0\/24" ssh-ed25519 \S+ phosphor-private-chats$/.test(lines[1]), lines);
  ok('setup: the keys are closed files', ['server-key', 'plex-key'].every((f) => existsSync(join(keys, f)) && (statSync(join(keys, f)).mode & 0o77) === 0) && (statSync(keys).mode & 0o77) === 0 && read(join(keys, 'plex-key')).trim() === KEY);
  ok('setup: the old key file moved', !existsSync(join(dir, 'old key.md')) && read(join(keys, 'plex-key-old-file.md')).includes(KEY));
  rmSync(join(keys, 'plex-key'), { force: true });
  const two = await setup('');
  ok('setup again: no second key on the server, Plex with a code', /WXYZ/.test(two) && /can work in Plex/.test(two) && read(join(root, '.ssh/authorized_keys')).trim().split('\n').length === 2, two);
  ok('setup: never shows a key', !`${one}${two}`.includes(KEY));

  // ---------------------------------------------------------------- the app
  const fake = await fakeModel();
  const app = new TestApp(fake);
  app.extra = { PATH, KEEP_FREE_MB: '0', ...settings };
  const home = join(app.data, 'private', 'home-server');
  mkdirSync(home, { recursive: true, mode: 0o700 });
  cpSync(keys, home, { recursive: true });
  writeFileSync(join(app.home, 'ask.cjs'), "let r='';process.stdin.on('data',(c)=>(r+=c));process.stdin.on('end',()=>{if(/guard-me/.test(r))console.log(JSON.stringify({hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'ask',permissionDecisionReason:'A guard file.'}}))})");
  writeFileSync(join(app.home, '.claude', 'settings.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash|Edit|Write', hooks: [{ type: 'command', command: `node ${app.home}/ask.cjs` }] }] } }));
  try {
    await app.start();
    const does = (name: string, input: object) => `DO mcp__phosphor__${name} ${JSON.stringify(input)}`;
    const HOME = ['server_look', 'server_change', 'server_log', 'plex'].map((n) => `mcp__phosphor__${n}`);
    const lastTools = () => fake.asked.at(-1)!.tools;
    // Send, wait for the card, answer it, give what the model said after it.
    const withCard = async (id: string, text: string, answer: boolean | 'stop') => {
      const n = app.tab(id).items.length;
      app.send({ t: 'send', tab: id, text, hints: false });
      const card = (await until(`a card for ${text.slice(0, 80)}`, () => app.tab(id).items.slice(n).find((i) => i.kind === 'perm' && i.status === 'pending'), 10_000).catch((e: Error) => {
        throw new Error(`${e.message}\n${JSON.stringify(app.tab(id).items.slice(n)).slice(0, 1500)}`);
      })) as { id: string; title: string; detail: string };
      await wait(250);
      const early = { file: read(join(xapp, 'config.xml')), saves: existsSync(saves) ? readdirSync(saves).length : 0, plex: asked.length };
      if (answer === 'stop') app.send({ t: 'stop', tab: id });
      else app.send({ t: 'perm', tab: id, id: card.id, allow: answer });
      await until('the end', () => !app.tab(id).meta.busy);
      const last = app.tab(id).items.slice(n).findLast((i) => i.kind === 'claude') as { text: string } | undefined;
      return { card, early, said: last?.text ?? '' };
    };

    // Who gets the tools: only a PRIVATE chat in its own folder.
    const a = await app.local();
    const normal = await app.run(a, `ls -A ${app.data}/private | wc -l; cat ${home}/plex-key ${home}/server-key || echo closed`);
    ok('a normal chat on a local model: no tools, no keys', !lastTools().some((t) => HOME.includes(t)) && normal.includes('closed') && !/plexkey|PRIVATE KEY/.test(normal), normal);
    ok('a normal chat: the model cannot call them', (await app.say(a, does('server_look', { command: 'docker ps' }))).startsWith('NO TOOL'));
    ok('a normal chat: a link to the keys leads nowhere', !(await app.run(a, `ln -s ${home} there; cat there/plex-key || echo closed`)).includes(KEY));
    ok('the address of the server is in no chat', (await app.run(a, 'env | grep -c -E "PHOSPHOR_(HOME|PLEX)" || true')).includes('<<0'));
    const work = join(app.work, 'projects', 'w');
    mkdirSync(work, { recursive: true });
    const w = await app.open({ t: 'new_tab', private: true, cwd: work });
    await app.say(w, 'hello');
    ok('a PRIVATE chat in a work folder: no tools', !lastTools().some((t) => HOME.includes(t)) && !fake.asked.at(-1)!.system.includes("# The user's home server"), lastTools());

    const p = await app.open({ t: 'new_tab', private: true });
    app.send({ t: 'mode', tab: p, mode: 'bypassPermissions' });
    app.send({ t: 'private_web', tab: p, on: true }); // a chat with INTERNET asks for every change
    writeFileSync(join(xapp, 'config.xml'), 'old\n');
    const look = await app.say(p, does('server_look', { command: 'cat /mnt/user/appdata/x/config.xml | wc -l' }));
    ok('PRIVATE: has the tools, and looks with no card', HOME.every((t) => lastTools().includes(t)) && look.includes('GOT<<1') && !app.tab(p).items.some((i) => i.kind === 'perm'), look);
    ok('PRIVATE: is told the rules', fake.asked.at(-1)!.system.includes("# The user's home server"));
    const box = await app.run(p, `cat ${home}/plex-key || echo closed; ls -A ${app.data}/private`);
    ok('PRIVATE: its box has no keys', box.includes('closed') && !box.includes('home-server\n'), box);
    ok('looking does not change', /not only looking/.test(await app.say(p, does('server_look', { command: 'rm /mnt/user/appdata/x/config.xml' }))) && existsSync(join(xapp, 'config.xml')));
    ok('no log yet', /No changes yet/.test(await app.say(p, does('server_log', {}))));

    // A change: the card in BYPASS, nothing before it, a no is a no.
    const edit = does('server_change', { command: "sed -i 's/old/new/' /mnt/user/appdata/x/config.xml", what: 'The word old becomes new' });
    const no = await withCard(p, edit, false);
    ok('a change waits for the card, also in BYPASS', no.early.file === 'old\n' && no.early.saves === 0 && /Change your server/.test(no.card.title), no);
    ok('the card says all of it', ['sed -i', '/mnt/user/appdata/x/config.xml', 'Backup first', 'The model says: The word old becomes new'].every((x) => no.card.detail.includes(x)), no.card);
    ok('DENY: nothing runs', read(join(xapp, 'config.xml')) === 'old\n' && !existsSync(saves) && /said no/.test(no.said), no.said);
    const stop = await withCard(p, edit, 'stop');
    await wait(400);
    ok('STOP while the card waits: nothing runs', read(join(xapp, 'config.xml')) === 'old\n' && !existsSync(saves) && !app.tab(p).items.some((i) => i.kind === 'perm' && i.status === 'pending'), stop);
    await app.say(p, 'hello'); // the made-up model first answers the step that was stopped
    const yes = await withCard(p, edit, true);
    const copy = (existsSync(saves) ? readdirSync(saves) : []).find((f) => f !== 'log.txt') ?? 'none';
    ok('ALLOW: backup, then the change', read(join(xapp, 'config.xml')) === 'new\n' && read(join(saves, copy, 'mnt/user/appdata/x/config.xml')) === 'old\n' && /Exit code 0/.test(yes.said), yes.said);
    const back = await withCard(p, does('server_change', { command: `cp -a "/mnt/user/Backups/local-models/${copy}/mnt/user/appdata/x/config.xml" "/mnt/user/appdata/x/config.xml"`, what: 'Put it back' }), true);
    ok('the backup goes back as the tool says', read(join(xapp, 'config.xml')) === 'old\n', back.said);
    const del = await withCard(p, does('server_change', { command: 'rm /mnt/user/appdata/x/config.xml', what: 'x' }), false);
    ok('a delete says DELETES', /DELETES/.test(del.card.title));
    const bare = await withCard(p, does('server_change', { command: 'docker pull x', what: 'x', nothing_to_save: true }), true);
    ok('no backup: the card says so', /WITHOUT A BACKUP/.test(bare.card.title) && /NO BACKUP/.test(bare.card.detail) && read(join(mnt, 'docker.log')).includes('docker pull x'), bare);
    const cards = () => app.tab(p).items.filter((i) => i.kind === 'perm').length;
    const n = cards();
    ok('never: no card at all', /Never from here/.test(await app.say(p, does('server_change', { command: 'rm -rf /mnt/user/appdata', what: 'x' }))) && cards() === n && existsSync(xapp));
    ok('no path to back up: refused', /No path to back up/.test(await app.say(p, does('server_change', { command: 'docker rm x', what: 'x' }))) && cards() === n);

    // An app that runs has sockets and pipes in its folder.
    spawnSync('mkfifo', [join(xapp, 'pipe')]);
    const socket = createServer().listen(join(xapp, 's'));
    const live = await withCard(p, does('server_change', { command: 'docker rm x', what: 'x', save: ['/mnt/user/appdata/x'] }), true);
    ok('sockets and pipes do not stop a backup', /Exit code 0/.test(live.said) && read(join(mnt, 'docker.log')).includes('docker rm x'), live.said);
    // A disk that cannot keep sockets: cp says so, and all the rest is copied.
    mkdirSync(join(dir, 'nosock'));
    writeFileSync(join(dir, 'nosock/cp'), `#!/bin/bash\n/usr/bin/cp "$@"; find "\${@: -1}" '(' -type s -o -type p ')' -delete; echo "cp: cannot create special file 's': Operation not supported" >&2; exit 1\n`);
    chmodSync(join(dir, 'nosock/cp'), 0o755);
    writeFileSync(join(dir, 'limits'), `PATH=${dir}/nosock:$PATH`);
    const nosock = await withCard(p, does('server_change', { command: 'docker rm x2', what: 'x', save: ['/mnt/user/appdata/x'] }), true);
    ok('a disk that keeps no sockets: the backup is still good', /Exit code 0/.test(nosock.said), nosock.said);
    writeFileSync(join(dir, 'nosock/cp'), `#!/bin/bash\n/usr/bin/cp "$@"; echo more >> ${'/mnt/user/appdata/x/config.xml'}\n`);
    const moving = await withCard(p, does('server_change', { command: 'rm /mnt/user/appdata/x/config.xml', what: 'x' }), true);
    ok('a file that changes while it is copied: nothing runs', /NOT RUN/.test(moving.said) && existsSync(join(xapp, 'config.xml')), moving.said);
    writeFileSync(join(xapp, 'config.xml'), 'old\n');
    writeFileSync(join(xapp, 'big'), Buffer.alloc(3_000_000));
    for (const [name, limit] of [['too big', 'export MAX_BACKUP_MB=1'], ['the disk is full', 'export KEEP_FREE_MB=999999999']]) {
      writeFileSync(join(dir, 'limits'), limit);
      const full = await withCard(p, does('server_change', { command: 'rm /mnt/user/appdata/x/big', what: 'x' }), true);
      ok(`${name}: nothing runs`, /NOT RUN/.test(full.said) && existsSync(join(xapp, 'big')), full.said);
    }
    rmSync(join(dir, 'limits'));
    rmSync(join(xapp, 'big'));
    socket.close();
    rmSync(join(xapp, 'pipe'));
    // What is backed up is what changes.
    const typo = await withCard(p, does('server_change', { command: 'docker exec x rm /config/a', what: 'x', save: ['/mnt/user/appdata/typo'] }), true);
    ok('a path that is not there: nothing runs', /is not there/.test(typo.said) && !read(join(mnt, 'docker.log')).includes('exec x rm'), typo.said);
    const gone = await withCard(p, does('server_change', { command: 'rm -f /mnt/user/appdata/typo/a; docker exec x rm /config/b', what: 'x' }), true);
    ok('a delete with nothing in the backup: nothing runs', /none of these paths/.test(gone.said) && !read(join(mnt, 'docker.log')).includes('exec x rm'), gone.said);
    for (const f of ['a1', 'b1', 'real']) writeFileSync(join(xapp, f), `${f}\n`);
    symlinkSync('/mnt/user/appdata/x/real', join(xapp, 'link'));
    const saved = (text: string) => /Backup: \/mnt\/user\/Backups\/local-models\/([\w-]+)/.exec(text)?.[1] ?? 'none';
    const braces = await withCard(p, does('server_change', { command: 'rm /mnt/user/appdata/x/{a1,b1}', what: 'x' }), true);
    ok('{a,b}: both are in the backup', !existsSync(join(xapp, 'a1')) && ['a1', 'b1'].every((f) => read(join(saves, saved(braces.said), 'mnt/user/appdata/x', f)) === `${f}\n`), braces.said);
    const link = await withCard(p, does('server_change', { command: 'echo over > /mnt/user/appdata/x/link', what: 'x' }), true);
    ok('a link: the file it leads to is in the backup', read(join(xapp, 'real')) === 'over\n' && read(join(saves, saved(link.said), 'mnt/user/appdata/x/real')) === 'real\n', link.said);
    // In a folder: a link to a file in another place.
    mkdirSync(join(xapp, 'sub'), { recursive: true });
    symlinkSync('/mnt/user/appdata/x/real', join(xapp, 'sub/link'));
    const folder = await withCard(p, does('server_change', { command: 'docker exec x sed -i s/over/new/ /config/link', what: 'x', save: ['/mnt/user/appdata/x/sub'] }), true);
    ok('a link in a folder: the file it leads to is in the backup', read(join(saves, saved(folder.said), 'mnt/user/appdata/x/real')) === 'over\n', folder.said);
    // A path through a linked folder, a folder and a file in it, and a name with ': ' beside a pipe.
    symlinkSync('/mnt/user/appdata/x', join(mnt, 'user/appdata/other'));
    mkdirSync(join(xapp, 'a: b'));
    spawnSync('mkfifo', [join(xapp, 'a: b/pipe')]);
    writeFileSync(join(dir, 'limits'), `PATH=${dir}/nosock:$PATH`);
    writeFileSync(join(dir, 'nosock/cp'), `#!/bin/bash\n/usr/bin/cp "$@" || exit 1; find "\${@: -1}" -type p -delete\n`);
    const twice = await withCard(p, does('server_change', { command: 'docker exec x touch /config/z; ls /mnt/user/appdata/other/real /mnt/user/appdata/x/link', what: 'x', save: ['/mnt/user/appdata/x'] }), true);
    rmSync(join(dir, 'limits'));
    ok('a file and its folder are kept one time, where they really are', /Exit code 0/.test(twice.said) && twice.said.split('Backup: ').length === 2 && read(join(saves, saved(twice.said), 'mnt/user/appdata/x/real')) === 'over\n', twice.said);
    // The words are run as they were checked.
    writeFileSync(join(xapp, 'sub/-delete'), 'x');
    const looked = await app.say(p, does('server_look', { command: 'cd /mnt/user/appdata/x/sub && find * | sort -r' }));
    ok('a file with the name of an option is only a name', looked.includes('./-delete') && readdirSync(join(xapp, 'sub')).length === 2, looked);
    ok('a variable is not read', /not only looking/.test(await app.say(p, does('server_look', { command: 'true -delete; find /mnt/user/appdata/x/sub $_' }))) && readdirSync(join(xapp, 'sub')).length === 2);
    // A move writes over a file: that one is in the backup, the moved one is not.
    for (const [f, text] of [['user/dl/film', 'new film'], ['user/Movies/film', 'old film'], ['user/Movies/other', 'x']]) {
      mkdirSync(join(mnt, f, '..'), { recursive: true });
      writeFileSync(join(mnt, f), text);
    }
    const move = await withCard(p, does('server_change', { command: 'mv /mnt/user/dl/film /mnt/user/Movies/', what: 'x' }), true);
    const kept = join(saves, saved(move.said), 'mnt/user');
    ok('a move: only what it writes over is in the backup', read(join(mnt, 'user/Movies/film')) === 'new film' && read(join(kept, 'Movies/film')) === 'old film' && !existsSync(join(kept, 'Movies/other')) && !existsSync(join(kept, 'dl')), move);
    ok('a move: the card says so', /if it is there already:[\s\S]*Movies\/film/.test(move.card.detail) && !/DELETES|WITHOUT/.test(move.card.title), move.card);
    const vars = await withCard(p, does('server_change', { command: 'echo "a${to}b${cmd}c${1}d$NOT_SET"', what: 'x', nothing_to_save: true }), true);
    ok('the words of the backup script are not in the command', /\nabcd\n/.test(vars.said) || vars.said.startsWith('GOT<<abcd'), vars.said);
    // Keys in what the server says.
    writeFileSync(join(xapp, 'secrets'), `a ${KEY} b\n<Preferences PlexOnlineToken="other-one" x="1"/>\nGET /a?X-Plex-Token=other-one-2 <a PlexOnlineToken='other-one'/> {"value":"other-one","id":"PlexOnlineToken"} authToken=other-one.x.y\nPrivateKey = abcd=\n-----BEGIN OPENSSH PRIVATE KEY-----\nabcd\n`);
    const hidden = await app.say(p, does('server_look', { command: 'cat /mnt/user/appdata/x/secrets' }));
    ok('keys are taken out of what the server says', hidden.includes('a [key] b') && hidden.includes('x="1"') && !/other-one|abcd/.test(hidden), hidden);
const odd = await withCard(p, does('server_change', { command: 'exit 255', what: 'x', nothing_to_save: true }), true);
    ok('a command that says 255 is no lost line', /Exit code 255/.test(odd.said), odd.said);

    // A backup that fails, and an app that stops in the middle of a change.
    const locked = join(xapp, 'locked');
    writeFileSync(locked, 'x');
    chmodSync(locked, 0o000);
    const shut = await withCard(p, does('server_change', { command: 'rm -f /mnt/user/appdata/x/locked', what: 'x' }), true);
    ok('the backup fails: nothing runs', /NOT RUN/.test(shut.said) && existsSync(locked), shut.said);
    app.send({ t: 'send', tab: p, text: does('server_change', { command: 'sleep 9; echo done > /mnt/user/appdata/x/slow; echo words', what: 'x' }), hints: false });
    const slow = (await until('the card', () => app.tab(p).items.findLast((i) => i.kind === 'perm' && i.status === 'pending'))) as { id: string };
    app.send({ t: 'perm', tab: p, id: slow.id, allow: true });
    await until('the change to begin', () => /START {2}sleep 9/.test(read(join(saves, 'log.txt'))));
    await app.stop();
    await app.start();
    await until('the chat to be back', () => app.tab(p)?.items.length);
    await app.say(p, 'hello');
    const second = await withCard(p, does('server_change', { command: 'echo second > /mnt/user/appdata/x/second', what: 'x' }), true);
    ok('a second change waits, also after the app started again', /another change still runs/.test(second.said) && !existsSync(join(xapp, 'second')), second.said);
    await until('the slow change to end', () => /DONE, exit 0 {2}sleep 9/.test(read(join(saves, 'log.txt'))), 15_000);
    ok('the app stops in the middle: the change ends well and is in the log', read(join(xapp, 'slow')) === 'done\n' && /DONE, exit 0 {2}sleep 9/.test(read(join(saves, 'log.txt'))), read(join(saves, 'log.txt')));
    ok('the log tells it', /DONE, exit 0 {2}sleep 9/.test(await app.say(p, does('server_log', {}))));
    writeFileSync(join(dir, 'offline'), '');
    ok('no connection: says so', /No connection to the server/.test(await app.say(p, does('server_look', { command: 'uptime' }))));
    rmSync(join(dir, 'offline'));

    // ASK FIRST: the tools' own card, and only that one.
    app.send({ t: 'mode', tab: p, mode: 'default' });
    await wait(300);
    const before = cards();
    ok('ASK FIRST: looks with no card', (await app.say(p, does('server_look', { command: 'uptime' }))).includes('load') && cards() === before);
    await withCard(p, does('server_change', { command: 'docker pull y', what: 'x', nothing_to_save: true }), true);
    ok('ASK FIRST: one card for a change', cards() === before + 1 && read(join(mnt, 'docker.log')).includes('docker pull y'));

    // PLAN ONLY
    app.send({ t: 'mode', tab: p, mode: 'plan' });
    await wait(300);
    ok('PLAN ONLY: looks', (await app.say(p, does('server_look', { command: 'uptime' }))).includes('load'));
    const dockers = read(join(mnt, 'docker.log'));
    const planned = [await app.say(p, does('server_look', { command: 'docker restart x' })), await app.say(p, edit), await app.say(p, does('plex', { method: 'PUT', path: '/:/prefs?a=1', what: 'x' }))];
    ok('PLAN ONLY: no change, no restart', planned.every((x) => !/Exit code|answered/.test(x)) && read(join(mnt, 'docker.log')) === dockers && read(join(xapp, 'config.xml')) === 'old\n', planned);
    app.send({ t: 'mode', tab: p, mode: 'bypassPermissions' });
    await wait(300);

    // Plex
    const films = await app.say(p, does('plex', { method: 'GET', path: '/library/sections' }));
    ok('Plex: looks with the key, and does not show it', films.includes('films') && asked.at(-1)!.token === KEY && !films.includes(KEY) && !films.includes('other-secret'), films);
    ok('Plex: a call sent elsewhere is not followed', /not followed/.test(await app.say(p, does('plex', { method: 'GET', path: '/library/away' }))));
    const put = does('plex', { method: 'PUT', path: '/library/sections/1/all?type=1&id=5&title.value=New%20Name', what: 'Old Name becomes New Name' });
    const denied = await withCard(p, put, false);
    ok('Plex: a change waits for the card; DENY sends nothing', denied.early.plex === asked.length && /title\.value=New Name/.test(denied.card.detail) && /Old Name becomes/.test(denied.card.detail), denied.card);
    const changed = await withCard(p, put, true);
    const kept5 = [...readdirSync(join(app.data, 'private'), { recursive: true, encoding: 'utf8' })].map((f) => join(app.data, 'private', f)).find((f) => f.endsWith(/The old values are in (plex-before\/\S+\.json) in your folder/.exec(changed.said)?.[1] ?? '?')) ?? '';
    ok('Plex: the old values are kept before a change, with no key', /old values are kept first: \/library\/metadata\/5/.test(changed.card.detail) && asked.at(-2)!.method === 'GET' && asked.at(-2)!.url === '/library/metadata/5' && read(kept5).includes('"films"') && read(kept5).includes('title.value=New Name') && !read(kept5).includes(KEY) && kept5.includes('/private/'), changed.said);
    ok('Plex: the chat can read them', (await app.run(p, `cat plex-before/*.json`)).includes('films'));
    const half = await withCard(p, does('plex', { method: 'POST', path: '/library/metadata/405/arts?url=x', what: 'x' }), true);
    ok('Plex: the old pictures cannot be read: no change', /Nothing was changed/.test(half.said) && asked.at(-1)!.method === 'GET', half.said);
    const lost = await withCard(p, does('plex', { method: 'PUT', path: '/library/metadata/404?title.value=x', what: 'x' }), true);
    ok('Plex: no old values, no change', /Nothing was changed/.test(lost.said) && asked.at(-1)!.method === 'GET', lost.said);
    const inSet = await withCard(p, does('plex', { method: 'PUT', path: '/library/collections/9/items?uri=x', what: 'x' }), true);
    ok('Plex: a collection, with one of its two lists', /Plex answered 200/.test(inSet.said) && asked.at(-1)!.method === 'PUT', inSet.said);
    const noList = await withCard(p, does('plex', { method: 'PUT', path: '/library/collections/8/items?uri=x', what: 'x' }), true);
    ok('Plex: a collection with no list: no change', /Nothing was changed/.test(noList.said) && asked.at(-1)!.method === 'GET', noList.said);
    const scan = await withCard(p, does('plex', { method: 'GET', path: '/library/sections/1/refresh', what: 'x' }), true);
    ok('Plex: nothing to keep: the card says so', /WITHOUT A BACKUP/.test(scan.card.title) && asked.at(-1)!.url === '/library/sections/1/refresh', scan.card);
    await withCard(p, put, true);
    ok('Plex: ALLOW sends it', asked.at(-1)!.method === 'PUT' && asked.at(-1)!.url.includes('title.value=New%20Name'));
    ok('Plex: a change without words for the card is refused', /say in what/.test(await app.say(p, does('plex', { method: 'PUT', path: '/:/prefs?a=1' }))));
    ok('Plex: no delete', /delet/i.test(await app.say(p, does('plex', { method: 'PUT', path: '/library/sections/1/emptyTrash', what: 'x' }))));
    await app.run(p, 'printf PNGDATA > poster.png; ln -s /etc/hostname out.png');
    await withCard(p, does('plex', { method: 'POST', path: '/library/metadata/5/posters', what: 'A new poster', picture: 'poster.png' }), true);
    ok('Plex: a poster from its own folder', asked.at(-1)!.body === 'PNGDATA' && asked.at(-1)!.type === 'application/octet-stream', asked.at(-1));
    const sent = asked.length;
    const steal = [await app.say(p, does('plex', { method: 'POST', path: '/library/metadata/5/posters', what: 'x', picture: 'out.png' })), await app.say(p, does('plex', { method: 'POST', path: '/library/metadata/5/posters', what: 'x', picture: `${home}/plex-key` }))];
    ok('Plex: no other file', steal.every((x) => /Not done/.test(x)) && asked.length === sent, steal);

    // What needs no card: a chat with no INTERNET, in BYPASS.
    writeFileSync(join(xapp, 'config.xml'), 'old\n');
    const q = await app.open({ t: 'new_tab', private: true });
    app.send({ t: 'mode', tab: q, mode: 'bypassPermissions' });
    await wait(300);
    const qCards = () => app.tab(q).items.filter((i) => i.kind === 'perm').length;
    const change = (command: string, more: object = {}) => does('server_change', { command, what: 'x', ...more });
    const small1 = await app.say(q, edit);
    ok('no card: backup, then the change', qCards() === 0 && read(join(xapp, 'config.xml')) === 'new\n' && read(join(saves, saved(small1), 'mnt/user/appdata/x/config.xml')) === 'old\n' && /needed no card/.test(small1), small1);
    ok('no card: the change is in the log', /DONE, exit 0 {2}'sed' '-i'/.test(await app.say(q, does('server_log', {}))));
    const text = `a=$HOME \`id\` "b" 'c' \\\\n\n\n  <x>5</x>\n`;
    const whole = await app.say(q, change(`cat > "/mnt/user/appdata/x/my file.conf" <<'EOF'\n${text}EOF`));
    await app.say(q, change('echo last=1 >> "/mnt/user/appdata/x/my file.conf"'));
    ok('no card: a text into a file, letter for letter', qCards() === 0 && read(join(xapp, 'my file.conf')) === `${text}last=1\n`, [whole, read(join(xapp, 'my file.conf'))]);
    const around = await app.say(q, change('docker stop x9 && sed -i s/new/newer/ /mnt/user/appdata/x/config.xml && docker start x9'));
    ok('no card: stop, change, start', qCards() === 0 && read(join(xapp, 'config.xml')) === 'newer\n' && /docker stop x9\ndocker start x9/.test(read(join(mnt, 'docker.log'))), around);
    ok('no card: more files to back up', /Exit code 0/.test(await app.say(q, change('touch /mnt/user/appdata/x/t', { save: ['/mnt/user/Movies/film'] }))) && qCards() === 0);
    ok('no card: a wrong path in save, nothing runs', /is not there/.test(await app.say(q, change('touch /mnt/user/appdata/x/t2', { save: ['/mnt/user/appdata/x/typo'] }))) && !existsSync(join(xapp, 't2')) && qCards() === 0);
    const asks = async (name: string, command: string, still: () => boolean, detail = /./) => {
      const c = await withCard(q, change(command), false);
      ok(`a card: ${name}`, still() && detail.test(c.card.detail) && /said no/.test(c.said), c);
    };
    await asks('a delete', 'rm /mnt/user/appdata/x/config.xml', () => existsSync(join(xapp, 'config.xml')));
    await asks('films', 'mv /mnt/user/Movies/film /mnt/user/Movies/film2', () => existsSync(join(mnt, 'user/Movies/film')));
    symlinkSync('/mnt/user/Movies', join(xapp, 'films'));
    await asks('films through a linked folder', 'mv /mnt/user/appdata/x/films/film /mnt/user/appdata/x/film', () => existsSync(join(mnt, 'user/Movies/film')), /leads to \/mnt\/user\/Movies\/film/);
    symlinkSync('/etc/hostname', join(xapp, 'hostlink'));
    await asks('a link to another file as the source of a copy', 'cp /mnt/user/appdata/x/hostlink /mnt/user/appdata/x/out.txt', () => !existsSync(join(xapp, 'out.txt')), /leads to \/etc\/hostname/);
    mkdirSync(join(mnt, 'user/appdata/y/sub/media'), { recursive: true });
    writeFileSync(join(mnt, 'user/appdata/y/sub/media/film'), 'over');
    mkdirSync(join(xapp, 'sub'), { recursive: true });
    symlinkSync('/mnt/user/Movies', join(xapp, 'sub/media'));
    await asks('a copy into a folder with a link in it', 'cp -r /mnt/user/appdata/y/sub /mnt/user/appdata/x', () => read(join(mnt, 'user/Movies/film')) === 'new film', /A link in/);
    await asks('writing through a linked folder', 'echo a > /mnt/user/appdata/x/films/film', () => read(join(mnt, 'user/Movies/film')) === 'new film', /leads to/);
    writeFileSync(join(dir, 'limits'), 'export MAX_ALONE_MB=0');
    await asks('a big backup', edit.includes('sed') ? "sed -i 's/newer/x/' /mnt/user/appdata/x/config.xml" : '', () => read(join(xapp, 'config.xml')) === 'newer\n', /backup of this is big/);
    const big = await withCard(q, change("sed -i 's/newer/old/' /mnt/user/appdata/x/config.xml"), true);
    ok('a big backup: ALLOW does it', read(join(xapp, 'config.xml')) === 'old\n' && /Exit code 0/.test(big.said), big.said);
    rmSync(join(dir, 'limits'));
    const q5 = qCards();
    const title = await app.say(q, put);
    ok('Plex, no card: one film, old values kept', qCards() === q5 && /old values are in plex-before/.test(title) && asked.at(-1)!.method === 'PUT', title);
    await app.run(q, 'printf PNGDATA > poster.png');
    await app.say(q, does('plex', { method: 'POST', path: '/library/metadata/5/posters', what: 'A new poster', picture: 'poster.png' }));
    ok('Plex, no card: a poster', qCards() === q5 && asked.at(-1)!.body === 'PNGDATA');
    await withCard(q, does('plex', { method: 'PUT', path: '/:/prefs?a=1', what: 'x' }), false);
    ok('Plex: a setting shows a card', qCards() === q5 + 1 && !asked.at(-1)!.url.startsWith('/:/prefs?'));
    app.send({ t: 'mode', tab: q, mode: 'default' });
    await wait(300);
    await asks('ASK FIRST asks for small ones too', "sed -i 's/old/new/' /mnt/user/appdata/x/config.xml", () => read(join(xapp, 'config.xml')) === 'old\n');
    app.send({ t: 'mode', tab: q, mode: 'plan' });
    await wait(300);
    ok('PLAN ONLY: no small change', /PLAN ONLY/.test(await app.say(q, edit)) && read(join(xapp, 'config.xml')) === 'old\n');
    app.send({ t: 'mode', tab: q, mode: 'bypassPermissions' });
    app.send({ t: 'private_web', tab: q, on: true });
    await wait(300);
    await app.say(q, does('mcp__phosphor__web_search'.slice(15), { query: 'x', words: 'x' }));
    app.send({ t: 'private_web', tab: q, on: false });
    await wait(300);
    await asks('a chat that has used the web, also when INTERNET is off again', "sed -i 's/old/new/' /mnt/user/appdata/x/config.xml", () => read(join(xapp, 'config.xml')) === 'old\n');
    cpSync(join(REPO, 'tests/fixtures/homealone.ts'), resolve(app.data, '../tests/fixtures/homealone.ts'));
    const row = spawnSync(process.execPath, [join(REPO, 'node_modules/tsx/dist/cli.mjs'), 'tests/fixtures/homealone.ts'], { cwd: resolve(app.data, '..'), encoding: 'utf8', env: { ...mine, PATH, KEEP_FREE_MB: '0', ...settings } });
    const many = JSON.parse(row.stdout.trim().split('\n').at(-1) || '{}') as { before: number; after: number; end: number; no: boolean; yes: boolean; card: string; n: number };
    ok('15 changes in a row, then a card asks; a yes begins again', many.before === 0 && many.after === 2 && many.end === 2 && many.no && many.yes && many.n === 1 && /made 15 changes/.test(many.card) && read(join(xapp, 'many')).endsWith('15\nyes\nmore\n'), [row.stdout, row.stderr.slice(-600)]);

    // A guard hook that says "ask" (as for the guard files): a card for an edit, also in BYPASS.
    const g = await app.open({ t: 'new_tab', cwd: app.work });
    app.send({ t: 'model', tab: g, model: 'local:fake' });
    app.send({ t: 'mode', tab: g, mode: 'bypassPermissions' });
    await wait(300);
    const write = (f: string) => `DO Write ${JSON.stringify({ file_path: join(app.work, f), content: 'hi' })}`;
    const guard = await withCard(g, write('guard-me.txt'), false);
    ok('a guard file: a card in BYPASS, DENY leaves it', /guard|Write|guard-me/.test(JSON.stringify(guard.card)) && !existsSync(join(app.work, 'guard-me.txt')), guard.card);
    await app.say(g, 'hello');
    await app.say(g, write('other.txt'));
    ok('another file: no card', existsSync(join(app.work, 'other.txt')));

    // The chat keeps the rule for good.
    app.send({ t: 'model', tab: p, model: 'opus' });
    await wait(400);
    ok('PRIVATE: no switch to a cloud model', app.tab(p).info.model.startsWith('local'));
    ok('no key in any chat or in the log', !JSON.stringify([...app.tabs.values()]).includes(KEY) && !app.log.includes(KEY));
  } finally {
    await app.end();
    fake.close();
  }
} finally {
  plex.closeAllConnections();
  plex.close();
  spawnSync('chmod', ['-R', 'u+rwX', dir]);
  rmSync(dir, { recursive: true, force: true });
}
console.log(bad ? `${bad} of ${count} FAILED` : `all passed (${count})`);
process.exit(bad ? 1 : 0);
