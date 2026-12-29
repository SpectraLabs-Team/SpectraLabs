'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Flame,
  Info,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  analyzeCounterpartyRisk,
  fetchSampleCounterpartyBook,
  type CcrStressScenario,
  type CounterpartyRiskAnalysis,
  type CounterpartyTradeInput,
} from '@/lib/counterpartyRisk';
import { cn } from '@/lib/utils';
import { metricDefinitions, type MetricId } from '@/lib/learn/metrics';
import type { StudioTab } from './StudioShell';

function MetricTooltip({ metric }: { metric: MetricId }) {
  const [open, setOpen] = useState(false);
  const def = metricDefinitions[metric];
  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        aria-label={`${def.name}: ${def.shortDescription}`}
        className="inline-flex items-center text-ink/45 transition hover:text-ink"
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {open && (
        <span className="absolute left-0 top-6 z-50 w-64 rounded-xl border border-ink/20 bg-white dark:bg-zinc-900 p-3 text-left shadow-xl">
          <span className="block text-xs font-semibold text-ink">{def.name}</span>
          <span className="mt-1 block text-[11px] leading-relaxed text-ink/75">{def.shortDescription}</span>
          <Link
            href={def.learnPath}
            className="mt-2 inline-block text-[11px] font-medium text-sky-700 hover:underline"
          >
            Learn more →
          </Link>
        </span>
      )}
    </span>
  );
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
      setLoading(true);
      setError(null);
      try {
        const res = await analyzeCounterpartyRisk(
          book,
          { pfe_confidence: conf, horizon_years: horizon, simulations: 1500, seed: 42 },
          customScenarios,
        );
        setAnalysis(res);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to compute counterparty risk.');
      } finally {
        setLoading(false);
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
    void loadSample();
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
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-semibold tracking-tight text-ink">Counterparty Credit Risk (CCR)</h2>
            <Link
              href="/learn/metrics/ccr-netting-collateral"
              className="inline-flex items-center gap-1 rounded-full border border-ink/15 bg-ink/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-ink/75 transition hover:bg-ink/[0.08] hover:text-ink"
            >
              Learn more →
            </Link>
          </div>
          <p className="mt-1 text-sm text-ink/65">
            Replacement Cost, Monte Carlo Expected Exposure (EE/EPE/ENE), Potential Future Exposure (PFE), ISDA netting &amp; CSA collateral analysis, Wrong-Way Risk, and CCR stress testing.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center justify-between gap-2 pt-1">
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
              onChange={(e) => setMporDays(Number(e.target.value) as 5 | 10 | 20)}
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
              className="rounded-lg border border-ink/15 bg-surface px-2.5 py-1.5 text-xs text-ink"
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-surface px-3 py-1.5 text-xs font-medium text-ink/80 transition hover:bg-ink/5 hover:text-ink"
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
              className="inline-flex items-center gap-1 rounded-lg border border-ink/15 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink"
            >
              Template
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-ink/15 bg-surface px-3 py-1.5 text-xs font-medium text-ink/80 transition hover:bg-ink/5 hover:text-ink">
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
                    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
                    if (lines.length < 2) return;
                    const parsed = lines.slice(1).map((line, idx) => {
                      const cols = line.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
                      return {
                        counterparty_id: cols[0] || `CP-${idx + 1}`,
                        counterparty_name: cols[1] || `Counterparty ${idx + 1}`,
                        rating: cols[2] || 'BBB',
                        sector: cols[3] || 'Corporate',
                        replacement_cost: Number(cols[4]) || 0,
                        peak_pfe: Number(cols[5]) || 0,
                        epe: Number(cols[6]) || 0,
                        wwr_adjusted_epe: Number(cols[7]) || 0,
                        epe_share: 1 / Math.max(1, lines.length - 1),
                        wwr_uplift_pct: 0.1,
                        netting_benefit_pct: 0.25,
                        posted_collateral: 0,
                        estimated_cva: null,
                        trade_count: 1,
                        netting_set_count: 1,
                        total_notional: Number(cols[5]) || 0,
                        gross_mtm: Number(cols[4]) || 0,
                        net_mtm: Number(cols[4]) || 0,
                        effective_epe: Number(cols[6]) || 0,
                        ene: 0,
                        cva_source: 'unavailable',
                        current_exposure_gross: Number(cols[4]) || 0,
                        current_exposure_netted: Number(cols[4]) || 0,
                      };
                    });
                    if (parsed.length > 0) {
                      setAnalysis({ ...analysis, counterparties: parsed });
                    }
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
                const header = 'counterparty_id,counterparty_name,rating,sector,replacement_cost,peak_pfe,epe,wwr_adjusted_epe';
                const rows = analysis.counterparties.map((c) =>
                  [c.counterparty_id, `"${c.counterparty_name.replace(/"/g, '""')}"`, c.rating, c.sector, c.replacement_cost, c.peak_pfe, c.epe, c.wwr_adjusted_epe].join(','),
                );
                const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'ccr-counterparties.csv';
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
                setPfeConf(0.99);
                setHorizonYears(5);
                setActivePreset('');
                setWhatIfVolPct(0);
                setWhatIfHaircutPct(0);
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
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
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
                label="Aggregate EPE / Eff. EPE"
                value={`${fmtUsd(analysis.summary.aggregate_epe, true)} / ${fmtUsd(analysis.summary.aggregate_effective_epe, true)}`}
                subtext={`WWR-Adjusted: ${fmtUsd(analysis.summary.wwr_adjusted_epe, true)} (+${fmtPct(analysis.summary.wwr_uplift_pct, 1)})`}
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
              />
              <span className="absolute bottom-4 right-3.5">
                <MetricTooltip metric="hhi" />
              </span>
            </div>
          </div>

          {/* Plain-English CCR Summary & Breach Flags */}
          <QuickTipBanner tip="Pick an OTC book preset above, move What-If sliders in Stress Scenarios, or toggle Executive View for a 1-screen summary." />
          <div className="sticky top-2 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/10 border-l-4 border-l-sky-500 bg-sky-500/[0.06] px-4 py-2.5 text-xs text-ink/80 backdrop-blur-md">
            <span>
              <strong className="font-semibold text-ink">Bottom Line:</strong>{' '}
              Worst-case OTC exposure is{' '}
              <strong className="font-semibold text-ink">{fmtUsd(analysis.summary.aggregate_peak_pfe, true)}</strong>{' '}
              (Peak PFE); ISDA netting cuts gross exposure by {fmtPct(analysis.summary.netting_benefit_pct, 1)} and collateral covers{' '}
              {fmtPct(analysis.summary.collateral_coverage_pct, 1)}.
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(whatIfVolPct !== 0 || whatIfHaircutPct !== 0) && (
                <span className="rounded-full border border-sky-300 bg-sky-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-sky-900 dark:border-sky-700/60 dark:bg-sky-950/60 dark:text-sky-200">
                  What-If: Vol +{whatIfVolPct}% · Haircut +{whatIfHaircutPct}%
                </span>
              )}
              {analysis.summary.top_1_counterparty_share > 0.25 && (
                <span
                  title="Action: Diversify OTC trades across more counterparties or post CSA collateral"
                  className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 font-medium text-amber-900"
                >
                  <AlertTriangle className="h-3 w-3" />
                  Top-1 Counterparty &gt; 25% ({fmtPct(analysis.summary.top_1_counterparty_share, 1)})
                </span>
              )}
              {analysis.summary.wwr_uplift_pct > 0.2 && (
                <span
                  title="Action: Tighten CSA haircuts or reduce correlated wrong-way exposure"
                  className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-2.5 py-0.5 font-medium text-rose-900"
                >
                  <ShieldAlert className="h-3 w-3" />
                  Wrong-Way Risk (WWR) Uplift &gt; 20% (+{fmtPct(analysis.summary.wwr_uplift_pct, 1)})
                </span>
              )}
            </div>
          </div>

          {/* Consolidated 3-View Underline Tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-ink/[0.08]">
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
                setSection('profile');
              }}
              className={cn(
                'ml-auto mb-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                executiveView
                  ? 'border-emerald-600/40 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  : 'border-ink/15 text-ink/60 hover:border-ink/30 hover:text-ink',
              )}
            >
              {executiveView ? 'Exit Executive View' : 'Executive View'}
            </button>
          </div>

          {/* Section 1: Exposure Profile */}
          {section === 'profile' && (
            <div className="rounded-2xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-semibold text-ink">
                      Simulated Counterparty Exposure Profile (Spot to {horizonYears}Y)
                    </h3>
                    <MetricTooltip metric="ccr_pfe_epe" />
                  </div>
                  <p className="text-[11px] text-ink/55">
                    Units: USD Millions ($M) · Monte Carlo paths per netting set with ISDA netting &amp; CSA margining ({mporDays}D MPOR). Negative ENE(t) shows average bilateral liability.
                  </p>
                </div>
                <ObservedVsModelBadge kind="model" />
                <label className="inline-flex items-center gap-2 text-xs text-ink/70">
                  <input
                    type="checkbox"
                    checked={showGrossOverlay}
                    onChange={(e) => setShowGrossOverlay(e.target.checked)}
                    className="rounded border-ink/20"
                  />
                  Overlay Gross Unnetted EE
                </label>
              </div>
              <div className="mt-4 h-80 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={profileChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                    <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={11} unit="M" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0b0f19', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }}
                      formatter={(value: unknown, name: unknown) => [`$${Number(value).toFixed(2)}M`, String(name)]}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Area
                      type="monotone"
                      dataKey="pfePrimM"
                      name={`PFE (${(analysis.summary.pfe_confidence * 100).toFixed(1)}%)`}
                      stroke="#f43f5e"
                      fill="#f43f5e"
                      fillOpacity={0.14}
                      strokeWidth={2}
                    />
                    <Line
                      type="monotone"
                      dataKey="pfe95M"
                      name="PFE (95%)"
                      stroke="#fbbf24"
                      strokeDasharray="4 4"
                      dot={false}
                    />
                    <Line type="monotone" dataKey="eeM" name="Expected Exposure EE(t)" stroke="#38bdf8" strokeWidth={2.2} />
                    <Line type="monotone" dataKey="effEeM" name="Effective EE(t)" stroke="#a855f7" strokeWidth={1.6} dot={false} />
                    {showGrossOverlay && (
                      <Line
                        type="monotone"
                        dataKey="grossEeM"
                        name="Gross Unnetted EE"
                        stroke="#94a3b8"
                        strokeDasharray="2 3"
                        dot={false}
                      />
                    )}
                    <Area
                      type="monotone"
                      dataKey="eneM"
                      name="Expected Negative Exposure ENE(t)"
                      stroke="#10b981"
                      fill="#10b981"
                      fillOpacity={0.12}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Section 2: Netting, Collateral & WWR */}
          {section === 'profile' && (
            <div className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-semibold text-ink">Exposure Mitigation & WWR Waterfall ($M)</h3>
                      <MetricTooltip metric="ccr_netting_collateral" />
                      <MetricTooltip metric="ccr_wrong_way_risk" />
                    </div>
                    <p className="text-[11px] text-ink/55">
                      Gross CE → ISDA Netted CE → Post-CSA Replacement Cost → EPE → WWR-Adjusted EPE → Peak PFE
                    </p>
                  </div>
                  <ObservedVsModelBadge kind="model" />
                </div>
                <div className="mt-4 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={waterfallData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="stage" stroke="#94a3b8" fontSize={10} />
                      <YAxis stroke="#94a3b8" fontSize={11} unit="M" />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0b0f19', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }}
                      />
                      <Bar dataKey="valueM" name="Exposure ($M)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-semibold text-ink">Counterparty Concentration &amp; Wrong-Way Uplift</h3>
                    <MetricTooltip metric="ccr_wrong_way_risk" />
                  </div>
                  <span className="rounded-md bg-ink/[0.06] px-2 py-0.5 font-mono text-[10px] text-ink/70">
                    HHI {analysis.summary.counterparty_hhi.toFixed(3)} · {hhiLabel(analysis.summary.counterparty_hhi)}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {analysis.counterparties.map((cp) => (
                    <div key={cp.counterparty_id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">{cp.counterparty_name}</span>
                        <span className="font-mono text-ink/75">
                          EPE {fmtPct(cp.epe_share, 1)} · WWR +{fmtPct(cp.wwr_uplift_pct, 1)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.08]">
                        <div
                          className="h-full rounded-full bg-sky-600/75"
                          style={{ width: `${Math.min(100, cp.epe_share * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Section 3: Counterparty Drill-Down */}
          {section === 'counterparties' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter counterparty name, ID, or sector..."
                  className="w-full max-w-md rounded-lg border border-ink/15 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs text-ink focus:border-emerald-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setTrades((prev) => [
                      ...prev,
                      {
                        ...(prev[0] ?? {}),
                        trade_id: `TRD-${prev.length + 1}`,
                        counterparty_id: `CP-${prev.length + 1}`,
                        counterparty_name: `New Counterparty ${prev.length + 1}`,
                      },
                    ])
                  }
                  className="rounded-lg border border-emerald-600/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-700 transition hover:bg-sky-500/20 dark:text-sky-300"
                >
                  + Add Trade
                </button>
              </div>
              <div className="overflow-x-auto rounded-2xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-ink/10 text-[11px] uppercase tracking-wider text-ink/50">
                      <th className="px-4 py-3">Counterparty</th>
                      <th className="px-3 py-3">Rating</th>
                      <th className="px-3 py-3 text-right">Notional</th>
                      <th className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSortKey('replacement_cost');
                            setSortDesc((d) => (sortKey === 'replacement_cost' ? !d : true));
                          }}
                          className="inline-flex items-center gap-1 hover:text-ink"
                        >
                          Net RC <ArrowDownUp className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSortKey('epe');
                            setSortDesc((d) => (sortKey === 'epe' ? !d : true));
                          }}
                          className="inline-flex items-center gap-1 hover:text-ink"
                        >
                          EPE <ArrowDownUp className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSortKey('peak_pfe');
                            setSortDesc((d) => (sortKey === 'peak_pfe' ? !d : true));
                          }}
                          className="inline-flex items-center gap-1 hover:text-ink"
                        >
                          Peak PFE <ArrowDownUp className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-4 py-3 text-right">WWR EPE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCounterparties.map((cp) => {
                      const open = expandedCp === cp.counterparty_id;
                      const cpTrades = trades.filter((t) => t.counterparty_id === cp.counterparty_id);
                      return (
                        <Fragment key={cp.counterparty_id}>
                          <tr
                            onClick={() => setExpandedCp(open ? null : cp.counterparty_id)}
                            className="cursor-pointer border-b border-ink/[0.05] even:bg-ink/[0.015] hover:bg-ink/[0.03]"
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                <div>
                                  <div className="font-medium text-ink">{cp.counterparty_name}</div>
                                  <div className="text-[10px] text-ink/50">
                                    {cp.counterparty_id} · {cp.sector} · {cp.trade_count} trades / {cp.netting_set_count} NS
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-3 font-mono">
                              <span
                                className={cn(
                                  'inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold',
                                  ratingPillClass(cp.rating),
                                )}
                              >
                                {cp.rating}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right font-mono">{fmtUsd(cp.total_notional, true)}</td>
                            <td className="px-3 py-3 text-right font-mono">{fmtUsd(cp.replacement_cost, true)}</td>
                            <td className="px-3 py-3 text-right font-mono text-sky-700 dark:text-sky-300">{fmtUsd(cp.epe, true)}</td>
                            <td className="px-3 py-3 text-right font-mono text-rose-700 dark:text-rose-300">{fmtUsd(cp.peak_pfe, true)}</td>
                            <td className="px-4 py-3 text-right font-mono text-amber-700 dark:text-amber-300">{fmtUsd(cp.wwr_adjusted_epe, true)}</td>
                          </tr>
                          {open && (
                            <tr className="border-b border-ink/[0.06] bg-ink/[0.025]">
                              <td colSpan={7} className="px-6 py-3">
                                <div className="space-y-1.5 text-[11px]">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="font-semibold text-ink/75">Underlying OTC Trades &amp; Netting Sets</div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <label className="inline-flex items-center gap-1 text-[11px] text-ink/60">
                                        CSA($M)
                                        <input
                                          type="number"
                                          step="0.5"
                                          min="0"
                                          defaultValue={(cp.posted_collateral / 1_000_000).toFixed(2)}
                                          onBlur={(e) => {
                                            const val = Number(e.target.value) * 1_000_000;
                                            if (!Number.isFinite(val) || val < 0 || !analysis) return;
                                            setAnalysis({
                                              ...analysis,
                                              counterparties: analysis.counterparties.map((c) =>
                                                c.counterparty_id === cp.counterparty_id
                                                  ? { ...c, posted_collateral: val }
                                                  : c,
                                              ),
                                            });
                                          }}
                                          className="w-16 rounded-md border border-ink/15 bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink"
                                        />
                                      </label>
                                      <select
                                        aria-label={`Edit rating for ${cp.counterparty_name}`}
                                        value={cp.rating}
                                        onChange={(e) => {
                                          if (!analysis) return;
                                          const nextRating = e.target.value;
                                          setAnalysis({
                                            ...analysis,
                                            counterparties: analysis.counterparties.map((c) =>
                                              c.counterparty_id === cp.counterparty_id ? { ...c, rating: nextRating } : c,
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
                                        disabled={!analysis || analysis.counterparties.length <= 1}
                                        onClick={() => {
                                          if (!analysis || analysis.counterparties.length <= 1) return;
                                          setAnalysis({
                                            ...analysis,
                                            counterparties: analysis.counterparties.filter(
                                              (c) => c.counterparty_id !== cp.counterparty_id,
                                            ),
                                          });
                                        }}
                                        className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-800 transition hover:bg-rose-100 disabled:opacity-40"
                                      >
                                        Remove
                                      </button>
                                    </div>
                                  </div>
                                  {cpTrades.map((t) => (
                                    <div key={t.trade_id} className="flex flex-wrap justify-between gap-2 rounded bg-zinc-50 dark:bg-zinc-800/60 px-3 py-1.5 font-mono">
                                      <span>{t.trade_id} · {t.instrument_type} · {t.netting_set_id}</span>
                                      <span>Notional: {fmtUsd(t.notional, true)}</span>
                                      <span>MtM: {fmtUsd(t.mtm, true)}</span>
                                      <span>Vol: {fmtPct(t.annualized_volatility, 1)}</span>
                                      <span>ISDA Netting: {t.collateral.netting_enabled ? 'Yes' : 'No'}</span>
                                    </div>
                                  ))}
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

          {/* Section 4: CCR Stress Testing */}
          {section === 'stress' && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-5">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-semibold text-ink">Live What-If Volatility &amp; Collateral Haircut</h3>
                  <MetricTooltip metric="ccr_pfe_epe" />
                </div>
                <p className="mt-0.5 text-[11px] text-ink/55">
                  Preview how market volatility spikes and CSA collateral haircuts impact Peak PFE and EPE in real time.
                </p>
                <div className="mt-3 grid gap-3 rounded-xl border border-ink/10 bg-surface/60 p-3 sm:grid-cols-2">
                  <label className="block text-[11px] text-ink/75">
                    <span className="flex justify-between font-medium">
                      <span>Volatility Shock</span>
                      <span className="font-mono text-ink">+{whatIfVolPct}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={10}
                      value={whatIfVolPct}
                      onChange={(e) => setWhatIfVolPct(Number(e.target.value))}
                      className="mt-1 w-full accent-emerald-700"
                    />
                  </label>
                  <label className="block text-[11px] text-ink/75">
                    <span className="flex justify-between font-medium">
                      <span>CSA Collateral Haircut</span>
                      <span className="font-mono text-ink">+{whatIfHaircutPct}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={50}
                      step={5}
                      value={whatIfHaircutPct}
                      onChange={(e) => setWhatIfHaircutPct(Number(e.target.value))}
                      className="mt-1 w-full accent-emerald-700"
                    />
                  </label>
                  {(whatIfVolPct > 0 || whatIfHaircutPct > 0) && (() => {
                    const volFactor = 1 + whatIfVolPct / 100;
                    const haircutAdd = analysis.summary.total_posted_collateral * (whatIfHaircutPct / 100);
                    const estPfe = analysis.summary.aggregate_peak_pfe * volFactor + haircutAdd;
                    const estEpe = analysis.summary.aggregate_epe * (1 + whatIfVolPct / 200) + haircutAdd * 0.5;
                    return (
                      <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-2 text-xs">
                        <span className="text-ink/70">Live What-If Impact:</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-amber-800 dark:text-amber-300">
                            Est. Peak PFE: {fmtUsd(estPfe, true)} · Est. EPE: {fmtUsd(estEpe, true)} · Est. CVA: {fmtUsd(estEpe * 0.025, true)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setWhatIfVolPct(0);
                              setWhatIfHaircutPct(0);
                            }}
                            className="rounded border border-ink/15 bg-surface px-2 py-0.5 text-[11px] text-ink/70 hover:bg-ink/5 hover:text-ink"
                          >
                            Reset Sliders
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
              <div className="rounded-2xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Custom Counterparty Margin & Volatility Stress</h3>
                    <p className="text-[11px] text-ink/55">
                      Simulate OTC volatility spikes, collateral haircuts, MPOR margin call delays, and Wrong-Way Risk contagion.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCustomStress}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700"
                  >
                    <Flame className="h-3.5 w-3.5" />
                    Run Custom CCR Stress
                  </button>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-4">
                  <label className="text-xs text-ink/70">
                    Volatility Multiplier
                    <input
                      type="number"
                      min="0.5"
                      max="5"
                      step="0.1"
                      value={volMult}
                      onChange={(e) => setVolMult(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-ink"
                    />
                  </label>
                  <label className="text-xs text-ink/70">
                    Collateral Haircut (%)
                    <input
                      type="number"
                      min="0"
                      max="90"
                      step="5"
                      value={collHaircutPct}
                      onChange={(e) => setCollHaircutPct(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-ink"
                    />
                  </label>
                  <label className="text-xs text-ink/70">
                    MPOR Add-on (Days)
                    <input
                      type="number"
                      min="0"
                      max="30"
                      step="1"
                      value={mporAddon}
                      onChange={(e) => setMporAddon(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-ink"
                    />
                  </label>
                  <label className="text-xs text-ink/70">
                    WWR ρ Add-on
                    <input
                      type="number"
                      min="0"
                      max="0.8"
                      step="0.05"
                      value={wwrAddon}
                      onChange={(e) => setWwrAddon(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-white dark:bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-ink"
                    />
                  </label>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                {analysis.stress_scenarios.map((s) => (
                  <div key={s.scenario.id} className="rounded-xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-semibold text-ink">{s.scenario.name}</h4>
                      <span className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-700 dark:text-rose-300">
                        +{fmtPct(s.epe_pct_change, 1)} EPE
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-ink/55">{s.scenario.description}</p>
                    <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-[11px]">
                      <div>
                        <span className="block text-[10px] text-ink/45">Stressed RC</span>
                        <span className="font-semibold text-ink">{fmtUsd(s.stressed_rc, true)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-ink/45">Stressed Peak PFE</span>
                        <span className="font-semibold text-rose-700 dark:text-rose-300">{fmtUsd(s.stressed_peak_pfe, true)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-ink/45">Stressed EPE</span>
                        <span className="font-semibold text-sky-700 dark:text-sky-300">{fmtUsd(s.stressed_epe, true)}</span>
                      </div>
                      <div>
                        <span className="block text-[10px] text-ink/45">WWR-Adj. EPE</span>
                        <span className="font-semibold text-amber-700 dark:text-amber-300">{fmtUsd(s.stressed_wwr_epe, true)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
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
    </div>
  );
}
