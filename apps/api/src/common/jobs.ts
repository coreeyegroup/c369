/**
 * Background jobs with a heartbeat (0.29.0, DEC-40). Every repeated job runs through every(), which records when it last
 * worked and its last error in job_run, so a job that stops silently is noticed (OpsService).
 * Must never: let a failing job stop the process, hide its error, or keep the process alive by itself.
 * Consumers: the sweeps in booking, payments, messages, programme, commission and finance services; OpsService.
 */
import type { Pool } from 'pg';

/** Jobs this process runs, with their interval in seconds. */
export const JOBS = new Map<string, number>();

export function every(pool: Pool, name: string, seconds: number, run: () => Promise<unknown>): NodeJS.Timeout {
  JOBS.set(name, seconds);
  const beat = (error: string | null) =>
    pool.query(
      error === null
        ? `INSERT INTO job_run (name, last_ok_at) VALUES ($1, now()) ON CONFLICT (name) DO UPDATE SET last_ok_at = now()`
        : `INSERT INTO job_run (name, last_error_at, last_error) VALUES ($1, now(), $2) ON CONFLICT (name) DO UPDATE SET last_error_at = now(), last_error = EXCLUDED.last_error`,
      error === null ? [name] : [name, error.slice(0, 500)],
    );
  const timer = setInterval(() => {
    run()
      .then(() => null, (e: Error) => {
        console.error(JSON.stringify({ level: 'error', msg: `${name} job failed`, error: e.message }));
        return e.message;
      })
      .then(beat)
      .catch(() => undefined); // the database is down: the heartbeat going old says so
  }, seconds * 1000);
  timer.unref();
  return timer;
}
