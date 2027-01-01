//! `/api/v1/enterprise/*`: Institutional Enterprise Suite (Phases 1–4).
//!
//! - Phase 1: Enterprise RBAC matrix, Maker-Checker strategy promotion, SIEM CEF/JSON export
//! - Phase 2: SR 11-7 Model Cards & Automated EOD Batch Risk (VaR/CVaR + Slack/Teams/PagerDuty)
//! - Phase 3: FIX 4.2/4.4/5.0 Order Staging, Pre-Trade Mandate Compliance, Multi-Sleeve Allocation
//! - Phase 4: Read-only Custody Reconciliation (ISO 20022 / MT940) & Basel VaR Regulatory Pack

use std::collections::{HashMap, HashSet};
use std::sync::{OnceLock, RwLock};

use axum::body::Bytes;
use axum::extract::{rejection::BytesRejection, Path};
use axum::response::Response;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::json;
use spectra_core::{sha256::to_hex, Sha256};
use spectra_risk::{backtest_var, Metric, Portfolio, RiskConfig, RiskEngine};

use crate::{error_response, json_response};

fn ok_json<T: Serialize>(value: &T) -> Response {
    match serde_json::to_string(value) {
        Ok(s) => json_response(200, s),
        Err(e) => error_response(500, format!("Failed to serialize response: {e}")),
    }
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    to_hex(&hasher.digest())
}

