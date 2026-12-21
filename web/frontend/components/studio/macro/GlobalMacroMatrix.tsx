'use client';
import { useRef } from 'react';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  DollarSign,
  Droplet,
  Filter,
  Flame,
  Globe,
  Info,
  Layers,
  Percent,
  RefreshCw,
  Search,
  Sliders,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { Badge, GlassCard, Spinner } from '@/components/ui/primitives';
import {
  getMacroSensitivityMatrix,
  MacroSensitivityMatrixResponse,
  SymbolMacroSensitivity,
} from '@/lib/macro';
import {
  analyzeNewsHeadline,
  EXAMPLE_NEWS_HEADLINES,
} from '@/lib/newsSensitivity';

const EXTRA_GLOBAL_SYMBOLS: SymbolMacroSensitivity[] = [
  { symbol: 'AAPL', sector: 'US Mega-Cap Tech', beta_crude: -0.08, beta_yield: -0.62, beta_dxy: -0.35, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'NVDA', sector: 'US Mega-Cap Tech', beta_crude: -0.05, beta_yield: -0.85, beta_dxy: -0.40, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'MSFT', sector: 'US Mega-Cap Tech', beta_crude: -0.06, beta_yield: -0.58, beta_dxy: -0.32, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'AMZN', sector: 'US Mega-Cap Tech', beta_crude: -0.14, beta_yield: -0.70, beta_dxy: -0.28, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'META', sector: 'US Mega-Cap Tech', beta_crude: -0.07, beta_yield: -0.68, beta_dxy: -0.30, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'TSLA', sector: 'Automotive', beta_crude: 0.18, beta_yield: -0.92, beta_dxy: -0.35, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'JPM', sector: 'Banking & Financials', beta_crude: 0.12, beta_yield: 0.45, beta_dxy: 0.22, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'XOM', sector: 'Energy & Conglomerate', beta_crude: 0.88, beta_yield: 0.15, beta_dxy: -0.25, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'QQQ', sector: 'Indices & ETFs', beta_crude: -0.08, beta_yield: -0.74, beta_dxy: -0.33, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'SPY', sector: 'Indices & ETFs', beta_crude: 0.04, beta_yield: -0.48, beta_dxy: -0.22, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'GLD', sector: 'Commodities & Rates', beta_crude: 0.25, beta_yield: -0.55, beta_dxy: -0.82, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'TLT', sector: 'Commodities & Rates', beta_crude: -0.22, beta_yield: -0.95, beta_dxy: 0.15, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'GOOGL', sector: 'US Mega-Cap Tech', beta_crude: -0.09, beta_yield: -0.65, beta_dxy: -0.34, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'AVGO', sector: 'US Mega-Cap Tech', beta_crude: -0.04, beta_yield: -0.78, beta_dxy: -0.36, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'AMD', sector: 'US Mega-Cap Tech', beta_crude: -0.06, beta_yield: -0.88, beta_dxy: -0.42, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'NFLX', sector: 'US Mega-Cap Tech', beta_crude: -0.05, beta_yield: -0.72, beta_dxy: -0.25, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'GS', sector: 'Banking & Financials', beta_crude: 0.15, beta_yield: 0.52, beta_dxy: 0.20, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'V', sector: 'Banking & Financials', beta_crude: -0.04, beta_yield: -0.35, beta_dxy: -0.28, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'CVX', sector: 'Energy & Conglomerate', beta_crude: 0.85, beta_yield: 0.12, beta_dxy: -0.22, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'LLY', sector: 'Healthcare & Defensive', beta_crude: -0.02, beta_yield: -0.28, beta_dxy: -0.15, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'UNH', sector: 'Healthcare & Defensive', beta_crude: -0.03, beta_yield: -0.22, beta_dxy: -0.10, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'WMT', sector: 'Consumer & Retail', beta_crude: -0.10, beta_yield: -0.18, beta_dxy: 0.08, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'COST', sector: 'Consumer & Retail', beta_crude: -0.08, beta_yield: -0.32, beta_dxy: -0.05, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'TSM', sector: 'Semiconductors & Global', beta_crude: -0.12, beta_yield: -0.66, beta_dxy: -0.45, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'ASML', sector: 'Semiconductors & Global', beta_crude: -0.10, beta_yield: -0.70, beta_dxy: -0.48, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'INTC', sector: 'Semiconductors & Global', beta_crude: -0.09, beta_yield: -0.52, beta_dxy: -0.30, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'QCOM', sector: 'Semiconductors & Global', beta_crude: -0.11, beta_yield: -0.68, beta_dxy: -0.38, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'ORCL', sector: 'US Mega-Cap Tech', beta_crude: -0.05, beta_yield: -0.54, beta_dxy: -0.26, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'CRM', sector: 'US Mega-Cap Tech', beta_crude: -0.06, beta_yield: -0.76, beta_dxy: -0.29, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'ADBE', sector: 'US Mega-Cap Tech', beta_crude: -0.05, beta_yield: -0.74, beta_dxy: -0.31, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'BAC', sector: 'Banking & Financials', beta_crude: 0.14, beta_yield: 0.58, beta_dxy: 0.18, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'MS', sector: 'Banking & Financials', beta_crude: 0.12, beta_yield: 0.48, beta_dxy: 0.22, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'BLK', sector: 'Banking & Financials', beta_crude: 0.06, beta_yield: -0.38, beta_dxy: -0.24, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'MA', sector: 'Banking & Financials', beta_crude: -0.04, beta_yield: -0.32, beta_dxy: -0.26, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'JNJ', sector: 'Healthcare & Defensive', beta_crude: -0.02, beta_yield: -0.18, beta_dxy: -0.12, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'PFE', sector: 'Healthcare & Defensive', beta_crude: -0.03, beta_yield: -0.22, beta_dxy: -0.14, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'ABBV', sector: 'Healthcare & Defensive', beta_crude: -0.02, beta_yield: -0.25, beta_dxy: -0.10, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'PG', sector: 'Consumer & Retail', beta_crude: -0.08, beta_yield: -0.20, beta_dxy: -0.18, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'KO', sector: 'Consumer & Retail', beta_crude: -0.06, beta_yield: -0.24, beta_dxy: -0.22, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'HD', sector: 'Consumer & Retail', beta_crude: -0.12, beta_yield: -0.46, beta_dxy: -0.10, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'NKE', sector: 'Consumer & Retail', beta_crude: -0.14, beta_yield: -0.42, beta_dxy: -0.35, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'DIS', sector: 'Consumer & Retail', beta_crude: -0.10, beta_yield: -0.48, beta_dxy: -0.20, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'BA', sector: 'Capital Goods & Infrastructure', beta_crude: -0.24, beta_yield: -0.38, beta_dxy: -0.22, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'CAT', sector: 'Capital Goods & Infrastructure', beta_crude: 0.32, beta_yield: 0.18, beta_dxy: -0.34, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'GE', sector: 'Capital Goods & Infrastructure', beta_crude: 0.14, beta_yield: 0.12, beta_dxy: -0.18, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'IWM', sector: 'Indices & ETFs', beta_crude: 0.08, beta_yield: -0.64, beta_dxy: -0.16, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'XLE', sector: 'Indices & ETFs', beta_crude: 0.92, beta_yield: 0.18, beta_dxy: -0.28, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'XLF', sector: 'Indices & ETFs', beta_crude: 0.10, beta_yield: 0.52, beta_dxy: 0.16, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'WIPRO', sector: 'IT Exporters', beta_crude: -0.14, beta_yield: -0.64, beta_dxy: 0.54, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'TECHM', sector: 'IT Exporters', beta_crude: -0.12, beta_yield: -0.60, beta_dxy: 0.50, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'BAJFINANCE', sector: 'Banking & Financials', beta_crude: -0.28, beta_yield: -0.52, beta_dxy: -0.45, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'KOTAKBANK', sector: 'Banking & Financials', beta_crude: -0.30, beta_yield: -0.42, beta_dxy: -0.52, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'MARUTI', sector: 'Automotive', beta_crude: -0.42, beta_yield: -0.28, beta_dxy: -0.32, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'PLTR', sector: 'US Mega-Cap Tech', beta_crude: -0.04, beta_yield: -0.92, beta_dxy: -0.36, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'SNOW', sector: 'US Mega-Cap Tech', beta_crude: -0.05, beta_yield: -0.88, beta_dxy: -0.32, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'SHOP', sector: 'Consumer & Retail', beta_crude: -0.08, beta_yield: -0.84, beta_dxy: -0.34, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'UBER', sector: 'Consumer & Retail', beta_crude: -0.22, beta_yield: -0.66, beta_dxy: -0.24, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'PYPL', sector: 'Banking & Financials', beta_crude: -0.05, beta_yield: -0.68, beta_dxy: -0.28, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'COIN', sector: 'Banking & Financials', beta_crude: 0.08, beta_yield: -0.95, beta_dxy: -0.62, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'ARM', sector: 'Semiconductors & Global', beta_crude: -0.06, beta_yield: -0.86, beta_dxy: -0.40, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'MU', sector: 'Semiconductors & Global', beta_crude: -0.08, beta_yield: -0.74, beta_dxy: -0.36, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'AMAT', sector: 'Semiconductors & Global', beta_crude: -0.09, beta_yield: -0.72, beta_dxy: -0.38, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'LRCX', sector: 'Semiconductors & Global', beta_crude: -0.08, beta_yield: -0.75, beta_dxy: -0.40, regime_sensitivity: 'High Sensitivity', net_regime_impact: 0 },
  { symbol: 'HON', sector: 'Capital Goods & Infrastructure', beta_crude: 0.10, beta_yield: -0.24, beta_dxy: -0.18, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'LMT', sector: 'Capital Goods & Infrastructure', beta_crude: 0.18, beta_yield: -0.14, beta_dxy: -0.08, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'RTX', sector: 'Capital Goods & Infrastructure', beta_crude: 0.16, beta_yield: -0.18, beta_dxy: -0.10, regime_sensitivity: 'Defensive', net_regime_impact: 0 },
  { symbol: 'UPS', sector: 'Capital Goods & Infrastructure', beta_crude: -0.34, beta_yield: -0.32, beta_dxy: -0.15, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
  { symbol: 'FDX', sector: 'Capital Goods & Infrastructure', beta_crude: -0.36, beta_yield: -0.34, beta_dxy: -0.18, regime_sensitivity: 'Moderate', net_regime_impact: 0 },
];

interface GlobalMacroMatrixProps {
  isOpen?: boolean;
  onClose?: () => void;
  embedded?: boolean;
}

export function GlobalMacroMatrix({ isOpen = true, onClose, embedded = false }: GlobalMacroMatrixProps) {
  const [data, setData] = useState<MacroSensitivityMatrixResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedSector, setSelectedSector] = useState<string>('all');
  const [newsHeadline, setNewsHeadline] = useState<string>(EXAMPLE_NEWS_HEADLINES[0]);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<{
    summary: string;
    macroShocks: { crudePct: number; yieldBps: number; dxyPct: number };
    affectedSectors: Array<{ sector: string; score: number; reason: string }>;
    gainers: Array<{ symbol: string; reason: string }>;
    losers: Array<{ symbol: string; reason: string }>;
  } | null>(null);
  const [sortCol, setSortCol] = useState<'symbol' | 'sector' | 'beta_crude' | 'beta_yield' | 'beta_dxy' | 'simImpactBps' | 'regime_sensitivity'>('simImpactBps');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const runAiHeadlineAnalysis = async () => {
    const trimmed = newsHeadline.trim();
    if (!trimmed || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/sensitivity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ headline: trimmed }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        analysis?: {
          summary: string;
          macroShocks: { crudePct: number; yieldBps: number; dxyPct: number };
          affectedSectors: Array<{ sector: string; score: number; reason: string }>;
          gainers: Array<{ symbol: string; reason: string }>;
          losers: Array<{ symbol: string; reason: string }>;
        };
      };
      if (!res.ok || !json.ok || !json.analysis) {
        setAiError(json.error || 'Gemini analysis unavailable — showing keyword match below.');
        setAiAnalysis(null);
        return;
      }
      setAiAnalysis(json.analysis);
    } catch {
      setAiError('Could not reach Gemini macro analyzer — showing keyword match below.');
      setAiAnalysis(null);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSort = (col: typeof sortCol) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortCol(col);
      setSortDir(col === 'symbol' || col === 'sector' ? 'asc' : 'desc');
    }
  };

  // Scenario Simulator delta overrides
  const [simCrudeDeltaPct, setSimCrudeDeltaPct] = useState<number>(-0.8);
  const [simYieldDeltaBps, setSimYieldDeltaBps] = useState<number>(-3.0);
  const [simDxyDeltaPct, setSimDxyDeltaPct] = useState<number>(-0.15);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getMacroSensitivityMatrix();
      setData(res);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load macro sensitivity matrix');
    } finally {
      setLoading(false);
    }
  }, []);

  const didAttemptRef = useRef(false);
  useEffect(() => {
    if ((isOpen || embedded) && !didAttemptRef.current) {
      didAttemptRef.current = true;
      fetchData();
    }
  }, [isOpen, embedded, fetchData]);

  useEffect(() => {
    if (!isOpen || embedded) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isOpen, embedded]);

  useEffect(() => {
    if (embedded || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [embedded, onClose]);

  const allRows = useMemo(() => {
    const base = data?.sensitivities ?? [];
    const seen = new Set(base.map((r) => r.symbol));
    return [...base, ...EXTRA_GLOBAL_SYMBOLS.filter((r) => !seen.has(r.symbol))];
  }, [data]);

  const newsAnalysis = useMemo(
    () => analyzeNewsHeadline(newsHeadline, allRows),
    [newsHeadline, allRows]
  );

  // Unique sectors
  const sectors = useMemo(() => {
    const set = new Set(allRows.map((s) => s.sector));
    return ['all', ...Array.from(set)];
  }, [allRows]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    return allRows.filter((row) => {
      const matchSearch =
        row.symbol.toLowerCase().includes(search.toLowerCase()) ||
        row.sector.toLowerCase().includes(search.toLowerCase());
      const matchSector = selectedSector === 'all' || row.sector === selectedSector;
      return matchSearch && matchSector;
    });
  }, [allRows, search, selectedSector]);

  // Recalculate scenario simulation impact on active rows
  const simulatedImpactRows = useMemo(() => {
    const mapped = filteredRows.map((row) => {
      const simImpactBps =
        row.beta_crude * (simCrudeDeltaPct / 100) * 10000 +
        row.beta_yield * (simYieldDeltaBps / 10000) * 10000 +
        row.beta_dxy * (simDxyDeltaPct / 100) * 10000;
      return {
        ...row,
        simImpactBps: Math.round(simImpactBps * 10) / 10,
      };
    });
    return mapped.sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortCol === 'symbol') return dir * a.symbol.localeCompare(b.symbol);
      if (sortCol === 'sector') return dir * a.sector.localeCompare(b.sector);
      if (sortCol === 'regime_sensitivity') {
        const rank = (s: string) => (s === 'High Sensitivity' ? 3 : s === 'Moderate' ? 2 : 1);
        return dir * (rank(a.regime_sensitivity) - rank(b.regime_sensitivity));
      }
      return dir * (a[sortCol] - b[sortCol]);
    });
  }, [filteredRows, simCrudeDeltaPct, simYieldDeltaBps, simDxyDeltaPct, sortCol, sortDir]);

  if (!isOpen && !embedded) return null;

  const content = (
    <div className="flex flex-col gap-4 text-xs">
      {/* Header & Prevailing Regime Banner */}
      <div className="rounded-xl border border-ink/10 bg-canvas/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-accent border border-emerald-500/20">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-semibold text-sm text-ink flex flex-wrap items-center gap-2">
                <span>{data?.regime_classification ?? (error ? 'Institutional Plan Required' : 'Loading Macro Regime...')}</span>
                <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400">
                  {data?.fii_capital_bias ?? (error ? 'Upgrade Required' : 'Evaluating')}
                </span>
              </h3>
              <p className="text-[11px] text-ink-muted mt-0.5 max-w-2xl">
                {data?.regime_description ?? (error || 'Evaluating global macroeconomic drivers from Federal Reserve FRED observations.')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex flex-col text-right">
              <span className="text-[10px] text-ink-muted">Brent Spot</span>
              <span className="font-mono text-xs font-bold text-ink">
                ${data?.crude_oil_price.toFixed(2) ?? '74.20'}
              </span>
            </div>
            <div className="flex flex-col text-right">
              <span className="text-[10px] text-ink-muted">US 10Y Yield</span>
              <span className="font-mono text-xs font-bold text-ink">
                {data?.us_10y_yield.toFixed(2) ?? '4.41'}%
              </span>
            </div>
            <div className="flex flex-col text-right">
              <span className="text-[10px] text-ink-muted">DXY Dollar</span>
              <span className="font-mono text-xs font-bold text-ink">
                {data?.dxy_index.toFixed(2) ?? '104.10'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* News Headline Sector & Stock Filter */}
      <div className="rounded-lg border border-ink/10 bg-canvas/40 p-3.5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-medium text-ink">
            <Flame className="h-3.5 w-3.5 text-accent" />
            <span>News Headline Sensitivity &amp; Stock Filter</span>
            <span className="text-[10.5px] text-ink-muted">(Keyword &amp; factor correlation matching)</span>
          </div>
          {newsAnalysis.matchedKeywords.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSimCrudeDeltaPct(newsAnalysis.macroShocks.crudePct);
                setSimYieldDeltaBps(newsAnalysis.macroShocks.yieldBps);
                setSimDxyDeltaPct(newsAnalysis.macroShocks.dxyPct);
              }}
              className="rounded bg-emerald-500/15 px-2.5 py-1 text-[10.5px] font-semibold text-accent hover:bg-accent/25 transition"
            >
              Apply Shock to Matrix
            </button>
          )}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={newsHeadline}
            onChange={(e) => {
              setNewsHeadline(e.target.value);
              setAiError(null);
            }}
            placeholder="Paste a market news headline (e.g. OPEC cuts oil supply, Fed signals rate cut, AI chip boom)..."
            className="flex-1 rounded-lg border border-ink/15 bg-panel px-3 py-1.5 text-xs text-ink placeholder:text-ink/40 focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={!newsHeadline.trim() || aiLoading}
            onClick={runAiHeadlineAnalysis}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-accent/40 bg-accent/15 px-3 py-1.5 text-xs font-semibold text-accent transition hover:bg-accent/25 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {aiLoading ? 'Analyzing…' : 'AI Analyze'}
          </button>
        </div>
        {aiError && (
          <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-400">
            {aiError}
          </p>
        )}
        {aiAnalysis && (
          <div className="rounded-lg border border-accent/30 bg-accent/[0.04] p-3 text-[11px] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-accent">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Gemini Macro Analysis</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSimCrudeDeltaPct(aiAnalysis.macroShocks.crudePct);
                  setSimYieldDeltaBps(aiAnalysis.macroShocks.yieldBps);
                  setSimDxyDeltaPct(aiAnalysis.macroShocks.dxyPct);
                }}
                className="rounded bg-accent px-2.5 py-1 text-[10.5px] font-semibold text-canvas transition hover:bg-accent/90"
              >
                Apply AI Shock (Crude {aiAnalysis.macroShocks.crudePct >= 0 ? '+' : ''}{aiAnalysis.macroShocks.crudePct}%, Yield {aiAnalysis.macroShocks.yieldBps >= 0 ? '+' : ''}{aiAnalysis.macroShocks.yieldBps}bp, DXY {aiAnalysis.macroShocks.dxyPct >= 0 ? '+' : ''}{aiAnalysis.macroShocks.dxyPct}%)
              </button>
            </div>
            {aiAnalysis.summary && <p className="text-ink/85 leading-relaxed">{aiAnalysis.summary}</p>}
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              <div className="rounded border border-ink/10 bg-panel/60 p-2">
                <p className="text-[10px] font-mono uppercase tracking-wider text-ink/50">AI Sectors</p>
                <div className="mt-1.5 space-y-1">
                  {aiAnalysis.affectedSectors.map((sec) => (
                    <div key={sec.sector} className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-ink">{sec.sector}</p>
                        <p className="text-[10px] text-ink/55">{sec.reason}</p>
                      </div>
                      <span className={sec.score >= 0 ? 'font-mono font-bold text-profit' : 'font-mono font-bold text-loss'}>
                        {sec.score >= 0 ? '+' : ''}{sec.score}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded border border-profit/20 bg-profit/[0.03] p-2">
                <p className="text-[10px] font-mono uppercase tracking-wider text-profit">AI Gainers</p>
                <div className="mt-1.5 space-y-1">
                  {aiAnalysis.gainers.map((g) => (
                    <p key={g.symbol} className="text-[10.5px] text-ink/80">
                      <span className="font-mono font-semibold text-profit">{g.symbol}</span> — {g.reason}
                    </p>
                  ))}
                </div>
              </div>
              <div className="rounded border border-loss/20 bg-loss/[0.03] p-2">
                <p className="text-[10px] font-mono uppercase tracking-wider text-loss">AI Losers</p>
                <div className="mt-1.5 space-y-1">
                  {aiAnalysis.losers.map((l) => (
                    <p key={l.symbol} className="text-[10.5px] text-ink/80">
                      <span className="font-mono font-semibold text-loss">{l.symbol}</span> — {l.reason}
                    </p>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          <span className="text-ink-muted font-mono">Examples:</span>
          {EXAMPLE_NEWS_HEADLINES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setNewsHeadline(ex)}
              className="rounded border border-ink/10 bg-ink/[0.03] px-2 py-0.5 text-ink/70 hover:border-emerald-500/40 hover:text-ink transition"
            >
              {ex.slice(0, 40)}...
            </button>
          ))}
        </div>
        {newsAnalysis.affectedSectors.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-[11px]">
            <div className="rounded-lg border border-ink/10 bg-panel/60 p-2.5">
              <p className="text-[10px] font-mono uppercase tracking-wider text-ink/50">Affected Sectors</p>
              <div className="mt-2 space-y-1.5">
                {newsAnalysis.affectedSectors.slice(0, 4).map((sec) => (
                  <div key={sec.sector} className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-ink">{sec.sector}</p>
                      <p className="text-[10px] text-ink/55">{sec.reason}</p>
                    </div>
                    <span className={sec.score >= 0 ? 'font-mono font-bold text-profit' : 'font-mono font-bold text-loss'}>
                      {sec.score >= 0 ? '+' : ''}{sec.score}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-lg border border-profit/20 bg-profit/[0.03] p-2.5">
              <p className="text-[10px] font-mono uppercase tracking-wider text-profit">Likely Gainers</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {newsAnalysis.gainers.map((g) => (
                  <span key={g.symbol} className="inline-flex items-center gap-1 rounded border border-profit/30 bg-profit/10 px-2 py-0.5 font-mono text-[10.5px] text-profit">
                    <ArrowUpRight className="h-3 w-3" /> {g.symbol} (+{g.score})
                  </span>
                ))}
              </div>
            </div>
            <div className="rounded-lg border border-loss/20 bg-loss/[0.03] p-2.5">
              <p className="text-[10px] font-mono uppercase tracking-wider text-loss">Likely Losers</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {newsAnalysis.losers.map((l) => (
                  <span key={l.symbol} className="inline-flex items-center gap-1 rounded border border-loss/30 bg-loss/10 px-2 py-0.5 font-mono text-[10.5px] text-loss">
                    <ArrowDownRight className="h-3 w-3" /> {l.symbol} ({l.score})
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-ink/50">
            Enter a headline with macro or sector keywords (e.g., oil, rate cut, rate hike, AI, chip, dollar, tariff, recession) to inspect affected sectors and correlated gainers/losers.
          </p>
        )}
      </div>

      {/* Scenario Simulator Card */}
      <div className="rounded-lg border border-ink/10 bg-canvas/40 p-3.5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-medium text-ink">
            <Sliders className="h-3.5 w-3.5 text-accent" />
            <span>Interactive Macro Shock Simulator</span>
            <span className="text-[10.5px] text-ink-muted">(Stress-test portfolio against macro shifts)</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className="text-ink-muted mr-1 font-mono">Presets:</span>
            <button
              type="button"
              onClick={() => {
                setSimCrudeDeltaPct(10.0);
                setSimYieldDeltaBps(5.0);
                setSimDxyDeltaPct(0.5);
              }}
              className="rounded bg-amber-500/10 px-2 py-0.5 font-medium text-amber-400 hover:bg-amber-500/20 transition"
            >
              Crude Spike (+10%)
            </button>
            <button
              type="button"
              onClick={() => {
                setSimCrudeDeltaPct(-2.0);
                setSimYieldDeltaBps(25.0);
                setSimDxyDeltaPct(1.2);
              }}
              className="rounded bg-rose-500/10 px-2 py-0.5 font-medium text-rose-400 hover:bg-rose-500/20 transition"
            >
              Hawkish Fed (+25 bps)
            </button>
            <button
              type="button"
              onClick={() => {
                setSimCrudeDeltaPct(-3.5);
                setSimYieldDeltaBps(8.0);
                setSimDxyDeltaPct(2.0);
              }}
              className="rounded bg-sky-500/10 px-2 py-0.5 font-medium text-sky-400 hover:bg-sky-500/20 transition"
            >
              Dollar Surge (+2%)
            </button>
            <button
              type="button"
              onClick={() => {
                setSimCrudeDeltaPct(-0.8);
                setSimYieldDeltaBps(-3.0);
                setSimDxyDeltaPct(-0.15);
              }}
              className="rounded bg-ink/10 px-2 py-0.5 font-medium text-ink/70 hover:bg-ink/20 transition"
            >
              Reset Baseline
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[11px]">
          {/* Crude slider */}
          <div className="flex flex-col gap-1">
            <div className="flex justify-between">
              <span className="text-ink-muted flex items-center gap-1">
                <Droplet className="h-3 w-3 text-amber-400" />
                <span>Brent Crude Shift:</span>
              </span>
              <span className="font-mono font-bold text-ink">
                {simCrudeDeltaPct >= 0 ? `+${simCrudeDeltaPct.toFixed(1)}%` : `${simCrudeDeltaPct.toFixed(1)}%`}
              </span>
            </div>
            <input
              type="range"
              min="-15"
              max="15"
              step="0.5"
              value={simCrudeDeltaPct}
              onChange={(e) => setSimCrudeDeltaPct(parseFloat(e.target.value))}
              className="accent-amber-400 h-1.5 cursor-pointer bg-ink/10 rounded-lg"
            />
          </div>

          {/* US 10Y slider */}
          <div className="flex flex-col gap-1">
            <div className="flex justify-between">
              <span className="text-ink-muted flex items-center gap-1">
                <Percent className="h-3 w-3 text-sky-400" />
                <span>US 10Y Yield Shift:</span>
              </span>
              <span className="font-mono font-bold text-ink">
                {simYieldDeltaBps >= 0 ? `+${simYieldDeltaBps.toFixed(0)} bps` : `${simYieldDeltaBps.toFixed(0)} bps`}
              </span>
            </div>
            <input
              type="range"
              min="-50"
              max="50"
              step="1"
              value={simYieldDeltaBps}
              onChange={(e) => setSimYieldDeltaBps(parseFloat(e.target.value))}
              className="accent-sky-400 h-1.5 cursor-pointer bg-ink/10 rounded-lg"
            />
          </div>

          {/* DXY slider */}
          <div className="flex flex-col gap-1">
            <div className="flex justify-between">
              <span className="text-ink-muted flex items-center gap-1">
                <DollarSign className="h-3 w-3 text-emerald-400" />
                <span>DXY Dollar Shift:</span>
              </span>
              <span className="font-mono font-bold text-ink">
                {simDxyDeltaPct >= 0 ? `+${simDxyDeltaPct.toFixed(1)}%` : `${simDxyDeltaPct.toFixed(1)}%`}
              </span>
            </div>
            <input
              type="range"
              min="-5"
              max="5"
              step="0.1"
              value={simDxyDeltaPct}
              onChange={(e) => setSimDxyDeltaPct(parseFloat(e.target.value))}
              className="accent-emerald-400 h-1.5 cursor-pointer bg-ink/10 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {sectors.map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => setSelectedSector(sec)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                selectedSector === sec
                  ? 'bg-emerald-900 text-white border border-emerald-500/30'
                  : 'bg-canvas/50 text-ink-muted hover:text-ink border border-ink/5'
              }`}
            >
              {sec === 'all' ? 'All Sectors' : sec}
            </button>
          ))}
        </div>
          <div className="flex items-center gap-2">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                placeholder="Search ticker or sector..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 w-52 rounded-lg border border-ink/10 bg-canvas/60 pl-8 pr-2.5 text-[11.5px] text-ink placeholder:text-ink-muted focus:border-emerald-500/40 focus:outline-none"
              />
            </div>
            <span className="font-mono text-[11px] text-ink-muted">{simulatedImpactRows.length === 1 ? '1 stock' : `${simulatedImpactRows.length} stocks`}</span>
          </div>
      </div>

      {/* Sensitivity Heatmap Table */}
      <div className="overflow-x-auto rounded-lg border border-ink/10 bg-canvas/30">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-ink/10 bg-canvas/70 text-[10.5px] uppercase font-semibold text-ink-muted select-none">
              <th className="py-2.5 px-3 cursor-pointer hover:text-ink transition-colors" onClick={() => handleSort('symbol')}>
                Symbol {sortCol === 'symbol' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
              </th>
              <th className="py-2.5 px-3 cursor-pointer hover:text-ink transition-colors" onClick={() => handleSort('sector')}>
                Sector {sortCol === 'sector' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
              </th>
              <th className="py-2.5 px-3 text-right cursor-pointer hover:text-ink transition-colors" onClick={() => handleSort('beta_crude')}>
                β Crude {sortCol === 'beta_crude' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
              </th>
              <th className="py-2.5 px-3 text-right cursor-pointer hover:text-ink transition-colors" onClick={() => handleSort('beta_yield')}>
                β US 10Y {sortCol === 'beta_yield' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
              </th>
              <th className="py-2.5 px-3 text-right cursor-pointer hover:text-ink transition-colors" onClick={() => handleSort('beta_dxy')}>
                β DXY {sortCol === 'beta_dxy' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
              </th>
              <th className="py-2.5 px-3 text-right cursor-pointer hover:text-ink transition-colors" onClick={() => handleSort('simImpactBps')}>
                Simulated Shock Impact {sortCol === 'simImpactBps' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
              </th>
              <th className="py-2.5 px-3 text-center cursor-pointer hover:text-ink transition-colors" onClick={() => handleSort('regime_sensitivity')}>
                Sensitivity Tier {sortCol === 'regime_sensitivity' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink/5">
            {loading ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-ink-muted">
                  <div className="flex items-center justify-center gap-2">
                    <Spinner className="h-4 w-4" />
                    <span>Calculating rolling factor sensitivities...</span>
                  </div>
                </td>
              </tr>
            ) : simulatedImpactRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-ink-muted">
                  No matching instruments found.
                </td>
              </tr>
            ) : (
              simulatedImpactRows.map((row) => {
                const isPositiveSim = row.simImpactBps > 0;
                const isNegativeSim = row.simImpactBps < 0;

                return (
                  <tr key={row.symbol} className="hover:bg-ink/[0.02] transition-colors">
                    <td className="py-2 px-3 font-semibold text-ink">{row.symbol}</td>
                    <td className="py-2 px-3 text-ink-muted text-[11px]">{row.sector}</td>
                    <td className="py-2 px-3 text-right font-mono">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10.5px] ${
                          row.beta_crude > 0.3
                            ? 'bg-emerald-500/10 text-emerald-400 font-bold'
                            : row.beta_crude < -0.3
                            ? 'bg-rose-500/10 text-rose-400 font-bold'
                            : 'text-ink-muted'
                        }`}
                      >
                        {row.beta_crude > 0 ? `+${row.beta_crude.toFixed(2)}` : row.beta_crude.toFixed(2)}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10.5px] ${
                          row.beta_yield > 0.3
                            ? 'bg-emerald-500/10 text-emerald-400 font-bold'
                            : row.beta_yield < -0.3
                            ? 'bg-rose-500/10 text-rose-400 font-bold'
                            : 'text-ink-muted'
                        }`}
                      >
                        {row.beta_yield > 0 ? `+${row.beta_yield.toFixed(2)}` : row.beta_yield.toFixed(2)}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10.5px] ${
                          row.beta_dxy > 0.3
                            ? 'bg-emerald-500/10 text-emerald-400 font-bold'
                            : row.beta_dxy < -0.3
                            ? 'bg-rose-500/10 text-rose-400 font-bold'
                            : 'text-ink-muted'
                        }`}
                      >
                        {row.beta_dxy > 0 ? `+${row.beta_dxy.toFixed(2)}` : row.beta_dxy.toFixed(2)}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold">
                      <div className="inline-flex items-center justify-end gap-2">
                        <div className="hidden sm:block h-1.5 w-14 overflow-hidden rounded-full bg-ink/10">
                          <div
                            className={`h-full rounded-full ${
                              isPositiveSim ? 'bg-emerald-500' : isNegativeSim ? 'bg-rose-500' : 'bg-ink/30'
                            }`}
                            style={{ width: `${Math.min(100, Math.abs(row.simImpactBps))}%` }}
                          />
                        </div>
                        <span
                          className={
                            isPositiveSim
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : isNegativeSim
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-ink-muted'
                          }
                        >
                          {isPositiveSim ? `+${row.simImpactBps.toFixed(1)} bps` : `${row.simImpactBps.toFixed(1)} bps`}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          row.regime_sensitivity === 'High Sensitivity'
                            ? 'border border-amber-500/20 bg-amber-500/10 text-amber-400'
                            : row.regime_sensitivity === 'Moderate'
                            ? 'border border-sky-500/20 bg-sky-500/10 text-sky-400'
                            : 'border border-ink/10 bg-canvas/60 text-ink-muted'
                        }`}
                      >
                        {row.regime_sensitivity}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  if (embedded) {
    return <GlassCard className="p-4">{content}</GlassCard>;
  }

  const modal = (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 animate-in fade-in duration-200 dark:bg-black/65">
      <div className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-ink/15 bg-panel shadow-2xl ring-1 ring-white/10">
        <div className="flex shrink-0 items-center justify-between border-b border-ink/10 bg-panel px-5 py-4 sm:px-6">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-accent" />
            <h2 className="text-base font-semibold text-ink">Global Macro Sensitivity Matrix</h2>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Global Macro Sensitivity Matrix"
              className="rounded-lg p-1.5 text-ink-muted hover:bg-ink/10 hover:text-ink transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6">
          {content}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
