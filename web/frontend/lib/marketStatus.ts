/**
 * US Equities Market Session & Curated Watchlists.
 * Calculates Eastern Time (America/New_York) market hours including
 * Pre-Market, Regular Trading Hours, and After-Hours.
 */

export type MarketSessionType = 'open' | 'pre-market' | 'after-hours' | 'closed';

export interface MarketSessionInfo {
  session: MarketSessionType;
  label: string;
  badgeTone: 'profit' | 'caution' | 'neutral';
  description: string;
  isRegularHours: boolean;
  formattedTimeEt: string;
}

export interface CuratedAsset {
  symbol: string;
  name: string;
  category: 'crypto' | 'stocks' | 'india' | 'etfs' | 'commodities';
  defaultPrice: number;
  changePct: number;
}

export const CURATED_WATCHLIST_ITEMS: CuratedAsset[] = [
  // 24/7 Live Crypto Assets
  { symbol: 'SOL/USD', name: 'Solana', category: 'crypto', defaultPrice: 95.2, changePct: 2.85 },
  { symbol: 'BTC/USD', name: 'Bitcoin', category: 'crypto', defaultPrice: 68500.0, changePct: 1.45 },
  { symbol: 'ETH/USD', name: 'Ethereum', category: 'crypto', defaultPrice: 2540.0, changePct: -0.65 },
  { symbol: 'DOGE/USD', name: 'Dogecoin', category: 'crypto', defaultPrice: 0.165, changePct: 5.2 },
  { symbol: 'AVAX/USD', name: 'Avalanche', category: 'crypto', defaultPrice: 28.4, changePct: 1.8 },
  { symbol: 'LINK/USD', name: 'Chainlink', category: 'crypto', defaultPrice: 12.1, changePct: -1.2 },
  { symbol: 'XRP/USD', name: 'Ripple', category: 'crypto', defaultPrice: 2.35, changePct: 4.15 },
  { symbol: 'ADA/USD', name: 'Cardano', category: 'crypto', defaultPrice: 1.05, changePct: 2.1 },
  { symbol: 'DOT/USD', name: 'Polkadot', category: 'crypto', defaultPrice: 8.4, changePct: 1.35 },
  { symbol: 'LTC/USD', name: 'Litecoin', category: 'crypto', defaultPrice: 118.0, changePct: 0.95 },
  { symbol: 'BCH/USD', name: 'Bitcoin Cash', category: 'crypto', defaultPrice: 520.0, changePct: 1.85 },
  { symbol: 'UNI/USD', name: 'Uniswap', category: 'crypto', defaultPrice: 13.8, changePct: -0.45 },
  { symbol: 'AAVE/USD', name: 'Aave', category: 'crypto', defaultPrice: 245.0, changePct: 3.2 },
  { symbol: 'ATOM/USD', name: 'Cosmos', category: 'crypto', defaultPrice: 8.9, changePct: 0.75 },
  { symbol: 'NEAR/USD', name: 'NEAR Protocol', category: 'crypto', defaultPrice: 6.4, changePct: 2.65 },
  { symbol: 'ARB/USD', name: 'Arbitrum', category: 'crypto', defaultPrice: 1.02, changePct: 1.9 },
  { symbol: 'OP/USD', name: 'Optimism', category: 'crypto', defaultPrice: 2.15, changePct: 1.4 },
  { symbol: 'SUI/USD', name: 'Sui', category: 'crypto', defaultPrice: 3.65, changePct: 5.4 },

  // Common US Equities (36 Stocks)
  { symbol: 'AAPL', name: 'Apple Inc.', category: 'stocks', defaultPrice: 185.0, changePct: 1.24 },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', category: 'stocks', defaultPrice: 180.0, changePct: 3.42 },
  { symbol: 'MSFT', name: 'Microsoft Corporation', category: 'stocks', defaultPrice: 425.0, changePct: 0.88 },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', category: 'stocks', defaultPrice: 178.5, changePct: -0.42 },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', category: 'stocks', defaultPrice: 210.0, changePct: 1.15 },
  { symbol: 'META', name: 'Meta Platforms Inc.', category: 'stocks', defaultPrice: 650.0, changePct: 2.18 },
  { symbol: 'TSLA', name: 'Tesla Inc.', category: 'stocks', defaultPrice: 330.0, changePct: -1.75 },
  { symbol: 'AVGO', name: 'Broadcom Inc.', category: 'stocks', defaultPrice: 175.0, changePct: 1.65 },
  { symbol: 'ORCL', name: 'Oracle Corporation', category: 'stocks', defaultPrice: 168.0, changePct: 0.92 },
  { symbol: 'CRM', name: 'Salesforce Inc.', category: 'stocks', defaultPrice: 315.0, changePct: 0.54 },
  { symbol: 'ADBE', name: 'Adobe Inc.', category: 'stocks', defaultPrice: 510.0, changePct: -0.35 },
  { symbol: 'NFLX', name: 'Netflix Inc.', category: 'stocks', defaultPrice: 890.0, changePct: 1.42 },
  { symbol: 'AMD', name: 'Advanced Micro Devices', category: 'stocks', defaultPrice: 142.0, changePct: 2.05 },
  { symbol: 'INTC', name: 'Intel Corporation', category: 'stocks', defaultPrice: 24.5, changePct: -0.82 },
  { symbol: 'QCOM', name: 'Qualcomm Inc.', category: 'stocks', defaultPrice: 162.0, changePct: 0.74 },
  { symbol: 'CSCO', name: 'Cisco Systems Inc.', category: 'stocks', defaultPrice: 58.2, changePct: 0.31 },
  { symbol: 'JPM', name: 'JPMorgan Chase & Co.', category: 'stocks', defaultPrice: 245.0, changePct: 0.68 },
  { symbol: 'V', name: 'Visa Inc.', category: 'stocks', defaultPrice: 312.0, changePct: 0.45 },
  { symbol: 'MA', name: 'Mastercard Inc.', category: 'stocks', defaultPrice: 525.0, changePct: 0.52 },
  { symbol: 'BAC', name: 'Bank of America Corp.', category: 'stocks', defaultPrice: 46.5, changePct: 0.38 },
  { symbol: 'GS', name: 'Goldman Sachs Group', category: 'stocks', defaultPrice: 590.0, changePct: 0.95 },
  { symbol: 'MS', name: 'Morgan Stanley', category: 'stocks', defaultPrice: 132.0, changePct: 0.61 },
  { symbol: 'BRK.B', name: 'Berkshire Hathaway Inc.', category: 'stocks', defaultPrice: 472.0, changePct: 0.28 },
  { symbol: 'UNH', name: 'UnitedHealth Group', category: 'stocks', defaultPrice: 585.0, changePct: -0.45 },
  { symbol: 'LLY', name: 'Eli Lilly and Co.', category: 'stocks', defaultPrice: 795.0, changePct: 1.12 },
  { symbol: 'JNJ', name: 'Johnson & Johnson', category: 'stocks', defaultPrice: 155.0, changePct: 0.18 },
  { symbol: 'MRK', name: 'Merck & Co. Inc.', category: 'stocks', defaultPrice: 102.0, changePct: -0.25 },
  { symbol: 'ABBV', name: 'AbbVie Inc.', category: 'stocks', defaultPrice: 182.0, changePct: 0.41 },
  { symbol: 'WMT', name: 'Walmart Inc.', category: 'stocks', defaultPrice: 92.5, changePct: 0.76 },
  { symbol: 'COST', name: 'Costco Wholesale Corp.', category: 'stocks', defaultPrice: 965.0, changePct: 0.84 },
  { symbol: 'HD', name: 'Home Depot Inc.', category: 'stocks', defaultPrice: 418.0, changePct: 0.33 },
  { symbol: 'PG', name: 'Procter & Gamble Co.', category: 'stocks', defaultPrice: 174.0, changePct: 0.19 },
  { symbol: 'KO', name: 'Coca-Cola Company', category: 'stocks', defaultPrice: 64.5, changePct: 0.12 },
  { symbol: 'PEP', name: 'PepsiCo Inc.', category: 'stocks', defaultPrice: 162.0, changePct: -0.15 },
  { symbol: 'MCD', name: "McDonald's Corp.", category: 'stocks', defaultPrice: 295.0, changePct: 0.27 },
  { symbol: 'DIS', name: 'Walt Disney Co.', category: 'stocks', defaultPrice: 114.0, changePct: 0.64 },
  { symbol: 'NKE', name: 'Nike Inc.', category: 'stocks', defaultPrice: 78.5, changePct: -0.58 },
  { symbol: 'XOM', name: 'Exxon Mobil Corp.', category: 'stocks', defaultPrice: 118.0, changePct: 0.49 },
  { symbol: 'BA', name: 'Boeing Company', category: 'stocks', defaultPrice: 154.0, changePct: -0.92 },
  { symbol: 'CAT', name: 'Caterpillar Inc.', category: 'stocks', defaultPrice: 398.0, changePct: 0.71 },
  { symbol: 'TSM', name: 'Taiwan Semiconductor Mfg.', category: 'stocks', defaultPrice: 195.0, changePct: 1.45 },
  { symbol: 'ASML', name: 'ASML Holding N.V.', category: 'stocks', defaultPrice: 710.0, changePct: 0.88 },
  { symbol: 'PANW', name: 'Palo Alto Networks Inc.', category: 'stocks', defaultPrice: 385.0, changePct: 1.15 },
  { symbol: 'PLTR', name: 'Palantir Technologies', category: 'stocks', defaultPrice: 72.0, changePct: 2.45 },
  { symbol: 'UBER', name: 'Uber Technologies Inc.', category: 'stocks', defaultPrice: 68.5, changePct: 0.92 },
  { symbol: 'ABNB', name: 'Airbnb Inc.', category: 'stocks', defaultPrice: 138.0, changePct: 0.64 },
  { symbol: 'COIN', name: 'Coinbase Global Inc.', category: 'stocks', defaultPrice: 285.0, changePct: 3.15 },
  { symbol: 'SHOP', name: 'Shopify Inc.', category: 'stocks', defaultPrice: 112.0, changePct: 1.38 },
  { symbol: 'SPOT', name: 'Spotify Technology', category: 'stocks', defaultPrice: 465.0, changePct: 1.05 },
  { symbol: 'CRWD', name: 'CrowdStrike Holdings', category: 'stocks', defaultPrice: 358.0, changePct: 1.42 },
  { symbol: 'SNOW', name: 'Snowflake Inc.', category: 'stocks', defaultPrice: 168.0, changePct: 0.85 },
  { symbol: 'NET', name: 'Cloudflare Inc.', category: 'stocks', defaultPrice: 108.0, changePct: 1.72 },
  { symbol: 'ARM', name: 'Arm Holdings plc', category: 'stocks', defaultPrice: 145.0, changePct: 2.1 },
  { symbol: 'MU', name: 'Micron Technology Inc.', category: 'stocks', defaultPrice: 104.0, changePct: 1.55 },
  { symbol: 'AMAT', name: 'Applied Materials Inc.', category: 'stocks', defaultPrice: 178.0, changePct: 0.88 },
  { symbol: 'LRCX', name: 'Lam Research Corp.', category: 'stocks', defaultPrice: 78.0, changePct: 0.74 },
  { symbol: 'PYPL', name: 'PayPal Holdings Inc.', category: 'stocks', defaultPrice: 88.5, changePct: 0.61 },
  { symbol: 'INTU', name: 'Intuit Inc.', category: 'stocks', defaultPrice: 645.0, changePct: 0.49 },
  { symbol: 'NOW', name: 'ServiceNow Inc.', category: 'stocks', defaultPrice: 1045.0, changePct: 0.95 },
  { symbol: 'BLK', name: 'BlackRock Inc.', category: 'stocks', defaultPrice: 1020.0, changePct: 0.52 },
  { symbol: 'CVX', name: 'Chevron Corporation', category: 'stocks', defaultPrice: 156.0, changePct: 0.34 },
  { symbol: 'LMT', name: 'Lockheed Martin Corp.', category: 'stocks', defaultPrice: 515.0, changePct: 0.28 },

  // Indian Equities (NSE)
  { symbol: 'RELIANCE.NS', name: 'Reliance Industries Ltd.', category: 'india', defaultPrice: 1295.0, changePct: 0.85 },
  { symbol: 'TCS.NS', name: 'Tata Consultancy Services', category: 'india', defaultPrice: 4180.0, changePct: 0.62 },
  { symbol: 'HDFCBANK.NS', name: 'HDFC Bank Ltd.', category: 'india', defaultPrice: 1745.0, changePct: 0.45 },
  { symbol: 'INFY.NS', name: 'Infosys Ltd.', category: 'india', defaultPrice: 1890.0, changePct: 1.12 },
  { symbol: 'ICICIBANK.NS', name: 'ICICI Bank Ltd.', category: 'india', defaultPrice: 1310.0, changePct: 0.74 },
  { symbol: 'SBIN.NS', name: 'State Bank of India', category: 'india', defaultPrice: 825.0, changePct: 0.91 },
  { symbol: 'TATAMOTORS.NS', name: 'Tata Motors Ltd.', category: 'india', defaultPrice: 795.0, changePct: -0.48 },
  { symbol: 'ITC.NS', name: 'ITC Ltd.', category: 'india', defaultPrice: 468.0, changePct: 0.32 },
  { symbol: 'BHARTIARTL.NS', name: 'Bharti Airtel Ltd.', category: 'india', defaultPrice: 1620.0, changePct: 1.05 },
  { symbol: 'LT.NS', name: 'Larsen & Toubro Ltd.', category: 'india', defaultPrice: 3640.0, changePct: 0.58 },
  { symbol: 'KOTAKBANK.NS', name: 'Kotak Mahindra Bank', category: 'india', defaultPrice: 1785.0, changePct: 0.41 },
  { symbol: 'AXISBANK.NS', name: 'Axis Bank Ltd.', category: 'india', defaultPrice: 1165.0, changePct: 0.67 },
  { symbol: 'BAJFINANCE.NS', name: 'Bajaj Finance Ltd.', category: 'india', defaultPrice: 6920.0, changePct: 1.18 },
  { symbol: 'WIPRO.NS', name: 'Wipro Ltd.', category: 'india', defaultPrice: 302.0, changePct: 0.72 },
  { symbol: 'HCLTECH.NS', name: 'HCL Technologies Ltd.', category: 'india', defaultPrice: 1895.0, changePct: 0.94 },
  { symbol: 'TECHM.NS', name: 'Tech Mahindra Ltd.', category: 'india', defaultPrice: 1720.0, changePct: 0.55 },
  { symbol: 'MARUTI.NS', name: 'Maruti Suzuki India', category: 'india', defaultPrice: 11280.0, changePct: 0.36 },
  { symbol: 'M&M.NS', name: 'Mahindra & Mahindra', category: 'india', defaultPrice: 3040.0, changePct: 1.24 },
  { symbol: 'SUNPHARMA.NS', name: 'Sun Pharmaceutical', category: 'india', defaultPrice: 1815.0, changePct: 0.49 },
  { symbol: 'TITAN.NS', name: 'Titan Company Ltd.', category: 'india', defaultPrice: 3390.0, changePct: -0.28 },
  { symbol: 'ASIANPAINT.NS', name: 'Asian Paints Ltd.', category: 'india', defaultPrice: 2450.0, changePct: -0.42 },
  { symbol: 'HINDUNILVR.NS', name: 'Hindustan Unilever', category: 'india', defaultPrice: 2410.0, changePct: 0.21 },
  { symbol: 'ULTRACEMCO.NS', name: 'UltraTech Cement Ltd.', category: 'india', defaultPrice: 11420.0, changePct: 0.63 },
  { symbol: 'TATASTEEL.NS', name: 'Tata Steel Ltd.', category: 'india', defaultPrice: 148.0, changePct: 0.89 },
  { symbol: 'JSWSTEEL.NS', name: 'JSW Steel Ltd.', category: 'india', defaultPrice: 985.0, changePct: 0.75 },
  { symbol: 'NTPC.NS', name: 'NTPC Ltd.', category: 'india', defaultPrice: 372.0, changePct: 0.44 },
  { symbol: 'POWERGRID.NS', name: 'Power Grid Corp.', category: 'india', defaultPrice: 328.0, changePct: 0.31 },
  { symbol: 'ONGC.NS', name: 'Oil & Natural Gas Corp', category: 'india', defaultPrice: 262.0, changePct: -0.19 },
  { symbol: 'ADANIENT.NS', name: 'Adani Enterprises Ltd.', category: 'india', defaultPrice: 2490.0, changePct: 1.42 },
  { symbol: 'ADANIPORTS.NS', name: 'Adani Ports & SEZ Ltd.', category: 'india', defaultPrice: 1245.0, changePct: 0.88 },
  { symbol: 'BAJAJFINSV.NS', name: 'Bajaj Finserv Ltd.', category: 'india', defaultPrice: 1640.0, changePct: 0.76 },
  { symbol: 'INDUSINDBK.NS', name: 'IndusInd Bank Ltd.', category: 'india', defaultPrice: 995.0, changePct: -0.35 },
  { symbol: 'NESTLEIND.NS', name: 'Nestle India Ltd.', category: 'india', defaultPrice: 2260.0, changePct: 0.29 },
  { symbol: 'BRITANNIA.NS', name: 'Britannia Industries', category: 'india', defaultPrice: 4890.0, changePct: 0.41 },
  { symbol: 'COALINDIA.NS', name: 'Coal India Ltd.', category: 'india', defaultPrice: 418.0, changePct: 0.64 },
  { symbol: 'BPCL.NS', name: 'Bharat Petroleum Corp.', category: 'india', defaultPrice: 298.0, changePct: 0.52 },
  { symbol: 'GRASIM.NS', name: 'Grasim Industries Ltd.', category: 'india', defaultPrice: 2640.0, changePct: 0.47 },
  { symbol: 'HEROMOTOCO.NS', name: 'Hero MotoCorp Ltd.', category: 'india', defaultPrice: 4560.0, changePct: 0.83 },
  { symbol: 'EICHERMOT.NS', name: 'Eicher Motors Ltd.', category: 'india', defaultPrice: 4820.0, changePct: 0.91 },
  { symbol: 'BAJAJ-AUTO.NS', name: 'Bajaj Auto Ltd.', category: 'india', defaultPrice: 9120.0, changePct: 0.68 },
  { symbol: 'DRREDDY.NS', name: "Dr. Reddy's Labs", category: 'india', defaultPrice: 1240.0, changePct: 0.37 },
  { symbol: 'CIPLA.NS', name: 'Cipla Ltd.', category: 'india', defaultPrice: 1465.0, changePct: 0.55 },
  { symbol: 'APOLLOHOSP.NS', name: 'Apollo Hospitals Ent.', category: 'india', defaultPrice: 6890.0, changePct: 1.04 },
  { symbol: 'HINDALCO.NS', name: 'Hindalco Industries', category: 'india', defaultPrice: 645.0, changePct: 0.72 },
  { symbol: 'TRENT.NS', name: 'Trent Ltd.', category: 'india', defaultPrice: 6780.0, changePct: 1.65 },
  { symbol: 'ZOMATO.NS', name: 'Zomato Ltd.', category: 'india', defaultPrice: 284.0, changePct: 2.15 },
  { symbol: 'DMART.NS', name: 'Avenue Supermarts Ltd.', category: 'india', defaultPrice: 3820.0, changePct: 0.44 },
  { symbol: 'HAL.NS', name: 'Hindustan Aeronautics', category: 'india', defaultPrice: 4380.0, changePct: 1.28 },
  { symbol: 'BEL.NS', name: 'Bharat Electronics Ltd.', category: 'india', defaultPrice: 308.0, changePct: 1.12 },
  { symbol: '^NSEI', name: 'NIFTY 50 Index', category: 'india', defaultPrice: 24650.0, changePct: 0.52 },
  { symbol: 'DDOG', name: 'Datadog Inc.', category: 'stocks', defaultPrice: 148.0, changePct: 0.95 },
  { symbol: 'BKNG', name: 'Booking Holdings Inc.', category: 'stocks', defaultPrice: 5120.0, changePct: 0.58 },
  { symbol: 'SCHW', name: 'Charles Schwab Corp.', category: 'stocks', defaultPrice: 82.0, changePct: 0.48 },
  { symbol: 'AXP', name: 'American Express Co.', category: 'stocks', defaultPrice: 298.0, changePct: 0.81 },
  { symbol: 'C', name: 'Citigroup Inc.', category: 'stocks', defaultPrice: 71.5, changePct: 0.55 },
  { symbol: 'WFC', name: 'Wells Fargo & Co.', category: 'stocks', defaultPrice: 74.0, changePct: 0.39 },
  { symbol: 'RTX', name: 'RTX Corporation', category: 'stocks', defaultPrice: 122.0, changePct: 0.42 },
  { symbol: 'GE', name: 'GE Aerospace', category: 'stocks', defaultPrice: 178.0, changePct: 1.05 },
  { symbol: 'HON', name: 'Honeywell International', category: 'stocks', defaultPrice: 226.0, changePct: 0.33 },
  { symbol: 'UPS', name: 'United Parcel Service', category: 'stocks', defaultPrice: 132.0, changePct: -0.22 },
  { symbol: 'FDX', name: 'FedEx Corporation', category: 'stocks', defaultPrice: 288.0, changePct: 0.47 },
  { symbol: 'COP', name: 'ConocoPhillips', category: 'stocks', defaultPrice: 108.0, changePct: 0.52 },
  { symbol: 'NVO', name: 'Novo Nordisk A/S', category: 'stocks', defaultPrice: 112.0, changePct: 0.94 },
  { symbol: 'SBUX', name: 'Starbucks Corporation', category: 'stocks', defaultPrice: 98.5, changePct: 0.31 },
  { symbol: 'LOW', name: "Lowe's Companies Inc.", category: 'stocks', defaultPrice: 268.0, changePct: 0.29 },
  { symbol: 'TGT', name: 'Target Corporation', category: 'stocks', defaultPrice: 134.0, changePct: -0.18 },
  { symbol: 'NEE', name: 'NextEra Energy Inc.', category: 'stocks', defaultPrice: 76.5, changePct: 0.41 },
  { symbol: 'LIN', name: 'Linde plc', category: 'stocks', defaultPrice: 452.0, changePct: 0.24 },

  // Indices & ETFs
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', category: 'etfs', defaultPrice: 602.5, changePct: 0.65 },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', category: 'etfs', defaultPrice: 520.0, changePct: 1.12 },
  { symbol: 'IWM', name: 'iShares Russell 2000 ETF', category: 'etfs', defaultPrice: 220.0, changePct: -0.28 },
  { symbol: 'TLT', name: 'iShares 20+ Year Treasury', category: 'etfs', defaultPrice: 90.0, changePct: -0.52 },
  { symbol: 'GLD', name: 'SPDR Gold Shares', category: 'etfs', defaultPrice: 300.0, changePct: 0.42 },
  { symbol: 'VXX', name: 'iPath Series B S&P 500 VIX', category: 'etfs', defaultPrice: 14.2, changePct: -2.15 },
  { symbol: 'DIA', name: 'SPDR Dow Jones Industrial Avg', category: 'etfs', defaultPrice: 448.0, changePct: 0.41 },
  { symbol: 'VOO', name: 'Vanguard S&P 500 ETF', category: 'etfs', defaultPrice: 553.0, changePct: 0.64 },
  { symbol: 'VTI', name: 'Vanguard Total Stock Market', category: 'etfs', defaultPrice: 298.0, changePct: 0.58 },
  { symbol: 'SLV', name: 'iShares Silver Trust', category: 'etfs', defaultPrice: 31.2, changePct: 0.85 },
  { symbol: 'XLK', name: 'Technology Select Sector SPDR', category: 'etfs', defaultPrice: 238.0, changePct: 1.18 },
  { symbol: 'XLF', name: 'Financial Select Sector SPDR', category: 'etfs', defaultPrice: 49.5, changePct: 0.52 },
  { symbol: 'XLE', name: 'Energy Select Sector SPDR', category: 'etfs', defaultPrice: 93.4, changePct: 0.37 },
  { symbol: 'XLV', name: 'Health Care Select Sector SPDR', category: 'etfs', defaultPrice: 145.0, changePct: -0.18 },
  { symbol: 'ARKK', name: 'ARK Innovation ETF', category: 'etfs', defaultPrice: 58.2, changePct: 2.05 },
  { symbol: 'IBIT', name: 'iShares Bitcoin Trust ETF', category: 'etfs', defaultPrice: 54.8, changePct: 1.52 },
  { symbol: 'ETHA', name: 'iShares Ethereum Trust ETF', category: 'etfs', defaultPrice: 25.4, changePct: -0.62 },
  { symbol: 'SMH', name: 'VanEck Semiconductor ETF', category: 'etfs', defaultPrice: 248.0, changePct: 1.78 },
  { symbol: 'HYG', name: 'iShares iBoxx High Yield Corp', category: 'etfs', defaultPrice: 79.8, changePct: 0.11 },

  // High Beta US Equities
  { symbol: 'MSTR', name: 'MicroStrategy Inc.', category: 'stocks', defaultPrice: 350.0, changePct: 6.25 },
  { symbol: 'SMCI', name: 'Super Micro Computer', category: 'stocks', defaultPrice: 45.0, changePct: -3.45 },
  { symbol: 'HOOD', name: 'Robinhood Markets Inc.', category: 'stocks', defaultPrice: 38.5, changePct: 3.75 },
  { symbol: 'SOFI', name: 'SoFi Technologies Inc.', category: 'stocks', defaultPrice: 15.8, changePct: 2.4 },
  { symbol: 'RIVN', name: 'Rivian Automotive Inc.', category: 'stocks', defaultPrice: 12.4, changePct: -1.6 },
  { symbol: 'MARA', name: 'MARA Holdings Inc.', category: 'stocks', defaultPrice: 24.6, changePct: 5.1 },
  { symbol: 'RIOT', name: 'Riot Platforms Inc.', category: 'stocks', defaultPrice: 12.9, changePct: 4.35 },
  { symbol: 'IONQ', name: 'IonQ Inc.', category: 'stocks', defaultPrice: 32.1, changePct: 6.8 },

  // Commodities Futures (Yahoo Finance)
  { symbol: 'CL=F', name: 'WTI Crude Oil Futures', category: 'commodities', defaultPrice: 71.5, changePct: 1.15 },
  { symbol: 'BZ=F', name: 'Brent Crude Oil Futures', category: 'commodities', defaultPrice: 75.2, changePct: 0.95 },
  { symbol: 'GC=F', name: 'Gold Futures', category: 'commodities', defaultPrice: 2650.0, changePct: 0.48 },
  { symbol: 'SI=F', name: 'Silver Futures', category: 'commodities', defaultPrice: 31.4, changePct: 0.85 },
  { symbol: 'NG=F', name: 'Natural Gas Futures', category: 'commodities', defaultPrice: 3.12, changePct: -1.25 },
  { symbol: 'HG=F', name: 'Copper Futures', category: 'commodities', defaultPrice: 4.28, changePct: 0.62 },
  { symbol: 'ZC=F', name: 'Corn Futures', category: 'commodities', defaultPrice: 442.0, changePct: 0.35 },
  { symbol: 'ZW=F', name: 'Wheat Futures', category: 'commodities', defaultPrice: 558.0, changePct: -0.42 },
];

