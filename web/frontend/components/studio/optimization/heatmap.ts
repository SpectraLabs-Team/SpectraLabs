/**
 * Maps a numeric sweep objective value onto a smooth heatmap color ramp
 * (rose → orange → amber → lime → emerald) for the 2D sensitivity matrix.
 */
export function getHeatmapStyle(
  val: number | null,
  minVal: number,
  maxVal: number,
): { backgroundColor?: string; color?: string } {
  if (val === null) return {};
  const span = maxVal - minVal;
  const t = span > 1e-9 ? Math.max(0, Math.min(1, (val - minVal) / span)) : 0.5;
  if (t < 0.25) {
    return { backgroundColor: '#be123c', color: '#ffffff' };
  }
  if (t < 0.45) {
    return { backgroundColor: '#ea580c', color: '#ffffff' };
  }
  if (t < 0.65) {
    return { backgroundColor: '#f59e0b', color: '#111827' };
  }
  if (t < 0.85) {
    return { backgroundColor: '#84cc16', color: '#111827' };
  }
  return { backgroundColor: '#059669', color: '#ffffff' };
}
