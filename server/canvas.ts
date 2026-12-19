import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, promises as fsp, readFileSync, realpathSync, statSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, resolve, sep } from 'node:path';
import type { Canvas, CanvasItem, CanvasKind } from '../shared/protocol.ts';
import { config } from './config.ts';
import { addOpened, docsConfig, type Ctx as DocsCtx } from './docs.ts';
import { phoneRoots, refusal, typeOf } from './localfiles.ts';
import { rewriteSite, siteDirOf, SITE_TYPES } from './sitefiles.ts';

// CANVAS (owner's ask 2026-12-19): a pane beside the chat that shows what an agent made (shared/protocol.ts Canvas).
// Claude calls show_canvas (server/tab.ts) with a file, a folder or a web address; a file link's canvas button does
// the same for the owner. This file decides what a path is, serves its files to the canvas, and notices changes.
//   GET /canvas/v/<key>/<item>/<file>   the item's files. No login cookie: a sandboxed page sends none, so the
//                                        chat's canvas key in the path is the lock (like LAB's /lab/v/).
// Safety (a page an AI made is unknown code, and this server can read the whole PC):
// - Only paths the phone may open (server/localfiles.ts refusal: home or a mounted drive, no secrets, not the app's
//   data). Checked when shown and again for every file sent, on the real path (links followed).
// - A single file (picture, video, PDF, .glb) is the only file sent for its item. A web page, a .gltf or an .obj
//   needs the files beside it: then its folder is sent, never a folder as wide as the home folder, a drive or the
//   workspace, and never a dot file or dot folder (.env, .git, .ssh).
// - Pages are sent with a sandbox CSP (no origin: no login, no API) and only this app may frame them.

export const CANVAS_PREFIX = '/canvas/v/';
const TEXT_MAX = 5 * 1024 * 1024;
const POLL_MS = 1500;
const WALK_MAX = 2000; // files looked at per check of a folder
const WALK_DEPTH = 8;

const MODEL_EXT = new Set(['glb', 'gltf', 'stl', 'obj']);
// Kinds that need the files beside them (a page's scripts, a .gltf's .bin and textures, an .obj's .mtl).
const needsFolder = (kind: CanvasKind, path: string): boolean => kind === 'site' || (kind === 'model' && /\.(gltf|obj)$/i.test(path));

export const newCanvasKey = (): string => randomBytes(18).toString('base64url');
export const newItemId = (): string => randomBytes(6).toString('base64url');

export function emptyCanvas(): Canvas {
  return { key: newCanvasKey(), items: [], current: null, open: true };
}

// A saved canvas, as far as it still makes sense.
export function cleanCanvas(c: unknown): Canvas | undefined {
  const v = c as Partial<Canvas> | undefined;
  if (!v || typeof v.key !== 'string' || v.key.length < 20 || !Array.isArray(v.items)) return undefined;
  const items = v.items.filter((i): i is CanvasItem => !!i && typeof i.id === 'string' && typeof i.src === 'string' && typeof i.path === 'string' && typeof i.kind === 'string');
  const current = items.some((i) => i.id === v.current) ? (v.current as string) : (items.at(-1)?.id ?? null);
  return { key: v.key, items, current, open: v.open === true && !!current };
}

export type Target = { kind: CanvasKind; path: string; title: string; src?: string; doc?: string };

const ext = (p: string) => extname(p).slice(1).toLowerCase();
const under = (p: string, root: string) => p === root || p.startsWith(root.endsWith(sep) ? root : root + sep);
const realOr = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};

// The folder would be served whole: refuse one as wide as a drive, the home folder or the workspace (or above them).
function tooWide(dir: string): boolean {
  if (dir === sep || phoneRoots().includes(dir)) return true;
  return [realOr(homedir()), realOr(config.cwd)].some((wide) => under(wide, dir));
}

