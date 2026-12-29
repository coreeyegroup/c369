/**
 * One month's statement as a CSV file (0.27.0, DEC-38). The API answers only for the signed-in Member, so anyone else,
 * and a month without credited bookings, gets 404.
 * Must never: be cached, or carry a customer's name (the API sends initials).
 */
import { memberSales } from '../../../../lib/session';
import { statementCsv } from '../../../../lib/my-space';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ month: string }> }): Promise<Response> {
  const { month } = await params;
  const data = /^\d{4}-\d{2}$/.test(month) ? await memberSales() : null;
  const csv = data && statementCsv(data.sales, month);
  if (!csv) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  return new Response(csv, {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="linkup369-statement-${month}.csv"`, 'cache-control': 'private, no-store' },
  });
}
