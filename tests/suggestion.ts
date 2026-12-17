// Prompt suggestions: Claude Code's guess at the next message lands in the chat's meta; a new turn or a message sent
// after the result clears or drops it. Fake SDK messages only, no model is called.
//   npx tsx tests/suggestion.ts
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmp = mkdtempSync(join(tmpdir(), 'phosphor-sug-test-'));
process.env.CLAUDE_CONFIG_DIR = join(tmp, 'claude');
const { Tab } = await import('../server/tab.ts');

let fail = 0;
const check = (what: string, cond: boolean, detail = '') => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}: ${what}${cond ? '' : ` ${detail}`}`);
};

try {
  const t = new Tab(() => {}, { cwd: tmp, model: 'opus', mode: 'default' });
  const feed = (m: object) => (t as unknown as { onMessage(m: object): void }).onMessage(m);
  const result = { type: 'result', subtype: 'success', duration_ms: 1, modelUsage: {} };
  const guess = (s: string) => ({ type: 'prompt_suggestion', suggestion: s, uuid: 'u', session_id: 's' });
  feed(result);
  feed(guess('  yes, go ahead '));
  check('a guess after the result is kept, trimmed', t.state.meta.suggestion === 'yes, go ahead', String(t.state.meta.suggestion));
  feed({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_start', message: { id: 'm1', model: 'claude-opus-5-5' } } });
  check('a new turn clears it', t.state.meta.suggestion === undefined, String(t.state.meta.suggestion));
  feed(result);
  (t as unknown as { sentAfterResult: boolean }).sentAfterResult = true; // what send() sets
  feed(guess('stale'));
  check('a message sent after the result: its late guess is dropped', t.state.meta.suggestion === undefined, String(t.state.meta.suggestion));
  feed(result);
  feed(guess('   '));
  check('an empty guess is ignored', t.state.meta.suggestion === undefined);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
