import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import { HealthSchema, ReadinessSchema } from '@c369/contracts';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrator';
import { MIGRATIONS, resetDb, skipNoDb, testConfig } from './helpers';

async function start(cfg = testConfig()): Promise<{ app: INestApplication; base: string }> {
  const app = await createApp(cfg);
  app.useLogger(false);
  await app.listen(0, '127.0.0.1');
  const addr = app.getHttpServer().address();
  return { app, base: `http://127.0.0.1:${addr.port}` };
}

describe('health without a database', () => {
  let app: INestApplication;
  let base: string;
  before(async () => ({ app, base } = await start(testConfig({ databaseUrl: 'postgresql://nobody:x@127.0.0.1:1/none' }))));
  after(() => app.close());

  it('GET /api/health answers ok and matches the contract', async () => {
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 200);
    const body = HealthSchema.parse(await res.json());
    assert.equal(body.version, '0.0.0-test');
    assert.ok(res.headers.get('x-request-id'));
    assert.equal(res.headers.get('x-powered-by'), null);
  });

  it('keeps a valid incoming request id and replaces an invalid one', async () => {
    const kept = await fetch(`${base}/api/health`, { headers: { 'x-request-id': 'abc-123' } });
    assert.equal(kept.headers.get('x-request-id'), 'abc-123');
    const replaced = await fetch(`${base}/api/health`, { headers: { 'x-request-id': 'bad id with spaces' } });
    assert.notEqual(replaced.headers.get('x-request-id'), 'bad id with spaces');
  });

  it('GET /api/ready answers 503 not_ready without leaking the connection string', async () => {
    const res = await fetch(`${base}/api/ready`);
    assert.equal(res.status, 503);
    const text = await res.text();
    assert.ok(!text.includes('nobody:x'));
    const body = ReadinessSchema.parse(JSON.parse(text));
    assert.equal(body.status, 'not_ready');
    assert.equal(body.checks.database.ok, false);
  });

  it('unknown routes answer 404', async () => {
    assert.equal((await fetch(`${base}/api/nope`)).status, 404);
  });
});

describe('readiness with PostgreSQL', { skip: skipNoDb }, () => {
  it('is not_ready with pending migrations, then ready after migrate', async () => {
    const pool = await resetDb();
    const { app, base } = await start();
    try {
      let res = await fetch(`${base}/api/ready`);
      assert.equal(res.status, 503);
      let body = ReadinessSchema.parse(await res.json());
      assert.equal(body.checks.database.ok, true);
      assert.ok(body.checks.migrations.pending.includes('0001_foundation'));

      await migrate(pool, MIGRATIONS);
      res = await fetch(`${base}/api/ready`);
      assert.equal(res.status, 200);
      body = ReadinessSchema.parse(await res.json());
      assert.equal(body.status, 'ready');
      assert.ok(body.checks.migrations.latest);
    } finally {
      await app.close();
      await pool.end();
    }
  });
});
