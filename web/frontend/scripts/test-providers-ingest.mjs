// Page 23: Ingest Market Data Chart & Storage Location Tests
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');

test('Page 23: 1-Click Ingest Real Market Dataset - Display chart and storage location', async (t) => {
  const providersManagerFile = path.join(frontendDir, 'components/studio/data/ProvidersManager.tsx');
  const previewCardFile = path.join(frontendDir, 'components/studio/data/IngestedPreviewCard.tsx');
  const dataLabFile = path.join(frontendDir, 'components/studio/DataLab.tsx');

  const content = fs.readFileSync(providersManagerFile, 'utf8');
  const previewContent = fs.existsSync(previewCardFile) ? fs.readFileSync(previewCardFile, 'utf8') : '';
  const uiContent = `${content}\n${previewContent}`;
  const dataLabContent = fs.readFileSync(dataLabFile, 'utf8');

  await t.test('ProvidersManager defines IngestedDatasetPreview data model', () => {
    assert.ok(content.includes('export interface IngestedDatasetPreview'), 'Defines IngestedDatasetPreview interface');
    assert.ok(content.includes('storagePath: string'), 'Captures storagePath in preview');
    assert.ok(content.includes('casPath: string'), 'Captures content-addressed CAS path');
    assert.ok(content.includes('datasetVersionId: string'), 'Captures datasetVersionId');
    assert.ok(content.includes('checksum: string'), 'Captures SHA-256 checksum');
    assert.ok(content.includes('bars:'), 'Stores historical bars for chart rendering');
  });

  await t.test('handleIngestDataset parses bars and sets storage location metadata', () => {
    assert.ok(content.includes('data/datasets/versions/${datasetVersionId}/bars.parquet'), 'Constructs canonical Parquet storage path');
    assert.ok(content.includes('var/data/cas/${checksum'), 'Constructs content-addressed CAS path');
    assert.ok(content.includes('setIngestedPreview(preview)'), 'Updates preview state upon successful ingestion');
    assert.ok(content.includes('sessionStorage.setItem(\'spectralabs_last_ingested_preview\''), 'Persists preview across tab reloads');
  });

  await t.test('UI displays WHERE IT IS SAVED with institutional storage card', () => {
    assert.ok(uiContent.includes('data-testid="storage-location-card"'), 'Renders storage location card');
    assert.ok(uiContent.includes('Where It Is Saved (Content-Addressed Storage)'), 'Clear header stating where data is saved');
    assert.ok(uiContent.includes('Primary Parquet Storage Location'), 'Displays primary Parquet location');
    assert.ok(uiContent.includes('CAS Object Reference (Content Hash)'), 'Displays CAS hash reference');
    assert.ok(uiContent.includes('Registered Dataset Version ID'), 'Displays version UUID');
    assert.ok(uiContent.includes('SHA-256 Content Integrity Checksum'), 'Displays SHA-256 integrity checksum');
    assert.ok(uiContent.includes('Copy Storage Path'), 'Provides 1-click storage path copy button');
    assert.ok(uiContent.includes('Storage Engine:'), 'Explains Parquet columnar engine');
  });

  await t.test('UI displays THE CHART OF THE DATA INGESTED', () => {
    assert.ok(uiContent.includes('data-testid="ingested-data-chart"'), 'Renders chart container for ingested data');
    assert.ok(uiContent.includes('Displaying chart of'), 'Shows bars count in chart header');
    assert.ok(uiContent.includes('ComposedChart'), 'Uses Recharts ComposedChart');
    assert.ok(uiContent.includes('ResponsiveContainer'), 'Wraps chart in ResponsiveContainer');
    assert.ok(uiContent.includes('Last Close'), 'Shows last close price metric');
    assert.ok(uiContent.includes('Period Return'), 'Shows period return ($ and %)');
    assert.ok(uiContent.includes('First Bar Open'), 'Shows first bar open price');
    assert.ok(uiContent.includes('Period High'), 'Shows period high price');
    assert.ok(uiContent.includes('Period Low'), 'Shows period low price');
    assert.ok(uiContent.includes('Total Volume'), 'Shows total volume');
  });

  await t.test('DataLab passes onViewDatasets to switch to datasets tab upon request', () => {
    assert.ok(content.includes('onViewDatasets?: () => void'), 'ProvidersManager accepts onViewDatasets prop');
    assert.ok(dataLabContent.includes('onViewDatasets={() => setSubTab(\'datasets\')}'), 'DataLab wires tab switcher');
  });
});
