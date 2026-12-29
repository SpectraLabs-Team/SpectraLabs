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
      parts?: Array<{ text?: string; thought?: boolean }>;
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

const FALLBACK_MODELS = ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-helium'];

/** Fast Gemini 2.5 Flash models support disabling thinking tokens for sub-2s chat responses. */
function supportsZeroThinkingBudget(model: string): boolean {
  return model === 'gemini-2.5-flash' || model === 'gemini-2.5-flash-lite';
}

export async function callGemini(options: GeminiCallOptions): Promise<GeminiCallResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiError('Gemini API key is not configured on this server.', 'not_configured', 503);
  }

  const primaryModel = getGeminiModel();
  const totalBudgetMs = Math.max(options.timeoutMs ?? 24_000, 12_000);
  const deadline = Date.now() + totalBudgetMs;
  const candidateModels = [
    primaryModel,
    ...FALLBACK_MODELS.filter((m) => m !== primaryModel),
  ];

  const baseGenerationConfig: Record<string, unknown> = {
    temperature: options.temperature ?? 0.4,
    maxOutputTokens: Math.max(options.maxOutputTokens ?? 2048, 2048),
    ...(options.responseMimeType ? { responseMimeType: options.responseMimeType } : {}),
  };

  const doRequest = async (model: string, includeSearch: boolean): Promise<GeminiCallResult> => {
    const remaining = deadline - Date.now();
    if (remaining < 1_000) {
      throw new GeminiError('Gemini request timed out. Please try again.', 'timeout', 504);
    }
    // Give grounded calls (especially reasoning models like gemini-helium) enough time to finish.
    const attemptTimeoutMs = includeSearch
      ? Math.min(22_000, remaining)
      : Math.min(20_000, remaining);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), attemptTimeoutMs);
    const generationConfig: Record<string, unknown> = {
      ...baseGenerationConfig,
      ...(supportsZeroThinkingBudget(model) && !options.responseMimeType
        ? { thinkingConfig: { thinkingBudget: 0 } }
        : {}),
    };
    const reqBody: Record<string, unknown> = {
      contents: options.contents,
      generationConfig,
    };
    if (options.systemInstruction) {
      reqBody.systemInstruction = {
        parts: [{ text: options.systemInstruction }],
      };
    }
    if (includeSearch) {
      reqBody.tools = [{ google_search: {} }];
    }

    const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
    const startedAt = Date.now();

    try {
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
        let upstreamCode: string | undefined;
        try {
          const errJson = (await res.json()) as RawGeminiResponse;
          if (errJson?.error?.message) {
            detail = errJson.error.message;
          }
          if (errJson?.error?.status) {
            upstreamCode = errJson.error.status;
          }
        } catch {
          // ignore non-JSON upstream error body
        }
        const elapsedMs = Date.now() - startedAt;
        console.warn('[gemini] upstream error', { model, includeSearch, upstreamStatus: res.status, upstreamCode, elapsedMs });
        const mappedStatus =
          res.status === 401 || res.status === 403
            ? 401
            : res.status === 429 || res.status === 503 || res.status === 400 || res.status === 404
              ? res.status
              : 502;
        throw new GeminiError(detail, 'upstream_error', mappedStatus);
      }

      const data = (await res.json()) as RawGeminiResponse;
      const candidate = data.candidates?.[0];
      const text = (candidate?.content?.parts ?? [])
        .filter((p) => !p.thought && typeof p.text === 'string')
        .map((p) => p.text ?? '')
        .join('')
        .trim();

      if (!text) {
        throw new GeminiError(`Gemini (${model}) returned an empty response.`, 'empty_response', 502);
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
    } catch (err) {
      if (err instanceof GeminiError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new GeminiError('Gemini request timed out. Please try again.', 'timeout', 504);
      }
      throw new GeminiError('Unable to reach Gemini service.', 'upstream_error', 502);
    } finally {
      clearTimeout(timer);
    }
  };

  let lastError: GeminiError | null = null;
  for (const model of candidateModels) {
    if (deadline - Date.now() < 1_000) break;
    try {
      return await doRequest(model, Boolean(options.useGoogleSearch));
    } catch (err) {
      const gErr = err instanceof GeminiError ? err : new GeminiError('Unable to reach Gemini service.', 'upstream_error', 502);
      lastError = gErr;
      // Do not retry other models on auth failure (invalid API key).
      if (gErr.status === 401) throw gErr;
      // On upstream 503 overload, immediately try the next model instead of retrying the same overloaded model.
      if (gErr.status !== 503 && options.useGoogleSearch && deadline - Date.now() >= 1_000) {
        try {
          console.warn(`[gemini] ${model} failed with google_search (${gErr.code}: ${gErr.message}); retrying without search.`);
          return await doRequest(model, false);
        } catch (retryErr) {
          const rErr = retryErr instanceof GeminiError ? retryErr : new GeminiError('Unable to reach Gemini service.', 'upstream_error', 502);
          lastError = rErr;
          if (rErr.status === 401) throw rErr;
        }
      }
      console.warn(`[gemini] Falling back from ${model}: ${lastError.message}`);
    }
  }

  throw lastError ?? new GeminiError('Unable to reach Gemini service.', 'upstream_error', 502);
}
