import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('StudioShell provides skip-to-main link targeting #studio-main', () => {
  const src = read('components/studio/StudioShell.tsx');
  assert.match(src, /href="#studio-main"/);
  assert.match(src, /id="studio-main"/);
});

test('Charts expose role="img", aria-label, and screen-reader summaries', () => {
  for (const file of [
    'components/studio/backtests/Charts.tsx',
    'components/studio/MarketChart.tsx',
  ]) {
    const src = read(file);
    assert.match(src, /role="img"/, `${file} missing role="img"`);
    assert.match(src, /aria-label=/, `${file} missing aria-label`);
    assert.match(src, /className="sr-only"/, `${file} missing sr-only text alternative`);
  }
  const trading = read('components/studio/TradingChart.tsx');
  assert.match(trading, /role="img"/);
  assert.match(trading, /aria-label=/);

  const hist = read('components/studio/LossHistogram.tsx');
  assert.match(hist, /tabIndex=\{0\}/);
  assert.match(hist, /onFocus=/);
});

test('Custom order/broker modals declare role="dialog" and aria-modal="true"', () => {
  for (const file of [
    'components/studio/PaperLab.tsx',
    'components/studio/IndianBrokerPanel.tsx',
  ]) {
    const src = read(file);
    assert.match(src, /role="dialog"/, `${file} missing role="dialog"`);
    assert.match(src, /aria-modal="true"/, `${file} missing aria-modal="true"`);
  }
});
