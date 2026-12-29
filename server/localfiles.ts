import { createReadStream, readdirSync, realpathSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir, userInfo } from 'node:os';
import { basename, join, sep } from 'node:path';
import { resolveRaw } from '../shell/pathlinks.mjs';
import { extOf } from '../shared/pathlinks.mjs';
import { DATA_DIR } from './config.ts';
import { SECRET } from './delegate.ts';
import { UPLOADS_DIR } from './uploads.ts';

// Path links on the phone (2026-11-30): a file path in a chat reply becomes a link in a browser or on the phone too
// (the desktop app opens it on the PC instead, shell/pathlinks.mjs). A tap shows the file in the app, sent by this
// server: pictures, video and audio (with seeking), PDFs, and text files as plain text.
//   GET  /api/localfile/platform        { platform }: how the page reads paths (/home/... or C:\...)
//   POST /api/localfile/stat            { cwd, raws } -> per raw { path, name, size, type } or null
//   GET  /api/localfile/raw?path=<abs>  the file (Range for video)
// Only behind the login, like every /api route. Safety rules (this server can reach the whole PC):
// - Read-only. Only files, no folder listing.
// - The real path (links followed) must be inside the home folder or a mounted drive (/mnt/*, /run/media/<user>/*,
//   /Volumes/*), or PHOSPHOR_PHONE_ROOTS (comma list) when set.
// - Never a file that looks like a secret (the router's SECRET pattern, plus logins, keyrings, browser profiles),
//   and nothing in the app's own data folder except uploads and the files of PRIVATE chats (it has the login key, push keys, chats).
// - Only these kinds are sent; everything else is refused. Text (also HTML and SVG) goes out as text/plain with
//   nosniff and a sandbox CSP, so the browser never runs anything from it.

export type LocalType = 'image' | 'video' | 'audio' | 'pdf' | 'text';
export type LocalHit = { path: string; name: string; size: number; type: LocalType };

const IMAGE: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp' };
const VIDEO: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', ogv: 'video/ogg' };
const AUDIO: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', weba: 'audio/webm' };
const TEXT = new Set(
  'txt md markdown json jsonl csv tsv log yaml yml toml ini conf cfg xml html htm css js mjs cjs ts tsx jsx py sh bash zsh fish lua gd gdshader go rs c h cc cpp hpp java kt swift rb php sql srt vtt svg tex rst org diff patch'.split(' '),
);
const TEXT_MAX = 10 * 1024 * 1024; // bigger text files are logs nobody reads on a phone

// Logins and private stores the SECRET pattern does not name.
const PRIVATE =
  /(^|[\\/])(\.credentials\.json|\.claude\.json|oauth_creds\.json|auth\.json|hosts\.yml|[^\\/]*\.(key|keytab|ovpn)|cookies(\.sqlite)?|login data|local state)$|(^|[\\/])(\.password-store|\.mozilla|\.thunderbird|keyrings|\.local[\\/]share[\\/]keyrings|\.config[\\/](google-chrome|chromium|BraveSoftware|Microsoft[\\/]Edge|rclone|gh|phosphor-os)|\.pki|\.cert)[\\/]/i;

export function typeOf(path: string, platform = process.platform): { type: LocalType; mime: string } | null {
  const ext = extOf(path, platform);
  if (IMAGE[ext]) return { type: 'image', mime: IMAGE[ext] };
  if (VIDEO[ext]) return { type: 'video', mime: VIDEO[ext] };
  if (AUDIO[ext]) return { type: 'audio', mime: AUDIO[ext] };
  if (ext === 'pdf') return { type: 'pdf', mime: 'application/pdf' };
  if (TEXT.has(ext)) return { type: 'text', mime: 'text/plain; charset=utf-8' };
  return null;
}

const real = (p: string): string | null => {
  try {
    return realpathSync(p);
  } catch {
    return null;
  }
};
const under = (p: string, root: string) => p === root || p.startsWith(root.endsWith(sep) ? root : root + sep);

