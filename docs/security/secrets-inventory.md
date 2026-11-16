# SpectraLabs Secrets Inventory

*Classification: Confidential — Security Documentation (M31)*  
*Last Updated: 2026-11-16 · Owner: Security & Infrastructure Team*

This document catalogs every production secret, token, key, and sensitive credential utilized within the SpectraLabs platform, specifying storage locations, authorized readers, rotation cadence, rotation mechanisms, and blast radius / breach impact.

---

## 1. Secrets Catalog Matrix

| Secret Identifier | Category | Primary Storage | Authorized Readers | Rotation Cadence | Breach Impact & Containment |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `SECRETS_MASTER_KEY` / `KMS_KEY_ARN` | Encryption Root | AWS KMS / GCP KMS (fallback: Keyring) | `web/frontend`, `spectra-api` | 90 days (KMS auto-rotates; Keyring manual) | **Critical**: Can decrypt workspace data keys and broker credentials. Mitigated by envelope encryption, KMS audit logs, and hardware HSM isolation. |
| `SECRETS_RECOVERY_KEY` | Break-Glass Root | Offline Vault / 2-of-3 Hardware Custody | Break-Glass Emergency Operator | 365 days / post-incident | **Critical**: Unwraps data keys offline if KMS is unreachable. Mitigated by Shamir split / physical safe custody. |
| `DATABASE_URL` | Infrastructure Auth | AWS Secrets Manager / Vault | `web/frontend`, `spectra-api`, `spectra-db`, `backup-postgres.sh` | 90 days | **High**: Read/write access to application database. Mitigated by network VPC isolation, SSL enforcement, and encrypted columns. |
| `BACKUP_ENCRYPTION_KEY` | Data Protection | AWS Secrets Manager / Offline Vault | `scripts/backup-postgres.sh`, `scripts/restore-postgres.sh` | 180 days | **High**: Decryption of database backup archives (`.dump.enc`). Backups stored offsite remain unreadable without this key. |
| `AUTH_SECRET` | Authentication | AWS Secrets Manager / Env | `web/frontend` | 180 days | **High**: Forgery/tampering of session cookies. Rotating invalidates all active sessions, forcing re-authentication. |
| `ENGINE_SECRET` / `ENGINE_SHARED_SECRET` | Service-to-Service | AWS Secrets Manager / Env | `web/frontend`, `spectra-api` | 90 days | **High**: Impersonation of web server to Rust computation engine. Mitigated by HMAC request signing and timestamp nonce windows. |
| `GMAIL_APP_PASSWORD` | External Integration | AWS Secrets Manager / Vault | `web/frontend` (email service) | 90 days | **Medium**: Ability to send transactional emails as the Spectra domain. Mitigated by Revoke App Password via Google Admin Console. |
| `TURNSTILE_SECRET_KEY` | Bot Prevention | Cloudflare Dashboard / Vault | `web/frontend` (CAPTCHA verification) | 180 days / on compromise | **Low-Medium**: Verification bypass for registration/login rate limiting. Reissuable immediately in Cloudflare dashboard. |
| `SENTRY_DSN` | Telemetry & Observability | AWS Secrets Manager / Env | `spectra-api`, `spectra-worker`, `web/frontend` | On compromise | **Low**: Unauthorized submission of error telemetry or quota exhaustion. Mitigated by client token revoking in Sentry console. |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | Cloud Storage / KMS | IAM Role (EC2/ECS) or Vault | `spectra-worker` (S3 artifacts), `spectra-api` | 90 days (IAM role sessions auto-rotate hourly) | **High**: S3 bucket read/write and KMS decrypt calls. Mitigated by least-privilege IAM policies and IP/VPC conditions. |
| `ALPACA_API_KEY_ID` / `ALPACA_API_SECRET_KEY` | Workspace Broker Credentials | Postgres (`workspace_broker_keys` encrypted with AES-256-GCM) | `spectra-api` (broker executor) | Per-user / workspace owner | **High**: Execution of paper/live trades on user's broker account. Key resides only as ciphertext at rest; unwrapped in memory per call. |

