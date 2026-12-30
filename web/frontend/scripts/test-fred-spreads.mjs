import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const route = fs.readFileSync(path.join(root, 'app/api/macro/credit-spreads/route.ts'), 'utf8');
const strip = fs.readFileSync(path.join(root, 'components/studio/risk/LiveFredSpreadsStrip.tsx'), 'utf8');

describe('Phase 1: Live FRED macro credit spreads', () => {
  it('fetches official FRED OAS and Treasury series IDs', () => {
    for (const id of ['BAMLC0A0CM', 'BAMLH0A0HYM2', 'DGS2', 'DGS10']) {
      assert.ok(route.includes(id), `Missing FRED series ID: ${id}`);
    }
    assert.ok(route.includes('api.stlouisfed.org/fred/series/observations'));
  });

  it('returns honest unconfigured status when FRED_API_KEY is unset', () => {
    assert.ok(route.includes("status: 'unconfigured'"));
    assert.ok(route.includes('FRED_API_KEY'));
  });

  it('uses solid white card styling and dark mode in LiveFredSpreadsStrip', () => {
    assert.ok(strip.includes('bg-white'));
    assert.ok(strip.includes('dark:bg-zinc-900'));
    assert.ok(strip.includes('2s10s'));
  });

  it('is mounted inside CreditSpreadRiskLab', () => {
    const lab = fs.readFileSync(path.join(root, 'components/studio/CreditSpreadRiskLab.tsx'), 'utf8');
    assert.ok(lab.includes('<LiveFredSpreadsStrip />'), 'CreditSpreadRiskLab must render LiveFredSpreadsStrip');
  });

  it('provides an allowlisted ALFRED-capable history endpoint with license gating', () => {
    const hist = fs.readFileSync(path.join(root, 'app/api/macro/history/[seriesId]/route.ts'), 'utf8');
    assert.ok(hist.includes('SERIES_REGISTRY'), 'must enforce strict series allowlist against SSRF');
    assert.ok(hist.includes('realtime_start') && hist.includes('realtime_end'), 'must support ALFRED as_of vintages');
    assert.ok(hist.includes('FRED_ALLOW_THIRD_PARTY_REDISTRIBUTION'), 'must gate third-party series');
    assert.ok(hist.includes('not endorsed or certified by the Federal Reserve Bank of St. Louis'), 'must include FRED attribution');
    assert.ok(hist.includes('Math.round(raw * 100)'), 'must convert percentage-point spreads to bps');
  });
});
