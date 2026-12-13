import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashPassword, needsRehash, verifyPassword } from '../src/identity/password';

describe('password hashing', () => {
  it('verifies the right password only, with a fresh salt each time', async () => {
    const a = await hashPassword('correct horse battery');
    const b = await hashPassword('correct horse battery');
    assert.notEqual(a, b);
    assert.ok(a.startsWith('scrypt$131072$8$1$'));
    assert.equal(await verifyPassword('correct horse battery', a), true);
    assert.equal(await verifyPassword('correct horse battery!', a), false);
    assert.equal(needsRehash(a), false);
  });

  it('rejects malformed hashes and flags weaker parameters for re-hashing', async () => {
    assert.equal(await verifyPassword('x', 'plain-text'), false);
    assert.equal(needsRehash('scrypt$16384$8$1$a$b'), true);
  });

  it('treats Unicode-equivalent passwords as the same (NFKC)', async () => {
    const h = await hashPassword('Café passphrase');
    assert.equal(await verifyPassword('Café passphrase', h), true);
  });
});
