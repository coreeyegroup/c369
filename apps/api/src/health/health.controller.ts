/**
 * GET /api/health (liveness) and GET /api/ready (readiness).
 * Why: deploy, Caddy checks and monitoring need a cheap "process is up" answer and a separate
 *      "can serve traffic" answer (database reachable, no pending or edited migrations).
 * Must never: leak connection strings or stack traces; readiness answers 503 when not ready.
 * Dependencies: DatabaseService, migrator. Consumers: scripts/server-deploy.sh, scripts/smoke.mjs, web home page.
 */
import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { Health, Readiness } from '@c369/contracts';
import { CONFIG, Config } from '../config';
import { DatabaseService } from '../db/database.service';
import { Public } from '../identity/access.guard';
import { status } from '../db/migrator';

@Public()
@Controller()
export class HealthController {
  private readonly started = Date.now();

  constructor(
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(DatabaseService) private readonly db: DatabaseService,
  ) {}

  @Get('health')
  health(): Health {
    return {
      status: 'ok',
      service: 'c369-api',
      version: this.cfg.version,
      commit: this.cfg.commit,
      environment: this.cfg.env,
      time: new Date().toISOString(),
      uptimeSeconds: Math.floor((Date.now() - this.started) / 1000),
    };
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) res: Response): Promise<Readiness> {
    const database: Readiness['checks']['database'] = { ok: false };
    const migrations: Readiness['checks']['migrations'] = { ok: false, applied: 0, pending: [], latest: null };
    const t0 = performance.now();
    try {
      await this.db.pool.query('SELECT 1');
      database.ok = true;
      database.latencyMs = Math.round((performance.now() - t0) * 10) / 10;
      const st = await status(this.db.pool, this.cfg.migrationsDir);
      migrations.applied = st.applied.length;
      migrations.pending = st.pending;
      migrations.latest = st.applied.at(-1)?.id ?? null;
      migrations.ok = st.pending.length === 0 && st.edited.length === 0;
    } catch (err) {
      if (!database.ok) database.error = 'database unreachable';
      else migrations.pending = [`error: ${(err as Error).message.slice(0, 200)}`];
    }
    const ready = database.ok && migrations.ok;
    res.status(ready ? 200 : 503);
    return { status: ready ? 'ready' : 'not_ready', version: this.cfg.version, commit: this.cfg.commit, checks: { database, migrations } };
  }
}
