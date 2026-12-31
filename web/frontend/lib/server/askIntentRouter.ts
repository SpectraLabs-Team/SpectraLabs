/**
 * Deterministic Intent Router & Zero-Gemini Direct Response Builders for Ask MathVest.
 *
 * Architectural contract:
 * - Simple factual, quantitative, portfolio, news, and educational queries are answered
 *   directly from backend services without invoking Gemini.
 * - Gemini is reserved strictly for natural-language synthesis on complex research or
 *   optional market-movement interpretation.
 * - Never recalculate or override metrics computed by quantMarketMath.ts or marketIntelligence.ts.
 */

import type { CatalystEvidence, StructuredQuote } from './marketIntelligence';
import type { PortfolioEvidence } from './portfolioEvidence';

export type AskIntent =
  | 'quote_lookup'
  | 'historical_return'
  | 'quantitative_calc'
  | 'comparison'
  | 'portfolio_analysis'
  | 'risk_analysis'
  | 'news_retrieval'
  | 'educational'
  | 'movement_explanation'
  | 'complex_research';

export interface AskIntentPlan {
  intent: AskIntent;
  needsGemini: boolean;
  needsMarketData: boolean;
  needsNews: boolean;
  needsPortfolio: boolean;
  stages: string[];
}

const QUOTE_RE = /\b(current price|trading at|spot price|last price|quote|price of|what is .* price|today'?s .*change|percentage change|percent change|intraday high|intraday low|day'?s range|trading volume|how much volume|market cap)\b/i;
const HIST_RE = /\b(historical return|5[- ]?day return|5d return|weekly return|past week|past month|history|historical price|previous close)\b/i;
const QUANT_RE = /\b(relative volume|relvol|volatility|vol of|30[- ]?day vol|correlation|beta|drawdown|sharpe|sortino|intraday stats|range position|pullback from high|calculate)\b/i;
const COMPARE_RE = /\b(compare|versus|\bvs\.?\b|relative to|outperform|underperform)\b/i;
const PORTFOLIO_RE = /\b(my portfolio|my holdings|my positions|portfolio exposure|portfolio summary|my balance|my cash|buying power|effective n|leverage|summarize my portfolio)\b/i;
const RISK_RE = /\b(calculate var|my var|my cvar|expected shortfall|portfolio volatility|portfolio risk|tail risk|stress test|loss distribution|value at risk)\b/i;
const NEWS_RE = /\b(latest news|recent news|headlines|news about|news on|any news|announcements|corporate action)\b/i;
const MOVE_RE = /\b(why is .* moving|why did .* move|what is driving|what'?s driving|driving the move|catalyst|moving today|up today|down today|rallying|falling|dropping|surging|selloff|sell-off)\b/i;
const EDU_RE = /\b(explain what|what is var\b|what does var mean|what is cvar|what is expected shortfall|what is sharpe|what is sortino|what is dsr|what is pbo|what is alpha|what is beta|what is slippage|how are alpha|how does .* work|strategy studio indicator|autocomplete|learning center|quiz|pricing|billing|7-day free trial)\b/i;
const TICKER_HINT_RE = /\b([A-Z]{2,5})(\.(?:NS|BO))?\b/;

const STOP_WORDS = new Set([
  'WHAT', 'IS', 'THE', 'TODAY', 'NOW', 'AND', 'FOR', 'WHY', 'HOW', 'ARE', 'VAR', 'CVAR',
  'USD', 'INR', 'NSE', 'BSE', 'ETF', 'EPS', 'PE', 'ROE', 'MACD', 'RSI', 'SMA', 'EMA', 'ATR',
  'VWAP', 'DSR', 'PBO', 'PSR', 'MY', 'ME', 'OF', 'IN', 'ON', 'AT', 'TO', 'VS', 'WITH',
]);

function hasLikelyTicker(query: string): boolean {
  const matches = query.match(/\b[A-Z]{2,5}(?:\.(?:NS|BO))?\b/g) || [];
  return matches.some((m) => !STOP_WORDS.has(m.replace(/\.(?:NS|BO)$/, '')));
}

export function classifyAskIntent(query: string): AskIntentPlan {
  const q = query.trim();
  const hasTicker = hasLikelyTicker(q) || /\b(nvidia|nvda|apple|aapl|microsoft|msft|google|googl|amazon|amzn|tesla|tsla|meta|amd|broadcom|avgo|reliance|tcs|infy|hdfcbank|icicibank|nifty|banknifty|sensex|spy|qqq|soxx)\b/i.test(q);

  // 1. Portfolio / account-specific queries (direct, no Gemini needed)
  if (PORTFOLIO_RE.test(q) && !MOVE_RE.test(q)) {
    return {
      intent: 'portfolio_analysis',
      needsGemini: false,
      needsMarketData: false,
      needsNews: false,
      needsPortfolio: true,
      stages: ['Calculating portfolio metrics'],
    };
  }

  // 2. Risk definitions vs portfolio risk snapshot (direct, no Gemini needed)
  if (RISK_RE.test(q) && !hasTicker) {
    return {
      intent: 'risk_analysis',
      needsGemini: false,
      needsMarketData: false,
      needsNews: false,
      needsPortfolio: true,
      stages: ['Calculating risk metrics'],
    };
  }

  // 3. Educational / platform guide queries (instant static knowledge, no Gemini needed)
  if (EDU_RE.test(q) && !MOVE_RE.test(q) && !hasTicker) {
    return {
      intent: 'educational',
      needsGemini: false,
      needsMarketData: false,
      needsNews: false,
      needsPortfolio: false,
      stages: [],
    };
  }

  // 4. Market movement / catalyst explanation (direct data first, optional Gemini interpretation)
  if (MOVE_RE.test(q)) {
    return {
      intent: 'movement_explanation',
      needsGemini: true,
      needsMarketData: true,
      needsNews: true,
      needsPortfolio: false,
      stages: ['Retrieving market data', 'Calculating metrics', 'Fetching news', 'Preparing explanation'],
    };
  }

  // 5. News retrieval (direct, no Gemini needed)
  if (NEWS_RE.test(q) && hasTicker) {
    return {
      intent: 'news_retrieval',
      needsGemini: false,
      needsMarketData: true,
      needsNews: true,
      needsPortfolio: false,
      stages: ['Retrieving market data', 'Fetching news'],
    };
  }

  // 6. Stock comparison (direct, no Gemini needed)
  if (COMPARE_RE.test(q) && hasTicker) {
    return {
      intent: 'comparison',
      needsGemini: false,
      needsMarketData: true,
      needsNews: false,
      needsPortfolio: false,
      stages: ['Retrieving market data', 'Calculating metrics'],
    };
  }

  // 7. Historical returns (direct, no Gemini needed)
  if (HIST_RE.test(q) && hasTicker) {
    return {
      intent: 'historical_return',
      needsGemini: false,
      needsMarketData: true,
      needsNews: false,
      needsPortfolio: false,
      stages: ['Loading historical data', 'Calculating metrics'],
    };
  }

  // 8. Deterministic quantitative calculations (direct, no Gemini needed)
  if (QUANT_RE.test(q) && hasTicker) {
    return {
      intent: 'quantitative_calc',
      needsGemini: false,
      needsMarketData: true,
      needsNews: false,
      needsPortfolio: false,
      stages: ['Loading historical data', 'Calculating metrics'],
    };
  }

  // 9. Simple quote / price / volume lookup (direct, no Gemini needed)
  if (QUOTE_RE.test(q) && hasTicker) {
    return {
      intent: 'quote_lookup',
      needsGemini: false,
      needsMarketData: true,
      needsNews: false,
      needsPortfolio: false,
      stages: ['Retrieving market data'],
    };
  }

  // 10. Complex open-ended research (optional Gemini synthesis with available evidence)
  return {
    intent: 'complex_research',
    needsGemini: true,
    needsMarketData: hasTicker,
    needsNews: hasTicker,
    needsPortfolio: true,
    stages: [
      ...(hasTicker ? ['Retrieving market data', 'Fetching news'] : []),
      'Preparing explanation',
    ],
  };
}

export function formatEducationalResponse(query: string): string {
  const q = query.toLowerCase();
  if (q.includes('var') || q.includes('cvar') || q.includes('expected shortfall')) {
    return [
      '## Risk Metric Explanation',
      '- **Value at Risk (VaR 95% / 99%):** Estimates the loss threshold over a chosen horizon (e.g., 1 day) that is not expected to be exceeded with 95% or 99% confidence.',
      '- **Expected Shortfall (CVaR):** Averages all tail losses strictly worse than the VaR threshold, capturing left-tail severity.',
      '- **Where to run it:** Open **Risk & Stress Lab** to compute Monte Carlo VaR/CVaR, EVT tail metrics, and historical/hypothetical stress scenarios on your portfolio.',
    ].join('\n');
  }
  if (q.includes('sharpe') || q.includes('sortino') || q.includes('dsr') || q.includes('pbo')) {
    return [
      '## Validation & Performance Metrics',
      '- **Sharpe Ratio:** Excess return per unit of total return volatility.',
      '- **Sortino Ratio:** Excess return per unit of downside deviation only.',
      '- **DSR (Deflated Sharpe Ratio):** Adjusts Sharpe for multiple testing and non-normality to guard against selection bias.',
      '- **PBO (Probability of Backtest Overfitting):** Estimates the probability (via CSCV) that an in-sample winner underperforms out-of-sample.',
      '- **Where to inspect:** Open **Backtests**, **Alpha Workbench**, or **Optimization Lab** for full diagnostics.',
    ].join('\n');
  }
  if (q.includes('alpha') || q.includes('beta') || q.includes('slippage')) {
    return [
      '## Execution & Attribution Metrics',
      '- **Alpha:** Annualized excess return relative to the selected benchmark.',
      '- **Beta:** Sensitivity of strategy returns to broad market benchmark moves.',
      '- **Slippage & Market Impact:** Simulated difference (bps) between signal price and expected fill price after liquidity impact and broker charges.',
    ].join('\n');
  }
  if (q.includes('strategy') || q.includes('indicator') || q.includes('autocomplete')) {
    return [
      '## Strategy Studio Indicators',
      'Type any supported indicator or helper (`sma`, `ema`, `rsi`, `macd`, `atr`, `bollinger`, `vwap`, `supertrend`, `cross_over`, `buy`, `sell`, `stop_loss`) and press Tab or Enter to autocomplete.',
    ].join('\n');
  }
  return [
    '## MathVest Knowledge Guide',
    '- Ask for **quotes, intraday ranges, volume, historical returns, or stock comparisons** for instant direct market answers.',
    '- Ask about **your portfolio, exposure, leverage, or VaR/CVaR** for deterministic calculations.',
    '- Ask **"Why is NVDA moving today?"** for timestamped market evidence, peer/benchmark comparisons, and canonical catalyst classification.',
  ].join('\n');
}

function fmtPct(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return 'Unavailable';
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
}

function fmtQuoteSnapshot(q: StructuredQuote): string {
  const ccy = q.currency ? ` ${q.currency}` : '';
  const lines = [
    `## Market Snapshot`,
    `- **${q.symbol}**: ${q.price != null ? `${q.price.toFixed(2)}${ccy}` : 'Unavailable'} (${fmtPct(q.changePct)} vs prev close ${q.previousClose != null ? q.previousClose.toFixed(2) : 'Unavailable'})`,
    `- **Intraday Range**: ${q.dayLow != null && q.dayHigh != null ? `${q.dayLow.toFixed(2)} – ${q.dayHigh.toFixed(2)}` : 'Unavailable'} (Open: ${q.open != null ? q.open.toFixed(2) : 'Unavailable'})`,
    `- **Volume / RelVol**: ${q.volume != null ? q.volume.toLocaleString('en-US') : 'Unavailable'} (${q.relativeVolume != null ? `${q.relativeVolume}x` : 'Unavailable'} · ${q.relativeVolumeType === 'preliminary_intraday' ? 'Preliminary intraday' : q.relativeVolumeType})`,
    `- **Timestamp / Delay**: ${q.quoteTimestamp || 'Unavailable'} (${q.dataDelayClassification}${q.exchange ? ` · ${q.exchange}` : ''})`,
  ];
  return lines.join('\n');
}

export function formatDirectMarketResponse(plan: AskIntentPlan, evidence: CatalystEvidence): string {
  const primary = evidence.quotes.find((q) => q.status === 'ok') ?? evidence.quotes[0];
  if (!primary || primary.status !== 'ok') {
    return [
      '## Market Snapshot',
      '- Live market quote is currently unavailable from configured providers.',
      ...evidence.limitations.map((l) => `- ${l}`),
    ].join('\n');
  }

  if (plan.intent === 'quote_lookup') {
    return fmtQuoteSnapshot(primary);
  }

  if (plan.intent === 'historical_return' || plan.intent === 'quantitative_calc') {
    const s = primary.intradayStats;
    return [
      fmtQuoteSnapshot(primary),
      '',
      '## Quantitative Results',
      `- **5-Session Return**: ${fmtPct(primary.fiveDayReturnPct)}`,
      `- **Intraday Return from Open**: ${fmtPct(s.intradayReturnFromOpenPct)}`,
      `- **Range Position**: ${s.rangePositionPct != null ? `${s.rangePositionPct}%` : 'Unavailable'} (Distance from high: ${fmtPct(s.distanceFromHighPct)}, from low: ${fmtPct(s.distanceFromLowPct)})`,
      `- **Avg Historical Volume**: ${primary.avgVolume != null ? primary.avgVolume.toLocaleString('en-US') : 'Unavailable'}`,
      `- **Relative Volume Basis**: ${primary.relativeVolumeNote}`,
      ...(evidence.relativeToBenchmarkPct != null ? [`- **vs Market Benchmark**: ${fmtPct(evidence.relativeToBenchmarkPct)}`] : []),
      ...(evidence.relativeToSectorPct != null ? [`- **vs Sector Benchmark**: ${fmtPct(evidence.relativeToSectorPct)}`] : []),
    ].join('\n');
  }

  if (plan.intent === 'comparison') {
    const lines = [fmtQuoteSnapshot(primary), '', '## Peer & Benchmark Comparison'];
    for (const peer of evidence.quotes.slice(1).concat(evidence.peerQuotes)) {
      if (peer.status !== 'ok') continue;
      lines.push(`- **${peer.symbol}**: ${peer.price != null ? peer.price.toFixed(2) : 'N/A'} (${fmtPct(peer.changePct)}, 5d: ${fmtPct(peer.fiveDayReturnPct)}, RelVol: ${peer.relativeVolume != null ? `${peer.relativeVolume}x` : 'N/A'})`);
    }
    if (evidence.relativeToBenchmarkPct != null) {
      lines.push(`- **Relative to Market Benchmark**: ${fmtPct(evidence.relativeToBenchmarkPct)}`);
    }
    if (evidence.relativeToSectorPct != null) {
      lines.push(`- **Relative to Sector Benchmark**: ${fmtPct(evidence.relativeToSectorPct)}`);
    }
    return lines.join('\n');
  }

  if (plan.intent === 'news_retrieval') {
    const lines = [fmtQuoteSnapshot(primary), '', '## News Evidence'];
    if (evidence.catalystAssessments.length === 0) {
      lines.push('- No recent timestamped headlines retrieved for this symbol.');
    } else {
      for (const a of evidence.catalystAssessments.slice(0, 6)) {
        const pub = a.sources[0]?.publisher || 'Unknown';
        lines.push(`- **[${a.temporalStatus}]** ${a.headline} — *${pub}* (${a.firstReportedAt || 'timestamp unavailable'})`);
      }
    }
    return lines.join('\n');
  }

  // Movement explanation fallback (works fully even when Gemini is down)
  const lines = [
    fmtQuoteSnapshot(primary),
    '',
    '## Price Action Analysis',
    `- **5-Session Return**: ${fmtPct(primary.fiveDayReturnPct)}`,
    ...(evidence.relativeToBenchmarkPct != null ? [`- **vs Market Benchmark**: ${fmtPct(evidence.relativeToBenchmarkPct)}`] : []),
    ...(evidence.relativeToSectorPct != null ? [`- **vs Sector Benchmark**: ${fmtPct(evidence.relativeToSectorPct)}`] : []),
    '',
    '## What Is Driving the Move?',
  ];
  const timed = evidence.catalystAssessments.slice(0, 5);
  if (timed.length === 0) {
    lines.push('- No verified recent headlines available within the observation window.');
  } else {
    for (const a of timed) {
      const pub = a.sources[0]?.publisher || 'Unknown';
      lines.push(`- **[${a.classification} · ${a.temporalStatus}]** ${a.headline} — *${pub}* (${a.firstReportedAt || 'timestamp unavailable'})`);
    }
  }
  lines.push(
    '',
    '## Conclusion',
    `Catalyst classification: **${evidence.catalystClassification}**. ${evidence.conclusionStatement}`,
  );
  if (evidence.limitations.length > 0) {
    lines.push('', '## Data Limitations', ...evidence.limitations.map((l) => `- ${l}`));
  }
  return lines.join('\n');
}

export function formatPortfolioDirectResponse(pe: PortfolioEvidence | null, isRiskQuestion: boolean): string {
  if (!pe) {
    return [
      '## Portfolio Snapshot',
      '- No active portfolio context was provided. Open **Portfolio Studio** or **Risk & Stress Lab** to inspect live positions and risk metrics.',
    ].join('\n');
  }
  const s = pe.summary;
  const fmtMetric = (m: { status: string; value: number | string | null }) =>
    m.status === 'verified' && m.value !== null && m.value !== '' ? String(m.value) : 'Unavailable';
  const lines = [
    isRiskQuestion ? '## Portfolio Risk Snapshot' : '## Portfolio Snapshot',
    `- **Equity**: ${fmtMetric(s.equity)} | **Cash**: ${fmtMetric(s.cash)} | **Buying Power**: ${fmtMetric(s.buyingPower)}`,
    `- **Gross Leverage**: ${fmtMetric(s.grossLeverage)} | **Open Positions**: ${fmtMetric(s.openPositionsCount)}`,
    `- **Effective N (inverse HHI, weight-based)**: ${fmtMetric(s.effectiveN)}`,
    `- **Volatility**: ${s.volatility.status === 'estimated_default' ? `${s.volatility.value} (client heuristic estimate — run Risk & Stress Lab for covariance volatility)` : fmtMetric(s.volatility)}`,
  ];
  if (isRiskQuestion) {
    lines.push(
      '',
      '## Deterministic Risk Metrics',
      `- **1D 95% VaR**: ${fmtMetric(s.var95_1d)} | **1D 95% CVaR (Expected Shortfall)**: ${fmtMetric(s.cvar95_1d)}`,
      '- Open **Risk & Stress Lab** to run Monte Carlo **VaR (95%/99%)**, **Expected Shortfall (CVaR)**, extreme-value tail analysis, and stress scenarios.',
    );
  }
  return lines.join('\n');
}
