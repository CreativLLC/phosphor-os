import { forkSession, getSessionMessages, listSessions, query, type Query } from '@anthropic-ai/claude-agent-sdk';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, sep } from 'node:path';
import { EFFORTS, IMAGE_MODEL, VIDEO_MODEL, LEAD_PREFIX, isImageModel, LOCAL_MODEL, type Effort, type FoldersResponse, type HistoryEntry, type HistoryResponse, type HistorySearchResponse, type DocSaved, INSTRUCTIONS_MAX, type ProjectDefaults, type ProjectDocKind, type ProjectFile, type ModelsResponse, type ProjectsResponse, type ServerEvent, type TabState, type Canvas } from '../shared/protocol.ts';
import { DATA_DIR, config, geminiImage, imageModel, localChoice, localModel, videoModel } from './config.ts';
import type { ThreadModel } from './delegate.ts';
import { chatText, geminiModels, savedGeminiChats } from './geminitab.ts';
import { gptList, gptText, savedGptChats } from './gpttab.ts';
import { makerStates, offers, onSignin } from './signin.ts';
import { setChatClaude } from './labrun.ts';
import { hermesModels, hermesText, savedHermesChats } from './hermestab.ts';
import { sameKey } from './canvas.ts';
import { listFiles } from './projectfiles.ts';
import { Forks } from './forks.ts';
import { startMode, startModePrivate } from './newchats.ts';
import { cleanDefaults, joinRef, ProjectBook } from './projects.ts';
import { copyPlace, halfMoved, isLink, loadTab, moveIn, newPlace, openDoor, placeOf, placeOfSession, privateRefused, privateTitle, saveTab, savedPrivateChats, tidyPrivate, workRefused, type Place } from './privatechat.ts';
import { projectDir, projectMemory, Tab, type TabInit } from './tab.ts';
import { APP_ENTRYPOINT, entrypointOf, matchAt, queryWords, snippet, textOf, transcriptPaths } from './transcripts.ts';

const MODELS_MS = 6 * 3_600_000; // the model list is asked again after this long
const SHOWN_MODELS = ['opus', 'sonnet', 'haiku', 'fable']; // fable: the alias follows the newest Fable (5.2 on 2026-11-10)

// The local model (or image model) a saved setting names is gone (not configured now): Claude would be handed the name
// "local" and fail.
const modelGone = (model?: string): boolean =>
  !!model && (((model === LOCAL_MODEL || model.startsWith(`${LOCAL_MODEL}:`)) && !localChoice(model)) || (model === IMAGE_MODEL && !imageModel) || (model === VIDEO_MODEL && !Tab.videos) || (isImageModel(model) && model !== IMAGE_MODEL && model !== VIDEO_MODEL && !Tab.gemini.has(model)));

// A chat that must stay on this PC, whose model is gone: another local model, never AUTO. None left: it opens and says why
// it cannot send.
const onLocal = (init: TabInit): TabInit => {
  const same = localChoice(init.model);
  return same ? { ...init, model: same.value, auto: false } : { ...init, model: localModel?.models[0]?.value ?? LOCAL_MODEL, effort: undefined, auto: false };
};

const TABS_FILE = join(DATA_DIR, 'tabs.json');

// All open chat tabs. Saved to data/tabs.json so tabs come back after a restart.
export class Tabs {
  private tabs = new Map<string, Tab>();
  private saveTimer?: ReturnType<typeof setTimeout>;
  // Ctrl+Shift+T: the chats closed lately, the last one on top, with where each sat in the tab bar.
  private closedStack: { sessionId: string; title: string; cwd: string; index: number }[] = [];
  private modelList?: Promise<ModelsResponse>;
  private modelsAt = 0; // when the list was asked
  private modelsLoaded?: ModelsResponse;
  readonly book = new ProjectBook(); // projects and their closed chats (server/projects.ts)
  private forks = new Forks(join(DATA_DIR, 'forks')); // FORK: each copy of a chat has its own files (server/forks.ts)

  constructor(private emit: (ev: ServerEvent) => void) {
    Tab.models = () => this.models();
    Tab.knownModels = () => this.modelsLoaded;
    onSignin(() => ((this.modelList = undefined), (this.modelsAt = 0))); // a new account: the next look asks for its models
    setChatClaude(async () => (await this.models()).models); // the Lab gets new Claude models from this menu
    Tab.projects = { thread: (lead, title, brief, run) => this.thread(lead, title, brief, run), members: (id) => this.members(id), instructions: (id) => this.book.instructions(id).text.slice(0, INSTRUCTIONS_MAX), files: (id) => this.projectFiles(id).map((f) => f.name) };
    Tab.forks = { store: this.forks, working: (tab) => this.forkAtWork(tab), changed: () => this.showForks() };
    // AUTO-CONTINUE: a chat stopped by the usage limit goes on once the limit resets (Tab.resumeIfDue).
    // A short interval, not one long timer: survives sleep, and the time can move.
    setInterval(() => {
      for (const t of this.tabs.values()) t.resumeIfDue();
    }, 30_000).unref();
  }

