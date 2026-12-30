import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { pool as getPool } from '@/lib/server/db';
import { BADGE_BY_ID } from '@/lib/server/learningEngine';
import { requireUser } from '@/lib/server/requireUser';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ badgeId: string }> },
) {
  const userRes = await requireUser();
  if (userRes.res) return userRes.res;

  const { badgeId } = await context.params;
  if (!BADGE_BY_ID.has(badgeId)) {
    return NextResponse.json({ ok: false, error: 'Unknown badge ID.' }, { status: 404 });
  }

  let body: { isPublic?: boolean; showDisplayName?: boolean; rotateShareToken?: boolean } = {};
  try {
    body = (await req.json()) as {
      isPublic?: boolean;
      showDisplayName?: boolean;
      rotateShareToken?: boolean;
    };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const pool = getPool();
  const nextToken = body.rotateShareToken ? crypto.randomBytes(18).toString('base64url') : null;

  const res = await pool.query<{
    badge_id: string;
    share_token: string;
    is_public: boolean;
    show_display_name: boolean;
    earned_at: Date;
    revoked_at: Date | null;
  }>(
    `UPDATE user_achievements
        SET is_public = COALESCE($3, is_public),
            show_display_name = COALESCE($4, show_display_name),
            share_token = COALESCE($5, share_token),
            revoked_at = CASE
              WHEN $3 IS FALSE THEN now()
              WHEN $3 IS TRUE THEN NULL
              ELSE revoked_at
            END
      WHERE user_id = $1 AND badge_id = $2
      RETURNING badge_id, share_token, is_public, show_display_name, earned_at, revoked_at`,
    [
      userRes.record.id,
      badgeId,
      typeof body.isPublic === 'boolean' ? body.isPublic : null,
      typeof body.showDisplayName === 'boolean' ? body.showDisplayName : null,
      nextToken,
    ],
  );

  const row = res.rows[0];
  if (!row) {
    return NextResponse.json({ ok: false, error: 'Achievement not earned by user.' }, { status: 404 });
  }

  return NextResponse.json(
    {
      ok: true,
      achievement: {
        badgeId: row.badge_id,
        shareToken: row.share_token,
        isPublic: row.is_public,
        showDisplayName: row.show_display_name,
        earnedAt: row.earned_at.toISOString(),
        revokedAt: row.revoked_at ? row.revoked_at.toISOString() : null,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
