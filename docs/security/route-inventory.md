# SpectraLabs API Route Inventory & Authorization Matrix

*Classification: Confidential — Security Documentation (M31 Task 6)*  
*Last Updated: 2026-11-16 · Owner: Security & Infrastructure Team*

This document provides a comprehensive inventory of all external and internal API routes exposed by the Next.js frontend gateway (`/api/...`) and the core Rust execution engine (`crates/spectra-api`), documenting access control policies, parameter constraints, authentication requirements, and cross-workspace isolation invariants.

---

## 1. Access Control Tiers & Policies

| Policy Tier | Identifier | Authentication Mechanism | Authorization Guarantee |
| :--- | :--- | :--- | :--- |
| **Tier 0: Public** | `public` | Unauthenticated | Rate limited; bot-deterred via Cloudflare Turnstile CAPTCHA on sensitive submission routes. |
| **Tier 1: Authenticated Session** | `session` | Secure HttpOnly Cookie (`spectra_session`) or Bearer PAT | Valid user account; email verified; valid session token hash. |
| **Tier 2: Workspace-Scoped** | `workspace` | Session + Active Workspace Context | Must be active member of workspace (`workspace_users`). All resource lookups strictly filtered by `workspace_id`. |
| **Tier 3: Workspace-Admin** | `workspace_admin` | Session + Workspace Role (`owner` / `admin`) | Required for inviting members, revoking keys, modifying workspace billing or layout settings. |
| **Tier 4: Platform-Admin** | `platform_admin` | Session + Global `users.role = 'admin'` + MFA | Platform-wide administrative capabilities (user role administration, audit trail verification, system kill switch). |
| **Tier 5: Engine-Internal** | `engine_internal` | Service HMAC + `X-Spectra-Identity` | Next.js server-to-engine proxy only. Cryptographically signed identity header prevents caller spoofing. |

---

## 2. Gateway API Routes (`web/frontend/app/api`)

### 2.1 Public & Unauthenticated Endpoints (Tier 0)
| Route Path | Method | Purpose | Protection / Invariant |
| :--- | :--- | :--- | :--- |
| `/api/auth/login` | `POST` | Password login initiation | Rate-limited (10 req/min/IP), Turnstile CAPTCHA enforced on suspicious requests. |
| `/api/auth/login/verify` | `POST` | 2FA / TOTP / Email code verification | Constant-time comparison, single-use code expiry (10 min). |
| `/api/auth/send-otp` | `POST` | Send email one-time passcode | Rate-limited by recipient email and IP. |
| `/api/auth/verify-otp` | `POST` | Verify email one-time passcode | Single-use validation, returns authenticated session. |
| `/api/auth/forgot` | `POST` | Request password reset email | Constant-time response to prevent email enumeration. |
| `/api/auth/reset` | `POST` | Reset password using reset token | Token hash lookup, single-use, Argon2id re-hash. |
| `/api/invites/[token]` | `GET` | Retrieve invitation metadata | Validates invite expiry; returns workspace name and inviter email. |
| `/api/csp-report` | `POST` | Content-Security-Policy violation ingress | Capped payload (16KB), rate limited. |

### 2.2 Account & Session Endpoints (Tier 1)
| Route Path | Method | Purpose | Protection / Invariant |
| :--- | :--- | :--- | :--- |
| `/api/auth/session` | `GET` | Get current user and active workspace | Returns user profile, active workspaces, permissions. |
| `/api/auth/sessions` | `GET`, `DELETE` | List / revoke active login sessions | User can view active devices and revoke other sessions. |
| `/api/auth/account` | `GET`, `PATCH`, `DELETE` | Self-serve profile & data export / delete | Requires password reauth for deletion/export; exports all user data. |
| `/api/auth/password` | `POST` | Update password | Requires current password validation; terminates other sessions. |
| `/api/auth/totp` | `GET`, `POST`, `DELETE` | Configure and enroll TOTP 2FA | AES-256-GCM encrypted TOTP secrets; rate-limited validation. |
| `/api/auth/reauth` | `POST` | Step-up reauthentication | Issues short-lived step-up token for sensitive operations. |
| `/api/auth/logout` | `POST` | Invalidate current session cookie | Drops session from database and clears cookie. |
| `/api/activity/heartbeat` | `POST` | Tab activity and session heartbeat | Updates last seen timestamp. |

### 2.3 Workspace-Scoped Endpoints (Tier 2 & 3)
| Route Path | Method | Tier | Protection & Cross-Workspace Invariant |
| :--- | :--- | :--- | :--- |
| `/api/workspaces` | `GET`, `POST` | Tier 1 | `GET` returns only workspaces where `user_id` is an active member. |
| `/api/workspaces/active` | `POST` | Tier 1 | Sets active workspace cookie; verifies user is a valid member first. |
| `/api/workspaces/[id]` | `GET`, `PATCH`, `DELETE` | Tier 2/3 | **404 if not found or if user is not a member**. `DELETE` restricted to owner. |
| `/api/workspaces/[id]/layout` | `GET`, `PUT` | Tier 2 | Reads/updates dashboard layout scoped to `(workspace_id, user_id)`. |
| `/api/workspaces/[id]/audit` | `GET` | Tier 3 | Workspace audit events. Restricted to workspace admin/owner. |
| `/api/workspaces/[id]/members/[userId]` | `PATCH`, `DELETE` | Tier 3 | Update role or remove member. Cannot remove sole owner. |
| `/api/workspaces/[id]/invites` | `GET`, `POST` | Tier 3 | Manage pending invitations for workspace. |
| `/api/workspaces/[id]/invites/[inviteId]` | `DELETE` | Tier 3 | Revoke invitation. Scoped strictly to `workspace_id`. |
| `/api/workspaces/[id]/tokens` | `GET`, `POST` | Tier 3 | Manage workspace API tokens (WAT). |
| `/api/workspaces/[id]/tokens/[tokenId]` | `DELETE` | Tier 3 | Revoke workspace API token. Scoped strictly to `workspace_id`. |
| `/api/workspaces/[id]/transfer` | `POST` | Tier 3 | Transfer ownership to another workspace member. Requires reauth. |
| `/api/secrets` | `GET` | Tier 2 | Lists configured secret kinds and 4-character hints. **Never reveals ciphertexts**. |
| `/api/secrets/[kind]` | `PUT`, `DELETE` | Tier 3 | Store or delete encrypted secret. Ciphertext sealed under workspace data key. |
| `/api/paper/alpaca/connect` | `POST` | Tier 3 | Store Alpaca API credentials wrapped under workspace data key. |
| `/api/paper/alpaca/disconnect` | `POST` | Tier 3 | Purges broker credentials from workspace. |
| `/api/paper/alpaca/status` | `GET` | Tier 2 | Verifies connection status without revealing credentials. |

