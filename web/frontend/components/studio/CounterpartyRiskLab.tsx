'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Info,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import {
  analyzeCounterpartyRisk,
  fetchSampleCounterpartyBook,
  type CcrStressScenario,
  type CounterpartyRiskAnalysis,
  type CounterpartyTradeInput,
} from '@/lib/counterpartyRisk';
import { cn } from '@/lib/utils';
import type { MetricId } from '@/lib/learn/metrics';
import { CounterpartyExposureTable } from './CounterpartyExposureTable';
import { CounterpartyStressPanel } from './CounterpartyStressPanel';
import { CounterpartyChartsSection } from './CounterpartyChartsSection';
import { CounterpartyAddTradeModal } from './CounterpartyAddTradeModal';
import { SavedCreditBooksControl } from './risk/SavedCreditBooksControl';
import { validateCreditCsv } from '@/lib/creditCsvValidation';
import { InfoTip } from '@/components/ui/MetricInfo';
import type { StudioTab } from './StudioShell';

function MetricTooltip({ metric }: { metric: MetricId }) {
  return <InfoTip metric={metric} />;
}
import {
  EmptyUnavailableState,
  MethodologyPanel,
  QuickTipBanner,
  ObservedVsModelBadge,
  RiskKpiCard,
  fmtPct,
  fmtUsd,
  hhiLabel,
  ratingPillClass,
} from './risk/InstitutionalRiskShared';

type CcrSection = 'profile' | 'stress' | 'counterparties';
type SortKey = 'epe' | 'peak_pfe' | 'replacement_cost' | 'wwr_adjusted_epe';

const CCR_GLOSSARY = [
  {
    term: 'Replacement Cost (RC)',
    formula: 'max(Net_MtM − Collateral, 0)',
    explanation:
      'Immediate loss if a counterparty defaults today, net of ISDA close-out netting and posted CSA collateral.',
  },
  {
    term: 'Expected Exposure EE(t) & EPE',
    formula: 'E[max(V(t), 0)]',
    explanation:
      'Mean positive mark-to-market exposure at horizon t. Expected Positive Exposure (EPE) is the time-weighted average of EE(t).',
  },
  {
    term: 'Potential Future Exposure (PFE)',
    formula: 'Quantile_α(max(V(t), 0))',
    explanation:
      'High-quantile (95% or 99%) future credit exposure over the simulation horizon, analogous to a forward-looking VaR on counterparty MtM.',
  },
  {
    term: 'Expected Negative Exposure (ENE)',
    formula: 'E[min(V(t), 0)]',
    explanation:
      'Expected liability owed to the counterparty under bilateral netting, relevant for DVA and funding symmetry.',
  },
  {
    term: 'Netting & CSA Collateral Benefit',
    formula: '(Gross CE − Netted CE) / Gross CE',
    explanation:
      'Percentage exposure reduction achieved via ISDA Master Agreement netting and CSA Variation/Initial Margin.',
  },
  {
    term: 'Wrong-Way Risk (WWR)',
    formula: 'EPE_WWR = EPE × (1 + 0.45·ρ·z)',
    explanation:
      'Captures adverse correlation ρ between counterparty credit deterioration and increasing derivative exposure.',
  },
];

