import type { CandleBar } from '@/lib/alpaca';
import type { IndicatorName } from '@/lib/indicators';
import type { ChartDrawing, ChartTemplate } from '@/lib/chart-drawings';
import type { PlanTier } from '@/lib/useSubscriptionTier';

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

export function hexToRgba(hex: string, alpha: number): string {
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

export const EMPTY_OVERLAYS: OverlaySeries[] = [];
export const EMPTY_SUBPANES: SubPaneSeries[] = [];
export const EMPTY_DRAWINGS: ChartDrawing[] = [];
export const EMPTY_COMPARISONS: ComparisonSeries[] = [];
export const EMPTY_TEMPLATES: ChartTemplate[] = [];
