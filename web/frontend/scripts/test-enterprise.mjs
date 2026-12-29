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
assert.ok(suite.includes('FIX Protocol Version'), 'EnterpriseSuite missing FIX staging');
assert.ok(suite.includes('Regulatory Reporting (Basel)'), 'EnterpriseSuite missing Basel Pack');

// 4. Emerald brand theme, white-card surface & light-mode contrast regression guards
assert.equal(suite.includes('btn-primary'), false, 'EnterpriseSuite must not use legacy btn-primary');
assert.equal(suite.includes('text-accent'), false, 'EnterpriseSuite must not use legacy text-accent');
assert.equal(suite.includes('bg-accent'), false, 'EnterpriseSuite must not use legacy bg-accent');
assert.equal(suite.includes('border-accent'), false, 'EnterpriseSuite must not use legacy border-accent');
assert.ok(
  suite.includes('bg-white') && suite.includes('dark:bg-panel'),
  'EnterpriseSuite must use standard white/dark-panel card surfaces',
);

console.log('test-enterprise: all assertions passed');
