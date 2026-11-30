import { NextResponse } from 'next/server';
import { requireWorkspace } from '@/lib/server/requireUser';

export const dynamic = 'force-dynamic';

export interface FeedGatewayStatus {
  name: string;
  category: 'Crypto Spot' | 'Crypto Perpetuals' | 'Global Equities & FX' | 'US Equities IEX';
  endpoint: string;
  status: 'online' | 'degraded' | 'offline';
  latencyMs: number;
  lastChecked: number;
  simulated: false;
  details?: string;
}

export interface MarketConnectivityReport {
  overallStatus: 'optimal' | 'degraded' | 'offline';
  averageLatencyMs: number;
  activeGatewaysCount: number;
  totalGatewaysCount: number;
  realDataEnforced: true;
  simulatedAllowed: false;
  timestamp: number;
  feeds: FeedGatewayStatus[];
}

async function pingEndpoint(
  name: string,
  category: FeedGatewayStatus['category'],
  url: string,
  headers?: Record<string, string>,
): Promise<FeedGatewayStatus> {
  const start = performance.now();
  const lastChecked = Date.now();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);

    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'SpectraLabs-ConnectivityProbe/1.0',
        ...headers,
      },
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const latencyMs = Math.round(performance.now() - start);

    if (resp.ok) {
      return {
        name,
        category,
        endpoint: new URL(url).hostname,
        status: latencyMs < 800 ? 'online' : 'degraded',
        latencyMs,
        lastChecked,
        simulated: false,
        details: `HTTP ${resp.status} - Live response in ${latencyMs}ms`,
      };
    } else {
      return {
        name,
        category,
        endpoint: new URL(url).hostname,
        status: 'degraded',
        latencyMs,
        lastChecked,
        simulated: false,
        details: `HTTP ${resp.status}`,
      };
    }
  } catch (err: unknown) {
    const latencyMs = Math.round(performance.now() - start);
    const msg = err instanceof Error ? err.message : 'Connection failed';
    return {
      name,
      category,
      endpoint: new URL(url).hostname,
      status: 'offline',
      latencyMs,
      lastChecked,
      simulated: false,
      details: msg,
    };
  }
}

export async function GET() {
  const { res } = await requireWorkspace('viewer');
  if (res) return res;

  const results = await Promise.allSettled([
    pingEndpoint('Binance Public Spot', 'Crypto Spot', 'https://api.binance.com/api/v3/ping'),
    pingEndpoint('Binance US-M Perpetuals', 'Crypto Perpetuals', 'https://fapi.binance.com/fapi/v1/ping'),
    pingEndpoint('Coinbase Exchange Feed', 'Crypto Spot', 'https://api.exchange.coinbase.com/time'),
    pingEndpoint(
      'Yahoo Finance Global (Equities & FX)',
      'Global Equities & FX',
      'https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?range=1d&interval=1d',
    ),
  ]);

  const feeds: FeedGatewayStatus[] = results.map((r, idx) => {
    if (r.status === 'fulfilled') return r.value;
    return {
      name: `Gateway ${idx + 1}`,
      category: 'Global Equities & FX',
      endpoint: 'unknown',
      status: 'offline',
      latencyMs: 0,
      lastChecked: Date.now(),
      simulated: false,
      details: 'Probe failed',
    };
  });

  const onlineFeeds = feeds.filter((f) => f.status === 'online' || f.status === 'degraded');
  const validLatencies = onlineFeeds.map((f) => f.latencyMs).filter((l) => l > 0);
  const averageLatencyMs =
    validLatencies.length > 0
      ? Math.round(validLatencies.reduce((a, b) => a + b, 0) / validLatencies.length)
      : 0;

  const overallStatus: MarketConnectivityReport['overallStatus'] =
    onlineFeeds.length >= 3 ? 'optimal' : onlineFeeds.length > 0 ? 'degraded' : 'offline';

  const report: MarketConnectivityReport = {
    overallStatus,
    averageLatencyMs,
    activeGatewaysCount: onlineFeeds.length,
    totalGatewaysCount: feeds.length,
    realDataEnforced: true,
    simulatedAllowed: false,
    timestamp: Date.now(),
    feeds,
  };

  return NextResponse.json(report);
}
