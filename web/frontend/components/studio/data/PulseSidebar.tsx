'use client';

import type { NewsArticle, StockInNewsRow } from '@/lib/intelligence';
import { cn } from '@/lib/utils';

interface SentimentStats {
  positive: number;
  negative: number;
  neutral: number;
  total: number;
}

interface SparklinePoint {
  key: string;
  score: number;
  total: number;
  x: number;
  y: number;
}

interface SentimentSparkline {
  points: SparklinePoint[];
  polyline: string;
  hasData: boolean;
  latestScore: number;
}

interface PulseSidebarProps {
  articles: NewsArticle[];
  stocks: StockInNewsRow[];
  sentimentStats: SentimentStats;
  sentimentSparkline: SentimentSparkline;
  briefCopied: boolean;
  onCopyBrief: () => void;
  showAllMovers: boolean;
  onToggleShowAllMovers: () => void;
  watchedSymbols: string[];
  onToggleWatch: (symbol: string) => void;
  onDrillToCompany: (symbol: string) => void;
}

export function PulseSidebar({
  stocks,
  sentimentStats,
  sentimentSparkline,
  briefCopied,
  onCopyBrief,
  showAllMovers,
  onToggleShowAllMovers,
  watchedSymbols,
  onToggleWatch,
  onDrillToCompany,
}: PulseSidebarProps) {
  return (
    <aside className="space-y-4 lg:sticky lg:top-4 lg:col-span-4 lg:self-start">
      <div className="rounded-xl border border-[#DDE5DF] bg-white p-4 shadow-sm dark:bg-zinc-900">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink/70">Market Sentiment</h3>
          <div className="flex items-center gap-2">
            {sentimentStats.total > 0 && (
              <button
                type="button"
                onClick={onCopyBrief}
                className="rounded border border-ink/15 px-1.5 py-0.5 text-[10px] font-medium text-ink/70 transition hover:bg-ink/[0.04] hover:text-ink"
              >
                {briefCopied ? '✓ Copied' : 'Copy Brief'}
              </button>
            )}
            <span className="font-mono text-[11px] text-ink/65">{sentimentStats.total} articles</span>
          </div>
        </div>
        {sentimentStats.total > 0 ? (
          <>
            <p className="mt-2 text-xs text-ink/75">
              {sentimentStats.positive > sentimentStats.negative
                ? `Bullish tilt · ${Math.round((sentimentStats.positive / sentimentStats.total) * 100)}% positive`
                : sentimentStats.negative > sentimentStats.positive
                  ? `Bearish tilt · ${Math.round((sentimentStats.negative / sentimentStats.total) * 100)}% negative`
                  : `Balanced / Neutral · ${Math.round((sentimentStats.neutral / sentimentStats.total) * 100)}% neutral`}
              <span className="ml-1.5 text-[11px] text-ink/55">
                (
                {sentimentStats.total >= 30 &&
                Math.abs(sentimentStats.positive - sentimentStats.negative) / sentimentStats.total >= 0.2
                  ? 'Strong signal'
                  : sentimentStats.total >= 10
                    ? 'Moderate signal'
                    : 'Low signal'}
                )
              </span>
            </p>
            <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-ink/10">
              <div
                className="bg-emerald-500 transition-all"
                style={{ width: `${(sentimentStats.positive / sentimentStats.total) * 100}%` }}
                title={`Positive: ${sentimentStats.positive}`}
              />
              <div
                className="bg-ink/30 transition-all"
                style={{ width: `${(sentimentStats.neutral / sentimentStats.total) * 100}%` }}
                title={`Neutral: ${sentimentStats.neutral}`}
              />
              <div
                className="bg-rose-500 transition-all"
                style={{ width: `${(sentimentStats.negative / sentimentStats.total) * 100}%` }}
                title={`Negative: ${sentimentStats.negative}`}
              />
            </div>
            <div className="mt-2.5 flex items-center justify-between font-mono text-[11px]">
              <span className="text-emerald-700 dark:text-emerald-400">+{sentimentStats.positive} Pos</span>
              <span className="text-ink/70">{sentimentStats.neutral} Neu</span>
              <span className="text-rose-700 dark:text-rose-400">-{sentimentStats.negative} Neg</span>
            </div>
            {sentimentSparkline.hasData && (
              <div className="mt-3 border-t border-ink/10 pt-2.5">
                <div className="flex items-center justify-between text-[11px] text-ink/60">
                  <span>7-Day Sentiment Trend</span>
                  <span className="font-mono">
                    {sentimentSparkline.latestScore > 0
                      ? `+${Math.round(sentimentSparkline.latestScore * 100)}%`
                      : `${Math.round(sentimentSparkline.latestScore * 100)}%`}
                  </span>
                </div>
                <svg
                  viewBox="0 0 120 32"
                  className="mt-1.5 h-8 w-full overflow-visible"
                  role="img"
                  aria-label="7-day sentiment sparkline"
                >
                  <line
                    x1="0"
                    y1="16"
                    x2="120"
                    y2="16"
                    stroke="currentColor"
                    strokeOpacity="0.15"
                    strokeDasharray="2 2"
                  />
                  <polyline
                    fill="none"
                    stroke={sentimentSparkline.latestScore >= 0 ? '#059669' : '#e11d48'}
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={sentimentSparkline.polyline}
                  />
                  {sentimentSparkline.points.map((pt) =>
                    pt.total > 0 ? (
                      <circle
                        key={pt.key}
                        cx={pt.x}
                        cy={pt.y}
                        r="2.2"
                        fill={pt.score > 0 ? '#059669' : pt.score < 0 ? '#e11d48' : '#6b7280'}
                      >
                        <title>{`${pt.key}: ${pt.total} articles (net ${Math.round(pt.score * 100)}%)`}</title>
                      </circle>
                    ) : null,
                  )}
                </svg>
              </div>
            )}
          </>
        ) : (
          <p className="mt-2 text-xs text-ink/65">No articles loaded yet.</p>
        )}
      </div>

      <div className="rounded-xl border border-[#DDE5DF] bg-white p-4 shadow-sm dark:bg-zinc-900">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink/70">Top Mentioned Movers</h3>
          <span className="font-mono text-[11px] text-ink/65">{stocks.length} tickers</span>
        </div>
        {stocks.length === 0 ? (
          <p className="mt-2 text-xs text-ink/65">No ticker mentions yet.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {(showAllMovers ? stocks : stocks.slice(0, 8)).map((row) => (
              <div
                key={row.symbol}
                role="button"
                tabIndex={0}
                onClick={() => onDrillToCompany(row.symbol)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onDrillToCompany(row.symbol);
                  }
                }}
                className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-ink/10 px-2.5 py-2 text-left text-xs transition hover:border-emerald-500/40 hover:bg-ink/[0.03]"
              >
                <div className="min-w-0">
                  <div className="font-mono font-semibold text-ink">{row.symbol}</div>
                  <div className="truncate text-[11px] text-ink/65">{row.company_name}</div>
                </div>
                <div className="flex items-center gap-2 text-right font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleWatch(row.symbol);
                    }}
                    className={cn(
                      'rounded border px-1.5 py-0.5 text-[10px] font-medium transition',
                      watchedSymbols.includes(row.symbol)
                        ? 'bg-ink text-canvas'
                        : 'border-ink/15 text-ink/65 hover:border-ink/30 hover:text-ink',
                    )}
                  >
                    {watchedSymbols.includes(row.symbol) ? '✓ Watching' : '+ Watch'}
                  </button>
                  <div>
                    <div className="text-ink/80">
                      {row.mentions} {row.mentions === 1 ? 'mention' : 'mentions'}
                    </div>
                    {row.change_pct != null && (
                      <div className={row.change_pct >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                        {row.change_pct >= 0 ? '+' : ''}
                        {row.change_pct.toFixed(2)}%
                      </div>
                    )}
                  </div>
                  <span className="text-ink/35">→</span>
                </div>
              </div>
            ))}
            {stocks.length > 8 && (
              <button
                type="button"
                onClick={onToggleShowAllMovers}
                className="mt-1 w-full rounded-lg border border-ink/15 py-1.5 text-center text-[11px] font-medium text-ink/70 transition hover:bg-ink/[0.04] hover:text-ink"
              >
                {showAllMovers ? 'Show top 8' : `Show all (${stocks.length})`}
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
