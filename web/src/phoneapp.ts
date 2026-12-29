// The Android app (phone/): the same page as in a browser, plus what only an app can do. The app hands this page one end
// of a message port after each load (MainActivity.connect); only the top page gets it, never a frame inside it.
// Page -> app: { t: 'color', c } (bars of the phone), { t: 'awake', on }, { t: 'alerts-on' }, { t: 'alerts-off' },
// { t: 'voices' }, { t: 'say', id, text, voice, pitch, rate }, { t: 'hush' } (VOICE OUT), { t: 'sounds' } (Android's own page for them), { t: 'seen', tab } (that chat is in front of someone). App -> page: { t: 'state', ... }, { t: 'open', tab, screen },
// { t: 'voices', list }, { t: 'said', id }.

export const inPhoneApp = /\bPhosphorPhone\/\d/.test(navigator.userAgent);

// device: this phone's id at the server (server/push.ts), '' = not signed up. allowed: Android lets the app show alerts.
export type PhoneState = { device: string; allowed: boolean; problem: string; version: string };

let port: MessagePort | undefined;
const waiting: string[] = [];
const onState = new Set<(s: PhoneState) => void>();
const onOpen = new Set<(tab: string, screen: string) => void>();

export function tellPhone(m: { t: string; [k: string]: unknown }): void {
  if (!inPhoneApp) return;
  if (port) port.postMessage(JSON.stringify(m));
  else waiting.push(JSON.stringify(m));
}

export function watchPhone(state: (s: PhoneState) => void, open: (tab: string, screen: string) => void): void {
  onState.add(state);
  onOpen.add(open);
}

function heard(raw: unknown): void {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(String(raw)) as Record<string, unknown>;
  } catch {
    return;
  }
  const s = (k: string) => (typeof m[k] === 'string' ? (m[k] as string) : '');
  if (m.t === 'state') for (const f of onState) f({ device: s('device'), allowed: !!s('allowed'), problem: s('problem'), version: s('version') });
  if (m.t === 'open') for (const f of onOpen) f(s('tab'), s('screen'));
  if (m.t === 'voices') speech.got(s('list'));
  if (m.t === 'said') speech.said(s('id'));
}

// The part of the browser's speechSynthesis that the ship voice uses (shipvoice.ts), spoken by the phone's own engine.
type Utterance = { text: string; voice: { name: string } | null; pitch: number; rate: number; onend: (() => void) | null; onerror: (() => void) | null };
class PhoneSpeech extends EventTarget {
  private voices: SpeechSynthesisVoice[] = [];
  private queue = new Map<string, Utterance>();
  private count = 0;
  readonly pending = false;
  get speaking(): boolean {
    return this.queue.size > 0;
  }
  getVoices(): SpeechSynthesisVoice[] {
    return this.voices;
  }
  speak(u: Utterance): void {
    const id = `${Date.now()}-${this.count++}`;
    this.queue.set(id, u);
    tellPhone({ t: 'say', id, text: u.text, voice: u.voice?.name ?? '', pitch: u.pitch, rate: u.rate });
  }
  cancel(): void {
    this.queue.clear();
    tellPhone({ t: 'hush' });
  }
  got(list: string): void {
    try {
      this.voices = (JSON.parse(list) as { name: string; lang: string }[]).map((v) => ({ ...v, voiceURI: v.name, localService: true, default: false }));
    } catch {
      return;
    }
    this.dispatchEvent(new Event('voiceschanged'));
  }
  said(id: string): void {
    const u = this.queue.get(id);
    this.queue.delete(id);
    u?.onend?.();
  }
}
const speech = new PhoneSpeech();

if (inPhoneApp) {
  if (!('speechSynthesis' in window)) {
    Object.assign(window, {
      speechSynthesis: speech,
      SpeechSynthesisUtterance: class {
        voice = null;
        lang = '';
        pitch = 1;
        rate = 1;
        onend = null;
        onerror = null;
        constructor(readonly text: string) {}
      },
    });
    tellPhone({ t: 'voices' });
  }
  addEventListener('message', (e) => {
    // From the app itself there is no source window; a page in a frame always has one.
    if (e.data !== 'phosphor-phone' || e.source || !e.ports[0]) return;
    port = e.ports[0];
    port.onmessage = (m) => heard(m.data);
    for (const w of waiting.splice(0)) port.postMessage(w);
  });
  // The phone's own bars take the look's screen color (settings.ts and themes.ts keep this tag right).
  const tag = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (tag) {
    const paint = () => tellPhone({ t: 'color', c: tag.content });
    paint();
    new MutationObserver(paint).observe(tag, { attributes: true, attributeFilter: ['content'] });
  }
}
