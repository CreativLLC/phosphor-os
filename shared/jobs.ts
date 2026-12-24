// JOBS: work a model does later or again and again, with nobody watching (server/jobs.ts, web/src/jobs.ts,
// docs/JOBS.md). Types, and the schedule maths (pure; local time of whoever calls).

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Day = (typeof DAYS)[number];

export type Schedule =
  | { every: number } // minutes
  | { at: string; days?: Day[] } // "HH:MM"
  | { at: string; dayOfMonth: number } // the last day when the month is shorter
  | { once: string }; // "YYYY-MM-DD HH:MM"

export type ScheduleInput = { every?: number; at?: string; days?: string[]; dayOfMonth?: number; once?: string };

export type Notify = 'always' | 'news' | 'problems';
export type RunState = 'ok' | 'nothing' | 'failed' | 'stopped' | 'skipped';

export type Run = { at: number; ms: number; state: RunState; text: string; error?: string; costUsd?: number; sessionId?: string };

export type Job = {
  id: string;
  title: string;
  prompt: string;
  schedule: Schedule;
  model: string; // 'haiku' | 'sonnet' | 'opus' | a local model's picker value
  folders: { read: string[]; write: string[] };
  notify: Notify;
  maxMinutes: number;
  maxUsd: number;
  paused: boolean;
  createdAt: number;
  by?: string; // session id of the chat that planned it
  nextAt: number | null;
  fails: number; // failed runs in a row
  running?: { at: number; usd?: number }; // usd: the most it can cost, 0 on a local model; saved, so a run the server stopped in the middle of is seen at the next start
  runs: Run[]; // newest first
};

// GET /api/jobs: each job without the text of its runs (only the first line of the newest), GET /api/jobs/<id>: all of it.
export type JobCard = Omit<Job, 'runs' | 'prompt'> & { last?: Omit<Run, 'text'> & { line: string } };
export type JobsResponse = {
  off: string; // why jobs cannot run here, else ''
  jobs: JobCard[];
  running: { id: string; at: number } | null;
  queued: string[];
  spentUsd: number; // today
  capUsd: number;
};

const HHMM = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const ONCE = /^(\d{4})-(\d\d)-(\d\d)[ T]([01]\d|2[0-3]):([0-5]\d)$/;
export const MIN_EVERY = 15;

function onceDate(s: string): Date | null {
  const m = ONCE.exec(s);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const date = new Date(y, mo - 1, d, h, mi);
  return date.getMonth() === mo - 1 && date.getDate() === d ? date : null; // no Feb 30
}

const pad = (n: number) => String(n).padStart(2, '0');

// The fields a chat gives -> a schedule, or a plain sentence that says what is wrong.
export function parseSchedule(i: ScheduleInput): Schedule | string {
  const kinds = [i.every !== undefined, i.at !== undefined, i.once !== undefined].filter(Boolean).length;
  if (kinds !== 1) return 'Give exactly one of every (minutes), at (HH:MM) or once (YYYY-MM-DD HH:MM).';
  if (i.at === undefined && (i.days !== undefined || i.dayOfMonth !== undefined)) return 'days and dayOfMonth go with at.';
  if (i.every !== undefined) {
    if (!Number.isInteger(i.every) || i.every < MIN_EVERY || i.every > 525_600) return `every is in whole minutes, ${MIN_EVERY} or more.`;
    return { every: i.every };
  }
  if (i.once !== undefined) return onceDate(i.once) ? { once: i.once.replace('T', ' ') } : 'once must be a real date and time: YYYY-MM-DD HH:MM.';
  const m = HHMM.exec(i.at!);
  if (!m) return 'at must be a time like 08:00.';
  const at = `${pad(Number(m[1]))}:${m[2]}`;
  if (i.dayOfMonth !== undefined) {
    if (i.days?.length) return 'Give days or dayOfMonth, not both.';
    if (!Number.isInteger(i.dayOfMonth) || i.dayOfMonth < 1 || i.dayOfMonth > 31) return 'dayOfMonth is 1 to 31.';
    return { at, dayOfMonth: i.dayOfMonth };
  }
  if (!i.days?.length) return { at };
  const days = i.days.map((d) => d.toLowerCase().slice(0, 3));
  if (days.some((d) => !DAYS.includes(d as Day))) return 'days are mon, tue, wed, thu, fri, sat, sun.';
  return { at, days: DAYS.filter((d) => days.includes(d)) };
}

// The first time after `from` this schedule is due, or null (a `once` that has passed). lastAt: the last time it was
// planned for, which keeps an `every` schedule in step.
export function nextRun(s: Schedule, from: Date, lastAt?: number): Date | null {
  if ('every' in s) {
    const step = s.every * 60_000;
    const base = lastAt ?? from.getTime();
    return new Date(base + step * Math.max(1, Math.floor((from.getTime() - base) / step) + 1));
  }
  if ('once' in s) {
    const d = onceDate(s.once);
    return d && d > from ? d : null;
  }
  const [h, m] = s.at.split(':').map(Number);
  const y = from.getFullYear();
  const mo = from.getMonth();
  if ('dayOfMonth' in s) {
    for (let i = 0; i < 14; i++) {
      const last = new Date(y, mo + i + 1, 0).getDate();
      const d = new Date(y, mo + i, Math.min(s.dayOfMonth, last), h, m);
      if (d > from) return d;
    }
    return null;
  }
  for (let i = 0; i < 9; i++) {
    // The calendar day is set first, so a day of 23 or 25 hours (DST) does not move the clock time.
    const d = new Date(y, mo, from.getDate() + i, h, m);
    if (d > from && (!s.days?.length || s.days.includes(DAYS[(d.getDay() + 6) % 7]))) return d;
  }
  return null;
}

const DAY_NAMES: Record<Day, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const clock = (h: number, m: number) => `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const list = (a: string[]) => (a.length < 2 ? (a[0] ?? '') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

export function scheduleWords(s: Schedule): string {
  if ('every' in s) {
    if (s.every % 1440 === 0) return s.every === 1440 ? 'Every 24 hours' : `Every ${s.every / 1440} days`;
    if (s.every % 60 === 0) return s.every === 60 ? 'Every hour' : `Every ${s.every / 60} hours`;
    return `Every ${s.every} minutes`;
  }
  if ('once' in s) {
    const d = onceDate(s.once)!;
    return `Once, on ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} at ${clock(d.getHours(), d.getMinutes())}`;
  }
  const at = clock(...(s.at.split(':').map(Number) as [number, number]));
  if ('dayOfMonth' in s) return `On the ${ordinal(s.dayOfMonth)} of each month at ${at}${s.dayOfMonth > 28 ? ' (the last day in shorter months)' : ''}`;
  const days = s.days ?? [];
  if (!days.length || days.length === 7) return `Every day at ${at}`;
  if (days.join() === 'mon,tue,wed,thu,fri') return `Every weekday at ${at}`;
  return `Every ${list(days.map((d) => DAY_NAMES[d]))} at ${at}`;
}
