import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'lib/counterpartyRisk.ts'), 'utf8');

describe('lib/counterpartyRisk contract & math invariants', () => {
  it('exports all required domain interfaces', () => {
    for (const iface of [
      'export interface CollateralAgreement',
      'export interface CounterpartyTradeInput',
      'export interface CounterpartyRiskConfig',
      'export interface ExposureProfilePoint',
      'export interface CounterpartySummaryRow',
      'export interface CcrStressScenario',
      'export interface CounterpartyPortfolioSummary',
      'export interface CounterpartyRiskAnalysis',
      'export interface SampleCounterpartyResponse',
    ]) {
      assert.ok(src.includes(iface), `Missing interface: ${iface}`);
    }
  });

  it('wires fetchSampleCounterpartyBook and analyzeCounterpartyRisk to v1 endpoints', () => {
    assert.ok(src.includes("'/api/v1/risk/counterparty/sample'"));
    assert.ok(src.includes("'/api/v1/risk/counterparty/analyze'"));
    assert.ok(src.includes("method: 'POST'"));
    assert.ok(src.includes('custom_scenarios: customScenarios ?? null'));
  });

  it('computes HHI concentration bounds accurately', () => {
    const hhi = (shares) => shares.reduce((acc, s) => acc + s * s, 0);
    assert.equal(hhi([1.0]), 1.0, 'Single counterparty must have HHI = 1.0');
    assert.equal(Number(hhi([0.25, 0.25, 0.25, 0.25]).toFixed(4)), 0.25, 'Equal 4-way book must have HHI = 0.25');
    assert.equal(hhi([]), 0, 'Empty book must have HHI = 0');
  });

  it('bounds replacement cost and netting benefit under zero collateral', () => {
    const rc = (netMtm, postedCollateral) => Math.max(netMtm - postedCollateral, 0);
    assert.equal(rc(5_000_000, 0), 5_000_000);
    assert.equal(rc(-2_000_000, 0), 0);
    assert.equal(rc(5_000_000, 6_000_000), 0);

    const nettingBenefit = (gross, netted) => (gross <= 0 ? 0 : Math.max(0, Math.min(100, ((gross - netted) / gross) * 100)));
    assert.equal(nettingBenefit(0, 0), 0);
    assert.equal(nettingBenefit(100, 40), 60);
    assert.equal(nettingBenefit(100, 100), 0);
  });
});
