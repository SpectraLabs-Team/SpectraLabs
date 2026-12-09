import type { SymbolMacroSensitivity } from '@/lib/macro';

export interface NewsSectorImpact {
  sector: string;
  direction: 'gainer' | 'loser' | 'mixed';
  score: number; // -100 to +100
  reason: string;
}

export interface NewsStockImpact {
  symbol: string;
  sector: string;
  score: number;
  direction: 'gain' | 'lose';
  matchedDriver: string;
}

export interface NewsImpactAnalysis {
  headline: string;
  matchedKeywords: string[];
  macroShocks: { crudePct: number; yieldBps: number; dxyPct: number };
  affectedSectors: NewsSectorImpact[];
  gainers: NewsStockImpact[];
  losers: NewsStockImpact[];
}

interface NewsRule {
  id: string;
  keywords: string[];
  label: string;
  crudePct: number;
  yieldBps: number;
  dxyPct: number;
  sectorBias: Record<string, { score: number; reason: string }>;
}

const NEWS_RULES: NewsRule[] = [
  {
    id: 'oil_spike',
    keywords: ['oil', 'crude', 'opec', 'brent', 'wti', 'barrel', 'refinery', 'middle east', 'strait'],
    label: 'Energy & Crude Oil Supply Shock',
    crudePct: 10,
    yieldBps: 8,
    dxyPct: 0.4,
    sectorBias: {
      'Energy & Conglomerate': { score: 85, reason: 'Higher crude prices directly expand upstream & refining margins.' },
      'Indices & ETFs': { score: 15, reason: 'Energy ETFs (XLE) surge while broad indices face inflation drag.' },
      'Automotive': { score: -55, reason: 'Fuel & logistics inflation dampens discretionary vehicle demand.' },
      'Consumer & Retail': { score: -40, reason: 'Higher energy costs squeeze consumer discretionary spending.' },
      'Capital Goods & Infrastructure': { score: -25, reason: 'Input & freight inflation pressures industrial margins.' },
    },
  },
  {
    id: 'rate_hike_hawkish',
    keywords: ['rate hike', 'hawkish', 'tightening', 'inflation hot', 'cpi rises', 'yield surge', 'treasury jump', 'rbi hike', 'fed hike'],
    label: 'Hawkish Rates / Yield Surge',
    crudePct: -1.5,
    yieldBps: 25,
    dxyPct: 1.2,
    sectorBias: {
      'Banking & Financials': { score: 65, reason: 'Higher benchmark yields expand net interest margins (NIMs) for large banks.' },
      'US Mega-Cap Tech': { score: -60, reason: 'Long-duration growth valuations compress as discount rates rise.' },
      'Semiconductors & Global': { score: -55, reason: 'High-multiple chipmakers are sensitive to rising 10Y yields.' },
      'Commodities & Rates': { score: -75, reason: 'Long-duration bonds (TLT) and gold face direct rate headwinds.' },
    },
  },
  {
    id: 'rate_cut_dovish',
    keywords: ['rate cut', 'dovish', 'easing', 'cooling inflation', 'cpi cools', 'fed pivot', 'stimulus', 'rbi cut'],
    label: 'Dovish Policy / Rate Cut Rally',
    crudePct: 2.0,
    yieldBps: -22,
    dxyPct: -1.0,
    sectorBias: {
      'US Mega-Cap Tech': { score: 75, reason: 'Lower discount rates boost high-growth tech & AI multiples.' },
      'Semiconductors & Global': { score: 70, reason: 'Capex financing eases and growth valuations expand.' },
      'Commodities & Rates': { score: 65, reason: 'Bonds (TLT) and Gold (GLD) rally on falling real yields and weaker dollar.' },
      'Consumer & Retail': { score: 45, reason: 'Lower borrowing costs support retail and e-commerce demand.' },
      'Banking & Financials': { score: -25, reason: 'Net interest income faces compression as policy rates decline.' },
    },
  },
  {
    id: 'ai_chips',
    keywords: ['ai', 'artificial intelligence', 'semiconductor', 'chip', 'gpu', 'data center', 'nvidia', 'foundry', 'tsmc'],
    label: 'AI & Semiconductor Capex Boom',
    crudePct: 0,
    yieldBps: 0,
    dxyPct: 0,
    sectorBias: {
      'Semiconductors & Global': { score: 90, reason: 'Direct demand surge across logic foundries, lithography, and AI accelerators.' },
      'US Mega-Cap Tech': { score: 75, reason: 'Hyperscalers & cloud platforms capture AI infrastructure monetization.' },
      'Indices & ETFs': { score: 35, reason: 'Tech-heavy indices (QQQ) outperform equal-weight benchmarks.' },
    },
  },
  {
    id: 'dollar_fx',
    keywords: ['dollar', 'dxy', 'rupee', 'inr', 'usd', 'currency', 'fx', 'export'],
    label: 'USD Strength / FX Repricing',
    crudePct: -2.0,
    yieldBps: 10,
    dxyPct: 1.8,
    sectorBias: {
      'IT Exporters': { score: 75, reason: 'Stronger USD boosts INR-denominated revenue realization for Indian IT exporters.' },
      'Commodities & Rates': { score: -60, reason: 'Stronger dollar pressures dollar-denominated commodities like Gold.' },
      'Semiconductors & Global': { score: -35, reason: 'Multinational hardware revenues face FX translation headwinds.' },
    },
  },
  {
    id: 'tariff_trade',
    keywords: ['tariff', 'trade war', 'sanction', 'import duty', 'supply chain', 'customs'],
    label: 'Tariffs & Trade Friction',
    crudePct: -2.5,
    yieldBps: 10,
    dxyPct: 0.9,
    sectorBias: {
      'Healthcare & Defensive': { score: 40, reason: 'Defensive domestic earnings insulate pharma/healthcare from tariff shocks.' },
      'Consumer & Retail': { score: -55, reason: 'Higher import duties compress retail and apparel gross margins.' },
      'Automotive': { score: -65, reason: 'Cross-border auto and EV supply chains face direct tariff costs.' },
      'Semiconductors & Global': { score: -50, reason: 'Export controls and cross-border chip tariffs weigh on global suppliers.' },
    },
  },
  {
    id: 'recession_riskoff',
    keywords: ['recession', 'slowdown', 'layoff', 'unemployment', 'default', 'bank stress', 'downturn', 'crash'],
    label: 'Risk-Off / Growth Slowdown',
    crudePct: -8.0,
    yieldBps: -25,
    dxyPct: 0.8,
    sectorBias: {
      'Healthcare & Defensive': { score: 65, reason: 'Non-cyclical healthcare demand acts as a defensive safe haven.' },
      'Commodities & Rates': { score: 60, reason: 'Flight-to-safety bids up long Treasuries (TLT) and Gold (GLD).' },
      'Energy & Conglomerate': { score: -60, reason: 'Industrial fuel demand contracts sharply in growth slowdowns.' },
      'Capital Goods & Infrastructure': { score: -55, reason: 'Cyclical capex and machinery orders slow.' },
      'Banking & Financials': { score: -50, reason: 'Credit loss provisions and loan slowdown weigh on financials.' },
    },
  },
];

