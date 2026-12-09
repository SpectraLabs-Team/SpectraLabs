'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Award, CheckCircle2, Copy, HelpCircle, Share2, Sparkles, Trophy } from 'lucide-react';
import {
  ACHIEVEMENT_BADGES,
  buildBadgeShareLinks,
  computeUnlockedBadges,
  EMPTY_LEARN_PROGRESS,
  getQuizForCategory,
  loadLearnProgress,
  saveLearnProgress,
  type AchievementBadge,
  type LearnProgressState,
  type QuizQuestion,
} from '@/lib/learn/progress';
import { buildQuizForLesson } from '@/lib/learn/lessonQuizzes';
import { recordStreakActivity } from '@/lib/learn/streaks';
import type { Lesson } from '@/lib/learn/types';
import { cn } from '@/lib/utils';

function BadgeShareRow({ badge }: { badge: AchievementBadge }) {
  const [copied, setCopied] = useState(false);
  const links = buildBadgeShareLinks(badge);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(`${links.shareText} https://spectralabs.in/learn`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
      <a
        href={links.linkedinUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 rounded-md border border-ink/15 bg-ink/[0.04] px-2 py-1 text-[10.5px] font-medium text-ink/75 hover:border-accent/40 hover:text-accent"
      >
        <Share2 className="h-3 w-3" /> LinkedIn
      </a>
      <a
        href={links.xUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 rounded-md border border-ink/15 bg-ink/[0.04] px-2 py-1 text-[10.5px] font-medium text-ink/75 hover:border-accent/40 hover:text-accent"
      >
        <Share2 className="h-3 w-3" /> X / Twitter
      </a>
      <a
        href={links.whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 rounded-md border border-ink/15 bg-ink/[0.04] px-2 py-1 text-[10.5px] font-medium text-ink/75 hover:border-accent/40 hover:text-accent"
      >
        <Share2 className="h-3 w-3" /> WhatsApp
      </a>
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1 rounded-md border border-ink/15 bg-ink/[0.04] px-2 py-1 text-[10.5px] font-medium text-ink/75 hover:border-accent/40 hover:text-accent"
      >
        <Copy className="h-3 w-3" /> {copied ? 'Copied!' : 'Copy'}
      </button>
    </div>
  );
}

export function LearnProgressDashboard({ totalLessons }: { totalLessons: number }) {
  const [state, setState] = useState<LearnProgressState>(EMPTY_LEARN_PROGRESS);

  useEffect(() => {
    setState(loadLearnProgress());
  }, []);

  const completedCount = state.completedLessons.length;
  const pct = totalLessons > 0 ? Math.min(100, Math.round((completedCount / totalLessons) * 100)) : 0;
  const unlockedSet = new Set(computeUnlockedBadges(state));
  const passedQuizzes = Object.values(state.quizResults).filter((q) => q.passed).length;

  return (
    <section aria-labelledby="learn-progress" className="mt-10 rounded-2xl border border-ink/10 bg-panel/70 p-5 shadow-sm backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent/25 bg-accent/10 text-accent">
            <Trophy className="h-5 w-5" />
          </span>
          <div>
            <h2 id="learn-progress" className="text-sm font-semibold text-ink">
              Your Learning Progress &amp; Achievement Badges
            </h2>
            <p className="text-xs text-ink/60">
              {completedCount} of {totalLessons} lessons completed ({pct}%) · {passedQuizzes} topic {passedQuizzes === 1 ? 'quiz' : 'quizzes'} passed · {unlockedSet.size} / {ACHIEVEMENT_BADGES.length} badges unlocked
            </p>
          </div>
        </div>
        <div className="w-full sm:w-56">
          <div className="flex items-center justify-between text-[11px] font-mono text-ink/60">
            <span>Course Coverage</span>
            <span>{pct}%</span>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-ink/10">
            <div className="h-full rounded-full bg-accent transition-all duration-300" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {ACHIEVEMENT_BADGES.map((badge) => {
          const unlocked = unlockedSet.has(badge.id);
          return (
            <div
              key={badge.id}
              className={cn(
                'rounded-xl border p-3 transition',
                unlocked
                  ? 'border-profit/30 bg-profit/[0.04]'
                  : 'border-ink/[0.08] bg-ink/[0.015] opacity-65'
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className={cn('h-4 w-4 shrink-0', unlocked ? 'text-profit' : 'text-ink/40')} />
                  <span className="text-xs font-semibold text-ink">{badge.title}</span>
                </div>
                <span className={cn('rounded px-1.5 py-0.5 text-[9.5px] font-mono uppercase', unlocked ? 'bg-profit/15 text-profit' : 'bg-ink/10 text-ink/50')}>
                  {unlocked ? 'Earned' : badge.tier}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-4 text-ink/60">{badge.description}</p>
              {unlocked && <BadgeShareRow badge={badge} />}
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
}: {
  id: string;
  title: string;
  subtitle?: string;
  questions: QuizQuestion[];
  prevResult?: { score: number; total: number; passed: boolean };
  submitLabel: string;
  onSubmit: (score: number, total: number, passed: boolean) => void;
  unlockedBadge?: AchievementBadge | null;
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
    onSubmit(score, questions.length, passed);
  };

  return (
    <div className="rounded-xl border border-ink/10 bg-panel/60 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-accent" />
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
              'rounded-full px-2.5 py-0.5 text-[11px] font-mono',
              prevResult.passed ? 'bg-profit/15 text-profit' : 'bg-caution/15 text-caution'
            )}
          >
            Best Score: {prevResult.score}/{prevResult.total} {prevResult.passed ? '· Passed' : ''}
          </span>
        )}
      </div>

      <div className="mt-4 space-y-4">
        {questions.map((q, idx) => (
          <div key={q.id} className="rounded-lg border border-ink/[0.08] bg-canvas/50 p-3.5">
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
                        ? 'border-profit/40 bg-profit/10 text-profit'
                        : submitted && selected && !isCorrect
                          ? 'border-loss/40 bg-loss/10 text-loss'
                          : selected
                            ? 'border-accent/50 bg-accent/10 text-ink'
                            : 'border-ink/10 text-ink/75 hover:border-ink/25'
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
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white transition hover:bg-accent/90 disabled:opacity-45"
        >
          <Sparkles className="h-3.5 w-3.5" /> {submitLabel}
        </button>
        {unlockedBadge && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-profit">
              <Award className="h-4 w-4" /> Unlocked: {unlockedBadge.title}
            </span>
            <BadgeShareRow badge={unlockedBadge} />
          </div>
        )}
      </div>
    </div>
  );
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

  useEffect(() => {
    setState(loadLearnProgress());
  }, []);

  const prevQuiz = state.quizResults[category];
  const categoryBadge = ACHIEVEMENT_BADGES.find((b) => b.categoryId === category);
  const unlockedBadge =
    categoryBadge && state.unlockedBadges.includes(categoryBadge.id) ? categoryBadge : null;

  const handleSubmitSectionQuiz = (score: number, total: number, passed: boolean) => {
    const nextQuizResults = {
      ...state.quizResults,
      [category]: {
        score,
        total,
        passed,
        passedAt: new Date().toISOString(),
      },
    };
    const draft: LearnProgressState = { ...state, quizResults: nextQuizResults };
    const nextState: LearnProgressState = { ...draft, unlockedBadges: computeUnlockedBadges(draft) };
    setState(nextState);
    saveLearnProgress(nextState);
    recordStreakActivity();
  };

  return (
    <div className="space-y-4">
      <QuizBlock
        id="section-mastery-quiz"
        title={`${categoryTitle} · Overall Section Mastery Quiz`}
        subtitle={`Capstone check covering all lessons in ${categoryTitle}. Pass to unlock the section badge.`}
        questions={questions}
        prevResult={prevQuiz}
        submitLabel="Submit Section Mastery Quiz & Claim Badge"
        onSubmit={handleSubmitSectionQuiz}
        unlockedBadge={unlockedBadge}
      />

      {nextCategory && (
        <Link
          href={nextCategory.href}
          className="group flex items-center justify-between rounded-xl border border-accent/25 bg-accent/[0.05] p-4 transition hover:border-accent/50 hover:bg-accent/[0.09]"
        >
          <div>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-accent">
              Next Section
            </p>
            <p className="mt-0.5 text-sm font-semibold text-ink">
              Continue to {nextCategory.title}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white transition group-hover:bg-accent/90">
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
    [lesson, siblingLessons]
  );
  const [state, setState] = useState<LearnProgressState>(EMPTY_LEARN_PROGRESS);

  useEffect(() => {
    setState(loadLearnProgress());
  }, []);

  const isCompleted = state.completedLessons.includes(lessonKey);
  const prevSubsectionQuiz = state.quizResults[lessonKey];

  const toggleComplete = () => {
    const nextLessons = isCompleted
      ? state.completedLessons.filter((l) => l !== lessonKey)
      : [...state.completedLessons, lessonKey];
    const draft: LearnProgressState = { ...state, completedLessons: nextLessons };
    const nextState: LearnProgressState = { ...draft, unlockedBadges: computeUnlockedBadges(draft) };
    setState(nextState);
    saveLearnProgress(nextState);
    recordStreakActivity();
  };

  const handleSubmitSubsectionQuiz = (score: number, total: number, passed: boolean) => {
    const nextQuizResults = {
      ...state.quizResults,
      [lessonKey]: {
        score,
        total,
        passed,
        passedAt: new Date().toISOString(),
      },
    };
    const nextLessons = state.completedLessons.includes(lessonKey)
      ? state.completedLessons
      : [...state.completedLessons, lessonKey];
    const draft: LearnProgressState = {
      ...state,
      completedLessons: nextLessons,
      quizResults: nextQuizResults,
    };
    const nextState: LearnProgressState = { ...draft, unlockedBadges: computeUnlockedBadges(draft) };
    setState(nextState);
    saveLearnProgress(nextState);
    recordStreakActivity();
  };

  return (
    <section aria-labelledby="lesson-quiz" className="mt-10 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/10 bg-panel/60 p-4">
        <div className="flex items-center gap-2.5">
          <CheckCircle2 className={cn('h-5 w-5', isCompleted ? 'text-profit' : 'text-ink/35')} />
          <div>
            <p className="text-sm font-semibold text-ink">
              {isCompleted ? 'Lesson Completed' : 'Track Your Progress'}
            </p>
            <p className="text-xs text-ink/55">
              {state.completedLessons.length} lessons completed · {state.unlockedBadges.length} badges earned
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleComplete}
          className={cn(
            'rounded-lg px-3.5 py-2 text-xs font-semibold transition',
            isCompleted
              ? 'border border-profit/30 bg-profit/15 text-profit hover:bg-profit/20'
              : 'bg-accent text-white hover:bg-accent/90'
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
