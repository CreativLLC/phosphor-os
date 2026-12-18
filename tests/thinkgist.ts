// The thinking line's gist (web/src/thinkgist.ts): one readable sentence about what the model is doing.
//   npx tsx tests/thinkgist.ts
import { clock, thinkGist } from '../web/src/thinkgist.ts';

let fail = 0;
const ok = (what: string, cond: boolean, got = '') => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${what}${cond ? '' : ` (got ${JSON.stringify(got)})`}`);
};
const t = 'Okay, the user wants the line to look better. Let me look at chat.ts and the CSS. The bracket wraps because the font is wide. It is a';
ok('newest sentence that says what it does', thinkGist(t) === 'Let me look at chat.ts and the CSS.', thinkGist(t));
ok('the sentence still being written is skipped', !thinkGist(t).includes('It is a'));
const plain = 'The relay keeps one model on the GPU at a time. Each switch waits its turn.';
ok('no intent sentence: the newest one', thinkGist(plain) === 'Each switch waits its turn.', thinkGist(plain));
ok('code and markdown marks left out', thinkGist('```ts\nconst a = 1;\n``` The **relay** holds the card now.') === 'The relay holds the card now.', thinkGist('```ts\nconst a = 1;\n``` The **relay** holds the card now.'));
ok('nothing complete yet: empty', thinkGist('Hmm, so') === '');
const long = `Let me ${'check '.repeat(60)}now.`;
ok('long sentences are cut to 140 characters', thinkGist(long).length <= 140 && thinkGist(long).endsWith('…'), thinkGist(long));
ok('clock', clock(42_000) === '0:42' && clock(725_000) === '12:05' && clock(3_729_000) === '1:02:09');
console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
