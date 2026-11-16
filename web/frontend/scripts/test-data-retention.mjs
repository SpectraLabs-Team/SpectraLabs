import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const repoRoot = path.resolve(root, '../..');

test('M31 Data Retention & Purge Policy Enforcement', async (t) => {
  await t.test('Activity retention defaults to 400 days and respects dry-run and advisory locks', () => {
    const scriptPath = path.resolve(root, 'scripts/activity-purge.mjs');
    const content = fs.readFileSync(scriptPath, 'utf8');

    assert.match(content, /DEFAULT_RETENTION_DAYS\s*=\s*400/, 'Activity retention default is 400 days');
    assert.match(content, /PURGE_LOCK\s*=\s*'spectra:activity-purge'/, 'Uses dedicated advisory lock');
    assert.ok(content.includes('user_activity_daily'), 'Purges user_activity_daily');
    assert.ok(content.includes("(now() AT TIME ZONE 'UTC')::date - $1::int"), 'Correct UTC retention query');
    assert.ok(content.includes('--dry-run'), 'Supports dry-run verification mode');
  });

  await t.test('Session retention automatically purges expired/revoked sessions older than 7 days', () => {
    const sessionsPath = path.resolve(root, 'lib/server/sessions.ts');
    const content = fs.readFileSync(sessionsPath, 'utf8');

    assert.match(
      content,
      /DELETE FROM sessions WHERE expires_at < now\(\) - interval '7 days' OR revoked_at < now\(\) - interval '7 days'/,
      'Sessions older than 7 days past revocation/expiration are purged'
    );
  });

  await t.test('Database backup retention complies with 14-day daily and 90-day weekly schedule', () => {
    const backupScriptPath = path.resolve(repoRoot, 'scripts/backup-postgres.sh');
    const content = fs.readFileSync(backupScriptPath, 'utf8');

    assert.match(content, /keep_days="\$\{BACKUP_KEEP_DAYS:-14\}"/, 'Daily backups kept for 14 days');
    assert.match(content, /keep_weekly_days="\$\{BACKUP_KEEP_WEEKLY_DAYS:-90\}"/, 'Weekly backups kept for 90 days');
    assert.match(content, /find "\$out_dir" -maxdepth 1 -type f -name 'spectra-\*\.dump\*'/, 'Find matches backup pattern');
  });

  await t.test('Audit log is strictly append-only and protected from retention purge', () => {
    const auditMigrationPath = path.resolve(root, 'db/migrations/006_audit.sql');
    const content = fs.readFileSync(auditMigrationPath, 'utf8');

    assert.ok(content.includes('CREATE TABLE audit_events'), 'audit_events table exists');
    assert.match(content, /audit_events_no_update\s+BEFORE UPDATE ON audit_events/, 'Trigger intercepts updates');
    assert.match(content, /audit_events_no_delete\s+BEFORE DELETE ON audit_events/, 'Trigger intercepts deletes');
    assert.match(content, /audit_events_no_truncate\s+BEFORE TRUNCATE ON audit_events/, 'Trigger intercepts truncates');
    assert.match(content, /RAISE EXCEPTION 'audit_events is append-only/, 'Trigger raises exception preventing modification');
  });

  await t.test('Self-serve account export endpoint generates complete portability payload', () => {
    const exportRoutePath = path.resolve(root, 'app/api/auth/account/export/route.ts');
    const content = fs.readFileSync(exportRoutePath, 'utf8');

    assert.ok(content.includes('requireUser'), 'Requires signed-in user');
    assert.ok(content.includes('requireRecentAuth'), 'Requires step-up recent authentication');
    assert.ok(content.includes('workspaces'), 'Exports workspace memberships');
    assert.ok(content.includes('sessions'), 'Exports active sessions');
    assert.ok(content.includes('auditEvents'), 'Exports audit history');
    assert.ok(content.includes('workspaceLayouts'), 'Exports layout preferences');
    assert.match(content, /'Content-Disposition': `attachment; filename="\${filename}"`/, 'Sets download attachment header');
  });
});
