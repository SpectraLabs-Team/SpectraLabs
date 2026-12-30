/**
 * Server-side Live Market Intelligence & Catalyst Evidence Engine (Phases 2 & 3).
 *
 * Strictly separates verified market quotes, timestamps, deduplicated news records,
 * peer/sector comparisons, and benchmark indices from AI-generated interpretation.
 * Never fabricates missing prices, delayed quotes, or stale headlines as current.
 */

export interface StructuredQuote {
  symbol: string;
  price: number | null;
  previousClose: number | null;
  change: number | null;
  changePct: number | null;
  volume: number | null;
  avgVolume: number | null;
  relativeVolume: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  currency: string | null;
  marketState: string;
  quoteTimestamp: string | null;
  retrievedAt: string;
  provider: string;
  freshness: 'live' | 'delayed' | 'closed' | 'unavailable';
  status: 'ok' | 'unavailable';
  error?: string;
}

export interface StructuredNewsItem {
  headline: string;
  publisher: string;
  url: string;
  publishedAt: string | null;
  retrievedAt: string;
  relatedTicker: string;
  isRecent24h: boolean;
  sourceReliability: 'established_financial' | 'aggregator_or_wire' | 'unknown';
}

export interface StructuredMacroSeries {
  id: 'DGS2' | 'DGS10' | 'FEDFUNDS' | 'BAMLC0A0CM' | 'BAMLH0A0HYM2';
  label: string;
  value: number | null;
  unit: '%' | 'bps';
  observationDate: string | null;
  retrievedAt: string;
  source: string;
  status: 'ok' | 'unavailable';
}

export interface StructuredMacroSnapshot {
  provider: string;
  attribution: string;
  termsUrl: string;
  series: StructuredMacroSeries[];
  slope2s10sBps: number | null;
  retrievedAt: string;
  status: 'ok' | 'unavailable';
  limitation?: string;
}

export interface CatalystEvidence {
  isMarketQuery: boolean;
  isMacroQuery: boolean;
  targetSymbols: string[];
  quotes: StructuredQuote[];
  peerQuotes: StructuredQuote[];
  benchmarkQuote: StructuredQuote | null;
  news: StructuredNewsItem[];
  oldNewsFilteredCount: number;
  macro: StructuredMacroSnapshot | null;
  catalystAssessment:
    | 'company_news_present'
    | 'sector_or_market_aligned'
    | 'no_identifiable_catalyst'
    | 'market_data_unavailable';
  limitations: string[];
}

const VALID_TICKER_RE = /^[A-Z0-9^][A-Z0-9.-]{0,14}$/;
const FETCH_TIMEOUT_MS = 6_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const WELL_KNOWN_ALIASES: Record<string, string> = {
  nvidia: 'NVDA',
  apple: 'AAPL',
  microsoft: 'MSFT',
  alphabet: 'GOOGL',
  google: 'GOOGL',
  amazon: 'AMZN',
  meta: 'META',
  tesla: 'TSLA',
  broadcom: 'AVGO',
  amd: 'AMD',
  reliance: 'RELIANCE.NS',
  tcs: 'TCS.NS',
  infosys: 'INFY.NS',
  hdfc: 'HDFCBANK.NS',
  icici: 'ICICIBANK.NS',
};

const STOPWORDS = new Set([
  'I', 'A', 'THE', 'IS', 'IT', 'IN', 'ON', 'AT', 'TO', 'OF', 'OR', 'AN', 'AND', 'ARE',
  'WHY', 'WHAT', 'HOW', 'WHEN', 'WHERE', 'MY', 'ME', 'VS', 'FOR', 'BY', 'US', 'UK',
  'VAR', 'CVAR', 'AI', 'ETFS', 'ETF', 'NSE', 'BSE', 'SMA', 'EMA', 'RSI', 'MACD', 'ATR',
  'VWAP', 'OAS', 'PD', 'LGD', 'EAD', 'ECL', 'HHI', 'CAGR', 'ROE', 'EPS', 'PE', 'FRED',
]);

const SECTOR_PEERS: Record<string, string[]> = {
  NVDA: ['AMD', 'AVGO', 'TSM'],
  AMD: ['NVDA', 'AVGO', 'INTC'],
  AVGO: ['NVDA', 'AMD', 'QCOM'],
  AAPL: ['MSFT', 'GOOGL', 'AMZN'],
  MSFT: ['AAPL', 'GOOGL', 'AMZN'],
  'HDFCBANK.NS': ['ICICIBANK.NS', 'SBIN.NS'],
  'ICICIBANK.NS': ['HDFCBANK.NS', 'SBIN.NS'],
};

