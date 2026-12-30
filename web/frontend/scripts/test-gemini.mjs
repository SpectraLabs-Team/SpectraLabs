// Unit tests for web/frontend/lib/server/gemini.ts (no API key or network needed).
// Run: node scripts/test-gemini.mjs
import { describe, it, beforeEach, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { transpileForTest } from './transpile-for-test.mjs';

const t = transpileForTest('gemini', {
  files: ['lib/server/gemini.ts'],
});
after(t.cleanup);

const { callGemini, resetGeminiCircuitBreakersForTest } = t.load('lib/server/gemini.js');

describe('callGemini resilience', () => {
  const origKey = process.env.GEMINI_API_KEY;
  const origModel = process.env.GEMINI_MODEL;
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-key';
    delete process.env.GEMINI_MODEL;
    resetGeminiCircuitBreakersForTest();
  });

  afterEach(() => {
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
    if (origModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = origModel;
    globalThis.fetch = origFetch;
  });

  it('retries without google_search when search attempt times out (AbortError)', async () => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url, hasSearch: Boolean(body.tools), thinkingConfig: body.generationConfig?.thinkingConfig });
      if (body.tools) {
        const err = new Error('aborted');
        err.name = 'AbortError';
        throw err;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  { text: 'internal thought', thought: true },
                  { text: 'NVDA analysis reply' },
                ],
              },
            },
          ],
        }),
      };
    };

    const res = await callGemini({
      contents: [{ role: 'user', parts: [{ text: 'Why is NVDA moving?' }] }],
      useGoogleSearch: true,
      timeoutMs: 12_000,
    });
    assert.equal(res.text, 'NVDA analysis reply');
    assert.equal(calls.length, 2);
    assert.equal(calls[0].hasSearch, true);
    assert.equal(calls[1].hasSearch, false);
    assert.deepEqual(calls[0].thinkingConfig, { thinkingBudget: 0 });
  });

  it('falls back to gemini-3.5-flash-lite on 503 overload', async () => {
    const seenModels = [];
    globalThis.fetch = async (url) => {
      seenModels.push(String(url));
      if (String(url).includes('gemini-2.5-flash:')) {
        return {
          ok: false,
          status: 503,
          json: async () => ({ error: { message: 'This model is currently experiencing high demand.' } }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'Fallback lite reply' }] } }],
        }),
      };
    };

    const res = await callGemini({
      contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
      useGoogleSearch: false,
    });
    assert.equal(res.text, 'Fallback lite reply');
    assert.equal(res.model, 'gemini-3.5-flash-lite');
    assert.ok(seenModels.length >= 2);
  });

  it('does not retry other models on 401 invalid API key', async () => {
    let count = 0;
    globalThis.fetch = async () => {
      count++;
      return {
        ok: false,
        status: 401,
        json: async () => ({ error: { message: 'API key not valid.' } }),
      };
    };

    await assert.rejects(
      () => callGemini({ contents: [{ role: 'user', parts: [{ text: 'hi' }] }], useGoogleSearch: true }),
      (err) => err.status === 401,
    );
    assert.equal(count, 1);
  });

  it('omits thinkingConfig for gemini-helium', async () => {
    let capturedBody = null;
    process.env.GEMINI_MODEL = 'gemini-helium';
    globalThis.fetch = async (_url, init) => {
      capturedBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'Helium OK' }] } }] }),
      };
    };

    const res = await callGemini({ contents: [{ role: 'user', parts: [{ text: 'hi' }] }] });
    assert.equal(res.text, 'Helium OK');
    assert.equal(capturedBody.generationConfig.thinkingConfig, undefined);
  });

  it('does not retry permanent 400 malformed request errors', async () => {
    let count = 0;
    globalThis.fetch = async () => {
      count++;
      return {
        ok: false,
        status: 400,
        json: async () => ({ error: { message: 'Invalid argument.' } }),
      };
    };

    await assert.rejects(
      () => callGemini({ contents: [{ role: 'user', parts: [{ text: 'hi' }] }], useGoogleSearch: true }),
      (err) => err.status === 400,
    );
    assert.equal(count, 1);
  });

  it('aborts immediately without retrying when caller disconnects', async () => {
    const controller = new AbortController();
    controller.abort();
    let count = 0;
    globalThis.fetch = async () => {
      count++;
      return { ok: true, status: 200, json: async () => ({}) };
    };

    await assert.rejects(
      () => callGemini({ contents: [{ role: 'user', parts: [{ text: 'hi' }] }], signal: controller.signal }),
      (err) => err.code === 'client_disconnect' && err.timeoutSource === 'client_disconnect',
    );
    assert.equal(count, 0);
  });

  it('skips obsolete 404 models on subsequent calls via circuit breaker', async () => {
    const calls = [];
    globalThis.fetch = async (url) => {
      const s = String(url);
      calls.push(s);
      if (s.includes('gemini-2.5-flash:')) {
        return {
          ok: false,
          status: 404,
          json: async () => ({ error: { status: 'NOT_FOUND', message: 'model is no longer available' } }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }),
      };
    };

    const r1 = await callGemini({ contents: [{ role: 'user', parts: [{ text: 'first' }] }], useGoogleSearch: false });
    assert.equal(r1.model, 'gemini-3.5-flash-lite');
    const r2 = await callGemini({ contents: [{ role: 'user', parts: [{ text: 'second' }] }], useGoogleSearch: false });
    assert.equal(r2.model, 'gemini-3.5-flash-lite');
    assert.equal(calls.filter((u) => u.includes('gemini-2.5-flash:')).length, 1);
  });

  it('activates grounding cooldown after 429 and marks response groundingUnavailable', async () => {
    const searchFlags = [];
    globalThis.fetch = async (_url, init) => {
      const body = JSON.parse(init.body);
      const hasSearch = Boolean(body.tools);
      searchFlags.push(hasSearch);
      if (hasSearch) {
        return {
          ok: false,
          status: 429,
          json: async () => ({ error: { message: 'You exceeded your current quota.' } }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'Non-grounded answer' }] } }] }),
      };
    };

    const r1 = await callGemini({ contents: [{ role: 'user', parts: [{ text: 'NVDA?' }] }], useGoogleSearch: true });
    assert.equal(r1.groundingUnavailable, true);
    const r2 = await callGemini({ contents: [{ role: 'user', parts: [{ text: 'AAPL?' }] }], useGoogleSearch: true });
    assert.equal(r2.groundingUnavailable, true);
    assert.deepEqual(searchFlags, [true, false, false]);
  });
});
