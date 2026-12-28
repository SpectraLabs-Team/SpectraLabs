import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.resolve(root, rel), 'utf8');
}

describe('Optimization Lab modular structure & contract', () => {
  it('OptimizationLab.tsx integrates all 4 tabs and extracted sub-components', () => {
    const src = read('components/studio/OptimizationLab.tsx');
    for (const tab of ["'sweeps'", "'walkforward'", "'overfitting'", "'holdout'"]) {
      assert.ok(src.includes(tab), `OptimizationLab must include tab ${tab}`);
    }
    assert.ok(src.includes('getHeatmapStyle'), 'Must import getHeatmapStyle');
    assert.ok(src.includes('OverfittingResultsPanel'), 'Must render OverfittingResultsPanel');
    assert.ok(src.includes('SweepConfigForm'), 'Must render SweepConfigForm');
    assert.ok(src.includes('WalkForwardTab'), 'Must render WalkForwardTab');
    assert.ok(src.includes('HoldoutHistoryPanel'), 'Must render HoldoutHistoryPanel');
    assert.ok(src.includes('Resumed from trial #'), 'Must render sweep resume badge');
    assert.ok(src.includes('DataFreshnessBadge'), 'Must render DataFreshnessBadge');
  });

  it('heatmap.ts exports getHeatmapStyle helper', () => {
    const src = read('components/studio/optimization/heatmap.ts');
    assert.ok(src.includes('export function getHeatmapStyle'), 'Must export getHeatmapStyle');
  });

  it('OverfittingResultsPanel renders dsr_autocorr, n_eff, m_eff, and serial-correlation warning', () => {
    const src = read('components/studio/optimization/OverfittingResultsPanel.tsx');
    assert.ok(src.includes('result.dsr_autocorr'), 'Must render dsr_autocorr');
    assert.ok(src.includes('result.n_eff'), 'Must render n_eff');
    assert.ok(src.includes('result.m_eff'), 'Must render m_eff');
    assert.ok(src.includes('0.7 * result.num_observations'), 'Must warn when n_eff < 0.7 * n');
  });

  it('lib/optimization.ts defines optional dsr_autocorr, n_eff, and m_eff on OverfittingMetrics', () => {
    const src = read('lib/optimization.ts');
    assert.ok(src.includes('dsr_autocorr?: number'), 'OverfittingMetrics must include dsr_autocorr');
    assert.ok(src.includes('n_eff?: number'), 'OverfittingMetrics must include n_eff');
    assert.ok(src.includes('m_eff?: number'), 'OverfittingMetrics must include m_eff');
  });
});
