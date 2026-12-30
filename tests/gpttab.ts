// GPT chats (server/gpttab.ts): the model list from the setting and Codex's model cache, the mode mapping, tool lines,
// the guards (Claude Code's hooks through scripts/hook-bridge.mjs), and whole chats through a Tab: streaming, thinking,
// OK cards, STOP, errors, restart and resume, HISTORY. A fake `codex app-server` (fixtures/gpt/fake-codex.mjs) answers
// with the shapes a real Codex sent: nothing real runs, every file goes to a temp folder.
//   npx tsx tests/gpttab.ts

import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Item, ServerEvent } from '../shared/protocol.ts';

const tmp = mkdtempSync(join(tmpdir(), 'phosphor-gpt-test-'));
const fake = join(import.meta.dirname, 'fixtures', 'gpt', 'fake-codex.mjs');
chmodSync(fake, 0o755);
process.env.CLAUDE_CONFIG_DIR = join(tmp, 'claude'); // made-up Claude Code hooks, never the owner's
process.env.PHOSPHOR_BRAIN = ''; // no note hints from the owner's second brain in the fake chats
process.env.FAKE_CODEX_LOG = join(tmp, 'codex.log');
process.env.FAKE_CODEX_THREADS = join(tmp, 'threads.txt');
process.env.PHOSPHOR_IMAGE_DIR = join(tmp, 'images');
delete process.env.PHOSPHOR_GPT_MODELS;
const { codexPolicy, fitGptEffort, gptChoices, GptChat, gptGuards, gptList, gptModels, hookFlags, newestGpt, problem, savedGptChats, toolLine } = await import('../server/gpttab.ts');
const { Tab } = await import('../server/tab.ts');
const { newChats } = await import('../server/newchats.ts');
newChats.mode = undefined; // not the owner's choice
GptChat.bin = fake;
GptChat.home = join(tmp, 'codex-home');
GptChat.dir = join(tmp, 'chats');
GptChat.hooks = join(tmp, 'phosphor-hooks-gpt.json');

