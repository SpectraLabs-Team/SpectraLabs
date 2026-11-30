import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createGoogleUser, findUserByIdentity, linkIdentity } from '@/lib/server/authStore';
import { startSession } from '@/lib/server/session';
import { hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const limit = await hit(`google-oauth:callback:${req.headers.get('x-forwarded-for') || 'unknown'}`, 30, 15 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfter, 'Google sign-in attempts');
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const jar = await cookies();
  if (!code || !state || state !== jar.get('google_oauth_state')?.value) return NextResponse.redirect(new URL('/?authError=google_state', req.url));
  jar.delete('google_oauth_state');
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI || new URL('/api/auth/google/callback', req.url).toString();
  if (!clientId || !clientSecret) return NextResponse.redirect(new URL('/?authError=google_config', req.url));
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }) });
  if (!tokenRes.ok) return NextResponse.redirect(new URL('/?authError=google_token', req.url));
  const token = await tokenRes.json() as { access_token?: string };
  if (!token.access_token) return NextResponse.redirect(new URL('/?authError=google_token', req.url));
  const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: `Bearer ${token.access_token}` } });
  if (!profileRes.ok) return NextResponse.redirect(new URL('/?authError=google_profile', req.url));
  const profile = await profileRes.json() as { sub?: string; email?: string; email_verified?: boolean; name?: string };
  if (!profile.sub || !profile.email || profile.email_verified !== true) return NextResponse.redirect(new URL('/?authError=google_unverified', req.url));
  try {
    const linked = await findUserByIdentity('google', profile.sub);
    if (!linked && jar.get('google_terms_accepted')?.value !== '1') return NextResponse.redirect(new URL('/terms?google=1', req.url));
    jar.delete('google_terms_accepted');
    const user = linked || await createGoogleUser(profile.email, profile.name || profile.email.split('@')[0], profile.sub);
    await linkIdentity({ userId: user.id, provider: 'google', providerSubject: profile.sub, providerEmail: profile.email });
    await startSession(user, req);
    return NextResponse.redirect(new URL('/studio', req.url));
  } catch (err) {
    console.error('[GOOGLE CALLBACK ERROR]', err);
    return NextResponse.redirect(new URL('/?authError=google_server', req.url));
  }
}
