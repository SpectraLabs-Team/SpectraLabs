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
    void loadSample();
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
              className="inline-flex items-center gap-1 rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:bg-zinc-900"
            >
              Template
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-ink/15 bg-white px-3 py-1.5 text-xs font-medium text-ink/80 transition hover:bg-ink/5 hover:text-ink dark:bg-zinc-900">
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-surface px-3 py-1.5 text-xs font-medium text-ink/80 transition hover:bg-ink/5 hover:text-ink"
            >
              {copiedSummary ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedSummary ? 'Copied' : 'Copy Summary'}
            </button>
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-surface px-3 py-1.5 text-xs font-medium text-ink/80 transition hover:bg-ink/5 hover:text-ink"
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink/75 transition hover:bg-ink/5 hover:text-ink"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              Reset
            </button>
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
          <div className="sticky top-2 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/10 border-l-4 border-l-sky-500 bg-sky-500/[0.06] px-4 py-2.5 text-xs text-ink/80 backdrop-blur-md">
            <span>
              <strong className="font-semibold text-ink">Bottom Line:</strong>{' '}
              Every +1 bp of spread widening costs{' '}
              <strong className="font-semibold text-ink">{fmtUsd(analysis.summary.total_cs01)}</strong>{' '}
              in MtM; a +100 bps shock impacts the book by{' '}
              <strong className="font-semibold text-ink">{fmtUsd(analysis.summary.mtm_impact_plus_100bps, true)}</strong>.
            </span>
            {whatIfSpreadBps !== 0 && (
              <span className="rounded-full border border-sky-300 bg-sky-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-sky-900 dark:border-sky-700/60 dark:bg-sky-950/60 dark:text-sky-200">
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
            className="flex flex-wrap gap-1.5 border-b border-ink/[0.08]"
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
                  'whitespace-nowrap border-b-2 px-3 py-2 text-xs transition',
                  section === t.id && !executiveView
                    ? 'border-ink font-semibold text-ink'
                    : 'border-transparent text-ink/55 hover:border-ink/20 hover:text-ink',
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
                'ml-auto mb-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                executiveView
                  ? 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  : 'border-ink/15 text-ink/60 hover:border-ink/30 hover:text-ink',
              )}
            >
              {executiveView ? 'Exit Executive View' : 'Executive View'}
            </button>
          </div>

          {/* Section 1: Rating & Sector Spread Comparisons */}
          {section === 'overview' && (
            <div className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Rating-Based OAS & CS01 Comparison</h3>
                    <p className="text-[11px] text-ink/55">Weighted OAS (bps) vs CS01 ($/bp) across credit tiers</p>
                  </div>
                  <ObservedVsModelBadge kind="sample" />
                </div>
                <div className="mt-4 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analysis.by_rating}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" />
                      <XAxis dataKey="key" stroke="#94a3b8" fontSize={11} />
                      <YAxis yAxisId="left" stroke="#94a3b8" fontSize={11} unit=" bps" />
                      <YAxis yAxisId="right" orientation="right" stroke="#38bdf8" fontSize={11} />
                      <Tooltip content={<SpreadChartTooltip />} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar yAxisId="left" dataKey="weighted_oas_bps" name="Weighted OAS (bps)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                      <Bar yAxisId="right" dataKey="total_cs01" name="CS01 ($/bp)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-semibold text-ink">Sector-Level Spread Risk Contribution</h3>
                      <InfoTip metric="spread_oas_ratings" />
                    </div>
                    <p className="text-[11px] text-ink/55">CS01 share (%) and Spread VaR ($)</p>
                  </div>
                  <ObservedVsModelBadge kind="model" />
                </div>
                <div className="mt-4 space-y-3">
                  {analysis.by_sector.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => {
                        setSearch(s.key);
                        setSection('positions');
                      }}
                      title={`Filter positions by ${s.key}`}
                      className="block w-full space-y-1 rounded-lg p-1 text-left transition hover:bg-ink/[0.03]"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">{s.key}</span>
                        <span className="font-mono text-ink/75">
                          CS01 {fmtUsd(s.total_cs01)} ({fmtPct(s.cs01_share, 1)})
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.08]">
                        <div
                          className="h-full rounded-full bg-sky-500"
                          style={{ width: `${Math.min(100, s.cs01_share * 100)}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-ink/50">
                        <span>Avg OAS: {fmtBps(s.weighted_oas_bps)} · Dur: {s.weighted_spread_duration.toFixed(2)}y</span>
                        <span>Spread VaR: {fmtUsd(s.spread_var, true)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Section 2: Historical Spread Movement */}
          {section === 'overview' && analysis.historical && (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-4">
                <RiskKpiCard
                  label="Observation Window"
                  value={`${analysis.historical.observation_days} Days`}
                  subtext={`Widening days: ${fmtPct(analysis.historical.widening_days_share, 1)}`}
                  badge="sample"
                />
                <RiskKpiCard
                  label="Daily Spread Volatility"
                  value={fmtBps(analysis.historical.std_daily_change_bps, 2)}
                  subtext={`Mean Δs: ${fmtBps(analysis.historical.mean_daily_change_bps, 2)}`}
                  badge="observed"
                />
                <RiskKpiCard
                  label="95th / 99th Daily Widening"
                  value={`${fmtBps(analysis.historical.p95_widening_bps, 1)} / ${fmtBps(analysis.historical.p99_widening_bps, 1)}`}
                  tone="warning"
                  badge="observed"
                />
                <RiskKpiCard
                  label="5th Pct Daily Tightening"
                  value={fmtBps(analysis.historical.p05_tightening_bps, 1)}
                  tone="profit"
                  badge="observed"
                />
              </div>

              <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                <h3 className="text-sm font-semibold text-ink">
                  Portfolio Weighted OAS History & Daily Change (bps)
                </h3>
                <p className="text-[11px] text-ink/55">Units: Basis points (bps) over {analysis.historical.observation_days} trading days</p>
                <div className="mt-4 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={analysis.historical.series}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" />
                      <XAxis dataKey="day_index" stroke="#94a3b8" fontSize={11} />
                      <YAxis yAxisId="left" stroke="#38bdf8" fontSize={11} unit=" bps" />
                      <YAxis yAxisId="right" orientation="right" stroke="#f59e0b" fontSize={11} unit=" bps" />
                      <Tooltip content={<SpreadChartTooltip />} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Area
                        yAxisId="left"
                        type="monotone"
                        dataKey="portfolio_weighted_oas_bps"
                        name="Weighted OAS (bps)"
                        stroke="#38bdf8"
                        fill="#38bdf8"
                        fillOpacity={0.14}
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="daily_change_bps"
                        name="Daily ΔOAS (bps)"
                        stroke="#f59e0b"
                        dot={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* Section 3: Shock Ladder & Stress Tests */}
          {section === 'stress' && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Custom Rating-Tiered Spread Shock</h3>
                    <p className="text-[11px] text-ink/55">Apply asymmetric IG vs HY spread widening/tightening in basis points.</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCustomStress}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700"
                  >
                    <Flame className="h-3.5 w-3.5" />
                    Run Custom Spread Shock
                  </button>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <label className="text-xs text-ink/70">
                    IG Spread Shock (bps)
                    <input
                      type="number"
                      step="10"
                      value={igShock}
                      onChange={(e) => setIgShock(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
                    />
                  </label>
                  <label className="text-xs text-ink/70">
                    HY Spread Shock (bps)
                    <input
                      type="number"
                      step="10"
                      value={hyShock}
                      onChange={(e) => setHyShock(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
                    />
                  </label>
                  <label className="text-xs text-ink/70">
                    Target Sector
                    <select
                      value={shockSector}
                      onChange={(e) => setShockSector(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink"
                    >
                      <option value="ALL">Entire Bond Book</option>
                      {sectors.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div className="grid gap-5 lg:grid-cols-2">
                <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                <div className="mb-3 rounded-xl border border-ink/10 bg-surface/60 p-3">
                  <label className="block text-[11px] text-ink/75">
                    <span className="flex justify-between font-medium">
                      <span>Live What-If Parallel Spread Shock</span>
                      <span className="font-mono text-ink">
                        {whatIfSpreadBps >= 0 ? `+${whatIfSpreadBps}` : whatIfSpreadBps} bps
                      </span>
                    </span>
                    <input
                      type="range"
                      min={-100}
                      max={300}
                      step={10}
                      value={whatIfSpreadBps}
                      onChange={(e) => setWhatIfSpreadBps(Number(e.target.value))}
                      className="mt-1 w-full accent-sky-600"
                    />
                  </label>
                  {whatIfSpreadBps !== 0 && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-2 text-xs">
                      <span className="text-ink/70">Est. MtM Impact:</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-amber-800 dark:text-amber-300">
                          {fmtUsd(-analysis.summary.total_cs01 * whatIfSpreadBps, true)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setWhatIfSpreadBps(0)}
                          className="rounded border border-ink/15 bg-surface px-2 py-0.5 text-[11px] text-ink/70 hover:bg-ink/5 hover:text-ink"
                        >
                          Reset Sliders
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-semibold text-ink">Parallel Spread Shock Ladder ($M MtM Impact)</h3>
                    <InfoTip metric="spread_cs01_duration" />
                  </div>
                  <p className="text-[11px] text-ink/55">Linear CS01 vs Convexity-Adjusted Valuation Change (Green = Gain, Red = Loss)</p>
                  <div className="mt-4 h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={shockChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" />
                        <XAxis dataKey="label" stroke="#94a3b8" fontSize={10} />
                        <YAxis stroke="#94a3b8" fontSize={11} unit="M" />
                        <Tooltip content={<SpreadChartTooltip />} />
                        <Legend
                          wrapperStyle={{ fontSize: 11 }}
                          formatter={(value) => <span className="text-ink/75">{value}</span>}
                        />
                        <Bar dataKey="linearM" name="Linear CS01 Impact ($M)" fill="#64748b" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="convexityM" name="Convexity-Adjusted MtM ($M · Green = Gain, Red = Loss)" fill="#10b981" radius={[4, 4, 0, 0]}>
                          {shockChartData.map((d) => (
                            <Cell key={d.label} fill={d.convexityM >= 0 ? '#10b981' : '#f43f5e'} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {analysis.stress_scenarios.map((s) => (
                    <div key={s.scenario.id} className="rounded-xl border border-ink/[0.08] bg-ink/[0.02] p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-semibold text-ink">{s.scenario.name}</h4>
                          <p className="mt-0.5 text-[11px] text-ink/55">{s.scenario.description}</p>
                        </div>
                        <span
                          className={cn(
                            'rounded border px-2 py-0.5 font-mono text-[10px]',
                            s.mtm_impact >= 0
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
                          )}
                        >
                          {fmtPct(s.pct_of_market_value, 2)} MV
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[11px]">
                        <div>
                          <span className="block text-[10px] text-ink/45">MtM P&L Impact</span>
                          <span className={cn('font-semibold', s.mtm_impact >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300')}>
                            {fmtUsd(s.mtm_impact, true)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-ink/45">Stressed Avg OAS</span>
                          <span className="font-semibold text-ink">{fmtBps(s.stressed_portfolio_oas_bps)}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-ink/45">Impacted Bonds</span>
                          <span className="font-semibold text-ink">{s.impacted_instruments}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Section 4: Instrument Drill-Down */}
          {section === 'positions' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter issuer, bond ID, or sector..."
                  className="w-full max-w-md rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 text-xs text-ink focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setPositions((prev) => [
                      ...prev,
                      {
                        ...(prev[0] ?? {}),
                        instrument_id: `BOND-${prev.length + 1}`,
                        issuer: `New Corporate Issuer ${prev.length + 1}`,
                        sector: 'Technology',
                        rating: 'BBB',
                        market_value: 2_500_000,
                        current_oas_bps: 145,
                        spread_duration: 4.5,
                      },
                    ])
                  }
                  className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-700 transition hover:bg-sky-500/20 dark:text-sky-300"
                >
                  + Add Bond
                </button>
              </div>
              <div className="overflow-x-auto rounded-2xl border border-ink/[0.08] bg-ink/[0.02]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-ink/10 text-[11px] uppercase tracking-wider text-ink/50">
                      <th className="px-4 py-3">Issuer / Instrument</th>
                      <th className="px-3 py-3">Rating</th>
                      <th className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSortKey('market_value');
                            setSortDesc((d) => (sortKey === 'market_value' ? !d : true));
                          }}
                          className="inline-flex items-center gap-1 hover:text-ink"
                        >
                          Market Value <ArrowDownUp className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSortKey('current_oas_bps');
                            setSortDesc((d) => (sortKey === 'current_oas_bps' ? !d : true));
                          }}
                          className="inline-flex items-center gap-1 hover:text-ink"
                        >
                          OAS <ArrowDownUp className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-3 py-3 text-right">Spread Dur</th>
                      <th className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSortKey('cs01');
                            setSortDesc((d) => (sortKey === 'cs01' ? !d : true));
                          }}
                          className="inline-flex items-center gap-1 hover:text-ink"
                        >
                          CS01 <ArrowDownUp className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3 text-right">Spread VaR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPositions.map((p) => {
                      const open = expandedId === p.instrument_id;
                      return (
                        <Fragment key={p.instrument_id}>
                          <tr
                            onClick={() => setExpandedId(open ? null : p.instrument_id)}
                            className="cursor-pointer border-b border-ink/[0.05] even:bg-ink/[0.015] hover:bg-ink/[0.03]"
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                <div>
                                  <div className="font-medium text-ink">{p.issuer}</div>
                                  <div className="text-[10px] text-ink/50">
                                    {p.instrument_id} · {p.sector}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-3 font-mono">
                              <span
                                className={cn(
                                  'inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold',
                                  ['AAA', 'AA', 'A'].includes(p.rating)
                                    ? 'border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-200'
                                    : p.rating === 'BBB'
                                      ? 'border-sky-300 bg-sky-100 text-sky-900 dark:border-sky-700/60 dark:bg-sky-950/60 dark:text-sky-200'
                                      : 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200',
                                )}
                              >
                                {p.rating}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right font-mono">{fmtUsd(p.market_value, true)}</td>
                            <td className="px-3 py-3 text-right font-mono">{fmtBps(p.current_oas_bps)}</td>
                            <td className="px-3 py-3 text-right font-mono">{p.spread_duration.toFixed(2)}y</td>
                            <td className="px-3 py-3 text-right font-mono text-sky-700 dark:text-sky-300">{fmtUsd(p.cs01)}</td>
                            <td className="px-4 py-3 text-right font-mono text-amber-700 dark:text-amber-300">{fmtUsd(p.spread_var, true)}</td>
                          </tr>
                          {open && (
                            <tr className="border-b border-ink/[0.06] bg-ink/[0.025]">
                              <td colSpan={7} className="px-6 py-3">
                                <div className="grid gap-3 text-[11px] sm:grid-cols-4">
                                  <div>
                                    <span className="text-ink/50">Duration Source:</span>{' '}
                                    <span className="font-mono text-ink">{p.spread_duration_source}</span>
                                  </div>
                                  <div>
                                    <span className="text-ink/50">VaR Method:</span>{' '}
                                    <span className="font-mono text-ink">{p.var_method}</span>
                                  </div>
                                  <div>
                                    <span className="text-ink/50">Spread CVaR:</span>{' '}
                                    <span className="font-mono text-ink">{fmtUsd(p.spread_cvar, true)}</span>
                                  </div>
                                  <div className="flex flex-wrap items-center justify-end gap-2">
                                    <label className="inline-flex items-center gap-1 text-[11px] text-ink/60">
                                      OAS(bps)
                                      <input
                                        type="number"
                                        step="5"
                                        min="0"
                                        defaultValue={p.current_oas_bps.toFixed(0)}
                                        onBlur={(e) => {
                                          const val = Number(e.target.value);
                                          if (!Number.isFinite(val) || val < 0 || !analysis) return;
                                          setAnalysis({
                                            ...analysis,
                                            positions: analysis.positions.map((item) =>
                                              item.instrument_id === p.instrument_id
                                                ? { ...item, current_oas_bps: val }
                                                : item,
                                            ),
                                          });
                                        }}
                                        className="w-16 rounded-md border border-ink/15 bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink"
                                      />
                                    </label>
                                    <select
                                      aria-label={`Edit rating for ${p.issuer}`}
                                      value={p.rating}
                                      onChange={(e) => {
                                        if (!analysis) return;
                                        const nextRating = e.target.value;
                                        setAnalysis({
                                          ...analysis,
                                          positions: analysis.positions.map((item) =>
                                            item.instrument_id === p.instrument_id
                                              ? { ...item, rating: nextRating }
                                              : item,
                                          ),
                                        });
                                      }}
                                      className="rounded-md border border-ink/15 bg-surface px-2 py-0.5 text-[11px] text-ink"
                                    >
                                      {['AAA', 'AA', 'A', 'BBB', 'BB', 'B'].map((r) => (
                                        <option key={r} value={r}>
                                          {r}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={!analysis || analysis.positions.length <= 1}
                                      onClick={() => {
                                        if (!analysis || analysis.positions.length <= 1) return;
                                        setAnalysis({
                                          ...analysis,
                                          positions: analysis.positions.filter(
                                            (item) => item.instrument_id !== p.instrument_id,
                                          ),
                                        });
                                      }}
                                      className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-800 transition hover:bg-rose-100 disabled:opacity-40"
                                    >
                                      Remove
                                    </button>
                                  </div>
                                  <div>
                                    <span className="text-ink/50">Historical Pctile:</span>{' '}
                                    <span className="font-mono text-ink">
                                      {p.historical_percentile !== null ? fmtPct(p.historical_percentile, 1) : 'Unavailable'}
                                    </span>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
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
                <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-ink">1. Credit Risk (Default / Loan Book)</h4>
                    <button
                      type="button"
                      onClick={() => onNavigateTab?.('credit-risk')}
                      className="text-[11px] font-medium text-accent hover:underline"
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

                <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-ink">2. Counterparty Risk (OTC Derivatives)</h4>
                    <button
                      type="button"
                      onClick={() => onNavigateTab?.('counterparty-risk')}
                      className="text-[11px] font-medium text-accent hover:underline"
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

                <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-ink">3. Credit Spread Risk (Bond MtM)</h4>
                    <span className="text-[11px] font-mono text-emerald-400">Active View</span>
                  </div>
                  <dl className="mt-3 space-y-2 font-mono text-xs">
                    <div className="flex justify-between">
                      <dt className="text-ink/55">Bond Market Value</dt>
                      <dd className="text-ink">{fmtUsd(unified.credit_spread_risk.total_market_value, true)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink/55">Aggregate CS01</dt>
                      <dd className="text-sky-700 dark:text-sky-300">{fmtUsd(unified.credit_spread_risk.total_cs01)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-ink/55">Spread VaR / CVaR</dt>
                      <dd className="text-amber-700 dark:text-amber-300">
                        {fmtUsd(unified.credit_spread_risk.spread_var, true)} / {fmtUsd(unified.credit_spread_risk.spread_cvar, true)}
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
    </div>
  );
}
