/**
 * One month's earnings as a CSV file (0.28.0, DEC-39). The API answers only for the signed-in Member, so anyone else, and a
 * month without earnings, gets 404.
 * Must never: be cached, or carry a customer's or another Member's name (the API sends neither).
 */
import { memberEarnings } from '../../../../lib/session';
import { earningsCsv } from '../../../../lib/my-space';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ month: string }> }): Promise<Response> {
  const { month } = await params;
  const data = /^\d{4}-\d{2}$/.test(month) ? await memberEarnings() : null;
  const csv = data && earningsCsv(data.months, month);
  if (!csv) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  return new Response(csv, {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="linkup369-earnings-${month}.csv"`, 'cache-control': 'private, no-store' },
  });
}
