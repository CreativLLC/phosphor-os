import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { openCards, parseReview, type ReviewAnswer, type ReviewResponse } from '../shared/review.ts';
import { brainDir, runTool, type Run } from './brain.ts';
import { DATA_DIR } from './config.ts';

// RULES TO CHECK: once a week the second brain makes a short list of what the user had to correct (its own
// tools/review/review.py, from its own timer). Here: hand the list to the page, pass on a yes or a no, and tell the
// phone once when a new list is there. This app never answers for the user, and no chat has a tool for it.
// GET /api/review -> ReviewResponse. POST /api/review/answer ReviewAnswer -> the same, or { error }.
// Off (on: false) without a second brain, or with one that has no review.

const OFF: ReviewResponse = { on: false, last: '', cards: [] };
const EVERY_MS = 20 * 60_000;
const has = brainDir !== '' && existsSync(join(brainDir, 'tools', 'review', 'review.py'));

export const readReview = async (run: Run = runTool, there = has): Promise<ReviewResponse> => (there ? parseReview(await run(['review', '--json'], '')) : OFF);

export function answerArgs(body: unknown): { args: string[]; text: string } | null {
  const a = (body && typeof body === 'object' ? body : {}) as Partial<ReviewAnswer>;
  if (!Number.isInteger(a.id) || a.id! < 1 || !['yes', 'no', 'undo'].includes(String(a.say))) return null;
  if (a.text !== undefined && (typeof a.text !== 'string' || a.text.length > 600)) return null;
  const text = a.say === 'yes' ? (a.text ?? '').trim() : '';
  return { args: ['review', a.say!, String(a.id), ...(text ? ['-'] : [])], text };
}

// A new list is told once: the newest card number that the phone heard about.
export function newCards(r: ReviewResponse, told: number): { n: number; told: number } {
  const fresh = openCards(r).filter((c) => c.id > told);
  return { n: fresh.length, told: Math.max(told, ...r.cards.map((c) => c.id)) };
}

export function startReview(alert: (title: string, body: string) => void, file = join(DATA_DIR, 'review-told.json'), run: Run = runTool, there = has): void {
  if (!there) return;
  const look = async () => {
    try {
      let told = 0;
      try {
        told = Number((JSON.parse(readFileSync(file, 'utf8')) as { told?: unknown }).told) || 0;
      } catch {
        /* nothing told yet */
      }
      const next = newCards(await readReview(run, there), told);
      if (next.n) alert('Rules to check', `${next.n === 1 ? 'One new rule waits' : `${next.n} new rules wait`} for your yes or no.`);
      if (next.told !== told) writeFileSync(file, JSON.stringify({ told: next.told }));
    } catch (e) {
      console.warn('RULES TO CHECK:', e instanceof Error ? e.message.split('\n')[0] : e);
    }
  };
  setTimeout(() => void look(), 90_000).unref();
  setInterval(() => void look(), EVERY_MS).unref();
}

function json(res: ServerResponse, data: unknown, status = 200): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
}

export async function handleReview(req: IncomingMessage, res: ServerResponse, url: URL, run: Run = runTool, there = has): Promise<void> {
  if (url.pathname === '/api/review' && req.method === 'GET') return json(res, await readReview(run, there));
  if (url.pathname !== '/api/review/answer') return json(res, { error: 'not found' }, 404);
  // JSON only: a form on another local page cannot send it without the browser asking this server first.
  if (req.method !== 'POST' || !String(req.headers['content-type'] ?? '').includes('application/json')) return json(res, { error: 'POST JSON only.' }, 405);
  if (!there) return json(res, { error: 'There is no list here.' }, 404);
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 8192) return json(res, { error: 'too long' }, 413);
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    /* empty or bad JSON */
  }
  const a = answerArgs(body);
  if (!a) return json(res, { error: 'id, say (yes, no or undo), text' }, 400);
  try {
    await run(a.args, a.text);
  } catch (e) {
    return json(res, { error: e instanceof Error ? e.message.split('\n').at(-1) : String(e) }, 409);
  }
  return json(res, await readReview(run, there));
}
