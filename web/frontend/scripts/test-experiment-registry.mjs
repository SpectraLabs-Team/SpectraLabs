import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.resolve(root, rel), 'utf8');
}

describe('Experiment Registry contract & smoke checks', () => {
  it('clears stale runs when a fresh /me/runs fetch fails', () => {
    const src = read('components/studio/ExperimentRegistry.tsx');
    assert.ok(src.includes('if (!cursor)'), 'loadRuns must guard stale clear on !cursor');
    assert.ok(src.includes('setRuns([]);'), 'loadRuns must clear stale runs on failure');
    assert.ok(src.includes('setNextCursor(null);'), 'loadRuns must clear stale cursor on failure');
  });

  it('uses emerald brand theme with zero legacy gold accent/btn-primary classes', () => {
    const src = read('components/studio/ExperimentRegistry.tsx');
    assert.equal(src.includes('btn-primary'), false, 'Must not use legacy btn-primary');
    assert.equal(src.includes('text-accent'), false, 'Must not use legacy text-accent');
    assert.equal(src.includes('bg-accent'), false, 'Must not use legacy bg-accent');
  });

  it('renders Alpha Workbench-style header card, Lineage Tree, and status pill badges', () => {
    const src = read('components/studio/ExperimentRegistry.tsx');
    const lineageSrc = read('components/studio/registry/LineageTreeCard.tsx');
    const formSrc = read('components/studio/registry/RunBacktestForm.tsx');
    const tableSrc = read('components/studio/registry/RunsTable.tsx');
    assert.ok(src.includes('Audit Log'), 'Header must include Audit Log pill');
    assert.ok(lineageSrc.includes('Lineage Tree'), 'Must render Lineage Tree card');
    assert.ok(tableSrc.includes("run.status === 'succeeded'"), 'Must style succeeded status pill');
    assert.ok(formSrc.includes('whitespace-pre overflow-x-auto'), 'CSV textarea must scroll horizontally');
  });

  it('prevents malformed run metrics JSON from crashing /api/v1/me/runs in pg.rs', () => {
    const pg = fs.readFileSync(path.resolve(root, '../../crates/spectra-registry/src/pg.rs'), 'utf8');
    assert.ok(
      pg.includes('metrics_from_json(&j)') && pg.includes('.unwrap_or_default()'),
      'row_to_run must fall back to Metrics::default() on malformed metrics JSON',
    );
  });
});
