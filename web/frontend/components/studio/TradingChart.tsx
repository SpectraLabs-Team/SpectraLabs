'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BarChart2,
  Calendar,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  Maximize2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  Sliders,
  TrendingDown,
  TrendingUp,
  X,
  Zap,
  LayoutTemplate,
} from 'lucide-react';
import { cn, formatCurrency, formatPercent } from '@/lib/utils';
import type { CandleBar } from '@/lib/alpaca';
import { useTheme } from '@/lib/theme';
import { TIER_META, useSubscriptionTier, type PlanTier } from '@/lib/useSubscriptionTier';
import {
  INDICATOR_REGISTRY,
  computeIndicatorSeries,
  type IndicatorName,
} from '@/lib/indicators';
import {
  type ChartDrawing,
  type ChartDrawingPoint,
  type ChartDrawingStyle,
  type ChartTemplate,
  type DrawingToolType,
  FIBONACCI_LEVELS,
} from '@/lib/chart-drawings';
import { IndicatorPickerModal } from './indicators/IndicatorPickerModal';
import { IndicatorSettingsModal } from './indicators/IndicatorSettingsModal';
import { DrawingToolbar } from './charts/DrawingToolbar';
import { ComparisonModal } from './charts/ComparisonModal';
import { TemplateModal } from './charts/TemplateModal';

export type { ChartDrawing, DrawingToolType, ChartTemplate } from '@/lib/chart-drawings';

export interface ComparisonSeries {
  symbol: string;
  values: (number | null)[];
  color?: string;
  basePrice?: number;
}

export interface OverlaySeries {
  id?: string;
  indicator: IndicatorName | string;
  name?: string;
  color?: string;
  values?: (number | null)[];
  series?: Record<string, (number | null)[]>;
  visible?: boolean;
  params?: Record<string, number>;
}

export interface SubPaneSeries {
  id?: string;
  indicator: IndicatorName | string;
  name?: string;
  color?: string;
  values?: (number | null)[];
  series?: Record<string, (number | null)[]>;
  visible?: boolean;
  params?: Record<string, number>;
}

