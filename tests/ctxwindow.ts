// The CTX gauge's window follows the chat's model: a local model's own context size, not Claude's.
//   npx tsx tests/ctxwindow.ts
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmp = mkdtempSync(join(tmpdir(), 'phosphor-ctx-test-'));
process.env.CLAUDE_CONFIG_DIR = join(tmp, 'claude');
process.env.PHOSPHOR_LOCAL_URL = 'http://127.0.0.1:1';
process.env.PHOSPHOR_LOCAL_MODELS = 'qwen4=Qwen4 (local),gemma=Gemma (local)';
process.env.PHOSPHOR_LOCAL_CONTEXT = '98304';
process.env.PHOSPHOR_LOCAL_CONTEXTS = 'gemma=32768';
const { Tab } = await import('../server/tab.ts');

let fail = 0;
const check = (what: string, cond: boolean, detail = '') => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}: ${what}${cond ? '' : ` ${detail}`}`);
};
const win = (t: InstanceType<typeof Tab>) => t.state.stats.contextWindow;

try {
  const t = new Tab(() => {}, { cwd: tmp, model: 'local', mode: 'default' });
  check('new local chat: its own window', win(t) === 98304, String(win(t)));
  await t.setModel('local:gemma');
  check('other local model: its window', win(t) === 32768, String(win(t)));
  await t.setModel('opus');
  check('to Claude: unknown until Claude replies', win(t) === 0, String(win(t)));
  t.state.stats.contextWindow = 1_000_000; // what a Claude reply reports
  await t.setModel('sonnet');
  check('Claude to Claude: kept', win(t) === 1_000_000, String(win(t)));
  await t.setModel('local');
  check('back to local: its window', win(t) === 98304, String(win(t)));
  const c = new Tab(() => {}, { cwd: tmp, model: 'opus', mode: 'default' });
  check('new Claude chat: unknown', win(c) === 0, String(win(c)));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
