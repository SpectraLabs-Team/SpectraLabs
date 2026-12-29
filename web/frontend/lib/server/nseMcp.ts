/**
 * Zero-dependency Streamable HTTP client for the official National Stock Exchange of India (NSE)
 * Model Context Protocol (MCP) servers.
 *
 * Official read-only endpoints (no API key required):
 * - Historical EOD (`bhavcopy`): https://mcp.nseindia.in/bhavcopy/cm/mcp (~3,500 equities, up to 5y daily)
 * - Near-real-time CM market (`cmmkt`): https://mcp.nseindia.in/cmmkt/mcp (~1–3 min delayed snapshots)
 *
 * Strictly allowlisted to `mcp.nseindia.in` (no user-supplied URLs / zero SSRF risk).
 */

export type NseMcpServerKey = 'bhavcopy' | 'cmmkt';

export const NSE_MCP_SERVERS: Record<NseMcpServerKey, { label: string; url: string; delayNote: string }> = {
  bhavcopy: {
    label: 'NSE Bhavcopy (Historical EOD)',
    url: 'https://mcp.nseindia.in/bhavcopy/cm/mcp',
    delayNote: 'End-of-day historical data (up to 5 years daily, ~3,500 NSE equities).',
  },
  cmmkt: {
    label: 'NSE CM Market (Delayed Live)',
    url: 'https://mcp.nseindia.in/cmmkt/mcp',
    delayNote: 'Near-real-time capital market snapshot (~1–3 minutes delayed, not tick-by-tick).',
  },
};

export interface NseMcpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string | null;
  result?: unknown;
  error?: { code?: number; message?: string };
}

const REQUEST_TIMEOUT_MS = 6_000;
const TOOLS_CACHE_TTL_MS = 15 * 60_000;
const MAX_CONTEXT_CHARS = 1_500;

const toolsCache = new Map<NseMcpServerKey, { at: number; tools: NseMcpTool[] }>();

export function isNseMcpServerKey(value: unknown): value is NseMcpServerKey {
  return value === 'bhavcopy' || value === 'cmmkt';
}

/** Parse either application/json or text/event-stream (SSE) JSON-RPC payloads. */
function parseMcpPayload(raw: string, contentType: string): JsonRpcResponse | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (contentType.includes('text/event-stream') || trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
    const lines = trimmed.split(/\r?\n/);
    let lastParsed: JsonRpcResponse | null = null;
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        lastParsed = JSON.parse(data) as JsonRpcResponse;
      } catch {
        // ignore non-JSON keep-alive chunks
      }
    }
    return lastParsed;
  }

  try {
    return JSON.parse(trimmed) as JsonRpcResponse;
  } catch {
    return null;
  }
}

async function mcpPost(
  server: NseMcpServerKey,
  payload: Record<string, unknown>,
  sessionId?: string | null,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<{ json: JsonRpcResponse | null; sessionId: string | null }> {
  const endpoint = NSE_MCP_SERVERS[server].url;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'User-Agent': 'MathVest-NSE-MCP-Client/1.0',
    };
    if (sessionId) headers['Mcp-Session-Id'] = sessionId;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      cache: 'no-store',
      signal: controller.signal,
    });
    const nextSessionId = res.headers.get('mcp-session-id') || sessionId || null;
    if (!res.ok) {
      return { json: null, sessionId: nextSessionId };
    }
    const text = await res.text();
    const ct = res.headers.get('content-type') || '';
    return { json: parseMcpPayload(text, ct), sessionId: nextSessionId };
  } catch {
    return { json: null, sessionId: sessionId || null };
  } finally {
    clearTimeout(timer);
  }
}

async function openMcpSession(server: NseMcpServerKey, timeoutMs = REQUEST_TIMEOUT_MS): Promise<string | null> {
  const init = await mcpPost(
    server,
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'mathvest-web', version: '1.0.0' },
      },
    },
    null,
    timeoutMs,
  );
  if (!init.json || init.json.error) return null;
  // Best-effort initialized notification (some servers ignore it, others require it).
  await mcpPost(server, { jsonrpc: '2.0', method: 'notifications/initialized' }, init.sessionId, 2_500);
  return init.sessionId;
}

