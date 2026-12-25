#!/usr/bin/env node
/**
 * Put the c369 site into a shared Caddyfile without touching any other site.
 * Why: the server already runs other sites (corei-os-mini…) through one /etc/caddy/Caddyfile. The c369 block lives
 *      between two marker lines; re-running replaces only that part. An older hand-written block for the same domain
 *      is removed (the caller keeps a backup), so Caddy never sees the domain twice.
 * Must never: change another site, or guess when the domain shares a block with other addresses (it refuses instead).
 * <domain> may be a comma-separated list (0.25.0): the site's own address first, then addresses that redirect to it.
 * Usage: node scripts/lib/caddy-site.mjs <current Caddyfile> <domain[,domain…]> <site block file>  → candidate on stdout.
 * Consumers: scripts/server-install.sh (which validates with `caddy validate` before reloading), scripts/tests.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BEGIN = '# >>> c369 managed site: edit deploy/Caddyfile in the c369 repository, not here >>>';
export const END = '# <<< c369 managed site <<<';

function hostOf(address) {
  return address.replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '').replace(/:\d+$/, '').toLowerCase();
}

/** Top-level blocks: { start, end (line indexes, inclusive), header }. */
export function topLevelBlocks(lines) {
  const blocks = [];
  let depth = 0;
  let current = null;
  lines.forEach((raw, i) => {
    const line = raw.replace(/(^|\s)#.*$/, '');
    if (depth === 0 && line.includes('{') && !current) current = { start: i, header: line.slice(0, line.indexOf('{')).trim() };
    for (const ch of line) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
    }
    if (depth < 0) throw new Error(`Unbalanced "}" on line ${i + 1}; no change made.`);
    if (current && depth === 0) {
      blocks.push({ ...current, end: i });
      current = null;
    }
  });
  if (depth !== 0) throw new Error('Unclosed "{" in the Caddyfile; no change made.');
  return blocks;
}

export function applySite(original, domain, block) {
  const want = new Set(domain.toLowerCase().split(',').filter(Boolean));
  const managed = `${BEGIN}\n${block.trim()}\n${END}\n`;
  let text = original.replace(/\r\n/g, '\n');
  const b = text.indexOf(BEGIN);
  const e = text.indexOf(END);
  if ((b === -1) !== (e === -1) || (b !== -1 && e < b)) throw new Error('Only one c369 marker line found; fix the Caddyfile by hand. No change made.');
  if (b !== -1) text = text.slice(0, b) + text.slice(e + END.length).replace(/^\n/, '');

  const lines = text.split('\n');
  const remove = [];
  for (const blk of topLevelBlocks(lines)) {
    const addresses = blk.header.split(/[\s,]+/).filter(Boolean);
    if (!addresses.some((a) => want.has(hostOf(a)))) continue;
    const others = addresses.filter((a) => !want.has(hostOf(a)));
    if (others.length) {
      throw new Error(`${addresses.find((a) => want.has(hostOf(a)))} shares a site block with ${others.join(', ')}; split it by hand. No change made.`);
    }
    remove.push(blk);
  }
  for (const blk of remove.reverse()) lines.splice(blk.start, blk.end - blk.start + 1);
  const rest = lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s*$/, '\n');
  return { text: `${rest}\n${managed}`, removedExisting: remove.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [file, domain, blockFile] = process.argv.slice(2);
  if (!file || !domain || !blockFile) {
    console.error('Usage: caddy-site.mjs <Caddyfile> <domain> <site block file>');
    process.exit(2);
  }
  try {
    const { text, removedExisting } = applySite(readFileSync(file, 'utf8'), domain, readFileSync(blockFile, 'utf8'));
    if (removedExisting) console.error(`note: replaced ${removedExisting} existing hand-written block(s) for ${domain}`);
    process.stdout.write(text);
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }
}
