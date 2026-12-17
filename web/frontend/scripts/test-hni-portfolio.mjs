import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('HniPortfolioPanel is gated to institutional tier and embedded in PortfolioStudio', () => {
  const panel = read('components/studio/HniPortfolioPanel.tsx');
  assert.match(panel, /requiredTier="institutional"/);
  assert.match(panel, /computeHniFeeBreakdown/);
  assert.match(panel, /estimateIndianCapitalGainsTax/);
  assert.match(panel, /checkIpsMandateDrift/);

  const studio = read('components/studio/PortfolioStudio.tsx');
  assert.match(studio, /HniPortfolioPanel/);
});
