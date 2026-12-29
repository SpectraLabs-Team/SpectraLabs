'use client';

import type { RiskRun } from '../PortfolioContext';
import { formatCompact, formatDuration } from '@/lib/utils';
import { GlassCard } from '@/components/ui/primitives';

interface RunRecordCardProps {
  result: RiskRun['var'] | null;
  online: boolean;
}

export function RunRecordCard({ result, online }: RunRecordCardProps) {
  return (
    <GlassCard as="section" className="!bg-white p-4 shadow-xs dark:!bg-zinc-900">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-ink/60">Run record</h2>
      {result ? (
        <dl className="mt-2.5 flex flex-wrap gap-x-6 gap-y-2 font-mono text-[11.5px]">
          {[
            ['backend', `${result.requested_backend} → ${result.backend}`],
            ['compute', formatDuration(result.compute_ms)],
            ['wall', formatDuration(result.total_ms)],
            ['paths', result.simulations_run.toLocaleString('en-US')],
            ['seed', String(result.seed)],
            ['throughput', `${formatCompact((result.simulations_run * 1000) / result.compute_ms)}/s`],
            ['engine', `v${result.library_version}`],
            ['commit', result.git_commit.slice(0, 10)],
            ['model', result.dependence_model ? `${result.dependence_model} copula` : 'GBM aggregate'],
          ]
            .filter(([k, v]) => !(k === 'commit' && v === 'unknown'))
            .map(([k, v]) => (
              <div key={k}>
                <dt className="text-[9.5px] uppercase tracking-wider text-ink/40">{k}</dt>
                <dd className="mt-0.5 truncate text-ink/75">{v}</dd>
              </div>
            ))}
        </dl>
      ) : (
        <p className="mt-2 text-xs text-ink/50">
          {online
            ? 'No run yet. Click “Run simulation” to record backend, timings, seed and engine metadata.'
            : 'Engine results and their reproducibility metadata show here once the API is running.'}
        </p>
      )}
    </GlassCard>
  );
}
