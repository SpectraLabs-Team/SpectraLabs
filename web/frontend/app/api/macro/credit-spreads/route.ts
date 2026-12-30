import { NextResponse } from 'next/server';
import { clientIp, hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

export const FRED_ATTRIBUTION =
  'This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.';
export const FRED_TERMS_URL = 'https://fred.stlouisfed.org/docs/api/terms_of_use.html';

export type AllowedFredSeriesId =
  | 'BAMLC0A0CM'
  | 'BAMLH0A0HYM2'
  | 'DGS2'
  | 'DGS10'
  | 'T10Y2Y'
  | 'DGS3MO'
  | 'SOFR'
  | 'FEDFUNDS'
  | 'NFCI';

export interface FredSeriesMeta {
  id: AllowedFredSeriesId;
  label: string;
  unit: 'pct' | 'bps' | 'index';
  source: string;
  isThirdPartyRestricted: boolean;
}

export interface FredSpreadSeries {
  id: AllowedFredSeriesId;
  label: string;
  unit: 'pct' | 'bps' | 'index';
  value: number | null;
  previousValue: number | null;
  delta: number | null;
  date: string | null;
  source: string;
  dataStatus: 'fresh' | 'stale' | 'missing' | 'restricted' | 'error';
}

const CORE_SERIES: FredSeriesMeta[] = [
  { id: 'BAMLC0A0CM', label: 'US IG OAS', unit: 'bps', source: 'FRED / ICE Data Indices', isThirdPartyRestricted: true },
  { id: 'BAMLH0A0HYM2', label: 'US HY OAS', unit: 'bps', source: 'FRED / ICE Data Indices', isThirdPartyRestricted: true },
  { id: 'DGS2', label: '2Y Treasury', unit: 'pct', source: 'FRED / Federal Reserve Board (H.15)', isThirdPartyRestricted: false },
  { id: 'DGS10', label: '10Y Treasury', unit: 'pct', source: 'FRED / Federal Reserve Board (H.15)', isThirdPartyRestricted: false },
];

const FRED_FETCH_TIMEOUT_MS = 10_000;

function allowThirdPartyRedistribution(): boolean {
  const raw = process.env.FRED_ALLOW_THIRD_PARTY_REDISTRIBUTION?.trim().toLowerCase();
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  return true;
}

function normalizeValue(raw: number, unit: FredSeriesMeta['unit']): number {
  return unit === 'bps' ? Math.round(raw * 100) : raw;
}

async function fetchFredSeries(
  meta: FredSeriesMeta,
  apiKey: string,
): Promise<{
  value: number | null;
  previousValue: number | null;
  delta: number | null;
  date: string | null;
  dataStatus: FredSpreadSeries['dataStatus'];
}> {
  const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${meta.id}&api_key=${encodeURIComponent(apiKey)}&file_type=json&sort_order=desc&limit=10`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FRED_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { next: { revalidate: 3600 }, signal: controller.signal });
    if (!res.ok) {
      return { value: null, previousValue: null, delta: null, date: null, dataStatus: 'error' };
    }
    const json = (await res.json()) as { observations?: { date?: string; value?: string }[] };
    const valid = (json.observations ?? [])
      .filter((obs) => obs.value && obs.value !== '.')
      .map((obs) => ({ date: obs.date ?? null, raw: Number(obs.value) }))
      .filter((obs) => Number.isFinite(obs.raw));
    if (valid.length === 0) {
      return { value: null, previousValue: null, delta: null, date: null, dataStatus: 'missing' };
    }
    const latest = normalizeValue(valid[0].raw, meta.unit);
    const prev = valid.length > 1 ? normalizeValue(valid[1].raw, meta.unit) : null;
    const delta = prev != null ? Number((latest - prev).toFixed(2)) : null;
    return {
      value: latest,
      previousValue: prev,
      delta,
      date: valid[0].date,
      dataStatus: 'fresh',
    };
  } catch {
    return { value: null, previousValue: null, delta: null, date: null, dataStatus: 'error' };
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(req: Request) {
  const rl = await hit(`macro-credit-spreads:${clientIp(req)}`, 30, 60_000);
  if (!rl.ok) return tooMany(rl.retryAfter);
  const apiKey = process.env.FRED_API_KEY?.trim();
  const retrieved_at = new Date().toISOString();
  const thirdPartyAllowed = allowThirdPartyRedistribution();

  if (!apiKey) {
    return NextResponse.json({
      status: 'unconfigured',
      source: 'FRED (St. Louis Fed)',
      attribution: FRED_ATTRIBUTION,
      terms_url: FRED_TERMS_URL,
      third_party_enabled: thirdPartyAllowed,
      message: 'Set FRED_API_KEY on the server to enable live daily IG/HY OAS spreads and Treasury yields.',
      retrieved_at,
      series: CORE_SERIES.map((m) => ({
        id: m.id,
        label: m.label,
        unit: m.unit,
        source: m.source,
        value: null,
        previousValue: null,
        delta: null,
        date: null,
        dataStatus: m.isThirdPartyRestricted && !thirdPartyAllowed ? 'restricted' : 'missing',
      })),
    });
  }

  try {
    const results: FredSpreadSeries[] = await Promise.all(
      CORE_SERIES.map(async (meta) => {
        if (meta.isThirdPartyRestricted && !thirdPartyAllowed) {
          return {
            id: meta.id,
            label: meta.label,
            unit: meta.unit,
            source: meta.source,
            value: null,
            previousValue: null,
            delta: null,
            date: null,
            dataStatus: 'restricted' as const,
          };
        }
        const obs = await fetchFredSeries(meta, apiKey);
        return {
          id: meta.id,
          label: meta.label,
          unit: meta.unit,
          source: meta.source,
          value: obs.value,
          previousValue: obs.previousValue,
          delta: obs.delta,
          date: obs.date,
          dataStatus: obs.dataStatus,
        };
      }),
    );
    const hasAny = results.some((r) => r.value !== null);
    return NextResponse.json({
      status: hasAny ? 'live' : 'error',
      source: 'FRED (St. Louis Fed)',
      attribution: FRED_ATTRIBUTION,
      terms_url: FRED_TERMS_URL,
      third_party_enabled: thirdPartyAllowed,
      retrieved_at,
      series: results,
    });
  } catch {
    return NextResponse.json(
      {
        status: 'error',
        source: 'FRED (St. Louis Fed)',
        attribution: FRED_ATTRIBUTION,
        terms_url: FRED_TERMS_URL,
        third_party_enabled: thirdPartyAllowed,
        message: 'Failed to reach FRED API.',
        retrieved_at,
        series: CORE_SERIES.map((m) => ({
          id: m.id,
          label: m.label,
          unit: m.unit,
          source: m.source,
          value: null,
          previousValue: null,
          delta: null,
          date: null,
          dataStatus: 'error',
        })),
      },
      { status: 502 },
    );
  }
}
