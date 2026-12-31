import { request } from './api';

export type InstrumentType = 'equity' | 'future' | 'bond' | 'option' | 'swap';

export interface InstrumentItem {
  symbol: string;
  type: InstrumentType;
  currency: string;
  multiplier: string;
  tick_size: string;
  lot_size: string;
  expiry?: number | null;
  strike?: string | null;
  maturity?: number | null;
  coupon_rate?: string | null;
  underlying?: string | null;
  coupon_frequency?: number | null;
  day_count?: string | null;
  right?: 'call' | 'put' | null;
}

export interface InstrumentListResponse {
  base_currency: string;
  items: InstrumentItem[];
}

export interface CreateInstrumentPayload {
  symbol: string;
  type?: InstrumentType;
  currency?: string;
  multiplier?: number | string;
  tick_size?: number | string;
  lot_size?: number | string;
  expiry?: string | number;
  strike?: number | string;
  maturity?: string | number;
  coupon_rate?: number | string;
  underlying?: string;
  coupon_frequency?: number;
  day_count?: string;
  right?: 'call' | 'put';
}

/** Lists all instruments registered in the current workspace. */
export async function listInstruments(): Promise<InstrumentListResponse> {
  return request<InstrumentListResponse>('/api/v1/instruments', {
    method: 'GET',
    timeoutMs: 20_000,
  });
}

/** Adds or creates a new multi-asset instrument. */
export async function createInstrument(payload: CreateInstrumentPayload): Promise<InstrumentItem> {
  return request<InstrumentItem>('/api/v1/instruments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    timeoutMs: 20_000,
  });
}

/** Deletes an instrument record by symbol. */
export async function deleteInstrument(symbol: string): Promise<{ deleted: boolean }> {
  return request<{ deleted: boolean }>(`/api/v1/instruments/${encodeURIComponent(symbol)}`, {
    method: 'DELETE',
    timeoutMs: 20_000,
  });
}

/** Pre-packaged multi-asset contracts for instant 1-click seeding. */
export const SAMPLE_CONTRACTS: CreateInstrumentPayload[] = [
  {
    symbol: 'BTCUSDT',
    type: 'future',
    underlying: 'BTC',
    currency: 'USD',
    multiplier: 1,
    tick_size: '0.10',
    expiry: '2026-12-28',
  },
  {
    symbol: 'RELIANCE.NS',
    type: 'equity',
    currency: 'INR',
    multiplier: 1,
    tick_size: '0.05',
  },
  {
    symbol: 'EURUSD=X',
    type: 'equity',
    currency: 'USD',
    multiplier: 1,
    tick_size: '0.0001',
  },
  {
    symbol: 'GC=F',
    type: 'future',
    underlying: 'GOLD',
    currency: 'USD',
    multiplier: 100,
    tick_size: '0.10',
    expiry: '2026-12-28',
  },
  {
    symbol: 'ESZ6',
    type: 'future',
    underlying: 'SPX',
    currency: 'USD',
    multiplier: 50,
    tick_size: '0.25',
    expiry: '2026-12-18',
  },
  {
    symbol: 'NQZ6',
    type: 'future',
    underlying: 'NDX',
    currency: 'USD',
    multiplier: 20,
    tick_size: '0.25',
    expiry: '2026-12-18',
  },
  {
    symbol: 'SPY261218C00550000',
    type: 'option',
    underlying: 'SPY',
    right: 'call',
    strike: '550.00',
    currency: 'USD',
    multiplier: 100,
    tick_size: '0.01',
    expiry: '2026-12-18',
  },
  {
    symbol: 'SPY261218P00500000',
    type: 'option',
    underlying: 'SPY',
    right: 'put',
    strike: '500.00',
    currency: 'USD',
    multiplier: 100,
    tick_size: '0.01',
    expiry: '2026-12-18',
  },
  {
    symbol: 'UST10Y',
    type: 'bond',
    currency: 'USD',
    multiplier: 1,
    tick_size: '0.01',
    coupon_rate: '0.0425',
    coupon_frequency: 2,
    day_count: 'act_act_icma',
    maturity: '2034-11-15',
  },
  {
    symbol: 'CL=F',
    type: 'future',
    underlying: 'CRUDE_WTI',
    currency: 'USD',
    multiplier: 1000,
    tick_size: '0.01',
    expiry: '2026-12-20',
  },
  {
    symbol: 'SI=F',
    type: 'future',
    underlying: 'SILVER',
    currency: 'USD',
    multiplier: 5000,
    tick_size: '0.005',
    expiry: '2026-12-28',
  },
];

