//! Spectra Labs research validation: parameter sweeps with a trial ledger,
//! walk-forward validation, PSR/DSR, PBO, trade analysis, benchmark-relative
//! statistics and the Strategy Survival Lab. Ported from the C++ reference
//! (`quantforge` v0.6.0); reports are text-identical.

pub mod alerts;
pub mod alpha;
pub mod attribution;
pub mod benchmark;
pub mod company_profile;
pub mod company_research;
pub mod formula;
pub mod gap;
pub mod indicators;
pub mod patterns;
pub mod pbo;
pub mod portfolio_basket;
pub mod scorecard;
pub mod screener;
pub mod stats;
pub mod survival;
pub mod sweep;
pub mod trades;
pub mod validation;
pub mod walkforward;

pub use alerts::{
    AlertCondition, AlertDefinition, AlertEvent, AlertManager, FormulaEvaluator, TriggerFrequency,
    DEFAULT_FORMULA_STEPS,
};
pub use alpha::{
    compute_forward_returns, fit_signal_half_life, fractional_ranks, generate_builtin_signal,
    run_signal_test, spearman_correlation, BuiltinSignal, DecayResult, IcSummary, PriceBar, QuantileAnalysis,
    SignalGateThreshold, SignalTestReport, SignalValue, DEFAULT_HORIZONS, DEFAULT_QUANTILES,
};
pub use attribution::{
    combine_attributions, compute_pnl_attribution, CostDecomposition, DirectionalAttribution,
    InstrumentAttribution, PnlAttribution, WaterfallStep,
};
pub use benchmark::{aligned_returns, benchmark_returns, compute_benchmark_metrics, BenchmarkMetrics};
pub use company_profile::{
    data_age_days, latest_annual_period, ratio_lines, restatements, tie_out_checks, valuation_history,
    CheckStatus, RatioLine, Revision, TieOutCheck, ValuationHistory, ValuationPoint,
    DEFAULT_TIE_OUT_TOLERANCE, DERIVED_FIELDS, STALE_AFTER_DAYS, VALUATION_MULTIPLES, VALUATION_WINDOW_YEARS,
};
pub use company_research::{
    compute_ratios, evaluate_health_scorecard, evaluate_health_scorecard_as_of, latest_period,
    multiple_percentile, prior_year_period, statement_as_of, CompanyRatios, FinancialHealthScorecard,
    FinancialStatementItems, HealthScoreCheck, RuleOutcome, StatementAsOf, StatementTieOut, STATEMENT_FIELDS,
};
pub use formula::{
    evaluate_formula, parse_formula, run_idea_scanner, BinaryOp, Expr, FormulaError, IdeaSignal, SeriesField,
    UnaryOp,
};
pub use gap::{
    compute_backtest_to_paper_gap, BacktestFillRecord, GapAlert, GapAlertStatus, GapAttribution, GapMetrics,
    GapReport, GapThresholds, GapTradeSide, MatchedTradeGap, PaperFillRecord,
};
pub use patterns::{
    cluster_support_resistance, compute_sector_heatmap, detect_double_tops_and_bottoms, find_pivots,
    ChartPatternKind, DetectedPattern, PivotKind, PivotPoint, SectorHeatmapEntry, SupportResistanceLevel,
};
pub use pbo::{cscv_pbo, PboResult};
pub use portfolio_basket::{
    compute_rebalance_trades, evaluate_portfolio, Basket, BasketError, BasketItem, CostConfig,
    HoldingPosition, OrderSide, PortfolioValuation, RebalancePlan, RebalanceTrade,
};
pub use screener::{
    run_screen, FundamentalFilter, RankingWeight, ScreenDefinition, ScreenMatch, ScreenResult,
    SymbolScreenData, TechnicalFilter, Watchlist, WatchlistItem,
};
pub use stats::{
    deflated_sharpe, expected_max_sharpe, min_track_record_length, moments, normal_cdf, normal_inv_cdf,
    probabilistic_sharpe, sharpe_per_period, Moments,
};
pub use survival::{
    format_survival_report, run_survival_lab, run_survival_lab_controlled, StatisticalStrength,
    SurvivalConfig, SurvivalProgress, SurvivalReport, Verdict,
};
pub use sweep::{
    objective_sharpe, objective_total_return, run_one, run_sweep, Objective, ParamGrid, ParamSet,
    StrategyFactory, SweepOptions, SweepResult, Trial, TrialLedger, TrialSummary, VALID_OBJECTIVES,
};
pub use trades::{
    block_bootstrap_returns, compute_trade_stats, extract_trades, resample_trades, DistributionBin,
    ReturnBlockBootstrap, Trade, TradeResampling, TradeStats,
};
pub use validation::{format_report, validate_selection, ValidationReport};
pub use walkforward::{
    make_folds, run_walk_forward, walk_forward_efficiency, Fold, FoldResult, WalkForwardConfig,
    WalkForwardMode, WalkForwardResult,
};
