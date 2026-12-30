import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'components/studio/risk/CreditTearSheet.tsx'), 'utf8');

describe('Phase 5: Printable Committee Tear Sheet', () => {
  it('renders print trigger and hides controls when printing', () => {
    assert.ok(src.includes('window.print()'));
    assert.ok(src.includes('print:hidden'));
    assert.ok(src.includes('Print / Save PDF'));
  });

  it('uses solid white card styling and dark mode tokens', () => {
    assert.ok(src.includes('bg-white'));
    assert.ok(src.includes('dark:bg-zinc-900'));
    assert.ok(src.includes('bg-emerald-900'));
    assert.ok(src.includes('tabular-nums'));
  });

  it('displays KPI grid, active breach badges, and methodology note', () => {
    assert.ok(src.includes('Active Threshold Breaches'));
    assert.ok(src.includes('methodologyNote'));
    assert.ok(src.includes('Committee Tear Sheet'));
  });
});
