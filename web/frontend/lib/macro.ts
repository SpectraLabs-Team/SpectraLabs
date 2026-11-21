import { request } from './api';

export interface MacroSeriesItem {
  series_id: string;
  name: string;
  current_value: number;
  change_pct: number;
  change_bps: number;
  frequency: string;
  unit: string;
  last_updated: string;
  sparkline: number[];
  publisher: string;
}

export interface MacroSeriesResponse {
  as_of: string;
  series: MacroSeriesItem[];
}

export interface SymbolMacroSensitivity {
  symbol: string;
  sector: string;
  beta_crude: number;
  beta_yield: number;
  beta_dxy: number;
  net_regime_impact: number;
  regime_sensitivity: 'High Sensitivity' | 'Moderate' | 'Defensive' | string;
}

export interface MacroSensitivityMatrixResponse {
  regime_classification: string;
  regime_description: string;
  fii_capital_bias: string;
  crude_oil_price: number;
  us_10y_yield: number;
  dxy_index: number;
  sensitivities: SymbolMacroSensitivity[];
  as_of: string;
}

export interface MacroSyncResponse {
  status: string;
  series_synced: number;
  observations_ingested: number;
  timestamp: string;
}

export async function getMacroSeries(): Promise<MacroSeriesResponse> {
  return request<MacroSeriesResponse>('/api/v1/macro/series');
}

export async function getMacroSensitivityMatrix(
  symbols?: string[]
): Promise<MacroSensitivityMatrixResponse> {
  return request<MacroSensitivityMatrixResponse>('/api/v1/macro/sensitivity-matrix', {
    method: 'POST',
    body: JSON.stringify({ symbols }),
  });
}

export async function syncFredObservations(): Promise<MacroSyncResponse> {
  return request<MacroSyncResponse>('/api/v1/macro/fred/sync', {
    method: 'POST',
  });
}

export async function getMacroRegime(): Promise<MacroSensitivityMatrixResponse> {
  return request<MacroSensitivityMatrixResponse>('/api/v1/macro/regime');
}
