// M37: Watchlists and Stock Screener verification tests. Run: node scripts/test-screener.mjs
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transpileForTest } from './transpile-for-test.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

const { load, cleanup } = transpileForTest('screener-test', {
  files: ['lib/screener.ts', 'lib/csvExport.ts', 'lib/attribution.ts', 'lib/marketStatus.ts'],
});
after(cleanup);

const {
  formatMetric,
  buildScreenerCsv,
  isFundamentalsStale,
  evaluateMockScreen,
} = load('lib/screener.js');

describe('M37 Screener Client & Format Utilities', () => {
  describe('formatMetric (Task 6 - Missing data representation)', () => {
    it('returns "-" for null, undefined, and NaN', () => {
      assert.equal(formatMetric(null), '-');
      assert.equal(formatMetric(undefined), '-');
      assert.equal(formatMetric(NaN), '-');
    });

    it('never returns "0" or "0.00" for missing values', () => {
      assert.notEqual(formatMetric(null), '0');
      assert.notEqual(formatMetric(null), '0.00');
      assert.notEqual(formatMetric(undefined), '0');
      assert.notEqual(formatMetric(undefined), '0.00');
      assert.notEqual(formatMetric(NaN), '0');
    });

    it('formats valid numbers with optional formatter', () => {
      assert.equal(formatMetric(123.456, (n) => n.toFixed(2)), '123.46');
      assert.equal(formatMetric(0, (n) => n.toFixed(2)), '0.00');
      assert.equal(formatMetric(42), '42');
    });
  });

  describe('buildScreenerCsv (Task 7 - Formula injection safe CSV export)', () => {
    it('escapes cells starting with formula triggers', () => {
      const maliciousMatches = [
        {
          symbol: '=cmd|/c calc!A0',
          last_price: 150.0,
          last_volume: 1000000,
          rsi_14: 55.2,
          pe_ratio: 25.4,
          net_margin: 0.18,
          composite_rank_score: 0.95,
        },
        {
          symbol: '+12345678',
          last_price: 200.0,
          last_volume: 500000,
          rsi_14: 62.0,
          pe_ratio: null, // missing fundamental
          net_margin: null, // missing fundamental
          composite_rank_score: 0.88,
        },
        {
          symbol: '@IMPORTXML("evil")',
          last_price: 50.0,
          last_volume: 250000,
          rsi_14: null,
          pe_ratio: 15.0,
          net_margin: -0.05,
          composite_rank_score: 0.5,
        },
      ];

      const csv = buildScreenerCsv(maliciousMatches, {
        screenName: '=ScreenFormula()',
        screenVersion: 2,
        datasetVersion: 'dset-v20261116',
        fundamentalsVersion: 'sec-q3-2026',
      });

      // Starts with UTF-8 BOM
      assert.ok(csv.startsWith('\uFEFF'), 'CSV must include UTF-8 BOM');

      // Formula triggers must be single-quote prefixed
      assert.ok(csv.includes("'+12345678"));
      assert.ok(csv.includes("'@IMPORTXML"));

      // Missing values in row 2 must be '-' not '0' or '0.00'
      const lines = csv.split('\r\n');
      const row2 = lines.find((l) => l.includes('+12345678'));
      assert.ok(row2, 'Row 2 exists');
      const cells = row2.split(',');
      // Symbol,Price,Volume,RSI14,PE,NetMargin,RankScore
      assert.equal(cells[4], '-', 'PE ratio must be -');
      assert.equal(cells[5], '-', 'Net margin must be -');
    });

    it('includes required metadata comments and header', () => {
      const csv = buildScreenerCsv([], {
        screenName: 'Tech Quality Screen',
        screenVersion: 3,
        datasetVersion: 'ds_alpha_1',
        fundamentalsVersion: 'fund_alpha_1',
      });

      assert.ok(csv.includes('# Screen: Tech Quality Screen (v3)'));
      assert.ok(csv.includes('# Dataset Version: ds_alpha_1'));
      assert.ok(csv.includes('# Fundamentals Version: fund_alpha_1'));
      assert.ok(csv.includes('Symbol,Price,Volume,RSI14,PE,NetMargin,RankScore'));
    });
  });

  describe('isFundamentalsStale (Task 6 - Staleness banner detection)', () => {
    it('flags data older than 24 hours as stale', () => {
      const nowNs = Date.now() * 1_000_000;
      const twentyFiveHoursAgoNs = nowNs - 25 * 60 * 60 * 1_000_000_000;
      assert.equal(isFundamentalsStale(twentyFiveHoursAgoNs), true);
    });

    it('does not flag fresh data (< 24 hours) as stale', () => {
      const nowNs = Date.now() * 1_000_000;
      const twoHoursAgoNs = nowNs - 2 * 60 * 60 * 1_000_000_000;
      assert.equal(isFundamentalsStale(twoHoursAgoNs), false);
    });

    it('flags data if server provided a warning message', () => {
      const nowNs = Date.now() * 1_000_000;
      assert.equal(
        isFundamentalsStale(nowNs, 'Fundamentals data is older than 24 hours; results may not reflect recent filings'),
        true
      );
    });
  });

  describe('evaluateMockScreen (Task 5 - Filter evaluation and ranking)', () => {
    it('filters assets matching technical and fundamental criteria', () => {
      const def = {
        name: 'Growth & Value',
        technical_filters: [
          { type: 'MinPrice', value: 100 },
          { type: 'MaxPrice', value: 300 },
        ],
        fundamental_filters: [
          { type: 'MinMarketCap', value: 50_000_000_000 },
          { type: 'MaxPe', value: 40 },
        ],
        rankings: [{ name: 'pe_ratio', weight: 1.0, ascending: true }],
      };

      const result = evaluateMockScreen(def);
      assert.ok(result.dataset_version_id, 'Provides dataset version citation');
      assert.ok(result.fundamentals_version_id, 'Provides fundamentals version citation');
      assert.ok(Array.isArray(result.matches), 'Provides matches array');

      for (const m of result.matches) {
        assert.ok(m.last_price >= 100 && m.last_price <= 300, `Price ${m.last_price} in bounds`);
        if (m.pe_ratio != null) {
          assert.ok(m.pe_ratio <= 40, `PE ratio ${m.pe_ratio} <= 40`);
        }
      }
    });

    it('evaluates moving-average position filter (PriceAboveSma and PriceBelowSma)', () => {
      const defAbove = {
        name: 'Above SMA',
        technical_filters: [{ type: 'PriceAboveSma', period: 50 }],
        fundamental_filters: [],
        rankings: [],
      };
      const resultAbove = evaluateMockScreen(defAbove);
      assert.ok(resultAbove.matches.length > 0, 'Matches assets above SMA');

      const defBelow = {
        name: 'Below SMA',
        technical_filters: [{ type: 'PriceBelowSma', period: 50 }],
        fundamental_filters: [],
        rankings: [],
      };
      const resultBelow = evaluateMockScreen(defBelow);
      assert.ok(resultBelow.matches.length > 0, 'Matches assets below SMA');
    });
  });

  describe('M29 Formula Injection Escape Helper Integration', () => {
    it('frontend screener uses M29 escapeText helper from csvExport', () => {
      const screenerLibPath = path.join(root, 'lib', 'screener.ts');
      const content = fs.readFileSync(screenerLibPath, 'utf8');
      assert.ok(content.includes("import { escapeText } from './csvExport'"), 'Must import escapeText from csvExport');
      assert.ok(content.includes('escapeText(m.symbol)'), 'Must escape symbol cells with escapeText');
    });

    it('backend screener uses M29 escape_csv_cell helper from spectra_data::security', () => {
      const backendScreenerPath = path.resolve(root, '..', '..', 'crates', 'spectra-research', 'src', 'screener.rs');
      assert.ok(fs.existsSync(backendScreenerPath), 'screener.rs must exist');
      const content = fs.readFileSync(backendScreenerPath, 'utf8');
      assert.ok(content.includes('use spectra_data::security::escape_csv_cell;'), 'Must import escape_csv_cell from spectra_data::security');
      assert.ok(content.includes('escape_csv_cell(&m.symbol)'), 'Must escape symbol cells with escape_csv_cell');
    });
  });

  describe('UI Component Integration Checks', () => {
    it('ScreenerLab.tsx exists and implements required panels & controls', () => {
      const screenerLabPath = path.join(root, 'components', 'studio', 'ScreenerLab.tsx');
      assert.ok(fs.existsSync(screenerLabPath), 'ScreenerLab.tsx must exist');
      const content = fs.readFileSync(screenerLabPath, 'utf8');

      // Task 5: Responsive layout & drawer
      assert.ok(content.includes('lg:grid-cols-'), 'Includes responsive grid layout');
      assert.ok(content.includes('FilterDrawer') || content.includes('Filters') || content.includes('drawer'), 'Includes filter drawer toggle');

      // Technical filters
      assert.ok(content.includes('MinPrice') || content.includes('minPrice'), 'Supports min price');
      assert.ok(content.includes('MaxPrice') || content.includes('maxPrice'), 'Supports max price');
      assert.ok(content.includes('MinAvgVolume') || content.includes('minVol'), 'Supports average volume');
      assert.ok(content.includes('RsiRange') || content.includes('rsiMin'), 'Supports RSI range');
      assert.ok(content.includes('PriceAboveSma') || content.includes('smaPeriod'), 'Supports SMA');
      assert.ok(content.includes('NewHigh') || content.includes('newHighPeriod'), 'Supports New High');

      // Fundamental filters
      assert.ok(content.includes('MinMarketCap') || content.includes('minMarketCap'), 'Supports market cap');
      assert.ok(content.includes('MaxPe') || content.includes('maxPe'), 'Supports max PE');
      assert.ok(content.includes('MinNetMargin') || content.includes('minNetMargin'), 'Supports net margin');

      // Task 6: Staleness warning banner & formatMetric
      assert.ok(content.includes('formatMetric'), 'Uses formatMetric');
      assert.ok(content.includes('stale_warning') || content.includes('isFundamentalsStale') || content.includes('stale'), 'Displays staleness alert');

      // Task 7: CSV export button
      assert.ok(content.includes('buildScreenerCsv'), 'Uses buildScreenerCsv');
      assert.ok(content.includes('Export CSV'), 'Has Export CSV button');

      // Task 8: Watchlist integration
      assert.ok(content.includes("'watchlist'"), 'Reads/writes watchlist user state');
    });

    it('StudioShell and StudioApp register screener tab', () => {
      const shellPath = path.join(root, 'components', 'studio', 'StudioShell.tsx');
      const shellContent = fs.readFileSync(shellPath, 'utf8');
      assert.ok(shellContent.includes("'screener'"), 'StudioShell registers screener tab');
      assert.ok(shellContent.includes('Compass'), 'StudioShell uses Compass icon for screener');

      const appPath = path.join(root, 'components', 'studio', 'StudioApp.tsx');
      const appContent = fs.readFileSync(appPath, 'utf8');
      assert.ok(appContent.includes('ScreenerLab'), 'StudioApp imports ScreenerLab');
      assert.ok(appContent.includes("tab === 'screener'"), 'StudioApp renders ScreenerLab');
    });

    it('PaperLab has shortcut link to Screener', () => {
      const paperLabPath = path.join(root, 'components', 'studio', 'PaperLab.tsx');
      const paperContent = fs.readFileSync(paperLabPath, 'utf8');
      assert.ok(paperContent.includes('?tab=screener'), 'PaperLab has link to screener tab');
      assert.ok(paperContent.includes('Compass'), 'PaperLab imports Compass icon');
    });
  });
});
