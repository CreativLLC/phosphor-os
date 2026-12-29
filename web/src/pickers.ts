import { AUTO_MODEL, type Effort, type ModelChoice, type TabState } from '../../shared/protocol.ts';
import { send } from './net.ts';
import { store, watchActive } from './store.ts';
import { waitingAttachments } from './attach.ts';

// Model and thinking-level pickers in the message box row. One choice per tab; the server saves it.
// Words in their own case; theme.css puts them in capitals, a quiet look does not.
// AUTO (first model choice): a router picks model and thinking level for each message; both pickers read AUTO.

// Same list as EFFORTS in shared/protocol.ts (used when the model list has not loaded).
const LEVELS: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];
let models: ModelChoice[] = [];
let rerender: () => void = () => {};

// PRIVATE chats (server/privatechat.ts): a chat on a model on this PC, in a closed box, that may open the private notes.
// The server says whether this PC can run one; an older server says nothing, and then nothing here offers it.
let canPrivate = false;
export const privateChats = (): boolean => canPrivate;
const isLocal = (model: string) => /^local(:|$)/.test(model);
const MAKE_PRIVATE = '#private';

// A chat can become PRIVATE while no cloud model has read it: a new one, or one on a local model. The server checks again.
export const canBecomePrivate = (t: TabState): boolean => canPrivate && !t.info.private && !t.meta.project && !t.meta.busy && (!t.items.some((i) => i.kind === 'user') || (!t.info.auto && isLocal(t.info.model)));

export function makePrivate(tab: string): void {
  const files = waitingAttachments(tab);
  if (!files) return rerender(); // the picker goes back
  if (!confirm('Make this chat PRIVATE? Only a model on this PC reads it, and it may open your private notes. It has no internet and no project folders. This cannot be undone.')) return rerender();
  send({ t: 'make_private', tab, attachments: files });
  rerender();
}

// Demo mode has no server; it hands in a fake list.
export function setModels(list: ModelChoice[]): void {
  models = list;
  canPrivate = list.some((m) => isLocal(m.value));
  rerender();
}

const opt = (label: string, value: string, title = ''): HTMLOptionElement => {
  const o = new Option(label, value);
  if (title) o.title = title;
  return o;
};

// A local model by its label; any other as it is.
export const modelName = (value: string): string => (isLocal(value) && models.find((m) => m.value === value)?.label) || value;

const shortModel = (id: string) => id.replace(/^claude-/, '');

export function mountPickers(modelSel: HTMLSelectElement, effortSel: HTMLSelectElement): void {
  modelSel.title = 'Model for this tab';
  effortSel.title = 'Thinking level for this tab: how hard Claude thinks before it answers';

  const render = (tab: TabState | undefined) => {
    const auto = !!tab?.info.auto;
    const cur = tab?.info.model ?? '';
    const match = models.find((m) => m.value === cur) ?? models.find((m) => m.resolved === cur);
    const kept = !!tab?.info.private; // a PRIVATE chat: local models only
    const modelOpts = models.filter((m) => !kept || isLocal(m.value)).map((m) => opt(m.label, m.value, m.description));
    if (!match && cur) modelOpts.unshift(opt(shortModel(cur), cur));
    if (modelOpts.length === 0) modelOpts.push(opt('Model', ''));
    if (!kept) modelOpts.unshift(opt('Auto', AUTO_MODEL, 'Picks the model and thinking level for each message. Leans high; goes up when needed, down only on a new topic.'));
    if (tab && canBecomePrivate(tab)) modelOpts.push(opt('Make private…', MAKE_PRIVATE, 'Only a model on this PC reads this chat, and it may open your private notes'));
    modelSel.replaceChildren(...modelOpts);
    modelSel.value = auto ? AUTO_MODEL : (match?.value ?? cur);
    modelSel.disabled = !tab || models.length === 0;
    modelSel.title = auto ? `Model for this tab: AUTO. Now ${match?.label ?? shortModel(cur)}, thinking ${tab?.info.effort || 'default'}` : kept ? 'PRIVATE: only a model on this PC reads this chat' : 'Model for this tab';
    modelSel.classList.toggle('kept-local', kept);

    // A model with an empty efforts list has no thinking levels.
    const noThinking = match !== undefined && match.efforts.length === 0;
    const levels = match?.efforts.length ? match.efforts : LEVELS;
    const effort = tab?.info.effort ?? '';
    const effortOpts = auto
      ? [opt('Think: auto', AUTO_MODEL, 'The router picks the thinking level. Choose a level to leave AUTO and keep the current model.'), ...levels.map((l) => opt(`Think: ${l}`, l))]
      : noThinking
      ? [opt('Think: n/a', '')]
      : [...(effort ? [] : [opt('Think: default', '')]), ...levels.map((l) => opt(`Think: ${l}`, l))];
    effortSel.replaceChildren(...effortOpts);
    effortSel.value = auto ? AUTO_MODEL : noThinking ? '' : effort;
    effortSel.disabled = !tab || (noThinking && !auto);
  };
  rerender = () => render(store.current());

  modelSel.onchange = () => {
    if (store.active && modelSel.value === MAKE_PRIVATE) return makePrivate(store.active);
    if (store.active && modelSel.value) send({ t: 'model', tab: store.active, model: modelSel.value });
  };
  effortSel.onchange = () => {
    if (store.active && effortSel.value && effortSel.value !== AUTO_MODEL) send({ t: 'effort', tab: store.active, effort: effortSel.value as Effort });
  };

  watchActive(['info', 'meta'], render);

  const load = async () => {
    try {
      const r = await fetch('/api/models');
      if (!r.ok) return;
      const got = (await r.json()) as { models?: ModelChoice[]; canPrivate?: boolean };
      models = got.models ?? [];
      canPrivate = got.canPrivate === true;
      rerender();
    } catch {
      /* server without /api/models yet: show the current model only */
    }
  };
  store.on((c) => {
    if (c.kind === 'connection' && store.connected) void load();
  });
}
