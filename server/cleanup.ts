import { query } from '@anthropic-ai/claude-agent-sdk';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { CLEANUP_STYLES, CleanupError, messagesText, runCleanup, type Ask, type CleanupModel, type CleanupModels, type CleanupResponse, type CleanupStyle } from '../shared/cleanup.ts';
import { localModel } from './config.ts';
import { holdsGpu, type OwnHealth } from './localrelay.ts';

// CLEAN UP (POST /api/voice/cleanup): messy dictated text in, clean text out. The pure parts (instructions, the check
// on an answer, the order of the models) are in shared/cleanup.ts. Here: the two models and the route.
//
// 1. The local text model, when one is set up AND already in memory (GET /v1/models says loaded): a small request
//    with no thinking and a short timeout. Never a model that sleeps or is unloaded (waking one takes ~17 s and the
//    GPU holds one model at a time). A default model on its own server (Strata) counts when its /health says loaded;
//    it gets the Messages API's own no-thinking switch (Strata ignores the chat template's). It is called on the
//    server directly, not through the relay: the relay would unload other models to make room.
// 2. Claude Haiku through the Agent SDK, like server/router.ts.

const MAX_BODY = 64 * 1024; // 8000 characters is at most 32 KB of UTF-8, and JSON escapes add some
const MAX_PARALLEL = 4;
let running = 0;

type Local = NonNullable<typeof localModel>;
type Fetch = typeof fetch;

// Is this router model in GPU memory right now? A server that is not a router has no status per model: then yes.
async function inMemory(m: Local, name: string, f: Fetch): Promise<boolean> {
  try {
    const r = await f(new URL('/v1/models', m.url), { headers: { authorization: `Bearer ${m.key}` }, signal: AbortSignal.timeout(1500) });
    const list = ((await r.json()) as { data?: { id?: string; status?: { value?: string } }[] }).data ?? [];
    const status = list.find((x) => x.id === name)?.status?.value;
    return list.some((x) => x.id === name) && (!status || status === 'loaded');
  } catch {
    return false;
  }
}

// Is the model on this own server (Strata) in memory? Its /health says so (holdsGpu); an idle unload makes it false.
async function ownLoaded(url: string, f: Fetch): Promise<boolean> {
  try {
    const r = await f(new URL('/health', url), { signal: AbortSignal.timeout(1500) });
    return r.ok && holdsGpu((await r.json()) as OwnHealth);
  } catch {
    return false;
  }
}

// The default local model as a clean-up model, or null (see the top of the file). any: the first one in memory, for a chat
// whose words stay on this PC (it may run on another local model). m and f are for tests/cleanup.ts.
export async function readyLocal(m: Local | null | undefined = localModel, f: Fetch = fetch, any = false): Promise<CleanupModel | null> {
  for (const one of m?.models.slice(0, any ? undefined : 1) ?? []) {
    const own = m!.urls[one.name];
    if (own ? await ownLoaded(own, f) : await inMemory(m!, one.name, f)) return cleanupBy(m!, one, own, f);
  }
  return null;
}

