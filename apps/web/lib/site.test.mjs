// Run by `npm test` (node --test). Imports the TypeScript source through Node's type stripping.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromSlug, isPlaceholder, pairs, real, slugOf, teamOf, withoutPlaceholders } from './site.ts';

test('placeholders and example addresses never reach the public', () => {
  assert.equal(isPlaceholder('[Placeholder] Registered company name'), true);
  assert.equal(isPlaceholder('grievance.placeholder@example.com'), true);
  assert.equal(isPlaceholder('help@linkup369.com'), false);
  assert.equal(real('[Placeholder] phone'), '');
  assert.equal(real('+91 80 1234 5678'), '+91 80 1234 5678');
});

test('a page body loses placeholder paragraphs and the headings left empty, keeping real text', () => {
  const legal = '[Placeholder] This text is a draft.\n\n## Use of this website\n\n[Placeholder] Terms of use.';
  assert.equal(withoutPlaceholders(legal), '');
  const refund = '[Placeholder] draft\n\n## The terms of your tour\n\nEach tour shows its terms.\n\n## Refunds\n\n[Placeholder] How refunds are paid.';
  assert.equal(withoutPlaceholders(refund), '## The terms of your tour\n\nEach tour shows its terms.');
  const help = '## Booking\n\n### Do I need an account?\n\nNo.';
  assert.equal(withoutPlaceholders(help), help);
});

test('setting lines, team lines and page addresses', () => {
  assert.equal(pairs(['India | Backwaters and forts', 'bad line']).get('india'), 'Backwaters and forts');
  assert.deepEqual(teamOf(['Asha Rao | Travel specialist, India | 6f1c1f6e-6f6a-4b8f-9b0a-1f2e3d4c5b6a', 'Ravi']), [
    { name: 'Asha Rao', role: 'Travel specialist, India', photo: '6f1c1f6e-6f6a-4b8f-9b0a-1f2e3d4c5b6a' },
    { name: 'Ravi', role: '', photo: '' },
  ]);
  assert.equal(slugOf('Middle East'), 'middle-east');
  assert.equal(slugOf('Adventure and treks'), 'adventure-and-treks');
  assert.equal(fromSlug('middle-east', ['India', 'Middle East']), 'Middle East');
  assert.equal(fromSlug('nowhere', ['India']), null);
});
