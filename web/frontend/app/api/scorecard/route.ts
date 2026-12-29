import { NextResponse } from 'next/server';
import { clientIp, hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 256 * 1024;
const ENGINE_URL = (process.env.ENGINE_URL || process.env.NEXT_PUBLIC_ENGINE_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');

/** Public unauthenticated proxy to the Rust M50 Overfitting Scorecard endpoint. */
export async function POST(req: Request) {
  const limit = await hit(`scorecard:${clientIp(req)}`, 60, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfter, 'scorecard requests');

  try {
    const declared = Number(req.headers.get('content-length') || 0);
    if (declared > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Request payload too large.' }, { status: 413 });
    }
    const rawBody = await req.text();
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'Request payload too large.' }, { status: 413 });
    }
    let body: unknown;
    try { body = JSON.parse(rawBody); } catch { body = null; }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const resp = await fetch(`${ENGINE_URL}/api/v1/public/scorecard/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });

    const data = await resp.json().catch(() => ({ error: 'Invalid engine response.' }));
    return NextResponse.json(data, { status: resp.status });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Engine unavailable';
    return NextResponse.json({ error: `Could not reach scoring engine: ${msg}` }, { status: 502 });
  }
}
