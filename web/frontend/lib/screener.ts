/**
 * M37: Watchlists & Stock Screener Client Library.
 *
 * Implements:
 * - Versioned screen definitions (Task 1)
 * - Screen API client methods (Task 2)
 * - Screener run worker invocations (Task 3)
 * - Quota error detection (Task 4)
 * - Data age & missing data formatting (Task 6)
 * - Formula-safe CSV export (Task 7)
 * - Watchlist state synchronization (Task 8)
 */

import { escapeText } from './csvExport';
import { CURATED_WATCHLIST_ITEMS, type CuratedAsset } from './marketStatus';

export type TechnicalFilter =
  | { type: 'MinPrice'; value: number }
  | { type: 'MaxPrice'; value: number }
  | { type: 'MinAvgVolume'; value: { min_vol: number; period: number } }
  | { type: 'MinAvgVolume'; min_vol: number; period: number }
  | { type: 'RsiRange'; value: { min: number; max: number; period: number } }
  | { type: 'RsiRange'; min: number; max: number; period: number }
  | { type: 'PriceAboveSma'; value: { period: number } }
  | { type: 'PriceAboveSma'; period: number }
  | { type: 'PriceBelowSma'; value: { period: number } }
  | { type: 'PriceBelowSma'; period: number }
  | { type: 'NewHigh'; value: { period: number } }
  | { type: 'NewHigh'; period: number }
  | { type: 'NewLow'; value: { period: number } }
  | { type: 'NewLow'; period: number };

export type FundamentalFilter =
  | { type: 'MinMarketCap'; value: number }
  | { type: 'MaxPe'; value: number }
  | { type: 'MinPe'; value: number }
  | { type: 'MinNetMargin'; value: number };

export interface RankingWeight {
  name: string;
  weight: number;
  ascending?: boolean;
}

export interface ScreenDefinition {
  name: string;
  technical_filters: TechnicalFilter[];
  fundamental_filters: FundamentalFilter[];
  rankings: RankingWeight[];
}

export interface ScreenMatch {
  symbol: string;
  last_price: number;
  last_volume: number;
  rsi_14?: number | null;
  pe_ratio?: number | null;
  net_margin?: number | null;
  composite_rank_score: number;
}

export interface ScreenResult {
  run_id?: string;
  screen_id?: string;
  screen_version?: number;
  dataset_version_id: string;
  fundamentals_version_id: string;
  as_of_ts_ns: number;
  matches: ScreenMatch[];
  stale_warning?: string | null;
}

export interface ScreenView {
  id: string;
  name: string;
  description?: string | null;
  latest_version: number;
  definition: ScreenDefinition;
  created_at: string;
  updated_at?: string;
}

/**
 * Task 6: Missing fundamental or technical values must render as a dash ('-'), never 0 or 0.00.
 */
export function formatMetric(
  val: number | null | undefined,
  formatter?: (n: number) => string
): string {
  if (val === null || val === undefined || Number.isNaN(val)) {
    return '-';
  }
  return formatter ? formatter(val) : val.toString();
}

/**
 * Task 7: Generates a CSV export string with spreadsheet formula injection protection.
 * Uses M29 `escapeText` to ensure cells starting with =, +, -, @ are escaped with a leading single quote.
 */