---

## 2. Deep Dive: Key Management & Envelope Encryption

### 2.1 Master Key (`SECRETS_MASTER_KEY` / `KMS_KEY_ARN`)
- **Architecture**: Two-tier envelope encryption.
  - Tier 1: Cloud KMS Customer Master Key (CMK) / Local Ring.
  - Tier 2: Per-workspace 256-bit AES-GCM data key (`workspace_keys.wrapped_key`).
- **Rotation Procedure**:
  1. If using AWS KMS: CMK annual automatic rotation is enabled (`kms:EnableKeyRotation`).
  2. If using versioned keyring:
     - Generate new 256-bit key: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
     - Configure dual version: `SECRETS_MASTER_KEY=2:<new>,1:<old>`
     - Execute re-wrap: `npm run secrets:rotate`
     - Verify zero remaining legacy envelopes: `npm run secrets:rotate` reports 0 left.
     - Deprecate old version: `SECRETS_MASTER_KEY=2:<new>`.

### 2.2 Break-Glass Recovery Key (`SECRETS_RECOVERY_KEY`)
- **Custody**: Split across 3 hardware security modules (YubiKeys) held by CTO, VP Security, and Head of Infrastructure under a 2-of-3 threshold scheme.
- **Drill Cadence**: Biannual dry run conducted in staging using `test-backup-restore.mjs` and `docs/security/key-recovery-procedure.md`.

---

## 3. Database Credentials (`DATABASE_URL`)
- **Network Boundary**: Restricted to private VPC subnet `10.0.0.0/16`. No public IP assignment.
- **TLS Configuration**: `sslmode=verify-full` using AWS RDS CA bundle.
- **Rotation Procedure**:
  1. AWS Secrets Manager initiates automated multi-user rotation via Lambda.
  2. Master user creates alternate user credentials (e.g. `spectra_app_b`).
  3. ECS task definitions update environment variables via dynamic secret references.
  4. Once all containers roll to new credentials, previous user is revoked.

---

## 4. Encrypted Database Backups (`BACKUP_ENCRYPTION_KEY`)
- **Format**: AES-256-CBC with PBKDF2 key derivation (100,000 iterations) producing `.dump.enc` archives.
- **Storage**: Offsite immutable S3 bucket with Object Lock (WORM compliance) and 90-day retention.
- **Restore Verification**: Nightly automated restore test script decrypts, verifies SHA-256 digest, restores to ephemeral scratch database, and verifies schema/migration/registry hashes.

---

## 5. Service-to-Service Keys (`ENGINE_SHARED_SECRET`, `ENGINE_SECRET`)
- **Purpose**:
  - `ENGINE_SECRET`: Authenticates HTTP requests forwarded from Next.js server proxy to the Rust `spectra-api` engine.
  - `ENGINE_SHARED_SECRET`: Cryptographically signs the `X-Spectra-Identity` payload (`user_id`, `workspace_id`, `role`, `timestamp`, `nonce`) to prevent privilege escalation.
- **Rotation Procedure**:
  - Staged rollout: Engines support dual-signing during 24-hour transition window before old secret is disabled.

---

## 6. Incident Response & Compromise Playbook
In the event of suspected key exposure:
1. **Revoke Immediately**: Deactivate the compromised key/token in the originating provider (Cloudflare, AWS IAM, Sentry, Google).
2. **Rotate Dependent Data**:
   - For `SECRETS_MASTER_KEY`: Run `npm run secrets:rotate` with an uncompromised KMS key and invalidate all cached tokens.
   - For `AUTH_SECRET`: Change immediately in deployment config; all active user sessions are terminated instantly.
   - For `ENGINE_SHARED_SECRET`: Regenerate secret, restart API and frontend in lockstep.
3. **Audit Log Inspection**: Query `audit_events` and CloudTrail for any access events utilizing the compromised secret within the past 30 days.
4. **Breach Notification Evaluation**: If customer data keys or broker tokens were accessible during the exposure window, initiate the 72-hour regulatory and customer notification clock as defined in `docs/security/breach-runbook.md`.
