import { NextResponse } from 'next/server';
import { requireRecentAuth, requireTwoFactorOn, requireWorkspace } from '@/lib/server/requireUser';
import { putSecret, deleteSecret, SecretValidationError, VaultConfigError } from '@/lib/server/vault';
import { record as audit, requestMeta } from '@/lib/server/audit';
import { clientIp, hit, tooMany } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

/** Connect or replace Zerodha Kite Connect / DhanHQ BYOK credentials in the encrypted workspace vault. */
export async function POST(req: Request) {
  const { auth, workspace, res } = await requireWorkspace('owner');
  if (res) return res;
  const need2fa = requireTwoFactorOn(auth.user, 'adding a broker key');
  if (need2fa) return need2fa;
  const stepUp = requireRecentAuth(auth.session);
  if (stepUp) return stepUp;

  const limit = await hit(`indian-broker-connect:${auth.user.id}:${clientIp(req)}`, 20, 60 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfter, 'connection attempts');

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ ok: false, error: 'Missing request body.' }, { status: 400 });
    }

    const broker = typeof body.broker === 'string' ? body.broker.trim() : '';
    const apiKeyOrClientId = typeof body.keyId === 'string' ? body.keyId.trim() : '';
    const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';

    if (broker !== 'zerodha_kite' && broker !== 'dhan_hq') {
      return NextResponse.json({ ok: false, error: 'Broker must be zerodha_kite or dhan_hq.' }, { status: 400 });
    }
    if (!apiKeyOrClientId || !accessToken) {
      return NextResponse.json({ ok: false, error: 'API Key / Client ID and Access Token are required.' }, { status: 400 });
    }

    const secretPayload =
      broker === 'zerodha_kite'
        ? { api_key: apiKeyOrClientId, access_token: accessToken }
        : { client_id: apiKeyOrClientId, access_token: accessToken };

    const info = await putSecret(workspace.id, broker, secretPayload, auth.user.id);
    await audit(
      {
        action: 'secret.added',
        actor: auth.user,
        workspaceId: workspace.id,
        target: { type: 'secret', id: broker },
        details: { broker, hint: info.hint },
      },
      requestMeta(req),
    );

    return NextResponse.json({ ok: true, broker, hint: info.hint });
  } catch (err) {
    if (err instanceof SecretValidationError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 400 });
    }
    if (err instanceof VaultConfigError) {
      console.error('[INDIAN BROKER CONFIG]', err.name);
      return NextResponse.json({ ok: false, error: 'Key storage is not configured on this server (SECRETS_MASTER_KEY).' }, { status: 503 });
    }
    return NextResponse.json({ ok: false, error: 'Failed to store BYOK broker credentials.' }, { status: 500 });
  }
}

/** Disconnect Zerodha Kite Connect or DhanHQ BYOK credentials from the workspace vault. */
export async function DELETE(req: Request) {
  const { auth, workspace, res } = await requireWorkspace('owner');
  if (res) return res;
  const stepUp = requireRecentAuth(auth.session);
  if (stepUp) return stepUp;

  try {
    const { searchParams } = new URL(req.url);
    const broker = searchParams.get('broker') ?? '';
    if (broker !== 'zerodha_kite' && broker !== 'dhan_hq') {
      return NextResponse.json({ ok: false, error: 'Broker must be zerodha_kite or dhan_hq.' }, { status: 400 });
    }
    const deleted = await deleteSecret(workspace.id, broker);
    await audit(
      {
        action: 'secret.deleted',
        actor: auth.user,
        workspaceId: workspace.id,
        target: { type: 'secret', id: broker },
        details: { broker, deleted },
      },
      requestMeta(req),
    );
    return NextResponse.json({ ok: true, broker, deleted });
  } catch {
    return NextResponse.json({ ok: false, error: 'Failed to disconnect BYOK broker.' }, { status: 500 });
  }
}
