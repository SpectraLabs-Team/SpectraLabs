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
  files: ['lib/companyResearch.ts', 'lib/api.ts'],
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
} = load('lib/companyResearch.js');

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

  describe('wiring', () => {
    it('the proxy forwards the three company routes to viewers', () => {
      const routes = fs.readFileSync(path.join(root, 'lib/server/engineRoutes.ts'), 'utf8');
      for (const r of ['profile', 'peers', 'valuation-history']) {
        assert.match(routes, new RegExp(`'api/v1/company/${r}': \\{ method: 'GET', minRole: 'viewer'`));
      }
    });
  });
});
