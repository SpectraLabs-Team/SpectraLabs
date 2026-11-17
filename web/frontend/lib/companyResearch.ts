/**
 * M38: Company Research client.
 *
 * Calls the viewer-role routes under /api/v1/company (profile, peers, valuation history) and
 * formats what they return. Every value is as known at the as-of date; a missing value is shown as
 * a dash, never as zero. The scorecard reports pass or fail per rule and never a buy or sell call.
 */

import { request } from './api';
import { toCsv } from './csvExport';

export interface InputView {
  name: string;
  value: number | null;
}

export interface LineView {
  field: string;
  value: number | null;
  derived: boolean;
}

export interface TieOutView {
  key: string;
  name: string;
  formula: string;
  status: 'pass' | 'fail' | 'not_checked';
  total: number | null;
  from_lines: number | null;
  difference: number | null;
  missing: string[];
}

export interface RevisionView {
  value: number;
  known_at: string;
  revision: number;
}

export interface RestatementView {
  metric: string;
  revisions: RevisionView[];
}

export interface RatioView {
  key: string;
  label: string;
  group: 'valuation' | 'profitability' | 'leverage' | 'liquidity';
  formula: string;
  inputs: InputView[];
  value: number | null;
  period: string | null;
}

export interface RuleView {
  name: string;
  description: string;
  rule: string;
  outcome: 'pass' | 'fail' | 'not_evaluated';
  value: number | null;
  inputs: InputView[];
}

export interface CompanyView {
  name: string;
  cik: number;
  sic: string | null;
  industry: string | null;
  sector: string | null;
  exchanges: string[] | null;
  listing_status: 'listed' | 'no_exchange' | 'unknown' | 'not_in_ticker_list';
  checked_at: string;
}

export interface ProfileView {
  symbol: string;
  company: CompanyView | null;
  period: string;
  fiscal_year: number;
  as_of: string;
  known_at: string;
  data_age_days: number;
  stale: boolean;
  stale_after_days: number;
  lines: LineView[];
  missing: string[];
  tie_out: { status: 'pass' | 'fail' | 'incomplete'; tolerance: number; checks: TieOutView[] };
  restatements: RestatementView[];
  share_price: number | null;
  price_known_at: string | null;
  price_note: string | null;
  ratios: RatioView[];
  scorecard: { passed: number; evaluated: number; rules: number; prior_period: string | null; checks: RuleView[] };
}

export interface PeerRowView {
  symbol: string;
  status: 'ok' | 'no_data';
  period: string | null;
  known_at: string | null;
  share_price: number | null;
  ratios: RatioView[];
}

export interface PeersView {
  symbol: string;
  as_of: string;
  selection: 'user_list' | 'same_industry' | 'same_major_group';
  sic: string | null;
  price_note: string | null;
  rows: PeerRowView[];
}

export interface ValuationPointView {
  date: string;
  price: number;
  period: string;
  value: number;
}

export interface ValuationHistoryView {
  symbol: string;
  multiple: string;
  as_of: string;
  window_years: number;
  points: ValuationPointView[];
  current: number | null;
  percentile: number | null;
  price_note: string | null;
}

export const VALUATION_MULTIPLES = [
  { key: 'pe_ratio', label: 'P/E' },
  { key: 'pb_ratio', label: 'P/B' },
  { key: 'ps_ratio', label: 'P/S' },
  { key: 'ev_to_ebitda', label: 'EV/EBITDA' },
  { key: 'price_to_fcf', label: 'P/FCF' },
] as const;

const query = (params: Record<string, string | undefined>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  return q.toString();
};

export const fetchProfile = (symbol: string, asOf?: string, period?: string) =>
  request<ProfileView>(`/api/v1/company/profile?${query({ symbol, as_of: asOf, period })}`);

/** Peers for `symbol`: the given list, or (when empty) companies in the same SIC industry. */
export const fetchPeers = (symbol: string, peers: string[], asOf?: string) =>
  request<PeersView>(`/api/v1/company/peers?${query({ symbol, peers: peers.join(',') || undefined, as_of: asOf })}`);