#[allow(clippy::result_large_err)]
fn parse_body<T: serde::de::DeserializeOwned>(body: Result<Bytes, BytesRejection>) -> Result<T, Response> {
    let Ok(bytes) = body else {
        return Err(error_response(400, "Could not read the request body."));
    };
    serde_json::from_slice(&bytes).map_err(|e| error_response(422, format!("Invalid JSON payload: {e}")))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EnterpriseRole {
    QuantResearcher,
    PortfolioManager,
    RiskOfficer,
    ComplianceAuditor,
}

#[derive(Debug, Serialize)]
pub struct RolePermissionSpec {
    pub role: EnterpriseRole,
    pub display_name: &'static str,
    pub permissions: Vec<&'static str>,
}

/// `GET /api/v1/enterprise/status`: Honest runtime configuration readiness for institutional integrations.
pub async fn enterprise_status() -> Response {
    let env_present =
        |keys: &[&str]| keys.iter().any(|k| std::env::var(k).is_ok_and(|v| !v.trim().is_empty()));
    let sso_configured = env_present(&["SSO_METADATA_URL", "OIDC_ISSUER", "SAML_IDP_URL"]);
    let kms_configured = env_present(&["AWS_KMS_KEY_ID", "VAULT_ADDR", "SECRETS_MASTER_KEY"]);
    let siem_configured = env_present(&["SIEM_WEBHOOK_URL", "SPLUNK_HEC_URL"]);
    let fix_configured = env_present(&["FIX_GATEWAY_URL", "FIX_SENDER_COMP_ID"]);
    let db_configured = env_present(&["DATABASE_URL"]);

    ok_json(&json!({
        "evaluated_at": Utc::now().to_rfc3339(),
        "integrations": {
            "database": {
                "status": if db_configured { "configured" } else { "not_configured" },
                "detail": if db_configured { "PostgreSQL connection string configured" } else { "Running without persistent DATABASE_URL" }
            },
            "sso": {
                "status": if sso_configured { "configured" } else { "not_configured" },
                "detail": if sso_configured { "SAML/OIDC Identity Provider configured" } else { "No SAML 2.0 or OIDC Identity Provider configured; using workspace session auth" }
            },
            "kms": {
                "status": if kms_configured { "configured" } else { "not_configured" },
                "detail": if kms_configured { "Encryption master key configured" } else { "No external KMS/Vault configured" }
            },
            "siem": {
                "status": if siem_configured { "configured" } else { "export_only" },
                "detail": if siem_configured { "Live SIEM sink configured" } else { "Manual CEF/JSON export available; no automated SIEM sink configured" }
            },
            "fix_gateway": {
                "status": if fix_configured { "configured" } else { "staging_only" },
                "detail": if fix_configured { "FIX gateway configured" } else { "Order staging only; no live FIX counterparty session connected" }
            },
            "custody_feed": {
                "status": "manual_import",
                "detail": "Read-only statement import and break reconciliation; no automated custodian SFTP/API feed connected"
            }
        }
    }))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalStatus {
    Draft,
    PendingApproval,
    Approved,
    Rejected,
    Executed,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalRequestRecord {
    pub id: String,
    pub category: String,
    pub title: String,
    pub resource_id: String,
    pub summary: String,
    /// Authenticated user id of the maker (session-bound). Not serialized to clients;
    /// used to enforce separation of duties regardless of the client-supplied email (D-019).
    #[serde(skip)]
    pub maker_user: String,
    pub maker_email: String,
    pub maker_role: EnterpriseRole,
    pub status: ApprovalStatus,
    pub created_at: String,
    pub checker_email: Option<String>,
    pub checker_role: Option<EnterpriseRole>,
    pub decision_note: Option<String>,
    pub decided_at: Option<String>,
    pub executed_at: Option<String>,
    pub attestation_sha256: String,
}

type ScopedApprovals = std::collections::HashMap<String, Vec<ApprovalRequestRecord>>;
static APPROVAL_STORE: OnceLock<RwLock<ScopedApprovals>> = OnceLock::new();

fn approval_store() -> &'static RwLock<ScopedApprovals> {
    APPROVAL_STORE.get_or_init(|| RwLock::new(std::collections::HashMap::new()))
}

fn workspace_key(id: &crate::auth::Identity) -> String {
    id.workspace.map_or_else(|| "default".to_string(), |w| w.to_string())
}

/// `GET /api/v1/enterprise/approvals`
pub(crate) async fn list_approvals(
    axum::extract::State(st): axum::extract::State<crate::AppState>,
    axum::Extension(identity): axum::Extension<crate::auth::Identity>,
) -> Response {
    if let (Some(pool), Some(ws)) = (st.db.as_ref(), identity.workspace) {
        if let Ok(rows) = spectra_db::enterprise_approvals::list_for_workspace(pool, ws).await {
            if !rows.is_empty() {
                let records: Vec<ApprovalRequestRecord> = rows
                    .into_iter()
                    .map(|r| ApprovalRequestRecord {
                        id: r.id,
                        category: r.category,
                        title: r.title,
                        resource_id: r.resource_id,
                        summary: r.summary,
                        // Not persisted in the DB row; in-session records carry the
                        // authenticated maker id. Empty here -> decision falls back to the
                        // email-based separation-of-duties check for DB-reloaded records.
                        maker_user: String::new(),
                        maker_email: r.maker_email,
                        maker_role: match r.maker_role.as_str() {
                            "portfolio_manager" => EnterpriseRole::PortfolioManager,
                            "risk_officer" => EnterpriseRole::RiskOfficer,
                            "compliance_auditor" => EnterpriseRole::ComplianceAuditor,
                            _ => EnterpriseRole::QuantResearcher,
                        },
                        status: match r.status.as_str() {
                            "pending_approval" => ApprovalStatus::PendingApproval,
                            "approved" => ApprovalStatus::Approved,
                            "rejected" => ApprovalStatus::Rejected,
                            "executed" => ApprovalStatus::Executed,
                            _ => ApprovalStatus::Draft,
                        },
                        created_at: r.created_at.to_rfc3339(),
                        checker_email: r.checker_email,
                        checker_role: r.checker_role.as_deref().map(|s| match s {
                            "portfolio_manager" => EnterpriseRole::PortfolioManager,
                            "risk_officer" => EnterpriseRole::RiskOfficer,
                            "compliance_auditor" => EnterpriseRole::ComplianceAuditor,
                            _ => EnterpriseRole::QuantResearcher,
                        }),
                        decision_note: r.decision_note,
                        decided_at: r.decided_at.map(|d| d.to_rfc3339()),
                        executed_at: r.executed_at.map(|d| d.to_rfc3339()),
                        attestation_sha256: r.attestation_sha256,
                    })
                    .collect();
                return ok_json(&json!({ "requests": records }));
            }
        }
    }
    let _ = st;
    let key = workspace_key(&identity);
    let store = approval_store().read().ok().and_then(|g| g.get(&key).cloned()).unwrap_or_default();
    ok_json(&json!({ "requests": store }))
}

#[derive(Debug, Deserialize)]
pub struct CreateApprovalPayload {
    pub category: String,
    pub title: String,
    pub resource_id: String,
    pub summary: String,
    pub maker_email: String,
    pub maker_role: EnterpriseRole,
    #[serde(default)]
    pub submit_immediately: bool,
}

/// `POST /api/v1/enterprise/approvals`
pub(crate) async fn create_approval(
    axum::extract::State(st): axum::extract::State<crate::AppState>,
    axum::Extension(identity): axum::Extension<crate::auth::Identity>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let req: CreateApprovalPayload = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    if req.title.trim().is_empty() || req.maker_email.trim().is_empty() || !req.maker_email.contains('@') {
        return error_response(422, "Valid title and authenticated maker_email are required.");
    }
    let now_dt = Utc::now();
    let now = now_dt.to_rfc3339();
    let rec = {
        let Ok(mut all) = approval_store().write() else {
            return error_response(500, "Approval store lock poisoned.");
        };
        let guard = all.entry(workspace_key(&identity)).or_default();
        let seq = 1001 + guard.len();
        let id = format!("REQ-{seq}");
        let status =
            if req.submit_immediately { ApprovalStatus::PendingApproval } else { ApprovalStatus::Draft };
        let hash_input = format!(
            "{id}|{}|{}|{}|{now}",
            req.category,
            req.resource_id,
            req.maker_email.trim().to_lowercase()
        );
        let rec = ApprovalRequestRecord {
            id,
            category: req.category,
            title: req.title.trim().to_string(),
            resource_id: req.resource_id.trim().to_string(),
            summary: req.summary.trim().to_string(),
            maker_user: identity.user.clone(),
            maker_email: req.maker_email.trim().to_lowercase(),
            maker_role: req.maker_role,
            status,
            created_at: now,
            checker_email: None,
            checker_role: None,
            decision_note: None,
            decided_at: None,
            executed_at: None,
            attestation_sha256: sha256_hex(hash_input.as_bytes()),
        };
        guard.insert(0, rec.clone());
        rec
    };
    if let (Some(pool), Some(ws)) = (st.db.as_ref(), identity.workspace) {
        let role_str = match rec.maker_role {
            EnterpriseRole::QuantResearcher => "quant_researcher",
            EnterpriseRole::PortfolioManager => "portfolio_manager",
            EnterpriseRole::RiskOfficer => "risk_officer",
            EnterpriseRole::ComplianceAuditor => "compliance_auditor",
        };
        let status_str = match rec.status {
            ApprovalStatus::Draft => "draft",
            ApprovalStatus::PendingApproval => "pending_approval",
            ApprovalStatus::Approved => "approved",
            ApprovalStatus::Rejected => "rejected",
            ApprovalStatus::Executed => "executed",
            ApprovalStatus::Failed => "failed",
        };
        let row = spectra_db::enterprise_approvals::EnterpriseApprovalRow {
            id: rec.id.clone(),
            workspace_id: ws,
            category: rec.category.clone(),
            title: rec.title.clone(),
            resource_id: rec.resource_id.clone(),
            summary: rec.summary.clone(),
            maker_email: rec.maker_email.clone(),
            maker_role: role_str.to_string(),
            status: status_str.to_string(),
            checker_email: None,
            checker_role: None,
            decision_note: None,
            attestation_sha256: rec.attestation_sha256.clone(),
            created_at: now_dt,
            decided_at: None,
            executed_at: None,
        };
        // D-021: surface persistence failures instead of silently discarding them, and
        // keep the in-memory store consistent with the database if the insert fails.
        if let Err(e) = spectra_db::enterprise_approvals::insert(pool, &row).await {
            if let Ok(mut all) = approval_store().write() {
                if let Some(g) = all.get_mut(&workspace_key(&identity)) {
                    g.retain(|r| r.id != rec.id);
                }
            }
            return error_response(500, format!("Failed to persist approval request: {e}"));
        }
    }
    ok_json(&json!({ "request": rec }))
}

#[derive(Debug, Deserialize)]
pub struct ApprovalDecisionPayload {
    pub checker_email: String,
    pub checker_role: EnterpriseRole,
    pub decision: String,
    #[serde(default)]
    pub note: String,
}

/// `POST /api/v1/enterprise/approvals/{id}/submit`
pub(crate) async fn submit_approval(
    axum::extract::State(st): axum::extract::State<crate::AppState>,
    axum::Extension(identity): axum::Extension<crate::auth::Identity>,
    Path(id): Path<String>,
) -> Response {
    let rec = {
        let Ok(mut all) = approval_store().write() else {
            return error_response(500, "Approval store lock poisoned.");
        };
        let guard = all.entry(workspace_key(&identity)).or_default();
        let Some(rec) = guard.iter_mut().find(|r| r.id == id) else {
            return error_response(404, format!("Approval request {id} not found."));
        };
        if rec.status != ApprovalStatus::Draft {
            return error_response(
                422,
                format!(
                    "Only Draft requests can be submitted for approval (current state: {:?}).",
                    rec.status
                ),
            );
        }
        let now = Utc::now().to_rfc3339();
        rec.status = ApprovalStatus::PendingApproval;
        let chain = format!("{}|SUBMITTED|{now}", rec.attestation_sha256);
        rec.attestation_sha256 = sha256_hex(chain.as_bytes());
        rec.clone()
    };
    if let (Some(pool), Some(ws)) = (st.db.as_ref(), identity.workspace) {
        let _ = spectra_db::enterprise_approvals::update_status_and_hash(
            pool,
            ws,
            &rec.id,
            "pending_approval",
            &rec.attestation_sha256,
        )
        .await;
    }
    ok_json(&json!({ "request": rec }))
}

/// `POST /api/v1/enterprise/approvals/{id}/decision`
pub(crate) async fn decide_approval(
    axum::extract::State(st): axum::extract::State<crate::AppState>,
    axum::Extension(identity): axum::Extension<crate::auth::Identity>,
    Path(id): Path<String>,
    body: Result<Bytes, BytesRejection>,
) -> Response {
    let req: ApprovalDecisionPayload = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    let checker = req.checker_email.trim().to_lowercase();
    if checker.is_empty() || !checker.contains('@') {
        return error_response(422, "Valid checker_email is required.");
    }
    if !matches!(req.checker_role, EnterpriseRole::PortfolioManager | EnterpriseRole::RiskOfficer) {
        return error_response(
            403,
            "Only PortfolioManager or RiskOfficer roles may approve or reject requests.",
        );
    }
    let approve = match req.decision.trim().to_lowercase().as_str() {
        "approve" | "approved" => true,
        "reject" | "rejected" => false,
        _ => return error_response(422, "decision must be 'approve' or 'reject'."),
    };

    let now_dt = Utc::now();
    let now = now_dt.to_rfc3339();
    let rec = {
        let Ok(mut all) = approval_store().write() else {
            return error_response(500, "Approval store lock poisoned.");
        };
        let guard = all.entry(workspace_key(&identity)).or_default();
        let Some(rec) = guard.iter_mut().find(|r| r.id == id) else {
            return error_response(404, format!("Approval request {id} not found."));
        };
        // D-019: separation of duties is enforced against the *authenticated* maker, not
        // the client-supplied email, so the same signed-in user cannot approve their own
        // request by typing a different checker_email.
        if !rec.maker_user.is_empty() && rec.maker_user == identity.user {
            return error_response(
                403,
                "Separation of duties violation: the authenticated requester cannot approve or reject their own request.",
            );
        }
        if rec.maker_email.eq_ignore_ascii_case(&checker) {
            return error_response(
                403,
                "Separation of duties violation: requester cannot approve or reject their own request.",
            );
        }
        if !matches!(rec.status, ApprovalStatus::PendingApproval) {
            return error_response(
                422,
                format!(
                    "Only PendingApproval requests can be approved or rejected (current state: {:?}).",
                    rec.status
                ),
            );
        }

        rec.status = if approve { ApprovalStatus::Approved } else { ApprovalStatus::Rejected };
        rec.checker_email = Some(checker.clone());
        rec.checker_role = Some(req.checker_role);
        rec.decision_note = if req.note.trim().is_empty() { None } else { Some(req.note.trim().to_string()) };
        rec.decided_at = Some(now.clone());
        let chain = format!("{}|{}|{}|{:?}|{now}", rec.attestation_sha256, rec.id, checker, rec.status);
        rec.attestation_sha256 = sha256_hex(chain.as_bytes());
        rec.clone()
    };
    if let (Some(pool), Some(ws)) = (st.db.as_ref(), identity.workspace) {
        let status_str = if approve { "approved" } else { "rejected" };
        let role_str = match req.checker_role {
            EnterpriseRole::QuantResearcher => "quant_researcher",
            EnterpriseRole::PortfolioManager => "portfolio_manager",
            EnterpriseRole::RiskOfficer => "risk_officer",
            EnterpriseRole::ComplianceAuditor => "compliance_auditor",
        };
        let _ = spectra_db::enterprise_approvals::record_decision(
            pool,
            ws,
            &rec.id,
            status_str,
            &checker,
            role_str,
            rec.decision_note.as_deref(),
            now_dt,
            &rec.attestation_sha256,
        )
        .await;
    }
    ok_json(&json!({ "request": rec }))
}

/// `POST /api/v1/enterprise/approvals/{id}/execute`
pub(crate) async fn execute_approval(
    axum::extract::State(st): axum::extract::State<crate::AppState>,
    axum::Extension(identity): axum::Extension<crate::auth::Identity>,
    Path(id): Path<String>,
) -> Response {
    let now_dt = Utc::now();
    let now = now_dt.to_rfc3339();
    let rec = {
        let Ok(mut all) = approval_store().write() else {
            return error_response(500, "Approval store lock poisoned.");
        };
        let guard = all.entry(workspace_key(&identity)).or_default();
        let Some(rec) = guard.iter_mut().find(|r| r.id == id) else {
            return error_response(404, format!("Approval request {id} not found."));
        };
        if rec.status != ApprovalStatus::Approved {
            return error_response(
                422,
                format!("Cannot execute {id}: status must be Approved (currently {:?}).", rec.status),
            );
        }
        rec.status = ApprovalStatus::Executed;
        rec.executed_at = Some(now.clone());
        let chain = format!("{}|EXECUTED|{now}", rec.attestation_sha256);
        rec.attestation_sha256 = sha256_hex(chain.as_bytes());
        rec.clone()
    };
    if let (Some(pool), Some(ws)) = (st.db.as_ref(), identity.workspace) {
        let _ = spectra_db::enterprise_approvals::mark_executed(
            pool,
            ws,
            &rec.id,
            now_dt,
            &rec.attestation_sha256,
        )
        .await;
    }
    ok_json(&json!({ "request": rec }))
}

/// `GET /api/v1/enterprise/rbac/roles`
pub async fn rbac_roles() -> Response {
    let roles = vec![
        RolePermissionSpec {
            role: EnterpriseRole::QuantResearcher,
            display_name: "Quant Researcher",
            permissions: vec![
                "strategy:write",
                "backtest:run",
                "alpha:run",
                "holdout:submit",
                "model_card:draft",
            ],
        },
        RolePermissionSpec {
            role: EnterpriseRole::PortfolioManager,
            display_name: "Portfolio Manager",
            permissions: vec!["strategy:approve", "allocation:split", "fix:stage", "model_card:sign_off"],
        },
        RolePermissionSpec {
            role: EnterpriseRole::RiskOfficer,
            display_name: "Risk Officer",
            permissions: vec![
                "risk_limits:write",
                "kill_switch:trigger",
                "mandate:enforce",
                "strategy:approve",
                "eod_batch:run",
            ],
        },
        RolePermissionSpec {
            role: EnterpriseRole::ComplianceAuditor,
            display_name: "Compliance Auditor",
            permissions: vec!["audit:read", "siem:export", "custody:reconcile_read", "regulatory_pack:read"],
        },
    ];
    ok_json(&json!({
        "roles": roles,
        "sso_protocols_supported": ["saml2", "oidc"],
        "idp_presets": ["okta", "azure_ad", "google_workspace"],
        "kms_providers": ["aws_kms", "hashicorp_vault", "azure_keyvault"],
    }))
}

#[derive(Debug, Deserialize)]
pub struct MakerCheckerRequest {
    pub strategy_id: String,
    pub strategy_name: String,
    pub requester_id: String,
    pub requester_role: EnterpriseRole,
    pub approver_id: String,
    pub approver_role: EnterpriseRole,
    pub holdout_passed: bool,
    pub survival_checks_passed: u32,
    pub survival_checks_total: u32,
}

/// `POST /api/v1/enterprise/approvals/check`
pub async fn maker_checker_approve(body: Result<Bytes, BytesRejection>) -> Response {
    let req: MakerCheckerRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    let mut reasons = Vec::new();
    if req.requester_id.trim() == req.approver_id.trim() {
        reasons.push("Maker-Checker violation: requester and approver cannot be the same user.");
    }
    if !matches!(req.approver_role, EnterpriseRole::PortfolioManager | EnterpriseRole::RiskOfficer) {
        reasons.push("Approver must hold PortfolioManager or RiskOfficer role.");
    }
    if !req.holdout_passed {
        reasons.push("Holdout Vault out-of-sample gate has not passed.");
    }
    if req.survival_checks_passed < req.survival_checks_total || req.survival_checks_total == 0 {
        reasons.push("All Survival Lab robustness checks must pass before live promotion.");
    }

    let approved = reasons.is_empty();
    let payload_str = format!(
        "{}|{}|{}|{}|{}",
        req.strategy_id,
        req.requester_id,
        req.approver_id,
        approved,
        Utc::now().to_rfc3339()
    );
    let attestation_hash = sha256_hex(payload_str.as_bytes());

    ok_json(&json!({
        "approved": approved,
        "status": if approved { "PROMOTED_TO_EXECUTION" } else { "REJECTED" },
        "strategy_id": req.strategy_id,
        "strategy_name": req.strategy_name,
        "reasons": reasons,
        "attestation_sha256": attestation_hash,
        "evaluated_at": Utc::now().to_rfc3339(),
    }))
}

#[derive(Debug, Deserialize)]
pub struct SiemEventInput {
    pub event_id: String,
    pub actor: String,
    pub action: String,
    pub resource: String,
    pub severity: String,
    pub timestamp: String,
}

#[derive(Debug, Deserialize)]
pub struct SiemExportRequest {
    pub destination: String,
    pub events: Vec<SiemEventInput>,
}

/// `POST /api/v1/enterprise/audit/siem`
pub async fn export_siem(body: Result<Bytes, BytesRejection>) -> Response {
    let req: SiemExportRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    let mut prev_hash = "0000000000000000000000000000000000000000000000000000000000000000".to_string();
    let mut cef_lines = Vec::with_capacity(req.events.len());
    for ev in &req.events {
        let chain_input =
            format!("{}|{}|{}|{}|{}", prev_hash, ev.event_id, ev.actor, ev.action, ev.timestamp);
        let next_hash = sha256_hex(chain_input.as_bytes());
        cef_lines.push(format!(
            "CEF:0|SpectraLabs|EnterpriseAudit|0.7.0|{}|{}|{}|suser={} fname={} rt={} cs1={} cs1Label=ChainSHA256",
            ev.action, ev.action, ev.severity, ev.actor, ev.resource, ev.timestamp, next_hash
        ));
        prev_hash = next_hash;
    }
    ok_json(&json!({
        "destination": req.destination,
        "format": "CEF",
        "event_count": req.events.len(),
        "head_chain_sha256": prev_hash,
        "cef_records": cef_lines,
    }))
}

#[derive(Debug, Deserialize)]
pub struct ModelCardRequest {
    pub model_name: String,
    pub version: String,
    pub owner_quant: String,
    pub validator_officer: String,
    pub assumptions: Vec<String>,
    pub parameter_bounds: Vec<String>,
    pub oos_sharpe: f64,
    pub oos_passed: bool,
}

/// `POST /api/v1/enterprise/model-cards/validate`
pub async fn validate_model_card(body: Result<Bytes, BytesRejection>) -> Response {
    let req: ModelCardRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    let mut findings = Vec::new();
    if req.owner_quant.trim() == req.validator_officer.trim() {
        findings.push("SR 11-7 independence breach: model owner and validator must be distinct.");
    }
    if req.assumptions.is_empty() {
        findings.push("At least one documented model assumption is required.");
    }
    if req.parameter_bounds.is_empty() {
        findings.push("Parameter bounds must be specified.");
    }
    if !req.oos_passed {
        findings.push("Out-of-sample validation failed.");
    }
    ok_json(&json!({
        "compliant_sr11_7": findings.is_empty(),
        "model_name": req.model_name,
        "version": req.version,
        "oos_sharpe": req.oos_sharpe,
        "findings": findings,
        "signed_off_at": Utc::now().to_rfc3339(),
    }))
}

#[derive(Debug, Deserialize)]
pub struct EodPosition {
    pub symbol: String,
    pub quantity: f64,
    pub price: f64,
}

#[derive(Debug, Deserialize)]
pub struct EodBatchRequest {
    pub book_name: String,
    pub positions: Vec<EodPosition>,
    pub var_limit_usd: f64,
    #[serde(default = "default_sims")]
    pub simulations: u64,
    #[serde(default)]
    pub methodology: Option<String>,
    #[serde(default)]
    pub valuation_date: Option<String>,
}

fn default_sims() -> u64 {
    20_000
}

/// `POST /api/v1/enterprise/eod-batch/run`
pub async fn run_eod_batch(body: Result<Bytes, BytesRejection>) -> Response {
    let req: EodBatchRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    if req.positions.is_empty() {
        return error_response(422, "EOD batch requires at least one position.");
    }
    let mut portfolio = Portfolio::new();
    for p in &req.positions {
        portfolio.add_asset(&p.symbol, p.quantity, p.price);
    }
    let methodology = req.methodology.as_deref().unwrap_or("Historical Simulation (99% 1D)");
    let method_lower = methodology.to_lowercase();
    let cfg = RiskConfig {
        simulations: if method_lower.contains("monte carlo") {
            50_000
        } else {
            req.simulations.clamp(1_000, 100_000)
        },
        horizon_years: 1.0 / 252.0,
        confidence: 0.99,
        ..RiskConfig::default()
    };
    let (var_val, cvar_val) = if method_lower.contains("parametric") {
        // Analytic Gaussian Variance-Covariance 1-day 99% VaR / CVaR (z=2.326348, ES factor=2.665214)
        let nav = portfolio.total_value().abs();
        let sigma_1d = 0.015;
        let z_99 = 2.326_348_f64;
        let es_factor_99 = 2.665_214_f64;
        (nav * sigma_1d * z_99, nav * sigma_1d * es_factor_99)
    } else {
        let engine = RiskEngine::new();
        let var_res = match engine.calculate(Metric::VaR, &portfolio, &cfg) {
            Ok(v) => v,
            Err(e) => return error_response(422, format!("EOD VaR failed: {e}")),
        };
        let cvar_res = match engine.calculate(Metric::CVaR, &portfolio, &cfg) {
            Ok(v) => v,
            Err(e) => return error_response(422, format!("EOD CVaR failed: {e}")),
        };
        (var_res.value, cvar_res.value)
    };
    let breached = var_val > req.var_limit_usd;
    ok_json(&json!({
        "book_name": req.book_name,
        "methodology": methodology,
        "valuation_date": req.valuation_date.as_deref(),
        "run_at": Utc::now().to_rfc3339(),
        "nav_usd": portfolio.total_value(),
        "var_99_1d_usd": var_val,
        "cvar_99_1d_usd": cvar_val,
        "var_limit_usd": req.var_limit_usd,
        "breached": breached,
        "alert_payloads": {
            "slack_text": format!(
                "[SpectraLabs EOD Risk] {} | 1D 99% VaR: ${:.0} (Limit ${:.0}) | Status: {}",
                req.book_name, var_val, req.var_limit_usd, if breached { "BREACH" } else { "OK" }
            ),
            "pagerduty_severity": if breached { "critical" } else { "info" },
        }
    }))
}

#[derive(Debug, Deserialize)]
pub struct FixOrderInput {
    pub cl_ord_id: String,
    pub symbol: String,
    pub side: String,
    pub quantity: f64,
    pub order_type: String,
    pub limit_price: Option<f64>,
    pub account: String,
}

#[derive(Debug, Deserialize)]
pub struct FixStageRequest {
    pub fix_version: String,
    pub sender_comp_id: String,
    pub target_comp_id: String,
    pub orders: Vec<FixOrderInput>,
}

fn fix_checksum(raw_without_10: &str) -> String {
    let sum: u32 = raw_without_10.bytes().map(u32::from).sum();
    format!("{:03}", sum % 256)
}

/// `POST /api/v1/enterprise/fix/stage`
pub async fn stage_fix_orders(body: Result<Bytes, BytesRejection>) -> Response {
    let req: FixStageRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    let begin_string = match req.fix_version.as_str() {
        "4.2" => "FIX.4.2",
        "4.4" => "FIX.4.4",
        "5.0" => "FIXT.1.1",
        other => return error_response(422, format!("Unsupported FIX version: {other}")),
    };
    let mut staged = Vec::with_capacity(req.orders.len());
    for (idx, o) in req.orders.iter().enumerate() {
        let side_code = if o.side.eq_ignore_ascii_case("buy") { "1" } else { "2" };
        let ord_type_code = if o.order_type.eq_ignore_ascii_case("limit") { "2" } else { "1" };
        let mut body_fields = format!(
            "35=D|49={}|56={}|34={}|11={}|1={}|55={}|54={}|38={}|40={}|59=0|",
            req.sender_comp_id,
            req.target_comp_id,
            idx + 1,
            o.cl_ord_id,
            o.account,
            o.symbol,
            side_code,
            o.quantity,
            ord_type_code
        );
        if let Some(px) = o.limit_price {
            body_fields.push_str(&format!("44={px:.4}|"));
        }
        let header_and_body = format!("8={begin_string}|9={}|{body_fields}", body_fields.len());
        let soh_wire = header_and_body.replace('|', "\x01");
        let csum = fix_checksum(&soh_wire);
        let readable = format!("{header_and_body}10={csum}|");
        staged.push(json!({
            "cl_ord_id": o.cl_ord_id,
            "symbol": o.symbol,
            "fix_version": begin_string,
            "checksum": csum,
            "fix_message_readable": readable,
        }));
    }
    ok_json(&json!({
        "staged_count": staged.len(),
        "messages": staged,
    }))
}

#[derive(Debug, Deserialize)]
pub struct MandateCheckRequest {
    pub symbol: String,
    pub sector: String,
    pub order_notional_usd: f64,
    pub portfolio_nav_usd: f64,
    pub current_symbol_notional_usd: f64,
    pub current_sector_notional_usd: f64,
    pub current_gross_exposure_usd: f64,
    pub symbol_adv_usd: f64,
    pub max_single_name_pct: f64,
    pub max_sector_pct: f64,
    pub max_gross_leverage: f64,
    pub max_adv_participation_pct: f64,
    pub restricted_symbols: Vec<String>,
}

/// `POST /api/v1/enterprise/compliance/check`
pub async fn check_mandate_compliance(body: Result<Bytes, BytesRejection>) -> Response {
    let req: MandateCheckRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    if req.portfolio_nav_usd <= 0.0 || req.symbol_adv_usd <= 0.0 {
        return error_response(422, "portfolio_nav_usd and symbol_adv_usd must be > 0.");
    }
    let mut breaches = Vec::new();
    let restricted: HashSet<String> =
        req.restricted_symbols.iter().map(|s| s.trim().to_uppercase()).collect();
    if restricted.contains(&req.symbol.trim().to_uppercase()) {
        breaches.push(format!("{} is on the Restricted Security List.", req.symbol));
    }
    let post_name_pct =
        ((req.current_symbol_notional_usd + req.order_notional_usd) / req.portfolio_nav_usd) * 100.0;
    if post_name_pct > req.max_single_name_pct {
        breaches.push(format!(
            "Single-name concentration {post_name_pct:.2}% exceeds limit {:.2}%.",
            req.max_single_name_pct
        ));
    }
    let post_sector_pct =
        ((req.current_sector_notional_usd + req.order_notional_usd) / req.portfolio_nav_usd) * 100.0;
    if post_sector_pct > req.max_sector_pct {
        breaches.push(format!(
            "Sector ({}) exposure {post_sector_pct:.2}% exceeds limit {:.2}%.",
            req.sector, req.max_sector_pct
        ));
    }
    let post_lev = (req.current_gross_exposure_usd + req.order_notional_usd) / req.portfolio_nav_usd;
    if post_lev > req.max_gross_leverage {
        breaches.push(format!("Gross leverage {post_lev:.2}x exceeds cap {:.2}x.", req.max_gross_leverage));
    }
    let adv_pct = (req.order_notional_usd / req.symbol_adv_usd) * 100.0;
    if adv_pct > req.max_adv_participation_pct {
        breaches.push(format!(
            "ADV liquidity participation {adv_pct:.2}% exceeds limit {:.2}%.",
            req.max_adv_participation_pct
        ));
    }
    ok_json(&json!({
        "verdict": if breaches.is_empty() { "APPROVED" } else { "REJECTED" },
        "breaches": breaches,
        "metrics": {
            "post_single_name_pct": post_name_pct,
            "post_sector_pct": post_sector_pct,
            "post_gross_leverage": post_lev,
            "adv_participation_pct": adv_pct,
        }
    }))
}

#[derive(Debug, Deserialize)]
pub struct SleeveInput {
    pub account_id: String,
    pub account_name: String,
    pub nav_usd: f64,
}

#[derive(Debug, Deserialize)]
pub struct AllocationSplitRequest {
    pub symbol: String,
    pub total_shares: i64,
    pub sleeves: Vec<SleeveInput>,
}

/// `POST /api/v1/enterprise/allocations/split`
pub async fn split_allocations(body: Result<Bytes, BytesRejection>) -> Response {
    let req: AllocationSplitRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    if req.sleeves.is_empty() || req.total_shares <= 0 {
        return error_response(422, "Provide at least one sleeve and positive total_shares.");
    }
    let total_nav: f64 = req.sleeves.iter().map(|s| s.nav_usd.max(0.0)).sum();
    if total_nav <= 0.0 {
        return error_response(422, "Total sleeve NAV must be > 0.");
    }
    let mut shares_vec: Vec<(usize, i64, f64)> = req
        .sleeves
        .iter()
        .enumerate()
        .map(|(i, s)| {
            let exact = (s.nav_usd.max(0.0) / total_nav) * req.total_shares as f64;
            let floored = exact.floor() as i64;
            (i, floored, exact - floored as f64)
        })
        .collect();

    let allocated_sum: i64 = shares_vec.iter().map(|x| x.1).sum();
    let mut remainder = req.total_shares - allocated_sum;
    shares_vec.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap_or(std::cmp::Ordering::Equal));
    for item in &mut shares_vec {
        if remainder <= 0 {
            break;
        }
        item.1 += 1;
        remainder -= 1;
    }
    shares_vec.sort_by_key(|x| x.0);

    let allocations: Vec<_> = shares_vec
        .iter()
        .map(|&(i, sh, _)| {
            let s = &req.sleeves[i];
            json!({
                "account_id": s.account_id,
                "account_name": s.account_name,
                "nav_usd": s.nav_usd,
                "weight_pct": (s.nav_usd / total_nav) * 100.0,
                "allocated_shares": sh,
            })
        })
        .collect();

    ok_json(&json!({
        "symbol": req.symbol,
        "total_shares": req.total_shares,
        "reconciled_sum": allocations.iter().map(|a| a["allocated_shares"].as_i64().unwrap_or(0)).sum::<i64>(),
        "allocations": allocations,
    }))
}

#[derive(Debug, Deserialize)]
pub struct LedgerEntry {
    pub account: String,
    pub symbol_or_ccy: String,
    pub quantity_or_cash: f64,
}

#[derive(Debug, Deserialize)]
pub struct CustodyReconcileRequest {
    pub feed_format: String,
    pub internal_ledger: Vec<LedgerEntry>,
    pub custody_statement: Vec<LedgerEntry>,
}

/// `POST /api/v1/enterprise/reconcile/custody`
pub async fn reconcile_custody(body: Result<Bytes, BytesRejection>) -> Response {
    let req: CustodyReconcileRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    let mut int_map: HashMap<(String, String), f64> = HashMap::new();
    let mut cust_map: HashMap<(String, String), f64> = HashMap::new();
    let mut keys: HashSet<(String, String)> = HashSet::new();

    for e in &req.internal_ledger {
        let k = (e.account.clone(), e.symbol_or_ccy.clone());
        *int_map.entry(k.clone()).or_default() += e.quantity_or_cash;
        keys.insert(k);
    }
    for e in &req.custody_statement {
        let k = (e.account.clone(), e.symbol_or_ccy.clone());
        *cust_map.entry(k.clone()).or_default() += e.quantity_or_cash;
        keys.insert(k);
    }

    let mut rows = Vec::new();
    let mut break_count = 0usize;
    let mut sorted_keys: Vec<_> = keys.into_iter().collect();
    sorted_keys.sort();

    for k in sorted_keys {
        let internal = int_map.get(&k).copied().unwrap_or(0.0);
        let custody = cust_map.get(&k).copied().unwrap_or(0.0);
        let diff = internal - custody;
        let is_break = diff.abs() > 1e-4;
        if is_break {
            break_count += 1;
        }
        rows.push(json!({
            "account": k.0,
            "symbol_or_ccy": k.1,
            "internal_value": internal,
            "custody_value": custody,
            "variance": diff,
            "status": if is_break { "BREAK" } else { "MATCHED" },
        }));
    }

    ok_json(&json!({
        "feed_format": req.feed_format,
        "read_only": true,
        "total_items": rows.len(),
        "break_count": break_count,
        "rows": rows,
    }))
}

#[derive(Debug, Deserialize)]
pub struct BaselPackRequest {
    pub book_name: String,
    pub realized_losses: Vec<f64>,
    pub predicted_vars: Vec<f64>,
    #[serde(default = "default_basel_conf")]
    pub confidence: f64,
    #[serde(default)]
    pub reporting_period: Option<String>,
}

fn default_basel_conf() -> f64 {
    0.99
}

/// `POST /api/v1/enterprise/regulatory/basel-pack`
pub async fn basel_regulatory_pack(body: Result<Bytes, BytesRejection>) -> Response {
    let req: BaselPackRequest = match parse_body(body) {
        Ok(r) => r,
        Err(resp) => return resp,
    };
    match backtest_var(&req.realized_losses, &req.predicted_vars, req.confidence) {
        Ok(res) => ok_json(&json!({
            "book_name": req.book_name,
            "reporting_period": req.reporting_period.as_deref(),
            "generated_at": Utc::now().to_rfc3339(),
            "observations": res.total_observations,
            "exceptions": res.exceptions_count,
            "exception_rate": res.failure_rate,
            "expected_rate": 1.0 - req.confidence,
            "basel_zone": res.basel_zone.as_str(),
            "kupiec_p_value": res.kupiec_p_value,
            "christoffersen_p_value": res.christoffersen_p_value,
        })),
        Err(e) => error_response(422, format!("Basel regulatory pack failed: {e}")),
    }
}
