'use client';

import React from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Equal,
  Magnet,
  Minus,
  MousePointer,
  Redo2,
  RotateCcw,
  Ruler,
  Slash,
  Sliders,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import {
  DRAWING_COLOR_PALETTE,
  type DrawingToolType,
} from '@/lib/chart-drawings';
import { cn } from '@/lib/utils';

export interface DrawingToolbarProps {
  activeTool: DrawingToolType | null;
  onSelectTool: (tool: DrawingToolType | null) => void;
  currentColor: string;
  onSelectColor: (color: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  drawingCount: number;
  onUndo: () => void;
  onRedo: () => void;
  onDeleteSelected: () => void;
  onClearAll: () => void;
  magnetEnabled?: boolean;
  onToggleMagnet?: () => void;
  className?: string;
}

export function DrawingToolbar({
  activeTool,
  onSelectTool,
  currentColor,
  onSelectColor,
  canUndo,
  canRedo,
  hasSelection,
  drawingCount,
  onUndo,
  onRedo,
  onDeleteSelected,
  onClearAll,
  magnetEnabled = false,
  onToggleMagnet,
  className,
}: DrawingToolbarProps) {
  const tools: Array<{
    id: DrawingToolType;
    label: string;
    icon: React.ReactNode;
    shortcut: string;
  }> = [
    {
      id: 'select',
      label: 'Cursor / Select (V)',
      icon: <MousePointer className="h-4 w-4" />,
      shortcut: 'V',
    },
    {
      id: 'trendline',
      label: 'Trendline (T)',
      icon: <Slash className="h-4 w-4 rotate-45" />,
      shortcut: 'T',
    },
    {
      id: 'horizontal_level',
      label: 'Horizontal Level (H)',
      icon: <Minus className="h-4 w-4" />,
      shortcut: 'H',
    },
    {
      id: 'vertical_line',
      label: 'Vertical Event Line (L)',
      icon: <Minus className="h-4 w-4 rotate-90" />,
      shortcut: 'L',
    },
    {
      id: 'parallel_channel',
      label: 'Parallel Channel (C)',
      icon: <Equal className="h-4 w-4 -rotate-45" />,
      shortcut: 'C',
    },
    {
      id: 'fibonacci',
      label: 'Fibonacci Retracement (F)',
      icon: <Sliders className="h-4 w-4" />,
      shortcut: 'F',
    },
    {
      id: 'measure',
      label: 'Measure / Ruler (M)',
      icon: <Ruler className="h-4 w-4" />,
      shortcut: 'M',
    },
    {
      id: 'long_position',
      label: 'Long Position R:R (B)',
      icon: <ArrowUpRight className="h-4 w-4 text-emerald-400" />,
      shortcut: 'B',
    },
    {
      id: 'short_position',
      label: 'Short Position R:R (S)',
      icon: <ArrowDownRight className="h-4 w-4 text-rose-400" />,
      shortcut: 'S',
    },
    {
      id: 'text',
      label: 'Text Annotation (A)',
      icon: <Type className="h-4 w-4" />,
      shortcut: 'A',
    },
  ];

  return (
    <div
      className={cn(
        'flex flex-col items-center gap-0.5 rounded-l-2xl border-r border-[#2a2e39] bg-[#131722] p-1 shadow-md',
        className
      )}
      role="toolbar"
      aria-label="Drawing tools"
    >
      {/* Tool Selection Buttons */}
      <div className="flex flex-col gap-0.5">
        {tools.map((t) => {
          const isActive = activeTool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTool(isActive ? null : t.id)}
              className={cn(
                'group relative flex h-7 w-7 items-center justify-center rounded-lg text-[#787b86] transition-all hover:bg-[#2a2e39] hover:text-[#d1d4dc]',
                isActive && 'bg-[#2962ff] text-white font-semibold shadow-sm'
              )}
              title={t.label}
              aria-label={t.label}
              aria-pressed={isActive}
            >
              {t.icon}
              <span className="sr-only">{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className="my-1 h-px w-5 bg-[#2a2e39]" />

      {/* OHLC Magnet Snap Toggle */}
      {onToggleMagnet && (
        <button
          type="button"
          onClick={onToggleMagnet}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-lg text-[#787b86] transition-all hover:bg-[#2a2e39] hover:text-[#d1d4dc]',
            magnetEnabled && 'bg-amber-500/20 text-amber-400 ring-1 ring-amber-400/50'
          )}
          title={magnetEnabled ? 'OHLC Magnet Snap: ON (click to disable)' : 'OHLC Magnet Snap: OFF (snap to High/Low/Close)'}
          aria-label="Toggle OHLC Magnet Snap"
          aria-pressed={magnetEnabled}
        >
          <Magnet className="h-4 w-4" />
        </button>
      )}

      {/* Color Picker Dropdown / Dot */}
      <div className="mt-1 flex flex-col gap-1 border-t border-[#2a2e39] pt-1">
        {DRAWING_COLOR_PALETTE.slice(0, 4).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onSelectColor(c)}
            className={cn(
              'h-4 w-4 rounded-full transition-all border border-black/20 hover:scale-125',
              currentColor === c && 'ring-2 ring-accent ring-offset-1 ring-offset-[#131722]'
            )}
            style={{ backgroundColor: c }}
            title={`Color ${c}`}
            aria-label={`Select color ${c}`}
          />
        ))}
      </div>

      <div className="my-1 h-px w-5 bg-[#2a2e39]" />

      {/* Undo / Redo */}
      <div className="flex flex-col gap-1">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-ink/70 transition-all hover:bg-ink/[0.08] hover:text-ink disabled:opacity-30"
          title="Undo (Ctrl+Z)"
          aria-label="Undo drawing"
        >
          <Undo2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-ink/70 transition-all hover:bg-ink/[0.08] hover:text-ink disabled:opacity-30"
          title="Redo (Ctrl+Y)"
          aria-label="Redo drawing"
        >
          <Redo2 className="h-4 w-4" />
        </button>
      </div>

      {/* Delete / Clear */}
      <div className="flex flex-col gap-1">
        <button
          type="button"
          onClick={onDeleteSelected}
          disabled={!hasSelection}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-rose-500/80 transition-all hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-30"
          title="Delete selected (Delete / Backspace)"
          aria-label="Delete selected drawing"
        >
          <Trash2 className="h-4 w-4" />
        </button>
        {drawingCount > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-ink/40 transition-all hover:bg-rose-500/10 hover:text-rose-500"
            title={`Clear all drawings (${drawingCount})`}
            aria-label="Clear all drawings"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
