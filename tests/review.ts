// RULES TO CHECK (shared/review.ts, server/review.ts) with a made-up tool instead of the second brain.
//   npx tsx tests/review.ts

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openCards, parseReview } from '../shared/review.ts';

const dir = mkdtempSync(join(tmpdir(), 'review-'));
process.env.PHOSPHOR_DATA = dir;
delete process.env.PHOSPHOR_BRAIN;
const { answerArgs, handleReview, newCards, readReview } = await import('../server/review.ts');

let pass = 0;
let fail = 0;
const eq = (what: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${what}${ok ? '' : `\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`}`);
};

const card = (id: number, state = 'open') => ({ id, rule: `Rule ${id}`, title: 't', why: '', old: '', state, made: '2026-12-25', said: [{ at: '2026-12-24T10:00:00Z', chat: 'c', title: 'Chat', quote: 'not like that' }], answered: '', where: '' });
const list = (...cards: unknown[]) => JSON.stringify({ on: true, last: '2026-12-25T07:00:00Z', cards });

eq('reads the list', parseReview(list(card(1))).cards, [card(1)]);
eq('drops cards it cannot read', parseReview(list(card(1), { id: 'x' }, null, { ...card(2), state: 'maybe' }, { ...card(3), said: 'no' })).cards.map((c) => [c.id, c.said.length]), [[1, 1], [3, 0]]);
eq('no JSON: off', parseReview('usage: brain ...'), { on: false, last: '', cards: [] });
eq('open cards only', openCards(parseReview(list(card(1, 'no'), card(2), card(3, 'yes')))).map((c) => c.id), [2]);

eq('yes', answerArgs({ id: 2, say: 'yes' }), { args: ['review', 'yes', '2'], text: '' });
eq('yes in other words: the text goes in by stdin', answerArgs({ id: 2, say: 'yes', text: ' --force $(x) ' }), { args: ['review', 'yes', '2', '-'], text: '--force $(x)' });
eq('no takes no text', answerArgs({ id: 2, say: 'no', text: 'x' }), { args: ['review', 'no', '2'], text: '' });
for (const bad of [null, {}, { id: 0, say: 'yes' }, { id: '2', say: 'yes' }, { id: 1, say: '--weekly' }, { id: 1, say: 'yes', text: 7 }, { id: 1, say: 'yes', text: 'x'.repeat(601) }]) eq(`refused: ${JSON.stringify(bad)?.slice(0, 50)}`, answerArgs(bad), null);

const r = parseReview(list(card(1, 'no'), card(2), card(3)));
eq('two new cards are told', newCards(r, 0), { n: 2, told: 3 });
eq('and only once', newCards(r, 3), { n: 0, told: 3 });
eq('a later one again', newCards(parseReview(list(card(3), card(4))), 3), { n: 1, told: 4 });
eq('an empty list', newCards(parseReview(list()), 4), { n: 0, told: 4 });

const calls: [string[], string][] = [];
const run = async (args: string[], stdin: string) => {
  calls.push([args, stdin]);
  if (args[2] === '9') throw new Error('Traceback\nThere is no rule 9 on the list.');
  return list(card(1, calls.some(([a]) => a[1] === 'yes') ? 'yes' : 'open'));
};
eq('no second brain: off, nothing runs', [(await readReview(run, false)).on, calls.length], [false, 0]);
const server = createServer((q, s) => void handleReview(q, s, new URL(q.url!, 'http://x'), run, true)).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/review`;
const post = (body: unknown, type = 'application/json') => fetch(`${base}/answer`, { method: 'POST', headers: { 'Content-Type': type }, body: JSON.stringify(body) });
eq('GET shows an open card and answers nothing', [((await (await fetch(base)).json()) as { cards: { state: string }[] }).cards[0].state, calls], ['open', [[['review', '--json'], '']]]);
eq('a form cannot answer', (await post({ id: 1, say: 'yes' }, 'text/plain')).status, 405);
eq('a GET cannot answer', (await fetch(`${base}/answer`)).status, 405);
eq('bad answer', (await post({ id: 1, say: 'maybe' })).status, 400);
eq('nothing ran for those', calls.length, 1);
eq('a yes goes through', ((await (await post({ id: 1, say: 'yes', text: 'My words' })).json()) as { cards: { state: string }[] }).cards[0].state, 'yes');
eq('with the words on stdin', calls[1], [['review', 'yes', '1', '-'], 'My words']);
const gone = await post({ id: 9, say: 'no' });
eq('the reason comes back', [gone.status, await gone.json()], [409, { error: 'There is no rule 9 on the list.' }]);
server.close();

const sw = readFileSync(new URL('../web/public/sw.js', import.meta.url), 'utf8');
eq('a tap on the alert opens the list', [/d\.k === 'review' \? d\.k : ''/.test(sw), readFileSync(new URL('../web/src/alerts.ts', import.meta.url), 'utf8').includes("'phosphor-open-review'")], [true, true]);

if (existsSync(dir)) rmSync(dir, { recursive: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
