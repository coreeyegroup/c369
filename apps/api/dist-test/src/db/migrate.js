"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * Command line: apply pending migrations, or report status with --status.
 * Why: deploy runs this before switching the release, so the new code never starts on an old schema.
 * Must never: print DATABASE_URL (it carries a password).
 * Usage: node apps/api/dist/db/migrate.js [--status]. Exit 1 on any failure.
 */
const pg_1 = require("pg");
const config_1 = require("../config");
const migrator_1 = require("./migrator");
async function main() {
    const cfg = (0, config_1.loadConfig)();
    if (!cfg.databaseUrl)
        throw new Error('DATABASE_URL is not set');
    const pool = new pg_1.Pool({ connectionString: cfg.databaseUrl, max: 1 });
    try {
        if (process.argv.includes('--status')) {
            const st = await (0, migrator_1.status)(pool, cfg.migrationsDir);
            console.log(JSON.stringify({ applied: st.applied.map((a) => a.id), pending: st.pending, edited: st.edited, unknown: st.unknown }, null, 2));
            return;
        }
        const done = await (0, migrator_1.migrate)(pool, cfg.migrationsDir, (l) => console.log(`[migrate] ${l}`));
        console.log(done.length ? `[migrate] applied ${done.length}: ${done.join(', ')}` : '[migrate] database is up to date');
    }
    finally {
        await pool.end();
    }
}
main().catch((err) => {
    console.error(`[migrate] ERROR: ${err.message}`);
    process.exit(1);
});
//# sourceMappingURL=migrate.js.map