// Page 28: CUDA Paid Tier, Market Data Guidance, Team Workspace Details & Section Guides
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');

test('Page 28: CUDA Paid Tier, Market Data Guidance, Team Workspace & Section Guides', async (t) => {
  await t.test('BenchmarkLab.tsx marks CUDA as Paid / Institutional Tier with upgrade link', () => {
    const file = path.join(frontendDir, 'components/studio/BenchmarkLab.tsx');
    const content = fs.readFileSync(file, 'utf8');

    assert.ok(content.includes('Paid Tier'), 'Displays Paid Tier badge for CUDA');
    assert.ok(content.includes('Upgrade for CUDA GPU'), 'Provides upgrade link for CUDA GPU');
    assert.ok(content.includes('/settings/billing'), 'Links CUDA upgrade to /settings/billing');
    assert.ok(!content.includes('CUDA is not part of this build'), 'Removes uninformative not part of this build message');
  });

  await t.test('MarketSettings.tsx explains why market data is disconnected and displays team workspace permissions', () => {
    const file = path.join(frontendDir, 'components/studio/MarketSettings.tsx');
    const content = fs.readFileSync(file, 'utf8');

    assert.ok(content.includes('Market Data Disconnected'), 'Shows clear Market Data Disconnected status');
    assert.ok(content.includes('Live Provider Connected'), 'Shows Live Provider Connected when active');
    assert.ok(content.includes('Why disconnected:'), 'Explains why market data is not connected');
    assert.ok(content.includes('Configure Providers'), 'Links to Data Lab Providers configuration');
    assert.ok(content.includes('Team Workspace &amp; Permissions'), 'Displays Team Workspace & Permissions heading');
    assert.ok(content.includes('Read-only access to dashboards, charts, and reports.'), 'Explains Viewer role');
    assert.ok(content.includes('Manage team members, broker keys, API tokens'), 'Explains Owner role');
  });

  await t.test('WorkspaceGuide.tsx and registry.ts provide clear section guides for all workspaces', () => {
    const guideFile = path.join(frontendDir, 'components/studio/WorkspaceGuide.tsx');
    const guideContent = fs.readFileSync(guideFile, 'utf8');
    assert.ok(guideContent.includes('Section Guide'), 'WorkspaceGuide shows Section Guide pill');

    const regFile = path.join(frontendDir, 'lib/workspaces/registry.ts');
    const regContent = fs.readFileSync(regFile, 'utf8');
    assert.ok(regContent.includes('Holdout Vault'), 'Optimization guide documents Holdout Vault');
    assert.ok(regContent.includes('Walk-Forward'), 'Optimization guide documents Walk-Forward');
    assert.ok(regContent.includes('CUDA GPU (Paid / Institutional Tier)'), 'Benchmark guide documents CUDA Paid Tier');
  });
});
