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
  /** Caller abort signal (e.g. req.signal) so client disconnects cancel upstream requests. */
  signal?: AbortSignal;
  /** Optional correlation ID for structured logs. */
  requestId?: string;
}

export interface GeminiCallResult {
  text: string;
  model: string;
  sources: GeminiSource[];
  /** True when live Google Search grounding was requested but skipped/unavailable (e.g. 429 quota). */
  groundingUnavailable?: boolean;
}

export class GeminiError extends Error {
  status: number;
  code: 'not_configured' | 'timeout' | 'client_disconnect' | 'upstream_error' | 'empty_response';
  timeoutSource?: 'attempt' | 'deadline' | 'client_disconnect';

  constructor(
    message: string,
    code: GeminiError['code'],
    status = 502,
    timeoutSource?: 'attempt' | 'deadline' | 'client_disconnect',
  ) {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
    this.status = status;
    this.timeoutSource = timeoutSource;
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

const TRANSIENT_STATUSES = new Set([408, 429, 500, 502, 503, 504]);
const PERMANENT_STATUSES = new Set([400, 401, 403, 404]);

function mapUpstreamStatus(status: number): number {
  if (status === 401 || status === 403) return 401;
  if (TRANSIENT_STATUSES.has(status) || PERMANENT_STATUSES.has(status)) return status;
  return 502;
}

function readEnvMs(name: string, fallback: number, min: number, max: number): number {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw) || raw <= 0) return fallback;
  return Math.min(Math.max(Math.round(raw), min), max);
}

