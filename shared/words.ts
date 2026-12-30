// MY WORDS (SETTINGS > VOICE): names the speech engine should get right ("Claude", not "clawed"). They work twice: the
// engine leans towards them while it listens (hotwords, server/voice-worker.mjs), and what still comes out wrong is
// put right in the text (fixWords). Pure, no imports: tests/words.ts runs it headless.
//
// The list is plain text (data/voice-words.txt), one word or name a line, then a colon and what it is heard as:
//   Claude: clawed, claud
// Lines that start with # are notes.

export type Word = { write: string; heard: string[] };

export const WORDS_MAX_CHARS = 20_000;

// Until the owner saves a list of their own.
export const DEFAULT_WORDS = `Claude: clawed, claud, clawd, clod
Claude Code: cloud code, clawed code, claw code, clod code
CLAUDE.md: clawed.md, claud.md, claw.md, clod.md, cloud.md, claude dot md
Anthropic
Opus
Sonnet
Haiku
Fable
Phosphor
Phosphor-OS: phosphor os, phosphorus os
Qwen: quen, qwenn, quenn, qen
Gemini
Mistral
DeepSeek: deep seek
GitHub: git hub
Tailscale: tail scale
Omarchy: omarchi, omachi
Hyprland: hyperland, hyper land
`;

export function parseWords(text: string): Word[] {
  const out: Word[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const at = line.indexOf(':');
    const write = (at < 0 ? line : line.slice(0, at)).trim();
    const heard = at < 0 ? [] : line.slice(at + 1).split(',').map((h) => h.trim()).filter(Boolean);
    if (/[\p{L}\p{N}]/u.test(write)) out.push({ write, heard });
  }
  return out;
}

// For the engine: "Claude/Claude Code/Phosphor OS". It knows letters, not dots or dashes, and "/" parts the list.
export function hotwords(words: Word[]): string {
  const said = words.map((w) => w.write.replace(/[-_]+/g, ' ').trim()).filter((w) => /^[\p{L}\p{N}' ]{3,}$/u.test(w));
  return [...new Set(said)].join('/');
}

const key = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ');

// A function that puts the words right in a text: what they are heard as, and their own capitals ("claude code").
export function wordFixer(words: Word[]): (text: string) => string {
  const to = new Map<string, string>();
  for (const w of words) for (const h of [w.write, ...w.heard]) if (!to.has(key(h))) to.set(key(h), w.write);
  if (!to.size) return fixNumbers;
  // Longest first: "clawed code" before "clawed". Whole words only.
  const any = [...to.keys()].sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+'));
  const find = new RegExp(`(?<![\\p{L}\\p{N}])(?:${any.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  return (text) => fixNumbers(text.replace(find, (m) => to.get(key(m)) ?? m));
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const POINT = new RegExp(`\\b(${ONES.join('|')}) point ((?:${ONES.slice(0, 10).join('|')})(?: (?:${ONES.slice(0, 10).join('|')}))*)\\b`, 'gi');
const digit = (w: string): number => ONES.indexOf(w.toLowerCase());

// "three point eight" -> "3.8": the engine writes some version numbers out.
export const fixNumbers = (text: string): string => text.replace(POINT, (_, whole: string, part: string) => `${digit(whole)}.${part.split(' ').map(digit).join('')}`);
