// SETTINGS > NEW CHATS START IN (server/newchats.ts): which chats start in it, which keep their own mode, and what still
// guards a chat in BYPASS. A running copy of the app with a made-up model. About 30 seconds.
// Run: npx tsx tests/newchats.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Mode, ProjectsResponse } from '../shared/protocol.ts';
import { fakeModel, TestApp, until } from './fixtures/testapp.ts';

let bad = 0;
const ok = (name: string, pass: boolean, detail: unknown = '') => {
  if (!pass) bad++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `   ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 600)}`);
};

const fake = await fakeModel();
const app = new TestApp(fake);
const file = join(app.data, 'new-chats.json');
// A command guard as the owner has them (Claude Code's PreToolUse hooks).
const guard = join(app.home, 'guard.mjs');
writeFileSync(guard, `let s=''; process.stdin.on('data',d=>s+=d).on('end',()=>{ if (s.includes('FORBIDDEN')) { console.error('GUARD-SAYS-NO'); process.exit(2); } });`);
writeFileSync(join(app.home, '.claude', 'settings.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: `'${process.execPath}' '${guard}'` }] }] } }));

const mode = async (id: string) => (await until('a mode', () => app.tab(id).info.permissionMode), app.tab(id).info.permissionMode);
const get = async () => ((await (await app.api('/api/newchats')).json()) as { mode: Mode }).mode;
const set = (m: unknown, type = 'application/json') => app.api('/api/newchats', { method: 'POST', headers: { 'content-type': type }, body: JSON.stringify({ mode: m }) });
const card = (id: string) => app.tab(id).items.find((i) => i.kind === 'perm' && i.status === 'pending');
const onFake = async (id: string) => {
  app.send({ t: 'model', tab: id, model: 'local:fake' });
  await until('the model', () => app.tab(id).info.model.startsWith('local') && !app.tab(id).info.auto, 10_000);
};
const touch = (name: string) => `DO Bash ${JSON.stringify({ command: `touch ${app.work}/${name}; echo RAN` })}`;

try {
  await app.start();

  // ---------------------------------------------------------------- never set
  const old = await app.open({ t: 'new_tab', cwd: app.work });
  ok('not set: ASK FIRST, as Claude Code itself', (await get()) === 'default' && (await mode(old)) === 'default' && !existsSync(file));
  await onFake(old);
  app.send({ t: 'send', tab: old, text: touch('old'), attachments: [] });
  const c = await until('the card', () => card(old));
  ok('ASK FIRST: a command that writes asks', !existsSync(join(app.work, 'old')));
  app.send({ t: 'perm', tab: old, id: c.id, allow: false });
  await until('the end', () => !app.tab(old).meta.busy);
  const lead0 = await app.open({ t: 'new_project', name: 'Before' });
  await mode(lead0);
  await onFake(lead0);

  // ---------------------------------------------------------------- set
  ok('a mode that does not exist is refused', (await set('yolo')).status === 400 && (await set(undefined)).status === 400);
  ok('a form of another page is refused', (await set('bypassPermissions', 'text/plain')).status === 405 && !existsSync(file));
  const out = await fetch(`http://localhost:${app.port}/api/newchats`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"mode":"bypassPermissions"}' });
  ok('without the login: refused', out.status === 401 && !existsSync(file));
  ok('set to BYPASS: saved on the PC', (await set('bypassPermissions')).status === 200 && (await get()) === 'bypassPermissions' && /bypassPermissions/.test(readFileSync(file, 'utf8')));
  ok('an open chat keeps its mode', app.tab(old).info.permissionMode === 'default');

  const chat = await app.open({ t: 'new_tab', cwd: app.work });
  ok('a new chat is in BYPASS from the start', app.events.some((e) => e.t === 'tab' && e.tab.meta.id === chat) && (await mode(chat)) === 'bypassPermissions');
  await onFake(chat);
  ok('and runs a command without asking', (await app.say(chat, touch('new'))).includes('RAN') && existsSync(join(app.work, 'new')) && !app.tab(chat).items.some((i) => i.kind === 'perm'));
  ok('the command guards still say no', (await app.run(chat, 'echo FORBIDDEN')).includes('GUARD-SAYS-NO'));
  app.send({ t: 'send', tab: chat, text: `DO Bash ${JSON.stringify({ command: `D=$(echo ${app.work}/none); rm -rf "$D"/*` })}`, attachments: [] });
  const del = await until('the card for a delete', () => card(chat));
  ok('a delete with an open target still asks', del.kind === 'perm' && /deletes files/.test(del.why ?? ''), del);
  app.send({ t: 'perm', tab: chat, id: del.id, allow: false });
  await until('the end', () => !app.tab(chat).meta.busy);

  // ---------------------------------------------------------------- projects
  const lead = await app.open({ t: 'new_project', name: 'After' });
  ok('a new project starts in it', (await mode(lead)) === 'bypassPermissions');
  const { projects } = (await (await app.api('/api/projects')).json()) as ProjectsResponse;
  const pid = projects.find((p) => p.name === 'After')!.id;
  const defaults = (d: object) => app.api(`/api/projects/${pid}/defaults`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) });
  ok('+ CHAT in a project too', (await mode(await app.open({ t: 'new_project_chat', project: pid }))) === 'bypassPermissions');
  await defaults({ mode: 'plan' });
  ok("the project's own DEFAULTS win", (await mode(await app.open({ t: 'new_project_chat', project: pid }))) === 'plan');
  await defaults({ mode: 'default' });
  ok('also when they say ASK FIRST', (await mode(await app.open({ t: 'new_project_chat', project: pid }))) === 'default');

  // A lead that asks first must not get a thread that does not: else a chat could give itself BYPASS.
  const before = new Set(app.tabs.keys());
  app.send({ t: 'send', tab: lead0, text: 'DO mcp__phosphor__start_thread {"title":"Helper","brief":"hello"}', attachments: [] });
  const thread = await until('the thread', () => {
    const ask = card(lead0);
    if (ask) app.send({ t: 'perm', tab: lead0, id: ask.id, allow: true });
    return [...app.tabs.keys()].find((k) => !before.has(k));
  });
  ok("a thread keeps its lead's mode, ASK FIRST here", app.tab(lead0).info.permissionMode === 'default' && (await mode(thread)) === 'default', app.tab(thread).info);
  const pid0 = projects.find((p) => p.name === 'Before')!.id;
  await app.api(`/api/projects/${pid0}/defaults`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'local:other' }) });
  await until('the end', () => !app.tab(lead0).meta.busy);
  const before2 = new Set(app.tabs.keys());
  app.send({ t: 'send', tab: lead0, text: 'DO mcp__phosphor__start_thread {"title":"Helper two","brief":"hello"}', attachments: [] });
  const thread2 = await until('the second thread', () => {
    const ask = card(lead0);
    if (ask) app.send({ t: 'perm', tab: lead0, id: ask.id, allow: true });
    return [...app.tabs.keys()].find((k) => !before2.has(k));
  });
  ok('also in a project with DEFAULTS that name no mode', (await mode(thread2)) === 'default' && app.tab(thread2).info.model === 'local:other', app.tab(thread2).info);

  // ---------------------------------------------------------------- copies, old chats
  await until('the end', () => !app.tab(old).meta.busy);
  const copy = await app.open({ t: 'fork', tab: old });
  ok('a FORK keeps the mode of its chat', (await mode(copy)) === 'default', app.tab(copy).info);
  const { sessionId, title } = app.tab(chat).meta;
  app.send({ t: 'close_tab', tab: chat });
  await until('closed', () => !app.tabs.has(chat));
  const again = await app.open({ t: 'open_session', sessionId: sessionId!, cwd: app.work, title });
  ok('an old chat opened again starts in it', (await mode(again)) === 'bypassPermissions');

  // ---------------------------------------------------------------- PRIVATE chats: the web asks
  const shut = await app.open({ t: 'new_tab', private: true, model: 'local:fake' });
  ok('PRIVATE, INTERNET off: in it (nothing can leave)', (await mode(shut)) === 'bypassPermissions' && !app.tab(shut).info.web);
  const web = await app.open({ t: 'new_tab', private: true, model: 'local:fake', web: true });
  ok('PRIVATE, INTERNET on: ASK FIRST', (await mode(web)) === 'default' && app.tab(web).info.web === true);
  app.send({ t: 'private_web', tab: shut, on: true });
  await until('INTERNET', () => app.tab(shut).info.web);
  ok('PRIVATE, INTERNET turned on later: ASK FIRST from then on, and the chat says so', app.tab(shut).info.permissionMode === 'default' && /ASK FIRST now/.test(app.lastNote(shut)), app.lastNote(shut));
  app.send({ t: 'send', tab: shut, text: 'DO mcp__phosphor__web_search {"query":"knee"}', attachments: [] });
  const words = await until('the card for the search', () => card(shut));
  ok('and shows the search words before they go', words.kind === 'perm' && words.detail.includes('knee'), words);
  app.send({ t: 'perm', tab: shut, id: words.id, allow: false });
  await until('the end', () => !app.tab(shut).meta.busy);
  app.send({ t: 'mode', tab: shut, mode: 'bypassPermissions' });
  await until('the mode', () => app.tab(shut).info.permissionMode === 'bypassPermissions');
  ok('the owner can still pick BYPASS there', app.tab(shut).info.web === true);

  // ---------------------------------------------------------------- after a restart
  await app.stop();
  await app.start();
  ok('kept over a restart', (await get()) === 'bypassPermissions');
  ok('open chats keep their modes', (await mode(old)) === 'default' && (await mode(lead)) === 'bypassPermissions' && (await mode(web)) === 'default' && (await mode(shut)) === 'bypassPermissions', [old, lead, web, shut].map((t) => app.tab(t).info.permissionMode));
  await set('plan');
  ok('another mode works the same', (await mode(await app.open({ t: 'new_tab', cwd: app.work }))) === 'plan');
  await set('default');
  ok('back to ASK FIRST', (await mode(await app.open({ t: 'new_tab', cwd: app.work }))) === 'default');
} catch (e) {
  bad++;
  console.log('FAIL ', e instanceof Error ? e.stack : e, app.log.slice(-1500));
} finally {
  await app.end();
  fake.close();
}
console.log(bad ? `\n${bad} FAILED` : '\nall passed');
process.exit(bad ? 1 : 0);