function backoffDelayMs(attempt: number): number {
  const base = 300 * Math.pow(2, attempt);
  const jitter = Math.floor(Math.random() * 200);
  return Math.min(base + jitter, 2_500);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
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

const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-latest'];
const GROUNDING_COOLDOWN_MS = 10 * 60_000;
const unavailableModels = new Set<string>();
let groundingCooldownUntil = 0;

/** Test helper to clear process-local circuit breaker state between unit tests. */
export function resetGeminiCircuitBreakersForTest(): void {
  unavailableModels.clear();
  groundingCooldownUntil = 0;
}

/** Fast Flash models support disabling thinking tokens for sub-2s chat responses. */
function supportsZeroThinkingBudget(model: string): boolean {
  return model === 'gemini-flash-latest';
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
  const requestId = options.requestId || `gem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const defaultBudgetMs = readEnvMs('GEMINI_TIMEOUT_MS', 90_000, 12_000, 120_000);
  const totalBudgetMs = Math.min(Math.max(options.timeoutMs ?? defaultBudgetMs, 12_000), 120_000);
  const searchAttemptCapMs = readEnvMs('GEMINI_SEARCH_TIMEOUT_MS', 60_000, 5_000, 120_000);
  const plainAttemptCapMs = readEnvMs('GEMINI_ATTEMPT_TIMEOUT_MS', 45_000, 5_000, 120_000);
  const deadline = Date.now() + totalBudgetMs;
  let attemptCount = 0;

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
    if (options.signal?.aborted) {
      throw new GeminiError('Client disconnected before Gemini request completed.', 'client_disconnect', 499, 'client_disconnect');
    }
    const remaining = deadline - Date.now();
    if (remaining < 1_000) {
      throw new GeminiError('Gemini request timed out. Please try again.', 'timeout', 504, 'deadline');
    }
    // Configurable per-attempt timeouts so grounded gemini-helium calls don't abort at 22s.
    const attemptTimeoutMs = includeSearch
      ? Math.min(searchAttemptCapMs, remaining)
      : Math.min(plainAttemptCapMs, remaining);

    const retried = attemptCount > 0;
    attemptCount++;
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, attemptTimeoutMs);
    const onCallerAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onCallerAbort, { once: true });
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

      const googleRequestId = res.headers?.get?.('x-goog-request-id') || null;
      const elapsedMs = Date.now() - startedAt;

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
        console.warn('[gemini] upstream error', {
          requestId,
          api: 'interactions',
          model,
          groundingEnabled: includeSearch,
          upstreamStatus: res.status,
          upstreamCode,
          googleRequestId,
          totalDurationMs: elapsedMs,
          retried,
        });
        throw new GeminiError(detail, 'upstream_error', mapUpstreamStatus(res.status));
      }

      const data = (await res.json()) as RawInteractionResponse;
      const { text, sources } = extractInteractionText(data);
      if (!text) {
        throw new GeminiError(`Gemini (${model}) returned an empty response.`, 'empty_response', 502);
      }
      console.info('[gemini] request ok', {
        requestId,
        api: 'interactions',
        model,
        groundingEnabled: includeSearch,
        upstreamStatus: res.status,
        googleRequestId,
        totalDurationMs: elapsedMs,
        retried,
      });
      return { text, model, sources };
    } catch (err) {
      if (err instanceof GeminiError) throw err;
      const elapsedMs = Date.now() - startedAt;
      if (err instanceof Error && err.name === 'AbortError') {
        const timeoutSource = options.signal?.aborted
          ? 'client_disconnect'
          : timedOut
            ? 'attempt'
            : 'deadline';
        console.warn('[gemini] aborted', {
          requestId,
          api: 'interactions',
          model,
          groundingEnabled: includeSearch,
          timeoutSource,
          totalDurationMs: elapsedMs,
          retried,
        });
        if (timeoutSource === 'client_disconnect') {
          throw new GeminiError('Client disconnected before Gemini request completed.', 'client_disconnect', 499, timeoutSource);
        }
        throw new GeminiError('Gemini request timed out. Please try again.', 'timeout', 504, timeoutSource);
      }
      throw new GeminiError('Unable to reach Gemini service.', 'upstream_error', 502);
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onCallerAbort);
    }
  };

  const doGenerateContentRequest = async (model: string, includeSearch: boolean): Promise<GeminiCallResult> => {
    if (options.signal?.aborted) {
      throw new GeminiError('Client disconnected before Gemini request completed.', 'client_disconnect', 499, 'client_disconnect');
    }
    const remaining = deadline - Date.now();
    if (remaining < 1_000) {
      throw new GeminiError('Gemini request timed out. Please try again.', 'timeout', 504, 'deadline');
    }
    const attemptTimeoutMs = includeSearch
      ? Math.min(searchAttemptCapMs, remaining)
      : Math.min(plainAttemptCapMs, remaining);

    const retried = attemptCount > 0;
    attemptCount++;
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, attemptTimeoutMs);
    const onCallerAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onCallerAbort, { once: true });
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

      const googleRequestId = res.headers?.get?.('x-goog-request-id') || null;
      const elapsedMs = Date.now() - startedAt;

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
        console.warn('[gemini] upstream error', {
          requestId,
          api: 'generateContent',
          model,
          groundingEnabled: includeSearch,
          upstreamStatus: res.status,
          upstreamCode,
          googleRequestId,
          totalDurationMs: elapsedMs,
          retried,
        });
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
      console.info('[gemini] request ok', {
        requestId,
        api: 'generateContent',
        model,
        groundingEnabled: includeSearch,
        upstreamStatus: res.status,
        googleRequestId,
        totalDurationMs: elapsedMs,
        retried,
      });
      return { text, model, sources };
    } catch (err) {
      if (err instanceof GeminiError) throw err;
      const elapsedMs = Date.now() - startedAt;
      if (err instanceof Error && err.name === 'AbortError') {
        const timeoutSource = options.signal?.aborted
          ? 'client_disconnect'
          : timedOut
            ? 'attempt'
            : 'deadline';
        console.warn('[gemini] aborted', {
          requestId,
          api: 'generateContent',
          model,
          groundingEnabled: includeSearch,
          timeoutSource,
          totalDurationMs: elapsedMs,
          retried,
        });
        if (timeoutSource === 'client_disconnect') {
          throw new GeminiError('Client disconnected before Gemini request completed.', 'client_disconnect', 499, timeoutSource);
        }
        throw new GeminiError('Gemini request timed out. Please try again.', 'timeout', 504, timeoutSource);
      }
      throw new GeminiError('Unable to reach Gemini service.', 'upstream_error', 502);
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onCallerAbort);
    }
  };

  let lastError: GeminiError | null = null;
  const searchRequested = Boolean(options.useGoogleSearch);
  const groundingInCooldown = searchRequested && Date.now() < groundingCooldownUntil;
  let trySearch = searchRequested && !groundingInCooldown;
  let groundingUnavailable = groundingInCooldown;

  const activeCandidates = candidateModels.filter((m) => !unavailableModels.has(m));
  if (activeCandidates.length === 0) {
    throw new GeminiError('All configured Gemini models are currently unavailable.', 'upstream_error', 503);
  }

  for (let idx = 0; idx < activeCandidates.length; idx++) {
    const model = activeCandidates[idx];
    if (options.signal?.aborted) {
      throw new GeminiError('Client disconnected before Gemini request completed.', 'client_disconnect', 499, 'client_disconnect');
    }
    if (deadline - Date.now() < 1_000) break;
    const useSearchHere = trySearch;
    const call = isInteractionsModel(model) ? doInteractionsRequest : doGenerateContentRequest;
    try {
      const result = await call(model, useSearchHere);
      return groundingUnavailable ? { ...result, groundingUnavailable: true } : result;
    } catch (err) {
      const gErr = err instanceof GeminiError ? err : new GeminiError('Unable to reach Gemini service.', 'upstream_error', 502);
      lastError = gErr;
      if (gErr.code === 'client_disconnect' || gErr.status === 400 || gErr.status === 401 || gErr.status === 403) {
        throw gErr;
      }
      // Permanent 404 NOT_FOUND: remember this model so we never waste latency calling it again.
      if (gErr.status === 404) {
        unavailableModels.add(model);
        console.warn('[gemini] model marked unavailable (404)', { requestId, model });
        continue;
      }
      if (useSearchHere) {
        trySearch = false;
        groundingUnavailable = true;
        // 429 on grounded call: cool down Google Search grounding instead of hammering exhausted quota.
        if (gErr.status === 429) {
          groundingCooldownUntil = Date.now() + GROUNDING_COOLDOWN_MS;
          console.warn('[gemini] grounding quota cooldown enabled', { requestId, model, cooldownMs: GROUNDING_COOLDOWN_MS });
        }
        // On upstream 503 overload, immediately move to the next model with jittered backoff.
        if (gErr.status !== 503 && deadline - Date.now() >= 1_000) {
          try {
            console.warn(`[gemini] ${model} failed with google_search (${gErr.code}: ${gErr.message}); retrying without search.`);
            const fallbackResult = await call(model, false);
            return { ...fallbackResult, groundingUnavailable: true };
          } catch (retryErr) {
            const rErr = retryErr instanceof GeminiError ? retryErr : new GeminiError('Unable to reach Gemini service.', 'upstream_error', 502);
            lastError = rErr;
            if (rErr.code === 'client_disconnect' || rErr.status === 400 || rErr.status === 401 || rErr.status === 403) {
              throw rErr;
            }
            if (rErr.status === 404) {
              unavailableModels.add(model);
              console.warn('[gemini] model marked unavailable (404)', { requestId, model });
              continue;
            }
          }
        }
      }
      if (idx + 1 < activeCandidates.length && TRANSIENT_STATUSES.has(lastError.status)) {
        const waitMs = Math.min(backoffDelayMs(idx), Math.max(0, deadline - Date.now() - 1_500));
        await sleep(waitMs, options.signal);
      }
      console.warn(`[gemini] Falling back from ${model}: ${lastError.message}`);
    }
  }

  throw lastError ?? new GeminiError('Unable to reach Gemini service.', 'upstream_error', 502);
}
