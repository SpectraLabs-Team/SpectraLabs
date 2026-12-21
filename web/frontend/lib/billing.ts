/**
 * Client-side billing, GST calculation, Razorpay Checkout integration, and subscription utilities.
 * Compliant with Indian GST laws (HSN/SAC 998314 - IT & SaaS Services).
 */

export type PlanTier = 'free' | 'plus' | 'pro' | 'institutional';
export type BillingInterval = 'monthly' | 'yearly';
export type SubscriptionStatus = 'active' | 'authenticated' | 'pending' | 'halted' | 'canceled' | 'expired';

export interface PlanFeature {
  name: string;
  included: boolean;
  tooltip?: string;
}

export interface PlanItem {
  tier: PlanTier;
  name: string;
  tagline: string;
  monthlyPriceInr: number;
  yearlyPriceInr: number;
  monthlyPricePaisa: number;
  yearlyPricePaisa: number;
  features: string[];
  recommended?: boolean;
}

export const PLANS_CATALOG: PlanItem[] = [
  {
    tier: 'free',
    name: 'Free Starter',
    tagline: 'Ideal for independent quants, students, and paper traders.',
    monthlyPriceInr: 0,
    yearlyPriceInr: 0,
    monthlyPricePaisa: 0,
    yearlyPricePaisa: 0,
    features: [
      '5 backtests per day (daily quota)',
      'EOD Indian market bars (NSE / BSE)',
      'Basic momentum & mean-reversion indicators',
      'Standard community support',
      'Personal single-user workspace',
    ],
  },
  {
    tier: 'plus',
    name: 'Plus Trader',
    tagline: 'Expanded computation limits, 15-min intraday bars, and custom formula indicators.',
    monthlyPriceInr: 499,
    yearlyPriceInr: 4990, // ~17% off (~2 months free)
    monthlyPricePaisa: 49900,
    yearlyPricePaisa: 499000,
    features: [
      '50 backtests per day with 15-minute & EOD bars',
      '3-year historical Parquet market data lake',
      '1,000 Monte Carlo simulation paths per portfolio',
      '2 concurrent backtest execution slots',
      'NSE/BSE Equities + Nifty & BankNifty F&O contracts',
      'Up to 10 saved custom formula indicators',
      'Live market streaming for 10 watchlist tickers',
      'Track up to 2 stocks in Notification Alerts ("Notify me on this")',
      'Standard email support (24-hour turnaround)',
    ],
    recommended: false,
  },
  {
    tier: 'pro',
    name: 'Pro Trader',
    tagline: 'High-performance research, real-time macro cues, and formula alerts.',
    monthlyPriceInr: 1199,
    yearlyPriceInr: 11990, // ~17% off (~2 months free)
    monthlyPricePaisa: 119900,
    yearlyPricePaisa: 1199000,
    features: [
      'Unlimited backtests & high-throughput queue',
      '9:00 AM GIFT Nifty overnight intelligence card',
      '1-minute real-time tick & bar data',
      'Formula-based alerts via Webhook & Telegram',
      'Live broker account integration (with non-advisory risk agreement)',
      'Track up to 10 stocks in Notification Alerts ("Notify me on this")',
      'Interactive Portfolio Lab & rebalancing',
      'Priority engine computation nodes',
    ],
    recommended: true,
  },
  {
    tier: 'institutional',
    name: 'Institutional Quant',
    tagline: 'Dedicated compute cluster, multi-seat collaboration, and custom APIs.',
    monthlyPriceInr: 7999,
    yearlyPriceInr: 79990,
    monthlyPricePaisa: 799900,
    yearlyPricePaisa: 7999000,
    features: [
      'Everything in Pro tier',
      'Full Institutional Risk Suite: Credit Risk (PD/LGD/ECL), CCR (PFE/WWR) & Credit Spread (CS01)',
      'Enterprise Suite: RBAC, Maker-Checker Approvals, EOD VaR Batch & Basel Backtesting',
      'High-Concurrency Parallel CPU Engine for Monte Carlo VaR & sweeps',
      'Multi-member workspaces with granular RBAC & priority API limits',
      'Direct REST & WebSocket Engine API access',
      'Live broker account integration + up to 25 tracked stock alerts',
      'Dedicated quant relationship manager & 99.9% uptime SLA',
    ],
  },
];

export const SELLER_METADATA = {
  legalName: 'MathVest Technologies Private Limited',
  gstin: '27AAPCS1234F1Z5',
  pan: 'AAPCS1234F',
  state: 'Maharashtra',
  stateCode: '27',
  hsnSac: '998314',
  address: 'Level 14, Platina Tower, Bandra Kurla Complex, Bandra East, Mumbai, Maharashtra 400051',
  supportEmail: 'billing@MathVest.in',
};

