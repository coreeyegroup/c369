#!/usr/bin/env node
/**
 * Smoke test of a running system: web up, home page renders, API alive, API ready (database + migrations).
 * Usage:
 *   node scripts/smoke.mjs https://linkup369.com            # through Caddy (one address)
 *   node scripts/smoke.mjs --web http://127.0.0.1:3100 --api http://127.0.0.1:4100 [--commit <sha>] [--wait 60]
 * --commit: also require both web and API to report this commit (proves the new release is the one answering).
 * --wait:   keep retrying for this many seconds before failing (services starting up).
 * The home page is recognised by its word mark, not by the business name: the Owner can change that name in Website
 * settings, and a rename must never make a healthy release look broken (0.25.0).
 * Must never: change anything; it only sends GET requests.
 */
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const single = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
const web = (opt('web') ?? single ?? 'http://127.0.0.1:3100').replace(/\/$/, '');
const api = (opt('api') ?? single ?? 'http://127.0.0.1:4100').replace(/\/$/, '');
const commit = opt('commit');
const waitSeconds = Number(opt('wait') ?? 0);

async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { 'user-agent': 'c369-smoke' } });
  const text = await res.text();
  return { status: res.status, text };
}

async function checks() {
  const out = [];
  const add = (ok, label, detail) => out.push({ ok, label, detail });
  const sameCommit = (c) => !commit || (c && commit.startsWith(c.slice(0, 7)));
  try {
    const r = await get(`${web}/healthz`);
    const body = r.status === 200 ? JSON.parse(r.text) : {};
    add(r.status === 200 && sameCommit(body.commit), 'web /healthz', `${r.status} v${body.version ?? '?'} ${body.commit ?? ''}`.trim());
  } catch (e) {
    add(false, 'web /healthz', e.message);
  }
  try {
    const r = await get(`${web}/`);
    add(r.status === 200 && r.text.includes('wordmark'), 'web home page', `${r.status}`);
  } catch (e) {
    add(false, 'web home page', e.message);
  }
  try {
    const r = await get(`${api}/api/health`);
    const body = r.status === 200 ? JSON.parse(r.text) : {};
    add(r.status === 200 && body.status === 'ok' && sameCommit(body.commit), 'api /api/health', `${r.status} v${body.version ?? '?'} ${body.commit ?? ''}`.trim());
  } catch (e) {
    add(false, 'api /api/health', e.message);
  }
  try {
    const r = await get(`${api}/api/ready`);
    const body = JSON.parse(r.text);
    const m = body.checks?.migrations;
    add(r.status === 200 && body.status === 'ready', 'api /api/ready', `${r.status} db=${body.checks?.database?.ok} schema=${m?.latest ?? 'none'}${m?.pending?.length ? ` pending=${m.pending.join(',')}` : ''}`);
  } catch (e) {
    add(false, 'api /api/ready', e.message);
  }
  return out;
}

const deadline = Date.now() + waitSeconds * 1000;
let result;
for (;;) {
  result = await checks();
  if (result.every((c) => c.ok) || Date.now() >= deadline) break;
  await new Promise((r) => setTimeout(r, 2000));
}
for (const c of result) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.label.padEnd(16)} ${c.detail}`);
process.exit(result.every((c) => c.ok) ? 0 : 1);
