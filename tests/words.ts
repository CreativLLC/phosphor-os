// MY WORDS and SPOKEN LISTS, headless: the word list and its fixes (shared/words.ts), lists that are counted off
// (layOut, shared/dictate.mjs), when a model is asked for a list and the check on its answer (shared/cleanup.ts).
//   npx tsx tests/words.ts

import { checkList, mayHoldList } from '../shared/cleanup.ts';
import { layOut } from '../shared/dictate.mjs';
import { DEFAULT_WORDS, fixNumbers, hotwords, parseWords, wordFixer } from '../shared/words.ts';

let pass = 0;
let fail = 0;
const same = (what: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${what}${ok ? '' : `\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`}`);
};

// ---- the word list
same('a line: the word, a colon, what it is heard as', parseWords('Claude: clawed, claud\n# a note\n\n  Qwen  \n: x\n'), [{ write: 'Claude', heard: ['clawed', 'claud'] }, { write: 'Qwen', heard: [] }]);
same('the engine gets names it can spell: no dots, no "/", dashes as spaces', hotwords(parseWords('Claude\nPhosphor-OS\nCLAUDE.md\nA/B\nClaude')), 'Claude/Phosphor OS');
const fix = wordFixer(parseWords(DEFAULT_WORDS));
for (const [said, want] of [
  ['Common words like clawed come out right.', 'Common words like Claude come out right.'],
  ['Open clawed code, or Claude code.', 'Open Claude Code, or Claude Code.'],
  ['Use Cloud Code for that.', 'Use Claude Code for that.'],
  ["That is clawed's idea.", "That is Claude's idea."],
  ['The clod.md file.', 'The CLAUDE.md file.'],
  ['Inside of phosphor OS.', 'Inside of Phosphor-OS.'],
  ['Strata runs Quen three point eight now.', 'Strata runs Qwen 3.8 now.'],
  ['I took my house off the cloud.', 'I took my house off the cloud.'],
  ['The cloud models are better.', 'The cloud models are better.'],
  ['An unclawed cat, and opuses.', 'An unclawed cat, and opuses.'],
]) same(`fix: ${said}`, fix(said), want);
same('an empty list changes no words', wordFixer([])('clawed'), 'clawed');
same('a word with odd signs is no pattern', wordFixer(parseWords('C++: see plus plus'))('I like see plus plus.'), 'I like C++.');
same('numbers: 4.25, twelve point five; "the point" stays', fixNumbers('four point two five, twelve point five, the point one makes'), '4.25, 12.5, the point one makes');

// ---- lists that are counted off
for (const [said, want] of [
  ['I need three things. Number one, fix the login. Number two, make it blue. And number three, test it. Then push it.', 'I need three things.\n\n1. Fix the login.\n2. Make it blue.\n3. Test it.\n\nThen push it.'],
  ['Number one, eggs, number two, milk, number three, bread.', '1. Eggs\n2. Milk\n3. Bread'],
  ['First, open the app. Second, click settings.', '1. Open the app.\n2. Click settings.'],
  ['Groceries bullet point eggs, bullet point milk.', 'Groceries:\n\n- Eggs\n- Milk'],
  ['Hi Sam. New line. See you at six. New paragraph. Thanks.', 'Hi Sam.\nSee you at six.\n\nThanks.'],
]) same(`list: ${said.slice(0, 50)}`, layOut(said), want);
for (const said of ['For number one, yes. For number two, no.', 'I like number one. Number two is bad.', 'Make those bullet points shorter.', 'Add a new line to the file.', 'Number two, then number one.', 'The first one is good, the second one is not.', '1. Eggs\n2. Milk', '']) same(`no list: ${said}`, layOut(said), said);

// ---- when a model is asked, and what it may answer
same('asked: "a couple of things", "another thing is", a series', ['A couple of things. One is the login page.', 'And then another thing is the menu on the phone.', 'We need eggs, milk, and some bread today.'].map(mayHoldList), [true, true, true]);
same('not asked: plain talk, short words, a list already', ['Can you make the button blue and push it?', 'One, two, and three', 'Buy:\n- eggs, milk, and bread\n- butter'].map(mayHoldList), [false, false, false]);
const said = 'Two things. One is the page is slow. And then the last thing is the menu, um, breaks. Thanks.';
const good = 'Two things.\n\n- The page is slow.\n- The menu, um, breaks.\n\nThanks.';
same('the same words as a list pass', checkList(said, good), { ok: true, text: good });
same('no list in the answer: the words as spoken', checkList(said, 'Two things: the page and the menu.'), { ok: true, text: said });
for (const [what, bad] of [
  ['a changed word', good.replace('slow', 'sluggish')],
  ['a dropped word inside a point', good.replace(', um,', '')],
  ['a dropped end', good.replace('\n\nThanks.', '')],
  ['points in another order', 'Two things.\n\n- The menu, um, breaks.\n- The page is slow.\n\nThanks.'],
  ['an added line', `${good}\n\nAnything else?`],
]) same(`turned down: ${what}`, checkList(said, bad).ok, false);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