  async restore(): Promise<void> {
    let saved: TabInit[] = [];
    try {
      if (existsSync(TABS_FILE)) saved = JSON.parse(readFileSync(TABS_FILE, 'utf8'));
    } catch {
      saved = [];
    }
    try {
      tidyPrivate(Tab.marks.privates(), (sid) => Tab.marks.set(sid, 'private'));
    } catch (e) {
      console.warn('PRIVATE: could not look after the private chats:', e); // the app starts all the same
    }
    await openDoor().catch((e) => console.warn('PRIVATE: no way to the local model:', e));
    for (const was of saved) {
      const init = this.known(was);
      const stays = init.private || (Tab.marks.get(init.sessionId) && modelGone(init.model));
      const tab = this.make(stays ? onLocal(init) : modelGone(init.model) ? { ...init, model: undefined, effort: undefined, auto: true } : init);
      await tab.loadHistory().catch((e) => console.warn(`Could not load history for tab ${init.title}:`, e));
    }
    if (this.tabs.size === 0) this.make({ cwd: config.cwd, auto: true });
    this.showForks();
    await Promise.all([...this.tabs.values()].map((t) => t.prefillInfo()));
    for (const t of this.tabs.values()) void t.syncSessionTitle();
    this.save();
  }

  // A saved tab as it was. tabs.json has only the key of a PRIVATE one, the rest is in its own folder. One that was private
  // before there were folders gets its key from its session.
  private known(was: TabInit): TabInit {
    const key = was.private ?? (Tab.marks.get(was.sessionId) === 'private' ? placeOfSession(was.sessionId)?.key : undefined);
    if (!key) return was;
    try {
      const p = placeOf(key);
      return { ...was, cwd: '', title: was.private ? undefined : privateTitle(new Date(was.createdAt ?? Date.now())), ...loadTab<TabInit>(p), canvas: undefined, id: was.id, private: key };
    } catch (e) {
      console.warn('PRIVATE: a tab with no place:', e);
      return was;
    }
  }

  get(id: string): Tab | undefined {
    return this.tabs.get(id);
  }

  list(): TabState[] {
    return [...this.tabs.values()].map((t) => t.state);
  }

  // A Claude process that is already running in any tab, for account questions (usage meter).
  liveQuery(): Query | undefined {
    for (const t of this.tabs.values()) if (t.query && !t.onLocalModel) return t.query;
    return undefined;
  }

  create(cwd: string | undefined, req?: string): void {
    const tab = this.make({ cwd: cwd && this.allowedFolder(cwd) ? cwd : config.cwd, auto: true, mode: startMode() });
    this.save();
    this.emit({ t: 'tab', tab: tab.state, req });
    void tab.prefillInfo();
  }

  // + PRIVATE CHAT: in its closed box from the first message on (server/privatechat.ts). cwd: a work folder, none = its
  // own. web: INTERNET is on.
  createPrivate(o: { cwd?: string; model?: string; web?: boolean }, req?: string): void {
    const cwd = o.cwd ?? '';
    const no = privateRefused() || (cwd && (this.allowedFolder(cwd) ? workRefused(cwd) : `${cwd} is not in the list of folders.`));
    if (no) return this.emit({ t: 'toast', text: no });
    const tab = this.make(onLocal({ cwd, private: newPlace().key, model: o.model, web: o.web, mode: startModePrivate(o.web === true) }));
    this.save();
    this.emit({ t: 'tab', tab: tab.state, req });
    tab.sayPrivate();
    void tab.prefillInfo();
  }

  async makePrivate(tabId: string, waiting: string[], o: { web: boolean; model?: string }): Promise<void> {
    const tab = this.tabs.get(tabId);
    if (!tab) return;
    const why = await tab.makePrivate(waiting, o);
    this.save(); // at once: a restart must find it private
    if (why) return this.emit({ t: 'toast', text: why });
    this.emit({ t: 'tab', tab: tab.state });
  }

  // A new project: its lead chat in the workspace folder, and its shared memory file.
  createProject(name: string, req?: string): void {
    const id = randomUUID().slice(0, 8);
    mkdirSync(projectDir(id), { recursive: true });
    writeFileSync(projectMemory(id), `# ${name}\n\nShared memory of this Phosphor-OS project: the lead chat and every thread read it and keep it current.\n\n## Goal\n\n## Decisions\n\n## Threads\n\n## Open questions\n`);
    this.book.create(id, name);
    const tab = this.make({ cwd: config.cwd, title: name, auto: true, mode: startMode(), project: { id, name, main: true } });
    this.save();
    this.emit({ t: 'tab', tab: tab.state, req });
    void tab.prefillInfo();
  }

