import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

// FORK: copies of a chat that share one folder. Every chat of such a family has its own version of the files Claude
// edits. One chat at a time "holds" the files (its version is on disk); when another one goes on, the holder's
// version is saved and the other's is put back, so going back to a chat also goes back to its files. No git needed.
// Known files are the ones Claude changes with its edit tools (same limit as UNDO): a file a shell command changed
// is not covered. Saved under data/forks/<family>/: family.json, and the file contents named by their hash.

// One file's content: the hash of a saved copy and the file's permissions. null: the file did not exist.
type Version = { hash: string; mode: number } | null;
type Family = {
  id: string;
  holder: string; // session id of the chat whose version is on disk
  base: Record<string, Version>; // each known file as it was before a chat of the family first changed it
  chats: Record<string, Record<string, Version>>; // by session id: its version, where it is not the base
};

const same = (a: Version, b: Version): boolean => a?.hash === b?.hash;

// The real path, so one file under two names (a link) is one file here. A file that is not there yet: its folder's.
function realPath(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    try {
      return join(realpathSync(dirname(path)), basename(path));
    } catch {
      return path;
    }
  }
}

export class Forks {
  private families: Family[] = [];

  constructor(private dir: string) {
    if (!existsSync(dir)) return;
    for (const id of readdirSync(dir)) {
      try {
        this.families.push(JSON.parse(readFileSync(join(dir, id, 'family.json'), 'utf8')) as Family);
      } catch (e) {
        console.warn(`Could not read the chat copies in ${join(dir, id)}:`, e);
      }
    }
  }

  private of(chat: string | undefined): Family | undefined {
    return chat ? this.families.find((f) => chat in f.chats) : undefined;
  }

  // The family a chat belongs to (its id), if it is a copy or was copied.
  family(chat: string | undefined): string | undefined {
    return this.of(chat)?.id;
  }

  // The files that change when this chat's version is put back. Empty: they are as this chat left them.
  differs(chat: string | undefined): string[] {
    const f = this.of(chat);
    if (!f || f.holder === chat) return [];
    return Object.keys(f.base).filter((p) => !same(this.look(p), this.version(f, chat!, p)));
  }

  // A chat is about to change a file: keep what it was, for the other chats of its family.
  beforeEdit(chat: string | undefined, path: string): void {
    const f = this.of(chat);
    if (!f) return;
    const p = realPath(path);
    if (p in f.base) return;
    f.base[p] = this.keep(f, p);
    this.save(f);
  }

  // `child` is a new copy of `parent`; the files on disk are the parent's now. `back`: files the caller puts back to
  // an older state for the copy (UNDO in the parent) through `rewind`; the parent's version is saved first.
  async add(parent: string, child: string, back: string[] = [], rewind?: () => Promise<void>): Promise<void> {
    let f = this.of(parent);
    if (!f) this.families.push((f = { id: child.slice(0, 8), holder: parent, base: {}, chats: { [parent]: {} } }));
    if (f.holder !== parent) throw new Error('The files on disk are not this chat\'s.');
    for (const path of back) {
      const p = realPath(path);
      if (!(p in f.base)) f.base[p] = this.keep(f, p);
    }
    f.chats[parent] = this.snapshot(f);
    f.chats[child] = { ...f.chats[parent] };
    this.save(f);
    if (!rewind) return;
    // Saved before the files change: a crash in between leaves the parent's version safe and the copy as its holder.
    f.holder = child;
    this.save(f);
    try {
      await rewind();
    } finally {
      f.chats[child] = this.snapshot(f);
      this.save(f);
    }
  }

  // Put this chat's version of the files on disk. The version there now is saved for the chat that held them.
  // Returns the files that changed. If one cannot be written, all go back and it throws.
  hold(chat: string | undefined): string[] {
    const f = this.of(chat);
    if (!f || !chat || f.holder === chat) return [];
    const now = this.snapshot(f);
    f.chats[f.holder] = now;
    this.save(f);
    const todo = Object.keys(f.base).filter((p) => !same(now[p], this.version(f, chat, p)));
    const done: string[] = [];
    try {
      for (const p of todo) {
        done.push(p);
        this.put(f, p, this.version(f, chat, p));
      }
    } catch (e) {
      for (const p of done) {
        try {
          this.put(f, p, now[p]);
        } catch (e2) {
          console.warn(`Could not put ${p} back:`, e2);
        }
      }
      throw e;
    }
    f.holder = chat;
    this.save(f);
    return todo;
  }

  private version(f: Family, chat: string, path: string): Version {
    const own = f.chats[chat];
    return own && path in own ? own[path] : f.base[path];
  }

  private snapshot(f: Family): Record<string, Version> {
    return Object.fromEntries(Object.keys(f.base).map((p) => [p, this.keep(f, p)]));
  }

  private read(path: string): { data: Buffer; v: NonNullable<Version> } | null {
    try {
      const data = readFileSync(path);
      return { data, v: { hash: createHash('sha256').update(data).digest('hex'), mode: statSync(path).mode & 0o777 } };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }

  private look(path: string): Version {
    return this.read(path)?.v ?? null;
  }

  // The file as it is now, with its content saved.
  private keep(f: Family, path: string): Version {
    const r = this.read(path);
    if (!r) return null;
    const dir = join(this.dir, f.id);
    const copy = join(dir, r.v.hash);
    if (!existsSync(copy)) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(`${copy}.new`, r.data, { mode: 0o600 });
      renameSync(`${copy}.new`, copy);
    }
    return r.v;
  }

  private put(f: Family, path: string, v: Version): void {
    if (!v) return rmSync(path, { force: true });
    const data = readFileSync(join(this.dir, f.id, v.hash));
    const isNew = !existsSync(path);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data);
    if (isNew) chmodSync(path, v.mode);
  }

  private save(f: Family): void {
    const dir = join(this.dir, f.id);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(join(dir, 'family.json.new'), JSON.stringify(f, null, 1), { mode: 0o600 });
    renameSync(join(dir, 'family.json.new'), join(dir, 'family.json'));
  }
}
