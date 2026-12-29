import { getSettings, onSettings } from './settings.ts';
import { store } from './store.ts';
import { currentTheme, type Theme } from './themes.ts';

// Soft terminal blips, made with WebAudio (no sound files).
// - key blip when you send a message or press a card button
// - two-tone alert when a tab starts waiting for you (permission or question)
// - short chime when Claude finishes in a tab
// Phosphor themes get square-wave blips; LCARS short sine chirps that slide in pitch; 16-BIT menu ticks and little
// tunes with an echo; CYBER low synth swells; PARCHMENT a quill and a lute; DUNGEON iron, a horn and a bell; NAUTILUS
// bubbles and a sonar; MODERN glass (themes.ts 'sounds').
// Also puts "(!) " in front of the page title while any tab is waiting.
// Browsers only allow sound after the user has tapped or pressed a key, so nothing plays before that.

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let clean: GainNode | null = null; // chirps skip the low-pass: sine waves are soft already
let gestured = false;

function audio(): AudioContext | null {
  if (!gestured || !getSettings().sound) return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      return null;
    }
    // Everything goes through a gentle low-pass so square waves sound like an old speaker, not a buzzer.
    const soften = ctx.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = 2400;
    out = ctx.createGain();
    out.gain.value = 0.6;
    out.connect(soften);
    soften.connect(ctx.destination);
    clean = ctx.createGain();
    clean.gain.value = 0.6;
    clean.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  return ctx;
}

