export interface PortfolioHolding {
  symbol: string;
  quantity: number;
  price: number;
}

export interface BridgedSpreadPosition {
  instrument_id: string;
  issuer: string;
  sector: string;
  rating: string;
  market_value: number;
  current_oas_bps: number;
  spread_duration_years: number;
  cs01: number;
  spread_var: number;
  source: 'portfolio_bridge';
}

const ETF_PROFILES: Record<string, { rating: string; sector: string; oasBps: number; duration: number }> = {
  LQD: { rating: 'A', sector: 'IG Corporate ETF', oasBps: 95, duration: 8.4 },
  HYG: { rating: 'BB', sector: 'HY Corporate ETF', oasBps: 310, duration: 3.1 },
  JNK: { rating: 'BB', sector: 'HY Corporate ETF', oasBps: 325, duration: 3.0 },
  BND: { rating: 'AA', sector: 'Core Bond ETF', oasBps: 45, duration: 6.1 },
  AGG: { rating: 'AA', sector: 'Core Bond ETF', oasBps: 42, duration: 6.0 },
  TLT: { rating: 'AAA', sector: 'US Treasury ETF', oasBps: 0, duration: 16.5 },
  SHY: { rating: 'AAA', sector: 'US Treasury ETF', oasBps: 0, duration: 1.9 },
  EMB: { rating: 'BBB', sector: 'EM Sovereign ETF', oasBps: 240, duration: 7.2 },
};

export function mapPortfolioToCreditSpreads(holdings: PortfolioHolding[]): BridgedSpreadPosition[] {
  return holdings
    .filter((h) => h.symbol.trim().length > 0 && Number.isFinite(h.quantity) && Number.isFinite(h.price) && h.quantity * h.price > 0)
    .map((h, idx) => {
      const symbol = h.symbol.trim().toUpperCase();
      const marketValue = h.quantity * h.price;
      const profile = ETF_PROFILES[symbol] ?? {
        rating: 'BBB',
        sector: 'Corporate Equity Proxy',
        oasBps: 140,
        duration: 4.0,
      };
      // CS01 = Market Value * Spread Duration * 0.0001 (1 bp move)
      const cs01 = Number((marketValue * profile.duration * 0.0001).toFixed(2));
      // Illustrative 99% 10-day spread VaR approximation using CS01 * 25 bps
      const spreadVar = Number((cs01 * 25).toFixed(2));

      return {
        instrument_id: `PORT-${idx + 1}-${symbol}`,
        issuer: symbol,
        sector: profile.sector,
        rating: profile.rating,
        market_value: marketValue,
        current_oas_bps: profile.oasBps,
        spread_duration_years: profile.duration,
        cs01,
        spread_var: spreadVar,
        source: 'portfolio_bridge',
      };
    });
}
