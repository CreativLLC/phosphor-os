// Runs INSIDE a job's box (server/jobbox.ts), which has no network: opens 127.0.0.1:<port> for each socket the server put
// in the box (server/jobnet.ts), then starts the program. Plain Node, as it runs without the app's packages.
// node jobdoor.mjs <port>=<socket> ... -- <program> <args>
import { spawn } from 'node:child_process';
import { connect, createServer } from 'node:net';

const cut = process.argv.indexOf('--');
await Promise.all(
  process.argv.slice(2, cut).map((d) => {
    const [port, socket] = d.split('=');
    const server = createServer((down) => {
      const up = connect(socket);
      down.pipe(up).pipe(down);
      for (const [a, b] of [[up, down], [down, up]]) a.on('error', () => b.destroy()).on('close', () => b.destroy());
    });
    return new Promise((done, fail) => server.once('error', fail).listen(Number(port), '127.0.0.1', done));
  }),
);
const [program, ...args] = process.argv.slice(cut + 1);
const p = spawn(program, args, { stdio: 'inherit' });
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => p.kill(s));
p.on('error', (e) => {
  console.error(e.message);
  process.exit(127);
});
p.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
