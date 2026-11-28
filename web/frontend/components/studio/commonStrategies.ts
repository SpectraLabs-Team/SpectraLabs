/**
 * Curated Common Quantitative Strategies for the Strategy Studio.
 * Tested against the spectra_engine DSL & Python runtime.
 */

export interface CommonStrategyTemplate {
  id: string;
  name: string;
  category: 'Trend Following' | 'Momentum' | 'Breakout' | 'Mean Reversion' | 'Volatility' | 'Volume';
  description: string;
  code: string;
  pythonCode: string;
  defaultParams: Record<string, unknown>;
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
