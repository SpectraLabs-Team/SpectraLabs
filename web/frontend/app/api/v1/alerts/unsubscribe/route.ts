import { NextResponse } from 'next/server';
import { unsubscribeByToken } from '@/lib/server/alerts/preferences';
import type { Channel } from '@/lib/server/alerts/delivery';
import { hit, clientIp } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request) {
  const limit = await hit(`alerts-unsubscribe:${clientIp(req)}`, 60, 15 * 60_000);
  if (!limit.ok) {
    return NextResponse.json({ error: 'rate_limited', message: 'Too many requests' }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const token = searchParams.get('token');
  const channel = (searchParams.get('channel') === 'webhook' ? 'webhook' : 'email') as Channel;

  if (!token || !token.trim()) {
    return NextResponse.json({ error: 'invalid_token', message: 'Token is required' }, { status: 400 });
  }

  const res = await unsubscribeByToken(undefined, token.trim(), channel);
  if (!res.ok) {
    return NextResponse.json({ error: 'not_found', message: 'Invalid or expired unsubscribe link.' }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    channel,
    unsubscribed: true,
    message: `Successfully unsubscribed from ${channel} alerts.`,
  });
}

export async function POST(req: Request) {
  const limit = await hit(`alerts-unsubscribe:${clientIp(req)}`, 60, 15 * 60_000);
  if (!limit.ok) {
    return NextResponse.json({ error: 'rate_limited', message: 'Too many requests' }, { status: 429 });
  }

  let body: { token?: string; channel?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json', message: 'Malformed JSON payload' }, { status: 400 });
  }

  const token = body.token?.trim();
  const channel = (body.channel === 'webhook' ? 'webhook' : 'email') as Channel;

  if (!token) {
    return NextResponse.json({ error: 'invalid_token', message: 'Token is required' }, { status: 400 });
  }

  const res = await unsubscribeByToken(undefined, token, channel);
  if (!res.ok) {
    return NextResponse.json({ error: 'not_found', message: 'Invalid or expired unsubscribe link.' }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    channel,
    unsubscribed: true,
    message: `Successfully unsubscribed from ${channel} alerts.`,
  });
}
