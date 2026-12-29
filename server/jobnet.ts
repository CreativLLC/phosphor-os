import { lookup } from 'node:dns/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, request, type IncomingMessage } from 'node:http';
import { BlockList, connect, createServer as createPipe, isIP, isIPv6, type Server, type Socket } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';

// The network of a job's box (server/jobbox.ts). The box has no network of its own, only sockets this file opens for one
// run: a proxy to the public web, and for a local model the way to it. So a page that steers a job cannot make it reach
// this PC's own services, the router or the home network. server/jobdoor.mjs is the other end, inside the box.

const PORTS = new Set([80, 443]); // the web: no mail, no SSH
export const PROXY_PORT = 3128;

// Not the public internet. This PC's own networks are added at each look: they change, and IPv6 ones look public.
export function inside(address: string, nets = networkInterfaces()): boolean {
  const b = new BlockList();
  for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) b.addSubnet(net, bits, 'ipv4');
  for (const [net, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96]] as const) b.addSubnet(net, bits, 'ipv6');
  for (const i of Object.values(nets).flat()) if (i?.cidr) b.addSubnet(i.address, Number(i.cidr.split('/')[1]), i.family === 'IPv6' ? 'ipv6' : 'ipv4');
  return !isIP(address) || b.check(address, isIPv6(address) ? 'ipv6' : 'ipv4');
}

// The address to connect to, also for the web tools of local models (server/webtools.ts). The proxy connects to this very address, so a name cannot change its answer in between.
export async function outside(host: string, port: number): Promise<string> {
  const name = host.replace(/^\[|\]$/g, '');
  if (!PORTS.has(port)) throw new Error(`port ${port} is closed: only web pages`);
  const all = isIP(name) ? [{ address: name }] : await lookup(name, { all: true, order: 'ipv4first' });
  if (!all.length || all.some((a) => inside(a.address))) throw new Error('the public web only, not this PC or the home network');
  return all[0].address;
}

function proxy(): Server {
  const s = createServer((req: IncomingMessage, res) => {
    void (async () => {
      const url = new URL(req.url ?? '');
      if (url.protocol !== 'http:') throw new Error('not a web address');
      const port = Number(url.port || 80);
      const host = await outside(url.hostname, port);
      const headers: NodeJS.Dict<string | string[]> = { ...req.headers, host: url.host };
      delete headers['proxy-connection'];
      delete headers['proxy-authorization'];
      const up = request({ host, port, method: req.method, path: url.pathname + url.search, headers }, (r) => {
        res.writeHead(r.statusCode ?? 502, r.headers);
        r.pipe(res);
      });
      up.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
      res.on('close', () => up.destroy());
      req.pipe(up);
    })().catch((e: Error) => res.writeHead(403, { 'Content-Type': 'text/plain' }).end(`${e.message}\n`));
  });
  s.on('connect', (req: IncomingMessage, down: Socket, head: Buffer) => {
    down.on('error', () => down.destroy());
    void (async () => {
      const m = /^(.+):(\d+)$/.exec(req.url ?? '');
      if (!m) throw new Error('not a web address');
      const port = Number(m[2]);
      couple(down, connect(port, await outside(m[1], port)), () => {
        down.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (head.length) return head;
      });
    })().catch((e: Error) => down.end(`HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain\r\n\r\n${e.message}\n`));
  });
  return s;
}

// Two sockets made one, once `up` is open. first: what `up` gets before the rest.
function couple(down: Socket, up: Socket, first: () => Buffer | undefined = () => undefined): void {
  up.on('connect', () => {
    const b = first();
    if (b) up.write(b);
    up.pipe(down).pipe(up);
  });
  for (const [a, b] of [[up, down], [down, up]] as const) a.on('error', () => b.destroy()).on('close', () => b.destroy());
}

// doors: port inside the box -> socket outside it. localPort: a port of this PC the run needs (the local model).
export type JobNet = { doors: { port: number; socket: string }[]; close: () => void };

// web false: no web at all (PRIVATE chats). name: the start of its folder's name.
export async function openNet(localPort?: number, web = true, name = 'phosphor-job-'): Promise<JobNet> {
  const dir = mkdtempSync(join(tmpdir(), name)); // 0700: only this user
  const open = new Set<Socket>();
  const servers: Server[] = [];
  const doors: JobNet['doors'] = [];
  const close = () => {
    for (const s of servers) s.close();
    for (const s of open) s.destroy();
    rmSync(dir, { recursive: true, force: true });
  };
  const listen = (s: Server, port: number) =>
    new Promise<void>((done, fail) => {
      const socket = join(dir, `${port}.sock`);
      servers.push(s);
      doors.push({ port, socket });
      s.on('connection', (c: Socket) => open.add(c).size && c.on('close', () => open.delete(c)));
      s.once('error', fail).listen(socket, done);
    });
  try {
    if (web) await listen(proxy(), PROXY_PORT);
    if (localPort) await listen(createPipe((down) => couple(down, connect(localPort, '127.0.0.1'))), localPort);
  } catch (e) {
    close();
    throw e;
  }
  return { doors, close };
}

// What programs in the box need to find the proxy. Its own 127.0.0.1 is the box itself.
export const netEnv = (): Record<string, string> => {
  const at = `http://127.0.0.1:${PROXY_PORT}`;
  const none = '127.0.0.1,localhost';
  return { HTTP_PROXY: at, HTTPS_PROXY: at, http_proxy: at, https_proxy: at, NO_PROXY: none, no_proxy: none, NODE_USE_ENV_PROXY: '1' };
};
