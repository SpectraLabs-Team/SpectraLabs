'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDownUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Flame,
  Info,
  Layers,
  RefreshCw,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  analyzeCreditSpreadRisk,
  fetchSampleSpreadPortfolio,
  fetchUnifiedRiskOverview,
  type CreditSpreadAnalysis,
  type SpreadPositionInput,
  type SpreadStressScenario,
  type UnifiedRiskOverview,
} from '@/lib/creditSpreadRisk';
import { cn } from '@/lib/utils';
import { InfoTip } from '@/components/ui/MetricInfo';
import type { StudioTab } from './StudioShell';
import {
  DataOriginBanner,
  EmptyUnavailableState,
  MethodologyPanel,
  QuickTipBanner,
  ObservedVsModelBadge,
  RiskKpiCard,
  fmtBps,
  fmtPct,
  fmtUsd,
} from './risk/InstitutionalRiskShared';
import { LiveFredSpreadsStrip } from './risk/LiveFredSpreadsStrip';
import { SavedCreditBooksControl } from './risk/SavedCreditBooksControl';
import { CreditSpreadChartsSection } from './CreditSpreadChartsSection';
import { CreditSpreadStressPanel } from './CreditSpreadStressPanel';
import { CreditSpreadPositionsTable } from './CreditSpreadPositionsTable';
import { CreditSpreadAddBondModal } from './CreditSpreadAddBondModal';
import { validateCreditCsv } from '@/lib/creditCsvValidation';

type SpreadSection = 'overview' | 'stress' | 'positions';
type SortKey = 'cs01' | 'market_value' | 'current_oas_bps' | 'spread_var';

const SPREAD_GLOSSARY = [
  {
    term: 'Spread Duration',
    formula: 'D_spread = -(1/P)(∂P/∂s)',
    explanation:
      'Percentage price sensitivity of a credit instrument to a 100 bps parallel shift in Option-Adjusted Spread (OAS).',
  },
  {
    term: 'CS01 (Credit Spread 01)',
    formula: 'MV × D_spread × 0.0001',
    explanation:
      'Dollar mark-to-market loss for a +1 bps parallel credit spread widening.',
  },
  {
    term: 'Convexity-Adjusted MtM Impact',
    formula: '−CS01·Δs + 0.5·Conv·MV·(Δs)²',
    explanation:
      'Second-order Taylor approximation capturing positive convexity cushion under large widening or tightening shocks.',
  },
  {
    term: 'Credit Spread VaR & CVaR',
    formula: 'Quantile_α(Σ CS01_i·Δs_i) × √h',
    explanation:
      'Historical simulation (or parametric OAS vol fallback) tail mark-to-market loss over the chosen holding horizon.',
  },
];

interface SpreadTooltipPayloadEntry {
  name?: string | number;
  value?: string | number;
  color?: string;
}

function SpreadChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: SpreadTooltipPayloadEntry[];
  label?: string | number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-ink/[0.08] bg-white px-3 py-2 text-xs text-ink shadow-md dark:border-ink/15 dark:bg-zinc-900 dark:text-zinc-100">
      <div className="mb-1 font-semibold text-emerald-900 dark:text-emerald-300">{String(label ?? '')}</div>
      <div className="space-y-0.5 font-mono">
        {payload.map((entry, idx) => (
          <div key={`${String(entry.name)}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-ink/75 dark:text-zinc-300">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: entry.color ?? '#059669' }} />
              {String(entry.name ?? '')}
            </span>
            <span className="font-semibold tabular-nums text-ink dark:text-zinc-100">
              {typeof entry.value === 'number' ? entry.value.toFixed(2) : String(entry.value ?? '')}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CreditSpreadRiskLab({ onNavigateTab }: { onNavigateTab?: (tab: StudioTab) => void }) {
  const [section, setSection] = useState<SpreadSection>('overview');
  const [showAddBondModal, setShowAddBondModal] = useState(false);
  const [executiveView, setExecutiveView] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [activePreset, setActivePreset] = useState('');
  const [whatIfSpreadBps, setWhatIfSpreadBps] = useState(0);
  const [positions, setPositions] = useState<SpreadPositionInput[]>([]);
  const [confidence, setConfidence] = useState<number>(0.99);
  const [horizonDays, setHorizonDays] = useState<number>(10);
  const [analysis, setAnalysis] = useState<CreditSpreadAnalysis | null>(null);
  const [unified, setUnified] = useState<UnifiedRiskOverview | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('cs01');
  const [sortDesc, setSortDesc] = useState<boolean>(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Custom Spread Shock
  const [igShock, setIgShock] = useState<number>(75);
  const [hyShock, setHyShock] = useState<number>(220);
  const [shockSector, setShockSector] = useState<string>('ALL');

  const requestIdRef = useRef(0);

  const runAnalysis = useCallback(
    async (
      book: SpreadPositionInput[],
      conf: number,
      hDays: number,
      customScenarios?: SpreadStressScenario[],
    ) => {
      if (book.length === 0) {
        setAnalysis(null);
        setLoading(false);
        return;
      }
      const reqId = ++requestIdRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await analyzeCreditSpreadRisk(
          book,
          { confidence: conf, horizon_days: hDays },
          customScenarios,
        );
        if (reqId === requestIdRef.current) {
          setAnalysis(res);
        }
      } catch (e) {
        if (reqId === requestIdRef.current) {
          setError(e instanceof Error ? e.message : 'Failed to compute credit spread risk.');
        }
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [],
  );

  const loadSample = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sample, uni] = await Promise.all([
        fetchSampleSpreadPortfolio(),
        fetchUnifiedRiskOverview(),
      ]);
      setPositions(sample.positions);
      setUnified(uni);
      await runAnalysis(sample.positions, confidence, horizonDays);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load illustrative spread book.');
      setLoading(false);
    }
  }, [confidence, horizonDays, runAnalysis]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [sample, uni] = await Promise.all([
          fetchSampleSpreadPortfolio(),
          fetchUnifiedRiskOverview(),
        ]);
        if (!active) return;
        setPositions(sample.positions);
        setUnified(uni);
        await runAnalysis(sample.positions, confidence, horizonDays);
      } catch (e) {
        if (!active) return;
        setError(e instanceof Error ? e.message : 'Failed to load illustrative spread book.');
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleParamChange = (nextConf: number, nextHorizon: number) => {
    setConfidence(nextConf);
    setHorizonDays(nextHorizon);
    void runAnalysis(positions, nextConf, nextHorizon);
  };

  const handleCustomStress = () => {
    const custom: SpreadStressScenario = {
      id: 'custom_spread_shock',
      name: 'Custom Spread Widening/Tightening Shock',
      description: `IG ${igShock >= 0 ? '+' : ''}${igShock} bps / HY ${hyShock >= 0 ? '+' : ''}${hyShock} bps${shockSector === 'ALL' ? '' : ` (${shockSector})`}`,
      ig_shock_bps: igShock,
      hy_shock_bps: hyShock,
      target_sector: shockSector === 'ALL' ? null : shockSector,
    };
    const existing =
      analysis?.stress_scenarios
        .map((s) => s.scenario)
        .filter((s) => s.id !== 'custom_spread_shock') ?? [];
    void runAnalysis(positions, confidence, horizonDays, [...existing, custom]);
  };

  const sectors = useMemo(() => {
    if (!analysis) return [];
    return Array.from(new Set(analysis.positions.map((p) => p.sector))).sort();
  }, [analysis]);

  const filteredPositions = useMemo(() => {
    if (!analysis) return [];
    const q = search.trim().toLowerCase();
    return analysis.positions
      .filter(
        (p) =>
          !q ||
          p.issuer.toLowerCase().includes(q) ||
          p.instrument_id.toLowerCase().includes(q) ||
          p.sector.toLowerCase().includes(q),
      )
      .sort((a, b) => {
        const diff = a[sortKey] - b[sortKey];
        return sortDesc ? -diff : diff;
      });
  }, [analysis, search, sortKey, sortDesc]);

  const shockChartData = useMemo(() => {
    if (!analysis) return [];
    return analysis.shock_ladder.map((p) => ({
      label: `${p.shock_bps > 0 ? '+' : ''}${p.shock_bps} bps`,
      linearM: Number((p.linear_mtm_impact / 1e6).toFixed(3)),
      convexityM: Number((p.convexity_adjusted_mtm_impact / 1e6).toFixed(3)),
    }));
  }, [analysis]);

  return (
    <div className="space-y-4 pb-12">
      <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-emerald-900 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-white dark:bg-emerald-700">
                SPREAD RISK · OAS / CS01
              </span>
              <Link
                href="/learn/metrics/spread-cs01-duration"
                className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/60 px-2.5 py-0.5 text-[11px] font-medium text-emerald-900 transition hover:bg-emerald-100/80 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-200"
              >
                Learn more →
              </Link>
            </div>
            <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-ink">Credit Spread Risk Analytics</h2>
            <p className="mt-1 text-sm text-ink/65">
              OAS monitoring, Spread Duration, CS01 sensitivity, historical spread movement &amp; VaR/CVaR, rating/sector spread comparisons, and convexity-adjusted MtM stress testing.
            </p>
          </div>
        </div>
        <div className="mt-4 flex w-full flex-wrap items-center justify-between gap-2 border-t border-ink/[0.07] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Spread VaR confidence"
              value={confidence}
              onChange={(e) => handleParamChange(Number(e.target.value), horizonDays)}
              className="rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink dark:bg-zinc-900"
            >
              <option value={0.95}>95% Spread VaR</option>
              <option value={0.99}>99% Spread VaR</option>
            </select>
            <select
              aria-label="Spread VaR horizon"
              value={horizonDays}
              onChange={(e) => handleParamChange(confidence, Number(e.target.value))}
              className="rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 font-mono text-xs text-ink dark:bg-zinc-900"
            >
              <option value={1}>1D Horizon</option>
              <option value={10}>10D Horizon</option>
              <option value={21}>21D (1M) Horizon</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Load Spread Risk preset"
              value={activePreset}
              onChange={(e) => {
                const p = e.target.value;
                setActivePreset(p);
                if (p === 'tail') void handleParamChange(0.99, 21);
                else if (p === 'daily') void handleParamChange(0.95, 1);
                else if (p === 'base') void handleParamChange(0.99, 10);
              }}
              className="rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs text-ink dark:bg-zinc-900"
            >
              <option value="">Load Preset…</option>
              <option value="base">Standard 10D (99% VaR)</option>
              <option value="tail">1M Tail 21D (99% VaR)</option>
              <option value="daily">Daily 1D (95% VaR)</option>
            </select>
            <button
              type="button"
              onClick={() => {
                if (!analysis) return;
                const summary = [
                  `Credit Spread Risk Summary (${analysis.summary.instrument_count} instruments)`,
                  `Market Value: ${fmtUsd(analysis.summary.total_market_value, true)} | Weighted Avg OAS: ${fmtBps(analysis.summary.weighted_avg_oas_bps)}`,
                  `Aggregate CS01: ${fmtUsd(analysis.summary.total_cs01)}/bp | Avg Spread Dur: ${analysis.summary.weighted_avg_spread_duration.toFixed(2)} yrs`,
                  `Spread VaR (${(analysis.summary.confidence * 100).toFixed(0)}%, ${analysis.summary.horizon_days}D): ${fmtUsd(analysis.summary.spread_var, true)} | +100 bps MtM: ${fmtUsd(analysis.summary.mtm_impact_plus_100bps, true)}`,
                ].join('\n');
                void navigator.clipboard?.writeText(summary);
                setCopiedSummary(true);
                setTimeout(() => setCopiedSummary(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs font-medium text-ink/80 transition hover:bg-ink/[0.04] hover:text-ink dark:bg-zinc-900"
            >
              {copiedSummary ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedSummary ? 'Copied' : 'Copy Summary'}
            </button>
            <details className="relative">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg border border-ink/15 bg-white px-3 py-1.5 text-xs font-medium text-ink/80 transition hover:bg-ink/[0.04] hover:text-ink dark:bg-zinc-900 [&::-webkit-details-marker]:hidden">
                Actions ▾
              </summary>
              <div className="absolute right-0 z-30 mt-1.5 flex w-44 flex-col gap-0.5 rounded-xl border border-ink/[0.08] bg-white p-1.5 shadow-lg dark:border-ink/15 dark:bg-zinc-900">
                <button
                  type="button"
                  onClick={() => {
                    const tpl = [
                      'instrument_id,issuer,rating,sector,market_value,oas_bps,spread_duration,cs01',
                      'BOND-1,Apple Inc 2030,AA,Technology,12000000,55,5.2,6240',
                      'BOND-2,Ford Motor 2029,BB,Consumer,8000000,310,4.1,3280',
                    ].join('\n');
                    const blob = new Blob([tpl], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'credit-spread-template.csv';
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  title="Download 8-column Spread Risk CSV template"
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink/80 transition hover:bg-ink/[0.05] hover:text-ink"
                >
                  Template
                </button>
                <label className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink/80 transition hover:bg-ink/[0.05] hover:text-ink">
                  Import CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file || !analysis) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const text = String(reader.result ?? '');
                        const validation = validateCreditCsv('spread', text);
                        if (validation.missingColumns.length > 0) {
                          setError(`CSV missing required columns: ${validation.missingColumns.join(', ')}`);
                          return;
                        }
                        if (validation.validRows.length === 0) {
                          const firstErr = validation.errors[0];
                          setError(
                            firstErr
                              ? `CSV import failed (row ${firstErr.row}, ${firstErr.column}): ${firstErr.message}`
                              : 'CSV contained no valid rows to import.',
                          );
                          return;
                        }
                        setError(
                          validation.errors.length > 0
                            ? `Imported ${validation.validRows.length} rows (${validation.errors.length} invalid row value(s) skipped).`
                            : null,
                        );
                        const base = positions[0];
                        const nextPositions: SpreadPositionInput[] = validation.validRows.map((row, idx) => ({
                          ...(base ?? {
                            sector: 'Corporate',
                            maturity_years: 5,
                            spread_convexity: 0,
                            currency: 'USD',
                            data_origin: 'user_input',
                          }),
                          instrument_id: String(row.instrument_id || `BOND-${idx + 1}`),
                          issuer: String(row.issuer || `Issuer ${idx + 1}`),
                          rating: String(row.rating || 'BBB'),
                          sector: String(row.sector || base?.sector || 'Corporate'),
                          market_value: Number(row.market_value) || 0,
                          current_oas_bps: Number(row.current_oas_bps) || 0,
                          spread_duration_years: Number(row.spread_duration_years) || 0,
                          data_origin: 'user_input',
                        }));
                        setPositions(nextPositions);
                        void runAnalysis(nextPositions, confidence, horizonDays);
                      };
                      reader.readAsText(file);
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (!analysis) return;
                    const header = 'instrument_id,issuer,rating,sector,market_value,oas_bps,spread_duration,cs01';
                    const rows = analysis.positions.map((p) =>
                      [p.instrument_id, `"${p.issuer.replace(/"/g, '""')}"`, p.rating, p.sector, p.market_value, p.current_oas_bps, p.spread_duration, p.cs01].join(','),
                    );
                    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'credit-spread-positions.csv';
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink/80 transition hover:bg-ink/[0.05] hover:text-ink"
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfidence(0.99);
                    setHorizonDays(10);
                    setActivePreset('');
                    setWhatIfSpreadBps(0);
                    void loadSample();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink/80 transition hover:bg-ink/[0.05] hover:text-ink"
                >
                  <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
                  Reset
                </button>
              </div>
            </details>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200"
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </span>
          <button
            type="button"
            onClick={() => void loadSample()}
            className="rounded-lg border border-rose-500/40 bg-white/80 px-2.5 py-1 text-[11px] font-medium text-rose-700 transition hover:bg-rose-50 dark:bg-zinc-900 dark:text-rose-200 dark:hover:bg-rose-950/60"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !analysis && (
        <div className="space-y-4 animate-pulse" aria-label="Loading credit spread risk analysis">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((k) => (
              <div key={k} className="h-24 rounded-2xl border border-ink/[0.08] bg-white p-4 dark:border-ink/15 dark:bg-zinc-900" />
            ))}
          </div>
          <div className="h-72 rounded-2xl border border-ink/[0.08] bg-white p-5 dark:border-ink/15 dark:bg-zinc-900" />
        </div>
      )}

      {!loading && !analysis && !error && (
        <EmptyUnavailableState
          title="No Fixed-Income Spread Positions Loaded"
          description="Load the explicitly labeled illustrative corporate bond portfolio to compute CS01, Spread Duration, Spread VaR/CVaR, and shock ladders."
          actionLabel="Load Illustrative Bond Book"
          onAction={() => void loadSample()}
        />
      )}

      {analysis && (
        <>
          <LiveFredSpreadsStrip />
          <SavedCreditBooksControl
            kind="spread"
            getPayload={() => analysis}
            onLoadPayload={(payload) => {
              if (payload && typeof payload === 'object') setAnalysis(payload as CreditSpreadAnalysis);
            }}
          />
          {/* KPI Strip (4 focused cards) */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <RiskKpiCard
                label="Fixed Income Market Value"
                value={fmtUsd(analysis.summary.total_market_value, true)}
                subtext={`${analysis.summary.instrument_count} instruments · Avg OAS: ${fmtBps(analysis.summary.weighted_avg_oas_bps)}`}
                badge="sample"
              />
              <span className="absolute bottom-4 right-3.5">
                <InfoTip metric="spread_oas_ratings" />
              </span>
            </div>
            <div className="relative">
              <RiskKpiCard
                label="Aggregate CS01 ($/bp)"
                value={fmtUsd(analysis.summary.total_cs01)}
                subtext={`Avg Spread Dur: ${analysis.summary.weighted_avg_spread_duration.toFixed(2)} yrs`}
                badge="model"
              />
              <span className="absolute bottom-4 right-3.5">
                <InfoTip metric="spread_cs01_duration" />
              </span>
            </div>
            <div className="relative">
              <RiskKpiCard
                label={`Spread VaR (${(analysis.summary.confidence * 100).toFixed(0)}%, ${analysis.summary.horizon_days}D)`}
                value={fmtUsd(analysis.summary.spread_var, true)}
                subtext={`Spread CVaR: ${fmtUsd(analysis.summary.spread_cvar, true)}`}
                badge="model"
              />
              <span className="absolute bottom-4 right-3.5">
                <InfoTip metric="spread_var_cvar" />
              </span>
            </div>
            <div className="relative">
              <RiskKpiCard
                label="+100 bps MtM Impact"
                value={fmtUsd(analysis.summary.mtm_impact_plus_100bps, true)}
                subtext={`-50 bps rally: ${fmtUsd(analysis.summary.mtm_impact_minus_50bps, true)}`}
                badge="model"
              />
              <span className="absolute bottom-4 right-3.5">
                <InfoTip metric="spread_cs01_duration" />
              </span>
            </div>
          </div>

          {/* Plain-English Spread Risk Summary */}
          <QuickTipBanner tip="Pick a preset above, click any sector row to filter positions, or toggle Executive View for a 1-screen summary." />
          <div className="sticky top-2 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/[0.08] border-l-4 border-l-emerald-900 bg-white px-4 py-3 text-xs text-ink/85 shadow-xs dark:border-ink/15 dark:border-l-emerald-500 dark:bg-zinc-900 dark:text-zinc-200">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex shrink-0 items-center rounded bg-emerald-900 px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider text-white dark:bg-emerald-700">
                Bottom Line
              </span>
              <span>
                Every +1 bp of spread widening costs{' '}
                <strong className="font-mono font-semibold tabular-nums text-ink">{fmtUsd(analysis.summary.total_cs01)}</strong>{' '}
                in MtM; a +100 bps shock impacts the book by{' '}
                <strong className="font-mono font-semibold tabular-nums text-ink">{fmtUsd(analysis.summary.mtm_impact_plus_100bps, true)}</strong>.
              </span>
            </span>
            {whatIfSpreadBps !== 0 && (
              <span className="whitespace-nowrap shrink-0 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-200">
                What-If ({whatIfSpreadBps >= 0 ? `+${whatIfSpreadBps}` : whatIfSpreadBps} bps): {fmtUsd(-analysis.summary.total_cs01 * whatIfSpreadBps, true)} vs Baseline
              </span>
            )}
          </div>

          {/* Consolidated 3-View Underline Tabs */}
          <div
            role="tablist"
            aria-label="Credit Spread Risk sections"
            onKeyDown={(e) => {
              const order: SpreadSection[] = ['overview', 'stress', 'positions'];
              const idx = order.indexOf(section);
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                setExecutiveView(false);
                setSection(order[(idx + 1) % order.length]);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                setExecutiveView(false);
                setSection(order[(idx - 1 + order.length) % order.length]);
              } else if (e.key === 'Home') {
                e.preventDefault();
                setExecutiveView(false);
                setSection(order[0]);
              } else if (e.key === 'End') {
                e.preventDefault();
                setExecutiveView(false);
                setSection(order[order.length - 1]);
              }
            }}
            className="flex flex-wrap items-center gap-1.5 rounded-xl border border-ink/[0.08] bg-white p-1.5 shadow-xs dark:border-ink/15 dark:bg-zinc-900"
          >
            {(
              [
                { id: 'overview', label: 'Overview & Trends' },
                { id: 'stress', label: 'Stress Scenarios' },
                { id: 'positions', label: `Instruments & Methodology (${analysis.positions.length})` },
              ] as { id: SpreadSection; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={section === t.id && !executiveView}
                onClick={() => {
                  setExecutiveView(false);
                  setSection(t.id);
                }}
                className={cn(
                  'whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition',
                  section === t.id && !executiveView
                    ? 'bg-emerald-900 font-semibold text-white shadow-xs dark:bg-emerald-700'
                    : 'text-ink/65 hover:bg-ink/[0.05] hover:text-ink',
                )}
              >
                {t.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setExecutiveView((v) => !v);
                setSection('overview');
              }}
              className={cn(
                'ml-auto rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition',
                executiveView
                  ? 'border-emerald-600/40 bg-emerald-600/15 text-emerald-800 dark:text-emerald-300'
                  : 'border-ink/15 text-ink/65 hover:border-ink/30 hover:text-ink',
              )}
            >
              {executiveView ? 'Exit Executive View' : 'Executive View'}
            </button>
          </div>

          {/* Executive View: compact 1-screen summary */}
          {executiveView && (
            <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/10 pb-3">
                <div>
                  <span className="rounded-md bg-emerald-900 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white dark:bg-emerald-700">
                    Executive Summary
                  </span>
                  <h3 className="mt-1 text-sm font-semibold text-ink">
                    Top CS01 Spread Exposures ({(analysis.summary.confidence * 100).toFixed(0)}%, {analysis.summary.horizon_days}D VaR)
                  </h3>
                </div>
                <span className="font-mono text-xs text-ink/60">
                  {analysis.summary.instrument_count} bonds · Avg OAS {fmtBps(analysis.summary.weighted_avg_oas_bps)}
                </span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {analysis.positions.slice(0, 4).map((pos) => (
                  <div
                    key={pos.instrument_id}
                    className="flex items-center justify-between rounded-xl border border-ink/[0.08] bg-zinc-50/70 px-3.5 py-2.5 text-xs dark:border-ink/15 dark:bg-zinc-800/40"
                  >
                    <div>
                      <div className="font-medium text-ink">{pos.issuer}</div>
                      <div className="text-[11px] text-ink/55">{pos.rating} · {pos.sector}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="font-semibold text-sky-700 dark:text-sky-300">{fmtUsd(pos.cs01)}/bp</div>
                      <div className="text-[10px] text-ink/55">OAS {fmtBps(pos.current_oas_bps)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Section 1: Rating & Sector Spread Comparisons */}
          {section === 'overview' && (
            <CreditSpreadChartsSection
              analysis={analysis}
              onSelectSector={(sector) => {
                setSearch(sector);
                setSection('positions');
              }}
            />
          )}

          {/* Section 3: Shock Ladder & Stress Tests */}
          {section === 'stress' && (
            <CreditSpreadStressPanel
              analysis={analysis}
              sectors={sectors}
              igShock={igShock}
              onIgShockChange={setIgShock}
              hyShock={hyShock}
              onHyShockChange={setHyShock}
              shockSector={shockSector}
              onShockSectorChange={setShockSector}
              whatIfSpreadBps={whatIfSpreadBps}
              onWhatIfSpreadBpsChange={setWhatIfSpreadBps}
              shockChartData={shockChartData}
              onRunCustomStress={handleCustomStress}
            />
          )}

          {/* Section 4: Instrument Drill-Down */}
          {section === 'positions' && (
            <CreditSpreadPositionsTable
              search={search}
              onSearchChange={setSearch}
              sortKey={sortKey}
              onSortChange={(key) => {
                setSortKey(key);
                setSortDesc((d) => (sortKey === key ? !d : true));
              }}
              filteredPositions={filteredPositions}
              expandedId={expandedId}
              onToggleExpand={setExpandedId}
              analysis={analysis}
              positions={positions}
              onAddBond={() => setShowAddBondModal(true)}
              onUpdatePositions={(nextPositions) => {
                setPositions(nextPositions);
                if (nextPositions.length > 0) {
                  void runAnalysis(nextPositions, confidence, horizonDays);
                }
              }}
            />
          )}

          {/* Section 5: Unified Portfolio Risk Overview (No Double Counting) */}
          {section === 'overview' && unified && (
            <div className="space-y-4">
              <div className="rounded-xl border border-ink/10 bg-ink/[0.02] p-4 text-xs text-ink/85">
                <div className="flex items-center gap-2 font-semibold text-ink">
                  <Layers className="h-4 w-4 text-accent" />
                  Non-Double-Counting Institutional Risk Architecture
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-ink/65">
                  {unified.no_double_counting_boundary}
                </p>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-ink">1. Credit Risk (Loan Book)</h4>
                    <button
                      type="button"
                      onClick={() => onNavigateTab?.('credit-risk')}
                      className="whitespace-nowrap shrink-0 text-[11px] font-medium text-accent hover:underline"
                    >
                      Open Module →
                    </button>
                  </div>
                  <dl className="mt-3 space-y-2 font-mono text-xs">
                    <div className="flex justify-between">
                      <dt className="text-ink/55">Total EAD</dt>
                      <dd className="text-ink">{fmtUsd(unified.credit_risk.total_ead, true)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink/55">12M ECL</dt>
                      <dd className="text-sky-700 dark:text-sky-300">{fmtUsd(unified.credit_risk.ecl_12m, true)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink/55">Vasicek UL (99.9%)</dt>
                      <dd className="text-amber-700 dark:text-amber-300">{fmtUsd(unified.credit_risk.ul_vasicek, true)}</dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-ink">2. Counterparty Risk (OTC)</h4>
                    <button
                      type="button"
                      onClick={() => onNavigateTab?.('counterparty-risk')}
                      className="whitespace-nowrap shrink-0 text-[11px] font-medium text-accent hover:underline"
                    >
                      Open Module →
                    </button>
                  </div>
                  <dl className="mt-3 space-y-2 font-mono text-xs">
                    <div className="flex justify-between">
                      <dt className="text-ink/55">Net Replacement Cost</dt>
                      <dd className="text-ink">{fmtUsd(unified.counterparty_risk.net_replacement_cost, true)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink/55">WWR-Adjusted EPE</dt>
                      <dd className="text-sky-700 dark:text-sky-300">{fmtUsd(unified.counterparty_risk.wwr_adjusted_epe, true)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink/55">Peak PFE (99%)</dt>
                      <dd className="text-rose-700 dark:text-rose-300">{fmtUsd(unified.counterparty_risk.peak_pfe, true)}</dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-ink">3. Credit Spread Risk (Bond MtM)</h4>
                    <span className="whitespace-nowrap shrink-0 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">Active View</span>
                  </div>
                  <dl className="mt-3 space-y-2 font-mono text-xs">
                    <div className="flex justify-between">
                      <dt className="text-ink/55">Bond Market Value</dt>
                      <dd className="text-ink">{fmtUsd(analysis.summary.total_market_value, true)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink/55">Aggregate CS01</dt>
                      <dd className="text-sky-700 dark:text-sky-300">{fmtUsd(analysis.summary.total_cs01)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink/55">Spread VaR / CVaR</dt>
                      <dd className="text-amber-700 dark:text-amber-300">
                        {fmtUsd(analysis.summary.spread_var, true)} / {fmtUsd(analysis.summary.spread_cvar, true)}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>
          )}

          {/* Section 6: Methodology */}
          {section === 'positions' && (
            <MethodologyPanel
              title="Credit Spread Risk Quantitative Methodology & Assumptions"
              assumptions={analysis.model_assumptions}
              glossary={SPREAD_GLOSSARY}
            />
          )}
        </>
      )}
      <CreditSpreadAddBondModal
        open={showAddBondModal}
        onClose={() => setShowAddBondModal(false)}
        nextIndex={positions.length + 1}
        onSubmit={(pos) => {
          const nextPositions = [...positions, pos];
          setPositions(nextPositions);
          void runAnalysis(nextPositions, confidence, horizonDays);
        }}
      />
    </div>
  );
}
