import { NextResponse } from 'next/server';
import { clientIp, hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

export interface LandingQuoteItem {
  symbol: string;
  label: string;
  price: number;
  changePct: number;
  currency: 'INR' | 'USD' | 'INDEX';
  live: boolean;
}

const SYMBOLS: { query: string; symbol: string; label: string; currency: 'INR' | 'USD' | 'INDEX' }[] = [
  { query: '^NSEI', symbol: '^NSEI', label: 'NIFTY 50', currency: 'INDEX' },
  { query: '^GSPC', symbol: '^GSPC', label: 'S&P 500', currency: 'INDEX' },
  { query: 'AAPL', symbol: 'AAPL', label: 'AAPL', currency: 'USD' },
  { query: 'MSFT', symbol: 'MSFT', label: 'MSFT', currency: 'USD' },
  { query: 'GOOGL', symbol: 'GOOGL', label: 'GOOGL', currency: 'USD' },
  { query: 'NVDA', symbol: 'NVDA', label: 'NVDA', currency: 'USD' },
];

let cache: { at: number; quotes: LandingQuoteItem[]; live: boolean } | null = null;
const CACHE_TTL_MS = 60_000;

async function fetchYahooQuote(item: (typeof SYMBOLS)[number]): Promise<LandingQuoteItem | null> {
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(item.query)}?interval=1d&range=1d`,
      {
        headers: { 'User-Agent': 'SpectraLabs-Landing/1.0' },
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!res.ok) return null;
    const data = await res.json();
    const meta = data?.chart?.result?.[0]?.meta;
    const price = Number(meta?.regularMarketPrice);
    if (!Number.isFinite(price) || price <= 0) return null;

    const prevClose = Number(meta?.regularMarketPreviousClose ?? meta?.previousClose ?? meta?.chartPreviousClose ?? price);
    const changePct = prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : 0;

    return {
      symbol: item.symbol,
      label: item.label,
      price: Math.round(price * 100) / 100,
      changePct: Math.round(changePct * 100) / 100,
      currency: item.currency,
      live: true,
    };
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const limit = await hit(`landing-quotes:${clientIp(req)}`, 60, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfter, 'landing quotes requests');

  const now = Date.now();
  if (cache && now - cache.at < CACHE_TTL_MS) {
    return NextResponse.json({ ok: true, live: cache.live, quotes: cache.quotes, cached: true });
  }

  const results = await Promise.all(SYMBOLS.map(fetchYahooQuote));
  const liveQuotes = results.filter((q): q is LandingQuoteItem => q !== null);

  if (liveQuotes.length > 0) {
    cache = { at: now, quotes: liveQuotes, live: true };
    return NextResponse.json({ ok: true, live: true, quotes: liveQuotes, cached: false });
  }

  return NextResponse.json({ ok: true, live: false, quotes: [], cached: false });
}
