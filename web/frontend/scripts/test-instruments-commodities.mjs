// Page 22: Multi-Asset Contracts & Commodities Tests
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transpileForTest } from './transpile-for-test.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');

const { load, cleanup } = transpileForTest('instruments-commodities', {
  files: ['lib/instruments.ts', 'lib/api.ts'],
});

const {
  COMMODITY_CATALOG,
  SAMPLE_CONTRACTS,
} = load('lib/instruments.js');

test('Page 22: Commodities catalog and instruments specifications', async (t) => {
  await t.test('COMMODITY_CATALOG contains comprehensive commodity definitions', () => {
    assert.ok(COMMODITY_CATALOG.length >= 10, 'Has extensive commodity coverage');
    const categories = new Set(COMMODITY_CATALOG.map((c) => c.category));
    assert.ok(categories.has('precious_metals'), 'Includes precious metals (Gold, Silver)');
    assert.ok(categories.has('energy'), 'Includes energy (Crude Oil, Natural Gas)');
    assert.ok(categories.has('industrial_metals'), 'Includes industrial metals (Copper, Aluminum)');
    assert.ok(categories.has('agriculture'), 'Includes agriculture & softs (Wheat, Corn, Coffee)');

    for (const c of COMMODITY_CATALOG) {
      assert.ok(c.symbol.endsWith('=F'), `${c.symbol} has valid futures symbol format`);
      assert.ok(c.spotPrice > 0, `${c.symbol} has positive price`);
      assert.ok(c.multiplier > 0, `${c.symbol} has valid multiplier`);
      assert.ok(['Contango', 'Backwardation'].includes(c.termStructure), `${c.symbol} has term structure state`);
      assert.ok(Number.isFinite(c.annualizedVolatility) && c.annualizedVolatility > 0, `${c.symbol} has annualized volatility`);
    }
  });

  await t.test('SAMPLE_CONTRACTS includes commodity futures', () => {
    const symbols = SAMPLE_CONTRACTS.map((c) => c.symbol);
    assert.ok(symbols.includes('GC=F'), 'Includes Gold');
    assert.ok(symbols.includes('CL=F'), 'Includes Crude Oil');
    assert.ok(symbols.includes('SI=F'), 'Includes Silver');
    for (const c of SAMPLE_CONTRACTS) {
      if (c.type === 'future') {
        assert.ok(typeof c.expiry === 'string' && c.expiry.length > 0, `${c.symbol} sample future must include expiry`);
      }
    }
  });

  await t.test('InstrumentsManager UI implements Page 22 requirements', () => {
    const file = path.join(frontendDir, 'components/studio/instruments/InstrumentsManager.tsx');
    const content = fs.readFileSync(file, 'utf8');

    // 1. Dropdown list of commodities
    assert.ok(content.includes('Commodity Preset (Optional)'), 'Has commodity preset dropdown in modal');
    assert.ok(content.includes('COMMODITY_CATALOG.filter'), 'Filters catalog into optgroups in modal');

    // 2. Analyses section for other commodities
    assert.ok(content.includes("label: 'Commodities'"), 'Has Commodities tab in control bar');
    assert.ok(content.includes('CommodityAnalysesSection'), 'Implements dedicated Commodity Analyses component');
    assert.ok(content.includes('Term Structure'), 'Analyzes Contango vs Backwardation roll yields');
    assert.ok(content.includes('Realized Vol (σ)'), 'Analyzes commodity realized volatility');

    // 3. Data Source removed for user
    assert.ok(!content.includes('<th className="px-3 py-3 font-semibold">Data Source</th>'), 'Removed raw data source column header');
    assert.ok(!content.includes('Binance (Crypto Spot & Perp), Yahoo Finance'), 'Removed internal third-party feed scraping references from banner');
    assert.ok(content.includes('Live Market Feed'), 'Uses clean institutional live feed badge');
    assert.ok(content.includes('trimDecimals(item.strike)'), 'Trims trailing decimals on option strike');
  });

  cleanup();
});
