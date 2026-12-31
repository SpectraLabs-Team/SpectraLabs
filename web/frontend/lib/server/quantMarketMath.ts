/**
 * Deterministic Quantitative Engine for Market Price Action, Relative Volume,
 * Multi-Session Returns, and Benchmark Relative Performance.
 *
 * All numerical calculations are owned here and independently unit-tested;
 * Gemini AI must never compute or override these values.
 */

export interface PriceMovementResult {
  change: number | null;
  changePct: number | null;
}

export interface RelativeVolumeResult {
  avgVolume: number | null;
  relativeVolume: number | null;
  relativeVolumeType: 'preliminary_intraday' | 'full_session' | 'unavailable';
  note: string;
}

export interface IntradayStats {
  distanceFromHighPct: number | null;
  distanceFromLowPct: number | null;
  rangePositionPct: number | null;
  pullbackFromHighPct: number | null;
  intradayReturnFromOpenPct: number | null;
}

export function computePriceMovement(
  price: number | null,
  previousClose: number | null,
): PriceMovementResult {
  if (
    price == null ||
    previousClose == null ||
    !Number.isFinite(price) ||
    !Number.isFinite(previousClose) ||
    previousClose <= 0
  ) {
    return { change: null, changePct: null };
  }
  const change = Number((price - previousClose).toFixed(4));
  const changePct = Number(((change / previousClose) * 100).toFixed(2));
  return { change, changePct };
}

export function computeRelativeVolume(
  volume: number | null,
  historicalVolumes: number[],
  marketState: string,
): RelativeVolumeResult {
  const validHist = historicalVolumes.filter((v) => Number.isFinite(v) && v > 0);
  const avgVolume = validHist.length
    ? Math.round(validHist.reduce((acc, v) => acc + v, 0) / validHist.length)
    : null;

  if (volume == null || !Number.isFinite(volume) || volume < 0 || !avgVolume || avgVolume <= 0) {
    return {
      avgVolume,
      relativeVolume: null,
      relativeVolumeType: 'unavailable',
      note: 'Relative volume unavailable due to missing session or historical volume.',
    };
  }

  const relativeVolume = Number((volume / avgVolume).toFixed(2));
  const upperState = marketState.toUpperCase();
  if (upperState === 'REGULAR') {
    return {
      avgVolume,
      relativeVolume,
      relativeVolumeType: 'preliminary_intraday',
      note: 'Preliminary: compares current intraday cumulative volume against full-session historical average daily volume (not time-of-day adjusted).',
    };
  }

  return {
    avgVolume,
    relativeVolume,
    relativeVolumeType: 'full_session',
    note: 'Full-session volume compared against recent historical average daily volume.',
  };
}

export function computeIntradayStats(params: {
  price: number | null;
  open: number | null;
  dayHigh: number | null;
  dayLow: number | null;
}): IntradayStats {
  const { price, open, dayHigh, dayLow } = params;
  if (price == null || !Number.isFinite(price) || price <= 0) {
    return {
      distanceFromHighPct: null,
      distanceFromLowPct: null,
      rangePositionPct: null,
      pullbackFromHighPct: null,
      intradayReturnFromOpenPct: null,
    };
  }

  const distanceFromHighPct =
    dayHigh != null && Number.isFinite(dayHigh) && dayHigh > 0
      ? Number((((price - dayHigh) / dayHigh) * 100).toFixed(2))
      : null;

  const pullbackFromHighPct =
    distanceFromHighPct != null ? Number(Math.abs(Math.min(0, distanceFromHighPct)).toFixed(2)) : null;

  const distanceFromLowPct =
    dayLow != null && Number.isFinite(dayLow) && dayLow > 0
      ? Number((((price - dayLow) / dayLow) * 100).toFixed(2))
      : null;

  const rangePositionPct =
    dayHigh != null && dayLow != null && Number.isFinite(dayHigh) && Number.isFinite(dayLow) && dayHigh > dayLow
      ? Number((((price - dayLow) / (dayHigh - dayLow)) * 100).toFixed(1))
      : null;

  const intradayReturnFromOpenPct =
    open != null && Number.isFinite(open) && open > 0
      ? Number((((price - open) / open) * 100).toFixed(2))
      : null;

  return {
    distanceFromHighPct,
    distanceFromLowPct,
    rangePositionPct,
    pullbackFromHighPct,
    intradayReturnFromOpenPct,
  };
}

export function computeMultiSessionReturnPct(closes: number[]): number | null {
  const valid = closes.filter((c) => Number.isFinite(c) && c > 0);
  if (valid.length < 2) return null;
  const first = valid[0];
  const last = valid[valid.length - 1];
  return Number((((last - first) / first) * 100).toFixed(2));
}

export function computeRelativePerformancePct(
  stockChangePct: number | null,
  benchmarkChangePct: number | null,
): number | null {
  if (
    stockChangePct == null ||
    benchmarkChangePct == null ||
    !Number.isFinite(stockChangePct) ||
    !Number.isFinite(benchmarkChangePct)
  ) {
    return null;
  }
  return Number((stockChangePct - benchmarkChangePct).toFixed(2));
}
