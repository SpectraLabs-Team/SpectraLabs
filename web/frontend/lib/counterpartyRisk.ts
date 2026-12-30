import { request } from './api';

export type DerivativeInstrument =
  | 'interest_rate_swap'
  | 'fx_forward'
  | 'equity_swap'
  | 'credit_default_swap'
  | 'commodity_swap';

export interface CollateralAgreement {
  netting_enabled: boolean;
  posted_collateral: number;
  csa_threshold: number;
  mta: number;
  independent_amount: number;
  mpor_days: number;
}

export interface CounterpartyTradeInput {
  trade_id: string;
  counterparty_id: string;
  counterparty_name: string;
  sector: string;
  rating: string;
  netting_set_id: string;
  instrument_type: DerivativeInstrument;
  notional: number | null;
  mtm: number | null;
  annualized_volatility: number | null;
  maturity_years: number | null;
  counterparty_pd_12m: number | null;
  counterparty_lgd: number | null;
  wrong_way_correlation: number;
  collateral: CollateralAgreement;
  data_origin: string;
}

export interface CounterpartyRiskConfig {
  pfe_confidence: number;
  horizon_years: number;
  simulations: number;
  seed?: number;
}

export interface ExposureProfilePoint {
  time_years: number;
  label: string;
  ee: number;
  effective_ee: number;
  pfe_95: number;
  pfe_primary: number;
  ene: number;
  gross_ee: number;
}

export interface IncompleteTrade {
  trade_id: string;
  counterparty_name: string;
  missing_or_invalid_fields: string[];
}

export interface CounterpartySummaryRow {
  counterparty_id: string;
  counterparty_name: string;
  sector: string;
  rating: string;
  trade_count: number;
  netting_set_count: number;
  total_notional: number;
  gross_mtm: number;
  current_exposure_gross: number;
  current_exposure_netted: number;
  replacement_cost: number;
  posted_collateral: number;
  epe: number;
  effective_epe: number;
  peak_pfe: number;
  ene: number;
  netting_benefit_pct: number;
  wwr_adjusted_epe: number;
  wwr_uplift_pct: number;
  estimated_cva: number | null;
  epe_share: number;
}

export interface CcrStressScenario {
  id: string;
  name: string;
  description: string;
  volatility_multiplier: number;
  collateral_haircut: number;
  mpor_addon_days: number;
  wwr_correlation_addon: number;
}

export interface CcrStressResult {
  scenario: CcrStressScenario;
  baseline_rc: number;
  stressed_rc: number;
  baseline_epe: number;
  stressed_epe: number;
  epe_pct_change: number;
  baseline_peak_pfe: number;
  stressed_peak_pfe: number;
  stressed_wwr_epe: number;
}

export interface CounterpartyPortfolioSummary {
  trade_count: number;
  incomplete_count: number;
  completeness_ratio: number;
  counterparty_count: number;
  netting_set_count: number;
  total_notional: number;
  gross_current_exposure: number;
  netted_current_exposure: number;
  total_replacement_cost: number;
  total_posted_collateral: number;
  aggregate_epe: number;
  aggregate_effective_epe: number;
  aggregate_peak_pfe: number;
  aggregate_ene: number;
  netting_benefit_pct: number;
  collateral_coverage_pct: number;
  wwr_adjusted_epe: number;
  wwr_uplift_pct: number;
  counterparty_hhi: number;
  top_1_counterparty_share: number;
  pfe_confidence: number;
}

export interface WwrSensitivityPoint {
  rho: number;
  wwr_epe: number;
  uplift_pct: number;
}

export interface CounterpartyRiskAnalysis {
  summary: CounterpartyPortfolioSummary;
  exposure_profile: ExposureProfilePoint[];
  counterparties: CounterpartySummaryRow[];
  incomplete_trades: IncompleteTrade[];
  stress_scenarios: CcrStressResult[];
  wwr_sensitivity_curve?: WwrSensitivityPoint[];
  warnings: string[];
  model_assumptions: string[];
}

export interface SampleCounterpartyResponse {
  data_origin: string;
  note: string;
  trades: CounterpartyTradeInput[];
}

export async function fetchSampleCounterpartyBook(): Promise<SampleCounterpartyResponse> {
  return request<SampleCounterpartyResponse>('/api/v1/risk/counterparty/sample');
}

export async function analyzeCounterpartyRisk(
  trades: CounterpartyTradeInput[],
  config: CounterpartyRiskConfig,
  customScenarios?: CcrStressScenario[],
): Promise<CounterpartyRiskAnalysis> {
  return request<CounterpartyRiskAnalysis>('/api/v1/risk/counterparty/analyze', {
    method: 'POST',
    body: JSON.stringify({
      trades,
      config,
      custom_scenarios: customScenarios ?? null,
    }),
  });
}