/** How the peer table's companies were chosen, in words. */
export function peerSelectionLabel(peers: Pick<PeersView, 'selection' | 'sic'>): string {
  switch (peers.selection) {
    case 'same_industry':
      return `Companies in the same industry (SIC ${peers.sic}) loaded in this workspace.`;
    case 'same_major_group':
      return `Fewer than 3 companies share this industry, so peers come from SIC major group ${peers.sic}.`;
    default:
      return 'The tickers you listed.';
  }
}

/** The status line for a company that is no longer in EDGAR's ticker list, else `null`. */
export function listingWarning(company: CompanyView | null): string | null {
  if (company?.listing_status !== 'not_in_ticker_list') return null;
  return `${company.name} is no longer in EDGAR's list of current tickers (checked ${company.checked_at.slice(0, 10)}): it may have been delisted, acquired or renamed. Figures below are its last filings.`;
}

export const fetchValuationHistory = (symbol: string, multiple: string, asOf?: string) =>
  request<ValuationHistoryView>(`/api/v1/company/valuation-history?${query({ symbol, multiple, as_of: asOf })}`);

/** Comma- or space-separated tickers, upper-cased, without blanks or repeats. */
export function parsePeerList(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[\s,]+/)) {
    const s = raw.trim().toUpperCase();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

export const DASH = '-';

const isMissing = (v: number | null | undefined): v is null | undefined => v === null || v === undefined || !Number.isFinite(v);

/** A statement amount: `-` when missing, else compact (e.g. `50.0M`, `-1.2B`). */
export function formatAmount(v: number | null | undefined): string {
  if (isMissing(v)) return DASH;
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1e12) return `${sign}${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(1)}K`;
  return `${sign}${abs.toFixed(2)}`;
}

const PERCENT_RATIOS = new Set(['gross_margin', 'operating_margin', 'net_margin', 'return_on_equity', 'return_on_assets', 'debt_to_assets']);

/** A ratio value: `-` when missing; margins and returns as percentages, the rest as `x` multiples. */
export function formatRatio(key: string, v: number | null | undefined): string {
  if (isMissing(v)) return DASH;
  return PERCENT_RATIOS.has(key) ? `${(v * 100).toFixed(1)}%` : `${v.toFixed(2)}x`;
}

/** A ratio input: the share price with two decimals, statement lines as amounts. */
export function formatInput(name: string, v: number | null | undefined): string {
  if (isMissing(v)) return DASH;
  return name === 'share_price' ? v.toFixed(2) : formatAmount(v);
}

/** The value a scorecard rule tested, in that rule's units. */
export function formatRuleValue(rule: RuleView): string {
  if (isMissing(rule.value)) return DASH;
  if (rule.name.startsWith('Prudent leverage') || rule.name.startsWith('Adequate working capital')) return `${rule.value.toFixed(2)}x`;
  if (rule.name.startsWith('Gross margin')) return `${(rule.value * 100).toFixed(1)}%`;
  return formatAmount(rule.value);
}

export const FIELD_LABELS: Record<string, string> = {
  revenue: 'Revenue',
  cost_of_goods_sold: 'Cost of goods sold',
  gross_profit: 'Gross profit',
  operating_expenses: 'Operating expenses',
  operating_income: 'Operating income',
  interest_expense: 'Interest expense',
  net_income: 'Net income',
  diluted_shares_outstanding: 'Diluted shares',
  cash_and_equivalents: 'Cash & equivalents',
  current_assets: 'Current assets',
  inventory: 'Inventory',
  total_assets: 'Total assets',
  current_liabilities: 'Current liabilities',
  total_debt: 'Total debt (long-term)',
  total_liabilities: 'Total liabilities',
  stockholders_equity: "Stockholders' equity",
  operating_cash_flow: 'Operating cash flow',
  capital_expenditures: 'Capital expenditures',
  free_cash_flow: 'Free cash flow',
  share_price: 'Share price',
};

/** A field's label; `prior_` fields (the prior-year inputs of scorecard rule 6) say so. */
export function fieldLabel(field: string): string {
  if (FIELD_LABELS[field]) return FIELD_LABELS[field];
  const base = field.replace(/^prior_/, '');
  if (base !== field && FIELD_LABELS[base]) return `Prior-year ${FIELD_LABELS[base].toLowerCase()}`;
  return field;
}

