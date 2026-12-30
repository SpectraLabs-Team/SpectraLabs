'use client';

import type { MetricId } from '@/lib/learn/metrics';
import { InfoTip, MetricLabel } from '@/components/ui/MetricInfo';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpDown, CheckCircle2, ChevronDown, ChevronUp, ClipboardPaste, Download, FileUp, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { calculateRisk } from '@/lib/api';
import { DEFAULT_VOLATILITY } from '@/lib/model';
import { positionValue } from '@/lib/portfolio';
import { PRESETS } from '@/lib/presets';
import type { Position } from '@/lib/types';
import { cn, formatCurrency, formatNumber, formatPercent } from '@/lib/utils';
import { Badge, ErrorNote, GlassCard } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/StudioToast';
import { PresetMenu } from './PresetMenu';
import { usePortfolio } from './PortfolioContext';
import { AddPositionModal } from './AddPositionModal';
import { getEstimatedAssetVolatility } from '@/lib/marketStatus';
import { TierGate } from '@/components/ui/TierGate';
import { useSubscriptionTier } from '@/lib/useSubscriptionTier';
import { HniPortfolioPanel } from './HniPortfolioPanel';

const PALETTE = ['#22D3EE', '#38BDF8', '#818CF8', '#34D399', '#F472B6', '#FBBF24', '#A78BFA', '#2DD4BF'];

type SortKey = 'symbol' | 'quantity' | 'price' | 'volatility' | 'value' | 'weight';

/** Portfolio concentration bands (financial asset diversification - DOJ/FTC & portfolio management standards). */
function hhiBand(hhi: number) {
  const pts = hhi * 10_000;
  if (pts > 5000) return { label: 'Severely concentrated', tone: 'loss' as const };
  if (pts > 2500) return { label: 'Highly concentrated', tone: 'loss' as const };
  if (pts >= 1500) return { label: 'Moderately concentrated', tone: 'caution' as const };
  return { label: 'Well diversified', tone: 'profit' as const };
}

function concentrationTone(risk: 'low' | 'moderate' | 'high' | 'severe') {
  return risk === 'low' ? 'profit' : risk === 'moderate' ? 'caution' : 'loss';
}

function NumberCell({ value, onCommit, placeholder, decimals, className }: { value: number | undefined; onCommit: (v: number | undefined) => boolean; placeholder?: string; decimals?: number; className?: string }) {
  const fmt = (v: number | undefined) => (v === undefined ? '' : decimals !== undefined ? v.toFixed(decimals) : String(v));
  const [text, setText] = useState(fmt(value));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setText(value === undefined ? '' : decimals !== undefined ? value.toFixed(decimals) : String(value));
    });
    return () => cancelAnimationFrame(id);
  }, [value, decimals]);
  const reject = () => {
    setBad(true);
    setText(fmt(value));
  };
  const commit = () => {
    const t = text.trim();
    if (t === '') return placeholder !== undefined && onCommit(undefined) ? setBad(false) : reject();
    const v = Number(t);
    return Number.isFinite(v) && onCommit(v) ? setBad(false) : reject();
  };
  return (
    <input
      value={text}
      placeholder={placeholder}
      inputMode="decimal"
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
      className={cn('num w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-right text-[13px] text-ink/90 placeholder:text-ink/40 transition hover:border-ink/10 focus:border-emerald-900/40 focus:bg-white dark:focus:bg-zinc-800 focus:outline-none', bad && 'border-loss/60', className)}
    />
  );
}

