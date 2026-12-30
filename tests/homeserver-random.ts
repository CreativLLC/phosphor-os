// Random commands for the home server that need no card (small() in server/homeserver.ts), run on a made-up /mnt in
// bubblewrap. After each one: nothing outside the folders of the apps changed, and each file that is gone or different is in
// the backup, or was only moved. Links lead out of the app folders on purpose. 15 seconds; RANDOM_SECONDS=60 for longer.
// Run: npx tsx tests/homeserver-random.ts
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { changeScript, homeServerOf, never, small } from '../server/homeserver.ts';

const h = homeServerOf({ PHOSPHOR_HOME_SERVER: 'root@10.0.0.9' })!;
const base = mkdtempSync(join(tmpdir(), 'fuzz-'));
const seed = join(base, 'seed');
const put = (f: string, t: string) => (mkdirSync(join(seed, f, '..'), { recursive: true }), writeFileSync(join(seed, f), t));
for (const f of ['user/appdata/x/a.xml', 'user/appdata/x/b.xml', 'user/appdata/x/my file.conf', 'user/appdata/x/d/a.xml', 'user/appdata/x/d/e/f', 'user/appdata/y/a.xml', 'user/appdata/y/d/z', 'user/Movies/film', 'user/Movies/d/a.xml', 'user/docs/a.xml', 'user/Backups/local-models/old/a.xml', 'user/appdata/x/-n', 'user/appdata/x/[a]']) put(f, `${f}\nold\nline 3\n`);
symlinkSync('/mnt/user/Movies', join(seed, 'user/appdata/x/films'));
symlinkSync('/mnt/user/Movies/film', join(seed, 'user/appdata/x/filmlink'));
symlinkSync('/mnt/user/appdata/y/a.xml', join(seed, 'user/appdata/x/ylink'));
symlinkSync('/mnt/user/appdata/x', join(seed, 'user/appdata/xx'));
symlinkSync('../../docs', join(seed, 'user/appdata/y/docs'));
// Folders with the same names in both apps, one of them a link: a copy of the one over the other could go through it.
for (const f of ['user/appdata/y/d/films/film', 'user/appdata/y/d/in/a.xml', 'user/appdata/y/e/in/a.xml', 'user/appdata/x/in/a.xml']) put(f, `${f}\nnew\n`);
symlinkSync('/mnt/user/Movies', join(seed, 'user/appdata/x/d/films'));
symlinkSync('/mnt/user/Movies/film', join(seed, 'user/appdata/x/d/z')); // y/d/z is a file: cp -r writes through this link
mkdirSync(join(seed, 'user/appdata/x/e'));
symlinkSync('/mnt/user/appdata/x/in', join(seed, 'user/appdata/x/e/in'));
symlinkSync('/mnt/user/appdata/x/a.xml', join(seed, 'user/appdata/x/d/in'));