/** Statement lines grouped as the three statements, in statement order. */
export const STATEMENT_SECTIONS: { title: string; fields: string[] }[] = [
  { title: 'Income statement', fields: ['revenue', 'cost_of_goods_sold', 'gross_profit', 'operating_expenses', 'operating_income', 'interest_expense', 'net_income', 'diluted_shares_outstanding'] },
  { title: 'Balance sheet', fields: ['cash_and_equivalents', 'current_assets', 'inventory', 'total_assets', 'current_liabilities', 'total_debt', 'total_liabilities', 'stockholders_equity'] },
  { title: 'Cash flow', fields: ['operating_cash_flow', 'capital_expenditures', 'free_cash_flow'] },
];

/** The warning for a failed tie-out, with each failing check's difference; `null` when none failed. */
export function tieOutWarning(profile: Pick<ProfileView, 'tie_out'>): string | null {
  const failed = profile.tie_out.checks.filter((c) => c.status === 'fail');
  if (failed.length === 0) return null;
  const parts = failed.map((c) => `${c.name}: off by ${formatAmount(c.difference)}`);
  return `This statement does not tie out (${parts.join('; ')}). Check the figures against the filing before relying on them.`;
}

/** The stale-data warning, or `null` when the statement is recent enough. */
export function staleWarning(profile: Pick<ProfileView, 'stale' | 'data_age_days' | 'stale_after_days' | 'known_at'>): string | null {
  if (!profile.stale) return null;
  return `These statements were last updated ${profile.data_age_days} days before the as-of date (${profile.known_at.slice(0, 10)}), more than ${profile.stale_after_days} days. Newer filings may exist.`;
}

/** `5 of 6 rules passed (1 not evaluated)`; never a buy, sell or hold label. */
export function scorecardSummary(card: ProfileView['scorecard']): string {
  const notEvaluated = card.rules - card.evaluated;
  return `${card.passed} of ${card.rules} rules passed` + (notEvaluated > 0 ? ` (${notEvaluated} not evaluated)` : '');
}

/**
 * Line-chart geometry for a valuation history: an SVG path through the points scaled into a
 * `width` x `height` box, and the y of the latest value. Empty for fewer than one point.
 */
export function historyPath(points: { value: number }[], width: number, height: number, pad = 4): { d: string; lastX: number; lastY: number; min: number; max: number } | null {
  if (points.length === 0) return null;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = points.length > 1 ? (width - 2 * pad) / (points.length - 1) : 0;
  const xy = values.map((v, i) => [pad + i * step, height - pad - ((v - min) / span) * (height - 2 * pad)] as const);
  const d = xy.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [lastX, lastY] = xy[xy.length - 1];
  return { d, lastX, lastY, min, max };
}

/**
 * Task 11: the profile's statements and ratios as CSV. Text cells go through the M29 escape
 * helper (a cell starting with =, +, -, @ is prefixed with a quote); numbers stay numeric. A
 * missing value is an empty cell marked `missing`, never 0.
 */
export function buildCompanyCsv(profile: ProfileView): string {
  const rows: (string | number | null)[][] = [
    ['Company', profile.symbol, profile.company?.name ?? null, null, null],
    ['Period', profile.period, null, null, null],
    ['As of', profile.as_of, null, null, null],
    ['Statements known at', profile.known_at, null, null, null],
    ['Tie-out', profile.tie_out.status, null, null, null],
    [],
    ['Section', 'Item', 'Value', 'Unit', 'Detail'],
  ];
  for (const section of STATEMENT_SECTIONS) {
    for (const field of section.fields) {
      const line = profile.lines.find((l) => l.field === field);
      const value = line?.value ?? null;
      const unit = field === 'diluted_shares_outstanding' ? 'shares' : 'currency';
      rows.push([section.title, fieldLabel(field), value, unit, value === null ? 'missing' : line?.derived ? 'derived' : null]);
    }
  }
  for (const r of profile.ratios) {
    const pct = PERCENT_RATIOS.has(r.key);
    const value = r.value === null ? null : pct ? r.value * 100 : r.value;
    rows.push([`Ratio (${r.group})`, r.label, value, pct ? 'percent' : 'x', r.value === null ? `missing; ${r.formula}` : `${r.formula}${r.period ? ` [${r.period}]` : ''}`]);
  }
  return toCsv(rows);
}
