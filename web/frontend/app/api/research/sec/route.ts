import { NextRequest, NextResponse } from 'next/server';
import { requireWorkspace } from '@/lib/server/requireUser';

const SEC_HEADERS = {
  'User-Agent': 'SpectraLabs ops@spectralabs.in',
  Accept: 'application/json',
};

let tickerMapCache: Record<string, { cik: string; title: string }> | null = null;
let yahooAuthCache: { cookie: string; crumb: string; expiresAt: number } | null = null;

async function getYahooAuth(): Promise<{ cookie: string; crumb: string } | null> {
  if (yahooAuthCache && Date.now() < yahooAuthCache.expiresAt) {
    return { cookie: yahooAuthCache.cookie, crumb: yahooAuthCache.crumb };
  }
  const initRes = await fetch('https://fc.yahoo.com', {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    redirect: 'manual',
  });
  const setCookie = initRes.headers.get('set-cookie') || '';
  const cookie = setCookie.split(';')[0];
  if (!cookie) return null;
  const crumbRes = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
    headers: { 'User-Agent': 'Mozilla/5.0', Cookie: cookie },
  });
  if (!crumbRes.ok) return null;
  const crumb = (await crumbRes.text()).trim();
  if (!crumb) return null;
  yahooAuthCache = { cookie, crumb, expiresAt: Date.now() + 30 * 60 * 1000 };
  return { cookie, crumb };
}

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
  if (!symbol) {
    return NextResponse.json({ found: false });
  }

  if (symbol.endsWith('.NS') || symbol.endsWith('.BO')) {
    try {
      const auth = await getYahooAuth();
      if (!auth) return NextResponse.json({ found: false });
      const yfRes = await fetch(
        `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=price,financialData,incomeStatementHistory,balanceSheetHistory,cashflowStatementHistory,defaultKeyStatistics&crumb=${encodeURIComponent(auth.crumb)}`,
        { headers: { 'User-Agent': 'Mozilla/5.0', Cookie: auth.cookie }, next: { revalidate: 3600 } }
      );
      if (!yfRes.ok) return NextResponse.json({ found: false });
      const yfData = await yfRes.json();
      const result = yfData?.quoteSummary?.result?.[0];
      if (!result) return NextResponse.json({ found: false });
      const price = result.price;
      const fin = result.financialData;
      const stats = result.defaultKeyStatistics;
      const income = result.incomeStatementHistory?.incomeStatementHistory?.[0];
      const bs = result.balanceSheetHistory?.balanceSheetStatements?.[0];
      const cf = result.cashflowStatementHistory?.cashflowStatements?.[0];
      const revenue = income?.totalRevenue?.raw ?? fin?.totalRevenue?.raw ?? null;
      const netIncome = income?.netIncome?.raw ?? null;
      const assets = bs?.totalAssets?.raw ?? null;
      if (revenue === null && assets === null && netIncome === null) {
        return NextResponse.json({ found: false });
      }
      const endFmt: string | undefined = income?.endDate?.fmt || bs?.endDate?.fmt;
      return NextResponse.json({
        found: true,
        symbol,
        cik: symbol.endsWith('.NS') ? 'NSE' : 'BSE',
        name: price?.longName || price?.shortName || symbol,
        period: endFmt ? `${endFmt.slice(0, 4)}-FY` : 'Latest NSE/BSE Filing',
        filed: endFmt || new Date().toISOString().slice(0, 10),
        revenue,
        net_income: netIncome,
        assets,
        liabilities: bs?.totalLiab?.raw ?? null,
        equity: bs?.totalStockholderEquity?.raw ?? null,
        operating_cash_flow: cf?.totalCashFromOperatingActivities?.raw ?? fin?.operatingCashflow?.raw ?? null,
        eps: stats?.trailingEps?.raw ?? null,
      });
    } catch {
      return NextResponse.json({ found: false });
    }
  }

  if (symbol.includes('.')) {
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