const ESTABLISHED_PUBLISHERS = new Set([
  'reuters',
  'bloomberg',
  'financial times',
  'wall street journal',
  'cnbc',
  'barron\'s',
  'associated press',
  'marketwatch',
  'economic times',
  'livemint',
  'moneycontrol',
]);

export function sanitizeTicker(raw: string): string | null {
  const clean = raw.trim().toUpperCase();
  if (!VALID_TICKER_RE.test(clean)) return null;
  return clean;
}

export function extractMarketIntent(query: string): {
  isMarketQuery: boolean;
  isMacroQuery: boolean;
  targetSymbols: string[];
  peerSymbols: string[];
  benchmarkSymbol: string;
} {
  const lower = query.toLowerCase();
  const found = new Set<string>();

  for (const [alias, sym] of Object.entries(WELL_KNOWN_ALIASES)) {
    if (new RegExp(`\\b${alias}\\b`, 'i').test(lower)) {
      found.add(sym);
    }
  }

  // Match explicit uppercase ticker tokens (e.g. NVDA, RELIANCE.NS, ^GSPC)
  const tokenMatches = query.match(/\b[A-Z]{2,10}(?:\.(?:NS|BO))?\b/g) ?? [];
  for (const tok of tokenMatches) {
    if (STOPWORDS.has(tok)) continue;
    const valid = sanitizeTicker(tok);
    if (valid) found.add(valid);
  }

  const isIndianTheme =
    /\b(indian|nse|bse|nifty|sensex)\b/i.test(lower) ||
    [...found].some((s) => s.endsWith('.NS') || s.endsWith('.BO'));

  if (/\b(semiconductor|chip|chips|gpu)\b/i.test(lower) && found.size === 0) {
    found.add('NVDA');
    found.add('AMD');
    found.add('AVGO');
  }
  if (/\b(indian banking|nifty bank)\b/i.test(lower) && found.size === 0) {
    found.add('HDFCBANK.NS');
    found.add('ICICIBANK.NS');
    found.add('SBIN.NS');
  }

  const targets = [...found].slice(0, 4);
  const peers = new Set<string>();
  for (const sym of targets) {
    for (const p of SECTOR_PEERS[sym] ?? []) {
      if (!found.has(p)) peers.add(p);
    }
  }

  const isMacroQuery =
    /\b(macro|fred|yield curve|2s10s|treasury|treasuries|10y|2y|credit spread|oas|high yield|investment grade|fed funds|interest rate|inflation|cpi|recession)\b/i.test(
      lower,
    );

  const isMarketQuery =
    targets.length > 0 ||
    /\b(moving today|price today|stock|market today|catalyst|news|happened to)\b/i.test(lower);

  return {
    isMarketQuery,
    isMacroQuery,
    targetSymbols: targets,
    peerSymbols: [...peers].slice(0, 3),
    benchmarkSymbol: isIndianTheme ? '^NSEI' : '^GSPC',
  };
}

function unavailableQuote(symbol: string, error: string): StructuredQuote {
  return {
    symbol,
    price: null,
    previousClose: null,
    change: null,
    changePct: null,
    volume: null,
    avgVolume: null,
    relativeVolume: null,
    dayHigh: null,
    dayLow: null,
    currency: null,
    marketState: 'UNKNOWN',
    quoteTimestamp: null,
    retrievedAt: new Date().toISOString(),
    provider: 'Yahoo Finance v8 Chart',
    freshness: 'unavailable',
    status: 'unavailable',
    error,
  };
}

