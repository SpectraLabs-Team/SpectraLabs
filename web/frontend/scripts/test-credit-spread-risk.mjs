import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

const routes = read('lib/server/engineRoutes.ts');
for (const route of [
  'api/v1/risk/spread/analyze',
  'api/v1/risk/spread/stress',
  'api/v1/risk/spread/sample',
  'api/v1/risk/spread/methodology',
  'api/v1/risk/unified-overview',
]) {
  assert.ok(routes.includes(route), `Missing route in engineRoutes.ts: ${route}`);
}

const shell = read('components/studio/StudioShell.tsx');
const app = read('components/studio/StudioApp.tsx');
const persona = read('lib/workspacePersona.ts');
const shared = read('components/studio/risk/InstitutionalRiskShared.tsx');
assert.ok(shell.includes("'credit-spread-risk'"), 'StudioShell missing credit-spread-risk');
assert.ok(app.includes('<CreditSpreadRiskLab'), 'StudioApp missing CreditSpreadRiskLab');
assert.ok(persona.includes("'credit-spread-risk'"), 'workspacePersona missing credit-spread-risk');
assert.ok(shared.includes("'credit-spread-risk'"), 'InstitutionalRiskShared missing credit-spread-risk');

const lab = read('components/studio/CreditSpreadRiskLab.tsx');
for (const term of [
  'Aggregate CS01 ($/bp)',
  'Weighted Avg OAS',
  'Spread VaR',
  'Unified Portfolio Risk Overview',
  'Methodology & Assumptions',
  'Non-Double-Counting Institutional Risk Architecture',
]) {
  assert.ok(lab.includes(term), `CreditSpreadRiskLab missing UI element: ${term}`);
}

console.log('test-credit-spread-risk: all assertions passed');
