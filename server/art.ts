import { createReadStream, readdirSync, realpathSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, sep } from 'node:path';
import { pipeline } from 'node:stream';

// "Own art": pictures the owner puts in data/art/<theme id>/ (docs/ART.md). The folder is a parameter for the tests.

const TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 200;
const THEME = /^[a-z0-9-]+$/;

// The picture behind <theme>/<file>, or null when it may not be served.
export function artFile(dir: string, theme: string, file: string): { path: string; type: string; size: number } | null {
  const type = TYPES[extname(file).toLowerCase()];
  if (!type || !THEME.test(theme) || file.startsWith('.') || /[/\\\0]/.test(file)) return null;
  try {
    // A theme folder may be a link (to a pictures folder); a file in it may not lead out of it.
    const folder = realpathSync(join(dir, theme));
    const path = realpathSync(join(folder, file));
    if (!path.startsWith(folder + sep)) return null;
    const st = statSync(path);
    return st.isFile() && st.size <= MAX_BYTES ? { path, type, size: st.size } : null;
  } catch {
    return null;
  }
}

const names = (dir: string): string[] => {
  try {
    return readdirSync(dir).sort();
  } catch {
    return [];
  }
};

// { <theme>: [file names] } for every theme folder. Lists only what artFile() would serve.
export function listArt(dir: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const theme of names(dir)) {
    if (!THEME.test(theme) || !statSync(join(dir, theme), { throwIfNoEntry: false })?.isDirectory()) continue;
    out[theme] = names(join(dir, theme))
      .filter((f) => artFile(dir, theme, f))
      .slice(0, MAX_FILES);
  }
  return out;
}

// GET /art/<theme>/<file>. Every refusal is the same 404.
export function serveArt(req: IncomingMessage, res: ServerResponse, pathname: string, dir: string): void {
  const m = /^\/art\/([^/]+)\/([^/]+)$/.exec(pathname);
  let found: ReturnType<typeof artFile> = null;
  if (m && req.method === 'GET') {
    try {
      found = artFile(dir, m[1], decodeURIComponent(m[2]));
    } catch {
      /* bad % code */
    }
  }
  if (!found) {
    res.writeHead(404).end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': found.type, 'Content-Length': found.size, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=3600' });
  pipeline(createReadStream(found.path), res, () => {}); // a read error or a closed page ends the answer, not the server
}
