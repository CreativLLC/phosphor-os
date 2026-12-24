import { nextRun, type Job, type JobCard, type JobsResponse, type Run } from '../../shared/jobs.ts';

// JOBS in demo mode (?demo=1&jobs=1): six made-up jobs, one for each state, drawn without asking the server anything.

const H = 3600_000;

function make(now: number): Job[] {
  const run = (hours: number, state: Run['state'], text: string, extra: Partial<Run> = {}): Run => ({ at: now - hours * H, ms: 74_000, state, text, costUsd: 0.14, sessionId: `demo-${hours}`, ...extra });
  const job = (id: string, title: string, o: Partial<Job>): Job => ({
    id,
    title,
    prompt: 'Look for new releases of the tools listed in the folder. Say what changed and whether it matters.',
    schedule: { at: '08:00', days: ['mon'] },
    model: 'sonnet',
    folders: { read: [], write: [] },
    notify: 'news',
    maxMinutes: 20,
    maxUsd: 1,
    paused: false,
    createdAt: now - 200 * H,
    nextAt: nextRun(o.schedule ?? { at: '08:00', days: ['mon'] }, new Date(now))?.getTime() ?? null,
    fails: 0,
    runs: [],
    ...o,
  });
  return [
    job('a1', 'Release watch', {
      folders: { read: ['/home/demo/projects/tools'], write: [] },
      runs: [run(5, 'ok', 'Two new releases this week.\n\n- **Bundler 9.1**: faster rebuilds, nothing breaks\n- **Router 4.0**: the old config file is gone\n\nUpdate the router only after reading its guide.'), run(173, 'nothing', 'NOTHING NEW'), run(341, 'ok', 'One new release: Bundler 9.0.')],
    }),
    job('b2', 'Price of the camera', { schedule: { every: 360 }, model: 'haiku', runs: [run(5.4, 'nothing', 'NOTHING NEW', { costUsd: 0.03 })] }),
    job('c3', 'Backup report', { schedule: { at: '07:00' }, model: 'local', fails: 1, notify: 'problems', runs: [run(6, 'failed', '', { error: 'Took longer than 20 minutes.', costUsd: 0 })] }),
    job('d4', 'Morning weather and calendar for the week ahead', { schedule: { at: '06:30', days: ['mon', 'tue', 'wed', 'thu', 'fri'] }, runs: [run(23, 'ok', 'Dry all week, rain on Friday.')] }),
    job('e5', 'Monthly folder tidy', { schedule: { at: '09:00', dayOfMonth: 31 }, model: 'opus', paused: true, nextAt: null, folders: { read: [], write: ['/home/demo/Documents/scans'] }, fails: 3, runs: [run(700, 'failed', '', { error: 'Claude sign-in has ended: open a chat once' })] }),
    job('f6', 'Remind me to renew the domain', { schedule: { once: '2026-12-01 09:00' }, model: 'haiku', notify: 'always', nextAt: null, runs: [run(500, 'ok', 'The domain runs out in two weeks. Renew it now.', { costUsd: 0.01 })] }),
  ];
}

let jobs: Job[] | undefined;
const all = () => (jobs ??= make(Date.now()));

export const demoJob = (id: string): Job => all().find((j) => j.id === id)!;

export function demoJobs(): JobsResponse {
  const cards = all().map(({ runs, prompt: _prompt, ...j }): JobCard => {
    if (!runs[0]) return j;
    const { text, ...last } = runs[0];
    return { ...j, last: { ...last, line: text.split('\n')[0] } };
  });
  return { off: '', jobs: cards, running: { id: 'd4', at: Date.now() - 40_000 }, queued: [], spentUsd: 0.31, capUsd: 5 };
}
