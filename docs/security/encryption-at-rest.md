# SpectraLabs Encryption at Rest Evidence & Specification

*Classification: Confidential — Security Documentation (M31)*  
*Last Updated: 2026-11-16 · Owner: Security & Infrastructure Team*

This document provides formal technical evidence and specifications demonstrating multi-tiered encryption at rest across all persistent storage layers of the SpectraLabs platform, satisfying SOC 2 Type II (CC6.1, CC6.7) and ISO 27001 (A.8.24) compliance controls.

> **Implementation status (2027-01-01).** This section separates what the *application* enforces in code from what the *deployment* must provide, so the document does not overstate controls.
> - **Enforced and verified in code — Layer 3 below:** AES-256-GCM envelope encryption of secrets, TOTP and broker keys keyed by the `SECRETS_MASTER_KEY` keyring (`crates/spectra-api/src/providers/vault.rs`), Argon2id password hashing, and HMAC/SHA-256 session/token hashing. Exercised by `web/frontend/scripts/test-encryption-evidence.mjs`.
> - **Deployment responsibility — Layers 1 and 2:** RDS/EBS/S3 KMS, dm-crypt/LUKS, and self-encrypting drives. The application neither configures nor verifies these; they are in force only where the production environment provides them.
> - **Key custody:** Cloud KMS/HSM is **not** wired into the key-wrap path today. `SECRETS_MASTER_KEY` is the implemented mechanism; `AWS_KMS_KEY_ID` / `VAULT_ADDR` are only presence-checked to surface a readiness signal.
> - **Not implemented:** database row-level security (tracked as defect D-037). Authorization is enforced in the application layer, not by the database.

---

## 1. Multi-Tiered Encryption Architecture

SpectraLabs employs defense-in-depth encryption at three distinct architectural boundaries:
1. **Storage Infrastructure Layer (Block / Disk Encryption)**: Hardware-level cryptographic isolation.
2. **Cloud Object Storage Layer**: Server-side envelope encryption for analytical datasets and run artifacts.
3. **Application & Database Column Layer**: Zero-knowledge envelope encryption for high-entropy secrets and authentication credentials.

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Application Layer                               │
│  - Argon2id Password Hashing                                           │
│  - AES-256-GCM Column-Level Encryption (secrets, TOTP, broker keys)   │
│  - Envelope Data Key Wrapping (KMS / HSM Root)                         │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼─────────────────────────────────────┐
│                        Data Storage Layer                              │
│  - PostgreSQL (AWS RDS KMS / EBS AES-256)                              │
│  - Artifacts Volume (dm-crypt / LUKS / S3 SSE-KMS)                     │
│  - Encrypted Backups (.dump.enc OpenSSL PBKDF2 AES-256-CBC)            │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
┌──────────────────────────────────▼─────────────────────────────────────┐
│                     Physical Storage Hardware                          │
│  - NVMe Self-Encrypting Drives (SED / FIPS 140-2 Level 3)              │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Layer 1: Infrastructure & Storage Volume Encryption

| Subsystem | Storage Medium | Encryption Standard | Key Management | Enforcing Policy / Verification |
| :--- | :--- | :--- | :--- | :--- |
| **Relational Database** | AWS RDS PostgreSQL 16+ | AES-256 (XTS mode) | AWS KMS CMK (`aws/rds` or dedicated customer ARN) | RDS Instance `StorageEncrypted: true` |
| **Compute Volumes** | AWS EBS (gp3/io2) | XTS-AES-256 | AWS KMS CMK (`aws/ebs`) | AWS Account Default EBS Encryption enforced |
| **Local Development / Docker** | Ext4 / APFS | XTS-AES-128 / AES-XTS 256 | Host OS FileVault / dm-crypt LUKS2 | Local disk encryption compliance policy |
| **Database Backups** | Local & S3 Glacier | AES-256-CBC with PBKDF2 (100k iter) | `BACKUP_ENCRYPTION_KEY` | `scripts/backup-postgres.sh` `.dump.enc` check |

---

## 3. Layer 2: Artifacts and Analytical Datasets

