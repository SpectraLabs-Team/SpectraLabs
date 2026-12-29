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

const MARKET_DATA_FILES = [
  'components/studio/DataLab.tsx',
  'components/studio/data/DatasetList.tsx',
  'components/studio/data/DatasetDetail.tsx',
  'components/studio/data/IndianDataLakePanel.tsx',
  'components/studio/data/ProvidersManager.tsx',
  'components/studio/data/UploadWizard.tsx',
  'components/studio/data/QualityReport.tsx',
  'components/studio/LiveMarketRangePicker.tsx',
  'components/studio/MarketSettings.tsx',
  'components/studio/ApiTokens.tsx',
  'components/studio/BrokerKeys.tsx',
  'components/studio/WorkspaceMembers.tsx',
  'components/audit/AuditLog.tsx',
];

describe('Market Data theme & locale regression guards', () => {
  it('uses emerald & solid white theme with zero legacy accent/btn-primary/bg-panel/bg-canvas', () => {
    for (const rel of MARKET_DATA_FILES) {
      const src = read(rel);
      assert.equal(src.includes('btn-primary'), false, `${rel} must not use btn-primary`);
      assert.equal(src.includes('text-accent'), false, `${rel} must not use text-accent`);
      assert.equal(src.includes('bg-accent'), false, `${rel} must not use bg-accent`);
      assert.equal(src.includes('bg-panel'), false, `${rel} must not use legacy bg-panel`);
      assert.equal(src.includes('bg-canvas'), false, `${rel} must not use legacy bg-canvas`);
      assert.equal(src.includes('toLocaleString()'), false, `${rel} must pin toLocaleString('en-US')`);
    }
  });

  it('standardizes MarketIntelligence dark surfaces and pins en-US locale', () => {
    const src = read('components/studio/MarketIntelligence.tsx');
    assert.equal(src.includes('bg-canvas'), false, 'MarketIntelligence must not use bg-canvas');
    assert.equal(src.includes('toLocaleString()'), false, 'MarketIntelligence must pin toLocaleString(\'en-US\')');
    assert.equal(src.includes('dark:bg-zinc-900'), true, 'MarketIntelligence must use dark:bg-zinc-900');
  });

  it('keeps WorkspaceActivity owner-only', () => {
    const src = read('components/audit/WorkspaceActivity.tsx');
    assert.ok(src.includes("ws.role !== 'owner'"), 'WorkspaceActivity must restrict audit log to owners');
  });
});
