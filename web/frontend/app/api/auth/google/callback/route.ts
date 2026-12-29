import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createGoogleUser, findUser, findUserByIdentity, linkIdentity, twoFactorOn } from '@/lib/server/authStore';
import { startSession } from '@/lib/server/session';
import { clientIp, hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

function publicOrigin(req: Request): string {
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || new URL(req.url).protocol.replace(':', '');
  const host = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host')?.split(',')[0]?.trim();
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

export async function GET(req: Request) {
  const limit = await hit(`google-oauth:callback:${clientIp(req)}`, 30, 15 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfter, 'Google sign-in attempts');
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const jar = await cookies();
  const configuredRedirect = process.env.GOOGLE_REDIRECT_URI || new URL('/api/auth/google/callback', publicOrigin(req)).toString();
  const appOrigin = new URL(configuredRedirect).origin;
  if (!code || !state || state !== jar.get('google_oauth_state')?.value) return NextResponse.redirect(new URL('/?authError=google_state', appOrigin));
  jar.delete('google_oauth_state');
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = configuredRedirect;
  if (!clientId || !clientSecret) return NextResponse.redirect(new URL('/?authError=google_config', appOrigin));
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }) });
  if (!tokenRes.ok) return NextResponse.redirect(new URL('/?authError=google_token', appOrigin));
  const token = await tokenRes.json() as { access_token?: string };
  if (!token.access_token) return NextResponse.redirect(new URL('/?authError=google_token', appOrigin));
  const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: `Bearer ${token.access_token}` } });
  if (!profileRes.ok) return NextResponse.redirect(new URL('/?authError=google_profile', appOrigin));
  const profile = await profileRes.json() as { sub?: string; email?: string; email_verified?: boolean; name?: string };
  if (!profile.sub || !profile.email || profile.email_verified !== true) return NextResponse.redirect(new URL('/?authError=google_unverified', appOrigin));
  try {
    const linked = await findUserByIdentity('google', profile.sub);
    if (!linked) {
      const existingByEmail = await findUser(profile.email);
      // Prevent silent account-linking takeover of an existing 2FA-protected password account.
      if (existingByEmail && twoFactorOn(existingByEmail)) {
        return NextResponse.redirect(new URL('/?authError=google_link_required', appOrigin));
      }
    }
    const user = linked || await createGoogleUser(profile.email, profile.name || profile.email.split('@')[0], profile.sub);
    if (!linked) {
      await linkIdentity({ userId: user.id, provider: 'google', providerSubject: profile.sub, providerEmail: profile.email });
    }
    // Google OAuth already verifies identity; MathVest 2FA is enforced only on email+password sign-ins.
    await startSession(user, req);
    jar.delete('google_terms_accepted');
    jar.delete('google_2fa_pending');
    // New Google users must accept the current terms after Google verifies their identity,
    // then complete their profile before Studio/onboarding can appear.
    if (!linked) return NextResponse.redirect(new URL('/terms?google=1', appOrigin));
    return NextResponse.redirect(new URL('/studio', appOrigin));
  } catch (err) {
    console.error('[GOOGLE CALLBACK ERROR]', err);
    return NextResponse.redirect(new URL('/?authError=google_server', appOrigin));
  }
}