let fail = 0;
const check = (what: string, cond: boolean, detail = '') => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}: ${what}${cond ? '' : ` ${detail}`}`);
};
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
type T = InstanceType<typeof Tab>;
const cwd = join(tmp, 'cwd');
mkdirSync(cwd);
mkdirSync(process.env.CLAUDE_CONFIG_DIR!);
mkdirSync(GptChat.home);

const events: ServerEvent[] = [];
const newTab = (init: Record<string, unknown> = {}) => new Tab((e) => events.push(e), { cwd, model: 'gpt:gpt-6.3-astra', mode: 'default', ...init });
const until = async (cond: () => boolean) => {
  for (let i = 0; i < 1000 && !cond(); i++) await tick(10);
};
const idle = (t: T) => until(() => !t.state.meta.busy);
const say = async (t: T, text: string) => {
  t.send(text, []);
  await tick(20);
  await idle(t);
};
const of = <K extends Item['kind']>(t: T, kind: K) => t.state.items.filter((i): i is Extract<Item, { kind: K }> => i.kind === kind);
const notes = (t: T) => of(t, 'note').map((i) => i.text);
const log = () => (existsSync(process.env.FAKE_CODEX_LOG!) ? readFileSync(process.env.FAKE_CODEX_LOG!, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
const calls = (method: string) => log().filter((m) => m.method === method);
const lastTurn = () => calls('turn/start').at(-1)?.params ?? {};
const answers = () => log().filter((m) => m.id === 0 && m.result).map((m) => m.result);
const pending = (t: T) => of(t, 'perm').find((p) => p.status === 'pending');

// ---- models, modes, tool lines
{
  const cache = [
    { slug: 'gpt-6.3-astra', display_name: 'GPT-6.3-Astra', visibility: 'list', supported_reasoning_levels: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'].map((effort) => ({ effort })) },
    { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2-Sol', visibility: 'list', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }] },
  ];
  const one = gptChoices(['gpt-6.3-astra'], cache);
  check('models: only the wanted model, picker value gpt:<slug>', one.length === 1 && one[0].value === 'gpt:gpt-6.3-astra', JSON.stringify(one));
  check('models: the name as "GPT-6.3 Astra"', one[0]?.label === 'GPT-6.3 Astra', one[0]?.label);
  check("models: Codex's levels up to max (ultra and persistent left out)", one[0]?.efforts.join() === 'low,medium,high,xhigh,max', one[0]?.efforts.join());
  check("models: a wanted slug Codex's list lacks is left out", gptChoices(['gpt-6.3-astra', 'gpt-9-nope', 'gpt-6.2-sol'], cache).map((m) => m.value).join() === 'gpt:gpt-6.3-astra,gpt:gpt-6.2-sol');
  check('models: no list from Codex yet: the wanted slug with plain levels', gptChoices(['gpt-6.3-astra'], null)[0]?.efforts.join() === 'low,medium,high');

  check('models: none before Codex is signed in', gptModels().length === 0);
  writeFileSync(join(GptChat.home, 'auth.json'), '{}');
  writeFileSync(join(GptChat.home, 'models_cache.json'), JSON.stringify({ models: cache }));
  check('models: signed in: the newest of each kind by default', gptModels().map((m) => m.value).join() === 'gpt:gpt-6.3-astra,gpt:gpt-6.2-sol');
  const cat = (slug: string, more = {}) => ({ slug, visibility: 'list', ...more });
  check('models: a newer one takes the place of the old one, a new kind shows up', newestGpt([cat('gpt-6.10-astra'), cat('gpt-6.3-astra'), cat('gpt-6.2-sol'), cat('gpt-7-nova')]).join() === 'gpt-6.10-astra,gpt-6.2-sol,gpt-7-nova');
  check('models: hidden, replaced and other models stay out', newestGpt([cat('gpt-6.3-astra'), cat('gpt-9-secret', { visibility: 'hide' }), cat('gpt-5.5', { upgrade: 'gpt-6-sol' }), cat('codex-auto-review')]).join() === 'gpt-6.3-astra');
  check('models: no list at all: GPT-6.3 Astra', newestGpt(null).join() === 'gpt-6.3-astra' && newestGpt([]).join() === 'gpt-6.3-astra');
  delete process.env.FAKE_CODEX_LOG; // the chats below count its lines
  process.env.FAKE_CODEX_LIST = JSON.stringify([{ model: 'gpt-7-astra', displayName: 'GPT-7-Astra', hidden: false, upgrade: null, supportedReasoningEfforts: [{ reasoningEffort: 'high' }] }]);
  const asked = await gptList();
  check("models: Codex's own answer counts more than its list on disk", asked.map((m) => `${m.value} ${m.label} ${m.efforts}`).join() === 'gpt:gpt-7-astra GPT-7 Astra high', JSON.stringify(asked));
  delete process.env.FAKE_CODEX_LIST;
  check('models: Codex gives no list: the one on disk', (await gptList()).length === 2);
  process.env.FAKE_CODEX_LOG = join(tmp, 'codex.log');
  process.env.PHOSPHOR_GPT_MODELS = 'gpt-6.2-sol, gpt-6.3-astra';
  check('models: PHOSPHOR_GPT_MODELS picks them, in its order', gptModels().map((m) => m.value).join() === 'gpt:gpt-6.2-sol,gpt:gpt-6.3-astra');
  process.env.PHOSPHOR_GPT_MODELS = 'off';
  check('models: PHOSPHOR_GPT_MODELS=off: none', gptModels().length === 0);
  delete process.env.PHOSPHOR_GPT_MODELS;
  gptModels();
  check('thinking level held to the model\'s own', fitGptEffort('gpt:gpt-6.3-astra', 'max') === 'max' && fitGptEffort('gpt:gpt-6.3-astra', '') === undefined);

  const pol = (m: string) => { const p = codexPolicy(m); return `${p.approvalPolicy}/${p.sandboxPolicy.type}`; };
  check('modes: ASK FIRST and AUTO-EDIT ask (untrusted), in the folder sandbox', pol('default') === 'untrusted/workspaceWrite' && pol('acceptEdits') === 'untrusted/workspaceWrite' && pol('') === 'untrusted/workspaceWrite');
  check('modes: PLAN ONLY read-only, never asks; AUTO on-request; BYPASS no sandbox, never asks', pol('plan') === 'never/readOnly' && pol('auto') === 'on-request/workspaceWrite' && pol('bypassPermissions') === 'never/dangerFullAccess');
  check('modes: the sandbox has no network', (codexPolicy('auto').sandboxPolicy as { networkAccess: boolean }).networkAccess === false);

  check('tool lines: a command as written, not bash -lc', JSON.stringify(toolLine({ type: 'commandExecution', command: "/usr/bin/bash -lc 'ls -la'", commandActions: [{ command: 'ls -la' }] })) === '{"name":"Run","detail":"ls -la"}');
  check('tool lines: a new file is Write, a change Edit', toolLine({ type: 'fileChange', changes: [{ path: '/a', kind: { type: 'add' } }] })?.name === 'Write' && toolLine({ type: 'fileChange', changes: [{ path: '/a', kind: { type: 'update' } }] })?.name === 'Edit');
  check('tool lines: web search, connector; messages are not tools', toolLine({ type: 'webSearch', query: 'moon' })?.detail === 'moon' && toolLine({ type: 'mcpToolCall', server: 'docs', tool: 'read', arguments: {} })?.name === 'docs.read' && toolLine({ type: 'agentMessage' }) === null && toolLine({ type: 'reasoning' }) === null);
  check('errors in plain words', problem("You've hit your usage limit.").includes('usage limit') && problem('spawn x ENOENT').includes('not installed') && problem('weird').startsWith('GPT stopped with an error: weird'));
}

// ---- the guards
{
  check('guards: no Claude Code hooks, so no BYPASS', gptGuards().includes('no PreToolUse hooks'));
  writeFileSync(join(tmp, 'block.sh'), '#!/bin/sh\ngrep -q prodorg && { echo "blocked: prodorg" >&2; exit 2; }\nexit 0\n');
  chmodSync(join(tmp, 'block.sh'), 0o755);
  writeFileSync(join(process.env.CLAUDE_CONFIG_DIR!, 'settings.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: join(tmp, 'block.sh') }] }] } }));
  check('guards: with hooks: in place', gptGuards() === '');
  check('guards: the hooks copied for the bridge', JSON.parse(readFileSync(GptChat.hooks, 'utf8')).hooks.PreToolUse[0].matcher === 'Bash');
  const flags = hookFlags();
  const hook = flags.find((f) => f.startsWith('hooks.PreToolUse='))!;
  check('guards: Codex gets hooks on and the bridge for every tool', flags.includes('features.hooks=true') && hook.includes('matcher="*"') && hook.includes('hook-bridge.mjs') && hook.includes(GptChat.hooks) && hook.includes('|| exit 2'), hook);
  const command = JSON.parse(/command=("(?:[^"\\]|\\.)*")/.exec(hook)![1]) as string;
  const run = (input: object) => spawnSync('/bin/sh', ['-c', command], { input: JSON.stringify({ hook_event_name: 'PreToolUse', cwd, ...input }) });
  const blocked = run({ tool_name: 'Bash', tool_input: { command: 'sf deploy prodorg' } });
  check("guards: the hook command blocks what Claude Code's hooks block", blocked.status === 2 && String(blocked.stderr).includes('blocked: prodorg'), `${blocked.status} ${blocked.stderr}`);
  check('guards: a harmless command passes', run({ tool_name: 'Bash', tool_input: { command: 'touch probe.txt' } }).status === 0);
  check("guards: the chat may not touch the bridge's hooks copy", run({ tool_name: 'Bash', tool_input: { command: `echo {} > ${GptChat.hooks}` } }).status === 2);
}

// ---- a chat: first message, thinking, OK cards
const tab = newTab();
let thread = '';
{
  check('a GPT model makes a GPT chat', tab.state.info.agent === 'gpt');
  await say(tab, 'Say hello.');
  const r = of(tab, 'claude');
  const deltas = events.filter((e) => e.t === 'delta' && e.tab === tab.id).length;
  check('the reply streams in, in pieces', r.length === 1 && r[0].text === 'Hello from GPT.' && deltas >= 3, `${deltas} ${JSON.stringify(r)}`);
  check('the reply is named after the model', r[0]?.who === 'GPT-6.3 Astra', r[0]?.who);
  thread = tab.gptId ?? '';
  check("Codex's thread is the chat's", /^[\w-]{8,}$/.test(thread) && calls('thread/start').length === 1);
  const start = calls('thread/start')[0]?.params ?? {};
  check('the thread: this folder, the model, hooks run though not "trusted"', start.cwd === cwd && start.model === 'gpt-6.3-astra' && start.config?.bypass_hook_trust === true, JSON.stringify(start));
  const argv = log().find((m) => m.argv)?.argv ?? [];
  check('app-server started with the guards', argv[0] === 'app-server' && argv.includes('features.hooks=true') && argv.some((a: string) => a.includes('hook-bridge.mjs')), JSON.stringify(argv));
  const t = lastTurn();
  check('the turn: the message, model, ASK FIRST policy, reasoning summaries', t.input?.[0]?.text === 'Say hello.' && t.model === 'gpt-6.3-astra' && t.approvalPolicy === 'untrusted' && t.sandboxPolicy?.type === 'workspaceWrite' && t.summary === 'auto' && t.effort === undefined, JSON.stringify(t));
  check('idle after the turn, one turn, saved', !tab.state.meta.busy && tab.state.stats.turns === 1 && existsSync(join(GptChat.dir, `${thread}.json`)));
  check('the title is the first words', tab.state.meta.title === 'Say hello.', tab.state.meta.title);

  await tab.setEffort('high');
  await say(tab, 'THINK about it');
  const th = of(tab, 'thinking');
  check('reasoning shows as a thinking line, finished', th.length === 1 && th[0].text === '**Pondering** the question' && th[0].total === 26 && th[0].done === true, JSON.stringify(th));
  check('the thinking level goes with the turn', lastTurn().effort === 'high');
  check('one process for the chat', log().filter((m) => m.argv).length === 1);

  tab.send('RUN a command', []);
  await until(() => !!pending(tab));
  const card = pending(tab);
  check('ASK FIRST: a command asks with an OK card', !!card && card.title === 'GPT wants to run: touch probe.txt' && card.detail === 'touch probe.txt', JSON.stringify(card));
  tab.answerPermission(card!.id, true);
  await idle(tab);
  check('ASK FIRST: OK is "accept" to Codex', answers().at(-1)?.decision === 'accept');
  const run = of(tab, 'tool').at(-1);
  check('the command is a tool line, done', run?.name === 'Run' && run.detail === 'touch probe.txt' && !run.error, JSON.stringify(run));

  tab.send('RUN again', []);
  await until(() => !!pending(tab));
  tab.answerPermission(pending(tab)!.id, false);
  await idle(tab);
  check('ASK FIRST: no is "decline", the line shows it failed', answers().at(-1)?.decision === 'decline' && of(tab, 'tool').at(-1)?.error === true);

  const file = join(cwd, 'a.txt');
  tab.send(`EDIT ${file}`, []);
  await until(() => !!pending(tab));
  check('ASK FIRST: a file change asks too', pending(tab)?.title === `GPT wants to change ${file}`, pending(tab)?.title);
  tab.answerPermission(pending(tab)!.id, true);
  await idle(tab);
  check('the changed file counts', tab.state.stats.filesChanged.includes(file) && of(tab, 'tool').at(-1)?.name === 'Write');

  await tab.setMode('acceptEdits');
  const cards = of(tab, 'perm').length;
  await say(tab, `EDIT ${join(cwd, 'b.txt')}`);
  check('AUTO-EDIT: a file change in the folder goes through without a card', of(tab, 'perm').length === cards && answers().at(-1)?.decision === 'accept' && lastTurn().approvalPolicy === 'untrusted');
  tab.send(`EDIT ${join(tmp, 'outside.txt')}`, []);
  await until(() => !!pending(tab));
  check('AUTO-EDIT: a file outside the folder still asks', !!pending(tab));
  tab.answerPermission(pending(tab)!.id, false);
  await idle(tab);

  await tab.setMode('plan');
  await say(tab, 'Make a plan.');
  check('PLAN ONLY: read-only, told to plan', lastTurn().sandboxPolicy?.type === 'readOnly' && lastTurn().input[0].text.startsWith('[Note from the Phosphor-OS app: this chat is in PLAN ONLY mode.'));

  await tab.setMode('bypassPermissions');
  check('BYPASS with the guards: kept', tab.state.info.permissionMode === 'bypassPermissions');
  await say(tab, 'RUN it');
  check('BYPASS: no sandbox, never asks; a request is answered without a card', lastTurn().sandboxPolicy?.type === 'dangerFullAccess' && lastTurn().approvalPolicy === 'never' && answers().at(-1)?.decision === 'accept' && !pending(tab));
}

// ---- STOP, errors
{
  await tab.setMode('default');
  tab.send('WAIT for it', []);
  await until(() => of(tab, 'claude').at(-1)?.text === 'Working on it');
  await tab.stop();
  await idle(tab);
  check('STOP: the turn is interrupted', calls('turn/interrupt').length === 1 && calls('turn/interrupt')[0].params.threadId === thread);
  check('STOP: says so, idle', notes(tab).at(-1) === 'Stopped.' && !tab.state.meta.busy, notes(tab).join(' | '));

  await say(tab, 'FAIL now');
  check('a failed turn says why in plain words', notes(tab).at(-1)?.includes('usage limit') === true, notes(tab).at(-1));

  await say(tab, 'CRASH now');
  check('Codex ending mid-turn: a note, idle', /GPT stopped with an error: .*boom/.test(notes(tab).at(-1) ?? '') && !tab.state.meta.busy, notes(tab).at(-1));
  await say(tab, 'Say hello.');
  check('the next message starts Codex again and resumes the thread', log().filter((m) => m.argv).length === 2 && calls('thread/resume').at(-1)?.params.threadId === thread && of(tab, 'claude').at(-1)?.text === 'Hello from GPT.');
}

// ---- restart, HISTORY, switching
{
  const shown = tab.state.items.filter((i) => i.kind !== 'perm').length; // OK cards are not kept (as in Hermes chats)
  const title = tab.state.meta.title;
  tab.close();
  const back = newTab({ model: undefined, gpt: thread, title });
  await back.loadHistory();
  check('after a restart: the chat comes back from its file', back.state.info.agent === 'gpt' && back.state.items.length === shown && of(back, 'thinking').length === 1, `${back.state.items.length} vs ${shown}`);
  check('after a restart: the model it last ran on', back.state.info.model === 'gpt:gpt-6.3-astra', back.state.info.model);
  const resumes = calls('thread/resume').length;
  await say(back, 'Say hello.');
  check('after a restart: Codex resumes the same thread', calls('thread/resume').length === resumes + 1 && back.gptId === thread && !notes(back).at(-1)?.includes('could not find'));
  const h = savedGptChats().find((c) => c.thread === thread);
  check('HISTORY: the chat is saved with its title and folder', !!h && h.title === title && h.cwd === cwd && h.model === 'gpt:gpt-6.3-astra');
  await back.setModel('claude-sonnet-5-5');
  check('a started GPT chat cannot switch to Claude', back.state.info.agent === 'gpt' && notes(back).at(-1)?.startsWith('This chat is with GPT, and Claude cannot continue it.') === true, notes(back).at(-1));
  back.close();

  const lost = newTab({ gpt: '00000000-dead-beef-0000-000000000000' });
  await say(lost, 'Say hello.');
  check('a thread Codex cannot find: a new one, and the chat says so', notes(lost).some((n) => n.startsWith('Codex could not find the earlier conversation')) && lost.gptId !== '00000000-dead-beef-0000-000000000000' && of(lost, 'claude').length === 1);
  lost.close();

  const fresh = new Tab((e) => events.push(e), { cwd, model: 'claude-sonnet-5-5', mode: 'bypassPermissions' });
  await fresh.setModel('gpt:gpt-6.3-astra');
  check('a new Claude tab switches to GPT; BYPASS becomes AUTO until picked', fresh.state.info.agent === 'gpt' && fresh.state.info.permissionMode === 'auto');
  rmSync(join(process.env.CLAUDE_CONFIG_DIR!, 'settings.json'));
  await fresh.setMode('bypassPermissions');
  check('BYPASS without the guards: AUTO, with a note', fresh.state.info.permissionMode === 'auto' && notes(fresh).at(-1)?.startsWith('BYPASS is not offered for this GPT chat') === true, notes(fresh).at(-1));
  fresh.close();

  // SETTINGS > NEW CHATS START IN: BYPASS
  newChats.mode = 'bypassPermissions';
  const bare = new Tab((e) => events.push(e), { cwd, model: 'gpt:gpt-6.3-astra', mode: 'bypassPermissions' });
  await new Promise((r) => setTimeout(r, 20));
  check('new chats start in BYPASS, no guards: a GPT chat is in AUTO, with a note', bare.mode === 'auto' && notes(bare).at(-1)?.startsWith('BYPASS is not offered for this GPT chat') === true, notes(bare).at(-1));
  bare.close();
  writeFileSync(join(process.env.CLAUDE_CONFIG_DIR!, 'settings.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'true' }] }] } }));
  const all = new Tab((e) => events.push(e), { cwd, model: 'claude-sonnet-5-5', mode: 'bypassPermissions' });
  await all.setModel('gpt:gpt-6.3-astra');
  await new Promise((r) => setTimeout(r, 20));
  check('new chats start in BYPASS, with the guards: kept in a GPT chat', all.mode === 'bypassPermissions' && notes(all).length === 0, notes(all).at(-1));
  all.close();
}

rmSync(tmp, { recursive: true, force: true });
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
