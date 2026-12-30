import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { AUTO_MODEL, EFFORTS, MEMORY_MAX, MODES, type ClientEvent, type ProjectDocKind, type ServerEvent } from '../shared/protocol.ts';
import { listArt, serveArt } from './art.ts';
import { checkPassword, isAuthed, loginLocked, makeCookie, noteLogin, setPassword } from './auth.ts';
import { bootChecks } from './bootcheck.ts';
import { startBrainHealth } from './brain.ts';
import { calendarRange, startCalendar, today } from './calendar.ts';
import { CANVAS_PREFIX, serveCanvasFile } from './canvas.ts';
import { handleCleanup } from './cleanup.ts';
import { handleComments, handleCommentsCallback, startComments } from './comments.ts';
import { handleIdeas, startIdeas } from './ideas.ts';
import { handleJobs, startJobs } from './jobs.ts';
import { handleKeywords } from './keywords.ts';
import { handleLab, serveLabFile, startLab } from './lab.ts';
import { DATA_DIR, WEB_DIST, config } from './config.ts';
import { handleDocs, handleOpenLocal, localKey } from './docs.ts';
import { ledger, routerOn } from './delegate.ts';
import { handleFiles } from './files.ts';
import { handleLocalFile } from './localfiles.ts';
import { serveImage } from './imagegen.ts';
import { startLocalRelay } from './localrelay.ts';
import { handleMcp } from './mcp.ts';
import { handlePasskeys } from './passkeys.ts';
import { handleStation, startStation } from './station.ts';
import { handleUpdate, startUpdates, updateState } from './sdkupdate.ts';
import { handleSystem } from './system.ts';
import { setStartMode, shownStartMode } from './newchats.ts';
import { handlePrompter } from './prompter.ts';
import { privateRefused } from './privatechat.ts';
import { alertOwner, askedAgain, askSource, handlePush, notePresence, watchForPush } from './push.ts';
import { handleReview, startReview } from './review.ts';
import { Tabs } from './tabs.ts';
import { deleteFile, receiveFile, serveFile as serveProjectFile } from './projectfiles.ts';
import { startUnraid } from './unraid.ts';
import { isMaker, signinStatus, startSignin, stopSignin } from './signin.ts';
import { getUpload, receiveUpload, serveUpload } from './uploads.ts';
import { usage } from './usage.ts';
import { handleVoice, voiceSockets } from './voice.ts';
import { handleKeyboardToken, handleVoiceApi } from './voiceapi.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

const text = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const wss = new WebSocketServer({ noServer: true });
const tabs = new Tabs(broadcast);
await tabs.restore();
askSource((id) => tabs.get(id)?.openAsk());
startUpdates(tabs, broadcast);

