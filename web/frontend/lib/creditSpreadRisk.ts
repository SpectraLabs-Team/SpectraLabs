import { request } from './api';

export interface SpreadPositionInput {
  instrument_id: string;
  issuer: string;
  sector: string;
  rating: string;
  market_value: number | null;
  notional: number | null;
  current_oas_bps: number | null;
  spread_duration: number | null;
  maturity_years: number | null;
  spread_convexity: number | null;
  historical_oas_bps: number[];
  data_origin: string;
}

export interface CreditSpreadConfig {
  confidence: number;
  horizon_days: number;
}

export interface SpreadPositionResult {
  instrument_id: string;
  issuer: string;
  sector: string;
  rating: string;
  market_value: number;
  current_oas_bps: number;
  spread_duration: number;
  spread_duration_source: string;
  spread_convexity: number;
  cs01: number;
  daily_spread_vol_bps: number | null;
  historical_percentile: number | null;
  spread_var: number;
  spread_cvar: number;
  var_method: string;
  cs01_share: number;
  data_origin: string;
}

export interface IncompleteSpreadPosition {
  instrument_id: string;
  issuer: string;
  missing_or_invalid_fields: string[];
}

export interface SpreadGroupSummary {
  key: string;
  instrument_count: number;
  market_value: number;
  weighted_oas_bps: number;
  weighted_spread_duration: number;
  total_cs01: number;
  cs01_share: number;
  spread_var: number;
}

export interface SpreadShockLadderPoint {
  shock_bps: number;
  linear_mtm_impact: number;
  convexity_adjusted_mtm_impact: number;
  pct_of_market_value: number;
}

export interface SpreadStressScenario {
  id: string;
  name: string;
  description: string;
  ig_shock_bps: number;
  hy_shock_bps: number;
  target_sector: string | null;
}

export interface SpreadStressResult {
  scenario: SpreadStressScenario;
  mtm_impact: number;
  pct_of_market_value: number;
  stressed_portfolio_oas_bps: number;
  impacted_instruments: number;
}

export interface HistoricalSpreadPoint {
  day_index: number;
  portfolio_weighted_oas_bps: number;
  daily_change_bps: number;
}

export interface HistoricalSpreadStats {
  observation_days: number;
  mean_daily_change_bps: number;
  std_daily_change_bps: number;
  p95_widening_bps: number;
  p99_widening_bps: number;
  p05_tightening_bps: number;
  widening_days_share: number;
  series: HistoricalSpreadPoint[];
}

export interface CreditSpreadSummary {
  instrument_count: number;
  incomplete_count: number;
  completeness_ratio: number;
  total_market_value: number;
  total_cs01: number;
  weighted_avg_oas_bps: number;
  weighted_avg_spread_duration: number;
  spread_var: number;
  spread_cvar: number;
  confidence: number;
  horizon_days: number;
  mtm_impact_plus_100bps: number;
  mtm_impact_minus_50bps: number;
}

export interface CreditSpreadAnalysis {
  summary: CreditSpreadSummary;
  positions: SpreadPositionResult[];
  incomplete_positions: IncompleteSpreadPosition[];
  by_rating: SpreadGroupSummary[];
  by_sector: SpreadGroupSummary[];
  shock_ladder: SpreadShockLadderPoint[];
  stress_scenarios: SpreadStressResult[];
  historical: HistoricalSpreadStats | null;
  warnings: string[];
  model_assumptions: string[];
}

export interface SampleSpreadResponse {
  data_origin: string;
  note: string;
  positions: SpreadPositionInput[];
}

export interface UnifiedRiskOverview {
  data_origin: string;
  no_double_counting_boundary: string;
  credit_risk: {
    total_ead: number;
    ecl_12m: number;
    ecl_lifetime: number;
    ul_vasicek: number;
    borrower_hhi: number;
  };
  counterparty_risk: {
    net_replacement_cost: number;
    aggregate_epe: number;
    wwr_adjusted_epe: number;
    peak_pfe: number;
    netting_benefit_pct: number;
  };
  credit_spread_risk: {
    total_market_value: number;
    total_cs01: number;
    weighted_avg_oas_bps: number;
    spread_var: number;
    spread_cvar: number;
  };
}

export async function fetchSampleSpreadPortfolio(): Promise<SampleSpreadResponse> {
  return request<SampleSpreadResponse>('/api/v1/risk/spread/sample');
}

export async function analyzeCreditSpreadRisk(
  positions: SpreadPositionInput[],
  config: CreditSpreadConfig,
  customScenarios?: SpreadStressScenario[],
): Promise<CreditSpreadAnalysis> {
  return request<CreditSpreadAnalysis>('/api/v1/risk/spread/analyze', {
    method: 'POST',
    body: JSON.stringify({
      positions,
      config,
      custom_scenarios: customScenarios ?? null,
    }),
  });
}

export async function fetchUnifiedRiskOverview(): Promise<UnifiedRiskOverview> {
  return request<UnifiedRiskOverview>('/api/v1/risk/unified-overview');
}
