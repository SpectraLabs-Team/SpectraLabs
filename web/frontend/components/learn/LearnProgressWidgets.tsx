'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Award, CheckCircle2, Copy, ExternalLink, HelpCircle, Share2, Sparkles, Trophy } from 'lucide-react';
import {
  ACHIEVEMENT_BADGES,
  buildBadgeShareLinks,
  EMPTY_LEARN_PROGRESS,
  getQuizForCategory,
  loadLearnProgress,
  saveLearnProgress,
  type AchievementBadge,
  type LearnProgressState,
  type QuizQuestion,
} from '@/lib/learn/progress';
import { buildQuizForLesson } from '@/lib/learn/lessonQuizzes';
import type { Lesson } from '@/lib/learn/types';
import { cn } from '@/lib/utils';
import { LEARN_SERVER_SYNC_EVENT } from './StreakWidget';

interface ServerAchievement {
  badgeId: string;
  shareToken: string;
  isPublic: boolean;
  showDisplayName: boolean;
  earnedAt: string;
}

function BadgeShareRow({
  badge,
  shareToken,
}: {
  badge: AchievementBadge;
  shareToken?: string;
}) {
  const [copied, setCopied] = useState(false);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://mathvest.in';
  const verifyUrl = shareToken ? `${origin}/badges/${shareToken}` : `${origin}/learn`;
  const links = buildBadgeShareLinks(badge, verifyUrl);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
      {shareToken && (
        <Link
          href={`/badges/${shareToken}`}
          className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10.5px] font-medium text-emerald-900 hover:bg-emerald-500/20 dark:text-emerald-300"
        >
          <ExternalLink className="h-3 w-3" /> Verify
        </Link>
      )}
      <a
        href={links.linkedinUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 rounded-md border border-[#DDE5DF] bg-canvas/60 px-2 py-1 text-[10.5px] font-medium text-ink/75 hover:border-emerald-500/40 hover:text-emerald-900 dark:border-ink/15 dark:hover:text-emerald-300"
      >
        <Share2 className="h-3 w-3" /> LinkedIn
      </a>
      <a
        href={links.xUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 rounded-md border border-[#DDE5DF] bg-canvas/60 px-2 py-1 text-[10.5px] font-medium text-ink/75 hover:border-emerald-500/40 hover:text-emerald-900 dark:border-ink/15 dark:hover:text-emerald-300"
      >
        <Share2 className="h-3 w-3" /> X
      </a>
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1 rounded-md border border-[#DDE5DF] bg-canvas/60 px-2 py-1 text-[10.5px] font-medium text-ink/75 hover:border-emerald-500/40 hover:text-emerald-900 dark:border-ink/15 dark:hover:text-emerald-300"
      >
        <Copy className="h-3 w-3" /> {copied ? 'Copied!' : 'Copy Link'}
      </button>
    </div>
  );
}

export function LearnProgressDashboard({ totalLessons }: { totalLessons: number }) {
  const [state, setState] = useState<LearnProgressState>(EMPTY_LEARN_PROGRESS);
  const [serverAchievements, setServerAchievements] = useState<ServerAchievement[]>([]);
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/learn/progress', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401) {
          setAuthed(false);
          setState(loadLearnProgress());
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          completedLessons?: string[];
          passedQuizzes?: string[];
          achievements?: ServerAchievement[];
        };
        if (data.ok) {
          setAuthed(true);
          const quizResults: LearnProgressState['quizResults'] = {};
          for (const q of data.passedQuizzes ?? []) {
            quizResults[q] = { score: 1, total: 1, passed: true, passedAt: '' };
          }
          setState({
            completedLessons: data.completedLessons ?? [],
            quizResults,
            unlockedBadges: (data.achievements ?? []).map((a) => a.badgeId),
          });
          setServerAchievements(data.achievements ?? []);
        }
      })
      .catch(() => {
        if (active) setState(loadLearnProgress());
      });
    return () => {
      active = false;
    };
  }, []);

  const completedCount = state.completedLessons.length;
  const pct = totalLessons > 0 ? Math.min(100, Math.round((completedCount / totalLessons) * 100)) : 0;
  const achMap = new Map(serverAchievements.map((a) => [a.badgeId, a]));
  const unlockedSet = new Set(
    authed ? serverAchievements.map((a) => a.badgeId) : state.unlockedBadges,
  );
  const passedQuizzes = Object.values(state.quizResults).filter((q) => q.passed).length;

  return (
    <section
      aria-labelledby="learn-progress"
      className="mt-6 rounded-2xl border border-[#DDE5DF] bg-white p-5 shadow-sm dark:border-ink/15 dark:bg-zinc-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-400">
            <Trophy className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 id="learn-progress" className="text-sm font-semibold text-ink">
              Learning Progress &amp; Verified Achievement Badges
            </h2>
            <p className="text-xs text-ink/60 tabular-nums">
              {completedCount} of {totalLessons} lessons completed ({pct}%) · {passedQuizzes}{' '}
              {passedQuizzes === 1 ? 'quiz' : 'quizzes'} passed · {unlockedSet.size} /{' '}
              {ACHIEVEMENT_BADGES.length} badges earned
            </p>
          </div>
        </div>
        <div className="w-full sm:w-56">
          <div className="flex items-center justify-between font-mono text-[11px] text-ink/60 tabular-nums">
            <span>Course Coverage</span>
            <span>{pct}%</span>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-ink/10">
            <div
              className="h-full rounded-full bg-emerald-700 transition-all duration-300 dark:bg-emerald-500"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {ACHIEVEMENT_BADGES.map((badge) => {
          const unlocked = unlockedSet.has(badge.id);
          const serverAch = achMap.get(badge.id);
          return (
            <div
              key={badge.id}
              className={cn(
                'rounded-xl border p-3 transition',
                unlocked
                  ? 'border-emerald-500/35 bg-emerald-500/[0.05]'
                  : 'border-[#DDE5DF] bg-canvas/50 opacity-70 dark:border-ink/10',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award
                    className={cn(
                      'h-4 w-4 shrink-0',
                      unlocked ? 'text-emerald-700 dark:text-emerald-400' : 'text-ink/40',
                    )}
                  />
                  <span className="text-xs font-semibold text-ink">{badge.title}</span>
                </div>
                <span
                  className={cn(
                    'rounded px-1.5 py-0.5 font-mono text-[9.5px] uppercase',
                    unlocked
                      ? 'bg-emerald-500/15 text-emerald-900 dark:text-emerald-300'
                      : 'bg-ink/10 text-ink/50',
                  )}
                >
                  {unlocked ? 'Earned' : badge.tier}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-4 text-ink/60">{badge.description}</p>
              {unlocked && <BadgeShareRow badge={badge} shareToken={serverAch?.shareToken} />}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function QuizBlock({
  id,
  title,
  subtitle,
  questions,
  prevResult,
  submitLabel,
  onSubmit,
  unlockedBadge,
  shareToken,
}: {
  id: string;
  title: string;
  subtitle?: string;
  questions: QuizQuestion[];
  prevResult?: { score: number; total: number; passed: boolean };
  submitLabel: string;
  onSubmit: (score: number, total: number, passed: boolean, answers: Record<string, number>) => void;
  unlockedBadge?: AchievementBadge | null;
  shareToken?: string;
}) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = () => {
    let score = 0;
    for (const q of questions) {
      if (answers[q.id] === q.correctIndex) score += 1;
    }
    const passed = score >= Math.ceil(questions.length * 0.66);
    setSubmitted(true);
    onSubmit(score, questions.length, passed, answers);
  };

  return (
    <div className="rounded-xl border border-[#DDE5DF] bg-white p-5 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          <div>
            <h2 id={id} className="text-sm font-semibold text-ink">
              {title}
            </h2>
            {subtitle && <p className="text-[11.5px] text-ink/55">{subtitle}</p>}
          </div>
        </div>
        {prevResult && (
          <span
            className={cn(
              'rounded-full px-2.5 py-0.5 font-mono text-[11px]',
              prevResult.passed
                ? 'bg-emerald-500/15 text-emerald-900 dark:text-emerald-300'
                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
            )}
          >
            {prevResult.passed ? 'Passed' : `Score: ${prevResult.score}/${prevResult.total}`}
          </span>
        )}
      </div>

      <div className="mt-4 space-y-4">
        {questions.map((q, idx) => (
          <div key={q.id} className="rounded-xl border border-[#DDE5DF] bg-[#F8FAF8] p-3.5 dark:border-ink/10 dark:bg-zinc-950/50">
            <p className="text-[13px] font-medium text-ink">
              {idx + 1}. {q.prompt}
            </p>
            <div className="mt-2.5 space-y-1.5">
              {q.options.map((opt, optIdx) => {
                const selected = answers[q.id] === optIdx;
                const isCorrect = optIdx === q.correctIndex;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                    className={cn(
                      'flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition',
                      submitted && isCorrect
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-300'
                        : submitted && selected && !isCorrect
                          ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          : selected
                            ? 'border-emerald-600/50 bg-emerald-500/10 text-ink'
                            : 'border-[#DDE5DF] bg-white text-ink/80 hover:border-emerald-500/35 dark:border-ink/15 dark:bg-zinc-900',
                    )}
                  >
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
            {submitted && <p className="mt-2 text-[11.5px] text-ink/60">{q.explanation}</p>}
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={Object.keys(answers).length < questions.length}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-45 dark:bg-emerald-700 dark:hover:bg-emerald-600"
        >
          <Sparkles className="h-3.5 w-3.5" /> {submitLabel}
        </button>
        {unlockedBadge && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              <Award className="h-4 w-4" /> Unlocked: {unlockedBadge.title}
            </span>
            <BadgeShareRow badge={unlockedBadge} shareToken={shareToken} />
          </div>
        )}
      </div>
    </div>
  );
}

async function postLearningActivity(payload: {
  activityType: 'lesson_complete' | 'quiz_pass';
  topicKey: string;
  answers?: Record<string, number>;
}) {
  const timezone =
    typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' : 'UTC';
  const res = await fetch('/api/learn/activity', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      timezone,
      idempotencyKey: `${payload.activityType}:${payload.topicKey}`,
    }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  window.dispatchEvent(new CustomEvent(LEARN_SERVER_SYNC_EVENT, { detail: data }));
  return data as {
    completedLessons?: string[];
    passedQuizzes?: string[];
    achievements?: ServerAchievement[];
  };
}

export function SectionMasteryQuizCard({
  category,
  categoryTitle,
  nextCategory,
}: {
  category: string;
  categoryTitle: string;
  nextCategory?: { id: string; title: string; href: string } | null;
}) {
  const questions = getQuizForCategory(category);
  const [state, setState] = useState<LearnProgressState>(EMPTY_LEARN_PROGRESS);
  const [serverAchievements, setServerAchievements] = useState<ServerAchievement[]>([]);

  useEffect(() => {
    setState(loadLearnProgress());
    fetch('/api/learn/progress', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as {
          completedLessons?: string[];
          passedQuizzes?: string[];
          achievements?: ServerAchievement[];
        };
        if (data.achievements) setServerAchievements(data.achievements);
      })
      .catch(() => {});
  }, []);

  const prevQuiz = state.quizResults[category];
  const categoryBadge = ACHIEVEMENT_BADGES.find((b) => b.categoryId === category);
  const serverAch = categoryBadge
    ? serverAchievements.find((a) => a.badgeId === categoryBadge.id)
    : undefined;
  const unlockedBadge =
    categoryBadge && (serverAch || state.unlockedBadges.includes(categoryBadge.id))
      ? categoryBadge
      : null;

  const handleSubmitSectionQuiz = async (
    score: number,
    total: number,
    passed: boolean,
    answers: Record<string, number>,
  ) => {
    const nextState: LearnProgressState = {
      ...state,
      quizResults: {
        ...state.quizResults,
        [category]: { score, total, passed, passedAt: new Date().toISOString() },
      },
    };
    setState(nextState);
    saveLearnProgress(nextState);
    if (passed) {
      const serverData = await postLearningActivity({
        activityType: 'quiz_pass',
        topicKey: category,
        answers,
      }).catch(() => null);
      if (serverData?.achievements) {
        setServerAchievements(serverData.achievements);
      }
    }
  };

  return (
    <div className="space-y-4">
      <QuizBlock
        id="section-mastery-quiz"
        title={`${categoryTitle} · Overall Section Mastery Quiz`}
        subtitle={`Capstone check covering all lessons in ${categoryTitle}. Pass to earn the verified badge.`}
        questions={questions}
        prevResult={prevQuiz}
        submitLabel="Submit Section Mastery Quiz"
        onSubmit={handleSubmitSectionQuiz}
        unlockedBadge={unlockedBadge}
        shareToken={serverAch?.shareToken}
      />

      {nextCategory && (
        <Link
          href={nextCategory.href}
          className="group flex items-center justify-between rounded-xl border border-[#DDE5DF] bg-white p-4 shadow-xs transition hover:border-emerald-500/40 dark:border-ink/15 dark:bg-zinc-900"
        >
          <div>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-emerald-800 dark:text-emerald-400">
              Next Section
            </p>
            <p className="mt-0.5 text-sm font-semibold text-ink">
              Continue to {nextCategory.title}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white transition group-hover:bg-emerald-800 dark:bg-emerald-700">
            Start Section <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      )}
    </div>
  );
}

export function LessonQuizAndComplete({
  lesson,
  siblingLessons,
  categoryTitle,
  isLastInSection = false,
  nextCategory = null,
}: {
  lesson: Lesson;
  siblingLessons: Lesson[];
  categoryTitle: string;
  isLastInSection?: boolean;
  nextCategory?: { id: string; title: string; href: string } | null;
}) {
  const category = lesson.category;
  const lessonKey = `${category}/${lesson.slug}`;
  const subsectionQuestions = useMemo(
    () => buildQuizForLesson(lesson, siblingLessons),
    [lesson, siblingLessons],
  );
  const [state, setState] = useState<LearnProgressState>(EMPTY_LEARN_PROGRESS);
  const [serverAchCount, setServerAchCount] = useState<number>(0);

  useEffect(() => {
    setState(loadLearnProgress());
    fetch('/api/learn/progress', { credentials: 'same-origin', cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as {
          completedLessons?: string[];
          achievements?: ServerAchievement[];
        };
        if (data.completedLessons) {
          setState((prev) => ({
            ...prev,
            completedLessons: data.completedLessons!,
            unlockedBadges: (data.achievements ?? []).map((a) => a.badgeId),
          }));
          setServerAchCount(data.achievements?.length ?? 0);
        }
      })
      .catch(() => {});
  }, []);

  const isCompleted = state.completedLessons.includes(lessonKey);
  const prevSubsectionQuiz = state.quizResults[lessonKey];

  const markComplete = async () => {
    if (isCompleted) return;
    const nextState: LearnProgressState = {
      ...state,
      completedLessons: [...state.completedLessons, lessonKey],
    };
    setState(nextState);
    saveLearnProgress(nextState);
    const serverData = await postLearningActivity({
      activityType: 'lesson_complete',
      topicKey: lessonKey,
    }).catch(() => null);
    if (serverData?.completedLessons) {
      setState((prev) => ({
        ...prev,
        completedLessons: serverData.completedLessons!,
        unlockedBadges: (serverData.achievements ?? []).map((a) => a.badgeId),
      }));
      setServerAchCount(serverData.achievements?.length ?? 0);
    }
  };

  const handleSubmitSubsectionQuiz = async (
    score: number,
    total: number,
    passed: boolean,
    answers: Record<string, number>,
  ) => {
    const nextLessons = state.completedLessons.includes(lessonKey)
      ? state.completedLessons
      : [...state.completedLessons, lessonKey];
    const nextState: LearnProgressState = {
      ...state,
      completedLessons: nextLessons,
      quizResults: {
        ...state.quizResults,
        [lessonKey]: { score, total, passed, passedAt: new Date().toISOString() },
      },
    };
    setState(nextState);
    saveLearnProgress(nextState);
    if (passed) {
      await postLearningActivity({
        activityType: 'quiz_pass',
        topicKey: lessonKey,
        answers,
      }).catch(() => null);
    }
    if (!isCompleted) {
      await postLearningActivity({
        activityType: 'lesson_complete',
        topicKey: lessonKey,
      }).catch(() => null);
    }
  };

  return (
    <section aria-labelledby="lesson-quiz" className="mt-10 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDE5DF] bg-white p-4 shadow-xs dark:border-ink/15 dark:bg-zinc-900">
        <div className="flex items-center gap-2.5">
          <CheckCircle2
            className={cn(
              'h-5 w-5',
              isCompleted ? 'text-emerald-700 dark:text-emerald-400' : 'text-ink/35',
            )}
          />
          <div>
            <p className="text-sm font-semibold text-ink">
              {isCompleted ? 'Lesson Completed' : 'Track Your Progress'}
            </p>
            <p className="text-xs text-ink/55 tabular-nums">
              {state.completedLessons.length} lessons completed ·{' '}
              {serverAchCount || state.unlockedBadges.length} badges earned
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={markComplete}
          disabled={isCompleted}
          className={cn(
            'rounded-lg px-3.5 py-2 text-xs font-semibold transition',
            isCompleted
              ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-900 dark:text-emerald-300'
              : 'bg-emerald-900 text-white hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600',
          )}
        >
          {isCompleted ? 'Completed ✓' : 'Mark Lesson Complete'}
        </button>
      </div>

      <QuizBlock
        id="lesson-quiz"
        title={`${lesson.title} · Subsection Quiz`}
        subtitle={`Check your understanding of "${lesson.title}" before moving on.`}
        questions={subsectionQuestions}
        prevResult={prevSubsectionQuiz}
        submitLabel="Submit Subsection Quiz"
        onSubmit={handleSubmitSubsectionQuiz}
      />

      {isLastInSection && (
        <SectionMasteryQuizCard
          category={category}
          categoryTitle={categoryTitle}
          nextCategory={nextCategory}
        />
      )}
    </section>
  );
}