export interface CommodityDefinition {
  symbol: string;
  name: string;
  category: 'energy' | 'precious_metals' | 'industrial_metals' | 'agriculture';
  underlying: string;
  multiplier: number;
  tickSize: string;
  currency: string;
  spotPrice: number;
  change24h: number;
  changePct: number;
  termStructure: 'Contango' | 'Backwardation';
  rollYieldBps: number;
  annualizedVolatility: number;
  unit: string;
  liquidity: 'Deep' | 'High' | 'Moderate';
}

export const COMMODITY_CATALOG: CommodityDefinition[] = [
  // Precious Metals
  {
    symbol: 'GC=F',
    name: 'Gold (COMEX)',
    category: 'precious_metals',
    underlying: 'GOLD',
    multiplier: 100,
    tickSize: '0.10',
    currency: 'USD',
    spotPrice: 2685.4,
    change24h: 18.2,
    changePct: 0.68,
    termStructure: 'Contango',
    rollYieldBps: -12,
    annualizedVolatility: 0.14,
    unit: '$/troy oz',
    liquidity: 'Deep',
  },
  {
    symbol: 'SI=F',
    name: 'Silver (COMEX)',
    category: 'precious_metals',
    underlying: 'SILVER',
    multiplier: 5000,
    tickSize: '0.005',
    currency: 'USD',
    spotPrice: 31.85,
    change24h: 0.42,
    changePct: 1.34,
    termStructure: 'Contango',
    rollYieldBps: -18,
    annualizedVolatility: 0.26,
    unit: '$/troy oz',
    liquidity: 'High',
  },
  {
    symbol: 'PL=F',
    name: 'Platinum (NYMEX)',
    category: 'precious_metals',
    underlying: 'PLATINUM',
    multiplier: 50,
    tickSize: '0.10',
    currency: 'USD',
    spotPrice: 978.5,
    change24h: -4.3,
    changePct: -0.44,
    termStructure: 'Contango',
    rollYieldBps: -10,
    annualizedVolatility: 0.22,
    unit: '$/troy oz',
    liquidity: 'High',
  },
  {
    symbol: 'PA=F',
    name: 'Palladium (NYMEX)',
    category: 'precious_metals',
    underlying: 'PALLADIUM',
    multiplier: 100,
    tickSize: '0.50',
    currency: 'USD',
    spotPrice: 1025.0,
    change24h: -12.5,
    changePct: -1.21,
    termStructure: 'Backwardation',
    rollYieldBps: 24,
    annualizedVolatility: 0.35,
    unit: '$/troy oz',
    liquidity: 'Moderate',
  },

  // Energy
  {
    symbol: 'CL=F',
    name: 'WTI Crude Oil (NYMEX)',
    category: 'energy',
    underlying: 'CRUDE_WTI',
    multiplier: 1000,
    tickSize: '0.01',
    currency: 'USD',
    spotPrice: 71.24,
    change24h: 1.15,
    changePct: 1.64,
    termStructure: 'Backwardation',
    rollYieldBps: 35,
    annualizedVolatility: 0.32,
    unit: '$/barrel',
    liquidity: 'Deep',
  },
  {
    symbol: 'BZ=F',
    name: 'Brent Crude Oil (ICE)',
    category: 'energy',
    underlying: 'CRUDE_BRENT',
    multiplier: 1000,
    tickSize: '0.01',
    currency: 'USD',
    spotPrice: 75.18,
    change24h: 0.98,
    changePct: 1.32,
    termStructure: 'Backwardation',
    rollYieldBps: 30,
    annualizedVolatility: 0.3,
    unit: '$/barrel',
    liquidity: 'Deep',
  },
  {
    symbol: 'NG=F',
    name: 'Natural Gas (NYMEX)',
    category: 'energy',
    underlying: 'NAT_GAS',
    multiplier: 10000,
    tickSize: '0.001',
    currency: 'USD',
    spotPrice: 3.12,
    change24h: -0.08,
    changePct: -2.5,
    termStructure: 'Contango',
    rollYieldBps: -45,
    annualizedVolatility: 0.52,
    unit: '$/MMBtu',
    liquidity: 'High',
  },
  {
    symbol: 'RB=F',
    name: 'RBOB Gasoline (NYMEX)',
    category: 'energy',
    underlying: 'GASOLINE',
    multiplier: 42000,
    tickSize: '0.0001',
    currency: 'USD',
    spotPrice: 2.05,
    change24h: 0.03,
    changePct: 1.48,
    termStructure: 'Backwardation',
    rollYieldBps: 20,
    annualizedVolatility: 0.34,
    unit: '$/gal',
    liquidity: 'High',
  },

  // Industrial Metals
  {
    symbol: 'HG=F',
    name: 'Copper (COMEX)',
    category: 'industrial_metals',
    underlying: 'COPPER',
    multiplier: 25000,
    tickSize: '0.0005',
    currency: 'USD',
    spotPrice: 4.18,
    change24h: 0.05,
    changePct: 1.21,
    termStructure: 'Contango',
    rollYieldBps: -8,
    annualizedVolatility: 0.24,
    unit: '$/lb',
    liquidity: 'Deep',
  },
  {
    symbol: 'ALI=F',
    name: 'Aluminum (COMEX)',
    category: 'industrial_metals',
    underlying: 'ALUMINUM',
    multiplier: 25,
    tickSize: '0.50',
    currency: 'USD',
    spotPrice: 2620.0,
    change24h: 15.0,
    changePct: 0.58,
    termStructure: 'Contango',
    rollYieldBps: -6,
    annualizedVolatility: 0.2,
    unit: '$/tonne',
    liquidity: 'Moderate',
  },

  // Agriculture
  {
    symbol: 'ZW=F',
    name: 'Chicago Wheat (CBOT)',
    category: 'agriculture',
    underlying: 'WHEAT',
    multiplier: 5000,
    tickSize: '0.25',
    currency: 'USD',
    spotPrice: 558.5,
    change24h: 4.25,
    changePct: 0.77,
    termStructure: 'Contango',
    rollYieldBps: -22,
    annualizedVolatility: 0.28,
    unit: 'cents/bu',
    liquidity: 'High',
  },
  {
    symbol: 'ZC=F',
    name: 'Corn (CBOT)',
    category: 'agriculture',
    underlying: 'CORN',
    multiplier: 5000,
    tickSize: '0.25',
    currency: 'USD',
    spotPrice: 432.0,
    change24h: -1.75,
    changePct: -0.4,
    termStructure: 'Contango',
    rollYieldBps: -15,
    annualizedVolatility: 0.22,
    unit: 'cents/bu',
    liquidity: 'High',
  },
  {
    symbol: 'ZS=F',
    name: 'Soybeans (CBOT)',
    category: 'agriculture',
    underlying: 'SOYBEANS',
    multiplier: 5000,
    tickSize: '0.25',
    currency: 'USD',
    spotPrice: 994.25,
    change24h: 6.5,
    changePct: 0.66,
    termStructure: 'Contango',
    rollYieldBps: -12,
    annualizedVolatility: 0.21,
    unit: 'cents/bu',
    liquidity: 'High',
  },
  {
    symbol: 'KC=F',
    name: 'Coffee (ICE)',
    category: 'agriculture',
    underlying: 'COFFEE',
    multiplier: 37500,
    tickSize: '0.05',
    currency: 'USD',
    spotPrice: 285.4,
    change24h: 8.9,
    changePct: 3.22,
    termStructure: 'Backwardation',
    rollYieldBps: 42,
    annualizedVolatility: 0.38,
    unit: 'cents/lb',
    liquidity: 'High',
  },
  {
    symbol: 'SB=F',
    name: 'Sugar #11 (ICE)',
    category: 'agriculture',
    underlying: 'SUGAR',
    multiplier: 112000,
    tickSize: '0.01',
    currency: 'USD',
    spotPrice: 21.65,
    change24h: -0.32,
    changePct: -1.46,
    termStructure: 'Backwardation',
    rollYieldBps: 18,
    annualizedVolatility: 0.29,
    unit: 'cents/lb',
    liquidity: 'Moderate',
  },
];

/** Returns the real-time institutional exchange or regulatory feed source for an instrument. */
export function getInstrumentDataSource(item: InstrumentItem): string {
  const sym = item.symbol.toUpperCase().trim();
  if (sym.endsWith('USDT') || sym.endsWith('BUSD') || sym.endsWith('USDC') || sym.startsWith('BTC') || sym.startsWith('ETH') || sym.startsWith('SOL')) {
    return 'Binance / Coinbase (24/7)';
  }
  if (sym.endsWith('.NS') || sym.endsWith('.BO')) {
    return 'NSE / BSE (Yahoo)';
  }
  if (sym.endsWith('=X')) {
    return 'FX Interbank (Yahoo)';
  }
  if (sym.endsWith('=F')) {
    return 'CME / ICE Futures (Yahoo)';
  }
  switch (item.type) {
    case 'future':
      return sym.startsWith('ES') || sym.startsWith('NQ') ? 'CME Globex' : 'CME / ICE';
    case 'option':
      return 'CBOE OPRA / Yahoo';
    case 'bond':
      return 'GovPX / TRACE';
    case 'swap':
      return 'OTC / ISDA Fix';
    case 'equity':
    default:
      return 'Primary Exchange (SIP / Yahoo)';
  }
}
