import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { ModelChoice, SigninMaker, SigninResponse, SigninRun, SigninState } from '../shared/protocol.ts';
import { findTool } from './config.ts';
import { GeminiChat, hideModels } from './geminitab.ts';
import { GptChat } from './gpttab.ts';

// Pick a model, then sign in: the model picker shows every maker's models, also of one that is not connected yet, and
// picking one of those opens a window (web/src/signin.ts) that gets the user connected. The sign-in itself is the
// maker's own: this starts the maker's own, unchanged tool (`claude auth login`, `codex login`, `agy login`), which opens
// the maker's page in the browser of this PC and keeps the sign-in where it always does. The app never sees a password,
// a code or a token, and never asks for one. Claude Code comes with the app (the Agent SDK holds it); the other two
// are installed by the user with the maker's own command, which the window shows.

export const MAKERS: SigninMaker[] = ['claude', 'gpt', 'gemini'];
export const isMaker = (v: unknown): v is SigninMaker => MAKERS.includes(v as SigninMaker);

const LOGIN_MS = 10 * 60_000; // nobody finished the page: the tool is stopped
const WIN = process.platform === 'win32';
const INSTALL: Record<Exclude<SigninMaker, 'claude'>, { page: string; command: string }> = {
  gpt: {
    page: 'https://learn.chatgpt.com/docs/codex/cli',
    command: WIN ? 'powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"' : 'curl -fsSL https://chatgpt.com/codex/install.sh | sh',
  },
  gemini: {
    page: 'https://antigravity.google/docs/cli',
    command: WIN ? 'powershell -ExecutionPolicy ByPass -c "irm https://antigravity.google/cli/install.ps1 | iex"' : 'curl -fsSL https://antigravity.google/cli/install.sh | bash',
  },
};

