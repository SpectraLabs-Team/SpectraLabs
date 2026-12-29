import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.resolve(root, rel), 'utf8');
}

describe('Risk & Stress Lab theme, contrast & header guards', () => {
  it('uses emerald brand theme with zero legacy gold accent/btn-primary classes', () => {
    for (const rel of ['components/studio/RiskLab.tsx', 'components/studio/StressPanel.tsx']) {
      const src = read(rel);
      assert.equal(src.includes('btn-primary'), false, `${rel} must not use btn-primary`);
      assert.equal(src.includes('text-accent'), false, `${rel} must not use text-accent`);
      assert.equal(src.includes('bg-accent'), false, `${rel} must not use bg-accent`);
      assert.equal(src.includes('Badge tone="accent"'), false, `${rel} must not use Badge tone="accent"`);
    }
  });

  it('prevents light-mode contrast regression on the histogram warning banner', () => {
    const src = read('components/studio/RiskLab.tsx');
    assert.equal(src.includes('text-amber-200/90'), false, 'RiskLab must not use unguarded text-amber-200/90');
    assert.ok(src.includes('Risk &amp; Stress Lab'), 'RiskLab must render header card title');
    assert.ok(src.includes('Monte Carlo &amp; EVT'), 'RiskLab must render emerald pill badge');
  });

  it('styles RangeSlider with emerald instead of legacy --accent variable', () => {
    const css = read('app/globals.css');
    const rangeStart = css.indexOf("input[type='range'].range");
    assert.ok(rangeStart >= 0, 'globals.css must define .range slider styles');
    const snippet = css.slice(rangeStart, rangeStart + 800);
    assert.ok(snippet.includes('#064e3b'), 'RangeSlider must use emerald-900 (#064e3b)');
    assert.equal(snippet.includes('rgb(var(--accent))'), false, 'RangeSlider must not use legacy --accent');
  });
});
