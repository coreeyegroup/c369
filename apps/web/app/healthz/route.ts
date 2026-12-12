/** GET /healthz: the web process is up (used by deploy health checks). Never calls the API or the database. */
import { webRelease } from '../../lib/release';

export const dynamic = 'force-dynamic';

export function GET(): Response {
  return Response.json({ status: 'ok', service: 'c369-web', ...webRelease() }, { headers: { 'cache-control': 'no-store' } });
}