export const EXAMPLE_NEWS_HEADLINES = [
  'OPEC cuts crude supply as Brent oil surges past $85/bbl',
  'Fed signals dovish rate cut after cooling CPI inflation print',
  'AI data center boom accelerates global semiconductor & GPU orders',
  'US Dollar surges against Rupee amid hawkish Treasury yields',
  'New import tariffs threaten global automotive and retail supply chains',
];

export function analyzeNewsHeadline(
  headline: string,
  symbols: SymbolMacroSensitivity[]
): NewsImpactAnalysis {
  const clean = headline.trim();
  const lower = clean.toLowerCase();
  const matchedKeywords: string[] = [];
  let crudePct = 0;
  let yieldBps = 0;
  let dxyPct = 0;
  const sectorScores = new Map<string, { score: number; reasons: string[] }>();

  for (const rule of NEWS_RULES) {
    const hits = rule.keywords.filter((kw) => lower.includes(kw));
    if (hits.length === 0) continue;
    matchedKeywords.push(...hits);
    crudePct += rule.crudePct;
    yieldBps += rule.yieldBps;
    dxyPct += rule.dxyPct;
    for (const [sector, bias] of Object.entries(rule.sectorBias)) {
      const prev = sectorScores.get(sector) ?? { score: 0, reasons: [] };
      sectorScores.set(sector, {
        score: Math.max(-100, Math.min(100, prev.score + bias.score)),
        reasons: [...prev.reasons, bias.reason],
      });
    }
  }

  // Fallback token matching against sector names or ticker symbols directly if no macro rule matched
  if (matchedKeywords.length === 0 && clean.length > 0) {
    for (const s of symbols) {
      if (lower.includes(s.symbol.toLowerCase()) || lower.includes(s.sector.toLowerCase().split(' ')[0])) {
        matchedKeywords.push(s.symbol);
        const prev = sectorScores.get(s.sector) ?? { score: 0, reasons: [] };
        const isNeg = /\b(drop|fall|miss|cut|loss|decline|slump|down|probe|lawsuit)\b/.test(lower);
        const delta = isNeg ? -45 : 45;
        sectorScores.set(s.sector, {
          score: Math.max(-100, Math.min(100, prev.score + delta)),
          reasons: [...prev.reasons, `Direct headline match for ${s.symbol} (${s.sector}).`],
        });
      }
    }
  }

  const affectedSectors: NewsSectorImpact[] = Array.from(sectorScores.entries())
    .map(([sector, info]) => ({
      sector,
      score: Math.round(info.score),
      direction: (info.score > 10 ? 'gainer' : info.score < -10 ? 'loser' : 'mixed') as NewsSectorImpact['direction'],
      reason: info.reasons[0] ?? 'Macro correlation sensitivity',
    }))
    .sort((a, b) => Math.abs(b.score) - Math.abs(a.score));

  const scoredStocks: NewsStockImpact[] = [];
  for (const s of symbols) {
    const secBias = sectorScores.get(s.sector)?.score ?? 0;
    const macroContrib =
      s.beta_crude * (crudePct * 2.5) +
      s.beta_yield * (yieldBps * 0.9) +
      s.beta_dxy * (dxyPct * 12);
    const totalScore = Math.round(secBias * 0.7 + macroContrib);
    if (Math.abs(totalScore) < 8) continue;
    scoredStocks.push({
      symbol: s.symbol,
      sector: s.sector,
      score: totalScore,
      direction: totalScore >= 0 ? 'gain' : 'lose',
      matchedDriver: secBias !== 0 ? s.sector : 'Macro Factor Beta',
    });
  }

  const gainers = scoredStocks
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  const losers = scoredStocks
    .filter((s) => s.score < 0)
    .sort((a, b) => a.score - b.score)
    .slice(0, 6);

  return {
    headline: clean,
    matchedKeywords: Array.from(new Set(matchedKeywords)),
    macroShocks: {
      crudePct: Number(crudePct.toFixed(1)),
      yieldBps: Number(yieldBps.toFixed(1)),
      dxyPct: Number(dxyPct.toFixed(2)),
    },
    affectedSectors,
    gainers,
    losers,
  };
}
