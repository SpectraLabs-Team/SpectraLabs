import { NextResponse } from 'next/server';
import { clientIp, hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

export interface FredSpreadSeries {
  id: 'BAMLC0A0CM' | 'BAMLH0A0HYM2' | 'DGS2' | 'DGS10';
  label: string;
  unit: 'pct' | 'bps';
  value: number | null;
  date: string | null;
}

const SERIES_META: { id: FredSpreadSeries['id']; label: string; unit: FredSpreadSeries['unit'] }[] = [
  { id: 'BAMLC0A0CM', label: 'US IG OAS', unit: 'bps' },
  { id: 'BAMLH0A0HYM2', label: 'US HY OAS', unit: 'bps' },
  { id: 'DGS2', label: '2Y Treasury', unit: 'pct' },
  { id: 'DGS10', label: '10Y Treasury', unit: 'pct' },
];

async function fetchFredSeries(id: FredSpreadSeries['id'], apiKey: string): Promise<{ value: number | null; date: string | null }> {
  const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${encodeURIComponent(apiKey)}&file_type=json&sort_order=desc&limit=5`;
  const res = await fetch(url, { next: { revalidate: 3600 } });
  if (!res.ok) return { value: null, date: null };
  const json = (await res.json()) as { observations?: { date?: string; value?: string }[] };
  const latest = (json.observations ?? []).find((obs) => obs.value && obs.value !== '.');
  if (!latest || !latest.value) return { value: null, date: null };
  const parsed = Number(latest.value);
  return Number.isFinite(parsed) ? { value: parsed, date: latest.date ?? null } : { value: null, date: null };
}

export async function GET(req: Request) {
  const rl = await hit(`macro-credit-spreads:${clientIp(req)}`, 30, 60_000);
  if (!rl.ok) return tooMany(rl.retryAfter);
  const apiKey = process.env.FRED_API_KEY?.trim();
  const retrieved_at = new Date().toISOString();

  if (!apiKey) {
    return NextResponse.json({
      status: 'unconfigured',
      source: 'FRED (St. Louis Fed)',
      message: 'Set FRED_API_KEY on the server to enable live daily IG/HY OAS spreads and Treasury yields.',
      retrieved_at,
      series: SERIES_META.map((m) => ({ ...m, value: null, date: null })),
    });
  }

  try {
    const results = await Promise.all(
      SERIES_META.map(async (meta) => {
        const obs = await fetchFredSeries(meta.id, apiKey);
        const value = obs.value != null && meta.unit === 'bps' ? Math.round(obs.value * 100) : obs.value;
        return { ...meta, value, date: obs.date };
      }),
    );
    const hasAny = results.some((r) => r.value !== null);
    return NextResponse.json({
      status: hasAny ? 'live' : 'error',
      source: 'FRED (St. Louis Fed)',
      retrieved_at,
      series: results,
    });
  } catch {
    return NextResponse.json(
      {
        status: 'error',
        source: 'FRED (St. Louis Fed)',
        message: 'Failed to reach FRED API.',
        retrieved_at,
        series: SERIES_META.map((m) => ({ ...m, value: null, date: null })),
      },
      { status: 502 },
    );
  }
}
