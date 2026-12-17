import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');

test('Learning Center Interactive widgets include live accessible SVG charts', () => {
  const src = fs.readFileSync(path.join(root, 'components/learn/Interactive.tsx'), 'utf8');
  assert.match(src, /function EquityCurveChart/);
  assert.match(src, /Cost split: slippage/);
  assert.match(src, /Position size hyperbola/);
  assert.match(src, /role="img"/);
  assert.match(src, /className="sr-only"/);
});