  // A thread for a project's lead: the lead's folder and model settings, or the worker the lead chose (`run`,
  // server/delegate.ts); it starts on the brief at once.
  // No worker chosen: the project's DEFAULTS if it has any, else the lead's settings. The mode is never the app's
  // (NEW CHATS START IN): a lead that asks first must not get a thread that does not.
  private thread(lead: Tab, title: string, brief: string, run?: ThreadModel): Tab {
    const p = lead.project!;
    const d = this.book.read(p.id)?.defaults;
    const start = run ? { mode: d?.mode ?? lead.mode, model: run.model, effort: run.effort, auto: run.auto } : d ? { ...this.startWith(p.id), mode: d.mode ?? lead.mode } : { mode: lead.mode, model: lead.model, effort: lead.effort, auto: lead.autoModel };
    const tab = this.make({ cwd: lead.state.info.cwd, title: title.trim().slice(0, 60) || 'Thread', ...start, project: { id: p.id, name: p.name, main: false, parent: lead.id } });
    this.save();
    this.emit({ t: 'tab', tab: tab.state });
    void tab.prefillInfo();
    tab.send(`${LEAD_PREFIX}${brief}`);
    return tab;
  }

  // + CHAT: one more chat in a project, made by the user. It joins like a thread (the lead's folder, the shared
  // memory, list_threads and send_to_thread see it), so the lead can keep it in the plan.
  createInProject(id: string, title: string | undefined, req?: string): void {
    const members = this.members(id);
    const name = members[0]?.project?.name ?? this.book.read(id)?.name;
    if (!name) return;
    const lead = members.find((t) => t.project?.main);
    const tab = this.make({ cwd: lead?.state.info.cwd ?? config.cwd, title: title?.trim().slice(0, 60) || `Chat ${members.length + 1}`, ...this.startWith(id), project: joinRef(id, name, lead, { main: false, own: true }) });
    this.save();
    this.emit({ t: 'tab', tab: tab.state, req });
    void tab.prefillInfo();
  }

  // PROJECTS: bring a project back. Its closed chats reopen (the lead first; `req` goes with the lead, else the chat
  // closed last); with none kept (a project from before PROJECTS), a new lead starts on the same memory file.
  async openProject(id: string, req?: string): Promise<void> {
    const f = this.book.read(id);
    if (!f) return;
    const open = this.members(id);
    if (!f.closed.length) {
      if (open.length) return this.emit({ t: 'tab', tab: (open.find((t) => t.project?.main) ?? open[0]).state, req });
      const tab = this.make({ cwd: config.cwd, title: f.name, ...this.startWith(id), project: { id, name: f.name, main: true } });
      this.save();
      this.emit({ t: 'tab', tab: tab.state, req });
      void tab.prefillInfo();
      return;
    }
    const focus = f.closed.find((c) => c.main) ?? f.closed.reduce((a, b) => (b.closedAt > a.closedAt ? b : a));
    for (const c of ProjectBook.reopenOrder(f.closed)) await this.open(c.sessionId, config.cwd, c.title, c === focus ? req : undefined);
  }

  // OPEN LEAD (tab menu, PROJECTS): the project's lead chat. Open: shown. Closed: back (the HISTORY resume path). None
  // kept (closed before PROJECTS kept them): a new lead on the same memory file.
  async openLead(id: string, req?: string): Promise<void> {
    const open = this.members(id).find((t) => t.project?.main);
    if (open) return this.emit({ t: 'tab', tab: open.state, req });
    const f = this.book.read(id);
    const name = f?.name ?? this.members(id)[0]?.project?.name;
    if (!name) return;
    const lead = f?.closed.find((c) => c.main);
    if (lead) return this.open(lead.sessionId, config.cwd, lead.title, req);
    const tab = this.make({ cwd: config.cwd, title: name, ...this.startWith(id), project: { id, name, main: true } });
    this.save();
    this.emit({ t: 'tab', tab: tab.state, req });
    void tab.prefillInfo();
  }

  // DEFAULTS of a project as a new chat's settings; a model that is gone now falls back to AUTO.
  private startWith(id: string): Pick<TabInit, 'model' | 'effort' | 'auto' | 'mode'> {
    const d = this.book.read(id)?.defaults ?? {};
    const model = d.model && !modelGone(d.model) ? d.model : undefined;
    return { ...(model ? { model, effort: d.effort, auto: false } : { auto: true }), mode: d.mode ?? startMode() };
  }

  setProjectDefaults(id: string, d: unknown): { ok: true; defaults: ProjectDefaults } | { error: string } {
    if (!this.book.setDefaults(id, cleanDefaults(d))) return { error: 'No such project.' };
    return { ok: true, defaults: this.book.read(id)?.defaults ?? {} };
  }

  projectList(): ProjectsResponse {
    const paths = transcriptPaths();
    const changed = (sid: string) => {
      const p = paths.get(sid);
      try {
        return p ? statSync(p).mtimeMs : undefined;
      } catch {
        return undefined;
      }
    };
    return { projects: this.book.list(this.list(), changed) };
  }

  private members(id: string): Tab[] {
    return [...this.tabs.values()].filter((t) => t.project?.id === id);
  }

