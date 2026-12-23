// FORK: each copy of a chat has its own version of the files (server/forks.ts). Files in a temp folder only.
// Run: npx tsx tests/forks.ts
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Forks } from '../server/forks.ts';

const root = mkdtempSync(join(tmpdir(), 'forks-'));
const store = join(root, 'store');
const at = (n: string) => join(root, 'work', n);
const read = (n: string) => (existsSync(at(n)) ? readFileSync(at(n), 'utf8') : null);
let forks = new Forks(store);
// What a chat's edit tool does: the hook first, then the change.
const edit = (chat: string, n: string, text: string | null) => {
  forks.beforeEdit(chat, at(n));
  if (text === null) rmSync(at(n));
  else writeFileSync(at(n), text);
};
try {
  mkdirSync(at(''), { recursive: true });
  for (const n of ['a', 'b', 'c']) writeFileSync(at(n), `${n}0`);

  // A chat with no copy: nothing is saved.
  forks.beforeEdit('A', at('a'));
  assert.ok(!existsSync(store) && !forks.family('A') && !forks.hold('A').length && !forks.differs('A').length);

  // A changed a and made new; the copy B starts before that: old files on disk, A's version kept.
  writeFileSync(at('a'), 'a1');
  writeFileSync(at('new'), 'n1');
  await forks.add('A', 'B', [at('a'), at('new')], async () => {
    writeFileSync(at('a'), 'a0');
    rmSync(at('new'));
  });
  assert.equal(forks.family('A'), forks.family('B'));
  assert.deepEqual([read('a'), read('new')], ['a0', null]);
  assert.equal(forks.differs('A').length, 2);
  assert.deepEqual(forks.differs('B'), []);

  // B goes its own way, with a file A never touched.
  edit('B', 'a', 'aB');
  edit('B', 'b', 'bB');

  // Back to A: all of A's files, also b as it was. Then on in A.
  assert.equal(forks.hold('A').length, 3);
  assert.deepEqual([read('a'), read('b'), read('new')], ['a1', 'b0', 'n1']);
  edit('A', 'a', 'a2');
  edit('A', 'c', null); // A deletes c

  // Survives a restart. Back to B: its own files, and c is there again.
  forks = new Forks(store);
  assert.equal(forks.differs('B').length, 4);
  forks.hold('B');
  assert.deepEqual([read('a'), read('b'), read('c'), read('new')], ['aB', 'bB', 'c0', null]);

  // A copy of the copy, files as they are: same version, nothing to change until one of them edits.
  await forks.add('B', 'C');
  assert.deepEqual(forks.differs('C'), []);
  assert.deepEqual(forks.hold('C'), []);
  edit('C', 'a', 'aC');
  forks.hold('B');
  assert.equal(read('a'), 'aB');
  forks.hold('A');
  assert.deepEqual([read('a'), read('b'), read('c'), read('new')], ['a2', 'b0', null, 'n1']);
  forks.hold('C');
  assert.deepEqual([read('a'), read('c')], ['aC', 'c0']);

  // Changed by hand while C holds the files: it counts as C's version and is not lost.
  writeFileSync(at('b'), 'by hand');
  forks.hold('A');
  assert.equal(read('b'), 'b0');
  forks.hold('C');
  assert.equal(read('b'), 'by hand');

  // Only the chat that holds the files can be copied (the app swaps first).
  await assert.rejects(forks.add('A', 'D'));

  // A file under a link is the same file; a script stays executable when it comes back.
  symlinkSync(at('a'), at('link'));
  forks.beforeEdit('C', at('link'));
  writeFileSync(at('run.sh'), 'x');
  chmodSync(at('run.sh'), 0o755);
  edit('C', 'run.sh', null);
  forks.hold('B');
  assert.equal(statSync(at('run.sh')).mode & 0o777, 0o755);
  assert.equal(read('a'), 'aB');

  // One file cannot be written (a folder is in its place): everything stays as it was, and it says so.
  forks.hold('A');
  const before = [read('a'), read('b')];
  mkdirSync(at('c'));
  assert.throws(() => forks.hold('B'));
  rmSync(at('c'), { recursive: true });
  assert.deepEqual([read('a'), read('b')], before);
  forks.hold('B');
  assert.deepEqual([read('a'), read('b'), read('c')], ['aB', 'bB', 'c0']);

  // The rewind fails halfway: the parent's version is still safe.
  await assert.rejects(forks.add('B', 'E', [], async () => {
    writeFileSync(at('a'), 'broken');
    throw new Error('no');
  }));
  forks.hold('B');
  assert.equal(read('a'), 'aB');
  console.log('forks: ok');
} finally {
  rmSync(root, { recursive: true, force: true });
}
