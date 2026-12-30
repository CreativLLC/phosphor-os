import { DEFAULT_WORDS } from '../../shared/words.ts';
import './voicesettings.css';
import { shellApi, type DictateInfo } from './shellapi.ts';
import { store } from './store.ts';
import { button, confirmBox, el, elc, elsay, foldLabel, toast } from './ui.ts';

// SETTINGS > VOICE:
// - CLEAN UP for DICTATE in any app (Ctrl+Space; the desktop app on Linux only): the words are tidied before they go
//   into the other app. The setting is the Omarchy pack's file, read and written through the desktop app
//   (shell/dictate.mjs), and read again each time SETTINGS opens.
// - MY WORDS (every device; kept on the PC): names the speech engine should get right, and what it hears instead. Rules:
//   shared/words.ts. API: /api/voice/words (server/voice.ts).
// - PHONE KEYBOARD (every device, so the phone can copy its key): this PC's speech engine for a phone keyboard such as
//   Dictate Keyboard: the base URL, the API key (COPY, NEW TOKEN), the model, the steps. API: server/voiceapi.ts.

type Keyboard = { token: string; base: string | null; model: string };

const DEMO_INFO: DictateInfo = { where: 'pack', cleanup: false };
const DEMO_KEYBOARD: Keyboard = { token: 'phos_demo0000000000000000000000000000000000k3y', base: 'https://your-pc.your-tailnet.ts.net/v1/', model: 'parakeet-tdt-0.6b-v2' };

export function voiceSection(): HTMLElement {
  const box = el('div', 'set-voice');
  const anywhere = el('div');
  box.append(elc('div', 'set-label', 'VOICE'), anywhere, myWords(), phoneKeyboard());
  let info: DictateInfo | null = null;

  const seg = (choices: [string, boolean][], pick: (i: number) => void) => {
    const s = el('div', 'seg');
    choices.forEach(([label, on], i) => {
      const b = button(label, () => pick(i));
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      s.append(b);
    });
    return s;
  };
  const set = async (cleanup: boolean) => {
    if (store.demo && info) info = { ...info, cleanup };
    else info = (await shellApi?.setDictate?.({ cleanup }).catch(() => null)) ?? info;
    draw();
  };
  const draw = () => {
    if (!info) return anywhere.replaceChildren(); // a browser or the phone: the setting belongs to the desktop app
    if (info.where === 'none') return anywhere.replaceChildren(elsay('div', 'voice-note', 'DICTATE in any app needs the desktop pack on this PC: bash scripts/setup-linux.sh'));
    anywhere.replaceChildren(
      elc('div', 'set-sub', 'CLEAN UP IN ANY APP'),
      seg([['ON', info.cleanup], ['OFF', !info.cleanup]], (i) => void set(i === 0)),
      elsay('div', 'voice-note', 'DICTATE in any app: press Ctrl+Space, talk, press again. The words go in where the cursor is, in the window that has the keyboard. CLEAN UP tidies them first.'),
    );
  };
  const load = async () => {
    if (store.demo) info ??= { ...DEMO_INFO };
    else info = (await shellApi?.dictate?.().catch(() => null)) ?? null;
    draw();
  };
  // SETTINGS opened: read the settings again.
  new IntersectionObserver((seen) => seen.some((e) => e.isIntersecting) && void load()).observe(box);
  draw();
  return box;
}

// A button that folds its part open and shut; `load` runs each time it opens.
function fold(name: string, title: string, load: () => void): { wrap: HTMLElement; body: HTMLElement } {
  const wrap = el('div', 'voice-phone');
  const body = el('div', 'voice-phone-body');
  body.hidden = true;
  const head = button('', () => {
    body.hidden = !body.hidden;
    foldLabel(head, name, !body.hidden);
    if (!body.hidden) load();
  }, 'voice-phone-btn');
  foldLabel(head, name, false);
  head.title = title;
  wrap.append(head, body);
  return { wrap, body };
}

