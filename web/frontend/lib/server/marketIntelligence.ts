/**
 * Server-side Live Market Intelligence & Catalyst Evidence Engine.
 *
 * Architectural boundaries:
 * - Delegates all return, relative-volume, intraday-range, and benchmark-spread math
 *   to the Quantitative Engine (`quantMarketMath.ts`).
 * - Owns market quotes, historical 5d session series, news retrieval, token-similarity
 *   event clustering, sector/benchmark comparisons, FRED macro retrieval, and conservative
 *   catalyst classification (`CONFIRMED | LIKELY | POSSIBLE | UNCONFIRMED`).
 * - Sanitizes all untrusted external news text to prevent prompt injection.
 */

import {
  computeIntradayStats,
  computeMultiSessionReturnPct,
  computePriceMovement,
  computeRelativePerformancePct,
  computeRelativeVolume,
  type IntradayStats,
} from './quantMarketMath';

export type CatalystClassification = 'CONFIRMED' | 'LIKELY' | 'POSSIBLE' | 'UNCONFIRMED';

export type NewsCategory =
  | 'earnings_financials'
  | 'analyst_rating'
  | 'product_launch'
  | 'regulatory_export'
  | 'competitor'
  | 'ai_infrastructure'
  | 'partnership_contract'
  | 'macro'
  | 'litigation_geopolitical'
  | 'management'
  | 'general';

export interface StructuredQuote {
  symbol: string;
  price: number | null;
  open: number | null;
  previousClose: number | null;
  change: number | null;
  changePct: number | null;
  fiveDayReturnPct: number | null;
  volume: number | null;
  avgVolume: number | null;
  relativeVolume: number | null;
  relativeVolumeType: 'preliminary_intraday' | 'full_session' | 'unavailable';
  relativeVolumeNote: string;
  dayHigh: number | null;
  dayLow: number | null;
  intradayStats: IntradayStats;
  exchange: string | null;
  exchangeTimezoneName: string | null;
  currency: string | null;
  marketState: string;
  quoteTimestamp: string | null;
  retrievedAt: string;
  provider: string;
  dataDelayClassification: 'delayed' | 'end_of_day' | 'unavailable';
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
  category: NewsCategory;
}

export interface NewsEventCluster {
  eventId: string;
  primaryHeadline: string;
  category: NewsCategory;
  firstReportedAt: string | null;
  isNew24h: boolean;
  sourceCount: number;
  sources: Array<{
    headline: string;
    publisher: string;
    url: string;
    publishedAt: string | null;
    sourceReliability: StructuredNewsItem['sourceReliability'];
  }>;
}

