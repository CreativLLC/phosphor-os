#!/usr/bin/env node
// A stand-in for `codex app-server` (tests/gpttab.ts): answers the JSON-RPC calls Phosphor-OS makes, with the shapes a
// real Codex CLI 0.177.3 sent (2026-12-12; fields the app does not read left out). Its argv and every message it gets
// are logged to FAKE_CODEX_LOG. Threads it made are kept in FAKE_CODEX_THREADS, so a new process can resume them.
// What a turn does depends on a word in the message: THINK, RUN, EDIT <path>, WAIT (until turn/interrupt), FAIL,
// CRASH; anything else is a plain reply.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';

const log = (m) => process.env.FAKE_CODEX_LOG && appendFileSync(process.env.FAKE_CODEX_LOG, JSON.stringify(m) + '\n');
const out = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
const note = (method, params) => out({ method, params });
const threads = () => (existsSync(process.env.FAKE_CODEX_THREADS) ? readFileSync(process.env.FAKE_CODEX_THREADS, 'utf8').split('\n').filter(Boolean) : []);
log({ argv: process.argv.slice(2), cwd: process.cwd() });

let asked; // an approval request waiting for its answer: resolve
let waiting; // a WAIT turn: its ids
let n = 0;

const reply = (threadId, turnId, words) => {
  const itemId = `msg_${++n}`;
  note('item/started', { item: { type: 'agentMessage', id: itemId, text: '', phase: 'final_answer' }, threadId, turnId });
  for (const delta of words) note('item/agentMessage/delta', { threadId, turnId, itemId, delta });
  note('item/completed', { item: { type: 'agentMessage', id: itemId, text: words.join(''), phase: 'final_answer' }, threadId, turnId });
};
const done = (threadId, turnId, status = 'completed', error = null) => note('turn/completed', { threadId, turn: { id: turnId, items: [], status, error } });
const ask = (method, params) =>
  new Promise((resolve) => {
    asked = resolve;
    out({ method, id: 0, params });
  });

async function turn(threadId, turnId, text) {
  if (text.includes('CRASH')) {
    process.stderr.write('ERROR codex_core: boom\n');
    process.exit(1);
  }
  if (text.includes('FAIL')) return done(threadId, turnId, 'failed', { message: "You've hit your usage limit. Try again later." });
  if (text.includes('WAIT')) {
    reply(threadId, turnId, ['Working', ' on it']);
    waiting = { threadId, turnId };
    return;
  }
  if (text.includes('THINK')) {
    note('item/started', { item: { type: 'reasoning', id: 'rs_1', summary: [], content: [] }, threadId, turnId });
    note('item/reasoning/summaryTextDelta', { threadId, turnId, itemId: 'rs_1', delta: '**Pondering**', summaryIndex: 0 });
    note('item/reasoning/summaryTextDelta', { threadId, turnId, itemId: 'rs_1', delta: ' the question', summaryIndex: 0 });
    note('item/completed', { item: { type: 'reasoning', id: 'rs_1', summary: ['**Pondering** the question'], content: [] }, threadId, turnId });
  }
  if (text.includes('RUN')) {
    const item = { type: 'commandExecution', id: 'exec-1', command: "/usr/bin/bash -lc 'touch probe.txt'", cwd: process.cwd(), status: 'inProgress', commandActions: [{ type: 'unknown', command: 'touch probe.txt' }], aggregatedOutput: null, exitCode: null };
    note('item/started', { item, threadId, turnId });
    const a = await ask('item/commandExecution/requestApproval', { kind: 'command', threadId, turnId, itemId: 'exec-1', command: item.command, cwd: item.cwd, commandActions: item.commandActions });
    const ok = a?.decision === 'accept';
    note('item/completed', { item: { ...item, status: ok ? 'completed' : 'declined', exitCode: ok ? 0 : null, aggregatedOutput: ok ? '' : null }, threadId, turnId });
  }
  const edit = /EDIT (\S+)/.exec(text)?.[1];
  if (edit) {
    const item = { type: 'fileChange', id: 'patch-1', changes: [{ path: edit, kind: { type: 'add' }, diff: '+hello\n' }], status: 'inProgress' };
    note('item/started', { item, threadId, turnId });
    const a = await ask('item/fileChange/requestApproval', { threadId, turnId, itemId: 'patch-1', reason: null });
    note('item/completed', { item: { ...item, status: a?.decision === 'accept' ? 'completed' : 'declined' }, threadId, turnId });
  }
  reply(threadId, turnId, ['Hello', ' from', ' GPT.']);
  done(threadId, turnId);
}

createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l);
  log(m);
  if (m.method === undefined && m.id === 0) return asked?.(m.result);
  const p = m.params ?? {};
  switch (m.method) {
    case 'model/list': // only when the test gives a list
      return process.env.FAKE_CODEX_LIST ? out({ id: m.id, result: { data: JSON.parse(process.env.FAKE_CODEX_LIST) } }) : out({ id: m.id, error: { code: -32601, message: 'no list' } });
    case 'initialize':
      return out({ id: m.id, result: { userAgent: 'fake/0.177.3', codexHome: '/nowhere', platformFamily: 'unix', platformOs: 'linux' } });
    case 'initialized':
      return;
    case 'thread/start': {
      const id = randomUUID();
      appendFileSync(process.env.FAKE_CODEX_THREADS, id + '\n');
      return out({ id: m.id, result: { thread: { id, cwd: p.cwd }, model: p.model ?? 'gpt-6.3-astra' } });
    }
    case 'thread/resume':
      if (!threads().includes(p.threadId)) return out({ id: m.id, error: { code: -32600, message: `no rollout found for thread id ${p.threadId}` } });
      return out({ id: m.id, result: { thread: { id: p.threadId, cwd: p.cwd } } });
    case 'turn/start': {
      const turnId = `turn-${++n}`;
      out({ id: m.id, result: { turn: { id: turnId, items: [], status: 'inProgress', error: null } } });
      note('turn/started', { threadId: p.threadId, turn: { id: turnId, status: 'inProgress' } });
      void turn(p.threadId, turnId, p.input?.[0]?.text ?? '');
      return;
    }
    case 'turn/interrupt':
      out({ id: m.id, result: {} });
      if (waiting && waiting.turnId === p.turnId) done(waiting.threadId, waiting.turnId, 'interrupted');
      waiting = undefined;
      return;
    default:
      return out({ id: m.id, error: { code: -32601, message: `unknown method ${m.method}` } });
  }
});
