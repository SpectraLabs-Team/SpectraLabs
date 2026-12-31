'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  Share2,
  UserCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface CatalogBadge {
  id: string;
  title: string;
  description: string;
  category: string;
  tier: 'bronze' | 'silver' | 'gold';
  criteriaLabel: string;
}

interface EarnedAchievement {
  badgeId: string;
  shareToken: string;
  isPublic: boolean;
  showDisplayName: boolean;
  earnedAt: string;
  revokedAt: string | null;
}

export function AchievementsSection() {
  const [catalog, setCatalog] = useState<CatalogBadge[]>([]);
  const [earned, setEarned] = useState<EarnedAchievement[]>([]);
  const [streak, setStreak] = useState<{ currentStreak: number; longestStreak: number }>({
    currentStreak: 0,
    longestStreak: 0,
  });
  const [completedCount, setCompletedCount] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/learn/progress', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          catalog?: CatalogBadge[];
          achievements?: EarnedAchievement[];
          streak?: { currentStreak: number; longestStreak: number };
          completedLessons?: string[];
        };
        if (data.ok) {
          setCatalog(data.catalog ?? []);
          setEarned(data.achievements ?? []);
          if (data.streak) setStreak(data.streak);
          setCompletedCount(data.completedLessons?.length ?? 0);
        }
      })
      .catch(() => {});
  }, []);

  const earnedMap = new Map(earned.map((a) => [a.badgeId, a]));

  const toggleSetting = async (
    badgeId: string,
    patch: { isPublic?: boolean; showDisplayName?: boolean },
  ) => {
    setBusyId(badgeId);
    try {
      const res = await fetch(`/api/learn/badges/${encodeURIComponent(badgeId)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; achievement?: EarnedAchievement };
      if (data.ok && data.achievement) {
        setEarned((prev) =>
          prev.map((item) => (item.badgeId === badgeId ? data.achievement! : item)),
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCopy = async (badgeId: string, token: string) => {
    const url = `${window.location.origin}/badges/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(badgeId);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <section
      id="achievements"
      aria-labelledby="achievements-heading"
      className="rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm dark:border-ink/15 dark:bg-zinc-900 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="achievements-heading" className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Award className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            Learning Achievements &amp; Shareable Badges
          </h2>
          <p className="mt-1 max-w-xl text-xs leading-5 text-ink/55">
            Server-verified badges earned from MathVest Learning Center milestones. Control public visibility and share verification links on LinkedIn or X.
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] text-ink/60 tabular-nums">
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-900 dark:text-emerald-300">
            <Flame className="h-3 w-3" /> {streak.currentStreak}d streak (best {streak.longestStreak}d)
          </span>
          <span className="rounded-full border border-[#DDE5DF] px-2.5 py-1 dark:border-ink/15">
            {completedCount} lessons
          </span>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {catalog.map((badge) => {
          const item = earnedMap.get(badge.id);
          const origin = typeof window !== 'undefined' ? window.location.origin : 'https://mathvest.in';
          const verifyUrl = item ? `${origin}/badges/${item.shareToken}` : '';
          return (
            <div
              key={badge.id}
              className={cn(
                'rounded-xl border p-4 transition',
                item
                  ? 'border-emerald-500/35 bg-emerald-500/[0.04]'
                  : 'border-[#DDE5DF] bg-canvas/50 opacity-65 dark:border-ink/10',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2
                      className={cn(
                        'h-4 w-4 shrink-0',
                        item ? 'text-emerald-700 dark:text-emerald-400' : 'text-ink/30',
                      )}
                    />
                    <h3 className="text-xs font-semibold text-ink">{badge.title}</h3>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-4 text-ink/65">{badge.description}</p>
                </div>
                <span className="rounded bg-ink/[0.07] px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-ink/60">
                  {badge.tier}
                </span>
              </div>

              <p className="mt-2 font-mono text-[10.5px] text-ink/50">
                {item ? `Earned ${item.earnedAt.slice(0, 10)}` : `Criteria: ${badge.criteriaLabel}`}
              </p>

              {item && (
                <div className="mt-3 space-y-2 border-t border-ink/10 pt-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === badge.id}
                      onClick={() => toggleSetting(badge.id, { isPublic: !item.isPublic })}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-medium transition',
                        item.isPublic
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-300'
                          : 'border-ink/15 bg-canvas text-ink/65',
                      )}
                    >
                      {item.isPublic ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                      {item.isPublic ? 'Public Link Active' : 'Private (Revoked)'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === badge.id}
                      onClick={() =>
                        toggleSetting(badge.id, { showDisplayName: !item.showDisplayName })
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-ink/15 bg-canvas px-2 py-1 text-[10.5px] font-medium text-ink/70 hover:text-ink"
                    >
                      <UserCheck className="h-3 w-3" />
                      {item.showDisplayName ? 'Name Shown' : 'Name Hidden'}
                    </button>
                  </div>

                  {item.isPublic && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/badges/${item.shareToken}`}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-white px-2 py-1 text-[10.5px] font-medium text-emerald-900 hover:bg-emerald-50 dark:bg-zinc-900 dark:text-emerald-300"
                      >
                        <ExternalLink className="h-3 w-3" /> View Public Page
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleCopy(badge.id, item.shareToken)}
                        className="inline-flex items-center gap-1 rounded-md border border-ink/15 px-2 py-1 text-[10.5px] font-medium text-ink/75 hover:text-ink"
                      >
                        <Copy className="h-3 w-3" /> {copiedId === badge.id ? 'Copied!' : 'Copy URL'}
                      </button>
                      <a
                        href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(verifyUrl)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-ink/15 px-2 py-1 text-[10.5px] font-medium text-ink/75 hover:text-ink"
                      >
                        <Share2 className="h-3 w-3" /> LinkedIn
                      </a>
                      <a
                        href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(
                          `Verified "${badge.title}" achievement on MathVest`,
                        )}&url=${encodeURIComponent(verifyUrl)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-ink/15 px-2 py-1 text-[10.5px] font-medium text-ink/75 hover:text-ink"
                      >
                        <Share2 className="h-3 w-3" /> X
                      </a>
                      <a
                        href={`/api/badges/${item.shareToken}/image`}
                        download={`mathvest-${badge.id}.svg`}
                        className="inline-flex items-center gap-1 rounded-md border border-ink/15 px-2 py-1 text-[10.5px] font-medium text-ink/75 hover:text-ink"
                      >
                        <Download className="h-3 w-3" /> Card SVG
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
