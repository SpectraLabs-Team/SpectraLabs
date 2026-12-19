'use client';

import Link from 'next/link';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Flame,
  Globe2,
  Info,
  Layers,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sliders,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  analyzeCreditPortfolio,
  fetchSampleCreditPortfolio,
  type CreditFacilityInput,
  type CreditRating,
  type CreditRiskAnalysis,
  type CreditStage,
  type CreditStressScenario,
} from '@/lib/creditRisk';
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
        <span className="absolute left-0 top-5 z-30 w-64 rounded-xl border border-ink/15 bg-surface p-3 text-left shadow-lg">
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
  DataOriginBanner,
  EmptyUnavailableState,
  MethodologyPanel,
  QuickTipBanner,
  ObservedVsModelBadge,
  RATING_COLORS,
  RiskKpiCard,
  fmtPct,
  fmtUsd,
  hhiLabel,
  ratingPillClass,
} from './risk/InstitutionalRiskShared';

type CreditSection = 'overview' | 'stress' | 'facilities';
type SortField = 'ead' | 'pd_12m' | 'lgd' | 'ecl_12m' | 'ecl_lifetime' | 'ul_vasicek';

const RATINGS: CreditRating[] = ['AAA', 'AA', 'A', 'BBB', 'BB', 'B', 'CCC', 'D', 'Unrated'];

const CREDIT_GLOSSARY = [
  {
    term: 'Probability of Default (PD)',
    formula: 'PD_12m ∈ [0, 1]',
    explanation:
      'Likelihood a borrower defaults within 12 months. Lifetime PD models cumulative default probability across facility maturity via constant hazard rate unless observed directly.',
  },
  {
    term: 'Loss Given Default (LGD)',
    formula: 'LGD = 1 − Recovery',
    explanation:
      'Fraction of Exposure at Default lost if default occurs, net of collateral recovery and workout costs.',
  },
  {
    term: 'Exposure at Default (EAD)',
    formula: 'Drawn + CCF × Undrawn',
    explanation:
      'Expected gross exposure at the moment of default, combining drawn balance and Credit Conversion Factor on undrawn commitments.',
  },
  {
    term: 'Expected Credit Loss (ECL)',
    formula: 'ECL = EAD × PD × LGD',
    explanation:
      'IFRS 9 / CECL probability-weighted expected loss: Stage 1 uses 12-month ECL; Stage 2 & Stage 3 use discounted Lifetime ECL.',
  },
  {
    term: 'Unexpected Loss (Vasicek UL)',
    formula: 'CreditVaR(α) − ECL_12m',
    explanation:
      'Tail loss above expected loss under a single-factor Gaussian copula (ASRF) with Basel corporate asset correlation R(PD) ∈ [0.12, 0.24].',
  },
  {
    term: 'Concentration HHI',
    formula: 'HHI = Σ s_i²',
    explanation:
      'Herfindahl-Hirschman Index of EAD shares across borrowers, sectors, or geographies. Values above 0.25 indicate high single-name/sector concentration.',
  },
];

