'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Bot, ExternalLink, GripHorizontal, Loader2, Send, Sparkles, Trash2, X } from 'lucide-react';
import { usePortfolio } from './PortfolioContext';
import type { StudioTab } from './StudioShell';
import { formatCurrency } from '@/lib/utils';
import { InfoTip } from '@/components/ui/MetricInfo';

interface ChatSource {
  title: string;
  url: string;
}

interface MarketQuotePill {
  symbol: string;
  price: number | null;
  changePct: number | null;
  relativeVolume?: number | null;
  relativeVolumeType?: 'preliminary_intraday' | 'full_session' | 'unavailable';
  currency?: string | null;
  exchange?: string | null;
  marketState?: string;
  quoteTimestamp?: string | null;
  dataDelayClassification?: string;
  freshness?: string;
}

interface CatalystAssessmentItem {
  eventId: string;
  headline: string;
  classification: 'CONFIRMED' | 'LIKELY' | 'POSSIBLE' | 'UNCONFIRMED';
  direction: 'bullish' | 'bearish' | 'mixed' | 'neutral';
  firstReportedAt: string | null;
  sourceCount: number;
  sources: Array<{ publisher: string; url: string; publishedAt: string | null }>;
}

interface MarketNewsItem {
  headline?: string;
  title?: string;
  publisher: string;
  url: string;
  publishedAt: string | null;
  isRecent24h?: boolean;
}

interface MarketDataPayload {
  isMarketQuestion?: boolean;
  catalystAssessment?: string;
  catalystClassification?: 'CONFIRMED' | 'LIKELY' | 'POSSIBLE' | 'UNCONFIRMED';
  quotes?: MarketQuotePill[];
  catalystAssessments?: CatalystAssessmentItem[];
  news?: MarketNewsItem[];
  limitations?: string[];
}

interface ChatMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  action?: { label: string; tab?: StudioTab; href?: string };
  sources?: ChatSource[];
  marketData?: MarketDataPayload;
  groundingUnavailable?: boolean;
  groundingNote?: string;
  poweredBy?: string;
  errorNote?: string;
}

function renderInlineMarkdown(line: string): React.ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-ink">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code key={i} className="rounded bg-ink/10 px-1 py-0.5 font-mono text-[11px] text-ink">
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

function renderSafeMarkdown(text: string): React.ReactNode {
  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`${keyPrefix}-ul`} className="my-1 ml-4 list-disc space-y-0.5">
        {listItems.map((item, idx) => (
          <li key={idx}>{renderInlineMarkdown(item)}</li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(`l-${idx}`);
      return;
    }
    if (trimmed.startsWith('### ')) {
      flushList(`l-${idx}`);
      blocks.push(
        <h4 key={`h4-${idx}`} className="mt-2 mb-0.5 text-[11px] font-bold uppercase tracking-wider text-ink/70">
          {renderInlineMarkdown(trimmed.slice(4))}
        </h4>
      );
      return;
    }
    if (trimmed.startsWith('## ')) {
      flushList(`l-${idx}`);
      blocks.push(
        <h3 key={`h3-${idx}`} className="mt-2 mb-0.5 text-xs font-bold text-ink">
          {renderInlineMarkdown(trimmed.slice(3))}
        </h3>
      );
      return;
    }
    if (/^[-•*]\s+/.test(trimmed)) {
      listItems.push(trimmed.replace(/^[-•*]\s+/, ''));
      return;
    }
    flushList(`l-${idx}`);
    blocks.push(
      <p key={`p-${idx}`} className="my-1">
        {renderInlineMarkdown(trimmed)}
      </p>
    );
  });
  flushList('end');

  return <div className="space-y-0.5">{blocks}</div>;
}

const QUICK_PROMPTS = [
  'Summarize my portfolio & risk',
  'Why is NVDA moving today?',
  'Compare AAPL vs MSFT fundamentals',
  'Explain VaR & Expected Shortfall',
  'How are Alpha, Beta & Slippage calculated?',
];

