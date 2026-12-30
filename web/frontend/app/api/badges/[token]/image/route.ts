import { NextResponse } from 'next/server';
import { getPublicBadgeByToken } from '@/lib/server/learningEngine';
import { clientIp, hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function GET(
  req: Request,
  context: { params: Promise<{ token: string }> },
) {
  const rl = await hit(`badges:img:${clientIp(req)}`, 60, 60_000);
  if (!rl.ok) return tooMany(rl.retryAfter);

  const { token } = await context.params;
  const url = new URL(req.url);
  const square = url.searchParams.get('format') === 'square';
  const result = await getPublicBadgeByToken(token);

  if (!result.found || result.revoked || !result.badge) {
    return new NextResponse('Badge verification unavailable.', {
      status: 404,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const width = square ? 1080 : 1200;
  const height = square ? 1080 : 630;
  const earnedDate = result.earnedAt ? result.earnedAt.slice(0, 10) : '';
  const holderLine = result.displayName ? `Awarded to ${escapeXml(result.displayName)}` : 'Verified MathVest Learner';

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#F6FAF7"/>
  <rect x="36" y="36" width="${width - 72}" height="${height - 72}" rx="28" fill="#FFFFFF" stroke="#DDE5DF" stroke-width="2"/>
  <rect x="72" y="72" width="220" height="36" rx="18" fill="#ECFDF5" stroke="#A7F3D0"/>
  <text x="182" y="95" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, monospace" font-size="14" font-weight="700" fill="#065F46">MATHVEST VERIFIED</text>
  <text x="${width - 72}" y="96" text-anchor="end" font-family="ui-monospace, SFMono-Regular, monospace" font-size="14" fill="#64748B">${escapeXml(result.badge.category.toUpperCase())} · ${escapeXml(result.badge.tier.toUpperCase())}</text>

  <circle cx="132" cy="${square ? 240 : 210}" r="48" fill="#064E3B"/>
  <path d="M112 ${square ? 240 : 210} l14 14 l26 -28" fill="none" stroke="#34D399" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>

  <text x="208" y="${square ? 228 : 198}" font-family="system-ui, -apple-system, sans-serif" font-size="${square ? 44 : 46}" font-weight="800" fill="#0F172A">${escapeXml(result.badge.title)}</text>
  <text x="208" y="${square ? 272 : 242}" font-family="system-ui, -apple-system, sans-serif" font-size="22" fill="#475569">${holderLine}</text>

  <text x="72" y="${square ? 370 : 340}" font-family="system-ui, -apple-system, sans-serif" font-size="24" fill="#334155">${escapeXml(result.badge.description)}</text>
  <text x="72" y="${square ? 420 : 388}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="16" fill="#065F46">Criteria: ${escapeXml(result.badge.criteriaLabel)}</text>

  <line x1="72" y1="${height - 140}" x2="${width - 72}" y2="${height - 140}" stroke="#E2E8F0" stroke-width="1.5"/>
  <text x="72" y="${height - 96}" font-family="ui-monospace, SFMono-Regular, monospace" font-size="15" fill="#64748B">Issued by MathVest · ${escapeXml(earnedDate)}</text>
  <text x="${width - 72}" y="${height - 96}" text-anchor="end" font-family="ui-monospace, SFMono-Regular, monospace" font-size="14" fill="#065F46">ID: ${escapeXml(token.slice(0, 14))}…</text>
</svg>`;

  return new NextResponse(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
