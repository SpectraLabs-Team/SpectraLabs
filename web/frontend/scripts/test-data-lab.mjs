import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const detailSrc = fs.readFileSync(path.join(root, 'components/studio/data/DatasetDetail.tsx'), 'utf8');
const listSrc = fs.readFileSync(path.join(root, 'components/studio/data/DatasetList.tsx'), 'utf8');
const dataLabSrc = fs.readFileSync(path.join(root, 'components/studio/DataLab.tsx'), 'utf8');

assert.ok(detailSrc.includes("v.warning_count === 1 ? 'warning' : 'warnings'"), 'DatasetDetail must singularize 1 warning');
assert.ok(detailSrc.includes("v.run_count === 1 ? 'run' : 'runs'"), 'DatasetDetail must singularize 1 run');
assert.ok(detailSrc.includes('num whitespace-nowrap text-ink/50'), 'DatasetDetail range must use whitespace-nowrap');
assert.ok(listSrc.includes('uploading = false'), 'DatasetList must accept uploading prop');
assert.ok(listSrc.includes("uploading ? 'Upload open' : 'Upload CSV'"), 'DatasetList must reflect open upload wizard state');
assert.ok(dataLabSrc.includes('uploading={uploading}'), 'DataLab must pass uploading state to DatasetList');

console.log('test-data-lab: all assertions passed');
