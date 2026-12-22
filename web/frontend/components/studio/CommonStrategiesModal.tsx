'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, BookOpen, Check, Copy, FileCode2, Plus, Sliders, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { COMMON_STRATEGY_TEMPLATES, type CommonStrategyTemplate } from './commonStrategies';

interface CommonStrategiesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTemplate: (template: CommonStrategyTemplate, mode: 'load' | 'create') => void;
}

const CATEGORIES = ['All', 'Indian F&O', 'Trend Following', 'Momentum', 'Mean Reversion', 'Volatility', 'Breakout', 'Volume'] as const;

export function CommonStrategiesModal({
  isOpen,
  onClose,
  onSelectTemplate,
}: CommonStrategiesModalProps) {
  const [category, setCategory] = useState<string>('All');
  const [selected, setSelected] = useState<CommonStrategyTemplate>(
    COMMON_STRATEGY_TEMPLATES.find((t) => t.isIndianTemplate) ?? COMMON_STRATEGY_TEMPLATES[0],
  );
  const [language, setLanguage] = useState<'python' | 'dsl'>('dsl');
  const [paramOverrides, setParamOverrides] = useState<Record<string, number>>({});
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(() => {
    if (category === 'All') return COMMON_STRATEGY_TEMPLATES;
    return COMMON_STRATEGY_TEMPLATES.filter((t) => t.category === category);
  }, [category]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeParams: Record<string, unknown> = {
    ...selected.defaultParams,
    ...paramOverrides,
  };

  const isCustomized = selected.parameterSchema?.some((p) => {
    const cur = paramOverrides[p.name];
    return cur !== undefined && Math.abs(cur - p.defaultValue) > 1e-6;
  }) ?? false;

  const handleSelect = (strat: CommonStrategyTemplate) => {
    setSelected(strat);
    setParamOverrides({});
  };

  const rawCode = language === 'python' && selected.pythonCode ? selected.pythonCode : selected.code;
  const syncedCode = Object.entries(paramOverrides).reduce((acc, [key, val]) => {
    const dslRe = new RegExp(`(param\\s+${key}\\s*:\\s*\\w+\\s*=\\s*)([0-9.-]+)`, 'g');
    const pyRe = new RegExp(`(^|\\n)(\\s*${key}\\s*=\\s*)([0-9.-]+)`, 'g');
    let next = acc.replace(dslRe, `$1${val}`).replace(pyRe, `$1$2${val}`);
    const tupleRe = new RegExp(`(^|\\n)(\\s*[a-zA-Z0-9_, \\t]*\\b${key}\\b[a-zA-Z0-9_, \\t]*\\s*=\\s*)([0-9., \\t-]+)`, 'g');
    next = next.replace(tupleRe, (full, prefix, lhs, rhs) => {
      const keys = lhs.replace(/\s*=\s*$/, '').split(',').map((k: string) => k.trim());
      const vals = rhs.split(',').map((v: string) => v.trim());
      const idx = keys.indexOf(key);
      if (idx !== -1 && idx < vals.length) {
        vals[idx] = String(val);
        return `${prefix}${lhs}${vals.join(', ')}`;
      }
      return full;
    });
    return next;
  }, rawCode);
  const displayCode =
    language === 'python' && isCustomized && syncedCode === rawCode
      ? `# Customized: ${Object.entries(paramOverrides).map(([k, v]) => `${k}=${v}`).join(', ')}\n${syncedCode}`
      : syncedCode;

  const handleCopy = () => {
    navigator.clipboard.writeText(displayCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleApply = (mode: 'load' | 'create') => {
    const templateToApply: CommonStrategyTemplate = {
      ...selected,
      code: displayCode,
      defaultParams: activeParams,
    };
    onSelectTemplate(templateToApply, mode);
    onClose();
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/50"
        />

        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="common-strategies-title"
          initial={{ opacity: 1, scale: 0.97, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="relative z-10 flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-zinc-950 shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-ink/[0.08] px-6 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-900/10 text-emerald-900 dark:text-emerald-400">
                <BookOpen className="h-5 w-5" />
              </div>
              <div>
                <h2 id="common-strategies-title" className="text-base font-bold text-ink">
                  Strategy Templates &amp; 1-Click Cloner
                </h2>
                <p className="text-xs text-ink/50">
                  Battle-tested Indian F&amp;O &amp; quantitative research baselines in Python and Spectra&apos;s Restricted Safe DSL.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded-lg p-1.5 text-ink/60 transition hover:bg-ink/[0.06] hover:text-ink"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Category Filter Bar */}
          <div className="flex flex-wrap gap-1.5 border-b border-ink/[0.06] bg-canvas/40 px-6 py-2.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  category === cat
                    ? 'bg-emerald-900 text-white shadow-sm'
                    : 'bg-ink/[0.05] text-ink/60 hover:bg-ink/[0.1] hover:text-ink'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Body */}
          <div className="grid flex-1 grid-cols-1 overflow-y-auto md:overflow-hidden md:grid-cols-5">
            {/* Strategy List (2 cols) */}
            <div className="max-h-[180px] md:max-h-none space-y-2 overflow-y-auto border-b border-ink/[0.08] md:border-b-0 md:border-r bg-canvas/30 p-4 md:col-span-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink/70">
                Templates ({filtered.length})
              </span>
              <div className="mt-2 space-y-2">
                {filtered.map((strat) => {
                  const isSelected = selected.id === strat.id;
                  return (
                    <button
                      key={strat.id}
                      type="button"
                      onClick={() => handleSelect(strat)}
                      className={`flex w-full flex-col items-start rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? 'border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/40 ring-1 ring-emerald-900/30 shadow-sm'
                          : 'border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel/60 shadow-sm hover:border-emerald-900/30 hover:bg-ink/[0.02]'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            strat.isIndianTemplate
                              ? 'bg-sky-100 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300'
                              : 'bg-ink/[0.06] text-ink/60'
                          }`}
                        >
                          {strat.category}
                        </span>
                        {strat.benchmarkMetrics && (
                          <span className="rounded bg-emerald-100 dark:bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900 dark:text-emerald-300">
                            Grade {strat.benchmarkMetrics.overfittingGrade}
                          </span>
                        )}
                        {isSelected && <Sparkles className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" />}
                      </div>
                      <span className="mt-1.5 text-xs font-semibold text-ink">{strat.name}</span>
                      <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-ink/60">
                        {strat.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Code & Details View (3 cols) */}
            <div className="flex flex-col overflow-y-auto p-5 md:col-span-3">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-ink">{selected.name}</h3>
                    {selected.universe && (
                      <span className="text-[11px] font-medium text-sky-700 dark:text-sky-400">{selected.universe}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {selected.pythonCode && (
                      <div className="flex items-center rounded-lg border border-ink/10 bg-canvas/60 p-0.5 text-[11px] font-medium">
                        <button
                          type="button"
                          onClick={() => setLanguage('python')}
                          className={`rounded px-2.5 py-0.5 transition ${
                            language === 'python'
                              ? 'bg-emerald-900 text-white shadow-sm'
                              : 'text-ink/60 hover:text-ink'
                          }`}
                        >
                          Python
                        </button>
                        <button
                          type="button"
                          onClick={() => setLanguage('dsl')}
                          className={`rounded px-2.5 py-0.5 transition ${
                            language === 'dsl'
                              ? 'bg-emerald-900 text-white shadow-sm'
                              : 'text-ink/60 hover:text-ink'
                          }`}
                        >
                          DSL
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border border-ink/10 bg-canvas/60 px-2.5 py-1 text-[11px] font-medium text-ink/70 transition hover:bg-ink/[0.05]"
                    >
                      {copied ? <Check className="h-3 w-3 text-profit" /> : <Copy className="h-3 w-3" />}
                      {copied ? 'Copied' : 'Copy Code'}
                    </button>
                  </div>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-ink/65">{selected.description}</p>
              </div>

              {/* Benchmark Metrics Strip */}
              {selected.benchmarkMetrics && (
                <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-panel p-2.5 text-center shadow-sm tabular-nums">
                  <div>
                    <div className="text-[10px] text-ink/65">3Y CAGR</div>
                    <div className="text-xs font-bold text-emerald-800 dark:text-emerald-400">+{selected.benchmarkMetrics.cagrPct}%</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-ink/65">Max Drawdown</div>
                    <div className="text-xs font-bold text-rose-400">{selected.benchmarkMetrics.maxDrawdownPct}%</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-ink/50">Sharpe Ratio</div>
                    <div className="text-xs font-bold text-ink">{selected.benchmarkMetrics.sharpe}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-ink/50">DSR / Grade</div>
                    <div className="text-xs font-bold text-sky-700 dark:text-sky-400">
                      {(selected.benchmarkMetrics.dsrProb * 100).toFixed(0)}% ({selected.benchmarkMetrics.overfittingGrade})
                    </div>
                  </div>
                </div>
              )}

              {/* Interactive Parameter Sliders (SEBI Mandatory Customization) */}
              {selected.parameterSchema && selected.parameterSchema.length > 0 && (
                <div className="mt-3 rounded-xl border border-[#DDE5DF] dark:border-ink/15 bg-white dark:bg-panel p-3 shadow-sm">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink/80">
                      <Sliders className="h-3.5 w-3.5 text-emerald-900 dark:text-emerald-400" />
                      Customize Baseline Parameters
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        isCustomized
                          ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-900 dark:text-emerald-300'
                          : 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {isCustomized ? 'SEBI Customized' : 'Baseline Defaults'}
                    </span>
                  </div>
                  <div className="grid gap-2.5 gap-x-4 sm:grid-cols-3">
                    {selected.parameterSchema.map((p) => {
                      const val = paramOverrides[p.name] ?? p.defaultValue;
                      return (
                        <div key={p.name} className="flex flex-col justify-between space-y-1">
                          <div className="flex min-h-[32px] items-start justify-between gap-2 text-[10.5px]">
                            <span className="text-ink/70">{p.label}</span>
                            <span className="shrink-0 whitespace-nowrap font-mono font-semibold text-emerald-900 dark:text-emerald-400">
                              {val} {p.unit}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={p.min}
                            max={p.max}
                            step={p.step}
                            value={val}
                            onChange={(e) =>
                              setParamOverrides((prev) => ({
                                ...prev,
                                [p.name]: Number(e.target.value),
                              }))
                            }
                            className="w-full accent-emerald-900"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Code Preview */}
              <div className="mt-3 min-h-[160px] shrink-0 overflow-hidden rounded-xl border border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel">
                <div className="flex items-center justify-between border-b border-[#DDE5DF] dark:border-ink/10 bg-white dark:bg-panel px-3 py-1.5 text-[10.5px] font-mono text-ink/60">
                  <span>{selected.id}.{language === 'python' && selected.pythonCode ? 'py' : 'dsl'}</span>
                  <span>{language === 'python' && selected.pythonCode ? 'Python Safe Strategy' : 'Spectra Restricted DSL'}</span>
                </div>
                <pre className="max-h-48 overflow-y-auto p-3 font-mono text-xs leading-relaxed text-ink/80 selection:bg-emerald-900/20">
                  <code>{displayCode}</code>
                </pre>
              </div>

              {/* SEBI Academic Baseline Disclaimer */}
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-[10.5px] text-amber-900 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Strategy templates are open academic and research baselines provided for quantitative modeling
                  purposes only. MathVest does not provide investment advice.
                </span>
              </div>

              {/* Actions */}
              <div className="mt-4 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => handleApply('load')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-ink/15 px-3.5 py-2 text-xs font-semibold text-ink/80 transition hover:bg-ink/[0.05] hover:text-ink"
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  Load into Current Editor
                </button>
                <button
                  type="button"
                  onClick={() => handleApply('create')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-transparent bg-emerald-900 px-4 py-2 text-xs font-bold text-white shadow-glow transition hover:brightness-110 active:scale-95"
                >
                  <Plus className="h-3.5 w-3.5" />
                  1-Click Clone to Studio
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
