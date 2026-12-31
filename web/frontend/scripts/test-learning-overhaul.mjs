// Tests for Learning Centre overhaul: server-side streaks, timezone boundaries, achievement awarding,
// public badge privacy/verification, and Credit Risk Analytics styling contracts.
// Run: node scripts/test-learning-overhaul.mjs
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { transpileForTest } from './transpile-for-test.mjs';

const t = transpileForTest('learning-overhaul', {
  files: ['lib/server/learningEngine.ts', 'lib/server/db.ts'],
});
after(t.cleanup);

const {
  sanitizeTimezone,
  formatCalendarDateInTimezone,
  previousCalendarDate,
  computeStreakTransition,
  evaluateEligibleBadgeIds,
  SERVER_BADGE_CATALOG,
} = t.load('lib/server/learningEngine.js');

const src = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('Server-side timezone & streak transitions', () => {
  it('handles first activity, same-day repeat, consecutive day, and missed day', () => {
    const first = computeStreakTransition(
      { currentStreak: 0, longestStreak: 0, lastActiveDate: null },
      '2026-12-28',
    );
    assert.deepEqual(first, {
      currentStreak: 1,
      longestStreak: 1,
      lastActiveDate: '2026-12-28',
      advanced: true,
    });

    const sameDay = computeStreakTransition(first, '2026-12-28');
    assert.equal(sameDay.currentStreak, 1);
    assert.equal(sameDay.advanced, false);

    const nextDay = computeStreakTransition(sameDay, '2026-12-29');
    assert.equal(nextDay.currentStreak, 2);
    assert.equal(nextDay.longestStreak, 2);
    assert.equal(nextDay.advanced, true);

    const missed = computeStreakTransition(nextDay, '2026-12-31');
    assert.equal(missed.currentStreak, 1);
    assert.equal(missed.longestStreak, 2);
  });

  it('handles year-end and leap-year calendar boundaries accurately', () => {
    assert.equal(previousCalendarDate('2027-01-01'), '2026-12-31');
    assert.equal(previousCalendarDate('2024-03-01'), '2024-02-29');

    const nye = computeStreakTransition(
      { currentStreak: 5, longestStreak: 5, lastActiveDate: '2026-12-31' },
      '2027-01-01',
    );
    assert.equal(nye.currentStreak, 6);
  });

  it('computes calendar dates in user IANA timezones and falls back to UTC on invalid input', () => {
    const utcMidnight = new Date('2026-12-30T20:30:00.000Z'); // 2026-12-31 02:00 IST, 2026-12-30 15:30 NY
    assert.equal(formatCalendarDateInTimezone(utcMidnight, 'Asia/Kolkata'), '2026-12-31');
    assert.equal(formatCalendarDateInTimezone(utcMidnight, 'America/New_York'), '2026-12-30');
    assert.equal(sanitizeTimezone('Invalid/Zone'), 'UTC');
    assert.equal(sanitizeTimezone('Asia/Kolkata'), 'Asia/Kolkata');
  });
});

describe('Server-side achievement evaluation', () => {
  it('awards lesson milestones, streak milestones, quiz badges, and credit risk explorer', () => {
    const earned = evaluateEligibleBadgeIds({
      completedLessons: [
        'metrics/credit-risk-analytics',
        'metrics/ifrs9-ecl-staging',
        'metrics/vasicek-unexpected-loss',
        'metrics/spread-oas-ratings',
        'metrics/value-at-risk',
      ],
      passedQuizzes: ['metrics'],
      longestStreak: 7,
      currentStreak: 2,
    });
    assert.ok(earned.includes('first-lesson'));
    assert.ok(earned.includes('five-lessons'));
    assert.ok(earned.includes('streak-7'));
    assert.ok(earned.includes('quiz-metrics'));
    assert.ok(earned.includes('credit-risk-explorer'));
    assert.ok(!earned.includes('streak-30'));
    assert.equal(new Set(SERVER_BADGE_CATALOG.map((b) => b.id)).size, SERVER_BADGE_CATALOG.length);
  });
});

describe('Security, DB transaction, and Credit Risk UI contracts', () => {
  it('enforces server-side quiz grading, idempotency, and FOR UPDATE transactions', () => {
    const engineSrc = src('lib/server/learningEngine.ts');
    assert.match(engineSrc, /FOR UPDATE/);
    assert.match(engineSrc, /ON CONFLICT/);

    const activitySrc = src('app/api/learn/activity/route.ts');
    assert.match(activitySrc, /await requireUser\(\)/);
    assert.match(activitySrc, /passThreshold/);

    const publicBadgeApi = src('app/api/badges/[token]/route.ts');
    assert.match(publicBadgeApi, /no-store/);
    assert.doesNotMatch(publicBadgeApi, /email|user_id/);
  });

  it('uses Credit Risk Analytics styling and removes unverified Check-In button', () => {
    const streakSrc = src('components/learn/StreakWidget.tsx');
    assert.match(streakSrc, /border-\[#DDE5DF\]/);
    assert.doesNotMatch(streakSrc, /Check In &amp; Boost Streak/);

    const progressSrc = src('components/learn/LearnProgressWidgets.tsx');
    assert.match(progressSrc, /border-\[#DDE5DF\]/);
    assert.match(progressSrc, /\/api\/learn\/activity/);

    const portfolioSrc = src('components/studio/PortfolioStudio.tsx');
    assert.match(portfolioSrc, /effective_n/);
  });
});