export interface CatalystEventAssessment {
  eventId: string;
  headline: string;
  category: NewsCategory;
  firstReportedAt: string | null;
  timingRelation: 'before_or_during_session' | 'after_quote_timestamp' | 'stale_over_24h' | 'timestamp_missing';
  temporalStatus: 'PRECEDING_EVENT' | 'DURING_EVENT' | 'AFTER_OBSERVATION' | 'HISTORICAL_CONTEXT' | 'UNKNOWN_TIMING';
  observationWindowEnd: string | null;
  direction: 'bullish' | 'bearish' | 'mixed' | 'neutral';
  classification: CatalystClassification;
  scope: 'company_specific' | 'sector_wide' | 'broader_market' | 'uncertain';
  evidenceReason: string;
  sourceCount: number;
  sources: NewsEventCluster['sources'];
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
  sectorBenchmarkQuote: StructuredQuote | null;
  relativeToBenchmarkPct: number | null;
  relativeToSectorPct: number | null;
  news: StructuredNewsItem[];
  eventClusters: NewsEventCluster[];
  catalystAssessments: CatalystEventAssessment[];
  oldNewsFilteredCount: number;
  macro: StructuredMacroSnapshot | null;
  catalystClassification: CatalystClassification;
  conclusionStatement: string;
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
const QUOTE_TTL_MS = 30_000;
const NEWS_TTL_MS = 120_000;

const quoteCache = new Map<string, { expiresAt: number; value: StructuredQuote }>();
const newsCache = new Map<
  string,
  { expiresAt: number; value: { items: StructuredNewsItem[]; filteredOldCount: number; unavailableReason?: string } }
>();

export function clearMarketIntelligenceCacheForTest(): void {
  quoteCache.clear();
  newsCache.clear();
}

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

const HEADLINE_STOPWORDS = new Set([
  'the', 'a', 'an', 'in', 'on', 'at', 'to', 'of', 'for', 'with', 'and', 'or', 'as', 'by',
  'is', 'are', 'was', 'were', 'be', 'its', 'their', 'after', 'amid', 'over', 'into', 'from',
  'stock', 'shares', 'report', 'reports', 'says', 'say', 'new', 'today', 'why',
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

const SECTOR_BENCHMARK: Record<string, string> = {
  NVDA: 'SOXX',
  AMD: 'SOXX',
  AVGO: 'SOXX',
  TSM: 'SOXX',
  INTC: 'SOXX',
  QCOM: 'SOXX',
  AAPL: 'XLK',
  MSFT: 'XLK',
  'HDFCBANK.NS': '^NSEBANK',
  'ICICIBANK.NS': '^NSEBANK',
  'SBIN.NS': '^NSEBANK',
};

const ESTABLISHED_PUBLISHERS = new Set([
  'reuters',
  'bloomberg',
  'financial times',
  'wall street journal',
  'cnbc',
  "barron's",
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

export function sanitizeExternalText(raw: string, maxLen = 240): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/<\/?[a-zA-Z_][a-zA-Z0-9_-]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function extractMarketIntent(query: string): {
  isMarketQuery: boolean;
  isMacroQuery: boolean;
  targetSymbols: string[];
  peerSymbols: string[];
  benchmarkSymbol: string;
  sectorBenchmarkSymbol: string | null;
} {
  const lower = query.toLowerCase();
  const found = new Set<string>();

  for (const [alias, sym] of Object.entries(WELL_KNOWN_ALIASES)) {
    if (new RegExp(`\\b${alias}\\b`, 'i').test(lower)) {
      found.add(sym);
    }
  }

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

  const primary = targets[0];
  const sectorBenchmarkSymbol = primary ? SECTOR_BENCHMARK[primary] ?? null : null;

  return {
    isMarketQuery,
    isMacroQuery,
    targetSymbols: targets,
    peerSymbols: [...peers].slice(0, 3),
    benchmarkSymbol: isIndianTheme ? '^NSEI' : '^GSPC',
    sectorBenchmarkSymbol,
  };
}

function unavailableQuote(symbol: string, error: string): StructuredQuote {
  return {
    symbol,
    price: null,
    open: null,
    previousClose: null,
    change: null,
    changePct: null,
    fiveDayReturnPct: null,
    volume: null,
    avgVolume: null,
    relativeVolume: null,
    relativeVolumeType: 'unavailable',
    relativeVolumeNote: 'Relative volume unavailable.',
    dayHigh: null,
    dayLow: null,
    intradayStats: computeIntradayStats({ price: null, open: null, dayHigh: null, dayLow: null }),
    exchange: null,
    exchangeTimezoneName: null,
    currency: null,
    marketState: 'UNKNOWN',
    quoteTimestamp: null,
    retrievedAt: new Date().toISOString(),
    provider: 'Yahoo Finance v8 Chart (delayed/public feed)',
    dataDelayClassification: 'unavailable',
    freshness: 'unavailable',
    status: 'unavailable',
    error,
  };
}

export async function fetchStructuredQuote(rawSymbol: string): Promise<StructuredQuote> {
  const symbol = sanitizeTicker(rawSymbol);
  if (!symbol) return unavailableQuote(rawSymbol, 'Invalid ticker symbol.');

  const cached = quoteCache.get(symbol);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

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
            regularMarketOpen?: number;
            chartPreviousClose?: number;
            previousClose?: number;
            regularMarketVolume?: number;
            regularMarketDayHigh?: number;
            regularMarketDayLow?: number;
            regularMarketTime?: number;
            marketState?: string;
            currency?: string;
            exchangeName?: string;
            fullExchangeName?: string;
            exchangeTimezoneName?: string;
          };
          indicators?: {
            quote?: Array<{
              open?: Array<number | null>;
              close?: Array<number | null>;
              volume?: Array<number | null>;
            }>;
          };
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
    const { change, changePct } = computePriceMovement(price, previousClose);

    const opens = (result?.indicators?.quote?.[0]?.open ?? []).filter(
      (o): o is number => typeof o === 'number' && Number.isFinite(o) && o > 0,
    );
    const open = Number.isFinite(Number(meta?.regularMarketOpen))
      ? Number(meta?.regularMarketOpen)
      : opens.length > 0
        ? opens[opens.length - 1]
        : null;

    const closes = (result?.indicators?.quote?.[0]?.close ?? []).filter(
      (c): c is number => typeof c === 'number' && Number.isFinite(c) && c > 0,
    );
    const fiveDayReturnPct = computeMultiSessionReturnPct(closes);

    const volRaw = Number(meta?.regularMarketVolume ?? NaN);
    const volume = Number.isFinite(volRaw) && volRaw >= 0 ? volRaw : null;
    const histVols = (result?.indicators?.quote?.[0]?.volume ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0,
    );
    const marketState = String(meta?.marketState || 'UNKNOWN').toUpperCase();
    const relVol = computeRelativeVolume(volume, histVols, marketState);

    const dayHigh = Number.isFinite(Number(meta?.regularMarketDayHigh)) ? Number(meta?.regularMarketDayHigh) : null;
    const dayLow = Number.isFinite(Number(meta?.regularMarketDayLow)) ? Number(meta?.regularMarketDayLow) : null;
    const intradayStats = computeIntradayStats({ price, open, dayHigh, dayLow });

    const quoteTs =
      typeof meta?.regularMarketTime === 'number' && meta.regularMarketTime > 0
        ? new Date(meta.regularMarketTime * 1000).toISOString()
        : null;

    const isClosedSession = marketState === 'CLOSED' || marketState === 'PRE' || marketState === 'POST';
    const freshness: StructuredQuote['freshness'] = isClosedSession ? 'closed' : 'delayed';
    const dataDelayClassification: StructuredQuote['dataDelayClassification'] = isClosedSession
      ? 'end_of_day'
      : 'delayed';

    const quote: StructuredQuote = {
      symbol,
      price,
      open,
      previousClose,
      change,
      changePct,
      fiveDayReturnPct,
      volume,
      avgVolume: relVol.avgVolume,
      relativeVolume: relVol.relativeVolume,
      relativeVolumeType: relVol.relativeVolumeType,
      relativeVolumeNote: relVol.note,
      dayHigh,
      dayLow,
      intradayStats,
      exchange: meta?.fullExchangeName ?? meta?.exchangeName ?? null,
      exchangeTimezoneName: meta?.exchangeTimezoneName ?? null,
      currency: meta?.currency ?? null,
      marketState,
      quoteTimestamp: quoteTs,
      retrievedAt,
      provider: 'Yahoo Finance v8 Chart (delayed/public feed)',
      dataDelayClassification,
      freshness,
      status: 'ok',
    };

    quoteCache.set(symbol, { expiresAt: Date.now() + QUOTE_TTL_MS, value: quote });
    return quote;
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

export function classifyNewsCategory(headline: string): NewsCategory {
  const h = headline.toLowerCase();
  if (/\b(earnings|revenue|eps|guidance|quarter|q[1-4]|profit|margin)\b/.test(h)) return 'earnings_financials';
  if (/\b(upgrade|downgrade|price target|outperform|overweight|analyst|rating)\b/.test(h)) return 'analyst_rating';
  if (/\b(launch|unveil|product|blackwell|rubin|chip|gpu|release)\b/.test(h)) return 'product_launch';
  if (/\b(export|tariff|regulation|regulatory|ban|sanction|sec|doj|antitrust|bill|congress)\b/.test(h))
    return 'regulatory_export';
  if (/\b(competitor|rival|custom silicon|in-house|market share|amd|broadcom|intel)\b/.test(h))
    return 'competitor';
  if (/\b(ai infrastructure|data center|capex|hyperscaler|cloud spend)\b/.test(h)) return 'ai_infrastructure';
  if (/\b(partner|partnership|contract|deal|agreement|oracle|aws|azure)\b/.test(h))
    return 'partnership_contract';
  if (/\b(fed|inflation|cpi|yield|interest rate|gdp|payroll|macro)\b/.test(h)) return 'macro';
  if (/\b(lawsuit|litigation|china|taiwan|geopolitic|war)\b/.test(h)) return 'litigation_geopolitical';
  if (/\b(ceo|cfo|executive|resign|appoint)\b/.test(h)) return 'management';
  return 'general';
}

function headlineTokens(headline: string): Set<string> {
  return new Set(
    normalizeHeadlineKey(headline)
      .split(' ')
      .filter((w) => w.length > 2 && !HEADLINE_STOPWORDS.has(w)),
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const w of a) {
    if (b.has(w)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

export function clusterNewsEvents(items: StructuredNewsItem[]): NewsEventCluster[] {
  const clusters: Array<{ tokens: Set<string>; items: StructuredNewsItem[] }> = [];

  for (const item of items) {
    const toks = headlineTokens(item.headline);
    let matchedCluster: (typeof clusters)[number] | null = null;
    for (const c of clusters) {
      if (jaccardSimilarity(toks, c.tokens) >= 0.42) {
        matchedCluster = c;
        break;
      }
    }
    if (matchedCluster) {
      matchedCluster.items.push(item);
      for (const t of toks) matchedCluster.tokens.add(t);
    } else {
      clusters.push({ tokens: new Set(toks), items: [item] });
    }
  }

  return clusters.map((c, idx) => {
    const sorted = [...c.items].sort((a, b) => {
      const ta = a.publishedAt ? Date.parse(a.publishedAt) : Number.MAX_SAFE_INTEGER;
      const tb = b.publishedAt ? Date.parse(b.publishedAt) : Number.MAX_SAFE_INTEGER;
      return ta - tb;
    });
    const first = sorted[0];
    return {
      eventId: `evt-${idx + 1}`,
      primaryHeadline: first.headline,
      category: first.category,
      firstReportedAt: first.publishedAt,
      isNew24h: c.items.some((x) => x.isRecent24h),
      sourceCount: c.items.length,
      sources: c.items.map((x) => ({
        headline: x.headline,
        publisher: x.publisher,
        url: x.url,
        publishedAt: x.publishedAt,
        sourceReliability: x.sourceReliability,
      })),
    };
  });
}

export async function fetchStructuredNews(
  rawSymbol: string,
  nowMs = Date.now(),
): Promise<{ items: StructuredNewsItem[]; filteredOldCount: number; unavailableReason?: string }> {
  const symbol = sanitizeTicker(rawSymbol);
  if (!symbol) return { items: [], filteredOldCount: 0, unavailableReason: 'Invalid ticker.' };

  const cached = newsCache.get(symbol);
  if (cached && cached.expiresAt > nowMs) {
    return cached.value;
  }

  const retrievedAt = new Date(nowMs).toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(symbol)}&newsCount=12&quotesCount=0`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'MathVest/1.0 (+https://mathvest.in)' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { items: [], filteredOldCount: 0, unavailableReason: `News upstream returned HTTP ${res.status}.` };
    }

    const data = (await res.json()) as {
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

    for (const raw of data.news ?? []) {
      const headline = sanitizeExternalText(raw.title ?? '');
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

      const publisher = sanitizeExternalText(raw.publisher || 'Unknown publisher', 80) || 'Unknown publisher';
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
        category: classifyNewsCategory(headline),
      });
    }

    const result = { items, filteredOldCount };
    newsCache.set(symbol, { expiresAt: nowMs + NEWS_TTL_MS, value: result });
    return result;
  } catch {
    return { items: [], filteredOldCount: 0, unavailableReason: 'News provider unreachable or timed out.' };
  } finally {
    clearTimeout(timer);
  }
}

function inferDirection(headline: string): 'bullish' | 'bearish' | 'mixed' | 'neutral' {
  const h = headline.toLowerCase();
  const pos = /\b(beat|surge|jump|upgrade|expand|partner|record|approval|win|raises)\b/.test(h);
  const neg = /\b(ban|restrict|probe|downgrade|miss|drop|fall|lawsuit|rival|custom chip|bill)\b/.test(h);
  if (pos && neg) return 'mixed';
  if (pos) return 'bullish';
  if (neg) return 'bearish';
  return 'neutral';
}

export function classifyCatalystEvents(params: {
  clusters: NewsEventCluster[];
  primaryQuote: StructuredQuote | null;
  relativeToBenchmarkPct: number | null;
  relativeToSectorPct: number | null;
}): {
  assessments: CatalystEventAssessment[];
  overallClassification: CatalystClassification;
  conclusionStatement: string;
} {
  const { clusters, primaryQuote, relativeToBenchmarkPct, relativeToSectorPct } = params;
  if (!primaryQuote || primaryQuote.status !== 'ok') {
    return {
      assessments: [],
      overallClassification: 'UNCONFIRMED',
      conclusionStatement: 'No confirmed catalyst has been identified from the available data.',
    };
  }

  const quoteMs = primaryQuote.quoteTimestamp ? Date.parse(primaryQuote.quoteTimestamp) : null;
  const absMove = Math.abs(primaryQuote.changePct ?? 0);
  const relVol = primaryQuote.relativeVolume ?? 0;
  const hasStrongPriceVolume = absMove >= 2.0 && relVol >= 1.2;
  const isIdiosyncraticMove =
    Math.abs(relativeToSectorPct ?? 0) >= 1.0 || Math.abs(relativeToBenchmarkPct ?? 0) >= 1.5;

  const rankWeight: Record<CatalystClassification, number> = {
    CONFIRMED: 4,
    LIKELY: 3,
    POSSIBLE: 2,
    UNCONFIRMED: 1,
  };

  const assessments: CatalystEventAssessment[] = clusters.map((c) => {
    const pubMs = c.firstReportedAt ? Date.parse(c.firstReportedAt) : null;
    let timingRelation: CatalystEventAssessment['timingRelation'] = 'timestamp_missing';
    let temporalStatus: CatalystEventAssessment['temporalStatus'] = 'UNKNOWN_TIMING';
    const sessionWindowStartMs = quoteMs != null ? quoteMs - 6.5 * 60 * 60_000 : null;
    if (pubMs != null && quoteMs != null && pubMs > quoteMs) {
      // Strictly reject post-observation articles as catalysts for an earlier quote timestamp.
      timingRelation = 'after_quote_timestamp';
      temporalStatus = 'AFTER_OBSERVATION';
    } else if (!c.isNew24h && pubMs != null) {
      timingRelation = 'stale_over_24h';
      temporalStatus = 'HISTORICAL_CONTEXT';
    } else if (pubMs != null && quoteMs != null) {
      timingRelation = 'before_or_during_session';
      temporalStatus =
        sessionWindowStartMs != null && pubMs >= sessionWindowStartMs
          ? 'DURING_EVENT'
          : 'PRECEDING_EVENT';
    }

    const direction = inferDirection(c.primaryHeadline);
    const scope: CatalystEventAssessment['scope'] =
      c.category === 'macro'
        ? 'broader_market'
        : c.category === 'competitor' || c.category === 'ai_infrastructure'
          ? 'sector_wide'
          : isIdiosyncraticMove
            ? 'company_specific'
            : 'uncertain';

    let classification: CatalystClassification = 'UNCONFIRMED';
    let evidenceReason = 'Insufficient timestamped price/volume corroboration.';

    if (timingRelation === 'after_quote_timestamp') {
      classification = 'UNCONFIRMED';
      evidenceReason = 'Published after the latest quote timestamp, so it cannot explain the prior price move.';
    } else if (timingRelation === 'stale_over_24h') {
      classification = 'UNCONFIRMED';
      evidenceReason = 'Article is older than 24 hours and is not a current-session catalyst.';
    } else if (timingRelation === 'before_or_during_session') {
      const establishedCount = c.sources.filter((s) => s.sourceReliability === 'established_financial').length;
      if (hasStrongPriceVolume && isIdiosyncraticMove && establishedCount >= 1 && c.category !== 'competitor') {
        classification = 'LIKELY';
        evidenceReason = `Reported before/during session with ${c.sourceCount} source(s), elevated volume (${primaryQuote.relativeVolume}x), and idiosyncratic price divergence.`;
      } else {
        classification = 'POSSIBLE';
        evidenceReason =
          absMove < 2.0
            ? `Modest price move (${primaryQuote.changePct}%) and ${primaryQuote.relativeVolumeType === 'preliminary_intraday' ? 'preliminary ' : ''}relative volume (${primaryQuote.relativeVolume ?? 'N/A'}x) do not confirm causation.`
            : 'Relevant recent news exists, but corroborating idiosyncratic volume/timing evidence is limited.';
      }
    }

    return {
      eventId: c.eventId,
      headline: c.primaryHeadline,
      category: c.category,
      firstReportedAt: c.firstReportedAt,
      timingRelation,
      temporalStatus,
      observationWindowEnd: primaryQuote.quoteTimestamp,
      direction,
      classification,
      scope,
      evidenceReason,
      sourceCount: c.sourceCount,
      sources: c.sources,
    };
  });

  assessments.sort((a, b) => rankWeight[b.classification] - rankWeight[a.classification]);
  const overallClassification = assessments[0]?.classification ?? 'UNCONFIRMED';
  const conclusionStatement =
    overallClassification === 'UNCONFIRMED'
      ? 'No confirmed catalyst has been identified from the available data.'
      : overallClassification === 'POSSIBLE'
        ? 'No confirmed catalyst has been established; the developments above are possible factors consistent with sector or headline flow.'
        : 'Multiple timestamped indicators support the primary catalyst classification, though correlation does not prove sole causation.';

  return { assessments, overallClassification, conclusionStatement };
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
      sectorBenchmarkQuote: null,
      relativeToBenchmarkPct: null,
      relativeToSectorPct: null,
      news: [],
      eventClusters: [],
      catalystAssessments: [],
      oldNewsFilteredCount: 0,
      macro: null,
      catalystClassification: 'UNCONFIRMED',
      conclusionStatement: 'No confirmed catalyst has been identified from the available data.',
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
      sectorBenchmarkQuote: null,
      relativeToBenchmarkPct: null,
      relativeToSectorPct: null,
      news: [],
      eventClusters: [],
      catalystAssessments: [],
      oldNewsFilteredCount: 0,
      macro,
      catalystClassification: 'UNCONFIRMED',
      conclusionStatement: 'Macroeconomic query answered using FRED series.',
      catalystAssessment: 'no_identifiable_catalyst',
      limitations: macro.limitation ? [macro.limitation] : [],
    };
  }

  const primarySym = intent.targetSymbols[0];
  const [quotes, peerQuotes, benchmarkQuote, sectorBenchmarkQuote, newsRes, macro] = await Promise.all([
    Promise.all(intent.targetSymbols.map((s) => fetchStructuredQuote(s))),
    Promise.all(intent.peerSymbols.map((s) => fetchStructuredQuote(s))),
    fetchStructuredQuote(intent.benchmarkSymbol),
    intent.sectorBenchmarkSymbol ? fetchStructuredQuote(intent.sectorBenchmarkSymbol) : Promise.resolve(null),
    fetchStructuredNews(primarySym),
    intent.isMacroQuery ? fetchStructuredMacro() : Promise.resolve(null),
  ]);

  const primaryQuote = quotes[0] ?? null;
  const relativeToBenchmarkPct = computeRelativePerformancePct(
    primaryQuote?.changePct ?? null,
    benchmarkQuote?.changePct ?? null,
  );
  const relativeToSectorPct = computeRelativePerformancePct(
    primaryQuote?.changePct ?? null,
    sectorBenchmarkQuote?.changePct ?? null,
  );

  const eventClusters = clusterNewsEvents(newsRes.items);
  const { assessments, overallClassification, conclusionStatement } = classifyCatalystEvents({
    clusters: eventClusters,
    primaryQuote,
    relativeToBenchmarkPct,
    relativeToSectorPct,
  });

  const limitations: string[] = [];
  for (const q of quotes) {
    if (q.status === 'unavailable') {
      limitations.push(`Quote unavailable for ${q.symbol}: ${q.error || 'provider error'}`);
    } else if (q.dataDelayClassification === 'delayed') {
      limitations.push(`Quote for ${q.symbol} is from a public delayed feed (not exchange real-time).`);
    } else if (q.dataDelayClassification === 'end_of_day') {
      limitations.push(`Market for ${q.symbol} is currently ${q.marketState}; quote reflects last session close.`);
    }
    if (q.relativeVolumeType === 'preliminary_intraday') {
      limitations.push(q.relativeVolumeNote);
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
    sectorBenchmarkQuote,
    relativeToBenchmarkPct,
    relativeToSectorPct,
    news: newsRes.items.slice(0, 6),
    eventClusters: eventClusters.slice(0, 6),
    catalystAssessments: assessments.slice(0, 6),
    oldNewsFilteredCount: newsRes.filteredOldCount,
    macro,
    catalystClassification: overallClassification,
    conclusionStatement,
    catalystAssessment,
    limitations,
  };
}
