import crypto from 'crypto';
import { hash as argon2Hash } from '@node-rs/argon2';
import { NextResponse } from 'next/server';
import { createUser, findUser } from '@/lib/server/authStore';
import { clientIp, hit } from '@/lib/server/rateLimit';
import { getSession, startSession } from '@/lib/server/session';

const GUEST_EMAIL = 'guest@mathvest.local';
const GUEST_NAME = 'Guest Researcher';

/**
 * Automatically provision a sandboxed guest session so Quant Studio features work immediately
 * without a login wall. Always non-admin (`role: 'user'`); /admin and sensitive account actions
 * remain gated.
 */
export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = await hit(`guest:ip:${ip}`, 30, 60_000);
  if (!rl.ok) {
    return NextResponse.json({ ok: false, error: 'Too many requests. Please wait a moment.' }, { status: 429 });
  }

  // Never overwrite an existing signed-in session (real user or existing guest).
  const existing = await getSession();
  if (existing) {
    return NextResponse.json({
      ok: true,
      guest: existing.user.email === GUEST_EMAIL,
      user: {
        email: existing.user.email,
        name: existing.user.name || (existing.user.email === GUEST_EMAIL ? GUEST_NAME : ''),
        role: existing.user.role,
      },
    });
  }

  let guest = await findUser(GUEST_EMAIL);
  if (!guest) {
    const unguessable = crypto.randomBytes(32).toString('hex');
    const passwordHash = await argon2Hash(unguessable);
    guest = await createUser(GUEST_EMAIL, passwordHash, GUEST_NAME, false);
  }

  // Defense in depth: guest session must never carry admin privileges.
  if (guest.role !== 'user' || guest.status !== 'active') {
    return NextResponse.json({ ok: false, error: 'Guest workspace is unavailable.' }, { status: 403 });
  }

  await startSession(guest, req);
  return NextResponse.json({
    ok: true,
    guest: true,
    user: {
      email: guest.email,
      name: guest.name || GUEST_NAME,
      role: guest.role,
    },
  });
}
