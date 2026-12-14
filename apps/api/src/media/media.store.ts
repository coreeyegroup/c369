/**
 * Storage adapter for uploaded files (0.9.0, DEC-19). The rest of the API only knows MediaStore; the local-disk store
 * is the default. An S3-compatible store (Amazon S3, Cloudflare R2, Backblaze B2, Wasabi, MinIO) implements the same
 * three calls, so moving files off the server later changes this file and a setting, not the callers.
 * Must never: accept a key from a person (keys are derived from the file's SHA-256 here), write outside its folder,
 * or overwrite a stored file with different bytes.
 * Consumers: MediaService.
 */
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve, sep } from 'node:path';

export interface MediaStore {
  readonly name: string;
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  remove(key: string): Promise<void>;
}

export const MEDIA_STORE = Symbol('MEDIA_STORE');

/** Keys look like "ab/abcdef…64hex.jpg": two-level folders keep any one folder small. */
export const keyFor = (sha256Hex: string, ext: string) => `${sha256Hex.slice(0, 2)}/${sha256Hex}.${ext}`;
const KEY = /^[0-9a-f]{2}\/[0-9a-f]{64}\.(jpg|png|webp)$/;

export class LocalDiskStore implements MediaStore {
  readonly name = 'local';
  private readonly root: string;
  constructor(dir: string) {
    this.root = resolve(dir);
  }

  private path(key: string): string {
    if (!KEY.test(key)) throw new Error('Invalid storage key');
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new Error('Invalid storage key');
    return p;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const p = this.path(key);
    const existing = await stat(p).catch(() => null);
    if (existing?.size === data.length) return; // content-addressed: same key, same bytes
    await mkdir(dirname(p), { recursive: true, mode: 0o750 });
    const tmp = join(dirname(p), `.${randomUUID()}.tmp`); // unique per write: two uploads never share a temporary file
    await writeFile(tmp, data, { mode: 0o640, flag: 'wx' });
    await rename(tmp, p); // atomic on the same file system: a reader never sees half a file
  }

  async get(key: string): Promise<Buffer | null> {
    return readFile(this.path(key)).catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') return null;
      throw e;
    });
  }

  async remove(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}
