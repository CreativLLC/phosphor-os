// The phone app's side of ALERTS (phone/, server/push.ts): what the app gets that a browser does not, ALLOW and DENY from
// the phone, why a card is there, and the app's own decryption (its Java code runs here if this PC has a JDK).
// A running copy of the app with a made-up model and a made-up push service; nothing leaves the PC. About 20 seconds.
// Run: npx tsx tests/phoneapp.ts
import { execFileSync, spawnSync } from 'node:child_process';
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import type { PushPayload } from '../shared/protocol.ts';
import { encrypt, phoneAsk } from '../server/push.ts';
import { whyAsked } from '../server/tab.ts';
import { fakeModel, TestApp, until, wait } from './fixtures/testapp.ts';

let bad = 0;
const ok = (name: string, pass: boolean, detail: unknown = '') => {
  if (!pass) bad++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `   ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`.slice(0, 600)}`);
};
const b64 = (b: Buffer) => b.toString('base64url');

// ---------------------------------------------------------------- texts
const RM = 'Dangerous rm operation on possibly-empty variable path: "$D"/*';
ok('why: a delete is said in plain words, and that BYPASS asks too', /deletes files/.test(whyAsked(RM, 'safetyCheck', true)) && /BYPASS too/.test(whyAsked(RM, 'safetyCheck', true)) && whyAsked(RM, 'safetyCheck', true).endsWith(RM));
ok('why: nothing to say when the mode asks for everything', whyAsked('This mode asks', 'mode', false) === '' && whyAsked(undefined, undefined, true) === '');
const long = phoneAsk({ id: 'a', title: 'T', text: 'x'.repeat(5000), why: 'w'.repeat(900) })!;
ok('a command that does not fit is marked cut and fits one push', long.cut === true && JSON.stringify(long).length < 2000 && !phoneAsk({ id: 'a', title: 'T', text: 'ls' })!.cut);

// ---------------------------------------------------------------- the app's Java code reads what the server wrote
const java = spawnSync('java', ['-version'], { encoding: 'utf8' });
const major = Number(/version "(\d+)/.exec(java.stderr ?? '')?.[1] ?? 0);
if (major < 11) console.log('SKIP  the app\'s decryption (no JDK here)');
else {
  const dir = mkdtempSync('/tmp/phosphor-java-');
  try {
    mkdirSync(join(dir, 'out'));
    writeFileSync(join(dir, 'Try.java'), `package dev.phosphoros.phone;
import java.util.Base64;
class Try { public static void main(String[] a) throws Exception {
  Base64.Decoder d = Base64.getUrlDecoder();
  if (a.length == 0) { for (byte[] k : WebPush.newKeys()) System.out.println(Base64.getUrlEncoder().withoutPadding().encodeToString(k)); return; }
  try { System.out.print(new String(WebPush.decrypt(d.decode(a[0]), d.decode(a[1]), d.decode(a[2]), d.decode(a[3])), "UTF-8")); } catch (java.security.GeneralSecurityException e) { System.out.print("REFUSED"); }
} }`);
    execFileSync('javac', ['-d', join(dir, 'out'), resolve(import.meta.dirname, '../phone/src/dev/phosphoros/phone/WebPush.java'), join(dir, 'Try.java')]);
    const run = (...a: string[]) => execFileSync('java', ['-cp', join(dir, 'out'), 'dev.phosphoros.phone.Try', ...a], { encoding: 'utf8' });
    // RFC 8291, section 5
    ok('java: the example of RFC 8291', run('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN', 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg') === 'When I grow up, I want to be a watermelon');
    const [priv, pub, auth] = run().trim().split('\n');
    const text = JSON.stringify({ k: 'needs', body: 'Ünïcode ✓', ask: { text: 'y'.repeat(3000) } });
    const msg = encrypt(Buffer.from(text), Buffer.from(pub, 'base64url'), Buffer.from(auth, 'base64url'));
    ok('java: a message of this server, with keys the app made', run(b64(msg), priv, pub, auth) === text);
    msg[msg.length - 20] ^= 1;
    ok('java: a changed message is refused', run(b64(msg), priv, pub, auth) === 'REFUSED');
  } finally {
    rmSync(dir, { recursive: true });
  }
}

// ---------------------------------------------------------------- a running copy
type Device = { ecdh: ReturnType<typeof createECDH>; auth: Buffer; got: PushPayload[] };
const devices = new Map<string, Device>();
const service = createServer((req, res) => {
  const parts: Buffer[] = [];
  req.on('data', (d: Buffer) => parts.push(d));
  req.on('end', () => {
    const d = devices.get(req.url!.slice(1))!;
    const m = Buffer.concat(parts);
    const from = m.subarray(21, 86);
    const ikm = Buffer.from(hkdfSync('sha256', d.ecdh.computeSecret(from), d.auth, Buffer.concat([Buffer.from('WebPush: info\0'), d.ecdh.getPublicKey(), from]), 32));
    const part = (info: string, n: number) => Buffer.from(hkdfSync('sha256', ikm, m.subarray(0, 16), Buffer.from(info), n));
    const c = createDecipheriv('aes-128-gcm', part('Content-Encoding: aes128gcm\0', 16), part('Content-Encoding: nonce\0', 12));
    c.setAuthTag(m.subarray(-16));
    const plain = Buffer.concat([c.update(m.subarray(86, -16)), c.final()]);
    d.got.push(JSON.parse(plain.subarray(0, -1).toString()) as PushPayload);
    res.writeHead(201).end();
  });
});
await new Promise<void>((r) => service.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${(service.address() as AddressInfo).port}`;

