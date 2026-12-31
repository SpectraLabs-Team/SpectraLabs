import { NextResponse } from 'next/server';
import { getPublicBadgeByToken } from '@/lib/server/learningEngine';
import { clientIp, hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ token: string }> },
) {
  const rl = await hit(`badges:verify:${clientIp(req)}`, 60, 60_000);
  if (!rl.ok) return tooMany(rl.retryAfter);

  const { token } = await context.params;
  const result = await getPublicBadgeByToken(token);

  if (!result.found || result.revoked || !result.badge) {
    return NextResponse.json(
      { ok: false, verified: false, error: 'Badge verification not found or revoked.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      verified: true,
      issuer: 'MathVest',
      badge: {
        id: result.badge.id,
        title: result.badge.title,
        description: result.badge.description,
        category: result.badge.category,
        tier: result.badge.tier,
        criteriaLabel: result.badge.criteriaLabel,
      },
      earnedAt: result.earnedAt,
      displayName: result.displayName,
      shareToken: result.shareToken,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
