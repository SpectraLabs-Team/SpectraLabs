'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

function parseTradeAnalytics(csv: string) {
  const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const returns: number[] = [];
  for (const line of lines) {
    const parts = line.split(/[,\t;]/).map((p) => p.trim());
    const last = parts[parts.length - 1] ?? '';
    const cleaned = last.replace('%', '');
    const num = Number(cleaned);
    if (Number.isFinite(num) && parts.some((p) => /\d/.test(p))) {
      returns.push(last.includes('%') ? num : num);
    }
  }
  if (returns.length === 0) return null;

  let equity = 100;
  let peak = 100;
  const eqPts: number[] = [100];
  const ddPts: number[] = [0];
  let best = -Infinity;
  let worst = Infinity;
  const wins: number[] = [];
  const losses: number[] = [];
  let winStreak = 0;
  let lossStreak = 0;
  let maxWinStreak = 0;
  let maxLossStreak = 0;

  for (const r of returns) {
    equity = equity * (1 + r / 100);
    if (equity > peak) peak = equity;
    const dd = peak > 0 ? ((equity - peak) / peak) * 100 : 0;
    eqPts.push(equity);
    ddPts.push(dd);
    if (r > best) best = r;
    if (r < worst) worst = r;
    if (r > 0) {
      wins.push(r);
      winStreak += 1;
      lossStreak = 0;
      if (winStreak > maxWinStreak) maxWinStreak = winStreak;
    } else if (r < 0) {
      losses.push(r);
      lossStreak += 1;
      winStreak = 0;
      if (lossStreak > maxLossStreak) maxLossStreak = lossStreak;
    }
  }

  const grossProfit = wins.reduce((a, b) => a + b, 0);
  const top2Profit = [...wins].sort((a, b) => b - a).slice(0, 2).reduce((a, b) => a + b, 0);
  const outlierSharePct = grossProfit > 0 ? (top2Profit / grossProfit) * 100 : 0;

  return {
    tradeCount: returns.length,
    eqPts,
    ddPts,
    totalReturnPct: equity - 100,
    bestTrade: best,
    worstTrade: worst,
    avgWin: wins.length > 0 ? grossProfit / wins.length : 0,
    avgLoss: losses.length > 0 ? losses.reduce((a, b) => a + b, 0) / losses.length : 0,
    maxWinStreak,
    maxLossStreak,
    outlierSharePct,
  };
}

