'use client';

import { Flame } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SensitivityMatrix } from '@/lib/optimization';
import { getHeatmapStyle } from './heatmap';

interface SweepHeatmapPanelProps {
  sensitivity: SensitivityMatrix;
  selectedCell: { x: number; y: number } | null;
  onSelectCell: (cell: { x: number; y: number } | null) => void;
}

export function SweepHeatmapPanel({
  sensitivity,
  selectedCell,
  onSelectCell,
}: SweepHeatmapPanelProps) {
  const flatVals = sensitivity.matrix
    .flat()
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const minVal = flatVals.length ? Math.min(...flatVals) : 0;
  const maxVal = flatVals.length ? Math.max(...flatVals) : 1;

  return (
    <div data-tour="optimization-sweeps" className="rounded-2xl border border-ink/[0.08] bg-white dark:bg-zinc-900 p-5 shadow-xs">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
            <Flame className="h-4 w-4 text-emerald-900 dark:text-emerald-400" />
            2D Parameter Sensitivity Heatmap
          </h3>
          <p className="text-xs text-ink/65">
            Parameter stability matrix ({sensitivity.axis_x} vs {sensitivity.axis_y}). Click any cell to drill down to its child trials.
          </p>
        </div>
        {selectedCell && (
          <button
            type="button"
            onClick={() => onSelectCell(null)}
            className="rounded-md border border-emerald-900/40 dark:border-emerald-500/40/30 bg-emerald-900/10 px-2 py-1 text-[11px] font-medium text-emerald-900 dark:text-emerald-400 hover:bg-emerald-900/20"
          >
            Clear drill-down ({sensitivity.axis_x}={selectedCell.x}, {sensitivity.axis_y}={selectedCell.y})
          </button>
        )}
      </div>

      <div className="mt-5 overflow-x-auto">
        <div className="inline-block min-w-full">
          <div className="flex flex-col items-center">
            {/* Y-axis label */}
            <div className="text-[11px] font-semibold text-ink/60 mb-1">
              ↑ {sensitivity.axis_y}
            </div>

            <div className="flex">
              {/* Y-axis values (ascending bottom-to-top to match ↑ label) */}
              <div className="flex flex-col justify-around pr-2 text-[10px] font-mono text-ink/65">
                {[...sensitivity.values_y].reverse().map((y) => (
                  <div key={y} className="h-9 flex items-center">{y}</div>
                ))}
              </div>

              {/* Heatmap Grid */}
              <div className="flex flex-col gap-1">
                {[...sensitivity.matrix].reverse().map((row, revIdx) => {
                  const rIdx = sensitivity.matrix.length - 1 - revIdx;
                  return (
                    <div key={rIdx} className="flex gap-1">
                      {row.map((val, cIdx) => {
                        const x_val = sensitivity.values_x[cIdx];
                        const y_val = sensitivity.values_y[rIdx];
                        const isSelected = selectedCell && selectedCell.x === x_val && selectedCell.y === y_val;
                        const cellStyle = getHeatmapStyle(val, minVal, maxVal);
                        return (
                          <button
                            type="button"
                            key={cIdx}
                            onClick={() => {
                              if (x_val !== undefined && y_val !== undefined) {
                                onSelectCell(isSelected ? null : { x: x_val, y: y_val });
                              }
                            }}
                            style={cellStyle}
                            title={`X (${sensitivity.axis_x}): ${x_val}, Y (${sensitivity.axis_y}): ${y_val} → Sharpe: ${val?.toFixed(2) ?? 'N/A'} (Click to drill down)`}
                            className={cn(
                              'h-9 w-12 rounded flex items-center justify-center font-mono text-[10px] font-medium transition hover:scale-105 cursor-pointer',
                              val === null && 'bg-ink/[0.03]',
                              isSelected && 'ring-2 ring-accent ring-offset-2 scale-105 shadow-md font-bold'
                            )}
                          >
                            {val !== null ? val.toFixed(2) : '·'}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* X-axis values */}
            <div className="flex gap-1 pl-6 pt-1 text-[10px] font-mono text-ink/65">
              {sensitivity.values_x.map((x) => (
                <div key={x} className="w-12 text-center">{x}</div>
              ))}
            </div>
            {/* X-axis label */}
            <div className="text-[11px] font-semibold text-ink/60 mt-1">
              {sensitivity.axis_x} →
            </div>
            <div className="mt-2 flex items-center justify-center gap-2 text-[10px] font-mono text-ink/55">
              <span>Low ({minVal.toFixed(2)})</span>
              <span className="inline-flex h-2.5 w-28 overflow-hidden rounded-full">
                <span className="flex-1 bg-[#be123c]" />
                <span className="flex-1 bg-[#ea580c]" />
                <span className="flex-1 bg-[#f59e0b]" />
                <span className="flex-1 bg-[#84cc16]" />
                <span className="flex-1 bg-[#059669]" />
              </span>
              <span>High ({maxVal.toFixed(2)})</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
