import type { AlpacaOrder, CandleBar } from '@/lib/alpaca';
import { getBaselineTickerPrice } from '@/lib/marketStatus';
import { appendSandboxOrder } from '@/lib/userState';

/** Save one sandbox order on the server. The order still shows on screen if this fails. */
export async function recordOrder(order: AlpacaOrder, ids: Record<string, string>): Promise<void> {
  try {
    const saved = await appendSandboxOrder(order);
    ids[order.id] = saved.id;
  } catch {
    // The order stays on screen; the server copy is missing it until the next reset.
  }
}

/** Backfill historical predecessor bars when live feed returns sparse bars. */
export function backfillHistoricalBars(sym: string, tf: string, liveBars: CandleBar[]): CandleBar[] {
  if (!liveBars || liveBars.length === 0) return [];
  const targetCount = 30;
  const missing = targetCount - liveBars.length;
  if (missing <= 0) return liveBars;

  const firstLive = liveBars[0];
  const stepMs = tf.includes('Min')
    ? (parseInt(tf, 10) || 5) * 60 * 1000
    : tf.includes('Hour')
      ? 3600 * 1000
      : 86_400_000;

  const firstTime = typeof firstLive.t === 'number' ? firstLive.t : new Date(firstLive.t).getTime();
  const currentPrice = firstLive.o || getBaselineTickerPrice(sym);
  const backfilled: CandleBar[] = [];

  for (let i = missing; i >= 1; i--) {
    const t = firstTime - i * stepMs;
    backfilled.push({
      t: new Date(t).toISOString(),
      o: currentPrice,
      h: currentPrice,
      l: currentPrice,
      c: currentPrice,
      v: firstLive.v || 10000,
    });
  }

  return [...backfilled, ...liveBars];
}
