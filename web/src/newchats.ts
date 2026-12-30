import { MODES, type Mode } from '../../shared/protocol.ts';
import { MODE_LABELS } from './chat.ts';
import { store } from './store.ts';
import { button, el, toast } from './ui.ts';

// SETTINGS > NEW CHATS START IN: the mode of a chat that has none of its own (server/newchats.ts). Kept on the PC the
// app runs on, so it counts for every device.

const TIPS: Record<Mode, string> = {
  default: 'Asks you before commands and file changes',
  plan: 'Writes a plan and changes nothing',
  acceptEdits: 'File changes go through; commands ask',
  auto: 'A check decides what needs your OK',
  bypassPermissions: 'Does not ask. Your command guards and the safety check on deletes stay on',
};

let demoMode: Mode = 'default';

export async function startMode(): Promise<Mode> {
  if (store.demo) return demoMode;
  try {
    return ((await (await fetch('/api/newchats')).json()) as { mode?: Mode }).mode ?? 'default';
  } catch {
    return 'default';
  }
}

async function save(mode: Mode): Promise<Mode | undefined> {
  if (store.demo) return (demoMode = mode);
  const r = (await fetch('/api/newchats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }) })
    .then((x) => x.json())
    .catch(() => ({ error: 'the app did not answer' }))) as { mode?: Mode; error?: string };
  if (r.mode) return r.mode;
  toast(`Not saved: ${r.error ?? 'the app did not answer'}`);
}

// refresh: asks the server again (another device may have changed it), when the SETTINGS box opens.
export function newChatsSection(): { box: HTMLElement; refresh: () => Promise<void> } {
  const box = el('div', 'set-row');
  const seg = el('div', 'seg seg-many');
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', 'NEW CHATS START IN');
  const show = (mode: Mode) => {
    for (const b of seg.querySelectorAll('button')) {
      const on = b.dataset.v === mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
  };
  seg.append(
    ...MODES.map((m) => {
      const b = button(MODE_LABELS[m] ?? m, async () => {
        const now = await save(m);
        if (now) show(now);
      });
      b.title = TIPS[m];
      b.dataset.v = m;
      return b;
    }),
  );
  box.append(el('div', 'set-label', 'NEW CHATS START IN'), seg, el('div', 'clean-help', 'For all your devices. Open chats keep their mode.'));
  return { box, refresh: async () => show(await startMode()) };
}