// glide: pitch at the end of the note (a chirp); omitted = steady.
function tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number, glide?: number): void {
  const a = audio();
  const dest = glide === undefined ? out : clean;
  if (!a || !dest) return;
  const t = a.currentTime + 0.01 + at;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (glide !== undefined) osc.frequency.exponentialRampToValueAtTime(glide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(dest);
  osc.start(t);
  osc.stop(t + dur + 0.03);
}

// A swell of detuned saw waves through a filter that opens and closes, like an old film synth.
function swell(freqs: number[], at: number, dur: number, vol: number, open: number): void {
  const a = audio();
  if (!a || !clean) return;
  const t = a.currentTime + 0.01 + at;
  const lp = a.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 2;
  lp.frequency.setValueAtTime(220, t);
  lp.frequency.exponentialRampToValueAtTime(open, t + dur * 0.35);
  lp.frequency.exponentialRampToValueAtTime(180, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.25);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  lp.connect(g);
  g.connect(clean);
  for (const f of freqs) {
    for (const cents of [-7, 6]) {
      const osc = a.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      osc.detune.value = cents;
      osc.connect(lp);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }
  }
}

// Notes one after the other, then the same again, softer: the echo of a 16-bit sound chip.
function tune(notes: [freq: number, at: number, dur: number][], vol: number): void {
  for (const [f, at, dur] of notes) {
    tone(f, at, dur, 'square', vol);
    tone(f / 2, at, dur, 'triangle', vol * 1.6);
    tone(f, at + 0.17, dur, 'square', vol * 0.3);
  }
}

// A plucked string: the note, with two overtones that die sooner.
function pluck(freq: number, at: number, dur: number, vol: number): void {
  tone(freq, at, dur, 'triangle', vol);
  tone(freq * 2, at, dur * 0.5, 'sine', vol * 0.4);
  tone(freq * 3, at, dur * 0.25, 'sine', vol * 0.22);
}

// Struck metal: overtones that are not in tune with each other. Short = a latch, long = a bell.
function strike(freq: number, at: number, dur: number, vol: number): void {
  for (const [ratio, part, length] of [[0.5, 0.5, 1], [1, 1, 0.8], [1.19, 0.6, 0.6], [2, 0.5, 0.45], [2.74, 0.35, 0.3], [3.76, 0.25, 0.2]] as const) {
    tone(freq * ratio, at, dur * length, 'sine', vol * part);
  }
}

// A breath of noise in one band: a pen on paper.
function scratch(at: number, dur: number, band: number, vol: number): void {
  const a = audio();
  if (!a || !clean) return;
  const t = a.currentTime + 0.01 + at;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = band;
  bp.Q.value = 1.4;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(bp);
  bp.connect(g);
  g.connect(clean);
  src.start(t);
}

// A bubble: a short round note that jumps up. The small ones are higher.
function bubble(freq: number, at: number, vol: number): void {
  tone(freq, at, 0.075, 'sine', vol, freq * 2.1);
}

// A sonar ping, and the same from the wall of a deep valley, twice, softer.
function ping(freq: number, vol: number): void {
  for (const [at, part, length] of [[0, 1, 0.9], [0.42, 0.28, 0.7], [0.84, 0.09, 0.6]] as const) {
    tone(freq, at, length, 'sine', vol * part, freq * 0.985);
    tone(freq * 2.01, at, length * 0.3, 'sine', vol * part * 0.18, freq * 2);
  }
}

type SoundSet = { key(): void; alert(): void; done(): void };

// A glass touched with a fingernail: the note and one high partial that is gone first.
function glass(freq: number, at: number, dur: number, vol: number): void {
  tone(freq, at, dur, 'sine', vol, freq);
  tone(freq * 2.756, at, dur * 0.3, 'sine', vol * 0.2, freq * 2.756);
}

const SETS: Record<Theme['sounds'], SoundSet> = {
  blip: {
    key(): void {
      tone(1200, 0, 0.035, 'square', 0.03);
      tone(1800, 0.028, 0.03, 'square', 0.018);
    },
    alert(): void {
      tone(880, 0, 0.13, 'square', 0.045);
      tone(587, 0.16, 0.2, 'square', 0.045);
    },
    done(): void {
      tone(660, 0, 0.08, 'triangle', 0.09);
      tone(880, 0.08, 0.08, 'triangle', 0.09);
      tone(1320, 0.16, 0.16, 'triangle', 0.07);
    },
  },
  // Panel chirps: quick sine slides, a touch of triangle for body.
  chirp: {
    key(): void {
      tone(1480, 0, 0.045, 'sine', 0.07, 2350);
    },
    alert(): void {
      tone(1050, 0, 0.09, 'triangle', 0.07, 1400);
      tone(1400, 0.11, 0.09, 'triangle', 0.07, 1050);
      tone(1050, 0.22, 0.14, 'triangle', 0.06, 1400);
    },
    done(): void {
      tone(990, 0, 0.05, 'sine', 0.08, 1180);
      tone(1320, 0.065, 0.05, 'sine', 0.08, 1570);
      tone(1760, 0.13, 0.11, 'sine', 0.07, 2090);
    },
  },
  console: {
    key(): void {
      tone(1319, 0, 0.03, 'square', 0.03);
      tone(1976, 0.03, 0.06, 'square', 0.03);
    },
    alert(): void {
      tune([[988, 0, 0.07], [1319, 0.07, 0.07], [988, 0.14, 0.07], [1319, 0.21, 0.16]], 0.03);
    },
    done(): void {
      tune([[784, 0, 0.09], [988, 0.09, 0.09], [1175, 0.18, 0.09], [1047, 0.27, 0.09], [1568, 0.36, 0.3]], 0.026);
    },
  },
  synth: {
    key(): void {
      tone(190, 0, 0.09, 'sine', 0.12, 80);
      tone(2600, 0, 0.02, 'sine', 0.02, 1900);
    },
    alert(): void {
      swell([233], 0, 0.34, 0.075, 2400);
      swell([174.6], 0.3, 0.55, 0.075, 1900);
    },
    done(): void {
      swell([146.8, 220, 329.6, 440], 0, 1.3, 0.035, 2600);
    },
  },
  lute: {
    key(): void {
      scratch(0, 0.05, 3600, 0.09);
      scratch(0.06, 0.07, 2900, 0.07);
    },
    alert(): void {
      pluck(587.3, 0, 0.5, 0.09);
      pluck(440, 0.18, 0.7, 0.09);
    },
    done(): void {
      pluck(293.7, 0, 0.9, 0.075);
      pluck(440, 0.09, 0.8, 0.07);
      pluck(587.3, 0.18, 0.8, 0.07);
      pluck(740, 0.27, 1, 0.06);
    },
  },
  hall: {
    key(): void {
      strike(930, 0, 0.09, 0.03);
      tone(150, 0, 0.07, 'sine', 0.1, 85);
    },
    alert(): void {
      swell([146.8], 0, 0.4, 0.075, 1500);
      swell([220], 0.32, 0.75, 0.075, 1700);
    },
    done(): void {
      strike(220, 0, 2, 0.055);
    },
  },
  sonar: {
    key(): void {
      bubble(420, 0, 0.09);
      bubble(760, 0.055, 0.05);
    },
    alert(): void {
      ping(1245, 0.085);
    },
    done(): void {
      [330, 392, 523, 659, 988].forEach((f, i) => bubble(f, i * 0.075 + (i % 2) * 0.02, 0.085 - i * 0.008));
      tone(659, 0.42, 0.7, 'sine', 0.05, 657);
    },
  },
  glass: {
    key(): void {
      glass(1568, 0, 0.14, 0.035);
    },
    alert(): void {
      glass(988, 0, 0.6, 0.07);
      glass(1319, 0.17, 0.8, 0.07);
    },
    done(): void {
      glass(784, 0, 0.7, 0.05);
      glass(1175, 0.1, 0.7, 0.05);
      glass(1568, 0.2, 1, 0.045);
    },
  },
};

const set = (): SoundSet => SETS[currentTheme().sounds];

export const sounds = {
  key: (): void => set().key(),
  alert: (): void => set().alert(),
  done: (): void => set().done(),
};

let lastAlert = 0;

export function initSound(): void {
  // Unlock audio on the first tap or key press (and wake it up again if the browser paused it).
  const wake = () => {
    gestured = true;
    if (getSettings().sound) audio();
  };
  window.addEventListener('pointerdown', wake, { capture: true, passive: true });
  window.addEventListener('keydown', wake, { capture: true, passive: true });

  // Turning sound on plays a blip so you know it works.
  onSettings((s, changed) => {
    if (changed === 'sound' && s.sound) sounds.done();
  });

  // Send blip. Capture phase, so the message box still has the text when we look.
  const input = () => document.getElementById('input') as HTMLTextAreaElement | null;
  document.addEventListener(
    'keydown',
    (e) => {
      const t = e.target as HTMLElement | null;
      if (t?.id !== 'input' || e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      if (!matchMedia('(pointer: fine)').matches) return;
      if (store.active && input()?.value.trim()) sounds.key();
    },
    true,
  );
  document.addEventListener(
    'click',
    (e) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('#send')) {
        if (store.active && input()?.value.trim()) sounds.key();
      } else if (t?.closest?.('.item .buttons button, .seg button')) {
        sounds.key();
      }
    },
    true,
  );

  // Alert and done chime from tab meta changes.
  const prev = new Map<string, { busy: boolean; attention: boolean }>();
  let primed = false;
  store.on((c) => {
    if (c.kind !== 'tabs') return;
    let alert = false;
    let done = false;
    for (const t of store.tabs.values()) {
      const p = prev.get(t.meta.id);
      if (primed) {
        if (t.meta.attention && !p?.attention) alert = true;
        if (p?.busy && !t.meta.busy) done = true;
      }
      prev.set(t.meta.id, { busy: t.meta.busy, attention: t.meta.attention });
    }
    for (const id of [...prev.keys()]) if (!store.tabs.has(id)) prev.delete(id);
    primed = true;

    if (alert && Date.now() - lastAlert > 1500) {
      lastAlert = Date.now();
      sounds.alert();
    } else if (done) {
      sounds.done();
    }
    updateTitle();
  });
  updateTitle();
}

function updateTitle(): void {
  const waiting = [...store.tabs.values()].some((t) => t.meta.attention);
  const base = document.title.replace(/^\(!\) /, '');
  const next = waiting ? `(!) ${base}` : base;
  if (document.title !== next) document.title = next;
}
