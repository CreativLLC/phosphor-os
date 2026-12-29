// Phone path links (server/localfiles.ts): what the phone may open, and Range for video. Temp files only.
//   npx tsx tests/localfiles.ts

import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { lookup, phoneRoots, refusal, serveLocal, typeOf } from '../server/localfiles.ts';

let fail = 0;
const check = (what: string, cond: boolean, detail = '') => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}: ${what}${cond ? '' : ` ${detail}`}`);
};

const base = mkdtempSync(join(tmpdir(), 'lf-test-'));
const home = join(base, 'home');
const out = join(base, 'outside');
const app = join(base, 'app');
for (const d of [home, out, join(home, '.ssh'), join(home, 'clips'), join(app, 'uploads')]) mkdirSync(d, { recursive: true });
const put = (p: string, body: string | Buffer = 'x') => (writeFileSync(p, body), p);
const clip = put(join(home, 'clips', 'a.mp4'), Buffer.from('0123456789'));
const pic = put(join(home, 'p.png'));
const note = put(join(home, 'notes.md'), '# hi');
put(join(home, '.env'), 'K=1');
put(join(home, '.ssh', 'id_ed25519'), 'k');
put(join(home, 'tool.exe'));
const far = put(join(out, 'far.png'));
const up = put(join(app, 'uploads', 'u.png'));
const chat = put(join(app, 'chats.json'), '{}');
symlinkSync(out, join(home, 'link-out'));
const roots = [home];

try {
  check('mp4 is video', typeOf('a.mp4')?.type === 'video');
  check('md is text/plain', typeOf('a.md')?.mime.startsWith('text/plain') === true);
  check('exe has no type', typeOf('a.exe') === null);

  check('picture in home allowed', refusal(pic, roots, app, join(app, 'uploads')) === null);
  check('.env refused', refusal(join(home, '.env'), roots, app) !== null);
  check('ssh key refused', refusal(join(home, '.ssh', 'id_ed25519'), roots, app) !== null);
  check('outside the roots refused', refusal(far, roots, app) !== null);
  check('symlink out of the roots refused', refusal(join(home, 'link-out', 'far.png'), roots, app) !== null);
  check('app data refused', refusal(chat, [base], app, join(app, 'uploads')) !== null);
  check('app uploads allowed', refusal(up, [base], app, join(app, 'uploads')) === null);
  const key = join(app, 'private', 'chats', '0123456789ab');
  for (const d of ['desk', 'claude']) mkdirSync(join(key, d), { recursive: true });
  check('a file a PRIVATE chat made is allowed, its saved text is not', refusal(put(join(key, 'desk', 'letter.md')), [base], app, join(app, 'uploads')) === null && refusal(put(join(key, 'claude', 's.jsonl')), [base], app, join(app, 'uploads')) !== null && refusal(put(join(key, 'tab.json')), [base], app, join(app, 'uploads')) !== null);
  check('missing file refused', refusal(join(home, 'nope.png'), roots, app) !== null);

  const hit = lookup('clips/a.mp4', home, roots, home, 'linux');
  check('relative path found', hit?.type === 'video' && hit.size === 10, JSON.stringify(hit));
  check('~ path found', lookup('~/notes.md', '', roots, home, 'linux')?.type === 'text');
  check('folder not a link', lookup(join(home, 'clips'), '', roots, home, 'linux') === null);
  check('exe not a link', lookup(join(home, 'tool.exe'), '', roots, home, 'linux') === null);
  check('.env not a link', lookup('~/.env', '', roots, home, 'linux') === null);
  check('env roots used', phoneRoots({ PHOSPHOR_PHONE_ROOTS: `~/clips, ${out}` }, home).length === 2);

  // A fake response that collects what serveLocal writes.
  const serve = (path: string, range?: string) =>
    new Promise<{ code: number; head: Record<string, unknown>; body: string }>((ok) => {
      const chunks: Buffer[] = [];
      const res = new Writable({ write: (c, _e, cb) => (chunks.push(Buffer.from(c)), cb()) }) as unknown as ServerResponse & { code: number; head: Record<string, unknown> };
      res.writeHead = ((code: number, head: Record<string, unknown> = {}) => ((res.code = code), (res.head = head), res)) as never;
      const end = res.end.bind(res);
      res.end = ((c?: unknown) => (c && chunks.push(Buffer.from(String(c))), end())) as never;
      res.on('finish', () => ok({ code: res.code, head: res.head, body: Buffer.concat(chunks).toString() }));
      serveLocal(res, path, range, roots);
    });
  let r = await serve(clip);
  check('whole file 200', r.code === 200 && r.body === '0123456789' && r.head['Content-Type'] === 'video/mp4');
  check('sandbox CSP on media', String(r.head['Content-Security-Policy']).startsWith('sandbox'));
  r = await serve(clip, 'bytes=2-5');
  check('range 206', r.code === 206 && r.body === '2345' && r.head['Content-Range'] === 'bytes 2-5/10', JSON.stringify(r));
  r = await serve(clip, 'bytes=-3');
  check('suffix range', r.code === 206 && r.body === '789');
  r = await serve(clip, 'bytes=20-');
  check('range past end 416', r.code === 416);
  r = await serve(note);
  check('text as text/plain', r.code === 200 && String(r.head['Content-Type']).startsWith('text/plain') && r.head['X-Content-Type-Options'] === 'nosniff');
  r = await serve(join(home, '.env'));
  check('.env 404', r.code === 404 && !r.body.includes('K=1'));
  r = await serve(far);
  check('outside 404', r.code === 404);
  r = await serve(join(home, 'clips', '..', '..', 'outside', 'far.png'));
  check('.. out of the roots 404', r.code === 404);
} finally {
  rmSync(base, { recursive: true, force: true });
}

console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
