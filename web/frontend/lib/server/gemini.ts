/**
 * Server-side Google Gemini API client (zero external SDK dependencies).
 *
 * Uses the official Generative Language REST API with `x-goog-api-key`.
 * Secrets are strictly server-side (`GEMINI_API_KEY`) and never logged or sent to the browser.
 */

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface GeminiContent {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

export interface GeminiSource {
  title: string;
  url: string;
}

export interface GeminiCallOptions {
  systemInstruction?: string;
  contents: GeminiContent[];
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  useGoogleSearch?: boolean;
  responseMimeType?: 'text/plain' | 'application/json';
}

export interface GeminiCallResult {
  text: string;
  model: string;
  sources: GeminiSource[];
}

export class GeminiError extends Error {
  status: number;
  code: 'not_configured' | 'timeout' | 'upstream_error' | 'empty_response';

  constructor(message: string, code: GeminiError['code'], status = 502) {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
    this.status = status;
  }
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

interface RawGroundingChunk {
  web?: {
    uri?: string;
    title?: string;
  };
}

interface RawGeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    groundingMetadata?: {
      groundingChunks?: RawGroundingChunk[];
    };
  }>;
  error?: {
    message?: string;
    status?: string;
  };
}

export async function callGemini(options: GeminiCallOptions): Promise<GeminiCallResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiError('Gemini API key is not configured on this server.', 'not_configured', 503);
  }

  const model = getGeminiModel();
  const timeoutMs = options.timeoutMs ?? 15_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const body: Record<string, unknown> = {
    contents: options.contents,
    generationConfig: {
      temperature: options.temperature ?? 0.4,
      maxOutputTokens: options.maxOutputTokens ?? 900,
      ...(options.responseMimeType ? { responseMimeType: options.responseMimeType } : {}),
    },
  };

  if (options.systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: options.systemInstruction }],
    };
  }

  if (options.useGoogleSearch) {
    body.tools = [{ google_search: {} }];
  }

  const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;

  const doRequest = async (includeSearch: boolean): Promise<GeminiCallResult> => {
    const reqBody: Record<string, unknown> = {
      ...body,
    };
    if (includeSearch) {
      reqBody.tools = [{ google_search: {} }];
    } else {
      delete reqBody.tools;
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(reqBody),
      signal: controller.signal,
    });

    if (!res.ok) {
      let detail = `Gemini API error (${res.status})`;
      try {
        const errJson = (await res.json()) as RawGeminiResponse;
        if (errJson?.error?.message) {
          detail = errJson.error.message;
        }
      } catch {
        // ignore non-JSON upstream error body
      }
      throw new GeminiError(detail, 'upstream_error', res.status === 429 ? 429 : 502);
    }

    const data = (await res.json()) as RawGeminiResponse;
    const candidate = data.candidates?.[0];
    const text = (candidate?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!text) {
      throw new GeminiError('Gemini returned an empty response.', 'empty_response', 502);
    }

    const seen = new Set<string>();
    const sources: GeminiSource[] = [];
    for (const chunk of candidate?.groundingMetadata?.groundingChunks ?? []) {
      const uri = chunk.web?.uri?.trim();
      if (!uri || !/^https?:\/\//i.test(uri) || seen.has(uri)) continue;
      seen.add(uri);
      sources.push({
        title: (chunk.web?.title || uri).trim().slice(0, 80),
        url: uri,
      });
      if (sources.length >= 5) break;
    }

    return { text, model, sources };
  };

  try {
    try {
      return await doRequest(Boolean(options.useGoogleSearch));
    } catch (err) {
      // If Google Search grounding fails (e.g. unsupported on model/tier or quota), retry once without it.
      if (options.useGoogleSearch && err instanceof GeminiError && err.code === 'upstream_error') {
        console.warn('[gemini] Retrying without google_search grounding:', err.message);
        return await doRequest(false);
      }
      throw err;
    }
  } catch (err) {
    if (err instanceof GeminiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GeminiError('Gemini request timed out. Please try again.', 'timeout', 504);
    }
    throw new GeminiError('Unable to reach Gemini service.', 'upstream_error', 502);
  } finally {
    clearTimeout(timer);
  }
}