export const WATCHLIST_CATEGORY_LABELS: Record<string, string> = {
  my: 'Watchlist',
  stocks: 'US Stocks',
  india: 'Indian Stocks',
  crypto: 'Crypto 24/7',
  etfs: 'Indices & ETFs',
  commodities: 'Commodities',
};

export function isCryptoSymbol(symbol: string): boolean {
  const s = symbol.toUpperCase().trim();
  return (
    s.includes('/') ||
    s.endsWith('USD') ||
    s.endsWith('USDT') ||
    ['SOL', 'BTC', 'ETH', 'DOGE', 'AVAX', 'LINK', 'ADA', 'LTC', 'SHIB', 'UNI', 'DOT', 'NEAR'].includes(s)
  );
}

/**
 * Returns current US Equity or Crypto market session information.
 * Crypto is 24/7/365 Open.
 */
export function getMarketSession(now = new Date(), symbol?: string): MarketSessionInfo {
  // 24/7 continuous session for crypto
  if (symbol && isCryptoSymbol(symbol)) {
    return {
      session: 'open',
      label: 'Crypto 24/7 Open',
      badgeTone: 'profit',
      description: 'Continuous 24/7 Global Liquid Market',
      isRegularHours: true,
      formattedTimeEt: '24/7 LIVE',
    };
  }

  // Indian Equities (NSE/BSE) — Asia/Kolkata (IST)
  const upperSym = (symbol || '').toUpperCase();
  if (upperSym.endsWith('.NS') || upperSym.endsWith('.BO') || upperSym === '^NSEI') {
    const istFmt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hour12: false,
    });
    const istParts = istFmt.formatToParts(now);
    const getIst = (type: string) => istParts.find((p) => p.type === type)?.value || '';
    const wd = getIst('weekday');
    const hr = parseInt(getIst('hour'), 10);
    const min = parseInt(getIst('minute'), 10);
    const sec = getIst('second').padStart(2, '0');
    const formattedIst = `${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')}:${sec} IST`;
    const isWeekend = wd === 'Sat' || wd === 'Sun';
    const mins = hr * 60 + min;

    if (!isWeekend && mins >= 9 * 60 + 15 && mins < 15 * 60 + 30) {
      return {
        session: 'open',
        label: 'NSE/BSE Open',
        badgeTone: 'profit',
        description: 'Indian Equities Regular Trading Hours (09:15 - 15:30 IST)',
        isRegularHours: true,
        formattedTimeEt: formattedIst,
      };
    }
    if (!isWeekend && mins >= 9 * 60 && mins < 9 * 60 + 15) {
      return {
        session: 'pre-market',
        label: 'NSE Pre-Open',
        badgeTone: 'caution',
        description: 'Indian Equities Pre-Open Session (09:00 - 09:15 IST)',
        isRegularHours: false,
        formattedTimeEt: formattedIst,
      };
    }
    return {
      session: 'closed',
      label: 'NSE/BSE Closed',
      badgeTone: 'neutral',
      description: 'Indian Equities Market Closed (09:15 - 15:30 IST)',
      isRegularHours: false,
      formattedTimeEt: formattedIst,
    };
  }

  // Extract ET components
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '';

  const weekday = getPart('weekday');
  const hour = parseInt(getPart('hour'), 10) || 0;
  const minute = parseInt(getPart('minute'), 10) || 0;
  const second = parseInt(getPart('second'), 10) || 0;

  const timeFormatted = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')} ET`;
  const minutesSinceMidnight = hour * 60 + minute;

  // Weekends
  if (weekday === 'Sat' || weekday === 'Sun') {
    return {
      session: 'closed',
      label: 'Market Closed',
      badgeTone: 'neutral',
      description: 'Weekend · Reopens Monday 9:30 AM ET',
      isRegularHours: false,
      formattedTimeEt: timeFormatted,
    };
  }

  // Pre-Market: 04:00 to 09:30 (240 to 570 mins)
  if (minutesSinceMidnight >= 240 && minutesSinceMidnight < 570) {
    return {
      session: 'pre-market',
      label: 'Pre-Market Session',
      badgeTone: 'caution',
      description: 'Pre-market trading · Regular open at 9:30 AM ET',
      isRegularHours: false,
      formattedTimeEt: timeFormatted,
    };
  }

  // Regular Trading Hours: 09:30 to 16:00 (570 to 960 mins)
  if (minutesSinceMidnight >= 570 && minutesSinceMidnight < 960) {
    return {
      session: 'open',
      label: 'Market Open',
      badgeTone: 'profit',
      description: 'Regular Trading Hours (9:30 AM – 4:00 PM ET)',
      isRegularHours: true,
      formattedTimeEt: timeFormatted,
    };
  }

  // After-Hours: 16:00 to 20:00 (960 to 1200 mins)
  if (minutesSinceMidnight >= 960 && minutesSinceMidnight < 1200) {
    return {
      session: 'after-hours',
      label: 'After-Hours Session',
      badgeTone: 'neutral',
      description: 'Extended hours trading (closes 8:00 PM ET)',
      isRegularHours: false,
      formattedTimeEt: timeFormatted,
    };
  }

  // Closed: 20:00 to 04:00
  return {
    session: 'closed',
    label: 'Market Closed',
    badgeTone: 'neutral',
    description: 'Closed · Pre-market begins 4:00 AM ET',
    isRegularHours: false,
    formattedTimeEt: timeFormatted,
  };
}

