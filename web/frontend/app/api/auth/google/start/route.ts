import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limit = await hit(`google-oauth:start:${req.headers.get('x-forwarded-for') || 'unknown'}`, 30, 15 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfter, 'Google sign-in attempts');
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || new URL('/api/auth/google/callback', req.url).toString();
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
