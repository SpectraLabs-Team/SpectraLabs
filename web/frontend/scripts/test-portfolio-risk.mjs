// Portfolio Studio concentration diagnostics.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import { transpileForTest } from './transpile-for-test.mjs';

const t = transpileForTest('portfolio-risk', { files: ['lib/portfolio.ts', 'lib/model.ts'] });
after(t.cleanup);
const { portfolioStats } = t.load('lib/portfolio.js');

describe('portfolio concentration diagnostics', () => {
  it('identifies a diversified book', () => {
    const stats = portfolioStats([
      { symbol: 'A', quantity: 1, price: 25 },
      { symbol: 'B', quantity: 1, price: 25 },
      { symbol: 'C', quantity: 1, price: 25 },
      { symbol: 'D', quantity: 1, price: 25 },
    ]);
    assert.equal(stats.maxWeight, 0.25);
    assert.equal(stats.top3Weight, 0.75);
    assert.equal(stats.largestPositionIndex, 0);
    assert.equal(stats.concentrationRisk, 'high');
  });

  it('flags a dominant holding and keeps short exposure gross-weighted', () => {
    const stats = portfolioStats([
      { symbol: 'CORE', quantity: 9, price: 100 },
      { symbol: 'HEDGE', quantity: -1, price: 100 },
    ]);
    assert.equal(stats.maxWeight, 0.9);
    assert.equal(stats.top3Weight, 1);
    assert.equal(stats.largestPositionIndex, 0);
    assert.equal(stats.concentrationRisk, 'severe');
  });
});
