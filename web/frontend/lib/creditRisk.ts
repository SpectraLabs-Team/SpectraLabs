import { request } from './api';

export type CreditRating = 'AAA' | 'AA' | 'A' | 'BBB' | 'BB' | 'B' | 'CCC' | 'D' | 'Unrated';
export type CreditStage = 'stage1' | 'stage2' | 'stage3';

export interface CreditFacilityInput {
  facility_id: string;
  borrower_id: string;
  borrower_name: string;
  sector: string;
  geography: string;
  rating: CreditRating;
  stage: CreditStage;
  ead: number | null;
  drawn_amount: number | null;
  undrawn_commitment: number | null;
  ccf: number | null;
  pd_12m: number | null;
  pd_lifetime: number | null;
  lgd: number | null;
  maturity_years: number | null;
  effective_interest_rate: number | null;
  asset_correlation: number | null;
  collateral_value: number | null;
  data_origin: string;
}

export interface CreditRiskConfig {
  confidence: number;
  migration_horizon_years: number;
  transition_matrix?: number[][] | null;
}

export interface FacilityCreditResult {
  facility_id: string;
  borrower_id: string;
  borrower_name: string;
  sector: string;
  geography: string;
  rating: CreditRating;
  stage: CreditStage;
  ead: number;
  ead_source: string;
  pd_12m: number;
  pd_lifetime: number;
  pd_lifetime_source: string;
  lgd: number;
  recovery_rate: number;
  maturity_years: number;
  asset_correlation: number;
  ecl_12m: number;
  ecl_lifetime: number;
  ecl_stage_active: number;
  ul_standalone: number;
  ul_vasicek: number;
  credit_var: number;
  ead_share: number;
  ecl_share: number;
  collateral_value: number | null;
  data_origin: string;
}

export interface IncompleteFacility {
  facility_id: string;
  borrower_name: string;
  missing_or_invalid_fields: string[];
}

export interface ConcentrationBucket {
  key: string;
  facility_count: number;
  ead: number;
  ead_share: number;
  ecl_12m: number;
  ecl_lifetime: number;
  ecl_stage_active: number;
  ul_vasicek: number;
  weighted_pd_12m: number;
  weighted_lgd: number;
}

export interface ConcentrationSummary {
  borrower_hhi: number;
  sector_hhi: number;
  geography_hhi: number;
  top_1_borrower_share: number;
  top_5_borrower_share: number;
  by_borrower: ConcentrationBucket[];
  by_sector: ConcentrationBucket[];
  by_geography: ConcentrationBucket[];
  by_rating: ConcentrationBucket[];
}

export interface RatingMigrationAnalysis {
  horizon_years: number;
  ratings: string[];
  transition_matrix: number[][];
  matrix_source: string;
  current_rated_ead: number[];
  projected_rated_ead: number[];
  expected_upgrade_share: number;
  expected_stable_share: number;
  expected_downgrade_share: number;
  expected_default_share: number;
}

export interface CreditStressScenario {
  id: string;
  name: string;
  description: string;
  pd_multiplier: number;
  pd_addon_bps: number;
  lgd_addon: number;
  notch_downgrades: number;
  target_sector: string | null;
}

export interface CreditStressResult {
  scenario: CreditStressScenario;
  baseline_ecl_12m: number;
  stressed_ecl_12m: number;
  ecl_12m_delta: number;
  ecl_12m_pct_change: number;
  baseline_ecl_lifetime: number;
  stressed_ecl_lifetime: number;
  baseline_ul_vasicek: number;
  stressed_ul_vasicek: number;
  stressed_credit_var: number;
  credit_var_delta: number;
  impacted_facilities: number;
}

export interface CreditPortfolioSummary {
  facility_count: number;
  incomplete_count: number;
  completeness_ratio: number;
  total_ead: number;
  total_ecl_12m: number;
  total_ecl_lifetime: number;
  total_ecl_stage_active: number;
  total_ul_standalone_undiversified: number;
  total_ul_standalone_independent: number;
  total_ul_vasicek: number;
  total_credit_var: number;
  confidence: number;
  weighted_avg_pd_12m: number;
  weighted_avg_pd_lifetime: number;
  weighted_avg_lgd: number;
  expected_loss_rate: number;
}

export interface CreditRiskAnalysis {
  summary: CreditPortfolioSummary;
  facilities: FacilityCreditResult[];
  incomplete_facilities: IncompleteFacility[];
  concentration: ConcentrationSummary;
  migration: RatingMigrationAnalysis;
  stress_scenarios: CreditStressResult[];
  warnings: string[];
  model_assumptions: string[];
}

export interface SampleCreditResponse {
  data_origin: string;
  note: string;
  facilities: CreditFacilityInput[];
}

export async function fetchSampleCreditPortfolio(): Promise<SampleCreditResponse> {
  return request<SampleCreditResponse>('/api/v1/risk/credit/sample');
}

export async function analyzeCreditPortfolio(
  facilities: CreditFacilityInput[],
  config: CreditRiskConfig,
  customScenarios?: CreditStressScenario[],
): Promise<CreditRiskAnalysis> {
  return request<CreditRiskAnalysis>('/api/v1/risk/credit/analyze', {
    method: 'POST',
    body: JSON.stringify({
      facilities,
      config,
      custom_scenarios: customScenarios ?? null,
    }),
  });
}
