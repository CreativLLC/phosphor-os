// Pick a model, then sign in (server/signin.ts): who is connected, the makers' own login commands, and the model list of a
// new install, before and after a sign-in, in a whole copy of the app. Made-up tools stand in for claude, codex and agy
// (fixtures/signin/fake-tool.mjs): no real account, no browser.
//   npx tsx tests/signin.ts

import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ModelsResponse, SigninMaker, SigninResponse } from '../shared/protocol.ts';
import { fakeModel, TestApp, until, wait } from './fixtures/testapp.ts';

let fail = 0;
const check = (what: string, cond: boolean, detail = '') => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}: ${what}${cond ? '' : ` ${detail}`}`);
};
const FAKE = join(import.meta.dirname, 'fixtures', 'signin', 'fake-tool.mjs');
const install = (home: string, name: string) => {
  const dir = join(home, '.local', 'bin');
  mkdirSync(dir, { recursive: true });
  copyFileSync(FAKE, join(dir, name));
  chmodSync(join(dir, name), 0o755);
  return join(dir, name);
};

// ---- the server part alone
const tmp = mkdtempSync(join(tmpdir(), 'phosphor-signin-test-'));
const real = process.env.HOME;
process.env.HOME = tmp; // before the app's files load: their paths start here
for (const k of Object.keys(process.env)) if (k.startsWith('PHOSPHOR_') || k === 'CODEX_HOME') delete process.env[k];
process.env.PATH = `${join(process.execPath, '..')}:/usr/bin:/bin`; // no codex or agy of this PC
const { isMaker, makerStates, offers, signinStatus, startSignin, stopSignin, tools } = await import('../server/signin.ts');
const { findTool } = await import('../server/config.ts');
tools.claude.bin = () => install(tmp, 'claude');
const log = () => (existsSync(join(tmp, 'tool.log')) ? readFileSync(join(tmp, 'tool.log'), 'utf8') : '');
const phase = async (m: SigninMaker) => (await signinStatus()).makers[m].run;
const later = async (m: SigninMaker, want: string) => {
  for (let i = 0; i < 100 && (await phase(m))?.phase !== want; i++) await wait(30);
  return phase(m);
};
try {
  check('a tool that is nowhere: the usual place, for the message', findTool('codex') === join(tmp, '.local', 'bin', 'codex') && findTool('codex', '/own/codex') === '/own/codex');
  check('new PC: Claude needs a login, the others their program', JSON.stringify(await makerStates()) === '{"claude":"login","gpt":"install","gemini":"install"}', JSON.stringify(await makerStates()));
  const s = await signinStatus();
  check("the maker's own install line and page; none for Claude (it comes with the app)", /chatgpt\.com\/codex\/install/.test(s.makers.gpt.install?.command ?? '') && /antigravity\.google/.test(s.makers.gemini.install?.page ?? '') && !s.makers.claude.install);
  check('no program: no sign-in starts', 'error' in (await startSignin('gpt')) && !(await phase('gpt')));
  install(tmp, 'codex');
  install(tmp, 'agy');
  check('installed while the app runs: seen', JSON.stringify(await makerStates()) === '{"claude":"login","gpt":"login","gemini":"login"}');

  const o = offers(await makerStates());
  check('the picker offers GPT and Gemini, each marked with its maker', o.some((m) => m.value === 'gpt:gpt-6.3-astra' && m.signin === 'gpt') && o.some((m) => m.value === 'gemini:gemini-4-neon' && m.signin === 'gemini') && o.every((m) => m.signin));
  check('connected makers are not offered', offers({ claude: 'login', gpt: 'ready', gemini: 'ready' }).length === 0);
  process.env.PHOSPHOR_GPT_MODELS = 'off';
  process.env.PHOSPHOR_GEMINI_HIDE = 'gemini';
  check('turned off in .env: not offered', offers(await makerStates()).length === 0);
  delete process.env.PHOSPHOR_GPT_MODELS;
  delete process.env.PHOSPHOR_GEMINI_HIDE;

  for (const [m, name, cmd] of [['claude', 'claude', 'claude auth login'], ['gpt', 'codex', 'codex login'], ['gemini', 'agy', 'agy login']] as const) {
    await Promise.all([startSignin(m), startSignin(m)]); // two clicks
    await until(`${m}: the page`, () => log().includes(cmd));
    for (let i = 0; i < 100 && !(await phase(m))?.url; i++) await wait(30);
    const r = await phase(m);
    check(`${m}: its own login runs, once, and gives its page`, r?.phase === 'open' && r.url === `https://login.example/${name}?state=secret-code` && log().split('\n').filter((l) => l === cmd).length === 1, JSON.stringify(r));
    writeFileSync(join(tmp, `finish-${name}`), '');
    const end = await later(m, 'done');
    check(`${m}: finished on the page: connected`, end?.phase === 'done' && !end.url && (await makerStates())[m] === 'ready', JSON.stringify(end));
    check(`${m}: connected already: no second login`, 'error' in (await startSignin(m)));
    rmSync(join(tmp, `finish-${name}`));
    rmSync(name === 'codex' ? join(tmp, '.codex', 'auth.json') : join(tmp, `.signed-${name}`));
  }

  writeFileSync(join(tmp, 'fail-codex'), '');
  await startSignin('gpt');
  const bad = await later('gpt', 'failed');
  check('refused: says why and the way by hand, without the link (it holds a code)', bad?.phase === 'failed' && /access denied/.test(bad.error ?? '') && /codex login/.test(bad.error ?? '') && !/secret-code/.test(JSON.stringify(bad)), JSON.stringify(bad));
  rmSync(join(tmp, 'fail-codex'));
  await startSignin('gpt');
  check('try again: a new one starts', (await phase('gpt'))?.phase === 'open');
  await until('the page', () => log().split('\n').filter((l) => l === 'codex login').length === 3); // signed in, refused, this one
  stopSignin('gpt');
  await until('the tool to stop', () => log().includes('codex stopped'));
  check('CANCEL stops the tool and forgets it', !(await phase('gpt')) && (await makerStates()).gpt === 'login');

  writeFileSync(join(tmp, 'noscreen-agy'), '');
  await startSignin('gemini');
  const blind = await later('gemini', 'failed');
  check('no screen, a code to type: not asked for, the way by hand instead', /terminal and run: agy login/.test(blind?.error ?? ''), JSON.stringify(blind));
  await until('the tool to stop', () => log().includes('agy stopped'));
  check('only the three makers', isMaker('gpt') && !isMaker('constructor') && !isMaker(undefined));
} finally {
  rmSync(tmp, { recursive: true, force: true });
  process.env.HOME = real;
}

