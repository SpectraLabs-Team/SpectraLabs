# Key Recovery Procedure (M31 Task 2, Decision 10)

## 1. Overview and Purpose
This document defines the emergency offline recovery procedure for SpectraLabs' cryptographic key infrastructure.

SpectraLabs employs envelope encryption:
- **Master Encryption Key (MEK)**: as implemented, the AES-256 keyring supplied in the `SECRETS_MASTER_KEY` environment variable and parsed by `crates/spectra-api/src/providers/vault.rs`. Cloud KMS / HSM custody (AWS KMS, GCP Cloud KMS) is a supported production-hardening option but is **not** wired into the key-unwrap path today, so the procedure below is written against the `SECRETS_MASTER_KEY` keyring (and a Cloud KMS root only where a deployment has added one).
- **Workspace Data Keys (WDK)**: Stored encrypted in the PostgreSQL `workspace_keys` table.
- **Secrets / Broker Credentials**: Stored encrypted in the PostgreSQL `secrets` table, encrypted using the respective WDK.

If the `SECRETS_MASTER_KEY` keyring (or a configured Cloud KMS root, where deployed) is lost or unreachable — e.g. a lost secret, regional cloud outage, account lock, or credential compromise — the master key cannot be reached. Without a recovery path, all workspace data keys and underlying broker secrets would be permanently unrecoverable.

---

## 2. Recovery Key Architecture (Decision 10)

1. **Recovery Key (`SECRETS_RECOVERY_KEY`)**:
   - A dedicated 256-bit AES symmetric key generated offline on an air-gapped machine.
   - Kept independent of Cloud KMS and never stored in application server disk or persistent memory.
   - Split into 3 shares using Shamir's Secret Sharing (SSS) with a **2-of-3 threshold** distributed among designated custodians:
     - Custodian 1: Primary System Administrator / Infrastructure Lead
     - Custodian 2: Chief Information Security Officer / Security Lead
     - Custodian 3: Corporate Legal Counsel / Executive Trustee
   - Alternatively, replicated in an isolated secondary disaster recovery cloud region with strict IAM break-glass approval requirements.

2. **Annual Drill Requirement**:
   - Per Decision 10, the key recovery procedure must be drilled annually in an isolated staging environment.
   - The drill restores a test workspace's data keys and broker credentials via the recovery key path without relying on primary KMS.

---

## 3. Step-by-Step Break-Glass Procedure

### Phase 1: Incident Declaration & Custodian Authorization
1. Security incident commander declares an emergency break-glass event.
2. At least 2 of the 3 custodians assemble to reconstruct the 256-bit recovery key.
3. The recovered key is converted to standard base64 format for the emergency recovery runner.

### Phase 2: Stand Up Isolated Recovery Environment
1. Deploy an isolated recovery worker instance in an air-gapped VPC or offline environment.
2. Export the reconstructed recovery key into the temporary execution context:
   ```bash
   export SECRETS_RECOVERY_KEY="<base64-encoded-32-byte-recovery-key>"
   ```

### Phase 3: Execute Workspace Key Restoration
1. Run the recovery unwrap utility to decrypt the target workspace's data key:
   - In Rust API / Engine:
     ```rust
     let cloud_kms = CloudKmsProvider::new(key_arn, current_version, keyring, Some(recovery_key));
     let data_key = cloud_kms.unwrap_with_recovery_key(&wrapped_key, aad.as_bytes())?;
     ```
   - In TypeScript / Web:
     ```typescript
     import { unwrapWithRecoveryKey } from '@/lib/server/vault';
     const dataKey = unwrapWithRecoveryKey(wrappedKeyBuffer, recoveryKeyB64, workspaceId);
     ```
2. Verify that decrypted data keys match expected checksums and successfully open the workspace's encrypted secrets in the `secrets` table.

### Phase 4: Re-encryption & KMS Provisioning
1. Provision a new primary Cloud KMS key in the recovery region.
2. Re-wrap all workspace data keys under the new KMS key version:
   ```bash
   SECRETS_MASTER_KEY="1:<new-kms-derived-key>" npm run secrets:rotate
   ```
3. Securely wipe the temporary recovery key from memory and ephemeral storage.
4. Record an audit entry in the security log detailing the incident and recovery authorization.