export async function fetchStructuredQuote(rawSymbol: string): Promise<StructuredQuote> {
  const symbol = sanitizeTicker(rawSymbol);
  if (!symbol) return unavailableQuote(rawSymbol, 'Invalid ticker symbol.');

  const retrievedAt = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'MathVest/1.0 (+https://mathvest.in)' },
      signal: controller.signal,
    });
    if (!res.ok) return unavailableQuote(symbol, `Quote upstream returned HTTP ${res.status}.`);

    const data = (await res.json()) as {
      chart?: {
        result?: Array<{
          meta?: {
            regularMarketPrice?: number;
            chartPreviousClose?: number;
            previousClose?: number;
            regularMarketVolume?: number;
            regularMarketDayHigh?: number;
            regularMarketDayLow?: number;
            regularMarketTime?: number;
            marketState?: string;
            currency?: string;
            exchangeTimezoneName?: string;
          };
          indicators?: { quote?: Array<{ volume?: Array<number | null> }> };
        }>;
      };
    };

    const result = data.chart?.result?.[0];
    const meta = result?.meta;
    const price = Number(meta?.regularMarketPrice ?? NaN);
    if (!Number.isFinite(price) || price <= 0) {
      return unavailableQuote(symbol, 'No valid quote price returned by provider.');
    }

    const prevRaw = Number(meta?.previousClose ?? meta?.chartPreviousClose ?? NaN);
    const previousClose = Number.isFinite(prevRaw) && prevRaw > 0 ? prevRaw : null;
    const change = previousClose != null ? Number((price - previousClose).toFixed(4)) : null;
    const changePct =
      previousClose != null && change != null ? Number(((change / previousClose) * 100).toFixed(2)) : null;

    const volRaw = Number(meta?.regularMarketVolume ?? NaN);
    const volume = Number.isFinite(volRaw) && volRaw >= 0 ? volRaw : null;
    const histVols = (result?.indicators?.quote?.[0]?.volume ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0,
    );
    const avgVolume = histVols.length
      ? Math.round(histVols.reduce((a, b) => a + b, 0) / histVols.length)
      : null;
    const relativeVolume =
      volume != null && avgVolume && avgVolume > 0 ? Number((volume / avgVolume).toFixed(2)) : null;

    const dayHigh = Number.isFinite(Number(meta?.regularMarketDayHigh)) ? Number(meta?.regularMarketDayHigh) : null;
    const dayLow = Number.isFinite(Number(meta?.regularMarketDayLow)) ? Number(meta?.regularMarketDayLow) : null;
    const quoteTs =
      typeof meta?.regularMarketTime === 'number' && meta.regularMarketTime > 0
        ? new Date(meta.regularMarketTime * 1000).toISOString()
        : null;
    const marketState = String(meta?.marketState || 'UNKNOWN').toUpperCase();
    const freshness: StructuredQuote['freshness'] =
      marketState === 'REGULAR'
        ? 'delayed' // Yahoo v8 public chart feed is treated conservatively as delayed/exchange-lagged
        : marketState === 'CLOSED' || marketState === 'PRE' || marketState === 'POST'
          ? 'closed'
          : 'delayed';

    return {
      symbol,
      price,
      previousClose,
      change,
      changePct,
      volume,
      avgVolume,
      relativeVolume,
      dayHigh,
      dayLow,
      currency: meta?.currency ?? null,
      marketState,
      quoteTimestamp: quoteTs,
      retrievedAt,
      provider: 'Yahoo Finance v8 Chart (delayed/public feed)',
      freshness,
      status: 'ok',
    };
  } catch {
    return unavailableQuote(symbol, 'Market data provider unreachable or timed out.');
  } finally {
    clearTimeout(timer);
  }
}

