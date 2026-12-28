# Disaster Recovery Backup-Restore Drill

**Date:** 2026-12-28  
**Commit:** `30780cd` (`main`)  
**Environment:** Local macOS workstation (`node scripts/test-backup-restore.mjs`)

## Verification Executed

Ran the automated M31 encrypted backup and restore verification suite:

```bash
node scripts/test-backup-restore.mjs
```

### Measured Results

| Check | Status | Duration |
|---|---|---:|
| Backup script supports `BACKUP_ENCRYPTION_KEY` and outputs `.dump.enc` | PASS | 1.00 ms |
| Restore script decrypts `.dump.enc` before `pg_restore` invocation | PASS | 0.39 ms |
| OpenSSL encryption round-trip matches backup/restore cipher parameters | PASS | 200.19 ms |
| Decryption fails and refuses to proceed with incorrect key | PASS | 86.96 ms |
| M28 `monthly-restore-check` discovers and handles encrypted `.dump.enc` backups | PASS | 97.19 ms |

**Summary:** 6/6 passed, 0 failed, total duration `395.23 ms`.

## Related Scripts

- [backup-postgres.sh](../scripts/backup-postgres.sh)
- [restore-postgres.sh](../scripts/restore-postgres.sh)
- [monthly-restore-check.sh](../scripts/monthly-restore-check.sh)
- [check-backup-freshness.sh](../scripts/check-backup-freshness.sh)
- [copy-offhost.sh](../scripts/copy-offhost.sh)

## Next Operational Step

Execute `scripts/monthly-restore-check.sh` against an isolated staging PostgreSQL restore database on the scheduled cadence to verify full end-to-end `pg_dump` → encrypt → decrypt → `pg_restore` row-count parity in production-like conditions.
