'use client';

import React, { useState } from 'react';
import Link from 'next/link';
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
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Nav */}
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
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
            <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-tight text-white">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500 text-xs font-black text-slate-950">
              SL
            </span>
            MathVest
          </Link>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-300 sm:inline-block">
              Free Public Strategy X-Ray
            </span>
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
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Deflated Sharpe Ratio (DSR) · PBO · MinTRL
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Is Your Backtest Real Alpha or Curve-Fitted?
          </h1>
          <p className="mt-3 text-sm text-slate-400">
            Drop your TradingView PineScript, AmiBroker, Zerodha Kite, or CSV trade log below for an instant
            mathematical overfitting audit — no signup required.
          </p>
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-12">
          {/* Left: Upload & Controls */}
          <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/60 p-6 lg:col-span-5">
            <div>
              <label className="block text-xs font-medium text-slate-300">Strategy Name</label>
              <input
                type="text"
                value={strategyName}
                onChange={(e) => setStrategyName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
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
                dragging ? 'border-cyan-400 bg-cyan-500/10' : 'border-slate-700 bg-slate-950/60 hover:border-slate-500'
              }`}
            >
              <Upload className="h-6 w-6 text-cyan-400" />
              <span className="mt-2 text-xs font-semibold text-white">Drop CSV Trade Log or Click to Browse</span>
              <span className="mt-1 text-[11px] text-slate-400">Supports PineScript, AmiBroker, Kite &amp; raw returns</span>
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
                <span className="font-medium text-slate-300">Parameter Trials Tested</span>
                <span className="font-mono font-bold text-cyan-400">{trials} combinations</span>
              </div>
              <input
                type="range"
                min={1}
                max={300}
                value={trials}
                onChange={(e) => setTrials(Number(e.target.value))}
                className="mt-2 w-full accent-cyan-400"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Higher parameter search counts require stronger Sharpe to avoid false-positive overfitting.
              </p>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300">Trade Log CSV</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStrategyName('NIFTY Institutional Momentum');
                      setCsvText(SAMPLE_GOOD_CSV);
                      setTrials(3);
                      void runAnalysis(SAMPLE_GOOD_CSV, 3, 'NIFTY Institutional Momentum');
                    }}
                    className="text-[11px] font-medium text-emerald-400 hover:underline"
                  >
                    Load Grade A+ Sample
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStrategyName('Curve-Fitted 5m Scalper');
                      setCsvText(SAMPLE_OVERFIT_CSV);
                      setTrials(200);
                      void runAnalysis(SAMPLE_OVERFIT_CSV, 200, 'Curve-Fitted 5m Scalper');
                    }}
                    className="text-[11px] font-medium text-rose-400 hover:underline"
                  >
                    Load Grade F Sample
                  </button>
                </div>
              </div>
              <textarea
                rows={5}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-[11px] text-slate-300 focus:border-cyan-500 focus:outline-none"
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
              <div className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/40 p-8 text-center">
                <FileSpreadsheet className="h-12 w-12 text-slate-600" />
                <h2 className="mt-4 text-lg font-semibold text-slate-200">
                  Ready to Audit Your Strategy
                </h2>
                <p className="mt-2 max-w-md text-xs text-slate-400">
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
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-400">
                        <Award className="h-4 w-4" />
                        MathVest Strategy X-Ray
                      </div>
                      <h2 className="mt-1 text-xl font-bold text-white">{result.strategy_name}</h2>
                      <p className="mt-0.5 text-xs text-slate-400">{result.verdict}</p>
                    </div>
                    <div
                      className={`flex h-20 w-20 flex-col items-center justify-center rounded-2xl bg-gradient-to-br shadow-lg ${gradeBadgeStyle(result.grade)}`}
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">Grade</span>
                      <span className="text-3xl font-black">{result.grade}</span>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <div className="text-[11px] text-slate-400">Deflated Sharpe (DSR)</div>
                      <div className="mt-1 font-mono text-lg font-bold text-cyan-300">
                        {(result.dsr_probability * 100).toFixed(1)}%
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <div className="text-[11px] text-slate-400">Overfit Risk (PBO)</div>
                      <div className="mt-1 font-mono text-lg font-bold text-amber-300">
                        {(result.pbo_estimate * 100).toFixed(1)}%
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <div className="text-[11px] text-slate-400">Annualized Sharpe</div>
                      <div className="mt-1 font-mono text-lg font-bold text-white">
                        {result.annualized_sharpe.toFixed(2)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <div className="text-[11px] text-slate-400">Min Track Record</div>
                      <div className="mt-1 font-mono text-lg font-bold text-white">
                        {result.min_track_record_length >= 9999 ? '∞' : `${Math.ceil(result.min_track_record_length)} trades`}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-3 text-xs">
                    <div className="rounded-lg bg-slate-950/50 px-3 py-2">
                      <span className="text-slate-400">Win Rate: </span>
                      <strong className="text-white">{result.win_rate_pct.toFixed(1)}%</strong>
                    </div>
                    <div className="rounded-lg bg-slate-950/50 px-3 py-2">
                      <span className="text-slate-400">Profit Factor: </span>
                      <strong className="text-white">{result.profit_factor.toFixed(2)}</strong>
                    </div>
                    <div className="rounded-lg bg-slate-950/50 px-3 py-2">
                      <span className="text-slate-400">Max DD: </span>
                      <strong className="text-rose-400">{result.max_drawdown_pct.toFixed(2)}%</strong>
                    </div>
                  </div>

                  <p className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs leading-relaxed text-slate-300">
                    {result.summary}
                  </p>
                  <p className="mt-3 text-[10px] text-slate-500">{result.disclaimer}</p>
                </div>

                {/* Social Share Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={twitterUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/20 px-4 py-2 text-xs font-semibold text-sky-300 ring-1 ring-sky-500/40 transition hover:bg-sky-500/30"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Share on Twitter / X
                    </a>
                    <a
                      href={linkedInUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-500/20 px-4 py-2 text-xs font-semibold text-blue-300 ring-1 ring-blue-500/40 transition hover:bg-blue-500/30"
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
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? 'Copied' : 'Copy Summary'}
                    </button>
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