// What `input` (a path, ~ path, path relative to the chat's folder, or http(s) address) shows as. Throws an Error
// whose message tells the agent what to do instead.
export async function canvasTarget(input: string, cwd: string, docs: DocsCtx = docsConfig()): Promise<Target> {
  const raw = input.trim();
  if (!raw) throw new Error('Give a path or a web address.');
  if (/^https?:\/\//i.test(raw)) {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      throw new Error('That web address is not valid.');
    }
    return { kind: 'site', path: '', title: u.host || raw, src: u.href };
  }
  if (raw.includes('\0') || raw.length > 4096) throw new Error('That path is not valid.');
  const expanded = raw.replace(/^~(?=$|[\\/])/, homedir()).replace(/^file:\/\//i, '');
  const abs = isAbsolute(expanded) ? expanded : resolve(cwd, expanded);
  const why = refusal(abs, phoneRoots());
  if (why) throw new Error(`Can't show ${abs}: ${why}.`);
  const real = realpathSync(abs);
  const st = statSync(real);
  let kind: CanvasKind;
  let title = basename(real);
  if (st.isDirectory()) {
    if (!statSync(join(real, 'index.html'), { throwIfNoEntry: false })?.isFile()) throw new Error(`${real} has no index.html. Show a file in it, or the folder of a built site (dist/).`);
    kind = 'site';
  } else if (st.isFile()) {
    const e = ext(real);
    const t = typeOf(real);
    if (e === 'html' || e === 'htm') kind = 'site';
    else if (e === 'md' || e === 'markdown') kind = 'md';
    else if (e === 'svg') kind = 'image';
    else if (MODEL_EXT.has(e)) kind = 'model';
    else if (t) kind = t.type;
    else throw new Error(`The canvas can't show .${e || '(no extension)'} files. It shows web pages, 3D models (.glb .gltf .stl .obj), pictures, video, audio, PDF, Markdown and text.`);
    if ((kind === 'text' || kind === 'md') && st.size > TEXT_MAX) throw new Error(`${title} is too big to show (over 5 MB).`);
    if (kind === 'site' && basename(real) === 'index.html') title = basename(dirname(real));
  } else throw new Error(`${real} is not a file or a folder.`);
  if (needsFolder(kind, real)) {
    const dir = st.isDirectory() ? real : dirname(real);
    if (tooWide(dir)) throw new Error(`${dir} is too wide to share with a page (it would see every file in it). Put the page or model in its own folder first.`);
  }
  let doc: string | undefined;
  if (kind === 'md') {
    try {
      doc = (await addOpened(docs, real)).path; // edited in place with the DOCS editor
    } catch {
      /* DOCS can't take it: the canvas shows it read-only */
    }
  }
  return { kind, path: real, title, ...(doc ? { doc } : {}) };
}

// Where the item's files are: the folder that is served and the file the canvas opens first ('' = index.html).
export function layoutOf(item: Pick<CanvasItem, 'kind' | 'path'>): { root: string; entry: string; folder: boolean } {
  let isDir = false;
  try {
    isDir = statSync(item.path).isDirectory();
  } catch {
    /* gone: the serve step says not found */
  }
  if (isDir) return { root: item.path, entry: '', folder: true };
  return { root: dirname(item.path), entry: basename(item.path), folder: needsFolder(item.kind, item.path) };
}

export function srcOf(key: string, id: string, item: Pick<CanvasItem, 'kind' | 'path'>): string {
  return `${CANVAS_PREFIX}${key}/${id}/${encodeURIComponent(layoutOf(item).entry)}`;
}

export const sameKey = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

const notFound = (res: ServerResponse) => void res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');

