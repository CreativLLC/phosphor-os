// The first visit in a browser starts quiet (MODERN, side panels hidden); a browser that has used the app keeps its look.
// Runs the inline script of web/index.html and web/login.html on a tiny fake page. Run: npx tsx tests/firststart.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

type Opts = { saved?: Record<string, string>; search?: string; shell?: { platform: string }; light?: boolean };

function open(page: string, o: Opts = {}) {
  const html = readFileSync(new URL(`../web/${page}`, import.meta.url), 'utf8');
  const code = /<script>([\s\S]*?)<\/script>/.exec(html)![1];
  const classes = new Set<string>();
  const dataset: Record<string, string> = { phosphor: 'amber', crt: 'high', size: 'm' };
  const store: Record<string, string> = { ...o.saved };
  const methods = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v) };
  // Object.keys(localStorage) gives the saved keys only, as in a browser.
  const localStorage = new Proxy(store, { get: (t, k: string) => (k in methods ? methods[k as keyof typeof methods] : t[k]) });
  const document = { documentElement: { dataset, classList: { add: (c: string) => void classes.add(c), remove: (c: string) => void classes.delete(c) } }, querySelector: () => ({ content: '' }) };
  const matchMedia = (q: string) => ({ matches: q.includes('light') ? !!o.light : false });
  const run = new Function('document', 'localStorage', 'sessionStorage', 'matchMedia', 'window', 'location', 'setTimeout', code);
  run(document, localStorage, { getItem: () => '1' }, matchMedia, { phosphorShell: o.shell }, { search: o.search ?? '' }, () => 0);
  return { theme: dataset.theme, classes, store };
}

const themes = readFileSync(new URL('../web/src/themes.ts', import.meta.url), 'utf8');
const quiet = { left: true, right: true };

for (const page of ['index.html', 'login.html']) {
  // New browser: MODERN in the system's brightness, both panels saved as hidden.
  for (const light of [false, true]) {
    const r = open(page, { light });
    const color = light ? 'white' : 'black';
    assert.equal(r.theme, `modern-${color}`, page);
    assert.ok(themes.includes(`modern('${color}'`), `themes.ts has no MODERN ${color}`);
    assert.deepEqual(JSON.parse(r.store['phosphor.settings']), { theme: `modern-${color}` });
    assert.deepEqual(JSON.parse(r.store['phosphor.view']), quiet);
  }
  // Used before, never picked a look: still amber, nothing written.
  const view = JSON.stringify({ left: false, right: false });
  const old = open(page, { saved: { 'phosphor.copied': '1', 'phosphor.view': view } });
  assert.equal(old.theme, 'amber');
  assert.equal(old.store['phosphor.settings'], undefined);
  assert.equal(old.store['phosphor.view'], view);
  // From the time it was called Retro Claude: its look comes along.
  assert.equal(open(page, { saved: { 'retro.settings': '{"theme":"lcars"}' } }).theme, 'lcars');
  // A picked look stays.
  assert.equal(open(page, { saved: { 'phosphor.settings': '{"theme":"dungeon"}' } }).theme, 'dungeon');
  // The demo and the Linux desktop app keep amber; the Windows app starts quiet.
  assert.equal(open(page, { search: '?demo=1' }).theme, 'amber');
  assert.equal(open(page, { shell: { platform: 'linux' } }).theme, 'amber');
  assert.equal(open(page, { shell: { platform: 'win32' } }).theme, 'modern-black');
}

// Login first, then the app: the second page sees the saved start and hides both panels.
const login = open('login.html');
const app = open('index.html', { saved: login.store });
assert.equal(app.theme, 'modern-black');
assert.ok(app.classes.has('hide-left') && app.classes.has('hide-right'));

console.log('firststart: all passed');
