import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'components/studio/BenchmarkLab.tsx'), 'utf8');

assert.equal(src.includes('GlassCard'), false, 'BenchmarkLab must not use legacy GlassCard');
assert.equal(src.includes('btn-primary'), false, 'BenchmarkLab must not use legacy btn-primary');
assert.equal(src.includes('#00F2FE'), false, 'BenchmarkLab must not use low-contrast #00F2FE');
assert.equal(src.includes('text-accent'), false, 'BenchmarkLab must not use legacy text-accent');
assert.equal(src.includes('bg-accent'), false, 'BenchmarkLab must not use legacy bg-accent');
assert.equal(src.includes('from-accent-ice'), false, 'BenchmarkLab must not use legacy from-accent-ice');
assert.equal(src.includes('to-accent'), false, 'BenchmarkLab must not use legacy to-accent');
assert.equal(src.toLowerCase().includes('#64748b'), false, 'BenchmarkLab must not use low-contrast #64748b');
assert.ok(src.includes('from-emerald-800 to-emerald-500'), 'BenchmarkLab must use emerald memory footprint bars');
assert.ok(src.includes('AbortController'), 'BenchmarkLab must use AbortController for synchronous cancellation');
assert.ok(src.includes('Retry failed'), 'BenchmarkLab must expose Retry failed action');
assert.ok(src.includes('Copy Markdown'), 'BenchmarkLab must expose Copy Markdown button');
assert.ok(src.includes('recharts-tooltip-label') && src.includes('recharts-tooltip-item'), 'BenchmarkLab must override Recharts tooltip label/item contrast');
assert.ok(src.includes('bg-white') && src.includes('dark:bg-panel'), 'BenchmarkLab must use crisp white/dark-panel cards');
assert.ok(src.includes('bg-emerald-900'), 'BenchmarkLab must use emerald primary CTA');
assert.ok(src.includes('Hardware Benchmarks'), 'BenchmarkLab missing Workspace Header Card title');
assert.ok(src.includes('abortRef'), 'BenchmarkLab must use abortRef for real sweep cancellation');
assert.ok(src.includes('hardware-benchmark-results.json'), 'BenchmarkLab missing JSON export');
assert.ok(src.includes('hardware-benchmark-results.csv'), 'BenchmarkLab missing CSV export');
assert.ok(src.includes('h-[270px]'), 'BenchmarkLab should use h-[270px] chart height for 1280x800 fold');
assert.ok(src.includes('allowDecimals={false}'), 'BenchmarkLab YAxis should prevent duplicate single-point ticks');

console.log('test-benchmark: all assertions passed');
