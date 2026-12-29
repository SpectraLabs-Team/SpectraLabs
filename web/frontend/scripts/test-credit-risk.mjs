import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

// 1. Engine routes allowlist includes all Credit Risk endpoints
const routes = read('lib/server/engineRoutes.ts');
for (const route of [
  'api/v1/risk/credit/analyze',
  'api/v1/risk/credit/stress',
  'api/v1/risk/credit/sample',
  'api/v1/risk/credit/methodology',
]) {
  assert.ok(routes.includes(route), `Missing route in engineRoutes.ts: ${route}`);
}

// 2. StudioShell & StudioApp & workspacePersona wire credit-risk tab
const shell = read('components/studio/StudioShell.tsx');
const app = read('components/studio/StudioApp.tsx');
const persona = read('lib/workspacePersona.ts');
assert.ok(shell.includes("'credit-risk'"), 'StudioShell missing credit-risk tab');
assert.ok(app.includes('<CreditRiskLab'), 'StudioApp missing CreditRiskLab');
assert.ok(persona.includes("'credit-risk'"), 'workspacePersona missing credit-risk');

// 3. CreditRiskLab includes required institutional workflows and data provenance
const lab = read('components/studio/CreditRiskLab.tsx');
for (const term of [
  '12-Month ECL',
  'Lifetime ECL',
  'Unexpected Loss',
  'Borrower HHI',
  'Rating Migration & Transition Matrix',
  'Stress Testing',
  'Methodology & Assumptions',
  'DataOriginBanner',
  'EmptyUnavailableState',
]) {
  assert.ok(lab.includes(term), `CreditRiskLab missing required UI element: ${term}`);
}

// 4. Emerald brand theme & white-card surface regression guards
for (const rel of [
  'components/studio/CreditRiskLab.tsx',
  'components/studio/risk/CreditOverviewSection.tsx',
  'components/studio/risk/CreditMigrationSection.tsx',
  'components/studio/risk/CreditStressSection.tsx',
  'components/studio/risk/CreditFacilitiesSection.tsx',
  'components/studio/risk/InstitutionalRiskShared.tsx',
]) {
  const src = read(rel);
  assert.equal(src.includes('bg-accent'), false, `${rel} must not use legacy bg-accent`);
  assert.equal(src.includes('text-accent'), false, `${rel} must not use legacy text-accent`);
  assert.equal(src.includes('border-accent'), false, `${rel} must not use legacy border-accent`);
  assert.equal(src.includes('shadow-glow'), false, `${rel} must not use legacy shadow-glow`);
  assert.equal(src.includes('text-onaccent'), false, `${rel} must not use legacy text-onaccent`);
}
for (const rel of [
  'components/studio/risk/CreditOverviewSection.tsx',
  'components/studio/risk/CreditMigrationSection.tsx',
  'components/studio/risk/CreditStressSection.tsx',
  'components/studio/risk/CreditFacilitiesSection.tsx',
]) {
  const src = read(rel);
  assert.ok(
    src.includes('bg-white') && src.includes('dark:bg-panel'),
    `${rel} must use standard white/dark-panel card surfaces`,
  );
}

console.log('test-credit-risk: all assertions passed');