  async open(sessionId: string, cwd: string, title: string, req?: string): Promise<void> {
    const gemini = sessionId.startsWith('gemini:') ? sessionId.slice('gemini:'.length) : undefined; // a Gemini chat
    const hermes = sessionId.startsWith('hermes:') ? sessionId.slice('hermes:'.length) : undefined; // a Hermes chat
    const gpt = sessionId.startsWith('gpt:') ? sessionId.slice('gpt:'.length) : undefined; // a GPT chat
    const existing = [...this.tabs.values()].find((t) => (gemini || hermes || gpt ? t.sideKey === sessionId : t.state.meta.sessionId === sessionId));
    if (existing) {
      this.emit({ t: 'tab', tab: existing.state, req });
      return;
    }
    // A PRIVATE chat, also one that was private before there were folders for them.
    let place = placeOfSession(sessionId);
    if (place ? halfMoved(place, sessionId) : Tab.marks.get(sessionId) === 'private') moveIn((place ??= newPlace()), sessionId); // also one that stopped half-way
    if (place) {
      Tab.marks.set(sessionId, 'private');
      const tab = this.make(onLocal({ title: privateTitle(), cwd: '', ...loadTab<TabInit>(place), id: undefined, private: place.key, sessionId }));
      await tab.loadHistory().catch((e) => this.emit({ t: 'toast', text: `Could not read that chat: ${e instanceof Error ? e.message : e}` }));
      this.save();
      this.emit({ t: 'tab', tab: tab.state, req });
      void tab.prefillInfo();
      return;
    }
    // Always the workspace folder (PHOSPHOR_CWD), so Claude keeps the workspace's CLAUDE.md and memory.
    // `cwd` is where the chat last ran a command, often a project subfolder; resuming by id works from here.
    void cwd;
    // A closed project chat goes back into its project (from PROJECTS or HISTORY).
    const back = this.book.take(sessionId);
    const project = back && joinRef(back.id, back.name, this.members(back.id).find((t) => t.project?.main), back.chat);
    // A closed project chat comes back with its own settings (kept at close); one closed before they were kept, or whose
    // model is gone now, with the project's DEFAULTS.
    const kept = back?.chat.settings;
    const own = kept && cleanDefaults(kept); // project.json can be edited by hand: known values only
    const settings = kept && own && (own.model || kept.auto) && !modelGone(own.model) ? { ...own, mode: own.mode, auto: kept.auto === true } : project ? this.startWith(project.id) : {};
    // A chat that ran on a local model comes back on it, not on AUTO: that would send the whole chat to Claude.
    const stay = !!Tab.marks.get(sessionId) && !(settings.model && localChoice(settings.model));
    const tab = this.make({ cwd: config.cwd, title: title.slice(0, 60) || 'Old chat', mode: startMode(), ...(gemini ? { gemini } : hermes ? { hermes } : gpt ? { gpt } : { sessionId, auto: true, ...settings, ...(stay ? { auto: false, model: localModel?.models[0]?.value ?? LOCAL_MODEL } : {}) }), ...(project ? { project } : {}) });
    try {
      await tab.loadHistory();
    } catch (e) {
      this.emit({ t: 'toast', text: `Could not read that chat: ${e instanceof Error ? e.message : e}` });
    }
    void tab.syncSessionTitle();
    this.save();
    this.showForks();
    this.emit({ t: 'tab', tab: tab.state, req });
    void tab.prefillInfo();
  }