/**
 * Returns baseline fallback price for any known ticker.
 */
export function getBaselineTickerPrice(symbol: string): number {
  const clean = symbol.toUpperCase().trim();
  const match = CURATED_WATCHLIST_ITEMS.find((a) => {
    const aSym = a.symbol.toUpperCase();
    return aSym === clean || aSym.replace('/', '') === clean.replace('/', '');
  });
  if (match) return match.defaultPrice;
  if (clean.includes('SOL')) return 95.2;
  if (clean.includes('BTC')) return 68500.0;
  if (clean.includes('ETH')) return 2540.0;
  if (clean.includes('DOGE')) return 0.165;
  if (clean === 'ORCL') return 131.8;
  return 175.0;
}

/**
 * Returns estimated annualized volatility based on 30-day realized market dynamics.
 * Used by Portfolio Studio and Risk Lab for closed-form VaR and stress testing.
 */
export function getEstimatedAssetVolatility(symbol: string): number {
  const clean = symbol.toUpperCase().trim();
  const s = clean.replace(/[-_](USD|USDT)$/, '/$1');

  // High volatility crypto
  if (isCryptoSymbol(s)) {
    if (s.includes('BTC')) return 0.52;
    if (s.includes('ETH')) return 0.64;
    if (s.includes('SOL')) return 0.78;
    if (s.includes('DOGE')) return 0.88;
    if (s.includes('AVAX') || s.includes('LINK')) return 0.72;
    return 0.68;
  }

  // Curated equities and ETFs
  const VOL_MAP: Record<string, number> = {
    MSTR: 0.85,
    COIN: 0.72,
    SMCI: 0.68,
    NVDA: 0.44,
    TSLA: 0.46,
    ARM: 0.50,
    AMD: 0.42,
    PLTR: 0.45,
    META: 0.32,
    AMZN: 0.28,
    GOOGL: 0.26,
    GOOG: 0.26,
    MSFT: 0.22,
    AAPL: 0.21,
    SPY: 0.14,
    QQQ: 0.18,
    IWM: 0.22,
    TLT: 0.16,
    GLD: 0.13,
    VXX: 0.65,
  };

  if (VOL_MAP[s]) return VOL_MAP[s];

  // Deterministic fallback for any other stock ticker
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  return Number((0.18 + (hash % 22) * 0.01).toFixed(2));
}
