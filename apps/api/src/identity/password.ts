/**
 * Password hashing with scrypt (Node's built-in crypto: no native add-on, no provider lock-in).
 * Why: stored hashes must resist offline guessing if the database ever leaks.
 * Parameters follow OWASP's scrypt guidance (N=2^17, r=8, p=1) and are stored in each hash, so they can be raised
 * later and old hashes still verify (and are re-hashed on the next sign-in).
 * Must never: log, return or store a plain password; compare hashes with a non-constant-time comparison.
 * Consumers: IdentityService, the users command line.
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';

const N = 2 ** 17;
const R = 8;
const P = 1;
const KEYLEN = 32;

function scrypt(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password.normalize('NFKC'), salt, KEYLEN, { N: n, r, p, maxmem: 256 * n * r }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, N, R, P);
  return ['scrypt', N, R, P, salt.toString('base64url'), key.toString('base64url')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, key] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64url');
  const actual = await scrypt(password, Buffer.from(salt, 'base64url'), Number(n), Number(r), Number(p));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function needsRehash(stored: string): boolean {
  const [alg, n, r, p] = stored.split('$');
  return alg !== 'scrypt' || Number(n) < N || Number(r) !== R || Number(p) !== P;
}

/** A hash of a random password: verifying against it costs the same time as a real one (no user enumeration). */
export const DUMMY_HASH = hashPassword(randomBytes(24).toString('base64url'));
