import { query } from '@anthropic-ai/claude-agent-sdk';
import { readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Job } from '../shared/jobs.ts';
import { localChoice, localModel } from './config.ts';
import { boxEnv, boxSpawn } from './jobbox.ts';
import { openNet } from './jobnet.ts';
import { LOCAL_RELAY_PORT } from './localrelay.ts';
import { webServer } from './webtools.ts';

// JOBS: one run of a job (server/jobs.ts): Claude Code inside the box (server/jobbox.ts), on the owner's sign-in or a
// local model. bypassPermissions is safe only because of the box: keep it and the box together.

export type RunIn = { job: Job; dir: string; prompt: string; append: string; signal: AbortSignal; onSession: (id: string) => void };
// unknownCost: the model worked but no result told what it cost. secrets: cut from anything stored.
export type RunOut = { ok: boolean; text: string; error?: string; costUsd?: number; unknownCost?: boolean; secrets?: string[] };
export type Runner = (i: RunIn) => Promise<RunOut>;

const TOOLS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep'];
const WEB = ['WebFetch', 'WebSearch']; // Anthropic's; a local model gets server/webtools.ts
const MAX_TURNS = 80;
export const SIGN_IN_ENDED = 'Claude sign-in has ended: open a chat once';

type Sign = { accessToken: string; expiresAt: number };
const CREDENTIALS = join(homedir(), '.claude', '.credentials.json');

// Claude Code renews its sign-in when it is used: one tiny question, outside the box.
async function renew(): Promise<void> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 60_000);
  try {
    const q = query({ prompt: 'Say OK', options: { cwd: tmpdir(), model: 'haiku', tools: [], mcpServers: {}, strictMcpConfig: true, settingSources: [], maxTurns: 1, persistSession: false, abortController: abort } });
    for await (const m of q) if (m.type === 'result') break;
  } finally {
    clearTimeout(timer);
  }
}

// The access token for a run of `minutes`. Only this short-lived token goes into the box, never the refresh token.
export async function signIn(minutes: number, file = CREDENTIALS, refresh: () => Promise<void> = renew, now = Date.now): Promise<string> {
  const read = (): Sign | undefined => {
    try {
      const o = (JSON.parse(readFileSync(file, 'utf8')) as { claudeAiOauth?: Partial<Sign> }).claudeAiOauth;
      return o?.accessToken && o.expiresAt ? (o as Sign) : undefined;
    } catch {
      return undefined;
    }
  };
  let s = read();
  if (!s || s.expiresAt < now() + (minutes + 5) * 60_000) {
    await refresh().catch(() => {});
    s = read();
  }
  if (!s || s.expiresAt <= now()) throw new Error(SIGN_IN_ENDED);
  return s.accessToken;
}

async function modelEnv(job: Job): Promise<{ model: string; env: Record<string, string>; secrets: string[]; free: boolean }> {
  const local = localChoice(job.model);
  if (local && localModel) {
    const name = local.name;
    // Like localEnv in server/tab.ts, without the local-chat mark: a job never reads the private notes.
    const env = {
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${LOCAL_RELAY_PORT}`,
      ANTHROPIC_AUTH_TOKEN: localModel.key,
      ANTHROPIC_DEFAULT_OPUS_MODEL: name,
      ANTHROPIC_DEFAULT_SONNET_MODEL: name,
      ANTHROPIC_DEFAULT_HAIKU_MODEL: name,
      CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(localModel.contexts[name] ?? localModel.context),
    };
    return { model: name, env, secrets: [localModel.key], free: true };
  }
  if (!['haiku', 'sonnet', 'opus'].includes(job.model)) throw new Error(`The model ${job.model} is not set up any more.`);
  const key = process.env.ANTHROPIC_API_KEY;
  const token = key || (await signIn(job.maxMinutes));
  return { model: job.model, env: { [key ? 'ANTHROPIC_API_KEY' : 'CLAUDE_CODE_OAUTH_TOKEN']: token }, secrets: [token], free: false };
}

export const claudeRun: Runner = async ({ job, dir, prompt, append, signal, onSession }) => {
  const { model, env, secrets, free } = await modelEnv(job);
  if (signal.aborted) return { ok: false, text: '', secrets };
  const abort = new AbortController();
  const stop = () => abort.abort();
  signal.addEventListener('abort', stop);
  const chats = join(homedir(), '.claude', 'projects', dir.replace(/[^a-zA-Z0-9]/g, '-'));
  let out: RunOut | undefined;
  let worked = false;
  const net = await openNet(free ? LOCAL_RELAY_PORT : undefined);
  try {
    const q = query({
      prompt,
      options: {
        cwd: dir,
        model,
        systemPrompt: { type: 'preset', preset: 'claude_code', append },
        permissionMode: 'bypassPermissions',
        allowDangerouslySkipPermissions: true,
        tools: free ? TOOLS : [...TOOLS, ...WEB],
        mcpServers: free ? { web: webServer() } : {},
        strictMcpConfig: true,
        settingSources: ['user'],
        maxTurns: MAX_TURNS,
        ...(free ? {} : { maxBudgetUsd: job.maxUsd }), // a local model costs nothing; the SDK's guess must not stop it
        env: boxEnv(env),
        spawnClaudeCodeProcess: boxSpawn({ dir, chats, rules: join(homedir(), '.claude', 'CLAUDE.md'), folders: job.folders, doors: net.doors }),
        abortController: abort,
      },
    });
    for await (const m of q) {
      if (m.type === 'system' && m.subtype === 'init') onSession(m.session_id);
      else if (m.type === 'assistant') worked = true;
      else if (m.type === 'result') {
        const costUsd = free ? 0 : m.total_cost_usd;
        if (m.subtype === 'success') out = { ok: !m.is_error, text: m.result, costUsd, ...(m.is_error ? { error: m.result } : {}) };
        else {
          const why = m.subtype === 'error_max_budget_usd' ? `reached its money limit ($${job.maxUsd})` : m.subtype === 'error_max_turns' ? 'took too many steps' : (m.errors?.join('; ') || 'the run failed');
          out = { ok: false, text: '', costUsd, error: why };
        }
      }
    }
  } catch (e) {
    // The program can exit with an error right after it told the result: the result counts.
    if (!out && !signal.aborted) out = { ok: false, text: '', error: e instanceof Error ? e.message : String(e), unknownCost: worked && !free };
  } finally {
    signal.removeEventListener('abort', stop);
    net.close();
  }
  return { ...(out ?? { ok: false, text: '', error: 'the run ended without an answer', unknownCost: worked && !free }), secrets };
};
