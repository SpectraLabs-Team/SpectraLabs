import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('disclaimer library defines every decision-point disclaimer', () => {
  const src = read('lib/disclaimers.ts');
  for (const id of [
    'company_scorecard',
    'backtest_hypothetical',
    'risk_simulation',
    'paper_trading',
    'portfolio_analytics',
  ]) {
    assert.match(src, new RegExp(`['"]?${id}['"]?:`), `missing disclaimer id ${id}`);
  }
});

test('decision-point components render RiskDisclaimerBanner with the matching disclaimer id', () => {
  const checks = [
    ['components/studio/backtests/BacktestForm.tsx', 'backtest_hypothetical'],
    ['components/studio/backtests/RunDetail.tsx', 'backtest_hypothetical'],
    ['components/studio/OptimizationLab.tsx', 'backtest_hypothetical'],
    ['components/studio/RiskLab.tsx', 'risk_simulation'],
    ['components/studio/portfolio/RunPanel.tsx', 'portfolio_analytics'],
    ['components/studio/PaperLab.tsx', 'paper_trading'],
  ];
  for (const [file, id] of checks) {
    const src = read(file);
    assert.match(src, /RiskDisclaimerBanner/, `${file} must render RiskDisclaimerBanner`);
    assert.match(src, new RegExp(`id=["']${id}["']`), `${file} must pass id="${id}"`);
  }
});
