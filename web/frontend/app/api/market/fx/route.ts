import { NextResponse } from 'next/server';
import { clientIp, hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

// Fetch FX rates server-side and expose them same-origin. The client cannot call
// the provider directly: the Content-Security-Policy connect-src does not (and
// should not) list third-party FX hosts, so a browser fetch to the provider is
// blocked. Proxying here keeps the provider off the user's browser and the CSP
// tight, matching how the rest of the app sources market data.

const ALLOWED = new Set(['USD', 'INR', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'SGD', 'CHF', 'HKD', 'CNY']);
const CACHE_TTL_MS = 5 * 60_000;
const cache = new Map<string, { at: number; rate: number }>();

function clean(code: string | null, fallback: string): string {
  const c = (code || fallback).trim().toUpperCase();
  return ALLOWED.has(c) ? c : fallback;
}

export async function GET(req: Request): Promise<Response> {
  const ip = clientIp(req);
  const guard = await hit(`fx:ip:${ip}`, 120, 60_000);
  if (!guard.ok) return tooMany(guard.retryAfter, 'FX requests');

  const url = new URL(req.url);
  const from = clean(url.searchParams.get('from'), 'USD');
  const to = clean(url.searchParams.get('to'), 'INR');
  if (from === to) return NextResponse.json({ from, to, rate: 1, live: true });

  const key = `${from}:${to}`;
  const now = Date.now();
  const hitc = cache.get(key);
  if (hitc && now - hitc.at < CACHE_TTL_MS) {
    return NextResponse.json({ from, to, rate: hitc.rate, live: true });
  }

  try {
    const res = await fetch(`https://api.frankfurter.app/latest?from=${from}&to=${to}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`provider ${res.status}`);
    const data = (await res.json()) as { rates?: Record<string, number> };
    const rate = data.rates?.[to];
    if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
      throw new Error('no rate in response');
    }
    const rounded = Number(rate.toFixed(4));
    cache.set(key, { at: now, rate: rounded });
    return NextResponse.json({ from, to, rate: rounded, live: true });
  } catch {
    // Report unavailability honestly rather than inventing a rate; the client
    // keeps its own conservative default when live is false.
    return NextResponse.json({ from, to, rate: null, live: false }, { status: 200 });
  }
}