**Decision (17 Nov 2026): rely on disk and cloud encryption.** Artifacts and datasets get no application-level encryption layer. Production must use an encrypted EBS volume (or dm-crypt/LUKS) for `/var/lib/spectra/artifacts` and `/var/lib/spectra/datasets`, and SSE-KMS for the S3 bucket. The dataset files (`bars.qfb`) are plain memory-mapped binary, so they depend on the host disk encryption above.

Run artifacts (backtest metrics, trade logs, strategy parquet caches, tearsheets) are stored under `ARTIFACT_STORAGE`:
- **Local Storage (`ARTIFACT_STORAGE=local`)**:
  - Resides on dedicated mount `/var/lib/spectra/artifacts` backed by an encrypted EBS block device or dm-crypt/LUKS volume.
  - File permissions are restricted to `0700` owned by the non-privileged service user `spectra`.
- **Cloud Object Storage (`ARTIFACT_STORAGE=s3`)**:
  - Enforces `SSE-KMS` (Server-Side Encryption with AWS Key Management Service).
  - S3 Bucket Policy unconditionally rejects `PutObject` requests lacking encryption headers:
    ```json
    {
      "Sid": "DenyUnencryptedObjectUploads",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::spectra-artifacts/*",
      "Condition": {
        "StringNotEquals": {
          "s3:x-amz-server-side-encryption": "aws:kms"
        }
      }
    }
    ```

---

## 4. Layer 3: Application Column-Level Envelope Encryption

Even in the catastrophic scenario of raw database compromise or leaked database snapshots, confidential user secrets remain computationally unrecoverable due to application-layer envelope encryption.

### 4.1 Schema Verification of Encrypted Fields

| Database Table | Encrypted Column | Cipher & Algorithm | Key Hierarchy & AAD Binding | Plaintext Retention |
| :--- | :--- | :--- | :--- | :--- |
| `workspace_keys` | `wrapped_key` (`bytea`) | AES-256-GCM | Wrapped by the `SECRETS_MASTER_KEY` keyring (Cloud KMS CMK is a deployment option, not wired in code) | **Zero** (Data key is generated randomly in RAM, encrypted before SQL INSERT) |
| `secrets` | `ciphertext` (`bytea`) | AES-256-GCM | Encrypted by workspace data key; AAD bound to `(workspace_id, kind)` | **Zero** (`hint` stores only trailing 4 characters for UI identification) |
| `user_totp` | `secret_ciphertext` (`bytea`) | AES-256-GCM | Encrypted by master key; AAD bound to `user_id` | **Zero** |
| `users` | `password_hash` (`text`) | Argon2id | Cryptographic one-way memory-hard hash | **Zero** (Salted, constant-time verification) |
| `sessions` | `session_token_hash` (`bytea`) | HMAC-SHA256 / SHA-256 | Keyed by `AUTH_SECRET` | **Zero** (Raw cookie token never stored in database) |
| `api_tokens` | `token_hash` (`bytea`) | SHA-256 | Cryptographic one-way digest | **Zero** |

### 4.2 Envelope Binary Payload Format

All encrypted byte arrays (`bytea`) adhere to a versioned binary format:
```
Offset   Length   Description
0        1 byte   Format version byte (0x01 = AES-256-GCM)
1..12    12 bytes Nonce / Initialization Vector (cryptographically random per ciphertext)
13..28   16 bytes Poly1305 / GCM Authentication Tag
29..end  N bytes  Ciphertext payload
```

### 4.3 Additional Authenticated Data (AAD) Binding
To strictly prevent ciphertext relocation attacks (e.g. copying an encrypted broker token from Workspace A to Workspace B), all GCM seal operations bind invariant metadata into the AEAD cipher:
- Workspace secrets: `AAD = Buffer.from(workspaceId + ':' + kind)`
- TOTP secrets: `AAD = Buffer.from(userId)`

If an adversary alters the foreign key or moves the ciphertext, AEAD authentication tag verification fails immediately with a cryptographic decryption error.

---

## 5. Automated Verification & Continuous Testing

Continuous validation of encryption controls is integrated into the CI/CD pipeline via `web/frontend/scripts/test-encryption-evidence.mjs`:
1. Validates that no plaintext credential columns exist in migration definitions.
2. Validates envelope encryption layout, nonce uniqueness, and AAD tamper rejection.
3. Asserts backup encryption headers and PBKDF2 derivation settings.
