import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('pennyStock helper defines US ($5), India (INR 50), and ADV (100k) thresholds', () => {
  const src = read('lib/pennyStock.ts');
  assert.match(src, /PENNY_STOCK_PRICE_USD = 5/);
  assert.match(src, /PENNY_STOCK_PRICE_INR = 50/);
  assert.match(src, /PENNY_STOCK_MIN_ADV = 100_000/);
  assert.match(src, /\.endsWith\('\.NS'\)/);
});

test('ScreenerLab and PaperLab wire penny-stock guardrails', () => {
  const screener = read('components/studio/ScreenerLab.tsx');
  assert.match(screener, /excludePennyStocks/);
  assert.match(screener, /Exclude penny stocks/);

  const paper = read('components/studio/PaperLab.tsx');
  assert.match(paper, /isPennyStock/);
  assert.match(paper, /Penny Stock Warning/);
});
