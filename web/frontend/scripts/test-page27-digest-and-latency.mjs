// Page 27: Email Digest 404 Fix & Latency Displays Removal Verification Test
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transpileForTest } from './transpile-for-test.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');

const { load, cleanup } = transpileForTest('page27-digest-and-latency', {
  files: ['lib/server/engineRoutes.ts'],
});

const { ENGINE_ROUTES, routePolicyKey, minimumRole, allowsMethod } = load('lib/server/engineRoutes.js');

test('Page 27: Email Digest Proxy Routes & Latency Display Scrubbing', async (t) => {
  await t.test('engineRoutes.ts configures gap digest and dispatch proxy endpoints (Page 27 404 fix)', () => {
    // 1. GET /api/v1/paper/gap/digest
    const digestKey = routePolicyKey('api/v1/paper/gap/digest');
    assert.equal(digestKey, 'api/v1/paper/gap/digest', 'digest route policy key matches');
    assert.ok(ENGINE_ROUTES['api/v1/paper/gap/digest'], 'digest endpoint is registered in ENGINE_ROUTES');
    assert.ok(allowsMethod(ENGINE_ROUTES['api/v1/paper/gap/digest'], 'GET'), 'digest allows GET');
    assert.equal(minimumRole(ENGINE_ROUTES['api/v1/paper/gap/digest'], 'GET'), 'viewer', 'digest requires viewer role');

    // 2. POST /api/v1/paper/gap/digest/dispatch
    const dispatchKey = routePolicyKey('api/v1/paper/gap/digest/dispatch');
    assert.equal(dispatchKey, 'api/v1/paper/gap/digest/dispatch', 'dispatch route policy key matches');
    assert.ok(ENGINE_ROUTES['api/v1/paper/gap/digest/dispatch'], 'dispatch endpoint is registered in ENGINE_ROUTES');
    assert.ok(allowsMethod(ENGINE_ROUTES['api/v1/paper/gap/digest/dispatch'], 'POST'), 'dispatch allows POST');
    assert.equal(minimumRole(ENGINE_ROUTES['api/v1/paper/gap/digest/dispatch'], 'POST'), 'editor', 'dispatch requires editor role');
  });

  await t.test('BacktestToPaperGap.tsx removes raw latency numbers and columns', () => {
    const file = path.join(frontendDir, 'components/studio/BacktestToPaperGap.tsx');
    const content = fs.readFileSync(file, 'utf8');

    assert.ok(!content.includes('Max Timing Latency'), 'Removed Max Timing Latency from digest card');
    assert.ok(!content.includes('Mean Timing Latency'), 'Removed Mean Timing Latency card');
    assert.ok(!content.includes('<th className="px-4 py-2.5 font-medium text-right"><span className="inline-flex items-center gap-1">Latency'), 'Removed Latency table header');
    assert.ok(!content.includes('{t.timing_latency_ms.toFixed(1)} ms'), 'Removed latency cells from matched trades table');
    assert.ok(content.includes('Order Timing Drift'), 'Replaced execution latency card with Order Timing Drift');
    assert.ok(content.includes('Fill Ratio'), 'Displays Fill Ratio in summary cards');
  });

  await t.test('ReportPanel.tsx removes fill latency and displays fill ratio', () => {
    const file = path.join(frontendDir, 'components/studio/ReportPanel.tsx');
    const content = fs.readFileSync(file, 'utf8');

    assert.ok(!content.includes('Fill Latency'), 'Removed Fill Latency');
    assert.ok(content.includes('Fill Execution Ratio'), 'Displays Fill Execution Ratio');
  });

  await t.test('RunDetail.tsx removes ran duration runtime display', () => {
    const file = path.join(frontendDir, 'components/studio/backtests/RunDetail.tsx');
    const content = fs.readFileSync(file, 'utf8');

    assert.ok(!content.includes('ran ${duration(b)}'), 'Removed ran duration runtime display');
  });

  await t.test('InstrumentsManager.tsx and MarketSettings.tsx scrub raw latency', () => {
    const instFile = path.join(frontendDir, 'components/studio/instruments/InstrumentsManager.tsx');
    const instContent = fs.readFileSync(instFile, 'utf8');
    assert.ok(!instContent.includes('Feed Latency:'), 'Removed Feed Latency');
    assert.ok(instContent.includes('Feed Health:'), 'Displays Feed Health');

    const mktFile = path.join(frontendDir, 'components/studio/MarketSettings.tsx');
    const mktContent = fs.readFileSync(mktFile, 'utf8');
    assert.ok(!mktContent.includes('Round trip'), 'Removed Round trip latency in MarketSettings');
    assert.ok(mktContent.includes('Engine Health'), 'Displays Engine Health');
  });

  cleanup();
});
