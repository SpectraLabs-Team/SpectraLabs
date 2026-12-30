export type CreditBookKind = 'credit' | 'counterparty' | 'spread';

export interface CsvRowError {
  row: number;
  column: string;
  message: string;
}

export interface CsvValidationResult {
  validRows: Record<string, string | number>[];
  errors: CsvRowError[];
  missingColumns: string[];
  totalRows: number;
}

export interface CreditBreachAlert {
  id: string;
  severity: 'warning' | 'critical';
  title: string;
  detail: string;
}

const REQUIRED_COLUMNS: Record<CreditBookKind, string[]> = {
  credit: ['facility_id', 'borrower', 'rating', 'ead', 'pd_12m', 'lgd'],
  counterparty: ['counterparty_id', 'counterparty_name', 'rating', 'replacement_cost', 'peak_pfe', 'epe'],
  spread: ['instrument_id', 'issuer', 'rating', 'market_value', 'current_oas_bps', 'spread_duration_years'],
};

const NUMERIC_COLUMNS: Record<CreditBookKind, Set<string>> = {
  credit: new Set(['ead', 'pd_12m', 'lgd']),
  counterparty: new Set(['replacement_cost', 'peak_pfe', 'epe', 'wwr_adjusted_epe']),
  spread: new Set(['market_value', 'current_oas_bps', 'spread_duration_years']),
};

export function validateCreditCsv(kind: CreditBookKind, text: string): CsvValidationResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { validRows: [], errors: [], missingColumns: REQUIRED_COLUMNS[kind], totalRows: 0 };
  }

  const headers = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').trim().toLowerCase());
  const missingColumns = REQUIRED_COLUMNS[kind].filter((col) => !headers.includes(col));
  if (missingColumns.length > 0) {
    return { validRows: [], errors: [], missingColumns, totalRows: Math.max(0, lines.length - 1) };
  }

  const numericCols = NUMERIC_COLUMNS[kind];
  const validRows: Record<string, string | number>[] = [];
  const errors: CsvRowError[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
    const row: Record<string, string | number> = {};
    let rowOk = true;

    for (let c = 0; c < headers.length; c += 1) {
      const col = headers[c];
      const raw = cols[c] ?? '';
      if (numericCols.has(col)) {
        const num = Number(raw);
        if (raw === '' || !Number.isFinite(num) || num < 0) {
          errors.push({ row: i + 1, column: col, message: `Invalid non-negative number: "${raw}"` });
          rowOk = false;
        } else {
          row[col] = num;
        }
      } else {
        row[col] = raw;
      }
    }

    if (rowOk) validRows.push(row);
  }

  return { validRows, errors, missingColumns: [], totalRows: lines.length - 1 };
}

export function detectCreditBreaches(metrics: {
  top1Share?: number;
  wwrUpliftPct?: number;
  oasDeltaBps?: number;
}): CreditBreachAlert[] {
  const alerts: CreditBreachAlert[] = [];

  if (metrics.top1Share != null && metrics.top1Share > 0.25) {
    alerts.push({
      id: 'top1-concentration',
      severity: 'warning',
      title: 'Top-1 concentration above 25%',
      detail: `Single-name share is ${(metrics.top1Share * 100).toFixed(1)}%. Consider diversifying or adding collateral.`,
    });
  }

  if (metrics.wwrUpliftPct != null && metrics.wwrUpliftPct > 0.2) {
    alerts.push({
      id: 'wwr-uplift',
      severity: 'critical',
      title: 'Wrong-Way Risk uplift above 20%',
      detail: `WWR uplift is +${(metrics.wwrUpliftPct * 100).toFixed(1)}%. Tighten CSA haircuts or reduce correlated exposure.`,
    });
  }

  if (metrics.oasDeltaBps != null && metrics.oasDeltaBps > 25) {
    alerts.push({
      id: 'oas-widening',
      severity: 'warning',
      title: 'Credit spread widening above 25 bps',
      detail: `OAS widened by +${metrics.oasDeltaBps.toFixed(0)} bps versus prior snapshot.`,
    });
  }

  return alerts;
}
