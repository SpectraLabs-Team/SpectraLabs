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
const charts = read('components/studio/CreditSpreadChartsSection.tsx');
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

// Regression guards for PRs 1-4 (theme, a11y, CSV backend validation, loading skeleton, split component)
assert.ok(!lab.includes('#0b0f19'), 'CreditSpreadRiskLab must not contain hardcoded #0b0f19 tooltip');
assert.ok(!charts.includes('#0b0f19'), 'CreditSpreadChartsSection must not contain hardcoded #0b0f19 tooltip');
assert.ok(!lab.includes('rgba(255,255,255,0.06)'), 'CreditSpreadRiskLab must not contain invisible white/0.06 gridlines');
assert.ok(!charts.includes('rgba(255,255,255,0.06)'), 'CreditSpreadChartsSection must not contain invisible white/0.06 gridlines');
assert.ok(charts.includes('export function SpreadChartTooltip'), 'CreditSpreadChartsSection must export SpreadChartTooltip');
assert.ok(charts.includes('rgba(148,163,184,0.28)'), 'CreditSpreadChartsSection must use visible gridline stroke');
assert.ok(lab.includes('<CreditSpreadChartsSection'), 'CreditSpreadRiskLab must render CreditSpreadChartsSection');
assert.ok(lab.includes('role="tablist"'), 'CreditSpreadRiskLab must define role="tablist"');
assert.ok(lab.includes('role="tab"'), 'CreditSpreadRiskLab must define role="tab"');
assert.ok(lab.includes('aria-selected='), 'CreditSpreadRiskLab must define aria-selected');
assert.ok(lab.includes("e.key === 'ArrowRight'"), 'CreditSpreadRiskLab must handle ArrowRight tab nav');
assert.ok(lab.includes('role="alert"'), 'CreditSpreadRiskLab error banner must use role="alert"');
assert.ok(lab.includes('Retry'), 'CreditSpreadRiskLab error banner must include inline Retry button');
assert.ok(lab.includes('animate-pulse'), 'CreditSpreadRiskLab must render animate-pulse loading skeleton');
assert.ok(lab.includes("validateCreditCsv('spread'"), 'CreditSpreadRiskLab must validate CSV via validateCreditCsv');
assert.ok(lab.includes('requestIdRef'), 'CreditSpreadRiskLab must guard runAnalysis with requestIdRef');
assert.ok(!lab.includes('function MetricTooltip'), 'CreditSpreadRiskLab must use InfoTip directly without MetricTooltip wrapper');
assert.ok(!lab.includes('border-l-sky-500'), 'CreditSpreadRiskLab must use emerald suite accent, not border-l-sky-500');
assert.ok(!lab.includes('bg-sky-500/'), 'CreditSpreadRiskLab must not use legacy bg-sky-500/ Bottom Line tint');

console.log('test-credit-spread-risk: all assertions passed');
