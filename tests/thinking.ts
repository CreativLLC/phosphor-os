// Thinking lines in the chat (shared/protocol.ts appendThinking; web/src/sceneplan.ts skips them).
//   npx tsx tests/thinking.ts

import { appendThinking, THINK_KEEP, type Item } from '../shared/protocol.ts';
import { endedInError } from '../web/src/sceneplan.ts';

let fail = 0;
const ok = (what: string, cond: boolean) => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${what}`);
};

ok('short thinking is kept whole', appendThinking('Let me ', 'check.') === 'Let me check.');
const long = appendThinking('a'.repeat(THINK_KEEP), 'END');
ok('long thinking keeps only its newest part', long.length === THINK_KEEP + 1 && long.startsWith('…') && long.endsWith('END'));
ok('trimmed thinking stays trimmed', appendThinking(long, 'more').length === THINK_KEEP + 1);

const items: Item[] = [
  { id: '1', kind: 'note', text: 'Error: boom' },
  { id: '2', kind: 'thinking', text: 'hmm', total: 3, done: true },
];
ok('an error note before a thinking line still counts as the end', endedInError(items));

console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