export const GST_STATE_MAP: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh (New)',
  '38': 'Ladakh',
};

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function validateGstin(gstin: string): { valid: boolean; stateCode?: string; stateName?: string; error?: string } {
  const trimmed = gstin.trim().toUpperCase();
  if (!trimmed) {
    return { valid: false, error: 'GSTIN cannot be empty.' };
  }
  if (!GSTIN_REGEX.test(trimmed)) {
    return {
      valid: false,
      error: 'Invalid 15-character GSTIN format (e.g. 27AAPCS1234F1Z5).',
    };
  }
  const stateCode = trimmed.slice(0, 2);
  const stateName = GST_STATE_MAP[stateCode] || 'Unknown State';
  return { valid: true, stateCode, stateName };
}

export interface TaxBreakdown {
  subtotalInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  totalInr: number;
  taxRatePercent: number;
  isIntraState: boolean;
}

export function calculateGstBreakdown(subtotalInr: number, customerStateCode: string): TaxBreakdown {
  const isIntraState = customerStateCode.trim() === SELLER_METADATA.stateCode;
  if (isIntraState) {
    const cgst = Math.round(subtotalInr * 0.09 * 100) / 100;
    const sgst = Math.round(subtotalInr * 0.09 * 100) / 100;
    return {
      subtotalInr,
      cgstInr: cgst,
      sgstInr: sgst,
      igstInr: 0,
      totalInr: Math.round((subtotalInr + cgst + sgst) * 100) / 100,
      taxRatePercent: 18,
      isIntraState: true,
    };
  }
  const igst = Math.round(subtotalInr * 0.18 * 100) / 100;
  return {
    subtotalInr,
    cgstInr: 0,
    sgstInr: 0,
    igstInr: igst,
    totalInr: Math.round((subtotalInr + igst) * 100) / 100,
    taxRatePercent: 18,
    isIntraState: false,
  };
}

export interface SubscriptionInfo {
  id: string;
  user_id: string;
  plan_tier: PlanTier;
  billing_interval: BillingInterval;
  status: SubscriptionStatus;
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
  features: string[];
}

export interface GstProfile {
  id?: string;
  user_id?: string;
  business_name: string;
  gstin?: string | null;
  pan?: string | null;
  billing_address: string;
  city: string;
  state: string;
  state_code: string;
  pincode: string;
}

export interface InvoiceRecord {
  id: string;
  invoice_number: string;
  plan_tier: string;
  billing_interval: string;
  hsn_sac: string;
  subtotal_paisa: number;
  cgst_paisa: number;
  sgst_paisa: number;
  igst_paisa: number;
  total_paisa: number;
  tax_rate_percent: number;
  currency: string;
  seller_gstin: string;
  customer_gstin?: string | null;
  customer_business_name: string;
  customer_state: string;
  customer_state_code: string;
  status: string;
  razorpay_payment_id?: string | null;
  paid_at: string;
  created_at: string;
}

/**
 * Dynamically loads the official Razorpay Checkout v1 script.
 */
export function loadRazorpayCheckoutScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(false);
    if ((window as unknown as { Razorpay?: unknown }).Razorpay) return resolve(true);

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export interface PlanLimitComparisonRow {
  feature: string;
  category: 'Computation & Engine Limits' | 'Market Data & Feeds' | 'Execution & Broker Integration' | 'Analytics & Scripting' | 'Workspaces & Support';
  tooltip?: string;
  free: string | boolean;
  plus: string | boolean;
  pro: string | boolean;
  institutional: string | boolean;
}

