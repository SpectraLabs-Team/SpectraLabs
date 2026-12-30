import crypto from 'node:crypto';
import { pool as getPool } from '@/lib/server/db';

export type QualifyingActivityType = 'lesson_complete' | 'quiz_pass' | 'module_complete';

export interface ServerStreakSnapshot {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null;
  timezone: string;
  totalQualifyingActivities: number;
  activeDates: string[];
}

export interface ServerAchievementRecord {
  badgeId: string;
  shareToken: string;
  isPublic: boolean;
  showDisplayName: boolean;
  earnedAt: string;
  revokedAt: string | null;
}

export interface ServerBadgeCatalogItem {
  id: string;
  title: string;
  description: string;
  category: 'Consistency' | 'Quantitative Risk' | 'Credit Risk' | 'Research & Strategy';
  tier: 'bronze' | 'silver' | 'gold';
  criteriaLabel: string;
}

export const SERVER_BADGE_CATALOG: ServerBadgeCatalogItem[] = [
  {
    id: 'first-lesson',
    title: 'First Quant Step',
    description: 'Completed your first Learning Center lesson.',
    category: 'Consistency',
    tier: 'bronze',
    criteriaLabel: 'Complete 1 lesson',
  },
  {
    id: 'five-lessons',
    title: 'Learning Explorer',
    description: 'Completed 5 lessons across the MathVest curriculum.',
    category: 'Consistency',
    tier: 'silver',
    criteriaLabel: 'Complete 5 lessons',
  },
  {
    id: 'fifteen-lessons',
    title: 'Knowledge Builder',
    description: 'Completed 15 lessons across quantitative research and risk.',
    category: 'Consistency',
    tier: 'gold',
    criteriaLabel: 'Complete 15 lessons',
  },
  {
    id: 'thirty-lessons',
    title: 'Quant Scholar',
    description: 'Completed 30 lessons across MathVest institutional modules.',
    category: 'Consistency',
    tier: 'gold',
    criteriaLabel: 'Complete 30 lessons',
  },
  {
    id: 'streak-7',
    title: 'Consistent Learner',
    description: 'Maintained a 7-day verified learning streak.',
    category: 'Consistency',
    tier: 'silver',
    criteriaLabel: '7-day streak',
  },
  {
    id: 'streak-30',
    title: 'Dedicated Researcher',
    description: 'Maintained a 30-day verified learning streak.',
    category: 'Consistency',
    tier: 'gold',
    criteriaLabel: '30-day streak',
  },
  {
    id: 'quiz-fundamentals',
    title: 'Market Mechanics',
    description: 'Passed the Trading Fundamentals mastery assessment.',
    category: 'Research & Strategy',
    tier: 'silver',
    criteriaLabel: 'Pass Fundamentals quiz',
  },
  {
    id: 'quiz-simulations',
    title: 'Strategy Researcher',
    description: 'Passed the Backtesting & Simulations mastery assessment.',
    category: 'Research & Strategy',
    tier: 'gold',
    criteriaLabel: 'Pass Simulations quiz',
  },
  {
    id: 'quiz-metrics',
    title: 'Risk & Performance Analyst',
    description: 'Passed the Risk & Performance Metrics mastery assessment.',
    category: 'Quantitative Risk',
    tier: 'gold',
    criteriaLabel: 'Pass Metrics quiz',
  },
  {
    id: 'quiz-paper-trading',
    title: 'Execution & Paper Trader',
    description: 'Passed the Paper Trading & Execution mastery assessment.',
    category: 'Research & Strategy',
    tier: 'silver',
    criteriaLabel: 'Pass Paper Trading quiz',
  },
  {
    id: 'quiz-strategies',
    title: 'Systematic Strategist',
    description: 'Passed the Systematic Strategies mastery assessment.',
    category: 'Research & Strategy',
    tier: 'gold',
    criteriaLabel: 'Pass Strategies quiz',
  },
  {
    id: 'credit-risk-explorer',
    title: 'Credit Risk Explorer',
    description: 'Completed core Credit Risk, Basel IRB, and Credit Spread lessons.',
    category: 'Credit Risk',
    tier: 'gold',
    criteriaLabel: 'Complete Credit Risk & OAS core lessons',
  },
];

export const BADGE_BY_ID = new Map(SERVER_BADGE_CATALOG.map((b) => [b.id, b]));

export function sanitizeTimezone(tz: unknown): string {
  if (typeof tz !== 'string' || !tz.trim()) return 'UTC';
  const candidate = tz.trim();
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return 'UTC';
  }
}

export function formatCalendarDateInTimezone(date: Date, timeZone: string): string {
  const safeTz = sanitizeTimezone(timeZone);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function previousCalendarDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 1, d - 1));
  return prev.toISOString().slice(0, 10);
}

