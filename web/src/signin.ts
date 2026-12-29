import type { SigninMaker, SigninResponse } from '../../shared/protocol.ts';
import { button, el, elc, elsay } from './ui.ts';

// The window that connects an account: opened by picking a model whose maker is not connected yet, by sending a message to
// one, and once on a PC where nothing is connected. The sign-in is the maker's own page in the browser; the server
// (server/signin.ts) starts the maker's own tool for it. No password, code or token passes through here.

const MAKERS: Record<SigninMaker, { name: string; needs: string; where: string }> = {
  claude: { name: 'Claude', needs: 'Your own Claude account, with a paid plan (Pro or Max).', where: 'Anthropic' },
  gpt: { name: 'GPT', needs: 'Your own ChatGPT account, with a paid plan.', where: 'OpenAI' },
  gemini: { name: 'Gemini', needs: 'Your own Google account. Google AI Pro or Ultra gives more use.', where: 'Google' },
};
const ALL = Object.keys(MAKERS) as SigninMaker[];
const here = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname); // the page is open on the PC the app runs on
const post = (what: 'start' | 'stop', maker: SigninMaker) => fetch(`/api/signin/${what}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ maker }) });

let showing: Promise<boolean> | undefined; // one window at a time

// Resolves true once `maker` is connected (without one: when any of them is), false when the user closes it.
export function signinBox(maker?: SigninMaker): Promise<boolean> {
  return (showing ??= open(maker).finally(() => (showing = undefined)));
}

function open(maker?: SigninMaker): Promise<boolean> {
  return new Promise((resolve) => {
    const d = el('dialog', 'signin-box');
    const body = el('div', 'site-form');
    const list = el('div', 'signin-list');
    const err = el('p', 'site-err');
    err.hidden = true;
    const close = button(maker ? 'CANCEL' : 'LATER', () => done(false));
    const foot = el('div', 'buttons');
    foot.append(close);
    body.append(...(maker ? [] : [elsay('p', 'signin-text', 'Pick the one you have. You can add the others later: pick one of their models.')]), list, err, foot);
    d.append(elc('h2', '', maker ? `CONNECT ${MAKERS[maker].name.toUpperCase()}` : 'CONNECT AN ACCOUNT'), body);

    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    let drawn = '';
    let got: SigninResponse | undefined;
    const started = new Set<SigninMaker>(); // by this window: closing it stops them
    const shown = new Set<SigninMaker>(maker ? [maker] : []); // whose install steps are shown: with all three at once the window gets long
    const done = (ok: boolean) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      for (const m of started) if (got?.makers[m].run?.phase === 'open') void post('stop', m).catch(() => {});
      d.close();
      d.remove();
      resolve(ok);
    };
    const fail = (text: string) => {
      err.textContent = text;
      err.hidden = !text;
    };
    const act = async (m: SigninMaker) => {
      fail('');
      started.add(m);
      try {
        const r = await post('start', m);
        if (!r.ok) fail(((await r.json()) as { error?: string }).error ?? 'It did not start.');
      } catch {
        fail('The server does not answer.');
      }
      void look();
    };

    const row = (m: SigninMaker, s: SigninResponse['makers'][SigninMaker]) => {
      const { name, needs, where } = MAKERS[m];
      const r = el('section', 'signin-row');
      r.dataset.maker = m;
      if (!maker) r.append(el('h3', '', name));
      const text = (t: string) => r.append(elsay('p', 'signin-text', t));
      const acts = el('div', 'signin-acts');
      if (s.state === 'ready') text('Connected.');
      else if (s.run?.phase === 'open') {
        text(`${where}'s login page opens in the browser${here ? '' : ' of the PC that Phosphor-OS runs on'}. Log in there. This window sees it by itself.`);
        if (here && s.run.url) {
          const a = el('a', 'signin-link', 'No page? Open it here.');
          a.href = s.run.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          acts.append(a);
        }
      } else if (s.state === 'install' && !shown.has(m)) {
        text(needs);
        acts.append(button('SET UP', () => {
          shown.add(m);
          draw();
        }));
      } else if (s.state === 'install') {
        text(`${needs} It also needs ${where}'s own free program. Copy this line, open a terminal${here ? '' : ' on the PC that Phosphor-OS runs on'}, paste it and press Enter:`);
        const cmd = el('code', 'signin-cmd', s.install?.command ?? '');
        r.append(cmd);
        const page = el('a', 'signin-link', `${where}'s page about it`);
        page.href = s.install?.page ?? '';
        page.target = '_blank';
        page.rel = 'noopener noreferrer';
        const copy = button('COPY', async () => {
          try {
            await navigator.clipboard.writeText(cmd.textContent ?? '');
            copy.textContent = 'COPIED';
          } catch {
            getSelection()?.selectAllChildren(cmd); // no clipboard here (a page without https): marked, to copy by hand
          }
        }, 'primary');
        acts.append(page, copy);
      } else {
        text(needs);
        if (s.run?.error) r.append(el('p', 'site-err', s.run.error));
        acts.append(button(s.run ? 'TRY AGAIN' : 'LOG IN', () => void act(m), 'primary'));
      }
      r.classList.toggle('short', !maker && !shown.has(m)); // the button beside the text
      if (maker) foot.replaceChildren(...acts.children, close); // one maker: all buttons in one row
      else if (acts.childElementCount) r.append(acts);
      return r;
    };

    const draw = () => {
      if (got) list.replaceChildren(...(maker ? [maker] : ALL).map((m) => row(m, got!.makers[m])));
    };
    const look = async () => {
      clearTimeout(timer);
      try {
        const r = await fetch('/api/signin');
        if (!r.ok) throw new Error();
        got = (await r.json()) as SigninResponse;
        if (over) return;
        const all = got.makers;
        const mine = maker ? [maker] : ALL;
        if (mine.some((m) => all[m].state === 'ready' && (maker || started.has(m)))) return done(true);
        // Drawn again only when something changed: a marked text or a pressed button stays.
        const now = JSON.stringify(mine.map((m) => all[m]));
        if (now !== drawn) draw();
        drawn = now;
      } catch {
        if (!over) fail('The server does not answer.');
      }
      if (!over) timer = setTimeout(() => void look(), 2000);
    };
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      done(false);
    });
    document.body.append(d);
    d.showModal();
    void look();
  });
}
