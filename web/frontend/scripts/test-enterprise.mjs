import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(root, '../..');

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

// 1. Helm chart exists for private VPC deployment
for (const helmFile of [
  'deploy/helm/spectra-enterprise/Chart.yaml',
  'deploy/helm/spectra-enterprise/values.yaml',
  'deploy/helm/spectra-enterprise/templates/deployment-api.yaml',
  'deploy/helm/spectra-enterprise/templates/deployment-worker.yaml',
  'deploy/helm/spectra-enterprise/templates/deployment-web.yaml',
]) {
  assert.ok(fs.existsSync(path.join(repoRoot, helmFile)), `Missing Helm file: ${helmFile}`);
}

// 2. Engine routes allowlist includes all Enterprise endpoints
const routes = read('lib/server/engineRoutes.ts');
for (const route of [
  'api/v1/enterprise/rbac/roles',
  'api/v1/enterprise/approvals/check',
  'api/v1/enterprise/audit/siem',
  'api/v1/enterprise/model-cards/validate',
  'api/v1/enterprise/eod-batch/run',
  'api/v1/enterprise/fix/stage',
  'api/v1/enterprise/compliance/check',
  'api/v1/enterprise/allocations/split',
  'api/v1/enterprise/reconcile/custody',
  'api/v1/enterprise/regulatory/basel-pack',
]) {
  assert.ok(routes.includes(route), `Missing route in engineRoutes.ts: ${route}`);
}

// 3. StudioShell, StudioApp, and EnterpriseSuite are wired
const shell = read('components/studio/StudioShell.tsx');
const app = read('components/studio/StudioApp.tsx');
const suite = read('components/studio/EnterpriseSuite.tsx');
assert.ok(shell.includes("'enterprise'"), 'StudioShell missing enterprise tab');
assert.ok(app.includes('<EnterpriseSuite'), 'StudioApp missing EnterpriseSuite');
assert.ok(suite.includes('Maker-Checker'), 'EnterpriseSuite missing Maker-Checker');
const execPanel = read('components/studio/enterprise/EnterpriseExecutionPanel.tsx');
assert.ok(execPanel.includes('FIX Protocol Version'), 'EnterpriseExecutionPanel missing FIX staging');
assert.ok(suite.includes('Regulatory Reporting (Basel)'), 'EnterpriseSuite missing Basel Pack');

// 4. Emerald brand theme, white-card surface & light-mode contrast regression guards
for (const rel of [
  'components/studio/EnterpriseSuite.tsx',
  'components/studio/enterprise/EnterpriseExecutionPanel.tsx',
  'components/studio/enterprise/EnterpriseGovernancePanels.tsx',
  'components/studio/enterprise/EnterpriseTreasuryPanel.tsx',
  'components/studio/enterprise/EnterpriseRegulatoryPanel.tsx',
]) {
  const src = read(rel);
  assert.equal(src.includes('btn-primary'), false, `${rel} must not use legacy btn-primary`);
  assert.equal(src.includes('text-accent'), false, `${rel} must not use legacy text-accent`);
  assert.equal(src.includes('bg-accent'), false, `${rel} must not use legacy bg-accent`);
  assert.equal(src.includes('border-accent'), false, `${rel} must not use legacy border-accent`);
  assert.ok(
    src.includes('bg-white') && src.includes('dark:bg-panel'),
    `${rel} must use standard white/dark-panel card surfaces`,
  );
  assert.ok(
    src.includes('dark:bg-canvas'),
    `${rel} must use dark:bg-canvas for inputs/sub-panels`,
  );
}

// 5. Closeout UX & parity guards (PR 1-4)
assert.ok(routes.includes('api/v1/enterprise/approvals/{id}/submit'), 'engineRoutes.ts missing approval submit route');
const govPanel = read('components/studio/enterprise/EnterpriseGovernancePanels.tsx');
assert.ok(govPanel.includes('h-9 w-full rounded-lg'), 'EnterpriseGovernancePanels Methodology select must use h-9');
assert.ok(govPanel.includes('/api/paper/market/search'), 'EnterpriseGovernancePanels missing live ticker search');
assert.ok(govPanel.includes('No matching tickers found'), 'EnterpriseGovernancePanels missing search empty state');
assert.ok(govPanel.includes('ArrowDown'), 'EnterpriseGovernancePanels missing search keyboard nav');
const treasuryPanel = read('components/studio/enterprise/EnterpriseTreasuryPanel.tsx');
assert.ok(treasuryPanel.includes('Manual CSV Statement Upload'), 'EnterpriseTreasuryPanel missing CSV upload');
assert.ok(shell.includes('hidden sm:inline-flex'), 'StudioShell missing responsive HelpMenu wrapper for 390px');
assert.ok(suite.includes('items-start'), 'EnterpriseSuite missing items-start on card grids');
assert.ok(execPanel.includes('items-start'), 'EnterpriseExecutionPanel missing items-start on 3-col grid');
assert.ok(
  suite.includes("useState('Historical Simulation (99% 1D)')"),
  'EnterpriseSuite default eodMethodology must match <option> value',
);
assert.equal(suite.includes('formatCurrency'), false, 'EnterpriseSuite should not import unused formatCurrency');
assert.equal(suite.includes('useRef'), false, 'EnterpriseSuite should not import unused useRef');
assert.ok(suite.includes('inline-flex h-8 shrink-0 whitespace-nowrap items-center rounded-lg border'), 'Save Draft must use h-8');
assert.ok(suite.includes('inline-flex h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg bg-emerald-900'), 'Submit for Approval must use h-8');
assert.ok(suite.includes('submittingApproval'), 'EnterpriseSuite should guard against double-submit');
assert.ok(suite.includes('data-tour="enterprise-tabs"'), 'EnterpriseSuite missing tour anchor');

console.log('test-enterprise: all assertions passed');