export function CounterpartyRiskLab({ onNavigateTab }: { onNavigateTab?: (tab: StudioTab) => void }) {
  const [section, setSection] = useState<CcrSection>('profile');
  const [showAddTradeModal, setShowAddTradeModal] = useState(false);
  const [executiveView, setExecutiveView] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [whatIfVolPct, setWhatIfVolPct] = useState(0);
  const [whatIfHaircutPct, setWhatIfHaircutPct] = useState(0);
  const [activePreset, setActivePreset] = useState('');
  const [mporDays, setMporDays] = useState<5 | 10 | 20>(10);
  const [trades, setTrades] = useState<CounterpartyTradeInput[]>([]);
  const [pfeConf, setPfeConf] = useState<number>(0.99);
  const [horizonYears, setHorizonYears] = useState<number>(5.0);
  const [showGrossOverlay, setShowGrossOverlay] = useState<boolean>(true);
  const [analysis, setAnalysis] = useState<CounterpartyRiskAnalysis | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('epe');
  const [sortDesc, setSortDesc] = useState<boolean>(true);
  const [expandedCp, setExpandedCp] = useState<string | null>(null);

  // Custom CCR Stress Shock
  const [volMult, setVolMult] = useState<number>(1.6);
  const [collHaircutPct, setCollHaircutPct] = useState<number>(25);
  const [mporAddon, setMporAddon] = useState<number>(10);
  const [wwrAddon, setWwrAddon] = useState<number>(0.25);

  const analysisReqRef = useRef(0);

  const runAnalysis = useCallback(
    async (
      book: CounterpartyTradeInput[],
      conf: number,
      horizon: number,
      customScenarios?: CcrStressScenario[],
    ) => {
      if (book.length === 0) {
        setAnalysis(null);
        setLoading(false);
        return;
      }
      const reqId = ++analysisReqRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await analyzeCounterpartyRisk(
          book,
          { pfe_confidence: conf, horizon_years: horizon, simulations: 1500, seed: 42 },
          customScenarios,
        );
        if (reqId !== analysisReqRef.current) return;
        setAnalysis(res);
      } catch (e) {
        if (reqId !== analysisReqRef.current) return;
        setError(e instanceof Error ? e.message : 'Failed to compute counterparty risk.');
      } finally {
        if (reqId === analysisReqRef.current) setLoading(false);
      }
    },
    [],
  );

  const loadSample = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sample = await fetchSampleCounterpartyBook();
      setTrades(sample.trades);
      await runAnalysis(sample.trades, pfeConf, horizonYears);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load illustrative OTC book.');
      setLoading(false);
    }
  }, [horizonYears, pfeConf, runAnalysis]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadSample();
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleParamChange = (nextConf: number, nextHorizon: number) => {
    setPfeConf(nextConf);
    setHorizonYears(nextHorizon);
    void runAnalysis(trades, nextConf, nextHorizon);
  };

  const handleCustomStress = () => {
    const custom: CcrStressScenario = {
      id: 'custom_ccr',
      name: 'Custom CCR Margin & WWR Shock',
      description: `${volMult.toFixed(1)}x Vol, ${collHaircutPct}% Collateral Haircut, +${mporAddon}D MPOR, +${wwrAddon.toFixed(2)} ρ_WWR`,
      volatility_multiplier: volMult,
      collateral_haircut: collHaircutPct / 100,
      mpor_addon_days: mporAddon,
      wwr_correlation_addon: wwrAddon,
    };
    const existing =
      analysis?.stress_scenarios.map((s) => s.scenario).filter((s) => s.id !== 'custom_ccr') ?? [];
    void runAnalysis(trades, pfeConf, horizonYears, [...existing, custom]);
  };

  const profileChartData = useMemo(() => {
    if (!analysis) return [];
    return analysis.exposure_profile.map((p) => ({
      label: p.label,
      eeM: Number((p.ee / 1e6).toFixed(2)),
      effEeM: Number((p.effective_ee / 1e6).toFixed(2)),
      pfe95M: Number((p.pfe_95 / 1e6).toFixed(2)),
      pfePrimM: Number((p.pfe_primary / 1e6).toFixed(2)),
      eneM: Number((p.ene / 1e6).toFixed(2)),
      grossEeM: Number((p.gross_ee / 1e6).toFixed(2)),
    }));
  }, [analysis]);

  const waterfallData = useMemo(() => {
    if (!analysis) return [];
    const s = analysis.summary;
    return [
      { stage: 'Gross CE', valueM: Number((s.gross_current_exposure / 1e6).toFixed(2)) },
      { stage: 'Netted CE', valueM: Number((s.netted_current_exposure / 1e6).toFixed(2)) },
      { stage: 'Net RC (Post-CSA)', valueM: Number((s.total_replacement_cost / 1e6).toFixed(2)) },
      { stage: 'EPE (Unadj.)', valueM: Number((s.aggregate_epe / 1e6).toFixed(2)) },
      { stage: 'WWR-Adj. EPE', valueM: Number((s.wwr_adjusted_epe / 1e6).toFixed(2)) },
      { stage: 'Peak PFE', valueM: Number((s.aggregate_peak_pfe / 1e6).toFixed(2)) },
    ];
  }, [analysis]);

  const filteredCounterparties = useMemo(() => {
    if (!analysis) return [];
    const q = search.trim().toLowerCase();
    return analysis.counterparties
      .filter(
        (c) =>
          !q ||
          c.counterparty_name.toLowerCase().includes(q) ||
          c.sector.toLowerCase().includes(q) ||
          c.counterparty_id.toLowerCase().includes(q),
      )
      .sort((a, b) => {
        const diff = a[sortKey] - b[sortKey];
        return sortDesc ? -diff : diff;
      });
  }, [analysis, search, sortKey, sortDesc]);

  return (
    <div className="space-y-4 pb-12">
      <div className="rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-emerald-900 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-white dark:bg-emerald-700">
                CCR · PFE / EPE / WWR / CVA
              </span>
              <MetricTooltip metric="cva_charge" />
              <Link
                href="/learn/metrics/ccr-netting-collateral"
                className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/60 px-2.5 py-0.5 text-[11px] font-medium text-emerald-900 transition hover:bg-emerald-100/80 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-200"
              >
                Learn more →
              </Link>
            </div>
            <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-ink">Counterparty Credit Risk (CCR)</h2>
            <p className="mt-1 text-sm text-ink/65">
              Replacement Cost, Monte Carlo Expected Exposure (EE/EPE/ENE), Potential Future Exposure (PFE), ISDA netting &amp; CSA collateral analysis, Wrong-Way Risk, and CCR stress testing.
            </p>
          </div>
        </div>
        <div className="mt-4 flex w-full flex-wrap items-center justify-between gap-2 border-t border-ink/[0.07] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="PFE confidence level"
              value={pfeConf}
              onChange={(e) => handleParamChange(Number(e.target.value), horizonYears)}
              className="rounded-lg border border-ink/15 bg-white dark:bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-ink"
            >
              <option value={0.95}>95% PFE</option>
              <option value={0.99}>99% PFE</option>
              <option value={0.995}>99.5% PFE</option>
            </select>
            <select
              aria-label="Simulation horizon"
              value={horizonYears}
              onChange={(e) => handleParamChange(pfeConf, Number(e.target.value))}
              className="rounded-lg border border-ink/15 bg-white dark:bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-ink"
            >
              <option value={2}>2Y Profile</option>
              <option value={5}>5Y Profile</option>
              <option value={10}>10Y Profile</option>
            </select>
            <select
              aria-label="Margin Period of Risk"
              value={mporDays}
              onChange={(e) => {
                const nextMpor = Number(e.target.value) as 5 | 10 | 20;
                setMporDays(nextMpor);
                const updated = trades.map((t) => ({
                  ...t,
                  collateral: { ...t.collateral, mpor_days: nextMpor },
                }));
                setTrades(updated);
                if (updated.length > 0) {
                  void runAnalysis(updated, pfeConf, horizonYears);
                }
              }}
              className="rounded-lg border border-ink/15 bg-white dark:bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-ink"
            >
              <option value={5}>5D MPOR</option>
              <option value={10}>10D MPOR</option>
              <option value={20}>20D MPOR</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Load CCR preset"
              value={activePreset}
              onChange={(e) => {
                const p = e.target.value;
                setActivePreset(p);
                if (p === 'tail') void handleParamChange(0.995, 10);
                else if (p === 'short') void handleParamChange(0.95, 2);
                else if (p === 'base') void handleParamChange(0.99, 5);
              }}
              className="rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs text-ink dark:bg-zinc-900"
            >
              <option value="">Load Preset…</option>
              <option value="base">Balanced 5Y (99% PFE)</option>
              <option value="tail">Severe Tail 10Y (99.5% PFE)</option>
              <option value="short">Short-Dated 2Y (95% PFE)</option>
            </select>
            <button
              type="button"
              onClick={() => {
                if (!analysis) return;
                const summary = [
                  `Counterparty Credit Risk Summary (${analysis.summary.netting_set_count} netting sets)`,
                  `Net RC: ${fmtUsd(analysis.summary.total_replacement_cost, true)} | Peak PFE (${(analysis.summary.pfe_confidence * 100).toFixed(1)}%): ${fmtUsd(analysis.summary.aggregate_peak_pfe, true)}`,
                  `Aggregate EPE: ${fmtUsd(analysis.summary.aggregate_epe, true)} | WWR-Adjusted: ${fmtUsd(analysis.summary.wwr_adjusted_epe, true)} (+${fmtPct(analysis.summary.wwr_uplift_pct, 1)})`,
                  `Netting Benefit: ${fmtPct(analysis.summary.netting_benefit_pct, 1)} | Counterparty HHI: ${analysis.summary.counterparty_hhi.toFixed(3)}`,
                ];
                void navigator.clipboard?.writeText(summary.join('\n'));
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
                if (!analysis) return;
                const summary = [
                  `Counterparty Credit Risk Summary (${analysis.summary.netting_set_count} netting sets)`,
                  `Net RC: ${fmtUsd(analysis.summary.total_replacement_cost, true)} | Peak PFE (${(analysis.summary.pfe_confidence * 100).toFixed(1)}%): ${fmtUsd(analysis.summary.aggregate_peak_pfe, true)}`,
                  `Aggregate EPE: ${fmtUsd(analysis.summary.aggregate_epe, true)} | WWR-Adjusted: ${fmtUsd(analysis.summary.wwr_adjusted_epe, true)} (+${fmtPct(analysis.summary.wwr_uplift_pct, 1)})`,
                  `Netting Benefit: ${fmtPct(analysis.summary.netting_benefit_pct, 1)} | Counterparty HHI: ${analysis.summary.counterparty_hhi.toFixed(3)}`,
                ];
                if (whatIfVolPct > 0 || whatIfHaircutPct > 0) {
                  const volFactor = 1 + whatIfVolPct / 100;
                  const haircutAdd = analysis.summary.total_posted_collateral * (whatIfHaircutPct / 100);
                  const estPfe = analysis.summary.aggregate_peak_pfe * volFactor + haircutAdd;
                  const estEpe = analysis.summary.aggregate_epe * (1 + whatIfVolPct / 200) + haircutAdd * 0.5;
                  summary.push(
                    `What-If (+${whatIfVolPct}% Vol, +${whatIfHaircutPct}% Haircut): Est. Peak PFE ${fmtUsd(estPfe, true)} | Est. EPE ${fmtUsd(estEpe, true)}`,
                  );
                }
                void navigator.clipboard?.writeText(summary.join('\n'));
                setCopiedSummary(true);
                setTimeout(() => setCopiedSummary(false), 1800);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink/80 transition hover:bg-ink/[0.05] hover:text-ink"
            >
              {copiedSummary ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedSummary ? 'Copied' : 'Copy Summary'}
            </button>
            <button
              type="button"
              onClick={() => {
                const tpl = [
                  'counterparty_id,counterparty_name,rating,sector,replacement_cost,peak_pfe,epe,wwr_adjusted_epe',
                  'CP-1,Apex Global Markets,A,Banking,2500000,14000000,3200000,3500000',
                  'CP-2,Meridian Energy Corp,BBB,Energy,1800000,11500000,2800000,3400000',
                ].join('\n');
                const blob = new Blob([tpl], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'ccr-counterparties-template.csv';
                a.click();
                URL.revokeObjectURL(url);
              }}
              title="Download 8-column CCR CSV template"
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
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    const text = String(reader.result ?? '');
                    const validation = validateCreditCsv('counterparty', text);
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
                    const base = trades[0];
                    const nextTrades: CounterpartyTradeInput[] = validation.validRows.map((row, idx) => ({
                      ...(base ?? {
                        sector: 'Corporate',
                        instrument_type: 'interest_rate_swap' as const,
                        annualized_volatility: 0.15,
                        maturity_years: horizonYears,
                        counterparty_pd_12m: 0.015,
                        counterparty_lgd: 0.45,
                        wrong_way_correlation: 0.1,
                        collateral: {
                          netting_enabled: true,
                          posted_collateral: 0,
                          csa_threshold: 1_000_000,
                          mta: 250_000,
                          independent_amount: 0,
                          mpor_days: mporDays,
                        },
                        data_origin: 'csv_upload',
                      }),
                      trade_id: `CSV-${idx + 1}`,
                      counterparty_id: String(row.counterparty_id || `CP-${idx + 1}`),
                      counterparty_name: String(row.counterparty_name || `Counterparty ${idx + 1}`),
                      rating: String(row.rating || 'BBB'),
                      sector: String(row.sector || 'Corporate'),
                      netting_set_id: `NS-CSV-${idx + 1}`,
                      notional: Number(row.peak_pfe) || Number(row.replacement_cost) || 1_000_000,
                      mtm: Number(row.replacement_cost) || 0,
                    }));
                    setTrades(nextTrades);
                    void runAnalysis(nextTrades, pfeConf, horizonYears);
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
                const header = 'counterparty_id,counterparty_name,rating,sector,replacement_cost,peak_pfe,epe,wwr_adjusted_epe,pfe_confidence,data_origin';
                const rows = analysis.counterparties.map((c) =>
                  [c.counterparty_id, `"${c.counterparty_name.replace(/"/g, '""')}"`, c.rating, c.sector, c.replacement_cost, c.peak_pfe, c.epe, c.wwr_adjusted_epe, analysis.summary.pfe_confidence, 'illustrative_sample'].join(','),
                );
                const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'ccr-counterparties.csv';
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
                setPfeConf(0.99);
                setHorizonYears(5);
                setActivePreset('');
                setWhatIfVolPct(0);
                setWhatIfHaircutPct(0);
                void loadSample();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink/75 transition hover:bg-ink/[0.05] hover:text-ink"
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
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void (trades.length > 0 ? runAnalysis(trades, pfeConf, horizonYears) : loadSample())}
            className="rounded-lg border border-rose-400/40 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-800 transition hover:bg-rose-50 dark:bg-zinc-900 dark:text-rose-200"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !analysis && (
        <div className="space-y-4" aria-label="Loading counterparty risk analysis">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-2xl border border-ink/[0.08] bg-white p-4 shadow-xs dark:bg-zinc-900" />
            ))}
          </div>
          <div className="h-80 animate-pulse rounded-2xl border border-ink/[0.08] bg-white p-5 shadow-xs dark:bg-zinc-900" />
        </div>
      )}

      {!loading && !analysis && !error && (
        <EmptyUnavailableState
          title="No OTC Counterparty Trades Loaded"
          description="Load the explicitly labeled illustrative OTC derivatives book to simulate PFE, EE, EPE, ENE, netting benefit, and CSA collateral coverage."
          actionLabel="Load Illustrative OTC Book"
          onAction={() => void loadSample()}
        />
      )}

      {analysis && (
        <>
          <SavedCreditBooksControl
            kind="counterparty"
            getPayload={() => analysis}
            onLoadPayload={(payload) => {
              if (payload && typeof payload === 'object') setAnalysis(payload as CounterpartyRiskAnalysis);
            }}
          />
          {/* KPI Strip (4 focused cards) */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <RiskKpiCard
                label="Net Replacement Cost (RC)"
                value={fmtUsd(analysis.summary.total_replacement_cost, true)}
                subtext={`Gross CE: ${fmtUsd(analysis.summary.gross_current_exposure, true)} · Netting: ${fmtPct(analysis.summary.netting_benefit_pct, 1)}`}
                badge="sample"
              />
              <span className="absolute bottom-4 right-3.5">
                <MetricTooltip metric="ccr_netting_collateral" />
              </span>
            </div>
            <div className="relative">
              <RiskKpiCard
                label={`Peak PFE (${(analysis.summary.pfe_confidence * 100).toFixed(1)}%)`}
                value={fmtUsd(analysis.summary.aggregate_peak_pfe, true)}
                subtext={`${analysis.summary.netting_set_count} netting sets · CSA: ${fmtUsd(analysis.summary.total_posted_collateral, true)}`}
                badge="model"
              />
              <span className="absolute bottom-4 right-3.5">
                <MetricTooltip metric="ccr_pfe_epe" />
              </span>
            </div>
            <div className="relative">
              <RiskKpiCard
                label="Aggregate EPE"
                value={fmtUsd(analysis.summary.aggregate_epe, true)}
                subtext={`Eff. EPE: ${fmtUsd(analysis.summary.aggregate_effective_epe, true)} · WWR: +${fmtPct(analysis.summary.wwr_uplift_pct, 1)}`}
                badge="model"
              />
              <span className="absolute bottom-4 right-3.5">
                <MetricTooltip metric="ccr_wrong_way_risk" />
              </span>
            </div>
            <div className="relative">
              <RiskKpiCard
                label="Counterparty HHI"
                value={analysis.summary.counterparty_hhi.toFixed(3)}
                subtext={`${hhiLabel(analysis.summary.counterparty_hhi)} · Top 1: ${fmtPct(analysis.summary.top_1_counterparty_share, 1)}`}
                badge="observed"
                tone={analysis.summary.counterparty_hhi >= 0.25 ? 'warning' : 'neutral'}
              />
              <span className="absolute bottom-4 right-3.5">
                <MetricTooltip metric="hhi" />
              </span>
            </div>
          </div>

          {/* Plain-English CCR Summary & Breach Flags */}
          <div className="sticky top-2 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/[0.08] border-l-4 border-l-emerald-900 bg-white px-4 py-2.5 text-xs text-ink/80 shadow-xs lg:flex-nowrap dark:border-ink/15 dark:border-l-emerald-500 dark:bg-zinc-900">
            <span className="flex min-w-0 flex-wrap items-center gap-2 lg:flex-nowrap">
              <span className="shrink-0 rounded-md bg-emerald-900 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white dark:bg-emerald-700">
                Bottom Line
              </span>
              <span className="truncate">
                Peak PFE{' '}
                <strong className="font-mono font-semibold tabular-nums text-ink">{fmtUsd(analysis.summary.aggregate_peak_pfe, true)}</strong>
                {' · Netting '}
                <strong className="font-mono tabular-nums text-ink">{fmtPct(analysis.summary.netting_benefit_pct, 1)}</strong>
                {' · Collateral '}
                <strong className="font-mono tabular-nums text-ink">{fmtPct(analysis.summary.collateral_coverage_pct, 1)}</strong>
              </span>
            </span>
            <div className="flex shrink-0 flex-wrap gap-1.5">
              {(whatIfVolPct !== 0 || whatIfHaircutPct !== 0) && (
                <span className="whitespace-nowrap rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-200">
                  Vol +{whatIfVolPct}% · Haircut +{whatIfHaircutPct}%
                </span>
              )}
              {analysis.summary.top_1_counterparty_share > 0.25 && (
                <span
                  title={`Top-1 Counterparty > 25% (${fmtPct(analysis.summary.top_1_counterparty_share, 1)}) — diversify OTC trades or post CSA collateral`}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200"
                >
                  <AlertTriangle className="h-3 w-3" />
                  Top-1: {fmtPct(analysis.summary.top_1_counterparty_share, 1)}
                </span>
              )}
              {analysis.summary.wwr_uplift_pct > 0.2 && (
                <span
                  title={`Wrong-Way Risk (WWR) Uplift > 20% (+${fmtPct(analysis.summary.wwr_uplift_pct, 1)}) — tighten CSA haircuts`}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-rose-300 bg-rose-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-rose-900 dark:border-rose-700/60 dark:bg-rose-950/60 dark:text-rose-200"
                >
                  <ShieldAlert className="h-3 w-3" />
                  WWR: +{fmtPct(analysis.summary.wwr_uplift_pct, 1)}
                </span>
              )}
            </div>
          </div>

          {/* Consolidated 3-View Pill Tabs */}
          <div
            role="tablist"
            aria-label="Counterparty Credit Risk sections"
            onKeyDown={(e) => {
              const order: CcrSection[] = ['profile', 'stress', 'counterparties'];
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
                { id: 'profile', label: 'Exposure & Collateral' },
                { id: 'stress', label: 'Stress Scenarios' },
                { id: 'counterparties', label: `Counterparties & Methodology (${analysis.counterparties.length})` },
              ] as { id: CcrSection; label: string }[]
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
                setSection('profile');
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
                    Top Counterparty Exposures ({mporDays}D MPOR · {(analysis.summary.pfe_confidence * 100).toFixed(1)}% PFE)
                  </h3>
                </div>
                <span className="font-mono text-xs text-ink/60">
                  {analysis.summary.counterparty_count} counterparties · {analysis.summary.netting_set_count} netting sets
                </span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {analysis.counterparties.slice(0, 4).map((cp) => (
                  <div
                    key={cp.counterparty_id}
                    className="flex items-center justify-between rounded-xl border border-ink/[0.08] bg-zinc-50/70 px-3.5 py-2.5 text-xs dark:border-ink/15 dark:bg-zinc-800/40"
                  >
                    <div>
                      <div className="font-medium text-ink">{cp.counterparty_name}</div>
                      <div className="text-[11px] text-ink/55">{cp.rating} · {cp.sector}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="font-semibold text-rose-700 dark:text-rose-300">{fmtUsd(cp.peak_pfe, true)}</div>
                      <div className="text-[10px] text-ink/55">EPE {fmtUsd(cp.epe, true)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Section 1 & 2: Exposure Profile, Waterfall & Concentration */}
          {section === 'profile' && (
            <CounterpartyChartsSection
              analysis={analysis}
              horizonYears={horizonYears}
              mporDays={mporDays}
              showGrossOverlay={showGrossOverlay}
              onToggleGrossOverlay={setShowGrossOverlay}
              profileChartData={profileChartData}
              waterfallData={waterfallData}
            />
          )}

          {/* Section 3: Counterparty Drill-Down */}
          {section === 'counterparties' && (
            <CounterpartyExposureTable
              search={search}
              onSearchChange={setSearch}
              sortKey={sortKey}
              onSortChange={(key) => {
                setSortKey(key);
                setSortDesc((d) => (sortKey === key ? !d : true));
              }}
              filteredCounterparties={filteredCounterparties}
              expandedCp={expandedCp}
              onToggleExpand={setExpandedCp}
              trades={trades}
              analysis={analysis}
              onAddTrade={() => setShowAddTradeModal(true)}
              onUpdateAnalysis={setAnalysis}
              onUpdateTrades={(nextTrades) => {
                setTrades(nextTrades);
                if (nextTrades.length > 0) {
                  void runAnalysis(nextTrades, pfeConf, horizonYears);
                }
              }}
            />
          )}

          {/* Section 4: CCR Stress Testing */}
          {section === 'stress' && (
            <CounterpartyStressPanel
              analysis={analysis}
              whatIfVolPct={whatIfVolPct}
              onWhatIfVolPctChange={setWhatIfVolPct}
              whatIfHaircutPct={whatIfHaircutPct}
              onWhatIfHaircutPctChange={setWhatIfHaircutPct}
              volMult={volMult}
              onVolMultChange={setVolMult}
              collHaircutPct={collHaircutPct}
              onCollHaircutPctChange={setCollHaircutPct}
              mporAddon={mporAddon}
              onMporAddonChange={setMporAddon}
              wwrAddon={wwrAddon}
              onWwrAddonChange={setWwrAddon}
              onRunCustomStress={handleCustomStress}
            />
          )}

          {/* Section 5: Methodology */}
          {section === 'counterparties' && (
            <MethodologyPanel
              title="Counterparty Credit Risk Methodology & Assumptions"
              assumptions={analysis.model_assumptions}
              glossary={CCR_GLOSSARY}
            />
          )}
        </>
      )}
      <CounterpartyAddTradeModal
        open={showAddTradeModal}
        onClose={() => setShowAddTradeModal(false)}
        nextIndex={trades.length + 1}
        defaultMporDays={mporDays}
        onSubmit={(trade) => {
          const nextTrades = [...trades, trade];
          setTrades(nextTrades);
          void runAnalysis(nextTrades, pfeConf, horizonYears);
        }}
      />
    </div>
  );
}
