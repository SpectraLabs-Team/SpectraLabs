import { NextRequest, NextResponse } from 'next/server';
import { requireWorkspace } from '@/lib/server/requireUser';

const SEC_HEADERS = {
  'User-Agent': 'SpectraLabs ops@spectralabs.in',
  Accept: 'application/json',
};

let tickerMapCache: Record<string, { cik: string; title: string }> | null = null;

async function getTickerMap(): Promise<Record<string, { cik: string; title: string }>> {
  if (tickerMapCache) return tickerMapCache;
  const res = await fetch('https://www.sec.gov/files/company_tickers.json', {
    headers: SEC_HEADERS,
    next: { revalidate: 86400 },
  });
  if (!res.ok) return {};
  const raw = await res.json();
  const map: Record<string, { cik: string; title: string }> = {};
  for (const entry of Object.values(raw || {}) as Array<{ cik_str: number; ticker: string; title: string }>) {
    if (entry?.ticker && entry?.cik_str) {
      map[entry.ticker.toUpperCase()] = {
        cik: String(entry.cik_str).padStart(10, '0'),
        title: entry.title,
      };
    }
  }
  tickerMapCache = map;
  return map;
}

function latestFact(usGaap: Record<string, any>, tags: string[], unit = 'USD'): { val: number; fy?: number; fp?: string; filed?: string } | null {
  for (const tag of tags) {
    const entries = usGaap?.[tag]?.units?.[unit];
    if (!Array.isArray(entries) || entries.length === 0) continue;
    const annualOrQ = entries.filter((e: any) => e.form === '10-K' || e.form === '10-Q');
    const pool = annualOrQ.length > 0 ? annualOrQ : entries;
    const sorted = [...pool].sort((a: any, b: any) => String(b.end || '').localeCompare(String(a.end || '')));
    if (sorted[0] && typeof sorted[0].val === 'number') {
      return { val: sorted[0].val, fy: sorted[0].fy, fp: sorted[0].fp, filed: sorted[0].filed };
    }
  }
  return null;
}

export async function GET(req: NextRequest) {
  const { res } = await requireWorkspace('viewer');
  if (res) return res;

  const symbol = (req.nextUrl.searchParams.get('symbol') || '').trim().toUpperCase();
  if (!symbol || symbol.includes('.')) {
    return NextResponse.json({ found: false });
  }

  try {
    const map = await getTickerMap();
    const info = map[symbol];
    if (!info) {
      return NextResponse.json({ found: false });
    }

    const factsRes = await fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${info.cik}.json`, {
      headers: SEC_HEADERS,
      next: { revalidate: 3600 },
    });
    if (!factsRes.ok) {
      return NextResponse.json({ found: false });
    }

    const factsData = await factsRes.json();
    const usGaap = factsData?.facts?.['us-gaap'] || {};

    const rev = latestFact(usGaap, [
      'RevenueFromContractWithCustomerExcludingAssessedTax',
      'Revenues',
      'SalesRevenueNet',
    ]);
    const netInc = latestFact(usGaap, ['NetIncomeLoss']);
    const assets = latestFact(usGaap, ['Assets']);
    const liab = latestFact(usGaap, ['Liabilities']);
    const equity = latestFact(usGaap, ['StockholdersEquity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest']);
    const ocf = latestFact(usGaap, ['NetCashProvidedByUsedInOperatingActivities']);
    const eps = latestFact(usGaap, ['EarningsPerShareDiluted', 'EarningsPerShareBasic'], 'USD/shares');

    if (!rev && !assets && !netInc) {
      return NextResponse.json({ found: false });
    }

    const fy = rev?.fy || assets?.fy || netInc?.fy;
    const fp = rev?.fp || assets?.fp || netInc?.fp;
    const filed = rev?.filed || assets?.filed || netInc?.filed;

    return NextResponse.json({
      found: true,
      symbol,
      cik: info.cik,
      name: info.title,
      period: fy && fp ? `${fy}-${fp}` : 'Latest SEC Filing',
      filed: filed || new Date().toISOString().slice(0, 10),
      revenue: rev?.val ?? null,
      net_income: netInc?.val ?? null,
      assets: assets?.val ?? null,
      liabilities: liab?.val ?? null,
      equity: equity?.val ?? null,
      operating_cash_flow: ocf?.val ?? null,
      eps: eps?.val ?? null,
    });
  } catch {
    return NextResponse.json({ found: false });
  }
}
