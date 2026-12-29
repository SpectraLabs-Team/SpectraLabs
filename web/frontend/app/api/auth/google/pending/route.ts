import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { clientIp, hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

const COOKIE_NAME = 'google_2fa_pending';

/**
 * Returns metadata for a pending Google OAuth 2FA step (set by /api/auth/google/callback).
 * Never creates a session — verification still goes through POST /api/auth/login/verify.
 */
export async function GET(req: NextRequest) {
  const rl = await hit(`google_pending:${clientIp(req)}`, 30, 60_000);
  if (!rl.ok) return tooMany(rl.retryAfter);
  const jar = await cookies();
  const raw = jar.get(COOKIE_NAME)?.value;
  if (!raw) return NextResponse.json({ ok: false }, { status: 404 });
  try {
    const data = JSON.parse(raw) as { email?: string; method?: string; challenge?: string };
    if (typeof data.email !== 'string' || !data.email || (data.method !== 'totp' && data.method !== 'email')) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    return NextResponse.json({
      ok: true,
      email: data.email,
      method: data.method,
      challenge: typeof data.challenge === 'string' ? data.challenge : '',
    });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const rl = await hit(`google_pending:${clientIp(req)}`, 30, 60_000);
  if (!rl.ok) return tooMany(rl.retryAfter);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(COOKIE_NAME);
  return res;
}