function broadcast(ev: ServerEvent): void {
  const data = JSON.stringify(ev);
  for (const ws of wss.clients) if (ws.readyState === WebSocket.OPEN) ws.send(data);
  watchForPush(ev); // ALERTS: push when a turn ends or Claude needs you (server/push.ts)
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ t: 'hello', tabs: tabs.list() } satisfies ServerEvent));
  ws.send(JSON.stringify({ t: 'sdk_update', state: updateState() } satisfies ServerEvent));
  ws.on('message', (raw) => {
    let ev: ClientEvent;
    try {
      ev = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (ev.t === 'new_tab') return ev.private === true ? tabs.createPrivate({ cwd: text(ev.cwd), model: text(ev.model), web: ev.web === true }, ev.req) : tabs.create(ev.cwd, ev.req);
    if (ev.t === 'make_private') return void tabs.makePrivate(String(ev.tab), Array.isArray(ev.attachments) ? ev.attachments.slice(0, 50).map(String) : [], { web: ev.web === true, model: text(ev.model) });
    if (ev.t === 'new_project') return typeof ev.name === 'string' && ev.name.trim() ? tabs.createProject(ev.name.trim().slice(0, 60), ev.req) : undefined;
    if (ev.t === 'new_project_chat') return typeof ev.project === 'string' ? tabs.createInProject(ev.project, typeof ev.title === 'string' ? ev.title : undefined, ev.req) : undefined;
    if (ev.t === 'open_project') return typeof ev.project === 'string' ? void tabs.openProject(ev.project, ev.req) : undefined;
    if (ev.t === 'open_session') return void tabs.open(String(ev.sessionId), String(ev.cwd), String(ev.title ?? ''), ev.req);
    if (ev.t === 'close_tab') return tabs.close(ev.tab);
    if (ev.t === 'open_lead') return typeof ev.project === 'string' ? void tabs.openLead(ev.project, ev.req) : undefined;
    if (ev.t === 'move_to_project') return typeof ev.tab === 'string' && (typeof ev.project === 'string' || ev.project === null) ? tabs.moveToProject(ev.tab, ev.project) : undefined;
    if (ev.t === 'reorder_tabs') return Array.isArray(ev.ids) ? tabs.reorder(ev.ids.slice(0, 500).map(String)) : undefined;
    if (ev.t === 'reopen_closed') return void tabs.reopenClosed(ev.req);
    if (ev.t === 'fork') return typeof ev.tab === 'string' ? void tabs.fork(ev.tab, typeof ev.id === 'string' ? ev.id : undefined, ev.back === true, ev.req) : undefined;
    if (ev.t === 'presence') return notePresence(ws, ev);
    const tab = tabs.get(ev.tab);
    if (!tab) return;
    if (ev.t === 'send' && typeof ev.text === 'string') {
      const ids = Array.isArray(ev.attachments) ? ev.attachments.slice(0, 20) : [];
      const files = ids.map((id) => getUpload(String(id))).filter((f) => f !== undefined);
      if (ev.text.trim() || files.length) tab.send(ev.text, files, false, ev.hints !== false);
    }
    else if (ev.t === 'perm') tab.answerPermission(ev.id, ev.allow === true);
    else if (ev.t === 'ask') tab.answerQuestions(ev.id, ev.answers);
    else if (ev.t === 'stop') void tab.stop();
    else if (ev.t === 'private_web') tab.setWeb(ev.on === true);
    else if (ev.t === 'resume') ev.now === true ? tab.resumeNow() : tab.clearResume();
    else if (ev.t === 'mode' && MODES.includes(ev.mode)) void tab.setMode(ev.mode);
    else if (ev.t === 'model' && ev.model === AUTO_MODEL) tab.setAuto(true);
    else if (ev.t === 'model' && typeof ev.model === 'string' && /^[\w.:[\]-]{1,80}$/.test(ev.model)) void tab.setModel(ev.model);
    else if (ev.t === 'effort' && EFFORTS.includes(ev.effort)) void tab.setEffort(ev.effort);
    else if (ev.t === 'undo' && typeof ev.id === 'string') void tab.undo(ev.id, ev.dryRun !== false);
    else if (ev.t === 'fork_files') {
      const why = tab.state.meta.busy ? undefined : tab.holdFiles();
      if (why) ws.send(JSON.stringify({ t: 'toast', text: why } satisfies ServerEvent));
    }
    else if (ev.t === 'side_ask' && typeof ev.id === 'string' && typeof ev.question === 'string' && ev.question.trim()) {
      const past = (Array.isArray(ev.history) ? ev.history : []).filter((h) => typeof h?.question === 'string' && typeof h.response === 'string');
      void tab.sideAsk(ev.id, ev.question.trim().slice(0, 8000), past.slice(-10).map((h) => ({ question: h.question, response: h.response })));
    }
    else if (ev.t === 'rename_tab' && typeof ev.title === 'string' && ev.title.trim()) tab.rename(ev.title.trim());
    else if (ev.t === 'canvas' && ['open', 'close', 'pick', 'remove'].includes(ev.action)) tab.canvasAction(ev.action, typeof ev.item === 'string' ? ev.item : undefined);
    else if (ev.t === 'canvas_show' && typeof ev.path === 'string')
      tab.showCanvas(ev.path, 'you').catch((e: unknown) => ws.send(JSON.stringify({ t: 'toast', text: e instanceof Error ? e.message : String(e) } satisfies ServerEvent)));
  });
});

function sendJson(res: ServerResponse, data: unknown, status = 200): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
}

function sendFile(res: ServerResponse, file: string, extra: Record<string, string> = {}): void {
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', ...extra });
  res.end(readFileSync(file));
}

