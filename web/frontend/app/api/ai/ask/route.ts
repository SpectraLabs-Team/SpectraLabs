import { NextResponse } from 'next/server';
import {
  classifyAskIntent,
  formatDirectMarketResponse,
  formatEducationalResponse,
  formatPortfolioDirectResponse,
} from '@/lib/server/askIntentRouter';
import { callGemini, GeminiError, isGeminiConfigured, type GeminiContent } from '@/lib/server/gemini';
import { buildCatalystEvidence, type CatalystEvidence } from '@/lib/server/marketIntelligence';
import { normalizePortfolioEvidence } from '@/lib/server/portfolioEvidence';
import { hit, tooMany } from '@/lib/server/rateLimit';
import { requireUser } from '@/lib/server/requireUser';

export const dynamic = 'force-dynamic';

const MAX_QUERY_LEN = 1200;
const MAX_HISTORY_ITEMS = 6;
const USER_RATE_MAX = 30;
const USER_RATE_WINDOW_MS = 15 * 60_000;

interface AskRequestBody {
  query?: unknown;
  history?: Array<{ role?: string; text?: string }>;
  portfolioContext?: Record<string, unknown>;
}

const SYSTEM_PROMPT = `You are Ask MathVest, an institutional quantitative finance and stock research assistant inside the MathVest (SpectraLabs) platform.
You are strictly bound by verified evidence provided in <verified_market_and_portfolio_evidence>.

STRICT RULES:
1. NEVER invent stock prices, percentage changes, volumes, timestamps, headlines, VaR/CVaR values, or volatility.
2. NEVER override the canonical catalystClassification or temporalStatus provided in the evidence. If a headline is tagged AFTER_OBSERVATION or HISTORICAL_CONTEXT, explicitly state it cannot explain the prior quote move.
3. If catalystClassification is UNCONFIRMED, state clearly: "No confirmed catalyst has been identified from the available data."
4. Do NOT recalculate metrics already computed by the quantitative engine.
5. Objective analysis only — never give direct Buy/Sell calls or guaranteed price targets. Remind users this is informational only, not investment advice.`;

function buildMarketDataPayload(marketEvidence: CatalystEvidence) {
  return {
    isMarketQuestion: marketEvidence.isMarketQuery,
    isMacroQuestion: marketEvidence.isMacroQuery,
    catalystAssessment: marketEvidence.catalystAssessment,
    catalystClassification: marketEvidence.catalystClassification,
    conclusionStatement: marketEvidence.conclusionStatement,
    quotes: marketEvidence.quotes,
    peers: marketEvidence.peerQuotes,
    benchmarks: [
      ...(marketEvidence.benchmarkQuote ? [marketEvidence.benchmarkQuote] : []),
      ...(marketEvidence.sectorBenchmarkQuote ? [marketEvidence.sectorBenchmarkQuote] : []),
    ],
    relativeToBenchmarkPct: marketEvidence.relativeToBenchmarkPct,
    relativeToSectorPct: marketEvidence.relativeToSectorPct,
    eventClusters: marketEvidence.eventClusters,
    catalystAssessments: marketEvidence.catalystAssessments,
    news: marketEvidence.news.map((n) => ({
      headline: n.headline,
      title: n.headline,
      publisher: n.publisher,
      url: n.url,
      publishedAt: n.publishedAt,
      isRecent24h: n.isRecent24h,
      category: n.category,
    })),
    macro: marketEvidence.macro,
    limitations: marketEvidence.limitations,
  };
}

