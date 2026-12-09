'use client';

import React, { useMemo, useState } from 'react';

export interface StrategySuggestion {
  label: string;
  insertText: string;
  kind: 'indicator' | 'execution' | 'data' | 'helper';
  detail: string;
  description: string;
}

const STRATEGY_SUGGESTIONS: StrategySuggestion[] = [
  // Technical Indicators
  {
    label: 'sma',
    insertText: 'sma(close, 20)',
    kind: 'indicator',
    detail: 'sma(series, period)',
    description: 'Simple Moving Average over N bars.',
  },
  {
    label: 'ema',
    insertText: 'ema(close, 12)',
    kind: 'indicator',
    detail: 'ema(series, period)',
    description: 'Exponential Moving Average with smoothing factor 2/(N+1).',
  },
  {
    label: 'rsi',
    insertText: 'rsi(close, 14)',
    kind: 'indicator',
    detail: 'rsi(series, period)',
    description: 'Relative Strength Index momentum oscillator (0–100).',
  },
  {
    label: 'macd',
    insertText: 'macd(close, 12, 26, 9)',
    kind: 'indicator',
    detail: 'macd(series, fast, slow, signal)',
    description: 'Moving Average Convergence Divergence & signal line.',
  },
  {
    label: 'atr',
    insertText: 'atr(high, low, close, 14)',
    kind: 'indicator',
    detail: 'atr(high, low, close, period)',
    description: 'Average True Range volatility measure.',
  },
  {
    label: 'bollinger',
    insertText: 'bollinger(close, 20, 2.0)',
    kind: 'indicator',
    detail: 'bollinger(series, period, std_dev)',
    description: 'Upper, middle, and lower Bollinger Bands.',
  },
  {
    label: 'vwap',
    insertText: 'vwap(high, low, close, volume)',
    kind: 'indicator',
    detail: 'vwap(high, low, close, volume)',
    description: 'Volume-Weighted Average Price.',
  },
  {
    label: 'supertrend',
    insertText: 'supertrend(high, low, close, 10, 3.0)',
    kind: 'indicator',
    detail: 'supertrend(high, low, close, period, multiplier)',
    description: 'Trend-following ATR-based support/resistance overlay.',
  },
  {
    label: 'zscore',
    insertText: 'zscore(close, 20)',
    kind: 'indicator',
    detail: 'zscore(series, period)',
    description: 'Rolling z-score for mean-reversion strategies.',
  },
  {
    label: 'stddev',
    insertText: 'stddev(close, 20)',
    kind: 'indicator',
    detail: 'stddev(series, period)',
    description: 'Rolling standard deviation over N bars.',
  },
  {
    label: 'roc',
    insertText: 'roc(close, 10)',
    kind: 'indicator',
    detail: 'roc(series, period)',
    description: 'Rate of Change percentage momentum.',
  },
  // Signal Helpers
  {
    label: 'cross_over',
    insertText: 'cross_over(fast, slow)',
    kind: 'helper',
    detail: 'cross_over(a, b)',
    description: 'True when series `a` crosses above series `b` on current bar.',
  },
  {
    label: 'cross_under',
    insertText: 'cross_under(fast, slow)',
    kind: 'helper',
    detail: 'cross_under(a, b)',
    description: 'True when series `a` crosses below series `b` on current bar.',
  },
  {
    label: 'param',
    insertText: 'param("lookback", 20)',
    kind: 'helper',
    detail: 'param(name, default_value)',
    description: 'Declare a tunable strategy parameter for grid/sweep tests.',
  },
  {
    label: 'on_bar',
    insertText: 'def on_bar(bar):\n    ',
    kind: 'helper',
    detail: 'def on_bar(bar):',
    description: 'Primary bar-by-bar strategy execution hook.',
  },
  {
    label: 'on_init',
    insertText: 'def on_init():\n    ',
    kind: 'helper',
    detail: 'def on_init():',
    description: 'Initialization hook called once before backtest starts.',
  },
  // Bar & Market Data
  {
    label: 'bar.close',
    insertText: 'bar.close',
    kind: 'data',
    detail: 'float',
    description: 'Current bar closing price.',
  },
  {
    label: 'bar.open',
    insertText: 'bar.open',
    kind: 'data',
    detail: 'float',
    description: 'Current bar opening price.',
  },
  {
    label: 'bar.high',
    insertText: 'bar.high',
    kind: 'data',
    detail: 'float',
    description: 'Current bar high price.',
  },
  {
    label: 'bar.low',
    insertText: 'bar.low',
    kind: 'data',
    detail: 'float',
    description: 'Current bar low price.',
  },
  {
    label: 'bar.volume',
    insertText: 'bar.volume',
    kind: 'data',
    detail: 'float',
    description: 'Current bar traded volume.',
  },
  {
    label: 'close',
    insertText: 'close',
    kind: 'data',
    detail: 'Series<float>',
    description: 'Historical close price series.',
  },
  {
    label: 'volume',
    insertText: 'volume',
    kind: 'data',
    detail: 'Series<float>',
    description: 'Historical volume series.',
  },
  // Execution & Risk
  {
    label: 'buy',
    insertText: 'buy(10)',
    kind: 'execution',
    detail: 'buy(shares)',
    description: 'Submit market buy order for N shares.',
  },
  {
    label: 'sell',
    insertText: 'sell(10)',
    kind: 'execution',
    detail: 'sell(shares)',
    description: 'Submit market sell order for N shares.',
  },
  {
    label: 'set_target_weight',
    insertText: 'set_target_weight(0.5)',
    kind: 'execution',
    detail: 'set_target_weight(weight)',
    description: 'Rebalance position to target portfolio weight (-1.0 to 1.0).',
  },
  {
    label: 'close_position',
    insertText: 'close_position()',
    kind: 'execution',
    detail: 'close_position()',
    description: 'Flatten all open exposure in the current symbol.',
  },
  {
    label: 'stop_loss',
    insertText: 'stop_loss(0.02)',
    kind: 'execution',
    detail: 'stop_loss(pct)',
    description: 'Attach percentage stop-loss exit rule (e.g. 0.02 = 2%).',
  },
  {
    label: 'take_profit',
    insertText: 'take_profit(0.05)',
    kind: 'execution',
    detail: 'take_profit(pct)',
    description: 'Attach percentage take-profit exit rule (e.g. 0.05 = 5%).',
  },
  {
    label: 'position.qty',
    insertText: 'position.qty',
    kind: 'execution',
    detail: 'float',
    description: 'Current signed share position (>0 long, <0 short, 0 flat).',
  },
  {
    label: 'portfolio.equity',
    insertText: 'portfolio.equity',
    kind: 'execution',
    detail: 'float',
    description: 'Current total portfolio equity (cash + market value).',
  },
];

