import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { requireUser } from '@/lib/server/requireUser';
import { sealUserSecret } from '@/lib/server/vault';

export const dynamic = 'force-dynamic';

const text = (v: unknown, max: number) => typeof v === 'string' ? v.trim().slice(0, max) : '';

export async function GET() {
  const { record, res } = await requireUser();
  if (res) return res;
  const rows = await query<{ status: string; created_at: Date; updated_at: Date }>('SELECT status, created_at, updated_at FROM background_checks WHERE user_id = $1', [record.id]);
  return NextResponse.json({ ok: true, check: rows[0] ? { status: rows[0].status, createdAt: rows[0].created_at, updatedAt: rows[0].updated_at } : null });
}

export async function POST(req: Request) {
  const { record, res } = await requireUser();
  if (res) return res;
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || body.consent !== true) return NextResponse.json({ ok: false, error: 'Consent is required to collect background-check details.' }, { status: 400 });
  const payload = {
    legalName: text(body.legalName, 160),
    dateOfBirth: text(body.dateOfBirth, 10),
    address: text(body.address, 500),
    governmentId: text(body.governmentId, 120),
    consentedAt: new Date().toISOString(),
  };
  if (!payload.legalName || !payload.dateOfBirth || !payload.address || !payload.governmentId) return NextResponse.json({ ok: false, error: 'All requested details are required.' }, { status: 400 });
  const sealed = sealUserSecret(record.id, Buffer.from(JSON.stringify(payload), 'utf8'));
  await query(`INSERT INTO background_checks (user_id, payload, key_version) VALUES ($1, $2, $3)
    ON CONFLICT (user_id) DO UPDATE SET payload = EXCLUDED.payload, key_version = EXCLUDED.key_version, status = 'details_collected', updated_at = now()`, [record.id, sealed.ciphertext, sealed.version]);
  return NextResponse.json({ ok: true, status: 'details_collected' });
}
