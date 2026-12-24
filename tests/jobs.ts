// JOBS (server/jobs.ts, shared/jobs.ts): schedule maths, missed runs, the day ceiling, pausing, what the chat tool
// refuses, the store. A fake runner: no model is called. Temp folders only.
// Run: npx tsx tests/jobs.ts

import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock } from 'node:test';
import { nextRun, parseSchedule, scheduleWords, type Schedule } from '../shared/jobs.ts';
import type { RunIn, RunOut } from '../server/jobrun.ts';

process.env.TZ = 'America/Los_Angeles';
process.env.PHOSPHOR_PASSWORD ||= 'test'; // else importing the config writes one to .env
const { createJobs, handleJobs } = await import('../server/jobs.ts');
const { signIn, SIGN_IN_ENDED } = await import('../server/jobrun.ts');

let pass = 0;
let fail = 0;
const eq = (what: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL: ${what}\n  got  ${g}\n  want ${w}`);
  }
};
const ok = (what: string, cond: unknown, extra: unknown = '') => eq(`${what}${cond ? '' : ` (${JSON.stringify(extra)})`}`, !!cond, true);

// ---------------------------------------------------------------- schedules
const at = (s: string) => new Date(s.replace(' ', 'T'));
const show = (d: Date | null) => (d ? `${d.toLocaleDateString('sv')} ${d.toTimeString().slice(0, 5)}` : null);
const next = (s: Schedule, from: string, last?: string) => show(nextRun(s, at(from), last ? at(last).getTime() : undefined));

eq('daily over the spring change keeps the clock time', next({ at: '08:00' }, '2027-03-13 09:00'), '2027-03-14 08:00');
eq('that day is 23 h long', nextRun({ at: '08:00' }, at('2027-03-13 08:00'))!.getTime() - at('2027-03-13 08:00').getTime(), 23 * 3600_000);
eq('a time that does not exist runs an hour later', next({ at: '02:30' }, '2027-03-13 09:00'), '2027-03-14 03:30');
eq('and the next day on time again', next({ at: '02:30' }, '2027-03-14 03:30'), '2027-03-15 02:30');
const first = nextRun({ at: '01:30' }, at('2027-11-06 12:00'))!;
eq('the hour that comes twice: the first one', first.toISOString(), '2027-11-07T08:30:00.000Z');
eq('and not again an hour later', show(nextRun({ at: '01:30' }, first)), '2027-11-08 01:30');
eq('weekly', next({ at: '08:00', days: ['mon'] }, '2026-12-23 12:00'), '2026-12-28 08:00');
eq('weekly, same day later', next({ at: '08:00', days: ['wed'] }, '2026-12-23 07:00'), '2026-12-23 08:00');
eq('weekly, exactly at the time: a week on', next({ at: '08:00', days: ['wed'] }, '2026-12-23 08:00'), '2026-12-30 08:00');
eq('day 31 in February is the last day', next({ at: '09:00', dayOfMonth: 31 }, '2027-01-31 09:01'), '2027-02-28 09:00');
eq('then March 31', next({ at: '09:00', dayOfMonth: 31 }, '2027-02-28 09:00'), '2027-03-31 09:00');
eq('leap year', next({ at: '09:00', dayOfMonth: 30 }, '2028-02-01 00:00'), '2028-02-29 09:00');
eq('over the year end', next({ at: '09:00', dayOfMonth: 1 }, '2026-12-23 00:00'), '2027-01-01 09:00');
eq('once, ahead', next({ once: '2026-12-25 08:00' }, '2026-12-23 00:00'), '2026-12-25 08:00');
eq('once, passed', next({ once: '2026-12-25 08:00' }, '2026-12-25 08:00'), null);
eq('every, first time', next({ every: 30 }, '2026-12-23 10:00'), '2026-12-23 10:30');
eq('every keeps its step', next({ every: 30 }, '2026-12-23 11:07', '2026-12-23 10:00'), '2026-12-23 11:30');

eq('words', [
  scheduleWords({ at: '08:00', days: ['mon'] }),
  scheduleWords({ at: '00:05' }),
  scheduleWords({ at: '17:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'] }),
  scheduleWords({ at: '12:00', days: ['tue', 'thu'] }),
  scheduleWords({ at: '09:00', dayOfMonth: 31 }),
  scheduleWords({ every: 90 }),
  scheduleWords({ every: 120 }),
  scheduleWords({ once: '2026-12-25 08:00' }),
], ['Every Monday at 8:00 AM', 'Every day at 12:05 AM', 'Every weekday at 5:00 PM', 'Every Tuesday and Thursday at 12:00 PM', 'On the 31st of each month at 9:00 AM (the last day in shorter months)', 'Every 90 minutes', 'Every 2 hours', 'Once, on Dec 25, 2026 at 8:00 AM']);
for (const bad of [{}, { every: 5 }, { every: 30, at: '08:00' }, { at: '25:00' }, { at: '08:00', days: ['noday'] }, { at: '08:00', days: ['mon'], dayOfMonth: 1 }, { at: '08:00', dayOfMonth: 32 }, { once: '2027-02-30 08:00' }, { every: 30, days: ['mon'] }]) eq(`refused schedule ${JSON.stringify(bad)}`, typeof parseSchedule(bad), 'string');
eq('days are put in order', parseSchedule({ at: '8:00', days: ['Friday', 'mon'] }), { at: '08:00', days: ['mon', 'fri'] });

// ---------------------------------------------------------------- the engine
const home = mkdtempSync(join(homedir(), 'jobs-test-')); // named folders must be in the home folder
const temp = mkdtempSync(join(tmpdir(), 'jobs-'));
const work = join(home, 'work');
const secret = join(home, 'secret');
const app = join(home, 'app');
for (const d of [work, secret, join(app, 'deep')]) mkdirSync(d, { recursive: true });

let clock = at('2026-12-23 07:00').getTime();
let answer: (i: RunIn) => Promise<RunOut> = async () => ({ ok: true, text: 'All fine.\nMore.', costUsd: 0.5 });
const runs: RunIn[] = [];
const alerts: string[] = [];
let n = 0;
const make = (dir = join(temp, `store${++n}`), capUsd = 5, off = '') =>
  createJobs({
    dir,
    run: async (i) => (runs.push(i), i.onSession(`s${runs.length}`), answer(i)),
    alert: (t, b) => alerts.push(`${t} | ${b}`),
    now: () => clock,
    capUsd,
    off,
    never: [secret],
    readOnly: [app],
    locals: [{ value: 'local', name: 'qwen', chatOnly: false }, { value: 'local:big', name: 'big', chatOnly: true }],
  });
const go = (m: number) => (clock += m * 60_000);
const addJob = (hub: ReturnType<typeof make>, o: object = {}) => {
  const r = hub.act({ action: 'add', title: 'News', prompt: 'Check the news.', at: '08:00', ...o }, { by: 'chat1' });
  if (r.isError) throw new Error(r.text);
  return hub.view().jobs.at(-1)!.id;
};
const ticked = async (hub: ReturnType<typeof make>) => {
  hub.tick();
  await hub.idle();
};

try {
  // adding, and what is refused
  const mainDir = join(temp, 'main');
  let hub = make(mainDir);
  const id = addJob(hub);
  eq('a new job is told', alerts.splice(0), ['NEW JOB: News | Every day at 8:00 AM']);
  eq('planned', [hub.job(id)!.model, hub.job(id)!.by, show(new Date(hub.job(id)!.nextAt!))], ['sonnet', 'chat1', '2026-12-23 08:00']);
  const refuse = (what: string, o: object, ctx = {}) => {
    const r = hub.act({ action: 'add', title: 't', prompt: 'p', at: '08:00', ...o }, ctx);
    ok(`refused: ${what}`, r.isError, r.text);
  };
  refuse('the home folder', { read: ['~'] });
  refuse('a relative path', { read: ['work'] });
  refuse('a folder that is not there', { read: [join(home, 'nothing')] });
  refuse('the private notes', { read: [secret] });
  refuse('a folder around the private notes', { read: [home] });
  refuse('changing the app', { write: [app] });
  refuse('changing a folder inside the app', { write: [join(app, 'deep')] });
  refuse('a system folder', { write: ['/etc'] });
  refuse('a model that is not there', { model: 'gpt' });
  refuse('a chat-only local model', { model: 'big' });
  refuse('a time that has passed', { at: undefined, once: '2026-01-01 08:00' });
  refuse('too much money', { maxUsd: 50 });
  refuse('too long', { maxMinutes: 500 });
  refuse('a private chat', {}, { private: true });
  ok('a private chat cannot even list', hub.act({ action: 'list' }, { private: true }).isError);
  ok('a private chat cannot run one', hub.act({ action: 'run', id }, { private: true }).isError && runs.length === 0);
  ok('the app can be read', !hub.act({ action: 'change', id, read: [app], write: [work] }).isError);
  ok('a change of folders is told', alerts.splice(0)[0]?.startsWith('JOB CHANGED: News'));
  hub.act({ action: 'change', id, days: ['mon'] });
  hub.act({ action: 'change', id, at: '09:00' });
  eq('a change of the time keeps the days', hub.job(id)!.schedule, { at: '09:00', days: ['mon'] });
  hub.act({ action: 'change', id, at: '08:00', days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] });
  ok('off: nothing is planned', make(undefined, 5, 'Jobs are turned off.').act({ action: 'list' }).isError);
  alerts.splice(0);

  // running
  await ticked(hub);
  go(61); // 08:01, past the quiet start
  answer = async () => ({ ok: true, text: '**All fine.** token sk-ant-oat01-abcdefgh and SECRET-VALUE-123\nMore.', costUsd: 0.5, secrets: ['SECRET-VALUE-123'] });
  await ticked(hub);
  eq('it ran once', runs.length, 1);
  const r1 = hub.job(id)!.runs[0];
  eq('tokens are cut from what is kept', r1.text, '**All fine.** token [key removed] and [key removed]\nMore.');
  eq('session and cost', [r1.state, r1.sessionId, r1.costUsd], ['ok', 's1', 0.5]);
  eq('next day', show(new Date(hub.job(id)!.nextAt!)), '2026-12-24 08:00');
  eq('the alert has the first line', alerts.splice(0), ['JOB: News | All fine. token [key removed] and [key removed]']);
  ok('the run knows where it is', runs[0].append.includes(work) && runs[0].append.includes('cannot send mail') && runs[0].dir.endsWith(join(id, 'files')) && runs[0].prompt === 'Check the news.');
  await ticked(hub);
  eq('not twice', runs.length, 1);
  eq('the list has only the first line', [hub.view().jobs[0].last!.line, 'runs' in hub.view().jobs[0], hub.view().spentUsd], ['All fine. token [key removed] and [key removed]', false, 0.5]);

  // NOTHING NEW, and the last result goes along
  hub.act({ action: 'change', id, notify: 'news' });
  answer = async () => ({ ok: true, text: 'NOTHING NEW', costUsd: 0.1 });
  go(24 * 60);
  await ticked(hub);
  eq('nothing new: no alert', [hub.job(id)!.runs[0].state, alerts.length], ['nothing', 0]);
  ok('the last answer goes along', runs[1].prompt.includes('All fine.') && runs[1].append.includes('NOTHING NEW'));
  go(24 * 60);
  await ticked(hub);
  ok('a NOTHING NEW is not what it compares with', runs[2].prompt.includes('All fine.'));

  // a server start during a run
  let release!: (o: RunOut) => void;
  answer = () => new Promise((r) => (release = r));
  hub.command(id, 'run');
  const again = make(mainDir);
  eq('a run the server stopped', [again.job(id)!.runs[0].state, again.job(id)!.running], ['stopped', undefined]);
  ok('and it is told', alerts.splice(0).join().includes('server stopped'));
  release({ ok: true, text: 'late' });
  await hub.idle();
  alerts.splice(0);

  // missed runs
  answer = async () => ({ ok: true, text: 'fine', costUsd: 0 });
  clock = at('2027-01-04 06:00').getTime();
  hub = make();
  const weekly = addJob(hub, { title: 'Weekly', days: ['mon'] });
  const late = addJob(hub, { title: 'Late', at: '07:00', days: ['mon'] });
  const often = addJob(hub, { title: 'Often', at: undefined, every: 30 });
  alerts.splice(0);
  runs.length = 0;
  clock = at('2027-01-04 19:30').getTime(); // 11.5 h and 12.5 h late
  await ticked(hub);
  eq('missed by less than 12 h: runs', [hub.job(weekly)!.runs[0]?.state, hub.job(often)!.runs.length], ['ok', 1]);
  eq('missed by more: skipped', [hub.job(late)!.runs[0].state, show(new Date(hub.job(late)!.nextAt!))], ['skipped', '2027-01-11 07:00']);
  clock += 3 * 24 * 3600_000;
  await ticked(hub);
  eq('an often job runs once after days off', hub.job(often)!.runs.map((r) => r.state), ['ok', 'ok']);

  // not in the first 2 minutes after a start
  answer = async () => ({ ok: true, text: 'fine', costUsd: 0 });
  hub = make();
  const soon = addJob(hub, { title: 'Soon', at: undefined, once: '2027-01-07 19:31' });
  hub.command(soon, 'pause');
  hub.command(soon, 'resume');
  clock += 1.5 * 60_000;
  await ticked(hub);
  eq('due, but the server just started', hub.job(soon)!.runs.length, 0);
  clock += 60_000;
  await ticked(hub);
  eq('then it runs, and a once job is done', [hub.job(soon)!.runs.length, hub.job(soon)!.nextAt], [1, null]);
  hub = make();
  const many = [addJob(hub, { title: 'W1' }), addJob(hub, { title: 'W2' }), addJob(hub, { title: 'W3' })];
  alerts.splice(0);

  // one at a time
  let running = 0;
  let most = 0;
  answer = async () => {
    most = Math.max(most, ++running);
    await new Promise((r) => setTimeout(r, 5));
    running--;
    return { ok: true, text: 'fine', costUsd: 0 };
  };
  for (const j of many) hub.command(j, 'run');
  await hub.idle();
  eq('one job at a time, all of them', [most, hub.job(many[2])!.runs[0].state], [1, 'ok']);

  // the day's ceiling
  answer = async () => ({ ok: true, text: 'fine', costUsd: 0.6 });
  clock = at('2027-02-01 07:00').getTime();
  hub = make(undefined, 1);
  const a = addJob(hub, { title: 'A' });
  const b = addJob(hub, { title: 'B' });
  const c = addJob(hub, { title: 'C' });
  const free = addJob(hub, { title: 'Free', model: 'qwen' });
  alerts.splice(0);
  go(61);
  await ticked(hub);
  eq('over the ceiling: skipped, a local one still runs', [a, b, c, free].map((j) => hub.job(j)!.runs[0].state), ['ok', 'ok', 'skipped', 'ok']);
  ok('with the reason', hub.job(c)!.runs[0].error!.includes('$1'));
  hub.command(a, 'run');
  await hub.idle();
  eq('told once a day', [hub.job(a)!.runs[0].state, alerts.filter((x) => x.includes('limit')).length], ['skipped', 1]);
  go(24 * 60);
  await ticked(hub);
  eq('a new day', hub.job(a)!.runs[0].state, 'ok');
  alerts.splice(0);

  // money: never past the ceiling, and unknown costs count whatever happened to the job meanwhile
  const given: number[] = [];
  answer = async (i) => (given.push(i.job.maxUsd), { ok: true, text: 'fine', costUsd: i.job.maxUsd }) as RunOut;
  hub = make(undefined, 1);
  const big = addJob(hub, { title: 'Big', maxUsd: 0.7 });
  for (let i = 0; i < 3; i++) {
    hub.command(big, 'run');
    await hub.idle();
  }
  eq('a run gets what is left of the day', [given.map((x) => x.toFixed(2)), hub.view().spentUsd.toFixed(2), hub.job(big)!.runs[0].state], [['0.70', '0.30'], '1.00', 'skipped']);
  answer = (i) => new Promise((r) => i.signal.addEventListener('abort', () => r({ ok: false, text: '' })));
  hub = make();
  const gone = addJob(hub, { maxUsd: 2 });
  hub.command(gone, 'run');
  hub.command(gone, 'delete');
  await hub.idle();
  eq('deleted while it ran: still counted', hub.view().spentUsd, 2);
  const cheaper = addJob(hub, { maxUsd: 2 });
  hub.command(cheaper, 'run');
  hub.act({ action: 'change', id: cheaper, model: 'qwen' });
  hub.command(cheaper, 'stop');
  await hub.idle();
  eq('made free while it ran: still counted', hub.view().spentUsd, 4);
  const cutDir = join(temp, 'cut');
  hub = make(cutDir);
  hub.command(addJob(hub, { maxUsd: 1.5 }), 'run');
  eq('the server stopped during a run: counted', make(cutDir).view().spentUsd, 1.5);
  hub.command(hub.view().jobs[0].id, 'stop');
  await hub.idle();

  // waiting jobs: STOP and a new time hold
  const ran: string[] = [];
  let letGo = () => {};
  answer = (i) => (ran.push(i.job.title), new Promise((r) => (letGo = () => r({ ok: true, text: 'fine', costUsd: 0 }))));
  clock = at('2027-02-10 07:00').getTime();
  hub = make();
  addJob(hub, { title: 'First' });
  const second = addJob(hub, { title: 'Second' });
  const third = addJob(hub, { title: 'Third' });
  go(61);
  hub.tick();
  hub.command(second, 'stop');
  hub.act({ action: 'change', id: third, at: '10:00' });
  hub.tick();
  letGo();
  await hub.idle();
  eq('stopped while waiting, and moved while waiting: neither runs', [ran, show(new Date(hub.job(second)!.nextAt!)), show(new Date(hub.job(third)!.nextAt!))], [['First'], '2027-02-11 08:00', '2027-02-10 10:00']);

  // a disk that cannot be written
  answer = async () => ({ ok: true, text: 'fine', costUsd: 0 });
  const full = join(temp, 'full');
  hub = make(full);
  const w = addJob(hub);
  hub.command(w, 'run');
  await hub.idle();
  alerts.splice(0);
  chmodSync(full, 0o500);
  hub.command(w, 'run');
  await hub.idle();
  go(24 * 60);
  await ticked(hub);
  eq('cannot save: nothing runs, told once', [hub.job(w)!.runs.length, hub.job(w)!.running, alerts.filter((x) => x.includes('cannot save')).length], [1, undefined, 1]);
  chmodSync(full, 0o700);
  await ticked(hub);
  eq('and goes on when it can', hub.job(w)!.runs.length, 2);
  alerts.splice(0);

  // three failures pause
  answer = async () => ({ ok: false, text: '', error: 'no network', costUsd: 0 });
  hub = make();
  const f = addJob(hub, { title: 'F', notify: 'problems' });
  alerts.splice(0);
  for (let i = 0; i < 3; i++) {
    hub.command(f, 'run');
    await hub.idle();
  }
  eq('paused after three', [hub.job(f)!.paused, hub.job(f)!.nextAt, hub.job(f)!.fails], [true, null, 3]);
  ok('and the alert says so', alerts.length === 3 && alerts[2].includes('Paused'), alerts);
  hub.command(f, 'resume');
  eq('resume starts over', [hub.job(f)!.paused, hub.job(f)!.fails, !!hub.job(f)!.nextAt], [false, 0, true]);
  alerts.splice(0);
  answer = async () => ({ ok: true, text: 'fine', costUsd: 0 });
  hub.command(f, 'run');
  await hub.idle();
  eq('only problems: an ok run is quiet', alerts, []);
  answer = async () => {
    throw new Error('boom');
  };
  hub.command(f, 'run');
  await hub.idle();
  eq('a runner that throws', [hub.job(f)!.runs[0].state, hub.job(f)!.runs[0].error], ['failed', 'boom']);

  // STOP, the time limit, and a run that cannot tell its cost
  const hang = (i: RunIn) => new Promise<RunOut>((r) => i.signal.addEventListener('abort', () => r({ ok: false, text: '' })));
  answer = hang;
  hub = make();
  const s = addJob(hub, { title: 'S', maxUsd: 2, maxMinutes: 1 });
  hub.command(s, 'run');
  hub.command(s, 'stop');
  await hub.idle();
  eq('stopped', [hub.job(s)!.runs[0].state, hub.view().spentUsd], ['stopped', 2]);
  mock.timers.enable({ apis: ['setTimeout'] });
  hub.command(s, 'run');
  mock.timers.tick(61_000);
  await hub.idle();
  mock.timers.reset();
  eq('took too long', [hub.job(s)!.runs[0].state, hub.job(s)!.runs[0].error], ['failed', 'Took longer than 1 minutes.']);
  for (let i = 0; i < 35; i++) {
    answer = async () => ({ ok: true, text: 'fine', costUsd: 0 });
    hub.command(s, 'run');
    await hub.idle();
  }
  eq('30 runs are kept', hub.job(s)!.runs.length, 30);

  // delete moves the files aside
  const sdir = join(temp, `store${n}`);
  writeFileSync(join(sdir, s, 'files', 'out.txt'), 'made by the job');
  hub.command(s, 'delete');
  const trash = readdirSync(join(sdir, 'trash'));
  ok('deleted, its files kept', !hub.job(s) && !existsSync(join(sdir, s)) && readFileSync(join(sdir, 'trash', trash[0], 'files', 'out.txt'), 'utf8') === 'made by the job');

  // a folder that changed after planning
  hub = make();
  mkdirSync(join(home, 'gone'));
  const g = addJob(hub, { title: 'G', read: [join(home, 'gone')] });
  rmSync(join(home, 'gone'), { recursive: true });
  const before = runs.length;
  hub.command(g, 'run');
  await hub.idle();
  eq('a folder that is gone: no run', [hub.job(g)!.runs[0].state, runs.length - before], ['failed', 0]);

  // at most 30
  hub = make();
  for (let i = 0; i < 30; i++) addJob(hub, { title: `j${i}` });
  ok('at most 30 jobs', hub.act({ action: 'add', title: 't', prompt: 'p', at: '08:00' }).isError);

  // a broken store
  const bdir = join(temp, 'broken');
  mkdirSync(bdir);
  writeFileSync(join(bdir, 'jobs.json'), '{"jobs": [ broken');
  alerts.splice(0);
  hub = make(bdir);
  eq('starts empty', hub.view().jobs, []);
  ok('the broken file is kept, and told', readdirSync(bdir).some((x) => x.startsWith('jobs.json.broken-')) && alerts.length === 1);
  addJob(hub);
  eq('and saving works', make(bdir).view().jobs.length, 1);

  // the routes
  const call = (method: string, path: string, type = 'application/json') => {
    let status = 0;
    let body = '';
    const res = { writeHead: (c: number) => ((status = c), res), end: (b: string) => (body = b) };
    handleJobs({ method, headers: { 'content-type': type } } as unknown as IncomingMessage, res as unknown as ServerResponse, new URL(path, 'http://x'), hub);
    return { status, body: JSON.parse(body) as Record<string, any> };
  };
  const one = hub.view().jobs[0].id;
  eq('GET list and one', [call('GET', '/api/jobs').body.jobs.length, call('GET', `/api/jobs/${one}`).body.prompt], [1, 'Check the news.']);
  eq('a form post is refused', call('POST', `/api/jobs/${one}/pause`, 'application/x-www-form-urlencoded').status, 405);
  eq('GET cannot act', call('GET', `/api/jobs/${one}/pause`).status, 405);
  eq('pause', [call('POST', `/api/jobs/${one}/pause`).status, hub.job(one)!.paused], [200, true]);
  eq('unknown job', call('POST', '/api/jobs/beef/run').status, 404);
  eq('delete', [call('POST', `/api/jobs/${one}`).status, call('DELETE', `/api/jobs/${one}`).body.jobs], [405, []]);

  // the sign-in
  const cred = join(temp, 'credentials.json');
  const write = (ms: number) => writeFileSync(cred, JSON.stringify({ claudeAiOauth: { accessToken: `t${ms}`, refreshToken: 'never', expiresAt: ms } }));
  const hour = 3600_000;
  let asked = 0;
  write(10 * hour);
  eq('long enough: not renewed', [await signIn(20, cred, async () => void asked++, () => 0), asked], [`t${10 * hour}`, 0]);
  write(60_000 * 10);
  eq('too short: renewed', await signIn(20, cred, async () => write(10 * hour), () => 0), `t${10 * hour}`);
  write(60_000 * 10);
  eq('still short but valid: go on', await signIn(20, cred, async () => {}, () => 0), `t${60_000 * 10}`);
  eq('ended', await signIn(20, cred, async () => {}, () => hour).catch((e: Error) => e.message), SIGN_IN_ENDED);
  eq('not signed in', await signIn(20, join(temp, 'none'), async () => {}).catch((e: Error) => e.message), SIGN_IN_ENDED);
} finally {
  rmSync(home, { recursive: true, force: true });
  rmSync(temp, { recursive: true, force: true });
}

console.log(`jobs: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