const KIND_BADGE: Record<StrategySuggestion['kind'], string> = {
  indicator: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  execution: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  data: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  helper: 'bg-violet-500/15 text-violet-400 border-violet-500/30',
};

interface StrategyAutocompleteTextareaProps {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onValueChange: (nextValue: string) => void;
  placeholder?: string;
  className?: string;
  rows?: number;
}

export function StrategyAutocompleteTextarea({
  textareaRef,
  value,
  onValueChange,
  placeholder,
  className,
  rows = 20,
}: StrategyAutocompleteTextareaProps) {
  const [cursorPos, setCursorPos] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const activeToken = useMemo(() => {
    const before = value.slice(0, cursorPos);
    const match = before.match(/([a-zA-Z_][a-zA-Z0-9_.]*)$/);
    if (!match) return null;
    const token = match[1];
    if (token.length < 1) return null;
    return {
      token,
      start: cursorPos - token.length,
      end: cursorPos,
    };
  }, [value, cursorPos]);

  const matches = useMemo(() => {
    if (dismissed || !activeToken) return [];
    const q = activeToken.token.toLowerCase();
    return STRATEGY_SUGGESTIONS.filter(
      (s) => s.label.toLowerCase().startsWith(q) || s.label.toLowerCase().includes(q)
    )
      .sort((a, b) => {
        const aStarts = a.label.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.label.toLowerCase().startsWith(q) ? 0 : 1;
        return aStarts - bStarts || a.label.localeCompare(b.label);
      })
      .slice(0, 7);
  }, [activeToken, dismissed]);

  const safeIndex = matches.length > 0 ? Math.min(selectedIndex, matches.length - 1) : 0;

  const applySuggestion = (suggestion: StrategySuggestion) => {
    if (!activeToken) return;
    const next =
      value.slice(0, activeToken.start) + suggestion.insertText + value.slice(activeToken.end);
    const nextCursor = activeToken.start + suggestion.insertText.length;
    onValueChange(next);
    setDismissed(true);
    setSelectedIndex(0);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
        setCursorPos(nextCursor);
      }
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (matches.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % matches.length);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + matches.length) % matches.length);
      return;
    }
    if (e.key === 'Tab' || e.key === 'Enter') {
      e.preventDefault();
      applySuggestion(matches[safeIndex]);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      setDismissed(true);
    }
  };

  return (
    <div className="relative flex-1 flex flex-col">
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => {
          onValueChange(e.target.value);
          setCursorPos(e.target.selectionStart ?? e.target.value.length);
          setDismissed(false);
          setSelectedIndex(0);
        }}
        onClick={(e) => {
          setCursorPos((e.target as HTMLTextAreaElement).selectionStart ?? 0);
        }}
        onKeyUp={(e) => {
          if (!['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
            setCursorPos((e.target as HTMLTextAreaElement).selectionStart ?? 0);
          }
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        spellCheck={false}
        className={className}
        rows={rows}
      />

      {matches.length > 0 && activeToken && (
        <div
          className="absolute right-3 top-3 z-30 w-80 overflow-hidden rounded-xl border border-ink/15 bg-panel/95 shadow-2xl backdrop-blur-md"
          role="listbox"
          aria-label="Strategy autocomplete suggestions"
        >
          <div className="flex items-center justify-between border-b border-ink/10 bg-canvas/70 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
            <span>Autocomplete ({activeToken.token})</span>
            <span className="font-mono text-[10px]">Tab / Enter</span>
          </div>
          <div className="max-h-64 divide-y divide-ink/5 overflow-y-auto">
            {matches.map((item, idx) => {
              const active = idx === safeIndex;
              return (
                <button
                  key={item.label}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applySuggestion(item);
                  }}
                  className={`flex w-full flex-col gap-0.5 px-3 py-2 text-left transition ${
                    active ? 'bg-accent/15' : 'hover:bg-ink/[0.04]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-ink">{item.detail}</span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${KIND_BADGE[item.kind]}`}
                    >
                      {item.kind}
                    </span>
                  </div>
                  <span className="text-[11px] text-muted">{item.description}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
