// The box a scheduled job runs in: what a program inside can and cannot reach. Real bubblewrap, no model.
import { execFileSync, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir, networkInterfaces, userInfo } from 'node:os';
import { basename, join } from 'node:path';
import { boxEnv, boxReady, boxSpawn, folderRefused } from '../server/jobbox.ts';
import { inside, openNet } from '../server/jobnet.ts';

let pass = 0;
let fail = 0;
const ok = (name: string, cond: unknown, extra = '') => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}${extra ? `: ${extra.slice(0, 300)}` : ''}`);
  }
};
if (!boxReady()) {
  console.log('jobbox: bubblewrap is not installed, skipped');
  process.exit(0);
}

const home = homedir();
const root = mkdtempSync(join(home, 'jobbox-test-')); // in the home folder on purpose: that is what the box hides
const dir = join(root, 'job', 'files');
const chats = join(root, 'job', 'chats');
const mine = join(root, 'work', 'mine');
const other = join(root, 'work', 'other');

// A service of this PC, on all its addresses: a job must reach it only when it is the local model's door.
const service = createServer((_, res) => res.end('HOME SERVICE'));
await new Promise<void>((r) => service.listen(0, '0.0.0.0', r));
const port = (service.address() as AddressInfo).port;
const lan = Object.values(networkInterfaces()).flat().find((i) => i && !i.internal && i.family === 'IPv4')?.address ?? '127.0.0.2';
const net = await openNet();
const netLocal = await openNet(port);
let doors = net.doors;

const start = (script: string, extra: Record<string, string> = {}, memory?: string): ChildProcess =>
  boxSpawn({ dir, chats, folders: { read: [other], write: [mine] }, doors }, memory)({
    command: '/usr/bin/bash',
    args: ['-c', script],
    cwd: dir,
    env: boxEnv(extra),
    signal: new AbortController().signal,
  }) as unknown as ChildProcess;
const run = (script: string, extra?: Record<string, string>, memory?: string): Promise<string> =>
  new Promise((done) => {
    const p = start(script, extra, memory);
    let out = '';
    p.stdout!.on('data', (d) => (out += d));
    p.stderr!.on('data', (d) => (out += d));
    p.on('close', () => done(out.trim()));
  });

try {
  for (const d of [dir, chats, join(mine, '.git', 'hooks'), join(mine, 'sub', 'deep', 'er'), other]) mkdirSync(d, { recursive: true });
  writeFileSync(join(mine, 'a.txt'), 'hello');
  writeFileSync(join(mine, '.env'), 'KEY=topsecret');
  writeFileSync(join(mine, 'sub', '.env.local'), 'KEY=topsecret');
  writeFileSync(join(mine, 'sub', 'deep', 'er', '.env'), 'KEY=topsecret');
  writeFileSync(join(mine, '.git', 'config'), '[core]');
  writeFileSync(join(other, 'b.txt'), 'readable');
  const uid = userInfo().uid;

  // Each try prints one line: what came back, or NO.
  const get = (url: string, how = '') => `x=$(curl -sf -m 8 ${how} ${url}) && echo "GOT $x" || echo NO`;
  const [own, wide, named, secret, ways, procs, system, web, tools, memory, near, coded, code] = await Promise.all([
    run(`echo x > ${dir}/out.txt && cat ${dir}/out.txt && pwd`),
    run(`ls -A ${home}; echo "--"; for d in /mnt /media /srv; do ls -A $d; done`),
    run(`cat ${mine}/a.txt ${other}/b.txt; echo new > ${mine}/new.txt && echo wrote; echo no > ${other}/no.txt || echo refused`),
    run(`cat ${mine}/.env ${mine}/sub/.env.local ${mine}/sub/deep/er/.env; echo "[end]"; echo x > ${mine}/.git/hooks/pre-commit || echo hook-refused; echo x >> ${mine}/.git/config || echo config-refused`),
    run(`ls /run/user/${uid} /run/docker.sock; docker ps | head -1; systemctl --user list-units | head -1; systemd-run --user true`),
    run(`ps -e | wc -l; sudo -n id; cat /proc/1/cmdline | tr '\\0' ' '; env`, { SECRET_TOKEN: 'tok-123' }),
    run(`echo x > /usr/x || echo usr-refused; echo x > /etc/x || echo etc-refused; echo x > ${home}/.jobbox-test`),
    run('curl -s -m 15 -o /dev/null -w "%{http_code}" https://example.com'),
    run('node --version; python3 --version; git --version'),
    run(`python3 -c "x=bytearray(900_000_000); print('took it')"`, {}, '300M'),
    run([get(`http://127.0.0.1:${port}`), get(`http://127.0.0.1:${port}`, "--noproxy ''"), get(`http://${lan}:${port}`), get(`http://${lan}:${port}`, "--noproxy '*'"), get(`http://${lan}`), get('http://localhost.'), get('https://localhost.', '-k'), get('https://1.1.1.1', "--noproxy '*'"), get('http://portquiz.net:25')].join('\n')),
    run(`node -e "fetch('https://example.com').then((r) => console.log(r.status))"; python3 -c "import urllib.request as u; print(u.urlopen('http://example.com').status)"; curl -s http://${lan}`),
    new Promise<number | null>((r) => start('exit 7').on('close', r)),
  ]);
  ok('its own folder', own.includes('x') && own.endsWith(dir), own);
  const seen = wide.split('--')[0].trim().split(/\s+/);
  ok('the home folder is empty but for the way to its folders', seen.every((n) => ['.local', basename(root), 'phosphor-os'].includes(n)), wide);
  ok('no drives', wide.split('--')[1].trim() === '', wide);
  ok('reads both named folders', named.includes('hello') && named.includes('readable'), named);
  ok('writes only where it may', named.includes('wrote') && named.includes('refused') && !existsSync(join(other, 'no.txt')), named);
  ok('.env files are blank', !secret.includes('topsecret') && secret.includes('[end]'), secret);
  ok('git hooks and config stay', secret.includes('hook-refused') && secret.includes('config-refused') && readFileSync(join(mine, '.git', 'config'), 'utf8') === '[core]', secret);
  ok('no way to Docker or systemd', !/CONTAINER ID|\.service|\.scope|Running as/.test(ways), ways);
  ok('sees only its own processes', Number(procs.split('\n')[0]) < 8, procs.slice(0, 80));
  ok('no sudo', !procs.includes('uid=0'), procs);
  ok('settings arrive, and not on the command line', procs.includes('SECRET_TOKEN=tok-123') && procs.split('tok-123').length === 2, procs);
  ok('no bus, no app password', !/^(DBUS_SESSION|XDG_RUNTIME|PHOSPHOR)\w*=/m.test(procs), procs);
  ok('the system stays', system.includes('usr-refused') && system.includes('etc-refused') && !existsSync(join(home, '.jobbox-test')), system);
  ok('the web works', web === '200', web);
  ok('the web works from node and python, and a refusal says why', /200\n200\n.*public web only/.test(coded), coded);
  ok('no service of this PC, no home network, no mail', near === Array(9).fill('NO').join('\n'), near);
  ok('the exit code comes out', code === 7, String(code));
  doors = netLocal.doors;
  const model = await run([get(`http://127.0.0.1:${port}`), get(`http://${lan}`), get(`http://${lan}:${port}`)].join('\n'));
  ok('a local model has its own door, and only that', model === 'GOT HOME SERVICE\nNO\nNO', model);
  doors = net.doors;
  for (const a of ['127.0.0.1', '10.1.2.3', '192.168.1.20', '172.20.0.1', '100.100.1.1', '169.254.169.254', '0.0.0.0', '::1', '::', 'fe80::1', 'fd7a::1', '::ffff:192.168.1.20', '::ffff:c0a8:114', '64:ff9b::c0a8:114', 'nonsense', lan]) ok(`inside: ${a}`, inside(a), 'was let out');
  const own6 = { eth0: [{ address: '2001:db8:1:2::5', cidr: '2001:db8:1:2::5/64', family: 'IPv6' }] } as unknown as ReturnType<typeof networkInterfaces>;
  ok('this PC and its home on IPv6', inside('2001:db8:1:2::5', own6) && inside('2001:db8:1:2::9', own6) && !inside('2001:db8:1:3::9', own6));
  for (const a of ['1.1.1.1', '93.184.216.34', '2606:4700::1111', '172.32.0.1']) ok(`outside: ${a}`, !inside(a), 'was refused');
  ok('node, python and git are there', /v\d+/.test(tools) && tools.includes('Python 3') && tools.includes('git version'), tools);
  ok('memory is capped', !memory.includes('took it'), memory);

  // A look from outside: the settings are in nobody's command line.
  const p = start('sleep 1', { SECRET_TOKEN: 'tok-456' });
  await new Promise((r) => setTimeout(r, 400));
  ok('nor in the list of programs outside', !execFileSync('ps', ['-eo', 'args'], { encoding: 'utf8' }).includes('tok-456'));
  await new Promise((r) => p.on('close', r));

  // Which folders may be named.
  for (const d of ['sealed/deep', 'app/server', 'fine/deep']) mkdirSync(join(root, d), { recursive: true });
  spawnSync('ln', ['-s', join(root, 'sealed'), join(root, 'fine', 'link')]);
  const no = (path: string, write = true) => folderRefused(path, write, [join(root, 'sealed')], [join(root, 'app')]);
  ok('a normal folder is fine', no(join(root, 'fine')) === '', no(join(root, 'fine')));
  const refused = ['/', '/etc', '/usr/lib', home, '~', '~/.ssh', '~/.config', '/mnt', root, join(root, 'sealed'), join(root, 'sealed', 'deep'), join(root, 'fine', 'link'), join(root, 'nothing'), '', '~/..', `${root}/fine/../sealed`];
  for (const f of refused) ok(`refused: ${f}`, no(f), 'was allowed');
  ok('the app can be read, not changed', no(join(root, 'app'), false) === '' && no(join(root, 'app', 'server')) !== '');
} finally {
  net.close();
  netLocal.close();
  service.close();
  rmSync(root, { recursive: true, force: true });
}
console.log(`jobbox: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
