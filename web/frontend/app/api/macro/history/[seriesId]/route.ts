import { NextResponse } from 'next/server';
import { clientIp, hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

const FRED_ATTRIBUTION =
  'This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis.';
const FRED_TERMS_URL = 'https://fred.stlouisfed.org/docs/api/terms_of_use.html';
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const FRED_TIMEOUT_MS = 10_000;

interface RegistryEntry {
  label: string;
  unit: 'pct' | 'bps' | 'index';
  source: string;
  isThirdPartyRestricted: boolean;
}

const SERIES_REGISTRY: Record<string, RegistryEntry> = {
  BAMLC0A0CM: { label: 'US IG OAS', unit: 'bps', source: 'FRED / ICE Data Indices', isThirdPartyRestricted: true },
  BAMLH0A0HYM2: { label: 'US HY OAS', unit: 'bps', source: 'FRED / ICE Data Indices', isThirdPartyRestricted: true },
  DGS2: { label: '2Y Treasury', unit: 'pct', source: 'FRED / Federal Reserve Board (H.15)', isThirdPartyRestricted: false },
  DGS10: { label: '10Y Treasury', unit: 'pct', source: 'FRED / Federal Reserve Board (H.15)', isThirdPartyRestricted: false },
  T10Y2Y: { label: '10Y-2Y Treasury Spread', unit: 'bps', source: 'FRED / St. Louis Fed', isThirdPartyRestricted: false },
  DGS3MO: { label: '3M Treasury', unit: 'pct', source: 'FRED / Federal Reserve Board (H.15)', isThirdPartyRestricted: false },
  SOFR: { label: 'SOFR', unit: 'pct', source: 'FRED / NY Fed', isThirdPartyRestricted: false },
  FEDFUNDS: { label: 'Effective Fed Funds Rate', unit: 'pct', source: 'FRED / Federal Reserve Board', isThirdPartyRestricted: false },
  NFCI: { label: 'Chicago Fed NFCI', unit: 'index', source: 'FRED / Chicago Fed', isThirdPartyRestricted: false },
};

function allowThirdParty(): boolean {
  const raw = process.env.FRED_ALLOW_THIRD_PARTY_REDISTRIBUTION?.trim().toLowerCase();
  if (raw === 'false' || raw === '0') return false;
  return true;
}

export async function GET(
  req: Request,
  context: { params: Promise<{ seriesId: string }> },
) {
  const rl = await hit(`macro-history:${clientIp(req)}`, 30, 60_000);
  if (!rl.ok) return tooMany(rl.retryAfter);

  const { seriesId } = await context.params;
  const id = String(seriesId || '').trim().toUpperCase();
  const meta = Object.prototype.hasOwnProperty.call(SERIES_REGISTRY, id)
    ? SERIES_REGISTRY[id]
    : undefined;
  // Strict allowlist prevents SSRF / arbitrary FRED URL injection.
  if (!meta) {
    return NextResponse.json(
      { ok: false, error: 'Unsupported or unknown FRED series ID.' },
      { status: 400 },
    );
  }

  if (meta.isThirdPartyRestricted && !allowThirdParty()) {
    return NextResponse.json(
      {
        ok: false,
        status: 'restricted',
        series_id: id,
        attribution: FRED_ATTRIBUTION,
        terms_url: FRED_TERMS_URL,
        error: 'Third-party series display is disabled pending redistribution licensing.',
      },
      { status: 403 },
    );
  }

  const apiKey = process.env.FRED_API_KEY?.trim();
  const retrieved_at = new Date().toISOString();
  if (!apiKey) {
    return NextResponse.json({
      ok: false,
      status: 'unconfigured',
      series_id: id,
      label: meta.label,
      unit: meta.unit,
      source: meta.source,
      attribution: FRED_ATTRIBUTION,
      terms_url: FRED_TERMS_URL,
      retrieved_at,
      observations: [],
    });
  }

  const reqUrl = new URL(req.url);
  const start = reqUrl.searchParams.get('start');
  const end = reqUrl.searchParams.get('end');
  const asOf = reqUrl.searchParams.get('as_of');

  const params = new URLSearchParams({
    series_id: id,
    api_key: apiKey,
    file_type: 'json',
    sort_order: 'asc',
  });
  if (start && ISO_DATE_RE.test(start)) params.set('observation_start', start);
  if (end && ISO_DATE_RE.test(end)) params.set('observation_end', end);
  // ALFRED point-in-time vintage support to prevent look-ahead bias from revised releases.
  if (asOf && ISO_DATE_RE.test(asOf)) {
    params.set('realtime_start', asOf);
    params.set('realtime_end', asOf);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FRED_TIMEOUT_MS);
  try {
    const upstream = `https://api.stlouisfed.org/fred/series/observations?${params.toString()}`;
    const res = await fetch(upstream, { next: { revalidate: 3600 }, signal: controller.signal });
    if (!res.ok) {
      return NextResponse.json(
        {
          ok: false,
          status: 'error',
          series_id: id,
          attribution: FRED_ATTRIBUTION,
          terms_url: FRED_TERMS_URL,
          retrieved_at,
          error: `FRED API returned HTTP ${res.status}.`,
        },
        { status: res.status === 429 ? 429 : 502 },
      );
    }
    const json = (await res.json()) as { observations?: { date?: string; value?: string }[] };
    const observations = (json.observations ?? [])
      .filter((o) => o.date && o.value && o.value !== '.')
      .map((o) => {
        const raw = Number(o.value);
        if (!Number.isFinite(raw)) return null;
        const value = meta.unit === 'bps' ? Math.round(raw * 100) : raw;
        return { date: o.date as string, value };
      })
      .filter((o): o is { date: string; value: number } => o !== null);

    return NextResponse.json({
      ok: true,
      status: 'live',
      series_id: id,
      label: meta.label,
      unit: meta.unit,
      source: meta.source,
      as_of: asOf && ISO_DATE_RE.test(asOf) ? asOf : null,
      attribution: FRED_ATTRIBUTION,
      terms_url: FRED_TERMS_URL,
      retrieved_at,
      observations,
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        status: 'error',
        series_id: id,
        attribution: FRED_ATTRIBUTION,
        terms_url: FRED_TERMS_URL,
        retrieved_at,
        error: 'Failed to reach FRED API.',
      },
      { status: 502 },
    );
  } finally {
    clearTimeout(timer);
  }
}