export function normalizeHeadlineKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchStructuredNews(
  rawSymbol: string,
  nowMs = Date.now(),
): Promise<{ items: StructuredNewsItem[]; filteredOldCount: number; unavailableReason?: string }> {
  const symbol = sanitizeTicker(rawSymbol);
  if (!symbol) return { items: [], filteredOldCount: 0, unavailableReason: 'Invalid ticker.' };

  const retrievedAt = new Date(nowMs).toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(symbol)}&newsCount=8&quotesCount=0`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'MathVest/1.0 (+https://mathvest.in)' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { items: [], filteredOldCount: 0, unavailableReason: `News upstream HTTP ${res.status}.` };
    }

    const json = (await res.json()) as {
      news?: Array<{
        title?: string;
        publisher?: string;
        link?: string;
        providerPublishTime?: number;
      }>;
    };

    const seenKeys = new Set<string>();
    const items: StructuredNewsItem[] = [];
    let filteredOldCount = 0;

    for (const raw of json.news ?? []) {
      const headline = raw.title?.trim() ?? '';
      const link = raw.link?.trim() ?? '';
      if (!headline || !/^https?:\/\//i.test(link)) continue;

      const key = normalizeHeadlineKey(headline);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const pubSec = Number(raw.providerPublishTime ?? 0);
      const publishedAt = pubSec > 0 ? new Date(pubSec * 1000).toISOString() : null;
      const isRecent24h = pubSec > 0 ? nowMs - pubSec * 1000 <= DAY_MS : false;

      if (!isRecent24h && pubSec > 0) {
        filteredOldCount++;
      }

      const publisher = (raw.publisher || 'Unknown publisher').trim();
      const reliability: StructuredNewsItem['sourceReliability'] = ESTABLISHED_PUBLISHERS.has(
        publisher.toLowerCase(),
      )
        ? 'established_financial'
        : publisher !== 'Unknown publisher'
          ? 'aggregator_or_wire'
          : 'unknown';

      items.push({
        headline,
        publisher,
        url: link,
        publishedAt,
        retrievedAt,
        relatedTicker: symbol,
        isRecent24h,
        sourceReliability: reliability,
      });
    }

    return { items, filteredOldCount };
  } catch {
    return { items: [], filteredOldCount: 0, unavailableReason: 'News provider unreachable or timed out.' };
  } finally {
    clearTimeout(timer);
  }
}

const FRED_SERIES_DEFS: Array<{
  id: StructuredMacroSeries['id'];
  label: string;
  unit: '%' | 'bps';
  source: string;
}> = [
  { id: 'DGS2', label: '2Y US Treasury', unit: '%', source: 'FRED / Federal Reserve H.15' },
  { id: 'DGS10', label: '10Y US Treasury', unit: '%', source: 'FRED / Federal Reserve H.15' },
  { id: 'FEDFUNDS', label: 'Effective Federal Funds Rate', unit: '%', source: 'FRED / Federal Reserve H.15' },
  { id: 'BAMLC0A0CM', label: 'US IG Corporate OAS', unit: 'bps', source: 'FRED / ICE Data Indices' },
  { id: 'BAMLH0A0HYM2', label: 'US High Yield OAS', unit: 'bps', source: 'FRED / ICE Data Indices' },
];

export async function fetchStructuredMacro(): Promise<StructuredMacroSnapshot> {
  const retrievedAt = new Date().toISOString();
  const attribution =
    'This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.';
  const termsUrl = 'https://fred.stlouisfed.org/docs/api/terms_of_use.html';
  const apiKey = process.env.FRED_API_KEY?.trim();

  if (!apiKey) {
    return {
      provider: 'FRED',
      attribution,
      termsUrl,
      series: [],
      slope2s10sBps: null,
      retrievedAt,
      status: 'unavailable',
      limitation: 'Macroeconomic data unavailable: FRED_API_KEY is not configured.',
    };
  }

  const series = await Promise.all(
    FRED_SERIES_DEFS.map(async (def): Promise<StructuredMacroSeries> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${def.id}&api_key=${encodeURIComponent(
          apiKey,
        )}&file_type=json&sort_order=desc&limit=5`;
        const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
        if (!res.ok) {
          return {
            id: def.id,
            label: def.label,
            value: null,
            unit: def.unit,
            observationDate: null,
            retrievedAt,
            source: def.source,
            status: 'unavailable',
          };
        }
        const json = (await res.json()) as {
          observations?: Array<{ date?: string; value?: string }>;
        };
        const validObs = (json.observations ?? []).find(
          (o) => o.value && o.value !== '.' && Number.isFinite(Number(o.value)),
        );
        if (!validObs) {
          return {
            id: def.id,
            label: def.label,
            value: null,
            unit: def.unit,
            observationDate: null,
            retrievedAt,
            source: def.source,
            status: 'unavailable',
          };
        }
        const rawNum = Number(validObs.value);
        const normalized = def.unit === 'bps' ? Math.round(rawNum * 100) : Number(rawNum.toFixed(2));
        return {
          id: def.id,
          label: def.label,
          value: normalized,
          unit: def.unit,
          observationDate: validObs.date ?? null,
          retrievedAt,
          source: def.source,
          status: 'ok',
        };
      } catch {
        return {
          id: def.id,
          label: def.label,
          value: null,
          unit: def.unit,
          observationDate: null,
          retrievedAt,
          source: def.source,
          status: 'unavailable',
        };
      } finally {
        clearTimeout(timer);
      }
    }),
  );

  const dgs2 = series.find((s) => s.id === 'DGS2' && s.status === 'ok')?.value ?? null;
  const dgs10 = series.find((s) => s.id === 'DGS10' && s.status === 'ok')?.value ?? null;
  const slope2s10sBps = dgs2 != null && dgs10 != null ? Math.round((dgs10 - dgs2) * 100) : null;
  const anyOk = series.some((s) => s.status === 'ok');

  return {
    provider: 'FRED',
    attribution,
    termsUrl,
    series,
    slope2s10sBps,
    retrievedAt,
    status: anyOk ? 'ok' : 'unavailable',
    ...(anyOk ? {} : { limitation: 'Macroeconomic series unavailable: FRED upstream returned no observations.' }),
  };
}