function myWords(): HTMLElement {
  const { wrap, body } = fold('MY WORDS', 'Names and words DICTATE should get right', () => void load());
  const box = el('textarea', 'voice-words');
  box.spellcheck = false;
  box.rows = 12;
  box.setAttribute('aria-label', 'My words');
  const ask = async (text?: string): Promise<boolean> => {
    if (store.demo) return ((box.value = text || DEFAULT_WORDS), true);
    const r = await fetch('/api/voice/words', text === undefined ? {} : { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) }).catch(() => null);
    const data = (await r?.json().catch(() => null)) as { text?: string; error?: string } | null;
    if (typeof data?.text === 'string') box.value = data.text;
    else toast(r?.status === 404 ? 'The server update for MY WORDS has not loaded yet. Restart the server first.' : (data?.error ?? 'Could not reach the PC.'), 5000);
    return typeof data?.text === 'string';
  };
  const load = async () => {
    save.disabled = true; // never save an empty box over the list
    if (await ask()) save.disabled = false;
  };
  const save = button('SAVE', async () => {
    if (await ask(box.value)) toast('Saved. Your next dictation uses it.', 2500);
  });
  const row = el('div', 'voice-row');
  row.append(save);
  body.append(el('div', 'voice-note', 'One word or name a line. After a colon: what it comes out as when it goes wrong. Example: Claude: clawed, claud'), box, row);
  return wrap;
}

function phoneKeyboard(): HTMLElement {
  const { wrap, body } = fold('PHONE KEYBOARD', "Use this PC's speech engine from a phone keyboard (Dictate Keyboard on Android)", () => void load());

  const copy = (value: string, what: string) =>
    button('COPY', () =>
      void navigator.clipboard.writeText(value).then(
        () => toast(`${what} copied.`, 2000),
        () => toast('Could not copy here: select it and copy by hand.'),
      ),
    );
  const row = (...items: HTMLElement[]) => {
    const r = el('div', 'voice-row');
    r.append(...items);
    return r;
  };

  async function load(fresh = false): Promise<void> {
    let kb: Keyboard | null = store.demo ? DEMO_KEYBOARD : null;
    if (!store.demo) {
      const r = await fetch(fresh ? '/api/voice/keyboard/new' : '/api/voice/keyboard', fresh ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' } : {}).catch(() => null);
      kb = r?.ok ? ((await r.json()) as Keyboard) : null;
      if (!kb) {
        body.replaceChildren(el('div', 'voice-note', r?.status === 404 ? 'The server update for this has not loaded yet. Try again in a minute.' : 'Could not get the key from the PC.'));
        return;
      }
    }
    draw(kb!);
  }

  function draw(kb: Keyboard): void {
    // On the phone the page's own address is the one to use; on the PC, the tailnet address Tailscale gives.
    const here = location.protocol === 'https:' && location.hostname.endsWith('.ts.net') ? `${location.origin}/v1/` : null;
    const base = here ?? kb.base;
    const key = el('code', 'voice-val');
    let shown = false;
    const showKey = () => (key.textContent = shown ? kb.token : `${kb.token.slice(0, 5)}••••••••${kb.token.slice(-4)}`);
    showKey();
    const reveal = button('SHOW', () => {
      shown = !shown;
      reveal.textContent = shown ? 'HIDE' : 'SHOW';
      showKey();
    });
    const renew = button('NEW TOKEN', async () => {
      const ok = await confirmBox('NEW TOKEN', 'The phone stops working until you put the new key into its keyboard. Make a new key?', 'NEW TOKEN');
      if (!ok) return;
      if (store.demo) return toast('Demo: no new key.', 2000);
      await load(true);
      toast('New key made. Put it into the phone keyboard.', 4000);
    });
    const steps = el('ol', 'voice-steps');
    for (const s of [
      'Phone: Tailscale on, logged in like this PC.',
      'Install Dictate Keyboard (Google Play, or github.com/DevEmperor/DictateKeyboard).',
      'In Dictate: Settings > AI providers > Add your own server.',
      'Base URL and API key: the two above (the URL ends in /v1/).',
      `Transcription model: ${kb.model} (from the list, or any name).`,
      'Use it for transcription. Rewording: another provider or off. Real-time streaming: off.',
    ])
      steps.append(el('li', '', s));
    body.replaceChildren(
      elc('div', 'set-sub', 'BASE URL'),
      base ? row(el('code', 'voice-val', base), copy(base, 'Base URL')) : el('div', 'voice-note', 'Tailscale is not up on this PC. Its address is https://<this PC>.<your tailnet>.ts.net/v1/ once tailscale serve runs (docs/LINUX.md).'),
      elc('div', 'set-sub', 'API KEY'),
      row(key),
      row(reveal, copy(kb.token, 'API key'), renew),
      elc('div', 'set-sub', 'MODEL'),
      row(el('code', 'voice-val', kb.model)),
      steps,
      el('div', 'voice-note', 'Works while this PC is on. The speech engine is English. Only phones on your tailnet reach it.'),
    );
  }
  return wrap;
}