// GET /canvas/v/<key>/<item>/<file...>. find: the canvas with that key (Tabs.canvasByKey).
export function serveCanvasFile(res: ServerResponse, url: URL, find: (key: string) => Canvas | undefined, range?: string): void {
  let parts: string[];
  try {
    parts = url.pathname.slice(CANVAS_PREFIX.length).split('/').map(decodeURIComponent);
  } catch {
    return notFound(res);
  }
  const [key = '', id = '', ...rest] = parts;
  const item = key && id ? find(key)?.items.find((i) => i.id === id) : undefined;
  if (!item || !item.path || rest.some((s) => s.startsWith('.') || s.includes('\0') || s.includes('\\'))) return notFound(res);
  const { root, entry, folder } = layoutOf(item);
  let file: string;
  let realRoot: string;
  try {
    realRoot = realpathSync(root);
    if (folder) {
      file = realpathSync(resolve(realRoot, ...rest.filter(Boolean)));
      if (statSync(file).isDirectory()) file = realpathSync(join(file, 'index.html'));
    } else {
      const want = rest.join('/');
      if (want && want !== entry) return notFound(res);
      file = realpathSync(item.path);
    }
  } catch {
    return notFound(res);
  }
  // Links followed: still inside the folder, no dot folder on the way, a file the phone may open.
  const relParts = file.slice(realRoot.length).split(sep).filter(Boolean);
  if (!under(file, realRoot) || relParts.some((s) => s.startsWith('.')) || refusal(file, phoneRoots())) return notFound(res);
  let st;
  try {
    st = statSync(file);
  } catch {
    return notFound(res);
  }
  if (!st.isFile()) return notFound(res);
  const e = extname(file).toLowerCase();
  const type = item.kind === 'text' || item.kind === 'md' ? 'text/plain; charset=utf-8' : (SITE_TYPES[e] ?? 'application/octet-stream');
  const head: Record<string, string | number> = {
    'Content-Type': type,
    'Access-Control-Allow-Origin': '*', // the sandboxed page itself counts as another origin
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    // A PDF needs the browser's own viewer, which a sandbox turns off; it runs no page scripts either way.
    'Content-Security-Policy': type === 'application/pdf' ? "frame-ancestors 'self'" : "sandbox allow-scripts allow-forms allow-pointer-lock; frame-ancestors 'self'",
  };
  res.removeHeader('X-Frame-Options');
  if (item.kind === 'site' && /^text\/(html|css|javascript)/.test(type)) {
    const rel = siteDirOf(file, realRoot).slice(realRoot.length).split(sep).filter(Boolean).map(encodeURIComponent);
    const site = [CANVAS_PREFIX.slice(0, -1), encodeURIComponent(key), encodeURIComponent(id), ...rel].join('/');
    const body = rewriteSite(readFileSync(file, 'utf8'), type, site, CANVAS_PREFIX);
    res.writeHead(200, head).end(body);
    return;
  }
  const size = st.size;
  head['Accept-Ranges'] = 'bytes';
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
  if (m && (m[1] || m[2]) && size > 0) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || start >= size) return void res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
    res.writeHead(206, { ...head, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}` });
    createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
    return;
  }
  res.writeHead(200, { ...head, 'Content-Length': size });
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

// ---------------------------------------------------------------- live reload

// Notices when the shown item's files change on disk, so the canvas reloads by itself. Polls (inotify does not see
// every drive, and a site folder can hold thousands of files): every POLL_MS while someone has the chat on screen,
// a fingerprint of names, sizes and times. It fires once the files have stopped changing for one check, so an
// agent writing ten files gives one reload, not ten.
export class CanvasWatch {
  private timer: ReturnType<typeof setInterval>;
  private sig: string | null = null;
  private pending = false;
  private busy = false;

  constructor(
    readonly itemId: string,
    private item: Pick<CanvasItem, 'kind' | 'path'>,
    private shown: () => boolean,
    private changed: () => void,
  ) {
    this.timer = setInterval(() => void this.tick(), POLL_MS);
    this.timer.unref();
    void this.tick();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.busy || (this.sig !== null && !this.shown())) return;
    this.busy = true;
    try {
      const sig = await fingerprint(this.item);
      if (this.sig === null) this.sig = sig;
      else if (sig !== this.sig) {
        this.sig = sig;
        this.pending = true;
      } else if (this.pending) {
        this.pending = false;
        this.changed();
      }
    } finally {
      this.busy = false;
    }
  }
}

export async function fingerprint(item: Pick<CanvasItem, 'kind' | 'path'>): Promise<string> {
  const { root, folder } = layoutOf(item);
  const h = createHash('sha1');
  const add = async (p: string) => {
    try {
      const s = await fsp.stat(p);
      h.update(`${p}\0${s.size}\0${s.mtimeMs}\n`);
    } catch {
      h.update(`${p}\0gone\n`);
    }
  };
  if (!folder) {
    await add(item.path);
    return h.digest('base64url');
  }
  let seen = 0;
  const walk = async (dir: string, depth: number): Promise<void> => {
    let list;
    try {
      list = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    list.sort((a, b) => (a.name < b.name ? -1 : 1));
    for (const d of list) {
      if (seen >= WALK_MAX) return;
      if (d.name.startsWith('.') || d.name === 'node_modules') continue;
      const p = join(dir, d.name);
      if (d.isDirectory()) {
        if (depth < WALK_DEPTH) await walk(p, depth + 1);
      } else {
        seen++;
        await add(p);
      }
    }
  };
  await walk(root, 0);
  return h.digest('base64url');
}

// ---------------------------------------------------------------- the agent's tool

export const CANVAS_HELP = `
The canvas is a pane beside the chat that shows what you make. When you make or change something the user will look at (a web page or game, a 3D model, a picture, a video, a PDF), show it once with the show_canvas tool; it reloads by itself when its files change. Show a built site's output folder (dist/), or the folder with its index.html. 3D models: .glb (best), .gltf, .stl, .obj. Markdown only when the document is the main result (a plan, a report, a guide), never for notes, memory or config files. A page that needs a dev server: pass its http://localhost address (it shows on this PC only).`;

export const SHOW_CANVAS_DESC =
  'Show a file, a folder (a site with an index.html) or a web address in the canvas: a pane beside the chat in Phosphor-OS. Web pages and games, 3D models (.glb .gltf .stl .obj), pictures, video, audio, PDF, Markdown (the user can edit it there) and text. It opens at once and reloads by itself when the files change; call it again only to show something else.';
