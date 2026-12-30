import { NextResponse } from 'next/server';
import { query } from '@/lib/server/db';
import { requireUser } from '@/lib/server/requireUser';

export const dynamic = 'force-dynamic';

const VALID_KINDS = new Set(['credit', 'counterparty', 'spread']);

interface CreditBookRow {
  id: string;
  kind: string;
  name: string;
  payload_json: unknown;
  created_at: string;
  updated_at: string;
}

export async function GET(req: Request) {
  const { record, res } = await requireUser();
  if (res) return res;
  const { searchParams } = new URL(req.url);
  const kind = searchParams.get('kind');
  if (kind && !VALID_KINDS.has(kind)) {
    return NextResponse.json({ ok: false, error: 'Invalid book kind.' }, { status: 400 });
  }
  const rows = kind
    ? await query<CreditBookRow>(
        'SELECT id, kind, name, payload_json, created_at, updated_at FROM credit_books WHERE user_id = $1 AND kind = $2 ORDER BY updated_at DESC',
        [record.id, kind],
      )
    : await query<CreditBookRow>(
        'SELECT id, kind, name, payload_json, created_at, updated_at FROM credit_books WHERE user_id = $1 ORDER BY updated_at DESC',
        [record.id],
      );
  return NextResponse.json({ ok: true, books: rows });
}

export async function POST(req: Request) {
  const { record, res } = await requireUser();
  if (res) return res;
  try {
    const body = (await req.json()) as { kind?: unknown; name?: unknown; payload?: unknown };
    const kind = typeof body?.kind === 'string' ? body.kind : '';
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
    if (!VALID_KINDS.has(kind)) {
      return NextResponse.json({ ok: false, error: 'kind must be credit, counterparty, or spread.' }, { status: 400 });
    }
    if (!name) {
      return NextResponse.json({ ok: false, error: 'Book name is required.' }, { status: 400 });
    }
    if (body?.payload === undefined || body?.payload === null) {
      return NextResponse.json({ ok: false, error: 'Book payload is required.' }, { status: 400 });
    }
    const rows = await query<CreditBookRow>(
      `INSERT INTO credit_books (user_id, kind, name, payload_json)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (user_id, kind, name)
       DO UPDATE SET payload_json = EXCLUDED.payload_json, updated_at = now()
       RETURNING id, kind, name, payload_json, created_at, updated_at`,
      [record.id, kind, name, JSON.stringify(body.payload)],
    );
    return NextResponse.json({ ok: true, book: rows[0] });
  } catch {
    return NextResponse.json({ ok: false, error: 'Failed to save credit book.' }, { status: 400 });
  }
}
