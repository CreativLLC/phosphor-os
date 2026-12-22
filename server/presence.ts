import { WebSocket } from 'ws';

// Who has which chat in front of them (each page says so over /ws, web/src/alerts.ts). ALERTS (push.ts) skips the
// buzz for a chat someone is looking at; CANVAS live reload (canvas.ts) runs only while its chat is on a screen.

type Presence = { tab: string | null; looking: boolean; away: boolean; at: number };
type Socket = Pick<WebSocket, 'readyState' | 'once'>;
const pages = new Map<Socket, Presence>();

const LOOK_FRESH_MS = 30_000; // a page's "I'm looking" counts this long (the page repeats it every 20 s)
const SHOWN_MS = 5 * 60_000;

// away: the page is in front, but nobody has touched the PC for a while (a screen left on is not a person).
export function notePresence(ws: Socket, ev: { tab: unknown; looking: unknown; away?: unknown }): void {
  if (!pages.has(ws)) ws.once('close', () => pages.delete(ws));
  pages.set(ws, { tab: typeof ev.tab === 'string' ? ev.tab.slice(0, 64) : null, looking: ev.looking === true, away: ev.away === true, at: Date.now() });
}

// A phone that went to sleep without saying so stops counting after LOOK_FRESH_MS: its page stops repeating it.
const here = (ws: Socket, p: Presence) => p.looking && !p.away && Date.now() - p.at < LOOK_FRESH_MS && ws.readyState === WebSocket.OPEN;

// Someone has that tab in front of them right now: no buzz.
export function someoneLooking(tab: string): boolean {
  for (const [ws, p] of pages) if (p.tab === tab && here(ws, p)) return true;
  return false;
}

// Someone is at the app, in whatever chat.
export function someoneHere(): boolean {
  for (const [ws, p] of pages) if (here(ws, p)) return true;
  return false;
}

// A page has that tab on screen (looked at lately, or still in front even if the window lost the focus a short
// while ago, or nobody is at the PC).
export function tabShown(tab: string): boolean {
  const now = Date.now();
  for (const [ws, p] of pages) if (p.tab === tab && ws.readyState === WebSocket.OPEN && (p.looking || now - p.at < SHOWN_MS)) return true;
  return false;
}

// Chats that started to need you while you had them in front of you. If you leave without answering, the phone still
// gets to know: due() names each one once, when nobody is at the app any more and HOLD_MS has passed.
export const HOLD_MS = 60_000;
export class HeldAlerts {
  private since = new Map<string, number>();

  get size(): number {
    return this.since.size;
  }

  add(tab: string): void {
    this.since.set(tab, Date.now());
  }

  drop(tab: string): void {
    this.since.delete(tab);
  }

  due(): string[] {
    if (!this.since.size || someoneHere()) return [];
    const out = [...this.since].filter(([, at]) => Date.now() - at >= HOLD_MS).map(([tab]) => tab);
    for (const tab of out) this.since.delete(tab);
    return out;
  }
}
