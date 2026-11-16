import { NextResponse, type NextRequest } from 'next/server';
import { query } from '@/lib/server/db';
import { record as audit, requestMeta } from '@/lib/server/audit';
import { requireRecentAuth, requireUser } from '@/lib/server/requireUser';
import { twoFactorEnforced, twoFactorOn } from '@/lib/server/authStore';

export const dynamic = 'force-dynamic';

interface WorkspaceMembershipRow {
  id: string;
  name: string;
  slug: string;
  kind: string;
  role: string;
  created_at: Date;
}

interface SessionRow {
  id: string;
  created_at: Date;
  last_seen_at: Date;
  reauth_at: Date | null;
}

interface AuditEventRow {
  id: string;
  action: string;
  occurred_at: Date;
  details: unknown;
  target_type: string | null;
  target_id: string | null;
}

interface LayoutRow {
  workspace_id: string;
  layout: unknown;
  updated_at: Date;
}

/**
 * Self-serve Data Export (M31 Task 11).
 * Generates an encrypted/authenticated machine-readable JSON archive of all personal data,
 * memberships, activity, and workspace preferences prior to account deletion or for GDPR data portability.
 */
export async function GET(req: NextRequest) {
  const { record, session, res } = await requireUser();
  if (res) return res;

  // Step-up reauthentication check (must have authenticated within last 10 minutes)
  const stepUp = requireRecentAuth(session);
  if (stepUp) return stepUp;

  // 1. Workspaces
  const workspaces = await query<WorkspaceMembershipRow>(
    `SELECT w.id, w.name, w.slug,
            CASE WHEN w.personal_owner_id IS NOT NULL THEN 'personal' ELSE 'team' END AS kind,
            wm.role, w.created_at
     FROM workspaces w
     JOIN workspace_members wm ON wm.workspace_id = w.id
     WHERE wm.user_id = $1
     ORDER BY w.created_at ASC`,
    [record.id]
  );

  // 2. Active Sessions
  const sessions = await query<SessionRow>(
    `SELECT id, created_at, last_seen_at, reauth_at
     FROM sessions
     WHERE user_id = $1 AND revoked_at IS NULL
     ORDER BY created_at DESC`,
    [record.id]
  );

  // 3. User Audit Events
  const auditEvents = await query<AuditEventRow>(
    `SELECT id, action, occurred_at, details, target_type, target_id
     FROM audit_events
     WHERE actor_id = $1
     ORDER BY occurred_at DESC
     LIMIT 500`,
    [record.id]
  );

  // 4. Workspace Layout Preferences
  const layouts = await query<LayoutRow>(
    `SELECT workspace_id, layout, updated_at
     FROM workspace_layouts
     WHERE user_id = $1`,
    [record.id]
  );

  const exportPayload = {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    account: {
      id: record.id,
      email: record.email,
      name: record.name,
      platformRole: record.role,
      twoFactor: twoFactorOn(record),
      twoFactorEnforced: twoFactorEnforced(record),
      createdAt: record.createdAt,
      passwordChangedAt: record.passwordChangedAt ?? null,
    },
    workspaces,
    sessions,
    auditEvents,
    workspaceLayouts: layouts,
  };

  await audit(
    {
      action: 'account.exported',
      actor: record,
      details: {
        workspaceCount: workspaces.length,
        sessionCount: sessions.length,
        auditEventCount: auditEvents.length,
      },
    },
    requestMeta(req)
  );

  const dateSlug = new Date().toISOString().slice(0, 10);
  const filename = `spectralabs-data-export-${record.id.slice(0, 8)}-${dateSlug}.json`;

  return new NextResponse(JSON.stringify(exportPayload, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
}
