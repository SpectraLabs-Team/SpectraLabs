export interface HniFeeInput {
  aumInr: number;
  grossReturnPct: number;
  managementFeePct: number;
  hurdleRatePct: number;
  performanceFeePct: number;
  highWaterMarkInr: number;
}

export interface HniFeeBreakdown {
  grossEndingAumInr: number;
  managementFeeInr: number;
  hurdleBaseInr: number;
  performanceFeeInr: number;
  totalFeeInr: number;
  endingAumInr: number;
  netReturnPct: number;
  newHighWaterMarkInr: number;
}

export function computeHniFeeBreakdown(input: HniFeeInput): HniFeeBreakdown {
  const aum = Math.max(0, input.aumInr);
  const grossEndingAumInr = aum * (1 + input.grossReturnPct / 100);
  const managementFeeInr = (aum * Math.max(0, input.managementFeePct)) / 100;
  const afterMgmt = grossEndingAumInr - managementFeeInr;
  const hurdleBaseInr = Math.max(input.highWaterMarkInr, aum) * (1 + Math.max(0, input.hurdleRatePct) / 100);
  const excessOverHurdle = Math.max(0, afterMgmt - hurdleBaseInr);
  const performanceFeeInr = (excessOverHurdle * Math.max(0, input.performanceFeePct)) / 100;
  const totalFeeInr = managementFeeInr + performanceFeeInr;
  const endingAumInr = grossEndingAumInr - totalFeeInr;
  const netReturnPct = aum > 0 ? ((endingAumInr - aum) / aum) * 100 : 0;
  const newHighWaterMarkInr = Math.max(input.highWaterMarkInr, endingAumInr);
  return {
    grossEndingAumInr,
    managementFeeInr,
    hurdleBaseInr,
    performanceFeeInr,
    totalFeeInr,
    endingAumInr,
    netReturnPct,
    newHighWaterMarkInr,
  };
}

export interface IndianCapitalGainsTax {
  stcgTaxInr: number;
  ltcgExemptionInr: number;
  ltcgTaxableInr: number;
  ltcgTaxInr: number;
  cessInr: number;
  totalTaxInr: number;
}

export const INDIA_STCG_RATE = 0.20;
export const INDIA_LTCG_RATE = 0.125;
export const INDIA_LTCG_EXEMPTION_INR = 125_000;
export const INDIA_CESS_RATE = 0.04;

export function estimateIndianCapitalGainsTax(input: {
  stcgGainInr: number;
  ltcgGainInr: number;
}): IndianCapitalGainsTax {
  const stcg = Math.max(0, input.stcgGainInr);
  const ltcg = Math.max(0, input.ltcgGainInr);
  const stcgTaxInr = stcg * INDIA_STCG_RATE;
  const ltcgTaxableInr = Math.max(0, ltcg - INDIA_LTCG_EXEMPTION_INR);
  const ltcgTaxInr = ltcgTaxableInr * INDIA_LTCG_RATE;
  const baseTax = stcgTaxInr + ltcgTaxInr;
  const cessInr = baseTax * INDIA_CESS_RATE;
  return {
    stcgTaxInr,
    ltcgExemptionInr: Math.min(ltcg, INDIA_LTCG_EXEMPTION_INR),
    ltcgTaxableInr,
    ltcgTaxInr,
    cessInr,
    totalTaxInr: baseTax + cessInr,
  };
}

export function checkIpsMandateDrift(input: {
  currentEquityPct: number;
  targetEquityPct: number;
  maxDriftPct: number;
}): { driftPct: number; breached: boolean } {
  const driftPct = Math.abs(input.currentEquityPct - input.targetEquityPct);
  return { driftPct, breached: driftPct > Math.max(0, input.maxDriftPct) };
}
