import { tellPhone } from './phoneapp.ts';

// Keep the screen on while something needs it (DICTATE: a phone that goes dark stops the mic). The browser drops the
// lock whenever the page is hidden, so it is taken again when the page comes back. No support, or refused (battery
// saver): the screen goes dark as usual, nothing breaks.
let want = false;
let lock: WakeLockSentinel | null = null;
let asking = false;
let listening = false;

export function keepAwake(on: boolean): void {
  tellPhone({ t: 'awake', on }); // the Android app keeps the screen on itself (its page has no wake lock)
  want = on;
  if (!listening && on) {
    listening = true;
    document.addEventListener('visibilitychange', () => void sync());
  }
  void sync();
}

async function sync(): Promise<void> {
  if (asking || !navigator.wakeLock) return;
  if (lock?.released) lock = null;
  if (want && !lock && document.visibilityState === 'visible') {
    asking = true;
    lock = await navigator.wakeLock.request('screen').catch(() => null);
    asking = false;
    if (!want || lock?.released) void sync(); // it ended, or the page was hidden, while the browser was answering
  } else if (!want && lock) {
    const l = lock;
    lock = null;
    await l.release().catch(() => {});
  }
}