### 2.4 Platform Administration Endpoints (Tier 4)
| Route Path | Method | Purpose | Protection / Invariant |
| :--- | :--- | :--- | :--- |
| `/api/admin/overview` | `GET` | Global platform metrics | Enforces `requirePlatformAdmin`; records audit event. |
| `/api/admin/analytics` | `GET` | System usage and compute analytics | Enforces `requirePlatformAdmin`. |
| `/api/admin/audit` | `GET` | Full platform audit log stream | Enforces `requirePlatformAdmin`. |
| `/api/admin/audit/verify` | `POST` | Verify cryptographic hash chain | Verifies SHA-256 tamper-evident chain of all audit rows. |
| `/api/admin/users` | `GET` | Search and list users | Enforces `requirePlatformAdmin`. Redacts sensitive fields. |
| `/api/admin/users/[id]` | `PATCH`, `DELETE` | Modify role / disable account | Enforces `requirePlatformAdmin`. Logs admin review/change. |

### 2.5 Engine Proxy & Upload Endpoints (Tier 2 & 5)
| Route Path | Method | Purpose | Protection / Invariant |
| :--- | :--- | :--- | :--- |
| `/api/engine/[...path]` | `ANY` | Proxy calls to core Rust engine | Injects signed `X-Spectra-Identity` (`user_id`, `active_workspace_id`, `role`). |
| `/api/engine-upload` | `POST` | Chunked dataset / parquet upload | Validates workspace quota; verifies file magic headers. |
| `/api/engine-upload/sessions/[id]` | `GET`, `PUT` | Upload session progress | Scoped strictly to initiating workspace and user. |

---

## 3. Core Engine Routes (`crates/spectra-api`)

All engine routes require authentication via `ENGINE_SECRET` and verify the cryptographic signature of `X-Spectra-Identity`. Resource access within the engine is unconditionally bounded by the asserted `workspace_id`.

| Engine Route Path | HTTP Method | Resource Context | Isolation Boundary |
| :--- | :--- | :--- | :--- |
| `/api/v1/jobs` | `GET`, `POST` | Compute Jobs | `SELECT ... WHERE workspace_id = $1` |
| `/api/v1/jobs/{id}` | `GET`, `POST` (cancel) | Compute Job | Returns 404 if job does not belong to active workspace. |
| `/api/v1/experiments/{id}` | `GET` | Experiment Registry | Returns 404 if experiment belongs to different workspace. |
| `/api/v1/runs` | `GET`, `POST` | Backtest Runs | Scoped to active workspace. |
| `/api/v1/runs/{id}` | `GET` | Backtest Run | Returns 404 if run not in workspace. |
| `/api/v1/runs/{id}/artifacts/{kind}` | `GET` | Run Artifacts (Parquet/JSON) | Verified against workspace artifact quota and path traversal checks. |
| `/api/v1/screens` | `GET`, `POST` | Screener Definitions | Filtered by `workspace_id`. |
| `/api/v1/screens/{id}` | `GET`, `POST` | Screener | 404 on cross-workspace access attempt. |
| `/api/v1/screens/{id}/runs/{run_id}` | `GET` | Screener Execution Run | 404 on cross-workspace access attempt. |
| `/api/v1/screens/{id}/runs/{run_id}/csv` | `GET` | Screener CSV Export | 404 on cross-workspace access; sanitized with M29 CSV escape helper. |
| `/api/v1/charts/templates` | `GET`, `POST` | Chart Templates | Filtered by `workspace_id`. |
| `/api/v1/charts/templates/{id}` | `GET`, `PATCH`, `DELETE`| Chart Template | 404 on cross-workspace access attempt. |
| `/api/v1/charts/drawings` | `GET`, `POST` | Chart Drawings | Filtered by `workspace_id`. |
| `/api/v1/charts/drawings/{id}` | `GET`, `PATCH`, `DELETE`| Chart Drawing | 404 on cross-workspace access attempt. |
| `/api/v1/admin/kill-switch` | `GET`, `POST` | Emergency Engine Kill Switch | Requires platform admin identity; halts worker processing. |

---

## 4. Cross-Workspace Isolation & Anti-Enumeration Rule

To prevent information disclosure and ID enumeration attacks:
1. **Uniform 404 Not Found**: Querying an existing resource ID that belongs to another workspace MUST return HTTP `404 Not Found`, identical to querying a completely nonexistent UUID.
2. **Timing Attack Protection**: Database queries join on `workspace_id` in the primary index filter, ensuring constant-time negative lookups.
3. **Automated Enforcement**: Validated continuously in CI via `test-cross-workspace-isolation.mjs`.
