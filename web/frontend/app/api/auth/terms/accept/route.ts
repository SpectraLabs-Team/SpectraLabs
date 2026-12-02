import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { requireUser } from '@/lib/server/requireUser';

export const dynamic = 'force-dynamic';
const CURRENT_TERMS = '2026-11-30';

export async function POST(req: Request) {
  const { record, res } = await requireUser();
  if (res) return res;
  const body = await req.json().catch(() => ({}));
  if (body?.version !== CURRENT_TERMS) return NextResponse.json({ ok: false, error: 'Terms version is out of date.' }, { status: 400 });
  await query(`INSERT INTO terms_acceptances (user_id, terms_version, accepted_at, ip_address, user_agent)
    VALUES ($1, $2, now(), $3, $4) ON CONFLICT (user_id, terms_version) DO NOTHING`, [record.id, CURRENT_TERMS, req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || null, req.headers.get('user-agent')?.slice(0, 500) || null]);
  return NextResponse.json({ ok: true });
}
