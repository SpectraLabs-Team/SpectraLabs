/**
 * Server-side Structured Portfolio & Quantitative Provenance Builder (Phase 4 & 5).
 *
 * Ensures every numerical metric passed to Ask MathVest carries its exact value, unit,
 * calculation methodology, observation timestamp, source, and availability status —
 * preventing Gemini from mislabeling default 20% volatility or weight-based Effective N,
 * or inventing unavailable VaR/CVaR/sector classifications.
 */

export type MetricStatus = 'verified' | 'estimated_default' | 'unavailable';

export interface ProvenanceMetric {
  value: number | string | null;
  unit: string;
  method: string;
  timestamp: string | null;
  source: string;
  status: MetricStatus;
}

export interface PortfolioEvidence {
  summary: {
    equity: ProvenanceMetric;
    cash: ProvenanceMetric;
    buyingPower: ProvenanceMetric;
    netInvestedValue: ProvenanceMetric;
    grossExposure: ProvenanceMetric;
    grossLeverage: ProvenanceMetric;
    openPositionsCount: ProvenanceMetric;
    volatility: ProvenanceMetric;
    effectiveN: ProvenanceMetric;
    var95_1d: ProvenanceMetric;
    cvar95_1d: ProvenanceMetric;
  };
  sectorExposure: Array<{ sector: string; weightPct: number; marketValueUsd: number }>;
  topHoldings: string;
  engineStatus: string;
}

const KNOWN_SECTORS: Record<string, string> = {
  NVDA: 'Technology / Semiconductors',
  AMD: 'Technology / Semiconductors',
  AVGO: 'Technology / Semiconductors',
  TSM: 'Technology / Semiconductors',
  AAPL: 'Technology / Consumer Hardware',
  MSFT: 'Technology / Software & Cloud',
  GOOGL: 'Communication Services / Internet',
  META: 'Communication Services / Internet',
  AMZN: 'Consumer Discretionary / E-Commerce & Cloud',
  TSLA: 'Consumer Discretionary / Automotive',
  JPM: 'Financials / Banking',
  'HDFCBANK.NS': 'Financials / Indian Banking',
  'ICICIBANK.NS': 'Financials / Indian Banking',
  'RELIANCE.NS': 'Energy & Telecom (India)',
  'TCS.NS': 'Technology / IT Services (India)',
  'INFY.NS': 'Technology / IT Services (India)',
};