function readBody(req: IncomingMessage, max = 4096): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > max) req.destroy();
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');

  if (url.pathname === '/login' && req.method === 'POST') {
    if (loginLocked()) {
      res.writeHead(429).end('Too many tries. Wait a minute.');
      return;
    }
    const password = new URLSearchParams(await readBody(req)).get('password') ?? '';
    const ok = checkPassword(password);
    noteLogin(ok);
    if (ok) res.writeHead(303, { Location: '/', 'Set-Cookie': makeCookie() }).end();
    else res.writeHead(303, { Location: '/login.html?wrong=1' }).end();
    return;
  }

  // Fingerprint login: its login routes are public, adding one needs the cookie (checked inside).
  if (url.pathname.startsWith('/api/passkey/')) {
    try {
      return await handlePasskeys(req, res, url, isAuthed(req));
    } catch (e) {
      return sendJson(res, { error: e instanceof Error ? e.message : String(e) }, 500);
    }
  }

  // The desktop app opens a file from the PC in DOCS. Guarded by a key file instead of the cookie (server/docs.ts).
  if (url.pathname === '/api/docs/open-local') return await handleOpenLocal(req, res);

  // PHONE KEYBOARD: OpenAI-style speech to text for phone keyboards, with its own token instead of the cookie (server/voiceapi.ts).
  if (url.pathname.startsWith('/v1/')) return await handleVoiceApi(req, res, url);

  // COMMENTS: Google's sign-in comes back here; the one-time state a logged-in page started guards it (server/comments.ts).
  if (url.pathname === '/api/comments/auth/callback' && req.method === 'GET') return await handleCommentsCallback(req, res, url);

  // LAB result files: sandboxed, opened by the test's key instead of the cookie (server/lab.ts).
  if (url.pathname.startsWith('/lab/v/') && req.method === 'GET') return serveLabFile(res, url);
  // CANVAS files: sandboxed, opened by the chat's canvas key instead of the cookie (server/canvas.ts).
  if (url.pathname.startsWith(CANVAS_PREFIX) && req.method === 'GET') return serveCanvasFile(res, url, (k) => tabs.canvasByKey(k), req.headers.range);

  // Only the login page and its assets are public. Everything else needs the cookie.
  const publicPath = url.pathname === '/login.html' || url.pathname.startsWith('/assets/') || url.pathname === '/manifest.webmanifest' || url.pathname === '/sw.js' || url.pathname === '/favicon.svg' || url.pathname.startsWith('/icons/');
  if (!publicPath && !isAuthed(req)) {
    if (url.pathname.startsWith('/api/')) return sendJson(res, { error: 'login needed' }, 401);
    res.writeHead(303, { Location: '/login.html' }).end();
    return;
  }

  try {
    if (url.pathname === '/api/art') return sendJson(res, listArt(join(DATA_DIR, 'art')));
    if (url.pathname.startsWith('/art/')) return serveArt(req, res, url.pathname, join(DATA_DIR, 'art'));
    if (url.pathname === '/api/projects') return sendJson(res, tabs.projectList());
    const defs = /^\/api\/projects\/([\w-]+)\/defaults$/.exec(url.pathname);
    if (defs) {
      if (req.method !== 'POST' || !String(req.headers['content-type'] ?? '').includes('application/json')) return sendJson(res, { error: 'POST JSON only.' }, 405);
      let body: unknown;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        return sendJson(res, { error: 'Send { model?, effort?, mode? }.' }, 400);
      }
      const r = tabs.setProjectDefaults(defs[1], body);
      return sendJson(res, r, 'error' in r ? 400 : 200);
    }
    const ren = /^\/api\/projects\/([\w-]+)\/rename$/.exec(url.pathname);
    if (ren) {
      if (req.method !== 'POST' || !String(req.headers['content-type'] ?? '').includes('application/json')) return sendJson(res, { error: 'POST JSON only.' }, 405);
      let name: unknown;
      try {
        name = JSON.parse(await readBody(req)).name;
      } catch {
        /* bad JSON */
      }
      const r = typeof name === 'string' ? tabs.renameProject(ren[1], name) : { error: 'Send { name }.' };
      return sendJson(res, r, 'error' in r ? 400 : 200);
    }
    const del = /^\/api\/projects\/([\w-]+)\/delete$/.exec(url.pathname);
    if (del) {
      // JSON only: a form on another page cannot send it.
      if (req.method !== 'POST' || !String(req.headers['content-type'] ?? '').includes('application/json')) return sendJson(res, { error: 'POST JSON only.' }, 405);
      const r = tabs.deleteProject(del[1]);
      return sendJson(res, r, 'error' in r ? 409 : 200);
    }
    // FILES of a project: list (GET .../files), upload (POST .../files?name=, raw bytes), open (GET .../files/<name>,
    // ?download=1 to save it), delete (POST .../files/<name>/delete, JSON only).
    const pf = /^\/api\/projects\/([\w-]+)\/files(?:\/([^/]+)(\/delete)?)?$/.exec(url.pathname);
    if (pf) {
      const dir = tabs.book.dir(pf[1]);
      let name = '';
      try {
        name = pf[2] ? decodeURIComponent(pf[2]) : '';
      } catch {
        /* a bad escape: no such file */
      }
      if (!dir) return sendJson(res, { error: 'No such project.' }, 404);
      if (!pf[2] && req.method === 'GET') return sendJson(res, { files: tabs.projectFiles(pf[1]) });
      if (!pf[2] && req.method === 'POST') {
        const r = await receiveFile(req, dir, url.searchParams.get('name') ?? '', url.searchParams.get('replace') === '1');
        if (r.status === 200) tabs.projectFilesChanged(pf[1]);
        return sendJson(res, r.body, r.status);
      }
      if (pf[2] && !pf[3] && req.method === 'GET') return serveProjectFile(res, dir, name, url.searchParams.has('download'));
      if (pf[3] && req.method === 'POST' && String(req.headers['content-type'] ?? '').includes('application/json')) {
        if (!deleteFile(dir, name)) return sendJson(res, { error: 'No such file.' }, 404);
        tabs.projectFilesChanged(pf[1]);
        return sendJson(res, { ok: true });
      }
      return sendJson(res, { error: 'Not allowed.' }, 405);
    }
    // INSTRUCTIONS and MEMORY (PROJECT.md) of a project: read, or save (JSON { text, base? }; base: the version loaded).
    const doc = /^\/api\/projects\/([\w-]+)\/(instructions|memory)$/.exec(url.pathname);
    if (doc) {
      const kind = doc[2] as ProjectDocKind;
      if (req.method === 'GET') return sendJson(res, tabs.book.doc(doc[1], kind) ?? { error: 'The file is too big to show here.' });
      if (req.method !== 'POST' || !String(req.headers['content-type'] ?? '').includes('application/json')) return sendJson(res, { error: 'POST JSON only.' }, 405);
      let body: { text?: unknown; base?: unknown } = {};
      try {
        body = JSON.parse(await readBody(req, 4 * MEMORY_MAX));
      } catch {
        /* bad JSON */
      }
      if (typeof body.text !== 'string' || (body.base !== undefined && typeof body.base !== 'string')) return sendJson(res, { error: 'Send { text, base? }.' }, 400);
      const r = tabs.saveProjectDoc(doc[1], kind, body.text, body.base);
      return sendJson(res, r, 'error' in r ? (r.changed ? 409 : 400) : 200);
    }
    if (url.pathname === '/api/history') return sendJson(res, await tabs.history(url.searchParams.has('all')));
    if (url.pathname === '/api/history/search') return sendJson(res, await tabs.searchHistory(url.searchParams.get('q') ?? '', url.searchParams.has('all')));
    if (url.pathname === '/api/newchats') {
      // SETTINGS > NEW CHATS START IN. JSON only: a form on another page cannot send it.
      if (req.method === 'POST') {
        if (!String(req.headers['content-type'] ?? '').includes('application/json')) return sendJson(res, { error: 'POST JSON only.' }, 405);
        let mode: unknown;
        try {
          mode = JSON.parse(await readBody(req)).mode;
        } catch {
          return sendJson(res, { error: 'Bad JSON.' }, 400);
        }
        const no = setStartMode(mode);
        if (no) return sendJson(res, { error: no }, 400);
      }
      return sendJson(res, { mode: await shownStartMode(config.cwd) });
    }
    if (url.pathname === '/api/folders') return sendJson(res, tabs.folders());
    if (url.pathname === '/api/models') return sendJson(res, { ...(await tabs.models()), canPrivate: !privateRefused() });
    if (url.pathname === '/api/signin') return sendJson(res, await signinStatus());
    if (url.pathname === '/api/signin/start' || url.pathname === '/api/signin/stop') {
      // JSON only: a form on another page cannot send it.
      if (req.method !== 'POST' || !String(req.headers['content-type'] ?? '').includes('application/json')) return sendJson(res, { error: 'POST JSON only.' }, 405);
      let maker: unknown;
      try {
        maker = JSON.parse(await readBody(req)).maker;
      } catch {
        /* bad JSON */
      }
      if (!isMaker(maker)) return sendJson(res, { error: 'Send { maker }.' }, 400);
      if (url.pathname.endsWith('/stop')) return stopSignin(maker), sendJson(res, { ok: true });
      const r = await startSignin(maker);
      return sendJson(res, r, 'error' in r ? 409 : 200);
    }
    if (url.pathname === '/api/password' && req.method === 'POST') {
      // Change the password: needs the current one. Other devices are logged out; this one stays in.
      if (loginLocked()) return sendJson(res, { error: 'Too many tries. Wait a minute.' }, 429);
      let body: { current?: unknown; next?: unknown } = {};
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        /* empty or bad JSON */
      }
      const ok = checkPassword(String(body.current ?? ''));
      noteLogin(ok);
      if (!ok) return sendJson(res, { error: 'The current password is wrong.' }, 403);
      const problem = setPassword(String(body.next ?? ''));
      if (problem) return sendJson(res, { error: problem }, 400);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': makeCookie() }).end(JSON.stringify({ ok: true }));
      return;
    }
    if (url.pathname === '/api/upload') return await receiveUpload(req, res, url, tabs.get(url.searchParams.get('tab') ?? '')?.privatePlace?.uploads);
    const upload = url.pathname.match(/^\/api\/upload\/([0-9a-f-]{36})$/);
    if (upload) return serveUpload(res, upload[1]);
    const image = url.pathname.match(/^\/api\/images\/([^/]+)$/);
    if (image) return serveImage(res, decodeURIComponent(image[1]), req.headers.range);
    if (url.pathname.startsWith('/api/files/')) return await handleFiles(req, res, url, tabs);
    if (url.pathname.startsWith('/api/localfile/')) return await handleLocalFile(req, res, url);
    if (url.pathname === '/api/mcp' || url.pathname === '/api/commands') return await handleMcp(req, res, url, tabs);
    if (url.pathname === '/api/voice/cleanup') return await handleCleanup(req, res, undefined, (id) => id === 'private' || !!tabs.get(id)?.onLocalModel); // 'private': the dialog of a new PRIVATE chat
    if (url.pathname === '/api/voice/keyboard' || url.pathname === '/api/voice/keyboard/new') return await handleKeyboardToken(req, res, url);
    if (url.pathname === '/api/transcribe' || url.pathname === '/api/voice' || url.pathname.startsWith('/api/voice/')) return await handleVoice(req, res, url);
    // ALLOW or DENY on the phone's alert (phone/). JSON only: a form on another page cannot send it.
    if (url.pathname === '/api/push/answer') {
      if (req.method !== 'POST' || !String(req.headers['content-type'] ?? '').includes('application/json')) return sendJson(res, { error: 'POST JSON only.' }, 405);
      let b: { tab?: unknown; id?: unknown; allow?: unknown } = {};
      try {
        b = JSON.parse(await readBody(req));
      } catch {
        /* bad JSON */
      }
      if (typeof b.tab !== 'string' || typeof b.id !== 'string' || typeof b.allow !== 'boolean') return sendJson(res, { error: 'Send { tab, id, allow }.' }, 400);
      if (!tabs.get(b.tab)?.answerFromPhone(b.id, b.allow)) return sendJson(res, { error: 'That question is closed.' }, 409);
      askedAgain(b.tab);
      return sendJson(res, { ok: true });
    }
    // The Android app (phone/build.sh makes it): which version is there, and the file.
    if (url.pathname === '/api/phone' || url.pathname === '/api/phone/phosphor-os.apk') {
      const dir = join(DATA_DIR, 'phone');
      const apk = join(dir, 'phosphor-os.apk');
      const there = existsSync(apk);
      if (url.pathname === '/api/phone') return sendJson(res, { version: there && existsSync(join(dir, 'version.txt')) ? readFileSync(join(dir, 'version.txt'), 'utf8').trim() : '' });
      if (!there) return sendJson(res, { error: 'The app is not built yet (phone/build.sh).' }, 404);
      res.writeHead(200, { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Length': statSync(apk).size, 'Content-Disposition': 'attachment; filename="phosphor-os.apk"', 'Cache-Control': 'no-store' });
      res.end(readFileSync(apk));
      return;
    }
    if (url.pathname === '/api/push' || url.pathname.startsWith('/api/push/')) return await handlePush(req, res, url);
    if (url.pathname === '/api/usage') return sendJson(res, await usage(tabs, url.searchParams.has('details'), url.searchParams.has('fresh')));
    if (url.pathname === '/api/router') return sendJson(res, ledger.status(routerOn())); // ROUTER totals (server/delegate.ts)
    if (url.pathname === '/api/system' || url.pathname.startsWith('/api/system/')) return await handleSystem(req, res, url);
    if (url.pathname === '/api/station' || url.pathname.startsWith('/api/station/')) return await handleStation(req, res, url);
    if (url.pathname.startsWith('/api/docs/')) return await handleDocs(req, res, url);
    if (url.pathname === '/api/update') return await handleUpdate(req, res, url);
    if (url.pathname === '/api/bootcheck') return sendJson(res, await bootChecks(tabs));
    if (url.pathname === '/api/today') return sendJson(res, await today());
    if (url.pathname === '/api/ideas' || url.pathname.startsWith('/api/ideas/')) return await handleIdeas(req, res, url);
    if (url.pathname === '/api/review' || url.pathname.startsWith('/api/review/')) return await handleReview(req, res, url);
    if (url.pathname === '/api/jobs' || url.pathname.startsWith('/api/jobs/')) return handleJobs(req, res, url);
    if (url.pathname.startsWith('/api/lab/')) return await handleLab(req, res, url);
    if (url.pathname.startsWith('/api/keywords/')) return await handleKeywords(req, res, url);
    if (url.pathname === '/api/comments' || url.pathname.startsWith('/api/comments/')) return await handleComments(req, res, url);
    if (url.pathname.startsWith('/api/prompter/')) return await handlePrompter(req, res, url);
    if (url.pathname === '/api/calendar') return sendJson(res, calendarRange(Number(url.searchParams.get('from') ?? NaN), Number(url.searchParams.get('to') ?? NaN)));
    if (url.pathname.startsWith('/api/')) return sendJson(res, { error: 'not found' }, 404);
  } catch (e) {
    return sendJson(res, { error: e instanceof Error ? e.message : String(e) }, 500);
  }

  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
  const file = normalize(join(WEB_DIST, rel));
  if (!file.startsWith(WEB_DIST + sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end('Not found');
    return;
  }
  // Opening the app renews the login, so a device that uses it never gets logged out.
  sendFile(res, file, rel === 'index.html' ? { 'Set-Cookie': makeCookie() } : {});
});