// The folders a phone may open files in (real paths).
export function phoneRoots(env: NodeJS.ProcessEnv = process.env, home = homedir()): string[] {
  const set = env.PHOSPHOR_PHONE_ROOTS?.trim();
  const list = set
    ? set.split(',').map((s) => s.trim().replace(/^~(?=$|[\\/])/, home))
    : [home, ...subdirs('/mnt'), ...subdirs(join('/run/media', safeUser())), ...subdirs('/Volumes')];
  return [...new Set(list.map(real).filter((p): p is string => !!p && p !== sep))];
}
function subdirs(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() || d.isSymbolicLink())
      .map((d) => join(dir, d.name));
  } catch {
    return [];
  }
}
function safeUser(): string {
  try {
    return userInfo().username;
  } catch {
    return '';
  }
}

// What a PRIVATE chat made or got (server/privatechat.ts): the owner opens it from that chat.
const DESK = /^[\\/]private[\\/]chats[\\/][0-9a-f]{12}[\\/](desk|uploads)[\\/]/;

// Why an absolute path may not go to the phone, or null when it may. Checks the path as written and its real path.
export function refusal(abs: string, roots: string[], appData = DATA_DIR, uploads = UPLOADS_DIR): string | null {
  const r = real(abs);
  if (!r) return 'not found';
  for (const p of [abs, r]) if (SECRET.test(p) || PRIVATE.test(p)) return 'looks like a secret file';
  if (!roots.some((root) => under(r, root))) return 'outside the folders the phone may open';
  const data = real(appData);
  const up = real(uploads);
  if (data && under(r, data) && !(up && under(r, up)) && !DESK.test(r.slice(data.length))) return "the app's own data";
  return null;
}

// One link candidate (as written in a reply) -> what the phone may show, or null.
export function lookup(raw: string, cwd: string, roots: string[], home = homedir(), platform = process.platform): LocalHit | null {
  const abs = resolveRaw(raw, cwd, home, platform);
  if (!abs) return null;
  const st = statSync(abs, { throwIfNoEntry: false });
  if (!st?.isFile()) return null;
  const t = typeOf(abs, platform);
  if (!t || refusal(abs, roots)) return null;
  if (t.type === 'text' && st.size > TEXT_MAX) return null;
  return { path: abs, name: basename(abs), size: st.size, type: t.type };
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((ok, fail) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (c: string) => {
      body += c;
      if (body.length > 256 * 1024) req.destroy(new Error('too big'));
    });
    req.on('end', () => {
      try {
        ok(JSON.parse(body || '{}'));
      } catch (e) {
        fail(e);
      }
    });
    req.on('error', fail);
  });
}

const json = (res: ServerResponse, data: unknown, code = 200): void => void res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));

export async function handleLocalFile(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const action = url.pathname.slice('/api/localfile/'.length);
  if (action === 'platform' && req.method === 'GET') return json(res, { platform: process.platform });
  if (action === 'stat' && req.method === 'POST') {
    let body: Record<string, unknown>;
    try {
      body = await readJson(req);
    } catch {
      return json(res, { error: 'bad request' }, 400);
    }
    const raws = Array.isArray(body.raws) ? body.raws.filter((r): r is string => typeof r === 'string').slice(0, 50) : [];
    const cwd = typeof body.cwd === 'string' ? body.cwd : '';
    const roots = phoneRoots();
    return json(res, { hits: raws.map((r) => lookup(r, cwd, roots)) });
  }
  if (action === 'raw' && req.method === 'GET') return serveLocal(res, url.searchParams.get('path') ?? '', req.headers.range);
  json(res, { error: 'not found' }, 404);
}

export function serveLocal(res: ServerResponse, abs: string, range?: string, roots = phoneRoots()): void {
  const hit = abs && !abs.includes('\0') ? lookup(abs, '', roots) : null;
  if (!hit || hit.path !== abs.replace(/[\\/]+$/, '')) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found, or not allowed on the phone');
    return;
  }
  const { mime } = typeOf(hit.path)!;
  const size = hit.size;
  const head: Record<string, string | number> = {
    'Content-Type': mime,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(hit.name)}`,
    'Cache-Control': 'private, no-cache',
  };
  // A PDF needs the browser's own viewer, which a sandbox CSP turns off; it runs no page scripts either way.
  if (hit.type !== 'pdf') head['Content-Security-Policy'] = "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'";
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
  if (m && (m[1] || m[2]) && size > 0) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      return;
    }
    res.writeHead(206, { ...head, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}` });
    createReadStream(hit.path, { start, end }).on('error', () => res.destroy()).pipe(res);
    return;
  }
  res.writeHead(200, { ...head, 'Content-Length': size });
  createReadStream(hit.path).on('error', () => res.destroy()).pipe(res);
}
