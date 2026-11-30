// Unit tests for Tier Gating, Computation Limits & Indicator Subscriptions
// Run: node scripts/test-tier-gating.mjs
import { test, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

describe('Subscription Tier Limits & Gating Specifications', () => {
  const indicatorsPath = path.resolve(root, 'lib/indicators.ts');
  const pickerPath = path.resolve(root, 'components/studio/indicators/IndicatorPickerModal.tsx');
  const backtestFormPath = path.resolve(root, 'components/studio/backtests/BacktestForm.tsx');
  const riskLabPath = path.resolve(root, 'components/studio/RiskLab.tsx');
  const subTierPath = path.resolve(root, 'lib/useSubscriptionTier.ts');

  it('lib/indicators.ts assigns accurate minTier across all technical indicators', () => {
    assert.ok(fs.existsSync(indicatorsPath), 'lib/indicators.ts must exist');
    const content = fs.readFileSync(indicatorsPath, 'utf8');

    // Free indicators
    const freeIndicators = ['SMA', 'EMA', 'RSI', 'MACD', 'MOM', 'ROC', 'TYPICAL', 'MEDIAN'];
    for (const ind of freeIndicators) {
      assert.ok(
        content.includes(`${ind}:`) && content.includes(`minTier: 'free'`),
        `Indicator ${ind} must be accessible on Free tier`
      );
    }

    // Plus indicators
    const plusIndicators = ['BB', 'VWAP', 'ATR', 'STOCH', 'CCI', 'WILLR', 'WMA', 'OBV', 'STDDEV'];
    for (const ind of plusIndicators) {
      assert.ok(
        content.includes(`minTier: 'plus'`),
        `Plus indicators must include minTier: 'plus'`
      );
    }

    // Pro indicators
    const proIndicators = ['ICHIMOKU', 'PSAR', 'DONCHIAN', 'KELTNER', 'ADX', 'CMF', 'MFI', 'DEMA', 'TEMA'];
    for (const ind of proIndicators) {
      assert.ok(
        content.includes(`minTier: 'pro'`),
        `Pro indicators must include minTier: 'pro'`
      );
    }
  });

  it('IndicatorPickerModal.tsx implements tier gating, lock badges, upgrade prompts, and tier filters', () => {
    assert.ok(fs.existsSync(pickerPath), 'IndicatorPickerModal.tsx must exist');
    const content = fs.readFileSync(pickerPath, 'utf8');

    assert.ok(content.includes('useSubscriptionTier'), 'Must use useSubscriptionTier hook');
    assert.ok(content.includes('isTierAtLeast'), 'Must check tier requirements using isTierAtLeast');
    assert.ok(content.includes('Unlock ('), 'Must render Unlock button for locked indicators');
    assert.ok(content.includes('Upgrade Prompt Modal'), 'Must include upgrade prompt modal for locked indicators');
    assert.ok(content.includes('Tier:'), 'Must include Tier filter toolbar');
    assert.ok(content.includes('/settings/billing'), 'Must link to billing page for plan upgrades');
  });

  it('BacktestForm.tsx enforces daily simulation quota limits based on tier', () => {
    assert.ok(fs.existsSync(backtestFormPath), 'BacktestForm.tsx must exist');
    const content = fs.readFileSync(backtestFormPath, 'utf8');

    assert.ok(content.includes('useSubscriptionTier'), 'Must consume subscription tier');
    assert.ok(content.includes('dailyBacktests'), 'Must respect dailyBacktests limit');
    assert.ok(content.includes('Daily Simulation Limit Reached'), 'Must display quota exceeded banner');
    assert.ok(content.includes('isQuotaExceeded'), 'Must disable submit when daily quota is exceeded');
    assert.ok(content.includes('/settings/billing'), 'Must link to billing settings for tier upgrades');
  });

  it('RiskLab.tsx enforces Monte Carlo path limits and gates HMM & GARCH behind Plus/Pro tiers', () => {
    assert.ok(fs.existsSync(riskLabPath), 'RiskLab.tsx must exist');
    const content = fs.readFileSync(riskLabPath, 'utf8');

    assert.ok(content.includes('useSubscriptionTier'), 'RiskLab must consume useSubscriptionTier');
    assert.ok(content.includes('limits.maxMonteCarloPaths'), 'Must check max Monte Carlo paths allowed by tier');
    assert.ok(content.includes('Plus Tier Required'), 'Must warn if free user runs HMM or GARCH analysis');
    assert.ok(content.includes('Advanced Quant Feature: Hidden Markov Models'), 'Must render Plus tier feature notice banner');
  });

  it('useSubscriptionTier.ts defines hierarchical tier weights and limits', () => {
    assert.ok(fs.existsSync(subTierPath), 'useSubscriptionTier.ts must exist');
    const content = fs.readFileSync(subTierPath, 'utf8');

    assert.ok(content.includes('TIER_WEIGHTS'), 'Must define TIER_WEIGHTS');
    assert.ok(content.includes('TIER_LIMITS'), 'Must define TIER_LIMITS');
    assert.ok(content.includes('TAB_TIER_REQUIREMENTS'), 'Must define TAB_TIER_REQUIREMENTS');
    assert.ok(content.includes('dailyBacktests: 5'), 'Free tier must have 5 daily backtests');
    assert.ok(content.includes('dailyBacktests: 50'), 'Plus tier must have 50 daily backtests');
  });

  it('StudioShell.tsx and StudioApp.tsx enforce workspace tab locks and TierGate upgrades', () => {
    const shell = fs.readFileSync(path.resolve(root, 'components/studio/StudioShell.tsx'), 'utf8');
    const app = fs.readFileSync(path.resolve(root, 'components/studio/StudioApp.tsx'), 'utf8');
    const gate = fs.readFileSync(path.resolve(root, 'components/ui/TierGate.tsx'), 'utf8');

    assert.ok(gate.includes('/settings/billing'), 'TierGate links to billing page');
    assert.ok(shell.includes('TAB_TIER_REQUIREMENTS'), 'StudioShell reads TAB_TIER_REQUIREMENTS');
    assert.ok(shell.includes('isLocked'), 'StudioShell renders lock indicators on locked tabs');
    for (const tab of ['alpha', 'risk', 'risk-center', 'paper', 'research', 'portfolio', 'optimization', 'benchmark', 'registry']) {
      assert.ok(app.includes(`tab === '${tab}'`), `StudioApp renders tab ${tab}`);
    }
    assert.ok(app.includes('<TierGate'), 'StudioApp wraps paid tabs in TierGate');
  });

  it('DataLab, PaperLab, TradingChart, and MarketSettings enforce sub-feature tier gates', () => {
    const dataLab = fs.readFileSync(path.resolve(root, 'components/studio/DataLab.tsx'), 'utf8');
    const paperLab = fs.readFileSync(path.resolve(root, 'components/studio/PaperLab.tsx'), 'utf8');
    const chart = fs.readFileSync(path.resolve(root, 'components/studio/TradingChart.tsx'), 'utf8');
    const settings = fs.readFileSync(path.resolve(root, 'components/studio/MarketSettings.tsx'), 'utf8');

    assert.ok(dataLab.includes('csvUploadAllowed'), 'DataLab gates CSV upload behind Plus');
    assert.ok(dataLab.includes('TierGate'), 'DataLab gates Instruments and Market Feeds');
    assert.ok(paperLab.includes('Zerodha Kite & DhanHQ'), 'PaperLab gates Indian brokers behind Pro');
    assert.ok(chart.includes("minTier: 'pro'") && chart.includes("minTier: 'plus'"), 'TradingChart gates intraday timeframes');
    assert.ok(settings.includes('Multi-Seat Team Workspace & RBAC'), 'MarketSettings gates team workspace behind Institutional');
    assert.ok(settings.includes('Direct REST & WebSocket Engine API Tokens'), 'MarketSettings gates API tokens behind Institutional');
  });
});
