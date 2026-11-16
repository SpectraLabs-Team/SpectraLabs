import { NextResponse, type NextRequest } from 'next/server';
import { query } from '@/lib/server/db';
import { requireAdmin } from '@/lib/server/requireUser';

export const dynamic = 'force-dynamic';

export interface AdminFailedAlertItem {
  id: string;
  event_id: string;
  user_id: string;
  user_email: string;
  channel: string;
  status: string;
  attempts: number;
  kind: string;
  title: string;
  last_error: string | null;
  created_at: Date;
  sent_at: Date | null;
}

/** Lists failed alert deliveries across the platform (M27 Task 13). Admins only. */
export async function GET(req: NextRequest) {
  const { res } = await requireAdmin();
  if (res) return res;

  const url = new URL(req.url);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 50)));
  const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));

  try {
    const totalRows = await query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM alert_deliveries WHERE status = 'failed'`,
    );
    const total = Number(totalRows[0]?.count || 0);

    const failed = await query<AdminFailedAlertItem>(
      `SELECT d.id, d.event_id, d.user_id, u.email AS user_email, d.channel, d.status, d.attempts,
              e.kind, e.title, d.last_error, d.created_at, d.sent_at
         FROM alert_deliveries d
         JOIN alert_events e ON e.id = d.event_id
         JOIN users u ON u.id = d.user_id
        WHERE d.status = 'failed'
        ORDER BY d.created_at DESC
        LIMIT $1 OFFSET $2`,
      [limit, offset],
    );

    return NextResponse.json(
      { ok: true, failed, total, limit, offset },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === '42P01') {
      // Table doesn't exist yet in standalone test environment
      return NextResponse.json(
        { ok: true, failed: [], total: 0, limit, offset },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }
    throw err;
  }
}