export const PLAN_LIMITS_COMPARISON: PlanLimitComparisonRow[] = [
  // Computation & Engine Limits
  {
    feature: 'Daily Backtests Quota',
    category: 'Computation & Engine Limits',
    tooltip: 'Number of strategy simulation runs allowed per 24-hour UTC window.',
    free: '5 runs / day',
    plus: '50 runs / day',
    pro: 'Unlimited',
    institutional: 'Unlimited (Dedicated queue)',
  },
  {
    feature: 'Concurrent Execution Slots',
    category: 'Computation & Engine Limits',
    tooltip: 'Parallel backtest and grid search jobs running simultaneously.',
    free: '1 slot',
    plus: '2 parallel slots',
    pro: '5 parallel slots',
    institutional: '20+ dedicated cluster slots',
  },
  {
    feature: 'Historical Data Horizon',
    category: 'Computation & Engine Limits',
    tooltip: 'Length of historical Parquet market bars available in backtests.',
    free: '1 Year (EOD)',
    plus: '3 Years (Intraday & Daily)',
    pro: '10 Years (Full Parquet Lake)',
    institutional: '15+ Years (Full Tick Data)',
  },
  {
    feature: 'Bar Resolution & Candles',
    category: 'Computation & Engine Limits',
    tooltip: 'Minimum candlestick granularity for backtesting & charts.',
    free: 'Daily (EOD)',
    plus: '15-Min, 1-Hour, Daily',
    pro: '1-Minute, 5-Min, 15-Min, Daily',
    institutional: 'Sub-second Ticks & L2 Orderbook',
  },
  {
    feature: 'Monte Carlo Simulation Paths',
    category: 'Computation & Engine Limits',
    tooltip: 'Stochastic portfolio equity curve bootstrap simulations.',
    free: '100 paths',
    plus: '1,000 paths',
    pro: '10,000 paths',
    institutional: '50,000+ paths',
  },
  // Market Data & Feeds
  {
    feature: 'Indian Market Coverage',
    category: 'Market Data & Feeds',
    free: 'NSE/BSE Cash Equities',
    plus: 'Cash Equities + Top 50 Index F&O',
    pro: 'Full NSE Cash, F&O, Currency, MCX',
    institutional: 'All Indian & Global Asset Classes',
  },
  {
    feature: 'Real-Time Watchlist Streaming',
    category: 'Market Data & Feeds',
    tooltip: 'Live sub-second tick streaming on Paper Trading & Studio charts.',
    free: 'Delayed / EOD',
    plus: 'Up to 10 live tickers',
    pro: 'Unlimited live streaming',
    institutional: 'Direct low-latency WebSocket feed',
  },
  {
    feature: 'GIFT Nifty Pre-Market Card',
    category: 'Market Data & Feeds',
    tooltip: 'Daily early morning macro and overnight gap directional sentiment.',
    free: false,
    plus: '9:00 AM IST daily snapshot',
    pro: '8:45 AM IST real-time intelligence',
    institutional: 'Instant push & webhook feed',
  },
  // Execution & Broker Integration
  {
    feature: 'Paper Trading Portfolios',
    category: 'Execution & Broker Integration',
    free: '1 portfolio ($100k sandbox)',
    plus: 'Up to 5 portfolios',
    pro: 'Unlimited portfolios',
    institutional: 'Multi-broker sandbox & audit trail',
  },
  {
    feature: 'BYOK Live Broker Routing',
    category: 'Execution & Broker Integration',
    tooltip: 'Direct 1-click execution through Zerodha Kite, DhanHQ, or AngelOne.',
    free: false,
    plus: '1 connected broker account',
    pro: 'All supported Indian brokers',
    institutional: 'DMA, FIX Protocol, Custom OMS',
  },
  // Analytics & Scripting
  {
    feature: 'Custom Formula Language',
    category: 'Analytics & Scripting',
    tooltip: 'Create custom indicators using mathematical and time-series syntax.',
    free: 'Built-in library only',
    plus: 'Up to 10 custom formulas',
    pro: 'Unlimited custom indicators',
    institutional: 'Custom Python / Rust WASM plugins',
  },
  {
    feature: 'Scheduled Scanner Daemon',
    category: 'Analytics & Scripting',
    tooltip: 'Automated EOD screening of 2,000+ NSE symbols against your formulas.',
    free: false,
    plus: 'EOD Top 100 scanner',
    pro: 'Continuous F&O + Cash scanner',
    institutional: 'Sub-minute continuous scanner cluster',
  },
  {
    feature: 'Portfolio Studio & Rebalancing',
    category: 'Analytics & Scripting',
    free: 'Basic VaR only',
    plus: 'Factor Attribution & Regimes',
    pro: 'Full Mean-Variance & Rebalancing',
    institutional: 'White-labeled PDF Tear-Sheets',
  },
  // Workspaces & Support
  {
    feature: 'Workspace Team Seats',
    category: 'Workspaces & Support',
    free: '1 user',
    plus: '1 user',
    pro: '3 collaborative seats',
    institutional: 'Unlimited seats with RBAC',
  },
  {
    feature: 'Support SLA & Onboarding',
    category: 'Workspaces & Support',
    free: 'Community Discord',
    plus: 'Standard Email (24h turnaround)',
    pro: 'Priority Quant Support (4h SLA)',
    institutional: 'Dedicated Quant Account Manager',
  },
];