function cleanupBy(m: Local, first: Local['models'][number], own: string | undefined, f: Fetch): CleanupModel {
  const ask: Ask = async (a) => {
    // autoload=false: a model unloaded since the check above (a picture job or a Strata model freeing the GPU) is not
    // loaded back for this; the router answers "model is not loaded" and Haiku takes over.
    const r = await f(new URL(own ? '/v1/messages' : '/v1/messages?autoload=false', own ?? m.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${m.key}`, 'anthropic-version': '2023-06-01' },
      // temperature 0: the same words give the same clean-up. enable_thinking is the chat template's own switch.
      body: JSON.stringify({ model: first.name, max_tokens: a.maxTokens, temperature: 0, system: a.system, messages: [{ role: 'user', content: a.user }], ...(own ? { thinking: { type: 'disabled' } } : { chat_template_kwargs: { enable_thinking: false } }) }),
      signal: AbortSignal.timeout(a.timeoutMs),
    });
    if (!r.ok) throw new Error(`the local model answered ${r.status}`);
    const text = messagesText(await r.json());
    if (text === null) throw new Error('the local model gave no usable text');
    return text;
  };
  return { by: first.label, ask, strict: true };
}

// Same options as the AUTO router's call (server/router.ts): no tools, no settings, a temp folder, nothing saved.
const askHaiku: Ask = async (a) => {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), a.timeoutMs);
  try {
    const q = query({
      prompt: a.user,
      options: {
        cwd: tmpdir(),
        model: 'haiku', // the alias follows the newest Haiku
        systemPrompt: a.system,
        tools: [],
        mcpServers: {},
        strictMcpConfig: true,
        settingSources: [],
        maxTurns: 1,
        thinking: { type: 'disabled' },
        effort: 'low',
        persistSession: false, // a clean-up must not show up in HISTORY
        abortController: abort,
      },
    });
    let out = '';
    for await (const m of q) {
      if (m.type === 'result') out = m.subtype === 'success' ? m.result : '';
    }
    if (!out) throw new Error(abort.signal.aborted ? 'Haiku took too long' : 'Haiku gave no answer');
    return out;
  } finally {
    clearTimeout(timer);
  }
};

// PHOSPHOR_CLEANUP_LOCAL=off: Haiku only (the local model's one slot stays free for local chats).
export const cleanupModels: CleanupModels = {
  local: async () => (process.env.PHOSPHOR_CLEANUP_LOCAL === 'off' ? null : readyLocal()),
  anyLocal: () => readyLocal(localModel, fetch, true),
  haiku: { by: 'Haiku', ask: askHaiku },
};

function reply(res: ServerResponse, status: number, data: CleanupResponse): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
}

// Read the body up to MAX_BODY bytes; null when it is bigger.
function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    let over = false;
    req.on('data', (c: Buffer) => {
      if (over) return;
      size += c.length;
      if (size > MAX_BODY) {
        over = true;
        parts.length = 0;
        resolve(null);
        req.resume();
        return;
      }
      parts.push(c);
    });
    req.on('end', () => over || resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}

// POST /api/voice/cleanup. Login is checked by the caller (index.ts). The body is JSON whatever its content type says:
// the cookie is SameSite=Lax, so another site cannot send it, and nothing is changed by the call.
export async function handleCleanup(req: IncomingMessage, res: ServerResponse, models: CleanupModels = cleanupModels, staysHere: (tab: string) => boolean = () => false): Promise<void> {
  if (req.method !== 'POST') {
    req.resume();
    return reply(res, 405, { error: 'POST only.' });
  }
  const body = await readBody(req);
  if (body === null) return reply(res, 413, { error: 'Too long for CLEAN UP.' });
  let ask: { text?: unknown; style?: unknown; tab?: unknown } = {};
  try {
    ask = JSON.parse(body);
  } catch {
    return reply(res, 400, { error: 'Send JSON: { "text": "..." }.' });
  }
  if (!ask || typeof ask !== 'object' || typeof ask.text !== 'string') return reply(res, 400, { error: 'Send JSON: { "text": "..." }.' });
  const style = ask.style ?? 'prompt';
  if (!CLEANUP_STYLES.includes(style as CleanupStyle)) return reply(res, 400, { error: 'style is "prompt" or "plain".' });
  if (running >= MAX_PARALLEL) return reply(res, 429, { error: 'Clean up is busy. Try again in a moment.' });
  running++;
  try {
    // The words are for a chat on a local model: they stay on this PC.
    const here = typeof ask.tab === 'string' && staysHere(ask.tab);
    const local = here ? (models.anyLocal ?? models.local) : models.local;
    const own: CleanupModels = here ? { local, haiku: { by: 'Haiku', ask: async () => Promise.reject(new Error('this chat stays on this PC')) } } : models;
    if (here && !(await local())) return reply(res, 503, { error: 'The local model is not loaded, and words for a local chat are not sent to Claude. Send a message first, then try again.' });
    reply(res, 200, await runCleanup(ask.text, style as CleanupStyle, own));
  } catch (e) {
    if (e instanceof CleanupError) reply(res, e.status, { error: e.message });
    else reply(res, 500, { error: 'Clean up failed.' });
  } finally {
    running--;
  }
}
