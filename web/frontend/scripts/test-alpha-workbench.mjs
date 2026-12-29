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

describe('Alpha Workbench theme & locale guards', () => {
  it('uses solid white/zinc-900 cards and pins en-US locale', () => {
    const src = read('components/studio/AlphaWorkbench.tsx');
    assert.equal(src.includes('dark:bg-canvas'), false, 'AlphaWorkbench must use dark:bg-zinc-900 instead of dark:bg-canvas');
    assert.equal(src.includes('btn-primary'), false, 'AlphaWorkbench must not use legacy btn-primary');
    assert.equal(src.includes('text-accent'), false, 'AlphaWorkbench must not use legacy text-accent');
    assert.equal(src.includes('bg-accent'), false, 'AlphaWorkbench must not use legacy bg-accent');
    assert.equal(src.includes('toLocaleString()'), false, 'AlphaWorkbench must pin toLocaleString(\'en-US\')');
    assert.ok(src.includes('Signal Lab'), 'AlphaWorkbench must render Signal Lab badge');
  });
});
