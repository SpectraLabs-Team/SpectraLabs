export interface StreakState {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null;
  activeDates: string[];
  totalCheckIns: number;
}

export const STREAK_STORAGE_KEY = 'spectra_learning_streak_v1';
export const STREAK_UPDATED_EVENT = 'spectra-streak-updated';

export const EMPTY_STREAK_STATE: StreakState = {
  currentStreak: 0,
  longestStreak: 0,
  lastActiveDate: null,
  activeDates: [],
  totalCheckIns: 0,
};

function todayIso(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function yesterdayIso(date = new Date()): string {
  const prev = new Date(date.getTime() - 86_400_000);
  return prev.toISOString().slice(0, 10);
}

export function loadStreakState(): StreakState {
  if (typeof window === 'undefined') return EMPTY_STREAK_STATE;
  try {
    const raw = window.localStorage.getItem(STREAK_STORAGE_KEY);
    if (!raw) return EMPTY_STREAK_STATE;
    const parsed = JSON.parse(raw) as Partial<StreakState>;
    return {
      currentStreak: typeof parsed.currentStreak === 'number' ? parsed.currentStreak : 0,
      longestStreak: typeof parsed.longestStreak === 'number' ? parsed.longestStreak : 0,
      lastActiveDate: typeof parsed.lastActiveDate === 'string' ? parsed.lastActiveDate : null,
      activeDates: Array.isArray(parsed.activeDates) ? parsed.activeDates : [],
      totalCheckIns: typeof parsed.totalCheckIns === 'number' ? parsed.totalCheckIns : 0,
    };
  } catch {
    return EMPTY_STREAK_STATE;
  }
}

export function saveStreakState(state: StreakState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(STREAK_UPDATED_EVENT, { detail: state }));
  } catch {
    // ignore storage errors
  }
}

export function recordStreakActivity(now = new Date()): { state: StreakState; justCheckedIn: boolean } {
  const current = loadStreakState();
  const today = todayIso(now);
  const yesterday = yesterdayIso(now);

  if (current.lastActiveDate === today) {
    return { state: current, justCheckedIn: false };
  }

  const nextStreak = current.lastActiveDate === yesterday ? current.currentStreak + 1 : 1;
  const nextLongest = Math.max(current.longestStreak, nextStreak);
  const nextDates = Array.from(new Set([...current.activeDates, today])).slice(-30);

  const nextState: StreakState = {
    currentStreak: nextStreak,
    longestStreak: nextLongest,
    lastActiveDate: today,
    activeDates: nextDates,
    totalCheckIns: current.totalCheckIns + 1,
  };
  saveStreakState(nextState);
  return { state: nextState, justCheckedIn: true };
}

export function getLast7DaysActivity(activeDates: string[], now = new Date()): { date: string; label: string; active: boolean }[] {
  const set = new Set(activeDates);
  const out: { date: string; label: string; active: boolean }[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 86_400_000);
    const iso = todayIso(d);
    const label = d.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2);
    out.push({ date: iso, label, active: set.has(iso) });
  }
  return out;
}

export function getStreakMotivation(streak: number): {
  headline: string;
  motivation: string;
  tier: string;
} {
  if (streak <= 0) {
    return {
      headline: 'Start Your Quant Learning Streak Today',
      motivation: 'Complete a lesson, pass a quiz, or check in to ignite Day 1 of your momentum spike.',
      tier: 'Ready',
    };
  }
  if (streak === 1) {
    return {
      headline: 'Congratulations on Day 1! Your Streak Has Started',
      motivation: 'Every consistent trader starts with Day 1. Keep showing up daily and watch your curve spike up!',
      tier: 'First Spark',
    };
  }
  if (streak <= 4) {
    return {
      headline: `Congratulations! ${streak}-Day Streak — Momentum Spiking Up!`,
      motivation: 'You are building real quantitative discipline. One more day pushes your consistency ahead of the pack.',
      tier: 'Rising Spike',
    };
  }
  if (streak <= 6) {
    return {
      headline: `Congrats on ${streak} Straight Days! Unstoppable Momentum`,
      motivation: 'Your knowledge curve is compounding fast. Share your streak milestone and inspire others!',
      tier: 'Blazing',
    };
  }
  return {
    headline: `Elite ${streak}-Day Streak! Congratulations, Quant Champion`,
    motivation: `${streak} consecutive days of compounding edge. Post your milestone and keep the spike climbing!`,
    tier: 'Unstoppable',
  };
}

export function buildStreakShareLinks(streak: number, longest: number, siteUrl = 'https://spectralabs.in/learn') {
  const days = Math.max(1, streak);
  const text = `I just hit a ${days}-day learning streak (best: ${Math.max(days, longest)} days) on Spectra Labs Learning Center! Compounding quant & trading discipline every day. #QuantFinance #TradingStreak #SpectraLabs`;
  const encodedText = encodeURIComponent(text);
  const encodedUrl = encodeURIComponent(siteUrl);
  return {
    shareText: text,
    linkedinUrl: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
    xUrl: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
    whatsappUrl: `https://wa.me/?text=${encodeURIComponent(`${text} ${siteUrl}`)}`,
  };
}