export function computeStreakTransition(
  prev: { currentStreak: number; longestStreak: number; lastActiveDate: string | null },
  activityDate: string,
): { currentStreak: number; longestStreak: number; lastActiveDate: string; advanced: boolean } {
  if (prev.lastActiveDate === activityDate) {
    return {
      currentStreak: prev.currentStreak,
      longestStreak: prev.longestStreak,
      lastActiveDate: activityDate,
      advanced: false,
    };
  }
  const expectedPrev = previousCalendarDate(activityDate);
  const nextCurrent = prev.lastActiveDate === expectedPrev ? prev.currentStreak + 1 : 1;
  return {
    currentStreak: nextCurrent,
    longestStreak: Math.max(prev.longestStreak, nextCurrent),
    lastActiveDate: activityDate,
    advanced: true,
  };
}

export function evaluateEligibleBadgeIds(params: {
  completedLessons: string[];
  passedQuizzes: string[];
  longestStreak: number;
  currentStreak: number;
}): string[] {
  const earned = new Set<string>();
  const lessons = new Set(params.completedLessons);
  const quizzes = new Set(params.passedQuizzes);
  const bestStreak = Math.max(params.longestStreak, params.currentStreak);

  if (lessons.size >= 1) earned.add('first-lesson');
  if (lessons.size >= 5) earned.add('five-lessons');
  if (lessons.size >= 15) earned.add('fifteen-lessons');
  if (lessons.size >= 30) earned.add('thirty-lessons');

  if (bestStreak >= 7) earned.add('streak-7');
  if (bestStreak >= 30) earned.add('streak-30');

  if (quizzes.has('fundamentals')) earned.add('quiz-fundamentals');
  if (quizzes.has('simulations')) earned.add('quiz-simulations');
  if (quizzes.has('metrics')) earned.add('quiz-metrics');
  if (quizzes.has('paper-trading')) earned.add('quiz-paper-trading');
  if (quizzes.has('strategies')) earned.add('quiz-strategies');

  const creditCore = [
    'metrics/credit-risk-analytics',
    'metrics/ifrs9-ecl-staging',
    'metrics/vasicek-unexpected-loss',
    'metrics/spread-oas-ratings',
  ];
  if (creditCore.every((k) => lessons.has(k))) {
    earned.add('credit-risk-explorer');
  }

  return [...earned];
}

export async function getUserLearningOverview(userId: string): Promise<{
  completedLessons: string[];
  passedQuizzes: string[];
  streak: ServerStreakSnapshot;
  achievements: ServerAchievementRecord[];
}> {
  const pool = getPool();
  const [actRes, streakRes, achRes] = await Promise.all([
    pool.query<{ activity_type: string; topic_key: string; activity_date: string }>(
      `SELECT activity_type, topic_key, to_char(activity_date, 'YYYY-MM-DD') AS activity_date
         FROM user_learning_activities
        WHERE user_id = $1
        ORDER BY created_at ASC`,
      [userId],
    ),
    pool.query<{
      current_streak: number;
      longest_streak: number;
      last_activity_date: string | null;
      timezone: string;
      total_qualifying_activities: number;
    }>(
      `SELECT current_streak,
              longest_streak,
              to_char(last_activity_date, 'YYYY-MM-DD') AS last_activity_date,
              timezone,
              total_qualifying_activities
         FROM user_learning_streaks
        WHERE user_id = $1`,
      [userId],
    ),
    pool.query<{
      badge_id: string;
      share_token: string;
      is_public: boolean;
      show_display_name: boolean;
      earned_at: Date;
      revoked_at: Date | null;
    }>(
      `SELECT badge_id, share_token, is_public, show_display_name, earned_at, revoked_at
         FROM user_achievements
        WHERE user_id = $1
        ORDER BY earned_at DESC`,
      [userId],
    ),
  ]);

  const completedLessons: string[] = [];
  const passedQuizzes: string[] = [];
  const dateSet = new Set<string>();
  for (const row of actRes.rows as Array<{ activity_type: string; topic_key: string; activity_date: string }>) {
    dateSet.add(row.activity_date);
    if (row.activity_type === 'lesson_complete') completedLessons.push(row.topic_key);
    if (row.activity_type === 'quiz_pass') passedQuizzes.push(row.topic_key);
  }

  const s = streakRes.rows[0];
  return {
    completedLessons,
    passedQuizzes,
    streak: {
      currentStreak: s?.current_streak ?? 0,
      longestStreak: s?.longest_streak ?? 0,
      lastActiveDate: s?.last_activity_date ?? null,
      timezone: s?.timezone ?? 'UTC',
      totalQualifyingActivities: s?.total_qualifying_activities ?? 0,
      activeDates: [...dateSet].slice(-30),
    },
    achievements: achRes.rows.map((r) => ({
      badgeId: r.badge_id,
      shareToken: r.share_token,
      isPublic: r.is_public,
      showDisplayName: r.show_display_name,
      earnedAt: r.earned_at.toISOString(),
      revokedAt: r.revoked_at ? r.revoked_at.toISOString() : null,
    })),
  };
}

