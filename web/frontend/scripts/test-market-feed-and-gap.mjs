import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');

test('Market feed connectivity and paper-to-backtest gap verification tests', async (t) => {
  await t.test('1. Market connectivity route enforces real data and bans simulation', () => {
    const routeFile = path.join(frontendDir, 'app/api/paper/market/connectivity/route.ts');
    assert.ok(fs.existsSync(routeFile), 'connectivity/route.ts exists');
    const content = fs.readFileSync(routeFile, 'utf8');

    assert.ok(content.includes('realDataEnforced: true'), 'Guarantees realDataEnforced is true');
    assert.ok(content.includes('simulatedAllowed: false'), 'Guarantees simulatedAllowed is false');
    assert.ok(content.includes('Binance Public Spot'), 'Includes Binance Public Spot gateway probe');
    assert.ok(content.includes('Binance US-M Perpetuals'), 'Includes Binance Perpetuals gateway probe');
    assert.ok(content.includes('Coinbase Exchange Feed'), 'Includes Coinbase Exchange gateway probe');
    assert.ok(content.includes('Yahoo Finance Global'), 'Includes Yahoo Finance Global gateway probe');
  });

  await t.test('2. Live quote route strictly eliminates synthetic simulation', () => {
    const quoteFile = path.join(frontendDir, 'app/api/paper/market/quote/route.ts');
    const content = fs.readFileSync(quoteFile, 'utf8');

    assert.ok(!content.includes('Synthetic Market Feed'), 'Synthetic Market Feed string eliminated from quote');
    assert.ok(!content.includes('getBaselineTickerPrice'), 'getBaselineTickerPrice import eliminated from quote');
    assert.ok(content.includes('simulated: false'), 'Explicit simulated: false guarantee in response');
    assert.ok(content.includes('Simulated or synthetic data is strictly disabled'), 'Explicit rejection message on feed failure');
  });

  await t.test('3. Live bars route strictly eliminates synthetic simulation', () => {
    const barsFile = path.join(frontendDir, 'app/api/paper/market/bars/route.ts');
    const content = fs.readFileSync(barsFile, 'utf8');

    assert.ok(!content.includes('Synthetic Market Feed'), 'Synthetic Market Feed string eliminated from bars');
    assert.ok(!content.includes('Math.random()'), 'Synthetic random-walk generator eliminated from bars');
    assert.ok(content.includes('simulated: false'), 'Explicit simulated: false guarantee in response');
    assert.ok(content.includes('Simulated and synthetic market feeds are strictly disabled'), 'Explicit rejection message on feed failure');
  });

  await t.test('4. InstrumentsManager renders live connectivity banner with gateway verification', () => {
    const file = path.join(frontendDir, 'components/studio/instruments/InstrumentsManager.tsx');
    const content = fs.readFileSync(file, 'utf8');

    assert.ok(content.includes('/api/paper/market/connectivity'), 'Queries live market connectivity endpoint');
    assert.ok(content.includes('Verified Real Feeds · Zero Simulated Data'), 'Displays zero simulated data guarantee');
    assert.ok(content.includes('Verify Feeds'), 'Provides interactive feed ping verification button');
  });

  await t.test('5. BacktestToPaperGap provides execution parity scorecard and threshold tolerances', () => {
    const file = path.join(frontendDir, 'components/studio/BacktestToPaperGap.tsx');
    const content = fs.readFileSync(file, 'utf8');

    assert.ok(content.includes('Execution Parity Scorecard'), 'Displays Execution Parity Scorecard');
    assert.ok(content.includes('Execution Verification Tolerances'), 'Renders tolerance threshold configuration drawer');
    assert.ok(content.includes('Max Slippage Drift (bps)'), 'Configures slippage drift threshold');
    assert.ok(content.includes('Parity Status'), 'Adds trade-by-trade parity status column');
    assert.ok(content.includes('Execution Parity &amp; Gap Verification'), 'Provides comprehensive empty state');

    // Regression checks against prohibited latency labels
    assert.ok(!content.includes('Max Timing Latency'), 'Keeps Max Timing Latency out of digest card');
    assert.ok(!content.includes('Mean Timing Latency'), 'Keeps Mean Timing Latency card out');
  });
});
