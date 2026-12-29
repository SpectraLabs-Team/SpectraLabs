import { NextResponse } from 'next/server';
import {
  callNseMcpTool,
  isNseMcpServerKey,
  listNseMcpTools,
  NSE_MCP_SERVERS,
} from '@/lib/server/nseMcp';
import { hit, tooMany } from '@/lib/server/rateLimit';
import { requireUser } from '@/lib/server/requireUser';

export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 32 * 1024;
const RATE_MAX = 60;
const RATE_WINDOW_MS = 15 * 60_000;

/**
 * List read-only tools from the official NSE MCP servers (`cmmkt` or `bhavcopy`).
 */
export async function GET(req: Request) {
  const userRes = await requireUser();
  if (userRes.res) return userRes.res;

  const limit = await hit(`nse-mcp:${userRes.record.id}`, RATE_MAX, RATE_WINDOW_MS);
  if (!limit.ok) return tooMany(limit.retryAfter, 'NSE MCP requests');

  const url = new URL(req.url);
  const rawServer = url.searchParams.get('server') || 'cmmkt';
  if (!isNseMcpServerKey(rawServer)) {
    return NextResponse.json({ ok: false, error: 'Invalid server. Use "cmmkt" or "bhavcopy".' }, { status: 400 });
  }

  const tools = await listNseMcpTools(rawServer, url.searchParams.get('refresh') === '1');
  return NextResponse.json({
    ok: true,
    server: rawServer,
    label: NSE_MCP_SERVERS[rawServer].label,
    endpoint: NSE_MCP_SERVERS[rawServer].url,
    delayNote: NSE_MCP_SERVERS[rawServer].delayNote,
    tools,
  });
}

/**
 * Invoke a read-only tool on an official NSE MCP server (`cmmkt` or `bhavcopy`).
 */
export async function POST(req: Request) {
  const userRes = await requireUser();
  if (userRes.res) return userRes.res;

  const limit = await hit(`nse-mcp:${userRes.record.id}`, RATE_MAX, RATE_WINDOW_MS);
  if (!limit.ok) return tooMany(limit.retryAfter, 'NSE MCP requests');

  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: 'Request payload too large.' }, { status: 413 });
  }
  const rawBody = await req.text();
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: 'Request payload too large.' }, { status: 413 });
  }

  let body: { server?: unknown; tool?: unknown; args?: unknown };
  try {
    body = JSON.parse(rawBody) as { server?: unknown; tool?: unknown; args?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!isNseMcpServerKey(body.server)) {
    return NextResponse.json({ ok: false, error: 'Invalid server. Use "cmmkt" or "bhavcopy".' }, { status: 400 });
  }
  if (typeof body.tool !== 'string' || !body.tool.trim()) {
    return NextResponse.json({ ok: false, error: 'Tool name is required.' }, { status: 400 });
  }
  const args =
    body.args && typeof body.args === 'object' && !Array.isArray(body.args)
      ? (body.args as Record<string, unknown>)
      : {};

  const result = await callNseMcpTool(body.server, body.tool.trim(), args);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 502 });
  }
  return NextResponse.json({
    ok: true,
    server: body.server,
    tool: body.tool.trim(),
    delayNote: NSE_MCP_SERVERS[body.server].delayNote,
    data: result.data,
  });
}
