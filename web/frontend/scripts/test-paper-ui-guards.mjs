import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const paper = read('components/studio/PaperLab.tsx');
const tabBar = read('components/studio/paper/PaperBottomTabBar.tsx');
const compare = read('components/studio/charts/ComparisonModal.tsx');
const alpaca = read('lib/alpaca.ts');

// Color & brand consistency guards
assert.ok(!paper.includes('from-cyan-500'), 'PaperLab must not use neon from-cyan-500 gradient');
assert.ok(!paper.includes('via-sky-500'), 'PaperLab must not use neon via-sky-500 gradient');
assert.ok(!paper.includes('to-blue-600'), 'PaperLab must not use neon to-blue-600 gradient');
assert.ok(!paper.includes('bg-cyan-500/20'), 'PaperLab must not use off-brand bg-cyan-500/20 active pills');

// A11y tablist & keyboard navigation guards
assert.ok(paper.includes('<PaperBottomTabBar'), 'PaperLab must render PaperBottomTabBar');
assert.ok(tabBar.includes('role="tablist"'), 'PaperBottomTabBar must define role="tablist"');
assert.ok(tabBar.includes('role="tab"'), 'PaperBottomTabBar must define role="tab"');
assert.ok(tabBar.includes('aria-selected='), 'PaperBottomTabBar must define aria-selected');
assert.ok(tabBar.includes("e.key === 'ArrowRight'"), 'PaperBottomTabBar must handle ArrowRight tab nav');

// Bug & UX regression guards
assert.ok(
  paper.includes("effectivePositions.length === 1 ? 'position' : 'positions'"),
  'PaperLab must pluralize active position(s)',
);
assert.ok(paper.includes("tradingMode === 'india_fo'"), 'PaperLab header must handle india_fo mode explicitly');
assert.ok(paper.includes('min-w-0 flex-1'), 'PaperLab Order Ticket Limit input must use min-w-0 flex-1');
assert.ok(compare.includes("e.key === 'Escape'"), 'ComparisonModal must close on Escape');
assert.ok(alpaca.includes('alpacaDataUnavailableUntil'), 'lib/alpaca.ts must circuit-break 404 data polling');

console.log('test-paper-ui-guards: all assertions passed');
