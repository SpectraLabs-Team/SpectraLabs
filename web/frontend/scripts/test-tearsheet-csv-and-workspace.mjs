// Page 17 & 18: Tear Sheet Full Output CSV & Workspace Readiness Workflow Tests
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transpileForTest } from './transpile-for-test.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');

const { load, cleanup } = transpileForTest('tearsheet-csv-and-workspace', {
  files: ['lib/attribution.ts', 'lib/csvExport.ts', 'lib/backtestExport.ts'],
});

const { buildBacktestOutputCsv } = load('lib/backtestExport.js');

test('Page 17 & 18: Tear Sheet Output CSV & Workspace Readiness Workflow', async (t) => {
  await t.test('buildBacktestOutputCsv generates comprehensive output metrics, not just initial config', () => {
    const mockBacktest = {
      id: 'bt_test_12345678',
      run_id: 'run_abc123',
      created_at: '2026-11-20T10:00:00.000Z',
      finished_at: '2026-11-20T10:00:04.500Z',
      request: {
        strategy_version_id: 'strat_alpha_momentum',
      },
    };

    const mockSummary = {
      schema: 'v1',
      run: {
        strategy: 'Alpha Momentum Multi-Factor',
        engine_version: '0.1.0',
        dataset_sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        result_sha256: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
        bar_count: 504,
        seed: '42',
        config: {
          cash: 250000,
          slippage_bps: 5,
          commission_bps: 2,
        },
      },
      metrics: {
        valid: true,
        periods: 504,
        total_return: 0.342,
        annualized_return: 0.165,
        annualized_volatility: 0.128,
        sharpe: 1.289,
        max_drawdown: 0.084,
      },
      performance: {
        cagr: 0.165,
        sortino: 1.845,
        calmar: 1.964,
        omega: 1.34,
        downside_deviation: 0.089,
        skewness: -0.12,
        excess_kurtosis: 0.45,
        drawdown_episodes: 3,
        average_drawdown: 0.038,
      },
      drawdown: {
        valid: true,
        max_drawdown: 0.084,
        current_drawdown: 0.012,
        longest_underwater_periods: 28,
        ulcer_index: 0.042,
      },
      tail: {
        valid: true,
        level: 0.95,
        var: 0.0185,
        expected_shortfall: 0.0265,
        worst_return: -0.038,
      },
      activity: {
        order_count: 120,
        orders_by_state: { filled: 118, cancelled: 2 },
        fill_count: 118,
        turnover_annualized: 4.2,
        total_fees: '$245.50',
        financing: '$0.00',
        realized_pnl: '$85,500.00',
        final_cash: '$185,500.00',
        final_equity: '$335,500.00',
        open_positions: 2,
      },
      trades: {
        count: 58,
        wins: 38,
        losses: 20,
      },
    };

    const mockMonthly = [
      {
        year: 2026,
        months: [0.032, -0.015, 0.045, 0.021, -0.008, 0.018, 0.025, -0.011, 0.038, 0.019, 0.042, null],
        ytdReturn: 0.224,
      },
    ];

    const csv = buildBacktestOutputCsv(mockBacktest, mockSummary, mockMonthly);

    // Page 17 validation: output metrics MUST be present
    assert.ok(csv.includes('# SPECTRA LABS QUANTITATIVE BACKTEST OUTPUT & COMPLIANCE REPORT'), 'Has header');
    assert.ok(csv.includes('Performance Output,Total Return,34.20%'), 'Includes Total Return output');
    assert.ok(csv.includes('Performance Output,Annualized Return (CAGR),16.50%'), 'Includes CAGR output');
    assert.ok(csv.includes('Performance Output,Sharpe Ratio,1.289'), 'Includes Sharpe output');
    assert.ok(csv.includes('Performance Output,Sortino Ratio,1.845'), 'Includes Sortino output');
    assert.ok(csv.includes('Performance Output,Calmar Ratio,1.964'), 'Includes Calmar output');
    assert.ok(csv.includes('Drawdown & Tail Risk,Max Drawdown,8.40%'), 'Includes Max Drawdown output');
    assert.ok(csv.includes('Drawdown & Tail Risk,Value at Risk (VaR 95%),1.85%'), 'Includes VaR output');
    assert.ok(csv.includes('Execution Output,Total Fills Executed,118'), 'Includes Fill Count output');
    assert.ok(csv.includes('Execution Output,Win Rate,65.5%'), 'Includes Win Rate output');
    assert.ok(csv.includes('# MONTHLY COMPOUNDED RETURNS MATRIX (%)'), 'Includes monthly returns matrix');
    assert.ok(csv.includes('# INPUT CONFIGURATION AUDIT'), 'Includes configuration audit section');
  });

  await t.test('RunDetail.tsx passes full output CSV and exposes 1-click output download', () => {
    const runDetailFile = path.join(frontendDir, 'components/studio/backtests/RunDetail.tsx');
    const content = fs.readFileSync(runDetailFile, 'utf8');

    assert.ok(content.includes('buildBacktestOutputCsv'), 'Imports and calls buildBacktestOutputCsv');
    assert.ok(content.includes('downloadBacktestOutputCsv'), 'Provides 1-click downloadBacktestOutputCsv action');
    assert.ok(content.includes('Export Output CSV'), 'Action bar contains Export Output CSV button');
    assert.ok(content.includes('complete_results.csv (Full Output & Metrics)'), 'Run Artifacts contains complete_results.csv button');
    assert.ok(content.includes('rawCsvData={buildBacktestOutputCsv(b, b.summary, monthly)}'), 'Passes full output CSV to TearSheetModal');
  });

  await t.test('AlphaWorkbench.tsx removes duplicate WorkspaceGuide (Page 19 & 18 fix)', () => {
    const alphaFile = path.join(frontendDir, 'components/studio/AlphaWorkbench.tsx');
    const content = fs.readFileSync(alphaFile, 'utf8');

    assert.ok(!content.includes('<WorkspaceGuide tab="alpha" />'), 'AlphaWorkbench does not duplicate WorkspaceGuide');
    assert.ok(!content.includes("import { WorkspaceGuide } from './WorkspaceGuide';"), 'Removes duplicate import');
  });

  await t.test('PreMarketIntelligenceCard.tsx implements 9:00 AM Open Checklist with 5 items', () => {
    const preMarketFile = path.join(frontendDir, 'components/studio/dashboard/PreMarketIntelligenceCard.tsx');
    const content = fs.readFileSync(preMarketFile, 'utf8');

    assert.ok(content.includes('9:00 AM Open Checklist'), 'Has 9:00 AM Open Checklist');
    assert.ok(content.includes('Daily pre-trade readiness workflow'), 'Has pre-trade readiness workflow subtitle');
    assert.ok(content.includes('Check Corporate Action Ex-Dates & Dividends'), 'Checklist includes corporate actions');
    assert.ok(content.includes('Verify Stop Losses & Pre-Trade Risk Limits'), 'Checklist includes risk limits');
    assert.ok(content.includes('Review RBI / FED High-Impact Calendar'), 'Checklist includes economic calendar');
    assert.ok(content.includes('Assess Overnight GIFT Nifty & Futures Gap Cues'), 'Checklist includes gap cues');
    assert.ok(content.includes('Confirm Broker Gateway & Live Market Feeds'), 'Checklist includes gateway health');
    assert.ok(content.includes('markAllChecklist'), 'Includes Mark All and Reset checklist controls');
    assert.ok(content.includes('GlobalMacroMatrix'), 'Links directly to GlobalMacroMatrix modal');
  });

  await t.test('GlobalMacroMatrix.tsx implements interactive shock scenario presets and sensitivity tiers', () => {
    const macroMatrixFile = path.join(frontendDir, 'components/studio/macro/GlobalMacroMatrix.tsx');
    const content = fs.readFileSync(macroMatrixFile, 'utf8');

    assert.ok(content.includes('Interactive Macro Shock Simulator'), 'Has Interactive Macro Shock Simulator');
    assert.ok(content.includes('Crude Spike (+10%)'), 'Has Crude Spike shock preset');
    assert.ok(content.includes('Hawkish Fed (+25 bps)'), 'Has Hawkish Fed shock preset');
    assert.ok(content.includes('Dollar Surge (+2%)'), 'Has Dollar Surge shock preset');
    assert.ok(content.includes('Reset Baseline'), 'Has Reset Baseline control');
    assert.ok(content.includes('Sensitivity Tier'), 'Table displays sensitivity tiers');
  });

  await t.test('dashboardLayout.ts places risk controls and kill switches in optimal pre-trade order', () => {
    const layoutFile = path.join(frontendDir, 'lib/dashboardLayout.ts');
    const content = fs.readFileSync(layoutFile, 'utf8');

    const defaultLayoutSection = content.slice(content.indexOf('DEFAULT_LAYOUT'));
    const riskGaugesIdx = defaultLayoutSection.indexOf("id: 'risk_gauges'");
    const killSwitchesIdx = defaultLayoutSection.indexOf("id: 'kill_switches'");
    const recentRunsIdx = defaultLayoutSection.indexOf("id: 'recent_runs'");

    assert.ok(riskGaugesIdx < killSwitchesIdx, 'risk_gauges precedes kill_switches');
    assert.ok(killSwitchesIdx < recentRunsIdx, 'kill_switches precedes recent_runs in default layout');
  });

  cleanup();
});
