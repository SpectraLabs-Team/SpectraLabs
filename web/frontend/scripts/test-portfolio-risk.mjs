// Portfolio Studio concentration diagnostics.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transpileForTest } from './transpile-for-test.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const studioDir = path.resolve(__dirname, '../components/studio');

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

describe('portfolio theme and encoding guards', () => {
  const files = [
    'PortfolioWorkspace.tsx',
    'PortfolioStudio.tsx',
    'PortfolioLab.tsx',
    'HniPortfolioPanel.tsx',
    'portfolio/CashFlowProjectionChart.tsx',
    'portfolio/DividendCalendarWidget.tsx',
  ];

  it('uses zero legacy gold accent/btn-primary classes', () => {
    for (const rel of files) {
      const src = fs.readFileSync(path.join(studioDir, rel), 'utf8');
      assert.equal(src.includes('btn-primary'), false, `${rel} must not use btn-primary`);
      assert.equal(src.includes('text-accent'), false, `${rel} must not use text-accent`);
      assert.equal(src.includes('bg-accent'), false, `${rel} must not use bg-accent`);
    }
  });

  it('contains zero UTF-8 mojibake sequences in PortfolioStudio.tsx', () => {
    const src = fs.readFileSync(path.join(studioDir, 'PortfolioStudio.tsx'), 'utf8');
    for (const bad of ['Î£', 'Ã—', 'â€“', 'Â·', 'Ïƒ', 'â€”', 'â€¦', 'â€™']) {
      assert.equal(src.includes(bad), false, `PortfolioStudio.tsx must not contain mojibake "${bad}"`);
    }
  });
});
