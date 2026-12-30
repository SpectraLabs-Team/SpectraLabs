/**
 * Server-side Google Gemini API client (zero external SDK dependencies).
 *
 * Supports:
 * - Official Gemini Interactions API (`POST /v1beta/interactions`) for `models/gemini-helium`
 *   with `tools: [{ type: 'google_search' }]` and `thinking_level: 'low'`.
 * - Official Generative Language REST API (`:generateContent`) for fast fallback models
 *   (`gemini-2.5-flash-lite`, `gemini-2.5-flash`, `gemini-flash-latest`).
 *
 * Secrets are strictly server-side (`GEMINI_API_KEY`) and never logged or sent to the browser.
 */

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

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

function isInteractionsModel(model: string): boolean {
  const m = model.replace(/^models\//, '').toLowerCase();
  return m === 'gemini-helium' || m.startsWith('gemini-helium-');
}

function normalizeModelId(model: string): string {
  return model.replace(/^models\//, '').trim();
}

function mapUpstreamStatus(status: number): number {
  if (status === 401 || status === 403) return 401;
  if (status === 429 || status === 503 || status === 400 || status === 404) return status;
  return 502;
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

interface RawInteractionStep {
  role?: string;
  type?: string;
  text?: string;
  content?: Array<{ type?: string; text?: string; thought?: boolean }>;
  parts?: Array<{ text?: string; thought?: boolean }>;
  grounding_metadata?: { grounding_chunks?: RawGroundingChunk[] };
  groundingMetadata?: { groundingChunks?: RawGroundingChunk[] };
}

interface RawInteractionResponse {
  steps?: RawInteractionStep[];
  outputs?: RawInteractionStep[];
  output_text?: string;
  error?: { message?: string; status?: string };
}

const FALLBACK_MODELS = ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-flash-latest'];

/** Fast Gemini 2.5 Flash models support disabling thinking tokens for sub-2s chat responses. */
function supportsZeroThinkingBudget(model: string): boolean {
  return model === 'gemini-2.5-flash' || model === 'gemini-2.5-flash-lite' || model === 'gemini-flash-latest';
}

function extractSources(chunks: RawGroundingChunk[] | undefined): GeminiSource[] {
  const seen = new Set<string>();
  const sources: GeminiSource[] = [];
  for (const chunk of chunks ?? []) {
    const uri = chunk.web?.uri?.trim();
    if (!uri || !/^https?:\/\//i.test(uri) || seen.has(uri)) continue;
    seen.add(uri);
    sources.push({
      title: (chunk.web?.title || uri).trim().slice(0, 80),
      url: uri,
    });
    if (sources.length >= 5) break;
  }
  return sources;
}

function extractInteractionText(data: RawInteractionResponse): { text: string; sources: GeminiSource[] } {
  const items = Array.isArray(data.steps) && data.steps.length > 0
    ? data.steps
    : Array.isArray(data.outputs)
      ? data.outputs
      : [];

  let sources: GeminiSource[] = [];
  for (const item of items) {
    const chunks = item.grounding_metadata?.grounding_chunks ?? item.groundingMetadata?.groundingChunks;
    if (chunks && chunks.length > 0) {
      sources = extractSources(chunks);
    }
  }

  for (let i = items.length - 1; i >= 0; i--) {
    const step = items[i];
    if (step?.type === 'thought') continue;
    if (typeof step?.text === 'string' && step.text.trim()) {
      return { text: step.text.trim(), sources };
    }
    const contentText = (step?.content ?? [])
      .filter((c) => !c.thought && c.type !== 'thought' && typeof c.text === 'string')
      .map((c) => c.text ?? '')
      .join('')
      .trim();
    if (contentText) return { text: contentText, sources };
    const partsText = (step?.parts ?? [])
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text ?? '')
      .join('')
      .trim();
    if (partsText) return { text: partsText, sources };
  }

  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return { text: data.output_text.trim(), sources };
  }
  return { text: '', sources };
}

function contentsToInteractionInput(systemInstruction: string | undefined, contents: GeminiContent[]): string {
  const parts: string[] = [];
  if (systemInstruction?.trim()) {
    parts.push(systemInstruction.trim());
  }
  if (contents.length === 1) {
    parts.push(contents[0].parts.map((p) => p.text).join('\n'));
  } else {
    for (const msg of contents) {
      const label = msg.role === 'model' ? 'Assistant' : 'User';
      parts.push(`${label}: ${msg.parts.map((p) => p.text).join('\n')}`);
    }
  }
  return parts.join('\n\n');
}

export async function callGemini(options: GeminiCallOptions): Promise<GeminiCallResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiError('Gemini API key is not configured on this server.', 'not_configured', 503);
  }

  const primaryModel = normalizeModelId(getGeminiModel());
  const totalBudgetMs = Math.max(options.timeoutMs ?? 30_000, 12_000);
  const deadline = Date.now() + totalBudgetMs;

  const candidateModels = [
    primaryModel,
    ...FALLBACK_MODELS.filter((m) => m !== primaryModel),
  ];

  const baseGenerationConfig: Record<string, unknown> = {
    temperature: options.temperature ?? 0.4,
    maxOutputTokens: Math.max(options.maxOutputTokens ?? 1024, 512),
    ...(options.responseMimeType ? { responseMimeType: options.responseMimeType } : {}),
  };

  const doInteractionsRequest = async (model: string, includeSearch: boolean): Promise<GeminiCallResult> => {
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
    const body: Record<string, unknown> = {
      model: `models/${model}`,
      input: contentsToInteractionInput(options.systemInstruction, options.contents),
      generation_config: {
        max_output_tokens: Math.max(options.maxOutputTokens ?? 1200, 512),
        thinking_level: 'low',
      },
    };
    if (includeSearch) {
      body.tools = [{ type: 'google_search' }];
    }

    const startedAt = Date.now();
    try {
      const res = await fetch(GEMINI_INTERACTIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        let detail = `Gemini Interactions API error (${res.status})`;
        let upstreamCode: string | undefined;
        try {
          const errJson = (await res.json()) as RawInteractionResponse;
          if (errJson?.error?.message) detail = errJson.error.message;
          if (errJson?.error?.status) upstreamCode = errJson.error.status;
        } catch {
          // ignore non-JSON upstream error body
        }
        const elapsedMs = Date.now() - startedAt;
        console.warn('[gemini] upstream error', { model, includeSearch, upstreamStatus: res.status, upstreamCode, elapsedMs });
        throw new GeminiError(detail, 'upstream_error', mapUpstreamStatus(res.status));
      }

      const data = (await res.json()) as RawInteractionResponse;
      const { text, sources } = extractInteractionText(data);
      if (!text) {
        throw new GeminiError(`Gemini (${model}) returned an empty response.`, 'empty_response', 502);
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

  const doGenerateContentRequest = async (model: string, includeSearch: boolean): Promise<GeminiCallResult> => {
    const remaining = deadline - Date.now();
    if (remaining < 1_000) {
      throw new GeminiError('Gemini request timed out. Please try again.', 'timeout', 504);
    }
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
        throw new GeminiError(detail, 'upstream_error', mapUpstreamStatus(res.status));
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

      const sources = extractSources(candidate?.groundingMetadata?.groundingChunks);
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
  let trySearch = Boolean(options.useGoogleSearch);

  for (const model of candidateModels) {
    if (deadline - Date.now() < 1_000) break;
    const useSearchHere = trySearch;
    const call = isInteractionsModel(model) ? doInteractionsRequest : doGenerateContentRequest;
    try {
      return await call(model, useSearchHere);
    } catch (err) {
      const gErr = err instanceof GeminiError ? err : new GeminiError('Unable to reach Gemini service.', 'upstream_error', 502);
      lastError = gErr;
      if (gErr.status === 401) throw gErr;
      if (useSearchHere) {
        trySearch = false;
        // On upstream 503 overload, immediately try the next model instead of retrying the same overloaded model.
        if (gErr.status !== 503 && deadline - Date.now() >= 1_000) {
          try {
            console.warn(`[gemini] ${model} failed with google_search (${gErr.code}: ${gErr.message}); retrying without search.`);
            return await call(model, false);
          } catch (retryErr) {
            const rErr = retryErr instanceof GeminiError ? retryErr : new GeminiError('Unable to reach Gemini service.', 'upstream_error', 502);
            lastError = rErr;
            if (rErr.status === 401) throw rErr;
          }
        }
      }
      console.warn(`[gemini] Falling back from ${model}: ${lastError.message}`);
    }
  }

  throw lastError ?? new GeminiError('Unable to reach Gemini service.', 'upstream_error', 502);
}
