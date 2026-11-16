import { NextResponse, type NextRequest } from 'next/server';
import { query } from '@/lib/server/db';
import { record as audit, requestMeta } from '@/lib/server/audit';
import { requireAdmin, requireRecentAuth } from '@/lib/server/requireUser';

export const dynamic = 'force-dynamic';

interface AdminUserRow {
  id: string;
  email: string;
  name: string | null;
  two_factor: boolean;
  created_at: Date;
  last_login_at: Date | null;
}

interface LastReviewRow {
  occurred_at: Date;
  details: {
    operator?: string;
    quarter?: string;
    decision?: string;
    notes?: string;
    count?: number;
    admins?: string[];
  };
}

/**
 * Platform Admin Access Review (M31 Task 10).
 * Facilitates quarterly access certification of all users with platform admin privileges.
 */
export async function GET() {
  const { res } = await requireAdmin();
  if (res) return res;

  const admins = await query<AdminUserRow>(
    `SELECT u.id, u.email, u.name, u.two_factor, u.created_at,
            (SELECT max(s.created_at) FROM sessions s WHERE s.user_id = u.id) AS last_login_at
     FROM users u
     WHERE u.platform_role = 'admin'
     ORDER BY u.created_at ASC`
  );

  const [lastReview] = await query<LastReviewRow>(
    `SELECT occurred_at, details
     FROM audit_events
     WHERE action = 'admin.access_review'
     ORDER BY occurred_at DESC
     LIMIT 1`
  );

  const currentQuarter = `${new Date().getUTCFullYear()}-Q${Math.floor(new Date().getUTCMonth() / 3) + 1}`;

  return NextResponse.json(
    {
      ok: true,
      currentQuarter,
      admins,
      lastReview: lastReview
        ? {
            reviewedAt: lastReview.occurred_at,
            details: lastReview.details,
          }
        : null,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

/**
 * Certify admin access review.
 */
export async function POST(req: NextRequest) {
  const { auth, res } = await requireAdmin();
  if (res) return res;

  const stepUp = requireRecentAuth(auth.session);
  if (stepUp) return stepUp;

  const body = await req.json().catch(() => ({}));
  const notes = typeof body.notes === 'string' ? body.notes.slice(0, 500) : '';
  const quarter = typeof body.quarter === 'string' ? body.quarter : `${new Date().getUTCFullYear()}-Q${Math.floor(new Date().getUTCMonth() / 3) + 1}`;

  const admins = await query<{ email: string }>(
    `SELECT email FROM users WHERE platform_role = 'admin' ORDER BY email ASC`
  );

  await audit(
    {
      action: 'admin.access_review',
      actor: auth.user,
      details: {
        quarter,
        notes,
        count: admins.length,
        admins: admins.map((a) => a.email),
        certifiedAt: new Date().toISOString(),
      },
    },
    requestMeta(req)
  );

  return NextResponse.json({
    ok: true,
    message: `Admin access review certified for ${quarter}.`,
  });
}
