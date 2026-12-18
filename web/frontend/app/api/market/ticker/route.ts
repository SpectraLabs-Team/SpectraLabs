import { NextResponse } from 'next/server';
import { clientIp, hit, tooMany } from '@/lib/server/rateLimit';

const SYMBOLS = [
  { query: '^NSEI', sym: 'NIFTY 50', prefix: '' },
  { query: '^GSPC', sym: 'S&P 500', prefix: '' },
  { query: 'AAPL', sym: 'AAPL', prefix: '$' },
  { query: 'MSFT', sym: 'MSFT', prefix: '$' },
  { query: 'GOOGL', sym: 'GOOGL', prefix: '$' },
];

export async function GET(req: Request) {
  const limit = await hit(`market-ticker:${clientIp(req)}`, 60, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfter, 'market ticker');
  const items = await Promise.all(
    SYMBOLS.map(async (t) => {
      try {
        const res = await fetch(
          `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(t.query)}?range=2d&interval=1d`,
          {
            headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
            next: { revalidate: 60 },
          }
        );
        if (!res.ok) return null;
        const data = await res.json();
        const meta = data?.chart?.result?.[0]?.meta;
        const px = Number(meta?.regularMarketPrice ?? 0);
        const prev = Number(meta?.chartPreviousClose ?? meta?.previousClose ?? 0);
        if (!Number.isFinite(px) || px <= 0) return null;
        const pct = prev > 0 ? ((px - prev) / prev) * 100 : 0;
        const up = pct >= 0;
        return {
          sym: t.sym,
          price: `${t.prefix}${px.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          delta: `${up ? '+' : ''}${pct.toFixed(2)}%`,
          up,
        };
      } catch {
        return null;
      }
    })
  );

  return NextResponse.json({ items: items.filter(Boolean) });
}
