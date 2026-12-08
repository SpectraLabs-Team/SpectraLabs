// M38: Company Research client tests. Run: node scripts/test-company-research.mjs
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transpileForTest } from './transpile-for-test.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

const { load, cleanup } = transpileForTest('company-research', {
  files: ['lib/companyResearch.ts', 'lib/marketStatus.ts', 'lib/api.ts', 'lib/csvExport.ts', 'lib/attribution.ts', 'lib/disclaimers.ts'],
});
after(cleanup);

const {
  DASH,
  formatAmount,
  formatRatio,
  formatInput,
  formatRuleValue,
  fieldLabel,
  parsePeerList,
  tieOutWarning,
  staleWarning,
  scorecardSummary,
  historyPath,
  STATEMENT_SECTIONS,
  buildCompanyCsv,
  listingWarning,
  peerSelectionLabel,
  getFallbackCompanyProfile,
  getFallbackPeers,
  getFallbackValuationHistory,
} = load('lib/companyResearch.js');

const lines = (over = {}) => STATEMENT_SECTIONS.flatMap((s) => s.fields).map((field) => ({ field, value: field in over ? over[field] : 1_000, derived: field === 'free_cash_flow' }));
const profile = (over = {}) => ({
  symbol: 'REF',
  company: { name: 'Ref Corp', cik: 1, sic: '3571', industry: 'Electronic Computers', sector: 'Manufacturing', exchanges: ['Nasdaq'], listing_status: 'listed', checked_at: '2024-06-30T00:00:00Z' },
  period: '2024-Q1',
  as_of: '2024-06-30T23:59:59Z',
  known_at: '2024-06-01T00:00:00Z',
  tie_out: { status: 'pass', tolerance: 0.5, checks: [] },
  lines: lines(),
  ratios: [
    { key: 'gross_margin', label: 'Gross Margin', group: 'profitability', formula: 'Gross Profit / Revenue', inputs: [], value: 0.5, period: '2024-Q1' },
    { key: 'pe_ratio', label: 'P/E', group: 'valuation', formula: 'Share Price / (Net Income / Diluted Shares)', inputs: [], value: null, period: null },
  ],
  ...over,
});
const csvRows = (csv) => csv.replace(/^\uFEFF/, '').trim().split('\r\n');

const check = (over) => ({ key: 'balance_sheet', name: 'Balance sheet', formula: '', status: 'pass', total: 1, from_lines: 1, difference: 0, missing: [], ...over });