  // FORK: a copy of a chat in a new tab beside it. msg: only what came before that user message; `back`: the files
  // Claude changed since then go back to that point for the copy. The first chat keeps its own version either way.
  async fork(tabId: string, msg: string | undefined, back: boolean, req?: string): Promise<void> {
    const from = this.tabs.get(tabId);
    if (!from) return;
    const say = (text: string) => this.emit({ t: 'toast', text });
    const sid = from.state.meta.sessionId;
    if (from.state.info.agent) return say('FORK works only in chats with Claude.');
    if (!sid) return say('Nothing to copy yet: send a message first.');
    if (from.state.meta.busy) return say('Claude is still working. Wait until it is done, or press STOP.');
    const why = from.holdFiles();
    if (why) return say(why);
    const cwd = from.state.info.cwd;
    let child: string;
    let changed: string[] = [];
    let images: TabInit['images'];
    // In front, so a narrow tab still shows it.
    const mark = /^FORK(?: \d+)?: /;
    const base = from.state.meta.title.replace(mark, '').slice(0, 48);
    const n = [...this.tabs.values()].filter((t) => mark.test(t.state.meta.title) && t.state.meta.title.replace(mark, '') === base).length;
    const title = `FORK${n ? ` ${n + 1}` : ''}: ${base}`;
    const place = from.privatePlace;
    let own: Place | undefined;
    try {
      let msgs = await getSessionMessages(sid, { dir: cwd });
      if (!msgs.length) msgs = await getSessionMessages(sid);
      const cut = msg ? msgs.findIndex((m) => m.uuid === msg) : msgs.length;
      if (cut < 0) return say('Cannot fork from that message: it is from before the chat was compacted, or it was never sent. Pick a newer one.');
      if (cut === 0) return say('That is the first message of the chat, so there is nothing to copy. Press + for a new chat.');
      if (msg) changed = await from.changedSince(msg);
      child = (await forkSession(sid, { ...(msg ? { upToMessageId: msgs[cut - 1].uuid } : {}), title })).sessionId;
      if (place) {
        // The copy of a PRIVATE chat gets a folder of its own, with a copy of the desk and the attachments. Its files do not go back.
        Tab.marks.set(child, 'private');
        own = copyPlace(place, child);
      }
      // The copy's messages have new ids; pictures made in the chat hang on them.
      const copied = await getSessionMessages(child);
      const ids = new Map(copied.length === cut ? copied.map((m, i) => [msgs[i].uuid as string, m.uuid as string]) : []);
      images = from.images.flatMap((e) => (e.after === null ? [e] : ids.has(e.after) ? [{ ...e, after: ids.get(e.after)! }] : []));
    } catch (e) {
      return say(`Could not copy the chat: ${e instanceof Error ? e.message : e}`);
    }
    if (own) {
      const tab = this.make(onLocal({ cwd: cwd === place!.desk ? '' : cwd, web: from.state.info.web, title, sessionId: child, private: own.key, model: from.model, effort: from.effort, mode: from.mode }));
      await tab.loadHistory().catch((e) => say(`Could not read the copy: ${e instanceof Error ? e.message : e}`));
      if (changed.length) tab.tellNext(`[Note from the Phosphor-OS app: this chat is a copy that starts at an earlier point. Files in the working folder and private notes may have changed after that point; read them again before you use them.]`);
      this.place(tab, from.id, req);
      return;
    }
    const rewind = !!msg && back && changed.length > 0;
    try {
      await this.forks.add(sid, child, rewind ? changed : [], rewind ? () => from.rewindTo(msg) : undefined);
    } catch (e) {
      say(`The chat was copied, but there was a problem with its files: ${e instanceof Error ? e.message : e}`);
    }
    const kept = Tab.marks.get(sid);
    if (kept) Tab.marks.set(child, kept);
    const p = from.project;
    const lead = p && this.members(p.id).find((t) => t.project?.main);
    const tab = this.make({ cwd, title, sessionId: child, model: from.model, effort: from.effort, mode: from.mode, auto: from.autoModel, images, ...(p ? { project: joinRef(p.id, p.name, lead, { main: false, own: true }) } : {}) });
    await tab.loadHistory().catch((e) => say(`Could not read the copy: ${e instanceof Error ? e.message : e}`));
    if (changed.length && !rewind) tab.tellNext(`[Note from the Phosphor-OS app: this chat is a copy that starts at an earlier point. These files were changed after that point and may differ from what you know; read them again before you use them:\n${changed.slice(0, 40).join('\n')}]`);
    this.place(tab, from.id, req);
  }

  // A copy goes right behind the chat it was made from.
  private place(tab: Tab, from: string, req?: string): void {
    const order = [...this.tabs.keys()].filter((k) => k !== tab.id);
    order.splice(order.indexOf(from) + 1, 0, tab.id);
    this.showForks();
    this.emit({ t: 'tab', tab: tab.state, req });
    this.reorder(order);
    void tab.prefillInfo();
  }

  // Another open chat of this one's family that works on their files now. Helpers still running count too, unless
  // this chat holds the files already.
  private forkAtWork(tab: Tab): Tab | undefined {
    const sid = tab.state.meta.sessionId;
    const family = this.forks.family(sid);
    const away = this.forks.differs(sid).length > 0;
    return [...this.tabs.values()].find(
      (t) => t !== tab && !t.privatePlace && this.forks.family(t.state.meta.sessionId) === family && (t.state.meta.busy || (away && t.state.agents.some((a) => a.status === 'running'))),
    );
  }

  // Tell the pages which chats are copies, and whose files are on disk.
  private showForks(): void {
    for (const t of this.tabs.values()) {
      const sid = t.state.meta.sessionId;
      const family = this.forks.family(sid);
      if (!family && !t.state.meta.fork) continue;
      try {
        t.setFork(family ? { family, other: this.forks.differs(sid).length } : undefined);
      } catch (e) {
        console.warn('FORK: could not compare the files:', e);
      }
    }
  }

  // The tab menu: a chat goes into a project (as the user's own chat, like + CHAT) or out of it (project null). Not
  // while it works, and not a lead that still has other chats open (they hang on it).
  moveToProject(tabId: string, project: string | null): void {
    const tab = this.tabs.get(tabId);
    if (!tab) return;
    const say = (text: string) => this.emit({ t: 'toast', text });
    if (tab.state.meta.busy || tab.state.meta.attention) return say('This chat is working or waiting for you. Try again when it is done.');
    if (tab.privatePlace) return say('A PRIVATE chat cannot be in a project: the other chats of the project could read it.');
    const was = tab.project;
    if (was?.main && this.members(was.id).length > 1) return say(`This is the lead of "${was.name}" and other chats hang on it. Move or close them first.`);
    if (project === null) return was ? tab.setProject(undefined) : undefined;
    if (project === was?.id) return;
    const name = this.members(project)[0]?.project?.name ?? this.book.read(project)?.name;
    if (!name) return say('That project is gone.');
    const lead = this.members(project).find((t) => t.project?.main);
    tab.setProject(joinRef(project, name, lead, { main: false, own: true }));
    this.save();
  }