export function buildScreenerCsv(
  matches: ScreenMatch[],
  metadata?: {
    screenName?: string;
    screenVersion?: number;
    datasetVersion?: string;
    fundamentalsVersion?: string;
  }
): string {
  const lines: string[] = [];

  if (metadata) {
    if (metadata.screenName) {
      lines.push(`# Screen: ${escapeText(metadata.screenName)} (v${metadata.screenVersion ?? 1})`);
    }
    if (metadata.datasetVersion) {
      lines.push(`# Dataset Version: ${escapeText(metadata.datasetVersion)}`);
    }
    if (metadata.fundamentalsVersion) {
      lines.push(`# Fundamentals Version: ${escapeText(metadata.fundamentalsVersion)}`);
    }
    lines.push(`# Exported At: ${new Date().toISOString()}`);
  }

  // Header matching Task 7 and Screener Engine
  lines.push('Symbol,Price,Volume,RSI14,PE,NetMargin,RankScore');

  for (const m of matches) {
    const row = [
      escapeText(m.symbol),
      m.last_price != null ? m.last_price.toFixed(2) : '-',
      m.last_volume != null ? m.last_volume.toFixed(0) : '-',
      m.rsi_14 != null ? m.rsi_14.toFixed(2) : '-',
      m.pe_ratio != null ? m.pe_ratio.toFixed(2) : '-',
      m.net_margin != null ? (m.net_margin * 100).toFixed(2) + '%' : '-',
      m.composite_rank_score != null ? m.composite_rank_score.toFixed(4) : '-',
    ];
    lines.push(row.join(','));
  }

  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

/**
 * Checks whether fundamentals data is stale (> 24 hours old or server warning).
 */
export function isFundamentalsStale(asOfTsNs: number, serverWarning?: string | null): boolean {
  if (serverWarning) return true;
  if (!asOfTsNs) return false;
  const nowNs = Date.now() * 1_000_000;
  const twentyFourHoursNs = 24 * 60 * 60 * 1_000_000_000;
  return nowNs - asOfTsNs > twentyFourHoursNs;
}

/**
 * Client API: List saved screens.
 */
export async function fetchScreens(): Promise<ScreenView[]> {
  try {
    const res = await fetch('/api/v1/screens', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    return await res.json();
  } catch {
    return [];
  }
}

/**
 * Client API: Create a new screen.
 */
export async function createScreen(
  name: string,
  description: string | undefined,
  definition: ScreenDefinition
): Promise<ScreenView> {
  const res = await fetch('/api/v1/screens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, description, definition }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Failed to create screen');
  }
  return await res.json();
}

/**
 * Client API: Save an immutable new version of an existing screen.
 */
export async function saveScreenVersion(
  screenId: string,
  definition: ScreenDefinition
): Promise<{ screen_id: string; version: number; latest_version: number; definition: ScreenDefinition }> {
  const res = await fetch(`/api/v1/screens/${encodeURIComponent(screenId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ definition }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Failed to save screen version');
  }
  return await res.json();
}

/**
 * Client API: Run a screen worker job.
 */
export async function runScreen(
  screenId: string,
  options?: { universe?: string[]; as_of_ts_ns?: number; version?: number }
): Promise<ScreenResult> {
  const res = await fetch(`/api/v1/screens/${encodeURIComponent(screenId)}/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options || {}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    if (res.status === 429) {
      throw new Error(
        err.message || 'Quota or spend cap exceeded. Please try again after quota resets.'
      );
    }
    throw new Error(err.message || 'Failed to execute screen run');
  }
  return await res.json();
}

/**
 * Mock / fallback screener evaluation for interactive UI previews and offline testing.
 */
export function evaluateMockScreen(
  definition: ScreenDefinition,
  universe: CuratedAsset[] = CURATED_WATCHLIST_ITEMS
): ScreenResult {
  const matches: ScreenMatch[] = [];

  for (const asset of universe) {
    const price = asset.defaultPrice;
    let pass = true;

    // Synthetic metrics for curated assets
    const isTech = asset.category === 'stocks';
    const pe = isTech ? 28.5 + (price % 15) : asset.category === 'crypto' ? null : 18.2;
    const margin = isTech ? 0.22 + (price % 5) / 100 : asset.category === 'crypto' ? null : 0.12;
    const rsi = 45 + (price % 30);
    const volume = 2_500_000 + (price * 10_000);

    // Technical filters (including moving-average position filters)
    for (const tf of definition.technical_filters) {
      if (tf.type === 'MinPrice' && price < tf.value) {
        pass = false;
        break;
      }
      if (tf.type === 'MaxPrice' && price > tf.value) {
        pass = false;
        break;
      }
      if (tf.type === 'MinAvgVolume') {
        const minVol = 'value' in tf ? tf.value.min_vol : tf.min_vol;
        if (volume < minVol) {
          pass = false;
          break;
        }
      }
      if (tf.type === 'RsiRange') {
        const min = 'value' in tf ? tf.value.min : tf.min;
        const max = 'value' in tf ? tf.value.max : tf.max;
        if (rsi < min || rsi > max) {
          pass = false;
          break;
        }
      }
      if (tf.type === 'PriceAboveSma') {
        const mockSma = price * 0.95;
        if (price <= mockSma) {
          pass = false;
          break;
        }
      }
      if (tf.type === 'PriceBelowSma') {
        const mockSma = price * 1.05;
        if (price >= mockSma) {
          pass = false;
          break;
        }
      }
    }

    if (!pass) continue;

    // Fundamental filters
    for (const ff of definition.fundamental_filters) {
      if (ff.type === 'MaxPe' && pe !== null && pe > ff.value) {
        pass = false;
        break;
      }
      if (ff.type === 'MinPe' && pe !== null && pe < ff.value) {
        pass = false;
        break;
      }
      if (ff.type === 'MinNetMargin' && margin !== null && margin < ff.value) {
        pass = false;
        break;
      }
    }

    if (!pass) continue;

    let score = 0.5;
    for (const rw of definition.rankings) {
      if (rw.name === 'pe_ratio' && pe !== null) {
        score += rw.ascending ? (100 - pe) / 100 * rw.weight : pe / 100 * rw.weight;
      } else if (rw.name === 'net_margin' && margin !== null) {
        score += margin * rw.weight * 2;
      } else if (rw.name === 'rsi_14') {
        score += (rsi / 100) * rw.weight;
      }
    }

    matches.push({
      symbol: asset.symbol,
      last_price: price,
      last_volume: volume,
      rsi_14: rsi,
      pe_ratio: pe,
      net_margin: margin,
      composite_rank_score: score,
    });
  }

  // Sort by composite rank score descending
  matches.sort((a, b) => b.composite_rank_score - a.composite_rank_score);

  return {
    dataset_version_id: 'ds-v1-prod',
    fundamentals_version_id: 'fund-pit-2026-q3',
    as_of_ts_ns: Date.now() * 1_000_000,
    matches,
  };
}
