import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { filterEscalatingDefaultMode, resolveSettings } from '@anthropic-ai/claude-agent-sdk';
import { MODES, type Mode } from '../shared/protocol.ts';
import { DATA_DIR } from './config.ts';

// SETTINGS > NEW CHATS START IN: the mode of a chat that has none of its own (a new chat, a project chat without a
// DEFAULTS mode, an old chat opened again). For all devices, in data/new-chats.json. Not set: Claude Code's own
// settings decide, as in the terminal. Chats that exist keep theirs; a fork and a lead's thread take their source's.
const FILE = join(DATA_DIR, 'new-chats.json');

const known = (m: unknown): Mode | undefined => MODES.find((x) => x === m);

export const newChats: { mode?: Mode } = {}; // tests set it themselves
try {
  newChats.mode = known((JSON.parse(readFileSync(FILE, 'utf8')) as { mode?: unknown }).mode);
} catch {
  /* never set */
}

export const startMode = (): Mode | undefined => newChats.mode;

export function setStartMode(m: unknown): string {
  const next = known(m);
  if (!next) return 'No such mode.';
  writeFileSync(`${FILE}.tmp`, JSON.stringify({ mode: next }));
  renameSync(`${FILE}.tmp`, FILE);
  newChats.mode = next;
  return '';
}

// A PRIVATE chat with INTERNET on asks before each search: the words come from a model that reads private notes, and
// they leave this PC. So it does not start in a mode that never asks; the owner can still pick one for that chat.
export const startModePrivate = (web: boolean): Mode | undefined => (web && newChats.mode ? 'default' : newChats.mode);

// The mode Claude Code's own settings give a chat in this folder.
export const claudeMode = (resolved: Awaited<ReturnType<typeof resolveSettings>>): Mode => known(filterEscalatingDefaultMode(resolved).permissions?.defaultMode) ?? 'default';

// What a new chat starts in, for the page.
export async function shownStartMode(cwd: string): Promise<Mode> {
  return newChats.mode ?? (await resolveSettings({ cwd }).then(claudeMode, () => 'default' as const));
}
