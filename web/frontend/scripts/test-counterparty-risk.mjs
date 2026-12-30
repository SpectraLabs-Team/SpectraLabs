import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

const routes = read('lib/server/engineRoutes.ts');
for (const route of [
  'api/v1/risk/counterparty/analyze',
  'api/v1/risk/counterparty/stress',
  'api/v1/risk/counterparty/sample',
  'api/v1/risk/counterparty/methodology',
]) {
  assert.ok(routes.includes(route), `Missing route in engineRoutes.ts: ${route}`);
}

const shell = read('components/studio/StudioShell.tsx');
const app = read('components/studio/StudioApp.tsx');
const persona = read('lib/workspacePersona.ts');
const shared = read('components/studio/risk/InstitutionalRiskShared.tsx');
assert.ok(shell.includes("'counterparty-risk'"), 'StudioShell missing counterparty-risk');
assert.ok(app.includes('<CounterpartyRiskLab'), 'StudioApp missing CounterpartyRiskLab');
assert.ok(persona.includes("'counterparty-risk'"), 'workspacePersona missing counterparty-risk');
assert.ok(shared.includes("'counterparty-risk'"), 'InstitutionalRiskShared missing counterparty-risk');

const lab =
  read('components/studio/CounterpartyRiskLab.tsx') +
  '\n' +
  read('components/studio/CounterpartyChartsSection.tsx') +
  '\n' +
  read('components/studio/CounterpartyExposureTable.tsx') +
  '\n' +
  read('components/studio/CounterpartyStressPanel.tsx');
for (const term of [
  'Net Replacement Cost (RC)',
  'Peak PFE',
  'Aggregate EPE',
  'Expected Negative Exposure',
  'Netting & CSA Collateral Benefit',
  'Counterparty HHI',
  'CCR Stress Testing',
  'Methodology & Assumptions',
]) {
  assert.ok(lab.includes(term), `CounterpartyRiskLab missing UI element: ${term}`);
}

assert.equal(lab.includes('bg-canvas'), false, 'CounterpartyRiskLab must not use legacy bg-canvas');
assert.equal(lab.includes('accent-sky'), false, 'CounterpartyRiskLab must not use off-brand accent-sky');
assert.equal(lab.includes('border-sky-500'), false, 'CounterpartyRiskLab must not use off-brand border-sky-500');
assert.equal(lab.includes('text-sky-'), false, 'Counterparty UI must not use off-brand text-sky-');
assert.equal(lab.includes('bg-sky-'), false, 'Counterparty UI must not use off-brand bg-sky-');
assert.equal(lab.includes('bg-white'), true, 'CounterpartyRiskLab must use solid bg-white cards');
assert.equal(lab.includes('dark:bg-zinc-900'), true, 'CounterpartyRiskLab must use dark:bg-zinc-900 surfaces');
assert.equal(lab.includes('rgba(255,255,255,0.06)'), false, 'Charts must not use invisible white gridlines');
assert.ok(lab.includes('role="tablist"'), 'Tab bar must define role="tablist"');
assert.ok(lab.includes('role="tab"'), 'Tab buttons must define role="tab"');
assert.ok(lab.includes('role="alert"'), 'Error banner must define role="alert"');
assert.ok(lab.includes('text-rose-700 dark:text-rose-200'), 'Error banner must have light-mode contrast');
assert.ok(lab.includes('Loading counterparty risk analysis'), 'Must include initial loading skeleton');
assert.ok(lab.includes('mpor_days: nextMpor'), 'mporDays selector must update trade collateral');
assert.ok(lab.includes('Executive Summary'), 'Executive View must render Executive Summary card');
assert.ok(lab.includes('onUpdateTrades'), 'Table mutations must update trades source of truth');
assert.ok(lab.includes("validateCreditCsv('counterparty'"), 'CSV import must validate via validateCreditCsv');

console.log('test-counterparty-risk: all assertions passed');