server.on('upgrade', (req, socket, head) => {
  // The cookie is SameSite=Lax (other sites cannot POST with it); the Origin check is a second guard.
  const origin = req.headers.origin ? new URL(req.headers.origin).hostname : '';
  const okOrigin = origin === 'localhost' || origin === '127.0.0.1' || origin.endsWith('.ts.net');
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  if (!okOrigin || !isAuthed(req) || (path !== '/ws' && path !== '/ws/voice')) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
    return;
  }
  // Live DICTATE audio (server/voice.ts).
  if (path === '/ws/voice') return voiceSockets.handleUpgrade(req, socket, head, (ws) => voiceSockets.emit('connection', ws, req));
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

startLocalRelay();
startCalendar();
startIdeas();
startJobs();
startLab();
startStation();
startComments();
startBrainHealth((title, body) => alertOwner(title, body, 'notes'));
startReview((title, body) => alertOwner(title, body, 'review'));
startUnraid();
localKey().catch((e) => console.warn('docs: could not make the key for opening files from the PC:', e));
server.listen(config.port, config.host, () => {
  console.log(`\n  PHOSPHOR-OS is running.`);
  console.log(`  Open:     http://localhost:${config.port}`);
  console.log(`  Folder:   ${config.cwd}`);
  if (config.newPassword) console.log(`  Password: ${config.password}   (saved in .env; change it there)`);
  console.log('');
});
