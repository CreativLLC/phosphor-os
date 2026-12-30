// Fifteen changes in a row with no card, then one: run by tests/homeserver.ts with its made-up server (one message of a
// chat can hold many steps; the made-up model of testapp.ts makes only one).
import { ALONE_MAX, homeTools } from '../../server/homeserver.ts';

const cards: string[] = [];
let answer = true;
const alone = { n: 0 };
const tools = homeTools({ closed: () => '', plan: () => false, asks: () => false, alone, roots: ['/tmp', '/tmp'], outside: (f) => f, ask: async (_tool, _title, detail) => (cards.push(detail), answer) });
const change = tools.find((t) => t.name === 'server_change')!;
const does = async (command: string) => ((await change.handler({ command, what: 'x' } as never, {})) as { content: { text: string }[] }).content[0].text;
const file = '/mnt/user/appdata/x/many';
await does(`echo first > ${file}`);
await does(`ls ${file}`); // only looks: does not count
for (let i = 2; i <= ALONE_MAX; i++) await does(`echo ${i} >> ${file}`);
const before = cards.length;
answer = false;
const no = await does(`echo no >> ${file}`);
answer = true;
const yes = await does(`echo yes >> ${file}`);
const after = cards.length;
await does(`echo more >> ${file}`);
console.log(JSON.stringify({ before, after, end: cards.length, no: /said no/.test(no), yes: /Exit code 0/.test(yes), card: cards[0], n: alone.n }));