// ---- a new install, the whole app: Claude Code as it comes with the app, in an empty home (so nobody is signed in)
const fake = await fakeModel();
const app = new TestApp(fake);
try {
  app.extra = { PHOSPHOR_AGY: '', PATH: `${join(process.execPath, '..')}:/usr/bin:/bin` };
  await app.start('');
  const models = async () => (await (await app.api('/api/models')).json()) as ModelsResponse;
  const post = (path: string, body: unknown, type = 'application/json') => app.api(path, { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) });
  const status = async () => (await (await app.api('/api/signin')).json()) as SigninResponse;
  const first = await models();
  check('new install: Claude is in the list, marked', first.models.length >= 3 && first.models.every((m) => m.signin === 'claude'), JSON.stringify(first.models.map((m) => [m.value, m.signin])));
  check('new install: GPT and Gemini are offered', !!first.offers?.some((m) => m.signin === 'gpt') && !!first.offers?.some((m) => m.signin === 'gemini'));
  check('start wants JSON and a known maker', (await post('/api/signin/start', { maker: 'gpt' }, 'text/plain')).status === 405 && (await post('/api/signin/start', { maker: 'x' })).status === 400);
  check('without the app\'s password: nothing', (await fetch(`http://localhost:${app.port}/api/signin`, { redirect: 'manual' })).status !== 200);
  install(app.home, 'codex');
  check('GPT installed: it can log in', (await status()).makers.gpt.state === 'login');
  check('GPT: the login starts', (await post('/api/signin/start', { maker: 'gpt' })).ok);
  writeFileSync(join(app.home, 'finish-codex'), '');
  for (let i = 0; i < 100 && (await status()).makers.gpt.run?.phase !== 'done'; i++) await wait(50);
  const now = await models();
  check("connected: GPT's own list, without a restart", now.models.some((m) => m.value === 'gpt:gpt-7-astra' && !m.signin) && !now.offers?.some((m) => m.signin === 'gpt'), JSON.stringify(now.models.map((m) => m.value)));
  check('the others stay offered', !!now.offers?.some((m) => m.signin === 'gemini') && now.models.some((m) => m.signin === 'claude'));
} finally {
  await app.end();
  fake.close();
}
console.log(fail ? `\n${fail} FAILED` : '\nAll passed');
process.exit(fail ? 1 : 0);
