// CANVAS: what a path shows as, the safety rules for the files a canvas page may load, live reload, and a chat's
// canvas list. Temp folders only (PHOSPHOR_PHONE_ROOTS points the allowed folders there); no model is called.
//   npx tsx tests/canvas.ts
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Canvas, CanvasItem } from '../shared/protocol.ts';

const tmp = mkdtempSync(join(tmpdir(), 'phosphor-canvas-test-'));
const allowed = join(tmp, 'pc'); // the only folder the "phone" may open
const outside = join(tmp, 'outside');
mkdirSync(allowed);
mkdirSync(outside);
process.env.PHOSPHOR_PHONE_ROOTS = allowed;
process.env.CLAUDE_CONFIG_DIR = join(tmp, 'claude');
const { canvasTarget, CanvasWatch, fingerprint, serveCanvasFile, srcOf, newCanvasKey, cleanCanvas } = await import('../server/canvas.ts');
const { Tab } = await import('../server/tab.ts');

let fail = 0;
const check = (what: string, cond: boolean, detail = '') => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}: ${what}${cond ? '' : ` ${detail}`}`);
};
const refused = async (what: string, input: string, word: RegExp) => {
  try {
    const t = await canvasTarget(input, allowed, docs);
    check(what, false, `shown as ${t.kind}`);
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    check(what, word.test(m), m);
  }
};

const w = (p: string, text: string | Buffer = 'x') => {
  mkdirSync(join(p, '..'), { recursive: true });
  writeFileSync(p, text);
};
const site = join(allowed, 'site');
w(join(site, 'index.html'), '<html><head><title>t</title></head><body><img src="/pic.png"><script src="/assets/app.js"></script></body></html>');
w(join(site, 'assets', 'app.js'), 'fetch("/assets/data.json")');
w(join(site, 'pic.png'), Buffer.from([137, 80, 78, 71]));
w(join(site, '.env'), 'SECRET=1');
w(join(site, '.git', 'config'), '[core]');
w(join(outside, 'private.txt'), 'outside');
symlinkSync(join(outside, 'private.txt'), join(site, 'link.txt'));
w(join(allowed, 'top.html'), '<p>top</p>');
w(join(allowed, 'shot.png'), Buffer.alloc(1000, 1));
w(join(allowed, 'car.glb'), 'glTF');
w(join(allowed, 'models', 'ship.gltf'), '{"asset":{"version":"2.0"}}');
w(join(allowed, 'models', 'ship.bin'), 'bin');
w(join(allowed, 'notes.md'), '# Plan\n');
w(join(allowed, 'run.py'), 'print(1)');
w(join(allowed, 'tool.exe'), 'MZ');
w(join(allowed, 'empty', 'readme.txt'), 'no page');
w(join(outside, 'page.html'), '<p>x</p>');
const docs = { root: join(tmp, 'docsroot'), readonly: [], opened: join(tmp, 'docs-open.json') };
mkdirSync(docs.root);

try {
  // ---------------------------------------------------------------- what a path is
  const url = await canvasTarget('http://localhost:5173/', allowed, docs);
  check('a web address is a site with that address', url.kind === 'site' && url.src === 'http://localhost:5173/' && url.path === '');
  const dir = await canvasTarget(site, allowed, docs);
  check('a folder with index.html is a site named after the folder', dir.kind === 'site' && dir.title === 'site');
  const rel = await canvasTarget('site/index.html', allowed, docs);
  check('a relative path is read from the chat folder; index.html takes the folder name', rel.kind === 'site' && rel.title === 'site', JSON.stringify(rel));
  check('a picture', (await canvasTarget(join(allowed, 'shot.png'), allowed, docs)).kind === 'image');
  check('a .glb model', (await canvasTarget(join(allowed, 'car.glb'), allowed, docs)).kind === 'model');
  check('a .gltf model in its own folder', (await canvasTarget(join(allowed, 'models', 'ship.gltf'), allowed, docs)).kind === 'model');
  check('code is text', (await canvasTarget(join(allowed, 'run.py'), allowed, docs)).kind === 'text');
  const md = await canvasTarget(join(allowed, 'notes.md'), allowed, docs);
  check('Markdown opens in DOCS (an OPEN FILES path)', md.kind === 'md' && !!md.doc?.startsWith('ext:'), JSON.stringify(md));
  await refused('a page right in a drive root is too wide to share', join(allowed, 'top.html'), /too wide/);
  await refused('a folder without index.html', join(allowed, 'empty'), /no index\.html/);
  await refused('a file outside the allowed folders', join(outside, 'page.html'), /outside/);
  await refused('a secret file', join(site, '.env'), /secret/);
  await refused('an unknown kind', join(allowed, 'tool.exe'), /can't show \.exe/);
  await refused('a missing file', join(allowed, 'nope.png'), /not found/);

  // ---------------------------------------------------------------- serving
  const key = newCanvasKey();
  const items: CanvasItem[] = [];
  const add = async (id: string, input: string) => {
    const t = await canvasTarget(input, allowed, docs);
    items.push({ id, kind: t.kind, title: t.title, path: t.path, src: t.src ?? srcOf(key, id, t), rev: 0, at: 0, by: 'agent' });
    return items.at(-1)!;
  };
  const siteItem = await add('s1', site);
  const picItem = await add('p1', join(allowed, 'shot.png'));
  await add('g1', join(allowed, 'models', 'ship.gltf'));
  const canvas: Canvas = { key, items, current: 's1', open: true };
  const server = createServer((req, res) => serveCanvasFile(res, new URL(req.url ?? '/', 'http://x'), (k) => (k === key ? canvas : undefined), req.headers.range));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  const get = (path: string, headers: Record<string, string> = {}) =>
    new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }>((ok, bad) => {
      const r = request({ host: '127.0.0.1', port, path, headers }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (c: string) => (body += c));
        res.on('end', () => ok({ status: res.statusCode ?? 0, headers: res.headers, body }));
      });
      r.on('error', bad);
      r.end();
    });
  const page = await get(siteItem.src);
  check('the site page is sent', page.status === 200 && page.body.includes('<title>t</title>'), `${page.status}`);
  check('it is sandboxed and only this app may frame it', String(page.headers['content-security-policy']).startsWith('sandbox allow-scripts') && String(page.headers['content-security-policy']).includes("frame-ancestors 'self'"));
  check('its root paths point at its own folder', page.body.includes(`src="/canvas/v/${key}/s1/assets/app.js"`) && page.body.includes(`src="/canvas/v/${key}/s1/pic.png"`), page.body.slice(0, 400));
  check('the mending script knows the canvas path', page.body.includes('"/canvas/v/"'));
  const js = await get(`/canvas/v/${key}/s1/assets/app.js`);
  check('a script inside the site is sent, its /assets/ paths pointed at the site', js.status === 200 && js.body.includes(`/canvas/v/${key}/s1/assets/data.json`), js.body);
  check('a dot file is never sent', (await get(`/canvas/v/${key}/s1/.env`)).status === 404);
  check('nor a file in a dot folder', (await get(`/canvas/v/${key}/s1/.git/config`)).status === 404);
  check('nor ../ out of the folder', (await get(`/canvas/v/${key}/s1/%2E%2E/top.html`)).status === 404);
  check('nor a link that points out of the folder', (await get(`/canvas/v/${key}/s1/link.txt`)).status === 404);
  check('a wrong key gets nothing', (await get(`/canvas/v/${newCanvasKey()}/s1/`)).status === 404);
  const pic = await get(picItem.src, { Range: 'bytes=0-9' });
  check('a picture is sent, with ranges', pic.status === 206 && pic.headers['content-range'] === 'bytes 0-9/1000', `${pic.status} ${pic.headers['content-range']}`);
  check('a single file item sends only that file', (await get(`/canvas/v/${key}/p1/car.glb`)).status === 404);
  const bin = await get(`/canvas/v/${key}/g1/ship.bin`);
  check('a .gltf item sends the files beside it', bin.status === 200 && bin.body === 'bin');
  server.close();

  // ---------------------------------------------------------------- live reload
  const f1 = await fingerprint(siteItem);
  w(join(site, 'assets', 'app.js'), 'fetch("/assets/data.json"); // edited, longer');
  check('a changed file inside the site changes its fingerprint', f1 !== (await fingerprint(siteItem)));
  const f2 = await fingerprint(siteItem);
  w(join(site, 'node_modules', 'x', 'index.js'), 'big');
  w(join(site, '.cache', 'y'), 'z');
  check('node_modules and dot folders are not watched', f2 === (await fingerprint(siteItem)));
  let fired = 0;
  let shown = true;
  const watch = new CanvasWatch('p1', picItem, () => shown, () => fired++);
  await new Promise((r) => setTimeout(r, 400));
  w(join(allowed, 'shot.png'), Buffer.alloc(1200, 2));
  await new Promise((r) => setTimeout(r, 4000));
  check('a change fires once, after the file stops changing', fired === 1, `fired ${fired}`);
  shown = false;
  w(join(allowed, 'shot.png'), Buffer.alloc(1300, 3));
  await new Promise((r) => setTimeout(r, 3300));
  check('nothing is checked while no page shows the chat', fired === 1, `fired ${fired}`);
  shown = true;
  await new Promise((r) => setTimeout(r, 3300));
  check('a change made meanwhile fires once the chat shows again', fired === 2, `fired ${fired}`);
  watch.stop();

  // ---------------------------------------------------------------- a chat's canvas
  const sent: unknown[] = [];
  const tab = new Tab((ev) => sent.push(ev), { cwd: allowed, model: 'opus', mode: 'default' });
  const a = await tab.showCanvas(join(allowed, 'shot.png'), 'agent');
  check('show: the canvas opens on the item', tab.canvas?.open === true && tab.canvas.current === a.id && tab.canvas.items.length === 1);
  check('show sends the canvas to the page', sent.some((e) => (e as { key?: string }).key === 'canvas'));
  const b = await tab.showCanvas('site', 'you', 'My site');
  check('a second item goes on top, with its own title', tab.canvas?.current === b.id && b.title === 'My site' && tab.canvas.items.length === 2);
  const again = await tab.showCanvas(join(allowed, 'shot.png'), 'agent');
  check('the same file again: same item, reloaded, back on top', again.id === a.id && again.rev === 1 && tab.canvas?.items.length === 2 && tab.canvas.items.at(-1)?.id === a.id);
  tab.canvasAction('close');
  check('CLOSE closes it', tab.canvas?.open === false);
  tab.canvasAction('pick', b.id);
  check('a pick from the list opens that item', tab.canvas?.open === true && tab.canvas.current === b.id);
  tab.canvasAction('remove', b.id);
  check('removing the shown item shows the one before it', tab.canvas?.current === a.id && tab.canvas.items.length === 1);
  tab.canvasAction('remove', a.id);
  check('removing the last one closes the canvas', tab.canvas?.open === false && tab.canvas.current === null);
  tab.close();
  check('a saved canvas with a bad current item falls back to the newest', cleanCanvas({ key: newCanvasKey(), items: [a], current: 'gone', open: true })?.current === a.id);
  check('a broken saved canvas is dropped', cleanCanvas({ key: 'short', items: [] }) === undefined);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
