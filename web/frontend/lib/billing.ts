/**
 * Client-side billing, GST calculation, Razorpay Checkout integration, and subscription utilities.
 * Compliant with Indian GST laws (HSN/SAC 998314 - IT & SaaS Services).
 */

export type PlanTier = 'free' | 'pro' | 'institutional';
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
      '3 backtests per day (daily quota)',
      'EOD Indian market bars (NSE / BSE)',
      'Basic momentum & mean-reversion indicators',
      'Standard community support',
      'Personal single-user workspace',
    ],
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
      'CUDA GPU Acceleration for Monte Carlo VaR & sweeps',
      'Dedicated engine cluster & isolated tenant queues',
      'Multi-member workspaces with granular RBAC',
      'Direct REST & WebSocket Engine API access',
      'Tick-level options chain surface & Greeks history',
      'Dedicated quant relationship manager & 99.9% uptime SLA',
    ],
  },
];

export const SELLER_METADATA = {
  legalName: 'SpectraLabs Technologies Private Limited',
  gstin: '27AAPCS1234F1Z5',
  pan: 'AAPCS1234F',
  state: 'Maharashtra',
  stateCode: '27',
  hsnSac: '998314',
  address: 'Level 14, Platina Tower, Bandra Kurla Complex, Bandra East, Mumbai, Maharashtra 400051',
  supportEmail: 'billing@spectralabs.in',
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
