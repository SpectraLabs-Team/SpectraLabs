export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface AchievementBadge {
  id: string;
  title: string;
  description: string;
  tier: 'bronze' | 'silver' | 'gold';
  categoryId?: string;
}

export interface QuizResult {
  score: number;
  total: number;
  passed: boolean;
  passedAt: string;
}

export interface LearnProgressState {
  completedLessons: string[]; // "category/slug"
  quizResults: Record<string, QuizResult>; // keyed by categoryId
  unlockedBadges: string[];
}

export const LEARN_PROGRESS_STORAGE_KEY = 'spectra_learn_progress_v1';

export const EMPTY_LEARN_PROGRESS: LearnProgressState = {
  completedLessons: [],
  quizResults: {},
  unlockedBadges: [],
};

export const ACHIEVEMENT_BADGES: AchievementBadge[] = [
  {
    id: 'first-lesson',
    title: 'First Quant Step',
    description: 'Completed your first Learning Center lesson.',
    tier: 'bronze',
  },
  {
    id: 'five-lessons',
    title: 'Learning Explorer',
    description: 'Completed 5 lessons across the MathVest curriculum.',
    tier: 'silver',
  },
  {
    id: 'fifteen-lessons',
    title: 'Knowledge Builder',
    description: 'Completed 15 lessons across quantitative research and risk.',
    tier: 'gold',
  },
  {
    id: 'thirty-lessons',
    title: 'Quant Scholar',
    description: 'Completed 30 lessons across MathVest institutional modules.',
    tier: 'gold',
  },
  {
    id: 'streak-7',
    title: 'Consistent Learner',
    description: 'Maintained a 7-day verified learning streak.',
    tier: 'silver',
  },
  {
    id: 'streak-30',
    title: 'Dedicated Researcher',
    description: 'Maintained a 30-day verified learning streak.',
    tier: 'gold',
  },
  {
    id: 'quiz-fundamentals',
    title: 'Market Mechanics Certified',
    description: 'Passed the Trading Fundamentals mastery quiz.',
    tier: 'silver',
    categoryId: 'fundamentals',
  },
  {
    id: 'quiz-simulations',
    title: 'Backtest & Simulation Certified',
    description: 'Passed the Simulations & Backtesting mastery quiz.',
    tier: 'gold',
    categoryId: 'simulations',
  },
  {
    id: 'quiz-metrics',
    title: 'Risk & Performance Analyst',
    description: 'Passed the Metrics & Risk Analytics mastery quiz.',
    tier: 'gold',
    categoryId: 'metrics',
  },
  {
    id: 'quiz-paper-trading',
    title: 'Execution & Paper Trader',
    description: 'Passed the Paper Trading & Execution mastery quiz.',
    tier: 'silver',
    categoryId: 'paper-trading',
  },
  {
    id: 'quiz-strategies',
    title: 'Systematic Strategist',
    description: 'Passed the Systematic Strategies mastery quiz.',
    tier: 'gold',
    categoryId: 'strategies',
  },
  {
    id: 'credit-risk-explorer',
    title: 'Credit Risk Explorer',
    description: 'Completed core Credit Risk, Basel IRB, and Credit Spread lessons.',
    tier: 'gold',
  },
];

const DEFAULT_QUIZ: QuizQuestion[] = [
  {
    id: 'def-1',
    prompt: 'Why is out-of-sample validation important before deploying a strategy?',
    options: [
      'It checks whether performance holds on unseen data rather than overfitting noise.',
      'It guarantees zero drawdowns in live trading.',
      'It removes all brokerage commissions and slippage.',
    ],
    correctIndex: 0,
    explanation: 'Out-of-sample testing verifies that a strategy generalizes beyond the historical window used for tuning.',
  },
  {
    id: 'def-2',
    prompt: 'What does Sharpe Ratio measure?',
    options: [
      'Total gross leverage used by a portfolio.',
      'Excess return earned per unit of return volatility.',
      'Maximum single-day trading volume.',
    ],
    correctIndex: 1,
    explanation: 'Sharpe Ratio divides excess return (above the risk-free rate) by the portfolio standard deviation.',
  },
  {
    id: 'def-3',
    prompt: 'Why do realistic backtests model slippage and commissions?',
    options: [
      'To inflate simulated CAGR.',
      'To account for market impact, spread, and execution friction.',
      'To skip historical price bars.',
    ],
    correctIndex: 1,
    explanation: 'Execution costs and slippage can turn a high-turnover theoretical edge into a net loss in live markets.',
  },
];