export async function recordQualifyingLearningActivity(params: {
  userId: string;
  activityType: QualifyingActivityType;
  topicKey: string;
  timezone?: string;
  idempotencyKey?: string;
  now?: Date;
}): Promise<{
  recorded: boolean;
  newlyAwardedBadges: string[];
  overview: Awaited<ReturnType<typeof getUserLearningOverview>>;
}> {
  const pool = getPool();
  const client = await pool.connect();
  const safeTz = sanitizeTimezone(params.timezone);
  const activityDate = formatCalendarDateInTimezone(params.now ?? new Date(), safeTz);
  const idem = params.idempotencyKey?.trim() || `${params.activityType}:${params.topicKey}`;

  let recorded = false;
  const newlyAwardedBadges: string[] = [];

  try {
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO user_learning_streaks (user_id, timezone)
       VALUES ($1, $2)
       ON CONFLICT (user_id) DO NOTHING`,
      [params.userId, safeTz],
    );

    const streakRow = await client.query<{
      current_streak: number;
      longest_streak: number;
      last_activity_date: string | null;
      total_qualifying_activities: number;
    }>(
      `SELECT current_streak,
              longest_streak,
              to_char(last_activity_date, 'YYYY-MM-DD') AS last_activity_date,
              total_qualifying_activities
         FROM user_learning_streaks
        WHERE user_id = $1
        FOR UPDATE`,
      [params.userId],
    );

    const ins = await client.query<{ id: string }>(
      `INSERT INTO user_learning_activities
         (user_id, activity_type, topic_key, activity_date, timezone, idempotency_key)
       VALUES ($1, $2, $3, $4::date, $5, $6)
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [params.userId, params.activityType, params.topicKey, activityDate, safeTz, idem],
    );

    if (ins.rows.length > 0) {
      recorded = true;
      const prev = streakRow.rows[0];
      const next = computeStreakTransition(
        {
          currentStreak: prev.current_streak,
          longestStreak: prev.longest_streak,
          lastActiveDate: prev.last_activity_date,
        },
        activityDate,
      );

      await client.query(
        `UPDATE user_learning_streaks
            SET current_streak = $2,
                longest_streak = $3,
                last_activity_date = $4::date,
                timezone = $5,
                total_qualifying_activities = total_qualifying_activities + 1,
                updated_at = now()
          WHERE user_id = $1`,
        [params.userId, next.currentStreak, next.longestStreak, next.lastActiveDate, safeTz],
      );

      const actAll = await client.query<{ activity_type: string; topic_key: string }>(
        `SELECT activity_type, topic_key FROM user_learning_activities WHERE user_id = $1`,
        [params.userId],
      );
      const actRows = actAll.rows as Array<{ activity_type: string; topic_key: string }>;
      const completedLessons = actRows
        .filter((r) => r.activity_type === 'lesson_complete')
        .map((r) => r.topic_key);
      const passedQuizzes = actRows
        .filter((r) => r.activity_type === 'quiz_pass')
        .map((r) => r.topic_key);

      const eligible = evaluateEligibleBadgeIds({
        completedLessons,
        passedQuizzes,
        longestStreak: next.longestStreak,
        currentStreak: next.currentStreak,
      });

      for (const badgeId of eligible) {
        const shareToken = crypto.randomBytes(18).toString('base64url');
        const badgeIns = await client.query<{ badge_id: string }>(
          `INSERT INTO user_achievements (user_id, badge_id, share_token)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id, badge_id) DO NOTHING
           RETURNING badge_id`,
          [params.userId, badgeId, shareToken],
        );
        if (badgeIns.rows.length > 0) newlyAwardedBadges.push(badgeId);
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  const overview = await getUserLearningOverview(params.userId);
  return { recorded, newlyAwardedBadges, overview };
}

export async function getPublicBadgeByToken(token: string): Promise<{
  found: boolean;
  revoked?: boolean;
  badge?: ServerBadgeCatalogItem;
  earnedAt?: string;
  displayName?: string | null;
  shareToken?: string;
}> {
  if (!token || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) {
    return { found: false };
  }
  const pool = getPool();
  const res = await pool.query<{
    badge_id: string;
    is_public: boolean;
    show_display_name: boolean;
    earned_at: Date;
    revoked_at: Date | null;
    name: string | null;
  }>(
    `SELECT ua.badge_id, ua.is_public, ua.show_display_name, ua.earned_at, ua.revoked_at, u.name
       FROM user_achievements ua
       JOIN users u ON u.id = ua.user_id
      WHERE ua.share_token = $1`,
    [token],
  );

  const row = res.rows[0];
  if (!row) return { found: false };
  if (!row.is_public || row.revoked_at) return { found: true, revoked: true };

  const badge = BADGE_BY_ID.get(row.badge_id);
  if (!badge) return { found: false };

  return {
    found: true,
    revoked: false,
    badge,
    earnedAt: row.earned_at.toISOString(),
    displayName: row.show_display_name && row.name?.trim() ? row.name.trim() : null,
    shareToken: token,
  };
}