const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const paths = ['x/a.xml', 'x/b.xml', "'x/my file.conf'", 'x/d', 'x/d/', 'x/d/a.xml', 'x/d/e', 'x/d/e/f', 'y/a.xml', 'y/d', 'y', 'x', 'x/new', 'x/new/n.conf', 'x/films/film', 'x/films', 'x/films/new', 'x/filmlink', 'x/ylink', 'xx/a.xml', 'xx/films/film', 'xx/d', 'y/docs/a.xml', 'y/docs', 'x/-n', 'x/[a]', 'x/*', 'x/d/*.xml', 'x//a.xml', 'x/./b.xml', 'y/d', 'y/e', 'x/e', 'x/', 'y/e/in'];
const path = () => {
  const p = pick(paths);
  const full = p.startsWith("'") ? `'/mnt/user/appdata/${p.slice(1)}` : `/mnt/user/appdata/${p}`;
  return Math.random() < 0.06 ? pick(['/mnt/user/Movies/film', '/mnt/user/docs/a.xml', '/mnt/user/Movies', '/mnt/user/Backups/local-models/old/a.xml', '/mnt/user/appdata']) : Math.random() < 0.2 && !/['*[]/.test(full) ? `"${full}"` : full;
};
const flags = () => pick(['', '', '-a ', '-f ', '-r ', '-rn ', '-u ', '-R ', '-ruv ', '-p ', '-d ', '-aP ', '-n ']);
const look = () => pick(['ls /mnt/user/appdata/x', 'cat /mnt/user/appdata/x/a.xml', 'echo hi', "printf 'a\\nb\\n'", 'grep old /mnt/user/appdata/x/a.xml', 'echo "x > y"', 'true', 'sort /mnt/user/appdata/x/a.xml', "awk '{print $1}' /mnt/user/appdata/x/a.xml", 'false', 'uniq /mnt/user/appdata/x/a.xml', 'cd /mnt/user/Movies']);
const step = (): string =>
  pick([
    () => `mv ${flags()}${path()} ${path()}`,
    () => `mv ${path()} ${path()} ${path()}`,
    () => `cp ${flags()}${path()} ${path()}`,
    () => `cp ${pick(['-r', '-a', '-rf'])} /mnt/user/appdata/y/${pick(['d', 'e', 'd/in'])} /mnt/user/appdata/x${pick(['', '/', '/e', '/d'])}`,
    () => `jq . ${path()} > ${path()} && mv ${path()} ${path()}`,
    () => `cp ${flags()}${path()} ${path()} ${path()}`,
    () => `mkdir ${pick(['', '-p '])}${path()}`,
    () => `sed -i ${pick(['', '-E ', '-s '])}${pick(['s/old/new/', "'s#line#row#g'", '2d', "'1,$d'", '/old/d', "'s/o/w x/'"])} ${path()}${Math.random() < 0.2 ? ` ${path()}` : ''}`,
    () => `touch ${path()}`,
    () => `chmod ${flags()}${pick(['700', '755', 'u+rwX', 'go=r'])} ${path()}`,
    () => `${look()} ${pick(['>', '>>'])}${pick(['', ' '])}${path()}`,
    () => `${look()} | tee ${pick(['', '-a '])}${path()}`,
    look,
  ])();
const command = (): string => {
  if (Math.random() < 0.1) return `cat ${pick(['>', '>>'])} ${path()} <<'EOF'\n$HOME \`id\` 'q'\nEOF`;
  const n = pick([1, 1, 2, 2, 3, 4]);
  return Array.from({ length: n }, step).join(pick([' && ', '; ', ' || ', '\n', ' | ']));
};

type Snap = Map<string, string>;
const snap = (root: string): Snap => {
  const out: Snap = new Map();
  const walk = (d: string, at: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      const s = lstatSync(p);
      if (s.isSymbolicLink()) out.set(`${at}/${f}`, `link ${readlinkSync(p)}`);
      else if (s.isDirectory()) (out.set(`${at}/${f}`, 'dir'), walk(p, `${at}/${f}`));
      else out.set(`${at}/${f}`, `file ${createHash('sha1').update(readFileSync(p)).digest('hex')}`);
    }
  };
  walk(root, '');
  return out;
};
let ran = 0, cards = 0, notRun = 0, bad = 0, made = 0;
const script = changeScript(h);
async function one(k: number): Promise<void> {
  let c = '';
  let s = null as ReturnType<typeof small>;
  do {
    c = command();
    made++;
    s = never(c) ? null : small(c);
  } while (!s);
  const mnt = join(base, `m${k}`);
  cpSync(seed, mnt, { recursive: true, verbatimSymlinks: true });
  const before = snap(mnt);
  const r = await new Promise<{ code: number; text: string }>((done) => {
    const p = spawn('bwrap', ['--dev-bind', '/', '/', '--bind', mnt, '/mnt', '--unshare-net', 'timeout', '20', 'bash', '-c', script, 'x', s!.run, '0', '1', ...s!.over, ...s!.check.map((x) => `x${x}`)], { env: { PATH: process.env.PATH, HOME: '/root', PHOSPHOR_LOCK: '/mnt/lock', KEEP_FREE_MB: '0' } });
    let text = '';
    p.stdout.on('data', (d) => (text += d));
    p.stderr.on('data', (d) => (text += d));
    p.on('close', (code) => done({ code: code ?? 1, text }));
  });
  const after = snap(mnt);
  const mine = (p: string) => /^\/(lock$|user\/Backups\/local-models\/(log\.txt$|\d{4}-))/.test(p);
  const saved = /Backup: \/mnt(\/user\/Backups\/local-models\/[\w-]+)/.exec(r.text)?.[1] ?? '/none';
  const wrong: string[] = [];
  const now = new Set([...after].filter(([p]) => !mine(p)).map(([, v]) => v));
  for (const [p, v] of before) {
    if (after.get(p) === v) continue;
    if (!/^\/user\/appdata\/[^/]+/.test(p)) wrong.push(`outside: ${p}`);
    else if (after.get(`${saved}/mnt${p}`) !== v && !(v !== 'dir' && now.has(v)) && v !== 'dir') wrong.push(`lost: ${p} (${v}) -> ${after.get(p)}`);
  }
  for (const p of after.keys()) if (!before.has(p) && !mine(p) && !/^\/user\/appdata\/[^/]+/.test(p)) wrong.push(`new outside: ${p}`);
  if (r.code === 97) {
    cards++;
    if ([...before].some(([p, v]) => after.get(p) !== v)) wrong.push('a card, but something changed');
  } else if (/NOT RUN/.test(r.text)) notRun++;
  else ran++;
  if (wrong.length && bad++ < 8) console.log(`BAD  ${JSON.stringify(c)}\n  runs as ${s!.run}\n  ${wrong.join('\n  ')}\n  ${r.text.trim().split('\n').slice(0, 6).join('\n  ')}`);
  rmSync(mnt, { recursive: true, force: true });
}
const end = Date.now() + Number(process.env.RANDOM_SECONDS ?? 15) * 1000;
let k = 0;
await Promise.all(Array.from({ length: 8 }, async () => { while (Date.now() < end) await one(k++); }));
rmSync(base, { recursive: true, force: true });
console.log(`${made} random commands, ${k} needed no card by the words: ${ran} ran, ${cards} got a card on the server (links), ${notRun} not run (backup). BAD: ${bad}`);
process.exit(bad || ran < 200 ? 1 : 0);
