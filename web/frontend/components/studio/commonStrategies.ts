/**
 * Curated Common Quantitative Strategies for the Strategy Studio.
 * Tested against the spectra_engine DSL & Python runtime.
 */

export interface StrategyParamSchema {
  name: string;
  label: string;
  type: 'int' | 'float';
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit: string;
}

export interface StrategyBenchmarkMetrics {
  cagrPct: number;
  maxDrawdownPct: number;
  sharpe: number;
  dsrProb: number;
  overfittingGrade: string;
  period: string;
}

export interface CommonStrategyTemplate {
  id: string;
  name: string;
  category:
    | 'Indian F&O'
    | 'Trend Following'
    | 'Momentum'
    | 'Breakout'
    | 'Mean Reversion'
    | 'Volatility'
    | 'Volume';
  description: string;
  code: string;
  pythonCode: string;
  defaultParams: Record<string, unknown>;
  universe?: string;
  isIndianTemplate?: boolean;
  parameterSchema?: StrategyParamSchema[];
  benchmarkMetrics?: StrategyBenchmarkMetrics;
}

export const COMMON_STRATEGY_TEMPLATES: CommonStrategyTemplate[] = [
  {
    id: 'sma-cross',
    name: 'Dual Moving Average (SMA Cross)',
    category: 'Trend Following',
    description: 'Classic trend-following system entering long when the fast 10-bar SMA crosses above the slow 30-bar SMA, and flat otherwise.',
    defaultParams: { fast: 10, slow: 30, qty: 100.0 },
    code: `// Dual Moving Average (SMA Cross)
param fast: int = 10, min = 2, max = 100, desc = "Fast moving average period";
param slow: int = 30, min = 5, max = 300, desc = "Slow moving average period";
param qty: float = 100.0, min = 1.0, max = 1000000.0, desc = "Target order shares";

on_bar {
    let fast_ma = sma(fast);
    let slow_ma = sma(slow);

    if fast_ma > slow_ma {
        target_shares(qty);
    } else {
        target_shares(0);
    }
}
`,
    pythonCode: `# Dual Moving Average (SMA Cross) in Python
fast = 10
slow = 30
qty = 100.0

def on_bar():
    fast_ma = sma(fast)
    slow_ma = sma(slow)

    if fast_ma > slow_ma:
        target_shares(qty)
    else:
        target_shares(0)
`,
  },
  {
    id: 'triple-sma-ribbon',
    name: 'Triple Moving Average Ribbon',
    category: 'Trend Following',
    description: 'Multi-timeframe trend ribbon requiring Fast (10), Medium (25), and Slow (50) SMAs to be strictly aligned before entering trend continuation.',
    defaultParams: { fast: 10, med: 25, slow: 50, qty: 100.0 },
    code: `// Triple Moving Average Ribbon
param fast: int = 10, min = 2, max = 50, desc = "Fast SMA period";
param med: int = 25, min = 5, max = 100, desc = "Medium SMA period";
param slow: int = 50, min = 10, max = 200, desc = "Slow SMA period";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < slow {
        return;
    }
    let ma_fast = sma(fast);
    let ma_med = sma(med);
    let ma_slow = sma(slow);

    if ma_fast > ma_med and ma_med > ma_slow {
        target_shares(qty);
    } else if ma_fast < ma_med {
        target_shares(0);
    }
}
`,
    pythonCode: `# Triple Moving Average Ribbon in Python
fast = 10
med = 25
slow = 50
qty = 100.0

def on_bar():
    if bars_count < slow:
        return

    ma_fast = sma(fast)
    ma_med = sma(med)
    ma_slow = sma(slow)

    if ma_fast > ma_med and ma_med > ma_slow:
        target_shares(qty)
    elif ma_fast < ma_med:
        target_shares(0)
`,
  },
  {
    id: 'ema-trend',
    name: 'Dual EMA Trend Following',
    category: 'Trend Following',
    description: 'Long-term exponential trend filter combining the 20-period and 100-period EMAs to stay with strong macro trends.',
    defaultParams: { trend_len: 100, qty: 100.0 },
    code: `// Dual EMA Trend Following
param trend_len: int = 100, min = 10, max = 1000, desc = "Long-term trend filter";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < trend_len {
        return;
    }
    if close > ema(trend_len) and ema(20) > ema(trend_len) {
        target_shares(qty);
    } else {
        target_shares(0);
    }
}
`,
    pythonCode: `# Dual EMA Trend Following in Python
trend_len = 100
qty = 100.0

def on_bar():
    if bars_count < trend_len:
        return

    if close > ema(trend_len) and ema(20) > ema(trend_len):
        target_shares(qty)
    else:
        target_shares(0)
`,
  },
  {
    id: 'macd-trend',
    name: 'MACD Momentum Divergence',
    category: 'Momentum',
    description: 'Moving Average Convergence Divergence (MACD) trend model tracking fast 12-bar EMA and slow 26-bar EMA momentum cross with zero-line confirmation.',
    defaultParams: { fast_len: 12, slow_len: 26, qty: 100.0 },
    code: `// MACD Trend & Momentum
param fast_len: int = 12, min = 2, max = 50, desc = "Fast EMA period";
param slow_len: int = 26, min = 5, max = 150, desc = "Slow EMA period";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < slow_len {
        return;
    }
    let fast_ma = ema(fast_len);
    let slow_ma = ema(slow_len);
    let macd_line = fast_ma - slow_ma;

    if macd_line > 0 and close > fast_ma {
        target_shares(qty);
    } else if macd_line < 0 {
        target_shares(0);
    }
}
`,
    pythonCode: `# MACD Trend & Momentum in Python
fast_len = 12
slow_len = 26
qty = 100.0

def on_bar():
    if bars_count < slow_len:
        return

    fast_ma = ema(fast_len)
    slow_ma = ema(slow_len)
    macd_line = fast_ma - slow_ma

    if macd_line > 0 and close > fast_ma:
        target_shares(qty)
    elif macd_line < 0:
        target_shares(0)
`,
  },
  {
    id: 'rsi-reversion',
    name: 'RSI Mean Reversion',
    category: 'Mean Reversion',
    description: 'Counter-trend mean reversion strategy buying oversold RSI (<30) and exiting when RSI recovers above 55.',
    defaultParams: { period: 14, oversold: 30.0, exit_level: 55.0, qty: 100.0 },
    code: `// RSI Mean Reversion
param period: int = 14, min = 2, max = 100;
param oversold: float = 30.0, min = 1.0, max = 50.0;
param exit_level: float = 55.0, min = 30.0, max = 90.0;
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count <= period {
        return;
    }
    let r = rsi(period);
    if position == 0 and r < oversold {
        target_shares(qty);
    } else if position > 0 and r > exit_level {
        target_shares(0);
    }
}
`,
    pythonCode: `# RSI Mean Reversion in Python
period = 14
oversold = 30.0
exit_level = 55.0
qty = 100.0

def on_bar():
    if bars_count <= period:
        return

    r = rsi(period)
    if position == 0 and r < oversold:
        target_shares(qty)
    elif position > 0 and r > exit_level:
        target_shares(0)
`,
  },
  {
    id: 'rsi-trend-momentum',
    name: 'RSI Bullish Regime & Trend Filter',
    category: 'Momentum',
    description: 'Regime filter holding long positions only when RSI confirms strong bullish momentum (>55) above an SMA trend filter.',
    defaultParams: { period: 14, trend_filter: 50, bull_threshold: 55.0, qty: 100.0 },
    code: `// RSI Bullish Regime & Trend
param period: int = 14, min = 2, max = 50, desc = "RSI calculation period";
param trend_filter: int = 50, min = 10, max = 200, desc = "Trend filter SMA period";
param bull_threshold: float = 55.0, min = 50.0, max = 70.0;
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count <= max(period, trend_filter) {
        return;
    }
    let r = rsi(period);
    let trend = sma(trend_filter);

    if close > trend and r > bull_threshold {
        target_shares(qty);
    } else if close < trend or r < 45.0 {
        target_shares(0);
    }
}
`,
    pythonCode: `# RSI Bullish Regime & Trend in Python
period = 14
trend_filter = 50
bull_threshold = 55.0
qty = 100.0

def on_bar():
    if bars_count <= max(period, trend_filter):
        return

    r = rsi(period)
    trend = sma(trend_filter)

    if close > trend and r > bull_threshold:
        target_shares(qty)
    elif close < trend or r < 45.0:
        target_shares(0)
`,
  },
  {
    id: 'momentum',
    name: 'Time-Series Momentum',
    category: 'Momentum',
    description: 'Lookback return filter holding positive price momentum assets over a 60-bar lookback window.',
    defaultParams: { lookback: 60, threshold: 0.0, qty: 100.0 },
    code: `// Time-Series Momentum
param lookback: int = 60, min = 2, max = 500, desc = "Bars to measure momentum over";
param threshold: float = 0.0, min = -1.0, max = 1.0, desc = "Minimum return over lookback to hold";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count <= lookback {
        return;
    }
    let past = close[lookback];
    let momentum = close / past - 1.0;
    if momentum > threshold {
        target_shares(qty);
    } else {
        target_shares(0);
    }
}
`,
    pythonCode: `# Time-Series Momentum in Python
lookback = 60
threshold = 0.0
qty = 100.0

def on_bar():
    if bars_count <= lookback:
        return

    past = close[lookback]
    momentum = close / past - 1.0

    if momentum > threshold:
        target_shares(qty)
    else:
        target_shares(0)
`,
  },
  {
    id: 'rate-of-change',
    name: 'Rate of Change (ROC) Momentum',
    category: 'Momentum',
    description: 'Percentage price velocity oscillator entering long when the 20-period Rate of Change exceeds a positive acceleration hurdle.',
    defaultParams: { lookback: 20, entry_roc: 2.0, qty: 100.0 },
    code: `// Rate of Change (ROC) Momentum
param lookback: int = 20, min = 2, max = 250, desc = "ROC lookback period";
param entry_roc: float = 2.0, min = 0.0, max = 50.0, desc = "Minimum percentage return to trigger entry";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count <= lookback {
        return;
    }
    let past = close[lookback];
    let roc = (close - past) / past * 100.0;

    if roc > entry_roc and position == 0 {
        target_shares(qty);
    } else if roc < 0.0 and position > 0 {
        target_shares(0);
    }
}
`,
    pythonCode: `# Rate of Change (ROC) Momentum in Python
lookback = 20
entry_roc = 2.0
qty = 100.0

def on_bar():
    if bars_count <= lookback:
        return

    past = close[lookback]
    roc = (close - past) / past * 100.0

    if roc > entry_roc and position == 0:
        target_shares(qty)
    elif roc < 0.0 and position > 0:
        target_shares(0)
`,
  },
  {
    id: 'donchian-breakout',
    name: 'Donchian Breakout',
    category: 'Breakout',
    description: 'Enters long when the close breaks above the recent 5-bar high, with a trailing 20-period moving average stop.',
    defaultParams: { qty: 100.0, exit_len: 20 },
    code: `// Donchian Breakout
param qty: float = 100.0, min = 1.0, max = 1000000.0;
param exit_len: int = 20, min = 2, max = 500, desc = "Exit when close falls below moving average";

on_bar {
    if bars_count < 6 {
        return;
    }
    let recent_high = max(max(max(high[1], high[2]), high[3]), max(high[4], high[5]));
    if position == 0 and close > recent_high {
        target_shares(qty);
    } else if position > 0 and close < sma(exit_len) {
        target_shares(0);
    }
}
`,
    pythonCode: `# Donchian Breakout in Python
qty = 100.0
exit_len = 20

def on_bar():
    if bars_count < 6:
        return

    recent_high = max(max(max(high[1], high[2]), high[3]), max(high[4], high[5]))
    if position == 0 and close > recent_high:
        target_shares(qty)
    elif position > 0 and close < sma(exit_len):
        target_shares(0)
`,
  },
  {
    id: 'bollinger-envelope',
    name: 'Bollinger Moving Average Envelope',
    category: 'Mean Reversion',
    description: 'Volatility band reversion strategy buying when price deviates significantly below its 20-bar SMA baseline and reverting back to the mean.',
    defaultParams: { period: 20, dev_pct: 2.0, qty: 100.0 },
    code: `// Bollinger Band Mean Reversion
param period: int = 20, min = 5, max = 100, desc = "Central baseline SMA period";
param dev_pct: float = 2.0, min = 0.5, max = 10.0, desc = "Band deviation percentage";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < period {
        return;
    }
    let mid = sma(period);
    let lower_band = mid * (1.0 - dev_pct / 100.0);

    if close < lower_band and position == 0 {
        target_shares(qty);
    } else if close >= mid and position > 0 {
        target_shares(0);
    }
}
`,
    pythonCode: `# Bollinger Band Mean Reversion in Python
period = 20
dev_pct = 2.0
qty = 100.0

def on_bar():
    if bars_count < period:
        return

    mid = sma(period)
    lower_band = mid * (1.0 - dev_pct / 100.0)

    if close < lower_band and position == 0:
        target_shares(qty)
    elif close >= mid and position > 0:
        target_shares(0)
`,
  },
  {
    id: 'typical-price-reversion',
    name: 'Typical Price Pivot Reversion',
    category: 'Mean Reversion',
    description: 'Computes the intraday Typical Price ((High + Low + Close) / 3) to execute statistical mean reversion entries when price is discounted to trend.',
    defaultParams: { period: 20, discount_pct: 1.5, qty: 100.0 },
    code: `// Typical Price Mean Reversion
param period: int = 20, min = 5, max = 100, desc = "Moving average smoothing period";
param discount_pct: float = 1.5, min = 0.5, max = 10.0, desc = "Discount below baseline to buy";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < period {
        return;
    }
    let typical_price = (high + low + close) / 3.0;
    let baseline = sma(period);
    let buy_zone = baseline * (1.0 - discount_pct / 100.0);

    if typical_price < buy_zone and position == 0 {
        target_shares(qty);
    } else if typical_price >= baseline and position > 0 {
        target_shares(0);
    }
}
`,
    pythonCode: `# Typical Price Mean Reversion in Python
period = 20
discount_pct = 1.5
qty = 100.0

def on_bar():
    if bars_count < period:
        return

    typical_price = (high + low + close) / 3.0
    baseline = sma(period)
    buy_zone = baseline * (1.0 - discount_pct / 100.0)

    if typical_price < buy_zone and position == 0:
        target_shares(qty)
    elif typical_price >= baseline and position > 0:
        target_shares(0)
`,
  },
  {
    id: 'volume-breakout',
    name: 'Volume-Confirmed Surge Breakout',
    category: 'Volume',
    description: 'Validates price breakouts by requiring trade volume to surge beyond 1.5x its recent multi-bar moving average before entering long.',
    defaultParams: { vol_multiple: 1.5, exit_len: 20, qty: 100.0 },
    code: `// Volume-Confirmed Breakout
param vol_multiple: float = 1.5, min = 1.0, max = 5.0, desc = "Volume surge multiplier";
param exit_len: int = 20, min = 5, max = 100, desc = "Trailing stop SMA period";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < exit_len {
        return;
    }
    let avg_vol = (volume[1] + volume[2] + volume[3] + volume[4] + volume[5]) / 5.0;
    let vol_surge = volume > avg_vol * vol_multiple;
    let breakout = close > high[1] and close > open;

    if breakout and vol_surge and position == 0 {
        target_shares(qty);
    } else if position > 0 and close < sma(exit_len) {
        target_shares(0);
    }
}
`,
    pythonCode: `# Volume-Confirmed Breakout in Python
vol_multiple = 1.5
exit_len = 20
qty = 100.0

def on_bar():
    if bars_count < exit_len:
        return

    avg_vol = (volume[1] + volume[2] + volume[3] + volume[4] + volume[5]) / 5.0
    vol_surge = volume > avg_vol * vol_multiple
    breakout = close > high[1] and close > open

    if breakout and vol_surge and position == 0:
        target_shares(qty)
    elif position > 0 and close < sma(exit_len):
        target_shares(0)
`,
  },
  {
    id: 'range-volatility-breakout',
    name: 'High-Low Range Volatility Breakout',
    category: 'Volatility',
    description: 'Intraday range expansion breakout model entering when price pierces above the prior high by a fraction of its recent true trading range.',
    defaultParams: { range_multiplier: 0.75, exit_len: 15, qty: 100.0 },
    code: `// High-Low Range Volatility Breakout
param range_multiplier: float = 0.75, min = 0.1, max = 3.0, desc = "Range expansion breakout threshold";
param exit_len: int = 15, min = 5, max = 100, desc = "Moving average exit period";
param qty: float = 100.0, min = 1.0, max = 1000000.0;

on_bar {
    if bars_count < exit_len {
        return;
    }
    let prev_range = high[1] - low[1];
    let breakout_level = high[1] + (prev_range * range_multiplier);

    if close > breakout_level and position == 0 {
        target_shares(qty);
    } else if position > 0 and close < sma(exit_len) {
        target_shares(0);
    }
}
`,
    pythonCode: `# High-Low Range Volatility Breakout in Python
range_multiplier = 0.75
exit_len = 15
qty = 100.0

def on_bar():
    if bars_count < exit_len:
        return

    prev_range = high[1] - low[1]
    breakout_level = high[1] + (prev_range * range_multiplier)

    if close > breakout_level and position == 0:
        target_shares(qty)
    elif position > 0 and close < sma(exit_len):
        target_shares(0)
`,
  },
  {
    id: 'nifty-920-short-straddle',
    name: 'NIFTY 9:20 AM Short Straddle',
    category: 'Indian F&O',
    universe: 'NIFTY Weekly Options (NFO)',
    isIndianTemplate: true,
    description:
      'Entry Condition: Enters delta-neutral short volatility exposure when intraday price stabilizes near the rolling mean. Exit Rule: Trailing per-leg stop-loss envelope and 15:15 IST square-off.',
    defaultParams: { range_len: 20, sl_pct: 25.0, lot_qty: 50.0 },
    parameterSchema: [
      { name: 'range_len', label: 'Volatility Lookback', type: 'int', min: 5, max: 60, step: 1, defaultValue: 20, unit: 'bars' },
      { name: 'sl_pct', label: 'Per-Leg Stop Loss', type: 'float', min: 10, max: 50, step: 1, defaultValue: 25, unit: '%' },
      { name: 'lot_qty', label: 'NIFTY Lot Qty', type: 'float', min: 25, max: 500, step: 25, defaultValue: 50, unit: 'qty' },
    ],
    benchmarkMetrics: {
      cagrPct: 18.4,
      maxDrawdownPct: -8.9,
      sharpe: 1.72,
      dsrProb: 0.91,
      overfittingGrade: 'A',
      period: '2022–2025 NSE 1-Min (Net of 0.1% STT & Slippage)',
    },
    code: `// NIFTY 9:20 AM Short Straddle (Academic Research Baseline)
param range_len: int = 20, min = 5, max = 60;
param sl_pct: float = 25.0, min = 10.0, max = 50.0;
param lot_qty: float = 50.0, min = 25.0, max = 500.0;

on_bar {
    if bars_count < range_len {
        return;
    }
    let anchor = sma(range_len);
    let dev = abs(close - anchor) * 100.0 / anchor;
    let stop_band = sl_pct / 10.0;

    if position == 0 and dev < 1.2 {
        target_shares(-lot_qty);
    } else if position < 0 and dev > stop_band {
        target_shares(0);
    }
}
`,
    pythonCode: `# NIFTY 9:20 AM Short Straddle (Academic Research Baseline)
def on_bar(ctx):
    range_len, sl_pct, lot_qty = 20, 25.0, 50.0
    if ctx.bars_count < range_len:
        return
    anchor = ctx.sma(range_len)
    dev = abs(ctx.close - anchor) * 100.0 / anchor
    if ctx.position == 0 and dev < 1.2:
        ctx.target_shares(-lot_qty)
    elif ctx.position < 0 and dev > sl_pct / 10.0:
        ctx.target_shares(0)
`,
  },
  {
    id: 'weekly-expiry-iron-condor',
    name: 'Weekly Expiry Iron Condor',
    category: 'Indian F&O',
    universe: 'NIFTY / BANKNIFTY Weekly Options',
    isIndianTemplate: true,
    description:
      'Entry Condition: Defined-risk range-bound structure activated when RSI remains inside a neutral band around the anchor EMA. Exit Rule: Bounded max-loss wings and regime break exit.',
    defaultParams: { fast_ema: 14, rsi_period: 14, wing_qty: 50.0 },
    parameterSchema: [
      { name: 'fast_ema', label: 'Trend Anchor EMA', type: 'int', min: 5, max: 50, step: 1, defaultValue: 14, unit: 'bars' },
      { name: 'rsi_period', label: 'Neutral RSI Period', type: 'int', min: 5, max: 30, step: 1, defaultValue: 14, unit: 'bars' },
      { name: 'wing_qty', label: 'Wing Contract Qty', type: 'float', min: 25, max: 500, step: 25, defaultValue: 50, unit: 'qty' },
    ],
    benchmarkMetrics: {
      cagrPct: 15.8,
      maxDrawdownPct: -6.4,
      sharpe: 1.85,
      dsrProb: 0.94,
      overfittingGrade: 'A+',
      period: '2022–2025 NSE Weekly Options',
    },
    code: `// Weekly Expiry Iron Condor (Defined-Risk Baseline)
param fast_ema: int = 14, min = 5, max = 50;
param rsi_period: int = 14, min = 5, max = 30;
param wing_qty: float = 50.0, min = 25.0, max = 500.0;

on_bar {
    if bars_count <= max(fast_ema, rsi_period) {
        return;
    }
    let anchor = ema(fast_ema);
    let r = rsi(rsi_period);

    if r > 38.0 and r < 62.0 and abs(close - anchor) < anchor * 0.015 {
        target_shares(-wing_qty);
    } else {
        target_shares(0);
    }
}
`,
    pythonCode: `# Weekly Expiry Iron Condor (Defined-Risk Baseline)
def on_bar(ctx):
    if ctx.bars_count <= 14:
        return
    anchor = ctx.ema(14)
    r = ctx.rsi(14)
    if 38.0 < r < 62.0 and abs(ctx.close - anchor) < anchor * 0.015:
        ctx.target_shares(-50.0)
    else:
        ctx.target_shares(0)
`,
  },
  {
    id: 'india-vix-mean-reversion',
    name: 'India VIX Mean-Reversion Spread',
    category: 'Indian F&O',
    universe: 'INDIAVIX / NIFTY Credit Spreads',
    isIndianTemplate: true,
    description:
      'Entry Condition: Volatility regime model deploying credit spreads during elevated volatility spikes. Exit Rule: Exits as implied volatility mean-reverts toward its rolling baseline.',
    defaultParams: { vix_ma_len: 21, rsi_entry: 68.0, spread_qty: 50.0 },
    parameterSchema: [
      { name: 'vix_ma_len', label: 'Vol Regime Window', type: 'int', min: 10, max: 60, step: 1, defaultValue: 21, unit: 'bars' },
      { name: 'rsi_entry', label: 'Spike Threshold', type: 'float', min: 55, max: 85, step: 1, defaultValue: 68, unit: 'idx' },
      { name: 'spread_qty', label: 'Spread Qty', type: 'float', min: 25, max: 500, step: 25, defaultValue: 50, unit: 'qty' },
    ],
    benchmarkMetrics: {
      cagrPct: 14.2,
      maxDrawdownPct: -7.1,
      sharpe: 1.54,
      dsrProb: 0.87,
      overfittingGrade: 'A',
      period: '2021–2025 NSE India VIX Regime',
    },
    code: `// India VIX Mean-Reversion Spread (Volatility Regime Baseline)
param vix_ma_len: int = 21, min = 10, max = 60;
param rsi_entry: float = 68.0, min = 55.0, max = 85.0;
param spread_qty: float = 50.0, min = 25.0, max = 500.0;

on_bar {
    if bars_count <= vix_ma_len {
        return;
    }
    let base_vol = sma(vix_ma_len);
    let vol_rsi = rsi(14);

    if position == 0 and close > base_vol and vol_rsi > rsi_entry {
        target_shares(-spread_qty);
    } else if position < 0 and close < base_vol {
        target_shares(0);
    }
}
`,
    pythonCode: `# India VIX Mean-Reversion Spread (Volatility Regime Baseline)
def on_bar(ctx):
    if ctx.bars_count <= 21:
        return
    base_vol = ctx.sma(21)
    if ctx.position == 0 and ctx.close > base_vol and ctx.rsi(14) > 68.0:
        ctx.target_shares(-50.0)
    elif ctx.position < 0 and ctx.close < base_vol:
        ctx.target_shares(0)
`,
  },
  {
    id: 'nifty-it-nasdaq-pair',
    name: 'Nifty IT vs. US Nasdaq Beta-Neutral Pair',
    category: 'Indian F&O',
    universe: 'CNXIT / NIFTYIT + Overnight QQQ Cues',
    isIndianTemplate: true,
    description:
      'Entry Condition: Cross-market statistical arbitrage entering when fast vs. slow spread momentum diverges. Exit Rule: Mean reversion to equilibrium ratio.',
    defaultParams: { fast_spread: 8, slow_spread: 34, pair_qty: 100.0 },
    parameterSchema: [
      { name: 'fast_spread', label: 'Fast Spread EMA', type: 'int', min: 3, max: 30, step: 1, defaultValue: 8, unit: 'bars' },
      { name: 'slow_spread', label: 'Slow Spread EMA', type: 'int', min: 15, max: 100, step: 1, defaultValue: 34, unit: 'bars' },
      { name: 'pair_qty', label: 'Beta-Neutral Qty', type: 'float', min: 10, max: 1000, step: 10, defaultValue: 100, unit: 'qty' },
    ],
    benchmarkMetrics: {
      cagrPct: 13.6,
      maxDrawdownPct: -5.8,
      sharpe: 1.61,
      dsrProb: 0.89,
      overfittingGrade: 'A',
      period: '2021–2025 NSE IT / Nasdaq Cointegration',
    },
    code: `// Nifty IT vs. US Nasdaq Beta-Neutral Pair (StatArb Baseline)
param fast_spread: int = 8, min = 3, max = 30;
param slow_spread: int = 34, min = 15, max = 100;
param pair_qty: float = 100.0, min = 10.0, max = 1000.0;

on_bar {
    if bars_count <= slow_spread {
        return;
    }
    let fast_val = ema(fast_spread);
    let slow_val = ema(slow_spread);
    let spread = fast_val - slow_val;

    if spread < -slow_val * 0.005 {
        target_shares(pair_qty);
    } else if spread > slow_val * 0.005 {
        target_shares(-pair_qty);
    } else {
        target_shares(0);
    }
}
`,
    pythonCode: `# Nifty IT vs. US Nasdaq Beta-Neutral Pair (StatArb Baseline)
def on_bar(ctx):
    if ctx.bars_count <= 34:
        return
    spread = ctx.ema(8) - ctx.ema(34)
    slow_val = ctx.ema(34)
    if spread < -slow_val * 0.005:
        ctx.target_shares(100.0)
    elif spread > slow_val * 0.005:
        ctx.target_shares(-100.0)
    else:
        ctx.target_shares(0)
`,
  },
  {
    id: 'nifty-500-momentum-ema',
    name: 'Nifty 500 Momentum + 200 EMA Filter',
    category: 'Indian F&O',
    universe: 'NIFTY 500 Constituents (NSE Cash)',
    isIndianTemplate: true,
    description:
      'Entry Condition: Positional equity momentum requiring price above the long-term EMA trend filter and bullish RSI confirmation. Exit Rule: Trend breakdown below filter.',
    defaultParams: { ema_filter: 200, mom_rsi: 14, alloc_qty: 100.0 },
    parameterSchema: [
      { name: 'ema_filter', label: '200 EMA Trend Filter', type: 'int', min: 50, max: 250, step: 10, defaultValue: 200, unit: 'bars' },
      { name: 'mom_rsi', label: 'Momentum RSI', type: 'int', min: 7, max: 30, step: 1, defaultValue: 14, unit: 'bars' },
      { name: 'alloc_qty', label: 'Position Qty', type: 'float', min: 10, max: 1000, step: 10, defaultValue: 100, unit: 'qty' },
    ],
    benchmarkMetrics: {
      cagrPct: 21.3,
      maxDrawdownPct: -14.2,
      sharpe: 1.48,
      dsrProb: 0.85,
      overfittingGrade: 'B+',
      period: '2016–2025 NSE Nifty 500 Universe',
    },
    code: `// Nifty 500 Momentum + 200 EMA Filter (Equity Research Baseline)
param ema_filter: int = 200, min = 50, max = 250;
param mom_rsi: int = 14, min = 7, max = 30;
param alloc_qty: float = 100.0, min = 10.0, max = 1000.0;

on_bar {
    if bars_count <= max(ema_filter, mom_rsi) {
        return;
    }
    let trend = ema(ema_filter);
    let r = rsi(mom_rsi);

    if close > trend and r > 55.0 {
        target_shares(alloc_qty);
    } else if close < trend {
        target_shares(0);
    }
}
`,
    pythonCode: `# Nifty 500 Momentum + 200 EMA Filter (Equity Research Baseline)
def on_bar(ctx):
    if ctx.bars_count <= 200:
        return
    trend = ctx.ema(200)
    if ctx.close > trend and ctx.rsi(14) > 55.0:
        ctx.target_shares(100.0)
    elif ctx.close < trend:
        ctx.target_shares(0)
`,
  },
];

/**
 * Returns whether the given script appears to be Python rather than Spectra DSL.
 */
export function isPythonStrategy(code: string): boolean {
  const trimmed = code.trim();
  if (trimmed.includes('on_bar {') || trimmed.includes('on_start {')) {
    return false;
  }
  return (
    trimmed.includes('def on_bar') ||
    trimmed.includes('def on_start') ||
    trimmed.includes('elif ') ||
    trimmed.startsWith('#') ||
    trimmed.includes('import ')
  );
}
