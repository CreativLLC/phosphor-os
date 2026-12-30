#!/usr/bin/env node
// Lets PRIVATE chats work on your home server and in Plex (docs/HOME-SERVER.md). You run it, one time, in a terminal:
//   node scripts/home-server-setup.mjs [--plex-key <file with a Plex key you have already>]
// 1. Makes a login key and puts it on the server. ssh asks for the server's password itself; this script never sees it.
// 2. Plex: takes the key from that file, or signs in with a code on plex.tv/link.
// The keys go to data/private/home-server, which only the app's server opens: the folder is empty in every chat.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'data', 'private', 'home-server');
const fail = (text) => {
  console.error(`\n${text}`);
  process.exit(1);
};
// In a chat the folder is a made-up empty one: keys written there would be lost.
if (!process.stdin.isTTY || process.env.CLAUDECODE || process.env.PHOSPHOR_COVER) fail('Run this yourself, in a terminal of your own (not in a chat).');
if (existsSync(join(ROOT, '.env'))) process.loadEnvFile(join(ROOT, '.env'));
const at = /^([\w.-]+)@([\w.-]+)(?::(\d{1,5}))?$/.exec(process.env.PHOSPHOR_HOME_SERVER?.trim() ?? '');
if (!at) fail(`Put this line in ${join(ROOT, '.env')} first:\nPHOSPHOR_HOME_SERVER=root@<address of the server>`);
const [, user, host, port = '22'] = at;
const plex = process.env.PHOSPHOR_PLEX_URL?.trim().replace(/\/+$/, '');
const PLEX_TV = process.env.PHOSPHOR_PLEX_TV || 'https://plex.tv'; // tests
const quote = (s) => `'${s.replace(/'/g, `'\\''`)}'`;

for (const d of [dirname(DIR), DIR]) {
  mkdirSync(d, { recursive: true, mode: 0o700 });
  chmodSync(d, 0o700);
}
const save = (name, text) => {
  writeFileSync(join(DIR, `${name}.tmp`), text, { mode: 0o600 });
  renameSync(join(DIR, `${name}.tmp`), join(DIR, name));
};

// ---------------------------------------------------------------- 1. the server
const key = join(DIR, 'server-key');
const ssh = (more, command, options) =>
  spawnSync('ssh', ['-F', 'none', '-o', `UserKnownHostsFile=${join(DIR, 'known_hosts')}`, '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=10', '-o', 'AddressFamily=inet', '-p', port, ...more, `${user}@${host}`, command], options);
const login = () => ssh(['-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes', '-i', key], 'docker ps -q | wc -l', { encoding: 'utf8' });
if (!existsSync(key) && spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'phosphor-private-chats', '-f', key], { stdio: 'inherit' }).status !== 0) fail('The key could not be made.');
let test = login();
if (test.status !== 0) {
  const pub = readFileSync(`${key}.pub`, 'utf8').trim();
  console.log(`1. The server. Type the password of "${user}" on ${host}. You do not see it while you type.`);
  // Only from the network this PC is in, and only to run commands (no tunnels).
  const put = `umask 077; mkdir -p ~/.ssh; f=~/.ssh/authorized_keys; touch "$f" || exit 1
ip=\${SSH_CLIENT%% *}; case $ip in *.*.*.*) from="\${ip%.*}.0/24";; *) from=$ip;; esac
[ -n "$from" ] || exit 1
if ! grep -qF ${quote(pub.split(' ')[1])} "$f"; then [ -z "$(tail -c1 "$f")" ] || echo >> "$f"; printf 'restrict,from="%s" %s\\n' "$from" ${quote(pub)} >> "$f" || exit 1; fi
case $(readlink -f ~/.ssh) in /boot/*) echo 'The key stays after a restart of the server.';; *) [ ! -d /boot/config ] || echo 'NOTE: after a restart of the server you must run this again.';; esac`;
  if (ssh(['-o', 'PubkeyAuthentication=no'], put, { stdio: 'inherit' }).status !== 0)
    fail('NOT DONE. "Connection refused": SSH is off on the server. On Unraid: Settings > Management Access > Use SSH: Yes. "Permission denied": the password is wrong.');
  test = login();
  if (test.status !== 0) fail(`The key is on the server, but the login with it does not work:\n${test.stderr}`);
}
console.log(`OK. The server lets PRIVATE chats in. Apps that run there now: ${test.stdout.trim()}`);

// ---------------------------------------------------------------- 2. Plex
const from = process.argv.indexOf('--plex-key');
const old = from > 0 ? process.argv[from + 1] : '';
const good = async (token) => {
  try {
    return (await fetch(`${plex}/library/sections`, { headers: { accept: 'application/json', 'x-plex-token': token }, redirect: 'manual', signal: AbortSignal.timeout(10_000) })).status === 200;
  } catch (e) {
    return fail(`Plex does not answer at ${plex}: ${e.message}`);
  }
};
// A code that you type on plex.tv/link.
async function signIn() {
  const headers = { accept: 'application/json', 'x-plex-product': 'Phosphor-OS', 'x-plex-client-identifier': randomUUID() };
  const pin = await (await fetch(`${PLEX_TV}/api/v2/pins`, { method: 'POST', headers })).json();
  console.log(`2. Plex. Open https://plex.tv/link and type this code: ${pin.code}\nThis waits for you (15 minutes at most).`);
  for (let i = 0; i < 300; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const token = (await (await fetch(`${PLEX_TV}/api/v2/pins/${pin.id}`, { headers })).json()).authToken;
    if (token) return token;
  }
  return fail('No sign-in came. Run this again for a new code.');
}
if (plex) {
  const file = join(DIR, 'plex-key');
  let token = existsSync(file) ? readFileSync(file, 'utf8').trim() : '';
  if (token && !(await good(token))) token = '';
  if (!token && old && existsSync(old)) {
    const words = new Set(readFileSync(old, 'utf8').match(/[\w-]{20,}(?:\.[\w-]+){0,2}/g) ?? []);
    for (const w of [...words].slice(0, 20)) if (!token && (await good(w))) token = w;
    if (!token) console.log(`No key that works in ${old}.`);
  }
  if (!token) {
    token = await signIn();
    if (!(await good(token))) fail('You are signed in, but this Plex server does not take the key. Is it the account that owns the server?');
  }
  save('plex-key', `${token}\n`);
  console.log('OK. PRIVATE chats can work in Plex.');
  if (old && existsSync(old)) {
    const ask = createInterface({ input: process.stdin, output: process.stdout });
    const say = await ask.question(`Your old key file is in a folder that other chats can open:\n${old}\nMove it to the closed folder? [Y/n] `);
    ask.close();
    if (!/^\s*n/i.test(say)) {
      save('plex-key-old-file.md', readFileSync(old));
      unlinkSync(old);
      console.log('Moved.');
    }
  }
}
console.log('\nDone. In Phosphor-OS: press +, then PRIVATE CHAT, and keep "Its own private folder".');
process.exit(0);
