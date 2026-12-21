import { NextResponse } from 'next/server';
import { callGemini, GeminiError, isGeminiConfigured } from '@/lib/server/gemini';
import { hit, tooMany } from '@/lib/server/rateLimit';
import { requireUser } from '@/lib/server/requireUser';

export const dynamic = 'force-dynamic';

const MAX_HEADLINE_LEN = 400;
const USER_RATE_MAX = 25;
const USER_RATE_WINDOW_MS = 15 * 60_000;

export interface AiSensitivityAnalysis {
  summary: string;
  macroShocks: {
    crudePct: number;
    yieldBps: number;
    dxyPct: number;
  };
  affectedSectors: Array<{
    sector: string;
    score: number;
    reason: string;
  }>;
  gainers: Array<{
    symbol: string;
    reason: string;
  }>;
  losers: Array<{
    symbol: string;
    reason: string;
  }>;
}

const SYSTEM_PROMPT = `You are a quantitative macro strategist inside MathVest (SpectraLabs).
Given a market news headline, estimate directional macro shocks and affected sectors/stocks across US and Indian (NSE/BSE) equities.

Return STRICT JSON matching this exact schema:
{
  "summary": "1-2 concise sentences summarizing the macro transmission mechanism.",
  "macroShocks": {
    "crudePct": number between -25 and 25,
    "yieldBps": number between -100 and 100,
    "dxyPct": number between -5 and 5
  },
  "affectedSectors": [
    { "sector": "string", "score": integer between -10 and 10, "reason": "short 5-10 word reason" }
  ],
  "gainers": [
    { "symbol": "TICKER", "reason": "short reason" }
  ],
  "losers": [
    { "symbol": "TICKER", "reason": "short reason" }
  ]
}

Rules:
- Keep affectedSectors to 3-5 items, gainers to 3-5 items, losers to 3-5 items.
- Use standard tickers (e.g., NVDA, AAPL, JPM, XOM, GLD, TLT, RELIANCE.NS, TCS.NS, HDFCBANK.NS).
- Provide analytical scenario estimates only — never direct buy/sell advice.`;

const clamp = (n: unknown, min: number, max: number): number => {
  const num = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return Math.max(min, Math.min(max, Number(num.toFixed(2))));
};

export async function POST(req: Request) {
  const userRes = await requireUser();
  if (userRes.res) return userRes.res;

  if (!isGeminiConfigured()) {
    return NextResponse.json(
      { ok: false, configured: false, error: 'AI macro analyzer key (GEMINI_API_KEY) is not configured yet.' },
      { status: 503 },
    );
  }

  try {
    const limit = await hit(`ai:sensitivity:${userRes.record.id}`, USER_RATE_MAX, USER_RATE_WINDOW_MS);
    if (!limit.ok) return tooMany(limit.retryAfter, 'AI sensitivity requests');
  } catch {
    // Allow request if rate-limit DB lookup temporarily fails in dev.
  }

  let body: { headline?: unknown };
  try {
    body = (await req.json()) as { headline?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const headline = typeof body.headline === 'string' ? body.headline.trim() : '';
  if (!headline) {
    return NextResponse.json({ ok: false, error: 'News headline is required.' }, { status: 400 });
  }
  if (headline.length > MAX_HEADLINE_LEN) {
    return NextResponse.json({ ok: false, error: `Headline must be under ${MAX_HEADLINE_LEN} characters.` }, { status: 400 });
  }

  try {
    const result = await callGemini({
      systemInstruction: SYSTEM_PROMPT,
      contents: [{ role: 'user', parts: [{ text: `Analyze this news headline:\n"${headline}"` }] }],
      temperature: 0.2,
      maxOutputTokens: 700,
      timeoutMs: 15_000,
      responseMimeType: 'application/json',
    });

    const parsed = JSON.parse(result.text) as Partial<AiSensitivityAnalysis>;
    const analysis: AiSensitivityAnalysis = {
      summary: typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 400) : '',
      macroShocks: {
        crudePct: clamp(parsed.macroShocks?.crudePct, -25, 25),
        yieldBps: clamp(parsed.macroShocks?.yieldBps, -100, 100),
        dxyPct: clamp(parsed.macroShocks?.dxyPct, -5, 5),
      },
      affectedSectors: Array.isArray(parsed.affectedSectors)
        ? parsed.affectedSectors.slice(0, 5).map((s) => ({
            sector: String(s?.sector ?? '').slice(0, 50),
            score: Math.round(clamp(s?.score, -10, 10)),
            reason: String(s?.reason ?? '').slice(0, 120),
          }))
        : [],
      gainers: Array.isArray(parsed.gainers)
        ? parsed.gainers.slice(0, 5).map((g) => ({
            symbol: String(g?.symbol ?? '').toUpperCase().slice(0, 16),
            reason: String(g?.reason ?? '').slice(0, 120),
          }))
        : [],
      losers: Array.isArray(parsed.losers)
        ? parsed.losers.slice(0, 5).map((l) => ({
            symbol: String(l?.symbol ?? '').toUpperCase().slice(0, 16),
            reason: String(l?.reason ?? '').slice(0, 120),
          }))
        : [],
    };

    return NextResponse.json({
      ok: true,
      model: result.model,
      analysis,
    });
  } catch (err) {
    if (err instanceof GeminiError) {
      return NextResponse.json(
        { ok: false, configured: err.code !== 'not_configured', error: err.message },
        { status: err.status },
      );
    }
    return NextResponse.json({ ok: false, error: 'Failed to parse AI sensitivity analysis.' }, { status: 502 });
  }
}
