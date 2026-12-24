// "Own art": the server's picture folder (server/art.ts) and the picture's turn (5 minutes) (web/src/themeart.ts). Temp folder only.
//   npx tsx tests/art.ts

import { mkdirSync, mkdtempSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { artFile, listArt, serveArt } from '../server/art.ts';
import { pickArt, TURN } from '../web/src/themeart.ts';

let pass = 0;
let fail = 0;
const ok = (what: string, cond: boolean, got: unknown = '') => {
  if (cond) {
    pass++;
    console.log(`PASS: ${what}`);
  } else {
    fail++;
    console.log(`FAIL: ${what}\n  got  ${JSON.stringify(got)}`);
  }
};

const tmp = mkdtempSync(join(tmpdir(), 'art-'));
const dir = join(tmp, 'art');
ok('no folder: empty list', JSON.stringify(listArt(dir)) === '{}', listArt(dir));

mkdirSync(join(dir, 'quest', 'folder.png'), { recursive: true });
mkdirSync(join(dir, 'Bad Name'));
for (const f of ['b.png', 'a b.JPG', '.hidden.png', 'notes.txt', 'big.webp']) writeFileSync(join(dir, 'quest', f), 'x');
truncateSync(join(dir, 'quest', 'big.webp'), 20 * 1024 * 1024 + 1);
writeFileSync(join(tmp, 'secret.png'), 'secret');
symlinkSync(join(tmp, 'secret.png'), join(dir, 'quest', 'out.png'));
symlinkSync(join(dir, 'quest', 'b.png'), join(dir, 'quest', 'in.png'));
const list = listArt(dir);
ok('list: sorted pictures only', JSON.stringify(list) === '{"quest":["a b.JPG","b.png","in.png"]}', list);

const server = createServer((req, res) => serveArt(req, res, new URL(req.url ?? '/', 'http://x').pathname, dir));
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

const good = await fetch(`${base}/art/quest/a%20b.JPG`);
ok('good file', good.status === 200 && (await good.text()) === 'x', good.status);
ok('type', good.headers.get('content-type') === 'image/jpeg', good.headers.get('content-type'));
ok('headers', good.headers.get('x-content-type-options') === 'nosniff' && good.headers.get('cache-control') === 'private, max-age=3600');

for (const [what, path] of [
  ['link that leaves the folder', 'quest/out.png'],
  ['encoded slash', 'quest/..%2F..%2Fsecret.png'],
  ['encoded backslash', 'quest/..%5Csecret.png'],
  ['bad % code', 'quest/%zz.png'],
  ['zero byte', 'quest/b%00.png'],
  ['hidden file', 'quest/.hidden.png'],
  ['other extension', 'quest/notes.txt'],
  ['folder', 'quest/folder.png'],
  ['over 20 MB', 'quest/big.webp'],
  ['missing file', 'quest/none.png'],
  ['bad theme name', 'Bad%20Name/b.png'],
  ['theme only', 'quest'],
  ['too deep', 'quest/folder.png/b.png'],
]) {
  const r = await fetch(`${base}/art/${path}`);
  ok(`404: ${what}`, r.status === 404, r.status);
}
ok('404: not a GET', (await fetch(`${base}/art/quest/b.png`, { method: 'POST' })).status === 404);
ok('dot-dot names refused', artFile(dir, '..', 'secret.png') === null && artFile(dir, 'quest', '../../secret.png') === null);
server.close();
rmSync(tmp, { recursive: true, force: true });

const built = [{ id: 'one' }, { id: 'two' }];
const h = TURN;
ok('auto: built-ins take turns', pickArt('auto', [], built, 0) === 'built:one' && pickArt(undefined, [], built, h) === 'built:two' && pickArt('auto', [], built, 2 * h + 5) === 'built:one');
ok('auto: same for the whole turn', pickArt('auto', [], built, h) === pickArt('auto', [], built, 2 * h - 1));
ok('auto: own before built-in', pickArt('auto', ['x.png'], built, h) === 'own:x.png');
ok('saved choice kept', pickArt('built:two', ['x.png'], built, 0) === 'built:two');
ok('gone choice counts as auto', pickArt('own:gone.png', ['x.png'], built, 0) === 'own:x.png');
ok('no pictures', pickArt('auto', [], [], 0) === '');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
