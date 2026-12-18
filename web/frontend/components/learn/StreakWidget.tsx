'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, Flame, PartyPopper, Share2, TrendingUp } from 'lucide-react';
import {
  buildStreakShareLinks,
  EMPTY_STREAK_STATE,
  getLast7DaysActivity,
  getStreakMotivation,
  loadStreakState,
  recordStreakActivity,
  STREAK_UPDATED_EVENT,
  type StreakState,
} from '@/lib/learn/streaks';
import { cn } from '@/lib/utils';

export function StreakWidget({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<StreakState>(EMPTY_STREAK_STATE);
  const [celebrating, setCelebrating] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setState(loadStreakState());
    const onUpdated = (e: Event) => {
      const detail = (e as CustomEvent<StreakState>).detail;
      if (detail) {
        setState(detail);
        setCelebrating(true);
      } else {
        setState(loadStreakState());
      }
    };
    window.addEventListener(STREAK_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(STREAK_UPDATED_EVENT, onUpdated);
  }, []);

  const today = new Date().toISOString().slice(0, 10);
  const checkedInToday = state.lastActiveDate === today;
  const info = getStreakMotivation(state.currentStreak);
  const weekDays = getLast7DaysActivity(state.activeDates);
  const links = buildStreakShareLinks(state.currentStreak, state.longestStreak);

  const handleCheckIn = () => {
    const { state: next, justCheckedIn } = recordStreakActivity();
    setState(next);
    if (justCheckedIn) setCelebrating(true);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`${links.shareText} https://spectralabs.in/learn`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <section
      aria-label="Learning streak and motivation"
      className={cn(
        'rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-500/[0.08] via-panel/80 to-accent/[0.06] shadow-sm backdrop-blur',
        compact ? 'p-4' : 'mt-6 p-5'
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/15 text-amber-800 dark:text-amber-400">
            {celebrating || state.currentStreak >= 2 ? (
              <TrendingUp className="h-5 w-5" />
            ) : (
              <Flame className="h-5 w-5" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-ink">{info.headline}</h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-800 dark:text-amber-400">
                <Flame className="h-3 w-3" /> {state.currentStreak}d · {info.tier}
              </span>
              {celebrating && (
                <span className="inline-flex items-center gap-1 rounded-full bg-profit/15 px-2 py-0.5 text-[10px] font-semibold text-profit">
                  <PartyPopper className="h-3 w-3" /> Streak Spiked Up!
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-ink/70">{info.motivation}</p>
            <p className="mt-1 font-mono text-[11px] text-ink/50">
              Current Streak: {state.currentStreak} days · Best Streak: {state.longestStreak} days · Total Check-ins: {state.totalCheckIns}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCheckIn}
          disabled={checkedInToday}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition',
            checkedInToday
              ? 'border border-profit/30 bg-profit/15 text-profit'
              : 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
          )}
        >
          {checkedInToday ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" /> Checked In Today
            </>
          ) : (
            <>
              <Flame className="h-3.5 w-3.5" /> Check In &amp; Boost Streak
            </>
          )}
        </button>
      </div>

      {/* 7-Day Activity Spike Meter + Share Prompt */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-ink/10 pt-3.5">
        <div className="flex items-end gap-2">
          <span className="mr-1 text-[11px] font-medium text-ink/55">7-Day Spike:</span>
          {weekDays.map((day, idx) => {
            const barHeight = day.active ? `${16 + idx * 3}px` : '8px';
            return (
              <div key={day.date} className="flex flex-col items-center gap-1" title={day.date}>
                <div
                  style={{ height: barHeight }}
                  className={cn(
                    'w-3.5 rounded-t transition-all',
                    day.active
                      ? 'bg-gradient-to-t from-amber-500 to-profit'
                      : 'bg-ink/10'
                  )}
                />
                <span className="font-mono text-[9.5px] text-ink/45">{day.label}</span>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-medium text-ink/65">
            {state.currentStreak > 0 ? 'Post your streak:' : 'Share your progress:'}
          </span>
          <a
            href={links.linkedinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md border border-ink/15 bg-ink/[0.04] px-2 py-1 text-[10.5px] font-medium text-ink/80 hover:border-accent/40 hover:text-accent"
          >
            <Share2 className="h-3 w-3" /> LinkedIn
          </a>
          <a
            href={links.xUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md border border-ink/15 bg-ink/[0.04] px-2 py-1 text-[10.5px] font-medium text-ink/80 hover:border-accent/40 hover:text-accent"
          >
            <Share2 className="h-3 w-3" /> X / Twitter
          </a>
          <a
            href={links.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md border border-ink/15 bg-ink/[0.04] px-2 py-1 text-[10.5px] font-medium text-ink/80 hover:border-accent/40 hover:text-accent"
          >
            <Share2 className="h-3 w-3" /> WhatsApp
          </a>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-md border border-ink/15 bg-ink/[0.04] px-2 py-1 text-[10.5px] font-medium text-ink/80 hover:border-accent/40 hover:text-accent"
          >
            <Copy className="h-3 w-3" /> {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
      </div>
    </section>
  );
}