export const CATEGORY_QUIZZES: Record<string, QuizQuestion[]> = {
  fundamentals: [
    {
      id: 'fund-1',
      prompt: 'What is the bid-ask spread?',
      options: [
        'The difference between the highest buyer bid and lowest seller ask.',
        'The annual dividend yield of an equity.',
        'The overnight margin interest rate.',
      ],
      correctIndex: 0,
      explanation: 'Crossing the spread with a market order incurs an immediate implicit transaction cost.',
    },
    {
      id: 'fund-2',
      prompt: 'When does a limit buy order execute?',
      options: [
        'At any market price immediately, regardless of level.',
        'Only at your specified limit price or lower.',
        'Only after market close.',
      ],
      correctIndex: 1,
      explanation: 'A buy limit caps the maximum price you are willing to pay per share.',
    },
    {
      id: 'fund-3',
      prompt: 'What does position sizing control?',
      options: [
        'Exchange opening hours.',
        'How much capital and risk is allocated to each trade.',
        'Historical bar timestamps.',
      ],
      correctIndex: 1,
      explanation: 'Sizing determines drawdown exposure and portfolio volatility far more than entry timing alone.',
    },
  ],
  simulations: [
    {
      id: 'sim-1',
      prompt: 'What is lookahead bias in a backtest?',
      options: [
        'Using future price or fundamental data that was not yet known at decision time.',
        'Running a strategy on a 10-year window.',
        'Using daily bars instead of 1-minute bars.',
      ],
      correctIndex: 0,
      explanation: 'Spectra enforces point-in-time `known_at_ns` timestamps so strategies never peek at future bars.',
    },
    {
      id: 'sim-2',
      prompt: 'What does Monte Carlo Value at Risk (VaR 99%) estimate?',
      options: [
        'The average profit on winning days.',
        'The loss threshold exceeded only in the worst 1% of simulated outcomes.',
        'The exact closing price tomorrow.',
      ],
      correctIndex: 1,
      explanation: 'VaR(99%) marks the 99th percentile tail loss over the chosen horizon.',
    },
    {
      id: 'sim-3',
      prompt: 'Why use a Holdout Vault dataset?',
      options: [
        'To keep an untouched out-of-sample benchmark safe from repeated parameter tuning.',
        'To double execution speed.',
        'To disable risk checks.',
      ],
      correctIndex: 0,
      explanation: 'Sealing a holdout dataset prevents data snooping and gives an honest final generalization check.',
    },
  ],
  metrics: [
    {
      id: 'met-1',
      prompt: 'How does Sortino Ratio differ from Sharpe Ratio?',
      options: [
        'Sortino penalizes only downside volatility below the target return.',
        'Sortino ignores returns completely.',
        'Sortino only applies to options.',
      ],
      correctIndex: 0,
      explanation: 'Unlike Sharpe, Sortino does not penalize upside volatility spikes.',
    },
    {
      id: 'met-2',
      prompt: 'What does Expected Shortfall (CVaR) measure beyond VaR?',
      options: [
        'The broker commission per share.',
        'The average loss given that losses exceed the VaR cutoff.',
        'The portfolio beta to the S&P 500.',
      ],
      correctIndex: 1,
      explanation: 'CVaR captures tail severity — how bad the average loss is inside the worst tail.',
    },
    {
      id: 'met-3',
      prompt: 'What does a Portfolio Beta of 1.25 indicate?',
      options: [
        'The strategy historically moves 25% more than the benchmark on average.',
        'The strategy has 0% correlation to the market.',
        'The strategy holds 125% cash.',
      ],
      correctIndex: 0,
      explanation: 'Beta measures linear sensitivity to benchmark market movements.',
    },
  ],
  'paper-trading': [
    {
      id: 'pap-1',
      prompt: 'Why do live paper fills differ slightly from backtest fills (execution gap)?',
      options: [
        'Live bid-ask spreads, partial fills, latency, and order queue position.',
        'Paper trading uses random stock symbols.',
        'Backtests ignore timestamps.',
      ],
      correctIndex: 0,
      explanation: 'Real order books have spread, queue priority, and latency friction.',
    },
    {
      id: 'pap-2',
      prompt: 'What is the purpose of a pre-trade Kill Switch?',
      options: [
        'To immediately block new risk-increasing orders during emergencies while allowing flattening.',
        'To delete historical orders.',
        'To increase leverage automatically.',
      ],
      correctIndex: 0,
      explanation: 'A kill switch halts new exposure while still permitting position-closing orders.',
    },
    {
      id: 'pap-3',
      prompt: 'What does Time in Force `DAY` mean?',
      options: [
        'The order remains open for 365 days.',
        'Unfilled limit/stop orders expire automatically at the end of the regular trading session.',
        'The order only executes at midnight.',
      ],
      correctIndex: 1,
      explanation: 'DAY orders cancel automatically at market close if not filled.',
    },
  ],
};

