import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BEGIN, END, applySite } from '../lib/caddy-site.mjs';

const SITE = 'c369.coreeye.in {\n\treverse_proxy 127.0.0.1:3100\n}';
const OTHER = '{\n\temail ops@example.com\n}\n\ncorei-os-mini.coreeye.in {\n\thandle {\n\t\ttry_files {path} /index.html\n\t}\n}\n';

describe('applySite', () => {
  it('appends the managed block and keeps other sites byte for byte', () => {
    const { text, removedExisting } = applySite(OTHER, 'c369.coreeye.in', SITE);
    assert.equal(removedExisting, 0);
    assert.ok(text.startsWith(OTHER));
    assert.ok(text.includes(`${BEGIN}\n${SITE}\n${END}\n`));
  });

  it('is idempotent: a second run gives the same file', () => {
    const once = applySite(OTHER, 'c369.coreeye.in', SITE).text;
    assert.equal(applySite(once, 'c369.coreeye.in', SITE).text, once);
  });

  it('replaces the managed block when the site changes', () => {
    const once = applySite(OTHER, 'c369.coreeye.in', SITE).text;
    const twice = applySite(once, 'c369.coreeye.in', SITE.replace('3100', '3200')).text;
    assert.ok(twice.includes('3200') && !twice.includes('3100'));
    assert.equal(twice.split(BEGIN).length, 2);
  });

  it('removes an older hand-written block for the same domain', () => {
    const old = `${OTHER}\nhttps://c369.coreeye.in {\n\troot * /var/www/c369\n\tfile_server\n}\n`;
    const { text, removedExisting } = applySite(old, 'c369.coreeye.in', SITE);
    assert.equal(removedExisting, 1);
    assert.ok(!text.includes('/var/www/c369'));
    assert.ok(text.includes('corei-os-mini.coreeye.in'));
  });

  it('refuses when the domain shares a block with another address', () => {
    const shared = 'a.coreeye.in, c369.coreeye.in {\n\trespond "hi"\n}\n';
    assert.throws(() => applySite(shared, 'c369.coreeye.in', SITE), /shares a site block/);
  });

  it('refuses an unbalanced file and a lone marker', () => {
    assert.throws(() => applySite('a.com {\n', 'c369.coreeye.in', SITE), /Unclosed/);
    assert.throws(() => applySite(`${BEGIN}\nx\n`, 'c369.coreeye.in', SITE), /Only one c369 marker/);
  });

  it('ignores braces in comments and does not match a longer domain', () => {
    const tricky = '# old { note\nwww.c369.coreeye.in {\n\trespond "x"\n}\n';
    const { text, removedExisting } = applySite(tricky, 'c369.coreeye.in', SITE);
    assert.equal(removedExisting, 0);
    assert.ok(text.includes('www.c369.coreeye.in'));
  });
});
