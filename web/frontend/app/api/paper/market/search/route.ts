import { NextRequest, NextResponse } from 'next/server';
import { requireWorkspace } from '@/lib/server/requireUser';

export interface SymbolSearchResult {
  symbol: string;
  name: string;
  exchange?: string;
  type?: string;
}

export async function GET(req: NextRequest) {
  const { res } = await requireWorkspace('viewer');
  if (res) return res;

  const q = (req.nextUrl.searchParams.get('q') || '').trim();
  if (q.length < 1) {
    return NextResponse.json({ results: [] });
  }

  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=20&newsCount=0&enableFuzzyQuery=true`;
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SpectraLabs/1.0)',
        Accept: 'application/json',
      },
      next: { revalidate: 60 },
    });

    if (!res.ok) {
      return NextResponse.json({ results: [] }, { status: 200 });
    }

    const data = await res.json();
    const quotes = Array.isArray(data?.quotes) ? data.quotes : [];
    const results: SymbolSearchResult[] = quotes
      .filter((item: any) => item?.symbol && (item?.quoteType === 'EQUITY' || item?.quoteType === 'ETF' || item?.quoteType === 'INDEX' || item?.quoteType === 'CRYPTOCURRENCY'))
      .slice(0, 20)
      .map((item: any) => ({
        symbol: String(item.symbol),
        name: String(item.shortname || item.longname || item.symbol),
        exchange: item.exchDisp || item.exchange || undefined,
        type: item.quoteType || undefined,
      }));

    return NextResponse.json({ results });
  } catch {
    return NextResponse.json({ results: [] }, { status: 200 });
  }
}
