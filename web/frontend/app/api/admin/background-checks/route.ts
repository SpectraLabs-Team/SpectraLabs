import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { requireAdmin, requireRecentAuth } from '@/lib/server/requireUser';
import { record as audit, requestMeta } from '@/lib/server/audit';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const { auth, res } = await requireAdmin();
  if (res) return res;
  const rows = await query<{ user_id: string; email: string; name: string; status: string; created_at: Date; updated_at: Date }>(`SELECT b.user_id, u.email, u.name, b.status, b.created_at, b.updated_at FROM background_checks b JOIN users u ON u.id = b.user_id ORDER BY b.updated_at DESC`);
  await audit({ action: 'admin.directory.viewed', actor: auth.user, details: { section: 'background_checks', count: rows.length } }, requestMeta(req));
  return NextResponse.json({ ok: true, checks: rows });
}

export async function PATCH(req: Request) {
  const { auth, res } = await requireAdmin();
  if (res) return res;
  const recent = requireRecentAuth(auth.session);
  if (recent) return recent;
  const body = await req.json().catch(() => null) as { userId?: string; status?: string } | null;
  if (!body?.userId || !['submitted', 'reviewing', 'complete'].includes(body.status || '')) return NextResponse.json({ ok: false, error: 'Invalid status update.' }, { status: 400 });
  await query(`UPDATE background_checks SET status = $2, updated_at = now() WHERE user_id = $1`, [body.userId, body.status]);
  await audit({ action: 'admin.user.viewed', actor: auth.user, target: { type: 'user', id: body.userId }, details: { section: 'background_check', status: body.status } }, requestMeta(req));
  return NextResponse.json({ ok: true });
}
