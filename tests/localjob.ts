// A scheduled job on a local model (server/jobrun.ts) in a running copy of the app: it has the web tools of this app, not
// those of the cloud. Real Claude Code in the real box, a made-up model. A few seconds. Needs the user's systemd.
// Run: npx tsx tests/localjob.ts
import { fakeModel, TestApp, wait } from './fixtures/testapp.ts';

const { XDG_RUNTIME_DIR, DBUS_SESSION_BUS_ADDRESS } = process.env;
if (!XDG_RUNTIME_DIR || !DBUS_SESSION_BUS_ADDRESS) {
  console.log('SKIPPED: no systemd of the user here');
  process.exit(0);
}
let bad = 0;
const ok = (name: string, pass: boolean, detail: unknown = '') => {
  if (!pass) bad++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `   ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 700)}`);
};
const fake = await fakeModel();
const app = new TestApp(fake);
app.extra = { XDG_RUNTIME_DIR, DBUS_SESSION_BUS_ADDRESS };
try {
  await app.start();
  const a = await app.local();
  const get = async (path: string) => (await (await app.api(path)).json()) as { jobs: { id: string }[]; runs?: { state: string; text: string; error?: string }[] };
  await app.say(a, `DO mcp__phosphor__jobs ${JSON.stringify({ action: 'add', title: 'Web job', model: 'local', once: '2099-01-01 09:00', prompt: 'DO mcp__web__open_page {"url":"http://127.0.0.1/"}' })}`);
  const { id } = (await get('/api/jobs')).jobs[0];
  fake.asked.length = 0;
  await app.say(a, `DO mcp__phosphor__jobs ${JSON.stringify({ action: 'run', id })}`);
  let run;
  for (let i = 0; i < 150 && !run; i++, await wait(200)) run = (await get(`/api/jobs/${id}`)).runs?.[0];
  const asked = fake.asked.filter((x) => x.tools.some((t) => t.startsWith('mcp__web__'))).at(-1);
  ok('the job has web_search and open_page, and the page tool answers', !!asked?.tools.includes('mcp__web__web_search') && /public web only/.test(run?.text ?? ''), [run, asked?.tools]);
  ok('and not the web tools of the cloud', !!asked && !asked.tools.some((t) => /WebSearch|WebFetch/.test(t)), asked?.tools);
} catch (e) {
  bad++;
  console.log('FAIL ', e instanceof Error ? e.stack : e, app.log.slice(-1000));
} finally {
  await app.end();
  fake.close();
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
