export const PENNY_STOCK_PRICE_USD = 5.0;
export const PENNY_STOCK_PRICE_INR = 50.0;
export const PENNY_STOCK_MIN_ADV = 100_000;

export interface PennyStockCheck {
  isPenny: boolean;
  reason: string | null;
}

export function isIndianTicker(symbol: string): boolean {
  const upper = symbol.trim().toUpperCase();
  return upper.endsWith('.NS') || upper.endsWith('.BO');
}

export function isPennyStock(input: {
  symbol: string;
  price?: number | null;
  avgVolume?: number | null;
}): PennyStockCheck {
  const indian = isIndianTicker(input.symbol);
  const threshold = indian ? PENNY_STOCK_PRICE_INR : PENNY_STOCK_PRICE_USD;
  const currencyLabel = indian ? '₹50' : '$5';

  if (typeof input.price === 'number' && Number.isFinite(input.price) && input.price > 0 && input.price < threshold) {
    return {
      isPenny: true,
      reason: `Penny stock / low-price security (< ${currencyLabel}): expect wide spreads, high slippage, and elevated delisting or manipulation risk.`,
    };
  }
  if (
    typeof input.avgVolume === 'number' &&
    Number.isFinite(input.avgVolume) &&
    input.avgVolume >= 0 &&
    input.avgVolume < PENNY_STOCK_MIN_ADV
  ) {
    return {
      isPenny: true,
      reason: `Illiquid security (< ${PENNY_STOCK_MIN_ADV.toLocaleString('en-US')} avg daily volume): fills may experience severe market impact.`,
    };
  }
  return { isPenny: false, reason: null };
}
