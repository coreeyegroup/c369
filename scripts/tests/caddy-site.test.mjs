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

  it('takes several addresses: moves the site to a new domain and keeps the old one as a redirect (0.25.0)', () => {
    const before = applySite(OTHER, 'c369.coreeye.in', SITE).text;
    const moved = 'linkup369.com {\n\treverse_proxy 127.0.0.1:3100\n}\n\nc369.coreeye.in, www.linkup369.com {\n\tredir https://linkup369.com{uri} 307\n}';
    const list = 'linkup369.com,c369.coreeye.in,www.linkup369.com';
    const { text } = applySite(before, list, moved);
    assert.ok(text.startsWith(OTHER));
    assert.equal(text.split(BEGIN).length, 2);
    assert.ok(!text.includes('c369.coreeye.in {\n\treverse_proxy'));
    assert.equal(applySite(text, list, moved).text, text);
    // A hand-written block holding only our own addresses is replaced; one shared with another site is refused.
    assert.equal(applySite('linkup369.com, www.linkup369.com {\n\trespond "x"\n}\n', list, moved).removedExisting, 1);
    assert.throws(() => applySite('www.linkup369.com, a.com {\n\trespond "x"\n}\n', list, moved), /www\.linkup369\.com shares a site block with a\.com/);
  });
});