export function AskSpectraWidget({
  open,
  onClose,
  onNavigateTab,
}: {
  open: boolean;
  onClose: () => void;
  onNavigateTab: (tab: StudioTab) => void;
}) {
  const { stats, positions, account, engine } = usePortfolio();
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [aiStatus, setAiStatus] = useState<'unknown' | 'live' | 'fallback'>('unknown');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text:
        'Hi! I am Ask MathVest, your AI stock & quant research copilot. Ask me anything about US or Indian (NSE/BSE) stocks, recent market news, fundamentals, your portfolio risk, VaR, or Strategy Studio indicators.',
    },
  ]);
  const listRef = useRef<HTMLDivElement | null>(null);

  const portfolioSummary = useMemo(() => {
    const posCount = positions.length;
    const topSymbols = positions
      .slice(0, 4)
      .map((p) => `${p.symbol} (${p.quantity} sh)`)
      .join(', ');
    return {
      equity: formatCurrency(account.equity),
      cash: formatCurrency(account.cash),
      buyingPower: formatCurrency(account.buyingPower),
      grossLeverage: `${account.grossLeverage.toFixed(2)}x`,
      grossExposure: formatCurrency(stats.grossExposure),
      posCount,
      topSymbols: topSymbols || 'No open positions',
      positions: positions.map((p) => ({
        symbol: p.symbol,
        marketValue: Number((p.quantity * p.price).toFixed(2)),
      })),
      netValue: formatCurrency(stats.netValue),
      modelVol: `${(stats.modelVolatility * 100).toFixed(1)}%`,
      effectiveN: stats.effectiveN.toFixed(1),
      engineStatus: engine.status,
    };
  }, [account, engine.status, positions, stats.effectiveN, stats.grossExposure, stats.modelVolatility, stats.netValue]);

  const buildReply = (query: string): Omit<ChatMessage, 'id' | 'role'> => {
    const q = query.toLowerCase();

    if (
      q.includes('portfolio') ||
      q.includes('position') ||
      q.includes('balance') ||
      q.includes('holding') ||
      q.includes('summary')
    ) {
      return {
        text: `Live Portfolio Snapshot:\n• Equity: ${portfolioSummary.equity} | Cash: ${portfolioSummary.cash}\n• Buying Power: ${portfolioSummary.buyingPower} | Gross Leverage: ${portfolioSummary.grossLeverage}\n• Open Positions (${portfolioSummary.posCount}): ${portfolioSummary.topSymbols}\n• Net Value: ${portfolioSummary.netValue} | Model Vol: ${portfolioSummary.modelVol} | Effective N: ${portfolioSummary.effectiveN}\n• Engine: ${portfolioSummary.engineStatus}`,
        action: { label: 'Open Portfolio Studio', tab: 'portfolio' },
      };
    }

    if (
      q.includes('var') ||
      q.includes('expected shortfall') ||
      q.includes('cvar') ||
      q.includes('loss distribution') ||
      q.includes('risk')
    ) {
      return {
        text: 'Value at Risk (VaR 95%/99%) estimates the maximum expected loss over a 1-day horizon at that confidence level. Expected Shortfall (CVaR) averages all tail losses worse than the VaR threshold. Check the Loss Distribution chart in Risk & Stress Lab to inspect left-tail fatness and stress shocks.',
        action: { label: 'Open Risk & Stress Lab', tab: 'risk' },
      };
    }

    if (
      q.includes('strategy') ||
      q.includes('indicator') ||
      q.includes('autocomplete') ||
      q.includes('sma') ||
      q.includes('rsi') ||
      q.includes('macd')
    ) {
      return {
        text: 'In Strategy Studio, type any indicator or helper (`sma`, `ema`, `rsi`, `macd`, `atr`, `bollinger`, `vwap`, `supertrend`, `cross_over`, `buy`, `sell`, `stop_loss`) and press Tab or Enter to autocomplete. You can also load ready-made templates from Common Strategies.',
        action: { label: 'Open Strategy Studio', tab: 'strategies' },
      };
    }

    if (
      q.includes('backtest') ||
      q.includes('alpha') ||
      q.includes('beta') ||
      q.includes('slippage') ||
      q.includes('broker') ||
      q.includes('charge')
    ) {
      return {
        text: 'Backtests report annualized Alpha (excess return above benchmark), Beta (market sensitivity), Slippage & Market Impact (bps), Execution Time/Routing, and Broker & Regulatory Charges (commissions, SEC/FINRA or STT/SEBI/GST fees) so simulated returns reflect real execution friction.',
        action: { label: 'Open Backtests', tab: 'backtests' },
      };
    }

    if (
      q.includes('alpaca') ||
      q.includes('paper') ||
      q.includes('india') ||
      q.includes('nse') ||
      q.includes('bse') ||
      q.includes('zerodha') ||
      q.includes('yfinance')
    ) {
      return {
        text: 'For US equities, connect Alpaca Paper Trading in Settings for live paper fills & real bars. For Indian NSE/BSE stocks (e.g. RELIANCE.NS, TCS.NS, INFY.NS), Spectra Sandbox uses live market feeds so you can chart year-to-year ranges and place simulated paper orders without a paid broker feed.',
        action: { label: 'Open Paper Trading', tab: 'paper' },
      };
    }

    if (q.includes('news') || q.includes('sector') || q.includes('sensitivity') || q.includes('macro')) {
      return {
        text: 'Open the Global Macro & Sensitivity Matrix (top bar "Macro Matrix") to paste any breaking news headline. Spectra matches sector keywords and shows likely gainers, losers, and correlated tickers.',
        action: { label: 'Open Alpha Workbench', tab: 'alpha' },
      };
    }

    if (q.includes('learn') || q.includes('quiz') || q.includes('badge')) {
      return {
        text: 'The Learning Center tracks your lesson completion, includes topic quizzes across quant finance & risk management, and awards shareable achievement badges you can post to LinkedIn or X.',
        action: { label: 'Go to Learning Center', href: '/learn' },
      };
    }

    if (q.includes('plan') || q.includes('price') || q.includes('pricing') || q.includes('trial') || q.includes('billing')) {
      return {
        text: 'You can start a 7-Day Free Trial (no card required) or use the Custom Feature Pricing Builder on the Billing page to pick only the modules you need and see live monthly/annual INR pricing.',
        action: { label: 'Open Billing & Plans', href: '/settings/billing' },
      };
    }

    return {
      text: 'I can help you check your live portfolio & VaR, explain Alpha/Beta/Slippage & broker charges, suggest Strategy Studio indicators, compare Alpaca US vs NSE/BSE paper trading, or guide you through Learning Center quizzes & Custom Pricing. Try one of the quick prompts below!',
    };
  };

  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
    });
  };

  const suggestActionForQuery = (query: string): ChatMessage['action'] | undefined => {
    const q = query.toLowerCase();
    if (q.includes('portfolio') || q.includes('position') || q.includes('holding')) {
      return { label: 'Open Portfolio Studio', tab: 'portfolio' };
    }
    if (q.includes('var') || q.includes('cvar') || q.includes('expected shortfall') || q.includes('risk') || q.includes('stress')) {
      return { label: 'Open Risk & Stress Lab', tab: 'risk' };
    }
    if (q.includes('strategy') || q.includes('indicator') || q.includes('sma') || q.includes('rsi') || q.includes('macd')) {
      return { label: 'Open Strategy Studio', tab: 'strategies' };
    }
    if (q.includes('backtest') || q.includes('alpha') || q.includes('beta') || q.includes('slippage')) {
      return { label: 'Open Backtests', tab: 'backtests' };
    }
    if (q.includes('alpaca') || q.includes('paper') || q.includes('nse') || q.includes('bse') || q.includes('zerodha')) {
      return { label: 'Open Paper Trading', tab: 'paper' };
    }
    if (q.includes('news') || q.includes('sector') || q.includes('sensitivity') || q.includes('macro')) {
      return { label: 'Open Alpha Workbench', tab: 'alpha' };
    }
    if (q.includes('learn') || q.includes('quiz') || q.includes('badge')) {
      return { label: 'Go to Learning Center', href: '/learn' };
    }
    if (q.includes('plan') || q.includes('price') || q.includes('billing') || q.includes('trial')) {
      return { label: 'Open Billing & Plans', href: '/settings/billing' };
    }
    return undefined;
  };

  const sendMessage = async (textToSend?: string) => {
    const trimmed = (textToSend ?? input).trim();
    if (!trimmed || sending) return;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const historyPayload = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setSending(true);
    scrollToBottom();

    let errorNote: string | undefined;
    try {
      const res = await fetch('/api/ai/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          query: trimmed,
          history: historyPayload,
          portfolioContext: portfolioSummary,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          text?: string;
          model?: string;
          sources?: ChatSource[];
          marketData?: MarketDataPayload;
          groundingUnavailable?: boolean;
          groundingNote?: string;
        };
        if (data.ok && data.text) {
          setAiStatus('live');
          const botMsg: ChatMessage = {
            id: `a-${Date.now() + 1}`,
            role: 'assistant',
            text: data.text,
            sources: data.sources,
            marketData: data.marketData,
            groundingUnavailable: data.groundingUnavailable,
            groundingNote: data.groundingNote,
            poweredBy: data.model || 'Gemini',
            action: suggestActionForQuery(trimmed),
          };
          setMessages((prev) => [...prev, botMsg]);
          scrollToBottom();
          return;
        }
      } else {
        try {
          const errData = (await res.json()) as { error?: string };
          if (errData?.error) {
            errorNote = `Live AI unavailable (${res.status}): ${errData.error.slice(0, 120)}`;
            console.warn('[Ask MathVest]', res.status, errData.error);
          }
        } catch {
          errorNote = `Live AI unavailable (HTTP ${res.status}).`;
          console.warn('[Ask MathVest]', res.status);
        }
      }
      setAiStatus('fallback');
    } catch (err) {
      errorNote = 'Live AI unreachable (network error).';
      console.warn('[Ask MathVest] network error', err);
      setAiStatus('fallback');
    } finally {
      setSending(false);
    }

    const reply = buildReply(trimmed);
    const fallbackMsg: ChatMessage = {
      id: `a-${Date.now() + 1}`,
      role: 'assistant',
      ...reply,
      errorNote,
    };
    setMessages((prev) => [...prev, fallbackMsg]);
    scrollToBottom();
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      setOffset({
        x: dragRef.current.origX + dx,
        y: dragRef.current.origY + dy,
      });
    };
    const onPointerUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  if (!open) return null;

  return (
    <div
      style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
      className="fixed right-5 top-24 z-50 flex h-[480px] w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[#DDE5DF] bg-white dark:border-ink/15 dark:bg-panel/95 shadow-2xl backdrop-blur-xl sm:w-[400px]"
      role="dialog"
      aria-label="Ask MathVest AI Copilot"
    >
      {/* Draggable Header */}
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: offset.x,
            origY: offset.y,
          };
        }}
        className="flex cursor-grab select-none items-center justify-between border-b border-ink/10 bg-gradient-to-r from-accent/15 via-panel to-panel px-4 py-3 active:cursor-grabbing"
        title="Drag to move Ask MathVest"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/20 text-accent">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-ink">Ask MathVest</h3>
              <InfoTip metric="ask_mathvest_ai" />
              {aiStatus === 'live' && (
                <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-500">
                  <Sparkles className="h-2.5 w-2.5" /> Live AI
                </span>
              )}
              <GripHorizontal className="h-3.5 w-3.5 text-muted" />
            </div>
            <p className="text-[11px] text-muted">
              {aiStatus === 'live' ? 'Gemini Grounded · Drag to move' : 'Drag to move · Quant Copilot'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setMessages((prev) => prev.slice(0, 1))
            }
            title="Clear conversation"
            className="rounded-lg p-1.5 text-muted hover:bg-ink/[0.06] hover:text-ink transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close Ask MathVest"
            aria-label="Close Ask MathVest"
            className="rounded-lg p-1.5 text-muted hover:bg-ink/[0.06] hover:text-ink transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

          {/* Messages */}
          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-3.5 text-xs">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3 py-2 leading-relaxed ${
                    msg.role === 'user'
                      ? 'whitespace-pre-line bg-accent text-white'
                      : 'border border-ink/10 bg-canvas/80 text-ink'
                  }`}
                >
                  {msg.role === 'assistant' ? renderSafeMarkdown(msg.text) : msg.text}
                </div>
                {msg.marketData?.quotes && msg.marketData.quotes.length > 0 && (
                  <div className="mt-1 flex max-w-[88%] flex-wrap gap-1.5">
                    {msg.marketData.quotes.map((q) => (
                      <div
                        key={q.symbol}
                        className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-ink/10 bg-panel/80 px-2 py-1 text-[10px] text-ink/80"
                      >
                        <span className="font-semibold text-ink">{q.symbol}</span>
                        <span>{q.price !== null ? q.price.toFixed(2) : 'Unavailable'}</span>
                        {q.changePct !== null && (
                          <span className={q.changePct >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                            {q.changePct >= 0 ? '+' : ''}
                            {q.changePct.toFixed(2)}%
                          </span>
                        )}
                        {q.relativeVolume != null && (
                          <span className="rounded bg-ink/5 px-1 py-0.5 text-[9px] text-ink/65">
                            {q.relativeVolume}x{q.relativeVolumeType === 'preliminary_intraday' ? ' prelim' : ''}
                          </span>
                        )}
                        {(q.dataDelayClassification || q.freshness) && (
                          <span className="rounded bg-ink/5 px-1 py-0.5 text-[9px] uppercase text-ink/60">
                            {q.dataDelayClassification || q.marketState || q.freshness}
                          </span>
                        )}
                        {q.quoteTimestamp && (
                          <span className="text-[9px] text-ink/45">{q.quoteTimestamp.slice(0, 16).replace('T', ' ')}Z</span>
                        )}
                      </div>
                    ))}
                    {msg.marketData.catalystClassification && (
                      <span className="inline-flex items-center rounded-lg border border-ink/15 bg-panel/80 px-2 py-1 font-mono text-[9.5px] font-semibold uppercase text-ink/75">
                        Catalyst: {msg.marketData.catalystClassification}
                      </span>
                    )}
                  </div>
                )}
                {msg.marketData?.catalystAssessments && msg.marketData.catalystAssessments.length > 0 ? (
                  <div className="mt-1 flex max-w-[88%] flex-wrap gap-1">
                    {msg.marketData.catalystAssessments.slice(0, 3).map((ca) => {
                      const primarySrc = ca.sources[0];
                      return primarySrc ? (
                        <a
                          key={ca.eventId}
                          href={primarySrc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-ink/10 bg-panel/70 px-1.5 py-0.5 text-[10px] text-ink/70 hover:border-accent/40 hover:text-accent transition"
                        >
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                          <span className="rounded bg-ink/5 px-1 text-[8.5px] font-mono uppercase">{ca.classification}</span>
                          <span className="max-w-[140px] truncate">{ca.headline}</span>
                          <span className="text-[9px] text-ink/50">
                            ({primarySrc.publisher}{ca.sourceCount > 1 ? ` +${ca.sourceCount - 1}` : ''})
                          </span>
                        </a>
                      ) : null;
                    })}
                  </div>
                ) : (
                  msg.marketData?.news &&
                  msg.marketData.news.length > 0 && (
                    <div className="mt-1 flex max-w-[88%] flex-wrap gap-1">
                      {msg.marketData.news.slice(0, 3).map((item) => (
                        <a
                          key={item.url}
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-ink/10 bg-panel/70 px-1.5 py-0.5 text-[10px] text-ink/70 hover:border-accent/40 hover:text-accent transition"
                        >
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                          <span className="max-w-[160px] truncate">{item.headline || item.title || 'Source'}</span>
                          <span className="text-[9px] text-ink/50">({item.publisher})</span>
                        </a>
                      ))}
                    </div>
                  )
                )}
                {(msg.groundingNote || (msg.marketData?.limitations && msg.marketData.limitations.length > 0)) && (
                  <div className="mt-1 max-w-[88%] rounded-lg border border-amber-500/25 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-700 dark:text-amber-300">
                    {msg.groundingNote && <p>{msg.groundingNote}</p>}
                    {msg.marketData?.limitations?.slice(0, 2).map((lim, idx) => (
                      <p key={idx}>{lim}</p>
                    ))}
                  </div>
                )}
                {msg.errorNote && (
                  <p className="mt-1 max-w-[88%] text-[10px] text-amber-500/90">
                    {msg.errorNote}
                  </p>
                )}
                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-1 flex max-w-[88%] flex-wrap gap-1">
                    {msg.sources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-ink/10 bg-panel/70 px-1.5 py-0.5 text-[10px] text-ink/70 hover:border-accent/40 hover:text-accent transition"
                      >
                        <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                        <span className="max-w-[140px] truncate">{src.title}</span>
                      </a>
                    ))}
                  </div>
                )}
                {msg.action && (
                  <button
                    type="button"
                    onClick={() => {
                      if (msg.action?.tab) {
                        onNavigateTab(msg.action.tab);
                        onClose();
                      } else if (msg.action?.href) {
                        window.location.href = msg.action.href;
                      }
                    }}
                    className="mt-1.5 inline-flex items-center gap-1 rounded-lg border border-accent/30 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent hover:bg-accent/20 transition"
                  >
                    <span>{msg.action.label}</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
            {sending && (
              <div className="flex items-start">
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-ink/10 bg-canvas/80 px-3 py-2 text-ink/70">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                  <span>Analyzing with Gemini…</span>
                </div>
              </div>
            )}
          </div>

          {/* Quick Prompt Chips */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-ink/10 bg-canvas/50 px-3 py-2">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => sendMessage(prompt)}
                className="shrink-0 rounded-full border border-ink/15 bg-panel px-2.5 py-1 text-[11px] text-ink/80 hover:border-accent/40 hover:text-accent transition"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-center gap-2 border-t border-ink/10 bg-panel px-3 py-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about VaR, indicators, Alpaca, charges…"
              className="flex-1 rounded-lg border border-ink/15 bg-canvas px-3 py-1.5 text-xs text-ink placeholder:text-muted focus:border-accent/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-white transition hover:bg-accent/90 disabled:opacity-40"
              aria-label="Send message"
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            </button>
          </form>

          <div className="border-t border-ink/5 bg-canvas/60 px-3 py-1 text-center text-[10px] text-muted">
            Informational & workflow assistance only — not investment advice.
          </div>
    </div>
  );
}
