// Who is looking at a chat, and alerts held back while you look (server/presence.ts). No files, no network.
// Run: npx tsx tests/presence.ts
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { HeldAlerts, HOLD_MS, notePresence, someoneHere, someoneLooking, tabShown } from '../server/presence.ts';

mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
const page = () => {
  let close = () => {};
  return { ws: { readyState: 1, once: (_: string, fn: () => void) => void (close = fn) } as never, close: () => close() };
};
const pc = page();
const phone = page();

// Looking at chat A on the PC: no buzz for A, a buzz for B.
notePresence(pc.ws, { tab: 'A', looking: true });
assert.ok(someoneLooking('A') && !someoneLooking('B') && someoneHere() && tabShown('A'));

// The PC is left on with A in front: the page says away. A buzzes now, the canvas still reloads.
notePresence(pc.ws, { tab: 'A', looking: true, away: true });
assert.ok(!someoneLooking('A') && !someoneHere() && tabShown('A'));

// A phone that sleeps without a word stops counting after 30 s.
notePresence(phone.ws, { tab: 'B', looking: true });
assert.ok(someoneLooking('B'));
mock.timers.tick(31_000);
assert.ok(!someoneLooking('B'));

// Asked while you looked: held while you are there, sent once after you leave, never if you answered.
const held = new HeldAlerts();
notePresence(pc.ws, { tab: 'A', looking: true });
held.add('A');
held.add('B');
mock.timers.tick(HOLD_MS);
notePresence(pc.ws, { tab: 'A', looking: true });
assert.deepEqual(held.due(), []); // still there
held.drop('B'); // answered
notePresence(pc.ws, { tab: 'A', looking: false });
assert.deepEqual(held.due(), ['A']);
assert.deepEqual(held.due(), []);
held.add('C');
assert.deepEqual(held.due(), []); // too soon: a glance away is not leaving
assert.equal(held.size, 1);

// A closed page counts for nothing.
notePresence(phone.ws, { tab: 'B', looking: true });
phone.close();
assert.ok(!someoneLooking('B') && !tabShown('B'));
console.log('presence: ok');
