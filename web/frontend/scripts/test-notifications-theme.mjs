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

const ALERT_COMPONENTS = [
  'components/alerts/NotificationBell.tsx',
  'components/alerts/NotificationDrawer.tsx',
  'components/alerts/NotificationToastsContainer.tsx',
  'components/alerts/StockNotificationPanel.tsx',
  'components/alerts/AlertHistory.tsx',
];

describe('Notifications settings & alert components theme guards', () => {
  it('uses Studio canvas and emerald accents in notifications settings page', () => {
    const src = read('app/settings/notifications/page.tsx');
    assert.equal(src.includes('bg-canvas'), false, 'page.tsx must not use legacy bg-canvas');
    assert.equal(src.includes('text-[#00F2FE]'), false, 'page.tsx must not use neon cyan #00F2FE');
    assert.equal(src.includes('btn-primary'), false, 'page.tsx must not use legacy btn-primary');
    assert.ok(src.includes('text-emerald-900'), 'page.tsx must use emerald-900 accent');
  });

  it('uses emerald & solid white theme with zero legacy accent/bg-panel/bg-canvas in alert components', () => {
    for (const rel of ALERT_COMPONENTS) {
      const src = read(rel);
      assert.equal(src.includes('btn-primary'), false, `${rel} must not use btn-primary`);
      assert.equal(src.includes('text-accent'), false, `${rel} must not use text-accent`);
      assert.equal(src.includes('bg-accent'), false, `${rel} must not use bg-accent`);
      assert.equal(src.includes('border-accent'), false, `${rel} must not use border-accent`);
      assert.equal(src.includes('bg-panel'), false, `${rel} must not use legacy bg-panel`);
      assert.equal(src.includes('bg-canvas'), false, `${rel} must not use legacy bg-canvas`);
      assert.equal(src.includes('text-onaccent'), false, `${rel} must not use legacy text-onaccent`);
    }
  });

  it('guards light-mode amber contrast and pins en-US locale in AlertHistory', () => {
    const history = read('components/alerts/AlertHistory.tsx');
    assert.ok(history.includes("toLocaleString('en-US')"), 'AlertHistory must pin en-US locale');
    assert.ok(history.includes('dark:text-amber-200'), 'AlertHistory must guard text-amber-200 with dark:');
    const stock = read('components/alerts/StockNotificationPanel.tsx');
    assert.ok(stock.includes('dark:text-amber-200'), 'StockNotificationPanel must guard text-amber-200 with dark:');
  });
});
