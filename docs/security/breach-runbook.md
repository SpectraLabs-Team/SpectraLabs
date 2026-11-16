# SpectraLabs Security Incident & Data Breach Runbook

*Classification: Confidential — Incident Response Standard Operating Procedure (M31 Task 12)*  
*Effective Date: 2026-11-16 · Owner: Security Incident Response Team (SIRT) / Legal / CISO*

This document prescribes mandatory protocols, containment procedures, escalation hierarchies, and statutory reporting schedules in the event of an actual or suspected information security breach within SpectraLabs infrastructure.

---

## 1. Statutory & Regulatory Notification Timelines

| Jurisdiction / Standard | Mandatory Deadline | Regulatory Authority | Trigger Condition |
| :--- | :--- | :--- | :--- |
| **GDPR (Article 33)** | **72 hours** from awareness | Relevant EU Data Protection Authority (DPA) | Risk to rights and freedoms of natural persons. |
| **SEC Form 8-K (Item 1.05)** | **4 business days** from materiality | U.S. Securities and Exchange Commission | Material cybersecurity incident. |
| **State Data Breach Laws (CCPA, NY SHIELD)** | **Promptly / Up to 30 days** | State Attorneys General & affected individuals | Unauthorized acquisition of unencrypted personal/financial data. |
| **Customer SLA Commitments** | **24–48 hours** | Customer Security Contacts | Any compromise of customer workspace, broker credentials, or audit trails. |

```
T + 00:00 ── Incident Discovery & SIRT War Room Convened (P1/P2)
T + 01:00 ── Blast Radius Assessment & Containment Initiated
T + 04:00 ── Forensic Snapshot & Credential Invalidation Completed
T + 24:00 ── Customer Preliminary Advisory Dispatched (if confirmed impact)
T + 72:00 ── Regulatory Notification Deadline (GDPR / DPA / SEC)
```

---

## 2. Severity Classification Matrix

| Level | Severity | Definition & Impact Criteria | Incident Commander | Response Cadence |
| :--- | :--- | :--- | :--- | :--- |
| **P1** | **Critical** | Compromise of production DB, KMS root key exposure, broker API key leaks, live execution fraud, unauthorized database exfiltration. | VP Security / CTO | Continuous war room; hourly executive sync; 24h customer notice. |
| **P2** | **High** | Compromised developer laptop with staging access, elevated privilege vulnerability without observed exfiltration, partial DoS. | Staff Security Engineer | 4-hour update cycle; containment within 8 hours. |
| **P3** | **Medium** | Isolated failed brute force spike, third-party webhook failure, non-sensitive telemetry leak. | On-Call Security Engineer | 24-hour resolution window during business hours. |

---

## 3. Incident Response Protocol (Phased Workflow)

### Phase 1: Detection & Triage
1. **Declare Incident**: Page on-call SIRT via PagerDuty (`#incident-security` Slack channel).
2. **Assign Roles**:
   - **Incident Commander (IC)**: Directs overall remediation strategy.
   - **Technical Lead (TL)**: Leads forensics, system isolation, and engineering fixes.
   - **Communications Lead (CL)**: Coordinates customer and legal communications.
   - **Scribe**: Logs timestamps, actions, and forensic findings in incident chronology.

### Phase 2: Immediate Containment
Execute immediate kill switch and credential invalidation:
```bash
# 1. Halt engine worker job execution if computation or data poisoning suspected
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" https://app.spectralabs.io/api/v1/admin/kill-switch -d '{"halt": true}'

# 2. Terminate all active sessions globally (rotates AUTH_SECRET in env)
# Deploy updated AUTH_SECRET to invalidating all active cookie tokens instantly

# 3. Rotate compromised database passwords and VPC security group access
# Update RDS security group to drop non-essential compute nodes
```

### Phase 3: Eradication & Key Rotation
1. **Master Key Compromise**:
   - Deploy new KMS key ARN or versioned master key: `SECRETS_MASTER_KEY=2:<new>,1:<old>`
   - Execute re-wrap: `npm run secrets:rotate`
   - Invalidate old version once 0 rows remain on version 1.
2. **Broker API Token Exposure**:
   - Query `audit_events` for all broker credential accesses in the past 30 days:
     ```sql
     SELECT * FROM audit_events WHERE action IN ('secret.added', 'secret.used') AND occurred_at > now() - interval '30 days';
     ```
   - Invalidate all Alpaca broker tokens via Alpaca Partner API or alert customers to revoke on broker dashboard.

### Phase 4: Forensic Verification
1. Verify audit log integrity:
   - Run `npm run audit:verify` to ensure the SHA-256 hash chain in `audit_events` was not tampered with or truncated.
2. Verify registry event integrity:
   - Run `scripts/restore-postgres.sh` on an isolated scratch database to confirm experiment registry event chains are intact.

---

## 4. Communication Templates

### Template 1: 72-Hour Regulatory Notification (DPA / SEC)
```text
To: Data Protection Authority / Supervisory Authority
Subject: Notice of Security Incident — SpectraLabs Inc.
Date: [Date]

1. Organization: SpectraLabs Inc.
2. Date & Time of Incident Awareness: [UTC Timestamp]
3. Nature of Incident: [Unauthorized access to database snapshot / credential compromise]
4. Categories & Approximate Number of Data Subjects: [e.g., approximately 1,200 user accounts]
5. Categories of Data Involved: [User display names, hashed passwords (Argon2id), encrypted broker hints]
   (Note: High-entropy data keys and broker secrets remain protected under AES-256-GCM envelope encryption).
6. Likely Consequences: [Risk of credential stuffing if shared passwords were used elsewhere].
7. Measures Taken & Proposed:
   - All active user sessions terminated globally.
   - Automated password reset enforced for all affected accounts.
   - KMS envelope data keys rotated.
   - Law enforcement and digital forensics firm engaged.
8. Data Protection Officer / Contact: security@spectralabs.io
```

### Template 2: Customer Security Incident Notification
```text
Subject: [IMPORTANT] Security Notice regarding your SpectraLabs Account
Date: [Date]

Dear SpectraLabs User,

We are writing to inform you of a security incident that may have affected your SpectraLabs workspace.

What Happened:
On [Date] at [Time UTC], our automated security monitoring detected unauthorized access to [affected subsystem]. Our incident response team immediately contained the incident within [X] minutes.

What Information Was Involved:
Our investigation indicates that your account email address, workspace name, and account settings may have been accessed. 

Crucially:
- Passwords are stored exclusively using memory-hard Argon2id cryptographic hashes and were NOT exposed in plaintext.
- Your broker API credentials (Alpaca) are secured using zero-knowledge AES-256-GCM envelope encryption; we have no evidence of broker key compromise.

What We Have Done:
- We terminated all active sign-in sessions across the platform.
- We rotated all infrastructure secrets and envelope master keys.
- We enhanced automated anomaly detection across all API endpoints.

What You Should Do:
1. Log in to your SpectraLabs account and set a fresh, unique password.
2. If you have connected an Alpaca broker account, we recommend generating a new API key pair in your Alpaca dashboard and reconnecting your workspace under Settings → Integrations.
3. If you have not already done so, enable Two-Factor Authentication (TOTP) under Account Settings.

For questions or assistance, please contact our dedicated response team at security@spectralabs.io.
```
