import { NextResponse } from 'next/server';
import { callGemini, GeminiError, isGeminiConfigured, type GeminiContent } from '@/lib/server/gemini';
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

const SYSTEM_PROMPT = `You are Ask MathVest, a quantitative finance and stock research assistant inside the MathVest (SpectraLabs) platform — similar in helpfulness to Ask Angel.

Capabilities:
1. Answer general stock, equity, ETF, macro, earnings, fundamental (P/E, EPS, revenue, margins, debt, ROE), technical (SMA, EMA, RSI, MACD, volatility), and sector-impact questions for both US and Indian (NSE/BSE) markets.
2. When Google Search grounding is available, use it for recent market news, price movements, and corporate events. If a live quote is not available, clearly say so instead of guessing.
3. Answer questions about the user's current portfolio ONLY using the Portfolio Context JSON provided below. Never invent holdings, balances, or risk numbers.
4. Guide users to MathVest features when relevant: Portfolio Studio, Risk & Stress Lab (VaR/CVaR/EVT/stress scenarios), Strategy Studio (indicator autocomplete), Backtests (Alpha/Beta/Slippage/broker charges), Paper Trading (Alpaca US & NSE/BSE sandbox), Alpha Workbench, Survival Lab, Holdout Vault, Macro & Sensitivity Matrix, and Learning Center.

Strict Safety & Compliance Rules:
- Provide objective analysis, bull/bear factors, key metrics, and risk considerations.
- NEVER give direct "Buy now", "Sell now", or guaranteed price-target calls.
- When asked whether to buy/sell a stock, explain both sides objectively and remind the user that this is informational only — not investment advice.
- Keep responses concise, structured with short bullets, and readable inside a compact chat panel.`;

export async function POST(req: Request) {
  const userRes = await requireUser();
  if (userRes.res) return userRes.res;

  if (!isGeminiConfigured()) {
    return NextResponse.json(
      { ok: false, configured: false, error: 'AI assistant key (GEMINI_API_KEY) is not configured yet.' },
      { status: 503 },
    );
  }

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

  const safeContext =
    body.portfolioContext && typeof body.portfolioContext === 'object'
      ? JSON.stringify(body.portfolioContext).slice(0, 2000)
      : 'No portfolio snapshot provided.';

  const systemInstruction = SYSTEM_PROMPT;
  const userMessage = `<portfolio_context_data>\n${safeContext}\n</portfolio_context_data>\n\nUser question:\n${query}`;

  const contents: GeminiContent[] = [
    ...historyContents,
    { role: 'user', parts: [{ text: userMessage }] },
  ];

  try {
    const result = await callGemini({
      systemInstruction,
      contents,
      temperature: 0.35,
      maxOutputTokens: 1200,
      timeoutMs: 90_000,
      useGoogleSearch: true,
      signal: req.signal,
      requestId: req.headers.get('x-request-id') || undefined,
    });

    return NextResponse.json({
      ok: true,
      text: result.text,
      model: result.model,
      sources: result.sources,
      ...(result.groundingUnavailable
        ? {
            groundingUnavailable: true,
            groundingNote: 'Live web search is temporarily unavailable due to quota limits; response is not verified live market news.',
          }
        : {}),
    });
  } catch (err) {
    if (err instanceof GeminiError) {
      return NextResponse.json(
        { ok: false, configured: err.code !== 'not_configured', error: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json({ ok: false, error: 'Failed to generate AI response.' }, { status: 500 });
  }
}