  // INSTRUCTIONS or MEMORY saved from the editor. New INSTRUCTIONS: each open chat of the project restarts its Claude
  // process when idle (next message, same session), so the new text is in its system prompt; a working chat waits
  // until it is done. MEMORY needs nothing: the chats read PROJECT.md themselves.
  saveProjectDoc(id: string, kind: ProjectDocKind, text: string, base?: string): DocSaved {
    const r = this.book.setDoc(id, kind, text, base);
    if ('error' in r || kind !== 'instructions') return r;
    const chats = this.members(id);
    const waiting = chats.filter((t) => t.refreshPrompt()).length;
    return { ...r, chats: chats.length, waiting };
  }

  // FILES of a project (server/projectfiles.ts). Their names are in each project chat's system prompt, so a change
  // restarts the chats' Claude processes like new INSTRUCTIONS do (when idle, same session).
  projectFiles(id: string): ProjectFile[] {
    const dir = this.book.dir(id);
    return dir ? listFiles(dir) : [];
  }

  projectFilesChanged(id: string): void {
    for (const t of this.members(id)) t.refreshPrompt();
  }

  // RENAME in the project panel: project.json, and every open chat of the project (its project label and prompt). A
  // lead named like the project (it starts that way) takes the new name too.
  renameProject(id: string, raw: string): { ok: true; name: string } | { error: string } {
    const name = raw.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) return { error: 'Give it a name.' };
    const old = this.book.read(id)?.name;
    if (!old || !this.book.rename(id, name)) return { error: 'No such project.' };
    for (const t of this.members(id)) {
      if (t.project?.main && t.state.meta.title === old) t.rename(name);
      t.setProjectName(name);
    }
    this.save();
    return { ok: true, name };
  }

  // DELETE a project: its open chats close (refused while one works or waits for the user), then its folder goes
  // to data/projects-deleted/ (ProjectBook.remove). The chats themselves stay in HISTORY.
  deleteProject(id: string): { ok: true } | { error: string } {
    const members = [...this.tabs.values()].filter((t) => t.state.meta.project?.id === id);
    if (members.some((t) => t.state.meta.busy || t.state.meta.attention)) return { error: 'A chat of this project is working or waiting for you. Stop it first.' };
    for (const t of members) this.close(t.state.meta.id);
    return this.book.remove(id) || members.length ? { ok: true } : { error: 'No such project.' };
  }

  // Ctrl+Shift+T: the chat closed last comes back (through the HISTORY resume path) where it sat; again for the one
  // before. A chat open again by now is skipped. Only chats that had begun (a session id) are kept.
  async reopenClosed(req?: string): Promise<void> {
    let c = this.closedStack.pop();
    while (c && [...this.tabs.values()].some((t) => (t.sideKey ?? t.state.meta.sessionId) === c!.sessionId)) c = this.closedStack.pop();
    if (!c) return this.emit({ t: 'toast', text: 'No closed chat to bring back.' });
    const before = new Set(this.tabs.keys());
    await this.open(c.sessionId, c.cwd, c.title, req);
    const added = [...this.tabs.keys()].find((k) => !before.has(k));
    if (!added) return;
    const ids = [...this.tabs.keys()].filter((k) => k !== added);
    ids.splice(Math.min(Math.max(c.index, 0), ids.length), 0, added);
    this.reorder(ids);
  }

  // A drag in the tab bar: the tabs in this order (ids it does not name keep their order, after them).
  reorder(ids: string[]): void {
    const next = new Map<string, Tab>();
    for (const id of ids) {
      const t = this.tabs.get(String(id));
      if (t) next.set(t.id, t);
    }
    for (const [id, t] of this.tabs) if (!next.has(id)) next.set(id, t);
    this.tabs = next;
    this.save();
    this.emit({ t: 'tab_order', ids: [...next.keys()] });
  }

  close(id: string): void {
    const tab = this.tabs.get(id);
    if (!tab) return;
    const p = tab.project;
    const sessionId = tab.sideKey ?? tab.state.meta.sessionId;
    const settings = tab.sideKey ? undefined : { model: tab.model, effort: tab.effort, mode: tab.mode, auto: tab.autoModel };
    if (p && sessionId) this.book.noteClosed(p, { sessionId, title: tab.state.meta.title, main: p.main, ...(p.own ? { own: true } : {}), createdAt: tab.state.meta.createdAt, ...(settings ? { settings } : {}) });
    if (sessionId) this.closedStack = [...this.closedStack.filter((c) => c.sessionId !== sessionId), { sessionId, title: tab.state.meta.title, cwd: tab.state.info.cwd, index: [...this.tabs.keys()].indexOf(id) }].slice(-30);
    tab.close();
    this.tabs.delete(id);
    this.save();
    this.emit({ t: 'tab_closed', tab: id });
  }

  async history(all = false): Promise<HistoryResponse> {
    return { sessions: (await this.historyList(all)).map(({ path: _p, text: _t, ...s }) => s) };
  }

  // Chats whose own text has every word, newest first, each with a short piece of text around the first hit.
  async searchHistory(q: string, all = false): Promise<HistorySearchResponse> {
    const words = queryWords(q);
    const hits: HistorySearchResponse['hits'] = [];
    if (!words.length) return { hits };
    // One file at a time: a first search reads every chat, some are tens of MB.
    for (const s of await this.historyList(all)) {
      const text = s.path ? await textOf(s.path).catch(() => '') : (s.text ?? '');
      const at = matchAt(text, words);
      if (at >= 0) hits.push({ sessionId: s.sessionId, snippet: snippet(text, at) });
    }
    return { hits };
  }

  // HISTORY lists Phosphor-OS chats: started in this app, or open in a tab now. With `all`, every Claude Code
  // chat on this PC (terminal, VS Code, desktop app). An open tab's name wins: the session file may lag behind.
  // 500: enough that this app's chats still fill the list once the others are left out.
  private async historyList(all: boolean): Promise<(HistoryEntry & { path?: string; text?: string })[]> {
    const open = new Map([...this.tabs.values()].map((t) => [t.state.meta.sessionId, t]));
    const paths = transcriptPaths();
    const sessions = await listSessions({ limit: 500 });
    const rows = await Promise.all(
      sessions
        .filter((s) => s.cwd)
        .map(async (s) => {
          const tab = open.get(s.sessionId);
          const path = paths.get(s.sessionId);
          if (path && isLink(path)) return null; // a PRIVATE chat: listed below
          if (!all && !tab && s.cwd!.startsWith(join(DATA_DIR, 'jobs') + sep)) return null; // a job's run: on the JOBS screen
          if (!all && !tab && !(path && (await entrypointOf(path)) === APP_ENTRYPOINT)) return null;
          return {
            sessionId: s.sessionId,
            title: tab?.state.meta.title ?? (s.customTitle || s.summary || s.firstPrompt || '(untitled)'),
            cwd: s.cwd!,
            lastModified: s.lastModified,
            openTab: tab?.id,
            path,
          };
        }),
    );
    // Gemini, Hermes and GPT chats (server/geminitab.ts, hermestab.ts, gpttab.ts) are this app's own: always listed,
    // newest first among the others.
    const gemini = savedGeminiChats().map((c) => {
      const tab = [...this.tabs.values()].find((t) => t.geminiId === c.conversation);
      return { sessionId: `gemini:${c.conversation}`, title: tab?.state.meta.title ?? c.title, cwd: c.cwd, lastModified: c.updatedAt, openTab: tab?.id, agent: 'gemini' as const, text: chatText(c) };
    });
    const hermes = savedHermesChats().map((c) => {
      const tab = [...this.tabs.values()].find((t) => t.hermesId === c.session);
      return { sessionId: `hermes:${c.session}`, title: tab?.state.meta.title ?? c.title, cwd: c.cwd, lastModified: c.updatedAt, openTab: tab?.id, agent: 'hermes' as const, text: hermesText(c) };
    });
    const gpt = savedGptChats().map((c) => {
      const tab = [...this.tabs.values()].find((t) => t.gptId === c.thread);
      return { sessionId: `gpt:${c.thread}`, title: tab?.state.meta.title ?? c.title, cwd: c.cwd, lastModified: c.updatedAt, openTab: tab?.id, agent: 'gpt' as const, text: gptText(c) };
    });
    const sealed = savedPrivateChats().map((c) => {
      const tab = open.get(c.sessionId);
      return { sessionId: c.sessionId, title: tab?.state.meta.title ?? c.title, cwd: c.cwd, lastModified: c.updatedAt, openTab: tab?.id, path: c.path };
    });
    return [...rows.filter((r) => r !== null), ...sealed, ...gemini, ...hermes, ...gpt].sort((a, b) => b.lastModified - a.lastModified);
  }

  // Models this account can use, asked from a short-lived Claude process (no prompt is sent) and the other makers' tools.
  // Asked again after some hours, so new models show up without a restart: the old list is given meanwhile.
  models(): Promise<ModelsResponse> {
    if (this.modelList && Date.now() - this.modelsAt < MODELS_MS) return this.modelList;
    const old = this.modelList;
    const next = this.askModels();
    const at = (this.modelsAt = Date.now());
    this.modelList = old ?? next;
    next.then((l) => {
      if (at !== this.modelsAt) return; // asked again meanwhile (a new account): that answer counts
      this.modelsLoaded = l;
      this.modelList = next;
    }, () => {
      if (this.modelList === next) this.modelList = undefined; // failed: retry next time
    });
    return this.modelList;
  }

  private askModels(): Promise<ModelsResponse> {
    return (async () => {
      const idle = (async function* (): AsyncGenerator<never> {
        await new Promise(() => {});
      })();
      const q = query({ prompt: idle, options: { cwd: config.cwd, persistSession: false } }); // leaves no chat in HISTORY
      const gemini = geminiModels(); // Gemini chats through agy (server/geminitab.ts), asked at the same time
      const gpt = gptList(); // GPT chats through Codex (server/gpttab.ts)
      const makers = makerStates(); // who is signed in (server/signin.ts)
      for (const p of [gemini, gpt, makers]) p.catch(() => {}); // Claude's list may fail first
      try {
        const timeout = new Promise<never>((_, no) => setTimeout(() => no(new Error('model list timed out')), 30000));
        const list = await Promise.race([q.supportedModels(), timeout]);
        const states = await makers;
        return {
          // Only the current four: Opus, Sonnet, Haiku (AUTO picks among these three; "default" is gone, AUTO is
          // the default) and Fable, by hand only. Older ones are left out on purpose; add a value here to bring one back.
          models: [...list.filter((m) => SHOWN_MODELS.includes(m.value)).map((m) => ({
            value: m.value,
            label: m.displayName,
            description: m.description,
            resolved: m.resolvedModel,
            efforts: m.supportsEffort === false ? [] : (m.supportedEffortLevels ?? [...EFFORTS]),
            ...(states.claude === 'ready' ? {} : { signin: 'claude' as const }),
          })), ...(localModel?.models ?? []).map((m) => ({ value: m.value, label: m.label, description: 'Runs on this PC, no plan limits.', efforts: ['low', 'high', 'xhigh'] as Effort[] })),
            ...(await gemini),
            ...(await gpt),
            ...hermesModels(), // Hermes chats (server/hermestab.ts) on the router's local models
            ...(imageModel ? [{ value: IMAGE_MODEL, label: imageModel.label, description: 'Makes pictures on this PC. Your message is the picture\'s description.', efforts: [] as Effort[] }] : []),
            ...(videoModel ? [{ value: VIDEO_MODEL, label: videoModel.label, description: 'Makes short clips on this PC. Your message is the clip\'s description; attach a photo to bring it to life, or a clip to change it.', efforts: [] as Effort[] }] : []),
            ...geminiImage.models.map((m) => ({ value: m.value, label: m.label, description: 'Makes pictures with Gemini (your Google AI Pro sign-in). Your message is the picture\'s description.', efforts: [] as Effort[], ...(states.gemini === 'ready' ? {} : { signin: 'gemini' as const }) }))],
          offers: offers(states),
        };
      } finally {
        q.close();
      }
    })();
  }

  folders(): FoldersResponse {
    const root = config.cwd;
    const folders = [{ name: basename(root), path: root }];
    const projects = join(root, 'projects');
    if (existsSync(projects)) {
      for (const d of readdirSync(projects, { withFileTypes: true })) {
        if (d.isDirectory() && !d.name.startsWith('.')) folders.push({ name: `projects/${d.name}`, path: join(projects, d.name) });
      }
    }
    // A PRIVATE chat may not work everywhere (workRefused): its window leaves those out.
    return { root, folders: folders.map((f) => (workRefused(f.path) ? { ...f, notPrivate: true } : f)) };
  }

  private allowedFolder(cwd: string): boolean {
    return this.folders().folders.some((f) => f.path === cwd);
  }

  // CANVAS files are opened by the chat's canvas key (server/canvas.ts).
  canvasByKey(key: string): Canvas | undefined {
    for (const t of this.tabs.values()) if (t.canvas && sameKey(t.canvas.key, key)) return t.canvas;
    return undefined;
  }

  private make(init: TabInit): Tab {
    const tab = new Tab(this.emit, init);
    tab.onPersist = () => this.saveSoon();
    this.tabs.set(tab.id, tab);
    return tab;
  }

  // Agent progress changes often; write tabs.json at most once a second for those.
  private saveSoon(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 1000);
  }

  private save(): void {
    const data = [...this.tabs.values()].map((t): TabInit => {
      const init: TabInit = {
      id: t.id,
      cwd: t.state.info.cwd,
      title: t.state.meta.title,
      sessionId: t.state.meta.sessionId,
      createdAt: t.state.meta.createdAt,
      mode: t.mode,
      model: t.model,
      effort: t.effort,
      auto: t.autoModel || undefined,
      agents: t.state.agents.slice(-30),
      resume: t.state.meta.resume ?? undefined,
      images: t.images.length ? t.images : undefined,
      project: t.project,
      gemini: t.geminiId,
      hermes: t.hermesId,
      gpt: t.gptId,
      canvas: t.canvas,
      web: t.state.info.web,
      };
      const p = t.privatePlace;
      if (!p) return init;
      saveTab(p, init); // in its own folder; other chats can read tabs.json
      return { id: t.id, cwd: '', private: p.key };
    });
    writeFileSync(TABS_FILE, JSON.stringify(data, null, 2));
  }
}