function sseLine(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function POST(req: Request) {
  const userRes = await requireUser();
  if (userRes.res) return userRes.res;

  try {
    const limit = await hit(`ai:ask:${userRes.record.id}`, USER_RATE_MAX, USER_RATE_WINDOW_MS);
    if (!limit.ok) return tooMany(limit.retryAfter, 'AI assistant requests');
  } catch {
    if (process.env.NODE_ENV === 'production') {
      return NextResponse.json(
        { ok: false, error: 'Service temporarily unavailable. Please try again shortly.' },
        { status: 503 },
      );
    }
  }

  let body: AskRequestBody;
  try {
    body = (await req.json()) as AskRequestBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const query = typeof body.query === 'string' ? body.query.trim() : '';
  if (!query) {
    return NextResponse.json({ ok: false, error: 'Query is required.' }, { status: 400 });
  }
  if (query.length > MAX_QUERY_LEN) {
    return NextResponse.json({ ok: false, error: `Query must be under ${MAX_QUERY_LEN} characters.` }, { status: 400 });
  }

  const startedAt = Date.now();
  const plan = classifyAskIntent(query);
  const portfolioEvidence =
    body.portfolioContext && typeof body.portfolioContext === 'object'
      ? normalizePortfolioEvidence(body.portfolioContext)
      : null;

  const url = new URL(req.url);
  const wantsStream =
    url.searchParams.get('stream') === '1' ||
    (req.headers.get('accept') || '').includes('text/event-stream');

  // -------------------------------------------------------------------------
  // SSE Progressive Streaming Mode
  // -------------------------------------------------------------------------
  if (wantsStream) {
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: string, data: unknown) => {
          if (req.signal.aborted) return;
          try {
            controller.enqueue(sseLine(event, data));
          } catch {
            // stream closed by client
          }
        };

        const timingsMs: Record<string, number> = {};
        let geminiCalled = false;

        try {
          send('request_started', {
            intent: plan.intent,
            stages: plan.stages,
            needsGemini: plan.needsGemini,
            startedAt: new Date(startedAt).toISOString(),
          });

          // Instant deterministic routes (0 market fetches, 0 Gemini calls)
          if (plan.intent === 'educational') {
            const text = formatEducationalResponse(query);
            send('interpretation_delta', { text, replace: true, source: 'knowledge_base' });
            timingsMs.total = Date.now() - startedAt;
            send('response_completed', {
              intent: plan.intent,
              geminiCalled: false,
              model: 'MathVest Knowledge Base',
              timingsMs,
              text,
            });
            return;
          }

          if (plan.intent === 'portfolio_analysis' || plan.intent === 'risk_analysis') {
            const text = formatPortfolioDirectResponse(portfolioEvidence, plan.intent === 'risk_analysis');
            send('quantitative_analysis_ready', {
              portfolioEvidence,
              text,
            });
            timingsMs.total = Date.now() - startedAt;
            send('response_completed', {
              intent: plan.intent,
              geminiCalled: false,
              model: 'Portfolio & Risk Engine',
              timingsMs,
              text,
              portfolioEvidence,
            });
            return;
          }

          let marketEvidence: CatalystEvidence | null = null;
          if (plan.needsMarketData) {
            marketEvidence = await buildCatalystEvidence(query);
            timingsMs.marketData = Date.now() - startedAt;

            const payload = buildMarketDataPayload(marketEvidence);
            const primary = marketEvidence.quotes.find((q) => q.status === 'ok');
            if (primary) {
              send('quote_ready', { quote: primary, quotes: marketEvidence.quotes });
              send('quantitative_analysis_ready', {
                quote: primary,
                intradayStats: primary.intradayStats,
                fiveDayReturnPct: primary.fiveDayReturnPct,
                relativeVolume: primary.relativeVolume,
                relativeVolumeType: primary.relativeVolumeType,
                relativeVolumeNote: primary.relativeVolumeNote,
              });
            }
            if (payload.benchmarks.length > 0 || payload.peers.length > 0) {
              send('benchmark_analysis_ready', {
                benchmarks: payload.benchmarks,
                peers: payload.peers,
                relativeToBenchmarkPct: payload.relativeToBenchmarkPct,
                relativeToSectorPct: payload.relativeToSectorPct,
              });
            }
            if (plan.needsNews) {
              send('news_ready', {
                news: payload.news,
                eventClusters: payload.eventClusters,
                catalystAssessments: payload.catalystAssessments,
              });
              send('catalysts_ready', {
                catalystClassification: marketEvidence.catalystClassification,
                conclusionStatement: marketEvidence.conclusionStatement,
                catalystAssessment: marketEvidence.catalystAssessment,
                catalystAssessments: marketEvidence.catalystAssessments,
                limitations: marketEvidence.limitations,
              });
            }
          }

          // Deterministic market routes: skip Gemini completely!
          if (!plan.needsGemini && marketEvidence) {
            const text = formatDirectMarketResponse(plan, marketEvidence);
            send('interpretation_delta', { text, replace: true, source: 'deterministic_engine' });
            timingsMs.total = Date.now() - startedAt;
            send('response_completed', {
              intent: plan.intent,
              geminiCalled: false,
              model: 'Market Intelligence & Quant Engine',
              timingsMs,
              text,
              marketData: buildMarketDataPayload(marketEvidence),
              portfolioEvidence,
            });
            return;
          }

          // Optional AI interpretation stage (never discards already-rendered data!)
          const fallbackText = marketEvidence
            ? formatDirectMarketResponse(plan, marketEvidence)
            : formatPortfolioDirectResponse(portfolioEvidence, false);

          if (!isGeminiConfigured() || req.signal.aborted) {
            send('interpretation_delta', { text: fallbackText, replace: true, source: 'deterministic_engine' });
            timingsMs.total = Date.now() - startedAt;
            send('response_completed', {
              intent: plan.intent,
              geminiCalled: false,
              aiDegraded: true,
              model: 'Market Intelligence Engine',
              timingsMs,
              text: fallbackText,
              ...(marketEvidence ? { marketData: buildMarketDataPayload(marketEvidence) } : {}),
              portfolioEvidence,
            });
            return;
          }

          const historyContents: GeminiContent[] = [];
          if (Array.isArray(body.history)) {
            for (const item of body.history.slice(-MAX_HISTORY_ITEMS)) {
              if (!item || typeof item.text !== 'string' || !item.text.trim()) continue;
              if (item.role !== 'user' && item.role !== 'assistant') continue;
              historyContents.push({
                role: item.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: item.text.trim().slice(0, MAX_QUERY_LEN) }],
              });
            }
          }

          const evidenceBlock = JSON.stringify({
            intent: plan.intent,
            canonicalCatalystClassification: marketEvidence?.catalystClassification ?? 'UNCONFIRMED',
            conclusionStatement: marketEvidence?.conclusionStatement ?? null,
            marketEvidence: marketEvidence ? buildMarketDataPayload(marketEvidence) : null,
            portfolioEvidence,
          }).slice(0, 6000);

          geminiCalled = true;
          try {
            const result = await callGemini({
              systemInstruction: SYSTEM_PROMPT,
              contents: [
                ...historyContents,
                {
                  role: 'user',
                  parts: [
                    {
                      text: `<verified_market_and_portfolio_evidence>\n${evidenceBlock}\n</verified_market_and_portfolio_evidence>\n\nUser question:\n${query}`,
                    },
                  ],
                },
              ],
              temperature: 0.25,
              maxOutputTokens: 1200,
              timeoutMs: 30_000,
              useGoogleSearch: plan.intent === 'complex_research',
            });
            timingsMs.gemini = Date.now() - startedAt - (timingsMs.marketData ?? 0);
            timingsMs.total = Date.now() - startedAt;
            send('interpretation_delta', { text: result.text, replace: true, source: 'ai_interpretation' });
            send('response_completed', {
              intent: plan.intent,
              geminiCalled,
              model: result.model,
              sources: result.sources,
              timingsMs,
              text: result.text,
              ...(marketEvidence ? { marketData: buildMarketDataPayload(marketEvidence) } : {}),
              portfolioEvidence,
            });
          } catch (err) {
            const msg = err instanceof GeminiError ? err.message : 'Narrative synthesis unavailable.';
            send('request_error', { stage: 'interpretation', error: msg, recoverable: true });
            send('interpretation_delta', { text: fallbackText, replace: true, source: 'deterministic_engine' });
            timingsMs.total = Date.now() - startedAt;
            send('response_completed', {
              intent: plan.intent,
              geminiCalled,
              aiDegraded: true,
              model: 'Market Intelligence Engine',
              timingsMs,
              text: fallbackText,
              ...(marketEvidence ? { marketData: buildMarketDataPayload(marketEvidence) } : {}),
              portfolioEvidence,
            });
          }
        } catch {
          send('request_error', { stage: 'orchestrator', error: 'Unable to complete request.', recoverable: false });
        } finally {
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  }

  // -------------------------------------------------------------------------
  // Standard JSON Mode (backwards-compatible, still skips Gemini on simple intents)
  // -------------------------------------------------------------------------
  if (plan.intent === 'educational') {
    return NextResponse.json({
      ok: true,
      intent: plan.intent,
      geminiCalled: false,
      text: formatEducationalResponse(query),
      model: 'MathVest Knowledge Base',
      sources: [],
      timingsMs: { total: Date.now() - startedAt },
    });
  }

  if (plan.intent === 'portfolio_analysis' || plan.intent === 'risk_analysis') {
    return NextResponse.json({
      ok: true,
      intent: plan.intent,
      geminiCalled: false,
      text: formatPortfolioDirectResponse(portfolioEvidence, plan.intent === 'risk_analysis'),
      model: 'Portfolio & Risk Engine',
      sources: [],
      portfolioEvidence,
      timingsMs: { total: Date.now() - startedAt },
    });
  }

  const marketEvidence = plan.needsMarketData ? await buildCatalystEvidence(query) : null;
  const marketDataPayload = marketEvidence ? buildMarketDataPayload(marketEvidence) : undefined;

  if (!plan.needsGemini && marketEvidence) {
    return NextResponse.json({
      ok: true,
      intent: plan.intent,
      geminiCalled: false,
      text: formatDirectMarketResponse(plan, marketEvidence),
      model: 'Market Intelligence & Quant Engine',
      sources: [],
      marketData: marketDataPayload,
      portfolioEvidence,
      timingsMs: { total: Date.now() - startedAt },
    });
  }

  const fallbackText = marketEvidence
    ? formatDirectMarketResponse(plan, marketEvidence)
    : formatPortfolioDirectResponse(portfolioEvidence, false);

  if (!isGeminiConfigured()) {
    return NextResponse.json({
      ok: true,
      aiDegraded: true,
      intent: plan.intent,
      geminiCalled: false,
      text: fallbackText,
      model: 'Market Intelligence Engine',
      sources: [],
      ...(marketDataPayload ? { marketData: marketDataPayload } : {}),
      portfolioEvidence,
      timingsMs: { total: Date.now() - startedAt },
    });
  }

  const historyContents: GeminiContent[] = [];
  if (Array.isArray(body.history)) {
    for (const item of body.history.slice(-MAX_HISTORY_ITEMS)) {
      if (!item || typeof item.text !== 'string' || !item.text.trim()) continue;
      if (item.role !== 'user' && item.role !== 'assistant') continue;
      historyContents.push({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: item.text.trim().slice(0, MAX_QUERY_LEN) }],
      });
    }
  }

  const evidenceBlock = JSON.stringify({
    intent: plan.intent,
    canonicalCatalystClassification: marketEvidence?.catalystClassification ?? 'UNCONFIRMED',
    conclusionStatement: marketEvidence?.conclusionStatement ?? null,
    marketEvidence: marketDataPayload ?? null,
    portfolioEvidence,
  }).slice(0, 6000);

  try {
    const result = await callGemini({
      systemInstruction: SYSTEM_PROMPT,
      contents: [
        ...historyContents,
        {
          role: 'user',
          parts: [
            {
              text: `<verified_market_and_portfolio_evidence>\n${evidenceBlock}\n</verified_market_and_portfolio_evidence>\n\nUser question:\n${query}`,
            },
          ],
        },
      ],
      temperature: 0.25,
      maxOutputTokens: 1200,
      timeoutMs: 30_000,
      useGoogleSearch: plan.intent === 'complex_research',
    });

    return NextResponse.json({
      ok: true,
      intent: plan.intent,
      geminiCalled: true,
      text: result.text,
      model: result.model,
      sources: result.sources,
      ...(marketDataPayload ? { marketData: marketDataPayload } : {}),
      portfolioEvidence,
      timingsMs: { total: Date.now() - startedAt },
      ...(result.groundingUnavailable
        ? {
            groundingUnavailable: true,
            groundingNote:
              'Live web search is temporarily unavailable due to quota limits; response is not verified live market news.',
          }
        : {}),
    });
  } catch (err) {
    if (err instanceof GeminiError && marketEvidence?.quotes.some((q) => q.status === 'ok')) {
      return NextResponse.json({
        ok: true,
        aiDegraded: true,
        intent: plan.intent,
        geminiCalled: true,
        text: fallbackText,
        model: 'Market Intelligence Engine',
        sources: [],
        marketData: marketDataPayload,
        portfolioEvidence,
        timingsMs: { total: Date.now() - startedAt },
      });
    }
    if (err instanceof GeminiError) {
      return NextResponse.json(
        { ok: false, configured: err.code !== 'not_configured', error: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json({ ok: false, error: 'Failed to generate AI response.' }, { status: 500 });
  }
}