const fake = await fakeModel();
const app = new TestApp(fake);
app.extra.PHOSPHOR_PUSH_TEST_ORIGIN = origin;
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => app.api(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });
async function device(name: string, agent: string): Promise<Device> {
  const d: Device = { ecdh: createECDH('prime256v1'), auth: randomBytes(16), got: [] };
  d.ecdh.generateKeys();
  devices.set(name, d);
  const r = await post('/api/push/subscribe', { subscription: { endpoint: `${origin}/${name}`, keys: { p256dh: b64(d.ecdh.getPublicKey()), auth: b64(d.auth) } } }, { 'user-agent': agent });
  if (!r.ok) throw new Error(await r.text());
  return d;
}
const last = (d: Device, k: string) => d.got.filter((m) => m.k === k).at(-1);

try {
  await app.start();
  const phone = await device('phone', 'PhosphorPhone/1 (Android 15)');
  const browser = await device('browser', 'Mozilla/5.0 (Android 15; Mobile; rv:150.0) Gecko/150.0 Firefox/150.0');
  const list = ((await (await app.api('/api/push')).json()) as { devices: { label: string; app?: boolean }[] }).devices;
  ok('the app is known as the app, a browser is not', list[0].label === 'Phone app' && list[0].app === true && list[1].label === 'Firefox on Android' && !list[1].app, list);

  const chat = await app.local(); // in BYPASS
  const risky = (word: string) => `DO Bash ${JSON.stringify({ command: `D=$(echo ${app.work}/none); rm -rf "$D"/*; echo RAN-${word}` })}`;
  const card = () => app.tab(chat).items.find((i) => i.kind === 'perm' && i.status === 'pending') as { id: string; why?: string } | undefined;

  app.send({ t: 'send', tab: chat, text: risky('one'), attachments: [] } as never);
  const one = await until('the card', card);
  ok('BYPASS: a delete with an open target still asks, and the card says why', /deletes files.*BYPASS too/.test(one.why ?? ''), one);
  await until('the alerts', () => last(phone, 'needs') && last(browser, 'needs'));
  const ask = last(phone, 'needs')!.ask;
  ok('the app gets the card itself', ask?.id === one.id && /RAN-one/.test(ask.text) && !!ask.why && !ask.cut, last(phone, 'needs'));
  ok('a browser does not', last(browser, 'needs')!.ask === undefined, last(browser, 'needs'));

  const answer = async (body: unknown, headers = {}) => (await post('/api/push/answer', body, headers)).status;
  ok('a wrong id answers nothing', (await answer({ tab: chat, id: 'nope', allow: true })) === 409 && !!card());
  ok('no "allow" in it: refused', (await answer({ tab: chat, id: one.id })) === 400 && !!card());
  ok('a form of another page is refused', (await answer({ tab: chat, id: one.id, allow: true }, { 'content-type': 'text/plain' })) === 405 && !!card());
  const out = await fetch(`http://localhost:${app.port}/api/push/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tab: chat, id: one.id, allow: true }) });
  ok('without the login: refused', out.status === 401 && !!card());
  ok('ALLOW from the phone', (await answer({ tab: chat, id: one.id, allow: true })) === 200);
  await until('the answer', () => app.tab(chat).items.some((i) => i.kind === 'claude' && i.text.includes('GOT<<RAN-one')));
  ok('the same card again: closed', (await answer({ tab: chat, id: one.id, allow: true })) === 409);
  await until('clear', () => last(phone, 'clear'));
  ok('the app takes its alert away; a browser is not bothered', last(phone, 'clear')!.tab === chat && !last(browser, 'clear'));

  await until('the end of the turn', () => !app.tab(chat).meta.busy);
  await wait(5100); // at most one NEEDS YOU per chat in 5 s
  app.send({ t: 'send', tab: chat, text: risky('two'), attachments: [] } as never);
  const two = await until('the second card', card);
  ok('DENY from the phone', (await answer({ tab: chat, id: two.id, allow: false })) === 200);
  await until('the refusal', () => app.tab(chat).items.some((i) => i.kind === 'claude' && i.text.includes('denied this')));
  ok('the denied command did not run', !app.tab(chat).items.some((i) => i.kind === 'claude' && i.text.includes('RAN-two')));

  ok('no app built: no file, and the page can tell', ((await (await app.api('/api/phone')).json()) as { version: string }).version === '' && (await app.api('/api/phone/phosphor-os.apk')).status === 404);
  mkdirSync(join(app.data, 'phone'));
  writeFileSync(join(app.data, 'phone', 'phosphor-os.apk'), 'APK');
  writeFileSync(join(app.data, 'phone', 'version.txt'), '7\n');
  writeFileSync(join(app.data, 'phone', 'key.p12'), 'SIGNING-KEY');
  const apk = await app.api('/api/phone/phosphor-os.apk');
  ok('built: the file comes as an Android app', ((await (await app.api('/api/phone')).json()) as { version: string }).version === '7' && apk.headers.get('content-type') === 'application/vnd.android.package-archive' && (await apk.text()) === 'APK');
  ok('the signing key is never served', (await app.api('/api/phone/key.p12')).status === 404);
  ok('the file needs the login', (await fetch(`http://localhost:${app.port}/api/phone/phosphor-os.apk`)).status === 401);
} catch (e) {
  ok('the run', false, e instanceof Error ? `${e.message}\n${app.log.slice(-800)}` : e);
} finally {
  await app.stop();
  rmSync(app.root, { recursive: true, force: true });
  fake.close();
  service.close();
}
console.log(bad ? `\n${bad} FAILED` : '\nall passed');
process.exit(bad ? 1 : 0);
