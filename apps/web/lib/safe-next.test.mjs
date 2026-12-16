// Run by `npm test` (node --test). Imports the TypeScript source through Node's type stripping.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { safeNext } from './safe-next.ts';

test('safeNext keeps same-site paths and refuses everything else', () => {
  assert.equal(safeNext('/account?tab=roles#x'), '/account?tab=roles#x');
  assert.equal(safeNext('/'), '/');
  for (const bad of [null, '', 'account', 'https://evil.example', '//evil.example', '/\\evil.example', '\\\\evil.example', 'javascript:alert(1)', '/\t/evil.example', '/.//evil.example', '/..//evil.example', '/a/..//evil.example', '/%2e//evil.example']) {
    assert.equal(safeNext(bad), '/dashboard', String(bad));
  }
});
