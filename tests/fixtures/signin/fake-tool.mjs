#!/usr/bin/env node
// A stand-in for `claude`, `codex` and `agy` around signing in (tests/signin.ts): it goes by the name it is started as,
// and prints what the real ones printed (2026-12-28). `login` waits for a file ~/finish-<name> (signs in) or ~/fail-<name>.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';

const name = basename(process.argv[1]).replace(/\..*$/, '');
const args = process.argv.slice(2).join(' ');
const at = (f) => join(homedir(), f);
const key = name === 'codex' ? at('.codex/auth.json') : at(`.signed-${name}`);
const end = (code, text) => {
  if (text) console.log(text);
  process.exit(code);
};
process.on('SIGTERM', () => {
  appendFileSync(at('tool.log'), `${name} stopped\n`);
  process.exit(143);
});

appendFileSync(at('tool.log'), `${name} ${args}\n`);

if (args === 'auth status --json') end(existsSync(key) ? 0 : 1, JSON.stringify({ loggedIn: existsSync(key), authMethod: 'none' }, null, 2));
if (args === 'login --status') end(existsSync(key) ? 0 : 1);
if (args === 'models') end(existsSync(key) ? 0 : 1, existsSync(key) ? 'gemini-5-neon-high\tGemini 5 Neon (High)\ngemini-5-neon-low\tGemini 5 Neon (Low)' : 'Error: Please sign in to view available models.');
if (args === 'app-server') {
  createInterface({ input: process.stdin }).on('line', (l) => {
    const m = JSON.parse(l);
    if (m.id === undefined) return;
    const data = [{ model: 'gpt-7-astra', displayName: 'GPT-7-Astra', hidden: false, supportedReasoningEfforts: [{ reasoningEffort: 'high' }] }];
    console.log(JSON.stringify({ id: m.id, result: m.method === 'model/list' ? { data } : {} }));
  });
} else if (args === 'login' || args === 'auth login') {
  if (existsSync(at(`noscreen-${name}`))) console.log('Open this URL in a browser to sign in:\n\n  https://login.example/secret-code\n\nPaste the authorization code (or full callback URL) and press Enter:');
  else console.log(`Opening your browser to sign in...\nIf the browser did not open, visit:\n\n\x1b[4mhttps://login.example/${name}?state=secret-code\x1b[0m\n\nPaste code here if prompted > `);
  setInterval(() => {
    if (existsSync(at(`fail-${name}`))) end(1, 'Error: access denied, see https://login.example/why?state=secret-code');
    if (!existsSync(at(`finish-${name}`))) return;
    mkdirSync(join(key, '..'), { recursive: true });
    writeFileSync(key, '{}');
    end(0, 'Signed in.');
  }, 30);
} else end(2, `unknown: ${args}`);
