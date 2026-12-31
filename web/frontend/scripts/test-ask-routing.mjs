import assert from 'node:assert/strict';
import test from 'node:test';
import { transpileForTest } from './lib/transpile.mjs';

const t = transpileForTest('ask-routing', {
  router: 'lib/server/askIntentRouter.ts',
  mi: 'lib/server/marketIntelligence.ts',
});

const router = await t.load('router');
const mi = await t.load('mi');

test('simple quote lookup does not require Gemini', () => {
  const plan = router.classifyAskIntent('What is NVDA current price?');
  assert.equal(plan.intent, 'quote_lookup');
  assert.equal(plan.needsGemini, false);
  assert.equal(plan.needsMarketData, true);
  assert.equal(plan.needsNews, false);
});

test('quantitative calculation does not require Gemini', () => {
  const plan = router.classifyAskIntent('Calculate the 30-day volatility of NVDA');
  assert.equal(plan.intent, 'quantitative_calc');
  assert.equal(plan.needsGemini, false);
  assert.equal(plan.needsMarketData, true);
});

test('historical return does not require Gemini', () => {
  const plan = router.classifyAskIntent('What is NVDA 5-day return?');
  assert.equal(plan.intent, 'historical_return');
  assert.equal(plan.needsGemini, false);
});

test('stock comparison does not require Gemini', () => {
  const plan = router.classifyAskIntent('Compare NVDA vs AMD');
  assert.equal(plan.intent, 'comparison');
  assert.equal(plan.needsGemini, false);
});

test('portfolio and risk queries do not require Gemini', () => {
  assert.equal(router.classifyAskIntent('Summarize my portfolio exposure').needsGemini, false);
  assert.equal(router.classifyAskIntent('Calculate VaR/CVaR for my portfolio').needsGemini, false);
});

test('news retrieval does not require Gemini', () => {
  const plan = router.classifyAskIntent('What is the latest news about NVDA?');
  assert.equal(plan.intent, 'news_retrieval');
  assert.equal(plan.needsGemini, false);
  assert.equal(plan.needsNews, true);
});

test('educational question returns instant knowledge base answer without Gemini', () => {
  const plan = router.classifyAskIntent('Explain what VaR means');
  assert.equal(plan.intent, 'educational');
  assert.equal(plan.needsGemini, false);
  const txt = router.formatEducationalResponse('Explain what VaR means');
  assert.match(txt, /Expected Shortfall/);
});

test('NVDA movement explanation uses market data + news and optional Gemini', () => {
  const plan = router.classifyAskIntent('Why is NVDA moving today?');
  assert.equal(plan.intent, 'movement_explanation');
  assert.equal(plan.needsMarketData, true);
  assert.equal(plan.needsNews, true);
});

test('regression: post-observation news (2026-12-31T11:00Z after quote 2026-12-30T21:00Z) cannot be catalyst', () => {
  const ev = {
    isMarketQuery: true,
    isMacroQuery: false,
    targetSymbols: ['NVDA'],
    quotes: [{
      symbol: 'NVDA', price: 140, open: 138, previousClose: 136, change: 4, changePct: 2.94,
      fiveDayReturnPct: 5.1, volume: 40000000, avgVolume: 35000000, relativeVolume: 1.14,
      relativeVolumeType: 'full_session', relativeVolumeNote: 'ok', dayHigh: 141, dayLow: 137,
      intradayStats: { distanceFromHighPct: -0.71, distanceFromLowPct: 2.19, rangePositionPct: 75, pullbackFromHighPct: 0.71, intradayReturnFromOpenPct: 1.45 },
      exchange: 'NMS', exchangeTimezoneName: 'America/New_York', currency: 'USD', marketState: 'CLOSED',
      quoteTimestamp: '2026-12-30T21:00:00.000Z', retrievedAt: '2026-12-31T11:30:00.000Z',
      provider: 'test', dataDelayClassification: 'end_of_day', freshness: 'closed', status: 'ok',
    }],
    peerQuotes: [],
    benchmarkQuote: null,
    sectorBenchmarkQuote: null,
    relativeToBenchmarkPct: null,
    relativeToSectorPct: null,
    news: [],
    eventClusters: [],
    catalystAssessments: [{
      eventId: 'e1', headline: 'Late article published next day', category: 'general',
      firstReportedAt: '2026-12-31T11:00:00.000Z',
      timingRelation: 'after_quote_timestamp',
      temporalStatus: 'AFTER_OBSERVATION',
      observationWindowEnd: '2026-12-30T21:00:00.000Z',
      direction: 'neutral', classification: 'UNCONFIRMED', scope: 'company_specific',
      evidenceReason: 'Published after the latest quote timestamp.', sourceCount: 1,
      sources: [{ headline: 'Late article', publisher: 'Wire', url: 'https://example.com', publishedAt: '2026-12-31T11:00:00.000Z', sourceReliability: 'aggregator_or_wire' }],
    }],
    oldNewsFilteredCount: 0,
    macro: null,
    catalystClassification: 'UNCONFIRMED',
    conclusionStatement: 'No confirmed catalyst has been identified from the available data.',
    catalystAssessment: 'no_identifiable_catalyst',
    limitations: [],
  };
  const out = router.formatDirectMarketResponse(router.classifyAskIntent('Why is NVDA moving today?'), ev);
  assert.match(out, /AFTER_OBSERVATION/);
  assert.match(out, /UNCONFIRMED/);
  assert.ok(!out.includes('catalyst_driven'));
});
