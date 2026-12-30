import { metricLesson } from '../build';

const BT = [{ label: 'Open Backtests', href: '/studio?tab=backtests' }];
const RISK = [{ label: 'Open Risk & Stress Lab', href: '/studio?tab=risk' }];

export const riskMetrics = [
  metricLesson({
    slug: 'sharpe-ratio',
    title: 'Sharpe Ratio',
    level: 'Intermediate',
    featured: true,
    summary: 'Risk-adjusted return: the average excess return per unit of volatility, annualized.',
    keywords: ['sharpe', 'sharpe risk adjusted', 'sharpe reward to risk', 'sr'],
    what: [
      'The Sharpe ratio divides the strategy’s average return above the risk-free rate by the standard deviation of its returns. It asks how much extra return you earned for each unit of variability you accepted.',
      'Spectra computes it on the period returns of the equity curve and annualizes it with the run’s periods-per-year setting.',
    ],
    why: [
      'Raw return rewards taking more risk. Sharpe lets you compare a quiet strategy and a volatile one on the same scale, and it is the basis of the Probabilistic and Deflated Sharpe ratios used to judge whether a backtest result is likely to be real.',
    ],
    formulas: [{ tex: String.raw`\text{Sharpe} = \frac{\overline{r} - r_f/\text{ppy}}{\sigma_r}\sqrt{\text{ppy}}` }],
    where: [
      '\\(\\overline{r}\\) is the mean of the period returns \\(r_t = E_t/E_{t-1} - 1\\).',
      '\\(\\sigma_r\\) is their sample standard deviation (divides by \\(n-1\\)).',
      '\\(r_f\\) is the annual risk-free rate from the run configuration (0 unless you set it).',
      '\\(\\text{ppy}\\) is periods per year (252 for daily bars by default).',
    ],
    engine:
      'Exactly the formula above (`spectra_engine::metrics`). The ratio is 0 when there are fewer than two returns or the returns never vary. It uses simple, not log, returns.',
    example: {
      intro: 'A daily strategy averages +0.05% a day with a daily standard deviation of 1.0%. The risk-free rate is 4% a year and ppy is 252.',
      steps: [
        'Daily risk-free rate: 0.04 / 252 = 0.0159%.',
        'Daily excess return: 0.0500% − 0.0159% = 0.0341%.',
        'Per-period Sharpe: 0.000341 / 0.010 = 0.0341.',
        'Annualize: 0.0341 × √252 = 0.0341 × 15.87 = 0.54.',
      ],
      result: 'The Sharpe ratio is **0.54**. With a risk-free rate of 0 it would be 0.79.',
    },
    high: 'More return per unit of volatility. Above about 1 is good for a single strategy after costs; above 2 or 3 on a backtest is unusual and worth checking for overfitting or look-ahead.',
    low: 'Little reward for the risk taken. A negative Sharpe means the strategy earned less than the risk-free rate.',
    misconceptions: [
      'A high Sharpe ratio does not guarantee future returns; it describes one sample of history.',
      'It treats upside and downside volatility the same. A strategy with rare large losses can have a fine Sharpe until the loss arrives; check the Sortino ratio, skewness and drawdown too.',
      'Sharpe ratios computed on different bar frequencies or with a wrong periods-per-year setting are not comparable.',
      'Trying many parameter sets and keeping the best Sharpe inflates it. The Deflated Sharpe Ratio corrects for that.',
    ],
    related: ['sortino-ratio', 'volatility', 'probabilistic-sharpe-ratio', 'deflated-sharpe-ratio', 'calmar-ratio'],
    platformLinks: [...BT, { label: 'Open Optimization Lab', href: '/studio?tab=optimization' }],
    interactive: 'equity-metrics',
  }),

  metricLesson({
    slug: 'sortino-ratio',
    title: 'Sortino Ratio',
    level: 'Intermediate',
    summary: 'Like the Sharpe ratio, but it only counts returns below the target as risk.',
    keywords: ['sortino', 'downside deviation', 'downside risk'],
    what: [
      'The Sortino ratio divides the average excess return by the **downside deviation**: how far, on average, returns fall below the target. Up-moves do not count against the strategy.',
    ],
    why: [
      'Investors mind losses more than gains. A strategy with occasional big up-days is penalized by Sharpe but not by Sortino, so comparing the two tells you whether volatility is mostly on the upside or the downside.',
    ],
    formulas: [
      { tex: String.raw`\text{Sortino} = \frac{\overline{r} - \tau}{\text{DD}_\tau}\sqrt{\text{ppy}}, \quad \tau = r_f/\text{ppy}` },
      { tex: String.raw`\text{DD}_\tau = \sqrt{\frac{1}{n}\sum_{t=1}^{n} \min(r_t - \tau,\ 0)^2}` },
    ],
    where: ['The downside deviation divides by **all** \\(n\\) returns, not only the negative ones.', '\\(\\tau\\) is the per-period risk-free rate, used as the minimum acceptable return.'],
    engine:
      'Computed in `spectra_engine::performance::sortino` with the run’s risk-free rate. It is shown as “—” when no return falls below the target (the downside deviation is zero and the ratio is undefined).',
    example: {
      intro: 'Daily returns average +0.05%, the risk-free rate is 0, and the downside deviation of the daily returns is 0.6%.',
      steps: ['Per-period ratio: 0.0005 / 0.006 = 0.0833.', 'Annualize: 0.0833 × √252 = 1.32.'],
      result: 'The Sortino ratio is **1.32**. If the same strategy’s Sharpe were 0.79, most of its volatility would be on the upside.',
    },
    high: 'Good return relative to downside moves.',
    low: 'Downside moves are large relative to the average return.',
    misconceptions: [
      'Sortino and Sharpe are not on directly comparable scales: Sortino is usually higher for the same strategy.',
      'An undefined Sortino on a short run (no losing periods) is not “infinitely good”; there is just too little data.',
    ],
    related: ['sharpe-ratio', 'volatility', 'skewness-and-kurtosis', 'maximum-drawdown'],
    platformLinks: BT,
  }),

  metricLesson({
    slug: 'calmar-ratio',
    title: 'Calmar Ratio',
    level: 'Intermediate',
    summary: 'Compound annual growth divided by the maximum drawdown: return per unit of worst-case pain.',
    keywords: ['calmar', 'return over drawdown', 'mar ratio'],
    what: ['The Calmar ratio compares how fast the strategy compounds (CAGR) with the deepest peak-to-trough fall it suffered (maximum drawdown).'],
    why: [
      'Drawdowns are what make people abandon strategies. Calmar tells you how many years of typical growth one worst drawdown represents: a Calmar of 0.5 means the worst fall was two years of growth.',
    ],
    formulas: [{ tex: String.raw`\text{Calmar} = \frac{\text{CAGR}}{\text{Max drawdown}}` }],
    engine:
      'Computed from the period returns (`performance::calmar`): CAGR over the deepest drawdown of the compounded return path. It is “—” when there was no drawdown at all.',
    example: {
      intro: 'A strategy compounds at 12% a year and its worst drawdown was 20%.',
      steps: ['Divide 0.12 by 0.20.'],
      result: 'The Calmar ratio is **0.6**.',
    },
    high: 'Growth is large compared with the worst fall. Above 1 is strong for a long backtest.',
    low: 'The worst drawdown is large compared with the growth; the strategy may be hard to hold through bad periods.',
    misconceptions: [
      'Maximum drawdown grows with the length of the history, so Calmar ratios from runs of different lengths are not comparable.',
      'A high Calmar on a short run may simply mean the bad period has not happened yet.',
    ],
    related: ['cagr', 'maximum-drawdown', 'sharpe-ratio', 'ulcer-index'],
    platformLinks: BT,
  }),

  metricLesson({
    slug: 'omega-ratio',
    title: 'Omega Ratio',
    level: 'Advanced',
    summary: 'The sum of gains above a threshold divided by the sum of losses below it, using the whole return distribution.',
    keywords: ['omega', 'gain loss ratio', 'threshold'],
    what: [
      'Omega splits every period return at a threshold (0 in Spectra) and compares the total size of the gains with the total size of the losses. It uses every return, not just the mean and standard deviation.',
    ],
    why: ['Because it does not assume returns are normally distributed, Omega captures skew and fat tails that Sharpe ignores.'],
    formulas: [{ tex: String.raw`\Omega(\theta) = \frac{\sum_t \max(r_t - \theta,\ 0)}{\sum_t \max(\theta - r_t,\ 0)}, \quad \theta = 0` }],
    engine: 'Computed by `performance::omega` at a zero threshold. It is “—” when no period return was below zero.',
    example: {
      intro: 'Over a run, the positive daily returns add up to 18.4% and the negative ones to −11.5%.',
      steps: ['Gains above 0: 18.4%.', 'Losses below 0: 11.5%.', 'Divide: 18.4 / 11.5.'],
      result: 'Omega is **1.6**: for every $1 lost in down periods, $1.60 was gained in up periods.',
    },
    high: 'Above 1 means gains outweigh losses at the threshold.',
    low: 'Below 1 means total losses exceed total gains: the strategy lost money on a simple-sum basis.',
    misconceptions: ['Omega at 0 is not the same as profit factor: Omega sums period returns of the equity curve, profit factor sums closed-trade P&L.'],
    related: ['profit-factor', 'sharpe-ratio', 'skewness-and-kurtosis'],
    platformLinks: BT,
  }),

  metricLesson({
    slug: 'volatility',
    title: 'Annualized Volatility',
    level: 'Beginner',
    featured: true,
    summary: 'How much returns vary from period to period, expressed as an annual standard deviation.',
    keywords: ['return standard deviation', 'annualized volatility', 'sigma', 'vol'],
    what: [
      'Volatility measures the spread of returns around their average. In a backtest it is the standard deviation of the equity curve’s period returns, scaled to a year. In the Risk & Stress Lab it is the model volatility used for the Monte Carlo simulation.',
    ],
    why: [
      'It is the most common measure of risk and the denominator of the Sharpe ratio. Higher volatility means a wider range of outcomes over any horizon and larger swings in account value.',
    ],
    formulas: [{ tex: String.raw`\sigma_{\text{ann}} = \sqrt{\frac{1}{n-1}\sum_{t=1}^{n}(r_t - \overline{r})^2}\ \times \sqrt{\text{ppy}}` }],
    where: ['Volatility scales with the square root of time, so daily volatility × √252 gives annual volatility.'],
    engine:
      'Backtests: sample standard deviation (n − 1) of the period returns times √ppy (`annualized_volatility`). It is 0 with fewer than two returns.',
    example: {
      intro: 'Daily returns have a standard deviation of 1.0% and ppy is 252.',
      steps: ['√252 = 15.87.', '1.0% × 15.87 = 15.87%.'],
      result: 'Annualized volatility is about **15.9%**, close to that of a broad equity index.',
    },
    high: 'Larger swings; returns are less predictable over short horizons. Not necessarily bad if the return is high enough.',
    low: 'Smoother returns. Very low volatility combined with steady gains can hide rare large losses (selling options, for example).',
    misconceptions: [
      'Volatility is not the same as loss: it counts up-moves and down-moves alike.',
      'Annualizing assumes returns are independent from one period to the next. Strategies with trending or mean-reverting returns break that assumption.',
    ],
    related: ['sharpe-ratio', 'sortino-ratio', 'value-at-risk', 'fundamentals/volatility'],
    platformLinks: [...BT, ...RISK],
    interactive: 'equity-metrics',
  }),

  metricLesson({
    slug: 'maximum-drawdown',
    title: 'Maximum Drawdown',
    level: 'Beginner',
    featured: true,
    summary: 'The largest peak-to-trough decline in portfolio value during the run.',
    keywords: ['max dd', 'drawdown', 'peak to trough', 'mdd'],
    what: [
      'At every point of the equity curve, the drawdown is how far equity sits below the highest value reached so far. The maximum drawdown is the deepest of those falls, as a positive fraction of the peak.',
    ],
    why: [
      'It is the clearest measure of how painful a strategy can be. A 50% drawdown needs a 100% gain to recover. Many traders set a maximum acceptable drawdown and reject strategies that exceed it, and the Risk Center can enforce a drawdown limit on paper trading.',
    ],
    diagram: { id: 'drawdown', caption: 'The drawdown is the gap between the running peak and current equity.' },
    formulas: [{ tex: String.raw`\text{MDD} = \max_t \frac{P_t - E_t}{P_t}, \quad P_t = \max_{s \le t} E_s` }],
    engine:
      'Computed on every point of the equity curve (`max_drawdown`, reported as a positive fraction). The drawdown chart is calculated the same way, so its lowest point equals the reported figure exactly.',
    example: {
      intro: 'Equity rises from $100,000 to a peak of $130,000, falls to $97,500, then recovers to $140,000.',
      steps: ['Peak before the fall: $130,000.', 'Trough: $97,500.', 'Fall: ($130,000 − $97,500) / $130,000 = 0.25.'],
      result: 'Maximum drawdown is **25%**, even though the run ended at a new high.',
    },
    high: 'A deeper worst fall: more capital at risk and a longer road back.',
    low: 'Shallower falls. A very low drawdown on a short run may just mean a bad period has not happened yet.',
    misconceptions: [
      'It is not the worst single-day loss; it can build over months of small losses.',
      'It is measured from a peak, not from the starting value: a run can be up overall and still have a large drawdown.',
      'Past maximum drawdown is a floor, not a ceiling, for future drawdowns.',
    ],
    related: ['drawdown-duration', 'calmar-ratio', 'ulcer-index', 'equity-curve', 'engine/risk-management'],
    platformLinks: [...BT, { label: 'Open Risk Center', href: '/studio?tab=risk-center' }],
    interactive: 'equity-metrics',
  }),

  metricLesson({
    slug: 'drawdown-duration',
    title: 'Current Drawdown, Underwater Time & Episodes',
    level: 'Intermediate',
    summary: 'How far below its peak the account ends, how long it stayed below a peak, and how many separate drawdowns it had.',
    keywords: ['current drawdown', 'longest underwater', 'drawdown episodes', 'recovery time', 'average drawdown'],
    what: [
      '**Current drawdown** is how far the final equity sits below the highest equity reached. **Longest underwater** is the longest run of consecutive periods spent below a previous peak. **Drawdown episodes** counts the separate stretches below a peak.',
    ],
    why: [
      'Depth is only half of the story. A 15% drawdown that recovers in two weeks feels very different from one that lasts two years. Long underwater periods are where strategies get abandoned.',
    ],
    formulas: [{ tex: String.raw`\text{DD}_t = \frac{P_t - E_t}{P_t}, \qquad \text{current} = \text{DD}_n` }],
    where: ['Underwater periods are periods where \\(E_t < P_t\\); the longest consecutive run of them is reported in periods (bars).'],
    engine:
      'Current drawdown and longest underwater come from `compute_drawdown_stats` on the equity curve. Episode counts and average episode depth come from `performance::drawdown_episodes` on the compounded returns: each separate stretch below the running peak is one episode, measured by its deepest point.',
    example: {
      intro: 'Equity: 100, 120, 90, 95, 130, 117.',
      steps: [
        'Running peak: 100, 120, 120, 120, 130, 130.',
        'Below the peak at 90 and 95 (two periods), then again at 117.',
        'Current drawdown: (130 − 117) / 130 = 10%.',
      ],
      result: 'Current drawdown **10%**, longest underwater **2 periods**, **2** drawdown episodes (the second still open).',
    },
    high: 'Long or frequent drawdowns: the strategy spends a lot of time below its best level.',
    low: 'Quick recoveries; the strategy rarely stays below its high-water mark.',
    misconceptions: ['Underwater time is counted in bars, so a value from hourly bars is not comparable with one from daily bars without converting.'],
    related: ['maximum-drawdown', 'ulcer-index', 'equity-curve'],
    platformLinks: BT,
  }),

  metricLesson({
    slug: 'ulcer-index',
    title: 'Ulcer Index',
    level: 'Advanced',
    summary: 'The root-mean-square of drawdowns: it rises with both the depth and the duration of time spent below a peak.',
    keywords: ['ulcer', 'drawdown risk', 'rms drawdown'],
    what: ['The Ulcer index squares the drawdown at every point, averages the squares and takes the square root. Deep drawdowns weigh heavily, and long ones count at every bar.'],
    why: ['Maximum drawdown looks at one point. The Ulcer index summarizes the whole drawdown experience in one number.'],
    formulas: [{ tex: String.raw`\text{UI} = \sqrt{\frac{1}{N}\sum_{t=1}^{N} \text{DD}_t^2}` }],
    where: ['\\(N\\) is the number of equity points and \\(\\text{DD}_t\\) the drawdown fraction at each.'],
    engine: 'Computed by `compute_drawdown_stats` over every equity point, with drawdowns as fractions (shown to four decimals).',
    example: {
      intro: 'Four equity points with drawdowns 0, 0.10, 0.05 and 0.',
      steps: ['Squares: 0, 0.01, 0.0025, 0.', 'Mean: 0.0125 / 4 = 0.003125.', 'Square root: 0.0559.'],
      result: 'The Ulcer index is **0.0559** (about 5.6%).',
    },
    high: 'Deep and/or long drawdowns.',
    low: 'Shallow, short drawdowns.',
    misconceptions: ['It is not a percentage loss you can expect; it is an average-like measure of how far below the peak you typically are.'],
    related: ['maximum-drawdown', 'drawdown-duration', 'calmar-ratio'],
    platformLinks: BT,
  }),

  metricLesson({
    slug: 'value-at-risk',
    title: 'Value at Risk (VaR)',
    level: 'Intermediate',
    featured: true,
    summary: 'A loss threshold: at a confidence level such as 95%, the loss that is exceeded only in the worst 5% of cases.',
    keywords: ['var', 'value at risk', 'tail risk', 'monte carlo var', 'historical var', 'confidence level'],
    what: [
      'VaR answers “how bad is a bad day (or week)?” A 95% one-day VaR of $20,000 means that on 95% of days the loss should be smaller than $20,000, and on the remaining 5% it is larger.',
      'Spectra reports VaR in two places with two methods. **Backtests** report a *historical* VaR of the strategy’s period returns. The **Risk & Stress Lab** reports a *Monte Carlo* VaR of the current portfolio over a chosen horizon.',
    ],
    why: [
      'It turns a distribution of outcomes into one number that can be compared with capital and limits. The Risk Center can enforce a maximum VaR as a percentage of equity.',
    ],
    formulas: [
      { tex: String.raw`\text{VaR}^{\text{hist}}_{95\%} = -\,r_{(k)}, \quad k = \lceil 0.05\,n \rceil`, caption: 'Backtests: the k-th smallest period return (nearest rank)' },
      { tex: String.raw`\text{VaR}^{\text{MC}}_{c} = Q_c(L_1, \dots, L_N)`, caption: 'Risk & Stress Lab: the c-quantile of N simulated losses, interpolated between order statistics' },
    ],
    where: ['\\(r_{(k)}\\) is the \\(k\\)-th smallest of the \\(n\\) returns; VaR is reported as a positive loss fraction.', '\\(L_i\\) is the simulated loss of path \\(i\\) over the horizon.'],
    engine:
      'Historical VaR (`compute_tail_stats`) needs at least 20 returns and never exceeds the worst loss in the sample. Monte Carlo VaR (`spectra_risk::metrics::value_at_risk`) sorts the simulated horizon losses and linearly interpolates the quantile at rank `c × (N − 1)`. The Monte Carlo model is a single aggregate position with geometric Brownian motion and zero drift, so it ignores correlations between assets; the lab shows how far the simulated value is from the exact closed-form value of the same model.',
    example: {
      intro: 'Risk & Stress Lab: a $1,000,000 portfolio with 20% annual volatility, a one-day horizon (1/252 of a year) and 95% confidence.',
      steps: [
        'One-day volatility: 20% × √(1/252) = 1.26%.',
        'The 5th-percentile normal draw is −1.645, so the 5%-worst one-day return is about e^(−0.00008 − 1.645 × 0.0126) − 1 = −2.06%.',
        'Loss at that point: 2.06% × $1,000,000.',
      ],
      result: 'The one-day 95% VaR is about **$20,600**. A 10,000-path Monte Carlo run lands within a small fraction of this.',
    },
    high: 'Larger potential losses at the chosen confidence.',
    low: 'Smaller potential losses, as far as the model or history can tell.',
    misconceptions: [
      'VaR is not the worst case. It says nothing about how big the losses beyond it are; expected shortfall does.',
      'A 99% VaR is not “safer” than a 95% one; it is a different, larger threshold for the same portfolio.',
      'VaR from a model is only as good as the model: the lab’s single-position GBM ignores correlations, gaps and fat tails (see EVT VaR).',
    ],
    related: ['expected-shortfall', 'evt-tail-risk', 'volatility', 'worst-period'],
    platformLinks: [...RISK, ...BT],
  }),

  metricLesson({
    slug: 'expected-shortfall',
    title: 'Expected Shortfall (CVaR)',
    level: 'Intermediate',
    summary: 'The average loss in the worst cases: the mean of all losses at or beyond the VaR threshold.',
    keywords: ['cvar', 'conditional value at risk', 'expected shortfall', 'es', 'tail loss'],
    what: ['Where VaR marks the edge of the tail, expected shortfall averages what happens inside it. A 95% expected shortfall is the average of the worst 5% of outcomes.'],
    why: ['Two portfolios can share a VaR while one has a much fatter tail. Expected shortfall sees the difference, which is why regulators and risk managers increasingly prefer it.'],
    formulas: [
      { tex: String.raw`\text{ES}^{\text{hist}}_{95\%} = -\frac{1}{k}\sum_{j=1}^{k} r_{(j)}`, caption: 'Backtests: mean of the k worst returns' },
      { tex: String.raw`\text{CVaR}_c = \operatorname{mean}\{L_i : L_i \ge \text{VaR}_c\}`, caption: 'Risk & Stress Lab' },
    ],
    engine:
      'Backtests average the returns up to and including the VaR rank (`expected_shortfall`). The Risk & Stress Lab averages every simulated loss at or beyond the Monte Carlo VaR (`conditional_var`).',
    example: {
      intro: 'A backtest has 100 daily returns. The five worst are −4.2%, −3.6%, −3.1%, −2.8% and −2.5%.',
      steps: ['k = ⌈0.05 × 100⌉ = 5, so VaR is the 5th worst: 2.5%.', 'Average the five: (4.2 + 3.6 + 3.1 + 2.8 + 2.5) / 5 = 3.24%.'],
      result: 'The 95% VaR is **2.5%** and the expected shortfall is **3.24%**.',
    },
    high: 'Bad periods are very bad on average.',
    low: 'The tail is thin: when losses exceed VaR they do not exceed it by much.',
    misconceptions: ['Expected shortfall is always at least as large as VaR at the same level; if a tool reports otherwise, something is wrong.'],
    related: ['value-at-risk', 'evt-tail-risk', 'worst-period', 'skewness-and-kurtosis'],
    platformLinks: [...RISK, ...BT],
  }),

  metricLesson({
    slug: 'evt-tail-risk',
    title: 'EVT VaR (Extreme Value Theory)',
    level: 'Advanced',
    summary: 'A tail estimate that fits a Generalized Pareto distribution to the largest simulated losses instead of relying on the normal shape.',
    keywords: ['evt', 'extreme value theory', 'gpd', 'peaks over threshold', 'evt fat tails'],
    what: [
      'Extreme Value Theory models only the extreme part of a distribution. The peaks-over-threshold method takes every loss beyond a high threshold (the 85th percentile in the Risk & Stress Lab) and fits a Generalized Pareto distribution (GPD) to the excesses. VaR and expected shortfall are then read from the fitted tail.',
    ],
    why: ['Real losses have fatter tails than the normal distribution. When the EVT estimate is well above the Monte Carlo VaR, the lab flags fat-tail risk.'],
    formulas: [{ tex: String.raw`\text{VaR}_c = u + \frac{\beta}{\xi}\left[\left(\frac{n}{N_u}(1-c)\right)^{-\xi} - 1\right]` }],
    where: ['\\(u\\) is the threshold, \\(N_u\\) the number of losses above it out of \\(n\\).', '\\(\\xi\\) (shape) and \\(\\beta\\) (scale) are the fitted GPD parameters; \\(\\xi > 0\\) means a fat tail.'],
    engine: 'The Risk & Stress Lab shows EVT VaR, EVT expected shortfall and the ratio of EVT VaR to Monte Carlo VaR when the fit succeeds.',
    example: {
      intro: 'A run reports Monte Carlo VaR $20,600 and EVT VaR $24,700.',
      steps: ['Tail ratio: 24,700 / 20,600 = 1.20.'],
      result: 'The EVT tail is **20% heavier** than the Gaussian estimate, and the lab badges the run as fat-tailed.',
    },
    high: 'A ratio well above 1 means the extreme losses are larger than the normal model suggests.',
    low: 'A ratio near or below 1 means the tail is within normal bounds.',
    misconceptions: ['EVT needs many tail observations; on few simulations or a short history the fitted shape parameter is very uncertain.'],
    related: ['value-at-risk', 'expected-shortfall', 'skewness-and-kurtosis'],
    platformLinks: RISK,
  }),

  metricLesson({
    slug: 'worst-period',
    title: 'Worst Period Return',
    level: 'Beginner',
    summary: 'The single worst bar-to-bar return of the equity curve.',
    keywords: ['worst day', 'worst return', 'largest loss'],
    what: ['The worst period is the most negative single return between two consecutive equity points: the worst day for daily bars.'],
    why: ['It shows the sharpest shock the strategy took, which matters for leverage, margin and stop-loss settings.'],
    formulas: [{ tex: String.raw`r_{\min} = \min_t \left(\frac{E_t}{E_{t-1}} - 1\right)` }],
    engine: 'Reported with the tail statistics (`worst_return`). Like VaR it needs at least 20 returns.',
    example: {
      intro: 'Equity is $104,000 one day and $99,840 the next.',
      steps: ['99,840 / 104,000 − 1 = −0.04.'],
      result: 'If no other day was worse, the worst period is **−4.0%**.',
    },
    high: 'A value near zero: no sharp single-period losses.',
    low: 'A large negative value: the strategy is exposed to sudden shocks such as gaps.',
    misconceptions: ['The worst period is not the maximum drawdown, which can build up over many periods.'],
    related: ['value-at-risk', 'maximum-drawdown', 'expected-shortfall'],
    platformLinks: BT,
  }),

  metricLesson({
    slug: 'skewness-and-kurtosis',
    title: 'Skewness & Excess Kurtosis',
    level: 'Advanced',
    summary: 'Shape statistics of the return distribution: skewness measures asymmetry, excess kurtosis measures how fat the tails are.',
    keywords: ['skew', 'kurtosis', 'fat tails', 'distribution shape', 'moments'],
    what: [
      '**Skewness** is negative when the left tail (losses) is longer than the right, and positive when large gains are more common than large losses. **Excess kurtosis** is 0 for a normal distribution and positive when extreme returns are more frequent than a normal distribution predicts.',
    ],
    why: [
      'Sharpe and volatility only use the first two moments. Strategies that earn small steady gains with rare large losses (negative skew, high kurtosis) look better on those numbers than they are. The Probabilistic and Deflated Sharpe ratios use skewness and kurtosis directly.',
    ],
    formulas: [
      { tex: String.raw`\text{Skew} = \frac{m_3}{m_2^{3/2}}, \qquad \text{Excess kurtosis} = \frac{m_4}{m_2^{2}} - 3` },
      { tex: String.raw`m_k = \frac{1}{n}\sum_{t=1}^{n}(r_t - \overline{r})^k` },
    ],
    engine:
      'Population moments (divide by n) of the equity curve’s period returns (`performance::skewness`, `performance::excess_kurtosis`). Skewness needs 3 returns and kurtosis 4; both are “—” if returns never vary.',
    example: {
      intro: 'A strategy has many small positive days and a few large negative ones.',
      steps: ['The few large negative deviations dominate the cubed terms, so \\(m_3\\) is negative.', 'The same rare large moves dominate the fourth powers, so \\(m_4 / m_2^2\\) is well above 3.'],
      result: 'You would see something like skewness **−1.2** and excess kurtosis **+6**: the classic profile of a strategy that picks up pennies in front of a steamroller.',
    },
    high: 'Positive skew: occasional big wins. High excess kurtosis: extreme moves (either way) are common.',
    low: 'Negative skew: occasional big losses. Excess kurtosis near 0: tails close to normal.',
    misconceptions: ['Both statistics are very noisy on short samples; one outlier can flip the sign of skewness.'],
    related: ['sharpe-ratio', 'sortino-ratio', 'probabilistic-sharpe-ratio', 'expected-shortfall'],
    platformLinks: BT,
  }),

  metricLesson({
    slug: 'leverage',
    title: 'Gross Leverage',
    level: 'Intermediate',
    summary: 'The total size of all positions, long and short, as a multiple of equity.',
    keywords: ['leverage', 'gross exposure', 'margin', 'leverage buying power'],
    what: [
      'Gross leverage adds up the absolute market value of every position and divides it by equity. 1.0× means positions are worth as much as the account; 2.0× means they are worth twice as much, financed by borrowing or shorting.',
      'The Studio sidebar shows the paper account’s gross leverage against its limit.',
    ],
    why: ['Leverage multiplies both returns and losses. The backtest ledger refuses fills that would exceed the configured gross leverage limit (1.0× by default), and the Risk Center can enforce a leverage limit before orders reach the broker.'],
    formulas: [{ tex: String.raw`\text{Gross leverage} = \frac{\sum_i |q_i \times p_i|}{\text{Equity}}` }],
    engine:
      'In backtests the ledger checks every fill against `max_gross_leverage`; a fill that would breach it is rejected and the order is marked Rejected. Set the limit to null to disable the check.',
    example: {
      intro: 'Equity is $100,000, you hold $90,000 of stock A and are short $40,000 of stock B.',
      steps: ['Gross exposure: |90,000| + |−40,000| = $130,000.', 'Divide by equity: 130,000 / 100,000.'],
      result: 'Gross leverage is **1.3×**. With the default 1.0× limit the engine would have refused the fill that took it past 1.0×.',
    },
    high: 'More exposure per dollar of capital: bigger swings and margin risk.',
    low: 'Less exposure; part of the capital is idle in cash.',
    misconceptions: ['Net exposure can be near zero while gross leverage is high (a long/short book); hedged does not mean unlevered.'],
    related: ['exposure', 'engine/risk-management', 'paper-trading/account-balances'],
    platformLinks: [{ label: 'Open Risk Center', href: '/studio?tab=risk-center' }, ...BT],
  }),
  metricLesson({
    slug: 'concentration-hhi',
    title: 'Concentration (HHI)',
    level: 'Intermediate',
    summary: 'How much of the portfolio sits in a few positions: the Herfindahl index of its gross weights, and the effective number of holdings it implies.',
    keywords: ['hhi', 'herfindahl', 'concentration', 'hhi diversification', 'effective n', 'position weight'],
    what: [
      'The Herfindahl–Hirschman index (HHI) squares each position’s share of the portfolio’s gross exposure and adds the squares. It is 1 when one position holds everything and falls toward 0 as the exposure spreads over more positions.',
      'The Portfolio Studio shows HHI in points (HHI × 10,000) and the effective number of holdings, 1 / HHI.',
    ],
    why: ['A concentrated portfolio can lose heavily on one bad name even when it holds many tickers. HHI shows that in one number, and the Monte Carlo risk simulation is only as informative as the positions it is given.'],
    formulas: [
      { tex: String.raw`w_i = \frac{|q_i\,p_i|}{\sum_j |q_j\,p_j|}` },
      { tex: String.raw`\text{HHI} = \sum_i w_i^2, \qquad N_{\text{eff}} = \frac{1}{\text{HHI}}` },
    ],
    where: ['Positions with zero value add nothing; the sums run over the positions that have exposure.'],
    engine:
      'Computed by `Portfolio::hhi` in `spectra-risk` from the gross weights (the Risk Lab metric `hhi`). The Portfolio Studio computes the same value in the browser and shows whether the two agree. Bands: below 1,000 points unconcentrated, 1,000 to 1,800 moderate, above 1,800 highly concentrated.',
    example: {
      intro: 'Three positions with market values $50,000, $30,000 and $20,000 (gross exposure $100,000).',
      steps: ['Weights: 0.50, 0.30 and 0.20.', 'Squares: 0.25 + 0.09 + 0.04 = 0.38.', 'Effective holdings: 1 / 0.38 = 2.63.'],
      result: 'HHI is **0.38** (3,800 points), which is highly concentrated, and the portfolio behaves like **2.6** equal holdings. Three equal positions would give 0.33, so this book is more concentrated than an equal split.',
    },
    high: 'Exposure sits in a few names, so one position dominates the risk.',
    low: 'Exposure is spread over many names. The lowest possible value for N positions is 1/N.',
    misconceptions: [
      'HHI uses gross weights, so a short position counts as much as a long one of the same size.',
      'A low HHI does not mean the positions are unrelated: ten stocks that move together are still one concentrated risk.',
    ],
    related: ['leverage', 'exposure', 'value-at-risk'],
    platformLinks: [{ label: 'Open Portfolio Studio', href: '/studio?tab=portfolio' }, { label: 'Open Risk & Stress Lab', href: '/studio?tab=risk' }],
  }),
  metricLesson({
    slug: 'credit-risk-analytics',
    title: 'Credit Risk & Basel IRB (PD, LGD, EAD, ECL & Vasicek UL)',
    level: 'Intermediate',
    summary:
      'Credit Risk Analytics measures how much a loan or bond book could lose if borrowers default—both on average (Expected Credit Loss) and in a severe downturn (Unexpected Loss). Every facility is driven by PD, LGD, and EAD.',
    what: [
      'Probability of Default (PD), Loss Given Default (LGD = 1 − Recovery), and Exposure at Default (EAD) are the three core inputs for every credit facility.',
      '12-Month ECL covers Stage 1 expected losses, while Lifetime ECL covers Stage 2/3 exposures.',
    ],
    why: [
      'Expected Credit Loss (ECL) is the baseline reserve you expect to lose over 12 months (Stage 1) or lifetime (Stage 2/3).',
      'Unexpected Loss (Vasicek UL at 99.9% IRB) captures tail losses when defaults cluster together in a recession, which determines economic capital.',
    ],
    formulas: [
      { tex: String.raw`\text{ECL}_{12m} = \text{EAD} \times \text{PD}_{12m} \times \text{LGD}` },
      { tex: String.raw`\text{UL}_{\text{Vasicek}} = \text{CreditVaR}(\alpha) - \text{ECL}_{12m}` },
    ],
    where: ['EAD combines drawn balances plus Credit Conversion Factor (CCF) × undrawn commitments; Borrower HHI tracks single-name concentration (>15% single-borrower or >20% sub-IG triggers breach flags).'],
    engine:
      'Computed in Credit Risk Analytics using IFRS 9 staging for 12M/Lifetime ECL, a single-factor Gaussian copula (ASRF) with Basel corporate asset correlation R(PD) ∈ [0.12, 0.24] for Vasicek UL, and discrete Markov exponentiation for multi-year rating migration.',
    example: {
      intro: 'A $10M BBB facility with 12M PD = 0.50% and LGD = 45%.',
      steps: ['12M ECL = $10M × 0.005 × 0.45 = $22,500.', 'At 99.9% IRB confidence, correlated tail Credit VaR is higher than $22.5K; the excess is Unexpected Loss.'],
      result: 'Expected loss is **$22.5K** (0.225% of EAD), while Vasicek UL sizes the capital buffer needed for correlated downturn defaults.',
    },
    high: 'High ECL or UL indicates heavy sub-investment-grade exposure, high LGD (low collateral recovery), or concentrated single-borrower risk.',
    low: 'Low ECL and UL reflect an investment-grade, well-diversified book with strong collateral recovery.',
    misconceptions: [
      'Expected Credit Loss is not a worst-case loss—it is only the probability-weighted average; capital buffers must cover Unexpected Loss.',
      'A low portfolio PD can still hide severe concentration risk if one borrower exceeds 15% of total EAD.',
    ],
    related: ['value-at-risk', 'leverage'],
    platformLinks: [{ label: 'Open Credit Risk Analytics', href: '/studio?tab=credit-risk' }],
  }),
  metricLesson({
    slug: 'ccr-netting-collateral',
    title: 'ISDA Netting & CSA Collateral in Counterparty Risk',
    level: 'Intermediate',
    summary:
      'Without netting, a bank with +$10M and -$8M trades against the same dealer has $10M of credit exposure. An ISDA Master Agreement nets them to $2M, and a CSA collateral agreement posts cash/treasuries against the remainder.',
    what: [
      'Netting Benefit (%): fraction of gross mark-to-market exposure eliminated by offsetting positive and negative trades.',
      'Collateral Coverage (%): fraction of net exposure covered by posted CSA variation/initial margin.',
    ],
    why: ['ISDA netting and CSA margining routinely cut OTC derivative counterparty exposure by 60–90%.'],
    formulas: [
      { tex: String.raw`\text{RC}_{\text{net}} = \max(0, \sum_i \text{MtM}_i - \text{Collateral})` },
    ],
    where: ['Shown in the Exposure & Collateral tab of Counterparty Credit Risk (CCR).'],
    engine: 'Computed across all netting sets in CounterpartyRiskLab using bilateral ISDA netting and CSA thresholds.',
    example: {
      intro: 'Gross positive MtM = $13.05M, offsetting negative MtM = -$7.75M, posted CSA = $5.05M.',
      steps: ['Netting reduces $13.05M to $5.30M.', 'Collateral further reduces residual uncollateralized exposure.'],
      result: 'Netting and CSA margining dramatically shrink the capital required for OTC derivatives.',
    },
    high: 'High netting/collateral benefit means strong legal and margin protection.',
    low: 'Low benefit means uncollateralized or one-way exposures.',
    misconceptions: ['Collateral does not eliminate risk completely—if a counterparty defaults during a sharp move, exposure can jump during the Margin Period of Risk (MPOR).'],
    related: ['value-at-risk'],
    platformLinks: [{ label: 'Open Counterparty Credit Risk', href: '/studio?tab=counterparty-risk' }],
  }),
  metricLesson({
    slug: 'ccr-pfe-epe',
    title: 'PFE vs. EPE & ENE (Counterparty Exposure Profile)',
    level: 'Intermediate',
    summary:
      'Because derivative values fluctuate over time, current Replacement Cost is not enough. Monte Carlo paths simulate future MtM from Spot to 5Y/10Y to measure average (EPE) and worst-case (PFE) credit exposure.',
    what: [
      'PFE (95% / 99%): tail quantile of future positive exposure—analogous to VaR for counterparty credit.',
      'EPE / Effective EPE: time-averaged expected positive exposure used for Basel EAD.',
    ],
    why: ['PFE sets credit limits per counterparty, while Effective EPE drives regulatory capital.'],
    formulas: [
      { tex: String.raw`\text{EE}(t) = \mathbb{E}[\max(0, V_t)]` },
    ],
    where: ['Plotted in the Simulated Counterparty Exposure Profile chart in CCR.'],
    engine: 'Simulated via Monte Carlo paths per netting set from Spot to 2Y/5Y/10Y.',
    example: {
      intro: 'A 5Y interest-rate swap book with $5.30M current RC.',
      steps: ['As rates diffuse, 99% PFE peaks at $29.71M around 2Y–3Y before amortizing toward maturity.'],
      result: 'Peak PFE ($29.71M) is nearly **5.6×** current Replacement Cost ($5.30M).',
    },
    high: 'High Peak PFE relative to RC indicates long-dated, volatile, or unmargined derivatives.',
    low: 'Low PFE indicates short-dated or tightly margined positions.',
    misconceptions: ['ENE (Expected Negative Exposure) is not a credit asset—it represents what you owe the counterparty on average.'],
    related: ['value-at-risk'],
    platformLinks: [{ label: 'Open Counterparty Credit Risk', href: '/studio?tab=counterparty-risk' }],
  }),
  metricLesson({
    slug: 'ccr-wrong-way-risk',
    title: 'Wrong-Way Risk (WWR) in Counterparty Credit',
    level: 'Advanced',
    summary:
      'Wrong-Way Risk occurs when exposure and counterparty credit quality are adversely correlated—for example, buying oil puts from an oil producer, or FX forwards with a local bank during a currency crisis.',
    what: [
      'Specific WWR: legal/structural link (e.g., buying CDS protection from an affiliate).',
      'General WWR: macro correlation between market factors and counterparty PD.',
    ],
    why: ['Ignoring WWR understates Expected Positive Exposure (EPE) precisely when the counterparty is most likely to default.'],
    formulas: [
      { tex: String.raw`\text{EPE}_{\text{WWR}} = \text{EPE} \times (1 + \text{WWR Uplift})` },
    ],
    where: ['Shown in the Aggregate EPE KPI and Mitigation & WWR Waterfall in CCR.'],
    engine: 'Applies correlation-driven WWR uplift factors per netting set in CounterpartyRiskLab.',
    example: {
      intro: 'Aggregate EPE = $5.66M with +22.7% WWR uplift.',
      steps: ['WWR-Adjusted EPE = $5.66M × 1.227 = $6.94M.'],
      result: 'Wrong-Way Risk adds **$1.28M** (+22.7%) to effective exposure.',
    },
    high: 'WWR uplift > 20% triggers a breach flag and requires tighter collateral or wrong-way haircuts.',
    low: 'Near-zero WWR uplift means market exposure is independent of counterparty default.',
    misconceptions: ['WWR is not diversification—it is adverse tail correlation that amplifies loss at default.'],
    related: ['value-at-risk'],
    platformLinks: [{ label: 'Open Counterparty Credit Risk', href: '/studio?tab=counterparty-risk' }],
  }),
  metricLesson({
    slug: 'ifrs9-ecl-staging',
    title: 'IFRS 9 Staging & 12M vs. Lifetime ECL',
    level: 'Intermediate',
    summary:
      'IFRS 9 splits credit facilities into three stages based on credit deterioration since origination. Performing loans (Stage 1) hold a 12-month ECL reserve, while deteriorated or defaulted loans (Stage 2/3) hold a full Lifetime ECL reserve.',
    what: [
      'Stage 1 (Performing): 12-Month ECL = EAD × PD_12m × LGD.',
      'Stage 2 (Underperforming / SICR) & Stage 3 (Defaulted): Discounted Lifetime ECL across remaining maturity.',
    ],
    why: ['Moving a borrower from Stage 1 to Stage 2 can multiply the required loss reserve several-fold because multi-year cumulative PD replaces 12-month PD.'],
    formulas: [
      { tex: String.raw`\text{ECL}_{12m} = \text{EAD} \times \text{PD}_{12m} \times \text{LGD}` },
    ],
    where: ['Used in Credit Risk Analytics KPIs and the Facility Drill-Down table.'],
    engine: 'Computed per facility in Credit Risk Analytics using constant hazard-rate cumulative PD when observed lifetime PD is not supplied.',
    example: {
      intro: 'A $10M 3-year facility with 1% annual PD and 45% LGD.',
      steps: ['Stage 1 (12M ECL): $10M × 1% × 45% = $45,000.', 'Stage 2 (3Y Lifetime ECL): cumulative PD ≈ 2.97%, so Lifetime ECL ≈ $133,650 (discounted).'],
      result: 'Stage 2 requires nearly **3×** the reserve of Stage 1.',
    },
    high: 'High Lifetime ECL relative to 12M ECL signals long-dated maturities or Stage 2/3 deterioration.',
    low: 'Close 12M and Lifetime ECLs indicate short maturities or predominantly Stage 1 performing loans.',
    misconceptions: ['Stage 2 does not mean the borrower has defaulted—it means credit risk has increased significantly since origination.'],
    related: ['credit-risk-analytics'],
    platformLinks: [{ label: 'Open Credit Risk Analytics', href: '/studio?tab=credit-risk' }],
  }),
  metricLesson({
    slug: 'vasicek-unexpected-loss',
    title: 'Vasicek Unexpected Loss & Credit VaR (Basel IRB)',
    level: 'Advanced',
    summary:
      'Expected Credit Loss is the average loss in normal times. Unexpected Loss (Vasicek UL at 99.9% Basel IRB) measures how much worse losses can get in a severe downturn when borrowers default together.',
    what: [
      'Credit VaR(α) is the α-quantile (e.g. 99.9%) of the portfolio loss distribution.',
      'Unexpected Loss = Credit VaR(α) − 12M ECL.',
    ],
    why: ['Banks and institutional credit desks hold economic capital against Unexpected Loss so they survive 1-in-1,000-year downturns.'],
    formulas: [
      { tex: String.raw`\text{UL}_{\text{Vasicek}} = \text{CreditVaR}(\alpha) - \text{ECL}_{12m}` },
    ],
    where: ['Shown in the Unexpected Loss KPI card and the EAD & Vasicek UL by Rating chart.'],
    engine: 'Uses the Basel Asymptotic Single Risk Factor (ASRF) Gaussian copula with corporate asset correlation R(PD) ∈ [0.12, 0.24].',
    example: {
      intro: 'A $110M corporate book with $628.5K 12M ECL and $5.83M Credit VaR (99.9%).',
      steps: ['Unexpected Loss = $5.83M − $0.63M = $5.20M.'],
      result: 'The portfolio needs **$5.20M** in unexpected loss capital beyond its **$628.5K** expected loss reserve.',
    },
    high: 'High UL indicates concentrated sub-investment-grade exposure or high systemic correlation.',
    low: 'Low UL reflects high-grade (AAA–A) borrowers with low default correlation.',
    misconceptions: ['Unexpected Loss is not a prediction of next year’s loss—it is a tail-risk capital buffer.'],
    related: ['credit-risk-analytics', 'value-at-risk'],
    platformLinks: [{ label: 'Open Credit Risk Analytics', href: '/studio?tab=credit-risk' }],
  }),
  metricLesson({
    slug: 'markov-rating-migration',
    title: 'Markov Rating Migration Matrices',
    level: 'Intermediate',
    summary:
      'A rating migration matrix shows the probability (%) that a borrower starting in a row rating (e.g. BBB) moves to any column rating (e.g. BB or Default D) over the selected horizon.',
    what: [
      'Rows = starting credit rating; Columns = ending credit rating.',
      'Diagonal cells = probability of staying in the same rating; cells to the right = downgrades or default.',
    ],
    why: ['Credit losses don’t just come from immediate defaults—downgrades from BBB to BB/B widen spreads and increase future default risk.'],
    formulas: [
      { tex: String.raw`T^{(h)} = T^h` },
    ],
    where: ['Displayed in the Stress & Migration tab of Credit Risk Analytics.'],
    engine: 'Computed via time-homogeneous discrete Markov matrix exponentiation over 1Y, 3Y, or 5Y horizons.',
    example: {
      intro: 'A BBB borrower over a 3Y horizon.',
      steps: ['Diagonal (BBB → BBB) might be ~72%, upgrades (to A/AA) ~10%, and downgrades/default ~18%.'],
      result: 'Longer horizons (5Y vs 1Y) spread probability away from the diagonal toward downgrades and default.',
    },
    high: 'High off-diagonal right-side mass means significant downgrade/default migration risk.',
    low: 'High diagonal mass means rating stability.',
    misconceptions: ['The Default (D) row is an absorbing state—once defaulted, a borrower stays in D (100%).'],
    related: ['credit-risk-analytics'],
    platformLinks: [{ label: 'Open Credit Risk Analytics', href: '/studio?tab=credit-risk' }],
  }),
  metricLesson({
    slug: 'credit-stress-testing',
    title: 'Credit Stress Testing & Recovery Haircuts',
    level: 'Intermediate',
    summary:
      'In a recession, two things happen at once: more borrowers default (PD rises) and collateral values drop (LGD rises). Stress testing quantifies how much 12M ECL and Unexpected Loss jump under adverse scenarios.',
    what: [
      'PD Shock: multiplies or adds basis points to baseline 12M PD.',
      'Recovery Haircut (LGD Shock): reduces collateral recovery, increasing LGD = 1 − Recovery.',
    ],
    why: ['A 2× PD shock combined with a 15% recovery haircut can more than triple portfolio Expected Credit Loss.'],
    formulas: [
      { tex: String.raw`\text{ECL}_{\text{stress}} = \text{EAD} \times \text{PD}_{\text{shocked}} \times \text{LGD}_{\text{shocked}}` },
    ],
    where: ['Shown in the Stress & Migration tab of Credit Risk Analytics.'],
    engine: 'Re-evaluates every facility under baseline, adverse, and severe macro scenarios plus live What-If sliders.',
    example: {
      intro: 'A facility with PD = 1% and LGD = 40% (ECL = 0.40% of EAD).',
      steps: ['Under stress: PD doubles to 2% and LGD rises to 55%.', 'Stressed ECL = 2% × 55% = 1.10% of EAD.'],
      result: 'Expected loss jumps **2.75×** from 0.40% to 1.10% of EAD.',
    },
    high: 'Large stressed-to-baseline ECL ratios indicate cyclical or collateral-sensitive exposure.',
    low: 'Small stress sensitivity indicates defensive, well-collateralized investment-grade borrowers.',
    misconceptions: ['Stressing PD alone underestimates recession losses because collateral recoveries also fall when everyone sells at once.'],
    related: ['credit-risk-analytics'],
    platformLinks: [{ label: 'Open Credit Risk Analytics', href: '/studio?tab=credit-risk' }],
  }),
  metricLesson({
    slug: 'spread-cs01-duration',
    title: 'CS01 & Spread Duration in Fixed Income',
    level: 'Intermediate',
    summary:
      'CS01 (Credit Spread 01) measures the dollar mark-to-market change of a bond or credit portfolio for a +1 basis point (0.01%) widening in credit spreads.',
    what: [
      'Spread Duration: percentage price sensitivity to a 100 bps parallel shift in credit spreads.',
      'CS01 ($/bp) ≈ Market Value × Spread Duration × 0.0001.',
    ],
    why: ['CS01 lets fixed-income desks aggregate spread risk across bonds of different maturities into a single dollar sensitivity number.'],
    formulas: [
      { tex: String.raw`\text{CS01} \approx \text{MV} \times D_{\text{spread}} \times 10^{-4}` },
    ],
    where: ['Shown in the Aggregate CS01 KPI card and Instrument Drill-Down in Credit Spread Risk.'],
    engine: 'Computed per instrument in CreditSpreadRiskLab using analytical spread duration and convexity.',
    example: {
      intro: 'A $10M corporate bond with Spread Duration = 5.0 years.',
      steps: ['CS01 = $10,000,000 × 5.0 × 0.0001 = $5,000 per bp.'],
      result: 'A +10 bps widening costs **-$50,000** (before convexity).',
    },
    high: 'High CS01 means long-dated or large credit exposure sensitive to spread widening.',
    low: 'Low CS01 indicates short-duration or small credit positions.',
    misconceptions: ['CS01 measures spread risk, not interest-rate (Treasury) duration—though both move bond prices.'],
    related: ['value-at-risk'],
    platformLinks: [{ label: 'Open Credit Spread Risk', href: '/studio?tab=credit-spread-risk' }],
  }),
  metricLesson({
    slug: 'spread-oas-ratings',
    title: 'Option-Adjusted Spread (OAS) & Rating Tiers',
    level: 'Intermediate',
    summary:
      'OAS is the yield spread over the risk-free benchmark curve after adjusting for embedded options (like callability). Lower-rated issuers (BB/B) trade at wider OAS than AAA–A.',
    what: [
      'Weighted Avg OAS (bps): market-value weighted credit spread across the bond book.',
      'Rating & Sector Spreads: compare where spread compensation is concentrated.',
    ],
    why: ['Tracking OAS by rating and sector reveals whether you are being paid adequately for credit risk.'],
    formulas: [
      { tex: String.raw`\text{OAS}_{\text{port}} = \sum_i w_i \,\text{OAS}_i` },
    ],
    where: ['Shown in the Fixed Income Market Value KPI and Spreads & Dynamics tab.'],
    engine: 'Aggregated by market-value weights across all fixed-income positions.',
    example: {
      intro: '50% AA bonds at 60 bps OAS and 50% BB bonds at 340 bps OAS.',
      steps: ['Weighted Avg OAS = 0.5 × 60 + 0.5 × 340 = 200 bps.'],
      result: 'The portfolio earns **200 bps** over the benchmark curve.',
    },
    high: 'High OAS signals higher yield compensation—and higher default/downgrade risk.',
    low: 'Low OAS reflects high-grade, defensive issuers.',
    misconceptions: ['A wider OAS is not free return—it prices in higher expected default and spread volatility.'],
    related: ['value-at-risk'],
    platformLinks: [{ label: 'Open Credit Spread Risk', href: '/studio?tab=credit-spread-risk' }],
  }),
  metricLesson({
    slug: 'spread-var-cvar',
    title: 'Credit Spread Widening Risk',
    level: 'Advanced',
    summary:
      'Spread VaR estimates the worst-case mark-to-market loss from spread widening at a given confidence level (95% or 99%) over a 1D, 10D, or 21D horizon; Spread CVaR is the average loss beyond VaR.',
    what: [
      'Spread VaR: quantile of spread-driven MtM loss.',
      'Spread CVaR (Expected Shortfall): expected loss in the tail beyond Spread VaR.',
    ],
    why: ['Credit spreads gap wider in risk-off regimes, so CVaR captures fat-tail widening better than VaR alone.'],
    formulas: [
      { tex: String.raw`\text{CVaR}_\alpha = \mathbb{E}[L \mid L \ge \text{VaR}_\alpha]` },
    ],
    where: ['Shown in the Spread VaR KPI card in Credit Spread Risk.'],
    engine: 'Computed from historical spread-change volatility scaled to the selected horizon.',
    example: {
      intro: '99% 10D Spread VaR = $1.20M, Spread CVaR = $1.65M.',
      steps: ['In the worst 1% of 10-day windows, losses average $1.65M.'],
      result: 'CVaR (**$1.65M**) is 37.5% larger than VaR (**$1.20M**).',
    },
    high: 'High Spread VaR/CVaR indicates long spread duration in volatile high-yield sectors.',
    low: 'Low Spread VaR/CVaR reflects short-dated investment-grade bonds.',
    misconceptions: ['Spread VaR only captures mark-to-market spread moves, not outright default jumps.'],
    related: ['value-at-risk'],
    platformLinks: [{ label: 'Open Credit Spread Risk', href: '/studio?tab=credit-spread-risk' }],
  }),
  metricLesson({
    slug: 'cva-credit-valuation-adjustment',
    title: 'Credit Valuation Adjustment (CVA)',
    level: 'Advanced',
    summary:
      'CVA is the expected loss in market value of an OTC derivative portfolio due to the counterparty defaulting before maturity, combining Expected Exposure, Probability of Default, and Loss Given Default.',
    keywords: ['cva', 'credit valuation adjustment', 'counterparty default', 'xva'],
    what: [
      'CVA translates counterparty credit exposure (EE/EPE profile) into a dollar adjustment against mark-to-market derivative value.',
      'It increases when the counterparty’s credit spread widens, when exposure grows over time, or when recovery assumptions fall.',
    ],
    why: ['Under IFRS 13 and Basel III, derivatives desks must price and manage CVA alongside market risk so reported MtM reflects counterparty credit quality.'],
    formulas: [
      { tex: String.raw`\text{CVA} \approx \text{LGD} \sum_{t} \text{DF}(t)\,\text{EE}(t)\,\Delta\text{PD}(t)` },
    ],
    where: ['Shown in Counterparty Credit Risk (CCR) alongside EPE, Peak PFE, and Wrong-Way Risk.'],
    engine: 'Computed in `spectra_risk::counterparty` from each counterparty netting set’s WWR-adjusted EPE, LGD, and 12-month default probability.',
    example: {
      intro: 'A netting set has $10M WWR-adjusted EPE, 60% LGD (40% recovery), and 2% cumulative default probability.',
      steps: ['CVA ≈ $10M × 0.60 × 0.02 = $120,000.'],
      result: 'The desk holds **$120,000** as a counterparty credit adjustment.',
    },
    high: 'High CVA indicates uncollateralized, long-dated exposure to weaker credit-rated counterparties.',
    low: 'Low CVA reflects daily CSA margining, strong netting, or investment-grade counterparties.',
    misconceptions: ['CVA is not the worst-case default loss (that is closer to Peak PFE × LGD); it is the probability-weighted expected cost.'],
    related: ['ccr-pfe-epe', 'ccr-wrong-way-risk', 'ccr-netting-collateral'],
    platformLinks: [{ label: 'Open Counterparty Credit Risk', href: '/studio?tab=counterparty-risk' }],
  }),
  metricLesson({
    slug: 'strategy-survival-lab',
    title: 'Strategy Survival Lab: Nine-Test Robustness Suite',
    level: 'Intermediate',
    summary:
      'A battery of nine independent stress checks (costs, slippage, regime splits, parameter sensitivity, out-of-sample, bootstrap, and Monte Carlo) designed to expose fragile backtests before deploying capital.',
    keywords: ['survival lab', 'strategy survival', 'nine-test robustness', 'slippage stress', 'regime split', 'parameter perturbation', 'fragility'],
    what: [
      'Instead of collapsing strategy quality into one score, the Strategy Survival Lab runs **nine independent pass/fail and diagnostic checks** on a completed backtest run.',
      'A strategy that only survives at zero slippage or a single lucky parameter pair will fail quickly under cost/slippage shocks or perturbation.',
    ],
    why: ['Most backtests fail live not from coding errors, but from fragility: thin edge wiped out by execution costs, regime shifts, or overfitting.'],
    formulas: [
      { tex: String.raw`\text{Net Edge} = \mathbb{E}[R_{\text{gross}}] - \text{Fees} - \text{Slippage}(\text{stressed})` },
    ],
    where: ['Available inside any completed backtest run in the Studio (`Strategy Survival Lab`).'],
    engine: 'Queued via `/api/v1/runs/{run_id}/survival` and executed asynchronously by `spectra-worker`, emitting per-test diagnostics with no blended composite score.',
    example: {
      intro: 'A mean-reversion strategy earns Sharpe 1.6 at 2 bps slippage but drops to Sharpe 0.1 at 10 bps.',
      steps: ['Headline backtest looks strong.', 'Slippage stress exposes that transaction costs consume almost all alpha.'],
      result: 'The strategy is flagged as **cost-fragile** before any paper or live capital is risked.',
    },
    high: 'Passing most independent checks indicates the edge is not reliant on a single market regime or razor-thin cost assumption.',
    low: 'Failures across cost, regime, or perturbation checks signal overfitting or unrealistic fill assumptions.',
    misconceptions: ['Passing all nine checks does not guarantee future profit—it only rules out common historical fragility modes.'],
    related: ['probabilistic-sharpe-ratio', 'value-at-risk'],
    platformLinks: [{ label: 'Open Strategy Studio', href: '/studio?tab=strategies' }],
  }),
  metricLesson({
    slug: 'probability-of-backtest-overfitting',
    title: 'Probability of Backtest Overfitting (PBO) & Deflated Sharpe',
    level: 'Advanced',
    summary:
      'PBO measures the probability that the best-performing strategy in-sample underperforms the median strategy out-of-sample across Combinatorially Symmetric Cross-Validation (CSCV) splits.',
    keywords: ['pbo', 'overfitting', 'cscv', 'deflated sharpe', 'dsr', 'multiple testing', 'holdout'],
    what: [
      'When you test dozens or hundreds of parameter combinations, the highest in-sample Sharpe ratio is biased upward by pure luck (multiple-testing bias).',
      'CSCV partitions return series into S even blocks, tests all combinations of S/2 training vs S/2 testing blocks, and records the out-of-sample rank of the in-sample winner.',
    ],
    why: [
      'A high headline Sharpe ratio from a parameter sweep is meaningless if PBO > 50% — it signals you selected noise rather than signal.',
      'Deflated Sharpe Ratio (DSR) adjusts the observed Sharpe for trial count, return skewness, and kurtosis.',
    ],
    formulas: [
      { tex: String.raw`\text{PBO} = \mathbb{P}(\lambda_c \le 0), \quad \lambda_c = \ln\left(\frac{\omega_c}{1 - \omega_c}\right)` },
      { tex: String.raw`\text{DSR} = \Phi\left(\frac{(\widehat{\text{SR}} - \text{SR}_0)\sqrt{T-1}}{\sqrt{1 - \hat{\gamma}_3 \widehat{\text{SR}} + \frac{\hat{\gamma}_4 - 1}{4}\widehat{\text{SR}}^2}}\right)` },
    ],
    where: [
      '`ω_c` is the out-of-sample relative rank (in `(0, 1)`) of the in-sample optimal configuration on split `c`.',
      '`SR_0` is the expected maximum Sharpe under `N` independent trials; `γ_3` and `γ_4` are sample skewness and kurtosis.',
    ],
    engine:
      'Computed in Optimization Lab (`spectra-research` CSCV + DSR) using all trial return streams from a parameter sweep and verified against the sealed Holdout Vault.',
    example: {
      intro: 'Across 16 CSCV splits of a 24-trial SMA grid, the in-sample winner ranks below the out-of-sample median in 10 splits.',
      steps: ['10 of 16 splits yield logit λ ≤ 0.', 'PBO = 10 / 16 = 62.5%.'],
      result: 'With **PBO = 62.5%**, the sweep is likely overfit and should not be promoted to paper or live trading.',
    },
    high: 'PBO > 50% warns that in-sample optimization is fitting noise and tends to degrade out-of-sample.',
    low: 'PBO < 20% with high DSR indicates the top configuration generalizes consistently across unseen splits.',
    misconceptions: [
      'A high Walk-Forward Efficiency on 2 folds does not guarantee low PBO if 100+ parameter combinations were searched.',
    ],
    related: ['probabilistic-sharpe-ratio', 'strategy-survival-lab'],
    platformLinks: [{ label: 'Open Optimization Lab', href: '/studio?tab=optimization' }],
  }),
  metricLesson({
    slug: 'effective-n',
    title: 'Effective N (Inverse HHI Diversification)',
    level: 'Intermediate',
    summary:
      'Effective N measures how many equal-weighted positions would produce the same weight concentration as your portfolio, computed as the reciprocal of the Herfindahl-Hirschman Index.',
    keywords: ['effective n', 'hhi', 'diversification', 'concentration', 'weights'],
    what: [
      'Effective N (`1 / Σ w_i²`) summarizes portfolio weight concentration into a single intuitive count of equal-sized bets.',
      'An equal-weight portfolio of 10 stocks has Effective N = 10.0; if one stock is 70% of gross exposure, Effective N drops sharply toward 1–2.',
    ],
    why: [
      'Counting total holdings can be misleading when 2 positions dominate 80% of capital.',
      'Explicitly distinguishing weight-based Effective N from correlation-adjusted independent bets prevents false confidence when holdings are highly correlated (e.g., 5 semiconductor stocks).',
    ],
    formulas: [
      { tex: String.raw`N_{\text{eff}} = \frac{1}{\sum_{i=1}^{K} w_i^2}, \quad w_i = \frac{|\text{MV}_i|}{\sum_j |\text{MV}_j|}` },
    ],
    where: [
      '`w_i` is each position’s share of total gross market value.',
      'Note: `N_eff` reflects **weight concentration only** — if all holdings move together (`ρ ≈ 0.9`), true independent bets are fewer than `N_eff`.',
    ],
    engine:
      'Computed in `lib/portfolio.ts` (`portfolioStats`) and labeled explicitly with weight-concentration provenance in Ask MathVest and Portfolio Studio.',
    example: {
      intro: 'A 3-stock portfolio with weights 60%, 30%, and 10%.',
      steps: ['HHI = 0.60² + 0.30² + 0.10² = 0.36 + 0.09 + 0.01 = 0.46.', 'Effective N = 1 / 0.46 = 2.17.'],
      result: 'Although you hold 3 names, weight concentration is equivalent to **2.17** equal-sized positions.',
    },
    high: 'Effective N close to total holdings count means weights are balanced without single-name dominance.',
    low: 'Effective N near 1–2 signals severe single-name concentration.',
    misconceptions: [
      'Weight-based Effective N does NOT measure statistical correlation — holding 10 correlated tech stocks still carries high factor concentration.',
    ],
    related: ['concentration-hhi', 'correlation'],
    platformLinks: [{ label: 'Open Portfolio Studio', href: '/studio?tab=portfolio' }],
  }),
  metricLesson({
    slug: 'yield-curve-2s10s',
    title: 'US Treasury Yield Curve & 2s10s Slope',
    level: 'Intermediate',
    summary:
      'The 2s10s slope measures the spread between 10-Year and 2-Year US Treasury yields in basis points, serving as a key macroeconomic indicator of monetary policy and recession risk.',
    keywords: ['yield curve', '2s10s', 'dgs2', 'dgs10', 'treasury', 'inversion', 'fred'],
    what: [
      'In normal expansions, long-term 10Y Treasury yields exceed short-term 2Y yields to compensate investors for duration and inflation risk (positive slope).',
      'When central bank tightening pushes 2Y yields above 10Y yields, the curve inverts (negative 2s10s slope).',
    ],
    why: [
      'Yield curve shifts directly affect fixed-income duration, credit spread valuation, equity discount rates, and macro regime classification.',
    ],
    formulas: [
      { tex: String.raw`\text{Slope}_{2\text{s}10\text{s}}\;(\text{bps}) = (y_{10\text{Y}} - y_{2\text{Y}}) \times 100` },
    ],
    where: [
      '`y_10Y` and `y_2Y` are FRED constant-maturity yields (`DGS10`, `DGS2`) reported in percentage points (`%`).',
      'Multiplying percentage difference by 100 converts to basis points (`1% = 100 bps`).',
    ],
    engine:
      'Retrieved server-side from the Federal Reserve Economic Data (FRED) API (`DGS2`, `DGS10`) with observation dates preserved and displayed in Credit Spread Risk and Ask MathVest.',
    example: {
      intro: 'DGS10 = 4.05% and DGS2 = 4.20%.',
      steps: ['Difference = 4.05 − 4.20 = −0.15 percentage points.', 'In basis points: −0.15 × 100 = −15 bps.'],
      result: 'A **−15 bps** 2s10s slope indicates an inverted Treasury curve.',
    },
    high: 'Positive (> +50 bps) reflects a steep upward-sloping curve typical of early-cycle recovery.',
    low: 'Negative (< 0 bps) indicates an inverted curve associated with tight monetary policy.',
    misconceptions: [
      'Curve inversion does not specify exact recession timing; un-inversion (bull steepening) often occurs right as growth slows.',
    ],
    related: ['spread-oas-ratings', 'spread-cs01-duration'],
    platformLinks: [{ label: 'Open Credit Spread Risk', href: '/studio?tab=credit-spread-risk' }],
  }),
];
