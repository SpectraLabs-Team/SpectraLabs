import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { clientIp, hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

function publicOrigin(req: Request): string {
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || new URL(req.url).protocol.replace(':', '');
  const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host')?.split(',')[0]?.trim();
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

export async function GET(req: Request) {
  const limit = await hit(`google-oauth:start:${clientIp(req)}`, 30, 15 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfter, 'Google sign-in attempts');
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || new URL('/api/auth/google/callback', publicOrigin(req)).toString();
  if (!clientId) return NextResponse.json({ ok: false, error: 'Google sign-in is not configured.' }, { status: 503 });
  const state = crypto.randomBytes(32).toString('base64url');
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email profile');
  url.searchParams.set('state', state);
  const res = NextResponse.redirect(url);
  res.cookies.set('google_oauth_state', state, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 600, path: '/' });
  if (new URL(req.url).searchParams.get('termsAccepted') === '1') {
    res.cookies.set('google_terms_accepted', '1', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 600, path: '/' });
  }
  return res;
}
