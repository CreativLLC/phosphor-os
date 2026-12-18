// The gist of a model's thinking: one short sentence for the collapsed thinking line, so the owner can follow what
// it is working on without reading the whole stream. No model call: the newest complete sentence that says what the
// model is doing or about to do ("Let me check the relay.", "The user wants a smaller file."), else the newest one.

const INTENT = /^(let me|let's|i need to|i should|i'll|i will|i'm going to|i can|i must|now|next|first|then|finally|so the|so i|okay,? so|the user|the issue|the problem|the fix|the plan|plan:|this means|that means)\b/i;
const MAX = 140;

function sentences(text: string): string[] {
  const clean = text
    .replace(/```[\s\S]*?(```|$)/g, ' ') // code blocks say little in one line
    .replace(/[`*_#>|]/g, '')
    .replace(/\s+/g, ' ');
  // Complete sentences only: the one being written now would flicker word by word. A sentence ends at . ! or ?
  // followed by a space, so "chat.ts" or "1.5" stay inside theirs.
  const parts = clean.trim().split(/(?<=[.!?])\s+/);
  if (parts.length && !/[.!?]$/.test(parts.at(-1)!)) parts.pop();
  return parts.map((s) => s.trim()).filter((s) => s.length >= 12 && /[a-z]/i.test(s));
}

const short = (s: string) => (s.length > MAX ? `${s.slice(0, MAX - 1).trimEnd()}…` : s);

export function thinkGist(text: string): string {
  const all = sentences(text.slice(-4000)); // the newest part is enough
  for (let i = all.length - 1; i >= Math.max(0, all.length - 6); i--) if (INTENT.test(all[i])) return short(all[i]);
  return short(all.at(-1) ?? '');
}

// "0:42", "12:05", "1:02:09".
export function clock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