export function getQuizForCategory(categoryId: string): QuizQuestion[] {
  return CATEGORY_QUIZZES[categoryId] ?? DEFAULT_QUIZ;
}

export function loadLearnProgress(): LearnProgressState {
  if (typeof window === 'undefined') return EMPTY_LEARN_PROGRESS;
  try {
    const raw = window.localStorage.getItem(LEARN_PROGRESS_STORAGE_KEY);
    if (!raw) return EMPTY_LEARN_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<LearnProgressState>;
    return {
      completedLessons: Array.isArray(parsed.completedLessons) ? parsed.completedLessons : [],
      quizResults: parsed.quizResults && typeof parsed.quizResults === 'object' ? parsed.quizResults : {},
      unlockedBadges: Array.isArray(parsed.unlockedBadges) ? parsed.unlockedBadges : [],
    };
  } catch {
    return EMPTY_LEARN_PROGRESS;
  }
}

export function saveLearnProgress(state: LearnProgressState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LEARN_PROGRESS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function computeUnlockedBadges(state: LearnProgressState): string[] {
  const badges = new Set<string>(state.unlockedBadges);
  if (state.completedLessons.length >= 1) badges.add('first-lesson');
  if (state.completedLessons.length >= 5) badges.add('five-lessons');
  if (state.completedLessons.length >= 10) badges.add('ten-lessons');
  for (const badge of ACHIEVEMENT_BADGES) {
    if (badge.categoryId && state.quizResults[badge.categoryId]?.passed) {
      badges.add(badge.id);
    }
  }
  return Array.from(badges);
}

export function buildBadgeShareLinks(badge: AchievementBadge, siteUrl = 'https://MathVest.in/learn') {
  const shareText = `I just earned the "${badge.title}" achievement badge on MathVest Learning Center! #QuantFinance #AlgorithmicTrading #MathVest`;
  const encodedText = encodeURIComponent(shareText);
  const encodedUrl = encodeURIComponent(siteUrl);
  return {
    shareText,
    xUrl: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
    linkedinUrl: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
    whatsappUrl: `https://wa.me/?text=${encodeURIComponent(`${shareText} ${siteUrl}`)}`,
  };
}