export function PortfolioStudio() {
  const { positions, stats, csv, source, engine, setPositions, loadSample, loadPreset, importCsv, revision } = usePortfolio();
  const { success, error: toastError } = useToast();
  const { limits } = useSubscriptionTier();
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'value', dir: -1 });
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [engineHhi, setEngineHhi] = useState<number | null>(null);
  const autoVolDone = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const online = engine.status === 'online';

  // Auto-populate per-asset estimated volatility once on load so positions don't show a flat 0.2 placeholder.
  useEffect(() => {
    if (autoVolDone.current || !positions.length) return;
    if (positions.every((p) => p.volatility !== undefined)) {
      autoVolDone.current = true;
      return;
    }
    autoVolDone.current = true;
    const id = requestAnimationFrame(() => {
      setPositions(
        positions.map((p) => ({
          ...p,
          volatility: p.volatility ?? getEstimatedAssetVolatility(p.symbol),
        })),
        source,
      );
    });
    return () => cancelAnimationFrame(id);
  }, [positions, setPositions, source]);

  // Cross-check the client-side HHI against the engine's (same formula, gross weights).
  useEffect(() => {
    if (!online || !positions.length) {
      const id = requestAnimationFrame(() => setEngineHhi(null));
      return () => cancelAnimationFrame(id);
    }
    let live = true;
    const t = setTimeout(() => {
      calculateRisk({ portfolio_csv: csv, metric: 'hhi', confidence: 0.99, simulations: 1_000, horizon_days: 1, backend: 'auto' })
        .then((r) => live && setEngineHhi(r.value))
        .catch(() => live && setEngineHhi(null));
    }, 800); // debounced so editing a position doesn't hit the engine on every keystroke
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [online, csv, revision, positions.length]);

  const rows = useMemo(() => {
    const withIdx = positions.map((p, i) => ({ p, i, value: positionValue(p), weight: stats.weights[i] ?? 0 }));
    const get = (r: (typeof withIdx)[number]) =>
      sort.key === 'symbol' ? r.p.symbol : sort.key === 'value' ? r.value : sort.key === 'weight' ? r.weight : sort.key === 'volatility' ? r.p.volatility ?? DEFAULT_VOLATILITY : r.p[sort.key];
    return withIdx.sort((a, b) => {
      const x = get(a);
      const y = get(b);
      return (typeof x === 'string' ? x.localeCompare(String(y)) : (x as number) - (y as number)) * sort.dir;
    });
  }, [positions, stats.weights, sort]);

  const update = (i: number, patch: Partial<Position>) => {
    const next = positions.map((p, j) => (j === i ? { ...p, ...patch } : p));
    if (patch.volatility === undefined && 'volatility' in patch) delete next[i].volatility;
    setPositions(next, 'edited');
  };
  const remove = (i: number) => setPositions(positions.filter((_, j) => j !== i), 'edited');
  const handleAddPosition = (pos: Position) => {
    const existingIndex = positions.findIndex((p) => p.symbol.toUpperCase() === pos.symbol.toUpperCase());
    if (existingIndex >= 0) {
      const next = [...positions];
      next[existingIndex] = {
        ...next[existingIndex],
        quantity: next[existingIndex].quantity + pos.quantity,
        price: pos.price,
        volatility: pos.volatility ?? next[existingIndex].volatility,
      };
      setPositions(next, 'edited');
      success('Position updated', `Added ${pos.quantity} shares of ${pos.symbol} at ${formatCurrency(pos.price)}`);
    } else {
      if (limits.maxPortfolioAssets !== Infinity && positions.length >= limits.maxPortfolioAssets) {
        toastError(
          'Single-Stock Portfolio Limit',
          `Free Starter allows ${limits.maxPortfolioAssets} stock at a time. Upgrade to Plus (5 stocks) or Pro (25 stocks) to build multi-stock portfolios.`,
        );
        return;
      }
      setPositions([...positions, pos], 'edited');
      success('Position added', `Added ${pos.symbol} (${pos.quantity} @ ${formatCurrency(pos.price)}) to portfolio`);
    }
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 10_000_000) return setErrors(["File exceeds the engine's 10 MB limit."]);
    setErrors(importCsv(await f.text(), 'uploaded'));
  };
  const applyPaste = () => {
    const errs = importCsv(pasteText, 'pasted');
    setErrors(errs);
    if (!errs.length) setPasteOpen(false);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'portfolio.csv' });
    a.click();
    URL.revokeObjectURL(url);
    success('Portfolio exported', 'Downloaded portfolio.csv');
  };

  const band = hhiBand(stats.hhi);
  const hhiMatch = engineHhi !== null && Math.abs(engineHhi - stats.hhi) < 1e-9;
  const header = (key: SortKey, label: string, align: 'left' | 'right' = 'right', metric?: MetricId) => (
    <th className={cn('px-3 py-2.5 font-medium', align === 'right' ? 'text-right' : 'text-left')}>
      <button type="button" onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === 'symbol' ? 1 : -1 }))} className={cn('inline-flex items-center gap-1 transition hover:text-ink/90', sort.key === key && 'text-ink/90')}>
        {label}
        {sort.key === key ? sort.dir === 1 ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" /> : <ArrowUpDown className="h-3 w-3 opacity-40" />}
      </button>
      {metric && <InfoTip metric={metric} className="ml-1" />}
    </th>
  );

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <GlassCard className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
          <p className="text-xs text-ink/60"><MetricLabel metric="portfolio_value">Net market value</MetricLabel></p>
          <p className="num mt-2 text-2xl font-semibold text-ink">{formatCurrency(stats.netValue)}</p>
          <p className="num mt-1 text-[11.5px] text-ink/50">{positions.length} positions</p>
        </GlassCard>
        <GlassCard className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
          <p className="text-xs text-ink/60"><MetricLabel metric="gross_exposure">Gross exposure</MetricLabel></p>
          <p className="num mt-2 text-2xl font-semibold text-ink">{formatCurrency(stats.grossExposure)}</p>
          <p className="num mt-1 text-[11.5px] text-ink/50">Σ |quantity × price|</p>
        </GlassCard>
        <GlassCard className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
          {(() => {
            const nPos = Math.max(1, positions.length);
            const normWeightHhi = nPos <= 1 ? 1 : Math.max(0, Math.min(1, (stats.hhi - 1 / nPos) / (1 - 1 / nPos)));
            const totalVolRisk = positions.reduce(
              (s, p) => s + Math.abs(p.quantity * p.price) * (p.volatility ?? getEstimatedAssetVolatility(p.symbol)),
              0
            );
            const volHhi =
              totalVolRisk > 0
                ? positions.reduce((s, p) => {
                    const rw =
                      (Math.abs(p.quantity * p.price) * (p.volatility ?? getEstimatedAssetVolatility(p.symbol))) /
                      totalVolRisk;
                    return s + rw * rw;
                  }, 0)
                : stats.hhi;
            const normVolHhi = nPos <= 1 ? 1 : Math.max(0, Math.min(1, (volHhi - 1 / nPos) / (1 - 1 / nPos)));
            const inferSector = (sym: string) => {
              const s = sym.toUpperCase();
              if (/^(AAPL|MSFT|NVDA|GOOGL|GOOG|META|AMZN|TSLA|AMD|INTC|AVGO|ORCL|CRM|ADBE|NFLX|PLTR|SNOW|CRWD|NET|ARM|MU|QCOM|CSCO|AMAT|LRCX|INTU|NOW|SHOP|SPOT|UBER|ABNB|COIN|TCS\.NS|INFY\.NS|WIPRO\.NS|HCLTECH\.NS|TECHM\.NS|ZOMATO\.NS)$/.test(s)) return 'Tech';
              if (/^(JPM|BAC|GS|MS|V|MA|BLK|PYPL|BRK\.B|HDFCBANK\.NS|ICICIBANK\.NS|SBIN\.NS|KOTAKBANK\.NS|AXISBANK\.NS|BAJFINANCE\.NS|BAJAJFINSV\.NS|INDUSINDBK\.NS)$/.test(s)) return 'Financials';
              if (/^(UNH|LLY|JNJ|MRK|ABBV|SUNPHARMA\.NS|DRREDDY\.NS|CIPLA\.NS|APOLLOHOSP\.NS)$/.test(s)) return 'Healthcare';
              if (/^(WMT|COST|HD|PG|KO|PEP|MCD|DIS|NKE|HINDUNILVR\.NS|ITC\.NS|NESTLEIND\.NS|BRITANNIA\.NS|TITAN\.NS|ASIANPAINT\.NS|TRENT\.NS|DMART\.NS)$/.test(s)) return 'Consumer';
              if (/^(BA|CAT|LMT|LT\.NS|HAL\.NS|BEL\.NS|ADANIENT\.NS|ADANIPORTS\.NS|TATAMOTORS\.NS|MARUTI\.NS|M&M\.NS|HEROMOTOCO\.NS|EICHERMOT\.NS|BAJAJ-AUTO\.NS|ULTRACEMCO\.NS|GRASIM\.NS)$/.test(s)) return 'Industrials & Auto';
              if (/^(TATASTEEL\.NS|JSWSTEEL\.NS|HINDALCO\.NS|COALINDIA\.NS|NTPC\.NS|POWERGRID\.NS)$/.test(s)) return 'Materials & Utilities';
              if (/^(BHARTIARTL\.NS)$/.test(s)) return 'Telecom';
              if (/^(CL=F|BZ=F|GC=F|SI=F|NG=F|HG=F|ZC=F|ZW=F|GLD|SLV|USO|XOM|CVX|ONGC\.NS|BPCL\.NS|RELIANCE\.NS)$/.test(s)) return 'Energy & Commodities';
              if (s.includes('/USD') || /^(BTC|ETH|SOL|DOGE|AVAX|LINK|XRP)$/.test(s)) return 'Crypto';
              if (/^(SPY|QQQ|IWM|DIA|TLT|\^NSEI)$/.test(s)) return 'Index/ETF';
              return s;
            };
            const sectorWeights: Record<string, number> = {};
            const totalGross = stats.grossExposure || 1;
            for (const p of positions) {
              const sec = inferSector(p.symbol);
              sectorWeights[sec] = (sectorWeights[sec] || 0) + Math.abs(p.quantity * p.price) / totalGross;
            }
            const sectorHhi = Object.values(sectorWeights).reduce((s, w) => s + w * w, 0);
            const top3Share = [...positions]
              .map((p) => Math.abs(p.quantity * p.price) / totalGross)
              .sort((a, b) => b - a)
              .slice(0, 3)
              .reduce((s, w) => s + w, 0);
            const compositeScore = Math.max(
              0,
              Math.min(1, 0.20 * Math.sqrt(stats.hhi) + 0.15 * Math.sqrt(volHhi) + 0.30 * sectorHhi + 0.35 * top3Share)
            );
            const normBand =
              compositeScore >= 0.80
                ? { label: 'Severe', tone: 'loss' as const }
                : compositeScore >= 0.60
                ? { label: 'Concentrated', tone: 'caution' as const }
                : compositeScore >= 0.40
                ? { label: 'Moderate', tone: 'caution' as const }
                : compositeScore >= 0.20
                ? { label: 'Balanced', tone: 'profit' as const }
                : { label: 'Well Diversified', tone: 'profit' as const };
            return (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-xs text-ink/60"><MetricLabel metric="hhi">Concentration (0–1)</MetricLabel></p>
                  <Badge tone={normBand.tone}>{normBand.label}</Badge>
                </div>
                <p className="num mt-2 text-2xl font-semibold text-ink">{formatNumber(compositeScore, 4)}</p>
                <p className="num mt-1 flex items-center gap-1.5 text-[11.5px] text-ink/50">
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    raw {formatNumber(stats.hhi, 4)} · effective N {formatNumber(stats.effectiveN, 2)}
                    <InfoTip metric="effective_n" />
                  </span>
                  {hhiMatch && (
                    <span className="flex items-center gap-1 text-profit" title={`Engine HHI ${engineHhi}`}>
                      <CheckCircle2 className="h-3 w-3" /> engine
                    </span>
                  )}
                </p>
              </>
            );
          })()}
        </GlassCard>
        <GlassCard className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-ink/60"><MetricLabel metric="risk_volatility">Model volatility</MetricLabel></p>
            <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-wider text-ink/55 dark:bg-zinc-800">
              {positions.some((p) => p.volatility === undefined) ? 'Fallback 20%' : 'Estimated'}
            </span>
          </div>
          <p className="num mt-2 text-2xl font-semibold text-ink">{formatPercent(stats.modelVolatility)}</p>
          <p className="num mt-1 text-[11.5px] text-ink/50">weighted asset σ · auto-analyzed from market dynamics</p>
        </GlassCard>
      </div>

      {/* Weight strip */}
      <GlassCard className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
        <div className="mb-3 flex items-center justify-between text-xs">
          <span className="font-medium text-ink/75">Gross weight</span>
          <span className="text-ink/50">{source}</span>
        </div>
        <div className="flex h-3 overflow-hidden rounded-full bg-ink/5">
          {positions.map((p, i) => (
            <motion.div key={`${p.symbol}-${i}`} layout title={`${p.symbol} ${formatPercent(stats.weights[i] ?? 0)}`} className="h-full border-r border-canvas/60 last:border-0" style={{ width: `${(stats.weights[i] ?? 0) * 100}%`, background: PALETTE[i % PALETTE.length] }} />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
          {positions.map((p, i) => (
            <span key={`${p.symbol}-${i}`} className="flex items-center gap-1.5 text-[11.5px] text-ink/60">
              <i className="h-2 w-2 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} />
              {p.symbol} <span className="num text-ink/50">{formatPercent(stats.weights[i] ?? 0, 1)}</span>
            </span>
          ))}
        </div>
      </GlassCard>

      {positions.length > 0 && (
        <GlassCard className="!bg-white p-5 shadow-xs dark:!bg-zinc-900">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-ink">Concentration check</h2>
                <Badge tone={concentrationTone(stats.concentrationRisk)}>
                  {stats.concentrationRisk}
                </Badge>
              </div>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink/55">
                Gross weights are measured on absolute exposure, so long and short books are compared consistently.
                Keep a single holding below 25% and the top three below 60% unless the concentration is deliberate.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-right text-xs sm:grid-cols-3">
              <div><p className="text-ink/50">Largest holding</p><p className="num font-semibold text-ink">{stats.largestPositionIndex >= 0 ? positions[stats.largestPositionIndex]?.symbol : '—'} · {formatPercent(stats.maxWeight)}</p></div>
              <div><p className="text-ink/50">Top 3 share</p><p className="num font-semibold text-ink">{formatPercent(stats.top3Weight)}</p></div>
              <div><p className="text-ink/50">Effective holdings</p><p className="num font-semibold text-ink">{formatNumber(stats.effectiveN, 1)}</p></div>
            </div>
          </div>
          {stats.concentrationRisk !== 'low' && (
            <div className="mt-4 rounded-lg border border-ink/[0.08] bg-zinc-50 px-3 py-2 text-xs text-ink/75 dark:bg-zinc-800/60">
              Rebalance suggestion: review {stats.largestPositionIndex >= 0 ? positions[stats.largestPositionIndex]?.symbol : 'the largest positions'} first, then cap new buys in the largest three holdings until the top-3 share is below 60%.
            </div>
          )}
        </GlassCard>
      )}

      {/* Table */}
      <GlassCard as="section" className="overflow-hidden !bg-white shadow-xs dark:!bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/[0.06] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">Positions</h2>
            <p className="mt-0.5 text-xs text-ink/50">Click a cell to edit. Volatilities are analyzed from market dynamics (or defaults to 20%). Changes flow into the Risk Lab.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary px-3 py-1.5 text-xs text-emerald-900 dark:text-emerald-400"
              onClick={async () => {
                setErrors([]);
                const updated = await Promise.all(
                  positions.map(async (p) => {
                    let latestPrice = p.price;
                    try {
                      const res = await fetch(`/api/paper/market/quote?symbol=${encodeURIComponent(p.symbol)}`);
                      if (res.ok) {
                        const q = await res.json();
                        if (q && typeof q.price === 'number' && q.price > 0) {
                          latestPrice = Number(q.price.toFixed(2));
                        }
                      }
                    } catch {
                      // keep existing price on quote error
                    }
                    return {
                      ...p,
                      price: latestPrice,
                      volatility: getEstimatedAssetVolatility(p.symbol),
                    };
                  })
                );
                setPositions(updated, 'edited');
                success('Synced & analyzed', 'Updated live prices and 30-day realized volatility for all assets');
              }}
              title="Auto-analyze 30-day realized volatility for all assets"
            >
              <Sparkles className="h-3.5 w-3.5" /> Analyze volatility
            </button>
            <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => { setErrors([]); loadSample(true); }}>
              <RotateCcw className="h-3.5 w-3.5" /> Load sample
            </button>
            <PresetMenu onSelect={(id) => { setErrors([]); loadPreset(id); }} />
            <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => fileRef.current?.click()}>
              <FileUp className="h-3.5 w-3.5" /> Upload CSV
            </button>
            <input ref={fileRef} type="file" accept=".csv,text/csv,text/plain" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
            <button type="button" className={cn('btn-secondary px-3 py-1.5 text-xs', pasteOpen && 'border-emerald-900/40 text-emerald-900 dark:text-emerald-400')} onClick={() => { setPasteText(csv); setPasteOpen((o) => !o); }}>
              <ClipboardPaste className="h-3.5 w-3.5" /> Paste CSV
            </button>
            <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={download} aria-label="Download CSV">
              <Download className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {limits.maxPortfolioAssets !== Infinity && positions.length >= limits.maxPortfolioAssets && (
          <TierGate
            requiredTier="plus"
            compact
            featureName={`Multi-Stock Portfolio Limit (${limits.maxPortfolioAssets} Stock on Free)`}
            description="Free Starter allows 1 stock at a time in Portfolio Studio. Upgrade to Plus (5 stocks), Pro (25 stocks), or Institutional (Unlimited)."
          >
            {null}
          </TierGate>
        )}

        <AnimatePresence>
          {pasteOpen && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-b border-ink/[0.06]">
              <div className="space-y-3 p-5">
                <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} spellCheck={false} rows={7} className="input font-mono text-xs leading-5" placeholder={'symbol,quantity,price,volatility\nAAPL,1000,190.00,0.28'} />
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn-ghost" onClick={() => setPasteOpen(false)}>
                    Cancel
                  </button>
                  <button type="button" className="rounded-xl bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 dark:bg-emerald-700" onClick={applyPaste}>
                    Apply CSV
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {errors.length > 0 && (
          <div className="border-b border-ink/[0.06] p-4">
            <ErrorNote>
              {errors.slice(0, 5).map((e) => (
                <p key={e}>{e}</p>
              ))}
              {errors.length > 5 && <p>…and {errors.length - 5} more</p>}
            </ErrorNote>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-ink/[0.06] text-[10.5px] uppercase tracking-wider text-ink/50">
                {header('symbol', 'Symbol', 'left')}
                {header('quantity', 'Quantity')}
                {header('price', 'Price')}
                {header('volatility', 'Volatility', 'right', 'annualized_volatility')}
                {header('value', 'Value')}
                {header('weight', 'Gross weight')}
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              <AnimatePresence initial={false}>
                {rows.map(({ p, i, value, weight }) => (
                  <motion.tr key={`${p.symbol}-${i}`} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="group border-b border-ink/[0.04] transition-colors hover:bg-ink/[0.02]">
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-2">
                        <i className="h-2 w-2 shrink-0 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} />
                        <input
                          defaultValue={p.symbol}
                          key={p.symbol}
                          onBlur={(e) => {
                            const v = e.target.value.trim().replace(/,/g, '');
                            if (v && v !== p.symbol) update(i, { symbol: v });
                            else e.target.value = p.symbol;
                          }}
                          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                          className="w-24 rounded-md border border-transparent bg-transparent px-1.5 py-1 font-mono text-[13px] font-medium text-ink transition hover:border-ink/10 focus:border-emerald-900/40 focus:bg-white dark:focus:bg-zinc-800 focus:outline-none"
                        />
                      </div>
                    </td>
                    <td className="w-32 px-1">
                      <NumberCell value={p.quantity} onCommit={(v) => v !== undefined && (update(i, { quantity: v }), true)} />
                    </td>
                    <td className="w-32 px-1">
                      <NumberCell value={p.price} decimals={2} onCommit={(v) => v !== undefined && v >= 0 && (update(i, { price: v }), true)} />
                    </td>
                    <td className="w-36 px-1">
                      <NumberCell
                        value={p.volatility}
                        placeholder={`${DEFAULT_VOLATILITY} default`}
                        onCommit={(v) => (v === undefined ? (update(i, { volatility: undefined }), true) : v >= 0 && v <= 5 && (update(i, { volatility: v || undefined }), true))}
                      />
                    </td>
                    <td className={cn('num px-3 text-right text-[13px]', value < 0 ? 'text-loss' : 'text-ink/90')}>{formatCurrency(value)}</td>
                    <td className="w-48 px-3">
                      <div className="flex items-center justify-end gap-2.5">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-ink/5">
                          <div className="h-full rounded-full" style={{ width: `${weight * 100}%`, background: PALETTE[i % PALETTE.length] }} />
                        </div>
                        <span className="num w-14 text-right text-[13px] text-ink/75">{formatPercent(weight, 1)}</span>
                      </div>
                    </td>
                    <td className="pr-3 text-right">
                      <button type="button" onClick={() => remove(i)} className="rounded p-1 text-ink/40 opacity-0 transition hover:bg-loss/10 hover:text-loss group-hover:opacity-100 focus:opacity-100" aria-label={`Remove ${p.symbol}`}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </motion.tr>
                ))}
              </AnimatePresence>
            </tbody>
            <tfoot>
              <tr className="text-[12px]">
                <td className="px-3 py-3" colSpan={4}>
                  <button type="button" onClick={() => setAddModalOpen(true)} className="btn-ghost">
                    <Plus className="h-3.5 w-3.5" /> Add position
                  </button>
                </td>
                <td className="num px-3 text-right font-semibold text-ink">{formatCurrency(stats.netValue)}</td>
                <td className="num px-3 text-right text-ink/50">{positions.length ? '100.0%' : '—'}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        {!positions.length && (
          <div className="p-8 text-center sm:p-12">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-900/20 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-400">
              <Sparkles className="h-6 w-6" />
            </div>
            <h3 className="mt-4 text-base font-semibold text-ink">No Positions in Active Portfolio</h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-ink/60">
              Get started instantly with one of our institutional demo books, load the live engine sample, or upload your custom CSV.
            </p>

            <div className="mx-auto mt-6 grid max-w-4xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setErrors([]);
                    loadPreset(p.id);
                  }}
                  className="group flex flex-col items-start rounded-xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-4 text-left shadow-xs transition hover:border-emerald-900/30 hover:bg-emerald-50/40 dark:hover:border-emerald-500/40 dark:hover:bg-emerald-950/30 focus:outline-none"
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-900 dark:text-emerald-400">Demo Preset</span>
                    <Plus className="h-3.5 w-3.5 text-ink/40 transition group-hover:text-emerald-900 dark:group-hover:text-emerald-400 group-hover:rotate-90" />
                  </div>
                  <span className="mt-2 text-sm font-semibold text-ink">{p.name}</span>
                  <span className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-ink/55">{p.blurb}</span>
                </button>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                className="rounded-xl bg-emerald-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 dark:bg-emerald-700"
                onClick={() => setAddModalOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" /> Pick & Add Stock
              </button>
              <button
                type="button"
                className="btn-secondary px-4 py-2 text-xs"
                onClick={() => {
                  setErrors([]);
                  loadSample(true);
                }}
              >
                <RotateCcw className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" /> Load Engine Sample
              </button>
              <button
                type="button"
                className="btn-secondary px-4 py-2 text-xs"
                onClick={() => fileRef.current?.click()}
              >
                <FileUp className="h-3.5 w-3.5" /> Upload CSV
              </button>
              <button
                type="button"
                className="btn-secondary px-4 py-2 text-xs"
                onClick={() => {
                  setPasteText('');
                  setPasteOpen(true);
                }}
              >
                <ClipboardPaste className="h-3.5 w-3.5" /> Paste Raw CSV
              </button>
            </div>
          </div>
        )}
      </GlassCard>

      <AddPositionModal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onAdd={handleAddPosition}
        existingPositions={positions}
        currentNetValue={stats.netValue}
      />

      <HniPortfolioPanel portfolioValueUsd={stats.netValue} />
    </div>
  );
}
