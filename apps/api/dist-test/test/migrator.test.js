"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = require("node:test");
const migrator_1 = require("../src/db/migrator");
const helpers_1 = require("./helpers");
(0, node_test_1.describe)('migration files', () => {
    (0, node_test_1.it)('repository migrations are well named and uniquely numbered', () => {
        const files = (0, migrator_1.readMigrations)(helpers_1.MIGRATIONS);
        strict_1.default.ok(files.length >= 1);
        strict_1.default.equal(files[0].id, '0001_foundation');
    });
    (0, node_test_1.it)('rejects a badly named file and a duplicate number', () => {
        strict_1.default.throws(() => (0, migrator_1.readMigrations)((0, helpers_1.tempMigrations)({ '1_bad.sql': 'SELECT 1' })), /NNNN_lowercase_words/);
        strict_1.default.throws(() => (0, migrator_1.readMigrations)((0, helpers_1.tempMigrations)({ '0001_a.sql': '', '0001_b.sql': '' })), /share number 0001/);
    });
});
(0, node_test_1.describe)('migrate (PostgreSQL)', { skip: helpers_1.skipNoDb }, () => {
    (0, node_test_1.it)('applies the repository migrations once; a second run applies nothing', async () => {
        const pool = await (0, helpers_1.resetDb)();
        try {
            strict_1.default.deepEqual(await (0, migrator_1.migrate)(pool, helpers_1.MIGRATIONS), (0, migrator_1.readMigrations)(helpers_1.MIGRATIONS).map((f) => f.id));
            strict_1.default.deepEqual(await (0, migrator_1.migrate)(pool, helpers_1.MIGRATIONS), []);
            const st = await (0, migrator_1.status)(pool, helpers_1.MIGRATIONS);
            strict_1.default.deepEqual(st.pending, []);
        }
        finally {
            await pool.end();
        }
    });
    (0, node_test_1.it)('audit_event is append-only', async () => {
        const pool = await (0, helpers_1.resetDb)();
        try {
            await (0, migrator_1.migrate)(pool, helpers_1.MIGRATIONS);
            await pool.query(`INSERT INTO audit_event (actor_type, action, entity_type) VALUES ('system', 'test', 'demo')`);
            await strict_1.default.rejects(pool.query(`UPDATE audit_event SET action = 'changed'`), /append-only/);
            await strict_1.default.rejects(pool.query(`DELETE FROM audit_event`), /append-only/);
            await strict_1.default.rejects(pool.query(`TRUNCATE audit_event`), /append-only/);
            const { rows } = await pool.query('SELECT count(*)::int AS n FROM audit_event');
            strict_1.default.equal(rows[0].n, 1);
        }
        finally {
            await pool.end();
        }
    });
    (0, node_test_1.it)('a failing migration is rolled back and stops the run', async () => {
        const pool = await (0, helpers_1.resetDb)();
        const dir = (0, helpers_1.tempMigrations)({
            '0001_ok.sql': 'CREATE TABLE t1 (id int);',
            '0002_bad.sql': 'CREATE TABLE t2 (id int); SELECT * FROM missing_table;',
            '0003_later.sql': 'CREATE TABLE t3 (id int);',
        });
        try {
            await strict_1.default.rejects((0, migrator_1.migrate)(pool, dir), /0002_bad failed and was rolled back/);
            const { rows } = await pool.query(`SELECT to_regclass('t1') AS t1, to_regclass('t2') AS t2, to_regclass('t3') AS t3`);
            strict_1.default.deepEqual(rows[0], { t1: 't1', t2: null, t3: null });
            strict_1.default.deepEqual((await (0, migrator_1.status)(pool, dir)).pending, ['0002_bad', '0003_later']);
        }
        finally {
            await pool.end();
        }
    });
    (0, node_test_1.it)('refuses to run when an applied migration was edited', async () => {
        const pool = await (0, helpers_1.resetDb)();
        const dir = (0, helpers_1.tempMigrations)({ '0001_ok.sql': 'CREATE TABLE t1 (id int);' });
        try {
            await (0, migrator_1.migrate)(pool, dir);
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, '0001_ok.sql'), 'CREATE TABLE t1 (id bigint);');
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, '0002_next.sql'), 'CREATE TABLE t2 (id int);');
            await strict_1.default.rejects((0, migrator_1.migrate)(pool, dir), /edited after they ran: 0001_ok/);
            strict_1.default.deepEqual((await (0, migrator_1.status)(pool, dir)).edited, ['0001_ok']);
        }
        finally {
            await pool.end();
        }
    });
    (0, node_test_1.it)('two concurrent runs apply each migration exactly once', async () => {
        const pool = await (0, helpers_1.resetDb)();
        try {
            const [a, b] = await Promise.all([(0, migrator_1.migrate)(pool, helpers_1.MIGRATIONS), (0, migrator_1.migrate)(pool, helpers_1.MIGRATIONS)]);
            strict_1.default.equal(a.length + b.length, (0, migrator_1.readMigrations)(helpers_1.MIGRATIONS).length);
        }
        finally {
            await pool.end();
        }
    });
});
//# sourceMappingURL=migrator.test.js.map