function downloadScorecardPng(res: ScorecardResult) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 500;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 960, 500);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, 928, 468);

  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('MATHVEST STRATEGY X-RAY', 48, 64);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(res.strategy_name.slice(0, 42), 48, 108);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '16px sans-serif';
  ctx.fillText(res.verdict, 48, 138);

  ctx.fillStyle = res.grade === 'F' ? '#ef4444' : res.grade === 'C' ? '#f59e0b' : '#10b981';
  ctx.fillRect(800, 48, 112, 96);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(res.grade, 836, 112);

  const boxes = [
    ['Deflated Sharpe (DSR)', `${(res.dsr_probability * 100).toFixed(1)}%`],
    ['Overfit Risk (PBO)', `${(res.pbo_estimate * 100).toFixed(1)}%`],
    ['Annualized Sharpe', res.annualized_sharpe.toFixed(2)],
    ['Win Rate / Max DD', `${res.win_rate_pct.toFixed(1)}% / ${res.max_drawdown_pct.toFixed(1)}%`],
  ];
  boxes.forEach(([label, val], i) => {
    const x = 48 + i * 220;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(x, 190, 204, 108);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '13px sans-serif';
    ctx.fillText(label, x + 16, 224);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 26px monospace';
    ctx.fillText(val, x + 16, 270);
  });

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '15px sans-serif';
  ctx.fillText(res.summary.slice(0, 95), 48, 356);
  ctx.fillStyle = '#64748b';
  ctx.font = '12px monospace';
  ctx.fillText('mathvest.in/scorecard · Deflated Sharpe Ratio (DSR) · PBO · MinTRL', 48, 452);

  const a = document.createElement('a');
  a.download = `${res.strategy_name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-scorecard.png`;
  a.href = canvas.toDataURL('image/png');
  a.click();
}
import {
  AlertTriangle,
  Award,
  Check,
  Copy,
  FileSpreadsheet,
  Share2,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { Footer } from '@/components/landing/Footer';

interface ScorecardResult {
  strategy_name: string;
  grade: string;
  verdict: string;
  trade_count: number;
  trials_tested: number;
  sharpe_per_period: number;
  annualized_sharpe: number;
  dsr_probability: number;
  pbo_estimate: number;
  min_track_record_length: number;
  win_rate_pct: number;
  profit_factor: number;
  max_drawdown_pct: number;
  skewness: number;
  kurtosis: number;
  summary: string;
  disclaimer: string;
}

const SAMPLE_GOOD_CSV = [
  'Trade,Return%',
  ...Array.from({ length: 80 }, (_, i) => `${i + 1},${i % 4 === 0 ? '-0.35%' : '0.92%'}`),
].join('\n');

const SAMPLE_OVERFIT_CSV = [
  'Trade,Return%',
  ...Array.from({ length: 22 }, (_, i) => `${i + 1},${i % 2 === 0 ? '0.45%' : '-0.42%'}`),
].join('\n');

export default function PublicScorecardPage() {
  const [strategyName, setStrategyName] = useState('NIFTY 9:20 Short Straddle');
  const [csvText, setCsvText] = useState(SAMPLE_GOOD_CSV);
  const [trials, setTrials] = useState(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScorecardResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [dragging, setDragging] = useState(false);

  const runAnalysis = async (overrideCsv?: string, overrideTrials?: number, overrideName?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/scorecard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strategy_name: overrideName ?? strategyName,
          csv_text: overrideCsv ?? csvText,
          n_trials: overrideTrials ?? trials,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to evaluate trade log.');
      }
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Analysis failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleFile = async (file: File) => {
    const text = await file.text();
    setCsvText(text);
    const cleanName = file.name.replace(/\.(csv|txt)$/i, '');
    setStrategyName(cleanName);
    await runAnalysis(text, trials, cleanName);
  };

  const gradeBadgeStyle = (grade: string) => {
    if (grade === 'A+' || grade === 'A') return 'from-emerald-500 to-cyan-500 text-slate-950';
    if (grade === 'B') return 'from-cyan-500 to-blue-500 text-slate-950';
    if (grade === 'C') return 'from-amber-400 to-orange-500 text-slate-950';
    return 'from-rose-500 to-red-600 text-white';
  };

  const shareText = result
    ? `I just audited "${result.strategy_name}" on MathVest Overfitting Scorecard: Grade ${result.grade} | DSR ${(result.dsr_probability * 100).toFixed(1)}% | PBO ${(result.pbo_estimate * 100).toFixed(1)}% | Sharpe ${result.annualized_sharpe}. Check if your backtest is curve-fitted!`
    : '';

  const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`;
  const linkedInUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent('https://MathVest.in/scorecard')}`;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Top Nav */}
      <header className="border-b border-ink/10 bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (window.history.length > 1) {
                  window.history.back();
                } else {
                  window.location.href = '/';
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-ink/15 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink/80 transition hover:bg-ink/5 hover:text-ink"
            >
              ← Back
            </button>
            <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500 text-xs font-black text-slate-950">
              SL
            </span>
            MathVest
          </Link>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-800 dark:text-cyan-300 sm:inline-block">
              Free Public Strategy X-Ray
            </span>
            <ThemeToggle />
            <Link
              href="/studio"
              className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
            >
              Open Quant Studio
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Deflated Sharpe Ratio (DSR) · PBO · MinTRL
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Is Your Backtest Real Alpha or Curve-Fitted?
          </h1>
          <p className="mt-3 text-sm text-ink/60">
            Drop your TradingView PineScript, AmiBroker, Zerodha Kite, or CSV trade log below for an instant
            mathematical overfitting audit — no signup required.
          </p>
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-12">
          {/* Left: Upload & Controls */}
          <div className="space-y-5 rounded-2xl border border-ink/10 bg-panel p-6 lg:col-span-5">
            <div>
              <label className="block text-xs font-medium text-ink/80">Strategy Name</label>
              <input
                type="text"
                value={strategyName}
                onChange={(e) => setStrategyName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-ink/15 bg-surface px-3.5 py-2 text-sm text-ink focus:border-cyan-500 focus:outline-none"
              />
            </div>

            {/* Drag & Drop Zone */}
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFile(file);
              }}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition ${
                dragging ? 'border-cyan-500 bg-cyan-500/10' : 'border-ink/15 bg-surface/60 hover:border-ink/30'
              }`}
            >
              <Upload className="h-6 w-6 text-cyan-700 dark:text-cyan-400" />
              <span className="mt-2 text-xs font-semibold text-ink">Drop CSV Trade Log or Click to Browse</span>
              <span className="mt-1 text-[11px] text-ink/60">Supports PineScript, AmiBroker, Kite &amp; raw returns</span>
              <input
                type="file"
                accept=".csv,.txt"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFile(file);
                }}
              />
            </label>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-ink/80">Parameter Trials Tested</span>
                <span className="font-mono font-bold text-cyan-700 dark:text-cyan-400">{trials} combinations</span>
              </div>
              <input
                type="range"
                min={1}
                max={300}
                value={trials}
                onChange={(e) => setTrials(Number(e.target.value))}
                className="mt-2 w-full accent-cyan-400"
              />
              <p className="mt-1 text-[11px] text-ink/55">
                Higher parameter search counts require stronger Sharpe to avoid false-positive overfitting.
              </p>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-ink/80">Trade Log CSV</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStrategyName('NIFTY Institutional Momentum');
                      setCsvText(SAMPLE_GOOD_CSV);
                      setTrials(3);
                      setResult(null);
                    }}
                    className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Load Grade A+ Sample
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStrategyName('Curve-Fitted 5m Scalper');
                      setCsvText(SAMPLE_OVERFIT_CSV);
                      setTrials(200);
                      setResult(null);
                    }}
                    className="text-[11px] font-medium text-rose-700 dark:text-rose-400 hover:underline"
                  >
                    Load Grade F Sample
                  </button>
                </div>
              </div>
              <textarea
                rows={5}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full rounded-xl border border-ink/15 bg-surface p-3 font-mono text-[11px] text-ink focus:border-cyan-500 focus:outline-none"
              />
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={() => void runAnalysis()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {loading ? 'Running DSR & PBO Audit...' : 'Generate Overfitting Scorecard'}
            </button>
          </div>

          {/* Right: Branded Social Share Card */}
          <div className="lg:col-span-7">
            {!result ? (
              <div className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-2xl border border-ink/10 bg-panel p-8 text-center">
                <FileSpreadsheet className="h-12 w-12 text-ink/35" />
                <h2 className="mt-4 text-lg font-semibold text-ink">
                  Ready to Audit Your Strategy
                </h2>
                <p className="mt-2 max-w-md text-xs text-ink/60">
                  Click &ldquo;Generate Overfitting Scorecard&rdquo; or try one of the sample trade logs to see
                  your Deflated Sharpe Ratio (DSR), PBO estimate, and shareable Grade Card.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Branded Card */}
                <div className="overflow-hidden rounded-2xl border border-slate-700 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 p-6 shadow-2xl">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-400">
                        <Award className="h-4 w-4" />
                        MathVest Strategy X-Ray
                      </div>
                      <h2 className="mt-1 text-xl font-bold text-ink">{result.strategy_name}</h2>
                      <p className="mt-0.5 text-xs text-ink/60">{result.verdict}</p>
                    </div>
                    <div
                      className={`flex h-20 w-20 flex-col items-center justify-center rounded-2xl bg-gradient-to-br shadow-lg ${gradeBadgeStyle(result.grade)}`}
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">Grade</span>
                      <span className="text-3xl font-black">{result.grade}</span>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-ink/10 bg-surface p-3">
                      <div className="text-[11px] text-ink/60">Deflated Sharpe (DSR)</div>
                      <div className="mt-1 font-mono text-lg font-bold text-cyan-800 dark:text-cyan-300">
                        {(result.dsr_probability * 100).toFixed(1)}%
                      </div>
                    </div>
                    <div className="rounded-xl border border-ink/10 bg-surface p-3">
                      <div className="text-[11px] text-ink/60">Overfit Risk (PBO)</div>
                      <div className="mt-1 font-mono text-lg font-bold text-amber-300">
                        {(result.pbo_estimate * 100).toFixed(1)}%
                      </div>
                    </div>
                    <div className="rounded-xl border border-ink/10 bg-surface p-3">
                      <div className="text-[11px] text-ink/60">Annualized Sharpe</div>
                      <div className="mt-1 font-mono text-lg font-bold text-ink">
                        {result.annualized_sharpe.toFixed(2)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-ink/10 bg-surface p-3">
                      <div className="text-[11px] text-ink/60">Min Track Record</div>
                      <div className="mt-1 font-mono text-lg font-bold text-ink">
                        {result.min_track_record_length >= 9999 ? '∞' : `${Math.ceil(result.min_track_record_length)} trades`}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-3 text-xs">
                    <div className="rounded-lg bg-surface px-3 py-2">
                      <span className="text-ink/60">Win Rate: </span>
                      <strong className="text-ink">{result.win_rate_pct.toFixed(1)}%</strong>
                    </div>
                    <div className="rounded-lg bg-surface px-3 py-2">
                      <span className="text-ink/60">Profit Factor: </span>
                      <strong className="text-ink">{result.profit_factor.toFixed(2)}</strong>
                    </div>
                    <div className="rounded-lg bg-surface px-3 py-2">
                      <span className="text-ink/60">Max DD: </span>
                      <strong className="text-rose-700 dark:text-rose-400">{result.max_drawdown_pct.toFixed(2)}%</strong>
                    </div>
                  </div>

                  {(() => {
                    const stats = parseTradeAnalytics(csvText);
                    if (!stats) return null;
                    const checks = [
                      { label: `Sample Size ≥ 100 (${stats.tradeCount})`, ok: stats.tradeCount >= 100 },
                      { label: `DSR ≥ 95% (${(result.dsr_probability * 100).toFixed(1)}%)`, ok: result.dsr_probability * 100 >= 95 },
                      { label: `PBO < 25% (${(result.pbo_estimate * 100).toFixed(1)}%)`, ok: result.pbo_estimate * 100 < 25 },
                    ];
                    const W = 520;
                    const H = 96;
                    const minEq = Math.min(...stats.eqPts);
                    const maxEq = Math.max(...stats.eqPts);
                    const eqSpan = Math.max(0.01, maxEq - minEq);
                    const eqPath = stats.eqPts
                      .map((v, i) => {
                        const x = (i / Math.max(1, stats.eqPts.length - 1)) * W;
                        const y = 8 + ((maxEq - v) / eqSpan) * (H - 16);
                        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ');
                    return (
                      <div className="mt-4 space-y-3">
                        <div className="flex flex-wrap gap-2">
                          {checks.map((c) => (
                            <span
                              key={c.label}
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                                c.ok
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                                  : 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-300'
                              }`}
                            >
                              {c.ok ? '✓' : '✕'} {c.label}
                            </span>
                          ))}
                        </div>

                        <div className="rounded-xl border border-ink/10 bg-surface p-3">
                          <div className="mb-1.5 flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-ink">Cumulative Equity Curve</span>
                            <span className={`font-mono font-semibold ${stats.totalReturnPct >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                              {stats.totalReturnPct >= 0 ? '+' : ''}{stats.totalReturnPct.toFixed(2)}%
                            </span>
                          </div>
                          <svg viewBox={`0 0 ${W} ${H}`} className="h-24 w-full overflow-visible">
                            <path d={eqPath} fill="none" stroke={stats.totalReturnPct >= 0 ? '#10b981' : '#f43f5e'} strokeWidth={2} />
                          </svg>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                          <div className="rounded-lg bg-surface px-2.5 py-1.5">
                            <span className="text-ink/55">Best Trade: </span>
                            <strong className="font-mono text-emerald-700 dark:text-emerald-400">+{stats.bestTrade.toFixed(2)}%</strong>
                          </div>
                          <div className="rounded-lg bg-surface px-2.5 py-1.5">
                            <span className="text-ink/55">Worst Trade: </span>
                            <strong className="font-mono text-rose-700 dark:text-rose-400">{stats.worstTrade.toFixed(2)}%</strong>
                          </div>
                          <div className="rounded-lg bg-surface px-2.5 py-1.5">
                            <span className="text-ink/55">Avg Win / Loss: </span>
                            <strong className="font-mono text-ink">+{stats.avgWin.toFixed(2)}% / {stats.avgLoss.toFixed(2)}%</strong>
                          </div>
                          <div className="rounded-lg bg-surface px-2.5 py-1.5">
                            <span className="text-ink/55">Max Streak: </span>
                            <strong className="font-mono text-ink">{stats.maxWinStreak}W / {stats.maxLossStreak}L</strong>
                          </div>
                        </div>

                        {stats.outlierSharePct > 50 && (
                          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-900 dark:text-amber-300">
                            Outlier concentration: top 2 winning trades account for <strong>{stats.outlierSharePct.toFixed(0)}%</strong> of gross profit.
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <p className="mt-4 rounded-xl border border-ink/10 bg-surface p-3 text-xs leading-relaxed text-ink/80">
                    {result.summary}
                  </p>
                  <p className="mt-3 text-[10px] text-ink/55">{result.disclaimer}</p>
                </div>

                {/* Social Share Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/10 bg-panel p-4">
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={twitterUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/20 px-4 py-2 text-xs font-semibold text-sky-800 dark:text-sky-300 ring-1 ring-sky-500/40 transition hover:bg-sky-500/30"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Share on Twitter / X
                    </a>
                    <a
                      href={linkedInUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-500/20 px-4 py-2 text-xs font-semibold text-blue-800 dark:text-blue-300 ring-1 ring-blue-500/40 transition hover:bg-blue-500/30"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Share on LinkedIn
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(shareText);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 2000);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-ink/15 px-3.5 py-2 text-xs font-medium text-ink/80 hover:bg-ink/5"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? 'Copied' : 'Copy Summary'}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadScorecardPng(result)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-ink/15 px-3.5 py-2 text-xs font-medium text-ink/80 hover:bg-ink/5"
                    >
                      Download PNG
                    </button>
                    <Link
                      href="/studio?tab=strategies"
                      onClick={() => {
                        try {
                          sessionStorage.setItem('mathvest_scorecard_import', JSON.stringify({ name: strategyName, csv: csvText }));
                        } catch {
                          // ignore storage errors
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-ink/15 px-3.5 py-2 text-xs font-medium text-ink/80 hover:bg-ink/5"
                    >
                      Open in Studio →
                    </Link>
                  </div>
                  <Link
                    href="/studio"
                    className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
                  >
                    Verify on 10-Yr NSE Data →
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