export async function buildCatalystEvidence(query: string): Promise<CatalystEvidence> {
  const intent = extractMarketIntent(query);
  if ((!intent.isMarketQuery || intent.targetSymbols.length === 0) && !intent.isMacroQuery) {
    return {
      isMarketQuery: intent.isMarketQuery,
      isMacroQuery: false,
      targetSymbols: [],
      quotes: [],
      peerQuotes: [],
      benchmarkQuote: null,
      news: [],
      oldNewsFilteredCount: 0,
      macro: null,
      catalystAssessment: 'no_identifiable_catalyst',
      limitations: [],
    };
  }

  if (intent.targetSymbols.length === 0 && intent.isMacroQuery) {
    const macro = await fetchStructuredMacro();
    return {
      isMarketQuery: false,
      isMacroQuery: true,
      targetSymbols: [],
      quotes: [],
      peerQuotes: [],
      benchmarkQuote: null,
      news: [],
      oldNewsFilteredCount: 0,
      macro,
      catalystAssessment: 'no_identifiable_catalyst',
      limitations: macro.limitation ? [macro.limitation] : [],
    };
  }

  const primarySym = intent.targetSymbols[0];
  const [quotes, peerQuotes, benchmarkQuote, newsRes, macro] = await Promise.all([
    Promise.all(intent.targetSymbols.map((s) => fetchStructuredQuote(s))),
    Promise.all(intent.peerSymbols.map((s) => fetchStructuredQuote(s))),
    fetchStructuredQuote(intent.benchmarkSymbol),
    fetchStructuredNews(primarySym),
    intent.isMacroQuery ? fetchStructuredMacro() : Promise.resolve(null),
  ]);

  const limitations: string[] = [];
  for (const q of quotes) {
    if (q.status === 'unavailable') {
      limitations.push(`Quote unavailable for ${q.symbol}: ${q.error || 'provider error'}`);
    } else if (q.freshness === 'delayed') {
      limitations.push(`Quote for ${q.symbol} is from a public delayed feed (not exchange real-time).`);
    } else if (q.freshness === 'closed') {
      limitations.push(`Market for ${q.symbol} is currently ${q.marketState}.`);
    }
  }
  if (newsRes.unavailableReason) {
    limitations.push(`Structured news unavailable for ${primarySym}: ${newsRes.unavailableReason}`);
  }
  if (newsRes.filteredOldCount > 0) {
    limitations.push(
      `${newsRes.filteredOldCount} older article(s) (>24h) flagged as non-current so they are not presented as today's news.`,
    );
  }
  const recentNews = newsRes.items.filter((n) => n.isRecent24h);
  if (recentNews.length === 0 && !newsRes.unavailableReason) {
    limitations.push(`No recent (<24h) company news headlines were found for ${primarySym}.`);
  }
  if (macro?.limitation) {
    limitations.push(macro.limitation);
  }

  const anyOkQuote = quotes.some((q) => q.status === 'ok');
  const catalystAssessment: CatalystEvidence['catalystAssessment'] = !anyOkQuote
    ? 'market_data_unavailable'
    : recentNews.length > 0
      ? 'company_news_present'
      : peerQuotes.some((p) => p.status === 'ok' && Math.abs(p.changePct ?? 0) >= 1) ||
          (benchmarkQuote.status === 'ok' && Math.abs(benchmarkQuote.changePct ?? 0) >= 0.75)
        ? 'sector_or_market_aligned'
        : 'no_identifiable_catalyst';

  return {
    isMarketQuery: true,
    isMacroQuery: intent.isMacroQuery,
    targetSymbols: intent.targetSymbols,
    quotes,
    peerQuotes,
    benchmarkQuote,
    news: newsRes.items.slice(0, 6),
    oldNewsFilteredCount: newsRes.filteredOldCount,
    macro,
    catalystAssessment,
    limitations,
  };
}
