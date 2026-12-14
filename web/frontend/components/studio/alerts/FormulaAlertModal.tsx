'use client';

import React, { useState } from 'react';
import {
  X,
  Bell,
  Code2,
  TrendingUp,
  TrendingDown,
  Percent,
  Play,
  CheckCircle,
  AlertTriangle,
  Loader2,
  Send,
} from 'lucide-react';

interface FormulaAlertModalProps {
  open: boolean;
  onClose: () => void;
  onRuleCreated?: (rule: any) => void;
  initialRule?: any;
}

const FORMULA_PRESETS = [
  { label: 'RSI(14) > 70 Overbought', formula: 'RSI(close, 14) > 70' },
  { label: 'RSI(14) < 30 Oversold', formula: 'RSI(close, 14) < 30' },
  { label: 'Bullish Golden Cross', formula: 'EMA(50) > EMA(200) AND CLOSE > EMA(50)' },
  { label: 'Volume Surge Breakout', formula: 'VOLUME > 2.0 * SMA(VOLUME, 20) AND CLOSE > HIGH_PREV' },
];

export function FormulaAlertModal({
  open,
  onClose,
  onRuleCreated,
  initialRule,
}: FormulaAlertModalProps) {
  const [name, setName] = useState(initialRule?.name || '');
  const [conditionType, setConditionType] = useState(initialRule?.condition_type || 'formula');
  const [symbol, setSymbol] = useState(initialRule?.symbol || 'NIFTY');
  const [formula, setFormula] = useState(initialRule?.formula || 'RSI(close, 14) > 70');
  const [targetPrice, setTargetPrice] = useState<string>(initialRule?.target_price?.toString() || '25000');
  const [baselinePrice, setBaselinePrice] = useState<string>(initialRule?.baseline_price?.toString() || '24500');
  const [pctThreshold, setPctThreshold] = useState<string>(
    initialRule?.pct_threshold ? (initialRule.pct_threshold * 100).toString() : '5'
  );
  const [frequency, setFrequency] = useState(initialRule?.frequency || 'repeating');
  const [minInterval, setMinInterval] = useState(initialRule?.min_interval_seconds?.toString() || '86400');

  const [testing, setTesting] = useState(false);
  const [dryRunResult, setDryRunResult] = useState<{
    satisfied?: boolean;
    trigger_value?: number;
    latest_price?: number;
    message?: string;
    evaluated_bars_count?: number;
    error?: string;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (!open) return null;

  async function handleDryRun() {
    setTesting(true);
    setDryRunResult(null);
    try {
      const payload: any = {
        condition_type: conditionType,
        symbol: symbol.trim().toUpperCase(),
      };
      if (conditionType === 'formula') {
        payload.formula = formula;
      } else if (conditionType === 'price_above' || conditionType === 'price_below') {
        payload.target_price = parseFloat(targetPrice);
      } else if (conditionType === 'percent_move') {
        payload.baseline_price = parseFloat(baselinePrice);
        payload.pct_threshold = parseFloat(pctThreshold) / 100.0;
      }

      const res = await fetch('/api/v1/alerts/rules/dry-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setDryRunResult({ error: data.message || 'Dry run evaluation failed.' });
      } else {
        setDryRunResult(data);
      }
    } catch (err: any) {
      setDryRunResult({ error: err.message || 'Network error during dry run.' });
    } finally {
      setTesting(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setSaveError('Please enter an alert rule name.');
      return;
    }
    setSaving(true);
    setSaveError(null);

    try {
      const payload: any = {
        name: name.trim(),
        condition_type: conditionType,
        symbol: symbol.trim().toUpperCase(),
        frequency,
        min_interval_seconds: parseInt(minInterval, 10),
      };

      if (conditionType === 'formula') {
        payload.formula = formula.trim();
      } else if (conditionType === 'price_above' || conditionType === 'price_below') {
        payload.target_price = parseFloat(targetPrice);
      } else if (conditionType === 'percent_move') {
        payload.baseline_price = parseFloat(baselinePrice);
        payload.pct_threshold = parseFloat(pctThreshold) / 100.0;
      }

      const res = await fetch('/api/v1/alerts/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setSaveError(data.message || 'Failed to create alert rule.');
      } else {
        if (onRuleCreated) onRuleCreated(data);
        onClose();
      }
    } catch (err: any) {
      setSaveError(err.message || 'Network error.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-2xl rounded-2xl border border-border bg-card shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-foreground">
                {initialRule ? 'Edit Alert Rule' : 'New Market & Formula Alert'}
              </h2>
              <p className="text-xs text-muted-foreground">
                Automated scheduled scanner with WASM formula evaluation and multi-channel dispatch
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-5">
          {saveError && (
            <div className="flex items-center gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive border border-destructive/20">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{saveError}</span>
            </div>
          )}

          {/* Alert Name & Symbol */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Rule Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. NIFTY Bullish Golden Cross"
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Symbol / Universe
              </label>
              <input
                type="text"
                required
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                placeholder="NIFTY, TCS, RELIANCE"
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 uppercase"
              />
            </div>
          </div>

          {/* Condition Type Tabs */}
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Condition Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setConditionType('formula')}
                className={`flex items-center justify-center gap-2 rounded-xl border p-2.5 text-xs font-medium transition-all ${
                  conditionType === 'formula'
                    ? 'border-primary bg-primary/10 text-primary shadow-sm'
                    : 'border-border bg-background text-muted-foreground hover:bg-muted'
                }`}
              >
                <Code2 className="h-4 w-4" />
                Custom Formula
              </button>
              <button
                type="button"
                onClick={() => setConditionType('price_above')}
                className={`flex items-center justify-center gap-2 rounded-xl border p-2.5 text-xs font-medium transition-all ${
                  conditionType === 'price_above'
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 shadow-sm'
                    : 'border-border bg-background text-muted-foreground hover:bg-muted'
                }`}
              >
                <TrendingUp className="h-4 w-4" />
                Price Above
              </button>
              <button
                type="button"
                onClick={() => setConditionType('price_below')}
                className={`flex items-center justify-center gap-2 rounded-xl border p-2.5 text-xs font-medium transition-all ${
                  conditionType === 'price_below'
                    ? 'border-amber-500 bg-amber-500/10 text-amber-600 shadow-sm'
                    : 'border-border bg-background text-muted-foreground hover:bg-muted'
                }`}
              >
                <TrendingDown className="h-4 w-4" />
                Price Below
              </button>
              <button
                type="button"
                onClick={() => setConditionType('percent_move')}
                className={`flex items-center justify-center gap-2 rounded-xl border p-2.5 text-xs font-medium transition-all ${
                  conditionType === 'percent_move'
                    ? 'border-indigo-500 bg-indigo-500/10 text-indigo-600 shadow-sm'
                    : 'border-border bg-background text-muted-foreground hover:bg-muted'
                }`}
              >
                <Percent className="h-4 w-4" />
                Percent Move
              </button>
            </div>
          </div>

          {/* Condition-specific Inputs */}
          {conditionType === 'formula' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Indicator Formula Expression
                </label>
                <span className="text-[11px] text-muted-foreground">Triggers when evaluated result &gt; 0.0</span>
              </div>
              <textarea
                rows={3}
                required
                value={formula}
                onChange={(e) => setFormula(e.target.value)}
                placeholder="e.g. RSI(close, 14) > 70 AND close > EMA(close, 200)"
                className="w-full rounded-xl border border-border bg-background p-3 font-mono text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 resize-none"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {FORMULA_PRESETS.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setFormula(p.formula)}
                    className="rounded-lg border border-border bg-muted/40 px-2 py-1 text-[11px] text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors"
                  >
                    + {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {(conditionType === 'price_above' || conditionType === 'price_below') && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Target Threshold Price (₹)
              </label>
              <input
                type="number"
                step="any"
                required
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                placeholder="25000"
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>
          )}

          {conditionType === 'percent_move' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Baseline Price (₹)
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={baselinePrice}
                  onChange={(e) => setBaselinePrice(e.target.value)}
                  placeholder="24500"
                  className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Move Threshold (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={pctThreshold}
                  onChange={(e) => setPctThreshold(e.target.value)}
                  placeholder="5.0"
                  className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>
          )}

          {/* Frequency & Minimum Interval */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Frequency Policy
              </label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="repeating">Repeating (Periodic Evaluator)</option>
                <option value="once_only">Once Only (Disarm on Trigger)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Schedule &amp; Min Interval
              </label>
              <select
                value={minInterval}
                onChange={(e) => setMinInterval(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="86400">End of Day (3:45 PM IST Close)</option>
                <option value="3600">Hourly (3600 seconds)</option>
                <option value="900">15-Minute Candle Close</option>
              </select>
            </div>
          </div>

          {/* Dispatch Channels Indicator */}
          <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Enabled Notification Channels
            </span>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-primary/10 text-primary px-2.5 py-1 font-medium">
                <Bell className="h-3.5 w-3.5" /> In-App Bell Drawer
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 px-2.5 py-1 font-medium">
                <Send className="h-3.5 w-3.5" /> Telegram Bot
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500/10 text-indigo-600 px-2.5 py-1 font-medium">
                Desktop Floating Toast
              </span>
            </div>
          </div>

          {/* Dry Run Simulation Box */}
          <div className="rounded-xl border border-border bg-background p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                  Dry-Run Simulation Test
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  Verify formula validity against recent market closing candles
                </p>
              </div>
              <button
                type="button"
                disabled={testing}
                onClick={handleDryRun}
                className="flex items-center gap-2 rounded-xl bg-secondary px-3.5 py-1.5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 transition-colors disabled:opacity-50"
              >
                {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                Run Test
              </button>
            </div>

            {dryRunResult && (
              <div
                className={`rounded-lg p-3 text-xs border ${
                  dryRunResult.error
                    ? 'border-destructive/30 bg-destructive/10 text-destructive'
                    : dryRunResult.satisfied
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-700'
                }`}
              >
                {dryRunResult.error ? (
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{dryRunResult.error}</span>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between font-semibold">
                      <span className="flex items-center gap-1.5">
                        {dryRunResult.satisfied ? (
                          <CheckCircle className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 text-amber-600" />
                        )}
                        {dryRunResult.satisfied ? 'Condition Met (Would Trigger)' : 'Condition Not Met'}
                      </span>
                      {dryRunResult.latest_price && (
                        <span>Latest Close: ₹{dryRunResult.latest_price.toFixed(2)}</span>
                      )}
                    </div>
                    <p className="text-muted-foreground text-[11px]">{dryRunResult.message}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-muted-foreground hover:bg-muted transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors shadow-sm disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {initialRule ? 'Save Changes' : 'Activate Alert Rule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