/** Discover available read-only tools exposed by an official NSE MCP server (cached 15 min). */
export async function listNseMcpTools(server: NseMcpServerKey, force = false): Promise<NseMcpTool[]> {
  const cached = toolsCache.get(server);
  if (!force && cached && Date.now() - cached.at < TOOLS_CACHE_TTL_MS) {
    return cached.tools;
  }

  const sessionId = await openMcpSession(server);
  const res = await mcpPost(server, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }, sessionId);
  const result = res.json?.result as { tools?: NseMcpTool[] } | undefined;
  const tools = Array.isArray(result?.tools) ? result.tools.filter((t) => typeof t?.name === 'string') : [];
  if (tools.length > 0) {
    toolsCache.set(server, { at: Date.now(), tools });
  }
  return tools;
}

/** Call a read-only tool on an official NSE MCP server. */
export async function callNseMcpTool(
  server: NseMcpServerKey,
  toolName: string,
  args: Record<string, unknown> = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  if (!/^[a-zA-Z0-9_.-]{1,80}$/.test(toolName)) {
    return { ok: false, error: 'Invalid NSE MCP tool name.' };
  }
  const sessionId = await openMcpSession(server, Math.min(timeoutMs, 4_000));
  const res = await mcpPost(
    server,
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: toolName, arguments: args },
    },
    sessionId,
    timeoutMs,
  );
  if (!res.json) {
    return { ok: false, error: 'NSE MCP server did not respond in time.' };
  }
  if (res.json.error) {
    return { ok: false, error: res.json.error.message || 'NSE MCP tool call failed.' };
  }
  return { ok: true, data: res.json.result };
}

const INDIAN_QUERY_RE = /\b(nse|bse|nifty|banknifty|sensex|reliance|tcs|infy|infosys|hdfcbank|icicibank|sbi|sbin|itc|wipro|bhartiartl|airtel|tatamotors|hindunilvr|lt|axisbank|kotakbank|maruti|sunpharma|hcltech|bajajfinance|bhavcopy|corporate action|gainers|losers|market breadth|52[- ]?week|india)\b|\.ns\b|\.bo\b/i;

const HISTORICAL_HINT_RE = /\b(history|historical|bhavcopy|52[- ]?week|moving average|sma|ema|corporate action|dividend|split|bonus|year|past|trend|eod)\b/i;

/** Detect whether a user prompt is asking about NSE / Indian equities and should fetch NSE MCP context. */
export function isIndianMarketQuery(query: string): boolean {
  return INDIAN_QUERY_RE.test(query);
}

function extractTextFromMcpResult(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const content = (data as { content?: Array<{ type?: string; text?: string }> }).content;
  if (Array.isArray(content)) {
    const joined = content
      .filter((c) => typeof c?.text === 'string')
      .map((c) => c.text ?? '')
      .join('\n')
      .trim();
    if (joined) return joined.slice(0, MAX_CONTEXT_CHARS);
  }
  try {
    return JSON.stringify(data).slice(0, MAX_CONTEXT_CHARS);
  } catch {
    return '';
  }
}

/**
 * Best-effort context enrichment for Ask MathVest. Never throws and stays tightly bounded so
 * a slow external NSE MCP response cannot cause a 504 timeout.
 */
export async function fetchNseMcpContextForQuery(query: string): Promise<string | null> {
  if (!isIndianMarketQuery(query)) return null;
  const server: NseMcpServerKey = HISTORICAL_HINT_RE.test(query) ? 'bhavcopy' : 'cmmkt';
  try {
    const tools = await listNseMcpTools(server);
    if (tools.length === 0) return null;

    const lower = query.toLowerCase();
    const pick =
      tools.find((t) => lower.includes('gainer') && /gainer|mover/i.test(t.name)) ||
      tools.find((t) => lower.includes('loser') && /loser|mover/i.test(t.name)) ||
      tools.find((t) => lower.includes('breadth') && /breadth|advance/i.test(t.name)) ||
      tools.find((t) => lower.includes('corporate') && /corporate|action|dividend/i.test(t.name)) ||
      tools.find((t) => /status|snapshot|overview|market/i.test(t.name));

    if (!pick) return null;
    const called = await callNseMcpTool(server, pick.name, {}, 4_500);
    if (!called.ok) return null;
    const text = extractTextFromMcpResult(called.data);
    if (!text) return null;
    return `Source: ${NSE_MCP_SERVERS[server].label} (${NSE_MCP_SERVERS[server].delayNote})\nTool: ${pick.name}\n${text}`;
  } catch {
    return null;
  }
}
