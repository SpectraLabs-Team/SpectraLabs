import { NextResponse } from 'next/server';
import { pool as getPool } from '@/lib/server/db';
import { getUserLearningOverview, sanitizeTimezone, SERVER_BADGE_CATALOG } from '@/lib/server/learningEngine';
import { requireUser } from '@/lib/server/requireUser';

export const dynamic = 'force-dynamic';

export async function GET() {
  const userRes = await requireUser();
  if (userRes.res) return userRes.res;

  const overview = await getUserLearningOverview(userRes.record.id);
  return NextResponse.json(
    {
      ok: true,
      ...overview,
      catalog: SERVER_BADGE_CATALOG,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function PATCH(req: Request) {
  const userRes = await requireUser();
  if (userRes.res) return userRes.res;

  let body: { timezone?: string } = {};
  try {
    body = (await req.json()) as { timezone?: string };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const tz = sanitizeTimezone(body.timezone);
  const pool = getPool();
  await pool.query(
    `INSERT INTO user_learning_streaks (user_id, timezone)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET timezone = EXCLUDED.timezone, updated_at = now()`,
    [userRes.record.id, tz],
  );

  const overview = await getUserLearningOverview(userRes.record.id);
  return NextResponse.json({ ok: true, timezone: tz, ...overview }, { headers: { 'Cache-Control': 'no-store' } });
}
