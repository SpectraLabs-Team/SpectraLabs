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

describe('Notifications settings theme guards', () => {
  it('uses Studio canvas and emerald accents in notifications settings page', () => {
    const src = read('app/settings/notifications/page.tsx');
    assert.equal(src.includes('bg-canvas'), false, 'page.tsx must not use legacy bg-canvas');
    assert.equal(src.includes('text-[#00F2FE]'), false, 'page.tsx must not use neon cyan #00F2FE');
    assert.equal(src.includes('btn-primary'), false, 'page.tsx must not use legacy btn-primary');
    assert.ok(src.includes('text-emerald-900'), 'page.tsx must use emerald-900 accent');
  });
});
