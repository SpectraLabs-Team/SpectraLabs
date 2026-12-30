import { NextResponse } from 'next/server';
import { CATEGORIES, getLessonByKey, lessonsIn } from '@/lib/learn';
import { getQuizForCategory, type QuizQuestion } from '@/lib/learn/progress';
import { buildQuizForLesson } from '@/lib/learn/lessonQuizzes';
import {
  recordQualifyingLearningActivity,
  type QualifyingActivityType,
} from '@/lib/server/learningEngine';
import { hit, tooMany } from '@/lib/server/rateLimit';
import { requireUser } from '@/lib/server/requireUser';

export const dynamic = 'force-dynamic';

interface ActivityBody {
  activityType?: QualifyingActivityType;
  topicKey?: string;
  timezone?: string;
  idempotencyKey?: string;
  answers?: Record<string, number>;
}

export async function POST(req: Request) {
  const userRes = await requireUser();
  if (userRes.res) return userRes.res;

  const rl = await hit(`learn:activity:${userRes.record.id}`, 60, 60_000);
  if (!rl.ok) return tooMany(rl.retryAfter);

  let body: ActivityBody = {};
  try {
    body = (await req.json()) as ActivityBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  const activityType = body.activityType;
  const topicKey = typeof body.topicKey === 'string' ? body.topicKey.trim() : '';

  if (
    activityType !== 'lesson_complete' &&
    activityType !== 'quiz_pass' &&
    activityType !== 'module_complete'
  ) {
    return NextResponse.json({ ok: false, error: 'Unsupported learning activity type.' }, { status: 400 });
  }

  if (activityType === 'lesson_complete') {
    const lesson = getLessonByKey(topicKey);
    if (!lesson) {
      return NextResponse.json({ ok: false, error: 'Unknown Learning Center lesson.' }, { status: 400 });
    }
  } else if (activityType === 'module_complete') {
    if (!CATEGORIES.some((c) => c.id === topicKey)) {
      return NextResponse.json({ ok: false, error: 'Unknown Learning Center module.' }, { status: 400 });
    }
  } else if (activityType === 'quiz_pass') {
    const isCat = CATEGORIES.some((c) => c.id === topicKey);
    const lesson = !isCat ? getLessonByKey(topicKey) : undefined;
    if (!isCat && !lesson) {
      return NextResponse.json({ ok: false, error: 'Unknown quiz target.' }, { status: 400 });
    }

    const questions: QuizQuestion[] = isCat
      ? getQuizForCategory(topicKey)
      : buildQuizForLesson(lesson!, lessonsIn(lesson!.category));
    const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
    const score = questions.reduce(
      (sum: number, q: QuizQuestion) => sum + (answers[q.id] === q.correctIndex ? 1 : 0),
      0,
    );
    const passThreshold = Math.ceil(questions.length * 0.66);
    if (score < passThreshold) {
      return NextResponse.json(
        {
          ok: false,
          passed: false,
          score,
          total: questions.length,
          error: `Quiz score ${score}/${questions.length} did not meet pass threshold (${passThreshold}/${questions.length}).`,
        },
        { status: 422 },
      );
    }
  }

  const result = await recordQualifyingLearningActivity({
    userId: userRes.record.id,
    activityType,
    topicKey,
    timezone: body.timezone,
    idempotencyKey: body.idempotencyKey,
  });

  return NextResponse.json(
    {
      ok: true,
      recorded: result.recorded,
      newlyAwardedBadges: result.newlyAwardedBadges,
      ...result.overview,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
