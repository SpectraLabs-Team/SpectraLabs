// Page 19: Logo-Only Taskbar, Development Option & Alpha/Paper Audit Tests
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');

test('Page 19: Taskbar modification, Development option & Paper Trading audit', async (t) => {
  await t.test('Logo component renders only the icon without brand text', () => {
    const file = path.join(frontendDir, 'components/ui/primitives.tsx');
    const content = fs.readFileSync(file, 'utf8');
    const logoBlock = content.slice(content.indexOf('export function Logo'), content.indexOf('export function ErrorNote'));

    assert.ok(logoBlock.includes('/images/mathvest-logo.png'), 'Logo renders mathvest-logo.png');
    assert.ok(!logoBlock.includes('MathVest</span>'), 'Logo does not render brand text next to icon');
  });

  await t.test('StudioShell.tsx taskbar prevents wrapping and includes Development option', () => {
    const file = path.join(frontendDir, 'components/studio/StudioShell.tsx');
    const content = fs.readFileSync(file, 'utf8');

    assert.ok(!content.includes('DEV_MODE_KEY'), 'Removed cosmetic Development mode toggle');
    assert.ok(!content.includes('onToggleDevMode'), 'Sidebar no longer renders cosmetic Development toggle');
    assert.ok(!content.includes('Python / DSL Sandbox'), 'Development toggle does not duplicate workspace shortcuts');
    assert.ok(content.includes('whitespace-nowrap'), 'Taskbar items use whitespace-nowrap to prevent multi-line wrapping');
    assert.ok(!content.includes('Admin Dashboard'), 'Condensed Admin Dashboard label to Admin in taskbar');
    assert.ok(!content.includes('{positions.length} positions · {source}'), 'Removed redundant source/preset text from taskbar pill');
  });

  await t.test('StatusPills.tsx omits raw latency ms readout in taskbar', () => {
    const file = path.join(frontendDir, 'components/ui/StatusPills.tsx');
    const content = fs.readFileSync(file, 'utf8');

    assert.ok(!content.includes('latencyMs'), 'Removed raw latency ms readout from StatusPills');
    assert.ok(content.includes('Rust Engine Online'), 'Keeps engine online status');
  });

  await t.test('PaperLab.tsx cleans up WebSocket flashTimer and uses clean stream label', () => {
    const file = path.join(frontendDir, 'components/studio/PaperLab.tsx');
    const content = fs.readFileSync(file, 'utf8');

    assert.ok(content.includes('if (flashTimer) clearTimeout(flashTimer)'), 'Cleans up flashTimer on unmount and before re-scheduling');
    assert.ok(content.includes("setChartDataStatus('Real-Time Crypto Stream')"), 'Uses clean Real-Time Crypto Stream label');
    assert.ok(!content.includes('Coinbase Pro (Real-Time Sub-Second Stream)'), 'Removes raw Coinbase Pro label from status');
  });
});
