'use client';

import type { FormEvent } from 'react';
import { Sliders } from 'lucide-react';
import type { RiskLimits } from '@/lib/riskCenter';

export interface RiskLimitsFormState {
  max_gross_exposure: number;
  max_net_exposure: number;
  max_position_size: number;
  max_concentration_pct: number;
  max_leverage: number;
  max_drawdown_pct: number;
  max_daily_loss: number;
  max_var_pct: number;
  size_reduction_enabled: boolean;
}

interface RiskLimitsTabProps {
  limits: RiskLimits | null;
  limitsForm: RiskLimitsFormState;
  onLimitsFormChange: (next: RiskLimitsFormState) => void;
  loading: boolean;
  onSubmit: (e: FormEvent) => void;
  ids: {
    grossExposureId: string;
    netExposureId: string;
    positionSizeId: string;
    concentrationId: string;
    leverageId: string;
    drawdownId: string;
    dailyLossId: string;
    reductionToggleId: string;
  };
}

export function RiskLimitsTab({
  limits,
  limitsForm,
  onLimitsFormChange,
  loading,
  onSubmit,
  ids,
}: RiskLimitsTabProps) {
  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel p-6 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-ink">Workspace Risk Limits</h2>
          <p className="mt-1 text-xs text-ink/60">
            Configure gross/net limits, max position size, max concentration, leverage and drawdowns.
          </p>
        </div>
        {limits?.updated_at && (
          <span className="text-xs text-ink/60">
            Last updated: {new Date(limits.updated_at).toLocaleString()}
          </span>
        )}
      </div>

      <form onSubmit={onSubmit} className="mt-6 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor={ids.grossExposureId} className="text-xs font-medium text-ink/70">
              Max Gross Exposure ($)
            </label>
            <input
              id={ids.grossExposureId}
              type="number"
              value={limitsForm.max_gross_exposure}
              onChange={(e) =>
                onLimitsFormChange({ ...limitsForm, max_gross_exposure: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
              required
            />
          </div>

          <div>
            <label htmlFor={ids.netExposureId} className="text-xs font-medium text-ink/70">
              Max Net Exposure ($)
            </label>
            <input
              id={ids.netExposureId}
              type="number"
              value={limitsForm.max_net_exposure}
              onChange={(e) =>
                onLimitsFormChange({ ...limitsForm, max_net_exposure: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
              required
            />
          </div>

          <div>
            <label htmlFor={ids.positionSizeId} className="text-xs font-medium text-ink/70">
              Max Position Size ($)
            </label>
            <input
              id={ids.positionSizeId}
              type="number"
              value={limitsForm.max_position_size}
              onChange={(e) =>
                onLimitsFormChange({ ...limitsForm, max_position_size: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
              required
            />
          </div>

          <div>
            <label htmlFor={ids.concentrationId} className="text-xs font-medium text-ink/70">
              Max Concentration (0.01 - 1.00)
            </label>
            <input
              id={ids.concentrationId}
              type="number"
              step="0.01"
              value={limitsForm.max_concentration_pct}
              onChange={(e) =>
                onLimitsFormChange({ ...limitsForm, max_concentration_pct: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
              required
            />
          </div>

          <div>
            <label htmlFor={ids.leverageId} className="text-xs font-medium text-ink/70">
              Max Leverage (x)
            </label>
            <input
              id={ids.leverageId}
              type="number"
              step="0.1"
              value={limitsForm.max_leverage}
              onChange={(e) =>
                onLimitsFormChange({ ...limitsForm, max_leverage: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
              required
            />
          </div>

          <div>
            <label htmlFor={ids.drawdownId} className="text-xs font-medium text-ink/70">
              Max Drawdown (0.01 - 1.00)
            </label>
            <input
              id={ids.drawdownId}
              type="number"
              step="0.01"
              value={limitsForm.max_drawdown_pct}
              onChange={(e) =>
                onLimitsFormChange({ ...limitsForm, max_drawdown_pct: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
              required
            />
          </div>

          <div>
            <label htmlFor={ids.dailyLossId} className="text-xs font-medium text-ink/70">
              Max Daily Loss ($)
            </label>
            <input
              id={ids.dailyLossId}
              type="number"
              value={limitsForm.max_daily_loss}
              onChange={(e) =>
                onLimitsFormChange({ ...limitsForm, max_daily_loss: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-lg border border-neutral-200/80 bg-white dark:border-ink/15 dark:bg-panel px-3 py-2 font-mono text-sm text-ink focus:border-emerald-900 dark:focus:border-emerald-400 focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-emerald-900/20 dark:focus:ring-emerald-400/20"
              required
            />
          </div>
        </div>

        <div className="flex items-center gap-3 pt-3 border-t border-ink/10">
          <input
            id={ids.reductionToggleId}
            type="checkbox"
            checked={limitsForm.size_reduction_enabled}
            onChange={(e) =>
              onLimitsFormChange({ ...limitsForm, size_reduction_enabled: e.target.checked })
            }
            className="h-4 w-4 rounded border-ink/20 accent-emerald-900 dark:accent-emerald-700 text-emerald-900 focus:ring-emerald-900/20 dark:text-emerald-400 dark:focus:ring-emerald-400/20"
          />
          <label htmlFor={ids.reductionToggleId} className="text-xs font-medium text-ink">
            Enable Automatic Size Reduction (if an order exceeds position size or leverage, downscale it to max permissible size instead of full rejection)
          </label>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-5 py-2.5 text-sm font-semibold text-white shadow transition hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 disabled:opacity-50"
          >
            <Sliders className="h-4 w-4" />
            {loading ? 'Saving Limits...' : 'Save Risk Limits'}
          </button>
        </div>
      </form>
    </div>
  );
}
