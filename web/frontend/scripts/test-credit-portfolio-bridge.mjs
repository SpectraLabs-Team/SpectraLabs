import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mapPortfolioToCreditSpreads } from '../lib/creditPortfolioBridge.ts';

describe('Phase 3: Portfolio Studio → Credit Spread bridge', () => {
  it('returns empty array for empty or zero-value holdings', () => {
    assert.deepEqual(mapPortfolioToCreditSpreads([]), []);
    assert.deepEqual(mapPortfolioToCreditSpreads([{ symbol: 'AAPL', quantity: 0, price: 190 }]), []);
  });

  it('classifies known bond ETFs with realistic duration and OAS profiles', () => {
    const out = mapPortfolioToCreditSpreads([
      { symbol: 'lqd', quantity: 1000, price: 100 },
      { symbol: 'HYG', quantity: 1000, price: 80 },
      { symbol: 'TLT', quantity: 500, price: 100 },
    ]);
    assert.equal(out.length, 3);
    assert.equal(out[0].rating, 'A');
    assert.equal(out[0].current_oas_bps, 95);
    assert.equal(out[0].market_value, 100_000);
    assert.equal(out[0].cs01, 84);
    assert.equal(out[1].rating, 'BB');
    assert.equal(out[2].rating, 'AAA');
    assert.equal(out[2].current_oas_bps, 0);
  });

  it('maps unknown equity tickers as BBB Corporate Equity Proxy', () => {
    const out = mapPortfolioToCreditSpreads([{ symbol: 'AAPL', quantity: 100, price: 200 }]);
    assert.equal(out.length, 1);
    assert.equal(out[0].issuer, 'AAPL');
    assert.equal(out[0].sector, 'Corporate Equity Proxy');
    assert.equal(out[0].rating, 'BBB');
    assert.equal(out[0].market_value, 20_000);
    assert.equal(out[0].cs01, 8);
    assert.equal(out[0].spread_var, 200);
  });
});