export function normalizePortfolioEvidence(raw: unknown): PortfolioEvidence {
  const now = new Date().toISOString();
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const str = (k: string, fallback = 'Unavailable'): string =>
    typeof obj[k] === 'string' && (obj[k] as string).trim() ? (obj[k] as string).trim() : fallback;
  const numOrNull = (k: string): number | null => {
    const v = Number(obj[k]);
    return Number.isFinite(v) ? v : null;
  };

  const rawPositions = Array.isArray(obj.positions)
    ? (obj.positions as Array<{ symbol?: string; marketValue?: number; sector?: string }>)
    : [];

  const totalGross = rawPositions.reduce((s, p) => s + Math.abs(Number(p.marketValue ?? 0)), 0);
  const sectorMap = new Map<string, number>();
  for (const pos of rawPositions) {
    const sym = String(pos.symbol ?? '').trim().toUpperCase();
    const mv = Math.abs(Number(pos.marketValue ?? 0));
    if (!sym || !Number.isFinite(mv) || mv <= 0) continue;
    const sec =
      typeof pos.sector === 'string' && pos.sector.trim()
        ? pos.sector.trim()
        : KNOWN_SECTORS[sym] ?? 'Unclassified / Unknown';
    sectorMap.set(sec, (sectorMap.get(sec) ?? 0) + mv);
  }

  const sectorExposure = [...sectorMap.entries()]
    .map(([sector, mv]) => ({
      sector,
      marketValueUsd: Number(mv.toFixed(2)),
      weightPct: totalGross > 0 ? Number(((mv / totalGross) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.weightPct - a.weightPct);

  const engineVol = numOrNull('engineCovarianceVol');
  const clientModelVol = str('modelVol', '');
  const hasRealCovVol = engineVol != null && engineVol > 0;

  const var95 = numOrNull('var95');
  const cvar95 = numOrNull('cvar95');
  const posCount = numOrNull('posCount') ?? rawPositions.length;

  return {
    summary: {
      equity: {
        value: str('equity'),
        unit: 'USD',
        method: 'Account cash + mark-to-market open positions',
        timestamp: now,
        source: 'MathVest PortfolioContext',
        status: obj.equity ? 'verified' : 'unavailable',
      },
      cash: {
        value: str('cash'),
        unit: 'USD',
        method: 'Settled cash balance (distinct from margin buying power)',
        timestamp: now,
        source: 'MathVest PortfolioContext',
        status: obj.cash ? 'verified' : 'unavailable',
      },
      buyingPower: {
        value: str('buyingPower'),
        unit: 'USD',
        method: 'Account purchasing power including eligible margin',
        timestamp: now,
        source: 'MathVest PortfolioContext',
        status: obj.buyingPower ? 'verified' : 'unavailable',
      },
      netInvestedValue: {
        value: str('netValue'),
        unit: 'USD',
        method: 'Σ(qty × last_price)',
        timestamp: now,
        source: 'MathVest portfolioStats',
        status: obj.netValue ? 'verified' : 'unavailable',
      },
      grossExposure: {
        value: totalGross > 0 ? `$${totalGross.toFixed(2)}` : str('grossExposure'),
        unit: 'USD',
        method: 'Σ|qty × last_price|',
        timestamp: now,
        source: 'MathVest portfolioStats',
        status: totalGross > 0 || obj.grossExposure ? 'verified' : 'unavailable',
      },
      grossLeverage: {
        value: str('grossLeverage'),
        unit: 'x',
        method: 'gross_exposure / equity',
        timestamp: now,
        source: 'MathVest PortfolioContext',
        status: obj.grossLeverage ? 'verified' : 'unavailable',
      },
      openPositionsCount: {
        value: posCount,
        unit: 'positions',
        method: 'Count of open non-zero holdings',
        timestamp: now,
        source: 'MathVest PortfolioContext',
        status: 'verified',
      },
      volatility: hasRealCovVol
        ? {
            value: `${(engineVol * 100).toFixed(2)}%`,
            unit: 'annualized %',
            method: 'Covariance-weighted σ_p = sqrt(w^T Σ w) from spectra-risk',
            timestamp: now,
            source: 'spectra-risk engine',
            status: 'verified',
          }
        : {
            value: clientModelVol || 'Unavailable',
            unit: 'annualized %',
            method:
              'Unweighted mean of position volatilities (20% default for missing series) — NOT covariance sqrt(w^T Σ w)',
            timestamp: now,
            source: 'MathVest portfolioStats heuristic',
            status: clientModelVol ? 'estimated_default' : 'unavailable',
          },
      effectiveN: {
        value: str('effectiveN'),
        unit: 'holdings',
        method: 'Weight-based inverse HHI: 1 / Σ(w_i²) (NOT correlation-adjusted independent bets)',
        timestamp: now,
        source: 'MathVest portfolioStats',
        status: obj.effectiveN ? 'verified' : 'unavailable',
      },
      var95_1d: {
        value: var95 != null ? `${var95.toFixed(2)}%` : 'Unavailable',
        unit: '1D 95% % of equity',
        method: 'Run Risk & Stress Lab to compute Historical/Monte Carlo VaR',
        timestamp: var95 != null ? now : null,
        source: var95 != null ? 'spectra-risk engine' : 'Not yet computed',
        status: var95 != null ? 'verified' : 'unavailable',
      },
      cvar95_1d: {
        value: cvar95 != null ? `${cvar95.toFixed(2)}%` : 'Unavailable',
        unit: '1D 95% Expected Shortfall',
        method: 'Run Risk & Stress Lab to compute CVaR / Expected Shortfall',
        timestamp: cvar95 != null ? now : null,
        source: cvar95 != null ? 'spectra-risk engine' : 'Not yet computed',
        status: cvar95 != null ? 'verified' : 'unavailable',
      },
    },
    sectorExposure,
    topHoldings: str('topSymbols', 'No open positions'),
    engineStatus: str('engineStatus', 'unknown'),
  };
}