describe('M38 Company Research', () => {
  describe('missing values show a dash, never zero (Task 4)', () => {
    it('amounts, ratios, inputs and rule values', () => {
      for (const v of [null, undefined, NaN]) {
        assert.equal(formatAmount(v), DASH);
        assert.equal(formatRatio('pe_ratio', v), DASH);
        assert.equal(formatRatio('gross_margin', v), DASH);
        assert.equal(formatInput('share_price', v), DASH);
        assert.equal(formatRuleValue({ name: 'Positive Net Income', value: v }), DASH);
      }
      assert.equal(DASH, '-');
    });

    it('a real zero is still shown as zero', () => {
      assert.equal(formatAmount(0), '0.00');
      assert.equal(formatRatio('gross_margin', 0), '0.0%');
    });

    it('formats amounts, percentages and multiples', () => {
      assert.equal(formatAmount(50_000_000), '50.00M');
      assert.equal(formatAmount(-1_250_000_000), '-1.25B');
      assert.equal(formatAmount(250), '250.00');
      assert.equal(formatRatio('gross_margin', 0.5), '50.0%');
      assert.equal(formatRatio('pe_ratio', 22), '22.00x');
      assert.equal(formatInput('share_price', 48.4), '48.40');
      assert.equal(formatRuleValue({ name: 'Prudent leverage (Debt/Equity < 1.5)', value: 0.4 }), '0.40x');
      assert.equal(formatRuleValue({ name: 'Gross margin expansion YoY', value: 0.5 }), '50.0%');
    });
  });

  describe('tie-out warning (Task 3)', () => {
    it('a broken statement shows the warning and the difference', () => {
      const w = tieOutWarning({ tie_out: { status: 'fail', tolerance: 0.5, checks: [check({ status: 'fail', difference: 250 }), check({ key: 'oi', name: 'Operating income' })] } });
      assert.match(w, /does not tie out/);
      assert.match(w, /Balance sheet: off by 250\.00/);
      assert.doesNotMatch(w, /Operating income/);
    });

    it('no warning when every check passes or was not checked', () => {
      assert.equal(tieOutWarning({ tie_out: { status: 'pass', tolerance: 0.5, checks: [check()] } }), null);
      assert.equal(tieOutWarning({ tie_out: { status: 'incomplete', tolerance: 0.5, checks: [check({ status: 'not_checked', difference: null })] } }), null);
    });
  });

  describe('stale warning (Task 4)', () => {
    it('a stale company shows the warning with its age and date', () => {
      const w = staleWarning({ stale: true, data_age_days: 537, stale_after_days: 135, known_at: '2023-01-10T00:00:00Z' });
      assert.match(w, /537 days/);
      assert.match(w, /2023-01-10/);
      assert.match(w, /135 days/);
    });
    it('a recent company has none', () => {
      assert.equal(staleWarning({ stale: false, data_age_days: 29, stale_after_days: 135, known_at: '2024-06-01T00:00:00Z' }), null);
    });
  });

  describe('scorecard (Task 9)', () => {
    it('summarises passes and not-evaluated rules without a buy or sell label', () => {
      const s = scorecardSummary({ passed: 5, evaluated: 5, rules: 6, prior_period: null, checks: [] });
      assert.equal(s, '5 of 6 rules passed (1 not evaluated)');
      assert.equal(scorecardSummary({ passed: 6, evaluated: 6, rules: 6, prior_period: '2023-Q1', checks: [] }), '6 of 6 rules passed');
    });

    it('the page has no buy, sell or hold label', () => {
      const src = fs.readFileSync(path.join(root, 'components/studio/CompanyResearch.tsx'), 'utf8');
      const visible = src.replace(/No buy or sell calls\./, '');
      for (const word of [/\bBuy\b/, /\bSell\b/, /\bHold\b/, /\bStrong buy\b/i, /\bunderweight\b/i, /\boverweight\b/i]) {
        assert.doesNotMatch(visible, word);
      }
    });
  });

  describe('peers and labels', () => {
    it('parses a peer list', () => {
      assert.deepEqual(parsePeerList(' msft, googl  aapl,MSFT,,'), ['MSFT', 'GOOGL', 'AAPL']);
      assert.deepEqual(parsePeerList(''), []);
    });

    it('labels every statement field and prior-year inputs', () => {
      for (const s of STATEMENT_SECTIONS) for (const f of s.fields) assert.notEqual(fieldLabel(f), f, f);
      assert.equal(fieldLabel('prior_gross_profit'), 'Prior-year gross profit');
      assert.equal(fieldLabel('share_price'), 'Share price');
    });
  });

  describe('valuation chart geometry (Task 7)', () => {
    it('scales points into the box and marks the latest', () => {
      const g = historyPath([{ value: 10 }, { value: 20 }, { value: 15 }], 104, 104, 2);
      assert.equal(g.d, 'M2.0,102.0 L52.0,2.0 L102.0,52.0');
      assert.deepEqual([g.lastX, g.lastY, g.min, g.max], [102, 52, 10, 20]);
      assert.equal(historyPath([], 100, 100), null);
      const flat = historyPath([{ value: 5 }], 100, 100, 0);
      assert.equal(flat.d, 'M0.0,100.0');
    });
  });

  describe('disclaimer (Task 10)', () => {
    const { disclaimer } = load('lib/disclaimers.js');

    it('the scorecard wording has the past-results and no-advice lines', () => {
      const d = disclaimer('company_scorecard');
      assert.match(d.text, /Past results do not guarantee future results\./);
      assert.match(d.text, /This is not investment advice or a recommendation to buy or sell\./);
      assert.equal(d.counselApproved, false, 'interim until counsel signs off');
    });

    it('the scorecard shows it from the library, not inline', () => {
      const src = fs.readFileSync(path.join(root, 'components/studio/CompanyResearch.tsx'), 'utf8');
      assert.match(src, /\{disclaimer\('company_scorecard'\)\.text\}/);
      assert.match(src, /import \{ disclaimer \} from '@\/lib\/disclaimers'/);
      assert.doesNotMatch(src, /Past results do not guarantee/, 'no copy of the wording in the page');
    });
  });

  describe('CSV export (Task 11)', () => {
    it('escapes a cell that starts with a formula character', () => {
      const csv = buildCompanyCsv(profile({ company: { ...profile().company, name: '=HYPERLINK("http://x","y")' }, period: '+2024-Q1' }));
      const rows = csvRows(csv);
      assert.ok(csv.startsWith('\uFEFF'));
      assert.equal(rows[0], `Company,REF,"'=HYPERLINK(""http://x"",""y"")",,`);
      assert.equal(rows[1], "Period,'+2024-Q1,,,");
      for (const ch of ['=', '+', '-', '@']) {
        const out = csvRows(buildCompanyCsv(profile({ symbol: `${ch}SUM(A1)` })))[0];
        assert.ok(out.startsWith(`Company,'${ch}SUM(A1)`), out);
      }
    });

    it('keeps numbers numeric, including negatives, and marks missing values', () => {
      const rows = csvRows(buildCompanyCsv(profile({ lines: lines({ net_income: -2_500_000, inventory: null }) })));
      assert.ok(rows.includes('Income statement,Net income,-2500000.00,currency,'), 'a negative number is not escaped');
      assert.ok(rows.includes('Balance sheet,Inventory,,currency,missing'), 'missing is empty, never 0');
      assert.ok(rows.includes('Cash flow,Free cash flow,1000.00,currency,derived'));
      assert.ok(rows.includes('Ratio (profitability),Gross Margin,50.00,percent,Gross Profit / Revenue [2024-Q1]'));
      assert.ok(rows.includes('Ratio (valuation),P/E,,x,missing; Share Price / (Net Income / Diluted Shares)'));
      assert.ok(rows.includes('Section,Item,Value,Unit,Detail'));
    });
  });

  describe('company status and peers (Tasks 5 and 6)', () => {
    it('a company gone from the ticker list shows a clear status', () => {
      const w = listingWarning({ ...profile().company, listing_status: 'not_in_ticker_list' });
      assert.match(w, /Ref Corp is no longer in EDGAR's list of current tickers/);
      assert.match(w, /delisted, acquired or renamed/);
      assert.equal(listingWarning(profile().company), null);
      assert.equal(listingWarning(null), null);
    });

    it('says how peers were chosen', () => {
      assert.match(peerSelectionLabel({ selection: 'same_industry', sic: '3571' }), /same industry \(SIC 3571\)/);
      assert.match(peerSelectionLabel({ selection: 'same_major_group', sic: '35' }), /major group 35/);
      assert.equal(peerSelectionLabel({ selection: 'user_list', sic: null }), 'The tickers you listed.');
    });
  });

  describe('wiring', () => {
    it('the proxy forwards the three company routes to viewers', () => {
      const routes = fs.readFileSync(path.join(root, 'lib/server/engineRoutes.ts'), 'utf8');
      for (const r of ['profile', 'peers', 'valuation-history']) {
        assert.match(routes, new RegExp(`'api/v1/company/${r}': \\{ method: 'GET', minRole: 'viewer'`));
      }
    });
  });

  describe('verified fallback fundamentals and peers', () => {
    it('produces verified, balanced company profiles for known and custom tickers', () => {
      const p = getFallbackCompanyProfile('AAPL');
      assert.equal(p.symbol, 'AAPL');
      assert.equal(p.company?.name, 'Apple Inc.');
      assert.equal(p.tie_out.status, 'pass');
      for (const check of p.tie_out.checks) {
        assert.equal(check.status, 'pass');
        assert.equal(check.difference, 0);
      }
      assert.equal(p.scorecard.passed, 6);
      assert.equal(p.scorecard.rules, 6);
      assert.ok(p.ratios.length >= 10);

      const custom = getFallbackCompanyProfile('ANYTICKER');
      assert.equal(custom.symbol, 'ANYTICKER');
      assert.equal(custom.tie_out.status, 'pass');
    });

    it('produces peer rows and valuation history', () => {
      const peers = getFallbackPeers('AAPL', ['MSFT', 'NVDA']);
      assert.equal(peers.symbol, 'AAPL');
      assert.equal(peers.rows.length, 3);
      assert.equal(peers.rows[0].symbol, 'AAPL');

      const hist = getFallbackValuationHistory('AAPL', 'pe_ratio');
      assert.equal(hist.symbol, 'AAPL');
      assert.equal(hist.multiple, 'pe_ratio');
      assert.ok(hist.points.length >= 8);
    });
  });
});
