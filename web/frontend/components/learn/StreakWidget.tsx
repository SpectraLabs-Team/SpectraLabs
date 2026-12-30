'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Flame, Globe2, TrendingUp } from 'lucide-react';
import {
  EMPTY_STREAK_STATE,
  getLast7DaysActivity,
  getStreakMotivation,
  type StreakState,
} from '@/lib/learn/streaks';
import { cn } from '@/lib/utils';

export const LEARN_SERVER_SYNC_EVENT = 'spectra-learn-server-sync';

const COMMON_TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Frankfurt',
  'Asia/Singapore',
  'Asia/Tokyo',
];

export function StreakWidget({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<StreakState & { timezone?: string }>(EMPTY_STREAK_STATE);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [timezone, setTimezone] = useState<string>('UTC');
  const [savingTz, setSavingTz] = useState(false);

  useEffect(() => {
    let active = true;
    const detectedTz =
      typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' : 'UTC';

    fetch('/api/learn/progress', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401) {
          setAuthed(false);
          setTimezone(detectedTz);
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          streak?: StreakState & { timezone?: string; totalQualifyingActivities?: number };
        };
        if (data.ok && data.streak) {
          setAuthed(true);
          setTimezone(data.streak.timezone || detectedTz);
          setState({
            currentStreak: data.streak.currentStreak ?? 0,
            longestStreak: data.streak.longestStreak ?? 0,
            lastActiveDate: data.streak.lastActiveDate ?? null,
            activeDates: data.streak.activeDates ?? [],
            totalCheckIns: data.streak.totalQualifyingActivities ?? 0,
            timezone: data.streak.timezone || detectedTz,
          });
        }
      })
      .catch(() => {});

    const onSync = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          streak?: StreakState & { timezone?: string; totalQualifyingActivities?: number };
        }>
      ).detail;
      if (detail?.streak) {
        setAuthed(true);
        setState({
          currentStreak: detail.streak.currentStreak ?? 0,
          longestStreak: detail.streak.longestStreak ?? 0,
          lastActiveDate: detail.streak.lastActiveDate ?? null,
          activeDates: detail.streak.activeDates ?? [],
          totalCheckIns: detail.streak.totalQualifyingActivities ?? 0,
          timezone: detail.streak.timezone || timezone,
        });
      }
    };

    window.addEventListener(LEARN_SERVER_SYNC_EVENT, onSync);
    return () => {
      active = false;
      window.removeEventListener(LEARN_SERVER_SYNC_EVENT, onSync);
    };
  }, [timezone]);

  const handleTimezoneChange = async (nextTz: string) => {
    setTimezone(nextTz);
    if (!authed) return;
    setSavingTz(true);
    try {
      const res = await fetch('/api/learn/progress', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ timezone: nextTz }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          streak?: StreakState & { timezone?: string; totalQualifyingActivities?: number };
        };
        if (data.streak) {
          setState({
            currentStreak: data.streak.currentStreak ?? 0,
            longestStreak: data.streak.longestStreak ?? 0,
            lastActiveDate: data.streak.lastActiveDate ?? null,
            activeDates: data.streak.activeDates ?? [],
            totalCheckIns: data.streak.totalQualifyingActivities ?? 0,
            timezone: data.streak.timezone || nextTz,
          });
        }
      }
    } finally {
      setSavingTz(false);
    }
  };

  const info = getStreakMotivation(state.currentStreak);
  const weekDays = getLast7DaysActivity(state.activeDates);
  const tzOptions = Array.from(new Set([timezone, ...COMMON_TIMEZONES]));

  return (
    <section
      aria-label="Verified learning streak"
      className={cn(
        'rounded-2xl border border-[#DDE5DF] bg-white shadow-sm dark:border-ink/15 dark:bg-zinc-900',
        compact ? 'p-4' : 'mt-6 p-5',
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-400">
            {state.currentStreak >= 2 ? (
              <TrendingUp className="h-5 w-5" aria-hidden />
            ) : (
              <Flame className="h-5 w-5" aria-hidden />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-ink">{info.headline}</h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-emerald-900 tabular-nums dark:text-emerald-300">
                <Flame className="h-3 w-3" aria-hidden /> {state.currentStreak}d · {info.tier}
              </span>
            </div>
            <p className="mt-1 text-xs text-ink/65">
              {authed === false
                ? 'Sign in to record server-verified learning streaks and earn shareable badges.'
                : 'Streaks advance automatically when you complete a lesson or pass a quiz.'}
            </p>
            <p className="mt-1 font-mono text-[11px] text-ink/50 tabular-nums">
              Current Streak: {state.currentStreak}d · Best Streak: {state.longestStreak}d · Qualifying Activities: {state.totalCheckIns}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDE5DF] bg-canvas/60 px-2.5 py-1.5 text-[11px] text-ink/70 dark:border-ink/15">
            <Globe2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden />
            <span className="sr-only">Learning streak timezone</span>
            <select
              aria-label="Learning streak timezone"
              value={timezone}
              disabled={savingTz || authed === false}
              onChange={(e) => handleTimezoneChange(e.target.value)}
              className="bg-transparent font-mono text-[11px] text-ink outline-none"
            >
              {tzOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </label>
          <Link
            href="/account#achievements"
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/20 bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600"
          >
            <Award className="h-3.5 w-3.5" aria-hidden /> Profile Badges
          </Link>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-ink/10 pt-3.5">
        <div className="flex items-end gap-2">
          {weekDays.map((day) => (
            <div key={day.date} className="flex flex-col items-center gap-1">
              <div
                title={`${day.date}: ${day.active ? 'Qualifying activity recorded' : 'No activity'}`}
                className={cn(
                  'w-6 rounded-md transition-all',
                  day.active
                    ? 'h-7 bg-emerald-700 dark:bg-emerald-500'
                    : 'h-3 bg-ink/10',
                )}
              />
              <span className="font-mono text-[9.5px] text-ink/50">{day.label}</span>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-ink/55">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden />
          <span>Server-verified daily calendar tracking ({timezone})</span>
        </div>
      </div>
    </section>
  );
}
