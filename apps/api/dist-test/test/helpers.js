"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MIGRATIONS = exports.skipNoDb = exports.TEST_DB = void 0;
exports.resetDb = resetDb;
exports.tempMigrations = tempMigrations;
exports.testConfig = testConfig;
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const pg_1 = require("pg");
const config_1 = require("../src/config");
exports.TEST_DB = process.env.TEST_DATABASE_URL ?? '';
exports.skipNoDb = exports.TEST_DB ? false : 'TEST_DATABASE_URL is not set';
exports.MIGRATIONS = (0, node_path_1.join)((0, config_1.findRoot)(), 'db', 'migrations');
/** Wipes the test database (it must be a dedicated test database). */
async function resetDb() {
    if (!/test/i.test(exports.TEST_DB))
        throw new Error('TEST_DATABASE_URL must name a test database (contain "test")');
    const pool = new pg_1.Pool({ connectionString: exports.TEST_DB, max: 2 });
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    return pool;
}
function tempMigrations(files) {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'c369-mig-'));
    for (const [name, sql] of Object.entries(files))
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, name), sql);
    return dir;
}
function testConfig(overrides = {}) {
    return { env: 'test', host: '127.0.0.1', port: 0, databaseUrl: exports.TEST_DB, migrationsDir: exports.MIGRATIONS, version: '0.0.0-test', commit: 'test', ...overrides };
}
//# sourceMappingURL=helpers.js.map