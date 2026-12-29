'use client';

import { TrendingUp } from 'lucide-react';
import type { GarchResult } from '@/lib/api';
import { cn, formatPercent } from '@/lib/utils';
import { Spinner } from '@/components/ui/primitives';
import { InfoTip, MetricLabel } from '@/components/ui/MetricInfo';

export type GarchModel = 'garch11' | 'gjr_garch' | 'egarch';

interface GarchForecastViewProps {
  garchModel: GarchModel;
  onGarchModelChange: (model: GarchModel) => void;
  garchLoading: boolean;
  garchData: GarchResult | null;
  onRunGarchForecast: () => void;
}

export function GarchForecastView({
  garchModel,
  onGarchModelChange,
  garchLoading,
  garchData,
  onRunGarchForecast,
}: GarchForecastViewProps) {
  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ink/[0.06] bg-ink/[0.02] p-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-ink/60">Model:</span>
          <div className="flex gap-1">
            {(['garch11', 'gjr_garch', 'egarch'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onGarchModelChange(m)}
                className={cn(
                  'rounded px-2.5 py-1 font-mono text-[11px] transition',
                  garchModel === m ? 'bg-ink/10 font-semibold text-ink' : 'text-ink/50 hover:text-ink',
                )}
              >
                {m === 'garch11' ? 'GARCH(1,1)' : m === 'gjr_garch' ? 'GJR-GARCH (Asymmetric)' : 'EGARCH'}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={onRunGarchForecast}
          disabled={garchLoading}
          className="inline-flex items-center justify-center rounded-xl bg-emerald-900 px-3 py-1 text-xs font-semibold text-white shadow-sm transition hover:opacity-90 disabled:opacity-50 dark:bg-emerald-700"
        >
          {garchLoading ? <Spinner /> : <TrendingUp className="h-3.5 w-3.5" />}
          {garchLoading ? 'Fitting...' : 'Forecast Volatility'}
        </button>
      </div>

      {garchData ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4 font-mono text-xs">
            <div className="rounded-lg border border-emerald-900/20 bg-emerald-50/40 dark:border-emerald-500/30 dark:bg-emerald-950/30 p-3">
              <span className="inline-flex items-center gap-1 text-[10px] uppercase text-emerald-900 dark:text-emerald-400">
                1-Day Vol Forecast (Ann.) <InfoTip metric="garch_forecast_vol" />
              </span>
              <p className="mt-1 text-lg font-bold text-ink">{formatPercent(garchData.forecast_1d_volatility_annualized)}</p>
            </div>
            <div className="rounded-lg border border-ink/[0.08] bg-ink/[0.02] p-3">
              <span className="inline-flex items-center gap-1 text-[10px] uppercase text-ink/40">
                Unconditional Vol (Ann.) <InfoTip metric="garch_unconditional_vol" />
              </span>
              <p className="mt-1 text-lg font-semibold text-ink">
                {formatPercent(
                  Number.isFinite(garchData.annualized_volatility) && garchData.annualized_volatility > 0
                    ? garchData.annualized_volatility
                    : garchData.persistence < 1 && garchData.omega > 0
                    ? Math.sqrt((garchData.omega / (1 - garchData.persistence)) * 252)
                    : Number.NaN,
                )}
              </p>
            </div>
            <div className="rounded-lg border border-ink/[0.08] bg-ink/[0.02] p-3">
              <span className="inline-flex items-center gap-1 text-[10px] uppercase text-ink/40">
                Volatility Persistence (α+β) <InfoTip metric="garch_persistence" />
              </span>
              <p className="mt-1 text-lg font-semibold text-emerald-900 dark:text-emerald-400">{garchData.persistence.toFixed(4)}</p>
            </div>
            {garchData.gamma != null && (
              <div className="rounded-lg border border-loss/20 bg-loss/[0.03] p-3">
                <span className="inline-flex items-center gap-1 text-[10px] uppercase text-loss/70">
                  Asymmetric Leverage (γ) <InfoTip metric="garch_leverage" />
                </span>
                <p className="mt-1 text-lg font-bold text-loss">{garchData.gamma.toFixed(4)}</p>
              </div>
            )}
          </div>

          {/* Parameter Details Table */}
          <div className="overflow-x-auto rounded-lg border border-ink/[0.08]">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="bg-ink/[0.02] border-b border-ink/[0.06] text-ink/50 uppercase">
                <tr>
                  <th className="p-2.5">Parameter</th>
                  <th className="p-2.5">Value</th>
                  <th className="p-2.5">Interpretation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.04]">
                <tr>
                  <td className="p-2.5 font-semibold text-ink">ω (Base Variance)</td>
                  <td className="p-2.5 text-emerald-900 dark:text-emerald-400">{garchData.omega.toExponential(4)}</td>
                  <td className="p-2.5 text-ink/60">Long-term baseline variance scale</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-semibold text-ink">α (ARCH Shock Reaction)</td>
                  <td className="p-2.5 text-emerald-900 dark:text-emerald-400">{garchData.alpha.toFixed(4)}</td>
                  <td className="p-2.5 text-ink/60">Sensitivity to immediate return shocks ε²</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-semibold text-ink">β (GARCH Memory)</td>
                  <td className="p-2.5 text-emerald-900 dark:text-emerald-400">{garchData.beta.toFixed(4)}</td>
                  <td className="p-2.5 text-ink/60">Persistence of previous variance σ²</td>
                </tr>
                {garchData.gamma != null && (
                  <tr>
                    <td className="p-2.5 font-semibold text-loss">
                      <MetricLabel metric="garch_leverage" className="font-semibold text-loss">
                        γ (Leverage Asymmetry)
                      </MetricLabel>
                    </td>
                    <td className="p-2.5 text-loss font-semibold">{garchData.gamma.toFixed(4)}</td>
                    <td className="p-2.5 text-ink/60">Excess volatility generated by negative return shocks</td>
                  </tr>
                )}
                <tr>
                  <td className="p-2.5 font-semibold text-ink">Log-Likelihood</td>
                  <td className="p-2.5 text-ink/75">{garchData.log_likelihood.toFixed(2)}</td>
                  <td className="p-2.5 text-ink/60">Maximum likelihood fit goodness-of-fit</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-ink/10 py-8 text-center text-xs text-ink/50">
          <TrendingUp className="h-6 w-6 text-ink/30 mb-2" />
          Click &ldquo;Forecast Volatility&rdquo; to fit the GARCH / GJR volatility model and forecast next-step variance.
        </div>
      )}
    </div>
  );
}