// The Claude Code that the Agent SDK brings along, the same one the chats run on; else an installed one.
function claudeCode(): string {
  const { resolve } = createRequire(import.meta.url);
  const exe = WIN ? 'claude.exe' : 'claude';
  for (const kind of ['', '-musl']) {
    try {
      const file = resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}${kind}/${exe}`);
      if (existsSync(file)) return file;
    } catch {
      /* not this one */
    }
  }
  return findTool('claude');
}

type Tool = { bin: () => string; login: string[]; byHand: string; state: () => Promise<SigninState> };
const run = (bin: string, args: string[]) =>
  new Promise<{ code: number; out: string }>((done) => {
    execFile(bin, args, { timeout: 20_000, env: process.env }, (e, out) => done({ code: e ? (typeof e.code === 'number' ? e.code : -1) : 0, out: String(out) }));
  });

export const tools: Record<SigninMaker, Tool> = {
  claude: {
    bin: claudeCode,
    login: ['auth', 'login'],
    byHand: 'claude auth login',
    // An API key or another provider counts as signed in too. No clear answer: do not stand in the way, the chat says
    // what is wrong.
    state: async () => (/"loggedIn":\s*false/.test((await run(tools.claude.bin(), ['auth', 'status', '--json'])).out) ? 'login' : 'ready'),
  },
  gpt: {
    bin: () => (existsSync(GptChat.bin) ? GptChat.bin : (GptChat.bin = findTool('codex', process.env.PHOSPHOR_CODEX))), // installed since the start
    login: ['login'],
    byHand: 'codex login',
    state: async () => (!existsSync(tools.gpt.bin()) ? 'install' : existsSync(join(GptChat.home, 'auth.json')) ? 'ready' : 'login'),
  },
  gemini: {
    bin: () => (existsSync(GeminiChat.bin) ? GeminiChat.bin : (GeminiChat.bin = findTool('agy', process.env.PHOSPHOR_AGY))),
    login: ['login'],
    byHand: 'agy login',
    state: async () => (!existsSync(tools.gemini.bin()) ? 'install' : (await run(tools.gemini.bin(), ['login', '--status'])).code === 1 ? 'login' : 'ready'),
  },
};

export async function makerStates(): Promise<Record<SigninMaker, SigninState>> {
  const [claude, gpt, gemini] = await Promise.all(MAKERS.map((m) => tools[m].state()));
  return { claude, gpt, gemini };
}

// What the picker shows for a maker that is not connected. Only names to pick: once connected, the maker's own list
// takes their place, and a name that is gone by then becomes that maker's first model.
const OFFERS: Record<Exclude<SigninMaker, 'claude'>, [string, string][]> = {
  gpt: [['gpt-6.3-astra', 'GPT-6.3 Astra'], ['gpt-6.2-sol', 'GPT-6.2 Sol'], ['gpt-6.1-terra', 'GPT-6.1 Terra'], ['gpt-6-luna', 'GPT-6 Luna']],
  gemini: [['gemini-4-neon', 'Gemini Neon'], ['gemini-4-carbon', 'Gemini Carbon'], ['gemini-helium', 'Gemini Helium'], ['gemini-4-hydrogen', 'Gemini Hydrogen']],
};
export function offers(states: Record<SigninMaker, SigninState>): ModelChoice[] {
  const of = (maker: 'gpt' | 'gemini', plan: string): ModelChoice[] =>
    states[maker] === 'ready' ? [] : OFFERS[maker].map(([id, label]) => ({ value: `${maker}:${id}`, label, description: `Needs your own ${plan}. Pick it to connect.`, efforts: [], signin: maker }));
  return [...hideModels(of('gemini', 'Google account')), ...(process.env.PHOSPHOR_GPT_MODELS === 'off' ? [] : of('gpt', 'ChatGPT plan'))];
}

// ------------------------------------------------------------ one sign-in at a time per maker

type Going = SigninRun & { child?: ChildProcess; timer?: ReturnType<typeof setTimeout> };
const going = new Map<SigninMaker, Going>();
let changed: () => void = () => {}; // somebody is connected now: the model list is asked again
export const onSignin = (fn: () => void): void => void (changed = fn);

export async function signinStatus(): Promise<SigninResponse> {
  const states = await makerStates();
  return {
    makers: Object.fromEntries(
      MAKERS.map((m) => {
        const g = going.get(m);
        return [m, { state: states[m], ...(g ? { run: { phase: g.phase, ...(g.url ? { url: g.url } : {}), ...(g.error ? { error: g.error } : {}) } } : {}), ...(m !== 'claude' ? { install: INSTALL[m] } : {}) }];
      }),
    ) as SigninResponse['makers'],
  };
}

// The tool's words without colors. Its links hold one-time codes: they are for the button only, never for an error text.
const plain = (s: string) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
const lastLine = (s: string) => plain(s).replace(/https?:\/\/\S+/g, '').split('\n').map((l) => l.trim()).filter(Boolean).at(-1)?.slice(0, 200) ?? '';

export async function startSignin(maker: SigninMaker): Promise<{ ok: true } | { error: string }> {
  if (going.get(maker)?.phase === 'open') return { ok: true }; // its page is open already
  const tool = tools[maker];
  const mine: Going = { phase: 'open' };
  going.set(maker, mine); // before the first wait: a second click starts no second one
  const state = await tool.state();
  if (state !== 'login') {
    going.delete(maker);
    return { error: state === 'ready' ? 'This account is connected already.' : 'Its program is not installed yet.' };
  }
  if (going.get(maker) !== mine) return { ok: true }; // stopped meanwhile
  const child = (mine.child = spawn(tool.bin(), tool.login, { cwd: homedir(), env: process.env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }));
  child.stdin!.on('error', () => {});
  let out = '';
  const end = async (why?: string) => {
    if (mine.phase !== 'open') return;
    clearTimeout(mine.timer);
    const ok = !why && (await tool.state()) === 'ready';
    if (mine.phase !== 'open' || going.get(maker) !== mine) return;
    mine.url = undefined;
    mine.phase = ok ? 'done' : 'failed';
    if (ok) changed();
    else mine.error = `${why || lastLine(out) || 'The sign-in did not finish.'} You can also open a terminal and run: ${tool.byHand}`;
  };
  const read = (d: Buffer) => {
    out = (out + String(d)).slice(-20_000);
    mine.url ??= /https:\/\/[^\s\x1b]+(?=\s)/.exec(plain(out))?.[0]; // whole: the line has ended
    // No screen on this PC (agy): it would wait for a code to be typed, and the app takes no codes.
    if (/paste the authorization code/i.test(out)) {
      void end('The browser could not be opened on this PC.');
      child.kill();
    }
  };
  child.stdout!.on('data', read);
  child.stderr!.on('data', read);
  child.on('error', (e) => void end(e.message));
  child.on('close', (code) => void end(code === 0 ? undefined : lastLine(out) || `It ended with code ${code}.`));
  mine.timer = setTimeout(() => {
    void end('Nobody finished the page in 10 minutes.');
    child.kill();
  }, LOGIN_MS);
  return { ok: true };
}

export function stopSignin(maker: SigninMaker): void {
  const g = going.get(maker);
  going.delete(maker);
  clearTimeout(g?.timer);
  if (g?.child && g.child.exitCode === null) g.child.kill();
}
