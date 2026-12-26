// RULES TO CHECK (server/review.ts, web/src/review.ts): what the user had to correct lately, as rules to say yes or no
// to. The list is made by the second brain (tools/review/review.py there); nothing is a rule before a yes.

export type Said = { at: string; chat: string; title: string; quote: string };
export type RuleCard = {
  id: number;
  rule: string;
  title: string;
  why: string;
  old: string; // the rule that exists already and had to be said again, or ''
  state: 'open' | 'yes' | 'no';
  made: string; // YYYY-MM-DD
  said: Said[]; // newest first
  answered: string; // when, or ''
  where: string; // the file a yes was written to
};
export type ReviewResponse = { on: boolean; last: string; cards: RuleCard[] };
export type ReviewAnswer = { id: number; say: 'yes' | 'no' | 'undo'; text?: string };

const str = (v: unknown, max = 1000) => (typeof v === 'string' ? v.slice(0, max) : '');

// What the tool printed -> clean data; a shape this app does not know means "off".
export function parseReview(text: string): ReviewResponse {
  let d: Record<string, unknown> = {};
  try {
    d = JSON.parse(text) as Record<string, unknown>;
  } catch {
    /* an older brain without the review */
  }
  const cards = (Array.isArray(d?.cards) ? (d.cards as Record<string, unknown>[]) : [])
    .filter((c) => Number.isInteger(c?.id) && typeof c.rule === 'string' && ['open', 'yes', 'no'].includes(String(c.state)))
    .map((c) => ({
      id: c.id as number,
      rule: str(c.rule),
      title: str(c.title, 100),
      why: str(c.why, 300),
      old: str(c.old, 100),
      state: c.state as RuleCard['state'],
      made: str(c.made, 10),
      said: (Array.isArray(c.said) ? (c.said as Record<string, unknown>[]) : []).slice(0, 8).map((s) => ({ at: str(s?.at, 40), chat: str(s?.chat, 80), title: str(s?.title, 100), quote: str(s?.quote, 400) })),
      answered: str(c.answered, 40),
      where: str(c.where, 500),
    }));
  return { on: d?.on === true, last: str(d?.last, 40), cards };
}

export const openCards = (r: ReviewResponse | undefined): RuleCard[] => (r?.on ? r.cards.filter((c) => c.state === 'open') : []);