export function CreditRiskLab({ onNavigateTab }: { onNavigateTab?: (tab: StudioTab) => void }) {
  const [section, setSection] = useState<CreditSection>('overview');
  const [executiveView, setExecutiveView] = useState(false);
  const [activePreset, setActivePreset] = useState<string>('');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [whatIfPdBps, setWhatIfPdBps] = useState(0);
  const [whatIfLgdPct, setWhatIfLgdPct] = useState(0);
  const [facilities, setFacilities] = useState<CreditFacilityInput[]>([]);
  const [dataOrigin, setDataOrigin] = useState<'illustrative_sample' | 'user_input'>('illustrative_sample');
  const [confidence, setConfidence] = useState<number>(0.999);
  const [horizonYears, setHorizonYears] = useState<number>(3);
  const [analysis, setAnalysis] = useState<CreditRiskAnalysis | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Drill-down table filters & sorting
  const [search, setSearch] = useState('');
  const [sectorFilter, setSectorFilter] = useState<string>('ALL');
  const [ratingFilter, setRatingFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortField>('ecl_12m');
  const [sortDesc, setSortDesc] = useState<boolean>(true);
  const [expandedFacilityId, setExpandedFacilityId] = useState<string | null>(null);

  // Custom facility builder
  const [showAddForm, setShowAddForm] = useState(false);
  const [newFacility, setNewFacility] = useState({
    borrower_name: '',
    sector: 'Technology',
    geography: 'North America',
    rating: 'BBB' as CreditRating,
    stage: 'stage1' as CreditStage,
    ead: '10000000',
    pd_12m_pct: '1.20',
    lgd_pct: '45',
    maturity_years: '4',
  });

  // Custom stress shock
  const [customPdMult, setCustomPdMult] = useState<number>(2.0);
  const [customPdAddonBps, setCustomPdAddonBps] = useState<number>(100);
  const [customLgdAddonPct, setCustomLgdAddonPct] = useState<number>(10);
  const [customStressSector, setCustomStressSector] = useState<string>('ALL');

  const runAnalysis = useCallback(
    async (
      book: CreditFacilityInput[],
      conf: number,
      horizon: number,
      customScenarios?: CreditStressScenario[],
    ) => {
      if (book.length === 0) {
        setAnalysis(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await analyzeCreditPortfolio(
          book,
          { confidence: conf, migration_horizon_years: horizon },
          customScenarios,
        );
        setAnalysis(res);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to compute credit risk analytics.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const loadSampleBook = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sample = await fetchSampleCreditPortfolio();
      setFacilities(sample.facilities);
      setDataOrigin('illustrative_sample');
      await runAnalysis(sample.facilities, confidence, horizonYears);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load illustrative credit portfolio.');
      setLoading(false);
    }
  }, [confidence, horizonYears, runAnalysis]);

  useEffect(() => {
    void loadSampleBook();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleParamUpdate = (nextConf: number, nextHorizon: number) => {
    setConfidence(nextConf);
    setHorizonYears(nextHorizon);
    void runAnalysis(facilities, nextConf, nextHorizon);
  };

  const handleAddFacility = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFacility.borrower_name.trim()) return;
    const eadVal = Number(newFacility.ead);
    const pdVal = Number(newFacility.pd_12m_pct) / 100;
    const lgdVal = Number(newFacility.lgd_pct) / 100;
    const matVal = Number(newFacility.maturity_years);
    const created: CreditFacilityInput = {
      facility_id: `CR-${Math.floor(200 + Math.random() * 799)}`,
      borrower_id: `B-${newFacility.borrower_name.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)}`,
      borrower_name: newFacility.borrower_name.trim(),
      sector: newFacility.sector,
      geography: newFacility.geography,
      rating: newFacility.rating,
      stage: newFacility.stage,
      ead: Number.isFinite(eadVal) ? eadVal : null,
      drawn_amount: Number.isFinite(eadVal) ? eadVal : null,
      undrawn_commitment: 0,
      ccf: 0.5,
      pd_12m: Number.isFinite(pdVal) ? pdVal : null,
      pd_lifetime: null,
      lgd: Number.isFinite(lgdVal) ? lgdVal : null,
      maturity_years: Number.isFinite(matVal) ? matVal : 3,
      effective_interest_rate: 0.065,
      asset_correlation: null,
      collateral_value: null,
      data_origin: 'user_input',
    };
    const next = [...facilities, created];
    setFacilities(next);
    setDataOrigin('user_input');
    setShowAddForm(false);
    setNewFacility((prev) => ({ ...prev, borrower_name: '' }));
    void runAnalysis(next, confidence, horizonYears);
  };

  const handleRunCustomStress = () => {
    const custom: CreditStressScenario = {
      id: 'custom_shock',
      name: 'Custom Institutional Shock',
      description: `${customPdMult.toFixed(1)}x PD, +${customPdAddonBps} bps PD, +${customLgdAddonPct}% LGD${customStressSector === 'ALL' ? '' : ` (${customStressSector})`}`,
      pd_multiplier: customPdMult,
      pd_addon_bps: customPdAddonBps,
      lgd_addon: customLgdAddonPct / 100,
      notch_downgrades: 1,
      target_sector: customStressSector === 'ALL' ? null : customStressSector,
    };
    void runAnalysis(facilities, confidence, horizonYears, [
      ...(analysis?.stress_scenarios.map((s) => s.scenario).filter((s) => s.id !== 'custom_shock') ?? []),
      custom,
    ]);
  };

  const sectors = useMemo(() => {
    if (!analysis) return [];
    return Array.from(new Set(analysis.facilities.map((f) => f.sector))).sort();
  }, [analysis]);

  const filteredFacilities = useMemo(() => {
    if (!analysis) return [];
    const q = search.trim().toLowerCase();
    return analysis.facilities
      .filter((f) => {
        if (sectorFilter !== 'ALL' && f.sector !== sectorFilter) return false;
        if (ratingFilter !== 'ALL' && f.rating !== ratingFilter) return false;
        if (
          q &&
          !f.borrower_name.toLowerCase().includes(q) &&
          !f.facility_id.toLowerCase().includes(q) &&
          !f.sector.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const diff = a[sortBy] - b[sortBy];
        return sortDesc ? -diff : diff;
      });
  }, [analysis, search, sectorFilter, ratingFilter, sortBy, sortDesc]);

  const ratingChartData = useMemo(() => {
    if (!analysis) return [];
    return analysis.concentration.by_rating.map((b) => ({
      rating: b.key,
      eadM: Number((b.ead / 1e6).toFixed(2)),
      ecl12mK: Number((b.ecl_12m / 1e3).toFixed(2)),
      ulM: Number((b.ul_vasicek / 1e6).toFixed(2)),
      pdPct: Number((b.weighted_pd_12m * 100).toFixed(2)),
    }));
  }, [analysis]);

  const migrationChartData = useMemo(() => {
    if (!analysis) return [];
    return analysis.migration.ratings.map((r, i) => ({
      rating: r,
      currentM: Number((analysis.migration.current_rated_ead[i] / 1e6).toFixed(2)),
      projectedM: Number((analysis.migration.projected_rated_ead[i] / 1e6).toFixed(2)),
    }));
  }, [analysis]);

  const stressChartData = useMemo(() => {
    if (!analysis) return [];
    return analysis.stress_scenarios.map((s) => ({
      name: s.scenario.name.split('(')[0].trim(),
      baselineM: Number((s.baseline_ecl_12m / 1e6).toFixed(3)),
      stressedM: Number((s.stressed_ecl_12m / 1e6).toFixed(3)),
      creditVarM: Number((s.stressed_credit_var / 1e6).toFixed(2)),
    }));
  }, [analysis]);

  return (
    <div className="space-y-6 pb-12" data-metric="credit_risk_analytics">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-xl font-semibold tracking-tight text-ink">Credit Risk Analytics</h2>
            <Link
              href="/learn/metrics/credit-risk-analytics"
              className="inline-flex items-center gap-1 rounded-full border border-ink/15 bg-ink/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-ink/75 transition hover:bg-ink/[0.08] hover:text-ink"
            >
              Learn more →
            </Link>
            {analysis && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/80 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
                {dataOrigin === 'illustrative_sample' ? 'Illustrative Sample' : 'User Book'} ·{' '}
                {(analysis.summary.completeness_ratio * 100).toFixed(0)}% Complete
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-ink/65">
            Institutional default modeling, 12-month &amp; lifetime ECL, Vasicek Unexpected Loss, Markov rating migration, concentration HHI, and portfolio stress testing.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Credit VaR confidence level"
              value={confidence}
              onChange={(e) => handleParamUpdate(Number(e.target.value), horizonYears)}
              className="rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
            >
              <option value={0.99}>99.0% Credit VaR</option>
              <option value={0.999}>99.9% Basel IRB</option>
              <option value={0.9995}>99.95% Tail</option>
            </select>
            <select
              aria-label="Rating migration horizon"
              value={horizonYears}
              onChange={(e) => handleParamUpdate(confidence, Number(e.target.value))}
              className="rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
            >
              <option value={1}>1Y Migration</option>
              <option value={3}>3Y Migration</option>
              <option value={5}>5Y Migration</option>
            </select>
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-ink/[0.04] px-3 py-1.5 text-xs font-medium text-ink transition hover:border-accent/40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Facility
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Load portfolio preset"
              value={activePreset}
              onChange={(e) => {
                const preset = e.target.value;
                setActivePreset(preset);
                if (!preset) return;
                const toFac = (
                  facility_id: string,
                  borrower_name: string,
                  rating: CreditRating,
                  sector: string,
                  geography: string,
                  ead: number,
                  pd_12m: number,
                  lgd: number,
                ): CreditFacilityInput => ({
                  facility_id,
                  borrower_id: facility_id,
                  borrower_name,
                  rating,
                  sector,
                  geography,
                  stage: 'stage1',
                  ead,
                  drawn_amount: ead,
                  undrawn_commitment: 0,
                  ccf: 0.5,
                  pd_12m,
                  pd_lifetime: null,
                  lgd,
                  maturity_years: 3,
                  effective_interest_rate: 0.05,
                  asset_correlation: null,
                  collateral_value: null,
                  data_origin: 'user_input',
                });
                const presets: Record<string, CreditFacilityInput[]> = {
                  ig: [
                    toFac('IG-1', 'Alphabet Corp', 'AA', 'Technology', 'North America', 30_000_000, 0.0008, 0.35),
                    toFac('IG-2', 'Microsoft Corp', 'AAA', 'Technology', 'North America', 25_000_000, 0.0004, 0.30),
                    toFac('IG-3', 'Johnson & Johnson', 'AAA', 'Healthcare', 'North America', 20_000_000, 0.0005, 0.35),
                    toFac('IG-4', 'Siemens AG', 'A', 'Industrials', 'Europe', 15_000_000, 0.0022, 0.40),
                    toFac('IG-5', 'Toyota Motor', 'A', 'Consumer', 'APAC', 10_000_000, 0.0025, 0.40),
                  ],
                  hy: [
                    toFac('HY-1', 'Apex Energy Partners', 'B', 'Energy', 'North America', 22_000_000, 0.048, 0.55),
                    toFac('HY-2', 'Nordic Shipping Holdings', 'BB', 'Industrials', 'Europe', 18_000_000, 0.019, 0.48),
                    toFac('HY-3', 'Metro Retail Group', 'B', 'Consumer', 'North America', 16_000_000, 0.055, 0.60),
                    toFac('HY-4', 'Pacific Telecom Corp', 'BB', 'Telecom', 'APAC', 14_000_000, 0.022, 0.45),
                  ],
                  concentrated: [
                    toFac('CON-1', 'MegaCloud Holdings', 'BBB', 'Technology', 'North America', 45_000_000, 0.0065, 0.45),
                    toFac('CON-2', 'Global Logistics Co', 'A', 'Industrials', 'Europe', 12_000_000, 0.0022, 0.40),
                    toFac('CON-3', 'SolarGrid Infrastructure', 'BB', 'Utilities', 'North America', 8_000_000, 0.018, 0.45),
                  ],
                };
                const next = presets[preset];
                if (next) {
                  setDataOrigin('user_input');
                  void runAnalysis(next, confidence, horizonYears);
                }
              }}
              className="rounded-lg border border-ink/15 bg-surface px-2.5 py-1.5 text-xs text-ink"
            >
              <option value="">Load Preset…</option>
              <option value="ig">Investment-Grade Book</option>
              <option value="hy">High-Yield / Sub-IG Book</option>
              <option value="concentrated">Concentrated Tech Book</option>
            </select>
            <button
              type="button"
              onClick={() => {
                const tpl = [
                  'facility_id,borrower_name,rating,sector,geography,ead,pd_12m,lgd',
                  'FAC-1,Acme Corp,BBB,Industrials,North America,15000000,0.0065,0.45',
                  'FAC-2,Beta Holdings,BB,Technology,Europe,10000000,0.0180,0.50',
                ].join('\n');
                const blob = new Blob([tpl], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'credit-risk-template.csv';
                a.click();
                URL.revokeObjectURL(url);
              }}
              title="Download 8-column CSV template"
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
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    const text = String(reader.result ?? '');
                    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
                    if (lines.length < 2) return;
                    const parsed: CreditFacilityInput[] = [];
                    for (let i = 1; i < lines.length; i++) {
                      const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
                      if (cols.length < 8) continue;
                      const ead = Number(cols[5]);
                      const pd_12m = Number(cols[6]);
                      const lgd = Number(cols[7]);
                      if (!Number.isFinite(ead) || !Number.isFinite(pd_12m) || !Number.isFinite(lgd)) continue;
                      const fid = cols[0] || `FAC-${i}`;
                      parsed.push({
                        facility_id: fid,
                        borrower_id: fid,
                        borrower_name: cols[1] || `Borrower ${i}`,
                        rating: (RATINGS.includes(cols[2] as CreditRating) ? cols[2] : 'BBB') as CreditRating,
                        sector: cols[3] || 'Corporate',
                        geography: cols[4] || 'Global',
                        stage: 'stage1',
                        ead,
                        drawn_amount: ead,
                        undrawn_commitment: 0,
                        ccf: 0.5,
                        pd_12m,
                        pd_lifetime: null,
                        lgd,
                        maturity_years: 3,
                        effective_interest_rate: 0.05,
                        asset_correlation: null,
                        collateral_value: null,
                        data_origin: 'user_input',
                      });
                    }
                    if (parsed.length > 0) {
                      setDataOrigin('user_input');
                      void runAnalysis(parsed, confidence, horizonYears);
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
                const summary = [
                  `Credit Risk Summary (${analysis.summary.facility_count} facilities)`,
                  `Total EAD: ${fmtUsd(analysis.summary.total_ead, true)} | Avg PD: ${fmtPct(analysis.summary.weighted_avg_pd_12m, 2)} | Avg LGD: ${fmtPct(analysis.summary.weighted_avg_lgd, 1)}`,
                  `12M ECL: ${fmtUsd(analysis.summary.total_ecl_12m, true)} (${fmtPct(analysis.summary.expected_loss_rate, 3)}) | Lifetime ECL: ${fmtUsd(analysis.summary.total_ecl_lifetime, true)}`,
                  `Unexpected Loss (${(analysis.summary.confidence * 100).toFixed(2)}% IRB): ${fmtUsd(analysis.summary.total_ul_vasicek, true)} | Borrower HHI: ${analysis.concentration.borrower_hhi.toFixed(3)}`,
                ];
                if (whatIfPdBps > 0 || whatIfLgdPct > 0) {
                  const whatIfEcl = analysis.facilities.reduce((acc, f) => {
                    const pd = Math.min(1, f.pd_12m + whatIfPdBps / 10_000);
                    const lgd = Math.min(1, f.lgd + whatIfLgdPct / 100);
                    return acc + f.ead * pd * lgd;
                  }, 0);
                  const scale = analysis.summary.total_ecl_12m > 0 ? whatIfEcl / analysis.summary.total_ecl_12m : 1;
                  const estUl = analysis.summary.total_ul_vasicek * scale;
                  summary.push(
                    `What-If (+${whatIfPdBps} bps PD, +${whatIfLgdPct}% LGD): 12M ECL ${fmtUsd(whatIfEcl, true)} | Est. UL ${fmtUsd(estUl, true)}`,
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
                const header = 'facility_id,borrower_name,rating,sector,geography,ead,pd_12m,lgd';
                const rows = facilities.map((f) =>
                  [f.facility_id, `"${(f.borrower_name ?? '').replace(/"/g, '""')}"`, f.rating, f.sector, f.geography, f.ead, f.pd_12m, f.lgd].join(',')
                );
                const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'credit-risk-facilities.csv';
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
                setActivePreset('');
                void loadSampleBook();
              }}
              title="Reload Sample Book"
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink/75 transition hover:bg-ink/5 hover:text-ink"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              Reset
            </button>
          </div>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAddFacility}
          className="grid gap-3 rounded-2xl border border-accent/30 bg-accent/[0.04] p-4 sm:grid-cols-3 lg:grid-cols-5"
        >
          <input
            required
            placeholder="Borrower name"
            value={newFacility.borrower_name}
            onChange={(e) => setNewFacility((p) => ({ ...p, borrower_name: e.target.value }))}
            className="rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 text-xs text-ink"
          />
          <input
            placeholder="Sector"
            value={newFacility.sector}
            onChange={(e) => setNewFacility((p) => ({ ...p, sector: e.target.value }))}
            className="rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 text-xs text-ink"
          />
          <input
            placeholder="Geography"
            value={newFacility.geography}
            onChange={(e) => setNewFacility((p) => ({ ...p, geography: e.target.value }))}
            className="rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 text-xs text-ink"
          />
          <select
            value={newFacility.rating}
            onChange={(e) => setNewFacility((p) => ({ ...p, rating: e.target.value as CreditRating }))}
            className="rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 text-xs text-ink"
          >
            {RATINGS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <select
            value={newFacility.stage}
            onChange={(e) => setNewFacility((p) => ({ ...p, stage: e.target.value as CreditStage }))}
            className="rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 text-xs text-ink"
          >
            <option value="stage1">IFRS 9 Stage 1 (12M)</option>
            <option value="stage2">IFRS 9 Stage 2 (Lifetime)</option>
            <option value="stage3">IFRS 9 Stage 3 (Impaired)</option>
          </select>
          <input
            type="number"
            min="0"
            step="10000"
            placeholder="EAD ($)"
            value={newFacility.ead}
            onChange={(e) => setNewFacility((p) => ({ ...p, ead: e.target.value }))}
            className="rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 font-mono text-xs text-ink"
          />
          <input
            type="number"
            min="0"
            max="100"
            step="0.01"
            placeholder="PD 12M (%)"
            value={newFacility.pd_12m_pct}
            onChange={(e) => setNewFacility((p) => ({ ...p, pd_12m_pct: e.target.value }))}
            className="rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 font-mono text-xs text-ink"
          />
          <input
            type="number"
            min="0"
            max="100"
            step="1"
            placeholder="LGD (%)"
            value={newFacility.lgd_pct}
            onChange={(e) => setNewFacility((p) => ({ ...p, lgd_pct: e.target.value }))}
            className="rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 font-mono text-xs text-ink"
          />
          <input
            type="number"
            min="0.25"
            max="30"
            step="0.5"
            placeholder="Maturity (yrs)"
            value={newFacility.maturity_years}
            onChange={(e) => setNewFacility((p) => ({ ...p, maturity_years: e.target.value }))}
            className="rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 font-mono text-xs text-ink"
          />
          <button
            type="submit"
            className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-onaccent shadow-glow transition hover:opacity-90"
          >
            Add & Recalculate
          </button>
        </form>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!loading && !analysis && !error && (
        <EmptyUnavailableState
          title="No Credit Facilities Loaded"
          description="Load the explicitly labeled illustrative institutional credit book or add custom facilities to compute PD, LGD, EAD, ECL, Unexpected Loss, and migration matrices."
          actionLabel="Load Illustrative Credit Book"
          onAction={() => void loadSampleBook()}
        />
      )}

      {analysis && (
        <>
          {/* KPI Strip (4 focused cards) */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <RiskKpiCard
              label="Total Exposure at Default (EAD)"
              value={fmtUsd(analysis.summary.total_ead, true)}
              subtext={`${analysis.summary.facility_count} facilities · Avg PD ${fmtPct(analysis.summary.weighted_avg_pd_12m, 2)} / LGD ${fmtPct(analysis.summary.weighted_avg_lgd, 1)}`}
              badge={dataOrigin === 'illustrative_sample' ? 'sample' : 'user'}
            />
            <RiskKpiCard
              label="12-Month ECL"
              value={fmtUsd(analysis.summary.total_ecl_12m, true)}
              subtext={`Loss rate: ${fmtPct(analysis.summary.expected_loss_rate, 3)} · Lifetime: ${fmtUsd(analysis.summary.total_ecl_lifetime, true)}`}
              badge="model"
            />
            <RiskKpiCard
              label={`Unexpected Loss (${(analysis.summary.confidence * 100).toFixed(2)}% IRB)`}
              value={fmtUsd(analysis.summary.total_ul_vasicek, true)}
              subtext={`Credit VaR: ${fmtUsd(analysis.summary.total_credit_var, true)}`}
              badge="model"
            />
            <RiskKpiCard
              label="Borrower HHI"
              value={analysis.concentration.borrower_hhi.toFixed(3)}
              subtext={`${hhiLabel(analysis.concentration.borrower_hhi)} · Top 1: ${fmtPct(analysis.concentration.top_1_borrower_share, 1)}`}
              badge="observed"
            />
          </div>

          {/* Plain-English Risk Summary & Breach Flags */}
          {(() => {
            const totalEad = analysis.summary.total_ead || 1;
            const igEad = analysis.facilities
              .filter((f) => ['AAA', 'AA', 'A', 'BBB'].includes(f.rating))
              .reduce((acc, f) => acc + f.ead, 0);
            const subIgEad = analysis.facilities
              .filter((f) => ['BB', 'B'].includes(f.rating))
              .reduce((acc, f) => acc + f.ead, 0);
            const igShare = (igEad / totalEad) * 100;
            const subIgShare = subIgEad / totalEad;
            const top1Breach = analysis.concentration.top_1_borrower_share > 0.15;
            const subIgBreach = subIgShare > 0.20;
            return (
              <>
              <QuickTipBanner tip="Pick a preset above, use + Add Facility to test a new loan, or toggle Executive View for a 1-screen summary." />
              <div className="sticky top-2 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/10 border-l-4 border-l-sky-500 bg-sky-500/[0.06] px-4 py-2.5 text-xs text-ink/80 backdrop-blur-md">
                <span>
                  <strong className="font-semibold text-ink">Bottom Line:</strong>{' '}
                  If borrowers default this year, expected loss is{' '}
                  <strong className="font-semibold text-ink">{fmtUsd(analysis.summary.expected_loss_rate * analysis.summary.total_ead, true)}</strong>{' '}
                  ({fmtPct(analysis.summary.expected_loss_rate, 2)} of EAD); {igShare.toFixed(0)}% of exposure is Investment Grade (AAA–BBB).
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {top1Breach && (
                    <span
                      title="Action: Trim top borrower exposure or add collateral/guarantees"
                      className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 font-medium text-amber-900"
                    >
                      <AlertTriangle className="h-3 w-3" />
                      Single-Borrower &gt; 15% ({fmtPct(analysis.concentration.top_1_borrower_share, 1)})
                    </span>
                  )}
                  {subIgBreach && (
                    <span
                      title="Action: Reduce BB/B exposure or increase credit reserves"
                      className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-2.5 py-0.5 font-medium text-rose-900"
                    >
                      <ShieldAlert className="h-3 w-3" />
                      Sub-IG (BB/B) &gt; 20% ({(subIgShare * 100).toFixed(1)}%)
                    </span>
                  )}
                </div>
              </div>
              </>
            );
          })()}

          {/* Consolidated 3-View Sub-module Tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-ink/[0.08] pb-2">
            {(
              [
                { id: 'overview', label: 'Portfolio Overview' },
                { id: 'stress', label: 'Stress & Rating Migration' },
                { id: 'facilities', label: `Facilities & Methodology (${analysis.facilities.length})` },
              ] as { id: CreditSection; label: string }[]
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

          {/* Section 1: Overview & Rating Distribution */}
          {section === 'overview' && (
            <div className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-semibold text-ink">EAD & Vasicek Unexpected Loss by Rating</h3>
                      <MetricTooltip metric="vasicek_unexpected_loss" />
                    </div>
                    <p className="text-[11px] text-ink/55">Units: USD Millions ($M) across credit quality tiers</p>
                  </div>
                  <ObservedVsModelBadge kind="model" />
                </div>
                <div className="mt-4 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={ratingChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="rating" stroke="#94a3b8" fontSize={11} />
                      <YAxis yAxisId="ead" stroke="#94a3b8" fontSize={11} unit="M" />
                      <YAxis yAxisId="ul" orientation="right" stroke="#f59e0b" fontSize={11} unit="M" />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0b0f19', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }}
                        formatter={(value: unknown, name: unknown) => [`$${Number(value).toFixed(2)}M`, String(name)]}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar yAxisId="ead" dataKey="eadM" name="EAD ($M)" radius={[4, 4, 0, 0]}>
                        {ratingChartData.map((entry) => (
                          <Cell key={entry.rating} fill={RATING_COLORS[entry.rating] ?? '#60a5fa'} />
                        ))}
                      </Bar>
                      <Bar yAxisId="ul" dataKey="ulM" name="Unexpected Loss ($M)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-semibold text-ink">12-Month ECL & Weighted PD by Rating</h3>
                      <MetricTooltip metric="ifrs9_ecl_staging" />
                    </div>
                    <p className="text-[11px] text-ink/55">Units: 12M Expected Credit Loss ($K) and PD (%)</p>
                  </div>
                  <ObservedVsModelBadge kind="model" />
                </div>
                <div className="mt-4 h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={ratingChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="rating" stroke="#94a3b8" fontSize={11} />
                      <YAxis yAxisId="left" stroke="#94a3b8" fontSize={11} unit="K" />
                      <YAxis yAxisId="right" orientation="right" stroke="#f43f5e" fontSize={11} unit="%" />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0b0f19', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar yAxisId="left" dataKey="ecl12mK" name="12M ECL ($K)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                      <Bar yAxisId="right" dataKey="pdPct" name="Weighted PD (%)" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* Section 2: Concentration Analysis (inside Portfolio Overview) */}
          {section === 'overview' && (
            <div className="grid gap-5 lg:grid-cols-3">
              {[
                {
                  title: 'Sector Concentration',
                  icon: Building2,
                  hhi: analysis.concentration.sector_hhi,
                  rows: analysis.concentration.by_sector,
                },
                {
                  title: 'Geographic Concentration',
                  icon: Globe2,
                  hhi: analysis.concentration.geography_hhi,
                  rows: analysis.concentration.by_geography,
                },
                {
                  title: 'Top Borrower Concentration',
                  icon: Layers,
                  hhi: analysis.concentration.borrower_hhi,
                  rows: analysis.concentration.by_borrower,
                },
              ].map((panel) => {
                const Icon = panel.icon;
                return (
                  <div key={panel.title} className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Icon className="h-4 w-4 text-accent" />
                        <h3 className="text-sm font-semibold text-ink">{panel.title}</h3>
                      </div>
                      <span className="rounded bg-ink/[0.06] px-2 py-0.5 font-mono text-[10px] text-ink/75">
                        HHI {panel.hhi.toFixed(3)} · {hhiLabel(panel.hhi)}
                      </span>
                    </div>
                    <div className="mt-4 space-y-2.5">
                      {panel.rows.map((row) => (
                        <div key={row.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="truncate font-medium text-ink">{row.key}</span>
                            <span className="font-mono text-ink/70">
                              {fmtUsd(row.ead, true)} ({fmtPct(row.ead_share, 1)})
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.08]">
                            <div
                              className="h-full rounded-full bg-sky-600/75"
                              style={{ width: `${Math.min(100, row.ead_share * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Section 3: Rating Migration & Transition Matrix (inside Stress & Migration) */}
          {section === 'stress' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-4">
                <RiskKpiCard
                  label={`Expected Upgrades (${analysis.migration.horizon_years}Y)`}
                  value={fmtPct(analysis.migration.expected_upgrade_share, 2)}
                  tone="profit"
                  badge="model"
                />
                <RiskKpiCard
                  label={`Expected Stable (${analysis.migration.horizon_years}Y)`}
                  value={fmtPct(analysis.migration.expected_stable_share, 2)}
                  badge="model"
                />
                <RiskKpiCard
                  label={`Expected Downgrades (${analysis.migration.horizon_years}Y)`}
                  value={fmtPct(analysis.migration.expected_downgrade_share, 2)}
                  tone="warning"
                  badge="model"
                />
                <RiskKpiCard
                  label={`Projected Migration Default (${analysis.migration.horizon_years}Y)`}
                  value={fmtPct(analysis.migration.expected_default_share, 3)}
                  tone="danger"
                  badge="model"
                />
              </div>

              <div className="grid gap-5 lg:grid-cols-2">
                <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                  <h3 className="text-sm font-semibold text-ink">
                    Current vs {analysis.migration.horizon_years}-Year Projected Rated EAD ($M)
                  </h3>
                  <p className="text-[11px] text-ink/55">Markov chain projection T^{analysis.migration.horizon_years}</p>
                  <div className="mt-4 h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={migrationChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                        <XAxis dataKey="rating" stroke="#94a3b8" fontSize={11} />
                        <YAxis stroke="#94a3b8" fontSize={11} unit="M" />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#0b0f19', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }}
                        />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="currentM" name="Current EAD ($M)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="projectedM" name={`${analysis.migration.horizon_years}Y Projected EAD ($M)`} fill="#a855f7" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-ink">
                      <div className="flex items-center gap-1.5">
                        <span>{analysis.migration.horizon_years}-Year Rating Transition Matrix (%)</span>
                        <MetricTooltip metric="markov_rating_migration" />
                      </div>
                      <p className="mt-0.5 text-[11px] font-normal text-ink/55">
                        Probability (%) a borrower in each row rating moves to each column rating. Diagonal = unchanged; right = downgrade/default.
                      </p>
                    </h3>
                    <span className="font-mono text-[10px] text-ink/50">{analysis.migration.matrix_source}</span>
                  </div>
                  <table className="mt-3 w-full border-collapse text-right font-mono text-[11px]">
                    <thead>
                      <tr className="border-b border-ink/10 text-ink/55">
                        <th className="py-1.5 text-left">From \ To</th>
                        {analysis.migration.ratings.map((r) => (
                          <th key={r} className="px-1.5 py-1.5">{r}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.migration.transition_matrix.map((row, i) => (
                        <tr key={analysis.migration.ratings[i]} className="border-b border-ink/[0.05]">
                          <td className="py-1.5 text-left font-semibold text-ink">
                            {analysis.migration.ratings[i]}
                          </td>
                          {row.map((prob, j) => {
                            const pct = prob * 100;
                            const isDiag = i === j;
                            const isDefault = j === 7 && prob > 0.01;
                            return (
                              <td
                                key={j}
                                className={cn(
                                  'px-1.5 py-1.5',
                                  isDiag && 'bg-accent/15 font-semibold text-ink',
                                  isDefault && !isDiag && 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
                                  !isDiag && !isDefault && 'text-ink/65',
                                )}
                              >
                                {pct.toFixed(2)}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Section 4: Stress Testing */}
          {section === 'stress' && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-ink/[0.08] bg-ink/[0.02] p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Custom Credit Stress Scenario</h3>
                    <p className="text-[11px] text-ink/55">
                      Apply multiplicative PD scaling, additive PD bps floor shift, and LGD collateral compression.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRunCustomStress}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-onaccent shadow-glow"
                  >
                    <Flame className="h-3.5 w-3.5" />
                    Run Custom Shock
                  </button>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-4">
                  <label className="text-xs text-ink/70">
                    PD Multiplier (x)
                    <input
                      type="number"
                      min="0.5"
                      max="10"
                      step="0.1"
                      value={customPdMult}
                      onChange={(e) => setCustomPdMult(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
                    />
                  </label>
                  <label className="text-xs text-ink/70">
                    PD Add-On (bps)
                    <input
                      type="number"
                      min="0"
                      max="2000"
                      step="25"
                      value={customPdAddonBps}
                      onChange={(e) => setCustomPdAddonBps(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
                    />
                  </label>
                  <label className="text-xs text-ink/70">
                    LGD Add-On (pct pts)
                    <input
                      type="number"
                      min="0"
                      max="60"
                      step="1"
                      value={customLgdAddonPct}
                      onChange={(e) => setCustomLgdAddonPct(Number(e.target.value))}
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink"
                    />
                  </label>
                  <label className="text-xs text-ink/70">
                    Target Sector
                    <select
                      value={customStressSector}
                      onChange={(e) => setCustomStressSector(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink"
                    >
                      <option value="ALL">Entire Portfolio</option>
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
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h3 className="text-sm font-semibold text-ink">Baseline vs Stressed 12-Month ECL ($M)</h3>
                        <MetricTooltip metric="credit_stress_testing" />
                      </div>
                      <p className="text-[11px] text-ink/55">
                        Simulates recessions (PD shocks + recovery haircuts) to show how expected losses jump under stress.
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-3 rounded-xl border border-ink/10 bg-surface/60 p-3 sm:grid-cols-2">
                    <label className="block text-[11px] text-ink/75">
                      <span className="flex justify-between font-medium">
                        <span>What-If PD Shock</span>
                        <span className="font-mono text-ink">+{whatIfPdBps} bps</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={500}
                        step={25}
                        value={whatIfPdBps}
                        onChange={(e) => setWhatIfPdBps(Number(e.target.value))}
                        className="mt-1 w-full accent-sky-600"
                      />
                    </label>
                    <label className="block text-[11px] text-ink/75">
                      <span className="flex justify-between font-medium">
                        <span>What-If LGD Haircut</span>
                        <span className="font-mono text-ink">+{whatIfLgdPct}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={30}
                        step={5}
                        value={whatIfLgdPct}
                        onChange={(e) => setWhatIfLgdPct(Number(e.target.value))}
                        className="mt-1 w-full accent-sky-600"
                      />
                    </label>
                    {(whatIfPdBps > 0 || whatIfLgdPct > 0) && (() => {
                      const whatIfEcl = analysis.facilities.reduce((acc, f) => {
                        const pd = Math.min(1, f.pd_12m + whatIfPdBps / 10_000);
                        const lgd = Math.min(1, f.lgd + whatIfLgdPct / 100);
                        return acc + f.ead * pd * lgd;
                      }, 0);
                      const scale = analysis.summary.total_ecl_12m > 0 ? whatIfEcl / analysis.summary.total_ecl_12m : 1;
                      const estUl = analysis.summary.total_ul_vasicek * scale;
                      return (
                        <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-2 text-xs">
                          <span className="text-ink/70">Live What-If Impact:</span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-amber-800 dark:text-amber-300">
                              12M ECL: {fmtUsd(whatIfEcl, true)} · Est. UL: {fmtUsd(estUl, true)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setWhatIfPdBps(0);
                                setWhatIfLgdPct(0);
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
                  <div className="mt-4 h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={stressChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                        <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} />
                        <YAxis stroke="#94a3b8" fontSize={11} unit="M" />
                        <Tooltip
                          contentStyle={{ backgroundColor: '#0b0f19', borderColor: 'rgba(255,255,255,0.12)', fontSize: 12 }}
                        />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="baselineM" name="Baseline 12M ECL ($M)" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="stressedM" name="Stressed 12M ECL ($M)" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {analysis.stress_scenarios.map((s) => (
                    <div
                      key={s.scenario.id}
                      className="rounded-xl border border-ink/[0.08] bg-ink/[0.02] p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-semibold text-ink">{s.scenario.name}</h4>
                          <p className="mt-0.5 text-[11px] text-ink/55">{s.scenario.description}</p>
                        </div>
                        <span className="rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-700 dark:text-rose-300">
                          +{fmtPct(s.ecl_12m_pct_change, 1)} ECL
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[11px]">
                        <div>
                          <span className="block text-[10px] text-ink/45">Stressed 12M ECL</span>
                          <span className="font-semibold text-ink">{fmtUsd(s.stressed_ecl_12m, true)}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-ink/45">Stressed Lifetime ECL</span>
                          <span className="font-semibold text-ink">{fmtUsd(s.stressed_ecl_lifetime, true)}</span>
                        </div>
                        <div>
                          <span className="block text-[10px] text-ink/45">Stressed Credit VaR</span>
                          <span className="font-semibold text-amber-700 dark:text-amber-300">{fmtUsd(s.stressed_credit_var, true)}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Section 5: Facility & Borrower Drill-Down Table */}
          {section === 'facilities' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter borrower, facility ID, or sector..."
                  className="min-w-[220px] flex-1 rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 text-xs text-ink focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setFacilities((prev) => [
                      ...prev,
                      {
                        ...(prev[0] ?? {}),
                        facility_id: `FAC-${prev.length + 1}`,
                        borrower: `New Borrower ${prev.length + 1}`,
                      },
                    ])
                  }
                  className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-700 transition hover:bg-sky-500/20 dark:text-sky-300"
                >
                  + Add Facility
                </button>
                <select
                  value={sectorFilter}
                  onChange={(e) => setSectorFilter(e.target.value)}
                  className="rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="ALL">All Sectors</option>
                  {sectors.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select
                  value={ratingFilter}
                  onChange={(e) => setRatingFilter(e.target.value)}
                  className="rounded-lg border border-ink/15 bg-canvas px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="ALL">All Ratings</option>
                  {RATINGS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-ink/[0.08] bg-ink/[0.02]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-ink/10 text-[11px] uppercase tracking-wider text-ink/50">
                      <th className="px-4 py-3">Borrower / Facility</th>
                      <th className="px-3 py-3">Rating / Stage</th>
                      <th className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSortBy('ead');
                            setSortDesc((d) => (sortBy === 'ead' ? !d : true));
                          }}
                          className="inline-flex items-center gap-1 hover:text-ink"
                        >
                          EAD <ArrowDownUp className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-3 py-3 text-right">PD (12M)</th>
                      <th className="px-3 py-3 text-right">LGD</th>
                      <th className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSortBy('ecl_12m');
                            setSortDesc((d) => (sortBy === 'ecl_12m' ? !d : true));
                          }}
                          className="inline-flex items-center gap-1 hover:text-ink"
                        >
                          12M ECL <ArrowDownUp className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="px-3 py-3 text-right">Lifetime ECL</th>
                      <th className="px-4 py-3 text-right">Vasicek UL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredFacilities.map((f) => {
                      const isExpanded = expandedFacilityId === f.facility_id;
                      return (
                        <Fragment key={f.facility_id}>
                          <tr
                            onClick={() => setExpandedFacilityId(isExpanded ? null : f.facility_id)}
                            className="cursor-pointer border-b border-ink/[0.05] transition even:bg-ink/[0.015] hover:bg-ink/[0.03]"
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                {isExpanded ? (
                                  <ChevronDown className="h-3.5 w-3.5 text-ink/50" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5 text-ink/50" />
                                )}
                                <div>
                                  <div className="font-medium text-ink">{f.borrower_name}</div>
                                  <div className="text-[10px] text-ink/50">
                                    {f.facility_id} · {f.sector} · {f.geography}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <span className="rounded bg-ink/[0.07] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink">
                                <span
                                  className={cn(
                                    'inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold',
                                    ratingPillClass(f.rating),
                                  )}
                                >
                                  {f.rating}
                                </span>
                              </span>
                              <span className="ml-1.5 text-[10px] uppercase text-ink/50">{f.stage}</span>
                            </td>
                            <td className="px-3 py-3 text-right font-mono">{fmtUsd(f.ead, true)}</td>
                            <td className="px-3 py-3 text-right font-mono">{fmtPct(f.pd_12m, 2)}</td>
                            <td className="px-3 py-3 text-right font-mono">{fmtPct(f.lgd, 1)}</td>
                            <td className="px-3 py-3 text-right font-mono text-sky-700 dark:text-sky-300">{fmtUsd(f.ecl_12m)}</td>
                            <td className="px-3 py-3 text-right font-mono">{fmtUsd(f.ecl_lifetime)}</td>
                            <td className="px-4 py-3 text-right font-mono text-amber-700 dark:text-amber-300">{fmtUsd(f.ul_vasicek, true)}</td>
                          </tr>
                          {isExpanded && (
                            <tr className="border-b border-ink/[0.06] bg-ink/[0.025]">
                              <td colSpan={8} className="px-6 py-3">
                                <div className="grid gap-3 text-[11px] sm:grid-cols-4">
                                  <div>
                                    <span className="text-ink/50">EAD Source:</span>{' '}
                                    <span className="font-mono text-ink">{f.ead_source}</span>
                                  </div>
                                  <div>
                                    <span className="text-ink/50">Lifetime PD ({f.pd_lifetime_source}):</span>{' '}
                                    <span className="font-mono text-ink">{fmtPct(f.pd_lifetime, 2)}</span>
                                  </div>
                                  <div>
                                    <span className="text-ink/50">Asset Correlation R(PD):</span>{' '}
                                    <span className="font-mono text-ink">{f.asset_correlation.toFixed(4)}</span>
                                  </div>
                                  <div>
                                    <span className="text-ink/50">Credit VaR ({(analysis.summary.confidence * 100).toFixed(2)}%):</span>{' '}
                                    <span className="font-mono text-ink">{fmtUsd(f.credit_var, true)}</span>
                                  </div>
                                  <div className="flex flex-wrap items-center justify-end gap-2">
                                    <label className="inline-flex items-center gap-1 text-[11px] text-ink/60">
                                      EAD($M)
                                      <input
                                        type="number"
                                        step="0.5"
                                        min="0.1"
                                        defaultValue={((f.ead ?? 0) / 1_000_000).toFixed(2)}
                                        onBlur={(e) => {
                                          const val = Number(e.target.value) * 1_000_000;
                                          if (!Number.isFinite(val) || val <= 0) return;
                                          const next = facilities.map((item) =>
                                            item.facility_id === f.facility_id ? { ...item, ead: val, drawn_amount: val } : item,
                                          );
                                          setDataOrigin('user_input');
                                          void runAnalysis(next, confidence, horizonYears);
                                        }}
                                        className="w-16 rounded-md border border-ink/15 bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink"
                                      />
                                    </label>
                                    <label className="inline-flex items-center gap-1 text-[11px] text-ink/60">
                                      PD(%)
                                      <input
                                        type="number"
                                        step="0.1"
                                        min="0.01"
                                        max="100"
                                        defaultValue={(f.pd_12m * 100).toFixed(2)}
                                        onBlur={(e) => {
                                          const val = Number(e.target.value) / 100;
                                          if (!Number.isFinite(val) || val <= 0 || val > 1) return;
                                          const next = facilities.map((item) =>
                                            item.facility_id === f.facility_id ? { ...item, pd_12m: val } : item,
                                          );
                                          setDataOrigin('user_input');
                                          void runAnalysis(next, confidence, horizonYears);
                                        }}
                                        className="w-14 rounded-md border border-ink/15 bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink"
                                      />
                                    </label>
                                    <label className="inline-flex items-center gap-1 text-[11px] text-ink/60">
                                      LGD(%)
                                      <input
                                        type="number"
                                        step="5"
                                        min="1"
                                        max="100"
                                        defaultValue={(f.lgd * 100).toFixed(0)}
                                        onBlur={(e) => {
                                          const val = Number(e.target.value) / 100;
                                          if (!Number.isFinite(val) || val <= 0 || val > 1) return;
                                          const next = facilities.map((item) =>
                                            item.facility_id === f.facility_id ? { ...item, lgd: val } : item,
                                          );
                                          setDataOrigin('user_input');
                                          void runAnalysis(next, confidence, horizonYears);
                                        }}
                                        className="w-12 rounded-md border border-ink/15 bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink"
                                      />
                                    </label>
                                    <select
                                      aria-label={`Edit rating for ${f.borrower_name}`}
                                      value={f.rating}
                                      onChange={(e) => {
                                        const nextRating = e.target.value as CreditRating;
                                        const next = facilities.map((item) =>
                                          item.facility_id === f.facility_id ? { ...item, rating: nextRating } : item,
                                        );
                                        setDataOrigin('user_input');
                                        void runAnalysis(next, confidence, horizonYears);
                                      }}
                                      className="rounded-md border border-ink/15 bg-surface px-2 py-1 text-[11px] text-ink"
                                    >
                                      {RATINGS.map((r) => (
                                        <option key={r} value={r}>
                                          {r}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const next = facilities.filter((item) => item.facility_id !== f.facility_id);
                                        if (next.length > 0) {
                                          setDataOrigin('user_input');
                                          void runAnalysis(next, confidence, horizonYears);
                                        }
                                      }}
                                      disabled={facilities.length <= 1}
                                      className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-800 transition hover:bg-rose-100 disabled:opacity-40"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      Remove
                                    </button>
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

          {/* Section 6: Methodology & Assumptions (inside Facilities & Methodology) */}
          {section === 'facilities' && (
            <MethodologyPanel
              title="Credit Risk Quantitative Methodology & Assumptions"
              assumptions={analysis.model_assumptions.map((a) =>
                a.replace(/Ã—/g, '×').replace(/âˆˆ/g, '∈'),
              )}
              glossary={CREDIT_GLOSSARY}
            />
          )}
        </>
      )}
    </div>
  );
}
