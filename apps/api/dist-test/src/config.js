"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CONFIG = void 0;
exports.findRoot = findRoot;
exports.loadConfig = loadConfig;
/**
 * Runtime configuration and release identity.
 * Why: one place reads the environment, so every module sees the same values and tests can override them.
 * Must never: log or return secrets (DATABASE_URL holds a password).
 * Dependencies: process.env, the VERSION and RELEASE files at the repository (or release) root.
 * Consumers: main.ts, health controller, database service, migration CLI.
 */
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
/** The repository or release root: the nearest parent folder holding VERSION. */
function findRoot(start = __dirname) {
    let dir = (0, node_path_1.resolve)(start);
    for (;;) {
        if ((0, node_fs_1.existsSync)((0, node_path_1.join)(dir, 'VERSION')))
            return dir;
        const parent = (0, node_path_1.dirname)(dir);
        if (parent === dir)
            throw new Error(`VERSION file not found above ${start}`);
        dir = parent;
    }
}
function readTrimmed(path) {
    return (0, node_fs_1.existsSync)(path) ? (0, node_fs_1.readFileSync)(path, 'utf8').trim() : undefined;
}
/** RELEASE is written by scripts/server-deploy.sh: "commit=<sha>" lines. Absent in development. */
function releaseCommit(root) {
    const text = readTrimmed((0, node_path_1.join)(root, 'RELEASE'));
    const match = text?.match(/^commit=(\S+)$/m);
    return process.env.GIT_COMMIT || match?.[1] || 'development';
}
function loadConfig(overrides = {}) {
    const root = findRoot();
    const port = Number(process.env.API_PORT ?? 4100);
    if (!Number.isInteger(port) || port <= 0 || port > 65535)
        throw new Error(`API_PORT is not a valid port: ${process.env.API_PORT}`);
    return {
        env: process.env.APP_ENV ?? 'development',
        host: process.env.API_HOST ?? '127.0.0.1',
        port,
        databaseUrl: process.env.DATABASE_URL ?? '',
        migrationsDir: process.env.MIGRATIONS_DIR ?? (0, node_path_1.join)(root, 'db', 'migrations'),
        version: readTrimmed((0, node_path_1.join)(root, 'VERSION')) ?? '0.0.0',
        commit: releaseCommit(root),
        ...overrides,
    };
}
exports.CONFIG = Symbol('CONFIG');
//# sourceMappingURL=config.js.map