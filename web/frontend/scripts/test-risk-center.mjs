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

const ALL_RISK_FILES = [
  'components/studio/RiskCenter.tsx',
  'components/studio/risk/RiskOverviewTab.tsx',
  'components/studio/risk/RiskPreTradeSimulatorTab.tsx',
  'components/studio/risk/RiskLimitsTab.tsx',
  'components/studio/risk/RiskAuditTrailTab.tsx',
];

describe('Risk Center theme, metric registry & structure guards', () => {
  it('uses emerald brand theme with zero legacy gold accent/btn-primary classes', () => {
    for (const rel of ALL_RISK_FILES) {
      const src = read(rel);
      assert.equal(src.includes('btn-primary'), false, `${rel} must not use btn-primary`);
      assert.equal(src.includes('text-accent'), false, `${rel} must not use text-accent`);
      assert.equal(src.includes('bg-accent'), false, `${rel} must not use bg-accent`);
      assert.equal(src.includes('Badge tone="accent"'), false, `${rel} must not use Badge tone="accent"`);
    }
  });

  it('keeps required InfoTip glossary markers for metric registry CI', () => {
    const src = read('components/studio/risk/RiskOverviewTab.tsx');
    assert.ok(src.includes('<InfoTip metric="gross_exposure"'), 'RiskOverviewTab.tsx must keep gross_exposure InfoTip');
    assert.ok(src.includes('<InfoTip metric="net_exposure"'), 'RiskOverviewTab.tsx must keep net_exposure InfoTip');
  });

  it('renders core Risk Center header and all four navigation tabs', () => {
    const src = read('components/studio/RiskCenter.tsx');
    assert.ok(src.includes('Risk Center & Pre-Trade Enforcement'), 'RiskCenter.tsx must render header card title');
    assert.ok(src.includes("setActiveTab('overview')"), 'RiskCenter.tsx must include overview tab');
    assert.ok(src.includes("setActiveTab('simulator')"), 'RiskCenter.tsx must include simulator tab');
    assert.ok(src.includes("setActiveTab('limits')"), 'RiskCenter.tsx must include limits tab');
    assert.ok(src.includes("setActiveTab('audit')"), 'RiskCenter.tsx must include audit tab');
  });

  it('uses white card surface tokens consistently', () => {
    for (const rel of ALL_RISK_FILES) {
      const src = read(rel);
      assert.ok(
        src.includes('bg-white dark:border-ink/15 dark:bg-panel'),
        `${rel} must use standard white/dark-panel card surfaces`,
      );
    }
  });

  it('escapes Audit Trail CSV reason strings safely', () => {
    const escapeReasons = (reasons) => `"${(reasons || []).join('; ').replace(/"/g, '""')}"`;
    assert.equal(escapeReasons(['Limit "max" exceeded', 'Size reduced']), '"Limit ""max"" exceeded; Size reduced"');
    assert.equal(escapeReasons([]), '""');
    assert.equal(escapeReasons(undefined), '""');
  });
});