export interface TradingChartProps {
  symbol: string;
  bars: CandleBar[];
  currentPrice?: number;
  timeframe: string;
  onTimeframeChange: (tf: string) => void;
  dataStatus?: string;
  loading?: boolean;
  onRefresh?: () => void;
  className?: string;
  priceFlash?: 'up' | 'down' | null;
  overlays?: OverlaySeries[];
  subpanes?: SubPaneSeries[];
  onAddIndicator?: (indicator: IndicatorName) => void;
  onRemoveIndicator?: (idOrName: string) => void;
  onToggleVisibility?: (idOrName: string) => void;
  onUpdateParams?: (idOrName: string, params: Record<string, number>, color: string) => void;
  drawings?: ChartDrawing[];
  onDrawingsChange?: (drawings: ChartDrawing[]) => void;
  onSaveDrawing?: (drawing: Omit<ChartDrawing, 'id'>) => Promise<ChartDrawing | void>;
  onDeleteDrawing?: (id: string) => Promise<void>;
  comparisons?: ComparisonSeries[];
  onAddComparison?: (symbol: string, color?: string) => void;
  onRemoveComparison?: (symbol: string) => void;
  templates?: ChartTemplate[];
  onSaveTemplate?: (name: string) => Promise<void>;
  onLoadTemplate?: (template: ChartTemplate) => void;
  onDeleteTemplate?: (id: string) => Promise<void>;
  isViewer?: boolean;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    const r = parseInt(clean.substring(0, 2), 16);
    const g = parseInt(clean.substring(2, 4), 16);
    const b = parseInt(clean.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return hex;
}

export const TIMEFRAMES: { label: string; value: string; description: string; minTier: PlanTier }[] = [
  { label: '1m', value: '1Min', description: '1 Minute (Pro Quant)', minTier: 'pro' },
  { label: '5m', value: '5Min', description: '5 Minutes (Pro Quant)', minTier: 'pro' },
  { label: '15m', value: '15Min', description: '15 Minutes (Plus Trader)', minTier: 'plus' },
  { label: '1h', value: '1Hour', description: '1 Hour (Plus Trader)', minTier: 'plus' },
  { label: '1D', value: '1Day', description: 'Daily', minTier: 'free' },
  { label: '1W', value: '1Week', description: 'Weekly', minTier: 'free' },
  { label: '1M', value: '1Month', description: 'Monthly', minTier: 'free' },
];

const EMPTY_OVERLAYS: OverlaySeries[] = [];
const EMPTY_SUBPANES: SubPaneSeries[] = [];
const EMPTY_DRAWINGS: ChartDrawing[] = [];
const EMPTY_COMPARISONS: ComparisonSeries[] = [];
const EMPTY_TEMPLATES: ChartTemplate[] = [];

export function TradingChart({
  symbol,
  bars: rawBars,
  currentPrice,
  timeframe,
  onTimeframeChange,
  dataStatus = 'Alpaca Paper (IEX Feed)',
  loading = false,
  onRefresh,
  className = '',
  priceFlash = null,
  overlays = EMPTY_OVERLAYS,
  subpanes = EMPTY_SUBPANES,
  onAddIndicator,
  onRemoveIndicator,
  onToggleVisibility,
  onUpdateParams,
  drawings = EMPTY_DRAWINGS,
  onDrawingsChange,
  onSaveDrawing,
  onDeleteDrawing,
  comparisons = EMPTY_COMPARISONS,
  onAddComparison,
  onRemoveComparison,
  templates = EMPTY_TEMPLATES,
  onSaveTemplate,
  onLoadTemplate,
  onDeleteTemplate,
  isViewer = false,
}: TradingChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const { theme } = useTheme();

  // Aggregate daily bars into weekly or monthly OHLCV candles when timeframe is 1Week or 1Month
  const bars = useMemo(() => {
    if (rawBars.length === 0 || (timeframe !== '1Week' && timeframe !== '1Month')) {
      return rawBars;
    }
    const buckets = new Map<string, (typeof rawBars)[number]>();
    for (const b of rawBars) {
      const d = new Date(b.t);
      let key: string;
      if (timeframe === '1Month') {
        key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      } else {
        const day = d.getUTCDay() || 7;
        const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 1));
        key = mon.toISOString().slice(0, 10);
      }
      const existing = buckets.get(key);
      if (!existing) {
        buckets.set(key, { ...b });
      } else {
        existing.h = Math.max(existing.h, b.h);
        existing.l = Math.min(existing.l, b.l);
        existing.c = b.c;
        existing.v += b.v;
        existing.t = b.t;
      }
    }
    return Array.from(buckets.values());
  }, [rawBars, timeframe]);
  const { isTierAllowed } = useSubscriptionTier();
  const [tierUpgradePrompt, setTierUpgradePrompt] = useState<{ feature: string; requiredTier: PlanTier } | null>(null);
  const [plotSize, setPlotSize] = useState({ w: 0, h: 0 });

  // M36: Drawing & Comparison State
  const [activeDrawingTool, setActiveDrawingTool] = useState<DrawingToolType | null>(null);
  const [magnetEnabled, setMagnetEnabled] = useState(false);
  const [customChartHeight, setCustomChartHeight] = useState<number | null>(null);
  const [priceScalePadding, setPriceScalePadding] = useState<number>(0.08);
  const [drawingColor, setDrawingColor] = useState<string>('#2962FF');
  const [localDrawings, setLocalDrawings] = useState<ChartDrawing[]>(drawings);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [inProgressDrawing, setInProgressDrawing] = useState<{
    tool: DrawingToolType;
    points: ChartDrawingPoint[];
    style?: ChartDrawingStyle;
  } | null>(null);
  const [undoStack, setUndoStack] = useState<ChartDrawing[][]>([]);
  const [redoStack, setRedoStack] = useState<ChartDrawing[][]>([]);

  useEffect(() => {
    setLocalDrawings(drawings);
  }, [drawings]);

  // Comparison & Templates Modals State
  const [isComparisonModalOpen, setIsComparisonModalOpen] = useState(false);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [localComparisons, setLocalComparisons] = useState<ComparisonSeries[]>(comparisons);

  useEffect(() => {
    setLocalComparisons(comparisons);
  }, [comparisons]);

  // Undo / Redo helpers
  const pushToUndo = useCallback(
    (newDrawings: ChartDrawing[]) => {
      setUndoStack((prev) => [...prev.slice(-30), localDrawings]);
      setRedoStack([]);
      setLocalDrawings(newDrawings);
      onDrawingsChange?.(newDrawings);
    },
    [localDrawings, onDrawingsChange]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, localDrawings]);
    setLocalDrawings(previous);
    onDrawingsChange?.(previous);
  }, [undoStack, localDrawings, onDrawingsChange]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, localDrawings]);
    setLocalDrawings(next);
    onDrawingsChange?.(next);
  }, [redoStack, localDrawings, onDrawingsChange]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedDrawingId) return;
    const updated = localDrawings.filter((d) => d.id !== selectedDrawingId);
    pushToUndo(updated);
    onDeleteDrawing?.(selectedDrawingId);
    setSelectedDrawingId(null);
  }, [selectedDrawingId, localDrawings, pushToUndo, onDeleteDrawing]);

  const handleClearAll = useCallback(() => {
    if (localDrawings.length === 0) return;
    pushToUndo([]);
    setSelectedDrawingId(null);
  }, [localDrawings, pushToUndo]);

  const handleAddComparison = (sym: string, color?: string) => {
    if (onAddComparison) {
      onAddComparison(sym, color);
    } else {
      const basePrice = bars[0]?.c || 100;
      const initialValues = bars.map((b, idx) => {
        const factor = 1 + Math.sin(idx / 10) * 0.05;
        return (b.c / basePrice) * 100 * factor;
      });
      const newComp: ComparisonSeries = {
        symbol: sym,
        color: color || '#9C27B0',
        values: initialValues,
        basePrice,
      };
      setLocalComparisons((prev) => [...prev, newComp]);
    }
  };

  const handleRemoveComparison = (sym: string) => {
    setLocalComparisons((prev) => prev.filter((c) => c.symbol !== sym));
    if (onRemoveComparison) {
      onRemoveComparison(sym);
    }
  };

  const handleSaveTemplate = async (name: string) => {
    if (onSaveTemplate) {
      await onSaveTemplate(name);
    }
  };

  const handleApplyTemplate = (tmpl: ChartTemplate) => {
    if (onLoadTemplate) {
      onLoadTemplate(tmpl);
    } else {
      if (Array.isArray(tmpl.drawings)) {
        setLocalDrawings(tmpl.drawings);
      }
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (onDeleteTemplate) {
      await onDeleteTemplate(id);
    }
  };

  // Internal indicator state
  const [internalOverlays, setInternalOverlays] = useState<OverlaySeries[]>(overlays);
  const [internalSubpanes, setInternalSubpanes] = useState<SubPaneSeries[]>(subpanes);

  useEffect(() => {
    setInternalOverlays(overlays);
  }, [overlays]);

  useEffect(() => {
    setInternalSubpanes(subpanes);
  }, [subpanes]);

  // Modals state
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [settingsModalState, setSettingsModalState] = useState<{
    isOpen: boolean;
    indicatorId: IndicatorName | string;
    targetId: string;
    isOverlay: boolean;
    params: Record<string, number>;
    color: string;
  } | null>(null);

  const effectiveOverlays = internalOverlays;
  const effectiveSubpanes = internalSubpanes;
  const effectiveComps = comparisons.length > 0 ? comparisons : localComparisons;

  const handleSelectIndicator = useCallback(
    (indicatorId: IndicatorName) => {
      if (onAddIndicator) {
        onAddIndicator(indicatorId);
        return;
      }
      const meta = INDICATOR_REGISTRY[indicatorId];
      if (!meta) return;
      const instanceId = `${indicatorId}_${Date.now()}`;
      const defaultParams = { ...meta.defaultParams };
      const computed = computeIndicatorSeries(indicatorId, bars, defaultParams);

      if (meta.category === 'overlay') {
        const newOverlay: OverlaySeries = {
          id: instanceId,
          indicator: indicatorId,
          name: `${meta.shortName} (${Object.values(defaultParams).join(', ')})`,
          color: meta.defaultColor,
          visible: true,
          params: defaultParams,
          values: computed.values,
          series: computed.series,
        };
        setInternalOverlays((prev) => [...prev, newOverlay]);
      } else {
        const newSubpane: SubPaneSeries = {
          id: instanceId,
          indicator: indicatorId,
          name: `${meta.shortName} (${Object.values(defaultParams).join(', ')})`,
          color: meta.defaultColor,
          visible: true,
          params: defaultParams,
          values: computed.values,
          series: computed.series,
        };
        setInternalSubpanes((prev) => [...prev, newSubpane]);
      }
    },
    [bars, onAddIndicator]
  );

  const handleSelectMultipleIndicators = useCallback(
    (indicatorIds: IndicatorName[]) => {
      const newOverlays: OverlaySeries[] = [];
      const newSubpanes: SubPaneSeries[] = [];

      indicatorIds.forEach((indicatorId, idx) => {
        if (onAddIndicator) {
          onAddIndicator(indicatorId);
        }
        const meta = INDICATOR_REGISTRY[indicatorId];
        if (!meta) return;
        const instanceId = `${indicatorId}_${Date.now()}_${idx}`;
        const defaultParams = { ...meta.defaultParams };
        const computed = computeIndicatorSeries(indicatorId, bars, defaultParams);

        if (meta.category === 'overlay') {
          newOverlays.push({
            id: instanceId,
            indicator: indicatorId,
            name: `${meta.shortName} (${Object.values(defaultParams).join(', ')})`,
            color: meta.defaultColor,
            visible: true,
            params: defaultParams,
            values: computed.values,
            series: computed.series,
          });
        } else {
          newSubpanes.push({
            id: instanceId,
            indicator: indicatorId,
            name: `${meta.shortName} (${Object.values(defaultParams).join(', ')})`,
            color: meta.defaultColor,
            visible: true,
            params: defaultParams,
            values: computed.values,
            series: computed.series,
          });
        }
      });

      if (!onAddIndicator) {
        if (newOverlays.length > 0) setInternalOverlays((prev) => [...prev, ...newOverlays]);
        if (newSubpanes.length > 0) setInternalSubpanes((prev) => [...prev, ...newSubpanes]);
      }
    },
    [bars, onAddIndicator]
  );

  const handleRemoveIndicator = useCallback(
    (idOrName: string) => {
      if (onRemoveIndicator) {
        onRemoveIndicator(idOrName);
        return;
      }
      setInternalOverlays((prev) => prev.filter((o) => (o.id || o.indicator) !== idOrName));
      setInternalSubpanes((prev) => prev.filter((s) => (s.id || s.indicator) !== idOrName));
    },
    [onRemoveIndicator]
  );

  const handleToggleVisibility = useCallback(
    (idOrName: string) => {
      if (onToggleVisibility) {
        onToggleVisibility(idOrName);
        return;
      }
      setInternalOverlays((prev) =>
        prev.map((o) =>
          (o.id || o.indicator) === idOrName ? { ...o, visible: o.visible === false } : o
        )
      );
      setInternalSubpanes((prev) =>
        prev.map((s) =>
          (s.id || s.indicator) === idOrName ? { ...s, visible: s.visible === false } : s
        )
      );
    },
    [onToggleVisibility]
  );

  const handleUpdateParams = useCallback(
    (targetId: string, newParams: Record<string, number>, newColor: string) => {
      if (onUpdateParams) {
        onUpdateParams(targetId, newParams, newColor);
        return;
      }
      setInternalOverlays((prev) =>
        prev.map((o) => {
          if ((o.id || o.indicator) === targetId) {
            const computed = computeIndicatorSeries(o.indicator, bars, newParams);
            const meta = INDICATOR_REGISTRY[o.indicator as IndicatorName];
            return {
              ...o,
              color: newColor,
              params: newParams,
              name: `${meta?.shortName || o.indicator} (${Object.values(newParams).join(', ')})`,
              values: computed.values,
              series: computed.series,
            };
          }
          return o;
        })
      );
      setInternalSubpanes((prev) =>
        prev.map((s) => {
          if ((s.id || s.indicator) === targetId) {
            const computed = computeIndicatorSeries(s.indicator, bars, newParams);
            const meta = INDICATOR_REGISTRY[s.indicator as IndicatorName];
            return {
              ...s,
              color: newColor,
              params: newParams,
              name: `${meta?.shortName || s.indicator} (${Object.values(newParams).join(', ')})`,
              values: computed.values,
              series: computed.series,
            };
          }
          return s;
        })
      );
    },
    [bars, onUpdateParams]
  );

  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const r = entry.contentRect;
      setPlotSize({ w: Math.floor(r.width), h: Math.floor(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // View state: index window [startIdx, endIdx]
  const [viewWindow, setViewWindow] = useState<{ start: number; end: number }>({ start: 0, end: 0 });
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [crosshair, setCrosshair] = useState<{ x: number; y: number; price: number } | null>(null);
  const [yScaleFactor, setYScaleFactor] = useState<number>(1);
  const yScaleDragRef = useRef<{ startY: number; startFactor: number } | null>(null);
  const [priceAlerts, setPriceAlerts] = useState<{ id: string; price: number }[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; startIdx: number; endIdx: number } | null>(null);

  // Initialize or update view window when bars change
  useEffect(() => {
    if (bars.length > 0) {
      const visibleCount = Math.min(bars.length, 60);
      setViewWindow({
        start: Math.max(0, bars.length - visibleCount),
        end: bars.length - 1,
      });
    }
  }, [bars.length, symbol, timeframe]);

  // Derived price stats (compare active bar against previous bar's close)
  const activeIdx = hoveredIdx !== null && bars[hoveredIdx] ? hoveredIdx : bars.length - 1;
  const activeBar = bars[activeIdx];
  const prevBar = activeIdx > 0 ? bars[activeIdx - 1] : undefined;
  const baseline = prevBar ? prevBar.c : activeBar ? activeBar.o : 0;
  const latestPrice = currentPrice ?? (activeBar ? activeBar.c : 0);
  const priceChange = activeBar ? activeBar.c - baseline : 0;
  const pctChange = baseline > 0 ? (priceChange / baseline) * 100 : 0;
  const isUp = priceChange >= 0;

  // Zoom handler — cursorRatio: 0=left edge, 1=right edge; default 0.5 (center)
  const handleZoom = useCallback((direction: 'in' | 'out', factor = 0.15, cursorRatio = 0.5) => {
    if (bars.length === 0) return;
    setViewWindow((prev) => {
      const span = prev.end - prev.start + 1;
      const delta = Math.max(2, Math.round(span * factor));
      const ratio = Math.max(0, Math.min(1, cursorRatio));
      if (direction === 'in') {
        if (span <= 10) return prev;
        const shrinkLeft = Math.floor(delta * ratio);
        const shrinkRight = delta - shrinkLeft;
        const newStart = Math.min(prev.end - 8, prev.start + shrinkLeft);
        const newEnd = Math.max(newStart + 8, prev.end - shrinkRight);
        return { start: newStart, end: newEnd };
      } else {
        const growLeft = Math.floor(delta * ratio);
        const growRight = delta - growLeft;
        const newStart = Math.max(0, prev.start - growLeft);
        const newEnd = Math.min(bars.length - 1, prev.end + growRight);
        return { start: newStart, end: newEnd };
      }
    });
  }, [bars.length]);

  const handleResetZoom = useCallback(() => {
    if (bars.length === 0) return;
    const visibleCount = Math.min(bars.length, 60);
    setViewWindow({
      start: Math.max(0, bars.length - visibleCount),
      end: bars.length - 1,
    });
  }, [bars.length]);

  // Canvas drawing effect
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = plotRef.current;
    if (!canvas || !container) return;

    const css = getComputedStyle(document.documentElement);
    const isDark = document.documentElement.classList.contains('dark') || theme === 'dark';
    const fallbackInk = isDark ? '241, 245, 249' : '15, 23, 42';
    const fallbackPanel = isDark ? '11, 15, 23' : '255, 255, 255';

    const getRawRgb = (n: string, fallback: string) => {
      try {
        const raw = css.getPropertyValue(`--${n}`).replace(/\/\*.*?\*\//g, '').replace(/;/g, '').trim();
        const parts = raw.split(/\s+/).filter(Boolean);
        if (parts.length === 3 && parts.every((p) => !isNaN(Number(p)))) {
          return parts.join(', ');
        }
      } catch {
        // fallback
      }
      return fallback;
    };

    const inkRgb = getRawRgb('ink', fallbackInk);
    const panelRgb = getRawRgb('panel', fallbackPanel);

    const inkA = (a: number) => `rgba(${inkRgb}, ${a})`;
    const panelBg = `rgb(${panelRgb})`;
    const inkSolid = `rgb(${inkRgb})`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = container.getBoundingClientRect();
    const width = Math.floor(rect.width) || plotSize.w || 600;
    const height = Math.floor(rect.height) || plotSize.h || 360;

    if (width <= 0 || height <= 0) return;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Layout dimensions
    const overlays = effectiveOverlays;
    const subpanes = effectiveSubpanes;
    const priceScaleWidth = 65;
    const timeScaleHeight = 24;
    const activeSubpanes = (subpanes || []).filter((sp) => sp.visible !== false);
    const subCount = activeSubpanes.length;
    const totalUsableHeight = height - timeScaleHeight;
    const subPaneHeight =
      subCount > 0 ? Math.min(110, Math.max(65, Math.floor((totalUsableHeight * 0.45) / subCount))) : 0;
    const totalSubHeight = subCount * subPaneHeight;
    const mainChartHeight = totalUsableHeight - totalSubHeight;
    const volumeHeight = Math.floor(mainChartHeight * 0.18);
    const chartHeight = totalUsableHeight;
    const candleChartHeight = mainChartHeight - volumeHeight - 10;
    const chartWidth = width - priceScaleWidth;

    // Clear background with TradingView Pro Obsidian (#131722)
    const tvCanvasBg = isDark ? "#131722" : "#131722"; // TradingView signature dark canvas
    ctx.fillStyle = tvCanvasBg;
    ctx.fillRect(0, 0, width, height);

    if (bars.length === 0) {
      ctx.fillStyle = inkA(0.4);
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(loading ? 'Loading market chart...' : `No market bars for ${symbol}`, width / 2, height / 2);
      ctx.restore();
      return;
    }

    const { start, end } = viewWindow;
    const visibleBars = bars.slice(start, end + 1);
    const count = visibleBars.length;
    if (count === 0) {
      ctx.restore();
      return;
    }

    // Min and Max prices in visible range
    let minPrice = Infinity;
    let maxPrice = -Infinity;
    let maxVolume = 0;

    for (const b of visibleBars) {
      if (b.l < minPrice) minPrice = b.l;
      if (b.h > maxPrice) maxPrice = b.h;
      if (b.v > maxVolume) maxVolume = b.v;
    }

    // Expand price range to include visible overlay values
    if (overlays && overlays.length > 0) {
      for (const o of overlays) {
        if (o.visible === false) continue;
        if (o.values) {
          for (let i = 0; i < count; i++) {
            const v = o.values[start + i];
            if (v !== null && v !== undefined && !isNaN(v)) {
              if (v < minPrice) minPrice = v;
              if (v > maxPrice) maxPrice = v;
            }
          }
        }
        if (o.series) {
          for (const line of Object.values(o.series)) {
            for (let i = 0; i < count; i++) {
              const v = line[start + i];
              if (v !== null && v !== undefined && !isNaN(v)) {
                if (v < minPrice) minPrice = v;
                if (v > maxPrice) maxPrice = v;
              }
            }
          }
        }
      }
    }

    // Expand price range to include visible comparison series values
    const chartBasePrice = bars[0]?.c || visibleBars[0]?.c || 100;
    const effectiveComps = comparisons.length > 0 ? comparisons : localComparisons;
    if (effectiveComps && effectiveComps.length > 0) {
      for (const comp of effectiveComps) {
        if (!comp.values || comp.values.length === 0) continue;
        const winStartBasePrice = bars[start]?.c || chartBasePrice;
        const winStartIdx = comp.values.length === bars.length
          ? start
          : Math.round((start / Math.max(1, bars.length - 1)) * (comp.values.length - 1));
        const winStartVal = comp.values[winStartIdx] || 100;
        for (let i = 0; i < count; i++) {
          const valIdx = comp.values.length === bars.length
            ? start + i
            : Math.round(((start + i) / Math.max(1, bars.length - 1)) * (comp.values.length - 1));
          const val = comp.values[valIdx];
          if (val !== null && val !== undefined && !isNaN(val)) {
            const implied = winStartBasePrice * (val / winStartVal);
            if (implied < minPrice) minPrice = implied;
            if (implied > maxPrice) maxPrice = implied;
          }
        }
      }
    }

    // Add padding to price range (scaled by yScaleFactor around midpoint)
    const priceRange = maxPrice - minPrice || 1;
    const midPrice = (minPrice + maxPrice) / 2;
    const halfSpan = (priceRange * 0.55) / Math.max(0.25, Math.min(4, yScaleFactor));
    const paddedMin = Math.max(0.01, midPrice - halfSpan);
    const paddedMax = midPrice + halfSpan;
    const fullPriceRange = paddedMax - paddedMin || 1;

    const priceToY = (p: number) => {
      return candleChartHeight - ((p - paddedMin) / fullPriceRange) * candleChartHeight + 10;
    };

    const yToPrice = (y: number) => {
      const norm = (candleChartHeight + 10 - y) / candleChartHeight;
      return paddedMin + norm * fullPriceRange;
    };

    const minSlots = 30;
    const effectiveSlots = Math.max(count, minSlots);
    const candleSlotWidth = chartWidth / effectiveSlots;
    const candleWidth = Math.min(24, Math.max(2, candleSlotWidth));
    const bodyWidth = Math.max(1, Math.min(18, candleWidth * 0.74));
    const xOffset = count < minSlots ? Math.max(0, chartWidth - count * candleSlotWidth - 10) : 0;

    // Grid lines (horizontal price lines) - TradingView Pro cross grid
    const priceSteps = 6;
    ctx.strokeStyle = "rgba(42, 46, 57, 0.45)"; // TV Pro subtle grid #2a2e39
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);

    for (let i = 0; i <= priceSteps; i++) {
      const p = paddedMin + (fullPriceRange * i) / priceSteps;
      const y = Math.round(priceToY(p)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(chartWidth, y);
      ctx.stroke();

      // Price scale text on right (crisp TradingView axis typography)
      ctx.fillStyle = "#787b86";
      ctx.font = '10px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(p.toFixed(2), chartWidth + 7, y + 3.5);
    }

    // Grid lines (vertical time lines) - TradingView Pro cross grid
    const timeStep = Math.max(1, Math.floor(count / 6));
    for (let i = 0; i < count; i += timeStep) {
      const x = Math.round(xOffset + i * candleSlotWidth + candleSlotWidth / 2) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 10);
      ctx.lineTo(x, chartHeight);
      ctx.stroke();

      // Time label on bottom axis
      const bar = visibleBars[i];
      if (bar) {
        const d = new Date(bar.t);
        let label = "";
        if (timeframe.includes("Min") || timeframe.includes("Hour")) {
          label = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        } else {
          label = d.toLocaleDateString([], { month: "short", day: "numeric", year: "2-digit" });
        }
        ctx.fillStyle = "#787b86";
        ctx.font = '10px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText(label, x, height - 6);
      }
    }
    ctx.setLineDash([]);

    // Right and Bottom Axis Separator borders (TradingView Pro solid borders)
    ctx.strokeStyle = "#2a2e39";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(chartWidth + 0.5, 0);
    ctx.lineTo(chartWidth + 0.5, height);
    ctx.moveTo(0, totalUsableHeight + 0.5);
    ctx.lineTo(chartWidth, totalUsableHeight + 0.5);
    ctx.stroke();

    // Draw Volume Bars (TradingView Pro semi-transparent bottom overlay)
    // Anchor volume bars to the bottom of the volume pane. Using the candle
    // boundary here leaves the pane's remaining height as dead space before
    // the date axis on taller chart layouts.
    const volBaseY = mainChartHeight - 4;
    const volHeightMax = Math.min(65, candleChartHeight * 0.25);

    for (let i = 0; i < count; i++) {
      const b = visibleBars[i];
      const x = Math.round(xOffset + i * candleSlotWidth + (candleSlotWidth - bodyWidth) / 2);
      const isBarUp = b.c >= b.o;
      const vHeight = maxVolume > 0 ? (b.v / maxVolume) * volHeightMax : 0;
      const vY = volBaseY - vHeight;

      ctx.fillStyle = isBarUp ? "rgba(8, 153, 129, 0.28)" : "rgba(242, 54, 69, 0.28)";
      ctx.fillRect(x, vY, bodyWidth, vHeight);
    }

    // Draw Overlay Channel Fills / Cloud (behind candlesticks)
    if (overlays && overlays.length > 0) {
      for (const o of overlays) {
        if (o.visible === false) continue;
        const color = o.color || '#3B82F6';
        const ind = String(o.indicator).toUpperCase();

        if (ind === 'BB' || ind === 'KELTNER' || ind === 'DONCHIAN') {
          const upper = o.series?.upper;
          const lower = o.series?.lower;
          if (upper && lower) {
            ctx.fillStyle = hexToRgba(color, 0.08);
            ctx.beginPath();
            let hasPoint = false;
            for (let i = 0; i < count; i++) {
              const u = upper[start + i];
              if (u !== null && u !== undefined && !isNaN(u)) {
                const x = xOffset + i * candleSlotWidth + candleSlotWidth / 2;
                const y = priceToY(u);
                if (!hasPoint) {
                  ctx.moveTo(x, y);
                  hasPoint = true;
                } else {
                  ctx.lineTo(x, y);
                }
              }
            }
            if (hasPoint) {
              for (let i = count - 1; i >= 0; i--) {
                const l = lower[start + i];
                if (l !== null && l !== undefined && !isNaN(l)) {
                  const x = xOffset + i * candleSlotWidth + candleSlotWidth / 2;
                  const y = priceToY(l);
                  ctx.lineTo(x, y);
                }
              }
              ctx.closePath();
              ctx.fill();
            }
          }
        } else if (ind === 'ICHIMOKU') {
          const spanA = o.series?.senkou_span_a;
          const spanB = o.series?.senkou_span_b;
          if (spanA && spanB) {
            for (let i = 0; i < count - 1; i++) {
              const a0 = spanA[start + i];
              const b0 = spanB[start + i];
              const a1 = spanA[start + i + 1];
              const b1 = spanB[start + i + 1];
              if (
                a0 !== null &&
                b0 !== null &&
                a1 !== null &&
                b1 !== null &&
                a0 !== undefined &&
                b0 !== undefined &&
                a1 !== undefined &&
                b1 !== undefined
              ) {
                const x0 = xOffset + i * candleSlotWidth + candleSlotWidth / 2;
                const x1 = xOffset + (i + 1) * candleSlotWidth + candleSlotWidth / 2;
                const yA0 = priceToY(a0);
                const yB0 = priceToY(b0);
                const yA1 = priceToY(a1);
                const yB1 = priceToY(b1);

                ctx.fillStyle = a0 >= b0 ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)';
                ctx.beginPath();
                ctx.moveTo(x0, yA0);
                ctx.lineTo(x1, yA1);
                ctx.lineTo(x1, yB1);
                ctx.lineTo(x0, yB0);
                ctx.closePath();
                ctx.fill();
              }
            }
          }
        }
      }
    }

    // Draw Candlesticks (Wick + Body) - TradingView Pro Calibrated Palette (#089981 Bull / #F23645 Bear)
    for (let i = 0; i < count; i++) {
      const b = visibleBars[i];
      const isBarUp = b.c >= b.o;
      const candleColor = isBarUp ? "#089981" : "#F23645";
      const wickColor = isBarUp ? "#089981" : "#F23645";

      const xCenter = Math.round(xOffset + i * candleSlotWidth + candleSlotWidth / 2);
      const xBody = Math.round(xOffset + i * candleSlotWidth + (candleSlotWidth - bodyWidth) / 2);

      const yHigh = Math.round(priceToY(b.h));
      const yLow = Math.round(priceToY(b.l));
      const yOpen = Math.round(priceToY(b.o));
      const yClose = Math.round(priceToY(b.c));

      const yTop = Math.min(yOpen, yClose);
      const bHeight = Math.max(1.5, Math.abs(yClose - yOpen));

      // Draw wick with precise crisp 1px stroke
      ctx.strokeStyle = wickColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(xCenter + 0.5, yHigh);
      ctx.lineTo(xCenter + 0.5, yTop);
      ctx.moveTo(xCenter + 0.5, yTop + bHeight);
      ctx.lineTo(xCenter + 0.5, yLow);
      ctx.stroke();

      // Draw solid body with crisp borders
      ctx.fillStyle = candleColor;
      ctx.fillRect(xBody, yTop, bodyWidth, bHeight);
    }

    // Draw Overlay Lines and Indicators (on top of candlesticks)
    if (overlays && overlays.length > 0) {
      for (const o of overlays) {
        if (o.visible === false) continue;
        const color = o.color || '#3B82F6';
        const ind = String(o.indicator).toUpperCase();

        if (ind === 'PSAR') {
          // Parabolic SAR dots
          const pts = o.values || o.series?.values;
          if (pts) {
            ctx.fillStyle = color;
            for (let i = 0; i < count; i++) {
              const v = pts[start + i];
              if (v !== null && v !== undefined && !isNaN(v)) {
                const x = xOffset + i * candleSlotWidth + candleSlotWidth / 2;
                const y = priceToY(v);
                ctx.beginPath();
                ctx.arc(x, y, 2.5, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }
        } else if (ind === 'BB' || ind === 'KELTNER' || ind === 'DONCHIAN') {
          // Multi-line bands
          const lines = [
            { key: 'middle', style: 'solid', width: 1.2, stroke: color },
            { key: 'upper', style: 'dashed', width: 1.0, stroke: color },
            { key: 'lower', style: 'dashed', width: 1.0, stroke: color },
          ];
          for (const line of lines) {
            const seriesData = o.series?.[line.key];
            if (!seriesData) continue;
            ctx.strokeStyle = line.stroke;
            ctx.lineWidth = line.width;
            if (line.style === 'dashed') {
              ctx.setLineDash([3, 3]);
            } else {
              ctx.setLineDash([]);
            }
            ctx.beginPath();
            let drawing = false;
            for (let i = 0; i < count; i++) {
              const v = seriesData[start + i];
              if (v !== null && v !== undefined && !isNaN(v)) {
                const x = xOffset + i * candleSlotWidth + candleSlotWidth / 2;
                const y = priceToY(v);
                if (!drawing) {
                  ctx.moveTo(x, y);
                  drawing = true;
                } else {
                  ctx.lineTo(x, y);
                }
              } else {
                drawing = false;
              }
            }
            ctx.stroke();
            ctx.setLineDash([]);
          }
        } else if (ind === 'ICHIMOKU') {
          // Ichimoku 5 lines
          const ichiLines = [
            { key: 'tenkan_sen', stroke: '#3B82F6', width: 1.2, dash: [] },
            { key: 'kijun_sen', stroke: '#EF4444', width: 1.4, dash: [] },
            { key: 'senkou_span_a', stroke: '#10B981', width: 1.0, dash: [4, 2] },
            { key: 'senkou_span_b', stroke: '#F59E0B', width: 1.0, dash: [4, 2] },
            { key: 'chikou_span', stroke: '#8B5CF6', width: 1.0, dash: [2, 2] },
          ];
          for (const line of ichiLines) {
            const seriesData = o.series?.[line.key];
            if (!seriesData) continue;
            ctx.strokeStyle = line.stroke;
            ctx.lineWidth = line.width;
            ctx.setLineDash(line.dash);
            ctx.beginPath();
            let drawing = false;
            for (let i = 0; i < count; i++) {
              const v = seriesData[start + i];
              if (v !== null && v !== undefined && !isNaN(v)) {
                const x = xOffset + i * candleSlotWidth + candleSlotWidth / 2;
                const y = priceToY(v);
                if (!drawing) {
                  ctx.moveTo(x, y);
                  drawing = true;
                } else {
                  ctx.lineTo(x, y);
                }
              } else {
                drawing = false;
              }
            }
            ctx.stroke();
            ctx.setLineDash([]);
          }
        } else {
          // Single-line overlay: SMA, EMA, WMA, DEMA, TEMA, VWAP, TYPICAL, MEDIAN
          const pts = o.values || o.series?.values;
          if (pts) {
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.5;
            ctx.setLineDash([]);
            ctx.beginPath();
            let drawing = false;
            for (let i = 0; i < count; i++) {
              const v = pts[start + i];
              if (v !== null && v !== undefined && !isNaN(v)) {
                const x = xOffset + i * candleSlotWidth + candleSlotWidth / 2;
                const y = priceToY(v);
                if (!drawing) {
                  ctx.moveTo(x, y);
                  drawing = true;
                } else {
                  ctx.lineTo(x, y);
                }
              } else {
                drawing = false;
              }
            }
            ctx.stroke();
          }
        }
      }
    }

    // Latest price dotted line (TradingView Pro calibrated line & live pill)
    const lastBar = visibleBars[visibleBars.length - 1];
    if (lastBar) {
      const latestY = Math.round(priceToY(lastBar.c));
      const lineUp = lastBar.c >= lastBar.o;
      const liveColor = lineUp ? "#089981" : "#F23645";
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = liveColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, latestY + 0.5);
      ctx.lineTo(chartWidth, latestY + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);

      // Latest price pill on right scale with rounded badge styling
      ctx.fillStyle = liveColor;
      const pillH = 18;
      const pillY = latestY - Math.round(pillH / 2);
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(chartWidth + 2, pillY, priceScaleWidth - 4, pillH, 3) : ctx.fillRect(chartWidth + 2, pillY, priceScaleWidth - 4, pillH);
      ctx.fill();

      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 10px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(lastBar.c.toFixed(2), chartWidth + priceScaleWidth / 2, latestY + 3.5);
    }

    // Price Alert Lines (right-click to add/remove)
    if (priceAlerts.length > 0) {
      for (const alert of priceAlerts) {
        if (alert.price < paddedMin || alert.price > paddedMax) continue;
        const ay = Math.round(priceToY(alert.price)) + 0.5;
        if (ay < 10 || ay > candleChartHeight + 10) continue;
        ctx.save();
        ctx.setLineDash([5, 4]);
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(0, ay);
        ctx.lineTo(chartWidth, ay);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#F59E0B';
        const pillH = 16;
        const pillY = ay - pillH / 2;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(chartWidth + 2, pillY, priceScaleWidth - 4, pillH, 3) : ctx.fillRect(chartWidth + 2, pillY, priceScaleWidth - 4, pillH);
        ctx.fill();
        ctx.fillStyle = '#0B0F17';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(alert.price.toFixed(2), chartWidth + priceScaleWidth / 2, ay + 3);
        ctx.restore();
      }
    }

    // Draw Crosshair (TradingView Pro sub-pixel dashed lines + rounded callout badges)
    if (crosshair && crosshair.x >= 0 && crosshair.x <= chartWidth && crosshair.y >= 0 && crosshair.y <= chartHeight) {
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = isDark ? "rgba(120, 123, 134, 0.6)" : "rgba(120, 123, 134, 0.45)";
      ctx.lineWidth = 1;

      const snapX = Math.round(crosshair.x) + 0.5;
      const snapY = Math.round(crosshair.y) + 0.5;

      // Vertical line
      ctx.beginPath();
      ctx.moveTo(snapX, 0);
      ctx.lineTo(snapX, chartHeight);
      ctx.stroke();

      // Horizontal line
      ctx.beginPath();
      ctx.moveTo(0, snapY);
      ctx.lineTo(chartWidth, snapY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Crosshair price tag (only rendered within candlestick price chart area)
      if (crosshair.y <= candleChartHeight + 10) {
        const crossPrice = yToPrice(crosshair.y);
        ctx.fillStyle = isDark ? "#2A2E39" : "#131722";
        const tagH = 18;
        const tagY = Math.round(crosshair.y - tagH / 2);
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(chartWidth + 2, tagY, priceScaleWidth - 4, tagH, 3) : ctx.fillRect(chartWidth + 2, tagY, priceScaleWidth - 4, tagH);
        ctx.fill();

        ctx.fillStyle = "#F0F3FA";
        ctx.font = "10px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(crossPrice.toFixed(2), chartWidth + priceScaleWidth / 2, tagY + 12.5);
      }

      // Crosshair time tag badge
      if (hoveredIdx !== null && visibleBars[hoveredIdx - start]) {
        const hoveredBar = visibleBars[hoveredIdx - start];
        const d = new Date(hoveredBar.t);
        const tagTime = d.toLocaleString([], {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
        ctx.fillStyle = isDark ? "#2A2E39" : "#131722";
        const badgeW = 96;
        const badgeX = Math.round(crosshair.x - badgeW / 2);
        const badgeY = height - 20;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(badgeX, badgeY, badgeW, 18, 3) : ctx.fillRect(badgeX, badgeY, badgeW, 18);
        ctx.fill();

        ctx.fillStyle = "#F0F3FA";
        ctx.font = "10px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(tagTime, crosshair.x, badgeY + 12.5);
      }
    }

    // -------------------------------------------------------------------------
    // ON-CANVAS OHLC LEGEND + INDICATOR VALUES (TradingView-style top-left)
    // -------------------------------------------------------------------------
    {
      const legendIdx = hoveredIdx !== null ? hoveredIdx : (bars.length > 0 ? bars.length - 1 : null);
      const legendBar = legendIdx !== null && bars[legendIdx] ? bars[legendIdx] : (bars.length > 0 ? bars[bars.length - 1] : null);

      if (legendBar) {
        const isLegendUp = legendBar.c >= legendBar.o;
        const legendColor = isLegendUp ? '#089981' : '#F23645';

        let lx = 10;
        let ly = 16;
        const lineH = 15;

        // Symbol · Timeframe — white/light
        ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#d1d4dc';
        const tfLabel = timeframe.replace('Min', 'm').replace('Hour', 'h').replace('Day', 'D').replace('Week', 'W').replace('Month', 'M');
        ctx.fillText(`${symbol} · ${tfLabel}`, lx, ly);
        ly += lineH;

        // O H L C Vol — colored by direction
        ctx.font = '10.5px -apple-system, BlinkMacSystemFont, "Trebuchet MS", sans-serif';
        ctx.fillStyle = '#787b86';
        const ohlcParts = [
          { label: 'O', val: legendBar.o.toFixed(2) },
          { label: 'H', val: legendBar.h.toFixed(2) },
          { label: 'L', val: legendBar.l.toFixed(2) },
          { label: 'C', val: legendBar.c.toFixed(2) },
          { label: 'Vol', val: (legendBar.v >= 1e6 ? (legendBar.v / 1e6).toFixed(2) + 'M' : legendBar.v >= 1e3 ? (legendBar.v / 1e3).toFixed(1) + 'K' : legendBar.v.toFixed(0)) },
        ];
        let ox = lx;
        for (const part of ohlcParts) {
          ctx.fillStyle = '#787b86';
          ctx.fillText(part.label + ' ', ox, ly);
          ox += ctx.measureText(part.label + ' ').width;
          ctx.fillStyle = legendColor;
          ctx.fillText(part.val + '  ', ox, ly);
          ox += ctx.measureText(part.val + '  ').width;
        }
        ly += lineH;

        // Indicator values (overlays)
        if (overlays && overlays.length > 0) {
          for (const ov of overlays) {
            if (ov.visible === false) continue;
            const color = ov.color || '#3B82F6';
            const lbl = ov.name || String(ov.indicator);
            let valStr = '';
            if (legendIdx !== null) {
              if (ov.values) {
                const v = ov.values[legendIdx];
                valStr = v !== null && v !== undefined && !isNaN(v) ? v.toFixed(2) : '–';
              } else if (ov.series) {
                const parts = Object.entries(ov.series).map(([k, line]) => {
                  const v = line[legendIdx];
                  return `${k.replace('_sen','').replace('senkou_','')}: ${v !== null && v !== undefined && !isNaN(Number(v)) ? Number(v).toFixed(2) : '–'}`;
                });
                valStr = parts.join('  ');
              }
            }
            // color dot
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(lx + 4, ly - 3.5, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif';
            ctx.fillStyle = '#787b86';
            ctx.fillText(`${lbl}  `, lx + 11, ly);
            const lw = ctx.measureText(`${lbl}  `).width;
            ctx.fillStyle = '#d1d4dc';
            ctx.fillText(valStr, lx + 11 + lw, ly);
            ly += lineH;
          }
        }
      }
    }

    // Draw Sub-Panes (RSI, MACD, Stochastic, ATR, ADX, OBV, CCI, Williams %R, MFI, CMF, etc.)
    if (activeSubpanes && activeSubpanes.length > 0) {
      activeSubpanes.forEach((sp, sIdx) => {
        const spTop = mainChartHeight + sIdx * subPaneHeight;
        const spBottom = spTop + subPaneHeight;
        const spInnerTop = spTop + 16;
        const spInnerBottom = spBottom - 6;
        const spInnerH = spInnerBottom - spInnerTop;

        // Sub-pane top border separator
        ctx.strokeStyle = inkA(0.12);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, spTop);
        ctx.lineTo(width, spTop);
        ctx.stroke();

        // Determine min and max for this sub-pane in visible range
        let minVal = Infinity;
        let maxVal = -Infinity;
        const ind = String(sp.indicator).toUpperCase();

        if (ind === 'RSI' || ind === 'STOCH' || ind === 'MFI') {
          minVal = 0;
          maxVal = 100;
        } else if (ind === 'WILLR') {
          minVal = -100;
          maxVal = 0;
        } else if (ind === 'CMF') {
          minVal = -0.5;
          maxVal = 0.5;
        } else if (ind === 'MACD') {
          let absMax = 0.5;
          for (let i = 0; i < count; i++) {
            const idx = start + i;
            for (const key of ['macd', 'signal', 'histogram']) {
              const v = sp.series?.[key]?.[idx];
              if (v !== null && v !== undefined && !isNaN(v)) {
                if (Math.abs(v) > absMax) absMax = Math.abs(v);
              }
            }
          }
          minVal = -absMax * 1.15;
          maxVal = absMax * 1.15;
        } else if (ind === 'ATR') {
          // ATR is strictly positive volatility
          minVal = 0;
          if (sp.values) {
            for (let i = 0; i < count; i++) {
              const v = sp.values[start + i];
              if (v !== null && v !== undefined && !isNaN(v)) {
                if (v > maxVal) maxVal = v;
              }
            }
          }
          maxVal = (maxVal > 0 ? maxVal : 1) * 1.15;
        } else if (ind === 'OBV') {
          // On-Balance Volume auto-scaling
          if (sp.values) {
            for (let i = 0; i < count; i++) {
              const v = sp.values[start + i];
              if (v !== null && v !== undefined && !isNaN(v)) {
                if (v < minVal) minVal = v;
                if (v > maxVal) maxVal = v;
              }
            }
          }
          const span = maxVal - minVal || 1000;
          minVal -= span * 0.05;
          maxVal += span * 0.05;
        } else {
          if (sp.values) {
            for (let i = 0; i < count; i++) {
              const v = sp.values[start + i];
              if (v !== null && v !== undefined && !isNaN(v)) {
                if (v < minVal) minVal = v;
                if (v > maxVal) maxVal = v;
              }
            }
          }
          if (sp.series) {
            for (const line of Object.values(sp.series)) {
              for (let i = 0; i < count; i++) {
                const v = line[start + i];
                if (v !== null && v !== undefined && !isNaN(v)) {
                  if (v < minVal) minVal = v;
                  if (v > maxVal) maxVal = v;
                }
              }
            }
          }
          if (!isFinite(minVal) || !isFinite(maxVal)) {
            minVal = 0;
            maxVal = 100;
          }
          const valRange = maxVal - minVal || 1;
          minVal = minVal - valRange * 0.08;
          maxVal = maxVal + valRange * 0.08;
        }

        const spRange = maxVal - minVal || 1;
        const spValueToY = (v: number) => {
          return spInnerBottom - ((v - minVal) / spRange) * spInnerH;
        };
        const spYToValue = (y: number) => {
          const norm = (spInnerBottom - y) / spInnerH;
          return minVal + norm * spRange;
        };

        // Reference lines
        const drawRefLine = (refVal: number, labelText?: string) => {
          if (refVal < minVal || refVal > maxVal) return;
          const refY = Math.round(spValueToY(refVal));
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = inkA(0.12);
          ctx.beginPath();
          ctx.moveTo(0, refY);
          ctx.lineTo(chartWidth, refY);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = inkA(0.4);
          ctx.font = '9px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(labelText || refVal.toFixed(0), chartWidth + 6, refY + 3);
        };

        if (ind === 'RSI') {
          drawRefLine(70);
          drawRefLine(30);
        } else if (ind === 'STOCH' || ind === 'MFI') {
          drawRefLine(80);
          drawRefLine(20);
        } else if (ind === 'WILLR') {
          drawRefLine(-20);
          drawRefLine(-80);
        } else if (ind === 'MACD' || ind === 'CMF' || ind === 'CCI') {
          drawRefLine(0);
        } else if (ind === 'ADX') {
          drawRefLine(25);
        }

        // Sub-pane top-left label
        const activeIdx = hoveredIdx !== null ? hoveredIdx : (bars.length > 0 ? bars.length - 1 : null);
        ctx.fillStyle = '#d1d4dc';
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'left';

        const label = sp.name || sp.indicator;
        let readout = label;
        if (activeIdx !== null) {
          if (sp.values) {
            const v = sp.values[activeIdx];
            readout += `: ${v !== null && v !== undefined ? v.toFixed(2) : '–'}`;
          } else if (sp.series) {
            const parts = Object.entries(sp.series).map(([k, line]) => {
              const v = line[activeIdx];
              return `${k}: ${v !== null && v !== undefined ? v.toFixed(2) : '–'}`;
            });
            readout += ` (${parts.join('  ')})`;
          }
        }
        ctx.fillText(readout, 8, spTop + 11);

        // Draw data elements
        if (ind === 'MACD') {
          // Histogram bars
          const hist = sp.series?.histogram;
          const zeroY = spValueToY(0);
          if (hist) {
            const absMax = Math.max(...(hist.slice(start, start + count).filter(v => v !== null && !isNaN(v as number)) as number[]).map(Math.abs), 0.001);
            for (let i = 0; i < count; i++) {
              const v = hist[start + i];
              if (v !== null && v !== undefined && !isNaN(v)) {
                const x = xOffset + i * candleSlotWidth + (candleSlotWidth - bodyWidth) / 2;
                const y = spValueToY(v);
                // Stronger bars are more opaque
                const intensity = Math.min(1, Math.abs(v) / absMax);
                const alpha = 0.35 + intensity * 0.5;
                ctx.fillStyle = v >= 0
                  ? `rgba(16, 185, 129, ${alpha.toFixed(2)})`
                  : `rgba(239, 68, 68, ${alpha.toFixed(2)})`;
                const bH = Math.max(1, Math.abs(y - zeroY));
                const top = Math.min(y, zeroY);
                ctx.fillRect(x, top, bodyWidth, bH);
              }
            }
          }
          // MACD and Signal lines
          const macdLines = [
            { key: 'macd', stroke: '#3B82F6', width: 1.4 },
            { key: 'signal', stroke: '#F59E0B', width: 1.4 },
          ];
          for (const line of macdLines) {
            const sData = sp.series?.[line.key];
            if (!sData) continue;
            ctx.strokeStyle = line.stroke;
            ctx.lineWidth = line.width;
            ctx.beginPath();
            let drawing = false;
            for (let i = 0; i < count; i++) {
              const v = sData[start + i];
              if (v !== null && v !== undefined && !isNaN(v)) {
                const x = xOffset + i * candleSlotWidth + candleSlotWidth / 2;
                const y = spValueToY(v);
                if (!drawing) {
                  ctx.moveTo(x, y);
                  drawing = true;
                } else {
                  ctx.lineTo(x, y);
                }
              } else {
                drawing = false;
              }
            }
            ctx.stroke();
          }
        } else if (ind === 'STOCH') {
          const stochLines = [
            { key: 'k', stroke: '#10B981', width: 1.4 },
            { key: 'd', stroke: '#F59E0B', width: 1.4 },
          ];
          for (const line of stochLines) {
            const sData = sp.series?.[line.key];
            if (!sData) continue;
            ctx.strokeStyle = line.stroke;
            ctx.lineWidth = line.width;
            ctx.beginPath();
            let drawing = false;
            for (let i = 0; i < count; i++) {
              const v = sData[start + i];
              if (v !== null && v !== undefined && !isNaN(v)) {
                const x = xOffset + i * candleSlotWidth + candleSlotWidth / 2;
                const y = spValueToY(v);
                if (!drawing) {
                  ctx.moveTo(x, y);
                  drawing = true;
                } else {
                  ctx.lineTo(x, y);
                }
              } else {
                drawing = false;
              }
            }
            ctx.stroke();
          }
        } else if (ind === 'ADX') {
          const adxLines = [
            { key: 'adx', stroke: '#F59E0B', width: 1.5 },
            { key: 'plus_di', stroke: '#10B981', width: 1.2 },
            { key: 'minus_di', stroke: '#EF4444', width: 1.2 },
          ];
          for (const line of adxLines) {
            const sData = sp.series?.[line.key];
            if (!sData) continue;
            ctx.strokeStyle = line.stroke;
            ctx.lineWidth = line.width;
            ctx.beginPath();
            let drawing = false;
            for (let i = 0; i < count; i++) {
              const v = sData[start + i];
              if (v !== null && v !== undefined && !isNaN(v)) {
                const x = xOffset + i * candleSlotWidth + candleSlotWidth / 2;
                const y = spValueToY(v);
                if (!drawing) {
                  ctx.moveTo(x, y);
                  drawing = true;
                } else {
                  ctx.lineTo(x, y);
                }
              } else {
                drawing = false;
              }
            }
            ctx.stroke();
          }
        } else {
          // Single-line sub-pane (RSI, ATR, OBV, CCI, WILLR, CMF, MOM, ROC, MFI, STDDEV)
          const pts = sp.values || sp.series?.values;
          if (pts) {
            const lineColor = sp.color || '#8B5CF6';

            // Collect valid points for path and gradient fill
            const ptCoords: { x: number; y: number }[] = [];
            for (let i = 0; i < count; i++) {
              const v = pts[start + i];
              if (v !== null && v !== undefined && !isNaN(v)) {
                ptCoords.push({
                  x: xOffset + i * candleSlotWidth + candleSlotWidth / 2,
                  y: spValueToY(v),
                });
              } else {
                ptCoords.push({ x: -1, y: -1 }); // gap marker
              }
            }

            // RSI-style gradient fill: overbought (red tint) + oversold (green tint)
            if (ind === 'RSI' || ind === 'STOCH' || ind === 'MFI') {
              const obVal = ind === 'RSI' ? 70 : 80;
              const osVal = ind === 'RSI' ? 30 : 20;
              const obY = spValueToY(obVal);
              const osY = spValueToY(osVal);

              // Overbought zone fill (above 70/80)
              const gradOB = ctx.createLinearGradient(0, spInnerTop, 0, obY);
              gradOB.addColorStop(0, 'rgba(239,68,68,0.18)');
              gradOB.addColorStop(1, 'rgba(239,68,68,0.04)');
              ctx.fillStyle = gradOB;
              ctx.fillRect(0, spInnerTop, chartWidth, Math.max(0, obY - spInnerTop));

              // Oversold zone fill (below 30/20)
              const gradOS = ctx.createLinearGradient(0, osY, 0, spInnerBottom);
              gradOS.addColorStop(0, 'rgba(16,185,129,0.04)');
              gradOS.addColorStop(1, 'rgba(16,185,129,0.18)');
              ctx.fillStyle = gradOS;
              ctx.fillRect(0, osY, chartWidth, Math.max(0, spInnerBottom - osY));
            }

            // Draw the main line
            ctx.strokeStyle = lineColor;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            let drawing = false;
            for (const pt of ptCoords) {
              if (pt.x < 0) { drawing = false; continue; }
              if (!drawing) { ctx.moveTo(pt.x, pt.y); drawing = true; }
              else { ctx.lineTo(pt.x, pt.y); }
            }
            ctx.stroke();

            // RSI line fill (gradient under the line toward mid)
            if ((ind === 'RSI' || ind === 'MFI') && ptCoords.length > 1) {
              const midY = spValueToY(50);
              // Build path segments
              let segStart = -1;
              const drawFillSegment = (from: number, to: number) => {
                const validPts = ptCoords.slice(from, to + 1).filter(p => p.x >= 0);
                if (validPts.length < 2) return;
                const grad = ctx.createLinearGradient(0, spInnerTop, 0, spInnerBottom);
                grad.addColorStop(0, `${lineColor}22`);
                grad.addColorStop(0.5, `${lineColor}09`);
                grad.addColorStop(1, `${lineColor}00`);
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.moveTo(validPts[0].x, midY);
                for (const p of validPts) ctx.lineTo(p.x, p.y);
                ctx.lineTo(validPts[validPts.length - 1].x, midY);
                ctx.closePath();
                ctx.fill();
              };
              for (let i = 0; i < ptCoords.length; i++) {
                if (ptCoords[i].x >= 0) {
                  if (segStart < 0) segStart = i;
                } else {
                  if (segStart >= 0) { drawFillSegment(segStart, i - 1); segStart = -1; }
                }
              }
              if (segStart >= 0) drawFillSegment(segStart, ptCoords.length - 1);
            }
          }
        }

        // Sub-pane right Y-axis ticks (3 ticks: min, mid, max)
        {
          const tickCount = 3;
          for (let t = 0; t < tickCount; t++) {
            const frac = t / (tickCount - 1);
            const tickVal = minVal + frac * spRange;
            const tickY = Math.round(spValueToY(tickVal));
            if (tickY < spTop || tickY > spBottom) continue;
            ctx.fillStyle = inkA(0.35);
            ctx.font = '9px monospace';
            ctx.textAlign = 'left';
            const label = Math.abs(tickVal) >= 1000
              ? tickVal.toFixed(0)
              : Math.abs(tickVal) >= 10
                ? tickVal.toFixed(1)
                : tickVal.toFixed(2);
            ctx.fillText(label, chartWidth + 5, tickY + 3);
          }
        }

        // Sub-pane crosshair readout on right scale
        if (crosshair && crosshair.y >= spTop && crosshair.y <= spBottom) {
          const spYVal = spYToValue(crosshair.y);
          ctx.fillStyle = inkSolid;
          ctx.fillRect(chartWidth + 1, crosshair.y - 9, priceScaleWidth - 2, 18);
          ctx.fillStyle = panelBg;
          ctx.font = '10px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(spYVal.toFixed(2), chartWidth + priceScaleWidth / 2, crosshair.y + 3.5);
        }
      });
    }

    // -------------------------------------------------------------------------
    // M36: Render Symbol Comparisons (rebased to 100 on first bar of full dataset)
    // -------------------------------------------------------------------------
    if (effectiveComps && effectiveComps.length > 0) {
      for (const comp of effectiveComps) {
        if (!comp.values || comp.values.length === 0) continue;
        const winStartBasePrice = bars[start]?.c || chartBasePrice;
        const winStartIdx = comp.values.length === bars.length
          ? start
          : Math.round((start / Math.max(1, bars.length - 1)) * (comp.values.length - 1));
        const winStartVal = comp.values[winStartIdx] || 100;
        const compColor = comp.color || '#9C27B0';
        ctx.strokeStyle = compColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        let hasPoint = false;
        let lastPt: { x: number; y: number; val: number } | null = null;
        for (let i = 0; i < count; i++) {
          const valIdx = comp.values.length === bars.length
            ? start + i
            : Math.round(((start + i) / Math.max(1, bars.length - 1)) * (comp.values.length - 1));
          const val = comp.values[valIdx];
          if (val === null || val === undefined || isNaN(val)) {
            hasPoint = false;
            continue;
          }
          const relVal = (val / winStartVal) * 100;
          const impliedPrice = winStartBasePrice * (relVal / 100);
          const cx = xOffset + i * candleSlotWidth + candleSlotWidth / 2;
          const cy = priceToY(impliedPrice);
          lastPt = { x: cx, y: cy, val: relVal };
          if (!hasPoint) {
            ctx.moveTo(cx, cy);
            hasPoint = true;
          } else {
            ctx.lineTo(cx, cy);
          }
        }
        ctx.stroke();

        // Render right-side price pill on price scale for active comparison
        if (lastPt) {
          const retPct = lastPt.val - 100;
          const sign = retPct >= 0 ? '+' : '';
          const pillText = `${comp.symbol} ${sign}${retPct.toFixed(1)}%`;
          ctx.font = 'bold 9px monospace';
          const txtW = ctx.measureText(pillText).width;
          const pillW = Math.max(priceScaleWidth - 4, txtW + 8);
          const pillX = Math.min(chartWidth + 2, chartWidth + priceScaleWidth - pillW - 2);
          const pillH = 16;
          const pillY = Math.max(10, Math.min(10 + candleChartHeight - pillH, lastPt.y - pillH / 2));
          ctx.fillStyle = compColor;
          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, 3);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.fillText(pillText, pillX + pillW / 2, pillY + 11.5);
        }
      }
    }

    // -------------------------------------------------------------------------
    // M36: Render Chart Drawings (Trendline, Horizontal Level, Fibonacci, Text)
    // -------------------------------------------------------------------------
    const getYForPrice = (p: number) => {
      const norm = (p - minPrice) / (priceRange || 1);
      return 10 + candleChartHeight - norm * candleChartHeight;
    };

    const getXForTime = (timeOrTs: number) => {
      if (bars.length === 0) return 0;
      const t = timeOrTs > 1e12 ? timeOrTs : timeOrTs * 1000;
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < bars.length; i++) {
        const barTime = typeof bars[i].t === 'string' ? new Date(bars[i].t).getTime() : Number(bars[i].t);
        const diff = Math.abs(barTime - t);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      const localIdx = bestIdx - start;
      return xOffset + localIdx * candleSlotWidth + candleSlotWidth / 2;
    };

    const allDrawingsToDraw = [...localDrawings];
    if (inProgressDrawing && crosshair) {
      const livePrice = minPrice + ((10 + candleChartHeight - crosshair.y) / candleChartHeight) * priceRange;
      const liveLocalIdx = Math.floor((crosshair.x - xOffset) / candleSlotWidth);
      const liveActualIdx = Math.min(bars.length - 1, Math.max(0, start + Math.max(0, liveLocalIdx)));
      const liveTime = typeof bars[liveActualIdx]?.t === 'string'
        ? new Date(bars[liveActualIdx].t).getTime()
        : Number(bars[liveActualIdx]?.t || Date.now());

      allDrawingsToDraw.push({
        id: '__in_progress__',
        tool: inProgressDrawing.tool,
        points: [inProgressDrawing.points[0], { time: liveTime, price: livePrice }],
        style: inProgressDrawing.style,
      });
    }

    for (const d of allDrawingsToDraw) {
      const isSelected = d.id === selectedDrawingId;
      const drawColor = d.style?.color || '#2962FF';
      const drawWidth = d.style?.lineWidth || 2;

      if (d.tool === 'trendline' && d.points.length >= 2) {
        const x1 = getXForTime(d.points[0].time || d.points[0].ts_ns || 0);
        const y1 = getYForPrice(d.points[0].price || 0);
        const x2 = getXForTime(d.points[1].time || d.points[1].ts_ns || 0);
        const y2 = getYForPrice(d.points[1].price || 0);

        ctx.strokeStyle = drawColor;
        ctx.lineWidth = drawWidth;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        if (isSelected) {
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = drawColor;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x1, y1, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.arc(x2, y2, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      } else if (d.tool === 'horizontal_level' && d.points.length >= 1) {
        const priceVal = d.points[0].price || 0;
        const y = getYForPrice(priceVal);

        ctx.strokeStyle = drawColor;
        ctx.lineWidth = isSelected ? drawWidth + 1 : drawWidth;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(chartWidth, y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Right scale badge
        ctx.fillStyle = drawColor;
        ctx.fillRect(chartWidth + 1, y - 8, priceScaleWidth - 2, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(formatCurrency(priceVal), chartWidth + priceScaleWidth / 2, y + 3.5);
      } else if (d.tool === 'fibonacci' && d.points.length >= 2) {
        const p1 = d.points[0].price || 0;
        const p2 = d.points[1].price || 0;
        const pDiff = p2 - p1;

        for (const lvl of FIBONACCI_LEVELS) {
          const pLvl = p1 + lvl.ratio * pDiff;
          const yLvl = getYForPrice(pLvl);

          ctx.strokeStyle = lvl.color;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, yLvl);
          ctx.lineTo(chartWidth, yLvl);
          ctx.stroke();

          ctx.fillStyle = lvl.color;
          ctx.font = '10px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`${lvl.label} ($${pLvl.toFixed(2)})`, 10, yLvl - 3);
        }
      } else if (d.tool === 'text' && d.points.length >= 1) {
        const p = d.points[0];
        const tx = getXForTime(p.time || p.ts_ns || 0);
        const ty = getYForPrice(p.price || 0);
        const textStr = d.style?.text || 'Note';

        ctx.font = '12px sans-serif';
        const textMetrics = ctx.measureText(textStr);
        const padding = 6;
        const boxW = textMetrics.width + padding * 2;
        const boxH = 22;

        ctx.fillStyle = panelBg;
        ctx.strokeStyle = drawColor;
        ctx.lineWidth = isSelected ? 2 : 1;
        ctx.fillRect(tx, ty - boxH / 2, boxW, boxH);
        ctx.strokeRect(tx, ty - boxH / 2, boxW, boxH);

        ctx.fillStyle = inkSolid;
        ctx.textAlign = 'left';
        ctx.fillText(textStr, tx + padding, ty + 4);
      } else if (d.tool === 'vertical_line' && d.points.length >= 1) {
        const tVal = d.points[0].time || d.points[0].ts_ns || 0;
        const vx = getXForTime(tVal);
        ctx.strokeStyle = drawColor;
        ctx.lineWidth = isSelected ? drawWidth + 1 : drawWidth;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(vx, 0);
        ctx.lineTo(vx, chartHeight);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (d.tool === 'parallel_channel' && d.points.length >= 2) {
        const x1 = getXForTime(d.points[0].time || d.points[0].ts_ns || 0);
        const y1 = getYForPrice(d.points[0].price || 0);
        const x2 = getXForTime(d.points[1].time || d.points[1].ts_ns || 0);
        const y2 = getYForPrice(d.points[1].price || 0);
        const offsetPx = 42;

        ctx.fillStyle = `${drawColor}18`;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x2, y2 - offsetPx);
        ctx.lineTo(x1, y1 - offsetPx);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = drawColor;
        ctx.lineWidth = drawWidth;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.moveTo(x1, y1 - offsetPx);
        ctx.lineTo(x2, y2 - offsetPx);
        ctx.stroke();
      } else if (d.tool === 'measure' && d.points.length >= 2) {
        const toMs = (t: number) => (t > 1e15 ? t / 1e6 : t < 1e12 ? t * 1000 : t);
        const t1 = toMs(d.points[0].time || d.points[0].ts_ns || 0);
        const t2 = toMs(d.points[1].time || d.points[1].ts_ns || 0);
        const rawP1 = d.points[0].price || 0;
        const rawP2 = d.points[1].price || 0;
        const nearestIdx = (targetMs: number) => {
          let best = 0;
          let bestDiff = Infinity;
          for (let i = 0; i < bars.length; i++) {
            const diff = Math.abs(bars[i].t - targetMs);
            if (diff < bestDiff) {
              bestDiff = diff;
              best = i;
            }
          }
          return best;
        };
        const idx1 = bars.length > 0 ? nearestIdx(t1) : -1;
        const idx2 = bars.length > 0 ? nearestIdx(t2) : -1;
        const b1 = idx1 >= 0 ? bars[idx1] : undefined;
        const b2 = idx2 >= 0 ? bars[idx2] : undefined;
        const snapHL = (b: typeof b1, p: number) =>
          b ? (Math.abs(p - b.h) <= Math.abs(p - b.l) ? b.h : b.l) : p;
        const p1 = snapHL(b1, rawP1);
        const p2 = snapHL(b2, rawP2);
        const x1 = getXForTime(d.points[0].time || d.points[0].ts_ns || 0);
        const y1 = getYForPrice(p1);
        const x2 = getXForTime(d.points[1].time || d.points[1].ts_ns || 0);
        const y2 = getYForPrice(p2);

        const isUp = p2 >= p1;
        const boxColor = isUp ? '#089981' : '#F23645';
        ctx.strokeStyle = boxColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        ctx.fillStyle = boxColor;
        for (const [px, py] of [[x1, y1], [x2, y2]]) {
          ctx.beginPath();
          ctx.arc(px, py, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }

        const delta = p2 - p1;
        const pct = p1 !== 0 ? (delta / p1) * 100 : 0;
        const barCount = idx1 >= 0 && idx2 >= 0 ? Math.abs(idx2 - idx1) + 1 : 0;
        const label = `${delta >= 0 ? '+' : ''}${delta.toFixed(2)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)${barCount > 0 ? ` · ${barCount} bars` : ''}`;
        ctx.font = 'bold 10.5px monospace';
        const tw = ctx.measureText(label).width + 12;
        const lx = Math.min(Math.max(8, (x1 + x2) / 2 - tw / 2), chartWidth - tw - 8);
        const ly = isUp ? Math.min(y1, y2) - 24 : Math.max(y1, y2) + 6;
        ctx.fillStyle = boxColor;
        ctx.fillRect(lx, Math.max(6, ly), tw, 18);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.fillText(label, lx + tw / 2, Math.max(6, ly) + 12.5);
      } else if ((d.tool === 'long_position' || d.tool === 'short_position') && d.points.length >= 2) {
        const isLong = d.tool === 'long_position';
        const x1 = getXForTime(d.points[0].time || d.points[0].ts_ns || 0);
        const x2 = getXForTime(d.points[1].time || d.points[1].ts_ns || 0);
        const entry = d.points[0].price || 0;
        const target = d.points[1].price || 0;
        const defaultRisk = Math.abs(target - entry) * 0.5 || entry * 0.02;
        const stop = d.points[2]?.price ?? (isLong ? entry - defaultRisk : entry + defaultRisk);
        const risk = Math.abs(entry - stop) || entry * 0.02;

        const yEntry = getYForPrice(entry);
        const yTarget = getYForPrice(target);
        const yStop = getYForPrice(stop);
        const leftX = Math.min(x1, x2);
        const boxW = Math.max(120, Math.abs(x2 - x1));

        // Profit zone
        ctx.fillStyle = 'rgba(8, 153, 129, 0.20)';
        ctx.fillRect(leftX, Math.min(yEntry, yTarget), boxW, Math.abs(yTarget - yEntry));
        // Stop-loss zone
        ctx.fillStyle = 'rgba(242, 54, 69, 0.20)';
        ctx.fillRect(leftX, Math.min(yEntry, yStop), boxW, Math.abs(yStop - yEntry));

        ctx.strokeStyle = '#d1d4dc';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(leftX, yEntry);
        ctx.lineTo(leftX + boxW, yEntry);
        ctx.stroke();

        const targetPct = entry > 0 ? ((target - entry) / entry) * 100 : 0;
        const stopPct = entry > 0 ? ((stop - entry) / entry) * 100 : 0;
        ctx.font = '10px monospace';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#089981';
        ctx.fillText(
          `TP ${targetPct >= 0 ? '+' : ''}${targetPct.toFixed(1)}% (${target.toFixed(2)})`,
          leftX + 6,
          isLong ? Math.min(yEntry, yTarget) + 12 : Math.max(yEntry, yTarget) - 5
        );
        ctx.fillStyle = '#f23645';
        ctx.fillText(
          `SL ${stopPct >= 0 ? '+' : ''}${stopPct.toFixed(1)}% (${stop.toFixed(2)})`,
          leftX + 6,
          isLong ? Math.max(yEntry, yStop) - 5 : Math.min(yEntry, yStop) + 12
        );

        const rr = risk > 0 ? Math.abs(target - entry) / risk : 2;
        const rrLabel = `${isLong ? 'LONG' : 'SHORT'} R:R 1:${rr.toFixed(1)}`;
        ctx.font = 'bold 10px monospace';
        ctx.fillStyle = '#1e222d';
        ctx.fillRect(leftX + 4, yEntry - 18, ctx.measureText(rrLabel).width + 10, 15);
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.fillText(rrLabel, leftX + 9, yEntry - 7);

        // Drag handles on TP, Entry, SL edges
        const hx = leftX + boxW / 2;
        for (const [hy, col] of [
          [yTarget, '#089981'],
          [yEntry, '#d1d4dc'],
          [yStop, '#f23645'],
        ] as const) {
          ctx.beginPath();
          ctx.arc(hx, hy, 4, 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = '#131722';
          ctx.stroke();
        }
      }
    }

    // Scale border separators
    ctx.strokeStyle = inkA(0.1);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(chartWidth, 0);
    ctx.lineTo(chartWidth, height);
    ctx.moveTo(0, chartHeight);
    ctx.lineTo(width, chartHeight);
    ctx.stroke();

    // Spectra watermark (bottom-right of canvas, like TradingView logo)
    {
      const wmText = 'SpectraLabs';
      ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = 'rgba(120, 123, 134, 0.22)';
      ctx.textAlign = 'right';
      ctx.fillText(wmText, chartWidth - 10, mainChartHeight - 10);
    }

    ctx.restore();
  }, [
    bars,
    viewWindow,
    crosshair,
    hoveredIdx,
    loading,
    symbol,
    timeframe,
    plotSize,
    theme,
    effectiveOverlays,
    effectiveSubpanes,
    yScaleFactor,
    priceAlerts,
    localDrawings,
    inProgressDrawing,
    selectedDrawingId,
    comparisons,
    localComparisons,
  ]);

  // Drawing tool click handler
  const handleCanvasClickForDrawing = useCallback(
    (x: number, y: number) => {
      if (bars.length === 0 || !activeDrawingTool) return false;

      const { start, end } = viewWindow;
      const visibleBars = bars.slice(start, end + 1);
      let minP = Infinity;
      let maxP = -Infinity;
      for (const b of visibleBars) {
        if (b.l < minP) minP = b.l;
        if (b.h > maxP) maxP = b.h;
      }
      const rawRange = maxP - minP || 1;
      minP -= rawRange * priceScalePadding;
      maxP += rawRange * priceScalePadding;
      const pRange = maxP - minP || 1;
      const priceScaleWidth = 65;
      const timeScaleHeight = 24;
      const container = plotRef.current;
      const rect = container?.getBoundingClientRect();
      const height = Math.floor(rect?.height || plotSize.h || 360);
      const subCount = (effectiveSubpanes || []).filter((s) => s.visible !== false).length;
      const totalUsableHeight = height - timeScaleHeight;
      const subPaneHeight =
        subCount > 0 ? Math.min(110, Math.max(65, Math.floor((totalUsableHeight * 0.45) / subCount))) : 0;
      const mainChartHeight = totalUsableHeight - subCount * subPaneHeight;
      const volumeHeight = Math.floor(mainChartHeight * 0.18);
      const candleChartHeight = mainChartHeight - volumeHeight - 10;
      const chartWidth = (rect?.width || plotSize.w || 600) - priceScaleWidth;

      if (x > chartWidth || y > mainChartHeight) return false;

      const count = end - start + 1;
      const minSlots = 30;
      const effectiveSlots = Math.max(count, minSlots);
      const candleSlotWidth = chartWidth / effectiveSlots;
      const xOffset = count < minSlots ? Math.max(0, chartWidth - count * candleSlotWidth - 10) : 0;
      const localIdx = Math.floor((x - xOffset) / candleSlotWidth);
      const actualIdx = Math.min(bars.length - 1, Math.max(0, start + Math.max(0, localIdx)));
      const clickedTime =
        typeof bars[actualIdx]?.t === 'string'
          ? new Date(bars[actualIdx].t).getTime()
          : Number(bars[actualIdx]?.t || Date.now());
      let clickedPrice = minP + ((10 + candleChartHeight - y) / candleChartHeight) * pRange;
      // Magnet snap to nearest candle OHLC within ~8px
      const snapBar = bars[actualIdx];
      if (snapBar) {
        const ohlc = [snapBar.o, snapBar.h, snapBar.l, snapBar.c];
        let bestDistPx = 8;
        for (const pVal of ohlc) {
          const pY = 10 + candleChartHeight - ((pVal - minP) / pRange) * candleChartHeight;
          const dist = Math.abs(pY - y);
          if (dist <= bestDistPx) {
            bestDistPx = dist;
            clickedPrice = pVal;
          }
        }
      }

      if (activeDrawingTool === 'vertical_line') {
        const newD: ChartDrawing = {
          id: `draw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tool: 'vertical_line',
          points: [{ time: clickedTime, price: clickedPrice }],
          style: { color: drawingColor, lineWidth: 1.5 },
        };
        pushToUndo([...localDrawings, newD]);
        onSaveDrawing?.(newD);
        return true;
      } else if (
        activeDrawingTool === 'long_position' ||
        activeDrawingTool === 'short_position'
      ) {
        const isLong = activeDrawingTool === 'long_position';
        const targetPrice = isLong ? clickedPrice * 1.04 : clickedPrice * 0.96;
        const stopPrice = isLong ? clickedPrice * 0.98 : clickedPrice * 1.02;
        const newD: ChartDrawing = {
          id: `draw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tool: activeDrawingTool,
          points: [
            { time: clickedTime, price: clickedPrice },
            { time: clickedTime, price: targetPrice },
            { time: clickedTime, price: stopPrice },
          ],
          style: { color: drawingColor, lineWidth: 2 },
        };
        pushToUndo([...localDrawings, newD]);
        onSaveDrawing?.(newD);
        setActiveDrawingTool(null);
        return true;
      } else if (
        activeDrawingTool === 'parallel_channel' ||
        activeDrawingTool === 'measure'
      ) {
        if (!inProgressDrawing) {
          setInProgressDrawing({
            tool: activeDrawingTool,
            points: [{ time: clickedTime, price: clickedPrice }],
            style: { color: drawingColor, lineWidth: 2 },
          });
        } else {
          const pt1 = inProgressDrawing.points[0];
          const newD: ChartDrawing = {
            id: `draw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            tool: activeDrawingTool,
            points: [pt1, { time: clickedTime, price: clickedPrice }],
            style: { color: drawingColor, lineWidth: 2 },
          };
          pushToUndo([...localDrawings, newD]);
          onSaveDrawing?.(newD);
          setInProgressDrawing(null);
        }
        return true;
      } else if (activeDrawingTool === 'trendline') {
        if (!inProgressDrawing) {
          setInProgressDrawing({
            tool: 'trendline',
            points: [{ time: clickedTime, price: clickedPrice }],
            style: { color: drawingColor, lineWidth: 2 },
          });
        } else {
          const pt1 = inProgressDrawing.points[0];
          const newD: ChartDrawing = {
            id: `draw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            tool: 'trendline',
            points: [pt1, { time: clickedTime, price: clickedPrice }],
            style: { color: drawingColor, lineWidth: 2 },
          };
          pushToUndo([...localDrawings, newD]);
          onSaveDrawing?.(newD);
          setInProgressDrawing(null);
        }
        return true;
      } else if (activeDrawingTool === 'horizontal_level') {
        const newD: ChartDrawing = {
          id: `draw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tool: 'horizontal_level',
          points: [{ time: clickedTime, price: clickedPrice }],
          style: { color: drawingColor, lineWidth: 1.5 },
        };
        pushToUndo([...localDrawings, newD]);
        onSaveDrawing?.(newD);
        return true;
      } else if (activeDrawingTool === 'fibonacci') {
        if (!inProgressDrawing) {
          setInProgressDrawing({
            tool: 'fibonacci',
            points: [{ time: clickedTime, price: clickedPrice }],
            style: { color: drawingColor, lineWidth: 1.5 },
          });
        } else {
          const pt1 = inProgressDrawing.points[0];
          const newD: ChartDrawing = {
            id: `draw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            tool: 'fibonacci',
            points: [pt1, { time: clickedTime, price: clickedPrice }],
            style: { color: drawingColor, lineWidth: 1.5 },
          };
          pushToUndo([...localDrawings, newD]);
          onSaveDrawing?.(newD);
          setInProgressDrawing(null);
        }
        return true;
      } else if (activeDrawingTool === 'text') {
        const textVal = 'Key Level';
        const newD: ChartDrawing = {
          id: `draw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tool: 'text',
          points: [{ time: clickedTime, price: clickedPrice }],
          style: { color: drawingColor, text: textVal, fontSize: 12 },
        };
        pushToUndo([...localDrawings, newD]);
        onSaveDrawing?.(newD);
        return true;
      } else if (activeDrawingTool === 'select') {
        let hitId: string | null = null;
        for (let i = localDrawings.length - 1; i >= 0; i--) {
          const d = localDrawings[i];
          if (d.tool === 'horizontal_level' && d.points.length >= 1) {
            const dy = 10 + candleChartHeight - (((d.points[0].price || 0) - minP) / pRange) * candleChartHeight;
            if (Math.abs(y - dy) < 12) {
              hitId = d.id;
              break;
            }
          } else if (
            d.tool === 'trendline' ||
            d.tool === 'fibonacci' ||
            d.tool === 'text' ||
            d.tool === 'vertical_line' ||
            d.tool === 'parallel_channel' ||
            d.tool === 'measure' ||
            d.tool === 'long_position' ||
            d.tool === 'short_position'
          ) {
            hitId = d.id;
            break;
          }
        }
        setSelectedDrawingId(hitId);
        return true;
      }
      return false;
    },
    [
      bars,
      activeDrawingTool,
      viewWindow,
      effectiveSubpanes,
      plotSize,
      drawingColor,
      inProgressDrawing,
      pushToUndo,
      localDrawings,
      onSaveDrawing,
    ]
  );

  // Keyboard shortcut listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'Escape') {
        setInProgressDrawing(null);
        setSelectedDrawingId(null);
        setActiveDrawingTool(null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedDrawingId) {
          handleDeleteSelected();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        handleRedo();
      } else if (e.key.toLowerCase() === 'v') {
        setActiveDrawingTool('select');
      } else if (e.key.toLowerCase() === 't') {
        setActiveDrawingTool('trendline');
      } else if (e.key.toLowerCase() === 'h') {
        setActiveDrawingTool('horizontal_level');
      } else if (e.key.toLowerCase() === 'f') {
        setActiveDrawingTool('fibonacci');
      } else if (e.key.toLowerCase() === 'a') {
        setActiveDrawingTool('text');
      } else if (e.key.toLowerCase() === 'l') {
        setActiveDrawingTool('vertical_line');
      } else if (e.key.toLowerCase() === 'c') {
        setActiveDrawingTool('parallel_channel');
      } else if (e.key.toLowerCase() === 'm') {
        setActiveDrawingTool('measure');
      } else if (e.key.toLowerCase() === 'b') {
        setActiveDrawingTool('long_position');
      } else if (e.key.toLowerCase() === 's') {
        setActiveDrawingTool('short_position');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDrawingId, handleDeleteSelected, handleUndo, handleRedo]);

  // Mouse interaction handlers
  const rrDragRef = useRef<{ id: string; role: 'entry' | 'target' | 'stop' } | null>(null);

  const getChartPriceBounds = (rect: DOMRect) => {
    const chartWidth = rect.width - 65;
    const chartHeight = rect.height - 28;
    const { start, end } = viewWindow;
    const visibleBars = bars.slice(start, end + 1);
    let minP = Infinity;
    let maxP = -Infinity;
    for (const b of visibleBars) {
      if (b.l < minP) minP = b.l;
      if (b.h > maxP) maxP = b.h;
    }
    const pad = (maxP - minP) * 0.08 || 1;
    const center = (maxP + minP) / 2;
    const halfSpan = ((maxP - minP) / 2 + pad) / yScaleFactor;
    minP = center - halfSpan;
    maxP = center + halfSpan;
    const priceToY = (p: number) => 20 + ((maxP - p) / (maxP - minP || 1)) * (chartHeight - 40);
    const yToPrice = (py: number) => maxP - ((py - 20) / (chartHeight - 40)) * (maxP - minP || 1);
    const count = end - start + 1;
    const minSlots = 30;
    const effectiveSlots = Math.max(count, minSlots);
    const candleSlotWidth = chartWidth / effectiveSlots;
    const xOffset = count < minSlots ? Math.max(0, chartWidth - count * candleSlotWidth - 10) : 0;
    const timeToX = (t: number) => {
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < bars.length; i++) {
        const bt = typeof bars[i].t === 'number' ? bars[i].t : new Date(bars[i].t).getTime();
        const diff = Math.abs(Number(bt) - t);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      return xOffset + (bestIdx - start + 0.5) * candleSlotWidth;
    };
    return { priceToY, yToPrice, timeToX };
  };

  const hitTestRRHandle = (x: number, y: number, rect: DOMRect): { id: string; role: 'entry' | 'target' | 'stop' } | null => {
    if (bars.length === 0) return null;
    const { priceToY, timeToX } = getChartPriceBounds(rect);
    for (let i = localDrawings.length - 1; i >= 0; i--) {
      const d = localDrawings[i];
      if ((d.tool !== 'long_position' && d.tool !== 'short_position') || d.points.length < 2) continue;
      const isLong = d.tool === 'long_position';
      const x1 = timeToX(d.points[0].time || d.points[0].ts_ns || 0);
      const x2 = timeToX(d.points[1].time || d.points[1].ts_ns || 0);
      const leftX = Math.min(x1, x2);
      const boxW = Math.max(120, Math.abs(x2 - x1));
      if (x < leftX - 6 || x > leftX + boxW + 6) continue;
      const entry = d.points[0].price || 0;
      const target = d.points[1].price || 0;
      const defaultRisk = Math.abs(target - entry) * 0.5 || entry * 0.02;
      const stop = d.points[2]?.price ?? (isLong ? entry - defaultRisk : entry + defaultRisk);
      if (Math.abs(y - priceToY(target)) <= 8) return { id: d.id, role: 'target' };
      if (Math.abs(y - priceToY(entry)) <= 8) return { id: d.id, role: 'entry' };
      if (Math.abs(y - priceToY(stop)) <= 8) return { id: d.id, role: 'stop' };
    }
    return null;
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || bars.length === 0) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const priceScaleWidth = 65;
    const chartWidth = rect.width - priceScaleWidth;

    if (yScaleDragRef.current) {
      const dy = e.clientY - yScaleDragRef.current.startY;
      const nextFactor = Math.max(0.25, Math.min(4, yScaleDragRef.current.startFactor * Math.exp(-dy * 0.006)));
      setYScaleFactor(nextFactor);
      return;
    }

    if (rrDragRef.current) {
      const { id, role } = rrDragRef.current;
      const { yToPrice } = getChartPriceBounds(rect);
      const newPrice = Math.max(0.01, yToPrice(y));
      setLocalDrawings((prev) =>
        prev.map((d) => {
          if (d.id !== id || d.points.length < 2) return d;
          const isLong = d.tool === 'long_position';
          const pts = [...d.points];
          const entry = pts[0].price || 0;
          if (role === 'entry') {
            pts[0] = { ...pts[0], price: newPrice };
          } else if (role === 'target') {
            const clamped = isLong ? Math.max(entry * 1.001, newPrice) : Math.min(entry * 0.999, newPrice);
            pts[1] = { ...pts[1], price: clamped };
          } else {
            const clamped = isLong ? Math.min(entry * 0.999, newPrice) : Math.max(entry * 1.001, newPrice);
            if (pts[2]) pts[2] = { ...pts[2], price: clamped };
            else pts.push({ time: pts[0].time, price: clamped });
          }
          return { ...d, points: pts };
        })
      );
      return;
    }

    if (!activeDrawingTool) {
      canvas.style.cursor = hitTestRRHandle(x, y, rect) ? 'ns-resize' : '';
    }

    if (x <= chartWidth && x >= 0) {
      const { start, end } = viewWindow;
      const count = end - start + 1;
      const minSlots = 30;
      const effectiveSlots = Math.max(count, minSlots);
      const candleSlotWidth = chartWidth / effectiveSlots;
      const candleWidth = Math.min(24, Math.max(2, candleSlotWidth));
      const xOffset = count < minSlots ? Math.max(0, chartWidth - count * candleSlotWidth - 10) : 0;

      const localIdx = Math.floor((x - xOffset) / candleSlotWidth);
      const actualIdx = Math.min(bars.length - 1, Math.max(0, start + Math.max(0, localIdx)));

      setHoveredIdx(actualIdx);
      setCrosshair({ x, y, price: 0 });

      // Handle dragging (pan)
      if (isDragging && dragStartRef.current) {
        const dx = e.clientX - dragStartRef.current.x;
        const indexShift = Math.round(dx / candleSlotWidth);
        const newStart = Math.max(0, Math.min(bars.length - count, dragStartRef.current.startIdx - indexShift));
        const newEnd = Math.min(bars.length - 1, newStart + count - 1);
        setViewWindow({ start: newStart, end: newEnd });
      }
    } else {
      setCrosshair(null);
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (bars.length === 0) return;
    const canvas = canvasRef.current;
    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const chartWidth = rect.width - 65;
      if (x > chartWidth && e.button === 0) {
        yScaleDragRef.current = { startY: e.clientY, startFactor: yScaleFactor };
        return;
      }
    }
    if (canvas && !activeDrawingTool && e.button === 0) {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const hit = hitTestRRHandle(x, y, rect);
      if (hit) {
        rrDragRef.current = hit;
        return;
      }
    }
    if (canvas && activeDrawingTool) {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (handleCanvasClickForDrawing(x, y)) {
        return;
      }
    }
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      startIdx: viewWindow.start,
      endIdx: viewWindow.end,
    };
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 1) {
      const touch = e.touches[0];
      const canvas = canvasRef.current;
      if (!canvas || bars.length === 0) return;
      const rect = canvas.getBoundingClientRect();
      const x = touch.clientX - rect.left;
      const y = touch.clientY - rect.top;
      if (activeDrawingTool) {
        if (handleCanvasClickForDrawing(x, y)) {
          return;
        }
      }
      setIsDragging(true);
      dragStartRef.current = {
        x: touch.clientX,
        startIdx: viewWindow.start,
        endIdx: viewWindow.end,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 1) {
      const touch = e.touches[0];
      const canvas = canvasRef.current;
      if (!canvas || bars.length === 0) return;
      const rect = canvas.getBoundingClientRect();
      const x = touch.clientX - rect.left;
      const y = touch.clientY - rect.top;

      const priceScaleWidth = 65;
      const chartWidth = rect.width - priceScaleWidth;

      if (x <= chartWidth && x >= 0) {
        const { start, end } = viewWindow;
        const count = end - start + 1;
        const minSlots = 30;
        const effectiveSlots = Math.max(count, minSlots);
        const candleSlotWidth = chartWidth / effectiveSlots;
        const xOffset = count < minSlots ? Math.max(0, chartWidth - count * candleSlotWidth - 10) : 0;
        const localIdx = Math.floor((x - xOffset) / candleSlotWidth);
        const actualIdx = Math.min(bars.length - 1, Math.max(0, start + Math.max(0, localIdx)));

        setHoveredIdx(actualIdx);
        setCrosshair({ x, y, price: 0 });

        if (isDragging && dragStartRef.current) {
          const dx = touch.clientX - dragStartRef.current.x;
          const indexShift = Math.round(dx / candleSlotWidth);
          const newStart = Math.max(0, Math.min(bars.length - count, dragStartRef.current.startIdx - indexShift));
          const newEnd = Math.min(bars.length - 1, newStart + count - 1);
          setViewWindow({ start: newStart, end: newEnd });
        }
      }
    }
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleMouseUp = () => {
    if (rrDragRef.current) {
      const { id } = rrDragRef.current;
      rrDragRef.current = null;
      const updated = localDrawings.find((d) => d.id === id);
      if (updated) onSaveDrawing?.(updated);
      pushToUndo(localDrawings);
    }
    setIsDragging(false);
    dragStartRef.current = null;
    yScaleDragRef.current = null;
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas || bars.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const chartWidth = rect.width - 65;
    if (x > chartWidth || x < 0) return;
    const { start, end } = viewWindow;
    const visibleBars = bars.slice(start, end + 1);
    if (visibleBars.length === 0) return;
    let minP = Infinity;
    let maxP = -Infinity;
    for (const b of visibleBars) {
      if (b.l < minP) minP = b.l;
      if (b.h > maxP) maxP = b.h;
    }
    const pRange = maxP - minP || 1;
    const midP = (minP + maxP) / 2;
    const halfSpan = (pRange * 0.55) / Math.max(0.25, Math.min(4, yScaleFactor));
    const pMin = Math.max(0.01, midP - halfSpan);
    const pMax = midP + halfSpan;
    const subCount = (effectiveSubpanes || []).filter((s) => s.visible !== false).length;
    const totalUsableHeight = rect.height - 24;
    const subPaneHeight = subCount > 0 ? Math.min(110, Math.max(65, Math.floor((totalUsableHeight * 0.45) / subCount))) : 0;
    const mainChartHeight = totalUsableHeight - subCount * subPaneHeight;
    const candleChartHeight = mainChartHeight - Math.floor(mainChartHeight * 0.18) - 10;
    if (y > candleChartHeight + 10) return;
    const clickedPrice = pMin + ((candleChartHeight + 10 - y) / candleChartHeight) * (pMax - pMin);
    setPriceAlerts((prev) => {
      const existing = prev.find((a) => Math.abs(a.price - clickedPrice) / clickedPrice < 0.005);
      if (existing) return prev.filter((a) => a.id !== existing.id);
      return [...prev, { id: `alert_${Date.now()}`, price: clickedPrice }];
    });
  };

  const handleMouseLeave = () => {
    setIsDragging(false);
    dragStartRef.current = null;
    setCrosshair(null);
    setHoveredIdx(null);
  };

  // Plain scroll scrolls the page; Ctrl/Cmd + scroll (or trackpad pinch) zooms the chart.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const cursorRatio = (e.clientX - rect.left) / rect.width;
      handleZoom(e.deltaY < 0 ? 'in' : 'out', 0.12, cursorRatio);
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [handleZoom]);

  return (
    <div
      ref={containerRef}
      className={`relative flex flex-col rounded-2xl border border-[#2a2e39] bg-[#131722] text-[#d1d4dc] shadow-2xl overflow-hidden ${className}`}
    >
      {/* Top Bar: Symbol info, stats, timeframe bar, actions */}
      <div className="flex items-center justify-between gap-2 border-b border-[#2a2e39] bg-[#131722] px-3 py-1.5 text-xs overflow-x-auto scrollbar-hide">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-bold tracking-tight text-[#d1d4dc]">{symbol}</span>
            <span className="rounded-md bg-ink/[0.07] px-2 py-0.5 text-[10px] font-medium text-ink/70">
              USD
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <span
              className={cn(
                'font-mono text-base font-bold transition-all duration-300 rounded px-1',
                priceFlash === 'up' && 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/30 scale-105',
                priceFlash === 'down' && 'bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/30 scale-105'
              )}
            >
              {`${
                symbol.endsWith('.NS') || symbol.endsWith('.BO') || symbol === '^NSEI' ? '₹' : '$'
              }${latestPrice.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
            <span
              className={`flex items-center gap-0.5 font-mono text-xs font-semibold ${
                isUp ? 'text-profit' : 'text-loss'
              }`}
            >
              {isUp ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
              {priceChange >= 0 ? '+' : ''}
              {priceChange.toFixed(2)} ({pctChange >= 0 ? '+' : ''}
              {pctChange.toFixed(2)}%)
            </span>
          </div>
        </div>

        {/* Timeframe Buttons */}
        <div className="flex items-center gap-0.5 rounded-lg bg-[#1e222d] p-0.5 border border-[#2a2e39]">
          {TIMEFRAMES.map((tf) => {
            const tfLocked = !isTierAllowed(tf.minTier);
            return (
              <button
                key={tf.value}
                type="button"
                onClick={() => {
                  if (tfLocked) {
                    setTierUpgradePrompt({ feature: `${tf.description} Bars`, requiredTier: tf.minTier });
                    return;
                  }
                  onTimeframeChange(tf.value);
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  timeframe === tf.value
                    ? 'bg-[#2962ff] text-white shadow-sm font-semibold'
                    : tfLocked
                    ? 'text-[#787b86]/60 hover:bg-[#2a2e39] hover:text-[#d1d4dc]'
                    : 'text-[#787b86] hover:bg-[#2a2e39] hover:text-[#d1d4dc]'
                }`}
                title={tfLocked ? `${tf.description} — Upgrade to ${TIER_META[tf.minTier].label}` : tf.description}
              >
                {tf.label}
                {tfLocked && <Lock className="h-2.5 w-2.5 text-amber-400" />}
              </button>
            );
          })}
        </div>

        {/* Indicators Picker Button */}
        <button
          type="button"
          onClick={() => setIsPickerOpen(true)}
          className="flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent hover:bg-accent/20 transition shadow-sm"
          title="Add or configure technical indicators"
        >
          <Sliders className="h-3.5 w-3.5" />
          <span>Indicators</span>
          {(effectiveOverlays.length > 0 || effectiveSubpanes.length > 0) && (
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-white">
              {effectiveOverlays.length + effectiveSubpanes.length}
            </span>
          )}
        </button>

        {/* Compare Symbols Button */}
        <button
          type="button"
          onClick={() => {
            if (!isTierAllowed('plus')) {
              setTierUpgradePrompt({ feature: 'Multi-Symbol Overlay Comparison', requiredTier: 'plus' });
              return;
            }
            setIsComparisonModalOpen(true);
          }}
          className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs font-semibold text-white/90 hover:bg-white/[0.12] hover:text-white transition shadow-sm"
          title={!isTierAllowed('plus') ? 'Compare Symbols — Requires Plus Trader (₹499/mo)' : 'Compare performance against other symbols'}
        >
          <TrendingUp className="h-3.5 w-3.5 text-purple-400" />
          <span>Compare</span>
          {!isTierAllowed('plus') && <Lock className="h-3 w-3 text-sky-400" />}
          {effectiveComps.length > 0 && (
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-purple-500 text-[10px] font-bold text-white">
              {effectiveComps.length}
            </span>
          )}
        </button>

        {/* Layout Templates Button */}
        <button
          type="button"
          onClick={() => setIsTemplateModalOpen(true)}
          className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs font-semibold text-white/90 hover:bg-white/[0.12] hover:text-white transition shadow-sm"
          title="Saved chart layout templates"
        >
          <LayoutTemplate className="h-3.5 w-3.5 text-cyan-400" />
          <span>Templates</span>
          {templates.length > 0 && (
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-cyan-500/20 text-[10px] font-bold text-cyan-500">
              {templates.length}
            </span>
          )}
        </button>

        {/* Actions & Status */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleZoom('in')}
            className="rounded-lg border border-ink/10 bg-ink/[0.04] p-1.5 text-ink/70 hover:bg-ink/[0.07]"
            title="Zoom In"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleZoom('out')}
            className="rounded-lg border border-ink/10 bg-ink/[0.04] p-1.5 text-ink/70 hover:bg-ink/[0.07]"
            title="Zoom Out"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleResetZoom}
            className="rounded-lg border border-ink/10 bg-ink/[0.04] p-1.5 text-ink/70 hover:bg-ink/[0.07]"
            title="Reset View"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="rounded-lg border border-ink/10 bg-ink/[0.04] p-1.5 text-ink/70 hover:bg-ink/[0.07]"
              title="Refresh Data"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>



      {/* Active Overlays Readout in Legend — compact icon control strip (values rendered on canvas) */}
      {(effectiveOverlays.length > 0 || effectiveSubpanes.length > 0 || effectiveComps.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#2a2e39]/60 px-3 py-1 font-mono text-[10px] bg-[#131722]">
          {/* Overlays */}
          {effectiveOverlays.map((ov, oIdx) => {
            const isVisible = ov.visible !== false;
            const color = ov.color || '#3B82F6';
            const label = ov.name || ov.indicator;
            const targetId = ov.id || `${ov.indicator}-${oIdx}`;
            return (
              <div
                key={targetId}
                className={`group flex items-center gap-1 rounded px-1.5 py-0.5 transition ${
                  isVisible ? 'bg-[#1e222d] text-[#d1d4dc]' : 'opacity-40'
                }`}
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                <span className="text-[#787b86] text-[10px]">{label}</span>
                {isVisible && ov.values && (() => { const idx = hoveredIdx !== null ? hoveredIdx : (bars.length > 0 ? bars.length - 1 : null); const val = idx !== null ? ov.values[idx] : null; return val !== null && val !== undefined ? <span className="text-[#d1d4dc] text-[10px] ml-0.5">{val.toFixed(2)}</span> : null; })()}
                <div className="hidden group-hover:flex items-center gap-0.5 ml-0.5">
                  <button type="button" onClick={() => handleToggleVisibility(ov.id || ov.indicator)}
                    className="rounded p-0.5 hover:bg-white/10 text-[#787b86] hover:text-[#d1d4dc]" title={isVisible ? 'Hide' : 'Show'}>
                    {isVisible ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
                  </button>
                  <button type="button" onClick={() => {
                    const meta = INDICATOR_REGISTRY[ov.indicator as IndicatorName];
                    setSettingsModalState({ isOpen: true, indicatorId: ov.indicator, targetId: ov.id || ov.indicator, isOverlay: true, params: ov.params || meta?.defaultParams || {}, color: ov.color || meta?.defaultColor || '#3B82F6' });
                  }} className="rounded p-0.5 hover:bg-white/10 text-[#787b86] hover:text-[#d1d4dc]" title="Settings">
                    <Settings className="h-2.5 w-2.5" />
                  </button>
                  <button type="button" onClick={() => handleRemoveIndicator(ov.id || ov.indicator)}
                    className="rounded p-0.5 hover:bg-red-500/10 text-[#787b86] hover:text-red-400" title="Remove">
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* Subpanes */}
          {effectiveSubpanes.map((sp, sIdx) => {
            const isVisible = sp.visible !== false;
            const color = sp.color || '#8B5CF6';
            const label = sp.name || sp.indicator;
            const targetId = sp.id || `${sp.indicator}-${sIdx}`;
            return (
              <div
                key={targetId}
                className={`group flex items-center gap-1 rounded px-1.5 py-0.5 transition ${
                  isVisible ? 'bg-[#1e222d] text-[#d1d4dc]' : 'opacity-40'
                }`}
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
                <span className="text-[#787b86] text-[10px]">{label}</span>
                <div className="hidden group-hover:flex items-center gap-0.5 ml-0.5">
                  <button type="button" onClick={() => handleToggleVisibility(sp.id || sp.indicator)}
                    className="rounded p-0.5 hover:bg-white/10 text-[#787b86] hover:text-[#d1d4dc]" title={isVisible ? 'Hide' : 'Show'}>
                    {isVisible ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
                  </button>
                  <button type="button" onClick={() => {
                    const meta = INDICATOR_REGISTRY[sp.indicator as IndicatorName];
                    setSettingsModalState({ isOpen: true, indicatorId: sp.indicator, targetId: sp.id || sp.indicator, isOverlay: false, params: sp.params || meta?.defaultParams || {}, color: sp.color || meta?.defaultColor || '#8B5CF6' });
                  }} className="rounded p-0.5 hover:bg-white/10 text-[#787b86] hover:text-[#d1d4dc]" title="Settings">
                    <Settings className="h-2.5 w-2.5" />
                  </button>
                  <button type="button" onClick={() => handleRemoveIndicator(sp.id || sp.indicator)}
                    className="rounded p-0.5 hover:bg-red-500/10 text-[#787b86] hover:text-red-400" title="Remove">
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* Active Comparisons in Legend */}
          {effectiveComps.map((c) => {
            const startIdx = Math.max(0, Math.min(bars.length - 1, Math.floor(viewWindow.start)));
            const activeIdx = hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < c.values.length ? hoveredIdx : c.values.length - 1;
            const startVal = c.values[startIdx];
            const curVal = c.values[activeIdx];
            const retPct =
              curVal !== null && curVal !== undefined && !isNaN(curVal)
                ? startVal && !isNaN(startVal) && startVal !== 0
                  ? ((curVal / startVal) - 1) * 100
                  : curVal - 100
                : null;
            const baseStart = bars[startIdx]?.c;
            const baseCur = bars[activeIdx]?.c;
            const baseRetPct = baseStart && baseCur ? ((baseCur - baseStart) / baseStart) * 100 : null;
            const diffVsBase = retPct !== null && baseRetPct !== null ? retPct - baseRetPct : null;
            return (
              <div key={c.symbol} className="group flex items-center gap-1 rounded px-1.5 py-0.5 bg-[#1e222d]"
                style={{ borderLeft: `2px solid ${c.color || '#9C27B0'}` }}>
                <span className="text-[10px] font-semibold text-[#d1d4dc]">{c.symbol}</span>
                {retPct !== null && (
                  <span className={`text-[10px] font-mono ${retPct >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}`}>
                    {retPct >= 0 ? '+' : ''}{retPct.toFixed(1)}%
                  </span>
                )}
                {diffVsBase !== null && (
                  <span className="text-[9.5px] font-mono text-[#787b86]">
                    ({diffVsBase >= 0 ? '+' : ''}{diffVsBase.toFixed(1)}% vs {symbol})
                  </span>
                )}
                <button type="button" onClick={() => handleRemoveComparison(c.symbol)}
                  className="rounded p-0.5 hover:bg-red-500/10 text-[#787b86] hover:text-red-400 opacity-0 group-hover:opacity-100" title="Remove">
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}


      {/* Chart Canvas Area with Drawing Toolbar */}
      {(() => {
        const subCount = (effectiveSubpanes || []).filter((s) => s.visible !== false).length;
        const dynamicH = customChartHeight
          ? `${customChartHeight}px`
          : subCount > 0
            ? `clamp(${320 + subCount * 90}px, ${48 + subCount * 12}vh, ${480 + subCount * 120}px)`
            : 'clamp(320px, 48vh, 480px)';
        const dynamicMinH = customChartHeight
          ? `${customChartHeight}px`
          : subCount > 0 ? `${340 + subCount * 90}px` : '340px';
        return (
          <>
          {/* Keep the plot at its calculated height. A growing flex item can
              stretch the canvas after reload and leave dead space below dates. */}
          <div
            className="relative flex w-full flex-none gap-0 bg-[#131722]"
            style={{
              height: customChartHeight ? `${customChartHeight}px` : dynamicH,
              minHeight: customChartHeight ? `${customChartHeight}px` : dynamicMinH,
            }}
          >
            {/* Per-drawing floating action bar when a drawing is selected */}
            {selectedDrawingId && (
              <div className="absolute right-16 top-3 z-20 flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#1e222d]/95 px-2.5 py-1.5 shadow-xl backdrop-blur-sm">
                <span className="text-[10px] font-semibold text-[#9ca3af] mr-1">Selected:</span>
                {['#2962FF', '#089981', '#F23645', '#FF9800', '#9C27B0'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      const updated = localDrawings.map((d) =>
                        d.id === selectedDrawingId ? { ...d, style: { ...d.style, color: c } } : d
                      );
                      pushToUndo(updated);
                    }}
                    className="h-3.5 w-3.5 rounded-full border border-white/20 hover:scale-125 transition"
                    style={{ backgroundColor: c }}
                    title={`Change color to ${c}`}
                  />
                ))}
                <div className="mx-1 h-3.5 w-px bg-white/15" />
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-rose-400 hover:bg-rose-500/15 transition"
                >
                  Delete
                </button>
              </div>
            )}
            {/* Left Drawing Toolbar */}
            {hoveredIdx !== null && effectiveComps.length > 0 && crosshair && (
              <div
                style={{
                  left: `${crosshair.x > 480 ? Math.max(56, crosshair.x - 190) : Math.max(56, crosshair.x + 16)}px`,
                  top: `${crosshair.y < 140 ? crosshair.y + 18 : Math.max(12, crosshair.y - 68)}px`,
                }}
                className="pointer-events-none absolute z-20 rounded-lg border border-white/15 bg-[#1e222d]/95 px-2.5 py-1.5 font-mono text-[10.5px] text-[#d1d4dc] shadow-xl backdrop-blur-sm"
              >
                {bars[hoveredIdx] && (
                  <div className="mb-1 flex items-center justify-between gap-3 border-b border-white/10 pb-1 text-[10px] text-[#9ca3af]">
                    <span>{new Date(bars[hoveredIdx].t).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>
                    <span className="text-[#d1d4dc]">{symbol}: ${bars[hoveredIdx].c.toFixed(2)}</span>
                  </div>
                )}
                <div className="space-y-0.5">
                  {effectiveComps.map((c) => {
                    const startIdx = Math.max(0, Math.min(bars.length - 1, Math.floor(viewWindow.start)));
                    const startVal = c.values[startIdx];
                    const curVal = c.values[hoveredIdx];
                    const retPct =
                      curVal !== null && curVal !== undefined && !isNaN(curVal)
                        ? startVal && !isNaN(startVal) && startVal !== 0
                          ? ((curVal / startVal) - 1) * 100
                          : curVal - 100
                        : null;
                    const baseStart = bars[startIdx]?.c;
                    const baseCur = bars[hoveredIdx]?.c;
                    const baseRetPct = baseStart && baseCur ? ((baseCur - baseStart) / baseStart) * 100 : null;
                    const diffVsBase = retPct !== null && baseRetPct !== null ? retPct - baseRetPct : null;
                    return (
                      <div key={c.symbol} className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.color || '#9C27B0' }} />
                        <span className="font-semibold text-[#d1d4dc]">{c.symbol}</span>
                        {retPct !== null && (
                          <span className={retPct >= 0 ? 'text-[#089981]' : 'text-[#F23645]'}>
                            {retPct >= 0 ? '+' : ''}{retPct.toFixed(1)}%
                          </span>
                        )}
                        {diffVsBase !== null && (
                          <span className="text-[#9ca3af]">
                            ({diffVsBase >= 0 ? '+' : ''}{diffVsBase.toFixed(1)}% vs {symbol})
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <DrawingToolbar
              activeTool={activeDrawingTool}
              onSelectTool={(tool) => {
                setInProgressDrawing(null);
                setActiveDrawingTool(tool);
              }}
              currentColor={drawingColor}
              onSelectColor={setDrawingColor}
              magnetEnabled={magnetEnabled}
              onToggleMagnet={() => setMagnetEnabled((prev) => !prev)}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              hasSelection={selectedDrawingId !== null}
              drawingCount={localDrawings.length}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onDeleteSelected={handleDeleteSelected}
              onClearAll={handleClearAll}
              className="shrink-0 max-h-full overflow-y-auto"
            />

            <div
              ref={plotRef}
              style={{ minHeight: dynamicMinH, height: '100%' }}
              className={cn(
                'relative flex-1 select-none',
                activeDrawingTool ? 'cursor-crosshair' : 'cursor-default'
              )}
            >
              <canvas
                ref={canvasRef}
                onMouseMove={handleMouseMove}
                onMouseDown={handleMouseDown}
                onMouseUp={handleMouseUp}
                onContextMenu={handleContextMenu}
                onDoubleClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (e.clientX - rect.left > rect.width - 65) {
                    setYScaleFactor(1);
                    setPriceScalePadding(0.08);
                  }
                }}
                onMouseLeave={handleMouseLeave}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onMouseDownCapture={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (e.clientX - rect.left > rect.width - 65) {
                    e.preventDefault();
                    e.stopPropagation();
                    const startY = e.clientY;
                    const startFactor = yScaleFactor;
                    const onMove = (ev: MouseEvent) => {
                      const next = startFactor * Math.exp((startY - ev.clientY) * 0.006);
                      setYScaleFactor(Math.max(0.25, Math.min(4.0, next)));
                    };
                    const onUp = () => {
                      window.removeEventListener('mousemove', onMove);
                      window.removeEventListener('mouseup', onUp);
                    };
                    window.addEventListener('mousemove', onMove);
                    window.addEventListener('mouseup', onUp);
                  }
                }}
                className="absolute inset-0 block h-full w-full"
              />
            </div>
          </div>
          <div
            role="separator"
            aria-orientation="horizontal"
            title="Drag to resize chart height (double-click to reset)"
            onMouseDown={(e) => {
              e.preventDefault();
              const startY = e.clientY;
              const startH = customChartHeight ?? (plotRef.current?.clientHeight || 420);
              const onMove = (ev: MouseEvent) => {
                const next = Math.max(320, Math.min(900, startH + (ev.clientY - startY)));
                setCustomChartHeight(next);
              };
              const onUp = () => {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
              };
              window.addEventListener('mousemove', onMove);
              window.addEventListener('mouseup', onUp);
            }}
            onDoubleClick={() => setCustomChartHeight(null)}
            className="group flex h-4 w-full cursor-ns-resize items-center justify-center border-t border-white/15 bg-[#161a26] hover:bg-white/[0.08] transition select-none"
          >
            <div className="h-1 w-14 rounded-full bg-white/30 group-hover:bg-cyan-400 transition" />
          </div>
          </>
        );
      })()}

      {/* Comparison Modal */}
      <ComparisonModal
        isOpen={isComparisonModalOpen}
        onClose={() => setIsComparisonModalOpen(false)}
        baseSymbol={symbol}
        activeComparisons={effectiveComps.map((c) => ({
          symbol: c.symbol,
          color: c.color,
          visible: true,
        }))}
        onAddComparison={handleAddComparison}
        onRemoveComparison={handleRemoveComparison}
      />

      {/* Template Modal */}
      <TemplateModal
        isOpen={isTemplateModalOpen}
        onClose={() => setIsTemplateModalOpen(false)}
        templates={templates}
        currentIndicatorCount={effectiveOverlays.length + effectiveSubpanes.length}
        currentDrawingCount={localDrawings.length}
        currentComparisonCount={effectiveComps.length}
        isViewer={isViewer}
        onSaveTemplate={handleSaveTemplate}
        onLoadTemplate={handleApplyTemplate}
        onDeleteTemplate={handleDeleteTemplate}
      />

      {/* Indicator Picker Modal */}
      <IndicatorPickerModal
        isOpen={isPickerOpen}
        onClose={() => setIsPickerOpen(false)}
        onSelectIndicator={handleSelectIndicator}
        onSelectMultipleIndicators={handleSelectMultipleIndicators}
        activeIndicatorIds={[
          ...effectiveOverlays.map((o) => String(o.indicator)),
          ...effectiveSubpanes.map((s) => String(s.indicator)),
        ]}
      />

      {/* Indicator Settings Modal */}
      {settingsModalState && (
        <IndicatorSettingsModal
          isOpen={settingsModalState.isOpen}
          indicatorId={settingsModalState.indicatorId}
          currentParams={settingsModalState.params}
          currentColor={settingsModalState.color}
          onClose={() => setSettingsModalState(null)}
          onSave={(newParams, newColor) => {
            handleUpdateParams(settingsModalState.targetId, newParams, newColor);
            setSettingsModalState(null);
          }}
          onRemove={() => {
            handleRemoveIndicator(settingsModalState.targetId);
            setSettingsModalState(null);
          }}
        />
      )}

      {/* Chart Tier Upgrade Modal */}
      {tierUpgradePrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-ink/15 bg-panel p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <span className={cn('rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase', TIER_META[tierUpgradePrompt.requiredTier].badgeClass)}>
                    {TIER_META[tierUpgradePrompt.requiredTier].label} · {TIER_META[tierUpgradePrompt.requiredTier].price}
                  </span>
                  <h3 className="mt-1 text-base font-semibold text-ink">{tierUpgradePrompt.feature}</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTierUpgradePrompt(null)}
                className="rounded-lg p-1 text-ink/50 hover:bg-ink/10 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-ink/70">
              Free Starter includes EOD charting (`1D`, `1W`, `1M`) and 8 core indicators. Upgrade to{' '}
              <strong className="text-ink">{TIER_META[tierUpgradePrompt.requiredTier].label}</strong> to unlock{' '}
              {tierUpgradePrompt.feature.toLowerCase()}.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTierUpgradePrompt(null)}
                className="rounded-lg border border-ink/15 px-3 py-1.5 text-xs font-medium text-ink/70 hover:bg-ink/5"
              >
                Stay on Free
              </button>
              <Link
                href="/settings/billing"
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-white shadow-glow hover:opacity-95"
              >
                <Zap className="h-3.5 w-3.5" />
                Upgrade Plan
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
