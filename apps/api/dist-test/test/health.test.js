"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const contracts_1 = require("@c369/contracts");
const app_1 = require("../src/app");
const migrator_1 = require("../src/db/migrator");
const helpers_1 = require("./helpers");
async function start(cfg = (0, helpers_1.testConfig)()) {
    const app = await (0, app_1.createApp)(cfg);
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    const addr = app.getHttpServer().address();
    return { app, base: `http://127.0.0.1:${addr.port}` };
}
(0, node_test_1.describe)('health without a database', () => {
    let app;
    let base;
    (0, node_test_1.before)(async () => ({ app, base } = await start((0, helpers_1.testConfig)({ databaseUrl: 'postgresql://nobody:x@127.0.0.1:1/none' }))));
    (0, node_test_1.after)(() => app.close());
    (0, node_test_1.it)('GET /api/health answers ok and matches the contract', async () => {
        const res = await fetch(`${base}/api/health`);
        strict_1.default.equal(res.status, 200);
        const body = contracts_1.HealthSchema.parse(await res.json());
        strict_1.default.equal(body.version, '0.0.0-test');
        strict_1.default.ok(res.headers.get('x-request-id'));
        strict_1.default.equal(res.headers.get('x-powered-by'), null);
    });
    (0, node_test_1.it)('keeps a valid incoming request id and replaces an invalid one', async () => {
        const kept = await fetch(`${base}/api/health`, { headers: { 'x-request-id': 'abc-123' } });
        strict_1.default.equal(kept.headers.get('x-request-id'), 'abc-123');
        const replaced = await fetch(`${base}/api/health`, { headers: { 'x-request-id': 'bad id with spaces' } });
        strict_1.default.notEqual(replaced.headers.get('x-request-id'), 'bad id with spaces');
    });
    (0, node_test_1.it)('GET /api/ready answers 503 not_ready without leaking the connection string', async () => {
        const res = await fetch(`${base}/api/ready`);
        strict_1.default.equal(res.status, 503);
        const text = await res.text();
        strict_1.default.ok(!text.includes('nobody:x'));
        const body = contracts_1.ReadinessSchema.parse(JSON.parse(text));
        strict_1.default.equal(body.status, 'not_ready');
        strict_1.default.equal(body.checks.database.ok, false);
    });
    (0, node_test_1.it)('unknown routes answer 404', async () => {
        strict_1.default.equal((await fetch(`${base}/api/nope`)).status, 404);
    });
});
(0, node_test_1.describe)('readiness with PostgreSQL', { skip: helpers_1.skipNoDb }, () => {
    (0, node_test_1.it)('is not_ready with pending migrations, then ready after migrate', async () => {
        const pool = await (0, helpers_1.resetDb)();
        const { app, base } = await start();
        try {
            let res = await fetch(`${base}/api/ready`);
            strict_1.default.equal(res.status, 503);
            let body = contracts_1.ReadinessSchema.parse(await res.json());
            strict_1.default.equal(body.checks.database.ok, true);
            strict_1.default.ok(body.checks.migrations.pending.includes('0001_foundation'));
            await (0, migrator_1.migrate)(pool, helpers_1.MIGRATIONS);
            res = await fetch(`${base}/api/ready`);
            strict_1.default.equal(res.status, 200);
            body = contracts_1.ReadinessSchema.parse(await res.json());
            strict_1.default.equal(body.status, 'ready');
            strict_1.default.ok(body.checks.migrations.latest);
        }
        finally {
            await app.close();
            await pool.end();
        }
    });
});
//# sourceMappingURL=health.test.js.map